# Worker de sincronização Newline → PoolFlux

Roda **no VPS**, nunca no navegador nem no Worker do app. Lê `VW_COMERCIAL_FATURAMENTO` e
`VW_DIM_CLIENTES` (somente `SELECT`) e grava no PoolFlux pelas funções `newline_svc_*` (service_role).

## Segurança

- TLS obrigatório. A identidade do servidor é validada pela impressão digital SHA-256 do certificado,
  conferida dentro da conexão, antes do login. Se o certificado for outro, a conexão é encerrada e a
  credencial não é enviada. O erro aparece na execução como `PIN divergente`.
- A senha do SQL Server e a chave service_role ficam em arquivos com permissão 600, referenciados pela
  configuração. Nenhuma das duas é impressa em log.
- Consultas com palavras de escrita são recusadas. A sessão usa `READ UNCOMMITTED` e `LOCK_TIMEOUT`.
- Um lock de processo impede duas sincronizações simultâneas no VPS.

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

## Uso

```bash
cd scripts/newline-sync && npm ci
# configuração em ~/.config/poolflux/newline-sync.json (modelo: config.example.json)
node --import tsx sync.ts --once            # atende "Atualizar agora" / "Reprocessar competência" da tela
node --import tsx sync.ts --once --auto     # idem + mês anterior e atual, se a automática estiver ligada
node --import tsx sync.ts --homologacao --inicio 2026-01 --fim 2026-09 --rep <codigo>
```

Cada execução fica em `newline_sync_runs`, com início, fim, linhas lidas, itens novos, alterados e
ausentes, uploads regenerados, erros e resultado. Execuções paradas há mais de 2 horas são encerradas
como erro.

O agendamento está em `systemd/`. Ele **não é instalado** sem autorização para produção.
