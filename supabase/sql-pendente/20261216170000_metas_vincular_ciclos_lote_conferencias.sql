-- PENDENTE DE AUTORIZAÇÃO. Não aplicar sem aprovação expressa.
--
-- Substitui (CREATE OR REPLACE, mesma assinatura) a função instalada por
-- 20261216150000_metas_vincular_ciclos_lote.sql, acrescentando conferências no próprio banco,
-- independentes do app:
--   a. _ator é administrador e não é representante externo;
--   b. o cadastro (clients) existe, é da MESMA empresa e tem o mesmo código ERP da prévia;
--   c. o ciclo é da empresa e do representante da prévia, ainda não confirmado, sem cadastro ou já
--      com o mesmo cadastro.
-- Mantém: decisões de agrupamento congeladas (SHARE) e iguais às da prévia; vínculo + auditoria
-- numa única transação; qualquer divergência desfaz o lote inteiro (nenhum vínculo gravado).
-- Não altera dados: só redefine a função e as permissões.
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
  _cliente uuid;
  _ciclo uuid;
  _rep uuid;
  _cod text;
BEGIN
  IF _company IS NULL OR _ator IS NULL THEN
    RAISE EXCEPTION 'Empresa e usuário são obrigatórios.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(_vinculos) <> 'array' OR jsonb_typeof(_decisoes) <> 'array' THEN
    RAISE EXCEPTION 'Parâmetros inválidos.' USING ERRCODE = '22023';
  END IF;
  -- a. Quem aciona.
  IF public.has_role(_ator, 'admin') IS NOT TRUE OR public.is_external_rep(_ator) IS NOT FALSE THEN
    RAISE EXCEPTION 'Acesso restrito aos administradores da empresa Newline.' USING ERRCODE = '42501';
  END IF;

  -- 1. Decisões congeladas até o fim da transação e iguais às da prévia.
  LOCK TABLE public.newline_client_links IN SHARE MODE;
  WITH atual AS (
    SELECT cod_cliente, status::text AS status, COALESCE(agrupamento, '') AS agrupamento,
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

  -- 2 e 3. Conferências, vínculo e auditoria de cada ciclo.
  FOR _v IN SELECT * FROM jsonb_array_elements(_vinculos) LOOP
    _cliente := (_v->>'client_id')::uuid;
    _ciclo := (_v->>'cycle_id')::uuid;
    _rep := (_v->>'representative_id')::uuid;
    _cod := NULLIF(regexp_replace(COALESCE(_v->>'codigo_erp', ''), '\D', '', 'g'), '');
    IF _cliente IS NULL OR _ciclo IS NULL OR _rep IS NULL OR _cod IS NULL THEN
      RAISE EXCEPTION 'Item do lote incompleto (ciclo %). Nenhum vínculo foi gravado.', _v->>'ciclo'
        USING ERRCODE = '22023';
    END IF;
    -- b. Cadastro da mesma empresa e com o mesmo código ERP (sem zeros à esquerda/pontuação).
    PERFORM 1 FROM public.clients cl
    WHERE cl.id = _cliente AND cl.company_id = _company
      AND ltrim(regexp_replace(COALESCE(cl.codigo_erp, ''), '\D', '', 'g'), '0') = ltrim(_cod, '0')
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Cadastro % do ciclo % não pertence à empresa ou mudou de código ERP desde a prévia. Nenhum vínculo foi gravado; gere uma nova prévia.',
        _v->>'cadastro', _v->>'ciclo' USING ERRCODE = '40001';
    END IF;
    -- c. Ciclo da empresa e do representante da prévia, ainda livre.
    UPDATE public.performance_goal_cycles c
    SET client_id = _cliente,
        vinculo_confirmado_por = _ator,
        vinculo_confirmado_em = _agora,
        updated_by = _ator
    WHERE c.id = _ciclo
      AND c.company_id = _company
      AND c.representative_id = _rep
      AND c.vinculo_confirmado_em IS NULL
      AND (c.client_id IS NULL OR c.client_id = _cliente);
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
