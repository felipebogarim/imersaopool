-- AUDITORIA (somente leitura): agrupamentos pelo código consolidador do ERP.
-- Não grava nada. Rodar cada bloco no SQL Editor do Lovable e salvar o resultado em CSV com o nome
-- indicado (A_panorama.csv, B_decisoes_sem_efeito.csv...).
-- Empresa Newline: c86498e0-be56-4ed4-a362-6cdfbf72eff7

-- A. Panorama do cadastro ERP (A_panorama.csv)
WITH c AS (
  SELECT *, (upper(btrim(COALESCE(grupo,''))) = 'CORPORATIVO' OR upper(btrim(COALESCE(categoria,''))) = 'CORPORATIVO') AS corp
  FROM newline_private.clientes WHERE company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7'
), g AS (SELECT consolidador, count(*) n, count(*) FILTER (WHERE corp) nc FROM c GROUP BY consolidador),
f AS (
  SELECT DISTINCT cod_cliente FROM newline_private.fat_itens
  WHERE company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7' AND ausente_na_origem_em IS NULL
)
SELECT
  (SELECT count(*) FROM c) AS cadastros,
  (SELECT count(*) FROM g) AS consolidadores,
  (SELECT count(*) FROM g WHERE n > 1) AS consolidadores_com_2_ou_mais,
  (SELECT count(*) FROM c WHERE corp) AS cadastros_corporativos,
  (SELECT count(*) FROM g WHERE n > 1 AND nc > 0 AND nc < n) AS grupos_mistos_com_corporativo,
  (SELECT count(*) FROM g WHERE n > 1 AND nc = n) AS grupos_so_corporativos,
  (SELECT count(*) FROM g WHERE NOT EXISTS (SELECT 1 FROM c c2 WHERE c2.codigo = g.consolidador)) AS consolidadores_sem_cadastro_proprio,
  (SELECT count(*) FROM f WHERE NOT EXISTS (SELECT 1 FROM c WHERE c.codigo = f.cod_cliente)) AS codigos_faturados_fora_do_cadastro;

-- B. Decisões manuais que a regra do consolidador deixa sem efeito (B_decisoes_sem_efeito.csv)
--    "individual_confirmado" ou "pendente" em consolidador com 2+ cadastros: a Performance passa a
--    somar o grupo. Faturamento oficial ago/2025 em diante.
WITH c AS (SELECT * FROM newline_private.clientes WHERE company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7'),
g AS (SELECT consolidador, count(*) n, max(consolidador_nome) nome FROM c GROUP BY consolidador HAVING count(*) > 1),
v AS (
  SELECT c.consolidador, c.codigo, sum(f.valor_mercadoria) valor
  FROM c JOIN newline_private.fat_itens f ON f.company_id = c.company_id AND f.cod_cliente = c.codigo AND f.ausente_na_origem_em IS NULL
  GROUP BY 1, 2
)
SELECT g.consolidador, g.nome, g.n AS cadastros, l.agrupamento AS decisao_atual, l.status,
  (SELECT count(*) FROM v WHERE v.consolidador = g.consolidador) AS cadastros_faturando,
  (SELECT round(sum(valor), 2) FROM v WHERE v.consolidador = g.consolidador) AS faturado_grupo,
  (SELECT round(sum(valor), 2) FROM v WHERE v.consolidador = g.consolidador AND v.codigo <> g.consolidador) AS faturado_outros_cadastros,
  l.observacao
FROM g LEFT JOIN public.newline_client_links l ON l.company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7' AND l.cod_cliente = g.consolidador
WHERE COALESCE(l.agrupamento, 'pendente') <> 'grupo_confirmado'
ORDER BY faturado_outros_cadastros DESC NULLS LAST, g.consolidador;

-- C. Vendas corporativas por consolidador (C_corporativo_por_grupo.csv)
WITH c AS (
  SELECT *, (upper(btrim(COALESCE(grupo,''))) = 'CORPORATIVO' OR upper(btrim(COALESCE(categoria,''))) = 'CORPORATIVO') AS corp
  FROM newline_private.clientes WHERE company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7'
)
SELECT c.consolidador, max(c.consolidador_nome) AS grupo,
  count(DISTINCT c.codigo) AS cadastros_corporativos,
  string_agg(DISTINCT c.codigo::text, ', ') AS codigos_corporativos,
  round(sum(f.valor_mercadoria) FILTER (WHERE f.competencia >= '2026-01-01'), 2) AS corporativo_2026,
  round(sum(f.valor_mercadoria), 2) AS corporativo_desde_ago25,
  string_agg(DISTINCT f.cod_representante::text, ', ') AS representantes_que_faturaram
FROM c LEFT JOIN newline_private.fat_itens f
  ON f.company_id = c.company_id AND f.cod_cliente = c.codigo AND f.ausente_na_origem_em IS NULL
WHERE c.corp
GROUP BY c.consolidador
ORDER BY corporativo_desde_ago25 DESC NULLS LAST;

-- D. Consolidadores faturados por mais de um representante (D_grupo_multi_rep.csv)
--    A Performance de cada representante soma só as próprias notas do grupo.
WITH c AS (SELECT * FROM newline_private.clientes WHERE company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7')
SELECT COALESCE(c.consolidador, f.cod_cliente) AS consolidador, max(c.consolidador_nome) AS grupo,
  f.cod_representante, round(sum(f.valor_mercadoria), 2) AS valor
FROM newline_private.fat_itens f LEFT JOIN c ON c.codigo = f.cod_cliente
WHERE f.company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7' AND f.ausente_na_origem_em IS NULL
  AND COALESCE(c.consolidador, f.cod_cliente) IN (
    SELECT COALESCE(c2.consolidador, f2.cod_cliente) FROM newline_private.fat_itens f2
    LEFT JOIN c c2 ON c2.codigo = f2.cod_cliente
    WHERE f2.company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7' AND f2.ausente_na_origem_em IS NULL
    GROUP BY 1 HAVING count(DISTINCT f2.cod_representante) > 1)
GROUP BY 1, 3 ORDER BY 1, 4 DESC;

-- E. Ciclos de metas que caem no mesmo consolidador para o mesmo representante (E_ciclos_mesmo_grupo.csv)
--    Na Performance, só a linha com o nome do próprio consolidador recebe o grupo; as demais ficam
--    em conflito. Decisão comercial: unificar as metas no cadastro do consolidador.
WITH c AS (SELECT * FROM newline_private.clientes WHERE company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7'),
cic AS (
  SELECT y.id, y.representative_id, y.razao_social, y.inicio, y.fim, cl.codigo_erp,
    nl.consolidador, nl.consolidador_nome,
    (nl.codigo = nl.consolidador) AS e_o_proprio_consolidador
  FROM public.performance_goal_cycles y
  JOIN public.clients cl ON cl.id = y.client_id
  JOIN c nl ON nl.codigo::text = ltrim(regexp_replace(COALESCE(cl.codigo_erp, ''), '\D', '', 'g'), '0')
  WHERE y.company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7' AND y.client_id IS NOT NULL
)
SELECT representative_id, consolidador, max(consolidador_nome) AS grupo, inicio, fim, count(*) AS ciclos,
  string_agg(razao_social || ' (' || codigo_erp || CASE WHEN e_o_proprio_consolidador THEN ', consolidador' ELSE '' END || ')', ' | ') AS ciclos_do_grupo
FROM cic GROUP BY representative_id, consolidador, inicio, fim HAVING count(*) > 1
ORDER BY representative_id, consolidador;

-- F. Cadastros PoolFlux do mesmo consolidador (F_poolflux_mesmo_grupo.csv)
WITH c AS (SELECT * FROM newline_private.clientes WHERE company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7')
SELECT nl.consolidador, max(nl.consolidador_nome) AS grupo, count(*) AS cadastros_poolflux,
  string_agg(cl.razao_social || ' (' || cl.codigo_erp || ')', ' | ' ORDER BY cl.codigo_erp) AS cadastros
FROM public.clients cl
JOIN c nl ON nl.codigo::text = ltrim(regexp_replace(COALESCE(cl.codigo_erp, ''), '\D', '', 'g'), '0')
WHERE cl.company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7'
GROUP BY nl.consolidador HAVING count(*) > 1
ORDER BY cadastros_poolflux DESC, nl.consolidador;

-- G. Reconciliação corporativo × representante (G_reconciliacao.csv)
--    Total corporativo do grupo (todas as notas) = soma das partes por representante da nota.
--    Entrega futura com as duas pernas conta só a de faturamento, como na Performance.
--    Esperado: 0 linhas com diferenca <> 0. Linhas com rep_nulo > 0 mostram notas sem representante
--    (entram no corporativo, em nenhuma Performance). Uma linha por consolidador com 2+ representantes.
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
