// Aba "Importar metas": importação única das metas das planilhas-base para o módulo Metas (fim do
// modelo de planilhas). Prévia sem gravação; a importação exige confirmação e recalcula no servidor.
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  aplicarImportacaoMetasFn,
  previaImportacaoMetasFn,
  vincularCiclosSegurosFn,
} from "@/lib/metas-importacao.functions";
import { planilhaConferenciaVinculos, resumoBloqueios } from "@/lib/metas-importacao";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const mes = (d: string) => `${d.slice(5, 7)}/${d.slice(0, 4)}`;

export function ImportarMetasNewline() {
  const previaFn = useServerFn(previaImportacaoMetasFn);
  const aplicarFn = useServerFn(aplicarImportacaoMetasFn);
  const vincularFn = useServerFn(vincularCiclosSegurosFn);
  const [previa, setPrevia] = useState<Awaited<ReturnType<typeof previaFn>> | null>(null);
  const [carregando, setCarregando] = useState(false);

  async function gerar() {
    setCarregando(true);
    try {
      setPrevia(await previaFn());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao gerar a prévia");
    } finally {
      setCarregando(false);
    }
  }

  async function vincularSeguros() {
    if (!previa) return;
    const nv = previa.planos.reduce((s, p) => s + p.vinculos.vincular.length, 0);
    const nb = previa.planos.reduce((s, p) => s + p.vinculos.pendentes.length, 0);
    if (
      !window.confirm(
        `Vincular automaticamente ${nv} ciclo(s) com vínculo seguro, de todos os representantes?\n\n` +
          "Só o cadastro do ciclo é gravado; metas, vigências, origens, comentários e histórico não mudam. " +
          `Cada vínculo fica registrado na auditoria. ${nb} ciclo(s) bloqueado(s) continuam pendentes.\n\n` +
          "O lote é gravado numa única transação: se alguma decisão de agrupamento ou ciclo mudou desde a prévia, nada é gravado.",
      )
    )
      return;
    setCarregando(true);
    try {
      const r = await vincularFn({ data: { assinaturaVinculos: previa.assinaturaVinculos } });
      if (r.falhas.length)
        toast.warning(
          `${r.vinculados} ciclo(s) vinculado(s); ${r.falhas.length} falha(s): ${r.falhas.slice(0, 3).join(" | ")}`,
        );
      else toast.success(`${r.vinculados} ciclo(s) vinculado(s) ao cadastro`);
      setPrevia(await previaFn());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao vincular");
    } finally {
      setCarregando(false);
    }
  }

  function baixarConferencia() {
    if (!previa) return;
    const blob = new Blob([planilhaConferenciaVinculos(previa.planos)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `conferencia-vinculos-ciclos-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importar() {
    if (!previa) return;
    const total = previa.planos.reduce((s, p) => s + p.plano.importar.length, 0);
    if (!window.confirm(`Importar ${total} ciclo(s) de metas?`)) return;
    setCarregando(true);
    try {
      const r = await aplicarFn({ data: { assinatura: previa.assinatura } });
      if (r.falhas.length)
        toast.warning(
          `${r.ciclos} ciclo(s) importados; ${r.falhas.length} falha(s): ${r.falhas.slice(0, 3).join(" | ")}`,
        );
      else toast.success(`${r.ciclos} ciclo(s) e ${r.itens} meta(s) importados`);
      setPrevia(await previaFn());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao importar");
    } finally {
      setCarregando(false);
    }
  }

  const total = previa?.planos.reduce((s, p) => s + p.plano.importar.length, 0) ?? 0;
  const totalVinculos = previa?.planos.reduce((s, p) => s + p.vinculos.vincular.length, 0) ?? 0;
  const bloqueados = previa?.planos.flatMap((p) => p.vinculos.pendentes) ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          Importar metas das planilhas para o módulo Metas
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          A Performance passou a usar só a integração (realizado) e o módulo Metas (metas). Esta
          importação, feita uma única vez, cria ciclos no módulo Metas com as metas das
          planilhas-base, apenas para clientes identificados pelo código ERP. Só os meses sem ciclo
          recebem metas; meses que já têm ciclo prevalecem e as diferenças aparecem para decisão. As
          metas importadas ficam revisáveis pelo gestor.
        </p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={gerar} disabled={carregando}>
            {carregando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
            Gerar prévia
          </Button>
          <Button onClick={importar} disabled={carregando || !previa || !total}>
            Importar {total ? `${total} ciclo(s)` : ""}
          </Button>
        </div>
        {previa && (
          <div className="rounded-lg border border-emerald-300 bg-emerald-50/40 p-3 space-y-2 dark:bg-emerald-950/20">
            <div className="flex flex-wrap items-center gap-2">
              <strong>Vínculo dos ciclos existentes ao cadastro</strong>
              <Badge variant="secondary">{totalVinculos} seguro(s)</Badge>
              <Badge variant="outline">{bloqueados.length} bloqueado(s)</Badge>
              <div className="ml-auto flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={baixarConferencia}
                  disabled={!bloqueados.length}
                >
                  Planilha de conferência manual
                </Button>
                <Button size="sm" onClick={vincularSeguros} disabled={carregando || !totalVinculos}>
                  Vincular automaticamente os seguros
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Seguro: nome exato do ciclo, um único cadastro PoolFlux com código ERP válido no
              Newline, sem conflito; em grupo, agrupamento confirmado e cadastro do próprio
              consolidador. Sem vínculo, a Performance não usa as metas do ciclo.
            </p>
            {bloqueados.length > 0 && (
              <ul className="text-xs">
                {resumoBloqueios(bloqueados).map(([motivo, n]) => (
                  <li key={motivo}>
                    <span className="tabular-nums">{n}</span> · {motivo}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {previa?.planos.map((p) => (
          <div key={p.representativeId} className="rounded-lg border p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <strong>{p.nome}</strong>
              <Badge variant="outline">código {p.codRepresentante}</Badge>
              {p.planilha && <Badge variant="secondary">{p.planilha}</Badge>}
              {p.plano.periodo && (
                <span className="text-xs text-muted-foreground">
                  ciclo {mes(p.plano.periodo.inicio)} a {mes(p.plano.periodo.fim)}
                  {p.plano.periodo.truncado ? " (últimos 12 meses da planilha)" : ""}
                </span>
              )}
              <span className="ml-auto text-xs">
                {p.plano.importar.length} a importar · {p.plano.pendentes.length} pendente(s) ·{" "}
                {p.plano.semMeta} sem meta
                {p.plano.divergencias.length > 0 &&
                  ` · ${p.plano.divergencias.length} diferença(s) com metas existentes`}
              </span>
            </div>
            {p.plano.importar.length > 0 && (
              <details>
                <summary className="cursor-pointer text-xs">Ciclos a importar</summary>
                <ul className="mt-1 space-y-0.5 text-xs">
                  {p.plano.importar.map((c, i) => (
                    <li key={`${c.client_id}-${c.inicio}-${i}`}>
                      {c.razao_social} ({mes(c.inicio)} a {mes(c.fim)}):{" "}
                      {c.itens.map((i) => `${i.familia} ${brl(i.meta_mensal)}/mês`).join(" · ")}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {(p.vinculos.vincular.length > 0 || p.vinculos.pendentes.length > 0) && (
              <details>
                <summary className="cursor-pointer text-xs text-emerald-700">
                  Ciclos sem cadastro vinculado: {p.vinculos.vincular.length} seguro(s) ·{" "}
                  {p.vinculos.pendentes.length} bloqueado(s)
                </summary>
                <ul className="mt-1 space-y-1 text-xs">
                  {p.vinculos.vincular.map((v) => (
                    <li key={v.cycle_id}>
                      <strong>{v.razao_social}</strong> ({mes(v.inicio)} a {mes(v.fim)}) →{" "}
                      {v.cadastro_razao_social ?? "cadastro sem razão social"} · ERP {v.codigo_erp}
                      <span className="block text-muted-foreground">Critério: {v.criterio}</span>
                    </li>
                  ))}
                  {p.vinculos.pendentes.map((x, i) => (
                    <li key={`p${i}`} className="text-amber-700">
                      {x.razao_social}: {x.motivo}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {p.itensSemAceite > 0 && (
              <p className="text-xs text-amber-700">
                {p.itensSemAceite} meta(s) de ciclos não contam na Performance mesmo com vínculo:
                sugestão de IA sem aceite ou mínimo em massa. Para valer, o gestor deve salvá-las no
                módulo Metas.
              </p>
            )}
            {p.plano.divergencias.length > 0 && (
              <details>
                <summary className="cursor-pointer text-xs text-sky-700">
                  Diferenças com metas já existentes (não alteradas; para decisão)
                </summary>
                <table className="mt-1 w-full text-xs">
                  <thead className="text-muted-foreground">
                    <tr className="text-left">
                      <th className="py-0.5 pr-2 font-normal">Cliente</th>
                      <th className="pr-2 font-normal">Mês</th>
                      <th className="pr-2 font-normal">Família</th>
                      <th className="pr-2 text-right font-normal">Planilha</th>
                      <th className="pr-2 text-right font-normal">Meta existente</th>
                      <th className="text-right font-normal">Diferença</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.plano.divergencias.map((d, i) => (
                      <tr key={i} className="border-t">
                        <td className="py-0.5 pr-2">{d.razao_social}</td>
                        <td className="pr-2">{mes(d.competencia)}</td>
                        <td className="pr-2">{d.familia}</td>
                        <td className="pr-2 text-right">
                          {d.planilha === null ? "—" : brl(d.planilha)}
                        </td>
                        <td className="pr-2 text-right">
                          {d.existente === null ? "—" : brl(d.existente)}
                        </td>
                        <td className="text-right">
                          {brl((d.planilha ?? 0) - (d.existente ?? 0))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            )}
            {p.plano.pendentes.length > 0 && (
              <details>
                <summary className="cursor-pointer text-xs text-amber-700">
                  Pendências (não importadas)
                </summary>
                <ul className="mt-1 space-y-0.5 text-xs">
                  {p.plano.pendentes.map((x, i) => (
                    <li key={i}>
                      {x.razao_social}: {x.motivo}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
