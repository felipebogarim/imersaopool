// Bloco de comentários por portfólio do painel de METAS: um comentário vigente por portfólio
// (imputado por, data, situação e texto); substituições vão para o histórico (oculto atrás de um
// link discreto). O autor edita os próprios comentários e o admin global edita qualquer um.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, MessageSquarePlus, MessageSquareText, Pencil, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  formatInputDate,
  todayInputDate,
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

const MIGRATION_PENDENTE = "20261202120000_performance_goal_comments";

type Draft = {
  mode: "novo" | "editar";
  id?: string;
  inputadoPor: string;
  dataInput: string;
  contexto: CommentContext;
  texto: string;
};

function friendlyError(error: { code?: string; message: string }): string {
  if (error.code === "PGRST202" || error.code === "42883") {
    return `Comentários ainda indisponíveis: aplique a migration ${MIGRATION_PENDENTE} no banco.`;
  }
  return error.message;
}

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

  const { data: me } = useQuery({
    queryKey: ["performance-goal-comments-me"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;
      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name, email")
        .eq("id", u.user.id)
        .maybeSingle();
      return {
        id: u.user.id,
        nome: profile?.full_name?.trim() || profile?.email || u.user.email || "",
      };
    },
  });

  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: async () => {
      const { data, error } = await rpc.rpc("get_performance_goal_comments", { _row_id: rowId });
      if (error) {
        // Migration ainda não aplicada: o bloco continua visível e avisa.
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
  const podeEditar = (c: GoalComment) => isAdmin || (!!me && c.author_id === me.id);

  function selecionar(f: CanonicalFamily) {
    setDraft(null);
    setVerHistorico(false);
    onSelect(f);
  }

  function novo() {
    setDraft({
      mode: "novo",
      inputadoPor: me?.nome ?? "",
      dataInput: todayInputDate(),
      contexto: vigente?.contexto ?? "imersao_campo",
      texto: "",
    });
  }

  function editar(c: GoalComment) {
    setDraft({
      mode: "editar",
      id: c.id,
      inputadoPor: c.inputado_por || c.author_name || "",
      dataInput: c.data_input || c.created_at.slice(0, 10),
      contexto: c.contexto,
      texto: c.comentario,
    });
  }

  const draftValido =
    !!draft && !!draft.texto.trim() && !!draft.inputadoPor.trim() && !!draft.dataInput;

  async function salvar() {
    if (!draft || !draftValido) return;
    setSaving(true);
    try {
      const { error } =
        draft.mode === "editar"
          ? await rpc.rpc("edit_performance_goal_comment", {
              _id: draft.id,
              _contexto: draft.contexto,
              _comentario: draft.texto,
              _inputado_por: draft.inputadoPor,
              _data_input: draft.dataInput,
            })
          : await rpc.rpc("set_performance_goal_comment", {
              _row_id: rowId,
              _familia: selected,
              _contexto: draft.contexto,
              _comentario: draft.texto,
              _inputado_por: draft.inputadoPor,
              _data_input: draft.dataInput,
            });
      if (error) throw new Error(friendlyError(error));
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
      <span>{formatInputDate(c.data_input)}</span>
      <span>· Imputado por {c.inputado_por || c.author_name || "—"}</span>
      {c.edited_at && (
        <span className="italic">
          · editado por {c.edited_by_name || "—"} em {formatCommentDate(c.edited_at)}
        </span>
      )}
    </div>
  );

  const editarBtn = (c: GoalComment) =>
    podeEditar(c) ? (
      <button
        type="button"
        onClick={() => editar(c)}
        className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide">
            <MessageSquareText className="h-4 w-4 text-primary" />
            Comentários · {METAS_FAMILY_LABEL[selected]}
          </h3>
          {!draft && !isLoading && (
            <Button size="sm" className="h-7 px-3 text-[11px]" onClick={novo}>
              {vigente ? (
                <>
                  <RefreshCw className="mr-1 h-3 w-3" /> Substituir comentário
                </>
              ) : (
                <>
                  <MessageSquarePlus className="mr-1 h-3 w-3" /> Adicionar comentário
                </>
              )}
            </Button>
          )}
        </div>

        {data && !data.available && (
          <p className="rounded-md border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            Os comentários só serão gravados depois que a migration{" "}
            <code>{MIGRATION_PENDENTE}</code> for aplicada no banco.
          </p>
        )}

        {isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando comentários…
          </p>
        ) : draft ? (
          <div className="space-y-3 rounded-md border border-border bg-muted/20 p-3">
            {draft.mode === "novo" && vigente && (
              <p className="text-[11px] text-muted-foreground">
                O comentário atual vai para o histórico e este passa a ser o vigente.
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">Imputado por</Label>
                <Input
                  className="h-8 text-xs"
                  value={draft.inputadoPor}
                  onChange={(e) => setDraft({ ...draft, inputadoPor: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Data</Label>
                <Input
                  type="date"
                  className="h-8 text-xs"
                  value={draft.dataInput}
                  onChange={(e) => setDraft({ ...draft, dataInput: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Situação</Label>
                <Select
                  value={draft.contexto}
                  onValueChange={(v) => setDraft({ ...draft, contexto: v as CommentContext })}
                >
                  <SelectTrigger className="h-8 text-xs">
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
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Comentário</Label>
              <Textarea
                rows={4}
                value={draft.texto}
                onChange={(e) => setDraft({ ...draft, texto: e.target.value })}
                placeholder={`Comentário sobre ${METAS_FAMILY_LABEL[selected]}`}
                autoFocus
              />
            </div>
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
                disabled={saving || !draftValido}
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
          <p className="text-sm text-muted-foreground">Nenhum comentário para este portfólio.</p>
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
