SELECT i.id AS item_id,
  i.cycle_id AS ciclo_id,
  i.familia,
  i.meta_mensal,
  i.origem,
  CASE
    WHEN regexp_replace(coalesce(i.comentario_gestor, ''), '^\s+|\s+$', '', 'g')
         = 'Meta mínima da categoria aplicada em massa (aguardando revisão).' THEN 'minimo_massa'
    WHEN regexp_replace(coalesce(i.comentario_gestor, ''), '^\s+', '', 'g')
         LIKE 'Sugestão IA aceita no convite em massa%' THEN 'convite_massa'
  END AS marca,
  i.vigente_desde,
  i.created_at,
  i.updated_at
FROM public.performance_goal_items i
JOIN public.performance_goal_cycles c ON c.id = i.cycle_id
WHERE c.company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7'
ORDER BY i.cycle_id, i.familia, i.vigente_desde, i.created_at
