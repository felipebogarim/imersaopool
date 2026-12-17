import { createFileRoute } from "@tanstack/react-router";

/**
 * Consultas SOMENTE LEITURA do Orca (auditoria). Sem sessão de usuário: cada chamada é assinada com
 * Ed25519 pela VPS e conferida com a chave pública. Lógica em `orca-auditoria.server.ts`.
 */
export const Route = createFileRoute("/api/public/orca-auditoria")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleOrcaAuditoriaRequest } = await import("@/lib/orca-auditoria.server");
        return handleOrcaAuditoriaRequest(request);
      },
    },
  },
});
