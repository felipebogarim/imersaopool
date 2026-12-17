SELECT cl.id AS client_id,
  coalesce(nullif(btrim(cl.razao_social), ''), cl.nome_fantasia) AS cliente,
  cl.nome_fantasia,
  cl.codigo_erp,
  cl.categoria::text AS categoria_cadastro_poolflux,
  cl.status::text AS status_cadastro,
  cl.representative_id,
  r.nome AS representante,
  (m.representative_id IS NOT NULL) AS representante_ativo_integracao,
  nc.codigo AS cod_newline,
  nc.status AS status_newline,
  nc.consolidador,
  nc.consolidador_nome,
  ncc.categoria AS categoria_erp_consolidador
FROM public.clients cl
LEFT JOIN public.representatives r ON r.id = cl.representative_id
LEFT JOIN public.newline_rep_map m
  ON m.representative_id = cl.representative_id AND m.company_id = cl.company_id AND m.ativo
LEFT JOIN newline_private.clientes nc
  ON nc.company_id = cl.company_id
 AND nc.codigo = CASE WHEN cl.codigo_erp ~ '^\s*[0-9]{1,9}\s*$' THEN btrim(cl.codigo_erp)::int END
LEFT JOIN newline_private.clientes ncc
  ON ncc.company_id = nc.company_id AND ncc.codigo = nc.consolidador
WHERE cl.company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7'
ORDER BY r.nome NULLS LAST, cliente
