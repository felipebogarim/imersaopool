// Performance dos representantes: fonte única é a integração Newline (faturamento oficial) com as
// metas do módulo Metas. Não há mais planilhas nem versões; representante sem código Newline ativo
// aparece como "sem vínculo com a integração".
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Lightbulb, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AcoesSugeridasDialog } from "@/components/AcoesSugeridasDialog";
import { BISection } from "@/components/BISection";
import { PerformanceNewlinePainel } from "@/components/newline/PerformanceNewlinePainel";
import { fonteDoRepresentante } from "@/lib/performance-newline-cliente";

export const Route = createFileRoute("/_authenticated/representantes/performance")({
  head: () => ({ meta: [{ title: "Performance — Representantes" }] }),
  validateSearch: (search: Record<string, unknown>): { rep?: string; bi?: boolean } => ({
    rep: typeof search.rep === "string" ? search.rep : undefined,
    bi: search.bi === "1" || search.bi === true ? true : undefined,
  }),
  component: PerformancePageContent,
});

type Rep = { id: string; nome: string | null };
type SupabaseAny = {
  from: (t: string) => {
    select: (c: string) => {
      eq: (
        c: string,
        v: unknown,
      ) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;
    };
  };
};

export function PerformancePageContent() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  // O representante vive na URL (?rep=<id>): o "voltar" de uma análise de cliente retorna para ele.
  const repId = search.rep ?? "";
  const setRepId = (id: string) =>
    navigate({ to: "/representantes/performance", search: { rep: id || undefined } });
  const [acoesOpen, setAcoesOpen] = useState(false);

  const { data: reps = [], isLoading: loadingReps } = useQuery({
    queryKey: ["perf-reps"],
    queryFn: async () =>
      ((await supabase.from("representatives").select("id, nome").order("nome")).data ??
        []) as Rep[],
  });
  // Código Newline ativo por representante (leitura da equipe; RLS da integração).
  const { data: codigos } = useQuery({
    queryKey: ["perf-rep-codigos"],
    queryFn: async () => {
      // Tabela da integração ainda fora dos tipos gerados.
      const { data, error } = await (supabase as unknown as SupabaseAny)
        .from("newline_rep_map")
        .select("representative_id, cod_representante")
        .eq("ativo", true);
      if (error) throw error;
      return new Map(
        ((data ?? []) as { representative_id: string; cod_representante: number }[]).map((m) => [
          m.representative_id,
          Number(m.cod_representante),
        ]),
      );
    },
  });
  const { data: fonteRep, error: erroFonte } = useQuery({
    queryKey: ["perf-fonte", repId],
    enabled: !!repId,
    staleTime: 60_000,
    retry: 1,
    queryFn: () => fonteDoRepresentante(repId),
  });
  const repNome = reps.find((r) => r.id === repId)?.nome ?? "";
  const lista = [...reps].sort((a, b) => {
    const va = codigos?.has(a.id) ? 0 : 1;
    const vb = codigos?.has(b.id) ? 0 : 1;
    return va - vb || String(a.nome ?? "").localeCompare(String(b.nome ?? ""), "pt-BR");
  });

  return (
    <div>
      <PageHeader
        title="Performance"
        subtitle="Faturamento oficial da integração e metas do módulo Metas"
        actions={
          repId ? (
            <>
              <Button variant="ghost" onClick={() => setRepId("")}>
                <ChevronLeft className="h-4 w-4 mr-1" /> Voltar
              </Button>
              <Button variant="outline" onClick={() => setAcoesOpen(true)}>
                <Lightbulb className="h-4 w-4 mr-1" /> Ações Sugeridas
              </Button>
              <Button variant="outline" asChild>
                <Link to="/clientes-bi-batch/$repId" params={{ repId }}>
                  <Users className="h-4 w-4 mr-1" /> BI dos clientes
                </Link>
              </Button>
            </>
          ) : null
        }
      />

      {!repId ? (
        <div className="p-4 sm:p-8">
          <div className="surface rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-border flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Representantes</p>
                <p className="text-xs text-muted-foreground">
                  A Performance vem da integração Newline. Metas são definidas no módulo Metas.
                </p>
              </div>
              <span className="text-xs text-muted-foreground">
                {lista.length} representante{lista.length === 1 ? "" : "s"}
              </span>
            </div>
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-2">Representante</th>
                  <th className="text-left px-4 py-2">Integração</th>
                  <th className="px-2 py-2 w-12"></th>
                </tr>
              </thead>
              <tbody>
                {loadingReps ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">
                      Carregando…
                    </td>
                  </tr>
                ) : lista.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-10 text-center text-muted-foreground">
                      Nenhum representante cadastrado.
                    </td>
                  </tr>
                ) : (
                  lista.map((r) => {
                    const cod = codigos?.get(r.id);
                    return (
                      <tr
                        key={r.id}
                        className="border-t border-border hover:bg-muted/30 cursor-pointer"
                        onClick={() => setRepId(r.id)}
                      >
                        <td className="px-4 py-3 font-medium">{r.nome ?? "—"}</td>
                        <td className="px-4 py-3">
                          {cod ? (
                            <Badge variant="secondary">Newline · código {cod}</Badge>
                          ) : (
                            <span className="text-muted-foreground">
                              Sem vínculo com a integração
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2 text-right">
                          <ChevronRight className="h-4 w-4 text-muted-foreground" />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : erroFonte ? (
        <div className="p-4 sm:p-8">
          <div
            role="alert"
            className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-6 text-sm"
          >
            Não foi possível verificar a integração deste representante:{" "}
            {erroFonte instanceof Error ? erroFonte.message : "erro desconhecido"}
          </div>
        </div>
      ) : !fonteRep ? (
        <div className="p-4 sm:p-8">
          <div className="rounded-xl border bg-card px-4 py-12 text-center text-sm text-muted-foreground">
            Carregando a Performance da integração…
          </div>
        </div>
      ) : fonteRep.fonte !== "newline" ? (
        <div className="p-4 sm:p-8">
          <div className="rounded-xl border bg-card px-4 py-12 text-center text-sm">
            <p className="font-medium">
              {repNome || "Representante"}: sem vínculo com a integração
            </p>
            <p className="mt-1 text-muted-foreground">
              Vincule o código do representante na administração da integração Newline para ver a
              Performance.
            </p>
          </div>
        </div>
      ) : (
        <div className="p-4 sm:p-8 space-y-6">
          <PerformanceNewlinePainel
            repId={repId}
            repNome={repNome}
            equipe={fonteRep.nivel === "equipe"}
            atualizacao={fonteRep.atualizacao ?? "sem_permissao"}
            motivoBloqueio={fonteRep.motivo ?? null}
          />
          <BISection
            repId={repId}
            repName={repNome}
            defaultOpen={!!search.bi && repId === search.rep}
          />
        </div>
      )}

      <AcoesSugeridasDialog
        open={acoesOpen}
        onOpenChange={setAcoesOpen}
        repId={repId}
        uploadId={null}
        repName={repNome}
      />
    </div>
  );
}
