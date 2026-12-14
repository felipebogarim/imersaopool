# Homologação final e certificação Newline

## Inventário e classificação

O canal autenticado do worker, usado apenas para consultas, confirmou a empresa `c86498e0-be56-4ed4-a362-6cdfbf72eff7` e duas fontes Newline ativas. A janela das versões operacionais atuais é janeiro a outubro de 2026 para ambos. O agregado do espelho contém 17 competências por carteira, de agosto de 2025 a dezembro de 2026. Foram consultadas 363 combinações agregadas em toda a empresa. Os filtros do aplicativo também permitem períodos fora da janela corrente.

| Carteira | Jan–out 2026 | Demais competências com movimentação no espelho |
| --- | --- | --- |
| Anderson Basso, 4939 | Janeiro a setembro inconclusivos por falta de comparação por chave. Outubro divergente. | Agosto a dezembro de 2025 e novembro de 2026 inconclusivos. Dezembro de 2026 divergente e em curso. |
| Norberto, 4623 | Janeiro a outubro inconclusivos por falta de comparação por chave. | Agosto a dezembro de 2025 e novembro de 2026 inconclusivos. Dezembro de 2026 divergente e em curso. |

Dos 34 recortes com movimentação das duas carteiras, 3 apresentaram divergência agregada e 31 não têm certificação comprovável com os dados acessíveis. Das 20 combinações necessárias para abrir as duas versões ativas, 1 é divergente e 19 são inconclusivas. O número de marcadores persistidos válidos em produção permanece indeterminado. O gateway autoriza a leitura do inventário e dos totais, mas não a leitura de `newline_sync_runs` nem a de `newline_private.fat_itens` item a item. Zero recortes foram certificados ou liberados nesta rodada.

A auditoria existente da origem, de 13/12 às 05:25 UTC, registrou 37 divergências agregadas na empresa e 13 duplicidades normalizadas na origem. Em Basso, outubro apresenta 542 itens e R$ 447.752,43 na origem frente a 554 itens e R$ 477.611,87 no espelho, diferença de R$ 29.859,44. Em dezembro o espelho apresentava R$ 21.658,50 a menos para Norberto e R$ 136.710,69 a menos para Basso. Esses recortes em curso ficam excluídos da certificação histórica. Os 287 itens antigos, no valor de R$ 509.388,33, foram preservados.

A execução antiga compara quantidade de registros e total por competência e representante. Ela pode detectar divergências mas não comprova igualdade de chaves, família, quantidade física de cada item ou devoluções. O schema atual de `fat_itens` não contém quantidade por item. A operação preparada exige evidência independente dessa quantidade, além de uma extração completa, atual e deduplicada. Sem essa evidência a combinação fica inconclusiva.

## Atingimentos e categorias

O confronto em centavos da ROVA permanece em R$ 197.123,22 nas famílias classificadas, equivalente a 48,08% sobre R$ 410.000 de meta histórica. Isso não certifica por si só a carteira inteira ou todos os dez meses.

A soma independente das planilhas-base positivas, anteriormente às exclusões por vínculo e vigência, encontrou 322 valores e R$ 888.000,00 de base para Basso, e 413 valores e R$ 947.000,00 para Norberto. O artefato histórico integrado registrou os seguintes numeradores e denominadores, cujas razões foram recalculadas:

| Carteira | Realizado comparável no artefato | Meta elegível no artefato | Razão recalculada |
| --- | ---: | ---: | ---: |
| Basso | R$ 3.276.807,07 | R$ 6.170.000,00 | 53,11% |
| Norberto | R$ 2.155.469,85 | R$ 4.660.000,00 | 46,25% |

São registros históricos e uma conferência independente da divisão. A comprovação independente dos denominadores atuais exige acesso às metas, ciclos, vigências e vínculos por cliente e família, incluindo a consulta já preparada para as metas de Basso. As bases brutas não substituem a população elegível. A diferença entre 46,25% no artefato e a referência de 46,40% ficou registrada.

As faixas Black (R$ 20 mil), Gold (R$ 6 mil) e Silver (R$ 3 mil) continuam testadas nos limites. A classificação financeira requer meses fechados conciliados e a data de entrada na carteira. As evidências disponíveis não bastam para confirmar essa classificação para os casos reais. O cadastro oficial e o planejamento projetado permanecem separados.

## Aplicação e acessos

- Performance distingue recortes conciliados, aguardando certificação, divergentes e indisponíveis. Quando ainda existe um resultado conciliado em cache na sessão, ele é identificado como consulta anterior, com fonte, data e período. A exportação desse resultado fica indisponível enquanto a consulta atual não puder ser confirmada. Carregamentos sem cache dependem da certificação prévia. Um snapshot operacional histórico sem prova inequívoca de recorte e integridade não é promovido a fallback financeiro.
- O Portal individual e o Brain usam o mesmo motor por período, com resultados limitados a índices. A identidade exige correspondência única do conjunto de códigos confirmados, no mesmo representante e empresa. O detalhe do Portal informa a indisponibilidade. O Brain mantém metas e clientes sem estimar vendas. BI agregado do Portal e histórico do Brain permanecem pendentes de integração. As carteiras Excel continuam no fluxo existente.
- A homologação autenticada continua pendente. Não foi identificado ambiente autorizado com sessões dos perfis gestor, operador e representante. A autenticação do gateway confirma o acesso de leitura de serviço, sem validar a navegação pelas rotas, o sigilo ponta a ponta ou as exportações PDF. A evidência Chromium sintética da etapa anterior permanece identificada como teste isolado.

## Ordem de implantação

1. Executar o inventário somente leitura em `supabase/sql-pendente/20261213150500_newline_inventario_certificacao.sql` com uma sessão autorizada. Obter a extração item a item e a evidência da quantidade em ambos os lados, classificar as combinações e validar os denominadores com dados por cliente e família. Manter os recortes divergentes fora do manifesto.
2. Em homologação, aplicar a função de identidade restrita à service_role de `20261213150000_newline_identidade_consumidores.sql`. Preparar e testar o manifesto de `20261213151000_newline_certificar_historico.sql` com o rollback padrão. A operação compara as chaves e os atributos financeiros, revalida o estado do worker sob trava e grava apenas evidências. O hash e o recorte garantem idempotência. A reversão revoga os IDs e hashes retornados no lote.
3. Validar o pacote autenticado em homologação para Basso, Norberto, ROVA, perfis internos e o próprio representante. Conferir os filtros, Performance, Metas por cliente e representante, BI Comercial, BI Clientes, Visão Imersão 2, relatórios executivos, Excel e PDF. Confirmar que um recorte pendente ou divergente não troca de fonte e não afeta os recortes independentes.
4. Mediante autorização, aplicar a função de identidade e gravar os marcadores aprovados em produção antes de publicar a aplicação restritiva. Conferir a cobertura para todos os períodos que devem permanecer disponíveis e o tratamento de outubro de Basso. Se uma carteira precisar servir um snapshot conciliado em novas sessões, prover evidência inequívoca desse snapshot e um mecanismo persistente de leitura antes de liberar a publicação.
5. Só publicar a aplicação após validar a cobertura e as permissões. A sincronização automática segue desligada.

Nenhum SQL de escrita, migration, merge ou publicação foi executado.

## Resultado dos testes

Regressão geral: 873 aprovações e 10 ignorados. Bateria direcionada final: 62 aprovações. Typecheck nativo e build aprovados. Em PostgreSQL isolado, foram verificados o inventário, o isolamento da função de identidade por privilégio, a rejeição de manifesto vazio e de diferença de um centavo, o rollback e a idempotência. Nenhum teste isolado foi contado como homologação autenticada do aplicativo.
