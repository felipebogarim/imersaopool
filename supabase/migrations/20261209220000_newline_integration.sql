-- Integração Newline × Performance (homologação).
-- Nada aqui ativa a sincronização automática nem troca a fonte de dados de nenhum representante:
-- newline_config.ativo / sincronizacao_automatica nascem false e performance_data_source só muda
-- por ação explícita de administrador/gestor (newline_apply_source).
-- Valores financeiros ficam em newline_private / performance_private (somente service_role).

-- ---------------------------------------------------------------------------
-- 1. Dados privados
-- ---------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS newline_private;
REVOKE ALL ON SCHEMA newline_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA newline_private TO service_role;

-- Item de NF de VW_COMERCIAL_FATURAMENTO: um por FILIAL+NÚMERO+SÉRIE+ITEM (idempotência).
CREATE TABLE IF NOT EXISTS newline_private.fat_itens (
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  filial integer NOT NULL,
  numero_nota bigint NOT NULL,
  serie_nota text NOT NULL,
  item_seq integer NOT NULL,
  pedidos text,
  tipo_pedido integer NOT NULL,
  tipo_doc integer NOT NULL,
  situacao text,
  cod_cliente integer,
  cnpj text,
  cod_representante integer,
  nome_representante text,
  dt_emissao_nf date NOT NULL,
  competencia date NOT NULL,
  portfolio text,
  sub_portfolio text,
  marca text,
  familia text CHECK (familia IS NULL OR familia IN ('DECOR NEWLINE','DECOR STUDIO','SISTEMAS E MÓDULOS','PRO LED','PRO LAMP','PERFIL','FITAS E FONTES')),
  valor_mercadoria numeric(18,2) NOT NULL,
  valor_total numeric(18,2),
  entrega_futura text CHECK (entrega_futura IS NULL OR entrega_futura IN ('simples_faturamento','remessa')),
  origem_alterado_em timestamptz,
  visto_no_run uuid,
  gravado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  -- item que sumiu da origem num reprocessamento: nunca é apagado, só marcado e excluído do realizado
  ausente_na_origem_em timestamptz,
  PRIMARY KEY (company_id, filial, numero_nota, serie_nota, item_seq)
);
CREATE INDEX IF NOT EXISTS fat_itens_rep_comp ON newline_private.fat_itens (company_id, cod_representante, competencia);
CREATE INDEX IF NOT EXISTS fat_itens_cli_comp ON newline_private.fat_itens (company_id, cod_cliente, competencia);
CREATE INDEX IF NOT EXISTS fat_itens_comp ON newline_private.fat_itens (company_id, competencia);

-- Espelho de VW_DIM_CLIENTES + histórico da composição dos consolidadores (a view só tem o atual).
CREATE TABLE IF NOT EXISTS newline_private.clientes (
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  codigo integer NOT NULL,
  chave text,
  cnpj text,
  razao text,
  fantasia text,
  consolidador integer NOT NULL,
  consolidador_nome text,
  status text,
  nome_representante text,
  categoria text,
  grupo text,
  origem_alterado_em timestamptz,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, codigo)
);
CREATE INDEX IF NOT EXISTS clientes_conso ON newline_private.clientes (company_id, consolidador);

CREATE TABLE IF NOT EXISTS newline_private.clientes_hist (
  company_id uuid NOT NULL,
  codigo integer NOT NULL,
  consolidador integer NOT NULL,
  status text,
  nome_representante text,
  cnpj text,
  valido_de timestamptz NOT NULL DEFAULT now(),
  valido_ate timestamptz,
  PRIMARY KEY (company_id, codigo, valido_de)
);

-- Metadados de cada upload de Performance gerado a partir da Newline.
CREATE TABLE IF NOT EXISTS newline_private.upload_meta (
  upload_id uuid PRIMARY KEY REFERENCES public.rep_performance_uploads(id) ON DELETE CASCADE,
  base_upload_id uuid,
  sync_run_id uuid,
  modalidade text NOT NULL,
  competencias date[] NOT NULL,
  regra_entrega_futura text NOT NULL,
  diagnostico jsonb NOT NULL DEFAULT '{}'::jsonb,
  comparacao jsonb NOT NULL DEFAULT '{}'::jsonb,
  gerado_por uuid,
  gerado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS newline_private.upload_row_links (
  row_id uuid PRIMARY KEY REFERENCES public.rep_performance_rows(id) ON DELETE CASCADE,
  upload_id uuid NOT NULL,
  status text NOT NULL,
  cod_clientes integer[] NOT NULL DEFAULT '{}',
  motivo text,
  valor_sem_familia numeric NOT NULL DEFAULT 0,
  mensal jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS upload_row_links_upload ON newline_private.upload_row_links (upload_id);

REVOKE ALL ON ALL TABLES IN SCHEMA newline_private FROM PUBLIC, anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA newline_private TO service_role;

-- ---------------------------------------------------------------------------
-- 2. Configuração, vínculos, execuções e fonte de dados (public, leitura por admin/gestor)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.newline_config (
  company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  ativo boolean NOT NULL DEFAULT false,
  sincronizacao_automatica boolean NOT NULL DEFAULT false,
  regra_entrega_futura text NOT NULL DEFAULT 'faturamento' CHECK (regra_entrega_futura IN ('faturamento','remessa')),
  atualizado_por uuid,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.newline_rep_map (
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  cod_representante integer NOT NULL,
  representative_id uuid NOT NULL REFERENCES public.representatives(id) ON DELETE CASCADE,
  ativo boolean NOT NULL DEFAULT true,
  atualizado_por uuid,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, cod_representante)
);
CREATE UNIQUE INDEX IF NOT EXISTS newline_rep_map_rep ON public.newline_rep_map (representative_id) WHERE ativo;

-- Decisões de vínculo por código de cliente Newline. Para consolidadores, "agrupamento" diz se as
-- linhas com o nome do consolidador somam o grupo (grupo_confirmado) ou só o cadastro (individual).
CREATE TABLE IF NOT EXISTS public.newline_client_links (
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  cod_cliente integer NOT NULL,
  client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('confirmada','provavel','ambigua','pendente','sem_cadastro')),
  agrupamento text NOT NULL DEFAULT 'pendente' CHECK (agrupamento IN ('grupo_confirmado','individual_confirmado','pendente')),
  observacao text,
  atualizado_por uuid,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, cod_cliente)
);

CREATE TABLE IF NOT EXISTS public.newline_sync_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('automatica','manual','reprocessamento','homologacao')),
  status text NOT NULL DEFAULT 'solicitada' CHECK (status IN ('solicitada','executando','sucesso','parcial','erro','cancelada')),
  competencia_inicio date NOT NULL,
  competencia_fim date NOT NULL,
  cod_representante integer,
  solicitado_por uuid,
  solicitado_em timestamptz NOT NULL DEFAULT now(),
  iniciado_em timestamptz,
  finalizado_em timestamptz,
  worker text,
  linhas_lidas integer,
  itens_gravados integer,
  itens_alterados integer,
  itens_ausentes integer,
  clientes_gravados integer,
  uploads_regenerados integer,
  erros jsonb NOT NULL DEFAULT '[]'::jsonb,
  resultado jsonb NOT NULL DEFAULT '{}'::jsonb,
  CHECK (competencia_fim >= competencia_inicio)
);
CREATE INDEX IF NOT EXISTS newline_sync_runs_company ON public.newline_sync_runs (company_id, solicitado_em DESC);
CREATE INDEX IF NOT EXISTS newline_sync_runs_pend ON public.newline_sync_runs (status) WHERE status IN ('solicitada','executando');

-- Fonte de dados da Performance por representante. Sem linha = manual.
CREATE TABLE IF NOT EXISTS public.performance_data_source (
  representative_id uuid PRIMARY KEY REFERENCES public.representatives(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  fonte text NOT NULL DEFAULT 'manual' CHECK (fonte IN ('manual','newline')),
  upload_newline_id uuid REFERENCES public.rep_performance_uploads(id) ON DELETE SET NULL,
  upload_manual_id uuid REFERENCES public.rep_performance_uploads(id) ON DELETE SET NULL,
  alterado_por uuid,
  alterado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.performance_data_source_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  representative_id uuid NOT NULL,
  fonte_anterior text,
  fonte_nova text NOT NULL,
  upload_ativado uuid,
  upload_desativado uuid[],
  motivo text,
  alterado_por uuid,
  alterado_em timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.newline_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newline_rep_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newline_client_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newline_sync_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.performance_data_source ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.performance_data_source_log ENABLE ROW LEVEL SECURITY;

-- Leitura: admin/gestor da empresa atual. Escrita: só pelas funções abaixo (SECURITY DEFINER).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['newline_config','newline_rep_map','newline_client_links','newline_sync_runs',
                           'performance_data_source','performance_data_source_log'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_staff_read', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (company_id = public.current_company_id() AND public.is_admin_or_gestor(auth.uid()))', t || '_staff_read', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.%I FROM authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;
-- Representante externo (portal) nunca lê estas tabelas direto: regra do portal, mesma policy
-- RESTRICTIVE block_external_rep de todas as tabelas public com RLS (20261120120100_rep_portal.sql).
DROP POLICY IF EXISTS performance_data_source_own_rep ON public.performance_data_source;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['newline_config','newline_rep_map','newline_client_links','newline_sync_runs',
                           'performance_data_source','performance_data_source_log'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS block_external_rep ON public.%I', t);
    EXECUTE format('CREATE POLICY block_external_rep ON public.%I AS RESTRICTIVE FOR ALL TO authenticated '
      'USING ((SELECT NOT public.is_external_rep(auth.uid()))) WITH CHECK ((SELECT NOT public.is_external_rep(auth.uid())))', t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 3. Funções para usuários autenticados (checam papel e empresa)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION newline_private.exigir_admin()
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _company uuid := public.current_company_id();
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Não autenticado'; END IF;
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Apenas administradores'; END IF;
  IF _company IS NULL THEN RAISE EXCEPTION 'Empresa não selecionada'; END IF;
  RETURN _company;
END $$;
REVOKE ALL ON FUNCTION newline_private.exigir_admin() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.newline_request_sync(_tipo text, _inicio date, _fim date, _cod_representante integer DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _company uuid := newline_private.exigir_admin(); _id uuid;
BEGIN
  IF _tipo NOT IN ('manual','reprocessamento','homologacao') THEN RAISE EXCEPTION 'Tipo inválido'; END IF;
  IF _inicio IS NULL OR _fim IS NULL OR _fim < _inicio THEN RAISE EXCEPTION 'Período inválido'; END IF;
  IF _fim - _inicio > 400 THEN RAISE EXCEPTION 'Período máximo de 13 meses por execução'; END IF;
  IF EXISTS (SELECT 1 FROM public.newline_sync_runs WHERE company_id = _company AND status IN ('solicitada','executando')) THEN
    RAISE EXCEPTION 'Já existe uma execução pendente ou em andamento';
  END IF;
  INSERT INTO public.newline_sync_runs (company_id, tipo, competencia_inicio, competencia_fim, cod_representante, solicitado_por)
  VALUES (_company, _tipo, date_trunc('month', _inicio)::date, (date_trunc('month', _fim) + interval '1 month - 1 day')::date, _cod_representante, auth.uid())
  RETURNING id INTO _id;
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.newline_set_rep_map(_cod_representante integer, _representative_id uuid, _ativo boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _company uuid := newline_private.exigir_admin();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.representatives WHERE id = _representative_id AND company_id = _company) THEN
    RAISE EXCEPTION 'Representante de outra empresa';
  END IF;
  INSERT INTO public.newline_rep_map (company_id, cod_representante, representative_id, ativo, atualizado_por)
  VALUES (_company, _cod_representante, _representative_id, _ativo, auth.uid())
  ON CONFLICT (company_id, cod_representante) DO UPDATE
    SET representative_id = EXCLUDED.representative_id, ativo = EXCLUDED.ativo, atualizado_por = auth.uid(), atualizado_em = now();
END $$;

CREATE OR REPLACE FUNCTION public.newline_set_client_link(_cod_cliente integer, _status text, _agrupamento text, _client_id uuid DEFAULT NULL, _observacao text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _company uuid := newline_private.exigir_admin();
BEGIN
  IF _client_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.clients WHERE id = _client_id AND company_id = _company) THEN
    RAISE EXCEPTION 'Cliente de outra empresa';
  END IF;
  INSERT INTO public.newline_client_links (company_id, cod_cliente, client_id, status, agrupamento, observacao, atualizado_por)
  VALUES (_company, _cod_cliente, _client_id, _status, _agrupamento, _observacao, auth.uid())
  ON CONFLICT (company_id, cod_cliente) DO UPDATE
    SET client_id = EXCLUDED.client_id, status = EXCLUDED.status, agrupamento = EXCLUDED.agrupamento,
        observacao = EXCLUDED.observacao, atualizado_por = auth.uid(), atualizado_em = now();
END $$;

CREATE OR REPLACE FUNCTION public.newline_set_config(_regra_entrega_futura text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _company uuid := newline_private.exigir_admin();
BEGIN
  -- ativo / sincronizacao_automatica não são alterados aqui: a ativação em produção é decisão do responsável
  INSERT INTO public.newline_config (company_id, regra_entrega_futura, atualizado_por)
  VALUES (_company, _regra_entrega_futura, auth.uid())
  ON CONFLICT (company_id) DO UPDATE SET regra_entrega_futura = EXCLUDED.regra_entrega_futura, atualizado_por = auth.uid(), atualizado_em = now();
END $$;

-- Troca controlada de fonte. newline: ativa o upload Newline e marca como substituídos os uploads
-- ativos do representante para o mesmo período. manual: reativa o upload-base e desativa o Newline.
-- Nada é apagado; cada troca fica em performance_data_source_log.
CREATE OR REPLACE FUNCTION public.newline_apply_source(_representative_id uuid, _fonte text, _upload_id uuid DEFAULT NULL, _motivo text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _company uuid; _uid uuid := auth.uid(); _up record; _base uuid; _anterior text; _desat uuid[]; _ativado uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Não autenticado'; END IF;
  IF NOT public.is_admin_or_gestor(_uid) THEN RAISE EXCEPTION 'Apenas administradores ou gestores'; END IF;
  SELECT company_id INTO _company FROM public.representatives WHERE id = _representative_id;
  IF _company IS NULL OR _company <> public.current_company_id() THEN RAISE EXCEPTION 'Acesso negado'; END IF;
  SELECT fonte INTO _anterior FROM public.performance_data_source WHERE representative_id = _representative_id;
  _anterior := COALESCE(_anterior, 'manual');

  IF _fonte = 'newline' THEN
    SELECT u.*, m.base_upload_id INTO _up FROM public.rep_performance_uploads u
      JOIN newline_private.upload_meta m ON m.upload_id = u.id
      WHERE u.id = _upload_id AND u.representative_id = _representative_id AND u.origem = 'newline';
    IF NOT FOUND THEN RAISE EXCEPTION 'Upload Newline não encontrado para este representante'; END IF;
    _base := _up.base_upload_id;
    SELECT array_agg(id) INTO _desat FROM public.rep_performance_uploads
      WHERE representative_id = _representative_id AND substituida_em IS NULL AND id <> _upload_id
        AND (id = _base OR (periodo_inicio IS NOT DISTINCT FROM _up.periodo_inicio AND periodo_fim IS NOT DISTINCT FROM _up.periodo_fim)
             OR lower(trim(periodo_label)) = lower(trim(_up.periodo_label)));
    UPDATE public.rep_performance_uploads SET substituida_em = now(), substituida_por = _upload_id WHERE id = ANY(COALESCE(_desat, '{}'));
    UPDATE public.rep_performance_uploads SET substituida_em = NULL, substituida_por = NULL WHERE id = _upload_id;
    _ativado := _upload_id;
    INSERT INTO public.performance_data_source (representative_id, company_id, fonte, upload_newline_id, upload_manual_id, alterado_por)
    VALUES (_representative_id, _company, 'newline', _upload_id, _base, _uid)
    ON CONFLICT (representative_id) DO UPDATE SET fonte = 'newline', upload_newline_id = _upload_id,
      upload_manual_id = COALESCE(_base, performance_data_source.upload_manual_id), alterado_por = _uid, alterado_em = now();
  ELSIF _fonte = 'manual' THEN
    SELECT upload_manual_id, upload_newline_id INTO _base, _ativado FROM public.performance_data_source WHERE representative_id = _representative_id;
    SELECT array_agg(id) INTO _desat FROM public.rep_performance_uploads
      WHERE representative_id = _representative_id AND substituida_em IS NULL AND origem = 'newline';
    UPDATE public.rep_performance_uploads SET substituida_em = now(), substituida_por = _base WHERE id = ANY(COALESCE(_desat, '{}'));
    IF _base IS NOT NULL THEN
      UPDATE public.rep_performance_uploads SET substituida_em = NULL, substituida_por = NULL WHERE id = _base AND representative_id = _representative_id;
    END IF;
    _ativado := _base;
    INSERT INTO public.performance_data_source (representative_id, company_id, fonte, alterado_por)
    VALUES (_representative_id, _company, 'manual', _uid)
    ON CONFLICT (representative_id) DO UPDATE SET fonte = 'manual', alterado_por = _uid, alterado_em = now();
  ELSE
    RAISE EXCEPTION 'Fonte inválida';
  END IF;

  INSERT INTO public.performance_data_source_log (company_id, representative_id, fonte_anterior, fonte_nova, upload_ativado, upload_desativado, motivo, alterado_por)
  VALUES (_company, _representative_id, _anterior, _fonte, _ativado, _desat, _motivo, _uid);
  RETURN jsonb_build_object('fonte', _fonte, 'upload_ativado', _ativado, 'uploads_desativados', COALESCE(to_jsonb(_desat), '[]'::jsonb));
END $$;

-- Upload manual (planilha) que substitui o upload Newline ativo do mesmo período (submit_performance_upload
-- já o marca como substituído) devolve a fonte do representante para "manual". Planilha de outro
-- período não muda a fonte.
CREATE OR REPLACE FUNCTION newline_private.trg_upload_manual_fonte()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.origem IS DISTINCT FROM 'newline' AND NEW.substituida_em IS NULL THEN
    UPDATE public.performance_data_source s SET fonte = 'manual', upload_manual_id = NEW.id, alterado_em = now()
      WHERE s.representative_id = NEW.representative_id AND s.fonte = 'newline'
        AND EXISTS (SELECT 1 FROM public.rep_performance_uploads u WHERE u.id = s.upload_newline_id AND u.substituida_em IS NOT NULL);
    IF FOUND THEN
      INSERT INTO public.performance_data_source_log (company_id, representative_id, fonte_anterior, fonte_nova, upload_ativado, motivo, alterado_por)
      VALUES (NEW.company_id, NEW.representative_id, 'newline', 'manual', NEW.id, 'novo upload manual', NEW.uploaded_by);
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_upload_manual_fonte ON public.rep_performance_uploads;
CREATE TRIGGER trg_upload_manual_fonte AFTER INSERT ON public.rep_performance_uploads
  FOR EACH ROW EXECUTE FUNCTION newline_private.trg_upload_manual_fonte();
REVOKE ALL ON FUNCTION newline_private.trg_upload_manual_fonte() FROM PUBLIC, anon, authenticated;

-- Valores de um upload Newline para a tela de Performance: só admin/gestor da empresa. O representante
-- externo nunca recebe valores financeiros brutos (o portal entrega só meta oficial e atingimento).
CREATE OR REPLACE FUNCTION public.get_newline_performance(_upload_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, newline_private, performance_private AS $$
DECLARE _uid uuid := auth.uid(); _up record; _ok boolean;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Não autenticado'; END IF;
  SELECT u.* INTO _up FROM public.rep_performance_uploads u WHERE u.id = _upload_id AND u.origem = 'newline';
  IF NOT FOUND THEN RAISE EXCEPTION 'Upload Newline não encontrado'; END IF;
  _ok := _up.company_id = public.current_company_id() AND public.is_admin_or_gestor(_uid)
      AND NOT public.is_external_rep(_uid);
  IF NOT _ok THEN RAISE EXCEPTION 'Acesso negado'; END IF;
  RETURN jsonb_build_object(
    'upload', jsonb_build_object('id', _up.id, 'representative_id', _up.representative_id, 'periodo_label', _up.periodo_label,
      'periodo_inicio', _up.periodo_inicio, 'periodo_fim', _up.periodo_fim, 'familias', to_jsonb(_up.familias),
      'ativo', _up.substituida_em IS NULL, 'atingimento_geral', _up.atingimento_geral, 'criado_em', _up.created_at),
    'meta', (SELECT jsonb_build_object('base_upload_id', m.base_upload_id, 'modalidade', m.modalidade, 'competencias', to_jsonb(m.competencias),
      'regra_entrega_futura', m.regra_entrega_futura, 'diagnostico', m.diagnostico, 'comparacao', m.comparacao, 'gerado_em', m.gerado_em)
      FROM newline_private.upload_meta m WHERE m.upload_id = _upload_id),
    'rows', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', r.id, 'ordem', r.ordem, 'razao_social', r.razao_social, 'categoria', r.categoria,
        'familia_pct', r.familia_pct, 'metas_status', r.metas_status, 'total_pct', r.total_pct, 'total_pct_status', r.total_pct_status,
        'metas', v.metas, 'realizado', v.realizado, 'media', v.media, 'total_meta', v.total_meta,
        'vinculo', jsonb_build_object('status', l.status, 'cod_clientes', to_jsonb(l.cod_clientes), 'motivo', l.motivo),
        'valor_sem_familia', l.valor_sem_familia, 'mensal', l.mensal) ORDER BY r.ordem)
      FROM public.rep_performance_rows r
      LEFT JOIN performance_private.rep_row_values v ON v.row_id = r.id
      LEFT JOIN newline_private.upload_row_links l ON l.row_id = r.id
      WHERE r.upload_id = _upload_id), '[]'::jsonb));
END $$;

-- Panorama da integração para a tela administrativa (sem valores financeiros).
CREATE OR REPLACE FUNCTION public.newline_admin_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _company uuid := public.current_company_id();
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin_or_gestor(auth.uid()) THEN RAISE EXCEPTION 'Acesso negado'; END IF;
  RETURN jsonb_build_object(
    'config', (SELECT to_jsonb(c) FROM public.newline_config c WHERE c.company_id = _company),
    'itens', (SELECT jsonb_build_object('total', count(*), 'ausentes', count(*) FILTER (WHERE ausente_na_origem_em IS NOT NULL),
                'competencia_min', min(competencia), 'competencia_max', max(competencia), 'atualizado_em', max(atualizado_em))
              FROM newline_private.fat_itens WHERE company_id = _company),
    'clientes', (SELECT count(*) FROM newline_private.clientes WHERE company_id = _company),
    'representantes_newline', COALESCE((SELECT jsonb_agg(jsonb_build_object('cod_representante', x.cod_representante, 'nome', x.nome,
                'itens', x.itens, 'representative_id', m.representative_id) ORDER BY x.nome)
              FROM (SELECT cod_representante, max(nome_representante) nome, count(*) itens FROM newline_private.fat_itens
                    WHERE company_id = _company AND cod_representante IS NOT NULL GROUP BY cod_representante) x
              LEFT JOIN public.newline_rep_map m ON m.company_id = _company AND m.cod_representante = x.cod_representante AND m.ativo), '[]'::jsonb),
    'uploads', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', u.id, 'representative_id', u.representative_id, 'periodo_label', u.periodo_label,
                'ativo', u.substituida_em IS NULL, 'criado_em', u.created_at, 'base_upload_id', m.base_upload_id, 'modalidade', m.modalidade,
                'comparacao', m.comparacao - 'celulas', 'linhas_por_status', m.diagnostico->'linhas_por_status') ORDER BY u.created_at DESC)
              FROM public.rep_performance_uploads u JOIN newline_private.upload_meta m ON m.upload_id = u.id
              WHERE u.company_id = _company AND u.origem = 'newline'), '[]'::jsonb));
END $$;

-- Membros dos consolidadores com mais de um cadastro (para decidir agrupamentos), sem valores.
CREATE OR REPLACE FUNCTION public.newline_consolidadores(_cod_representante integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _company uuid := public.current_company_id();
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin_or_gestor(auth.uid()) THEN RAISE EXCEPTION 'Acesso negado'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(g ORDER BY g->>'consolidador_nome') FROM (
    SELECT jsonb_build_object('consolidador', c.consolidador, 'consolidador_nome', max(c.consolidador_nome),
      'agrupamento', COALESCE(max(l.agrupamento), 'pendente'),
      'membros', jsonb_agg(jsonb_build_object('codigo', c.codigo, 'razao', c.razao, 'fantasia', c.fantasia, 'cnpj', c.cnpj,
                 'status', c.status, 'representante', c.nome_representante) ORDER BY c.codigo)) g
    FROM newline_private.clientes c
    LEFT JOIN public.newline_client_links l ON l.company_id = c.company_id AND l.cod_cliente = c.consolidador
    WHERE c.company_id = _company
      AND c.consolidador IN (SELECT consolidador FROM newline_private.clientes WHERE company_id = _company GROUP BY consolidador HAVING count(*) > 1)
      AND (_cod_representante IS NULL OR c.consolidador IN (
            SELECT DISTINCT c2.consolidador FROM newline_private.clientes c2
            JOIN newline_private.fat_itens f ON f.company_id = c2.company_id AND f.cod_cliente = c2.codigo
            WHERE c2.company_id = _company AND f.cod_representante = _cod_representante))
    GROUP BY c.consolidador) s), '[]'::jsonb);
END $$;

REVOKE ALL ON FUNCTION public.newline_request_sync(text, date, date, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.newline_set_rep_map(integer, uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.newline_set_client_link(integer, text, text, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.newline_set_config(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.newline_apply_source(uuid, text, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_newline_performance(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.newline_admin_overview() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.newline_consolidadores(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.newline_request_sync(text, date, date, integer), public.newline_set_rep_map(integer, uuid, boolean),
  public.newline_set_client_link(integer, text, text, uuid, text), public.newline_set_config(text),
  public.newline_apply_source(uuid, text, uuid, text), public.get_newline_performance(uuid),
  public.newline_admin_overview(), public.newline_consolidadores(integer) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Funções do worker / servidor (somente service_role)
-- ---------------------------------------------------------------------------
-- Reserva as execuções solicitadas (fila simples; SKIP LOCKED evita dois workers na mesma execução).
CREATE OR REPLACE FUNCTION public.newline_svc_claim_runs(_worker text)
RETURNS SETOF public.newline_sync_runs LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- execução interrompida (processo morto, VPS reiniciado): encerra como erro para liberar a fila
  UPDATE public.newline_sync_runs SET status = 'erro', finalizado_em = now(),
    erros = erros || jsonb_build_array('Execução interrompida sem finalização (mais de 2 horas em andamento)')
  WHERE status = 'executando' AND iniciado_em < now() - interval '2 hours';
  RETURN QUERY
  UPDATE public.newline_sync_runs r SET status = 'executando', iniciado_em = now(), worker = _worker
  WHERE r.id IN (SELECT id FROM public.newline_sync_runs WHERE status = 'solicitada' ORDER BY solicitado_em FOR UPDATE SKIP LOCKED LIMIT 5)
  RETURNING r.*;
END $$;

CREATE OR REPLACE FUNCTION public.newline_svc_create_run(_company uuid, _tipo text, _inicio date, _fim date, _worker text, _cod_representante integer DEFAULT NULL)
RETURNS public.newline_sync_runs LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.newline_sync_runs (company_id, tipo, status, competencia_inicio, competencia_fim, cod_representante, iniciado_em, worker)
  VALUES (_company, _tipo, 'executando', date_trunc('month', _inicio)::date, (date_trunc('month', _fim) + interval '1 month - 1 day')::date,
    _cod_representante, now(), _worker)
  RETURNING *;
$$;

-- A execução automática só roda com a integração ativa E a sincronização automática ligada.
CREATE OR REPLACE FUNCTION public.newline_svc_auto_enabled(_company uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT ativo AND sincronizacao_automatica FROM public.newline_config WHERE company_id = _company), false);
$$;

CREATE OR REPLACE FUNCTION public.newline_svc_finish_run(_run uuid, _status text, _resumo jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.newline_sync_runs SET status = _status, finalizado_em = now(),
    linhas_lidas = (_resumo->>'linhas_lidas')::int, itens_gravados = (_resumo->>'itens_gravados')::int,
    itens_alterados = (_resumo->>'itens_alterados')::int, itens_ausentes = (_resumo->>'itens_ausentes')::int,
    clientes_gravados = (_resumo->>'clientes_gravados')::int, uploads_regenerados = (_resumo->>'uploads_regenerados')::int,
    erros = COALESCE(_resumo->'erros', '[]'::jsonb), resultado = COALESCE(_resumo->'resultado', '{}'::jsonb)
  WHERE id = _run;
$$;

-- Upsert idempotente de itens. Retorna quantos foram inseridos e quantos mudaram.
CREATE OR REPLACE FUNCTION public.newline_svc_ingest_itens(_run uuid, _company uuid, _itens jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _ins int := 0; _upd int := 0; _tot int := 0;
BEGIN
  WITH src AS (
    SELECT * FROM jsonb_to_recordset(_itens) AS x(
      filial int, numero_nota bigint, serie_nota text, item_seq int, pedidos text, tipo_pedido int, tipo_doc int, situacao text,
      cod_cliente int, cnpj text, cod_representante int, nome_representante text, dt_emissao_nf date, competencia date,
      portfolio text, sub_portfolio text, marca text, familia text, valor_mercadoria numeric, valor_total numeric,
      entrega_futura text, origem_alterado_em timestamptz)
  ), up AS (
    INSERT INTO newline_private.fat_itens AS f (company_id, filial, numero_nota, serie_nota, item_seq, pedidos, tipo_pedido, tipo_doc, situacao,
      cod_cliente, cnpj, cod_representante, nome_representante, dt_emissao_nf, competencia, portfolio, sub_portfolio, marca, familia,
      valor_mercadoria, valor_total, entrega_futura, origem_alterado_em, visto_no_run)
    SELECT _company, filial, numero_nota, serie_nota, item_seq, pedidos, tipo_pedido, tipo_doc, situacao, cod_cliente, cnpj, cod_representante,
      nome_representante, dt_emissao_nf, competencia, portfolio, sub_portfolio, marca, familia, valor_mercadoria, valor_total, entrega_futura,
      origem_alterado_em, _run FROM src
    ON CONFLICT (company_id, filial, numero_nota, serie_nota, item_seq) DO UPDATE SET
      pedidos = EXCLUDED.pedidos, tipo_pedido = EXCLUDED.tipo_pedido, tipo_doc = EXCLUDED.tipo_doc, situacao = EXCLUDED.situacao,
      cod_cliente = EXCLUDED.cod_cliente, cnpj = EXCLUDED.cnpj, cod_representante = EXCLUDED.cod_representante,
      nome_representante = EXCLUDED.nome_representante, dt_emissao_nf = EXCLUDED.dt_emissao_nf, competencia = EXCLUDED.competencia,
      portfolio = EXCLUDED.portfolio, sub_portfolio = EXCLUDED.sub_portfolio, marca = EXCLUDED.marca, familia = EXCLUDED.familia,
      valor_mercadoria = EXCLUDED.valor_mercadoria, valor_total = EXCLUDED.valor_total, entrega_futura = EXCLUDED.entrega_futura,
      origem_alterado_em = EXCLUDED.origem_alterado_em, visto_no_run = _run, ausente_na_origem_em = NULL,
      atualizado_em = CASE WHEN (f.pedidos, f.tipo_pedido, f.tipo_doc, f.cod_cliente, f.cod_representante, f.competencia, f.familia, f.valor_mercadoria, f.ausente_na_origem_em IS NULL)
                         IS DISTINCT FROM (EXCLUDED.pedidos, EXCLUDED.tipo_pedido, EXCLUDED.tipo_doc, EXCLUDED.cod_cliente, EXCLUDED.cod_representante, EXCLUDED.competencia, EXCLUDED.familia, EXCLUDED.valor_mercadoria, true)
                    THEN now() ELSE f.atualizado_em END
    RETURNING (xmax = 0) AS inserido, (f.atualizado_em = now()) AS alterado
  )
  SELECT count(*), count(*) FILTER (WHERE inserido), count(*) FILTER (WHERE NOT inserido AND alterado) INTO _tot, _ins, _upd FROM up;
  RETURN jsonb_build_object('recebidos', _tot, 'inseridos', _ins, 'alterados', _upd);
END $$;

-- Depois de ler TODO o intervalo com sucesso: marca como ausentes os itens do intervalo que não vieram.
CREATE OR REPLACE FUNCTION public.newline_svc_mark_absent(_run uuid, _company uuid, _inicio date, _fim date, _cod_representante integer DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _n int;
BEGIN
  UPDATE newline_private.fat_itens SET ausente_na_origem_em = now(), atualizado_em = now()
  WHERE company_id = _company AND dt_emissao_nf BETWEEN _inicio AND _fim
    AND (_cod_representante IS NULL OR cod_representante = _cod_representante)
    AND visto_no_run IS DISTINCT FROM _run AND ausente_na_origem_em IS NULL;
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END $$;

-- Espelho do cadastro + histórico de composição (fecha a vigência anterior quando algo muda).
CREATE OR REPLACE FUNCTION public.newline_svc_ingest_clientes(_company uuid, _clientes jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _n int; _h int;
BEGIN
  -- a view pode repetir um código (duas cargas): fica a versão alterada por último
  CREATE TEMP TABLE _src ON COMMIT DROP AS
    SELECT DISTINCT ON (codigo) * FROM jsonb_to_recordset(_clientes) AS x(codigo int, chave text, cnpj text, razao text, fantasia text, consolidador int,
      consolidador_nome text, status text, nome_representante text, categoria text, grupo text, origem_alterado_em timestamptz)
    ORDER BY codigo, origem_alterado_em DESC NULLS LAST;
  UPDATE newline_private.clientes_hist h SET valido_ate = now()
    FROM _src s WHERE h.company_id = _company AND h.codigo = s.codigo AND h.valido_ate IS NULL
      AND (h.consolidador, h.status, h.nome_representante, h.cnpj) IS DISTINCT FROM (s.consolidador, s.status, s.nome_representante, s.cnpj);
  INSERT INTO newline_private.clientes_hist (company_id, codigo, consolidador, status, nome_representante, cnpj)
    SELECT _company, s.codigo, s.consolidador, s.status, s.nome_representante, s.cnpj FROM _src s
    WHERE NOT EXISTS (SELECT 1 FROM newline_private.clientes_hist h WHERE h.company_id = _company AND h.codigo = s.codigo AND h.valido_ate IS NULL);
  GET DIAGNOSTICS _h = ROW_COUNT;
  INSERT INTO newline_private.clientes AS c (company_id, codigo, chave, cnpj, razao, fantasia, consolidador, consolidador_nome, status,
    nome_representante, categoria, grupo, origem_alterado_em)
    SELECT _company, codigo, chave, cnpj, razao, fantasia, consolidador, consolidador_nome, status, nome_representante,
      categoria, grupo, origem_alterado_em FROM _src
  ON CONFLICT (company_id, codigo) DO UPDATE SET chave = EXCLUDED.chave, cnpj = EXCLUDED.cnpj, razao = EXCLUDED.razao, fantasia = EXCLUDED.fantasia,
    consolidador = EXCLUDED.consolidador, consolidador_nome = EXCLUDED.consolidador_nome, status = EXCLUDED.status,
    nome_representante = EXCLUDED.nome_representante, categoria = EXCLUDED.categoria, grupo = EXCLUDED.grupo,
    origem_alterado_em = EXCLUDED.origem_alterado_em, atualizado_em = now();
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN jsonb_build_object('clientes', _n, 'vigencias_novas', _h);
END $$;

-- Faturamento agregado por cliente × competência × família para um representante. Exclui itens
-- ausentes na origem e, na entrega futura, a segunda NF do MESMO pedido conforme a regra.
CREATE OR REPLACE FUNCTION public.newline_svc_fat_agregado(_company uuid, _cod_representante integer, _inicio date, _fim date, _regra text DEFAULT 'faturamento')
RETURNS TABLE (cod_cliente integer, competencia date, familia text, valor numeric, itens bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, newline_private AS $$
  WITH base AS (
    SELECT f.* FROM newline_private.fat_itens f
    WHERE f.company_id = _company AND f.cod_representante = _cod_representante
      AND f.competencia BETWEEN date_trunc('month', _inicio)::date AND _fim AND f.ausente_na_origem_em IS NULL
  ), pares AS (
    SELECT filial, pedidos FROM newline_private.fat_itens
    WHERE company_id = _company AND entrega_futura IS NOT NULL AND ausente_na_origem_em IS NULL
    GROUP BY filial, pedidos HAVING count(DISTINCT entrega_futura) = 2
  )
  SELECT b.cod_cliente, b.competencia, b.familia, sum(b.valor_mercadoria), count(*)
  FROM base b
  WHERE NOT (b.entrega_futura = CASE WHEN _regra = 'remessa' THEN 'simples_faturamento' ELSE 'remessa' END
             AND EXISTS (SELECT 1 FROM pares p WHERE p.filial = b.filial AND p.pedidos = b.pedidos))
  GROUP BY b.cod_cliente, b.competencia, b.familia;
$$;

-- Itens de entrega futura separados (relatório): pedido, pernas e se a perna é contada.
CREATE OR REPLACE FUNCTION public.newline_svc_entrega_futura(_company uuid, _cod_representante integer, _inicio date, _fim date)
RETURNS TABLE (filial integer, pedidos text, tipo_doc integer, entrega_futura text, competencia date, cod_cliente integer, valor numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, newline_private AS $$
  SELECT filial, pedidos, tipo_doc, entrega_futura, competencia, cod_cliente, sum(valor_mercadoria)
  FROM newline_private.fat_itens
  WHERE company_id = _company AND entrega_futura IS NOT NULL AND ausente_na_origem_em IS NULL
    AND (_cod_representante IS NULL OR cod_representante = _cod_representante) AND competencia BETWEEN _inicio AND _fim
  GROUP BY filial, pedidos, tipo_doc, entrega_futura, competencia, cod_cliente;
$$;

CREATE OR REPLACE FUNCTION public.newline_svc_clientes(_company uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, newline_private AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('codigo', codigo, 'razao', razao, 'fantasia', fantasia, 'consolidador', consolidador,
    'consolidador_nome', consolidador_nome, 'status', status, 'categoria', categoria, 'cnpj', cnpj)), '[]'::jsonb)
  FROM newline_private.clientes WHERE company_id = _company;
$$;

-- Upload-base (manual) com metas e valores privados.
CREATE OR REPLACE FUNCTION public.newline_svc_base_upload(_upload_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, performance_private AS $$
  SELECT jsonb_build_object('id', u.id, 'company_id', u.company_id, 'representative_id', u.representative_id, 'origem', u.origem,
    'periodo_label', u.periodo_label, 'periodo_inicio', u.periodo_inicio, 'periodo_fim', u.periodo_fim, 'familias', to_jsonb(u.familias),
    'ativo', u.substituida_em IS NULL,
    'rows', COALESCE((SELECT jsonb_agg(jsonb_build_object('razao_social', r.razao_social, 'categoria', r.categoria, 'ordem', r.ordem,
        'metas', COALESCE(v.metas, '{}'::jsonb), 'realizado', COALESCE(v.realizado, '{}'::jsonb), 'media', COALESCE(v.media, '{}'::jsonb),
        'total_meta', v.total_meta) ORDER BY r.ordem)
      FROM public.rep_performance_rows r LEFT JOIN performance_private.rep_row_values v ON v.row_id = r.id WHERE r.upload_id = u.id), '[]'::jsonb))
  FROM public.rep_performance_uploads u WHERE u.id = _upload_id;
$$;

-- Grava o upload Newline (inativo por padrão: homologação). Com _payload.ativar = true, substitui o
-- upload Newline ativo gerado da mesma base (regeneração após sincronização de quem já usa Newline).
CREATE OR REPLACE FUNCTION public.newline_svc_store_upload(_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, newline_private, performance_private AS $$
DECLARE _base uuid := (_payload->>'base_upload_id')::uuid; _b record; _upload uuid; _row jsonb; _row_id uuid; _fam text;
  _familias text[]; _modalidade text := _payload->>'modalidade'; _meta numeric; _val numeric; _pct numeric; _fpct jsonb; _st jsonb;
  _ativar boolean := COALESCE((_payload->>'ativar')::boolean, false); _anterior uuid; _sum_meta numeric; _sum_val numeric;
BEGIN
  SELECT * INTO _b FROM public.rep_performance_uploads WHERE id = _base;
  IF NOT FOUND THEN RAISE EXCEPTION 'Upload-base não encontrado'; END IF;
  IF _b.origem = 'newline' THEN RAISE EXCEPTION 'O upload-base deve ser manual'; END IF;
  IF _modalidade NOT IN ('realizado','media') THEN RAISE EXCEPTION 'Modalidade inválida'; END IF;
  _familias := _b.familias;
  IF _ativar THEN
    SELECT u.id INTO _anterior FROM public.rep_performance_uploads u JOIN newline_private.upload_meta m ON m.upload_id = u.id
      WHERE u.representative_id = _b.representative_id AND u.origem = 'newline' AND u.substituida_em IS NULL AND m.base_upload_id = _base
      ORDER BY u.created_at DESC LIMIT 1;
  END IF;
  INSERT INTO public.rep_performance_uploads (company_id, representative_id, periodo_label, periodo_inicio, periodo_fim, familias,
    escala_percentual, filename, uploaded_by, origem, calculation_version, observacao, substituida_em)
  VALUES (_b.company_id, _b.representative_id, _b.periodo_label, _b.periodo_inicio, _b.periodo_fim, _familias, '[]', NULL,
    NULLIF(_payload->>'gerado_por','')::uuid, 'newline', 'newline_v1',
    'Newline (VW_COMERCIAL_FATURAMENTO, VALOR_MERCADORIA) — metas do upload ' || _base::text,
    CASE WHEN _ativar AND _anterior IS NOT NULL THEN NULL ELSE now() END)
  RETURNING id INTO _upload;
  INSERT INTO performance_private.rep_upload_values (upload_id, categoria_metas)
    SELECT _upload, categoria_metas FROM performance_private.rep_upload_values WHERE upload_id = _base;
  INSERT INTO performance_private.upload_category_family_targets (upload_id, categoria, familia, target_amount)
    SELECT _upload, categoria, familia, target_amount FROM performance_private.upload_category_family_targets WHERE upload_id = _base;

  FOR _row IN SELECT value FROM jsonb_array_elements(COALESCE(_payload->'rows', '[]'::jsonb)) LOOP
    _fpct := '{}'; _st := '{}'; _sum_meta := 0; _sum_val := 0;
    FOREACH _fam IN ARRAY _familias LOOP
      _meta := NULLIF(_row#>>ARRAY['metas', _fam], '')::numeric;
      _val := NULLIF(_row#>>ARRAY[_modalidade, _fam], '')::numeric;
      IF _meta > 0 AND _val IS NOT NULL THEN
        _pct := _val / _meta;
        _fpct := jsonb_set(_fpct, ARRAY[_fam], to_jsonb(round(_pct, 6)), true);
        _st := jsonb_set(_st, ARRAY[_fam], to_jsonb(performance_private.farol_from_ratio(_pct)), true);
        _sum_meta := _sum_meta + _meta; _sum_val := _sum_val + _val;
      END IF;
    END LOOP;
    INSERT INTO public.rep_performance_rows (company_id, upload_id, ordem, razao_social, categoria, metas_status, metas_cores, familia_pct,
      total_pct, total_pct_status, observacao)
    VALUES (_b.company_id, _upload, (_row->>'ordem')::int, _row->>'razao_social', NULLIF(_row->>'categoria', ''), _st, '{}', _fpct,
      CASE WHEN _sum_meta > 0 THEN round(_sum_val / _sum_meta, 6) END,
      CASE WHEN _sum_meta > 0 THEN performance_private.farol_from_ratio(_sum_val / _sum_meta) END,
      CASE WHEN _row#>>'{vinculo,status}' IN ('confirmada','grupo_confirmado','confirmada_sem_meta') THEN NULL
           ELSE 'Newline: vínculo pendente (' || (_row#>>'{vinculo,status}') || ')' END)
    RETURNING id INTO _row_id;
    INSERT INTO performance_private.rep_row_values (row_id, upload_id, total_meta, metas, realizado, media)
    VALUES (_row_id, _upload, NULLIF(_row->>'total_meta', '')::numeric, COALESCE(_row->'metas', '{}'),
      CASE WHEN _modalidade = 'realizado' THEN COALESCE(_row->'realizado', '{}') ELSE '{}'::jsonb END,
      CASE WHEN _modalidade = 'media' THEN COALESCE(_row->'media', '{}') ELSE '{}'::jsonb END);
    INSERT INTO newline_private.upload_row_links (row_id, upload_id, status, cod_clientes, motivo, valor_sem_familia, mensal)
    VALUES (_row_id, _upload, _row#>>'{vinculo,status}',
      ARRAY(SELECT jsonb_array_elements_text(COALESCE(_row#>'{vinculo,cod_clientes}', '[]'::jsonb))::int),
      _row#>>'{vinculo,motivo}', COALESCE(NULLIF(_row->>'valor_sem_familia', '')::numeric, 0), COALESCE(_row->'mensal', '{}'));
  END LOOP;

  INSERT INTO newline_private.upload_meta (upload_id, base_upload_id, sync_run_id, modalidade, competencias, regra_entrega_futura,
    diagnostico, comparacao, gerado_por)
  VALUES (_upload, _base, NULLIF(_payload->>'sync_run_id', '')::uuid, _modalidade,
    ARRAY(SELECT jsonb_array_elements_text(_payload->'competencias')::date), COALESCE(_payload->>'regra_entrega_futura', 'faturamento'),
    COALESCE(_payload->'diagnostico', '{}'), COALESCE(_payload->'comparacao', '{}'), NULLIF(_payload->>'gerado_por', '')::uuid);

  PERFORM performance_private.recompute_upload_numeric(_upload);

  IF _ativar AND _anterior IS NOT NULL THEN
    UPDATE public.rep_performance_uploads SET substituida_em = now(), substituida_por = _upload WHERE id = _anterior;
    UPDATE public.performance_data_source SET upload_newline_id = _upload, alterado_em = now()
      WHERE representative_id = _b.representative_id AND fonte = 'newline';
  END IF;
  RETURN jsonb_build_object('upload_id', _upload, 'ativo', _ativar AND _anterior IS NOT NULL, 'substituiu', _anterior);
END $$;

-- Representantes com fonte Newline (para regenerar após cada sincronização).
CREATE OR REPLACE FUNCTION public.newline_svc_reps_newline(_company uuid)
RETURNS TABLE (representative_id uuid, cod_representante integer, upload_manual_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.representative_id, m.cod_representante, s.upload_manual_id
  FROM public.performance_data_source s
  JOIN public.newline_rep_map m ON m.representative_id = s.representative_id AND m.ativo
  WHERE s.company_id = _company AND s.fonte = 'newline' AND s.upload_manual_id IS NOT NULL;
$$;

-- Clientes do PoolFlux da carteira do representante (vínculo por representative_id ou código ERP do rep).
CREATE OR REPLACE FUNCTION public.newline_svc_clientes_pf(_representative_id uuid, _cod_representante integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'razao_social', c.razao_social, 'nome_fantasia', c.nome_fantasia,
    'codigo_erp', c.codigo_erp, 'categoria', c.categoria_erp)), '[]'::jsonb)
  FROM public.clients c JOIN public.representatives r ON r.id = _representative_id AND r.company_id = c.company_id
  WHERE c.representative_id = _representative_id OR btrim(c.cod_representante) = _cod_representante::text;
$$;

CREATE OR REPLACE FUNCTION public.newline_svc_decisoes(_company uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('cod_cliente', cod_cliente, 'status', status, 'agrupamento', agrupamento)), '[]'::jsonb)
  FROM public.newline_client_links WHERE company_id = _company;
$$;

DO $$
DECLARE fn text;
BEGIN
  FOR fn IN SELECT format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid))
            FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname LIKE 'newline\_svc\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 5. Menu: gestores acessam a Performance Newline e a tela da integração (admins têm acesso global)
-- ---------------------------------------------------------------------------
INSERT INTO public.role_permissions (role, nav_key, allowed)
SELECT r.role, k.nav_key, r.role = 'gestor'::public.app_role
FROM (VALUES ('gestor'::public.app_role), ('agente'::public.app_role), ('comercial'::public.app_role)) AS r(role)
CROSS JOIN (VALUES ('performance.newline'), ('admin.integracao-newline')) AS k(nav_key)
ON CONFLICT (role, nav_key) DO NOTHING;
