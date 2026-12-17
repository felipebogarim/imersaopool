-- AUDITORIA SOMENTE LEITURA: hierarquia das metas (gestor > IA registrada > mínimo em massa).
-- Não grava nada. Empresa Newline, representantes ativos na integração.
-- Competência de referência: mês atual (troque _ref para medir outro mês).
-- Conta METAS APLICÁVEIS (ciclo × família na competência), não registros técnicos.
WITH par AS (SELECT date_trunc('month', current_date)::date AS _ref),
ciclos AS (
  SELECT c.*, r.nome AS representante,
         (c.client_id IS NOT NULL AND c.vinculo_confirmado_em IS NOT NULL) AS vinculado
  FROM public.performance_goal_cycles c
  JOIN public.newline_rep_map m ON m.representative_id = c.representative_id AND m.company_id = c.company_id AND m.ativo
  JOIN public.representatives r ON r.id = c.representative_id, par
  WHERE c.company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7'
    AND par._ref BETWEEN date_trunc('month', c.inicio) AND date_trunc('month', c.fim)
), it AS (
  SELECT i.*, c.representante, c.vinculado, c.cliente_key,
    CASE
      WHEN i.origem IN ('gestor', 'representante') THEN 1
      WHEN i.origem = 'ia' AND btrim(i.comentario_gestor) = 'Meta mínima da categoria aplicada em massa (aguardando revisão).' THEN 3
      WHEN i.origem = 'ia' THEN 2
      ELSE 9
    END AS nivel,
    CASE
      WHEN i.origem = 'gestor' THEN 'gestor'
      WHEN i.origem = 'representante' THEN 'representante adotado'
      WHEN i.origem = 'ia' AND btrim(i.comentario_gestor) = 'Meta mínima da categoria aplicada em massa (aguardando revisão).' THEN 'mínimo em massa'
      WHEN i.origem = 'ia' AND i.comentario_gestor ILIKE 'Sugestão IA aceita no convite em massa%' THEN 'IA convite em massa'
      WHEN i.origem = 'ia' THEN 'IA painel'
      ELSE 'padrão'
    END AS tipo
  FROM public.performance_goal_items i JOIN ciclos c ON c.id = i.cycle_id, par
  WHERE i.meta_mensal IS NOT NULL
    AND date_trunc('month', i.vigente_desde) <= par._ref
    AND date_trunc('month', i.vigente_desde) >= date_trunc('month', c.inicio)
), aplicada AS (  -- uma meta por ciclo × família: menor nível, versão mais recente
  SELECT DISTINCT ON (cycle_id, familia) *
  FROM it WHERE nivel < 9
  ORDER BY cycle_id, familia, nivel, vigente_desde DESC
)
-- 1. Metas aplicáveis na competência, por tipo: quantas a regra anterior (19df211a) descartava
SELECT tipo,
  count(*) AS metas_aplicaveis,
  round(sum(meta_mensal)) AS soma_meta_mensal,
  count(*) FILTER (WHERE vinculado) AS em_ciclo_vinculado,
  count(*) FILTER (WHERE NOT vinculado) AS em_ciclo_sem_vinculo,
  count(*) FILTER (WHERE vinculado AND tipo <> 'gestor') AS descartadas_pela_regra_anterior
FROM aplicada GROUP BY tipo ORDER BY min(nivel), tipo;

-- Para os blocos 2 e 3, mantenha o WITH acima e troque o SELECT final por:
-- 2. Ciclos vinculados (clientes) por composição das fontes aplicadas
-- SELECT situacao, count(*) AS ciclos FROM (
--   SELECT cycle_id,
--     CASE WHEN bool_and(nivel = 1) THEN 'só gestor'
--          WHEN bool_or(nivel = 1) THEN 'misto: gestor + IA/mínimo'
--          WHEN bool_or(nivel = 2) THEN 'IA sem revisão (pode ter mínimo)'
--          ELSE 'só mínimo em massa' END AS situacao
--   FROM aplicada WHERE vinculado GROUP BY cycle_id) x
-- GROUP BY situacao ORDER BY situacao;
--
-- 3. Por representante e tipo (ciclos vinculados)
-- SELECT representante, tipo, count(*) AS metas, round(sum(meta_mensal)) AS soma
-- FROM aplicada WHERE vinculado GROUP BY 1, 2 ORDER BY 1, 2;
