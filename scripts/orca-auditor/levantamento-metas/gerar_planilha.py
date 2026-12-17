#!/usr/bin/env python3
"""Levantamento das metas Newline (somente leitura): monta a planilha a partir das 3 extrações.

Entrada: pasta com clientes, ciclos e itens em .json (saída do consultar.mjs --saida) ou .csv
(exportação do SQL Editor), com os nomes 01_clientes / 02_ciclos / 03_itens.
Uso: gerar_planilha.py <pasta> <saida.xlsx> [--competencia AAAA-MM]

Regras reproduzidas do app (não inventa valores; o que não pode ser determinado vira exceção):
- hierarquia: src/lib/metas-hierarquia.ts (gestor/representante > IA registrada > mínimo em massa >
  padrão salvo; em cada nível a versão mais recente com vigente_desde <= mês; dois itens do mesmo
  nível no mesmo mês = sem meta);
- ciclo usado pela Performance: src/lib/performance-newline-metas-aplicaveis.ts e
  performance-newline-metas-oficiais.ts (vínculo confirmado, cadastro com código ERP presente na
  base Newline, carteira = consolidador, exatamente um ciclo vigente por carteira, itens a partir do
  mês de início do ciclo, valor > 0);
- categoria oficial: src/lib/categoria-oficial-fonte.ts (ERP do consolidador > cadastro PoolFlux;
  o histórico formal de decisões ainda não existe no banco).
"""
import csv
import json
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

FAMILIAS = [
    "DECOR NEWLINE",
    "DECOR STUDIO",
    "SISTEMAS E MÓDULOS",
    "PRO LED",
    "PRO LAMP",
    "PERFIL",
    "FITAS E FONTES",
]
ORDEM = ["gestor", "ia", "minimo_massa", "padrao"]
ROTULO_CLASSE = {
    "gestor": "gestor",
    "ia": "IA registrada",
    "minimo_massa": "mínimo provisório",
    "padrao": "padrão salvo",
    "desconhecida": "origem desconhecida",
}


def norm(s):
    s = unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", s).strip().upper()


FAM_NORM = {norm(f): f for f in FAMILIAS}


def ler(pasta, nome):
    for ext in ("json", "csv"):
        p = Path(pasta) / f"{nome}.{ext}"
        if not p.exists():
            continue
        if ext == "json":
            r = json.loads(p.read_text())
            if r.get("status") != 200:
                sys.exit(f"{p}: extração com erro ({r.get('error')})")
            if r.get("truncado"):
                sys.exit(f"{p}: resultado truncado; divida a extração")
            return r["linhas"]
        with p.open(newline="", encoding="utf-8-sig") as f:
            return [{k: (v if v != "" else None) for k, v in row.items()} for row in csv.DictReader(f)]
    sys.exit(f"faltando {nome}.json ou {nome}.csv em {pasta}")


def booleano(v):
    return v is True or str(v).lower() in ("true", "t", "1")


def numero(v):
    if v is None or v == "":
        return None
    try:
        return float(v)
    except ValueError:
        return None


mes = lambda d: str(d)[:7]  # noqa: E731  AAAA-MM


def brl(v):
    return "—" if v is None else f"{v:,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")


def meses(ini, fim):
    y, m = map(int, ini.split("-"))
    out = []
    while f"{y:04d}-{m:02d}" <= fim:
        out.append(f"{y:04d}-{m:02d}")
        m += 1
        if m > 12:
            y, m = y + 1, 1
    return out


CATS = ["Black", "Gold", "Silver"]


def categoria(v):
    n = str(v or "").strip().lower()
    if not n:
        return None
    for c in CATS:
        if c.lower() == n:
            return c
    for c in CATS:
        if re.search(rf"\b{c.lower()}\b", n):
            return c
    return None


def classe(item):
    o = item["origem"]
    if o in ("gestor", "representante"):
        return "gestor"
    if o == "ia":
        return "minimo_massa" if item["marca"] == "minimo_massa" else "ia"
    if o == "padrao":
        return "padrao"
    return "desconhecida"


def rotulo_origem(item):
    if item["origem"] == "representante":
        return "representante adotado"
    if item["origem"] == "ia" and item["marca"] == "convite_massa":
        return "IA registrada (convite em massa)"
    if item["origem"] == "ia" and item["marca"] != "minimo_massa":
        return "IA registrada (painel)"
    return ROTULO_CLASSE[classe(item)]


def hierarquia(itens, comp, incluir_padrao=True):
    """(item, classe) aplicado no mês; ('conflito', classe) se dois do mesmo nível no mesmo mês."""
    vig = [i for i in itens if i["meta"] is not None and mes(i["vigente_desde"]) <= comp]
    for c in ORDEM if incluir_padrao else ORDEM[:3]:
        nivel = sorted((i for i in vig if i["classe"] == c), key=lambda i: i["vigente_desde"], reverse=True)
        if len(nivel) > 1 and mes(nivel[0]["vigente_desde"]) == mes(nivel[1]["vigente_desde"]):
            return "conflito", c
        if nivel:
            return nivel[0], c
    return None, None


def main():
    args = sys.argv[1:]
    comp = date.today().strftime("%Y-%m")
    if "--competencia" in args:
        k = args.index("--competencia")
        comp = args[k + 1]
        del args[k : k + 2]
    pasta, saida = args
    clientes = ler(pasta, "01_clientes")
    ciclos = ler(pasta, "02_ciclos")
    itens = ler(pasta, "03_itens")

    # ---------- normalização ----------
    cad = {c["client_id"]: c for c in clientes}
    for c in clientes:
        c["ativo_carteira"] = (c["status_cadastro"] == "ativo") and booleano(c["representante_ativo_integracao"])
        erp = categoria(c["categoria_erp_consolidador"])
        pf = categoria(c["categoria_cadastro_poolflux"])
        c["categoria_oficial"] = erp or pf
        c["categoria_fonte"] = "ERP do consolidador" if erp else ("cadastro PoolFlux" if pf else "sem categoria oficial")
        c["categoria_divergente"] = bool(erp and pf and erp != pf)
        cod = str(c["codigo_erp"] or "").strip()
        c["cod_valido"] = cod.isdigit() and 0 < int(cod) < 10**9
        c["no_newline"] = c["cod_newline"] is not None and c["consolidador"] is not None
        c["carteira"] = f"erp:{int(float(c['consolidador']))}" if c["no_newline"] else None

    cic = {}
    for c in ciclos:
        c["ini"], c["fim_m"] = mes(c["inicio"]), mes(c["fim"])
        c["vinc"] = booleano(c["vinculo_confirmado"])
        c["vigente"] = c["ini"] <= comp <= c["fim_m"]
        c["cad"] = cad.get(c["client_id"]) if c["client_id"] else None
        # carteira da Performance: só com vínculo confirmado a cadastro com código na base Newline
        c["carteira"] = c["cad"]["carteira"] if (c["vinc"] and c["cad"]) else None
        c["itens"] = []
        cic[c["ciclo_id"]] = c
    for i in itens:
        i["meta"] = numero(i["meta_mensal"])
        i["marca"] = i.get("marca")
        i["classe"] = classe(i)
        i["fam"] = FAM_NORM.get(norm(i["familia"]))
        i["ciclo"] = cic.get(i["ciclo_id"])
        if i["ciclo"]:
            i["ciclo"]["itens"].append(i)

    # entidade "cliente": o cadastro; ciclo sem cadastro fica como entidade própria (nunca por nome)
    def chave_cliente(c):
        return ("cad", c["client_id"]) if c["client_id"] else ("sem_cadastro", c["cliente_key"])

    ciclos_por_cliente = defaultdict(list)
    for c in ciclos:
        ciclos_por_cliente[chave_cliente(c)].append(c)
    vig_por_carteira = Counter(c["carteira"] for c in ciclos if c["vigente"] and c["carteira"])

    excecoes = []

    def exc(tipo, ciclo=None, cliente=None, familia=None, detalhe=""):
        cl = cliente or (ciclo["cad"] if ciclo else None)
        excecoes.append(
            {
                "tipo": tipo,
                "representante": (ciclo or {}).get("representante") or (cl or {}).get("representante"),
                "cliente": (cl or {}).get("cliente") or (ciclo or {}).get("razao_social"),
                "cod_newline": (cl or {}).get("cod_newline"),
                "ciclo": f"{ciclo['ini']} a {ciclo['fim_m']}" if ciclo else None,
                "familia": familia,
                "detalhe": detalhe,
                "ciclo_id": (ciclo or {}).get("ciclo_id"),
            }
        )

    # ---------- por ciclo × família ----------
    aplicada = {}  # (ciclo_id, familia) -> dict
    for c in ciclos:
        fams = defaultdict(list)
        for i in c["itens"]:
            if not i["fam"]:
                exc("Família fora das 7 oficiais", c, familia=i["familia"], detalhe=f"item {i['item_id']}")
                continue
            if mes(i["vigente_desde"]) < c["ini"]:
                exc("Vigência anterior ao início do ciclo (ignorada pela Performance)", c, familia=i["fam"],
                    detalhe=f"vigente_desde {i['vigente_desde']}, ciclo inicia {c['inicio']}")
                i["fora_ciclo"] = True
                continue
            if mes(i["vigente_desde"]) > c["fim_m"]:
                exc("Vigência posterior ao fim do ciclo", c, familia=i["fam"], detalhe=f"vigente_desde {i['vigente_desde']}")
            if i["classe"] == "desconhecida":
                exc("Origem desconhecida", c, familia=i["fam"], detalhe=f"origem '{i['origem']}'")
            fams[i["fam"]].append(i)
        for fam, lst in fams.items():
            # duplicidades: mesmo nível e mesmo mês
            grupos = Counter((i["classe"], mes(i["vigente_desde"])) for i in lst if i["meta"] is not None)
            for (cl, m), n in grupos.items():
                if n > 1:
                    vals = sorted({i["meta"] for i in lst if i["classe"] == cl and mes(i["vigente_desde"]) == m})
                    exc("Meta duplicada ou conflitante (mesmo nível e mês)", c, familia=fam,
                        detalhe=f"{n} registros {ROTULO_CLASSE[cl]} em {m}; valores {vals}")
            # série mensal pela hierarquia (regra atual) dentro do ciclo
            serie = {}
            for m in meses(c["ini"], c["fim_m"]):
                it, cl = hierarquia(lst, m)
                serie[m] = None if it in (None, "conflito") else it["meta"]
            mudancas = [m for a, m in zip(list(serie), list(serie)[1:]) if serie[a] != serie[m] and serie[a] is not None]
            if mudancas:
                exc("Mudança de meta dentro do ciclo", c, familia=fam,
                    detalhe="; ".join(f"{m}: {brl(serie[ant])} → {brl(serie[m])}"
                                      for ant, m in zip(list(serie), list(serie)[1:]) if m in mudancas))
            it, cl = hierarquia(lst, comp) if c["vigente"] else (None, None)
            vig = [i for i in lst if i["meta"] is not None and mes(i["vigente_desde"]) <= comp]
            recente = max(vig, key=lambda i: (i["vigente_desde"], str(i["created_at"]))) if vig else None
            aplicada[(c["ciclo_id"], fam)] = {
                "item": it if it != "conflito" else None,
                "conflito": it == "conflito",
                "classe": cl,
                "recente": recente if c["vigente"] else None,
                "serie": serie,
                "mudancas": mudancas,
                "itens": lst,
            }

    # ---------- Performance: usa o ciclo? ----------
    def motivo_performance(c):
        if not c["vigente"]:
            return "ciclo fora da competência"
        if not c["client_id"]:
            return "ciclo sem cadastro vinculado"
        if not c["vinc"]:
            return "vínculo não confirmado"
        if not c["cad"]:
            return "cadastro não encontrado na empresa"
        if not c["cad"]["cod_valido"]:
            return "cadastro sem código ERP válido"
        if not c["cad"]["no_newline"]:
            return "código ERP ausente da base Newline"
        if vig_por_carteira[c["carteira"]] != 1:
            return f"{vig_por_carteira[c['carteira']]} ciclos vigentes no mesmo grupo consolidador"
        return None

    for c in ciclos:
        c["motivo_perf"] = motivo_performance(c)
        if c["vigente"] and c["cad"] and c["cad"]["representative_id"] and c["representative_id"] != c["cad"]["representative_id"]:
            exc("Representante do ciclo diferente do representante do cadastro", c,
                detalhe=f"ciclo: {c['representante']}; cadastro: {c['cad']['representante']}")
        if c["vigente"] and not c["vinc"]:
            exc("Ciclo vigente sem vínculo confirmado", c, detalhe="a Performance não usa as metas deste ciclo")
        elif c["vigente"] and c["motivo_perf"] and c["motivo_perf"] not in ("vínculo não confirmado",):
            exc("Ciclo vigente não utilizado pela Performance", c, detalhe=c["motivo_perf"])

    for k, lst in ciclos_por_cliente.items():
        v = [c for c in lst if c["vigente"]]
        if len(v) > 1:
            exc("Cliente com mais de um ciclo vigente", v[0],
                detalhe="; ".join(f"{c['ini']} a {c['fim_m']} ({'vinculado' if c['vinc'] else 'sem vínculo'})" for c in v))
    porcart = defaultdict(list)
    for c in ciclos:
        if c["vigente"] and c["carteira"]:
            porcart[c["carteira"]].append(c)
    for cart, lst in porcart.items():
        clientes_distintos = {chave_cliente(c) for c in lst}
        if len(clientes_distintos) > 1:
            exc("Mais de um ciclo vigente no mesmo grupo consolidador", lst[0],
                detalhe=f"consolidador {cart[4:]}: " + "; ".join(sorted({(c['cad'] or {}).get('cliente') or c['razao_social'] for c in lst})))

    # diferenças cadastrada × Performance (na competência)
    for (cid, fam), a in aplicada.items():
        c = cic[cid]
        perf = None if c["motivo_perf"] or a["conflito"] or not a["item"] or not (a["item"]["meta"] > 0) else a["item"]["meta"]
        a["perf"] = perf
        if not c["vigente"] or not a["recente"]:
            continue
        cad_val = a["recente"]["meta"]
        if perf != cad_val:
            if c["motivo_perf"]:
                motivo = f"Performance não usa o ciclo ({c['motivo_perf']})"
            elif a["conflito"]:
                motivo = "registros conflitantes no mesmo nível e mês"
            elif a["item"] is not a["recente"]:
                motivo = (f"registro mais recente é {rotulo_origem(a['recente'])} ({a['recente']['vigente_desde']}), "
                          f"mas a hierarquia mantém {rotulo_origem(a['item'])} ({a['item']['vigente_desde']})")
            else:
                motivo = "valor zero ou inválido (sem meta)"
            exc("Diferença entre meta cadastrada e meta da Performance", c, familia=fam,
                detalhe=f"cadastrada {brl(cad_val)} × Performance {brl(perf)}: {motivo}")

    # ---------- consolidado por cliente ----------
    linhas_cliente = []
    entidades = {("cad", c["client_id"]): c for c in clientes}
    for k, lst in ciclos_por_cliente.items():
        if k[0] == "sem_cadastro":
            entidades[k] = None
    for k, cl in entidades.items():
        cs = ciclos_por_cliente.get(k, [])
        vig = [c for c in cs if c["vigente"]]
        ref = cl or {}
        base = {
            "representante": ref.get("representante") or (cs[0]["representante"] if cs else None),
            "cliente": ref.get("cliente") or (cs[0]["razao_social"] if cs else None),
            "cod_newline": ref.get("cod_newline"),
            "consolidador": ref.get("consolidador"),
            "consolidador_nome": ref.get("consolidador_nome"),
            "categoria": ref.get("categoria_oficial"),
            "categoria_fonte": ref.get("categoria_fonte") if cl else "sem cadastro",
            "status": ref.get("status_cadastro") if cl else "ciclo sem cadastro",
            "carteira_ativa": bool(ref.get("ativo_carteira")) if cl else booleano(cs[0]["representante_ativo_integracao"]),
            "ciclos_total": len(cs),
            "ciclos_vigentes": len(vig),
        }
        vals, origens = {}, Counter()
        situ = None
        if len(vig) == 1:
            c = vig[0]
            base["ciclo"] = f"{c['ini']} a {c['fim_m']}"
            base["vinculo"] = "confirmado" if c["vinc"] else "não confirmado"
            base["performance_usa"] = "sim" if not c["motivo_perf"] else f"não: {c['motivo_perf']}"
            for fam in FAMILIAS:
                a = aplicada.get((c["ciclo_id"], fam))
                if a and a["item"] and a["item"]["meta"] > 0:
                    vals[fam] = a["item"]["meta"]
                    origens[ROTULO_CLASSE[a["classe"]]] += 1
            situ = "com meta" if vals else "ciclo vigente sem meta aplicável"
        elif len(vig) > 1:
            base["ciclo"] = f"{len(vig)} ciclos vigentes"
            base["vinculo"] = ", ".join(sorted({'confirmado' if c['vinc'] else 'não confirmado' for c in vig}))
            base["performance_usa"] = "não determinado (mais de um ciclo vigente)"
            situ = "conflito: mais de um ciclo vigente"
        else:
            base["ciclo"] = None
            base["vinculo"] = None
            base["performance_usa"] = None
            situ = "sem ciclo vigente" if not cs else "ciclos apenas fora da competência"
        perf = [aplicada[(c["ciclo_id"], f)]["perf"] for c in vig for f in FAMILIAS if (c["ciclo_id"], f) in aplicada]
        perf = [v for v in perf if v]
        base["total_performance"] = sum(perf) if perf else None
        base.update({f: vals.get(f) for f in FAMILIAS})
        base["total"] = sum(vals.values()) if vals else None
        base["origens"] = ", ".join(f"{o}: {n}" for o, n in origens.most_common())
        base["situacao"] = situ
        linhas_cliente.append(base)
        if base["carteira_ativa"] and situ != "com meta" and cl is not None:
            exc("Cliente sem meta na competência", cliente=cl, ciclo=vig[0] if len(vig) == 1 else None, detalhe=situ)

    # ---------- planilha ----------
    wb = Workbook()
    H = Font(bold=True, color="FFFFFF")
    HF = PatternFill("solid", fgColor="1F4E78")
    MOEDA = '#,##0.00'

    def aba(titulo, cabecalho, linhas, larguras=None, moeda=()):
        ws = wb.create_sheet(titulo)
        ws.append(cabecalho)
        for cel in ws[1]:
            cel.font, cel.fill = H, HF
            cel.alignment = Alignment(wrap_text=True, vertical="top")
        for l in linhas:
            ws.append(l)
        for j, h in enumerate(cabecalho, 1):
            ws.column_dimensions[get_column_letter(j)].width = (larguras or {}).get(h, max(12, min(40, len(h) + 2)))
            if h in moeda:
                for (cel,) in ws.iter_rows(min_row=2, min_col=j, max_col=j):
                    cel.number_format = MOEDA
        ws.freeze_panes = "A2"
        if linhas:
            ws.auto_filter.ref = ws.dimensions
        return ws

    ws0 = wb.active
    ws0.title = "Resumo"

    # Metas (registros históricos)
    reg = []
    for i in itens:
        c = i["ciclo"]
        if not c:
            continue
        cl = c["cad"] or {}
        a = aplicada.get((c["ciclo_id"], i["fam"]))
        if i.get("fora_ciclo"):
            st = "ignorado: vigência antes do início do ciclo"
        elif not i["fam"]:
            st = "ignorado: família fora das 7"
        elif i["meta"] is None:
            st = "sem valor (não é decisão)"
        elif not c["vigente"]:
            st = "ciclo fora da competência" + (" (encerrado)" if c["fim_m"] < comp else " (futuro)")
        elif mes(i["vigente_desde"]) > comp:
            st = "programado (vigência futura)"
        elif a and a["item"] is i:
            st = "APLICÁVEL na competência"
        elif a and a["conflito"]:
            st = "em conflito (mesmo nível e mês)"
        elif (a and a["item"] and i["classe"] in ORDEM and a["classe"] in ORDEM
              and ORDEM.index(i["classe"]) > ORDEM.index(a["classe"])):
            st = "histórico: nível inferior ao aplicado"
        else:
            st = "histórico: substituído por versão posterior"
        reg.append([
            c["representante"], cl.get("cliente") or c["razao_social"], cl.get("cod_newline"),
            cl.get("consolidador"), cl.get("consolidador_nome"), cl.get("categoria_oficial"),
            f"{c['ini']} a {c['fim_m']}", i["fam"] or i["familia"], i["meta"], rotulo_origem(i),
            str(i["vigente_desde"])[:10], "confirmado" if c["vinc"] else "não confirmado",
            "sim" if c["vigente"] else "não", st, str(i["created_at"])[:10], i["item_id"], c["ciclo_id"],
        ])
    aba("Metas (registros)", [
        "Representante", "Cliente", "Cód. Newline", "Consolidador", "Grupo consolidador", "Categoria oficial",
        "Ciclo", "Família", "Meta mensal", "Origem", "Vigente desde", "Vínculo cliente × meta",
        f"Ciclo vigente em {comp}", f"Situação do registro em {comp}", "Registrado em", "ID item", "ID ciclo",
    ], reg, {"Cliente": 38, "Grupo consolidador": 30, f"Situação do registro em {comp}": 42, "ID item": 38, "ID ciclo": 38,
             "Representante": 26, "Origem": 28}, moeda=("Meta mensal",))

    # Consolidado por cliente
    ordem = sorted(linhas_cliente, key=lambda r: (not r["carteira_ativa"], r["representante"] or "~", r["cliente"] or ""))
    aba("Consolidado por cliente", [
        "Representante", "Cliente", "Cód. Newline", "Consolidador", "Grupo consolidador", "Categoria oficial",
        "Fonte da categoria", "Status do cadastro", "Carteira ativa", "Ciclo vigente", "Vínculo",
        *FAMILIAS, "Meta mensal total", "Total usado hoje pela Performance", "Origens aplicadas",
        "Performance usa o ciclo", "Situação",
        "Ciclos (total)", "Ciclos vigentes",
    ], [[r["representante"], r["cliente"], r["cod_newline"], r["consolidador"], r["consolidador_nome"], r["categoria"],
         r["categoria_fonte"], r["status"], "sim" if r["carteira_ativa"] else "não", r["ciclo"], r["vinculo"],
         *[r[f] for f in FAMILIAS], r["total"], r["total_performance"], r["origens"], r["performance_usa"], r["situacao"],
         r["ciclos_total"], r["ciclos_vigentes"]] for r in ordem],
        {"Cliente": 38, "Grupo consolidador": 30, "Representante": 26, "Origens aplicadas": 34,
         "Performance usa o ciclo": 40, "Situação": 32},
        moeda=(*FAMILIAS, "Meta mensal total", "Total usado hoje pela Performance"))

    # Evolução mensal (regra atual, mês a mês dentro do ciclo)
    todos_meses = sorted({m for a in aplicada.values() for m in a["serie"]})
    evo = []
    for (cid, fam), a in sorted(aplicada.items(), key=lambda kv: (cic[kv[0][0]]["representante"] or "", cic[kv[0][0]]["razao_social"] or "", kv[0][1])):
        c = cic[cid]
        vals = [v for v in a["serie"].values() if v is not None]
        evo.append([c["representante"], (c["cad"] or {}).get("cliente") or c["razao_social"], f"{c['ini']} a {c['fim_m']}", fam,
                    "sim" if len(set(vals)) <= 1 and len(vals) == len(a["serie"]) else "não",
                    len(a["mudancas"]), ", ".join(a["mudancas"]),
                    *[a["serie"].get(m) if m in a["serie"] else None for m in todos_meses]])
    aba("Evolução mensal", ["Representante", "Cliente", "Ciclo", "Família", "Mesmo valor em todos os meses",
                            "Mudanças", "Meses da mudança", *todos_meses], evo,
        {"Cliente": 36, "Representante": 24, "Mesmo valor em todos os meses": 16}, moeda=tuple(todos_meses))

    # Exceções
    aba("Exceções", ["Tipo", "Representante", "Cliente", "Cód. Newline", "Ciclo", "Família", "Detalhe", "ID ciclo"],
        [[e["tipo"], e["representante"], e["cliente"], e["cod_newline"], e["ciclo"], e["familia"], e["detalhe"], e["ciclo_id"]]
         for e in sorted(excecoes, key=lambda e: (e["tipo"], e["representante"] or "", e["cliente"] or ""))],
        {"Tipo": 46, "Cliente": 36, "Detalhe": 80, "Representante": 24, "ID ciclo": 38})

    # Totais
    ativos = [r for r in linhas_cliente if r["carteira_ativa"]]
    com_meta = [r for r in ativos if r["situacao"] == "com meta"]
    por_rep = defaultdict(lambda: [0, 0, 0.0, 0.0])
    for r in ativos:
        x = por_rep[r["representante"] or "(sem representante)"]
        x[0] += 1
        if r["situacao"] == "com meta":
            x[1] += 1
            x[2] += r["total"]
        x[3] += r["total_performance"] or 0
    ws = aba("Totais", ["Representante", "Clientes na carteira ativa", "Clientes com meta",
                        "Meta mensal total (regra comercial)", "Usado hoje pela Performance"],
             [[k, *v] for k, v in sorted(por_rep.items())], {"Representante": 30},
             moeda=("Meta mensal total (regra comercial)", "Usado hoje pela Performance"))
    por_fam = {f: sum(r[f] or 0 for r in com_meta) for f in FAMILIAS}
    por_origem = Counter()
    soma_origem = Counter()
    for (cid, fam), a in aplicada.items():
        c = cic[cid]
        if c["vigente"] and a["item"] and a["item"]["meta"] > 0:
            k = chave_cliente(c)
            if len([x for x in ciclos_por_cliente[k] if x["vigente"]]) == 1:
                ent = entidades.get(k)
                if (ent or {}).get("ativo_carteira") or (ent is None and booleano(c["representante_ativo_integracao"])):
                    por_origem[ROTULO_CLASSE[a["classe"]]] += 1
                    soma_origem[ROTULO_CLASSE[a["classe"]]] += a["item"]["meta"]
    ws.append([])
    ws.append(["Família", "Meta mensal total"])
    for f in FAMILIAS:
        ws.append([f, por_fam[f]])
    ws.append([])
    ws.append(["Origem (meta aplicada)", "Metas (cliente × família)", "Meta mensal total"])
    for o in ["gestor", "IA registrada", "mínimo provisório", "padrão salvo"]:
        ws.append([o, por_origem[o], soma_origem[o]])
    for row in ws.iter_rows(min_row=2):
        for cel in row:
            if isinstance(cel.value, float):
                cel.number_format = MOEDA
            if cel.value in ("Família", "Origem (meta aplicada)"):
                for x in row:
                    x.font = Font(bold=True)

    # Resumo
    tipos = Counter(e["tipo"] for e in excecoes)
    aplicaveis = sum(1 for r in reg if r[13] == "APLICÁVEL na competência")
    R = [
        ("Levantamento das metas Newline — somente leitura", None),
        ("Competência de referência", comp),
        ("Gerado em", date.today().isoformat()),
        (None, None),
        ("Clientes analisados (carteira ativa: cadastro ativo e representante ativo na integração)", len(ativos)),
        ("Clientes com meta na competência", len(com_meta)),
        ("Clientes sem meta na competência", len(ativos) - len(com_meta)),
        ("Meta mensal total aplicável pela regra comercial (carteira ativa)", sum(r["total"] for r in com_meta)),
        ("Meta mensal total usada hoje pela Performance (carteira ativa)", sum(r["total_performance"] or 0 for r in ativos)),
        ("Cadastros fora da carteira ativa (não somados)", len(linhas_cliente) - len(ativos)),
        (None, None),
        ("Ciclos de metas (total / vigentes na competência)", f"{len(ciclos)} / {sum(c['vigente'] for c in ciclos)}"),
        ("Registros de metas (todas as versões)", len(itens)),
        ("Registros aplicáveis na competência", aplicaveis),
        ("Registros históricos, futuros ou ignorados", len(itens) - aplicaveis),
        (None, None),
        ("Exceções por tipo", None),
        *[(f"  {t}", n) for t, n in tipos.most_common()],
        (None, None),
        ("Regras usadas", None),
        ("  Hierarquia", "gestor ou representante adotado > IA registrada > mínimo provisório > padrão salvo; em cada nível, a versão mais recente com vigência até a competência"),
        ("  Vigência", "a meta mensal vale para cada mês a partir de 'vigente desde' até nova versão; meses anteriores mantêm o valor que valia"),
        ("  Sugestões não registradas", "não são metas e não entram"),
        ("  Totais", "somam só a meta aplicável de cada cliente × família na competência; versões históricas não são somadas"),
        ("  Cliente com mais de um ciclo vigente", "não somado (conflito listado em Exceções)"),
        ("  Cliente", "cadastro PoolFlux; ciclo sem cadastro é entidade própria (nenhuma associação por nome)"),
        ("  Categoria oficial", "ERP Newline do consolidador; na falta, cadastro PoolFlux"),
        ("  Performance", "usa o ciclo só com vínculo confirmado, código ERP na base Newline e um único ciclo vigente por grupo consolidador; não verifica aqui a quantidade de linhas por grupo na tela"),
    ]
    for k, v in R:
        ws0.append([k, v])
    ws0["A1"].font = Font(bold=True, size=14)
    for row in ws0.iter_rows(min_row=2):
        if row[0].value in ("Exceções por tipo", "Regras usadas"):
            row[0].font = Font(bold=True)
        if isinstance(row[1].value, float):
            row[1].number_format = MOEDA
    ws0.column_dimensions["A"].width = 78
    ws0.column_dimensions["B"].width = 110
    wb.save(saida)
    print(f"{saida}: {len(ativos)} clientes ativos, {len(com_meta)} com meta, {len(itens)} registros, {len(excecoes)} exceções")


if __name__ == "__main__":
    main()
