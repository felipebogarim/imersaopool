// Categoria OFICIAL de um cadastro (histórico → cadastro ERP do consolidador → cadastro PoolFlux;
// ver categoria-oficial-fonte.ts), para as telas que já resolvem o cliente (Visão Imersão 2,
// Relatório Executivo). Nunca vem da planilha ou do relatório. Não muda com o período de análise.
import { useQuery } from "@tanstack/react-query";
import { categoriaOficialFn } from "@/lib/categoria-oficial.functions";

export function useCategoriaOficial(clientId: string | null | undefined) {
  const { data } = useQuery({
    queryKey: ["categoria-oficial", "cadastro", clientId ?? null],
    enabled: !!clientId,
    staleTime: 60_000,
    retry: false,
    queryFn: () => categoriaOficialFn({ data: { clientId: clientId as string } }),
  });
  return data?.categoria ?? null;
}
