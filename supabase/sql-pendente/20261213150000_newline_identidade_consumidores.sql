BEGIN;

CREATE OR REPLACE FUNCTION public.newline_svc_identidades_periodo(
  _company uuid, _rep uuid, _upload uuid
)
RETURNS TABLE (row_id uuid, cod_clientes integer[])
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT l.row_id, l.cod_clientes
  FROM newline_private.upload_row_links l
  JOIN public.rep_performance_rows r ON r.id = l.row_id AND r.upload_id = l.upload_id
  JOIN public.rep_performance_uploads u ON u.id = l.upload_id
  WHERE u.company_id = _company AND r.company_id = _company
    AND u.representative_id = _rep AND u.id = _upload AND u.origem = 'newline'
    AND l.status IN ('confirmada', 'grupo_confirmado', 'confirmada_sem_meta')
    AND cardinality(l.cod_clientes) > 0;
$$;

REVOKE ALL ON FUNCTION public.newline_svc_identidades_periodo(uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.newline_svc_identidades_periodo(uuid, uuid, uuid)
  TO service_role;

COMMIT;
