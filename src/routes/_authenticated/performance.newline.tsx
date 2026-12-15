// A antiga homologação (versões Newline geradas a partir de planilhas) deixou de existir: a
// Performance usa só a integração. O endereço antigo leva para a Performance dos representantes.
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/performance/newline")({
  beforeLoad: () => {
    throw redirect({ to: "/representantes/performance" });
  },
});
