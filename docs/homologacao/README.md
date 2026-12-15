# Homologação permanente do Imersão (somente leitura)

Ambiente na VPS para validar as telas de Performance, Metas, Visão Imersão 2 e Relatório Executivo
com os dados reais da empresa Newline, sem permitir gravações, sincronizações ou operações
administrativas, e sem expor credenciais aos agentes, ao navegador ou ao repositório.

## Arquitetura

```
Mac (Chrome) ──túnel SSH──► 127.0.0.1:8095  app (imersao-app)        sem credencial real; rede só localhost
                         └► 127.0.0.1:8096  proxy/navegador           só tráfego de usuário (JWT + chave pública)
                            127.0.0.1:8097  proxy/backend             só o usuário imersao-app conecta (nftables)
                                              │ troca o token local pela chave técnica real
                                              ▼
                                         Supabase compartilhado (somente leitura, empresa Newline)
```

| Peça            | Dono               | Onde                                                       | Observação                                 |
| --------------- | ------------------ | ---------------------------------------------------------- | ------------------------------------------ |
| Proxy           | `imersao-proxy`    | `/opt/imersao-homolog/proxy` (root, imutável para agentes) | único processo com a chave técnica         |
| Segredos        | root 0600          | `/etc/imersao-homolog/segredos.env`                        | entregues só ao proxy por `LoadCredential` |
| App             | `imersao-app`      | `/srv/imersao-homolog/atual`                               | `IPAddressDeny=any`, só localhost          |
| Runtime Node 22 | root               | `/opt/imersao-homolog/node`                                |                                            |
| Logs            | root:poolflux 0640 | `/var/log/imersao-homolog/`                                | sem segredos; legíveis pelos agentes       |

### Separação navegador × backend

- **Navegador** (`8096`): aceita apenas a chave publicável com o JWT do usuário (ou login). O token
  técnico é recusado neste ouvinte. Usuários limitados à lista `usuarios_permitidos`; JWT com papel
  diferente de `authenticated` é recusado.
- **Backend** (`8097`): o cliente administrativo da app usa como "service role" um **token local**
  aleatório. O proxy reconhece esse token, descarta-o e injeta a chave técnica real só na chamada ao
  Supabase. Sem o token, a requisição é tratada como de usuário (nunca privilegiada). A porta aceita
  conexões apenas do usuário `imersao-app` (nftables `meta skuid`).

### Somente leitura (camadas independentes)

1. Tabelas: só `GET`/`HEAD`. `POST`, `PATCH`, `PUT` e `DELETE` são recusados no proxy.
2. Funções: lista fechada por caminho (`scripts/homologacao/proxy/regras.mjs`), com argumentos
   tipados; todas auditadas como STABLE e sem escrita, inclusive nas funções chamadas por dentro.
3. O proxy chama toda função por `GET`: o PostgREST recusa `GET` em função VOLATILE e executa `GET` em
   transação **READ ONLY**, então uma escrita indireta falha no próprio banco (provado com PostgREST real).
4. `Prefer` reduzido a contagem; schema diferente de `public` recusado.
5. Bloqueados: `/auth/v1/admin`, cadastro, troca de senha, cadastro de MFA, Edge Functions, Realtime,
   GraphQL, gravação em Storage e qualquer rota não listada.
6. Exceção documentada: login, renovação de sessão, logout e verificação de MFA gravam apenas sessões
   no schema `auth` (inevitável para autenticar).

### Isolamento da empresa (sem depender de RLS no caminho privilegiado)

- Toda leitura de tabela com `company_id` recebe o filtro `company_id=eq.<Newline>` injetado pelo proxy
  (combinado com AND a qualquer filtro do cliente; provado com PostgREST real, inclusive com `or=`).
- Caminho privilegiado: só as tabelas da lista, todas com `company_id` (confirmado por introspecção do
  schema na partida; sem introspecção o proxy não atende REST). Recursos embutidos no `select` também
  precisam estar na lista.
- Argumentos de função: `_company` precisa ser a Newline; representantes, versões, linhas, clientes e
  códigos de representante são conferidos pelo próprio proxy (consulta filtrada pela empresa) antes
  de a chamada seguir.
- O caminho do usuário recebe o mesmo filtro de empresa, além da RLS do próprio usuário.

### Chave técnica

O proxy aceita uma **chave secreta dedicada** (`sb_secret_...`) ou a `service_role` legada.

- **Recomendada:** criar uma chave secreta só para a homologação. Ela tem os mesmos privilégios da
  `service_role` (não amplia nada), mas pode ser revogada sozinha, sem afetar a produção, e o
  Supabase a recusa quando vem de navegador.
- **Limitação a confirmar:** não verificamos se o Lovable Cloud permite criar chaves secretas
  adicionais. Se não permitir, a alternativa é a `service_role` legada: funciona igual no proxy, mas
  revogá-la exige rotacionar o segredo JWT do projeto, o que derruba a produção até reconfigurar.
- Não existe hoje credencial "somente leitura" utilizável pelas telas: elas leem o schema privado do
  espelho Newline e funções revogadas para usuários comuns. Um papel de leitura dedicado exigiria
  alterar o Supabase compartilhado (fora do escopo).

## Auditoria das funções

Ver `docs/homologacao/auditoria-rpc.md` (gerado por `node scripts/homologacao/auditoria/auditar-rpc.mjs`).
Antes de instalar, conferir a definição real em produção com
`scripts/homologacao/auditoria/verificar-funcoes-producao.sql` (somente leitura).

## Testes (dados fictícios)

```bash
npx vitest run scripts/homologacao/proxy                               # política + integração com Supabase falso
scripts/homologacao/teste-postgrest/testar-postgrest-real.sh           # PostgREST real em Docker
node scripts/homologacao/auditoria/auditar-rpc.mjs                     # auditoria estática
```

## Instalação (uma vez, com aprovação)

Pré-requisitos (você):

1. No Lovable Cloud, criar a chave secreta dedicada `imersao-homologacao` (ou decidir usar a
   `service_role` legada, ciente do risco de revogação).
2. Criar o usuário técnico `homologacao@…` só na empresa Newline, com papel não administrativo
   (ex.: `diretoria` ou `gestor_comercial`), sem MFA obrigatório.
3. Rodar no SQL Editor a consulta somente leitura `verificar-funcoes-producao.sql` e confirmar
   nenhuma linha `REVISAR` e `apto = true`.

Na VPS:

```bash
cd /home/poolflux/projetos/imersaopool && git fetch origin
sudo USUARIOS=homologacao@…,seu-email@… bash scripts/homologacao/instalacao/instalar.sh <commit-da-app>
sudoedit /etc/imersao-homolog/segredos.env        # SUPABASE_SECRET_KEY, HOMOLOG_EMAIL, HOMOLOG_SENHA
sudo systemctl start imersao-homolog-proxy imersao-homolog-app
sudo /opt/imersao-homolog/bin/validar             # deve terminar em "VALIDAÇÃO OK"
```

Validação no Mac:

```bash
ssh -N -L 8095:127.0.0.1:8095 -L 8096:127.0.0.1:8096 pool-vps
```

Abrir `http://localhost:8095`.

A homologação atual (serviço de usuário `poolflux-homologacao-de920759` na porta 8091) continua
intacta até a nova ser aprovada. A troca para a porta 8091 é um passo separado: parar o serviço
antigo, `PORTA_APP=8091` em `/etc/imersao-homolog/app.env`, incluir `http://localhost:8091` e
`http://127.0.0.1:8091` em `origens_permitidas` e reiniciar proxy e app.

## Uso pelos agentes (sem intervenção)

- Implantar um commit já publicado: `sudo /opt/imersao-homolog/bin/atualizar-app <commit>`
  (o root não executa git nem npm; só commits contidos em `origin/*`).
- Sessão técnica para navegador headless: `curl http://127.0.0.1:8096/__homolog/sessao` devolve só o
  `access_token` (≈1 h), sem refresh token; injetar no `localStorage` da origem `http://localhost:8095`.
- Logs: `/var/log/imersao-homolog/{proxy,app,deploy}.log`.

## Riscos remanescentes

- A chave técnica fica na VPS: comprometimento do root ou do processo do proxy expõe a produção.
  Mitigação: proxy pequeno, root-owned, endurecido no systemd; chave dedicada e revogável.
- O `access_token` da sessão técnica funciona direto no Supabase por até 1 h, fora do proxy, com as
  permissões do papel do usuário técnico. Mitigação: papel não administrativo, só na Newline.
- Agentes controlam o código da app e, portanto, o token local; ele só vale na porta do backend,
  que só o usuário `imersao-app` alcança, e só para leituras da Newline.
- O plugin do Lovable no modo dev tenta buscar recursos externos; com a rede da app restrita a
  localhost, esses recursos podem não carregar (sem impacto nos dados).
- Já existente: o segredo do gateway Newline (`~/.config/poolflux`) é legível pelo usuário
  `poolflux` e aceita funções de gravação do worker. Recomenda-se aplicar o mesmo isolamento depois.
