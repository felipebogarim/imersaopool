# Levantamento das metas Newline (somente leitura)

Três extrações (`01_clientes.sql`, `02_ciclos.sql`, `03_itens.sql`), cada uma um único `SELECT`, e o
gerador `gerar_planilha.py`, que monta a planilha com as regras do app (hierarquia de
`src/lib/metas-hierarquia.ts`, ciclo usado pela Performance de
`src/lib/performance-newline-metas-aplicaveis.ts`, categoria oficial de
`src/lib/categoria-oficial-fonte.ts`). Nenhuma consulta grava; nenhum dado sai do banco além dos
campos listados (sem CNPJ, e-mail, telefone ou comentários livres).

- Pelo canal de auditoria: `scripts/orca-auditor/levantamento-metas/extrair.sh [AAAA-MM]`.
- Sem o canal: rodar cada SQL no SQL Editor, exportar CSV com os nomes `01_clientes.csv`,
  `02_ciclos.csv`, `03_itens.csv` numa pasta e executar
  `gerar_planilha.py <pasta> <saida.xlsx> --competencia AAAA-MM` (Python com openpyxl).

A planilha contém dados comerciais: fica fora do repositório (`~/.local/state/poolflux/`).
