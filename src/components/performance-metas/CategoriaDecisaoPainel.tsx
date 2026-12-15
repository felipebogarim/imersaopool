// Registro formal da categoria oficial (administradores e gestores): histórico, prévia da revisão
// semestral/anual recalculada no servidor, confirmação explícita, decisão administrativa (abaixo de
// Silver) e reversão da última decisão. Nada é gravado sem prévia confirmada; revisão bloqueada
// (período incompleto, divergente ou sem certificação) não tem botão de confirmação.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { History, Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { fmtBRL } from "@/lib/performance-metas";
import {
  historicoCategoriaFn,
  previaCategoriaFn,
  registrarCategoriaFn,
  reverterCategoriaFn,
} from "@/lib/categoria-oficial.functions";
import {
  MOTIVO_BLOQUEIO_LABEL,
  ultimaRevisaoEncerrada,
  type TipoRevisao,
} from "@/lib/categoria-oficial";
import { ROTULO_CERTIFICACAO } from "@/lib/categoria-certificacao";

const dataBR = (iso: string | null | undefined) =>
  iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—";
const RESULTADO: Record<string, string> = {
  promovida: "Promoção",
  mantida: "Manutenção",
  rebaixada: "Rebaixamento",
  bloqueada: "Bloqueada",
  ajuste: "Decisão administrativa",
  reversao: "Reversão",
};

/** Revisões: semestral (só subida) do 1º semestre, ou fechamento do ano (queda anual + subida do
 * 2º semestre, que prevalece). */
type Revisao = "semestral-1" | "anual";

export function CategoriaDecisaoPainel({ clientId }: { clientId: string }) {
  const qc = useQueryClient();
  const histFn = useServerFn(historicoCategoriaFn);
  const previaFn = useServerFn(previaCategoriaFn);
  const registrarFn = useServerFn(registrarCategoriaFn);
  const reverterFn = useServerFn(reverterCategoriaFn);
  const padrao = ultimaRevisaoEncerrada(new Date().toISOString().slice(0, 10));
  const [revisaoSel, setRevisaoSel] = useState<Revisao>(
    padrao.tipo === "semestral" ? "semestral-1" : "anual",
  );
  const tipo: TipoRevisao = revisaoSel === "anual" ? "anual" : "semestral";
  const semestre = revisaoSel === "anual" ? undefined : (1 as const);
  const [ano, setAno] = useState(padrao.ano);
  const [previa, setPrevia] = useState<Awaited<ReturnType<typeof previaFn>> | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [admCat, setAdmCat] = useState<"Silver" | "Gold" | "Black">("Silver");
  const [justificativa, setJustificativa] = useState("");

  const { data: hist } = useQuery({
    queryKey: ["categoria-oficial", "historico", clientId],
    queryFn: () => histFn({ data: { clientId } }),
  });

  const atualizar = () => {
    setPrevia(null);
    setJustificativa("");
    void qc.invalidateQueries({ queryKey: ["categoria-oficial"] });
  };

  async function gerarPrevia() {
    setCarregando(true);
    try {
      setPrevia(await previaFn({ data: { clientId, tipo, ano, semestre } }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao calcular a prévia");
    } finally {
      setCarregando(false);
    }
  }

  async function confirmar(administrativa: boolean) {
    if (!previa) return;
    setCarregando(true);
    try {
      await registrarFn({
        data: {
          clientId,
          tipo,
          ano,
          semestre,
          assinatura: previa.assinatura,
          administrativa: administrativa ? { categoria: admCat, justificativa } : undefined,
        },
      });
      toast.success("Decisão registrada no histórico de categorias.");
      atualizar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao registrar");
    } finally {
      setCarregando(false);
    }
  }

  async function reverter(decisaoId: string) {
    setCarregando(true);
    try {
      await reverterFn({ data: { clientId, decisaoId, justificativa } });
      toast.success("Reversão registrada (a decisão original continua no histórico).");
      atualizar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao reverter");
    } finally {
      setCarregando(false);
    }
  }

  const d = previa?.decisao;
  const ultima = hist?.historico[0];

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-center gap-1.5">
        <History className="h-4 w-4 text-primary" />
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Categoria oficial · revisões e histórico
        </p>
      </div>

      {hist && !hist.disponivel && (
        <p className="text-xs text-muted-foreground">
          Histórico de categorias ainda não implantado. A prévia funciona; o registro fica bloqueado
          até a aplicação do SQL autorizado.
        </p>
      )}
      {hist?.disponivel && hist.historico.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Nenhuma decisão formal registrada. A vigência da categoria atual não é conhecida.
        </p>
      )}
      {!!hist?.historico.length && (
        <ul className="space-y-1 text-xs">
          {hist.historico.map((h) => (
            <li key={h.id} className="rounded border border-border/60 px-2 py-1">
              <span className="font-semibold">{RESULTADO[h.resultado] ?? h.resultado}</span>:{" "}
              {h.categoria_anterior ?? "—"} → {h.categoria_nova} · vigente desde{" "}
              {dataBR(h.vigente_desde)} · {h.tipo_revisao}
              {h.faturamento_apurado != null &&
                ` · faturamento ${fmtBRL(h.faturamento_apurado)} (${dataBR(h.periodo_inicio)} a ${dataBR(h.periodo_fim)})`}
              {h.justificativa && ` · “${h.justificativa}”`} · registrado em {dataBR(h.decidido_em)}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <div className="w-72">
          <Select
            value={revisaoSel}
            onValueChange={(v) => {
              setRevisaoSel(v as Revisao);
              setPrevia(null);
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="semestral-1">1º semestre: só subida (vigente 1º/jul)</SelectItem>
              <SelectItem value="anual">
                Fechamento do ano: queda anual ou subida do 2º semestre (vigente 1º/jan)
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="w-24">
          <Select value={String(ano)} onValueChange={(v) => setAno(Number(v))}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[padrao.ano + 1, padrao.ano, padrao.ano - 1].map((a) => (
                <SelectItem key={a} value={String(a)}>
                  {a}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button size="sm" variant="outline" onClick={gerarPrevia} disabled={carregando}>
          {carregando && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
          Gerar prévia
        </Button>
      </div>

      {previa && d && (
        <div className="space-y-2 rounded-lg border border-dashed border-border p-3 text-xs">
          <p>
            <span className="font-semibold">Prévia ({RESULTADO[d.resultado]}):</span>{" "}
            {d.categoriaAnterior ?? "—"} → {d.categoriaNova ?? "—"} · vigência{" "}
            {dataBR(d.vigenteDesde)} · apuração {dataBR(d.periodo.inicio)} a {dataBR(d.periodo.fim)}
          </p>
          <p>
            Faturamento real considerado: {fmtBRL(d.faturamento)} · pisos do período: Silver{" "}
            {fmtBRL(d.pisosPeriodo.Silver)}, Gold {fmtBRL(d.pisosPeriodo.Gold)}, Black{" "}
            {fmtBRL(d.pisosPeriodo.Black)}
          </p>
          {d.motivo && (
            <p className="inline-flex items-center gap-1 font-semibold text-rose-600">
              <ShieldAlert className="h-3 w-3" /> {MOTIVO_BLOQUEIO_LABEL[d.motivo]}
            </p>
          )}
          {previa.observacao && <p className="text-muted-foreground">{previa.observacao}</p>}
          {!!previa.certificacao.length && (
            <p className="text-muted-foreground">
              Certificação:{" "}
              {previa.certificacao
                .map((c) => `${c.competencia.slice(0, 7)} ${ROTULO_CERTIFICACAO[c.estado]}`)
                .join(" · ")}
            </p>
          )}
          {previa.registravel && (
            <Button size="sm" onClick={() => confirmar(false)} disabled={carregando}>
              Confirmar e registrar decisão
            </Button>
          )}
          {previa.exigeDecisaoAdministrativa && (
            <div className="space-y-2">
              <p className="font-semibold">Decisão administrativa formal (abaixo do piso Silver)</p>
              <Select value={admCat} onValueChange={(v) => setAdmCat(v as typeof admCat)}>
                <SelectTrigger className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["Silver", "Gold", "Black"] as const).map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Textarea
                value={justificativa}
                onChange={(e) => setJustificativa(e.target.value)}
                placeholder="Justificativa (obrigatória)"
              />
              <Button
                size="sm"
                onClick={() => confirmar(true)}
                disabled={carregando || justificativa.trim().length < 10}
              >
                Registrar decisão administrativa
              </Button>
            </div>
          )}
        </div>
      )}

      {ultima && ultima.resultado !== "reversao" && (
        <div className="space-y-2 border-t border-border pt-2 text-xs">
          <p className="text-muted-foreground">
            Reverter a última decisão restaura {ultima.categoria_anterior ?? "—"} com nova linha no
            histórico (a original é mantida).
          </p>
          <Textarea
            value={justificativa}
            onChange={(e) => setJustificativa(e.target.value)}
            placeholder="Justificativa da reversão (obrigatória)"
          />
          <Button
            size="sm"
            variant="outline"
            onClick={() => reverter(ultima.id)}
            disabled={carregando || justificativa.trim().length < 10}
          >
            Reverter última decisão
          </Button>
        </div>
      )}
    </div>
  );
}
