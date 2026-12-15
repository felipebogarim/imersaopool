# Auditoria das funções liberadas na homologação

Gerado por `scripts/homologacao/auditoria/auditar-rpc.mjs` a partir de `supabase/migrations` e
`supabase/sql-pendente` (última definição de cada função). Funções chamadas internamente aparecem
recuadas (↳). "ok" exige STABLE/IMMUTABLE, nenhum comando de escrita ou DDL e nenhum efeito colateral
conhecido (sequências, NOTIFY, locks de sessão, SQL dinâmico, rede).

Defesas independentes desta auditoria:

1. o proxy só chama funções da lista e sempre por GET;
2. o PostgREST recusa GET em função VOLATILE e executa GET em transação READ ONLY, então qualquer
   escrita, inclusive em função chamada por dentro, falha no banco (teste com PostgREST real);
3. a definição em produção é conferida antes da instalação por
   `scripts/homologacao/auditoria/verificar-funcoes-producao.sql` (somente leitura).

| Função                               | Caminho      | Volatilidade | SECURITY DEFINER | Escrita/DDL | Efeitos | Definição                                                          | Resultado |
| ------------------------------------ | ------------ | ------------ | ---------------- | ----------- | ------- | ------------------------------------------------------------------ | --------- |
| `has_role`                           | navegador    | STABLE       | não              | —           | —       | migrations/20260716172756_1483616a-20e7-4411-8a65-ff317ed157c3.sql | ok        |
| `current_company_id`                 | navegador    | STABLE       | não              | —           | —       | migrations/20260716172756_1483616a-20e7-4411-8a65-ff317ed157c3.sql | ok        |
| `is_external_rep`                    | navegador    | STABLE       | sim              | —           | —       | migrations/20261120120100_rep_portal.sql                           | ok        |
| `is_admin_or_gestor`                 | navegador    | STABLE       | não              | —           | —       | migrations/20260716172756_1483616a-20e7-4411-8a65-ff317ed157c3.sql | ok        |
| `get_my_terms_status`                | navegador    | STABLE       | sim              | —           | —       | migrations/20260722125804_920f396a-3d91-4ec4-a2fa-2f62eeda7f11.sql | ok        |
| `get_admin_mfa_status`               | navegador    | STABLE       | sim              | —           | —       | migrations/20260722132542_d1250a5e-79a5-4077-9fe6-092c709a6bff.sql | ok        |
| `get_performance_goals`              | navegador    | STABLE       | sim              | —           | —       | migrations/20261124120000_performance_goals.sql                    | ok        |
| ↳ `performance_goal_state`           | navegador    | STABLE       | sim              | —           | —       | migrations/20261125140000_rep_suggestions_timestamps.sql           | ok        |
| ↳ ↳ `performance_goal_current_cycle` | navegador    | STABLE       | sim              | —           | —       | migrations/20261124120000_performance_goals.sql                    | ok        |
| ↳ ↳ ↳ `performance_goal_month`       | navegador    | IMMUTABLE    | não              | —           | —       | migrations/20261124120000_performance_goals.sql                    | ok        |
| ↳ `performance_goal_staff_ctx`       | navegador    | STABLE       | sim              | —           | —       | migrations/20261124120000_performance_goals.sql                    | ok        |
| ↳ ↳ `performance_goal_row_context`   | navegador    | STABLE       | sim              | —           | —       | migrations/20261124120000_performance_goals.sql                    | ok        |
| `performance_goal_review_state`      | navegador    | STABLE       | sim              | —           | —       | migrations/20261125150000_performance_goal_rep_review_workflow.sql | ok        |
| `get_performance_goals_bi`           | navegador    | STABLE       | sim              | —           | —       | migrations/20261126140000_performance_goals_bi_meses.sql           | ok        |
| `get_performance_goal_comments`      | navegador    | STABLE       | sim              | —           | —       | migrations/20261202120000_performance_goal_comments.sql            | ok        |
| `get_performance_goal_investigation` | navegador    | STABLE       | sim              | —           | —       | migrations/20261125170000_performance_goal_investigacao.sql        | ok        |
| `get_performance_goal_minimums`      | navegador    | STABLE       | sim              | —           | —       | migrations/20261125200000_performance_goal_minimos.sql             | ok        |
| `get_newline_performance`            | navegador    | STABLE       | sim              | —           | —       | migrations/20261209220000_newline_integration.sql                  | ok        |
| `newline_svc_clientes`               | privilegiado | STABLE       | sim              | —           | —       | migrations/20261209220000_newline_integration.sql                  | ok        |
| `newline_svc_clientes_pf`            | privilegiado | STABLE       | sim              | —           | —       | migrations/20261209220000_newline_integration.sql                  | ok        |
| `newline_svc_fat_agregado`           | privilegiado | STABLE       | sim              | —           | —       | migrations/20261209220000_newline_integration.sql                  | ok        |
| `newline_svc_base_upload`            | privilegiado | STABLE       | sim              | —           | —       | migrations/20261209220000_newline_integration.sql                  | ok        |
| `newline_svc_decisoes`               | privilegiado | STABLE       | sim              | —           | —       | sql-pendente/20261212_newline_decisoes_client_id.sql               | ok        |
| `newline_svc_totais`                 | privilegiado | STABLE       | sim              | —           | —       | migrations/20261209230000_newline_integracao_completa.sql          | ok        |
| `rep_goal_revenue_ranks`             | privilegiado | STABLE       | sim              | —           | —       | migrations/20261125150000_performance_goal_rep_review_workflow.sql | ok        |

Funções liberadas com indício de escrita: **0**.
