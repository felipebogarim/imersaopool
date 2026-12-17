# Regra corporativo × representante × metas — SQL para execução manual no Lovable

Executar no SQL Editor do Lovable Cloud, **nesta ordem**, cada arquivo inteiro de uma vez:

| Ordem | Arquivo | O que faz | Grava dados? |
|---|---|---|---|
| 1 | `01_newline_consolidador_corporativo.sql` | Marca corporativa no cadastro e no histórico; ingestão com grupo/categoria; `newline_svc_clientes` com grupo/corporativo; `newline_svc_fat_consolidado` com o representante da nota (NULL = corporativo). | Só estrutura (colunas derivadas, índice, funções) |
| 2 | `02_newline_consolidadores_por_representante.sql` | `newline_consolidadores` com a divisão `por_representante` e entrega futura contada uma vez. A última consulta deve mostrar `por_representante = t` e `anon_bloqueado = t`. | Não (só a função) |
| 3 | `03_conferencia_reconciliacao.sql` | Conferência: `diferenca = 0` em todas as linhas. | Não (só leitura) |

- 01 e 02 rodam em transação: se algo falhar, nada muda. Podem ser reexecutados.
- 02 depende de 01 (a coluna `corporativo` precisa existir no cadastro).
- Cópias idênticas de `../20261216200000_newline_consolidador_corporativo.sql`,
  `../20261216210000_newline_consolidadores_por_representante.sql` e do bloco G de
  `../20261216200500_auditoria_agrupamentos_consolidador.sql`.
- Depois de aplicar: Integração Newline → Consolidadores → abrir um grupo mostra o faturado por
  representante da nota e "Reconciliado".
