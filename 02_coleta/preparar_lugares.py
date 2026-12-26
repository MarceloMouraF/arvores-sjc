"""Gera 03_site/dados/lugares.js com os limites de bairros e regiões. Roda uma vez só.

    python 02_coleta/preparar_lugares.py

Origem: setorSocioEconomico.shp e regioesGeograficas.shp, da Prefeitura, guardados em
Backup_Antigo. "Bairro" aqui é o setor socioeconômico, o mesmo recorte da coluna
bairro da tabela de 2025: são 37, e cada um reúne vários loteamentos vizinhos.
Precisa de pyogrio e shapely. O resto do projeto não precisa.
"""
import json
import re
import unicodedata
from pathlib import Path

import pyogrio
import shapely

RAIZ = Path(__file__).resolve().parent.parent
PASTA = RAIZ / "Backup_Antigo" / "05_Shapes" / "SJC"
SAIDA = RAIZ / "03_site" / "dados" / "lugares.js"
TOLERANCIA_M = 12       # some no zoom em que se escolhe um bairro
ILHA_M2 = 5_000         # sobras de desenho menores que isso não são bairro


def apelido(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def aneis(geom, para_grau):
    """Lista de polígonos; cada um é uma lista de anéis. Um anel é uma lista corrida de
    diferenças dx, dy em 1e-5 grau (1 m), a partir de -46, -23."""
    partes = [p for p in getattr(geom, "geoms", [geom]) if p.geom_type == "Polygon" and p.area > ILHA_M2]
    saida = []
    for p in sorted(partes, key=lambda p: -p.area):
        g = para_grau(p)
        saida.append([diferencas(a.coords) for a in (g.exterior, *(b for b, m in zip(g.interiors, p.interiors) if shapely.Polygon(m).area > ILHA_M2))])
    return saida


def diferencas(coords):
    x0 = y0 = 0
    r = []
    for x, y in coords:
        x, y = round((x + 46) * 1e5), round((y + 23) * 1e5)
        if r and (x, y) == (x0, y0):
            continue
        r += [x - x0, y - y0]
        x0, y0 = x, y
    return r


def main():
    bairros = pyogrio.read_dataframe(PASTA / "setorSocioEconomico.shp")
    regioes = pyogrio.read_dataframe(PASTA / "regioesGeograficas.shp")
    crs = bairros.crs
    para_grau = lambda g: bairros.iloc[:1].set_geometry([g], crs=crs).to_crs(4326).geometry.iloc[0]
    limpos = [shapely.make_valid(g) for g in bairros.geometry]
    # Simplifica as divisas juntas, para vizinhos não abrirem frestas entre si.
    simples = shapely.coverage_simplify(limpos, TOLERANCIA_M)
    dono = [max(regioes.regiao, key=lambda r: g.intersection(regioes.geometry[regioes.regiao == r].iloc[0]).area)
            for g in limpos]
    nomes = ["Centro", "Norte", "Sul", "Leste", "Oeste", "Sudeste", "São Francisco Xavier"]
    assert set(nomes) == set(regioes.regiao)

    def lugar(nome, geom, **mais):
        p = para_grau(shapely.maximum_inscribed_circle(geom, tolerance=20).centroid) if geom.geom_type == "Polygon" \
            else para_grau(shapely.maximum_inscribed_circle(max(geom.geoms, key=lambda g: g.area), tolerance=20).centroid)
        return {"nome": nome, "slug": apelido(nome), **mais,
                "rotulo": [round(p.x, 5), round(p.y, 5)], "poligonos": aneis(geom, para_grau)}

    def limpa(g):
        return shapely.union_all([p for p in shapely.get_parts(shapely.make_valid(g)) if p.geom_type == "Polygon" and p.area > ILHA_M2])

    lista_b = [lugar(n, limpa(g), regiao=nomes.index(d)) for n, g, d in zip(bairros.nome, simples, dono)]
    lista_b.sort(key=lambda b: apelido(b["nome"]))
    lista_r = []
    for i, n in enumerate(nomes):
        junto = shapely.union_all([g for g, d in zip(simples, dono) if d == n], grid_size=1)
        # Fecha as frestas de poucos metros que sobram entre bairros vizinhos.
        junto = junto.buffer(15, join_style="mitre").buffer(-15, join_style="mitre").simplify(2)
        lista_r.append(lugar(n, limpa(junto)))
    corpo = json.dumps({"regioes": lista_r, "bairros": lista_b}, ensure_ascii=False, separators=(",", ":"))
    SAIDA.write_text(f"window.SJC_LUGARES={corpo};\n", encoding="utf-8")
    pontos = sum(len(a) // 2 for l in lista_b for p in l["poligonos"] for a in p)
    print(f"{len(lista_b)} bairros, {len(lista_r)} regiões, {pontos} vértices, {SAIDA.stat().st_size/1e3:.0f} KB")


if __name__ == "__main__":
    main()
