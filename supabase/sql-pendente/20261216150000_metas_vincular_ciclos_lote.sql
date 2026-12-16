-- PENDENTE DE AUTORIZAÇÃO. Não aplicar sem aprovação expressa.
--
-- Vinculação em lote dos ciclos de metas ao cadastro PoolFlux, numa única transação:
--   1. bloqueia as decisões de vínculo/agrupamento Newline da empresa contra escrita (SHARE) e
--      confere que são exatamente as usadas na prévia (código, status, agrupamento, cadastro);
--   2. vincula cada ciclo (só cadastro, quem e quando confirmou; metas, vigências, origens,
--      comentários e histórico existente não mudam; o gatilho do ciclo acrescenta o antes/depois);
--   3. registra cada vínculo em audit_log (ciclo, cadastro, código ERP, critério, data).
-- Qualquer divergência (decisão alterada, ciclo já vinculado ou alterado) desfaz o lote inteiro:
-- nenhum vínculo é gravado.
--
-- Chamada só pelo servidor (conta de serviço), depois de exigirAdminNewline (administrador da
-- empresa Newline) no app. _ator é o usuário autorizado; _decisoes é a lista lida na prévia.
--
-- _vinculos: [{cycle_id, client_id, codigo_erp, criterio, ciclo, cadastro, inicio, fim,
--              representative_id, representante, so_confirmou}]
-- _decisoes: [{cod_cliente, status, agrupamento, client_id}]

CREATE OR REPLACE FUNCTION public.metas_vincular_ciclos_lote(
  _company uuid, _ator uuid, _vinculos jsonb, _decisoes jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _v jsonb;
  _n int := 0;
  _divergentes int;
  _agora timestamptz := now();
BEGIN
  IF _company IS NULL OR _ator IS NULL THEN
    RAISE EXCEPTION 'Empresa e usuário são obrigatórios.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(_vinculos) <> 'array' OR jsonb_typeof(_decisoes) <> 'array' THEN
    RAISE EXCEPTION 'Parâmetros inválidos.' USING ERRCODE = '22023';
  END IF;

  -- 1. Decisões congeladas até o fim da transação e iguais às da prévia.
  LOCK TABLE public.newline_client_links IN SHARE MODE;
  WITH atual AS (
    SELECT cod_cliente, status, COALESCE(agrupamento, '') AS agrupamento,
           COALESCE(client_id::text, '') AS client_id
    FROM public.newline_client_links WHERE company_id = _company
  ), previa AS (
    SELECT (d->>'cod_cliente')::int AS cod_cliente, d->>'status' AS status,
           COALESCE(d->>'agrupamento', '') AS agrupamento, COALESCE(d->>'client_id', '') AS client_id
    FROM jsonb_array_elements(_decisoes) d
  )
  SELECT count(*) INTO _divergentes FROM (
    (SELECT * FROM atual EXCEPT SELECT * FROM previa)
    UNION ALL
    (SELECT * FROM previa EXCEPT SELECT * FROM atual)
  ) x;
  IF _divergentes > 0 THEN
    RAISE EXCEPTION 'As decisões de agrupamento mudaram desde a prévia (% divergência(s)). Nenhum vínculo foi gravado; gere uma nova prévia.', _divergentes
      USING ERRCODE = '40001';
  END IF;

  -- 2 e 3. Vínculo e auditoria de cada ciclo.
  FOR _v IN SELECT * FROM jsonb_array_elements(_vinculos) LOOP
    UPDATE public.performance_goal_cycles c
    SET client_id = (_v->>'client_id')::uuid,
        vinculo_confirmado_por = _ator,
        vinculo_confirmado_em = _agora,
        updated_by = _ator
    WHERE c.id = (_v->>'cycle_id')::uuid
      AND c.company_id = _company
      AND c.vinculo_confirmado_em IS NULL
      AND (c.client_id IS NULL OR c.client_id = (_v->>'client_id')::uuid);
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Ciclo % (%) foi vinculado ou alterado desde a prévia. Nenhum vínculo foi gravado; gere uma nova prévia.',
        _v->>'ciclo', _v->>'cycle_id' USING ERRCODE = '40001';
    END IF;
    INSERT INTO public.audit_log (action, user_id, metadata)
    VALUES ('metas_vinculo_ciclo_automatico', _ator,
            (_v - 'so_confirmou') || jsonb_build_object(
              'company_id', _company,
              'so_confirmou', COALESCE((_v->>'so_confirmou')::boolean, false),
              'vinculado_em', _agora));
    _n := _n + 1;
  END LOOP;

  RETURN jsonb_build_object('vinculados', _n, 'vinculado_em', _agora);
END $$;

REVOKE ALL ON FUNCTION public.metas_vincular_ciclos_lote(uuid, uuid, jsonb, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.metas_vincular_ciclos_lote(uuid, uuid, jsonb, jsonb)
  TO service_role;

NOTIFY pgrst, 'reload schema';
