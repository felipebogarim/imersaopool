-- PENDENTE: não aplicar sem autorização. Executar no SQL Editor do Lovable.
--
-- Agrupamento pelo CÓDIGO CONSOLIDADOR do ERP e vendas corporativas identificadas.
-- Só prepara o banco. Não altera faturamento, vínculos, decisões, metas nem categorias.
-- Mudanças:
--   1. newline_private.clientes.corporativo: coluna derivada (grupo ou categoria "Corporativo").
--   2. newline_private.clientes_hist passa a guardar grupo e categoria. Assim a marca corporativa
--      tem histórico: a view do ERP só traz a composição atual.
--   3. newline_svc_ingest_clientes abre uma nova vigência quando grupo ou categoria mudam.
--      Antes, só consolidador, status, representante ou CNPJ abriam.
--   4. newline_svc_clientes devolve também grupo e corporativo. O motor já reconhece o
--      corporativo pela categoria; com isto, passa a usar a marca do banco.
--   5. newline_svc_fat_consolidado: faturamento por consolidador × cadastro × representante da
--      nota × corporativo. Sem representante = visão corporativa; com = Performance. Serve de base
--      para a reconciliação e para o filtro futuro "com/sem vendas corporativas".
-- Idempotente; tudo numa transação.

BEGIN;

-- 1. Marca corporativa derivada do cadastro ERP
ALTER TABLE newline_private.clientes
  ADD COLUMN IF NOT EXISTS corporativo boolean GENERATED ALWAYS AS (
    upper(btrim(COALESCE(grupo, ''))) = 'CORPORATIVO'
    OR upper(btrim(COALESCE(categoria, ''))) = 'CORPORATIVO'
  ) STORED;
CREATE INDEX IF NOT EXISTS clientes_conso_corporativo
  ON newline_private.clientes (company_id, consolidador) WHERE corporativo;

-- 2. Histórico com grupo e categoria (vigências antigas ficam com NULL: desconhecido)
ALTER TABLE newline_private.clientes_hist ADD COLUMN IF NOT EXISTS grupo text;
ALTER TABLE newline_private.clientes_hist ADD COLUMN IF NOT EXISTS categoria text;
ALTER TABLE newline_private.clientes_hist
  ADD COLUMN IF NOT EXISTS corporativo boolean GENERATED ALWAYS AS (
    upper(btrim(COALESCE(grupo, ''))) = 'CORPORATIVO'
    OR upper(btrim(COALESCE(categoria, ''))) = 'CORPORATIVO'
  ) STORED;

-- 3. Ingestão do cadastro: igual à atual, com grupo e categoria no histórico.
--    Vigência aberta sem grupo/categoria (anterior a este SQL) não é tratada como mudança:
--    os campos só são preenchidos nela. Assim a primeira carga não cria 2.161 vigências.
CREATE OR REPLACE FUNCTION public.newline_svc_ingest_clientes(_company uuid, _clientes jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, newline_private AS $$
DECLARE _n int; _h int;
BEGIN
  -- a view pode repetir um código (duas cargas): fica a versão alterada por último
  CREATE TEMP TABLE _src ON COMMIT DROP AS
    SELECT DISTINCT ON (codigo) * FROM jsonb_to_recordset(_clientes) AS x(codigo int, chave text, cnpj text, razao text, fantasia text, consolidador int,
      consolidador_nome text, status text, nome_representante text, categoria text, grupo text, origem_alterado_em timestamptz)
    ORDER BY codigo, origem_alterado_em DESC NULLS LAST;
  UPDATE newline_private.clientes_hist h SET grupo = s.grupo, categoria = s.categoria
    FROM _src s WHERE h.company_id = _company AND h.codigo = s.codigo AND h.valido_ate IS NULL
      AND h.grupo IS NULL AND h.categoria IS NULL;
  UPDATE newline_private.clientes_hist h SET valido_ate = now()
    FROM _src s WHERE h.company_id = _company AND h.codigo = s.codigo AND h.valido_ate IS NULL
      AND (h.consolidador, h.status, h.nome_representante, h.cnpj, h.grupo, h.categoria)
          IS DISTINCT FROM (s.consolidador, s.status, s.nome_representante, s.cnpj, s.grupo, s.categoria);
  INSERT INTO newline_private.clientes_hist (company_id, codigo, consolidador, status, nome_representante, cnpj, grupo, categoria)
    SELECT _company, s.codigo, s.consolidador, s.status, s.nome_representante, s.cnpj, s.grupo, s.categoria FROM _src s
    WHERE NOT EXISTS (SELECT 1 FROM newline_private.clientes_hist h WHERE h.company_id = _company AND h.codigo = s.codigo AND h.valido_ate IS NULL);
  GET DIAGNOSTICS _h = ROW_COUNT;
  INSERT INTO newline_private.clientes AS c (company_id, codigo, chave, cnpj, razao, fantasia, consolidador, consolidador_nome, status,
    nome_representante, categoria, grupo, origem_alterado_em)
    SELECT _company, codigo, chave, cnpj, razao, fantasia, consolidador, consolidador_nome, status, nome_representante,
      categoria, grupo, origem_alterado_em FROM _src
  ON CONFLICT (company_id, codigo) DO UPDATE SET chave = EXCLUDED.chave, cnpj = EXCLUDED.cnpj, razao = EXCLUDED.razao, fantasia = EXCLUDED.fantasia,
    consolidador = EXCLUDED.consolidador, consolidador_nome = EXCLUDED.consolidador_nome, status = EXCLUDED.status,
    nome_representante = EXCLUDED.nome_representante, categoria = EXCLUDED.categoria, grupo = EXCLUDED.grupo,
    origem_alterado_em = EXCLUDED.origem_alterado_em, atualizado_em = now();
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN jsonb_build_object('clientes', _n, 'vigencias_novas', _h);
END $$;

-- 4. Cadastro para o motor: + grupo e corporativo
CREATE OR REPLACE FUNCTION public.newline_svc_clientes(_company uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, newline_private AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('codigo', codigo, 'razao', razao, 'fantasia', fantasia, 'consolidador', consolidador,
    'consolidador_nome', consolidador_nome, 'status', status, 'categoria', categoria, 'cnpj', cnpj,
    'grupo', grupo, 'corporativo', corporativo)), '[]'::jsonb)
  FROM newline_private.clientes WHERE company_id = _company;
$$;

-- 5. Faturamento por consolidador com o representante registrado na nota. Mesma base e mesma
--    regra de entrega futura de newline_svc_fat_agregado.
--    _cod_representante NULL = faturamento corporativo (todas as notas do grupo oficial);
--    informado = só as notas daquele representante (Performance comercial).
--    Cada linha de fat_itens tem um único representante: a soma por representante reconcilia com o
--    total corporativo, sem duplicidade. Código faturado sem cadastro: consolidador = o próprio
--    código, corporativo = false, sem_cadastro = true.
DROP FUNCTION IF EXISTS public.newline_svc_fat_consolidado(uuid, integer, date, date, text);
CREATE FUNCTION public.newline_svc_fat_consolidado(_company uuid, _cod_representante integer, _inicio date, _fim date, _regra text DEFAULT 'faturamento')
RETURNS TABLE (consolidador integer, cod_cliente integer, cod_representante integer, corporativo boolean, sem_cadastro boolean, competencia date, familia text, valor numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, newline_private AS $$
  WITH base AS (
    SELECT f.* FROM newline_private.fat_itens f
    WHERE f.company_id = _company
      AND (_cod_representante IS NULL OR f.cod_representante = _cod_representante)
      AND f.competencia BETWEEN date_trunc('month', _inicio)::date AND _fim AND f.ausente_na_origem_em IS NULL
  ), pares AS (
    SELECT filial, pedidos FROM newline_private.fat_itens
    WHERE company_id = _company AND entrega_futura IS NOT NULL AND ausente_na_origem_em IS NULL
    GROUP BY filial, pedidos HAVING count(DISTINCT entrega_futura) = 2
  )
  SELECT COALESCE(c.consolidador, b.cod_cliente), b.cod_cliente, b.cod_representante,
         COALESCE(c.corporativo, false), c.codigo IS NULL, b.competencia, b.familia, sum(b.valor_mercadoria)
  FROM base b
  LEFT JOIN newline_private.clientes c ON c.company_id = _company AND c.codigo = b.cod_cliente
  WHERE NOT (b.entrega_futura = CASE WHEN _regra = 'remessa' THEN 'simples_faturamento' ELSE 'remessa' END
             AND EXISTS (SELECT 1 FROM pares p WHERE p.filial = b.filial AND p.pedidos = b.pedidos))
  GROUP BY 1, 2, 3, 4, 5, 6, 7;
$$;

REVOKE ALL ON FUNCTION public.newline_svc_ingest_clientes(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.newline_svc_clientes(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.newline_svc_fat_consolidado(uuid, integer, date, date, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.newline_svc_ingest_clientes(uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.newline_svc_clientes(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.newline_svc_fat_consolidado(uuid, integer, date, date, text) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
