-- PENDENTE DE AUTORIZAÇÃO: não é migration e não é aplicado automaticamente.
-- Aplicar no SQL Editor do Lovable Cloud somente após autorização, DEPOIS de
-- 20261216200000_newline_consolidador_corporativo.sql.
--
-- Regra definitiva (16/12/2026): faturamento corporativo consolida todas as notas pelo grupo oficial
-- do ERP; a Performance atribui cada nota ao representante registrado nela; metas ficam no
-- representante do ciclo. Esta função alimenta a aba Integração Newline → Consolidadores.
--
-- Mudança: cada cadastro do JSON passa a trazer "por_representante" = [{cod_representante, valor}],
-- a parte do faturamento de cada representante da nota (null = nota sem representante). A soma das
-- partes é exatamente o "valor" do cadastro (mesma agregação fat_cr), o que a tela usa para mostrar a
-- reconciliação. Correção de duplicidade: pedido de entrega futura com as duas pernas contava duas
-- vezes no faturado do consolidador; agora conta só a perna de faturamento, como na Performance
-- (newline_svc_fat_agregado, regra padrão). Tudo mais é idêntico à versão otimizada 20261211 (mesma assinatura, filtros,
-- ordem, permissões e regra de acesso: admin/gestor, nunca representante externo).
-- Substitui tanto a versão da migration 20261209230000 quanto a de 20261211 (aplicada ou não).
-- Não altera dados. Tudo numa transação; se a conferência falhar, nada muda.

BEGIN;

CREATE OR REPLACE FUNCTION public.newline_consolidadores(_cod_representante integer DEFAULT NULL, _somente_pendentes boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _company uuid := public.current_company_id();
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin_or_gestor(auth.uid()) OR public.is_external_rep(auth.uid()) THEN
    RAISE EXCEPTION 'Acesso negado';
  END IF;
  -- Restringe aos grupos pedidos (representante e/ou pendentes) ANTES de agregar o faturamento, que é
  -- lido uma vez só e pelo índice de cliente; nomes normalizados uma única vez.
  RETURN COALESCE((
    WITH grupos AS (
      SELECT consolidador, max(consolidador_nome) nome FROM newline_private.clientes
      WHERE company_id = _company GROUP BY consolidador HAVING count(*) > 1
    ), do_rep AS (
      SELECT DISTINCT c.consolidador
      FROM (SELECT DISTINCT cod_cliente FROM newline_private.fat_itens
            WHERE company_id = _company AND cod_representante = _cod_representante AND ausente_na_origem_em IS NULL) f
      JOIN newline_private.clientes c ON c.company_id = _company AND c.codigo = f.cod_cliente
      WHERE _cod_representante IS NOT NULL
    ), alvo AS MATERIALIZED (
      SELECT g.consolidador, g.nome, COALESCE(l.agrupamento, 'pendente') agrupamento, l.atualizado_em decidido_em
      FROM grupos g
      LEFT JOIN public.newline_client_links l ON l.company_id = _company AND l.cod_cliente = g.consolidador
      WHERE (NOT _somente_pendentes OR COALESCE(l.agrupamento, 'pendente') = 'pendente')
        AND (_cod_representante IS NULL OR g.consolidador IN (SELECT consolidador FROM do_rep))
    ), membros AS MATERIALIZED (
      SELECT c.* FROM newline_private.clientes c JOIN alvo a ON a.consolidador = c.consolidador WHERE c.company_id = _company
    ), pares AS MATERIALIZED (
      -- Entrega futura com as duas pernas (remessa + simples faturamento): conta só a de faturamento,
      -- a mesma regra de newline_svc_fat_agregado usada na Performance (sem duplicidade).
      SELECT filial, pedidos FROM newline_private.fat_itens
      WHERE company_id = _company AND entrega_futura IS NOT NULL AND ausente_na_origem_em IS NULL
      GROUP BY filial, pedidos HAVING count(DISTINCT entrega_futura) = 2
    ), fat_cr AS MATERIALIZED (
      SELECT f.cod_cliente, f.cod_representante, sum(f.valor_mercadoria) valor
      FROM newline_private.fat_itens f
      WHERE f.company_id = _company AND f.ausente_na_origem_em IS NULL AND f.cod_cliente IN (SELECT codigo FROM membros)
        AND NOT (f.entrega_futura = 'remessa'
                 AND EXISTS (SELECT 1 FROM pares p WHERE p.filial = f.filial AND p.pedidos = f.pedidos))
      GROUP BY f.cod_cliente, f.cod_representante
    ), fat AS (
      -- Total corporativo do cadastro (todas as notas) e a parte de cada representante da nota.
      SELECT cod_cliente, sum(valor) valor,
        jsonb_agg(jsonb_build_object('cod_representante', cod_representante, 'valor', valor)
          ORDER BY valor DESC, cod_representante NULLS LAST) por_rep
      FROM fat_cr GROUP BY cod_cliente
    ), grupo_reps AS (
      SELECT m.consolidador, array_agg(DISTINCT fc.cod_representante ORDER BY fc.cod_representante) reps
      FROM membros m JOIN fat_cr fc ON fc.cod_cliente = m.codigo
      WHERE fc.cod_representante IS NOT NULL GROUP BY m.consolidador
    ), linhas AS MATERIALIZED (
      SELECT DISTINCT newline_private.norm(w.razao_social) nome
      FROM public.rep_performance_uploads u JOIN public.rep_performance_rows w ON w.upload_id = u.id
      WHERE u.company_id = _company AND u.substituida_em IS NULL
    ), g AS (
      SELECT a.consolidador, a.nome, a.agrupamento, a.decidido_em,
        count(m.codigo) n_clientes, count(fa.cod_cliente) n_com_faturamento, COALESCE(sum(fa.valor), 0) valor,
        max(gp.reps) reps, newline_private.norm(a.nome) IN (SELECT nome FROM linhas) impacta,
        jsonb_agg(jsonb_build_object('codigo', m.codigo, 'razao', m.razao, 'fantasia', m.fantasia, 'cnpj', m.cnpj,
          'status', m.status, 'representante', m.nome_representante, 'valor', COALESCE(fa.valor, 0),
          'por_representante', COALESCE(fa.por_rep, '[]'::jsonb))
          ORDER BY fa.valor DESC NULLS LAST, m.codigo) membros
      FROM alvo a
      JOIN membros m ON m.consolidador = a.consolidador
      LEFT JOIN fat fa ON fa.cod_cliente = m.codigo
      LEFT JOIN grupo_reps gp ON gp.consolidador = a.consolidador
      GROUP BY a.consolidador, a.nome, a.agrupamento, a.decidido_em
    )
    SELECT jsonb_agg(jsonb_build_object('consolidador', g.consolidador, 'consolidador_nome', g.nome, 'agrupamento', g.agrupamento,
        'decidido_em', g.decidido_em, 'n_clientes', g.n_clientes, 'n_com_faturamento', g.n_com_faturamento, 'valor', g.valor,
        'representantes', to_jsonb(g.reps), 'impacta_performance', g.impacta,
        'membros', g.membros) ORDER BY g.impacta DESC, g.valor DESC)
    FROM g
  ), '[]'::jsonb);
END $$;

REVOKE ALL ON FUNCTION public.newline_consolidadores(integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.newline_consolidadores(integer, boolean) TO authenticated, service_role;

-- Conferência dentro da transação: uma única versão, a nova definição e as permissões.
DO $$
DECLARE _n int;
BEGIN
  SELECT count(*) INTO _n FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'newline_consolidadores';
  IF _n <> 1 THEN RAISE EXCEPTION 'Esperada 1 função newline_consolidadores, encontradas %', _n; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = 'public.newline_consolidadores(integer, boolean)'::regprocedure
      AND prosrc LIKE '%por_representante%' AND prosecdef) THEN
    RAISE EXCEPTION 'Definição com por_representante não encontrada';
  END IF;
  IF has_function_privilege('anon', 'public.newline_consolidadores(integer, boolean)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.newline_consolidadores(integer, boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Permissões inesperadas';
  END IF;
END $$;

COMMIT;

-- Verificação após o COMMIT (somente leitura).
SELECT p.oid::regprocedure AS funcao,
       p.prosrc LIKE '%por_representante%' AS por_representante,
       p.prosecdef AS security_definer,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_executa,
       NOT has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_bloqueado
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'newline_consolidadores';
