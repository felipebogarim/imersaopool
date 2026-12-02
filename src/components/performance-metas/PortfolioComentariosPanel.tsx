// Bloco de comentários por portfólio do painel de METAS: um comentário vigente por portfólio,
// substituições vão para o histórico (oculto atrás de um link discreto) e o admin global pode
// editar qualquer comentário.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, MessageSquareText, Pencil, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { type CanonicalFamily } from "@/lib/client-bi-familias";
import { METAS_FAMILIES, METAS_FAMILY_LABEL } from "@/lib/performance-metas";
import {
  COMMENT_CONTEXTS,
  COMMENT_CONTEXT_LABEL,
  commentsForFamily,
  formatCommentDate,
  type CommentContext,
  type GoalComment,
} from "@/lib/performance-goal-comments";

// RPCs novas ainda fora do `types.ts` gerado.
type RpcClient = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
};
const rpc = supabase as unknown as RpcClient;

type Draft = { mode: "novo" | "editar"; id?: string; contexto: CommentContext; texto: string };

export function PortfolioComentariosPanel({
  rowId,
  selected,
  onSelect,
  swatches,
  isAdmin,
}: {
  rowId: string;
  selected: CanonicalFamily;
  onSelect: (familia: CanonicalFamily) => void;
  swatches: string[];
  isAdmin: boolean;
}) {
  const queryClient = useQueryClient();
  const queryKey = ["performance-goal-comments", rowId];
  const [draft, setDraft] = useState<Draft | null>(null);
  const [verHistorico, setVerHistorico] = useState(false);
  const [saving, setSaving] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: async () => {
      const { data, error } = await rpc.rpc("get_performance_goal_comments", { _row_id: rowId });
      if (error) {
        // Migration ainda não aplicada: o bloco avisa em vez de quebrar o painel.
        if (error.code === "PGRST202" || error.code === "42883") {
          return { available: false as const, list: [] as GoalComment[] };
        }
        throw new Error(error.message);
      }
      return { available: true as const, list: (data ?? []) as GoalComment[] };
    },
  });

  const list = data?.list ?? [];
  const { vigente, historico } = commentsForFamily(list, selected);

  function selecionar(f: CanonicalFamily) {
    setDraft(null);
    setVerHistorico(false);
    onSelect(f);
  }

  async function salvar() {
    if (!draft || !draft.texto.trim()) return;
    setSaving(true);
    try {
      const { error } =
        draft.mode === "editar"
          ? await rpc.rpc("edit_performance_goal_comment", {
              _id: draft.id,
              _contexto: draft.contexto,
              _comentario: draft.texto,
            })
          : await rpc.rpc("set_performance_goal_comment", {
              _row_id: rowId,
              _familia: selected,
              _contexto: draft.contexto,
              _comentario: draft.texto,
            });
      if (error) throw new Error(error.message);
      await queryClient.invalidateQueries({ queryKey });
      toast.success(draft.mode === "editar" ? "Comentário editado." : "Comentário salvo.");
      setDraft(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao salvar o comentário.");
    } finally {
      setSaving(false);
    }
  }

  const meta = (c: GoalComment) => (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
      <span className="rounded-full border border-border bg-muted/60 px-2 py-0.5 font-medium text-foreground">
        {COMMENT_CONTEXT_LABEL[c.contexto] ?? c.contexto}
      </span>
      <span>{formatCommentDate(c.created_at)}</span>
      <span>· {c.author_name || "Autor desconhecido"}</span>
      {c.edited_at && (
        <span className="italic">
          · editado por {c.edited_by_name || "admin"} em {formatCommentDate(c.edited_at)}
        </span>
      )}
    </div>
  );

  const editarBtn = (c: GoalComment) =>
    isAdmin ? (
      <button
        type="button"
        onClick={() =>
          setDraft({ mode: "editar", id: c.id, contexto: c.contexto, texto: c.comentario })
        }
        className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
        title="Editar (admin global)"
      >
        <Pencil className="h-3 w-3" /> Editar
      </button>
    ) : null;

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm">
      {/* Seletor de portfólio (sincronizado com o gráfico e o painel de metas) */}
      <div className="flex gap-1 overflow-x-auto border-b border-border px-3 pt-3">
        {METAS_FAMILIES.map((f, i) => {
          const tem = list.some((c) => c.familia === f && !c.replaced_at);
          return (
            <button
              key={f}
              onClick={() => selecionar(f)}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-t-md border-b-2 px-3 py-2 text-xs transition-colors",
                f === selected
                  ? "border-primary font-semibold text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <span className={cn("h-2 w-2 rounded-sm", swatches[i])} />
              {METAS_FAMILY_LABEL[f]}
              {tem && (
                <MessageSquareText className="h-3 w-3 text-primary" aria-label="Com comentário" />
              )}
            </button>
          );
        })}
      </div>

      <div className="space-y-3 px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide">
            <MessageSquareText className="h-4 w-4 text-primary" />
            Comentários · {METAS_FAMILY_LABEL[selected]}
          </h3>
          {data?.available && vigente && !draft && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-3 text-[11px]"
              onClick={() => setDraft({ mode: "novo", contexto: vigente.contexto, texto: "" })}
            >
              <RefreshCw className="mr-1 h-3 w-3" /> Substituir comentário
            </Button>
          )}
        </div>

        {isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando comentários…
          </p>
        ) : data && !data.available ? (
          <p className="text-sm text-muted-foreground">
            Comentários indisponíveis: a migration{" "}
            <code>20261202120000_performance_goal_comments</code> ainda não foi aplicada no banco.
          </p>
        ) : draft ? (
          <div className="space-y-2">
            {draft.mode === "novo" && vigente && (
              <p className="text-[11px] text-muted-foreground">
                O comentário atual vai para o histórico e este passa a ser o vigente.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Contexto</span>
              <Select
                value={draft.contexto}
                onValueChange={(v) => setDraft({ ...draft, contexto: v as CommentContext })}
              >
                <SelectTrigger className="h-8 w-[220px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COMMENT_CONTEXTS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {COMMENT_CONTEXT_LABEL[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Textarea
              rows={4}
              value={draft.texto}
              onChange={(e) => setDraft({ ...draft, texto: e.target.value })}
              placeholder={`Comentário sobre ${METAS_FAMILY_LABEL[selected]}`}
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-3 text-[11px]"
                onClick={() => setDraft(null)}
                disabled={saving}
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                className="h-7 px-3 text-[11px]"
                onClick={() => void salvar()}
                disabled={saving || !draft.texto.trim()}
              >
                {saving && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
                {draft.mode === "editar" ? "Salvar edição" : "Salvar comentário"}
              </Button>
            </div>
          </div>
        ) : vigente ? (
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-3">
              {meta(vigente)}
              {editarBtn(vigente)}
            </div>
            <p className="whitespace-pre-wrap rounded-md border border-border bg-muted/30 px-3 py-2 text-sm">
              {vigente.comentario}
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">Nenhum comentário para este portfólio.</p>
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-3 text-[11px]"
              onClick={() => setDraft({ mode: "novo", contexto: "imersao_campo", texto: "" })}
            >
              Adicionar comentário
            </Button>
          </div>
        )}

        {historico.length > 0 && !draft && (
          <div>
            <button
              type="button"
              onClick={() => setVerHistorico((v) => !v)}
              className="text-[11px] text-muted-foreground underline-offset-2 hover:underline"
            >
              {verHistorico ? "Ocultar histórico" : `Ver histórico (${historico.length})`}
            </button>
            {verHistorico && (
              <ul className="mt-2 space-y-2 border-l-2 border-border pl-3">
                {historico.map((h) => (
                  <li key={h.id} className="space-y-1">
                    <div className="flex items-start justify-between gap-3">
                      {meta(h)}
                      {editarBtn(h)}
                    </div>
                    <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                      {h.comentario}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
