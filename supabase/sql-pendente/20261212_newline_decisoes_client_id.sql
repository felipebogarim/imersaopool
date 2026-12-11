-- PENDENTE DE AUTORIZAÇÃO: não é migration e não é aplicado automaticamente.
-- Leitura das decisões de vínculo pelo worker (canal assinado) com o client_id do vínculo explícito,
-- para que a geração de versões no VPS resolva vínculos confirmados como o servidor do app já faz
-- (src/lib/newline-vinculos.server.ts). Mesmo tipo de retorno (jsonb) e mesmo escopo por empresa:
-- quem lê sem client_id continua funcionando. Não altera dados.
BEGIN;
CREATE OR REPLACE FUNCTION public.newline_svc_decisoes(_company uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'cod_cliente', cod_cliente, 'client_id', client_id, 'status', status, 'agrupamento', agrupamento
  ) ORDER BY cod_cliente), '[]'::jsonb)
  FROM public.newline_client_links WHERE company_id = _company;
$$;
REVOKE ALL ON FUNCTION public.newline_svc_decisoes(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.newline_svc_decisoes(uuid) TO service_role;
COMMIT;

-- Conferência: deve listar client_id preenchido nos vínculos explícitos confirmados.
SELECT d->>'cod_cliente' AS cod_cliente, d->>'client_id' AS client_id, d->>'status' AS status
FROM jsonb_array_elements(public.newline_svc_decisoes('c86498e0-be56-4ed4-a362-6cdfbf72eff7')) d
WHERE d->>'client_id' IS NOT NULL LIMIT 20;
