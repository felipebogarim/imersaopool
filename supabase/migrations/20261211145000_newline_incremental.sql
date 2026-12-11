-- RPCs do incremental. A implantação não altera nenhuma flag de ativação.
CREATE OR REPLACE FUNCTION public.newline_svc_apply_month(
  _run uuid, _company uuid, _inicio date, _fim date, _itens jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, newline_private AS $$
DECLARE _result jsonb; _expected integer := jsonb_array_length(_itens);
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('newline:' || _company, 0));
  IF NOT public.newline_svc_auto_enabled(_company) OR NOT EXISTS (
    SELECT 1 FROM public.newline_sync_runs r WHERE r.id = _run AND r.company_id = _company
      AND r.tipo = 'automatica' AND r.status = 'executando'
      AND r.competencia_inicio = _inicio AND r.competencia_fim = _fim
  ) THEN RAISE EXCEPTION 'Execução incremental não autorizada'; END IF;
  IF _expected NOT BETWEEN 0 AND 30000 OR _inicio <> date_trunc('month', _inicio)::date
    OR _fim <> (_inicio + interval '1 month - 1 day')::date OR EXISTS (
      SELECT 1 FROM jsonb_to_recordset(_itens) x(competencia date, dt_emissao_nf date)
      WHERE x.competencia IS DISTINCT FROM _inicio OR x.dt_emissao_nf IS NULL
        OR x.dt_emissao_nf NOT BETWEEN _inicio AND _fim
  ) THEN RAISE EXCEPTION 'Snapshot mensal inválido'; END IF;

  -- A view não emite tombstones. Um item ativo ausente exige revisão.
  IF EXISTS (
    SELECT 1 FROM newline_private.fat_itens f
    LEFT JOIN jsonb_to_recordset(_itens) x(filial int, numero_nota bigint, serie_nota text, item_seq int)
      USING (filial, numero_nota, serie_nota, item_seq)
    WHERE f.company_id = _company AND f.competencia = _inicio
      AND f.ausente_na_origem_em IS NULL AND x.filial IS NULL
  ) THEN RAISE EXCEPTION 'Itens ativos ausentes na view; competência mantida para revisão'; END IF;
  IF EXISTS (
    SELECT 1 FROM newline_private.fat_itens f
    JOIN jsonb_to_recordset(_itens) x(filial int, numero_nota bigint, serie_nota text, item_seq int)
      USING (filial, numero_nota, serie_nota, item_seq)
    WHERE f.company_id = _company AND f.competencia <> _inicio
  ) THEN RAISE EXCEPTION 'Item mudou de competência; requer reprocessamento supervisionado'; END IF;

  _result := public.newline_svc_ingest_itens(_run, _company, _itens);
  IF EXISTS (
    WITH expected AS (
      SELECT cod_representante, count(*) AS itens, sum(valor_mercadoria) AS valor
      FROM jsonb_to_recordset(_itens) x(cod_representante int, valor_mercadoria numeric)
      GROUP BY cod_representante
    ), actual AS (
      SELECT cod_representante, itens, valor FROM public.newline_svc_totais(_company, _inicio, _fim)
    ), diff AS ((SELECT * FROM expected EXCEPT SELECT * FROM actual)
      UNION ALL (SELECT * FROM actual EXCEPT SELECT * FROM expected))
    SELECT 1 FROM diff
  ) THEN RAISE EXCEPTION 'Divergência de quantidade ou valor: competência revertida'; END IF;
  RETURN _result;
END;
$$;

CREATE OR REPLACE FUNCTION public.newline_svc_operational_rules(_company uuid)
RETURNS TABLE(upload_id uuid, regra text, periodo_fim date, mensal boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, newline_private AS $$
  SELECT m.upload_id, m.regra_entrega_futura, u.periodo_fim,
    m.diagnostico ? 'competencia_mensal'
  FROM public.performance_data_source s
  JOIN newline_private.upload_meta m ON m.upload_id = s.upload_newline_id
  JOIN public.rep_performance_uploads u ON u.id = s.upload_newline_id
  WHERE s.company_id = _company AND s.fonte = 'newline';
$$;

-- Só metas efetivamente vigentes no ciclo que contém a competência.
-- Em nomes duplicados ou ciclos sobrepostos, a meta permanece pendente.
CREATE OR REPLACE FUNCTION public.newline_svc_monthly_goals(_upload_id uuid, _competencia date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH base AS (
    SELECT u.company_id, u.representative_id, r.ordem, upper(btrim(r.razao_social)) AS chave,
      count(*) OVER (PARTITION BY upper(btrim(r.razao_social))) AS n
    FROM public.rep_performance_uploads u
    JOIN public.rep_performance_rows r ON r.upload_id = u.id
    WHERE u.id = _upload_id AND u.origem <> 'newline'
      AND _competencia = date_trunc('month', _competencia)::date
  ), ciclos AS (
    SELECT b.ordem, c.id, c.company_id, count(*) OVER (PARTITION BY b.ordem) AS n
    FROM base b JOIN public.performance_goal_cycles c ON c.company_id = b.company_id
      AND c.representative_id = b.representative_id AND c.cliente_key = b.chave
      AND _competencia BETWEEN c.inicio AND c.fim
    WHERE b.n = 1
  ), vigentes AS (
    SELECT DISTINCT ON (c.ordem, i.familia) c.ordem, i.familia, i.meta_mensal
    FROM ciclos c JOIN public.performance_goal_items i ON i.cycle_id = c.id AND i.company_id = c.company_id
    WHERE c.n = 1 AND i.vigente_desde <= _competencia
    ORDER BY c.ordem, i.familia, i.vigente_desde DESC
  ), linhas AS (
    SELECT ordem, jsonb_object_agg(familia, meta_mensal) AS metas
    FROM vigentes WHERE meta_mensal IS NOT NULL GROUP BY ordem
  )
  SELECT COALESCE(jsonb_object_agg(ordem, metas), '{}') FROM linhas;
$$;

CREATE OR REPLACE FUNCTION public.newline_svc_publish_incremental(_run uuid, _versoes jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, newline_private AS $$
DECLARE _empresa uuid; _v record; _s record; _hash text; _diag jsonb; _gravado jsonb; _n int := 0;
  _mes date; _novo uuid; _periodo_anterior date;
BEGIN
  SELECT company_id INTO _empresa FROM public.newline_sync_runs
    WHERE id = _run AND tipo = 'automatica' AND status = 'executando';
  IF _empresa IS NULL OR NOT public.newline_svc_auto_enabled(_empresa)
    THEN RAISE EXCEPTION 'Publicação incremental não autorizada'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('newline:' || _empresa, 0));

  FOR _v IN SELECT anterior, payload FROM jsonb_to_recordset(_versoes) v(anterior uuid, payload jsonb)
    ORDER BY anterior
  LOOP
    SELECT s.*, m.diagnostico AS diagnostico_atual, u.periodo_inicio AS periodo_atual INTO _s
    FROM public.performance_data_source s
    JOIN newline_private.upload_meta m ON m.upload_id = s.upload_newline_id
    JOIN public.rep_performance_uploads u ON u.id = s.upload_newline_id AND u.substituida_em IS NULL
    WHERE s.company_id = _empresa AND s.fonte = 'newline'
      AND s.upload_manual_id = (_v.payload->>'base_upload_id')::uuid
      AND m.base_upload_id = s.upload_manual_id
    FOR UPDATE OF s, u;
    IF NOT FOUND THEN RAISE EXCEPTION 'Fonte operacional alterada durante a publicação'; END IF;

    _diag := _v.payload->'diagnostico';
    IF _diag->>'total_newline' IS NULL OR _diag->>'total_atribuido' IS NULL
      OR abs((_diag->>'total_newline')::numeric - (_diag->>'total_atribuido')::numeric) > 0.01
      OR (_diag->>'total_codigos_pendentes')::numeric <> 0
      OR COALESCE(jsonb_array_length(_diag->'familias_fora_do_upload'), 0) <> 0
    THEN RAISE EXCEPTION 'Conciliação da carteira pendente para representante %', _s.representative_id; END IF;
    _hash := md5(jsonb_build_array(_v.payload->'rows', _v.payload->'modalidade',
      _v.payload->'competencias', _v.payload->'regra_entrega_futura')::text);
    IF _s.diagnostico_atual->>'assinatura_operacional' = _hash THEN CONTINUE; END IF;
    IF _s.upload_newline_id IS DISTINCT FROM _v.anterior
      THEN RAISE EXCEPTION 'Versão operacional mudou durante a publicação'; END IF;
    _mes := NULLIF(_diag->>'competencia_mensal', '')::date;
    IF _mes IS NOT NULL AND (
      _mes <> date_trunc('month', _mes)::date OR
      _v.payload->'competencias' IS DISTINCT FROM jsonb_build_array(_mes) OR
      _v.payload->>'modalidade' IS DISTINCT FROM 'realizado'
    ) THEN RAISE EXCEPTION 'Versão mensal inválida'; END IF;
    _gravado := public.newline_svc_store_upload(_v.payload || jsonb_build_object(
      'sync_run_id', _run, 'ativar', _mes IS NULL, 'gerado_por', NULL,
      'diagnostico', _diag || jsonb_build_object('assinatura_operacional', _hash)));
    IF _mes IS NULL THEN
      IF NOT COALESCE((_gravado->>'ativo')::boolean, false)
        OR (_gravado->>'substituiu')::uuid IS DISTINCT FROM _v.anterior
      THEN RAISE EXCEPTION 'A versão operacional não foi substituída'; END IF;
    ELSE
      _novo := (_gravado->>'upload_id')::uuid;
      _periodo_anterior := NULLIF(_s.diagnostico_atual->>'competencia_mensal', '')::date;
      IF _periodo_anterior IS NOT NULL AND _mes < _periodo_anterior
        THEN RAISE EXCEPTION 'Competência operacional retrocedeu'; END IF;
      -- A versão é criada inativa pelo escritor legado; datas e fonte só mudam neste commit.
      UPDATE public.rep_performance_uploads SET periodo_inicio = _mes,
        periodo_fim = (_mes + interval '1 month - 1 day')::date,
        periodo_label = to_char(_mes, 'MM/YYYY'), substituida_em = NULL,
        observacao = CASE WHEN (_diag->>'clientes_sem_meta_vigente')::int > 0
          THEN 'Metas vigentes pendentes para ' || (_diag->>'clientes_sem_meta_vigente') || ' cliente(s)'
          ELSE 'Newline mensal — metas vigentes do ciclo' END
      WHERE id = _novo;
      IF _periodo_anterior = _mes THEN
        UPDATE public.rep_performance_uploads SET substituida_em = now(), substituida_por = _novo
          WHERE id = _v.anterior;
      END IF;
      UPDATE public.performance_data_source SET upload_newline_id = _novo, alterado_em = now()
        WHERE representative_id = _s.representative_id AND fonte = 'newline';
    END IF;
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END;
$$;

REVOKE ALL ON FUNCTION public.newline_svc_apply_month(uuid,uuid,date,date,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.newline_svc_publish_incremental(uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.newline_svc_apply_month(uuid,uuid,date,date,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.newline_svc_publish_incremental(uuid,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.newline_svc_operational_rules(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.newline_svc_operational_rules(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.newline_svc_monthly_goals(uuid,date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.newline_svc_monthly_goals(uuid,date) TO service_role;
