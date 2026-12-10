import { createFileRoute } from "@tanstack/react-router";

/**
 * Canal do worker Newline (VPS) para gravar a carga de faturamento. Sem sessão de usuário: cada
 * chamada é assinada com HMAC (NEWLINE_WORKER_SECRET) e só aceita as funções newline_svc_* do
 * worker, com argumentos validados. A lógica fica em `newline-gateway.server.ts`.
 */
export const Route = createFileRoute("/api/public/newline-worker")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleNewlineWorkerRequest } = await import("@/lib/newline-gateway.server");
        return handleNewlineWorkerRequest(request);
      },
    },
  },
});
