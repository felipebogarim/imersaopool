-- 03 — CONFERÊNCIA (somente leitura). Rodar DEPOIS de 01 e 02. Não grava nada.
-- Total corporativo do grupo (todas as notas) = soma das partes por representante da nota.
-- Esperado: diferenca = 0 em todas as linhas. rep_nulo > 0 = notas sem representante
-- (entram no corporativo, em nenhuma Performance). Empresa Newline: c86498e0-be56-4ed4-a362-6cdfbf72eff7
WITH c AS (SELECT codigo, consolidador FROM newline_private.clientes WHERE company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7'),
pares AS (
  SELECT filial, pedidos FROM newline_private.fat_itens
  WHERE company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7' AND entrega_futura IS NOT NULL AND ausente_na_origem_em IS NULL
  GROUP BY filial, pedidos HAVING count(DISTINCT entrega_futura) = 2
),
f AS (
  SELECT COALESCE(c.consolidador, f.cod_cliente) AS consolidador, f.cod_representante, f.valor_mercadoria
  FROM newline_private.fat_itens f LEFT JOIN c ON c.codigo = f.cod_cliente
  WHERE f.company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7' AND f.ausente_na_origem_em IS NULL
    AND f.competencia >= DATE '2025-08-01'
    AND NOT (f.entrega_futura = 'remessa'
             AND EXISTS (SELECT 1 FROM pares p WHERE p.filial = f.filial AND p.pedidos = f.pedidos))
),
partes AS (SELECT consolidador, cod_representante, sum(valor_mercadoria) AS valor FROM f GROUP BY 1, 2),
total AS (SELECT consolidador, sum(valor_mercadoria) AS total FROM f GROUP BY 1)
SELECT t.consolidador, t.total AS total_corporativo, sum(p.valor) AS soma_por_representante,
  t.total - sum(p.valor) AS diferenca,
  count(p.cod_representante) AS representantes,
  COALESCE(sum(p.valor) FILTER (WHERE p.cod_representante IS NULL), 0) AS rep_nulo,
  string_agg(COALESCE(p.cod_representante::text, 'sem rep') || ': ' || round(p.valor, 2), ' | ' ORDER BY p.valor DESC) AS partes
FROM total t JOIN partes p USING (consolidador)
GROUP BY t.consolidador, t.total
HAVING count(*) > 1 OR t.total <> sum(p.valor)
ORDER BY abs(t.total - sum(p.valor)) DESC, t.total DESC;
