// Aba "Fonte de dados": gera a versão Newline de um upload manual (mesmas metas) e alterna a fonte
// da Performance do representante entre a planilha e a Newline, com retorno imediato.
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { gerarUploadNewlineFn } from "@/lib/newline.functions";
import {
  APTIDAO_TEXTO,
  aptidaoVersaoNewline,
  type AptidaoNewline,
} from "@/lib/newline-performance";
import { db, dt, mensagemErro, rpc, type Overview, type RepPoolFlux } from "./newline-admin";

type UploadRow = {
  id: string;
  periodo_label: string;
  origem: string;
  substituida_em: string | null;
  created_at: string;
};

type Aptidao = ReturnType<typeof aptidaoVersaoNewline>;

const APTIDAO_CLASSE: Record<AptidaoNewline, string> = {
  apto: "bg-emerald-100 text-emerald-800 border-emerald-300",
  apto_com_ressalvas: "bg-lime-100 text-lime-800 border-lime-300",
  depende_de_agrupamentos: "bg-amber-100 text-amber-900 border-amber-300",
  base_insuficiente: "bg-slate-100 text-slate-700 border-slate-300",
  nao_apto: "bg-red-100 text-red-800 border-red-300",
};

function SeloAptidao({ a }: { a: Aptidao | undefined }) {
  if (!a) return <span className="text-xs text-muted-foreground">avaliando…</span>;
  return (
    <Badge variant="outline" className={APTIDAO_CLASSE[a.situacao]} title={a.motivos.join("; ")}>
      {APTIDAO_TEXTO[a.situacao]}
    </Badge>
  );
}

export function NewlineFonte({ ov, reps }: { ov: Overview | null; reps: RepPoolFlux[] }) {
  const mapeados = new Set(
    (ov?.representantes_newline ?? []).map((r) => r.representative_id).filter(Boolean),
  );
  const [repId, setRepId] = useState("");
  const [uploads, setUploads] = useState<UploadRow[]>([]);
  const [fonte, setFonte] = useState<{
    fonte: string;
    upload_newline_id: string | null;
    upload_manual_id: string | null;
  } | null>();
  const [resultado, setResultado] = useState<Awaited<
    ReturnType<typeof gerarUploadNewlineFn>
  > | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // aptidão financeira de cada versão Newline (conferência e diagnóstico gravados na geração)
  const [aptidoes, setAptidoes] = useState<Record<string, Aptidao>>({});
  const [confirmar, setConfirmar] = useState<UploadRow | null>(null);

  const carregar = useCallback(async () => {
    if (!repId) return;
    setFonte(undefined);
    const u = await db
      .from("rep_performance_uploads")
      .select("id, periodo_label, origem, substituida_em, created_at")
      .eq("representative_id", repId)
      .order("created_at", { ascending: false })
      .limit(40);
    if (u.error) toast.error(mensagemErro(new Error(u.error.message)));
    setUploads(u.data ?? []);
    const nl = ((u.data ?? []) as UploadRow[]).filter((x) => x.origem === "newline");
    const pares = await Promise.all(
      nl.map(async (x) => {
        try {
          const r = (await rpc("get_newline_performance", { _upload_id: x.id })) as {
            meta: {
              comparacao: Record<string, number | string | null>;
              diagnostico: Record<string, number>;
            } | null;
          };
          return [
            x.id,
            aptidaoVersaoNewline(r.meta?.comparacao ?? null, r.meta?.diagnostico ?? null),
          ] as const;
        } catch {
          return null;
        }
      }),
    );
    setAptidoes(Object.fromEntries(pares.filter((p): p is NonNullable<typeof p> => !!p)));
    const f = await db
      .from("performance_data_source")
      .select("fonte, upload_newline_id, upload_manual_id")
      .eq("representative_id", repId)
      .maybeSingle();
    if (f.error) toast.error(mensagemErro(new Error(f.error.message)));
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
      toast.error(mensagemErro(e));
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
      toast.error(mensagemErro(e));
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
            <Badge>
              {fonte === undefined
                ? "carregando…"
                : fonte?.fonte === "newline"
                  ? "Newline"
                  : "Manual (planilha)"}
            </Badge>
            {fonte?.fonte === "newline" && fonte.upload_newline_id && (
              <>
                · aptidão da versão em uso: <SeloAptidao a={aptidoes[fonte.upload_newline_id]} />
              </>
            )}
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
              Aptidão financeira:{" "}
              <SeloAptidao a={aptidaoVersaoNewline(resultado.comparacao, resultado.diagnostico)} />
            </div>
            <div>
              Conferência com a planilha: <b>{resultado.comparacao.dentro_1pct}</b> de{" "}
              <b>{resultado.comparacao.total}</b> células{" "}
              {resultado.comparacao.tipo === "farol" ? "na mesma faixa de farol" : "dentro de 1%"} ·
              diferença{" "}
              <b>
                {resultado.comparacao.dif_pct == null ? "—" : `${resultado.comparacao.dif_pct}%`}
              </b>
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
              <TableHead>Aptidão financeira</TableHead>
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
                <TableCell>
                  {u.origem === "newline" ? <SeloAptidao a={aptidoes[u.id]} /> : "—"}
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
                    <Button size="sm" disabled={ocupado} onClick={() => setConfirmar(u)}>
                      Usar na Performance
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <AlertDialog open={!!confirmar} onOpenChange={(o) => !o && setConfirmar(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Usar a versão Newline como fonte oficial?</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-2 text-sm">
                  <div>
                    {confirmar?.periodo_label} · aptidão financeira:{" "}
                    <SeloAptidao a={confirmar ? aptidoes[confirmar.id] : undefined} />
                  </div>
                  {confirmar && aptidoes[confirmar.id]?.motivos.length ? (
                    <ul className="list-disc pl-5">
                      {aptidoes[confirmar.id].motivos.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                  ) : null}
                  {confirmar && aptidoes[confirmar.id]?.situacao !== "apto" && (
                    <p className="font-medium text-amber-800">
                      A versão não está plenamente apta: clientes com vínculo ou consolidador
                      pendente aparecem sem atingimento na Performance. A planilha continua guardada
                      e pode ser restaurada a qualquer momento.
                    </p>
                  )}
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                disabled={!confirmar || !aptidoes[confirmar.id]}
                onClick={() => {
                  const u = confirmar;
                  setConfirmar(null);
                  if (u) void aplicar("newline", u.id);
                }}
              >
                {confirmar && aptidoes[confirmar.id]?.situacao === "apto"
                  ? "Usar na Performance"
                  : "Usar mesmo assim"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}
