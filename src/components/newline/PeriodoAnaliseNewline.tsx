// Seletor de período de análise financeira (mês, meses escolhidos, últimos 12 meses ou intervalo)
// para as telas de um representante Newline: o mesmo período compartilhado da Performance (sessão + URL),
// então painel, Metas, BI, Visão Imersão 2 e Relatório Executivo mostram o mesmo recorte. Não
// aparece para representantes Excel (seguem com as versões de planilha). O período escolhido não
// altera a categoria oficial do cliente.
import { useQuery } from "@tanstack/react-query";
import { fonteDoRepresentante } from "@/lib/performance-newline-cliente";
import { definirPeriodo, mesAtualISO, usePeriodoNewline } from "@/lib/performance-newline-selecao";
import { PeriodoNewlineFiltro } from "./PeriodoNewlineFiltro";

export function PeriodoAnaliseNewline({
  repId,
  className,
}: {
  repId: string | null | undefined;
  className?: string;
}) {
  const id = repId ?? "";
  const periodo = usePeriodoNewline(id);
  const { data: fonte } = useQuery({
    queryKey: ["perf-newline-fonte", id],
    enabled: !!repId,
    staleTime: 60_000,
    queryFn: () => fonteDoRepresentante(id),
  });
  if (!repId || fonte?.fonte !== "newline") return null;
  return (
    <div className={className}>
      <div className="flex flex-wrap items-end gap-3">
        <PeriodoNewlineFiltro
          periodo={periodo}
          mesAtual={mesAtualISO()}
          repId={repId}
          onChange={(p) => definirPeriodo(repId, p)}
        />
      </div>
      <p className="mt-1 text-[10px] text-muted-foreground">
        Período de análise financeira (faturamento oficial Newline). Não altera a categoria oficial
        do cliente.
      </p>
    </div>
  );
}
