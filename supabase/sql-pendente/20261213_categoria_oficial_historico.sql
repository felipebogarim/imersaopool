-- PENDENTE DE AUTORIZAÇÃO: não é migration e não é aplicado automaticamente.
-- Aplicar no SQL Editor do Lovable Cloud somente após autorização.
--
-- Histórico oficial de categoria comercial do cliente (Silver/Gold/Black), com vigência.
-- Hoje só existe clients.categoria (valor atual, sem data de vigência, sem categoria anterior, sem
-- critério nem responsável). Este arquivo cria o registro que faltava, SEM fabricar histórico:
--   * nenhuma linha retroativa é inserida; a categoria atual continua em clients.categoria e a tela
--     mostra "vigência não registrada" até a primeira decisão formal;
--   * cada decisão (revisão semestral de subida vigente 1º/jul ou 1º/jan, revisão anual de queda jan–dez vigente 1º/jan, ajuste manual) é uma linha imutável com
--     categoria anterior, nova, vigência, período e faturamento apurados, critérios (pisos), origem e
--     responsável; não há UPDATE nem DELETE;
--   * a função registrar_decisao_categoria grava a decisão e, na mesma transação, a categoria nova em
--     clients.categoria, só quando a vigência já começou (decisão futura fica agendada no histórico);
--     ela só é executável pelo servidor (service_role), depois da prévia recalculada, da conferência
--     de papel (admin/gestor) e da certificação financeira (categoria-oficial.functions.ts);
--   * reverter = nova decisão (resultado 'reversao') que aponta a revertida; nada é apagado.
-- Leitura: administradores/gestores da empresa e demais usuários internos da empresa (a categoria
-- não é sigilosa); o faturamento apurado (R$) só para administradores/gestores, pela função de leitura.
-- Representante externo (portal): bloqueado, como nas demais tabelas (block_external_rep).
--
-- COMO APLICAR: colar o arquivo inteiro e executar uma vez. Transação única; não altera dados.
-- Reverter a implantação (antes de qualquer decisão registrada):
--           DROP FUNCTION public.registrar_decisao_categoria, public.categoria_oficial_vigente;
--           DROP TABLE public.client_category_decisions;

BEGIN;

CREATE TABLE IF NOT EXISTS public.client_category_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  categoria_anterior public.client_category,
  categoria_nova public.client_category NOT NULL,
  tipo_revisao text NOT NULL CHECK (tipo_revisao IN ('anual', 'semestral', 'manual')),
  resultado text NOT NULL CHECK (resultado IN ('promovida', 'mantida', 'rebaixada', 'ajuste', 'reversao')),
  revoga_decisao uuid REFERENCES public.client_category_decisions(id),
  vigente_desde date NOT NULL,
  periodo_inicio date,
  periodo_fim date,
  faturamento_apurado numeric(14, 2),
  fonte_faturamento text CHECK (fonte_faturamento IN ('newline', 'planilha', 'manual')),
  criterios jsonb NOT NULL DEFAULT '{}'::jsonb,
  origem text NOT NULL CHECK (origem IN ('revisao_oficial', 'decisao_gestor')),
  justificativa text,
  decidido_por uuid NOT NULL,
  decidido_em timestamptz NOT NULL DEFAULT now(),
  CHECK (tipo_revisao <> 'anual' OR (extract(month FROM vigente_desde) = 1 AND extract(day FROM vigente_desde) = 1)),
  -- semestral (só subida): vigente 1º/jul (1º semestre) ou 1º/jan (2º semestre)
  CHECK (tipo_revisao <> 'semestral' OR (extract(month FROM vigente_desde) IN (1, 7) AND extract(day FROM vigente_desde) = 1)),
  -- revisão oficial exige o período e o faturamento real apurados
  CHECK (origem <> 'revisao_oficial' OR (periodo_inicio IS NOT NULL AND periodo_fim IS NOT NULL AND faturamento_apurado IS NOT NULL)),
  -- decisão administrativa (abaixo de Silver, reversão) exige justificativa
  CHECK (origem <> 'decisao_gestor' OR length(btrim(coalesce(justificativa, ''))) >= 10),
  CHECK (resultado <> 'reversao' OR revoga_decisao IS NOT NULL),
  UNIQUE (client_id, tipo_revisao, vigente_desde, decidido_em)
);
CREATE INDEX IF NOT EXISTS client_category_decisions_cli ON public.client_category_decisions (client_id, vigente_desde DESC);

ALTER TABLE public.client_category_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.client_category_decisions FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.client_category_decisions FROM authenticated;
GRANT SELECT ON public.client_category_decisions TO authenticated;
GRANT ALL ON public.client_category_decisions TO service_role;
DROP POLICY IF EXISTS client_category_decisions_staff_read ON public.client_category_decisions;
CREATE POLICY client_category_decisions_staff_read ON public.client_category_decisions
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id() AND public.is_admin_or_gestor(auth.uid()));
DROP POLICY IF EXISTS block_external_rep ON public.client_category_decisions;
CREATE POLICY block_external_rep ON public.client_category_decisions AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT NOT public.is_external_rep(auth.uid()))) WITH CHECK ((SELECT NOT public.is_external_rep(auth.uid())));

-- Imutável: histórico nunca é reescrito.
CREATE OR REPLACE FUNCTION public.client_category_decisions_imutavel()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Histórico de categoria é imutável: registre uma nova decisão';
END $$;
DROP TRIGGER IF EXISTS client_category_decisions_imutavel ON public.client_category_decisions;
CREATE TRIGGER client_category_decisions_imutavel BEFORE UPDATE OR DELETE ON public.client_category_decisions
  FOR EACH ROW EXECUTE FUNCTION public.client_category_decisions_imutavel();

-- Categoria oficial vigente numa data: a última decisão já vigente; sem decisão, clients.categoria
-- (com vigente_desde nulo = "vigência não registrada"). Sem valores financeiros.
CREATE OR REPLACE FUNCTION public.categoria_oficial_vigente(_client_id uuid, _em date DEFAULT current_date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN c.id IS NULL THEN NULL ELSE jsonb_build_object(
    'categoria', COALESCE(d.categoria_nova, c.categoria),
    'categoria_anterior', d.categoria_anterior,
    'vigente_desde', d.vigente_desde,
    'tipo_revisao', d.tipo_revisao,
    'resultado', d.resultado,
    'origem', d.origem,
    'decidido_em', d.decidido_em,
    'registrada', d.id IS NOT NULL) END
  FROM public.clients c
  LEFT JOIN LATERAL (
    SELECT * FROM public.client_category_decisions x
    WHERE x.client_id = c.id AND x.vigente_desde <= _em
      -- decisão revertida deixa de valer (a reversão fica registrada e a original é mantida)
      AND NOT EXISTS (SELECT 1 FROM public.client_category_decisions r WHERE r.revoga_decisao = x.id)
    ORDER BY x.vigente_desde DESC, x.decidido_em DESC LIMIT 1
  ) d ON true
  WHERE c.id = _client_id
    AND c.company_id = public.current_company_id()
    AND NOT public.is_external_rep(auth.uid());
$$;

-- Registro formal. Só o servidor chama (service_role), depois de conferir papel, prévia e certificação.
CREATE OR REPLACE FUNCTION public.registrar_decisao_categoria(
  _company uuid, _client_id uuid, _categoria_nova public.client_category, _tipo_revisao text,
  _resultado text, _vigente_desde date, _periodo_inicio date, _periodo_fim date, _faturamento numeric,
  _fonte text, _criterios jsonb, _origem text, _justificativa text, _revoga uuid, _decidido_por uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _anterior public.client_category; _id uuid;
BEGIN
  IF NOT public.is_admin_or_gestor(_decidido_por) OR public.is_external_rep(_decidido_por) THEN
    RAISE EXCEPTION 'Acesso negado';
  END IF;
  SELECT categoria INTO _anterior FROM public.clients WHERE id = _client_id AND company_id = _company FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cliente não encontrado'; END IF;
  IF _revoga IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.client_category_decisions
      WHERE id = _revoga AND client_id = _client_id) THEN
    RAISE EXCEPTION 'Decisão revertida não pertence ao cliente';
  END IF;
  INSERT INTO public.client_category_decisions (company_id, client_id, categoria_anterior, categoria_nova,
    tipo_revisao, resultado, revoga_decisao, vigente_desde, periodo_inicio, periodo_fim, faturamento_apurado,
    fonte_faturamento, criterios, origem, justificativa, decidido_por)
  VALUES (_company, _client_id, _anterior, _categoria_nova, _tipo_revisao, _resultado, _revoga, _vigente_desde,
    _periodo_inicio, _periodo_fim, _faturamento, _fonte, COALESCE(_criterios, '{}'::jsonb), _origem,
    _justificativa, _decidido_por)
  RETURNING id INTO _id;
  IF _vigente_desde <= current_date THEN
    UPDATE public.clients SET categoria = _categoria_nova WHERE id = _client_id;
  END IF;
  RETURN _id;
END $$;

REVOKE ALL ON FUNCTION public.categoria_oficial_vigente(uuid, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.registrar_decisao_categoria(uuid, uuid, public.client_category, text, text, date, date, date, numeric, text, jsonb, text, text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.categoria_oficial_vigente(uuid, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_decisao_categoria(uuid, uuid, public.client_category, text, text, date, date, date, numeric, text, jsonb, text, text, uuid, uuid) TO service_role;

COMMIT;
