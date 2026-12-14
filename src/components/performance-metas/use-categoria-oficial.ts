// Categoria oficial registrada (histórico formal) de um cadastro, para as telas que já resolvem o
// cliente (Visão Imersão 2, Relatório Executivo). Sem histórico implantado ou sem decisão: null e a
// tela segue com a categoria do cadastro. Não muda com o período de análise.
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
  return data && data.historico === "disponivel" ? (data.categoria ?? null) : null;
}
