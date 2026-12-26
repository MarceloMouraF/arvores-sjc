"""Transforma o banco da coleta no arquivo leve que o site lê.

    python publicar.py                    usa a última atualização (01_dados/rotina/)
    python publicar.py --rodada 2026-12   usa uma coleta completa guardada em 01_dados/bruto/

Pode rodar durante a coleta: publica o que já existe e marca como prévia.
Se houver base antiga (preparar_base.py), publica junto o que mudou: comparar.py.
Em vez de repetir texto em cada árvore, guarda uma lista por coluna, o que deixa
cerca de 95 mil árvores em poucos MB (os mapas antigos tinham mais de 150 MB).
"""
import argparse
import collections
import csv
import datetime as dt
import json
import re
import sys
import unicodedata
from pathlib import Path

import comparar
import estado
from coletor import pendentes, ultimo_codigo
from comparar import data, numero

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = RAIZ / "03_site" / "dados" / "arvores.js"
# Retângulo folgado em volta do município; fora dele é erro de digitação.
LAT_MIN, LAT_MAX, LON_MIN, LON_MAX = -23.45, -22.70, -46.25, -45.60
DIA_ZERO = dt.date(2000, 1, 1)


def sem_acento(s):
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower().strip()


def nome_principal(populares):
    """'Manga, Mangueira' -> 'Mangueira'; nos demais casos, o primeiro nome."""
    nomes = [n.strip() for n in populares.split(",") if n.strip()]
    if not nomes:
        return "Sem nome popular"
    base = sem_acento(nomes[0])
    if not re.search(r"eir[ao]\b", base):
        for n in nomes[1:]:
            c = sem_acento(n)
            if c[:3] == base[:3] and re.search(r"eir[ao]$", c) and "-" not in c:
                return n
    return nomes[0]


def carregar_frutiferas():
    especies, generos = set(), set()
    with open(Path(__file__).with_name("frutiferas.csv"), encoding="utf-8") as f:
        for linha in csv.DictReader(f, delimiter=";"):
            nome = sem_acento(linha["nome_cientifico"])
            (generos if nome.endswith(" *") else especies).add(nome.removesuffix(" *"))
    return especies, generos


def carregar_origem():
    """Nome científico do cadastro -> 'n' (nativa do Brasil), 'x' (exótica) ou ''. Vem de consultar_origem.py."""
    tabela = Path(__file__).with_name("origem.csv")
    if not tabela.exists():
        return {}
    with open(tabela, encoding="utf-8-sig") as f:
        return {l["nome_cientifico"]: {"nativa": "n", "exotica": "x"}.get(l["origem"], "")
                for l in csv.DictReader(f, delimiter=";")}


def carregar_artigos():
    """Nome científico do cadastro -> artigo da Wikipédia em português. Vem de consultar_wikipedia.py."""
    tabela = Path(__file__).with_name("wikipedia.csv")
    if not tabela.exists():
        return {}
    with open(tabela, encoding="utf-8-sig") as f:
        return {l["nome_cientifico"]: l["artigo"] for l in csv.DictReader(f, delimiter=";")}


def eh_frutifera(cientificos, tabela):
    especies, generos = tabela
    nomes = [sem_acento(n) for n in cientificos.split(",")]
    return any(n in especies or n.split(" ")[0] in generos for n in nomes if n)


def apelido(cientificos):
    return re.sub(r"[^a-z0-9]+", "-", sem_acento(cientificos)).strip("-") or "sem-nome"


def posicao(ficha):
    """Micrograus a partir do canto do município, ou (None, None) se for inválida."""
    c = comparar.coord(ficha)
    if not c or not (LAT_MIN < c[0] < LAT_MAX and LON_MIN < c[1] < LON_MAX):
        return None, None
    return round((c[0] - LAT_MIN) * 1e6), round((c[1] - LON_MIN) * 1e6)


def medidas(ficha):
    """Tronco em cm, altura em dm e vistoria em dias desde 2000."""
    d, h, t = numero(ficha["dap"]), numero(ficha["altura"]), data(ficha["data_coleta"])
    return (None if d is None else int(d) if d == int(d) else d,
            None if h is None else round(h * 10),
            (t - DIA_ZERO).days if t else None)


def diferencas(ids):
    return [b - a for a, b in zip([0, *ids], ids)]


def montar_mudancas(base, situacao, fichas, ordem, nova_especie, rodada, saidas):
    """O que saiu, o que é novo e as contas por espécie e região. `saidas`: {código: mês em que se notou}."""
    antigas, atuais = comparar.classificar(base, situacao, fichas)
    # Nome antigo -> espécie atual: o mesmo par, o mesmo científico ou um nome em comum.
    por_cient, por_nome, cache = {}, {}, {}
    for (cient, _), i in ordem.items():     # da mais comum para a menos comum
        por_cient.setdefault(cient, i)
        for n in comparar.nomes(cient):
            por_nome.setdefault(n, i)

    def especie(ficha):
        par = (ficha["nome_cientifico"], ficha["nome_popular"])
        if par not in cache:
            achada = ordem.get(par, por_cient.get(par[0]))
            if achada is None:
                achada = next((por_nome[n] for n in sorted(comparar.nomes(par[0])) if n in por_nome), None)
            cache[par] = nova_especie(*par) if achada is None else achada
        return cache[par]

    regioes = sorted({b["regiao"] for b in base.values()} - {""})
    conf_e, conf_r = collections.Counter(), collections.Counter()
    col = {k: [] for k in ("lat", "lon", "e", "d", "h", "t", "fo", "r", "m", "c", "q", "a")}
    conf_q = [0, 0]                 # conferidas: consultadas antes em 2024, em 2025
    ids, curtos = [], 0             # curtos: a vistoria da árvore que ficou com o código encurta o período
    for i, r in sorted(antigas.items()):
        if r["situacao"] == "pendente":
            continue
        b = base[i]
        e, reg = especie(b), regioes.index(b["regiao"]) if b["regiao"] else -1
        conf_e[e] += 1
        conf_r[reg] += 1
        conf_q[b["consultada_em"] == "2025-04"] += 1
        if r["situacao"] == "continua":
            continue
        ids.append(i)
        notada = saidas.get(i, rodada)
        ate = comparar.periodo(b, fichas.get(i), notada)[1]
        curtos += r["situacao"] == "saiu" and ate != notada
        valores = (*posicao(b), e, *medidas(b), int(b["foto"] or 0), reg,
                   int(r["motivo"] == "codigo_reaproveitado"),
                   r.get("novo_codigo", 0), int(b["consultada_em"] == "2025-04"),
                   int(ate.replace("-", "") or 0))
        for k, v in zip(col, valores):
            col[k].append(v)
    conta = collections.Counter(r["situacao"] for r in antigas.values())
    novas = sorted(i for i, r in atuais.items() if r["situacao"] == "nova")
    return {
        "antigas": len(base), "de2024": sum(b["consultada_em"] == "2024-06" for b in base.values()),
        "continua": conta["continua"], "saiu": conta["saiu"], "troca": conta["troca"],
        "pendente": conta["pendente"],
        "novas": diferencas(novas), "col": {"id": diferencas(ids), **col},
        "regioes": regioes, "confQ": conf_q, "curtos": curtos,
        "confE": sorted(conf_e.items()), "confR": sorted((r, n) for r, n in conf_r.items() if r >= 0),
    }


def montar(db, base=None, rodada="", atualizacao=None):
    """`atualizacao` é o que estado.ler() devolve, quando os dados vêm da rotina semanal."""
    tabela, origem, artigos = carregar_frutiferas(), carregar_origem(), carregar_artigos()
    situacao, fichas = comparar.ler_coleta(db)
    linhas = list(fichas.values())
    total = ultimo_codigo(db)
    consultados = total - len(pendentes(db, 1, total))

    pares = collections.Counter((l["nome_cientifico"] or "", l["nome_popular"] or "") for l in linhas)
    ordem = {par: i for i, (par, _) in enumerate(pares.most_common())}
    usados, especies = collections.Counter(), []

    def nova_especie(cient, pop):
        s = apelido(cient)
        usados[s] += 1
        especies.append({
            "s": s if usados[s] == 1 else f"{s}-{usados[s]}",
            "p": nome_principal(pop), "n": pop, "c": cient,
            "f": int(eh_frutifera(cient, tabela)), "o": origem.get(cient, ""), "w": artigos.get(cient, ""),
        })
        return len(especies) - 1

    for par in ordem:
        nova_especie(*par)

    col = {k: [] for k in ("lat", "lon", "e", "d", "h", "t", "fo", "fp")}
    padroes, laudos, na_base, sem_local = {}, {}, [], []
    for l in linhas:
        y, x = posicao(l)
        antiga = (base or {}).get(l["id"])
        if y is None and antiga and comparar.mesma_arvore(antiga, l):
            y, x = posicao(antiga)      # o portal estragou a posição; a de 2025 serve
        if y is None:
            sem_local.append(l["id"])
        fotos = json.loads(l["fotos"] or "[]")
        desloc = tuple(f - fotos[0] for f in fotos)
        valores = (y, x, ordem[(l["nome_cientifico"] or "", l["nome_popular"] or "")], *medidas(l),
                   fotos[0] if fotos else 0, padroes.setdefault(desloc, len(padroes)))
        for k, v in zip(col, valores):
            col[k].append(v)
        if l["laudos"]:
            laudos[l["id"]] = json.loads(l["laudos"])
        if "base" in (l["dap"] or ""):
            na_base.append(l["id"])
    mudancas = montar_mudancas(base, situacao, fichas, ordem, nova_especie, rodada, (atualizacao or {}).get("saidas", {})) if base else None
    return {
        "gerado": atualizacao["data"] if atualizacao else dt.date.today().isoformat(), "rodada": rodada,
        "semanal": bool(atualizacao),
        "consultados": consultados, "total": total, "completa": consultados == total,
        "lat0": LAT_MIN, "lon0": LON_MIN,
        "especies": especies, "col": {"id": diferencas(list(fichas)), **col},
        "padroes": [list(p) for p in padroes],
        "laudos": laudos, "base": na_base, "mudancas": mudancas,
    }, sem_local


def main():
    p = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--rodada")
    a = p.parse_args()
    db, rodada = comparar.abrir_coleta(a.rodada)
    if not db:
        print("nenhuma coleta encontrada em", comparar.BRUTO)
        return 1
    base = comparar.ler_base() if comparar.BASE.exists() else None
    gravar(*montar(db, base, rodada, None if a.rodada or not estado.existe() else estado.ler()))
    return 0


def gravar(dados, sem_local):
    SAIDA.parent.mkdir(parents=True, exist_ok=True)
    corpo = json.dumps(dados, ensure_ascii=False, separators=(",", ":"))
    SAIDA.write_text(f"window.SJC_DADOS={corpo};\n", encoding="utf-8")
    n = len(dados["col"]["id"])
    print(f"{n} árvores, {len(dados['especies'])} espécies, "
          f"{SAIDA.stat().st_size/1e6:.2f} MB, "
          f"{'coleta completa' if dados['completa'] else 'prévia'}")
    m = dados["mudancas"]
    if m:
        print(f"mudanças: continuam {m['continua']}, saíram {m['saiu']}, possível troca {m['troca']}, "
              f"novas {len(m['novas'])}, pendentes {m['pendente']}")
    else:
        print("sem comparação: falta", comparar.BASE.name, "(rode preparar_base.py)")
    if sem_local:
        print(f"fora do mapa por coordenada ausente ou inválida: {len(sem_local)} "
              f"(ex.: {sem_local[:8]})")


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
