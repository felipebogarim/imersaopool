-- Schema FICTÍCIO para testar o proxy contra um PostgREST real. Nada aqui existe no Supabase compartilhado.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE ROLE authenticator LOGIN NOINHERIT PASSWORD 'teste';
GRANT anon, authenticated, service_role TO authenticator;

CREATE TABLE public.clients (id text PRIMARY KEY, company_id uuid NOT NULL, nome text);
INSERT INTO public.clients VALUES
  ('c1', '11111111-1111-4111-8111-111111111111', 'Cliente Newline (fictício)'),
  ('c2', '22222222-2222-4222-8222-222222222222', 'Cliente de outra empresa (fictício)');
CREATE TABLE public.auditoria (em timestamptz DEFAULT now());

-- Escrita indireta: função VOLATILE que grava
CREATE FUNCTION public.grava() RETURNS void LANGUAGE sql VOLATILE AS 'INSERT INTO public.auditoria DEFAULT VALUES';
-- Função liberada no proxy, mas "maliciosa": declarada STABLE e chamando a gravação por dentro
CREATE FUNCTION public.newline_svc_decisoes(_company uuid) RETURNS int LANGUAGE plpgsql STABLE SECURITY DEFINER AS $$
BEGIN PERFORM public.grava(); RETURN 1; END $$;
-- Função liberada e honesta
CREATE FUNCTION public.newline_svc_clientes(_company uuid) RETURNS SETOF public.clients LANGUAGE sql STABLE AS
  'SELECT * FROM public.clients WHERE company_id = _company';
-- Função VOLATILE (o PostgREST não deve aceitá-la por GET)
CREATE FUNCTION public.newline_svc_totais(_company uuid, _inicio date, _fim date) RETURNS int LANGUAGE sql VOLATILE AS
  'INSERT INTO public.auditoria DEFAULT VALUES RETURNING 1';

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
