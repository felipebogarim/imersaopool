import { createFileRoute } from "@tanstack/react-router";

/**
 * Acesso por biometria (Passkeys/WebAuthn). Ações em `body.action`:
 * authentication-options / authentication-verify (sem sessão) e
 * registration-options / registration-verify / list / rename / revoke (com Bearer).
 * A lógica (service role) fica em `passkeys.server.ts`, carregada só no servidor.
 */
export const Route = createFileRoute("/api/public/passkeys")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handlePasskeyRequest } = await import("@/lib/passkeys/passkeys.server");
        return handlePasskeyRequest(request);
      },
    },
  },
});
