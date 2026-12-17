SELECT c.id AS ciclo_id,
  c.representative_id,
  r.nome AS representante,
  (m.representative_id IS NOT NULL) AS representante_ativo_integracao,
  c.client_id,
  c.cliente_key,
  c.razao_social,
  c.categoria AS categoria_no_ciclo,
  c.inicio,
  c.fim,
  (c.vinculo_confirmado_em IS NOT NULL) AS vinculo_confirmado,
  c.vinculo_confirmado_em,
  c.renovado_de,
  c.created_at
FROM public.performance_goal_cycles c
LEFT JOIN public.representatives r ON r.id = c.representative_id
LEFT JOIN public.newline_rep_map m
  ON m.representative_id = c.representative_id AND m.company_id = c.company_id AND m.ativo
WHERE c.company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7'
ORDER BY r.nome NULLS LAST, c.razao_social, c.inicio
