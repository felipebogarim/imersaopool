import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NewlineGruposClientes } from "@/components/newline/NewlineGruposClientes";
import { NewlineConsolidadores } from "@/components/newline/NewlineConsolidadores";
import { NewlineExecucoes, type Run } from "@/components/newline/NewlineExecucoes";
import { ImportarMetasNewline } from "@/components/newline/ImportarMetasNewline";
import { NewlineRepresentantes } from "@/components/newline/NewlineRepresentantes";
import {
  brl,
  db,
  dt,
  mensagemErro,
  mes,
  rpc,
  type Overview,
  type RepPoolFlux,
} from "@/components/newline/newline-admin";

export const Route = createFileRoute("/_authenticated/admin/integracao-newline")({
  component: IntegracaoNewlinePage,
});

function IntegracaoNewlinePage() {
  const [ov, setOv] = useState<Overview | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [reps, setReps] = useState<RepPoolFlux[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      setOv((await rpc("newline_admin_overview")) as Overview);
      const r = await db
        .from("newline_sync_runs")
        .select("*")
        .order("solicitado_em", { ascending: false })
        .limit(30);
      if (r.error) throw new Error(r.error.message);
      setRuns(r.data ?? []);
      const rp = await db.from("representatives").select("id, nome").order("nome");
      setReps(rp.data ?? []);
      setErro(null);
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setCarregando(false);
    }
  }, []);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  // enquanto houver execução pendente, acompanha a fila
  useEffect(() => {
    if (!ov?.execucao_pendente) return;
    const t = setInterval(() => void carregar(), 20000);
    return () => clearInterval(t);
  }, [ov?.execucao_pendente, carregar]);

  const lista = ov?.representantes_newline ?? [];
  const comerciais = lista.filter((r) => (r.tipo ?? "representante") === "representante");
  const pendentesRep = comerciais.filter((r) => !r.representative_id).length;
  const ult = ov?.ultima_execucao;

  return (
    <div>
      <PageHeader
        title="Integração Newline"
        subtitle="Faturamento oficial (VW_COMERCIAL_FATURAMENTO) e cadastro (VW_DIM_CLIENTES) para a Performance. A leitura do SQL Server é feita só pelo worker do VPS."
        actions={
          <Button variant="outline" disabled={carregando} onClick={() => void carregar()}>
            {carregando ? "Atualizando…" : "Atualizar"}
          </Button>
        }
      />
      <div className="px-4 sm:px-8 py-4 space-y-4">
        {erro && <p className="text-sm text-destructive">{erro}</p>}
        {carregando && !ov && !erro && (
          <p className="text-sm text-muted-foreground">Carregando a integração…</p>
        )}
        {ov && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
              <Kpi
                titulo="Última sincronização com sucesso"
                valor={dt(ov.ultima_sincronizacao_ok)}
                nota={
                  ult
                    ? `Última execução: ${ult.tipo} · ${ult.status} · ${dt(ult.finalizado_em ?? ult.iniciado_em)}`
                    : "Nenhuma execução ainda"
                }
                alerta={ult?.status === "erro" || ult?.status === "parcial"}
              />
              <Kpi
                titulo="Faturamento importado"
                valor={brl(ov.itens.valor)}
                nota={`${(ov.itens.notas ?? 0).toLocaleString("pt-BR")} notas · ${ov.itens.total.toLocaleString("pt-BR")} itens · ${ov.itens.ausentes} ausentes na origem`}
              />
              <Kpi
                titulo="Sem família (exceção)"
                valor={brl(ov.itens.valor_sem_familia)}
                nota={`Competências ${ov.itens.competencia_min ? mes(ov.itens.competencia_min) : "—"} a ${ov.itens.competencia_max ? mes(ov.itens.competencia_max) : "—"}`}
              />
              <Kpi
                titulo="Representantes comerciais"
                valor={`${comerciais.length - pendentesRep} vinculados · ${pendentesRep} pendentes`}
                nota={`${lista.length - comerciais.length} carteiras não comerciais · ${ov.clientes} clientes · ${ov.consolidadores ?? "—"} consolidadores`}
                alerta={pendentesRep > 0}
              />
            </div>
            <div className="flex flex-wrap gap-2 text-sm">
              <Badge variant={ov.config?.ativo ? "default" : "secondary"}>
                {ov.config?.ativo ? "Integração ativa" : "Integração em homologação"}
              </Badge>
              <Badge variant={ov.config?.sincronizacao_automatica ? "default" : "secondary"}>
                Sincronização automática{" "}
                {ov.config?.sincronizacao_automatica ? "ligada" : "desligada"}
              </Badge>
              <Badge variant="outline">
                Entrega futura: conta a NF de{" "}
                {ov.config?.regra_entrega_futura === "remessa" ? "remessa" : "faturamento"}
              </Badge>
              {ov.execucao_pendente && <Badge variant="outline">Execução na fila…</Badge>}
            </div>
          </>
        )}
        <Tabs defaultValue="execucoes">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="execucoes">Execuções</TabsTrigger>
            <TabsTrigger value="representantes">
              Representantes{pendentesRep ? ` (${pendentesRep})` : ""}
            </TabsTrigger>
            <TabsTrigger value="agrupamentos">Consolidadores</TabsTrigger>
            <TabsTrigger value="metas">Importar metas</TabsTrigger>
            <TabsTrigger value="grupos-clientes">Grupo de clientes</TabsTrigger>
          </TabsList>
          <TabsContent value="execucoes">
            <NewlineExecucoes runs={runs} pendente={!!ov?.execucao_pendente} onChange={carregar} />
          </TabsContent>
          <TabsContent value="representantes">
            <NewlineRepresentantes ov={ov} reps={reps} onChange={carregar} />
          </TabsContent>
          <TabsContent value="agrupamentos">
            <NewlineConsolidadores />
          </TabsContent>
          <TabsContent value="metas">
            <ImportarMetasNewline />
          </TabsContent>
          <TabsContent value="grupos-clientes">
            <NewlineGruposClientes />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function Kpi(p: { titulo: string; valor: string; nota?: string; alerta?: boolean }) {
  return (
    <div className={`border rounded-md p-3 ${p.alerta ? "border-destructive" : ""}`}>
      <div className="text-xs text-muted-foreground">{p.titulo}</div>
      <div className="font-semibold">{p.valor}</div>
      {p.nota && <div className="text-xs text-muted-foreground mt-0.5">{p.nota}</div>}
    </div>
  );
}
