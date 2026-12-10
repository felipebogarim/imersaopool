import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/AppShell";
import { CarteiraNewline } from "@/components/newline/CarteiraNewline";
import { fimDoMes, mensagemErro } from "@/components/newline/newline-admin";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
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
import { FAROL_CELL_CLASS, FAROL_LABEL, type FarolStatus } from "@/lib/performance-farol";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/performance/newline")({
  component: PerformanceNewlinePage,
});

type Vinculo = { status: string; cod_clientes: number[]; motivo: string };
type Linha = {
  id: string;
  ordem: number;
  razao_social: string;
  categoria: string | null;
  familia_pct: Record<string, number>;
  metas_status: Record<string, FarolStatus>;
  total_pct: number | null;
  total_pct_status: FarolStatus | null;
  metas: Record<string, number>;
  realizado: Record<string, number>;
  media: Record<string, number>;
  vinculo: Vinculo;
  valor_sem_familia: number;
  mensal: Record<string, Record<string, number>>;
};
type Dados = {
  upload: {
    id: string;
    periodo_label: string;
    familias: string[];
    ativo: boolean;
    atingimento_geral: number | null;
  };
  meta: {
    modalidade: "realizado" | "media";
    competencias: string[];
    regra_entrega_futura: string;
    diagnostico: Record<string, unknown>;
    comparacao: { total?: number; dentro_1pct?: number; dif_pct?: number | null };
    gerado_em: string;
  } | null;
  rows: Linha[];
};

const db = supabase as unknown as {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas novas ainda fora dos tipos gerados
  from: (t: string) => any;
  rpc: (
    fn: string,
    a?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message: string } | null }>;
};
const brl = (v: number | null | undefined) =>
  v === null || v === undefined
    ? "—"
    : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? "—" : `${(v * 100).toFixed(1)}%`;
const mesCurto = (c: string) => {
  const [y, m] = c.split("-");
  return `${["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(m) - 1]}/${y.slice(2)}`;
};
const STATUS_LABEL: Record<string, string> = {
  confirmada: "Confirmada",
  grupo_confirmado: "Grupo confirmado",
  confirmada_sem_meta: "Sem meta",
  grupo_pendente: "Grupo pendente",
  ambigua: "Ambígua",
  provavel: "Provável",
  nao_encontrada: "Não encontrada",
  conflito: "Conflito",
};
function periodoCarteira(comps?: string[]) {
  const hoje = new Date();
  const ord = [...(comps ?? [])].sort();
  const ini = ord[0]?.slice(0, 7) ?? `${hoje.getFullYear()}-01`;
  const ult = ord[ord.length - 1]?.slice(0, 7) ?? hoje.toISOString().slice(0, 7);
  const [y, m] = ult.split("-").map(Number);
  return { inicio: `${ini}-01`, fim: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
}
const CONFIAVEL = new Set(["confirmada", "grupo_confirmado", "confirmada_sem_meta"]);

function PerformanceNewlinePage() {
  const [reps, setReps] = useState<{ id: string; nome: string }[]>([]);
  const [repId, setRepId] = useState<string>("");
  const [uploads, setUploads] = useState<
    { id: string; periodo_label: string; substituida_em: string | null; created_at: string }[]
  >([]);
  const [uploadId, setUploadId] = useState<string>("");
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [famFiltro, setFamFiltro] = useState("todas");
  const [perIni, setPerIni] = useState("");
  const [perFim, setPerFim] = useState("");

  useEffect(() => {
    db.from("representatives")
      .select("id, nome")
      .order("nome")
      .then(({ data }: { data: { id: string; nome: string }[] | null }) => {
        setReps(data ?? []);
        if (data?.length === 1) setRepId(data[0].id);
      });
  }, []);

  useEffect(() => {
    setUploads([]);
    setUploadId("");
    setDados(null);
    if (!repId) return;
    db.from("rep_performance_uploads")
      .select("id, periodo_label, substituida_em, created_at")
      .eq("representative_id", repId)
      .eq("origem", "newline")
      .order("created_at", { ascending: false })
      .limit(30)
      .then(({ data }: { data: typeof uploads | null }) => {
        setUploads(data ?? []);
        const ativo = (data ?? []).find((u) => !u.substituida_em) ?? data?.[0];
        if (ativo) setUploadId(ativo.id);
      });
  }, [repId]);

  useEffect(() => {
    setDados(null);
    setErro(null);
    if (!uploadId) return;
    setCarregando(true);
    db.rpc("get_newline_performance", { _upload_id: uploadId }).then(({ data, error }) => {
      setCarregando(false);
      if (error) setErro(mensagemErro(new Error(error.message)));
      else {
        const d = data as Dados;
        setDados(d);
        const p = periodoCarteira(d?.meta?.competencias);
        setPerIni(p.inicio.slice(0, 7));
        setPerFim(p.fim.slice(0, 7));
      }
    });
  }, [uploadId]);

  const todasFamilias = useMemo(() => dados?.upload.familias ?? [], [dados]);
  const familias = useMemo(
    () => (famFiltro === "todas" ? todasFamilias : todasFamilias.filter((f) => f === famFiltro)),
    [todasFamilias, famFiltro],
  );
  const periodo = useMemo(() => {
    if (perIni && perFim && perFim >= perIni)
      return { inicio: `${perIni}-01`, fim: fimDoMes(perFim) };
    return periodoCarteira(dados?.meta?.competencias);
  }, [perIni, perFim, dados]);
  const campo = dados?.meta?.modalidade === "media" ? "media" : "realizado";
  const totais = useMemo(() => {
    const t: Record<string, { meta: number; valor: number }> = {};
    for (const r of dados?.rows ?? []) {
      if (!CONFIAVEL.has(r.vinculo?.status)) continue;
      for (const f of familias) {
        const m = r.metas?.[f] ?? 0;
        const v = (r[campo] as Record<string, number>)?.[f] ?? 0;
        t[f] = t[f] ?? { meta: 0, valor: 0 };
        if (m > 0) t[f].meta += m;
        t[f].valor += v;
      }
    }
    return t;
  }, [dados, familias, campo]);

  return (
    <div>
      <PageHeader
        title="Performance Newline"
        subtitle="Realizado real da Newline (VALOR_MERCADORIA por item de NF) com as metas do PoolFlux. O farol é calculado a partir dos valores."
      />
      <div className="px-4 sm:px-8 py-4 space-y-4">
        <div className="flex flex-wrap gap-3">
          <Select value={repId} onValueChange={setRepId}>
            <SelectTrigger className="w-full sm:w-72">
              <SelectValue placeholder="Representante" />
            </SelectTrigger>
            <SelectContent>
              {reps.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {r.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={uploadId} onValueChange={setUploadId} disabled={!uploads.length}>
            <SelectTrigger className="w-full sm:w-96">
              <SelectValue placeholder={repId ? "Nenhuma versão Newline gerada" : "Período"} />
            </SelectTrigger>
            <SelectContent>
              {uploads.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.periodo_label} · {new Date(u.created_at).toLocaleString("pt-BR")}{" "}
                  {u.substituida_em ? "" : "· ATIVA"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={famFiltro} onValueChange={setFamFiltro} disabled={!todasFamilias.length}>
            <SelectTrigger className="w-full sm:w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todas as famílias</SelectItem>
              {todasFamilias.map((f) => (
                <SelectItem key={f} value={f}>
                  {f}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {repId && (
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              Carteira de
              <Input
                type="month"
                className="w-36"
                value={perIni}
                onChange={(e) => setPerIni(e.target.value)}
              />
              a
              <Input
                type="month"
                className="w-36"
                value={perFim}
                onChange={(e) => setPerFim(e.target.value)}
              />
            </div>
          )}
        </div>

        {erro && <p className="text-sm text-destructive">{erro}</p>}
        {repId && !uploads.length && !carregando && (
          <p className="text-sm text-muted-foreground">
            Este representante ainda não tem versão Newline da Performance. Gere em Admin →
            Integração Newline → Fonte de dados. O faturamento total da carteira aparece abaixo.
          </p>
        )}
        {carregando && <p className="text-sm text-muted-foreground">Carregando a Performance…</p>}

        {repId && (
          <CarteiraNewline
            representativeId={repId}
            uploadId={uploadId || undefined}
            familia={famFiltro === "todas" ? undefined : famFiltro}
            {...periodo}
          />
        )}

        {dados && (
          <>
            <div className="flex flex-wrap gap-2 items-center text-sm">
              <Badge variant={dados.upload.ativo ? "default" : "secondary"}>
                {dados.upload.ativo ? "Fonte ativa na Performance" : "Homologação (não ativa)"}
              </Badge>
              <Badge variant="outline">
                {dados.meta?.modalidade === "media" ? "Média mensal" : "Realizado acumulado"}
              </Badge>
              <Badge variant="outline">
                {dados.meta?.competencias?.length ?? 0} meses:{" "}
                {dados.meta?.competencias?.map(mesCurto).join(", ")}
              </Badge>
              {dados.meta?.comparacao?.total ? (
                <Badge variant="outline">
                  Conferência com a planilha: {dados.meta.comparacao.dentro_1pct}/
                  {dados.meta.comparacao.total} células ≤1% ·{" "}
                  {dados.meta.comparacao.dif_pct !== null &&
                  dados.meta.comparacao.dif_pct !== undefined
                    ? `${dados.meta.comparacao.dif_pct > 0 ? "+" : ""}${dados.meta.comparacao.dif_pct}%`
                    : "—"}
                </Badge>
              ) : null}
              <span className="text-muted-foreground">
                Atingimento geral: {pct(dados.upload.atingimento_geral)}
              </span>
            </div>

            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-64">Cliente</TableHead>
                      <TableHead>Vínculo</TableHead>
                      {familias.map((f) => (
                        <TableHead key={f} className="text-center min-w-36">
                          {f}
                        </TableHead>
                      ))}
                      <TableHead className="text-center">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <TableRow className="bg-muted/50 font-medium">
                      <TableCell>Total (vínculos confiáveis)</TableCell>
                      <TableCell />
                      {familias.map((f) => (
                        <TableCell key={f} className="text-center text-xs">
                          <div>Meta {brl(totais[f]?.meta)}</div>
                          <div>
                            {campo === "media" ? "Média" : "Real."} {brl(totais[f]?.valor)}
                          </div>
                          <div>{totais[f]?.meta ? pct(totais[f].valor / totais[f].meta) : "—"}</div>
                        </TableCell>
                      ))}
                      <TableCell />
                    </TableRow>
                    {dados.rows.map((r) => {
                      const ok = CONFIAVEL.has(r.vinculo?.status);
                      const expand = aberta === r.id;
                      return (
                        <Fragment key={r.id}>
                          <TableRow
                            className="cursor-pointer"
                            onClick={() => setAberta(expand ? null : r.id)}
                          >
                            <TableCell>
                              <div className="font-medium">{r.razao_social}</div>
                              <div className="text-xs text-muted-foreground">
                                {r.categoria ?? "—"} · cód.{" "}
                                {r.vinculo?.cod_clientes?.join(", ") || "—"}
                                {r.valor_sem_familia
                                  ? ` · sem família ${brl(r.valor_sem_familia)}`
                                  : ""}
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={ok ? "outline" : "destructive"}
                                title={r.vinculo?.motivo}
                              >
                                {STATUS_LABEL[r.vinculo?.status] ?? r.vinculo?.status}
                              </Badge>
                            </TableCell>
                            {familias.map((f) => {
                              const st = r.metas_status?.[f];
                              const v = (r[campo] as Record<string, number>)?.[f];
                              return (
                                <TableCell
                                  key={f}
                                  className={cn("text-center text-xs", st && FAROL_CELL_CLASS[st])}
                                  title={st ? FAROL_LABEL[st] : undefined}
                                >
                                  <div>{r.metas?.[f] ? `Meta ${brl(r.metas[f])}` : "sem meta"}</div>
                                  <div>{v !== undefined ? brl(v) : "—"}</div>
                                  <div className="font-semibold">{pct(r.familia_pct?.[f])}</div>
                                </TableCell>
                              );
                            })}
                            <TableCell
                              className={cn(
                                "text-center text-xs font-semibold",
                                r.total_pct_status && FAROL_CELL_CLASS[r.total_pct_status],
                              )}
                            >
                              {pct(r.total_pct)}
                            </TableCell>
                          </TableRow>
                          {expand && (
                            <TableRow>
                              <TableCell colSpan={familias.length + 3} className="bg-muted/30">
                                {!ok ? (
                                  <p className="text-sm">
                                    {r.vinculo?.motivo}. O realizado desta linha só entra depois da
                                    confirmação do vínculo em Integração Newline.
                                  </p>
                                ) : (
                                  <MensalTabela
                                    linha={r}
                                    familias={familias}
                                    competencias={dados.meta?.competencias ?? []}
                                  />
                                )}
                              </TableCell>
                            </TableRow>
                          )}
                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}

function MensalTabela({
  linha,
  familias,
  competencias,
}: {
  linha: Linha;
  familias: string[];
  competencias: string[];
}) {
  return (
    <table className="text-xs w-full">
      <thead>
        <tr>
          <th className="text-left p-1">Família</th>
          {competencias.map((c) => (
            <th key={c} className="text-right p-1">
              {mesCurto(c)}
            </th>
          ))}
          <th className="text-right p-1">Acumulado</th>
          <th className="text-right p-1">Média</th>
        </tr>
      </thead>
      <tbody>
        {familias.map((f) => {
          const m = linha.mensal?.[f] ?? {};
          const acum = competencias.reduce((s, c) => s + (m[c] ?? 0), 0);
          return (
            <tr key={f} className="border-t">
              <td className="p-1">{f}</td>
              {competencias.map((c) => (
                <td key={c} className="text-right p-1">
                  {m[c] ? brl(m[c]) : "—"}
                </td>
              ))}
              <td className="text-right p-1 font-medium">{brl(acum)}</td>
              <td className="text-right p-1">
                {brl(competencias.length ? acum / competencias.length : 0)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
