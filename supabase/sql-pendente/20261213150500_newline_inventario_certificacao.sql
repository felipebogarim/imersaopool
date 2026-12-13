BEGIN READ ONLY;
SET LOCAL statement_timeout = '25s';

WITH recortes AS (
  SELECT s.company_id, s.representative_id, m.cod_representante,
    g.competencia::date AS competencia
  FROM public.performance_data_source s
  JOIN public.newline_rep_map m ON m.company_id = s.company_id
    AND m.representative_id = s.representative_id AND m.ativo
  JOIN public.rep_performance_uploads u ON u.id = s.upload_newline_id
    AND u.company_id = s.company_id AND u.representative_id = s.representative_id
  CROSS JOIN LATERAL generate_series(
    date_trunc('month', u.periodo_inicio::timestamp),
    date_trunc('month', u.periodo_fim::timestamp), interval '1 month'
  ) g(competencia)
  WHERE s.fonte = 'newline'
)
SELECT c.*, e.id AS execucao_id, e.tipo, e.status, e.finalizado_em, e.resultado
FROM recortes c
LEFT JOIN LATERAL (
  SELECT r.id, r.tipo, r.status, r.finalizado_em, r.resultado
  FROM public.newline_sync_runs r
  WHERE r.company_id = c.company_id AND r.tipo <> 'homologacao'
    AND r.status IN ('executando', 'sucesso', 'parcial', 'erro')
    AND (r.cod_representante IS NULL OR r.cod_representante = c.cod_representante)
    AND r.competencia_inicio <= c.competencia
    AND r.competencia_fim >= c.competencia
  ORDER BY r.finalizado_em DESC NULLS FIRST, r.id DESC
  LIMIT 100
) e ON true
ORDER BY c.company_id, c.cod_representante, c.competencia, e.finalizado_em DESC NULLS FIRST;

ROLLBACK;
