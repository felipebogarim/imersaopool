-- Certificação histórica de um recorte (empresa × representante × competência FECHADA), item a item,
-- dentro do banco. O worker do VPS envia os itens extraídos do ERP (duas leituras idênticas, quantidade
-- conferida e duplicidades coerentes); a função compara cada chave FILIAL+NÚMERO+SÉRIE+ITEM com os
-- itens ativos de newline_private.fat_itens (representante, competência, cliente, família, valores,
-- tipos e papel de entrega futura) e só grava a evidência 'certificacao_historica' se não houver
-- nenhuma diferença. Mesmo critério do roteiro de novembro/2026 (sql-pendente/..._certificar_historico).
-- Idempotente pelo hash do manifesto. Só service_role (gateway do worker).
CREATE OR REPLACE FUNCTION public.newline_svc_certificar_recorte(
  _company uuid,
  _cod_representante integer,
  _competencia date,
  _sha256 text,
  _extraido_em timestamptz,
  _itens jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _dif integer;
  _fora integer;
  _n integer;
  _valor numeric;
  _id uuid;
BEGIN
  IF _competencia IS NULL OR extract(day FROM _competencia) <> 1
     OR _competencia >= date_trunc('month', now() AT TIME ZONE 'UTC')::date THEN
    RAISE EXCEPTION 'Competência inválida ou ainda aberta';
  END IF;
  IF _sha256 IS NULL OR _sha256 !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Hash inválido'; END IF;
  IF _extraido_em IS NULL OR _extraido_em > now() + interval '5 minutes'
     OR _extraido_em < now() - interval '24 hours' THEN
    RAISE EXCEPTION 'Extração fora da janela de 24 horas';
  END IF;
  IF jsonb_typeof(_itens) <> 'array' THEN RAISE EXCEPTION 'Itens inválidos'; END IF;

  -- Sem corrida com gravações de faturamento durante a comparação.
  LOCK TABLE newline_private.fat_itens IN SHARE MODE;
  IF EXISTS (SELECT 1 FROM public.newline_sync_runs
             WHERE company_id = _company AND status = 'executando') THEN
    RAISE EXCEPTION 'Há execução de sincronização em andamento';
  END IF;

  CREATE TEMP TABLE IF NOT EXISTS cert_origem_recorte (
    filial integer, numero_nota bigint, serie_nota text, item_seq integer,
    cod_representante integer, competencia date, cod_cliente integer, familia text,
    valor_mercadoria numeric(18,2), valor_total numeric(18,2), tipo_doc integer,
    tipo_pedido integer, entrega_futura text
  ) ON COMMIT DROP;
  TRUNCATE cert_origem_recorte;
  INSERT INTO cert_origem_recorte
  SELECT * FROM jsonb_to_recordset(_itens) AS x(
    filial integer, numero_nota bigint, serie_nota text, item_seq integer,
    cod_representante integer, competencia date, cod_cliente integer, familia text,
    valor_mercadoria numeric(18,2), valor_total numeric(18,2), tipo_doc integer,
    tipo_pedido integer, entrega_futura text);

  SELECT count(*) INTO _fora FROM cert_origem_recorte
  WHERE cod_representante IS DISTINCT FROM _cod_representante OR competencia IS DISTINCT FROM _competencia
     OR filial IS NULL OR numero_nota IS NULL OR serie_nota IS NULL OR item_seq IS NULL;
  IF _fora > 0 THEN RAISE EXCEPTION 'Manifesto com % item(ns) fora do recorte', _fora; END IF;
  IF (SELECT count(*) FROM (SELECT DISTINCT filial, numero_nota, serie_nota, item_seq
                            FROM cert_origem_recorte) d) <> (SELECT count(*) FROM cert_origem_recorte) THEN
    RAISE EXCEPTION 'Manifesto com chave repetida';
  END IF;

  WITH b AS (
    SELECT f.* FROM newline_private.fat_itens f
    WHERE f.company_id = _company AND f.cod_representante = _cod_representante
      AND f.competencia = _competencia AND f.ausente_na_origem_em IS NULL
  )
  SELECT count(*) INTO _dif
  FROM cert_origem_recorte o FULL JOIN b
    ON (o.filial, o.numero_nota, o.serie_nota, o.item_seq) = (b.filial, b.numero_nota, b.serie_nota, b.item_seq)
  WHERE o.filial IS NULL OR b.filial IS NULL
     OR (o.cod_representante, o.competencia, o.cod_cliente, o.familia, o.valor_mercadoria,
         o.valor_total, o.tipo_doc, o.tipo_pedido, o.entrega_futura)
        IS DISTINCT FROM
        (b.cod_representante, b.competencia, b.cod_cliente, b.familia, b.valor_mercadoria,
         b.valor_total, b.tipo_doc, b.tipo_pedido, b.entrega_futura);
  SELECT count(*), coalesce(sum(valor_mercadoria), 0) INTO _n, _valor FROM cert_origem_recorte;
  IF _dif > 0 THEN
    RETURN jsonb_build_object('certificado', false, 'diferencas', _dif, 'itens', _n);
  END IF;

  SELECT id INTO _id FROM public.newline_sync_runs x
  WHERE x.company_id = _company AND x.cod_representante = _cod_representante
    AND x.competencia_inicio = _competencia AND x.worker = 'certificacao-historica'
    AND x.status = 'sucesso' AND x.resultado->>'sha256' = _sha256
    AND NOT EXISTS (SELECT 1 FROM public.newline_sync_runs y
                    WHERE y.company_id = _company AND y.competencia_inicio <= _competencia
                      AND y.competencia_fim >= _competencia
                      AND (y.cod_representante IS NULL OR y.cod_representante = _cod_representante)
                      AND y.finalizado_em > x.finalizado_em)
  LIMIT 1;
  IF _id IS NOT NULL THEN
    RETURN jsonb_build_object('certificado', true, 'run', _id, 'itens', _n, 'existente', true);
  END IF;

  INSERT INTO public.newline_sync_runs (
    company_id, cod_representante, competencia_inicio, competencia_fim, tipo, status, worker,
    iniciado_em, finalizado_em, resultado)
  VALUES (_company, _cod_representante, _competencia, (_competencia + interval '1 month - 1 day')::date,
    'manual', 'sucesso', 'certificacao-historica', now(), now(),
    jsonb_build_object('modo', 'certificacao_historica', 'sha256', _sha256, 'extraido_em', _extraido_em,
      'itens', _n, 'valor', _valor, 'comparacao', 'item_a_item_no_banco',
      'meses', jsonb_build_array(jsonb_build_object('mes', to_char(_competencia, 'YYYY-MM'),
        'representantes_conciliados', jsonb_build_array(_cod_representante)))))
  RETURNING id INTO _id;
  RETURN jsonb_build_object('certificado', true, 'run', _id, 'itens', _n, 'existente', false);
END $$;

REVOKE ALL ON FUNCTION public.newline_svc_certificar_recorte(uuid, integer, date, text, timestamptz, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.newline_svc_certificar_recorte(uuid, integer, date, text, timestamptz, jsonb)
  TO service_role;
