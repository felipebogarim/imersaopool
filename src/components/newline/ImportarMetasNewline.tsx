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
} from "@/lib/metas-importacao.functions";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const mes = (d: string) => `${d.slice(5, 7)}/${d.slice(0, 4)}`;

export function ImportarMetasNewline() {
  const previaFn = useServerFn(previaImportacaoMetasFn);
  const aplicarFn = useServerFn(aplicarImportacaoMetasFn);
  const [previa, setPrevia] = useState<Awaited<ReturnType<typeof previaFn>> | null>(null);
  const [carregando, setCarregando] = useState(false);
  /** Ciclos conferidos e marcados pelo gestor, um a um; nada vem marcado. */
  const [selecionados, setSelecionados] = useState<ReadonlySet<string>>(new Set());
  const alternar = (id: string) =>
    setSelecionados((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  async function gerar() {
    setCarregando(true);
    try {
      setPrevia(await previaFn());
      setSelecionados(new Set());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao gerar a prévia");
    } finally {
      setCarregando(false);
    }
  }

  async function vincular() {
    if (!previa) return;
    const nv = selecionados.size;
    if (
      !window.confirm(
        `Vincular ao cadastro os ${nv} ciclo(s) conferido(s) e marcado(s)? Metas, períodos e ciclos não são alterados e nenhum ciclo é importado.`,
      )
    )
      return;
    setCarregando(true);
    try {
      const r = await aplicarFn({
        data: {
          assinatura: previa.assinatura,
          somenteVinculos: true,
          vinculosSelecionados: [...selecionados],
        },
      });
      if (r.falhas.length)
        toast.warning(
          `${r.vinculados} ciclo(s) vinculado(s); ${r.falhas.length} falha(s): ${r.falhas.slice(0, 3).join(" | ")}`,
        );
      else toast.success(`${r.vinculados} ciclo(s) vinculado(s) ao cadastro`);
      setPrevia(await previaFn());
      setSelecionados(new Set());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao vincular");
    } finally {
      setCarregando(false);
    }
  }

  async function importar() {
    if (!previa) return;
    const total = previa.planos.reduce((s, p) => s + p.plano.importar.length, 0);
    const nv = selecionados.size;
    if (
      !window.confirm(
        `Importar ${total} ciclo(s) de metas` +
          (nv ? ` e vincular ${nv} ciclo(s) conferido(s) e marcado(s)?` : "?"),
      )
    )
      return;
    setCarregando(true);
    try {
      const r = await aplicarFn({
        data: { assinatura: previa.assinatura, vinculosSelecionados: [...selecionados] },
      });
      if (r.falhas.length)
        toast.warning(
          `${r.ciclos} ciclo(s) importados, ${r.vinculados} vinculado(s); ${r.falhas.length} falha(s): ${r.falhas.slice(0, 3).join(" | ")}`,
        );
      else
        toast.success(
          `${r.ciclos} ciclo(s) e ${r.itens} meta(s) importados; ${r.vinculados} ciclo(s) vinculado(s)`,
        );
      setPrevia(await previaFn());
      setSelecionados(new Set());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao importar");
    } finally {
      setCarregando(false);
    }
  }

  const total = previa?.planos.reduce((s, p) => s + p.plano.importar.length, 0) ?? 0;
  const totalVinculos = selecionados.size;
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
          <Button
            variant="outline"
            onClick={vincular}
            disabled={carregando || !previa || !totalVinculos}
          >
            Vincular {totalVinculos ? `${totalVinculos} ciclo(s) marcado(s)` : "ciclos marcados"}
          </Button>
          <Button onClick={importar} disabled={carregando || !previa || !(total + totalVinculos)}>
            Importar {total ? `${total} ciclo(s)` : ""}
            {totalVinculos ? ` · vincular ${totalVinculos}` : ""}
          </Button>
        </div>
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
                  Ciclos existentes sem cadastro vinculado: {p.vinculos.vincular.length} a vincular
                  {p.vinculos.pendentes.length
                    ? ` · ${p.vinculos.pendentes.length} sem identificação segura`
                    : ""}{" "}
                  (sem vínculo, a Performance não usa as metas do ciclo)
                </summary>
                <p className="mt-1 text-xs text-muted-foreground">
                  O ciclo guarda só a razão social: a ligação com o cadastro é pelo nome idêntico.
                  Confira cada ciclo (cliente, cadastro, código ERP e prova) e marque apenas os que
                  aprovar; os não marcados continuam pendentes.
                </p>
                <ul className="mt-1 space-y-1 text-xs">
                  {p.vinculos.vincular.map((v) => (
                    <li key={v.cycle_id}>
                      <label className="flex cursor-pointer items-start gap-2">
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={selecionados.has(v.cycle_id)}
                          onChange={() => alternar(v.cycle_id)}
                          disabled={carregando}
                        />
                        <span>
                          <strong>{v.razao_social}</strong> ({mes(v.inicio)} a {mes(v.fim)}) →{" "}
                          {v.cadastro_razao_social ?? "cadastro sem razão social"} · ERP{" "}
                          {v.codigo_erp ?? "—"}
                          {v.soConfirmar ? " · confirmar o cadastro já indicado" : ""}
                          <span className="block text-muted-foreground">Prova: {v.prova}</span>
                        </span>
                      </label>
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
