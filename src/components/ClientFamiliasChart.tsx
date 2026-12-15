import { useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Camera, Check, Loader2 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { FAROL_HEX, FAROL_LABEL } from "@/lib/performance-farol";
import { useClientBI } from "@/lib/use-performance-bi";
import {
  getPerformancePortfolioTarget,
  normalizePortfolioCategory,
} from "@/lib/performance-portfolio-targets";
import {
  generateFamiliasChartBlob,
  uploadChartImageToStorage,
} from "@/lib/executive-report/chart-image";
import { Button } from "@/components/ui/button";
import {
  MOTIVO_CELULA_DETALHE,
  MOTIVO_CELULA_TEXTO,
  vinculoPendenteDaLinha,
} from "@/lib/performance-celula-motivo";
import { toast } from "sonner";

const fmtPct = (n: number | null | undefined) =>
  n == null || Number.isNaN(n) ? "—" : `${n.toFixed(1).replace(".", ",")}%`;

const fmtCurrency = (n: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n);

type ChartDatum = {
  familia: string;
  atingimento: number;
  farol: string;
  fill: string;
  categoria: string | null;
  /** Meta oficial da família no período (da própria linha); null = sem meta ou valor restrito. */
  meta: number | null;
  /** Meta padrão da categoria (planejamento, nunca a meta do atingimento). */
  metaPadrao: number | null;
};

function PerformanceTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: ChartDatum }>;
}) {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;

  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md">
      <p className="font-medium">{item.familia}</p>
      <p className="mt-1">
        Atingimento real: {fmtPct(item.atingimento)} · {item.farol}
      </p>
      <p>Meta oficial do período: {item.meta == null ? "—" : fmtCurrency(item.meta)}</p>
      {item.metaPadrao != null && (
        <p className="text-xs text-muted-foreground">
          Padrão {item.categoria} (planejamento): {fmtCurrency(item.metaPadrao)}/mês
        </p>
      )}
    </div>
  );
}

export function ClientFamiliasChart({
  repId,
  razaoSocial,
  filterFams,
  versionId = null,
  reportId,
  clientName,
  semPerformance = false,
  codigoErp = null,
  codigosNewline = null,
}: {
  repId: string;
  razaoSocial: string;
  companyId: string | null;
  filterFams: string[];
  versionId?: string | null;
  reportId?: string;
  clientName?: string;
  /** O cliente não foi localizado em nenhuma versão de Performance (dados do cadastro/legado). */
  semPerformance?: boolean;
  /** Newline: código ERP do cadastro e códigos do vínculo da linha resolvida (homônimos). */
  codigoErp?: string | null;
  codigosNewline?: number[] | null;
}) {
  // Fonte única: exatamente os mesmos dados derivados usados pelos cards.
  const {
    data: bi = null,
    isLoading,
    error: erroBI,
  } = useClientBI(repId, razaoSocial, versionId, {
    codigoErp,
    codigos: codigosNewline,
  });
  const [savingOg, setSavingOg] = useState(false);
  const [savedOg, setSavedOg] = useState(false);
  const autoSavedRef = useRef<string | null>(null);

  const chartData = useMemo(() => {
    const wanted = new Set(filterFams);
    const categoria = normalizePortfolioCategory(bi?.categoria);
    return (bi?.familias ?? [])
      .filter((f) => (filterFams.length === 0 ? true : wanted.has(f.familia)))
      .map((f) => ({
        familia: f.familia,
        atingimento: f.atingimento_ratio != null ? f.atingimento_ratio * 100 : 0,
        farol: f.farol ? FAROL_LABEL[f.farol] : "—",
        fill: FAROL_HEX[f.farol ?? "sem_compra"],
        categoria,
        meta: bi?.sigiloso ? null : (f.meta_linha ?? null),
        metaPadrao: bi?.sigiloso ? null : getPerformancePortfolioTarget(categoria, f.familia),
      }));
  }, [bi, filterFams]);

  // Nenhuma família com atingimento: o gráfico ficaria só com barras zeradas. Explica a causa.
  const semAtingimento =
    chartData.length > 0 && (bi?.familias ?? []).every((f) => f.atingimento_ratio == null);
  const vinculo = vinculoPendenteDaLinha(bi?.observacao);
  const motivoVazio = erroBI
    ? `Falha ao carregar a Performance: ${(erroBI as Error).message}`
    : semPerformance
      ? "Cliente não localizado nas versões de Performance do representante."
      : !bi
        ? "Sem dados de Performance para este cliente na versão selecionada."
        : semAtingimento
          ? vinculo
            ? `${MOTIVO_CELULA_TEXTO[vinculo]} na versão Newline ativa: ${MOTIVO_CELULA_DETALHE[vinculo].charAt(0).toLowerCase()}${MOTIVO_CELULA_DETALHE[vinculo].slice(1)}`
            : "A versão de Performance não informa atingimento por família para este cliente."
          : null;
  const exibir = motivoVazio ? [] : chartData;

  // Sincroniza automaticamente o print em alta resolução para ser a imagem do card de WhatsApp
  useEffect(() => {
    if (!reportId || exibir.length === 0 || autoSavedRef.current === reportId) return;
    autoSavedRef.current = reportId;

    void (async () => {
      try {
        const blob = await generateFamiliasChartBlob(chartData, {
          clientName: clientName || razaoSocial,
        });
        if (blob) {
          const url = await uploadChartImageToStorage(reportId, blob);
          if (url) setSavedOg(true);
        }
      } catch (err) {
        console.warn("Auto-sync do print do gráfico para WhatsApp:", err);
      }
    })();
  }, [reportId, exibir, chartData, clientName, razaoSocial]);

  async function handleSavePrint() {
    if (exibir.length === 0) return;
    setSavingOg(true);
    try {
      const blob = await generateFamiliasChartBlob(chartData, {
        clientName: clientName || razaoSocial,
      });
      if (!blob) throw new Error("Não foi possível gerar a imagem");

      if (reportId) {
        const url = await uploadChartImageToStorage(reportId, blob);
        if (url) {
          setSavedOg(true);
          toast.success("Print do Resultado por família salvo para o WhatsApp!");
          return;
        }
      }
      // Fallback: download direto da imagem
      const u = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = u;
      a.download = `resultado-familias-${razaoSocial.slice(0, 20)}.png`;
      a.click();
      URL.revokeObjectURL(u);
      toast.success("Print do gráfico baixado!");
    } catch {
      toast.error("Erro ao gerar print do gráfico.");
    } finally {
      setSavingOg(false);
    }
  }

  // Eixo com passos "redondos": evita rótulos quebrados (ex.: 3999%) quando há atingimento muito alto.
  const peak = Math.max(120, ...chartData.map((d) => Number(d.atingimento) || 0));
  const yStep = peak <= 150 ? 25 : peak <= 300 ? 50 : peak <= 600 ? 100 : peak <= 1500 ? 250 : 500;
  const yMax = Math.ceil(peak / yStep) * yStep;
  const yTicks = Array.from({ length: yMax / yStep + 1 }, (_, i) => i * yStep);

  return (
    <div className="surface rounded-xl overflow-hidden">
      <div className="w-full px-4 py-3 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-muted-foreground" />
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
            Resultado por família
          </p>
        </div>
        {exibir.length > 0 && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => void handleSavePrint()}
            disabled={savingOg}
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1.5"
            title="Salvar print do gráfico para o card de pré-visualização do WhatsApp"
          >
            {savingOg ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : savedOg ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Camera className="h-3.5 w-3.5" />
            )}
            <span>{savedOg ? "Print salvo p/ WhatsApp" : "Salvar print p/ WhatsApp"}</span>
          </Button>
        )}
      </div>
      <div className="p-4">
        {isLoading ? (
          <div className="text-sm text-muted-foreground">Carregando…</div>
        ) : exibir.length === 0 ? (
          <div className="text-sm text-muted-foreground">
            {motivoVazio ?? "Sem dados de Performance para este cliente na versão selecionada."}
          </div>
        ) : (
          <div className="h-[380px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 40 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis
                  dataKey="familia"
                  angle={-25}
                  textAnchor="end"
                  interval={0}
                  height={70}
                  tick={{ fontSize: 11 }}
                />
                <YAxis tickFormatter={(v) => `${v}%`} domain={[0, yMax]} ticks={yTicks} />
                <Tooltip content={<PerformanceTooltip />} />
                <ReferenceLine y={100} stroke="#94a3b8" strokeDasharray="4 4" />
                <Bar dataKey="atingimento" name="Atingimento real" radius={[4, 4, 0, 0]}>
                  {chartData.map((entry, idx) => (
                    <Cell key={idx} fill={`#${entry.fill}`} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
