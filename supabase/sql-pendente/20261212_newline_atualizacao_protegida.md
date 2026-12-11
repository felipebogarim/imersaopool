# Atualização protegida da Performance Newline: ativação

Botão "Atualizar dados" da Performance (administradores e gestores). Fica **bloqueado** até os três
passos abaixo, nesta ordem. Nenhum deles foi executado.

## 1. Worker (VPS, `scripts/newline-sync/sync.ts`, código de quem mantém o worker)

No início do `try` de `executar(...)`, antes da extração de clientes:

```ts
if (ehRunProtegida(run)) {
  const r = await executarAtualizacaoProtegida(
    { rpc, extrairMes: (ini, fim) => extrairMes(sql, ini, fim), log },
    run,
  );
  sql.fechar();
  const finalizacao = { _run: run.id, _status: r.status, _resumo: r.resumo };
  if (salvarFinalizacao) salvarFinalizacao(finalizacao);
  await rpc("newline_svc_finish_run", finalizacao);
  return r.status;
}
```

Importar `ehRunProtegida` e `executarAtualizacaoProtegida` de `src/lib/newline-atualizacao-protegida.ts`.
O `Run` reservado precisa trazer `resultado` (o `newline_svc_claim_runs` devolve a linha inteira).
A regeneração de versões e a baixa por ausência **não** fazem parte deste caminho.

## 2. Banco (SQL Editor do Lovable Cloud, com autorização)

Aplicar `20261212_newline_atualizacao_protegida.sql`. Não altera dados: cria
`newline_solicitar_atualizacao`, `newline_svc_apply_month_rep` e a trava
`newline_private.liberacoes` (desligada). Publicar o app com `newline_svc_apply_month_rep` na lista
do canal do worker (`src/lib/newline-gateway.ts`).

### 2b. Vínculos explícitos no worker (independe do botão)

Aplicar `20261212_newline_decisoes_client_id.sql`: `newline_svc_decisoes` passa a devolver
`client_id` (mesmo tipo de retorno, mesmo escopo por empresa). Sem ele, a consulta por período do
app já usa os vínculos explícitos e os agrupamentos (`newline-vinculos.server.ts`), mas a geração de
versões pelo worker no VPS só enxerga os agrupamentos.

## 3. Liberação

Com o worker do passo 1 rodando:

```sql
UPDATE newline_private.liberacoes SET ativo = true WHERE chave = 'atualizacao_protegida';
```

Para bloquear de novo, `ativo = false`. Com a trava desligada a tela mostra o botão desabilitado com
o motivo, e os dados exibidos continuam os últimos conferidos.

## Garantias

- Um pedido por vez por empresa (trava `pg_advisory_xact_lock`); cliques simultâneos devolvem a
  execução existente.
- Cada carteira × mês é uma transação: item ativo ausente na origem, item que mudou de mês ou de
  representante, ou contagem/soma divergente após gravar revertem só aquela carteira.
- Execução com carteira bloqueada termina como `parcial` com `resultado.divergencias`; a tela avisa
  o representante afetado. Sucesso só aparece após `newline_svc_finish_run` do worker.
- Nenhum item é marcado como ausente e nenhuma versão é regenerada por este caminho.
- Limite por chamada: 30.000 itens e 8 MiB de corpo por carteira × mês.
