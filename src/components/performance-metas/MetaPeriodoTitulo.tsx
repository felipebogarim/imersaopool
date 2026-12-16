// Período da meta: título fixo do semestre para o qual a meta vale (1º jan–jun · 2º jul–dez) e um
// botão discreto para atualizar o período (uso semestral). Na atualização o sistema pergunta se
// mantém as mesmas metas no próximo semestre (renovação copia as metas vigentes) ou se revisa.
import { useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CalendarRange, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cycleInfo, type GoalsCycle, type GoalsState } from "@/lib/performance-metas-persistence";
import { semestreDaCompetencia } from "@/lib/performance-metas-referencia";
import { renewMetasCycle } from "@/lib/performance-metas.functions";

export function MetaPeriodoTitulo({
  rowId,
  competencia,
  cycle,
  proximo,
  enabled,
  canManage,
  onRenewed,
  onRevisar,
}: {
  rowId: string;
  /** Competência a partir da qual a meta vale (início do semestre da meta). */
  competencia: string;
  cycle: GoalsCycle | null;
  proximo: GoalsCycle | null;
  enabled: boolean;
  canManage: boolean;
  onRenewed: (s: GoalsState) => void;
  onRevisar: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [busy, setBusy] = useState(false);
  const sem = semestreDaCompetencia(competencia);
  const programado =
    proximo?.inicio.slice(0, 7) === sem.inicio.slice(0, 7) ||
    cycle?.inicio.slice(0, 7) === sem.inicio.slice(0, 7);
  const vigente = cycle ? cycleInfo(cycle) : null;

  async function manter() {
    setBusy(true);
    try {
      const res = await renewMetasCycle({ data: { rowId, meses: 6 } });
      if (res.available) onRenewed(res.state);
      toast.success(`Metas mantidas para o ${sem.titulo} (${sem.faixa}).`);
      setAberto(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível atualizar o período.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <CalendarRange className="h-4 w-4 text-primary" />
      <h2 className="text-sm font-semibold">
        Meta do {sem.titulo}
        <span className="ml-1 font-normal text-muted-foreground">· {sem.faixa}</span>
      </h2>
      {!enabled ? (
        <span className="inline-flex items-center gap-1 text-[11px] text-red-700 dark:text-red-400">
          <AlertTriangle className="h-3.5 w-3.5" /> Persistência indisponível · alterações não serão
          gravadas
        </span>
      ) : (
        canManage && (
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-2 text-[11px] text-muted-foreground"
            onClick={() => setAberto(true)}
            title="Uso semestral: renovar ou revisar a meta do próximo semestre"
          >
            <RefreshCw className="mr-1 h-3 w-3" /> Atualizar período da meta
          </Button>
        )
      )}

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Atualizar período da meta</DialogTitle>
            <DialogDescription>
              {programado
                ? `O ${sem.titulo} (${sem.faixa}) já está programado. Você pode revisar as metas dele; o próximo período fica disponível no semestre seguinte.`
                : `A meta passa a valer para o ${sem.titulo} (${sem.faixa}). Deseja manter as mesmas metas${vigente ? ` do ${vigente.label}` : ""} ou revisar?`}
            </DialogDescription>
          </DialogHeader>
          {!cycle && (
            <p className="text-xs text-muted-foreground">
              Ainda não há metas gravadas para este cliente: o período é criado ao salvar a primeira
              meta.
            </p>
          )}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => {
                setAberto(false);
                onRevisar();
              }}
            >
              Revisar metas
            </Button>
            {!programado && cycle && (
              <Button onClick={() => void manter()} disabled={busy}>
                {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                Manter as mesmas metas
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
