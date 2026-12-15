// "Revisar vínculo": mostra como a linha de Performance está casada com o cadastro de
// clientes (pelo nome, como na importação) e permite confirmar o vínculo manualmente.
// A confirmação fica no ciclo de metas; o cadastro de clientes não é alterado.

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Link2, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { matchPerformanceRow } from "@/lib/client-commercial-resolver";
import { confirmMetasLink } from "@/lib/performance-metas.functions";
import type { GoalsState } from "@/lib/performance-metas-persistence";

export function RevisarVinculoDialog({
  open,
  onOpenChange,
  razaoSocial,
  categoria,
  repId,
  repName,
  rowId,
  enabled,
  confirmedClientId,
  onConfirmed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  razaoSocial: string;
  categoria: string | null;
  repId: string | null;
  repName: string;
  rowId: string;
  /** Banco habilitado (migration aplicada). */
  enabled: boolean;
  confirmedClientId: string | null;
  onConfirmed: (state: GoalsState) => void;
}) {
  const [escolhido, setEscolhido] = useState<string | null>(confirmedClientId);
  const [saving, setSaving] = useState(false);
  const { data: candidatos = [], isLoading, isError } = useQuery({
    queryKey: ["performance-metas", "vinculo", repId, rowId, razaoSocial],
    enabled: open && !!repId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clients")
        .select("id, razao_social, nome_fantasia, categoria, codigo_erp")
        .eq("representative_id", repId as string)
        .limit(1000);
      if (error) throw error;
      return (data ?? []).filter((c) => matchPerformanceRow(razaoSocial, c));
    },
  });

  useEffect(() => {
    if (open) setEscolhido(confirmedClientId);
  }, [open, rowId, confirmedClientId]);

  const candidato = candidatos.find((c) => c.id === escolhido);
  const podeConfirmar = enabled && !saving && !isError && !!candidato
    && escolhido !== confirmedClientId;

  async function confirmar() {
    if (!podeConfirmar || !candidato) return;
    setSaving(true);
    try {
      const res = await confirmMetasLink({ data: { rowId, clientId: candidato.id } });
      if (!res.available) throw new Error("A confirmação do vínculo está indisponível.");
      onConfirmed(res.state);
      toast.success("Vínculo confirmado.");
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível confirmar o vínculo.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="h-4 w-4" /> Revisar vínculo
          </DialogTitle>
          <DialogDescription>
            Confira o código ERP e o ID antes de confirmar. A operação vincula o ciclo de referência
            e os ciclos posteriores da mesma linha.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-sm">
          <div className="rounded-lg border border-border p-3 space-y-1">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
              Linha de Performance
            </p>
            <p className="font-medium">{razaoSocial}</p>
            <p className="text-xs text-muted-foreground">
              Representante: {repName} · Categoria: {categoria ?? "—"}
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
              Cadastros compatíveis pelo nome
            </p>
            {!repId ? (
              <p className="text-xs text-muted-foreground">Representante não identificado.</p>
            ) : isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
            ) : isError ? (
              <p role="alert" className="text-xs text-destructive">
                Não foi possível consultar os cadastros da carteira.
              </p>
            ) : candidatos.length === 0 ? (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Nenhum cadastro compatível encontrado na carteira deste representante.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {candidatos.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      disabled={!enabled || saving}
                      aria-pressed={escolhido === c.id}
                      onClick={() => setEscolhido(c.id)}
                      className={cn(
                        "flex w-full items-start justify-between gap-2 rounded-md border px-3 py-2 text-left",
                        "enabled:cursor-pointer enabled:hover:bg-muted/50",
                        escolhido === c.id ? "border-primary bg-primary/5" : "border-border",
                      )}
                    >
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5">
                          {confirmedClientId === c.id && (
                            <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          )}
                          {c.razao_social}
                          {c.nome_fantasia && (
                            <span className="text-muted-foreground"> · {c.nome_fantasia}</span>
                          )}
                        </span>
                        <span className="block break-all text-xs text-muted-foreground">
                          ERP {c.codigo_erp || "—"} · ID {c.id}
                        </span>
                      </span>
                      <Badge
                        variant="outline"
                        className={
                          categoria && c.categoria && c.categoria !== categoria
                            ? "border-amber-500/40 text-amber-700 dark:text-amber-400"
                            : ""
                        }
                      >
                        {c.categoria ?? "—"}
                      </Badge>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {candidatos.length > 1 && (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Mais de um cadastro compatível: o vínculo por nome é ambíguo.
              </p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
          <Button
            onClick={confirmar}
            disabled={!podeConfirmar}
            title={enabled ? undefined : "Disponível após a aplicação da migration"}
          >
            {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            {escolhido && escolhido === confirmedClientId
              ? "Vínculo confirmado"
              : "Confirmar vínculo"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
