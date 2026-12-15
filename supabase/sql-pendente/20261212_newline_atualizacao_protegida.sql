-- PENDENTE DE AUTORIZAÇÃO: não é migration e não é aplicado automaticamente.
-- Aplicar no SQL Editor do Lovable Cloud SOMENTE depois que o worker do VPS estiver atendendo o modo
-- "protegido" (scripts/newline-sync/atualizacao-protegida.ts ligado ao sync.ts). Enquanto este arquivo
-- não for aplicado, o botão "Atualizar dados" da Performance fica bloqueado (a função de pedido não
-- existe), e nenhuma atualização sob demanda pode alterar o faturamento usado pela Performance.
--
-- Atualização protegida da base Newline (mesmos princípios da rotina incremental de
-- 20261211145000_newline_incremental: snapshot mensal, nenhuma baixa por ausência, conferência dentro
-- da transação), com uma diferença: cada carteira (representante) × mês é aplicada numa transação
-- própria. Uma carteira divergente fica como estava, sem impedir as demais.
--
-- Não altera dados ao ser aplicado: cria duas funções e uma trava de liberação, que nasce DESLIGADA.
-- Mesmo aplicado, o botão segue bloqueado até a liberação explícita (passo 0 abaixo), feita só depois
-- de o worker estar atendendo o modo protegido. Sem isso, o worker atual reservaria o pedido e o
-- processaria pelo caminho antigo (não atômico por carteira).
--   Liberar:   UPDATE newline_private.liberacoes SET ativo = true  WHERE chave = 'atualizacao_protegida';
--   Bloquear:  UPDATE newline_private.liberacoes SET ativo = false WHERE chave = 'atualizacao_protegida';

BEGIN;

-- 0. Trava de liberação (fora da API pública; só service role e o SQL Editor alteram).
CREATE TABLE IF NOT EXISTS newline_private.liberacoes (
  chave text PRIMARY KEY,
  ativo boolean NOT NULL DEFAULT false,
  alterado_em timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON newline_private.liberacoes FROM PUBLIC, anon, authenticated;
INSERT INTO newline_private.liberacoes (chave, ativo) VALUES ('atualizacao_protegida', false)
ON CONFLICT (chave) DO NOTHING;

-- 1. Pedido de atualização (administrador ou gestor), uma execução por vez por empresa.
CREATE OR REPLACE FUNCTION public.newline_solicitar_atualizacao(_verificar boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _uid uuid := auth.uid(); _company uuid := public.current_company_id(); _r record;
  _mes date := date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')::date; _id uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Não autenticado'; END IF;
  IF NOT public.is_admin_or_gestor(_uid) OR public.is_external_rep(_uid) THEN
    RAISE EXCEPTION 'Apenas administradores e gestores';
  END IF;
  IF _company IS NULL THEN RAISE EXCEPTION 'Empresa não selecionada'; END IF;
  IF NOT COALESCE((SELECT ativo FROM public.newline_config WHERE company_id = _company), false) THEN
    RAISE EXCEPTION 'Integração Newline inativa';
  END IF;
  IF NOT COALESCE((SELECT ativo FROM newline_private.liberacoes WHERE chave = 'atualizacao_protegida'), false) THEN
    RAISE EXCEPTION 'Atualização sob demanda aguardando a liberação do worker protegido';
  END IF;
  IF _verificar THEN RETURN jsonb_build_object('disponivel', true); END IF;
  -- Mesma trava da aplicação: dois cliques simultâneos são serializados.
  PERFORM pg_advisory_xact_lock(hashtextextended('newline:' || _company, 0));
  SELECT id, status INTO _r FROM public.newline_sync_runs
    WHERE company_id = _company AND status IN ('solicitada', 'executando')
    ORDER BY solicitado_em LIMIT 1;
  IF FOUND THEN RETURN jsonb_build_object('criada', false, 'run_id', _r.id, 'status', _r.status); END IF;
  INSERT INTO public.newline_sync_runs (company_id, tipo, competencia_inicio, competencia_fim, solicitado_por, resultado)
  VALUES (_company, 'manual', (_mes - interval '1 month')::date, (_mes + interval '1 month - 1 day')::date, _uid,
    jsonb_build_object('origem', 'performance', 'modo', 'protegido'))
  RETURNING id INTO _id;
  RETURN jsonb_build_object('criada', true, 'run_id', _id, 'status', 'solicitada');
END $$;
REVOKE ALL ON FUNCTION public.newline_solicitar_atualizacao(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.newline_solicitar_atualizacao(boolean) TO authenticated, service_role;

-- 2. Aplicação de uma carteira × mês. Tudo ou nada: qualquer falha reverte e a carteira mantém o
--    resultado anterior (a chamada RPC é uma transação).
CREATE OR REPLACE FUNCTION public.newline_svc_apply_month_rep(
  _run uuid, _company uuid, _inicio date, _fim date, _cod_representante integer, _itens jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _result jsonb; _exp_n bigint; _exp_v numeric; _n bigint; _v numeric;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('newline:' || _company, 0));
  IF NOT EXISTS (
    SELECT 1 FROM public.newline_sync_runs r
    WHERE r.id = _run AND r.company_id = _company AND r.status = 'executando'
      AND r.competencia_inicio <= _inicio AND r.competencia_fim >= _fim
      AND r.tipo = 'manual' AND r.resultado->>'modo' = 'protegido'
  ) THEN RAISE EXCEPTION 'Execução protegida não autorizada'; END IF;
  IF jsonb_array_length(_itens) > 30000 OR _inicio <> date_trunc('month', _inicio)::date
    OR _fim <> (_inicio + interval '1 month - 1 day')::date OR EXISTS (
      SELECT 1 FROM jsonb_to_recordset(_itens) x(competencia date, dt_emissao_nf date, cod_representante int)
      WHERE x.competencia IS DISTINCT FROM _inicio OR x.dt_emissao_nf IS NULL
        OR x.dt_emissao_nf NOT BETWEEN _inicio AND _fim
        OR x.cod_representante IS DISTINCT FROM _cod_representante
  ) THEN RAISE EXCEPTION 'Snapshot da carteira inválido'; END IF;

  -- A view não emite exclusões: item ativo da carteira que sumiu exige revisão (nunca baixa automática).
  IF EXISTS (
    SELECT 1 FROM newline_private.fat_itens f
    LEFT JOIN jsonb_to_recordset(_itens) x(filial int, numero_nota bigint, serie_nota text, item_seq int)
      USING (filial, numero_nota, serie_nota, item_seq)
    WHERE f.company_id = _company AND f.competencia = _inicio AND f.cod_representante = _cod_representante
      AND f.ausente_na_origem_em IS NULL AND x.filial IS NULL
  ) THEN RAISE EXCEPTION 'Itens ativos ausentes na origem: carteira mantida para revisão'; END IF;
  IF EXISTS (
    SELECT 1 FROM newline_private.fat_itens f
    JOIN jsonb_to_recordset(_itens) x(filial int, numero_nota bigint, serie_nota text, item_seq int)
      USING (filial, numero_nota, serie_nota, item_seq)
    WHERE f.company_id = _company
      AND (f.competencia <> _inicio OR f.cod_representante IS DISTINCT FROM _cod_representante)
  ) THEN RAISE EXCEPTION 'Item mudou de competência ou de representante: requer revisão'; END IF;

  _result := CASE WHEN jsonb_array_length(_itens) > 0
    THEN public.newline_svc_ingest_itens(_run, _company, _itens)
    ELSE jsonb_build_object('recebidos', 0, 'inseridos', 0, 'alterados', 0) END;

  SELECT count(*), COALESCE(sum(x.valor_mercadoria), 0) INTO _exp_n, _exp_v
    FROM jsonb_to_recordset(_itens) x(valor_mercadoria numeric);
  SELECT count(*), COALESCE(sum(valor_mercadoria), 0) INTO _n, _v FROM newline_private.fat_itens
    WHERE company_id = _company AND competencia = _inicio AND cod_representante = _cod_representante
      AND ausente_na_origem_em IS NULL;
  IF _n <> _exp_n OR _v <> _exp_v THEN
    RAISE EXCEPTION 'Divergência de quantidade ou valor (% / % esperados, % / % gravados): carteira revertida',
      _exp_n, _exp_v, _n, _v;
  END IF;
  RETURN _result || jsonb_build_object('cod_representante', _cod_representante, 'itens', _n, 'valor', _v);
END $$;
REVOKE ALL ON FUNCTION public.newline_svc_apply_month_rep(uuid, uuid, date, date, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.newline_svc_apply_month_rep(uuid, uuid, date, date, integer, jsonb) TO service_role;

COMMIT;

-- Verificação (somente leitura): duas linhas, ambas com security_definer = true.
SELECT p.oid::regprocedure AS funcao, p.prosecdef AS security_definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_executa
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN ('newline_solicitar_atualizacao', 'newline_svc_apply_month_rep');
