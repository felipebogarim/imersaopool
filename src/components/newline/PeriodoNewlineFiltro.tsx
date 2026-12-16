// Filtro de período da Performance Newline: um mês, meses escolhidos (não precisam ser seguidos),
// últimos 12 meses fechados ou intervalo. Com o representante informado, cada mês mostra se o
// atingimento já está liberado (certificado), é prévia (mês em andamento) ou aguarda certificação:
// o filtro não libera nada, só deixa claro o que cada mês pode mostrar.
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  MAX_MESES_PERIODO,
  competenciasDoPeriodo,
  competenciasSelecionadas,
  opcoesPeriodo,
  periodoDosMeses,
  rotuloPeriodo,
  somarMeses,
  ultimos12Fechados,
  type Periodo,
} from "@/lib/performance-newline-periodo";
import { estadosMesesNewlineFn, type EstadoMesNewline } from "@/lib/performance-newline.functions";

type TipoFiltro = "mes" | "meses" | "ultimos12" | "personalizado";

const TIPOS: { v: TipoFiltro; l: string }[] = [
  { v: "mes", l: "Mês" },
  { v: "meses", l: "Selecionar meses" },
  { v: "ultimos12", l: "Últimos 12 meses (fechados)" },
  { v: "personalizado", l: "Intervalo" },
];

const ABREV = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
/** Meses oferecidos no filtro: os 36 mais recentes, até o mês em andamento. */
const JANELA = 36;

const ESTADO: Record<EstadoMesNewline, { l: string; cor: string }> = {
  conciliado: { l: "Certificado", cor: "bg-emerald-500" },
  previa: { l: "Prévia (em andamento)", cor: "bg-sky-500" },
  aguardando_certificacao: { l: "Aguardando certificação", cor: "bg-amber-500" },
  divergente: { l: "Divergente", cor: "bg-red-500" },
  indisponivel: { l: "Indisponível", cor: "bg-muted-foreground/50" },
};
const LIBERADO = new Set<EstadoMesNewline>(["conciliado", "previa"]);

const rotulo = "text-xs uppercase tracking-wider text-muted-foreground";

/** Trimestre, semestre e ano (links antigos, apuração de categoria) aparecem como intervalo. */
const tipoDoFiltro = (p: Periodo): TipoFiltro =>
  p.tipo === "mes" || p.tipo === "meses" || p.tipo === "ultimos12" ? p.tipo : "personalizado";

export function useEstadosDosMeses(repId: string | undefined, mesAtual: string) {
  const comps = useMemo(
    () => competenciasDoPeriodo(somarMeses(mesAtual, -(JANELA - 1)), mesAtual),
    [mesAtual],
  );
  const q = useQuery({
    queryKey: ["perf-newline-estados-meses", repId, mesAtual],
    enabled: !!repId,
    staleTime: 5 * 60_000,
    queryFn: () =>
      estadosMesesNewlineFn({ data: { representativeId: repId!, competencias: comps } }),
  });
  return useMemo(
    () => new Map((q.data ?? []).map((e) => [e.competencia, e.estado] as const)),
    [q.data],
  );
}

function Ponto({ estado }: { estado: EstadoMesNewline | undefined }) {
  if (!estado) return null;
  return <span className={cn("inline-block h-2 w-2 rounded-full", ESTADO[estado].cor)} />;
}

export function SeletorDeMeses({
  periodo,
  mesAtual,
  estados,
  onChange,
}: {
  periodo: Periodo;
  mesAtual: string;
  estados: Map<string, EstadoMesNewline>;
  onChange: (p: Periodo) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  useEffect(() => {
    if (aberto) setSel(competenciasSelecionadas(periodo).filter((c) => c <= mesAtual));
  }, [aberto, periodo, mesAtual]);

  const anoAtual = Number(mesAtual.slice(0, 4));
  const inicioJanela = somarMeses(mesAtual, -(JANELA - 1));
  const anos = [anoAtual, anoAtual - 1, anoAtual - 2, anoAtual - 3].filter(
    (a) => `${a}-12-01` >= inicioJanela,
  );
  const cheio = sel.length >= MAX_MESES_PERIODO;
  const alternar = (c: string) =>
    setSel((s) => (s.includes(c) ? s.filter((x) => x !== c) : cheio ? s : [...s, c].sort()));
  const liberados = competenciasDoPeriodo(inicioJanela, mesAtual)
    .filter((c) => LIBERADO.has(estados.get(c) as EstadoMesNewline))
    .slice(-MAX_MESES_PERIODO);
  const aplicar = () => {
    const p = periodoDosMeses(sel);
    if (p) onChange(p);
    setAberto(false);
  };

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="w-72 justify-start font-normal">
          <CalendarDays className="h-4 w-4 mr-2 shrink-0" />
          <span className="truncate">{rotuloPeriodo(periodo)}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-3" align="start">
        {anos.map((ano) => (
          <div key={ano}>
            <p className="text-xs font-medium text-muted-foreground mb-1">{ano}</p>
            <div className="grid grid-cols-6 gap-1">
              {ABREV.map((nome, i) => {
                const c = `${ano}-${String(i + 1).padStart(2, "0")}-01`;
                const fora = c > mesAtual || c < inicioJanela;
                const marcado = sel.includes(c);
                const estado = estados.get(c);
                return (
                  <button
                    key={c}
                    type="button"
                    disabled={fora || (cheio && !marcado)}
                    onClick={() => alternar(c)}
                    title={estado ? ESTADO[estado].l : undefined}
                    className={cn(
                      "flex flex-col items-center gap-0.5 rounded-md border px-1 py-1 text-xs",
                      marcado
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border hover:bg-muted",
                      (fora || (cheio && !marcado)) && "opacity-30 pointer-events-none",
                    )}
                  >
                    {nome}
                    {!fora && <Ponto estado={estado} />}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        {estados.size > 0 && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            {(["conciliado", "previa", "aguardando_certificacao", "divergente"] as const).map(
              (e) => (
                <span key={e} className="inline-flex items-center gap-1">
                  <Ponto estado={e} /> {ESTADO[e].l}
                </span>
              ),
            )}
          </div>
        )}
        <div className="flex items-center justify-between gap-2 border-t pt-2">
          <span className="text-xs text-muted-foreground">
            {sel.length} de até {MAX_MESES_PERIODO} meses
          </span>
          <div className="flex gap-1">
            {liberados.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setSel(liberados)}>
                Só liberados
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setSel([])} disabled={!sel.length}>
              Limpar
            </Button>
            <Button size="sm" onClick={aplicar} disabled={!sel.length}>
              Aplicar
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function PeriodoNewlineFiltro({
  periodo,
  mesAtual,
  onChange,
  repId,
}: {
  periodo: Periodo;
  mesAtual: string;
  onChange: (p: Periodo) => void;
  /** Representante: mostra o estado de certificação de cada mês. */
  repId?: string;
}) {
  const [ini, setIni] = useState(periodo.inicio.slice(0, 7));
  const [fim, setFim] = useState(periodo.fim.slice(0, 7));
  useEffect(() => {
    setIni(periodo.inicio.slice(0, 7));
    setFim(periodo.fim.slice(0, 7));
  }, [periodo.inicio, periodo.fim]);
  const tipo = tipoDoFiltro(periodo);
  const estados = useEstadosDosMeses(repId, mesAtual);
  const opcoesMes = useMemo(
    () => opcoesPeriodo("mes", somarMeses(mesAtual, -(JANELA - 1)), mesAtual),
    [mesAtual],
  );
  const n = competenciasDoPeriodo(`${ini}-01`, `${fim}-01`).length;
  const invalido = tipo === "personalizado" && (n === 0 || n > MAX_MESES_PERIODO);
  const aplicar = (a: string, b: string) => {
    const k = competenciasDoPeriodo(`${a}-01`, `${b}-01`).length;
    if (k > 0 && k <= MAX_MESES_PERIODO)
      onChange({ tipo: "personalizado", inicio: `${a}-01`, fim: `${b}-01` });
  };
  const ultimo = periodo.fim > mesAtual ? mesAtual : periodo.fim;

  function trocarTipo(t: TipoFiltro) {
    if (t === "mes") onChange({ tipo: "mes", inicio: ultimo, fim: ultimo });
    else if (t === "ultimos12") onChange(ultimos12Fechados(mesAtual));
    else if (t === "personalizado")
      onChange({ tipo: "personalizado", inicio: periodo.inicio, fim: ultimo });
    else {
      // Começa com os meses do período atual (até 12); a escolha fina é feita no seletor.
      const atuais = competenciasSelecionadas(periodo)
        .filter((c) => c <= mesAtual)
        .slice(-MAX_MESES_PERIODO);
      const p = atuais.length > 1 ? periodoDosMeses(atuais) : null;
      onChange(
        p ?? {
          tipo: "meses",
          inicio: somarMeses(ultimo, -1),
          fim: ultimo,
          meses: [somarMeses(ultimo, -1), ultimo],
        },
      );
    }
  }

  return (
    <>
      <div className="w-56">
        <Label className={rotulo}>Período</Label>
        <Select value={tipo} onValueChange={(v) => trocarTipo(v as TipoFiltro)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TIPOS.map((t) => (
              <SelectItem key={t.v} value={t.v}>
                {t.l}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {tipo === "mes" && (
        <div className="w-64">
          <Label className={rotulo}>&nbsp;</Label>
          <Select
            value={periodo.inicio}
            onValueChange={(v) => onChange(opcoesMes.find((o) => o.inicio === v) ?? periodo)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {opcoesMes.map((o) => {
                const estado = estados.get(o.inicio);
                return (
                  <SelectItem key={o.inicio} value={o.inicio}>
                    <span className="inline-flex items-center gap-2">
                      <Ponto estado={estado} />
                      {rotuloPeriodo(o)}
                      {estado && estado !== "conciliado" && (
                        <span className="text-xs text-muted-foreground">
                          · {ESTADO[estado].l.toLowerCase()}
                        </span>
                      )}
                    </span>
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>
      )}
      {tipo === "meses" && (
        <div>
          <Label className={rotulo}>Meses</Label>
          <div>
            <SeletorDeMeses
              periodo={periodo}
              mesAtual={mesAtual}
              estados={estados}
              onChange={onChange}
            />
          </div>
        </div>
      )}
      {tipo === "ultimos12" && (
        <p className="text-sm text-muted-foreground self-center">
          {rotuloPeriodo({ tipo: "personalizado", inicio: periodo.inicio, fim: periodo.fim })}
        </p>
      )}
      {tipo === "personalizado" && (
        <>
          <div>
            <Label className={rotulo}>De</Label>
            <Input
              type="month"
              value={ini}
              max={mesAtual.slice(0, 7)}
              onChange={(e) => {
                setIni(e.target.value);
                aplicar(e.target.value, fim);
              }}
            />
          </div>
          <div>
            <Label className={rotulo}>Até</Label>
            <Input
              type="month"
              value={fim}
              max={mesAtual.slice(0, 7)}
              onChange={(e) => {
                setFim(e.target.value);
                aplicar(ini, e.target.value);
              }}
            />
          </div>
          {invalido && (
            <p className="text-xs text-destructive self-center">
              Intervalo de 1 a {MAX_MESES_PERIODO} meses, com o início antes do fim.
            </p>
          )}
        </>
      )}
    </>
  );
}
