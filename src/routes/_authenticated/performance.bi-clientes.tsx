import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/AppShell";
import { useState, useMemo } from "react";
import { Input } from "@/components/ui/input";
import { Search, Loader2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { FAROL_CELL_CLASS, FAROL_MIDPOINT, type FarolStatus } from "@/lib/performance-farol";
import { sanitizeRatio } from "@/lib/performance-metrics";
import { getLatestActiveVersionByRep } from "@/lib/performance-periods";
import { carregarPeriodoNewline, fonteVerificada } from "@/lib/performance-newline-cliente";
import { lerPeriodo } from "@/lib/performance-newline-selecao";
import { isClientRow } from "@/lib/client-row-filter";


export const Route = createFileRoute("/_authenticated/performance/bi-clientes")({
  head: () => ({ meta: [{ title: "BI Clientes Consolidado — PoolFlux" }] }),
  component: BIClientesPage,
});

function BIClientesPage() {
  const [search, setSearch] = useState("");
  const [repFilter, setRepFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState<string[]>([]);
  const [familyFilter, setFamilyFilter] = useState<string[]>([]);
  const [zeroFilter, setZeroFilter] = useState(false);

  const { data: reps = [] } = useQuery({
    queryKey: ["all-reps"],
    queryFn: async () => {
      const { data } = await supabase.from("representatives").select("id, nome").order("nome");
      return data ?? [];
    },
  });

  const { data: uploads = [], isLoading: loadingUploads } = useQuery({
    queryKey: ["all-performance-uploads"],
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("rep_performance_uploads")
        .select("id, representative_id, familias, periodo_fim, periodo_label, created_at")
        .is("substituida_em", null)
        .order("periodo_fim", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false });
      const byRep = getLatestActiveVersionByRep((data ?? []) as any[]);
      return Array.from(byRep.values());
    },
  });

  const repIds = reps.map((rep) => rep.id);
  const fontes = useQuery({
    queryKey: ["bi-clientes-fontes", repIds],
    enabled: repIds.length > 0,
    queryFn: async () => {
      const fontes = await Promise.allSettled(repIds.map((id) => fonteVerificada(id)));
      return fontes.map((f, i) => ({
        id: repIds[i],
        fonte: f.status === "fulfilled" ? f.value.fonte : null,
      }));
    },
  });
  const fontesPorRep = fontes.data;
  const uploadIds = useMemo(() => {
    const manuais = new Set(fontesPorRep?.filter((f) => f.fonte === "manual").map((f) => f.id));
    return uploads.filter((u) => manuais.has(u.representative_id)).map((u) => u.id);
  }, [uploads, fontesPorRep]);
  const periodosNewline = (fontesPorRep ?? []).filter((f) => f.fonte === "newline")
    .map(({ id }) => ({ id, periodo: lerPeriodo(id) }));
  const newline = useQuery({
    queryKey: ["bi-clientes-newline", periodosNewline],
    enabled: periodosNewline.length > 0,
    queryFn: async () => {
      const resultados = await Promise.allSettled(
        periodosNewline.map(({ id, periodo }) => carregarPeriodoNewline(id, periodo)),
      );
      return resultados.map((r, i) => ({
        id: periodosNewline[i].id,
        dados: r.status === "fulfilled" ? r.value : null,
      }));
    },
  });
  const carteirasIndisponiveis = (fontesPorRep ?? []).filter((f) => f.fonte === null).length
    + (newline.data ?? []).filter((r) => !r.dados).length;

  const { data: allRows = [], isLoading: loadingRows } = useQuery({
    queryKey: ["all-performance-rows", uploadIds],
    enabled: uploadIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase
        .from("rep_performance_rows")
        .select("id, upload_id, razao_social, categoria, total_pct, total_pct_status, metas_status, familia_pct")
        .in("upload_id", uploadIds)
        .order("razao_social");
      return data ?? [];
    },
  });

  const consolidated = useMemo(() => {
    const CANONICAL_FAMILIES = [
      "DECOR NEWLINE",
      "DECOR STUDIO",
      "SISTEMAS E MÓDULOS",
      "PRO LED",
      "PRO LAMP",
      "PERFIL",
      "FITAS E FONTES",
    ];

    const manuais = allRows
      .filter((r) => isClientRow(r))
      .map((r) => {
        const upload = uploads.find((u) => u.id === r.upload_id);
        const rep = reps.find((rp) => rp.id === upload?.representative_id);
        
        // Se total_pct for 0 mas houver metas_status preenchido, calculamos via ponto médio do farol
        let attainedPct = (sanitizeRatio(r.total_pct) ?? 0) * 100;
        
        if (attainedPct === 0 && r.metas_status && typeof r.metas_status === 'object') {
          const ms = r.metas_status as Record<string, FarolStatus>;
          let totalWeight = 0;
          let totalPoints = 0;
          
          CANONICAL_FAMILIES.forEach(f => {
            const status = ms[f];
            if (status && status !== 'sem_compra') {
              totalPoints += FAROL_MIDPOINT[status];
              totalWeight += 1;
            }
          });
          
          if (totalWeight > 0) {
            attainedPct = totalPoints / totalWeight;
          }
        }

        return {
          ...r,
          repName: rep?.nome ?? "—",
          repId: upload?.representative_id,
          familias: upload?.familias as string[] ?? [],
          computedAtainment: Math.max(0, attainedPct),
          newline: false,
        };
      });
    const oficiais = (newline.data ?? []).flatMap(({ id, dados }) =>
      (dados?.resultado.linhas ?? []).filter((linha) => !linha.pendente).map((linha, i) => ({
        id: `newline:${id}:${i}`,
        razao_social: linha.razao_social,
        categoria: linha.categoria,
        total_pct_status: linha.total.farol,
        repName: reps.find((rep) => rep.id === id)?.nome ?? "—",
        repId: id,
        familias: dados!.resultado.familias,
        computedAtainment: linha.total.atingimento === null ? null : linha.total.atingimento * 100,
        familia_pct: Object.fromEntries(Object.entries(linha.familias).map(([f, c]) => [f, c.atingimento])),
        metas_status: Object.fromEntries(Object.entries(linha.familias).map(([f, c]) => [f, c.farol])),
        newline: true,
      })),
    );
    return [...manuais, ...oficiais];
  }, [allRows, uploads, reps, newline.data]);

  const filtered = useMemo(() => {
    return consolidated.filter((r) => {
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        r.razao_social?.toLowerCase().includes(q) ||
        r.repName?.toLowerCase().includes(q) ||
        (r.categoria && r.categoria.toLowerCase().includes(q));
      const matchRep = repFilter === "all" || r.repId === repFilter;
      
      const matchCategory = categoryFilter.length === 0 || (r.categoria && categoryFilter.includes(r.categoria));
      
      const matchFamily = familyFilter.length === 0 || familyFilter.some(f => {
        const metasStatus = r.metas_status as Record<string, FarolStatus>;
        const status = metasStatus?.[f];
        return status && status !== 'sem_compra';
      });

      const matchZero = !zeroFilter || r.computedAtainment === 0 || Object.values((r.metas_status as Record<string, FarolStatus>) || {}).includes('sem_compra');

      return matchSearch && matchRep && matchCategory && matchFamily && matchZero;
    });
  }, [consolidated, search, repFilter, categoryFilter, familyFilter, zeroFilter]);

  const columns = [
    "DECOR NEWLINE",
    "DECOR STUDIO",
    "SISTEMAS E MÓDULOS",
    "PRO LED",
    "PRO LAMP",
    "PERFIL",
    "FITAS E FONTES",
  ];

  const isLoading = loadingUploads || loadingRows || fontes.isLoading || newline.isLoading;

  return (
    <div className="min-h-screen bg-background">
      <PageHeader
        title="BI Clientes Consolidado"
        subtitle="Visão geral de performance de todos os clientes ativos"
      />
      
      <div className="p-3 sm:p-6 lg:p-8 max-w-[1600px] mx-auto space-y-4 sm:space-y-6">
        {carteirasIndisponiveis > 0 && (
          <p role="status" className="text-sm text-muted-foreground">
            {carteirasIndisponiveis} carteira(s) com fonte ou conciliação indisponível no período.
          </p>
        )}
        <div className="bg-card p-4 rounded-xl border border-border shadow-sm space-y-4">
          <div className="flex flex-col md:flex-row gap-4 md:items-end">
            <div className="flex-1 min-w-0 space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Pesquisar Cliente</label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Razão Social ou palavra-chave..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
            
            <div className="w-full md:w-64 md:shrink-0 space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Representante</label>
              <Select value={repFilter} onValueChange={setRepFilter}>
                <SelectTrigger>
                  <SelectValue placeholder="Todos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os Representantes</SelectItem>
                  {reps.map((r) => (
                    <SelectItem key={r.id} value={r.id}>{r.nome}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t border-border/50">
            {["Black", "Gold", "Silver"].map((cat) => (
              <Badge
                key={cat}
                variant={categoryFilter.includes(cat) ? "default" : "outline"}
                className={cn(
                  "cursor-pointer px-3 py-1 text-[10px] uppercase font-bold tracking-tight transition-all",
                  categoryFilter.includes(cat) 
                    ? "bg-primary text-primary-foreground shadow-sm" 
                    : "hover:bg-muted text-muted-foreground"
                )}
                onClick={() => {
                  setCategoryFilter(prev => 
                    prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat]
                  );
                }}
              >
                {cat}
                {categoryFilter.includes(cat) && <X className="ml-1.5 h-3 w-3 inline-block" />}
              </Badge>
            ))}

            <div className="w-px h-6 bg-border mx-1" />

            {columns.map((fam) => (
              <Badge
                key={fam}
                variant={familyFilter.includes(fam) ? "default" : "outline"}
                className={cn(
                  "cursor-pointer px-3 py-1 text-[10px] uppercase font-bold tracking-tight transition-all",
                  familyFilter.includes(fam) 
                    ? "bg-primary/90 text-primary-foreground shadow-sm" 
                    : "hover:bg-muted text-muted-foreground"
                )}
                onClick={() => {
                  setFamilyFilter(prev => 
                    prev.includes(fam) ? prev.filter(f => f !== fam) : [...prev, fam]
                  );
                }}
              >
                {fam}
                {familyFilter.includes(fam) && <X className="ml-1.5 h-3 w-3 inline-block" />}
              </Badge>
            ))}

            <div className="w-px h-6 bg-border mx-1" />

            <Badge
              variant={zeroFilter ? "destructive" : "outline"}
              className={cn(
                "cursor-pointer px-3 py-1 text-[10px] uppercase font-bold tracking-tight transition-all",
                zeroFilter 
                  ? "bg-destructive text-destructive-foreground shadow-sm" 
                  : "hover:bg-destructive/10 text-destructive border-destructive/30"
              )}
              onClick={() => setZeroFilter(!zeroFilter)}
            >
              0%
              {zeroFilter && <X className="ml-1.5 h-3 w-3 inline-block" />}
            </Badge>

            {(categoryFilter.length > 0 || familyFilter.length > 0 || zeroFilter) && (
              <button 
                onClick={() => {
                  setCategoryFilter([]);
                  setFamilyFilter([]);
                  setZeroFilter(false);
                }}
                className="text-[10px] text-muted-foreground hover:text-foreground underline underline-offset-2 ml-auto"
              >
                Limpar filtros
              </button>
            )}
          </div>
        </div>

        <div className="surface rounded-xl border border-border overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm text-left border-collapse">
              <thead>
                <tr className="bg-muted/50 border-b border-border">
                  <th className="px-3 sm:px-4 py-3 font-semibold text-muted-foreground uppercase tracking-tighter text-[10px] w-40 sm:w-64 sticky left-0 bg-muted/50 z-10 border-r border-border/50">Cliente</th>
                  <th className="px-3 sm:px-4 py-3 font-semibold text-muted-foreground uppercase tracking-tighter text-[10px] border-r border-border/50">Rep</th>
                  <th className="px-2 sm:px-4 py-3 font-semibold text-muted-foreground uppercase tracking-tighter text-[10px] border-r border-border/50 text-center">Cat</th>
                  <th className="px-2 sm:px-4 py-3 font-semibold text-muted-foreground uppercase tracking-tighter text-[10px] text-center border-r border-border/50">Ating %</th>
                  {columns.map((col) => (
                    <th key={col} className="px-3 py-3 font-semibold text-muted-foreground uppercase tracking-tighter text-[10px] text-center min-w-[100px] border-r border-border/50 last:border-r-0">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {isLoading ? (
                  <tr>
                    <td colSpan={columns.length + 4} className="px-4 py-12 text-center text-muted-foreground">
                      <div className="flex flex-col items-center gap-2">
                        <Loader2 className="h-6 w-6 animate-spin text-primary" />
                        <span>Consolidando dados dos clientes...</span>
                      </div>
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length + 4} className="px-4 py-12 text-center text-muted-foreground">
                      Nenhum dado encontrado para os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  filtered.map((row) => (
                    <tr key={row.id} className="hover:bg-muted/30 transition-colors group">
                      <td className="px-3 sm:px-4 py-2.5 font-medium sticky left-0 bg-background group-hover:bg-muted/30 z-10 border-r border-border/50">
                        <div className="truncate max-w-[150px] sm:max-w-[240px]" title={row.razao_social}>{row.razao_social}</div>
                      </td>
                      <td className="px-3 sm:px-4 py-2.5 text-xs text-muted-foreground border-r border-border/50 whitespace-nowrap">{row.repName}</td>
                      <td className="px-2 sm:px-4 py-2.5 text-center border-r border-border/50">
                        {row.categoria ? (
                          <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border bg-muted/50 whitespace-nowrap">
                            {row.categoria}
                          </span>
                        ) : "—"}
                      </td>
                      <td className={cn(
                        "px-2 sm:px-4 py-2.5 text-center font-bold border-r border-border/50 tabular-nums whitespace-nowrap",
                        row.total_pct_status && FAROL_CELL_CLASS[row.total_pct_status as FarolStatus]
                      )}>
                        {row.computedAtainment === null ? "—" : `${row.computedAtainment.toFixed(1)}%`}
                      </td>
                      {columns.map((col) => {
                        const metasStatus = row.metas_status as Record<string, FarolStatus>;
                        const status = metasStatus?.[col];
                        
                        // O campo correto no banco é familia_pct (conforme erro acima e tipos do Supabase)
                        const familyPct = row.familia_pct && typeof row.familia_pct === 'object' 
                          ? (row.familia_pct as Record<string, any>)[col] 
                          : null;

                        return (
                          <td 
                            key={col} 
                            className={cn(
                              "px-3 py-2.5 text-center text-[10px] border-r border-border/50 last:border-r-0 tabular-nums font-bold",
                              status && FAROL_CELL_CLASS[status]
                            )}
                          >
                            {familyPct !== null && familyPct !== undefined 
                              ? `${(Number(familyPct) * 100).toFixed(1)}%`
                              : row.newline ? "—" : status === "sem_compra"
                                ? "0%" 
                                : status 
                                  ? `${FAROL_MIDPOINT[status]}%` 
                                  : "0%"}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
