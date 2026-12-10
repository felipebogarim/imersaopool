// Conclui a implantação Newline × Performance pelo canal do worker (endpoint assinado do app):
//   node --import tsx scripts/newline-sync/concluir-implantacao.ts [--simular]
// 1. Evidências dos códigos de representante sem vínculo (ERP dos clientes, carteira dos uploads
//    manuais ativos, clientes com o código, nome). Vincula só os inequívocos; nunca altera vínculo.
// 2. Para cada representante vinculado com upload manual ativo, gera a versão Newline INATIVA sobre
//    esse upload (mesmas metas e período) e compara com a planilha. Nenhuma fonte é trocada.
// 3. Grava o relatório em ~/.local/share/poolflux/conciliacao-newline/saida/implantacao/.
// Com --simular, só calcula e relata (não vincula nem gera versões).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NEWLINE_COMPANY_ID as C, assinarChamada } from "../../src/lib/newline-gateway";
import { agregadosPorMes, gerarUploadNewline, type Rpc } from "../../src/lib/newline-gerar";
import { competenciasEntre, normTexto } from "../../src/lib/newline-fat";

const SIMULAR = process.argv.includes("--simular");
const INICIO = "2025-08-01";
const FIM = "2026-12-01";
const SAIDA = path.join(
  os.homedir(),
  ".local/share/poolflux/conciliacao-newline/saida/implantacao",
);
// Versões Newline geradas depois da carga integral já contam como geradas (não duplica).
const CARGA_INTEGRAL = "2026-12-10T18:34:00Z";
// Versões geradas antes da escolha de modalidade pelos atingimentos da planilha usaram sempre o
// realizado acumulado; se a modalidade correta for outra, são regeneradas (a antiga fica no histórico).
const CORRECAO_MODALIDADE = "2026-12-10T20:40:00Z";

const cfgPath =
  process.env.NEWLINE_SYNC_CONFIG ?? path.join(os.homedir(), ".config/poolflux/newline-sync.json");
const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8")) as {
  gateway_url: string;
  gateway_secret_file: string;
};
const segredo = fs
  .readFileSync(cfg.gateway_secret_file.replace(/^~(?=\/)/, os.homedir()), "utf8")
  .trim();

const rpc: Rpc = async (fn, args) => {
  const corpo = JSON.stringify({ fn, args });
  for (let t = 0; ; t++) {
    const ts = String(Date.now());
    try {
      const r = await fetch(cfg.gateway_url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-newline-timestamp": ts,
          "x-newline-signature": assinarChamada(segredo, ts, corpo),
        },
        body: corpo,
        signal: AbortSignal.timeout(120_000),
      });
      const txt = await r.text();
      if ((r.status >= 500 || r.status === 429) && t < 3) throw new Error(`HTTP ${r.status}`);
      if (!r.ok)
        throw Object.assign(new Error(`${fn}: HTTP ${r.status} ${txt.slice(0, 300)}`), {
          final: true,
        });
      return (JSON.parse(txt) as { data: unknown }).data;
    } catch (e) {
      if ((e as { final?: boolean }).final || t >= 3) throw e;
      await new Promise((ok) => setTimeout(ok, 2000 * 2 ** t));
    }
  }
};
const log = (evento: string, dados: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ t: new Date().toISOString(), evento, ...dados }));

type Rep = { id: string; nome: string | null; representacao: string | null };
type Upload = {
  id: string;
  representative_id: string;
  origem: string | null;
  periodo_label: string;
  periodo_inicio: string | null;
  periodo_fim: string | null;
  substituida_em: string | null;
  created_at: string;
};

const PALAVRAS_GENERICAS = new Set(
  "REPRESENTACOES REPRESENTACAO REPRESENTACOES COMERCIAIS COMERCIAL COMERCIO LTDA ME EPP EIRELI DE DA DO DOS DAS E & S A SA PROMOCAO VENDAS CONSULTORIA NEGOCIOS".split(
    " ",
  ),
);
const palavras = (s: unknown) =>
  new Set(
    normTexto(s)
      .split(" ")
      .filter((w) => w.length >= 2 && !PALAVRAS_GENERICAS.has(w)),
  );

async function main() {
  fs.mkdirSync(SAIDA, { recursive: true, mode: 0o700 });
  const reps = (await rpc("newline_q_representantes", { _company: C })) as Rep[];
  const { codigos, vinculos } = (await rpc("newline_q_vinculos", { _company: C })) as {
    codigos: { cod_representante: number; nome: string; tipo: string }[];
    vinculos: {
      cod_representante: number;
      representative_id: string;
      ativo: boolean;
      criterio: string;
    }[];
  };
  const { uploads, fontes } = (await rpc("newline_q_uploads", { _company: C })) as {
    uploads: Upload[];
    fontes: { representative_id: string; fonte: string; upload_manual_id: string | null }[];
  };
  const clientesPF = (await rpc("newline_q_clientes_pf", { _company: C })) as {
    representative_id: string | null;
    codigo_erp: string | null;
    cod_representante: string | null;
  }[];
  const clientesNL = (await rpc("newline_svc_clientes", { _company: C })) as {
    codigo: number;
    razao: string | null;
    fantasia: string | null;
  }[];
  const repPorId = new Map(reps.map((r) => [r.id, r]));
  const nomeRep = (id: string) => repPorId.get(id)?.nome ?? id;
  log("dados", { reps: reps.length, uploads: uploads.length, clientes_pf: clientesPF.length });

  const manualAtivo = new Map<string, Upload>();
  for (const u of uploads) {
    if (u.substituida_em || (u.origem ?? "manual") === "newline") continue;
    const a = manualAtivo.get(u.representative_id);
    if (
      !a ||
      (u.periodo_fim ?? "") > (a.periodo_fim ?? "") ||
      ((u.periodo_fim ?? "") === (a.periodo_fim ?? "") && u.created_at > a.created_at)
    )
      manualAtivo.set(u.representative_id, u);
  }
  for (const f of fontes) {
    const u = uploads.find((x) => x.id === f.upload_manual_id && !x.substituida_em);
    if (u) manualAtivo.set(f.representative_id, u);
  }

  // ---------- 1. vínculos ----------
  const ativos = vinculos.filter((v) => v.ativo);
  const vinculado = new Set(ativos.map((v) => v.representative_id));
  const comVinculo = new Set(vinculos.map((v) => v.cod_representante));
  const pendentes = codigos.filter(
    (k) => k.tipo === "representante" && !comVinculo.has(k.cod_representante),
  );
  const nlNome = new Map(clientesNL.map((c) => [c.codigo, c]));
  const pfPorErp = new Map<string, string[]>();
  for (const c of clientesPF) {
    const erp = String(c.codigo_erp ?? "")
      .replace(/\D/g, "")
      .replace(/^0+/, "");
    if (!erp || !c.representative_id) continue;
    pfPorErp.set(erp, [...(pfPorErp.get(erp) ?? []), c.representative_id]);
  }
  const carteira = new Map<string, Set<string>>(); // rep -> nomes normalizados das linhas do upload manual ativo
  for (const [rid, u] of manualAtivo) {
    const b = (await rpc("newline_svc_base_upload", { _upload_id: u.id })) as {
      rows?: { razao_social: string }[];
    } | null;
    carteira.set(
      rid,
      new Set((b?.rows ?? []).map((r) => normTexto(r.razao_social)).filter(Boolean)),
    );
  }

  const quadro: Record<string, unknown>[] = [];
  for (const k of pendentes) {
    const ag = await agregadosPorMes(
      rpc,
      C,
      k.cod_representante,
      competenciasEntre(INICIO, FIM),
      "faturamento",
    );
    const porCliente = new Map<number, number>();
    for (const a of ag)
      if (a.cod_cliente != null)
        porCliente.set(
          Number(a.cod_cliente),
          (porCliente.get(Number(a.cod_cliente)) ?? 0) + Number(a.valor),
        );
    const total = [...porCliente.values()].reduce((s, v) => s + v, 0);
    const ev = new Map<
      string,
      { erp: number; carteira: number; clientes: number; nome: boolean }
    >();
    const e = (rid: string) => {
      if (!ev.has(rid)) ev.set(rid, { erp: 0, carteira: 0, clientes: 0, nome: false });
      return ev.get(rid)!;
    };
    for (const [cod, v] of porCliente) {
      const donos = [...new Set(pfPorErp.get(String(cod)) ?? [])];
      for (const rid of donos) e(rid).erp += v / donos.length;
      const nl = nlNome.get(cod);
      const nomes = new Set([normTexto(nl?.razao), normTexto(nl?.fantasia)].filter(Boolean));
      for (const [rid, linhas] of carteira)
        if ([...nomes].some((n) => linhas.has(n))) e(rid).carteira++;
    }
    for (const c of clientesPF)
      if (
        c.representative_id &&
        String(c.cod_representante ?? "").trim() === String(k.cod_representante)
      )
        e(c.representative_id).clientes++;
    const pk = palavras(k.nome);
    for (const r of reps) {
      const pr = new Set([...palavras(r.nome), ...palavras(r.representacao)]);
      if (pk.size && [...pk].every((w) => pr.has(w))) e(r.id).nome = true;
    }
    const cands = [...ev.entries()]
      .map(([rid, x]) => ({
        rid,
        nome: nomeRep(rid),
        pct_erp: total ? Math.round((x.erp / total) * 1000) / 10 : 0,
        carteira: x.carteira,
        clientes: x.clientes,
        nome_parecido: x.nome,
        ja_vinculado: vinculado.has(rid),
      }))
      .filter((c) => c.pct_erp >= 5 || c.carteira >= 1 || c.clientes >= 1 || c.nome_parecido)
      .sort((a, b) => b.pct_erp - a.pct_erp || b.carteira - a.carteira || b.clientes - a.clientes);
    const livres = cands.filter((c) => !c.ja_vinculado);
    const [a, b] = livres;
    const evid = (c?: (typeof cands)[number]) =>
      c
        ? [c.pct_erp >= 50, c.carteira >= 3, c.nome_parecido, c.clientes >= 3].filter(Boolean)
            .length
        : 0;
    let confianca: "alta" | "media" | "baixa" | "sem_candidato" = "sem_candidato";
    if (a) {
      const segundoFraco =
        !b || (b.pct_erp <= 20 && b.carteira < Math.max(3, a.carteira / 3) && !b.nome_parecido);
      confianca = evid(a) >= 2 && segundoFraco ? "alta" : evid(a) >= 1 ? "media" : "baixa";
    }
    let resultado = "mantido para decisão administrativa";
    if (confianca === "alta") {
      if (SIMULAR) resultado = "seria vinculado (simulação)";
      else {
        await rpc("newline_q_vincular", {
          _company: C,
          _cod_representante: k.cod_representante,
          _representative_id: a.rid,
          _criterio: a.pct_erp >= 50 ? "evidencia_erp" : "evidencia_carteira",
        });
        vinculado.add(a.rid);
        ativos.push({
          cod_representante: k.cod_representante,
          representative_id: a.rid,
          ativo: true,
          criterio: "evidencia",
        });
        resultado = "vinculado";
      }
    }
    quadro.push({
      cod: k.cod_representante,
      nome_newline: k.nome,
      faturamento: Math.round(total * 100) / 100,
      confianca,
      resultado,
      escolhido: confianca === "alta" ? a.nome : null,
      candidatos: cands.slice(0, 5),
    });
    log("vinculo", { cod: k.cod_representante, confianca, resultado, candidatos: cands.length });
  }

  // ---------- 2. versões Newline inativas e conciliação ----------
  const conciliacao: Record<string, unknown>[] = [];
  for (const v of ativos.sort((x, y) => x.cod_representante - y.cod_representante)) {
    const base = manualAtivo.get(v.representative_id);
    const linha: Record<string, unknown> = {
      cod: v.cod_representante,
      representante: nomeRep(v.representative_id),
      representative_id: v.representative_id,
    };
    if (!base) {
      conciliacao.push({ ...linha, situacao: "sem upload manual ativo" });
      continue;
    }
    Object.assign(linha, {
      upload_manual: base.id,
      periodo: base.periodo_label,
      inicio: base.periodo_inicio,
      fim: base.periodo_fim,
    });
    if (!base.periodo_inicio || !base.periodo_fim) {
      conciliacao.push({ ...linha, situacao: "upload manual sem período definido" });
      continue;
    }
    // a mais recente gerada depois da carga integral
    const jaGerada = uploads
      .filter(
        (u) =>
          u.representative_id === v.representative_id &&
          u.origem === "newline" &&
          u.created_at >= CARGA_INTEGRAL,
      )
      .sort((x, y) => (x.created_at < y.created_at ? 1 : -1))[0];
    if (SIMULAR) {
      conciliacao.push({
        ...linha,
        situacao: jaGerada ? "versão já gerada" : "seria gerada (simulação)",
      });
      continue;
    }
    try {
      let r = await gerarUploadNewline(rpc, {
        companyId: C,
        representativeId: v.representative_id,
        codRepresentante: v.cod_representante,
        baseUploadId: base.id,
        ativar: false,
        // versão inativa já gerada depois da carga: só recalcula a conciliação (não duplica)
        somenteComparar: !!jaGerada,
      });
      const fonteNewline = fontes.some(
        (f) => f.representative_id === v.representative_id && f.fonte === "newline",
      );
      if (jaGerada && jaGerada.created_at < CORRECAO_MODALIDADE && r.modalidade !== "realizado") {
        // versão antiga na modalidade errada: regenera; quem já usa a Newline recebe a corrigida pelo
        // mecanismo de substituição da versão ativa (histórico preservado)
        const nova = await gerarUploadNewline(rpc, {
          companyId: C,
          representativeId: v.representative_id,
          codRepresentante: v.cod_representante,
          baseUploadId: base.id,
          ativar: fonteNewline,
        });
        r = nova;
        linha.regenerada = {
          substituiu: nova.substituiu,
          ativa: nova.ativo,
          anterior: jaGerada.id,
        };
        log("regenerada", { cod: v.cod_representante, ativa: nova.ativo });
      }
      const cmp = r.comparacao;
      const pctOk = cmp.total ? cmp.dentro_1pct / cmp.total : 0;
      const dif = cmp.dif_pct;
      // Valor dos clientes em grupos ainda sem decisão: fica fora da versão Newline até a decisão.
      const pend = r.diagnostico.total_newline
        ? r.diagnostico.total_codigos_pendentes / r.diagnostico.total_newline
        : 0;
      // Planilha com valores: diferença total (≤1% apto, ≤3% ressalvas). Planilha só com farol:
      // concordância de faixa célula a célula (≥90% apto, ≥80% ressalvas); não há valor a comparar.
      const farol = cmp.tipo === "farol";
      const confere = cmp.total >= 5 && (farol ? pctOk >= 0.8 : dif !== null && Math.abs(dif) <= 3);
      const pleno = farol ? pctOk >= 0.9 : dif !== null && Math.abs(dif) <= 1 && pctOk >= 0.9;
      const situacao = !confere
        ? "não apto"
        : pend > 0.02
          ? "depende de agrupamentos"
          : pleno
            ? "apto"
            : "apto com ressalvas";
      conciliacao.push({
        ...linha,
        situacao,
        pct_valor_em_grupos_pendentes: Math.round(pend * 1000) / 10,
        upload_newline_inativo: r.upload_id ?? jaGerada?.id ?? null,
        tipo_comparacao: cmp.tipo,
        modalidade: r.modalidade,
        criterio_modalidade: cmp.criterio_modalidade,
        celulas: cmp.total,
        celulas_dentro_1pct: cmp.dentro_1pct,
        valor_grupos_pendentes: r.diagnostico.total_codigos_pendentes,
        total_planilha: cmp.total_planilha,
        total_newline: cmp.total_newline,
        dif_pct: dif,
        diagnostico: r.diagnostico,
      });
      log("versao", {
        cod: v.cod_representante,
        situacao,
        dif_pct: dif,
        celulas: cmp.total,
        dentro_1pct: cmp.dentro_1pct,
        pct_grupos_pendentes: Math.round(pend * 1000) / 10,
      });
    } catch (e) {
      conciliacao.push({
        ...linha,
        situacao: "erro na geração",
        erro: (e as Error).message.slice(0, 300),
      });
      log("versao_erro", { cod: v.cod_representante, erro: (e as Error).message.slice(0, 200) });
    }
  }

  const arq = path.join(
    SAIDA,
    `conclusao-${SIMULAR ? "simulacao-" : ""}${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "")}.json`,
  );
  fs.writeFileSync(arq, JSON.stringify({ vinculos: quadro, conciliacao }, null, 1), {
    mode: 0o600,
  });
  log("fim", {
    relatorio: arq,
    vinculados_agora: quadro.filter((q) => q.resultado === "vinculado").length,
    versoes: conciliacao.filter((c) => c.upload_newline_inativo).length,
  });
}

main().catch((e) => {
  log("falha", { erro: (e as Error).message });
  process.exit(1);
});
