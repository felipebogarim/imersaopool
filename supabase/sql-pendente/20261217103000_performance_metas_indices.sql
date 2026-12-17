-- PENDENTE DE AUTORIZAÇÃO. Não aplicar sem aprovação expressa.
--
-- Índices compostos para acelerar as consultas do módulo Metas (`/performance/metas`) e do motor
-- Newline sem alterar regras de negócio, RLS ou dados comerciais.
-- Todos são idempotentes (IF NOT EXISTS) e seguros para criação online.

-- 1. Ciclos de metas por empresa e representante ordenados por início (evita scan em pgc_rep_idx
--    seguido de filtro de company_id + sort em disco).
CREATE INDEX IF NOT EXISTS pgc_company_rep_inicio_idx
  ON public.performance_goal_cycles (company_id, representative_id, inicio DESC);

-- 2. Itens do ciclo por família e vigência (acelera o nested select de performance_goal_items e a
--    resolução da hierarquia gestor > IA > mínimo).
CREATE INDEX IF NOT EXISTS pgi_cycle_vigente_idx
  ON public.performance_goal_items (cycle_id, familia, vigente_desde DESC);

-- 3. Linhas de performance por upload ordenadas por razão social (acelera a consulta inicial de
--    rep_performance_rows em useMetasCarteira).
CREATE INDEX IF NOT EXISTS rpr_upload_razao_idx
  ON public.rep_performance_rows (upload_id, razao_social);
