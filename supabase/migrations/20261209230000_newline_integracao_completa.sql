-- Integração Newline — carga integral (todos os representantes, clientes, documentos e períodos).
-- Complementa 20261209220000_newline_integration.sql. Não ativa sincronização nem troca fontes.

-- ---------------------------------------------------------------------------
-- 1. Vínculo automático de representantes (só quando inequívoco)
-- ---------------------------------------------------------------------------
-- Critérios, nesta ordem, exigindo um único candidato:
--   a) nome na Newline = nome ou razão da representação (campo representacao) no PoolFlux;
--   b) clientes do PoolFlux com cod_representante = código e representative_id preenchido apontam
--      todos para o mesmo representante;
--   c) carteira das planilhas: os clientes do PoolFlux com esse cod_representante aparecem (por razão
--      social ou fantasia) nas linhas de uploads manuais ativos de um único representante, com pelo
--      menos 3 clientes casados, e de nenhum outro.
-- O candidato não pode já ter outro código ativo. Vínculos existentes nunca são alterados.
CREATE OR REPLACE FUNCTION newline_private.norm(_t text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT btrim(regexp_replace(upper(translate(COALESCE(_t, ''),
    'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC')), '[^A-Z0-9&]+', ' ', 'g'));
$$;

ALTER TABLE public.newline_rep_map ADD COLUMN IF NOT EXISTS criterio text NOT NULL DEFAULT 'manual';

-- Classificação dos códigos de representação da Newline. Carteiras internas, atendimento direto e
-- funcionários não são representantes comerciais: nunca são ligados automaticamente a uma pessoa,
-- e o vínculo manual exige reclassificar o código antes.
CREATE TABLE IF NOT EXISTS public.newline_rep_codigos (
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  cod_representante integer NOT NULL,
  nome text,
  tipo text NOT NULL DEFAULT 'representante'
    CHECK (tipo IN ('representante','carteira_interna','atendimento_direto','funcionarios','outro')),
  tipo_definido_por text NOT NULL DEFAULT 'automatico' CHECK (tipo_definido_por IN ('automatico','manual')),
  atualizado_por uuid,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, cod_representante)
);
ALTER TABLE public.newline_rep_codigos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.newline_rep_codigos FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.newline_rep_codigos FROM authenticated;
GRANT SELECT ON public.newline_rep_codigos TO authenticated;
GRANT ALL ON public.newline_rep_codigos TO service_role;
DROP POLICY IF EXISTS newline_rep_codigos_select ON public.newline_rep_codigos;
CREATE POLICY newline_rep_codigos_select ON public.newline_rep_codigos FOR SELECT TO authenticated
  USING (company_id = public.current_company_id() AND public.is_admin_or_gestor(auth.uid()));
DROP POLICY IF EXISTS block_external_rep ON public.newline_rep_codigos;
CREATE POLICY block_external_rep ON public.newline_rep_codigos AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT NOT public.is_external_rep(auth.uid()))) WITH CHECK ((SELECT NOT public.is_external_rep(auth.uid())));

CREATE OR REPLACE FUNCTION newline_private.tipo_por_nome(_nome text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN newline_private.norm(_nome) LIKE '%CARTEIRA INTERNA%' THEN 'carteira_interna'
    WHEN newline_private.norm(_nome) LIKE '%ATENDIMENTO DIRETO%' THEN 'atendimento_direto'
    WHEN newline_private.norm(_nome) LIKE '%FUNCIONARI%' THEN 'funcionarios'
    ELSE 'representante' END;
$$;

-- Registra os códigos novos e atualiza nome/tipo automáticos; classificação manual nunca é alterada.
CREATE OR REPLACE FUNCTION public.newline_svc_classificar_reps(_company uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _n integer;
BEGIN
  INSERT INTO public.newline_rep_codigos (company_id, cod_representante, nome, tipo)
  SELECT _company, f.cod_representante, max(f.nome_representante), newline_private.tipo_por_nome(max(f.nome_representante))
  FROM newline_private.fat_itens f
  WHERE f.company_id = _company AND f.cod_representante IS NOT NULL
  GROUP BY f.cod_representante
  ON CONFLICT (company_id, cod_representante) DO UPDATE
    SET nome = EXCLUDED.nome,
        tipo = CASE WHEN newline_rep_codigos.tipo_definido_por = 'manual' THEN newline_rep_codigos.tipo ELSE EXCLUDED.tipo END,
        atualizado_em = CASE WHEN newline_rep_codigos.nome IS DISTINCT FROM EXCLUDED.nome
                               OR (newline_rep_codigos.tipo_definido_por = 'automatico' AND newline_rep_codigos.tipo <> EXCLUDED.tipo)
                             THEN now() ELSE newline_rep_codigos.atualizado_em END;
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END $$;

CREATE OR REPLACE FUNCTION public.newline_set_rep_tipo(_cod_representante integer, _tipo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _company uuid := newline_private.exigir_admin();
BEGIN
  IF _tipo NOT IN ('representante','carteira_interna','atendimento_direto','funcionarios','outro') THEN
    RAISE EXCEPTION 'Tipo inválido';
  END IF;
  UPDATE public.newline_rep_codigos SET tipo = _tipo, tipo_definido_por = 'manual', atualizado_por = auth.uid(), atualizado_em = now()
  WHERE company_id = _company AND cod_representante = _cod_representante;
  IF NOT FOUND THEN RAISE EXCEPTION 'Código de representação não encontrado'; END IF;
  -- deixar de ser representante desliga o vínculo ativo (o histórico do vínculo permanece na linha, inativa)
  IF _tipo <> 'representante' THEN
    UPDATE public.newline_rep_map SET ativo = false, atualizado_por = auth.uid(), atualizado_em = now()
    WHERE company_id = _company AND cod_representante = _cod_representante AND ativo;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.newline_set_rep_tipo(integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.newline_set_rep_tipo(integer, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.newline_svc_auto_map_reps(_company uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _r record; _cands uuid[]; _crit text; _n int; _map jsonb := '[]'::jsonb; _pend jsonb := '[]'::jsonb;
  _nao_rep jsonb;
BEGIN
  PERFORM public.newline_svc_classificar_reps(_company);
  SELECT COALESCE(jsonb_agg(jsonb_build_object('cod', cod_representante, 'nome', nome, 'tipo', tipo) ORDER BY nome), '[]'::jsonb)
    INTO _nao_rep FROM public.newline_rep_codigos WHERE company_id = _company AND tipo <> 'representante';
  FOR _r IN
    SELECT k.cod_representante AS cod, k.nome
    FROM public.newline_rep_codigos k
    WHERE k.company_id = _company AND k.tipo = 'representante'
      AND NOT EXISTS (SELECT 1 FROM public.newline_rep_map m WHERE m.company_id = _company AND m.cod_representante = k.cod_representante)
  LOOP
    _crit := NULL;
    SELECT array_agg(p.id) INTO _cands FROM public.representatives p
      WHERE p.company_id = _company AND newline_private.norm(_r.nome) <> ''
        AND newline_private.norm(_r.nome) IN (newline_private.norm(p.nome), newline_private.norm(p.representacao));
    IF array_length(_cands, 1) = 1 THEN _crit := 'nome_identico'; END IF;
    IF _crit IS NULL THEN
      SELECT array_agg(DISTINCT c.representative_id) INTO _cands FROM public.clients c
        WHERE c.company_id = _company AND btrim(c.cod_representante) = _r.cod::text AND c.representative_id IS NOT NULL;
      IF array_length(_cands, 1) = 1 THEN _crit := 'clientes_vinculados'; END IF;
    END IF;
    IF _crit IS NULL THEN
      WITH nomes AS (
        SELECT DISTINCT c.id, n.nome FROM public.clients c,
          LATERAL (VALUES (newline_private.norm(c.razao_social)), (newline_private.norm(c.nome_fantasia))) n(nome)
        WHERE c.company_id = _company AND btrim(c.cod_representante) = _r.cod::text AND n.nome <> ''
      ), casados AS (
        SELECT u.representative_id, count(DISTINCT nm.id) n
        FROM public.rep_performance_uploads u
        JOIN public.rep_performance_rows w ON w.upload_id = u.id
        JOIN nomes nm ON nm.nome = newline_private.norm(w.razao_social)
        WHERE u.company_id = _company AND u.substituida_em IS NULL AND COALESCE(u.origem, 'manual') <> 'newline'
        GROUP BY u.representative_id
      )
      SELECT array_agg(representative_id), max(n) INTO _cands, _n FROM casados;
      IF array_length(_cands, 1) = 1 AND _n >= 3 THEN
        _crit := 'carteira_performance';
      END IF;
    END IF;
    IF _crit IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.newline_rep_map m WHERE m.representative_id = _cands[1] AND m.ativo) THEN
      INSERT INTO public.newline_rep_map (company_id, cod_representante, representative_id, ativo, criterio)
      VALUES (_company, _r.cod, _cands[1], true, _crit);
      _map := _map || jsonb_build_object('cod', _r.cod, 'nome', _r.nome, 'representative_id', _cands[1], 'criterio', _crit);
    ELSE
      _pend := _pend || jsonb_build_object('cod', _r.cod, 'nome', _r.nome, 'candidatos', COALESCE(array_length(_cands, 1), 0));
    END IF;
  END LOOP;
  RETURN jsonb_build_object('vinculados', _map, 'pendentes', _pend, 'nao_representantes', _nao_rep);
END $$;

-- Vínculo feito ou corrigido pelo administrador passa a constar como manual
CREATE OR REPLACE FUNCTION public.newline_set_rep_map(_cod_representante integer, _representative_id uuid, _ativo boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _company uuid := newline_private.exigir_admin();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.representatives WHERE id = _representative_id AND company_id = _company) THEN
    RAISE EXCEPTION 'Representante de outra empresa';
  END IF;
  IF _ativo AND EXISTS (SELECT 1 FROM public.newline_rep_codigos WHERE company_id = _company
                        AND cod_representante = _cod_representante AND tipo <> 'representante') THEN
    RAISE EXCEPTION 'Este código é carteira interna, atendimento direto ou funcionários: reclassifique como representante antes de vincular';
  END IF;
  IF _ativo AND EXISTS (SELECT 1 FROM public.newline_rep_map WHERE representative_id = _representative_id AND ativo
                        AND NOT (company_id = _company AND cod_representante = _cod_representante)) THEN
    RAISE EXCEPTION 'Este representante já está vinculado a outro código Newline';
  END IF;
  INSERT INTO public.newline_rep_map (company_id, cod_representante, representative_id, ativo, atualizado_por, criterio)
  VALUES (_company, _cod_representante, _representative_id, _ativo, auth.uid(), 'manual')
  ON CONFLICT (company_id, cod_representante) DO UPDATE
    SET representative_id = EXCLUDED.representative_id, ativo = EXCLUDED.ativo, atualizado_por = auth.uid(),
        atualizado_em = now(), criterio = 'manual';
END $$;

-- ---------------------------------------------------------------------------
-- 2. Totais gravados (para a conferência automática contra a origem)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.newline_svc_totais(_company uuid, _inicio date, _fim date)
RETURNS TABLE (cod_representante integer, competencia date, itens bigint, notas bigint, valor numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, newline_private AS $$
  SELECT cod_representante, competencia, count(*), count(DISTINCT (filial, numero_nota, serie_nota)), sum(valor_mercadoria)
  FROM newline_private.fat_itens
  WHERE company_id = _company AND dt_emissao_nf BETWEEN _inicio AND _fim AND ausente_na_origem_em IS NULL
  GROUP BY cod_representante, competencia;
$$;

-- ---------------------------------------------------------------------------
-- 3. Faturamento integral da carteira de um representante (independe de upload/metas)
-- ---------------------------------------------------------------------------
-- Mostra o total faturado, quanto está vinculado a linhas da Performance ativa, quanto depende de
-- decisão de agrupamento e as exceções sem família, para não apresentar parcial como integral.
DROP FUNCTION IF EXISTS public.get_newline_carteira(uuid, date, date);
CREATE OR REPLACE FUNCTION public.get_newline_carteira(_representative_id uuid, _inicio date, _fim date, _upload_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, newline_private, performance_private AS $$
DECLARE _uid uuid := auth.uid(); _company uuid; _cods int[]; _regra text; _upload uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Não autenticado'; END IF;
  SELECT company_id INTO _company FROM public.representatives WHERE id = _representative_id;
  IF _company IS NULL THEN RAISE EXCEPTION 'Representante não encontrado'; END IF;
  IF NOT (_company = public.current_company_id() AND public.is_admin_or_gestor(_uid)
          AND NOT public.is_external_rep(_uid)) THEN
    RAISE EXCEPTION 'Acesso negado';
  END IF;
  SELECT array_agg(cod_representante) INTO _cods FROM public.newline_rep_map WHERE representative_id = _representative_id AND ativo;
  IF _cods IS NULL THEN RETURN jsonb_build_object('vinculado', false); END IF;
  SELECT COALESCE(regra_entrega_futura, 'faturamento') INTO _regra FROM public.newline_config WHERE company_id = _company;
  _regra := COALESCE(_regra, 'faturamento');
  IF _upload_id IS NOT NULL THEN
    SELECT u.id INTO _upload FROM public.rep_performance_uploads u
      WHERE u.id = _upload_id AND u.representative_id = _representative_id AND u.origem = 'newline';
  ELSE
    SELECT s.upload_newline_id INTO _upload FROM public.performance_data_source s
      JOIN public.rep_performance_uploads u ON u.id = s.upload_newline_id AND u.substituida_em IS NULL
      WHERE s.representative_id = _representative_id AND s.fonte = 'newline';
  END IF;

  RETURN (
    WITH base AS (
      SELECT a.cod_cliente, a.competencia, a.familia, a.valor
      FROM unnest(_cods) AS c(cod), LATERAL public.newline_svc_fat_agregado(_company, c.cod, _inicio, _fim, _regra) a
    ), linhas AS (
      SELECT DISTINCT unnest(l.cod_clientes) AS cod FROM newline_private.upload_row_links l
      WHERE l.upload_id = _upload AND l.status IN ('confirmada','grupo_confirmado','confirmada_sem_meta')
    ), pend AS (
      SELECT DISTINCT c.codigo AS cod FROM newline_private.clientes c
      WHERE c.company_id = _company AND c.consolidador IN (
        SELECT consolidador FROM newline_private.clientes WHERE company_id = _company GROUP BY consolidador HAVING count(*) > 1)
        AND NOT EXISTS (SELECT 1 FROM public.newline_client_links k WHERE k.company_id = _company AND k.cod_cliente = c.consolidador AND k.agrupamento <> 'pendente')
    ), cls AS (
      SELECT b.*, CASE WHEN b.cod_cliente IN (SELECT cod FROM linhas) THEN 'vinculado'
                       WHEN b.cod_cliente IN (SELECT cod FROM pend) THEN 'pendente_agrupamento'
                       ELSE 'sem_linha' END AS situacao
      FROM base b
    )
    SELECT jsonb_build_object(
      'vinculado', true,
      'codigos_newline', to_jsonb(_cods),
      'upload_referencia', _upload,
      'regra_entrega_futura', _regra,
      'total', COALESCE((SELECT sum(valor) FROM cls), 0),
      'por_situacao', COALESCE((SELECT jsonb_object_agg(situacao, v) FROM (SELECT situacao, sum(valor) v FROM cls GROUP BY situacao) x), '{}'::jsonb),
      'sem_familia', COALESCE((SELECT sum(valor) FROM cls WHERE familia IS NULL), 0),
      'mensal', COALESCE((SELECT jsonb_object_agg(comp, fams) FROM (
          SELECT to_char(competencia, 'YYYY-MM') comp, jsonb_object_agg(COALESCE(familia, 'SEM FAMÍLIA'), v) fams
          FROM (SELECT competencia, familia, sum(valor) v FROM cls GROUP BY competencia, familia) y GROUP BY competencia) z), '{}'::jsonb),
      'clientes', (SELECT count(DISTINCT cod_cliente) FROM cls),
      'sem_familia_portfolio', COALESCE((SELECT jsonb_object_agg(p, v) FROM (
          SELECT COALESCE(f.portfolio, '(vazio)') p, sum(f.valor_mercadoria) v FROM newline_private.fat_itens f
          WHERE f.company_id = _company AND f.cod_representante = ANY(_cods) AND f.familia IS NULL AND f.ausente_na_origem_em IS NULL
            AND f.competencia BETWEEN date_trunc('month', _inicio)::date AND _fim GROUP BY 1) w), '{}'::jsonb)
    ));
END $$;
REVOKE ALL ON FUNCTION public.get_newline_carteira(uuid, date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_newline_carteira(uuid, date, date, uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Panorama administrativo ampliado (contagens e totais da base inteira)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.newline_admin_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _company uuid := public.current_company_id();
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin_or_gestor(auth.uid()) THEN RAISE EXCEPTION 'Acesso negado'; END IF;
  RETURN jsonb_build_object(
    'config', (SELECT to_jsonb(c) FROM public.newline_config c WHERE c.company_id = _company),
    'itens', (SELECT jsonb_build_object('total', count(*), 'ausentes', count(*) FILTER (WHERE ausente_na_origem_em IS NOT NULL),
                'notas', count(DISTINCT (filial, numero_nota, serie_nota)) FILTER (WHERE ausente_na_origem_em IS NULL),
                'valor', COALESCE(sum(valor_mercadoria) FILTER (WHERE ausente_na_origem_em IS NULL), 0),
                'valor_sem_familia', COALESCE(sum(valor_mercadoria) FILTER (WHERE ausente_na_origem_em IS NULL AND familia IS NULL), 0),
                'competencia_min', min(competencia), 'competencia_max', max(competencia), 'atualizado_em', max(atualizado_em))
              FROM newline_private.fat_itens WHERE company_id = _company),
    'clientes', (SELECT count(*) FROM newline_private.clientes WHERE company_id = _company),
    'consolidadores', (SELECT count(DISTINCT consolidador) FROM newline_private.clientes WHERE company_id = _company),
    'representantes_newline', COALESCE((SELECT jsonb_agg(jsonb_build_object('cod_representante', x.cod_representante, 'nome', x.nome,
                'itens', x.itens, 'valor', x.valor, 'representative_id', m.representative_id, 'criterio', m.criterio,
                'tipo', COALESCE(k.tipo, newline_private.tipo_por_nome(x.nome)), 'tipo_definido_por', k.tipo_definido_por,
                'clientes', x.clientes) ORDER BY x.valor DESC)
              FROM (SELECT cod_representante, max(nome_representante) nome, count(*) itens, sum(valor_mercadoria) valor,
                           count(DISTINCT cod_cliente) clientes FROM newline_private.fat_itens
                    WHERE company_id = _company AND cod_representante IS NOT NULL AND ausente_na_origem_em IS NULL GROUP BY cod_representante) x
              LEFT JOIN public.newline_rep_map m ON m.company_id = _company AND m.cod_representante = x.cod_representante AND m.ativo
              LEFT JOIN public.newline_rep_codigos k ON k.company_id = _company AND k.cod_representante = x.cod_representante), '[]'::jsonb),
    'ultima_execucao', (SELECT jsonb_build_object('tipo', tipo, 'status', status, 'iniciado_em', iniciado_em, 'finalizado_em', finalizado_em)
              FROM public.newline_sync_runs WHERE company_id = _company AND status NOT IN ('solicitada') ORDER BY COALESCE(iniciado_em, solicitado_em) DESC LIMIT 1),
    'ultima_sincronizacao_ok', (SELECT max(finalizado_em) FROM public.newline_sync_runs WHERE company_id = _company AND status = 'sucesso'),
    'execucao_pendente', EXISTS (SELECT 1 FROM public.newline_sync_runs WHERE company_id = _company AND status IN ('solicitada','executando')),
    'uploads', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', u.id, 'representative_id', u.representative_id, 'periodo_label', u.periodo_label,
                'ativo', u.substituida_em IS NULL, 'criado_em', u.created_at, 'base_upload_id', m.base_upload_id, 'modalidade', m.modalidade,
                'comparacao', m.comparacao - 'maiores_diferencas', 'linhas_por_status', m.diagnostico->'linhas_por_status') ORDER BY u.created_at DESC)
              FROM public.rep_performance_uploads u JOIN newline_private.upload_meta m ON m.upload_id = u.id
              WHERE u.company_id = _company AND u.origem = 'newline'), '[]'::jsonb));
END $$;

-- Agrupamentos (consolidadores com mais de um cadastro) com os dados para decidir em poucos cliques:
-- membros com código ERP, CNPJ, razão, fantasia, situação, representante e valor faturado; total do grupo,
-- representantes envolvidos e se o nome do grupo é linha de alguma planilha ativa (impacta a Performance).
DROP FUNCTION IF EXISTS public.newline_consolidadores(integer);
CREATE OR REPLACE FUNCTION public.newline_consolidadores(_cod_representante integer DEFAULT NULL, _somente_pendentes boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _company uuid := public.current_company_id();
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin_or_gestor(auth.uid()) OR public.is_external_rep(auth.uid()) THEN
    RAISE EXCEPTION 'Acesso negado';
  END IF;
  RETURN COALESCE((
    WITH grupos AS (
      SELECT consolidador FROM newline_private.clientes WHERE company_id = _company GROUP BY consolidador HAVING count(*) > 1
    ), fat AS (
      SELECT f.cod_cliente, sum(f.valor_mercadoria) valor
      FROM newline_private.fat_itens f WHERE f.company_id = _company AND f.ausente_na_origem_em IS NULL GROUP BY f.cod_cliente
    ), grupo_reps AS (
      SELECT c.consolidador, array_agg(DISTINCT f.cod_representante ORDER BY f.cod_representante) reps
      FROM newline_private.clientes c
      JOIN newline_private.fat_itens f ON f.company_id = c.company_id AND f.cod_cliente = c.codigo AND f.ausente_na_origem_em IS NULL
      WHERE c.company_id = _company AND c.consolidador IN (SELECT consolidador FROM grupos) AND f.cod_representante IS NOT NULL
      GROUP BY c.consolidador
    ), linhas AS (
      SELECT DISTINCT newline_private.norm(w.razao_social) nome
      FROM public.rep_performance_uploads u JOIN public.rep_performance_rows w ON w.upload_id = u.id
      WHERE u.company_id = _company AND u.substituida_em IS NULL
    ), g AS (
      SELECT c.consolidador, max(c.consolidador_nome) nome, COALESCE(max(l.agrupamento), 'pendente') agrupamento,
        max(l.atualizado_em) decidido_em, count(*) n_clientes, count(fa.cod_cliente) n_com_faturamento,
        COALESCE(sum(fa.valor), 0) valor,
        max(gp.reps) reps,
        jsonb_agg(jsonb_build_object('codigo', c.codigo, 'razao', c.razao, 'fantasia', c.fantasia, 'cnpj', c.cnpj,
          'status', c.status, 'representante', c.nome_representante, 'valor', COALESCE(fa.valor, 0))
          ORDER BY fa.valor DESC NULLS LAST, c.codigo) membros
      FROM newline_private.clientes c
      JOIN grupos gr ON gr.consolidador = c.consolidador
      LEFT JOIN fat fa ON fa.cod_cliente = c.codigo
      LEFT JOIN grupo_reps gp ON gp.consolidador = c.consolidador
      LEFT JOIN public.newline_client_links l ON l.company_id = c.company_id AND l.cod_cliente = c.consolidador
      WHERE c.company_id = _company
      GROUP BY c.consolidador
    )
    SELECT jsonb_agg(jsonb_build_object('consolidador', g.consolidador, 'consolidador_nome', g.nome, 'agrupamento', g.agrupamento,
        'decidido_em', g.decidido_em, 'n_clientes', g.n_clientes, 'n_com_faturamento', g.n_com_faturamento, 'valor', g.valor,
        'representantes', to_jsonb(g.reps), 'impacta_performance', newline_private.norm(g.nome) IN (SELECT nome FROM linhas),
        'membros', g.membros) ORDER BY (newline_private.norm(g.nome) IN (SELECT nome FROM linhas)) DESC, g.valor DESC)
    FROM g
    WHERE (NOT _somente_pendentes OR g.agrupamento = 'pendente')
      AND (_cod_representante IS NULL OR _cod_representante = ANY(g.reps))
  ), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.newline_consolidadores(integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.newline_consolidadores(integer, boolean) TO authenticated, service_role;

DO $$
DECLARE fn text;
BEGIN
  FOR fn IN SELECT format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid))
            FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname LIKE 'newline\_svc\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION newline_private.norm(text) FROM PUBLIC, anon, authenticated;

-- Carga histórica completa como tipo próprio de execução
ALTER TABLE public.newline_sync_runs DROP CONSTRAINT IF EXISTS newline_sync_runs_tipo_check;
ALTER TABLE public.newline_sync_runs ADD CONSTRAINT newline_sync_runs_tipo_check
  CHECK (tipo IN ('automatica','manual','reprocessamento','homologacao','carga_completa'));
REVOKE ALL ON FUNCTION newline_private.tipo_por_nome(text) FROM PUBLIC, anon, authenticated;
