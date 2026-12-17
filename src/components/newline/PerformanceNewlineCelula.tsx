// Célula e indicador do painel de Performance Newline por período.
import { cn } from "@/lib/utils";
import { FAROL_CELL_CLASS, FAROL_LABEL, type FarolStatus } from "@/lib/performance-farol";
import type { CelulaPeriodo } from "@/lib/performance-newline-periodo";

export const brl = (v: number | null | undefined) =>
  v === null || v === undefined
    ? "—"
    : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
export const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

export function Celula({
  c,
  modo,
  sigiloso = false,
}: {
  c: CelulaPeriodo;
  modo: "percentual" | "realizado" | "completo";
  /** Sem valores em R$ (usuários fora de administração/gestão): só atingimento e farol. */
  sigiloso?: boolean;
}) {
  const farol = c.farol as FarolStatus | null;
  const titulo =
    c.meta === null
      ? c.meses_com_meta
        ? `Meta incompleta no período (${c.meses_com_meta} mês(es) com meta): sem atingimento`
        : "Sem meta vigente no período"
      : sigiloso
        ? `Meta do período${c.origem_meta === "ciclo" ? " (ciclo de metas)" : ""}`
        : `Meta ${brl(c.meta)}${c.origem_meta === "ciclo" ? " (ciclo de metas)" : c.origem_meta === "mista" ? " (planilha e ciclo)" : ""}`;
  const fontes = c.fontes_meta;
  const detalheFonte =
    c.meta === null || !fontes
      ? ""
      : " · " +
        [
          fontes.gestor ? "decisão do gestor" : "",
          fontes.ia ? "sugestão da IA (sem revisão)" : "",
          fontes.minimo_massa ? "mínimo em massa provisório" : "",
          fontes.padrao ? "meta padrão salva" : "",
        ]
          .filter(Boolean)
          .join(" + ");
  return (
    <td
      className={cn(
        "px-2 py-1.5 text-right tabular-nums whitespace-nowrap",
        farol && FAROL_CELL_CLASS[farol],
      )}
      title={`${titulo}${detalheFonte}${farol ? ` · ${FAROL_LABEL[farol]}` : ""}`}
    >
      {sigiloso ? (
        c.meta === null ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          pct(c.atingimento)
        )
      ) : modo === "realizado" ? (
        brl(c.realizado)
      ) : modo === "percentual" ? (
        c.meta === null ? (
          <span className="text-muted-foreground">{c.realizado ? brl(c.realizado) : "—"}</span>
        ) : (
          pct(c.atingimento)
        )
      ) : (
        <div className="leading-tight">
          <div>{brl(c.realizado)}</div>
          <div className="text-[11px] opacity-80">
            {c.meta === null ? "sem meta" : `${pct(c.atingimento)} de ${brl(c.meta)}`}
          </div>
        </div>
      )}
    </td>
  );
}

export function Indicador({
  rotulo,
  valor,
  sub,
  farol,
}: {
  rotulo: string;
  valor: string;
  sub?: string;
  farol?: FarolStatus | null;
}) {
  return (
    <div className={cn("surface rounded-xl p-3", farol && FAROL_CELL_CLASS[farol])}>
      <p className="text-xs uppercase tracking-wider opacity-70">{rotulo}</p>
      <p className="text-xl font-semibold tabular-nums">{valor}</p>
      {(sub || farol) && <p className="text-xs opacity-70">{farol ? FAROL_LABEL[farol] : sub}</p>}
    </div>
  );
}
