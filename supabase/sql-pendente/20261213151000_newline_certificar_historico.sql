-- Roteiro transacional. Preencher apenas com evidências aprovadas e comparáveis.
-- Executar primeiro com ROLLBACK. A gravação exige autorização explícita e COMMIT.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

CREATE TEMP TABLE cert_recorte (
  empresa uuid NOT NULL,
  rep integer NOT NULL,
  competencia date NOT NULL CHECK (extract(day FROM competencia) = 1),
  extraido_em timestamptz NOT NULL,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  quantidade_verificada boolean NOT NULL CHECK (quantidade_verificada),
  PRIMARY KEY (empresa, rep, competencia)
) ON COMMIT DROP;

-- Carregar cert_recorte e cert_origem na mesma sessão. Cada recorte exige extração completa,
-- verificação de quantidade em evidência independente e resolução das duplicidades da view.
-- O espelho fat_itens não guarda a quantidade. Não declarar quantidade_verificada sem prova.
CREATE TEMP TABLE cert_origem (
  empresa uuid NOT NULL,
  rep integer NOT NULL,
  competencia date NOT NULL,
  filial integer NOT NULL,
  numero_nota bigint NOT NULL,
  serie_nota text NOT NULL,
  item_seq integer NOT NULL,
  cod_cliente integer,
  familia text,
  valor_mercadoria numeric(18,2) NOT NULL,
  valor_total numeric(18,2),
  tipo_doc integer NOT NULL,
  tipo_pedido integer NOT NULL,
  entrega_futura text,
  PRIMARY KEY (empresa, filial, numero_nota, serie_nota, item_seq),
  FOREIGN KEY (empresa, rep, competencia) REFERENCES cert_recorte
) ON COMMIT DROP;

-- Inserir aqui a transcrição autorizada do manifesto e todos os itens de origem dos recortes.

-- Impede corrida com gravações de faturamento ou alteração do estado de execuções na validação.
LOCK TABLE public.newline_sync_runs IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE newline_private.fat_itens IN SHARE MODE;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cert_recorte) THEN
    RAISE EXCEPTION 'Manifesto de certificação vazio';
  END IF;
  IF EXISTS (
    SELECT 1 FROM cert_recorte r
    WHERE r.competencia >= date_trunc('month', now() AT TIME ZONE 'UTC')::date
      OR r.extraido_em > now() OR r.extraido_em < now() - interval '24 hours'
      OR NOT EXISTS (
        SELECT 1 FROM public.newline_rep_map m JOIN public.performance_data_source s
          ON s.representative_id = m.representative_id AND s.company_id = m.company_id
        WHERE m.company_id = r.empresa AND m.cod_representante = r.rep AND m.ativo AND s.fonte = 'newline'
      )
      OR EXISTS (
        SELECT 1 FROM public.newline_sync_runs x
        WHERE x.company_id = r.empresa AND x.status = 'executando'
      )
  ) THEN RAISE EXCEPTION 'Recorte, horário ou execução incompatível com a certificação'; END IF;
  IF EXISTS (
    WITH banco AS (
      SELECT f.* FROM newline_private.fat_itens f JOIN cert_recorte r
        ON (f.company_id, f.cod_representante, f.competencia) = (r.empresa, r.rep, r.competencia)
      WHERE f.ausente_na_origem_em IS NULL
    )
    SELECT 1 FROM cert_origem o FULL JOIN banco b
      ON (o.empresa, o.filial, o.numero_nota, o.serie_nota, o.item_seq)
       = (b.company_id, b.filial, b.numero_nota, b.serie_nota, b.item_seq)
    WHERE o.empresa IS NULL OR b.company_id IS NULL
       OR (o.rep, o.competencia, o.cod_cliente, o.familia, o.valor_mercadoria,
           o.valor_total, o.tipo_doc, o.tipo_pedido, o.entrega_futura)
          IS DISTINCT FROM
          (b.cod_representante, b.competencia, b.cod_cliente, b.familia, b.valor_mercadoria,
           b.valor_total, b.tipo_doc, b.tipo_pedido, b.entrega_futura)
  ) THEN RAISE EXCEPTION 'Há diferença por chave, representante, competência, cliente, família ou valor'; END IF;
END $$;

INSERT INTO public.newline_sync_runs (
  company_id, cod_representante, competencia_inicio, competencia_fim,
  tipo, status, worker, solicitado_por, finalizado_em, resultado
)
SELECT r.empresa, r.rep, r.competencia, (r.competencia + interval '1 month - 1 day')::date,
  'manual', 'sucesso', 'certificacao-historica', auth.uid(), now(),
  jsonb_build_object('modo', 'certificacao_historica', 'sha256', r.sha256, 'extraido_em', r.extraido_em,
    'meses', jsonb_build_array(jsonb_build_object('mes', to_char(r.competencia, 'YYYY-MM'),
      'representantes_conciliados', jsonb_build_array(r.rep))))
FROM cert_recorte r
WHERE NOT EXISTS (
  SELECT 1 FROM public.newline_sync_runs x
  WHERE (x.company_id, x.cod_representante, x.competencia_inicio) = (r.empresa, r.rep, r.competencia)
    AND x.worker = 'certificacao-historica' AND x.status = 'sucesso'
    AND x.resultado->>'sha256' = r.sha256
)
RETURNING id, company_id, cod_representante, competencia_inicio, resultado;

ROLLBACK;

-- Reversão autorizada: em transação separada, usar exclusivamente os IDs e hashes retornados.
-- UPDATE public.newline_sync_runs
-- SET status = 'cancelada', resultado = resultado || jsonb_build_object('revogado_em', now(), 'revogado_por', auth.uid())
-- WHERE worker = 'certificacao-historica' AND status = 'sucesso'
--   AND (id, resultado->>'sha256') IN (VALUES ('<id>'::uuid, '<sha256>'))
-- RETURNING id, company_id, cod_representante, competencia_inicio, resultado;
