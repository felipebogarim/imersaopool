# Integração Newline: roteiro de implantação em produção

Estado em 2026-12-10: o código está em `main` e foi homologado com a base completa da Newline num
Postgres + PostgREST locais e descartáveis. **Nada foi aplicado, gravado ou publicado em produção.**
Cada passo marcado **[produção]** depende de autorização expressa.

## 1. Ambiente confirmado

| Item | Valor | Como foi confirmado |
|---|---|---|
| Projeto Supabase (Lovable Cloud) | `hfcvrcjbzivuzfdpmzqc` | `supabase/config.toml`, a URL embutida no build (`.output`) e o campo `ref` da chave publicável do build |
| URL | `https://hfcvrcjbzivuzfdpmzqc.supabase.co` | build |
| Empresa Newline no PoolFlux | `c86498e0-be56-4ed4-a362-6cdfbf72eff7` | exportação de uploads do Basso |
| Edge Functions | nenhuma no repositório (`supabase/functions` não existe) | a integração não usa Edge Functions: telas e server functions vão no Worker do app; o SQL Server é lido só pelo worker do VPS |
| Como as migrations são aplicadas | manualmente, no SQL Editor do Lovable Cloud | `ai/PROJECT_BRAIN.md` |

Verificação somente leitura feita com a chave publicável (PostgREST, `limit=0`):

- `newline_config`, `newline_sync_runs` e `performance_data_source` devolvem `PGRST205`: as migrations
  **não foram aplicadas**.
- Existem as colunas usadas pela integração em `rep_performance_uploads`, `rep_performance_rows`,
  `representatives` (com `representacao` e `user_id`), `clients` (com `codigo_erp` e
  `cod_representante`), `role_permissions` e `companies`.
- As dependências em `performance_private` não aparecem na API. São conferidas no pré-voo abaixo.

## 2. Migrations (nesta ordem)

1. `supabase/migrations/20261209220000_newline_integration.sql`
2. `supabase/migrations/20261209230000_newline_integracao_completa.sql`

As duas são idempotentes (aplicadas duas vezes em homologação sem erro), não apagam nem alteram dados
existentes e não ativam nada. Elas criam:

- o schema `newline_private`, acessível só pelo service_role;
- as tabelas públicas `newline_*`, `performance_data_source` e `performance_data_source_log`, com RLS
  e a policy `block_external_rep`;
- as funções `newline_*` e `get_newline_*`, que conferem admin ou gestor da empresa ativa;
- as funções `newline_svc_*`, só para service_role;
- o gatilho que devolve a fonte para manual quando entra uma planilha nova do mesmo período;
- as linhas de `role_permissions` para os menus (`ON CONFLICT DO NOTHING`).

### 2.1 Pré-voo (somente leitura) **[produção, leitura]**

Rode no SQL Editor. Todas as linhas devem vir `true`.

```sql
SELECT 'performance_private.rep_row_values' obj, to_regclass('performance_private.rep_row_values') IS NOT NULL ok
UNION ALL SELECT 'performance_private.rep_upload_values', to_regclass('performance_private.rep_upload_values') IS NOT NULL
UNION ALL SELECT 'performance_private.upload_category_family_targets', to_regclass('performance_private.upload_category_family_targets') IS NOT NULL
UNION ALL SELECT 'recompute_upload_numeric', EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'performance_private' AND p.proname = 'recompute_upload_numeric')
UNION ALL SELECT 'farol_from_ratio', EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'performance_private' AND p.proname = 'farol_from_ratio')
UNION ALL SELECT 'is_admin_or_gestor', to_regprocedure('public.is_admin_or_gestor(uuid)') IS NOT NULL
UNION ALL SELECT 'current_company_id', to_regprocedure('public.current_company_id()') IS NOT NULL
UNION ALL SELECT 'has_role', EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'has_role' AND pronamespace = 'public'::regnamespace)
UNION ALL SELECT 'is_external_rep', to_regprocedure('public.is_external_rep(uuid)') IS NOT NULL
UNION ALL SELECT 'app_role gestor/agente/comercial', (SELECT count(*) = 3 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'app_role' AND e.enumlabel IN ('gestor','agente','comercial'))
UNION ALL SELECT 'rep_performance_uploads.substituida_por', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'rep_performance_uploads' AND column_name = 'substituida_por')
UNION ALL SELECT 'role_permissions (role, nav_key) único', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'role_permissions' AND indexdef ILIKE '%(role, nav_key)%')
UNION ALL SELECT 'empresa Newline', EXISTS (SELECT 1 FROM public.companies WHERE id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7')
UNION ALL SELECT 'integração ainda não instalada', to_regclass('public.newline_config') IS NULL;
```

Se alguma linha vier `false`, pare e me envie o resultado.

## 3. Backup e recuperação

A integração só **acrescenta** objetos. Nos dados que já existem, ela altera apenas:

- `rep_performance_uploads.substituida_em` e `substituida_por`, quando a fonte de um representante
  troca entre planilha e Newline;
- `role_permissions`, onde só insere linhas.

Ela também insere uploads com `origem = 'newline'`, com linhas e valores próprios.

1. **Backup do app [produção]:** Admin → Backup → backup completo. Ele cobre `rep_performance_uploads`,
   `rep_performance_rows`, `clients`, `representatives` e `user_roles`, mas **não** cobre
   `performance_private.rep_row_values` nem `role_permissions`.
2. **Snapshot SQL antes das migrations [produção, gravação]:** cria cópias num schema que a API não
   expõe:

   ```sql
   CREATE SCHEMA IF NOT EXISTS backup_newline_20261210;
   REVOKE ALL ON SCHEMA backup_newline_20261210 FROM PUBLIC, anon, authenticated;
   CREATE TABLE backup_newline_20261210.rep_performance_uploads AS SELECT * FROM public.rep_performance_uploads;
   CREATE TABLE backup_newline_20261210.role_permissions AS SELECT * FROM public.role_permissions;
   CREATE TABLE backup_newline_20261210.rep_row_values AS SELECT * FROM performance_private.rep_row_values;
   SELECT (SELECT count(*) FROM backup_newline_20261210.rep_performance_uploads) uploads,
          (SELECT count(*) FROM backup_newline_20261210.role_permissions) permissoes,
          (SELECT count(*) FROM backup_newline_20261210.rep_row_values) valores;
   ```

3. **Backups da plataforma:** confira no painel do Lovable Cloud se há backup diário ou PITR ativo e
   qual a retenção (**pendente:** não dá para ver pelo repositório).

### 3.1 Reversão

- **Um representante:** Admin → Integração Newline → Fonte de dados → "Voltar para a planilha". A troca
  é imediata e fica registrada em `performance_data_source_log`.
- **Parar a integração:** pare o timer (`systemctl --user disable --now newline-sync.timer`) e desligue
  as opções:

  ```sql
  UPDATE public.newline_config SET ativo = false, sincronizacao_automatica = false
  WHERE company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7';
  ```

- **Voltar todos para a planilha [produção, gravação]:** rode como administrador logado. Pelo SQL
  Editor, use o bloco abaixo:

  ```sql
  -- restaura as marcas de substituição salvas no snapshot e desativa as versões Newline
  UPDATE public.rep_performance_uploads u
     SET substituida_em = b.substituida_em, substituida_por = b.substituida_por
    FROM backup_newline_20261210.rep_performance_uploads b
   WHERE b.id = u.id AND u.origem <> 'newline';
  UPDATE public.rep_performance_uploads SET substituida_em = COALESCE(substituida_em, now())
   WHERE origem = 'newline';
  UPDATE public.performance_data_source SET fonte = 'manual', alterado_em = now();
  ```

  Os uploads Newline continuam guardados, inativos. Nada do histórico manual é apagado.
- **Remover os objetos da integração:** só com decisão explícita. É um `DROP` das tabelas
  `newline_*`, `performance_data_source*`, do schema `newline_private`, das funções `newline_*` e
  `get_newline_*` e do gatilho `trg_upload_manual_fonte`. Os uploads de origem `newline` ficariam
  órfãos de metadados, mas inativos.

## 4. Worker no VPS

### 4.1 Canal do worker (Lovable Cloud não entrega a service_role)

O Lovable Cloud não disponibiliza a service_role para acesso externo. O worker grava por um endpoint
do próprio app, `POST /api/public/newline-worker` (`src/lib/newline-gateway.server.ts`):

- **Autenticação:** cada chamada leva `x-newline-timestamp` e `x-newline-signature`, que é o
  HMAC-SHA256 de `timestamp.corpo` com o segredo `NEWLINE_WORKER_SECRET`, de 64 caracteres hex. O
  servidor confere a assinatura em tempo constante e recusa horário fora da janela de 5 minutos.
  Sem o segredo configurado, o endpoint responde 503 e não toca no banco.
- **Autorização:** só as 16 funções `newline_svc_*` que o worker usa, e sempre com
  `_company` = empresa Newline. Execução, upload e representante citados por id são conferidos no
  banco antes da chamada (403 se forem de outra empresa). Qualquer outra função é recusada, inclusive as da tela e as de outros
  módulos.
- **Validação:** formato exato dos argumentos (zod, sem campos extras), itens e clientes campo a
  campo, lotes de até 2.000 registros e corpo de até 8 MB.
- **Execução:** a função roda com a service_role que já existe no ambiente do servidor do Lovable
  Cloud. O segredo do worker não serve para mais nada e pode ser trocado a qualquer momento.

**Segredo [produção, credencial]:** gere no VPS, num arquivo 600:

```bash
install -m 600 /dev/null ~/.config/poolflux/newline-worker.secret
openssl rand -hex 32 > ~/.config/poolflux/newline-worker.secret
wc -c ~/.config/poolflux/newline-worker.secret   # 65 (64 + quebra de linha)
```

Cadastre o mesmo valor no Lovable, em Cloud → Secrets, com o nome `NEWLINE_WORKER_SECRET`. Copie
pelo seu terminal (`cat` do arquivo) direto para o campo do Lovable, sem colar em chat ou documento.

### 4.2 Configuração

O trecho `sql` já validado na homologação está em
`~/.local/share/poolflux/conciliacao-newline/saida/implantacao/sql-config.json`. Ele não contém
senha: a senha continua em `~/.config/poolflux/newline-sql.password`.

```bash
python3 - <<'PY'
import json, os
p = os.path.expanduser("~/.config/poolflux/newline-sync.json")
sql = json.load(open(os.path.expanduser("~/.local/share/poolflux/conciliacao-newline/saida/implantacao/sql-config.json")))
cfg = {
  "company_id": "c86498e0-be56-4ed4-a362-6cdfbf72eff7",
  "supabase_url": "https://hfcvrcjbzivuzfdpmzqc.supabase.co",
  "gateway_url": "https://project--0e829ab7-1b02-45eb-9c72-0f5879d5ecad.lovable.app/api/public/newline-worker",
  "gateway_secret_file": "~/.config/poolflux/newline-worker.secret",
  "worker_name": "pool-vps",
  "lote": 500,
  "sql": sql,
}
fd = os.open(p, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
os.write(fd, json.dumps(cfg, indent=2).encode()); os.close(fd)
print("ok", p)
PY
cd ~/projetos/imersaopool/scripts/newline-sync && npm ci
```

O endereço é o do projeto no Lovable (`project--…lovable.app`), o mesmo que os jobs de backup usam: o
VPS não alcança `poolflux.app` (conexão recusada por tempo esgotado no IP do domínio próprio).
Com `gateway_url`, o worker não usa `service_role_key_file`. Falhas de rede ou da hospedagem são
repetidas até 3 vezes; as gravações são idempotentes.

### 4.3 Certificado do SQL Server

O worker só envia a senha se a impressão digital SHA-256 do certificado for igual a `cert_sha256`, e
recusa a conexão se a conferência não rodar. O certificado atual é autoassinado e muda quando o
serviço da Newline reinicia. Nesse caso, as execuções terminam em erro com `PIN divergente: <nova>`.
Atualize `cert_sha256` só depois de confirmar a nova impressão digital fora da conexão, com a Newline.

## 5. Sequência de ativação

1. **[produção, leitura]** Pré-voo (2.1).
2. **[produção, gravação]** Backup do app e snapshot SQL (3).
3. **[produção, gravação]** Aplicar as duas migrations, nesta ordem, cada uma inteira no SQL Editor.
4. **[produção, leitura]** Conferência pós-migration:

   ```sql
   SELECT (SELECT count(*) FROM pg_policies WHERE policyname = 'block_external_rep' AND tablename IN
            ('newline_config','newline_rep_map','newline_client_links','newline_sync_runs','newline_rep_codigos',
             'performance_data_source','performance_data_source_log')) AS policies_portal,          -- 7
          (SELECT count(*) FROM pg_proc WHERE proname LIKE 'newline\_svc\_%' AND has_function_privilege('authenticated', oid, 'EXECUTE')) AS svc_expostas,  -- 0
          (SELECT count(*) FROM public.role_permissions WHERE nav_key IN ('performance.newline','admin.integracao-newline')) AS menus;  -- 6
   ```

5. **[produção, credencial + publicação]** Segredo do worker no VPS e em Cloud → Secrets, publicação
   do app com o endpoint e configuração do worker (4.1 e 4.2). Validação do canal sem gravar nada:

   ```bash
   cd ~/projetos/imersaopool && node --import tsx scripts/newline-sync/testar-canal.ts
   ```

   Espera 8 linhas `OK`: recusa sem assinatura, com segredo errado e com horário vencido (401), função
   fora da lista e outra empresa (400), execução de outra empresa (403) e duas leituras assinadas
   (200). Se as leituras vierem 503, o segredo ainda não chegou ao ambiente; 404, a versão não subiu.
6. **[produção, gravação]** Carga histórica completa, a partir do VPS:

   ```bash
   cd ~/projetos/imersaopool/scripts/newline-sync
   node --import tsx sync.ts --carga-completa | tee ~/.local/state/poolflux/newline-carga-$(date +%F).log | grep -v mes_ok
   ```

   Resultado esperado: `execucao_fim` com `status: "sucesso"` e `erros: 0`. A conferência por
   representante e mês (origem × extraído × gravado) é feita pelo próprio worker. Em 2026-12-10 a base
   tinha 160.155 itens, 31.755 notas e R$ 127.125.396,16; os números crescem com o faturamento novo.
   O mesmo comando cria os vínculos automáticos inequívocos de representantes.
7. **[produção, leitura]** Prévia e conferência dos vínculos:
   `~/.local/share/poolflux/conciliacao-newline/saida/implantacao/previa_vinculo_representantes.sql`
   (somente SELECT).
8. **[produção, gravação]** Admin → Integração Newline → Representantes: confirme os pendentes. As
   carteiras internas, o atendimento direto e os funcionários já vêm separados e não recebem pessoa.
9. **[produção, gravação]** Agrupamentos: resolva primeiro os marcados como "linha de planilha".
10. **[produção, gravação]** Fonte de dados: para cada representante, "Gerar versão Newline com estas
    metas". Confira a conferência com a planilha e, se estiver boa, use "Usar na Performance".
11. **[produção, publicação]** Publicar o app no Lovable, para as telas entrarem no site.
12. **[produção, ativação]** Depois da homologação em produção, sincronização automática:

    ```sql
    INSERT INTO public.newline_config (company_id, ativo, sincronizacao_automatica)
    VALUES ('c86498e0-be56-4ed4-a362-6cdfbf72eff7', true, true)
    ON CONFLICT (company_id) DO UPDATE SET ativo = true, sincronizacao_automatica = true, atualizado_em = now();
    ```

    ```bash
    mkdir -p ~/.config/systemd/user
    cp ~/projetos/imersaopool/scripts/newline-sync/systemd/newline-sync.{service,timer} ~/.config/systemd/user/
    systemctl --user daemon-reload
    systemctl --user enable --now newline-sync.timer
    loginctl show-user "$USER" -p Linger    # se "Linger=no": sudo loginctl enable-linger "$USER"
    systemctl --user list-timers newline-sync.timer
    journalctl --user -u newline-sync.service -n 50
    ```

    O timer roda a cada 5 minutos. Ele atende os pedidos da tela e faz a atualização automática do mês
    anterior e do atual. Cada execução fica em `newline_sync_runs`.
