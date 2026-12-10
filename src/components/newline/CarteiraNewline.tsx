// Faturamento integral da carteira de um representante na Newline, separado em vinculado às linhas
// da Performance, pendente de agrupamento e sem linha, para nunca mostrar parcial como integral.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NEWLINE_FAMILIAS } from "@/lib/newline-fat";
import { mensagemErro } from "./newline-admin";

type Carteira = {
  vinculado: boolean;
  total?: number;
  por_situacao?: Record<string, number>;
  sem_familia?: number;
  clientes?: number;
  mensal?: Record<string, Record<string, number>>;
  sem_familia_portfolio?: Record<string, number>;
};

const rpc = supabase.rpc as unknown as (
  fn: string,
  a: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message: string } | null }>;
const brl = (v: number | undefined) =>
  (v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function CarteiraNewline(props: {
  representativeId: string;
  inicio: string;
  fim: string;
  uploadId?: string;
  /** Mostra só esta família na tabela mensal (os totais continuam sendo da carteira inteira). */
  familia?: string;
}) {
  const { representativeId, inicio, fim, uploadId, familia } = props;
  const [c, setC] = useState<Carteira | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    setC(null);
    setErro(null);
    rpc
      .call(supabase, "get_newline_carteira", {
        _representative_id: representativeId,
        _inicio: inicio,
        _fim: fim,
        _upload_id: uploadId ?? null,
      })
      .then(({ data, error }) => (error ? setErro(error.message) : setC(data as Carteira)));
  }, [representativeId, inicio, fim, uploadId]);

  if (erro) return <p className="text-sm text-destructive">{mensagemErro(new Error(erro))}</p>;
  if (!c) return <p className="text-sm text-muted-foreground">Carregando a carteira…</p>;
  if (!c.vinculado)
    return (
      <p className="text-sm text-muted-foreground">
        Representante sem código Newline vinculado (Admin → Integração Newline → Representantes).
      </p>
    );
  const s = c.por_situacao ?? {};
  const total = c.total ?? 0;
  const parte = (v: number | undefined) =>
    total ? `${(((v ?? 0) / total) * 100).toFixed(1)}%` : "—";
  const meses = Object.keys(c.mensal ?? {}).sort();
  const porFamilia: Record<string, number> = {};
  for (const m of meses)
    for (const [f, v] of Object.entries(c.mensal![m])) porFamilia[f] = (porFamilia[f] ?? 0) + v;
  const nMeses =
    (Number(fim.slice(0, 4)) - Number(inicio.slice(0, 4))) * 12 +
    Number(fim.slice(5, 7)) -
    Number(inicio.slice(5, 7)) +
    1;
  const familias = [...NEWLINE_FAMILIAS, "SEM FAMÍLIA"].filter(
    (f) => porFamilia[f] && (!familia || f === familia),
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          Faturamento total da carteira na Newline ({inicio.slice(0, 7)} → {fim.slice(0, 7)})
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <Bloco titulo="Total faturado" valor={brl(total)} nota={`${c.clientes} clientes`} />
          <Bloco
            titulo="Vinculado à Performance"
            valor={brl(s.vinculado)}
            nota={parte(s.vinculado)}
          />
          <Bloco
            titulo="Pendente de agrupamento"
            valor={brl(s.pendente_agrupamento)}
            nota={parte(s.pendente_agrupamento)}
          />
          <Bloco titulo="Clientes sem linha" valor={brl(s.sem_linha)} nota={parte(s.sem_linha)} />
          <Bloco
            titulo="Sem família (exceção)"
            valor={brl(c.sem_familia)}
            nota={Object.entries(c.sem_familia_portfolio ?? {})
              .map(([p, v]) => `${p}: ${brl(v)}`)
              .join(" · ")}
          />
        </div>
        {(s.pendente_agrupamento ?? 0) + (s.sem_linha ?? 0) > 0 && (
          <p className="text-muted-foreground">
            O realizado das linhas da Performance cobre só o valor vinculado. O restante continua
            gravado e entra quando o agrupamento ou o vínculo do cliente for decidido.
          </p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-muted-foreground">
                <th className="text-left py-1">Família</th>
                {meses.map((m) => (
                  <th key={m} className="text-right">
                    {m}
                  </th>
                ))}
                <th className="text-right">Acumulado</th>
                <th className="text-right">Média mensal</th>
              </tr>
            </thead>
            <tbody>
              {familias.map((f) => (
                <tr key={f} className="border-t">
                  <td className="py-1">{f}</td>
                  {meses.map((m) => (
                    <td key={m} className="text-right">
                      {brl(c.mensal![m][f])}
                    </td>
                  ))}
                  <td className="text-right font-medium">{brl(porFamilia[f])}</td>
                  <td className="text-right">{brl(porFamilia[f] / Math.max(nMeses, 1))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

function Bloco({ titulo, valor, nota }: { titulo: string; valor: string; nota?: string }) {
  return (
    <div className="border rounded-md p-3">
      <div className="text-xs text-muted-foreground">{titulo}</div>
      <div className="font-semibold">{valor}</div>
      {nota && (
        <div className="text-xs text-muted-foreground truncate" title={nota}>
          {nota}
        </div>
      )}
    </div>
  );
}
