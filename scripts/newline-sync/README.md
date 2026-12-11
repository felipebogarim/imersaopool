# Worker de sincronização Newline → PoolFlux

Roda **no VPS**, nunca no navegador nem no Worker do app. Lê `VW_COMERCIAL_FATURAMENTO` e
`VW_DIM_CLIENTES` (somente `SELECT`) e grava no PoolFlux pelas funções `newline_svc_*`: no Lovable Cloud, por chamadas assinadas (HMAC) ao endpoint `/api/public/newline-worker` do app (`gateway_url`), que executa com a service_role do servidor; em Supabase próprio, direto com a service_role.

## Segurança

- TLS obrigatório. A identidade do servidor é validada pela impressão digital SHA-256 do certificado,
  conferida dentro da conexão, antes do login. Se o certificado for outro, a conexão é encerrada e a
  credencial não é enviada. O erro aparece na execução como `PIN divergente`.
- A senha do SQL Server e o segredo do worker (ou a chave service_role, fora do Lovable Cloud) ficam em arquivos com permissão 600, referenciados pela
  configuração. Nenhuma das duas é impressa em log.
- Consultas com palavras de escrita são recusadas. A sessão usa `READ UNCOMMITTED` e `LOCK_TIMEOUT`.
- Um lock de processo impede duas sincronizações simultâneas no VPS.
- O pin é conferido em toda conexão. Se a conferência não rodar, a conexão é recusada (falha fechada).
  O patch de `tls.connect` é instalado antes de carregar o tedious, que copia as funções de `tls`
  quando é carregado.

## Regras de ingestão

- O realizado é `VALOR_MERCADORIA` por item de NF, sem filtro por tipo de pedido ou de documento.
  As planilhas históricas foram conciliadas assim.
- A chave é FILIAL + NÚMERO + SÉRIE + ITEM, gravada com upsert idempotente. Quando o mesmo item aparece
  ligado a dois pedidos, vira um único item com os dois pedidos listados.
- Entra só NF com situação Normal ou Impressa.
- Um item que some da origem num reprocessamento não é apagado. Ele fica marcado em
  `ausente_na_origem_em` e sai do realizado.
- **Entrega futura:** as duas NFs são guardadas. Quando o mesmo pedido tem simples faturamento
  (623/723) e remessa (517), só uma conta, conforme `newline_config.regra_entrega_futura`.
- **Famílias:** tudo entra em uma das 7 famílias ou fica como "sem família", nunca distribuído.
- **Clientes:** o cadastro é espelhado, com histórico de consolidador, situação e representante a
  partir da primeira carga.

## Conferência automática (leituras sem filtro de representante)

Em cada mês, o worker compara três números por representante:

1. itens distintos válidos contados no próprio SQL Server;
2. itens extraídos e normalizados;
3. itens e valor gravados no PoolFlux.

Qualquer diferença deixa a execução como `parcial`, com o detalhe em `resultado.divergencias`.

## Vínculo de representantes

Depois da ingestão, códigos da Newline ainda sem vínculo são ligados automaticamente só quando há
**um único** candidato, e o candidato não tem outro código ativo. Os critérios, em ordem:

- nome ou razão da representação idênticos;
- clientes do PoolFlux já ligados ao representante;
- carteira das planilhas ativas: ao menos 3 clientes do código casados nas linhas de um único
  representante.

Os demais aparecem como pendentes em Admin → Integração Newline → Representantes.

## Uso

```bash
cd scripts/newline-sync && npm ci
# configuração em ~/.config/poolflux/newline-sync.json (modelo: config.example.json)
node --import tsx sync.ts --carga-completa  # carga histórica: todos os representantes e todo o período da view
node --import tsx sync.ts --once            # atende "Atualizar agora" / "Reprocessar competência" da tela
node --import tsx sync.ts --once --somente-faturamento --auto  # fila + incremental (dupla habilitação)
node --import tsx sync.ts --homologacao --inicio 2026-01 --fim 2026-09 --rep <codigo>
```

Cada execução fica em `newline_sync_runs`, com início, fim, linhas lidas, itens novos, alterados e
ausentes, uploads regenerados, erros e resultado. Execuções paradas há mais de 2 horas são encerradas
como erro.

O agendamento de referência está em `systemd/`. Use apenas um timer para o consumidor no VPS.
O modo incremental continua bloqueado até configurar `NEWLINE_INCREMENTAL_APROVADO=1`, informar
`cursor_incremental_inicial` no horário do SQL Server, implantar os RPCs e ligar a flag na administração.
`--simular-incremental` lê e confere somente a origem e não avança o cursor.

A cada ciclo o cursor consulta `DT_INSERCAO` e `DT_ALTERACAO` com 15 minutos de sobreposição.
Só as competências encontradas são extraídas. A assinatura do período evita novas gravações
de snapshots iguais durante a sobreposição. A publicação recalcula as carteiras já Newline
e preserva a base de metas, o período e o histórico. A validação e troca das versões operacionais
acontecem numa única transação; qualquer falha preserva a versão anterior. A sincronização
incremental não infere cancelamentos por ausência e aborta se um item ativo deixou de aparecer
numa competência selecionada. Exclusões silenciosas fora das competências detectadas e mudanças
de data da nota precisam de um feed de exclusões ou conciliação supervisionada. O estado local
do cursor deve acompanhar o worker numa migração de VPS.

## Conclusão da implantação

```bash
node --import tsx concluir-implantacao.ts --simular  # só calcula e relata
node --import tsx concluir-implantacao.ts            # vincula os inequívocos e gera versões inativas
```

- **Vínculos.** Para cada código de representante sem vínculo, o script reúne evidências: ERP dos
  clientes faturados, carteira dos uploads manuais ativos, clientes com o código e nome. Só vincula
  quando há um único candidato livre com pelo menos duas evidências e nenhum concorrente relevante.
  Nunca altera um vínculo existente. Os demais ficam na tela "Representantes" para decisão.
- **Versões e conciliação.** Para cada representante vinculado com upload manual ativo, gera a versão
  Newline **inativa** sobre esse upload, com as mesmas metas e o mesmo período, e compara com a
  planilha. Nenhuma fonte da Performance é trocada.
- **Relatório.** Fica em `~/.local/share/poolflux/conciliacao-newline/saida/implantacao/`.
