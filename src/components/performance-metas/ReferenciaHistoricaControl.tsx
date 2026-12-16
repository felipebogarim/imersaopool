// Referência histórica do gráfico de metas (consulta): média dos últimos 12 meses (padrão), último
// trimestre fechado ou meses escolhidos. Local à tela: não altera a meta, a categoria nem o
// período compartilhado da Performance.
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SeletorDeMeses, useEstadosDosMeses } from "@/components/newline/PeriodoNewlineFiltro";
import {
  ROTULO_TIPO_REFERENCIA,
  periodoDaReferencia,
  rotuloReferencia,
  type ReferenciaHistorica,
} from "@/lib/performance-metas-referencia";
import { competenciasSelecionadas, somarMeses } from "@/lib/performance-newline-periodo";

const TIPOS = ["ultimos12", "trimestre", "meses"] as const;

export function ReferenciaHistoricaControl({
  value,
  onChange,
  mesAtual,
  repId,
}: {
  value: ReferenciaHistorica;
  onChange: (r: ReferenciaHistorica) => void;
  mesAtual: string;
  repId?: string | null;
}) {
  const estados = useEstadosDosMeses(repId ?? undefined, mesAtual);
  const periodo = periodoDaReferencia(value, mesAtual);
  const trocar = (t: ReferenciaHistorica["tipo"]) => {
    if (t === "meses") {
      const ult = somarMeses(mesAtual, -1);
      onChange({ tipo: "meses", meses: [somarMeses(ult, -2), somarMeses(ult, -1), ult] });
    } else onChange({ tipo: t });
  };
  return (
    <div className="flex flex-wrap items-center gap-2" title="Consulta: não altera a meta">
      <span className="text-[11px] text-muted-foreground">Referência histórica</span>
      <Select value={value.tipo} onValueChange={(v) => trocar(v as ReferenciaHistorica["tipo"])}>
        <SelectTrigger className="h-7 w-56 text-[11px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {TIPOS.map((t) => (
            <SelectItem key={t} value={t} className="text-xs">
              {ROTULO_TIPO_REFERENCIA[t]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {value.tipo === "meses" ? (
        <SeletorDeMeses
          periodo={periodo}
          // O mês em andamento não entra na referência (só meses fechados).
          mesAtual={somarMeses(mesAtual, -1)}
          estados={estados}
          onChange={(p) => onChange({ tipo: "meses", meses: competenciasSelecionadas(p) })}
        />
      ) : (
        <span className="text-[11px] tabular-nums text-muted-foreground">
          {rotuloReferencia(value, mesAtual)}
        </span>
      )}
    </div>
  );
}
