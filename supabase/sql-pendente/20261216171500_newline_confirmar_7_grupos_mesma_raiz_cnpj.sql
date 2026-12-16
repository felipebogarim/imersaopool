-- PENDENTE DE AUTORIZAÇÃO. Não aplicar sem aprovação expressa.
--
-- Confirma como grupo (`grupo_confirmado`) exclusivamente os 7 consolidadores com mesma raiz de CNPJ
-- identificados na planilha `.orca/drops/diagnostico_agrupamentos_pendentes_2026-12-16 (1).xlsx`.
-- Os demais 94 casos (81 grupos com raízes de CNPJ distintas e 13 exceções) permanecem pendentes em revisão.
--
-- Preserva `client_id`, `status` e eventual `observacao` já existente em `newline_client_links`.
-- Após aplicar este SQL, acesse Integração Newline -> Importar metas -> Gerar prévia e clique em
-- "Vincular automaticamente os seguros" para concluir a vinculação dos ciclos correspondentes.

BEGIN;

INSERT INTO public.newline_client_links (
  company_id,
  cod_cliente,
  agrupamento,
  observacao,
  atualizado_em
)
VALUES
  ('c86498e0-be56-4ed4-a362-6cdfbf72eff7'::uuid, 4714, 'grupo_confirmado', 'Grupo confirmado (mesma raiz de CNPJ — PARANA COMERCIO DE MAT ELET E SERV LTDA, 3 cadastros)', now()),
  ('c86498e0-be56-4ed4-a362-6cdfbf72eff7'::uuid, 4491, 'grupo_confirmado', 'Grupo confirmado (mesma raiz de CNPJ — LAMP STORE COMERCIO DE ILUMINACAO LTDA, 2 cadastros)', now()),
  ('c86498e0-be56-4ed4-a362-6cdfbf72eff7'::uuid, 4182, 'grupo_confirmado', 'Grupo confirmado (mesma raiz de CNPJ — J GONCALVES DOS SANTOS FILHO & CIA LTDA, 3 cadastros)', now()),
  ('c86498e0-be56-4ed4-a362-6cdfbf72eff7'::uuid, 7053, 'grupo_confirmado', 'Grupo confirmado (mesma raiz de CNPJ — LUMINUM GV ILUMINACAO LTDA, 2 cadastros)', now()),
  ('c86498e0-be56-4ed4-a362-6cdfbf72eff7'::uuid, 4412, 'grupo_confirmado', 'Grupo confirmado (mesma raiz de CNPJ — REVESTIR COMERCIO E SERVICOS LTDA - EPP, 2 cadastros)', now()),
  ('c86498e0-be56-4ed4-a362-6cdfbf72eff7'::uuid, 4678, 'grupo_confirmado', 'Grupo confirmado (mesma raiz de CNPJ — ELETROLUZ MATERIAIS ELETRICOS LTDA, 10 cadastros)', now()),
  ('c86498e0-be56-4ed4-a362-6cdfbf72eff7'::uuid, 4617, 'grupo_confirmado', 'Grupo confirmado (mesma raiz de CNPJ — PATOESTE ELETRO INSTALADORA LTDA, 2 cadastros)', now())
ON CONFLICT (company_id, cod_cliente) DO UPDATE
SET
  agrupamento = 'grupo_confirmado',
  observacao = COALESCE(NULLIF(public.newline_client_links.observacao, ''), EXCLUDED.observacao),
  atualizado_em = now();

COMMIT;

-- Conferência pós-aplicação:
-- SELECT cod_cliente, status, agrupamento, client_id, observacao, atualizado_em
-- FROM public.newline_client_links
-- WHERE company_id = 'c86498e0-be56-4ed4-a362-6cdfbf72eff7'::uuid
--   AND cod_cliente IN (4714, 4491, 4182, 7053, 4412, 4678, 4617)
-- ORDER BY cod_cliente;
