-- SOMENTE LEITURA. Conferência da função metas_vincular_ciclos_lote instalada no banco.
-- Não altera dados nem objetos. Rodar no SQL Editor e conferir cada coluna "ok".

-- 1. Função instalada, versão com as conferências de empresa/código ERP/representante/ator.
SELECT
  p.oid::regprocedure                                           AS funcao,
  p.prosecdef                                                   AS security_definer,
  p.proconfig                                                   AS configuracao,
  pg_get_function_result(p.oid) = 'jsonb'                       AS ok_retorno,
  position('cl.company_id = _company' IN pg_get_functiondef(p.oid)) > 0      AS ok_empresa_do_cadastro,
  position('c.representative_id = _rep' IN pg_get_functiondef(p.oid)) > 0    AS ok_representante,
  position('is_external_rep(_ator)' IN pg_get_functiondef(p.oid)) > 0        AS ok_ator_admin,
  position('LOCK TABLE public.newline_client_links IN SHARE MODE' IN pg_get_functiondef(p.oid)) > 0
                                                                AS ok_trava_decisoes,
  md5(pg_get_functiondef(p.oid))                                AS assinatura_md5
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'metas_vincular_ciclos_lote';

-- 2. Permissões: só service_role executa.
SELECT
  has_function_privilege('service_role',  'public.metas_vincular_ciclos_lote(uuid,uuid,jsonb,jsonb)', 'EXECUTE')     AS ok_service_role,
  NOT has_function_privilege('authenticated', 'public.metas_vincular_ciclos_lote(uuid,uuid,jsonb,jsonb)', 'EXECUTE') AS ok_sem_authenticated,
  NOT has_function_privilege('anon',          'public.metas_vincular_ciclos_lote(uuid,uuid,jsonb,jsonb)', 'EXECUTE') AS ok_sem_anon,
  NOT EXISTS (
    SELECT 1 FROM pg_proc p, aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
    WHERE p.oid = 'public.metas_vincular_ciclos_lote(uuid,uuid,jsonb,jsonb)'::regprocedure
      AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'
  )                                                                                                                  AS ok_sem_public;

-- 3. Dependências usadas pela função.
SELECT
  to_regprocedure('public.has_role(uuid, public.app_role)') IS NOT NULL       AS ok_has_role,
  to_regprocedure('public.is_external_rep(uuid)') IS NOT NULL                 AS ok_is_external_rep,
  (SELECT count(*) = 4 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'newline_client_links'
      AND column_name IN ('cod_cliente', 'status', 'agrupamento', 'client_id')) AS ok_colunas_decisoes,
  (SELECT count(*) = 2 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'clients'
      AND column_name IN ('company_id', 'codigo_erp'))                         AS ok_colunas_cadastro,
  (SELECT count(*) = 3 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'performance_goal_cycles'
      AND column_name IN ('vinculo_confirmado_por', 'vinculo_confirmado_em', 'updated_by')) AS ok_colunas_ciclo,
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.performance_goal_cycles'::regclass
            AND tgname = 'pgc_history' AND tgenabled <> 'D')                    AS ok_historico_do_ciclo;

-- 4. Situação atual (Newline): nenhum ciclo já vinculado a cadastro de outra empresa e
--    nenhuma auditoria automática ainda (a vinculação não foi executada).
SELECT
  (SELECT count(*) FROM public.performance_goal_cycles c JOIN public.clients cl ON cl.id = c.client_id
    WHERE c.company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7' AND cl.company_id <> c.company_id) AS ciclos_com_cadastro_de_outra_empresa,
  (SELECT count(*) FROM public.performance_goal_cycles
    WHERE company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7' AND vinculo_confirmado_em IS NOT NULL) AS ciclos_confirmados,
  (SELECT count(*) FROM public.audit_log WHERE action = 'metas_vinculo_ciclo_automatico')         AS auditorias_automaticas;
