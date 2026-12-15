# Passagem para o agente do worker: exclusões silenciosas na origem Newline

Diagnóstico de 11/12/2026, já concluído. Não é preciso repetir a investigação; as evidências ficam
no VPS, fora do repositório: `~/.local/share/poolflux/conciliacao-newline/saida/integridade-2026-12-11/`
(pasta 700, arquivos 600).

## Fatos

- Origem `VW_COMERCIAL_FATURAMENTO` normalizada × itens ativos (`newline_svc_totais`), por
  competência e representante: novembro e dezembro de 2026 idênticos. Em 21 combinações de
  2025-09 a 2026-10, o banco tem **287 itens / R$ 509.388,33** a mais (representantes 6077, 7011,
  4224, 5405 e 4939).
- São 70 notas que sumiram inteiras da tabela comercial. Todas são **vendas com RT para não
  contribuinte/consumidor final**: pedido 104 com documento 711 (260 itens), pedido 103 com
  documento 704 (26) e pedido 103 com documento 509 (1). As combinações 104/711 e 103/704 tinham 319
  e 31 linhas antes da carga e hoje têm **zero**. O mesmo pedido 104 com documento 700 continua lá
  (1.237 linhas).
- Na `VW_COMERCIAL_ENTRADA`, os 59 pedidos 104 e os 11 pedidos 103 seguem **"Faturado"**. Não foi
  cancelamento: foi mudança de regra ou classificação no ETL da Newline.
- Em nov–dez/2026 os itens equivalentes (64) já foram marcados como ausentes pela execução manual
  de 11/12. Os 287 antigos continuam ativos porque nenhum processo revisita esses meses.

## O que foi feito (sem tocar em sync.ts, incremental.ts nem na migration incremental)

- `conferir-integridade.ts`: conferência somente leitura de todas as competências. Adia se a trava
  `newline-sync.lock` estiver viva; resultado "inconclusivo" se uma sincronização começar durante a
  leitura. Grava `~/.local/state/poolflux/newline-integridade-ultimo.json`
  (`situacao`, `competencias_a_atualizar`, `divergencias`); saída 3 quando diverge.
- `systemd/newline-integridade.{service,timer}`: execução diária às 05:20 UTC, antes do ciclo
  diário do incremental.
- A regularização dos 287 itens ficou **preparada e não aplicada**, aguardando confirmação da
  Newline e autorização. É um SQL com trava de contagem e valor, marca de ausência sem exclusão
  física e registro em `newline_sync_runs` (worker `regularizacao-manual`), com reversão.

## Para o incremental

- `newline_svc_apply_month` já recusa meses com item ativo ausente: correto, e foi mantido. Esses
  meses só voltam a ser aplicáveis depois da regularização.
- Sugestão: no ciclo diário, ler `newline-integridade-ultimo.json`. Com `situacao = "divergente"`,
  não publicar versões das competências listadas e registrar a pendência na execução, em vez de
  tentar aplicar.
- Depois de uma regularização aprovada, regenerar as versões Newline ativas cujo período cubra as
  competências regularizadas. Hoje isso afeta Anderson Basso (4939, outubro de 2026, R$ 29.859,44).
