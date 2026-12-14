# Categoria oficial: pacote de implantação controlada

Branch `feat/categoria-oficial-periodos`. Nada aqui é aplicado automaticamente.

## 1. Interface publicável sem SQL

Pode ir ao ar sozinha. Sem o SQL, o histórico aparece como "não implantado" e o registro fica bloqueado.

- Categoria oficial separada da projeção no card "Evolução e Faixa de Categoria".
- Faturamento real apurado na janela da revisão, piso e distância real.
- Seletor de período compartilhado em:
  - Metas por Cliente;
  - Visão Imersão 2;
  - Relatório Executivo;
  - portal do representante (detalhe e BI).
- Portal com fonte Newline:
  - usa o motor oficial e mostra apenas percentuais;
  - o servidor já sanitiza o resultado para quem não é administrador ou gestor.
- O resolvedor comercial não grava mais a categoria durante a navegação.

## 2. SQL do histórico

Arquivo: `20261213_categoria_oficial_historico.sql`.

O que ele faz:

- Cria a tabela imutável `client_category_decisions`.
- Cria a função `categoria_oficial_vigente`, que ignora decisões revertidas.
- Cria a função `registrar_decisao_categoria`, executável só por `service_role`.

Como aplicar:

1. Colar o arquivo inteiro e executar uma vez.
2. A execução roda numa transação única e não altera dados.
3. Nenhuma linha retroativa é criada.

Conferência após aplicar:

```sql
SELECT to_regclass('public.client_category_decisions') IS NOT NULL AS tabela,
       has_function_privilege('authenticated', 'public.registrar_decisao_categoria(uuid, uuid, public.client_category, text, text, date, date, date, numeric, text, jsonb, text, text, uuid, uuid)', 'EXECUTE') AS authenticated_registra, -- deve ser false
       (SELECT count(*) FROM public.client_category_decisions) AS decisoes;               -- deve ser 0
```

Para reverter a implantação, desde que nenhuma decisão tenha sido registrada, use o bloco "Reverter" no cabeçalho do SQL. Depois de existirem decisões, a reversão é feita por decisão, na tela: uma nova linha `reversao`, e nada é apagado.

O arquivo foi validado num Postgres 16 descartável:

- usuário autenticado não executa o registro;
- usuário sem papel recebe "Acesso negado";
- revisão anual grava e atualiza o cadastro;
- decisão futura fica agendada;
- a avaliação de categoria é só anual (jan–dez); ciclos semestrais de metas não criam revisão de categoria;
- revisão oficial sem faturamento é recusada;
- reversão sem justificativa é recusada;
- reversão restaura a categoria e mantém a original;
- reversão de decisão futura deixa de valer na data;
- o histórico é imutável.

## 3. Dependência de certificação financeira

O código depende de `src/lib/categoria-certificacao.ts`. Hoje:

- a constante `CERTIFICACAO_IMPLANTADA` vale `false`;
- toda competência fica como "aguardando certificação".

A certificação histórica está no branch `auditoria-calculos-newline` (`estadosDasCompetencias`), que não está no `main`. Ao implantá-la:

1. Trocar só a implementação de `estadosDeCertificacao`.
2. Ligar `CERTIFICACAO_IMPLANTADA`.

## 4. Bloqueado até a certificação

- Registro de revisão oficial anual.
- Decisão administrativa abaixo de Silver, porque ela exige uma prévia anual certificada.

Continuam liberados:

- Prévia, só de leitura e com o motivo do bloqueio.
- Reversão da última decisão, que restaura um estado formal já registrado.
- Leitura de categoria, vigência e histórico.
