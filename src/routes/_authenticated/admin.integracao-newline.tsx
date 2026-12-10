import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { gerarUploadNewlineFn } from "@/lib/newline.functions";

export const Route = createFileRoute("/_authenticated/admin/integracao-newline")({
  component: IntegracaoNewlinePage,
});

const db = supabase as unknown as {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas novas ainda fora dos tipos gerados
  from: (t: string) => any;
  rpc: (
    fn: string,
    a?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message: string } | null }>;
};
type Overview = {
  config: {
    ativo: boolean;
    sincronizacao_automatica: boolean;
    regra_entrega_futura: string;
  } | null;
  itens: {
    total: number;
    ausentes: number;
    competencia_min: string | null;
    competencia_max: string | null;
    atualizado_em: string | null;
    notas?: number;
    valor?: number;
    valor_sem_familia?: number;
  };
  clientes: number;
  consolidadores?: number;
  representantes_newline: {
    cod_representante: number;
    nome: string;
    itens: number;
    valor?: number;
    criterio?: string | null;
    representative_id: string | null;
  }[];
};
type Run = {
  id: string;
  tipo: string;
  status: string;
  competencia_inicio: string;
  competencia_fim: string;
  cod_representante: number | null;
  solicitado_em: string;
  iniciado_em: string | null;
  finalizado_em: string | null;
  linhas_lidas: number | null;
  itens_gravados: number | null;
  itens_alterados: number | null;
  itens_ausentes: number | null;
  uploads_regenerados: number | null;
  erros: string[];
};
type Grupo = {
  consolidador: number;
  consolidador_nome: string;
  agrupamento: string;
  membros: {
    codigo: number;
    razao: string;
    fantasia: string;
    cnpj: string;
    status: string;
    representante: string;
  }[];
};

const brl = (v: number | undefined) =>
  (v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const CRITERIO: Record<string, string> = {
  manual: "Manual",
  nome_identico: "Automático: nome",
  clientes_vinculados: "Automático: clientes",
  carteira_performance: "Automático: carteira da Performance",
};
const dt = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR") : "—");
const mes = (s: string) => s.slice(0, 7);
async function rpc(fn: string, a?: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, a);
  if (error) throw new Error(error.message);
  return data;
}
const STATUS_RUN: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  sucesso: "default",
  parcial: "secondary",
  erro: "destructive",
  solicitada: "outline",
  executando: "outline",
};

function IntegracaoNewlinePage() {
  const [ov, setOv] = useState<Overview | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [reps, setReps] = useState<{ id: string; nome: string }[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      setOv((await rpc("newline_admin_overview")) as Overview);
      const r = await db
        .from("newline_sync_runs")
        .select("*")
        .order("solicitado_em", { ascending: false })
        .limit(30);
      setRuns(r.data ?? []);
      const rp = await db.from("representatives").select("id, nome").order("nome");
      setReps(rp.data ?? []);
      setErro(null);
    } catch (e) {
      setErro((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  return (
    <div>
      <PageHeader
        title="Integração Newline"
        subtitle="Faturamento real (VW_COMERCIAL_FATURAMENTO) e cadastro (VW_DIM_CLIENTES) para a Performance. A leitura do SQL Server é feita pelo worker do VPS."
        actions={
          <Button variant="outline" onClick={() => void carregar()}>
            Atualizar
          </Button>
        }
      />
      <div className="px-4 sm:px-8 py-4 space-y-4">
        {erro && (
          <p className="text-sm text-destructive">
            {erro}
            {/schema cache|does not exist|não existe/i.test(erro)
              ? " — a migration da integração ainda não foi aplicada."
              : ""}
          </p>
        )}
        {ov && (
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge variant={ov.config?.ativo ? "default" : "secondary"}>
              {ov.config?.ativo ? "Integração ativa" : "Integração em homologação"}
            </Badge>
            <Badge variant={ov.config?.sincronizacao_automatica ? "default" : "secondary"}>
              Sincronização automática{" "}
              {ov.config?.sincronizacao_automatica ? "ligada" : "desligada"}
            </Badge>
            <Badge variant="outline">
              {ov.itens.total.toLocaleString("pt-BR")} itens de NF · {ov.itens.ausentes} ausentes na
              origem
            </Badge>
            <Badge variant="outline">
              Competências {ov.itens.competencia_min ? mes(ov.itens.competencia_min) : "—"} →{" "}
              {ov.itens.competencia_max ? mes(ov.itens.competencia_max) : "—"}
            </Badge>
            <Badge variant="outline">
              {(ov.itens.notas ?? 0).toLocaleString("pt-BR")} notas · {brl(ov.itens.valor)} faturado
            </Badge>
            <Badge variant="outline">Sem família: {brl(ov.itens.valor_sem_familia)}</Badge>
            <Badge variant="outline">
              {ov.clientes} clientes · {ov.consolidadores ?? "—"} consolidadores no cadastro Newline
            </Badge>
            <Badge
              variant={
                ov.representantes_newline.some((r) => !r.representative_id)
                  ? "destructive"
                  : "outline"
              }
            >
              Representantes: {ov.representantes_newline.filter((r) => r.representative_id).length}{" "}
              vinculados · {ov.representantes_newline.filter((r) => !r.representative_id).length}{" "}
              pendentes
            </Badge>
            <Badge variant="outline">
              Entrega futura: conta a NF de{" "}
              {ov.config?.regra_entrega_futura === "remessa" ? "remessa" : "faturamento"}
            </Badge>
          </div>
        )}
        <Tabs defaultValue="execucoes">
          <TabsList>
            <TabsTrigger value="execucoes">Execuções</TabsTrigger>
            <TabsTrigger value="representantes">Representantes</TabsTrigger>
            <TabsTrigger value="agrupamentos">Agrupamentos</TabsTrigger>
            <TabsTrigger value="fonte">Fonte de dados</TabsTrigger>
          </TabsList>
          <TabsContent value="execucoes">
            <Execucoes runs={runs} onChange={carregar} />
          </TabsContent>
          <TabsContent value="representantes">
            <Representantes ov={ov} reps={reps} onChange={carregar} />
          </TabsContent>
          <TabsContent value="agrupamentos">
            <Agrupamentos ov={ov} />
          </TabsContent>
          <TabsContent value="fonte">
            <Fonte ov={ov} reps={reps} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function Execucoes({ runs, onChange }: { runs: Run[]; onChange: () => void }) {
  const [mesRep, setMesRep] = useState("");
  const pedir = async (tipo: string, inicio: string, fim: string) => {
    try {
      await rpc("newline_request_sync", { _tipo: tipo, _inicio: inicio, _fim: fim });
      toast.success("Execução solicitada. O worker do VPS a processa na próxima rodada.");
      onChange();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const hoje = new Date();
  const iniAnt = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1).toISOString().slice(0, 10);
  const fimAtual = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).toISOString().slice(0, 10);
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center gap-2 justify-between">
        <CardTitle className="text-base">Execuções</CardTitle>
        <div className="flex flex-wrap gap-2 items-center">
          <Button onClick={() => void pedir("manual", iniAnt, fimAtual)}>
            Atualizar agora (mês anterior e atual)
          </Button>
          <Input
            type="month"
            className="w-40"
            value={mesRep}
            onChange={(e) => setMesRep(e.target.value)}
          />
          <Button
            variant="outline"
            disabled={!mesRep}
            onClick={() => {
              const [y, m] = mesRep.split("-").map(Number);
              void pedir(
                "reprocessamento",
                `${mesRep}-01`,
                new Date(y, m, 0).toISOString().slice(0, 10),
              );
            }}
          >
            Reprocessar competência
          </Button>
        </div>
      </CardHeader>
      <CardContent className="p-0 overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tipo</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead>Competências</TableHead>
              <TableHead>Início</TableHead>
              <TableHead>Fim</TableHead>
              <TableHead className="text-right">Linhas lidas</TableHead>
              <TableHead className="text-right">Novos</TableHead>
              <TableHead className="text-right">Alterados</TableHead>
              <TableHead className="text-right">Ausentes</TableHead>
              <TableHead className="text-right">Uploads</TableHead>
              <TableHead>Erros</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {runs.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  {r.tipo}
                  {r.cod_representante ? ` · rep ${r.cod_representante}` : ""}
                </TableCell>
                <TableCell>
                  <Badge variant={STATUS_RUN[r.status] ?? "outline"}>{r.status}</Badge>
                </TableCell>
                <TableCell>
                  {mes(r.competencia_inicio)} → {mes(r.competencia_fim)}
                </TableCell>
                <TableCell>{dt(r.iniciado_em ?? r.solicitado_em)}</TableCell>
                <TableCell>{dt(r.finalizado_em)}</TableCell>
                <TableCell className="text-right">{r.linhas_lidas ?? "—"}</TableCell>
                <TableCell className="text-right">{r.itens_gravados ?? "—"}</TableCell>
                <TableCell className="text-right">{r.itens_alterados ?? "—"}</TableCell>
                <TableCell className="text-right">{r.itens_ausentes ?? "—"}</TableCell>
                <TableCell className="text-right">{r.uploads_regenerados ?? "—"}</TableCell>
                <TableCell className="text-xs max-w-80 truncate" title={(r.erros ?? []).join("\n")}>
                  {(r.erros ?? []).join("; ") || "—"}
                </TableCell>
              </TableRow>
            ))}
            {!runs.length && (
              <TableRow>
                <TableCell colSpan={11} className="text-center text-sm text-muted-foreground">
                  Nenhuma execução registrada.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function Representantes({
  ov,
  reps,
  onChange,
}: {
  ov: Overview | null;
  reps: { id: string; nome: string }[];
  onChange: () => void;
}) {
  const salvar = async (cod: number, repId: string) => {
    try {
      await rpc("newline_set_rep_map", {
        _cod_representante: cod,
        _representative_id: repId,
        _ativo: true,
      });
      toast.success("Vínculo salvo");
      onChange();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Código Newline × representante do PoolFlux</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Código</TableHead>
              <TableHead>Nome na Newline</TableHead>
              <TableHead className="text-right">Itens</TableHead>
              <TableHead className="text-right">Faturado</TableHead>
              <TableHead>Representante PoolFlux</TableHead>
              <TableHead>Vínculo</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(ov?.representantes_newline ?? []).map((r) => (
              <TableRow key={r.cod_representante}>
                <TableCell>{r.cod_representante}</TableCell>
                <TableCell>{r.nome}</TableCell>
                <TableCell className="text-right">{r.itens.toLocaleString("pt-BR")}</TableCell>
                <TableCell className="text-right">{brl(r.valor)}</TableCell>
                <TableCell>
                  <Select
                    value={r.representative_id ?? ""}
                    onValueChange={(v) => void salvar(r.cod_representante, v)}
                  >
                    <SelectTrigger className="w-72">
                      <SelectValue placeholder="Não vinculado" />
                    </SelectTrigger>
                    <SelectContent>
                      {reps.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell>
                  {r.representative_id ? (
                    <Badge variant="outline">
                      {CRITERIO[r.criterio ?? "manual"] ?? r.criterio}
                    </Badge>
                  ) : (
                    <Badge variant="destructive">Pendente</Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function Agrupamentos({ ov }: { ov: Overview | null }) {
  const [cod, setCod] = useState<string>("");
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const carregar = useCallback(async () => {
    try {
      setGrupos(
        ((await rpc("newline_consolidadores", {
          _cod_representante: cod ? Number(cod) : null,
        })) as Grupo[]) ?? [],
      );
    } catch (e) {
      toast.error((e as Error).message);
    }
  }, [cod]);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  const decidir = async (g: Grupo, agrupamento: string) => {
    try {
      await rpc("newline_set_client_link", {
        _cod_cliente: g.consolidador,
        _status: agrupamento === "pendente" ? "pendente" : "confirmada",
        _agrupamento: agrupamento,
        _client_id: null,
        _observacao: null,
      });
      toast.success("Decisão registrada. Gere novamente a versão Newline para aplicar.");
      void carregar();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">Consolidadores com mais de um cadastro</CardTitle>
        <Select value={cod} onValueChange={setCod}>
          <SelectTrigger className="w-72">
            <SelectValue placeholder="Todos os representantes" />
          </SelectTrigger>
          <SelectContent>
            {(ov?.representantes_newline ?? []).map((r) => (
              <SelectItem key={r.cod_representante} value={String(r.cod_representante)}>
                {r.cod_representante} · {r.nome}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          A composição exibida é a atual da Newline. Confirme como grupo apenas quando a composição
          histórica das planilhas for confirmada; enquanto pendente, a linha fica sem realizado e os
          códigos não são somados em outra linha.
        </p>
        {grupos.map((g) => (
          <div key={g.consolidador} className="border rounded-md p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-medium">
                {g.consolidador} · {g.consolidador_nome}
              </div>
              <Select value={g.agrupamento} onValueChange={(v) => void decidir(g, v)}>
                <SelectTrigger className="w-56">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pendente">Pendente</SelectItem>
                  <SelectItem value="grupo_confirmado">Somar o grupo</SelectItem>
                  <SelectItem value="individual_confirmado">Só o cadastro individual</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <ul className="text-xs mt-2 space-y-0.5">
              {g.membros.map((m) => (
                <li key={m.codigo}>
                  {m.codigo} · {m.razao} ({m.fantasia}) · CNPJ {m.cnpj} ·{" "}
                  {m.status === "A" ? "ativo" : "inativo"} · {m.representante}
                </li>
              ))}
            </ul>
          </div>
        ))}
        {!grupos.length && (
          <p className="text-sm text-muted-foreground">
            Nenhum consolidador com mais de um cadastro.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

type UploadRow = {
  id: string;
  periodo_label: string;
  origem: string;
  substituida_em: string | null;
  created_at: string;
};

function Fonte({ ov, reps }: { ov: Overview | null; reps: { id: string; nome: string }[] }) {
  const mapeados = new Set(
    (ov?.representantes_newline ?? []).map((r) => r.representative_id).filter(Boolean),
  );
  const [repId, setRepId] = useState("");
  const [uploads, setUploads] = useState<UploadRow[]>([]);
  const [fonte, setFonte] = useState<{
    fonte: string;
    upload_newline_id: string | null;
    upload_manual_id: string | null;
  } | null>(null);
  const [resultado, setResultado] = useState<Awaited<
    ReturnType<typeof gerarUploadNewlineFn>
  > | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    if (!repId) return;
    const u = await db
      .from("rep_performance_uploads")
      .select("id, periodo_label, origem, substituida_em, created_at")
      .eq("representative_id", repId)
      .order("created_at", { ascending: false })
      .limit(40);
    setUploads(u.data ?? []);
    const f = await db
      .from("performance_data_source")
      .select("fonte, upload_newline_id, upload_manual_id")
      .eq("representative_id", repId)
      .maybeSingle();
    setFonte(f.data ?? null);
  }, [repId]);
  useEffect(() => {
    setResultado(null);
    void carregar();
  }, [carregar]);

  const gerar = async (baseUploadId: string) => {
    setOcupado(true);
    try {
      const r = await gerarUploadNewlineFn({ data: { representativeId: repId, baseUploadId } });
      setResultado(r);
      toast.success("Versão Newline gerada (homologação, ainda não ativa).");
      void carregar();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };
  const aplicar = async (f: "newline" | "manual", uploadId?: string) => {
    setOcupado(true);
    try {
      await rpc("newline_apply_source", {
        _representative_id: repId,
        _fonte: f,
        _upload_id: uploadId ?? null,
        _motivo: null,
      });
      toast.success(
        f === "newline"
          ? "Performance passou a usar a Newline"
          : "Performance voltou para a planilha (manual)",
      );
      void carregar();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">Fonte de dados da Performance</CardTitle>
        <Select value={repId} onValueChange={setRepId}>
          <SelectTrigger className="w-72">
            <SelectValue placeholder="Representante vinculado" />
          </SelectTrigger>
          <SelectContent>
            {reps
              .filter((r) => mapeados.has(r.id))
              .map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {r.nome}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent className="space-y-3">
        {repId && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            Fonte atual:{" "}
            <Badge>{fonte?.fonte === "newline" ? "Newline" : "Manual (planilha)"}</Badge>
            {fonte?.fonte === "newline" && (
              <Button
                size="sm"
                variant="outline"
                disabled={ocupado}
                onClick={() => void aplicar("manual")}
              >
                Voltar para a planilha
              </Button>
            )}
            <Link to="/performance/newline" className="underline text-sm">
              Ver Performance Newline
            </Link>
          </div>
        )}
        {resultado && (
          <div className="text-sm border rounded-md p-3 space-y-1">
            <div>
              Conferência com a planilha: <b>{resultado.comparacao.dentro_1pct}</b> de{" "}
              <b>{resultado.comparacao.total}</b> células dentro de 1% · diferença{" "}
              <b>{resultado.comparacao.dif_pct ?? "—"}%</b>
            </div>
            <div className="text-muted-foreground">
              Linhas por vínculo:{" "}
              {Object.entries(resultado.diagnostico.linhas_por_status)
                .map(([k, v]) => `${k} ${v}`)
                .join(" · ")}{" "}
              · faturamento de códigos com agrupamento pendente: R${" "}
              {resultado.diagnostico.total_codigos_pendentes.toLocaleString("pt-BR")} · sem família:
              R$ {resultado.diagnostico.total_sem_familia.toLocaleString("pt-BR")}
            </div>
          </div>
        )}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Período</TableHead>
              <TableHead>Origem</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead>Criado em</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {uploads.map((u) => (
              <TableRow key={u.id}>
                <TableCell>{u.periodo_label}</TableCell>
                <TableCell>
                  {u.origem === "newline" ? <Badge>Newline</Badge> : "Planilha"}
                </TableCell>
                <TableCell>
                  {u.substituida_em ? "inativo" : <Badge variant="outline">ativo</Badge>}
                </TableCell>
                <TableCell>{dt(u.created_at)}</TableCell>
                <TableCell className="text-right">
                  {u.origem !== "newline" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={ocupado}
                      onClick={() => void gerar(u.id)}
                    >
                      Gerar versão Newline com estas metas
                    </Button>
                  ) : u.substituida_em ? (
                    <Button
                      size="sm"
                      disabled={ocupado}
                      onClick={() => void aplicar("newline", u.id)}
                    >
                      Usar na Performance
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
