// Seletor de período das telas de carteira (vários representantes): o mesmo componente e a mesma
// lógica da Performance. O período escolhido vale para todos os representantes da tela e segue
// na navegação (sessão + URL). Metas são mensais: no período, somam-se as metas de cada mês; o
// realizado é o faturamento oficial (Newline) das mesmas competências. Não altera a categoria.
import { PeriodoNewlineFiltro } from "./PeriodoNewlineFiltro";
import {
  definirPeriodoDaCarteira,
  mesAtualISO,
  usePeriodoDaCarteira,
} from "@/lib/performance-newline-selecao";

export function PeriodoCarteiraNewline({
  repIds,
  className,
  nota = "Período de análise: metas mensais somadas e faturamento oficial das mesmas competências. Não altera a categoria oficial.",
}: {
  repIds: readonly string[];
  className?: string;
  nota?: string | null;
}) {
  const periodo = usePeriodoDaCarteira();
  return (
    <div className={className}>
      <div className="flex flex-wrap items-end gap-3">
        <PeriodoNewlineFiltro
          periodo={periodo}
          mesAtual={mesAtualISO()}
          onChange={(p) => definirPeriodoDaCarteira(p, repIds)}
        />
      </div>
      {nota && <p className="mt-1 text-[10px] text-muted-foreground">{nota}</p>}
    </div>
  );
}
