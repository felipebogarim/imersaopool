-- Recria só newline_svc_monthly_goals (definida em 20261211145000_newline_incremental.sql, ausente no
-- banco: a VPS recebe "Could not find the function"). Somente leitura; idempotente; acesso só service_role.
-- Só metas efetivamente vigentes no ciclo que contém a competência.
-- Em nomes duplicados ou ciclos sobrepostos, a meta permanece pendente.
CREATE OR REPLACE FUNCTION public.newline_svc_monthly_goals(_upload_id uuid, _competencia date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH base AS (
    SELECT u.company_id, u.representative_id, r.ordem, upper(btrim(r.razao_social)) AS chave,
      count(*) OVER (PARTITION BY upper(btrim(r.razao_social))) AS n
    FROM public.rep_performance_uploads u
    JOIN public.rep_performance_rows r ON r.upload_id = u.id
    WHERE u.id = _upload_id AND u.origem <> 'newline'
      AND _competencia = date_trunc('month', _competencia)::date
  ), ciclos AS (
    SELECT b.ordem, c.id, c.company_id, count(*) OVER (PARTITION BY b.ordem) AS n
    FROM base b JOIN public.performance_goal_cycles c ON c.company_id = b.company_id
      AND c.representative_id = b.representative_id AND c.cliente_key = b.chave
      AND _competencia BETWEEN c.inicio AND c.fim
    WHERE b.n = 1
  ), vigentes AS (
    SELECT DISTINCT ON (c.ordem, i.familia) c.ordem, i.familia, i.meta_mensal
    FROM ciclos c JOIN public.performance_goal_items i ON i.cycle_id = c.id AND i.company_id = c.company_id
    WHERE c.n = 1 AND i.vigente_desde <= _competencia
    ORDER BY c.ordem, i.familia, i.vigente_desde DESC
  ), linhas AS (
    SELECT ordem, jsonb_object_agg(familia, meta_mensal) AS metas
    FROM vigentes WHERE meta_mensal IS NOT NULL GROUP BY ordem
  )
  SELECT COALESCE(jsonb_object_agg(ordem, metas), '{}') FROM linhas;
$$;

REVOKE ALL ON FUNCTION public.newline_svc_monthly_goals(uuid,date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.newline_svc_monthly_goals(uuid,date) TO service_role;

-- Atualiza o cache de esquema da API para a função ficar disponível imediatamente.
NOTIFY pgrst, 'reload schema';
