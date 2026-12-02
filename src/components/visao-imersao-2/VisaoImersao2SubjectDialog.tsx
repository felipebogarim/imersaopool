import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, FileUp, Loader2, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getLatestPerformanceVersion } from "@/lib/performance-periods";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  NON_CLIENT_OPTIONS,
  type PartnerKind,
  type ReportPartner,
} from "@/lib/visao-imersao-2-partner";

/** Sujeito do relatório escolhido antes de carregar o arquivo da Visão Imersão 2. */
export type VisaoImersao2Subject = {
  representative: { id: string; nome: string };
  /** Cliente cadastrado da carteira do representante; null quando não é cliente cadastrado. */
  client: { id: string; nome: string } | null;
  /** Preenchido quando não é cliente cadastrado: segue a regra de parceiro. */
  partner: ReportPartner | null;
};

type ClientOption = { id: string; razao_social: string | null; nome_fantasia: string | null };

const SUMMARY_PREFIXES = ["PARTICIPA", "ATINGIMENTO", "TOTAL", "ESTIMATIVA", "FAIXA"];

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function VisaoImersao2SubjectDialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (subject: VisaoImersao2Subject) => void;
}) {
  const [repId, setRepId] = useState("");
  const [naoCadastrado, setNaoCadastrado] = useState(false);
  const [clientId, setClientId] = useState("");
  const [busca, setBusca] = useState("");
  const [kind, setKind] = useState<PartnerKind>("cliente_nao_cadastrado");
  const [kindLabel, setKindLabel] = useState("");
  const [contato, setContato] = useState("");

  useEffect(() => {
    if (!open) return;
    setNaoCadastrado(false);
    setClientId("");
    setBusca("");
    setKind("cliente_nao_cadastrado");
    setKindLabel("");
    setContato("");
  }, [open]);

  const { data: reps = [], isLoading: loadingReps } = useQuery({
    queryKey: ["vi2-subject-reps"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("representatives")
        .select("id, nome, representacao")
        .order("nome");
      if (error) throw error;
      return data ?? [];
    },
  });

  // Carteira = última versão da performance do rep (mesma regra de /imersoes/nova):
  // `clients.representative_id` não é preenchido de forma confiável na base.
  const { data: clients = [], isLoading: loadingClients } = useQuery({
    queryKey: ["vi2-subject-clients", repId],
    enabled: open && !!repId,
    queryFn: async () => {
      const { data: uploads, error: uploadError } = await supabase
        .from("rep_performance_uploads")
        .select("id, periodo_fim, periodo_label, created_at")
        .eq("representative_id", repId)
        .is("substituida_em", null);
      if (uploadError) throw uploadError;
      const upload = getLatestPerformanceVersion(uploads ?? []);
      if (!upload) return [] as ClientOption[];

      const { data: rows, error: rowsError } = await supabase
        .from("rep_performance_rows")
        .select("razao_social")
        .eq("upload_id", upload.id);
      if (rowsError) throw rowsError;
      const names = Array.from(
        new Set(
          (rows ?? [])
            .map((r) => String(r.razao_social ?? "").trim())
            .filter((n) => n && !SUMMARY_PREFIXES.some((p) => n.toUpperCase().startsWith(p))),
        ),
      );

      const all: ClientOption[] = [];
      for (let i = 0; i < names.length; i += 100) {
        const { data, error } = await supabase
          .from("clients")
          .select("id, razao_social, nome_fantasia")
          .in("razao_social", names.slice(i, i + 100));
        if (error) throw error;
        all.push(...((data ?? []) as ClientOption[]));
      }
      const unique = Array.from(new Map(all.map((c) => [c.id, c])).values());
      return unique.sort((a, b) =>
        (a.nome_fantasia || a.razao_social || "").localeCompare(
          b.nome_fantasia || b.razao_social || "",
          "pt-BR",
        ),
      );
    },
  });

  // Clientes fora da carteira: busca na base inteira a partir de 3 letras.
  const termoBusca = busca.trim();
  const { data: outsideClients = [], isFetching: buscandoBase } = useQuery({
    queryKey: ["vi2-subject-clients-all", termoBusca],
    enabled: open && !!repId && termoBusca.length >= 3,
    queryFn: async () => {
      const term = termoBusca.replace(/[%,()*]/g, " ");
      const { data, error } = await supabase
        .from("clients")
        .select("id, razao_social, nome_fantasia")
        .or(`nome_fantasia.ilike.%${term}%,razao_social.ilike.%${term}%`)
        .order("nome_fantasia")
        .limit(30);
      if (error) throw error;
      return (data ?? []) as ClientOption[];
    },
  });

  const clientesFiltrados = useMemo(() => {
    const termo = norm(busca.trim());
    if (!termo) return clients;
    return clients.filter((c) =>
      norm(`${c.nome_fantasia ?? ""} ${c.razao_social ?? ""}`).includes(termo),
    );
  }, [clients, busca]);

  const foraDaCarteira = useMemo(() => {
    const ids = new Set(clients.map((c) => c.id));
    return termoBusca.length >= 3 ? outsideClients.filter((c) => !ids.has(c.id)) : [];
  }, [clients, outsideClients, termoBusca]);

  const rep = reps.find((r) => r.id === repId);
  const client = [...clients, ...outsideClients].find((c) => c.id === clientId);
  const valido =
    !!rep && (naoCadastrado ? kind !== "outro" || kindLabel.trim().length > 0 : !!client);

  function confirmar() {
    if (!rep || !valido) return;
    onConfirm({
      representative: { id: rep.id, nome: rep.nome },
      client:
        !naoCadastrado && client
          ? { id: client.id, nome: client.nome_fantasia || client.razao_social || "" }
          : null,
      partner: naoCadastrado
        ? {
            kind,
            kind_label: kind === "outro" ? kindLabel.trim() : undefined,
            contact_name: contato.trim() || undefined,
          }
        : null,
    });
  }

  const renderClient = (c: ClientOption) => (
    <button
      key={c.id}
      type="button"
      onClick={() => setClientId(c.id)}
      className={`flex w-full items-center justify-between gap-2 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted ${
        c.id === clientId ? "bg-muted" : ""
      }`}
    >
      <span className="min-w-0">
        <span className="block truncate font-medium">
          {c.nome_fantasia || c.razao_social || "—"}
        </span>
        {c.nome_fantasia && c.razao_social && (
          <span className="block truncate text-xs text-muted-foreground">{c.razao_social}</span>
        )}
      </span>
      {c.id === clientId && <Check className="h-4 w-4 shrink-0 text-primary" />}
    </button>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] max-w-lg flex-col">
        <DialogHeader>
          <DialogTitle>Carregar relatório Visão Imersão 2</DialogTitle>
          <DialogDescription>
            Escolha o representante e o cliente da visita, ou assinale que não é cliente cadastrado.
            Depois selecione o arquivo do relatório.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 py-1">
          <div className="space-y-1.5">
            <Label>Representante</Label>
            <Select
              value={repId}
              onValueChange={(v) => {
                setRepId(v);
                setClientId("");
                setBusca("");
              }}
            >
              <SelectTrigger>
                <SelectValue
                  placeholder={loadingReps ? "Carregando…" : "Selecione o representante"}
                />
              </SelectTrigger>
              <SelectContent>
                {reps.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.nome}
                    {r.representacao ? ` · ${r.representacao}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox
              checked={naoCadastrado}
              onCheckedChange={(v) => setNaoCadastrado(v === true)}
            />
            Não é cliente cadastrado
          </label>

          {naoCadastrado ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Tipo</Label>
                <Select value={kind} onValueChange={(v) => setKind(v as PartnerKind)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {NON_CLIENT_OPTIONS.map((o) => (
                      <SelectItem key={o.kind} value={o.kind}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {kind === "outro" && (
                <div className="space-y-1.5">
                  <Label>Especifique</Label>
                  <Input
                    value={kindLabel}
                    onChange={(e) => setKindLabel(e.target.value)}
                    placeholder="Ex.: Engenheiro, Designer de interiores"
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label>Nome / contato (opcional)</Label>
                <Input value={contato} onChange={(e) => setContato(e.target.value)} />
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col space-y-1.5">
              <Label>Cliente</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  className="pl-8"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder={
                    repId
                      ? "Buscar cliente (carteira ou base inteira)"
                      : "Selecione o representante"
                  }
                  disabled={!repId}
                />
              </div>
              <div className="min-h-[120px] flex-1 overflow-y-auto rounded-md border">
                {!repId ? (
                  <p className="p-3 text-sm text-muted-foreground">
                    Selecione um representante para listar a carteira.
                  </p>
                ) : loadingClients ? (
                  <p className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Carregando clientes…
                  </p>
                ) : clientesFiltrados.length === 0 && foraDaCarteira.length === 0 ? (
                  <p className="p-3 text-sm text-muted-foreground">
                    {buscandoBase
                      ? "Buscando na base de clientes…"
                      : termoBusca.length >= 3
                        ? "Nenhum cliente encontrado. Se não for cliente cadastrado, assinale a opção acima."
                        : clients.length === 0
                          ? "Carteira do representante sem clientes na performance. Digite 3 letras para buscar na base inteira."
                          : "Nenhum cliente da carteira com esse nome. Digite 3 letras para buscar na base inteira."}
                  </p>
                ) : (
                  <>
                    {clientesFiltrados.map(renderClient)}
                    {foraDaCarteira.length > 0 && (
                      <>
                        <p className="border-b bg-muted/50 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Fora da carteira do representante
                        </p>
                        {foraDaCarteira.map(renderClient)}
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={confirmar} disabled={!valido}>
            <FileUp className="mr-1 h-4 w-4" /> Selecionar arquivo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
