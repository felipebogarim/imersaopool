-- Comentários por portfólio no painel de METAS (/performance/metas/$rowId).
-- Um comentário vigente por cliente × portfólio; ao substituir, o anterior vai para o
-- histórico (replaced_at preenchido). Admin global pode editar qualquer comentário a
-- qualquer momento; cada edição guarda a versão anterior em `edicoes`.
-- O cliente é identificado como nas metas: empresa + representante + cliente_key
-- (upper(btrim(razao_social))), para sobreviver a novos uploads de performance.
-- Idempotente.

CREATE TABLE IF NOT EXISTS public.performance_goal_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  representative_id uuid NOT NULL,
  cliente_key text NOT NULL,
  familia text NOT NULL,
  contexto text NOT NULL CHECK (contexto IN
    ('imersao_campo', 'entrevista_rep', 'visita_cliente', 'reuniao_interna', 'outro')),
  comentario text NOT NULL CHECK (length(btrim(comentario)) > 0),
  author_id uuid NOT NULL,
  author_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz,
  edited_by uuid,
  edited_by_name text,
  edicoes jsonb NOT NULL DEFAULT '[]'::jsonb,
  replaced_at timestamptz,
  replaced_by uuid REFERENCES public.performance_goal_comments(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS performance_goal_comments_vigente_uniq
  ON public.performance_goal_comments (company_id, representative_id, cliente_key, familia)
  WHERE replaced_at IS NULL;
CREATE INDEX IF NOT EXISTS performance_goal_comments_cliente_idx
  ON public.performance_goal_comments (company_id, representative_id, cliente_key, created_at DESC);

ALTER TABLE public.performance_goal_comments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.performance_goal_comments FROM PUBLIC, anon, authenticated;
-- Leitura direta só para gestão; escrita somente pelas RPCs abaixo.
GRANT SELECT ON public.performance_goal_comments TO authenticated;
GRANT ALL ON public.performance_goal_comments TO service_role;

DROP POLICY IF EXISTS performance_goal_comments_staff_select ON public.performance_goal_comments;
CREATE POLICY performance_goal_comments_staff_select ON public.performance_goal_comments
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id() AND public.is_admin_or_gestor(auth.uid()));

DROP POLICY IF EXISTS block_external_rep ON public.performance_goal_comments;
CREATE POLICY block_external_rep ON public.performance_goal_comments
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT NOT public.is_external_rep(auth.uid())))
  WITH CHECK ((SELECT NOT public.is_external_rep(auth.uid())));

-- Nome de exibição do autor (perfil → e-mail).
CREATE OR REPLACE FUNCTION public.performance_goal_comment_author(_uid uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(NULLIF(btrim(p.full_name), ''), p.email)
  FROM public.profiles p WHERE p.id = _uid
$$;
REVOKE ALL ON FUNCTION public.performance_goal_comment_author(uuid) FROM PUBLIC, anon, authenticated;

-- Todos os comentários (vigentes e histórico) do cliente da linha.
CREATE OR REPLACE FUNCTION public.get_performance_goal_comments(_row_id uuid)
RETURNS SETOF public.performance_goal_comments
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _ctx jsonb := public.performance_goal_staff_ctx(_row_id);
BEGIN
  RETURN QUERY
    SELECT * FROM public.performance_goal_comments c
    WHERE c.company_id = (_ctx->>'company_id')::uuid
      AND c.representative_id = (_ctx->>'representative_id')::uuid
      AND c.cliente_key = _ctx->>'cliente_key'
    ORDER BY c.created_at DESC;
END $$;

-- Grava o novo comentário do portfólio; o vigente anterior vai para o histórico.
CREATE OR REPLACE FUNCTION public.set_performance_goal_comment(
  _row_id uuid, _familia text, _contexto text, _comentario text)
RETURNS public.performance_goal_comments
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _ctx jsonb := public.performance_goal_staff_ctx(_row_id);
  _uid uuid := auth.uid();
  _old uuid;
  _new public.performance_goal_comments;
BEGIN
  IF length(btrim(COALESCE(_comentario, ''))) = 0 THEN
    RAISE EXCEPTION 'Comentário vazio.';
  END IF;
  IF length(btrim(COALESCE(_familia, ''))) = 0 THEN
    RAISE EXCEPTION 'Portfólio não informado.';
  END IF;
  PERFORM public.performance_goal_lock(_ctx);

  UPDATE public.performance_goal_comments
     SET replaced_at = now()
   WHERE company_id = (_ctx->>'company_id')::uuid
     AND representative_id = (_ctx->>'representative_id')::uuid
     AND cliente_key = _ctx->>'cliente_key'
     AND familia = _familia
     AND replaced_at IS NULL
  RETURNING id INTO _old;

  INSERT INTO public.performance_goal_comments
    (company_id, representative_id, cliente_key, familia, contexto, comentario,
     author_id, author_name)
  VALUES ((_ctx->>'company_id')::uuid, (_ctx->>'representative_id')::uuid,
          _ctx->>'cliente_key', _familia, _contexto, btrim(_comentario),
          _uid, public.performance_goal_comment_author(_uid))
  RETURNING * INTO _new;

  IF _old IS NOT NULL THEN
    UPDATE public.performance_goal_comments SET replaced_by = _new.id WHERE id = _old;
  END IF;
  RETURN _new;
END $$;

-- Edição pelo admin global (vigente ou histórico); guarda a versão anterior.
CREATE OR REPLACE FUNCTION public.edit_performance_goal_comment(
  _id uuid, _contexto text, _comentario text)
RETURNS public.performance_goal_comments
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _cur public.performance_goal_comments;
  _new public.performance_goal_comments;
BEGIN
  IF NOT public.has_role(_uid, 'admin') THEN
    RAISE EXCEPTION 'Somente o admin global pode editar comentários.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO _cur FROM public.performance_goal_comments WHERE id = _id FOR UPDATE;
  IF _cur.id IS NULL OR _cur.company_id IS DISTINCT FROM public.current_company_id() THEN
    RAISE EXCEPTION 'Comentário não encontrado.';
  END IF;
  IF length(btrim(COALESCE(_comentario, ''))) = 0 THEN
    RAISE EXCEPTION 'Comentário vazio.';
  END IF;

  UPDATE public.performance_goal_comments
     SET comentario = btrim(_comentario),
         contexto = _contexto,
         edited_at = now(),
         edited_by = _uid,
         edited_by_name = public.performance_goal_comment_author(_uid),
         edicoes = edicoes || jsonb_build_array(jsonb_build_object(
           'comentario', _cur.comentario,
           'contexto', _cur.contexto,
           'substituido_em', now(),
           'editado_por', _uid))
   WHERE id = _id
  RETURNING * INTO _new;
  RETURN _new;
END $$;

REVOKE ALL ON FUNCTION public.get_performance_goal_comments(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_performance_goal_comment(uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.edit_performance_goal_comment(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_performance_goal_comments(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_performance_goal_comment(uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.edit_performance_goal_comment(uuid, text, text) TO authenticated;
