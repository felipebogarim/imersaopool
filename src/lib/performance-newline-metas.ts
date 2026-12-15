// Um cliente na Performance Newline por período, para as telas que mostram um cliente só (Metas e
// Visão Imersão 2). Lógica pura sobre o resultado do motor por período (performance-newline-periodo):
// nenhum cálculo novo, só a localização da linha do cliente e a conversão para o formato que essas
// telas já consomem.
import { somaNewline } from "./newline-valores";
import {
  competenciasDoPeriodo,
  mesISO,
  somarMeses,
  type CelulaPeriodo,
  type LinhaPeriodo,
  type Periodo,
  type ResultadoPeriodo,
} from "./performance-newline-periodo";

export interface AlvoCliente {
  /** Código ERP do cadastro comercial (clients.codigo_erp), que é o código de cliente Newline. */
  codigoErp?: string | number | null;
  razaoSocial?: string | null;
  nomeFantasia?: string | null;
  /**
   * Códigos de cliente Newline já resolvidos (a composição do agrupamento confirmado da linha):
   * levam à mesma linha mesmo quando outra tem a mesma razão social.
   */
  codigos?: readonly number[] | null;
}

/** O mínimo que identifica uma linha: a razão social e os códigos Newline do vínculo. */
export interface LinhaIdentificavel {
  razao_social: string;
  cod_clientes?: readonly number[] | null;
}

export type CriterioCasamento = "codigo" | "razao_social" | "nome";

const normalizar = (s: string | null | undefined) =>
  String(s ?? "")
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\w\s]/g, " ")
    .replace(/\b(LTDA|ME|EPP|EIRELI|SA|S A|SOCIEDADE ANONIMA)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const codigoNumerico = (c: AlvoCliente["codigoErp"]) => {
  const n = Number(String(c ?? "").trim());
  return Number.isInteger(n) && n > 0 ? n : null;
};

/**
 * Linha do cliente no resultado do período. Pelos códigos Newline primeiro (o vínculo comercial: num
 * agrupamento confirmado, qualquer código do grupo leva à linha do consolidador); depois pela razão
 * social exata (a mesma chave das metas, upper(btrim)); por fim pelo nome normalizado. Só aceita
 * um resultado único: homônimos sem código que os distinga ficam ambíguos (`homonimas`), nunca uma
 * escolha pela posição da linha.
 */
export function casarCliente<T extends LinhaIdentificavel>(
  linhas: readonly T[],
  alvo: AlvoCliente,
): { linha: T; criterio: CriterioCasamento } | { linha: null; homonimas: number } | null {
  const cods = new Set<number>(
    [codigoNumerico(alvo.codigoErp), ...(alvo.codigos ?? [])].filter(
      (c): c is number => c !== null && Number.isInteger(c) && c > 0,
    ),
  );
  if (cods.size) {
    const porCodigo = linhas.filter((l) => (l.cod_clientes ?? []).some((c) => cods.has(c)));
    if (porCodigo.length === 1) return { linha: porCodigo[0], criterio: "codigo" };
  }
  const chave = String(alvo.razaoSocial ?? "")
    .trim()
    .toUpperCase();
  if (chave) {
    const exatas = linhas.filter((l) => l.razao_social.trim().toUpperCase() === chave);
    if (exatas.length === 1) return { linha: exatas[0], criterio: "razao_social" };
    if (exatas.length > 1) return { linha: null, homonimas: exatas.length };
  }
  const nomes = [alvo.razaoSocial, alvo.nomeFantasia].map(normalizar).filter((n) => n.length >= 3);
  if (nomes.length) {
    const porNome = linhas.filter((l) => nomes.includes(normalizar(l.razao_social)));
    if (porNome.length === 1) return { linha: porNome[0], criterio: "nome" };
    if (porNome.length > 1) return { linha: null, homonimas: porNome.length };
  }
  return null;
}

export function linhaDoCliente<T extends LinhaIdentificavel>(
  linhas: readonly T[],
  alvo: AlvoCliente,
): { linha: T; criterio: CriterioCasamento } | null {
  const r = casarCliente(linhas, alvo);
  return r && r.linha ? (r as { linha: T; criterio: CriterioCasamento }) : null;
}

export type SituacaoCliente =
  | { tipo: "ok" }
  | { tipo: "pendente"; texto: string }
  | { tipo: "sem_meta"; texto: string }
  | { tipo: "sem_faturamento"; texto: string }
  | { tipo: "fora_da_carteira"; texto: string }
  | { tipo: "ambiguo"; texto: string };

/**
 * Por que o cliente tem (ou não) atingimento no período. Separa vínculo pendente, ausência legítima
 * de meta e ausência de faturamento; a falha de consulta é tratada por quem chama (exceção).
 */
export function situacaoDoCliente(
  linha: LinhaPeriodo | null,
  rotuloPeriodo: string,
  homonimas = 0,
): SituacaoCliente {
  if (!linha && homonimas > 1)
    return {
      tipo: "ambiguo",
      texto: `Identificação ambígua: ${homonimas} linhas com esta razão social na Performance Newline (${rotuloPeriodo}) e nenhum código de cliente que as distinga`,
    };
  if (!linha)
    return {
      tipo: "fora_da_carteira",
      texto: `Cliente sem linha na Performance Newline (${rotuloPeriodo})`,
    };
  if (linha.pendente)
    return { tipo: "pendente", texto: `Vínculo Newline pendente: ${linha.motivo_vinculo}` };
  if (linha.total.meta === null)
    return {
      tipo: "sem_meta",
      texto:
        (linha.total.realizado > 0
          ? `Sem meta válida em todos os meses de ${rotuloPeriodo}`
          : `Sem meta e sem faturamento em ${rotuloPeriodo}`) +
        " (o atingimento do período exige meta oficial do gestor em cada mês; consulte os meses com meta)",
    };
  if (linha.total.realizado <= 0)
    return { tipo: "sem_faturamento", texto: `Sem faturamento em ${rotuloPeriodo}` };
  return { tipo: "ok" };
}

/**
 * Gauge da página de Metas: a mesma meta e o mesmo realizado do período da Performance (Σ do
 * período ÷ nº de meses, só o realizado das famílias com meta válida), com o atingimento do motor.
 * Valores null quando sigilosos (o atingimento continua). null: pendente ou sem meta no período.
 */
export interface MetaDoPeriodo {
  rotulo: string;
  meses: number;
  metaMensal: number | null;
  realizadoMensal: number | null;
  atingimento: number;
}

export function metaDoPeriodo(
  res: Pick<ResultadoPeriodo, "competencias"> & { sigiloso?: boolean },
  linha: LinhaPeriodo | null,
  rotulo: string,
): MetaDoPeriodo | null {
  if (!linha || linha.pendente || linha.total.atingimento === null) return null;
  const n = res.competencias.length;
  if (n === 0 || linha.total.meta === null) return null;
  const valor = (v: number) => (res.sigiloso ? null : Math.round((v / n) * 100) / 100);
  return {
    rotulo,
    meses: n,
    metaMensal: valor(linha.total.meta),
    realizadoMensal: valor(linha.total.realizado_com_meta),
    atingimento: linha.total.atingimento,
  };
}

/** Base no formato de performance_goal_state.base (o que Metas já consome). */
export interface BaseMetasNewline {
  /** R$/mês: realizado do período ÷ nº de meses (sem valores quando sigiloso). */
  media: Record<string, number>;
  realizado: Record<string, number>;
  /** Atingimento do período (ratio), só com meta válida em todos os meses. */
  familia_pct: Record<string, number>;
  /** Meta mensal média do período (sem valores quando sigiloso). */
  metas: Record<string, number>;
}

/**
 * Converte a linha do período na base de Metas. O faturamento oficial é completo: família sem venda
 * no período é zero de verdade (não "sem dado"). Linha pendente não tem faturamento atribuído, então
 * não gera base (null), em vez de aparecer como zero.
 */
export function baseMetasDaLinha(
  res: Pick<ResultadoPeriodo, "competencias" | "familias"> & { sigiloso?: boolean },
  linha: LinhaPeriodo,
): BaseMetasNewline | null {
  if (linha.pendente) return null;
  const n = res.competencias.length;
  const out: BaseMetasNewline = { media: {}, realizado: {}, familia_pct: {}, metas: {} };
  for (const f of res.familias) {
    const c: CelulaPeriodo | undefined = linha.familias[f];
    if (!c) continue;
    if (c.atingimento !== null) out.familia_pct[f] = c.atingimento;
    if (res.sigiloso || n === 0) continue;
    out.realizado[f] = c.realizado;
    out.media[f] = c.realizado / n;
    if (c.meta !== null) out.metas[f] = c.meta / n;
  }
  return out;
}

/**
 * Meses escolhidos (YYYY-MM-01) → períodos contíguos do motor, sem meses futuros (sem faturamento
 * ainda). Meses salteados viram períodos separados, nunca um intervalo com meses a mais.
 */
export function periodosDosMeses(meses: readonly string[], mesAtual: string): Periodo[] {
  const ms = [...new Set(meses.map(mesISO))].filter((m) => m <= mesISO(mesAtual)).sort();
  const out: Periodo[] = [];
  for (const m of ms) {
    const ult = out[out.length - 1];
    if (ult && somarMeses(ult.fim, 1) === m && competenciasDoPeriodo(ult.inicio, m).length <= 12)
      ult.fim = m;
    else out.push({ tipo: "personalizado", inicio: m, fim: m });
  }
  return out;
}

type ResultadoComSigilo = Pick<ResultadoPeriodo, "competencias" | "familias" | "linhas"> & {
  sigiloso?: boolean;
};

/**
 * Base de Metas de um cliente em vários períodos do motor (meses escolhidos no BI Metas). `media` é
 * Σrealizado ÷ nº de competências efetivas. O total exato também é devolvido separadamente. Atingimento por família só com um período único (senão o BI
 * Metas calcula sobre as metas do ciclo). null: cliente fora da carteira, pendente ou sigilo.
 */
export function baseMetasDosPeriodos(
  resultados: readonly ResultadoComSigilo[],
  alvo: AlvoCliente,
  nMesesEscolhidos: number,
): BaseMetasNewline | null {
  if (!resultados.length || nMesesEscolhidos <= 0) return null;
  if (resultados.some((r) => r.sigiloso)) return null;
  const linhas = resultados.map((r) => linhaDoCliente(r.linhas, alvo)?.linha ?? null);
  if (linhas.some((l) => !l || l.pendente)) return null;
  const familias = [...new Set(resultados.flatMap((r) => r.familias))];
  const realizado = Object.fromEntries(
    familias.map((f) => [
      f,
      somaNewline(linhas.map((linha) => linha!.familias[f]?.realizado ?? 0)),
    ]),
  );
  const meses = resultados.flatMap((r) => r.competencias);
  const competencias = new Set(meses);
  if (competencias.size === 0 || competencias.size !== meses.length) return null;
  const media = Object.fromEntries(
    Object.entries(realizado).map(([f, v]) => [f, v / competencias.size]),
  );
  const base = resultados.length === 1 ? baseMetasDaLinha(resultados[0], linhas[0]!) : null;
  return { media, realizado, familia_pct: base?.familia_pct ?? {}, metas: base?.metas ?? {} };
}

/**
 * Portal do representante (Newline): atingimento por família da linha do cliente no período
 * escolhido, só como razão (o resultado que o representante recebe já vem sem valores em R$).
 * Linha pendente ou ausente: nenhum atingimento (o portal mostra a situação, não a planilha).
 */
export function atingimentoNewlineParaPortal(
  linha: Pick<LinhaPeriodo, "pendente" | "familias"> | null,
): Record<string, { ratio: number; fonte: "realizado" }> {
  const out: Record<string, { ratio: number; fonte: "realizado" }> = {};
  if (!linha || linha.pendente) return out;
  for (const [f, c] of Object.entries(linha.familias))
    if (c.atingimento !== null) out[f] = { ratio: c.atingimento, fonte: "realizado" };
  return out;
}

/**
 * BI do portal (Newline): troca o atingimento de cada fato (cliente × família) pelo do motor no
 * período escolhido, localizando a linha pela razão social (homônimos ficam sem atingimento, nunca
 * pela posição). Metas oficiais não mudam; nenhum valor em R$ do faturamento entra.
 */
export function aplicarNewlineNosFatosDoPortal<
  F extends { cliente: string; familia: string; atingimento: number | null; fonte: unknown },
>(facts: readonly F[], linhas: readonly LinhaPeriodo[]): F[] {
  const cache = new Map<string, Record<string, { ratio: number; fonte: "realizado" }>>();
  return facts.map((f) => {
    let at = cache.get(f.cliente);
    if (!at) {
      const r = casarCliente(linhas, { razaoSocial: f.cliente });
      at = atingimentoNewlineParaPortal(r && r.linha ? r.linha : null);
      cache.set(f.cliente, at);
    }
    const a = at[f.familia];
    return { ...f, atingimento: a ? a.ratio : null, fonte: a ? "realizado" : null };
  });
}
