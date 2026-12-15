# Propagação de vínculos e agrupamentos Newline

A consulta de leitura do caso ROVA encontrou o consolidador 5026 confirmado,
com os códigos 4832, 5026, 6001 e 6003. A versão operacional gravada tinha a
linha ROVA sem realizado e sem média. A recomposição sem gravação com as
decisões atuais atribuiu os quatro códigos à linha consolidada. A decisão
administrativa é dinâmica e a versão gravada é um snapshot que exige nova
geração e o fluxo existente de revisão para substituir a versão operacional.

Salvar agrupamento atualiza apenas a classificação do grupo e os campos de
auditoria do registro. A identidade do cliente, o status e a observação do
vínculo permanecem independentes. O motor dá prioridade à linha consolidada
confirmada sobre as filiais e retém códigos ambíguos. Vínculos explícitos são
resolvidos usando o identificador de um cliente já permitido na carteira.

## Integração com Performance por período

- O painel por período deve manter o prefixo React Query `perf-newline-periodo`
  para que a mudança de agrupamento ou de representante invalide a consulta.
- No servidor do painel por período, depois de autorizar a empresa da carteira,
  use `lerDecisoesDeVinculoNewline` de `src/lib/newline-vinculos.server.ts` no
  lugar da leitura legada de decisões, que omite `client_id`. O gerador manual
  de versões já usa o leitor novo.
- O worker ainda consome a resposta de `newline_svc_decisoes`. Para propagar
  também os vínculos explícitos nesse canal, a leitura assinada precisa
  retornar `client_id` somente no escopo da empresa autorizada. O gateway
  compartilhado fica para a integração posterior.
