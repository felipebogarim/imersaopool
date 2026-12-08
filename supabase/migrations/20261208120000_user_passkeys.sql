-- Acesso por biometria (Passkeys/WebAuthn), portado do GRO Hub.
-- Só material PÚBLICO do WebAuthn é guardado: nenhum dado biométrico sai do dispositivo.
-- Toda leitura/escrita passa pela rota de servidor /api/public/passkeys (service role);
-- o navegador só pode ler as próprias passkeys. Idempotente.

CREATE TABLE IF NOT EXISTS public.user_passkeys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  credential_id text NOT NULL,
  public_key text NOT NULL,
  sign_counter bigint NOT NULL DEFAULT 0 CHECK (sign_counter >= 0),
  transports text[] NOT NULL DEFAULT '{}',
  device_type text CHECK (device_type IS NULL OR device_type IN ('singleDevice', 'multiDevice')),
  backed_up boolean NOT NULL DEFAULT false,
  friendly_name text NOT NULL CHECK (length(btrim(friendly_name)) BETWEEN 1 AND 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

CREATE INDEX IF NOT EXISTS user_passkeys_user_idx
  ON public.user_passkeys (user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS user_passkeys_active_credential_idx
  ON public.user_passkeys (credential_id) WHERE revoked_at IS NULL;

ALTER TABLE public.user_passkeys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_passkeys FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.user_passkeys TO authenticated;
GRANT ALL ON public.user_passkeys TO service_role;

DROP POLICY IF EXISTS user_passkeys_select_own ON public.user_passkeys;
CREATE POLICY user_passkeys_select_own ON public.user_passkeys
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS block_external_rep ON public.user_passkeys;
CREATE POLICY block_external_rep ON public.user_passkeys
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT NOT public.is_external_rep(auth.uid())))
  WITH CHECK ((SELECT NOT public.is_external_rep(auth.uid())));

-- Challenges curtos (5 min), de uso único; acessíveis só ao service role.
CREATE TABLE IF NOT EXISTS public.user_passkey_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('registration', 'authentication')),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_passkey_challenges_expiry_idx
  ON public.user_passkey_challenges (expires_at);

ALTER TABLE public.user_passkey_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_passkey_challenges FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.user_passkey_challenges TO service_role;

DROP POLICY IF EXISTS block_external_rep ON public.user_passkey_challenges;
CREATE POLICY block_external_rep ON public.user_passkey_challenges
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT NOT public.is_external_rep(auth.uid())))
  WITH CHECK ((SELECT NOT public.is_external_rep(auth.uid())));

COMMENT ON TABLE public.user_passkeys IS
  'WebAuthn public credentials only; no biometric or authenticator secrets are stored.';
COMMENT ON TABLE public.user_passkey_challenges IS
  'Short-lived, single-use WebAuthn challenges; accessible only to service_role.';
