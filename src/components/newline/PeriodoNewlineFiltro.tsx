// Filtro de período da Performance Newline: mês, trimestre, semestre, ano ou intervalo.
import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  MAX_MESES_PERIODO,
  competenciasDoPeriodo,
  opcoesPeriodo,
  periodoQueContem,
  rotuloPeriodo,
  somarMeses,
  type Periodo,
  type TipoPeriodo,
} from "@/lib/performance-newline-periodo";

const TIPOS: { v: TipoPeriodo; l: string }[] = [
  { v: "mes", l: "Mês" },
  { v: "trimestre", l: "Trimestre" },
  { v: "semestre", l: "Semestre" },
  { v: "ano", l: "Ano" },
  { v: "personalizado", l: "Intervalo" },
];

const rotulo = "text-xs uppercase tracking-wider text-muted-foreground";

export function PeriodoNewlineFiltro({
  periodo,
  mesAtual,
  onChange,
}: {
  periodo: Periodo;
  mesAtual: string;
  onChange: (p: Periodo) => void;
}) {
  const [ini, setIni] = useState(periodo.inicio.slice(0, 7));
  const [fim, setFim] = useState(periodo.fim.slice(0, 7));
  useEffect(() => {
    setIni(periodo.inicio.slice(0, 7));
    setFim(periodo.fim.slice(0, 7));
  }, [periodo.inicio, periodo.fim]);
  const tipo = periodo.tipo;
  const opcoes = useMemo(
    () =>
      tipo === "personalizado" ? [] : opcoesPeriodo(tipo, somarMeses(mesAtual, -35), mesAtual),
    [tipo, mesAtual],
  );
  const n = competenciasDoPeriodo(`${ini}-01`, `${fim}-01`).length;
  const invalido = tipo === "personalizado" && (n === 0 || n > MAX_MESES_PERIODO);
  const aplicar = (a: string, b: string) => {
    const k = competenciasDoPeriodo(`${a}-01`, `${b}-01`).length;
    if (k > 0 && k <= MAX_MESES_PERIODO)
      onChange({ tipo: "personalizado", inicio: `${a}-01`, fim: `${b}-01` });
  };

  return (
    <>
      <div className="w-36">
        <Label className={rotulo}>Período</Label>
        <Select
          value={tipo}
          onValueChange={(v) => {
            const t = v as TipoPeriodo;
            if (t === "personalizado") onChange({ ...periodo, tipo: t });
            else onChange(periodoQueContem(t, periodo.fim > mesAtual ? mesAtual : periodo.fim));
          }}
        >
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
      {tipo === "personalizado" ? (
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
      ) : (
        <div className="w-56">
          <Label className={rotulo}>&nbsp;</Label>
          <Select
            value={periodo.inicio}
            onValueChange={(v) => onChange(opcoes.find((o) => o.inicio === v) ?? periodo)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {opcoes.map((o) => (
                <SelectItem key={o.inicio} value={o.inicio}>
                  {rotuloPeriodo(o)}
                  {o.fim >= mesAtual ? " (em andamento)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </>
  );
}
