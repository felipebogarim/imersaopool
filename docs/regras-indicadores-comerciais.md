# Regras definitivas dos indicadores comerciais

Vale para Metas (lista, BI Metas, Metas por Rep e página do cliente), Performance, Visão Imersão 2,
Relatório Executivo e portal do representante. O mesmo cliente, família e período produzem os mesmos
números oficiais em qualquer tela; gráficos podem mudar a apresentação, nunca o cálculo.

## 1. Categoria oficial

Fonte única: `src/lib/categoria-oficial-fonte.ts`. Precedência:

1. histórico formal de decisões (`client_category_decisions`, quando implantado);
2. cadastro do ERP Newline do **consolidador** do cliente (`VW_DIM_CLIENTES.CATEGORIA_CLIENTE`);
3. cadastro do cliente no PoolFlux (`clients.categoria`).

- Planilha de metas, relatório, média, projeção e atingimento **nunca** definem a categoria. Quando
  divergem, aparecem só como divergência (`divergencias`), sem alterar nada.
- Na Performance Newline, a linha com vínculo confiável usa a categoria oficial; a da planilha fica
  em `categoria_planilha`. Sem vínculo confiável a linha mantém a da planilha, marcada
  `categoria_fonte: "planilha"` (não oficial).
- Representantes Excel (sem vínculo por código) seguem com a categoria da planilha importada:
  exceção documentada, não oficial.
- ROVA ILUMINAÇÃO LTDA (consolidador 5026, lojas 5026/6003/4832/6001) é **Black** no ERP. Cadastro ou
  planilha em Gold não a rebaixam. Nenhuma categoria foi gravada no banco por esta mudança.

## 2. Calendário

- **Categoria:** avaliação **anual**, competências de janeiro a dezembro, vigente a partir de 1º de
  janeiro seguinte; promove, mantém ou rebaixa. Não existe revisão semestral de categoria.
- O ciclo de **metas** pode ser semestral (1º sem. jan–jun, 2º sem. jul–dez); isso não muda a
  avaliação de categoria.
- **Metas** são mensais, com vigência (`vigente_desde`), histórico, aprovação e renovação. No período,
  a meta é a soma das metas mensais oficiais de cada competência.
- **Período de análise:** mês, trimestre, semestre, ano ou intervalo (até 12 meses), escolhido pelo
  mesmo componente da Performance (`PeriodoNewlineFiltro`), compartilhado por sessão e URL:
  - por representante (`usePeriodoNewline`): Performance, BI, Visão Imersão 2, Relatório Executivo,
    portal;
  - da carteira (`PeriodoCarteiraNewline`): Metas por cliente, BI Metas e Metas por Rep. Escolher
    aplica o período a cada representante da tela, então o recorte segue na navegação.
  - Competências futuras não entram (só competências com faturamento disponível).

## 3. Cálculo

Fonte compartilhada: `src/lib/indicadores-comerciais.ts` (motor por período em
`performance-newline-periodo.ts`).

| Indicador | Regra |
| --- | --- |
| Faturamento realizado | Faturamento oficial conciliado (Newline, `VALOR_MERCADORIA` por item de NF) das competências do período, por vínculo confirmado (código ERP/consolidador, nunca por nome). Grupo = **código consolidador** do ERP (ver 3.1). |
| Meta oficial | Σ metas mensais oficiais das competências; cliente/família sem meta em algum mês do período fica sem meta. Em cada mês e família vale a hierarquia da seção 3.2 (gestor > IA registrada > mínimo em massa > padrão salvo). |
| Atingimento | Σ realizado com meta ÷ Σ meta. Nunca média de percentuais. Sem meta: sem atingimento. |
| Farol | Faixas únicas de `performance-farol.ts` (`statusFromRatio`): ≤0 sem compra; <50% abaixo; <70% pode melhorar; <90% próximo; ≤100% ótimo; >100% excelente. |
| Ponderação | Totais por cliente, família, representante ou empresa são somas das mesmas células (Σ/Σ). |

### 3.1 Agrupamento de clientes (consolidador do ERP)

- O grupo é o `CONSOLIDADOR` de `VW_DIM_CLIENTES`. O cliente vinculado a qualquer cadastro do
  consolidador soma automaticamente todos os cadastros dele; não há decisão manual de somar ou
  separar. Decisões antigas de agrupamento (`individual_confirmado`, `pendente`) ficam sem efeito
  no cálculo.
- O vínculo da linha da carteira continua sendo pelo código: cadastro PoolFlux (`codigo_erp`),
  vínculo confirmado em `newline_client_links.client_id` ou nome exato do próprio consolidador.
  Nunca por similaridade. Se um nome cair em dois consolidadores, a linha fica ambígua.
- Um consolidador entra em uma única linha por representante. Se várias linhas caem no mesmo
  consolidador, fica a que tem o nome do consolidador; sem ela, todas ficam em conflito.
- Cadastro marcado como `ambigua` reserva o consolidador inteiro (sem soma parcial).
- **Vendas corporativas:** cadastros com grupo ou categoria `Corporativo` no ERP. Entram no total do
  grupo e ficam identificadas à parte (`corporativo` na linha da Performance), para um filtro
  futuro "com/sem corporativo". Sem acesso a valores, a parte corporativa não é enviada.
- A Performance de cada representante soma só as notas emitidas por ele, inclusive dentro do grupo.

**Regra definitiva de atribuição (16/12/2026):**

| Visão | Regra |
|---|---|
| Faturamento corporativo | Todas as notas somam no grupo oficial do ERP (consolidador), de qualquer representante. |
| Performance comercial | Cada nota pertence ao representante registrado nela. Troca de carteira não move notas antigas. |
| Metas | Ficam no representante responsável pelo ciclo. Não há redistribuição automática. |

- **Reconciliação:** a soma das partes por representante da nota é exatamente o total corporativo do
  grupo; cada nota fica em uma única parte. Notas sem representante entram no corporativo e em
  nenhuma Performance (parte "Sem representante"). Entrega futura com as duas pernas conta só a de
  faturamento, nas duas visões. Implementado em `src/lib/newline-reconciliacao.ts`, exibido em
  Integração Newline → Consolidadores e auditável pelo bloco G de
  `supabase/sql-pendente/20261216200500_auditoria_agrupamentos_consolidador.sql`.
- Representante que fatura um grupo sem ter ciclo de meta para ele vê o faturamento como cliente sem
  meta; a meta não migra.

Exceções legítimas (apresentação ou outra métrica, nunca outro atingimento):

- **Sigilo:** perfis sem acesso a valores recebem metas como pesos relativos; atingimento e farol são
  idênticos e nenhum R$ é exibido.
- **Índice ponderado por farol** do BI do cliente: métrica própria (coeficiente do farol × peso),
  rotulada como índice, não como atingimento.
- **Meta padrão da categoria:** planejamento; aparece rotulada como padrão, nunca como meta do
  atingimento.
- **Projeções e médias:** sempre rotuladas como estimativa.
- **Representantes Excel:** indicadores da planilha importada (sem faturamento mês a mês); o limite de
  plausibilidade de 1000% vale só para percentuais lidos de planilha.

### 3.2 Hierarquia das metas (17/12/2026)

Para cada cliente, família e competência, no ciclo vigente com vínculo confirmado (consolidador):

| Prioridade | Fonte | Itens (`performance_goal_items`) | Indicador no Metas |
|---|---|---|---|
| 1 | Decisão do gestor | `gestor`; `representante` (sugestão do representante adotada e gravada pelo gestor) | Check verde |
| 2 | Sugestão individual da IA registrada | `ia` do painel ou do convite em massa | IA |
| 3 | Mínimo da categoria aplicado em massa (provisório) | `ia` com a marca "Meta mínima da categoria aplicada em massa" | MÍN |
| 4 | Padrão salvo no ciclo | `padrao` | Referência padrão |
| 5 | Sem meta | — | — |

- A revisão do gestor é **facultativa**: sugestão da IA registrada vale para o cálculo sem aceite, por
  tempo indeterminado, até ser substituída por decisão do gestor. A hierarquia vale por família; revisar
  uma família não muda as demais.
- Em cada nível vale a versão mais recente já em vigor no mês: a revisão vale a partir da sua
  competência e os meses anteriores mantêm a meta da época. IA posterior nunca substitui decisão do
  gestor em vigor. Item sem valor não é decisão; decisão do gestor com valor zero deixa a família sem
  meta (não recai na IA).
- Na Performance, o padrão salvo no ciclo entra quando não há fonte superior, desde sua vigência;
  referência exibida sem item salvo não cria meta. No Metas, o padrão não conta como revisão.
- Não entram: sugestão isolada do representante (`performance_goal_rep_suggestions`) e sugestão da IA apenas gerada
  (`performance_goal_ai_suggestions`).
- Renovação do semestre copia valor e origem: IA continua IA, gestor continua gestor.
- Estado de revisão ≠ origem técnica: até 15/12/2026 o painel gravava a IA adotada como `ia`; esses
  itens contam como IA e o Metas sinaliza que a revisão não é comprovável (nenhuma aprovação é
  presumida). Desde 15/12 o painel grava a decisão como `gestor`.
- Check verde: os 7 portfólios com decisão do gestor em uso. Cliente misto mostra "IA" (ou "MÍN") com a
  contagem n/7 decidida pelo gestor; o detalhe por família fica na dica. A Performance mostra a fonte
  aplicada na dica de cada célula.
- Implementação: `src/lib/metas-hierarquia.ts` (usado pela Performance e pelo Metas).

## 4. Certificação

- Uma competência só tem atingimento financeiro liberado depois de conciliada e certificada:
  comparação item a item (filial, número, série, item), quantidade e valor contra a origem, com
  marcador `certificacao_historica` em `newline_sync_runs`
  (`supabase/sql-pendente/20261213151000_newline_certificar_historico.sql`).
- Competência não certificada mostra a indisponibilidade com o motivo ("Aguardando certificação",
  "Divergente", "Indisponível"); nada é estimado.
- Revisão anual de categoria exige as 12 competências fechadas, conciliadas e certificadas; período
  incompleto, divergente ou não certificado bloqueia a decisão (o cliente mantém a categoria).
- Nenhuma certificação é gravada sem autorização expressa.
