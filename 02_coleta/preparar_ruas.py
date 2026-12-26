"""Transforma o que baixar_ruas.py e preparar_altitude.py trouxeram na malha de ruas que a página de rotas usa.

    python preparar_ruas.py

Gera 03_site/dados/ruas.js com esquinas, trechos entre elas (com altitude e nome) e praças.
Só entram ruas por onde se pode andar e que ficam perto de alguma árvore do cadastro.
"""
import gzip
import json
import math
import re
import sys
from collections import Counter, defaultdict

import numpy as np
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import polygonize, unary_union

from baixar_ruas import BRUTO, RAIZ, sqlite3

SAIDA = RAIZ / "03_site" / "dados" / "ruas.js"
LAT0, LON0 = -23.0, -46.0
MY, MX = 110_770.0, 111_320.0 * math.cos(math.radians(23.2))  # metros por grau
LONGE = 700      # ruas a mais disto de qualquer árvore ficam de fora
TRECHO = 130     # trechos maiores são divididos, para a rota poder começar no meio do quarteirão

# Tipos de caminho. O site usa isto para preferir ruas calmas e evitar rodovias.
RUA, CALCADAO, AVENIDA, RODOVIA, TRILHA, ESCADA, SERVICO = range(7)
CLASSE = {"footway": CALCADAO, "pedestrian": CALCADAO, "cycleway": CALCADAO, "steps": ESCADA,
          "track": TRILHA, "path": TRILHA, "bridleway": TRILHA, "service": SERVICO,
          "primary": AVENIDA, "secondary": AVENIDA, "secondary_link": AVENIDA, "primary_link": RODOVIA}
PODE = {"yes", "designated", "permissive"}
NAO_PODE = {"private", "privae", "no", "customers", "delivery"}


def classe(t):
    """Tipo do caminho, ou None quando não dá para passar a pé."""
    via, pe = t["highway"], t.get("foot")
    if pe in NAO_PODE or t.get("access") in NAO_PODE and pe not in PODE:
        return None
    if via in ("trunk", "trunk_link") and pe not in PODE:
        return None
    if t.get("service") in ("parking_aisle", "driveway", "drive-through", "estacionamento") and pe not in PODE:
        return None
    if re.search(r"Presidente Dutra|Carvalho Pinto|Governador", t.get("name", "")) and via in ("primary", "trunk"):
        return None
    if re.match(r"Rodovia|Estrada", t.get("name", "")) and via in ("primary", "secondary") and "sidewalk" not in t:
        return RODOVIA
    if t.get("sidewalk") in ("no", "none") and via in ("primary", "secondary"):
        return RODOVIA
    return CLASSE.get(via, RUA)


class Altitude:
    """Altitude do chão em qualquer ponto. A grade vem de preparar_altitude.py."""
    def __init__(self):
        d = np.load(BRUTO / "altitude_fina.npz")
        self.passo = float(d["passo"])
        self.grades = [(d[f"z{i}"] / float(d["escala"]), *d[f"canto{i}"]) for i in range(sum(k[0] == "z" for k in d.files))]

    def __call__(self, la, lo):
        for z, n, o in self.grades:
            r, c = (n - la) / self.passo, (lo - o) / self.passo
            if 0 <= r < z.shape[0] - 1 and 0 <= c < z.shape[1] - 1:
                i, j = int(r), int(c)
                a, b = r - i, c - j
                return float(z[i, j] * (1 - a) * (1 - b) + z[i + 1, j] * a * (1 - b) + z[i, j + 1] * (1 - a) * b + z[i + 1, j + 1] * a * b)
        return None


def metros(p, q):
    return math.hypot((p[0] - q[0]) * MY, (p[1] - q[1]) * MX)


def xy(la, lo):
    return (lo - LON0) * MX, (la - LAT0) * MY


def ler_arvores():
    banco = sorted(BRUTO.glob("coleta_*.sqlite"))[-1]
    db = sqlite3.connect(f"file:{banco.as_posix()}?mode=ro", uri=True)
    r = []
    for la, lo in db.execute("select latitude, longitude from ficha where latitude <> ''"):
        try:
            r.append(xy(float(la.replace(",", ".")), float(lo.replace(",", "."))))
        except ValueError:
            pass
    return np.array(r)


def municipio():
    t = (RAIZ / "03_site" / "dados" / "lugares.js").read_text(encoding="utf-8")
    d = json.loads(t[t.index("{"):].rstrip().rstrip(";"))
    ps = []
    for r in d["regioes"]:
        for p in r["poligonos"]:
            c = np.cumsum(np.array(p[0]).reshape(-1, 2), axis=0) / 1e5
            ps.append(Polygon([xy(-23 + y, -46 + x) for x, y in c]).buffer(0))
    return unary_union(ps).buffer(60)


def malha(nos, vias, perto, alt):
    """Junta os pontos em trechos entre esquinas. Devolve pontos, trechos e nomes."""
    altura, elos, sabidos = {}, [], {}

    def vale(n):
        if n not in sabidos:
            sabidos[n] = perto(nos[n]) and alt(*nos[n]) is not None
        return sabidos[n]
    for v in vias:
        ids = [i for i in v["nodes"] if i in nos]
        c = classe(v["tags"])
        if c is None or len(ids) < 2:
            continue
        # Em ponte e viaduto o satélite vê o rio ou a rua de baixo: a altitude vai reta de ponta a ponta.
        if v["tags"].get("bridge") not in (None, "no"):
            a, b = alt(*nos[ids[0]]), alt(*nos[ids[-1]])
            if a is not None and b is not None:
                feito, tudo = 0, sum(metros(nos[p], nos[q]) for p, q in zip(ids, ids[1:])) or 1
                for p, q in zip(ids, ids[1:-1]):
                    feito += metros(nos[p], nos[q])
                    altura[q] = a + (b - a) * feito / tudo
        nome = v["tags"].get("name", "").strip()
        for p, q in zip(ids, ids[1:]):
            if p != q and vale(p) and vale(q):
                elos.append((p, q, c, nome))
    viz = defaultdict(list)
    for k, (p, q, _, _) in enumerate(elos):
        viz[p].append(k)
        viz[q].append(k)
    esquina = {n for n in viz if len(viz[n]) != 2 or elos[viz[n][0]][2:] != elos[viz[n][1]][2:]}
    feitos, trechos = set(), []

    def seguir(n, k):
        cam, (_, _, c, nome) = [n], elos[k]
        while True:
            feitos.add(k)
            p, q = elos[k][:2]
            n = q if n == p else p
            cam.append(n)
            if n in esquina or n == cam[0]:
                return cam, c, nome
            k = next((x for x in viz[n] if x not in feitos), None)
            if k is None:
                return cam, c, nome

    for n in list(esquina) + list(viz):  # a segunda passada pega as voltas fechadas sem esquina
        for k in viz[n]:
            if k not in feitos:
                trechos.append(seguir(n, k))

    pontos = {}
    for n in viz:
        a = altura.get(n)
        pontos[n] = (*nos[n], a if a is not None else alt(*nos[n]))
    pedacos, novo = [], -1
    for cam, c, nome in trechos:
        pts = [pontos[cam[0]]]
        ids = [cam[0]]
        for p, q in zip(cam, cam[1:]):  # retas longas ganham pontos no meio, para o perfil de altitude
            d, u, v = metros(pontos[p], pontos[q]), pontos[p], pontos[q]
            m = max(1, round(d / 40))
            for i in range(1, m):
                f = i / m
                la, lo = u[0] + (v[0] - u[0]) * f, u[1] + (v[1] - u[1]) * f
                ponte = p in altura or q in altura
                pts.append((la, lo, u[2] + (v[2] - u[2]) * f if ponte else alt(la, lo)))
                ids.append(novo)
                novo -= 1
            pts.append(v)
            ids.append(q)
        total = sum(metros(a, b) for a, b in zip(pts, pts[1:]))
        partes = max(1, math.ceil(total / TRECHO), 2 if cam[0] == cam[-1] else 1)
        ini, soma, corte = 0, 0, 1
        for i in range(1, len(pts)):
            soma += metros(pts[i - 1], pts[i])
            if i == len(pts) - 1 or corte < partes and soma >= total * corte / partes:
                pedacos.append((ids[ini:i + 1], pts[ini:i + 1], c, nome))
                ini = i
                while soma >= total * corte / partes and corte < partes:
                    corte += 1
    return pedacos


def ligados(pedacos, minimo=200):
    """Só fica o que dá para alcançar a pé: tira pedaços soltos da malha."""
    pai = {}

    def raiz(a):
        while pai.setdefault(a, a) != a:
            pai[a] = pai[pai[a]]
            a = pai[a]
        return a
    for ids, *_ in pedacos:
        pai[raiz(ids[0])] = raiz(ids[-1])
    n = Counter(raiz(a) for a in list(pai))
    print("grupos ligados:", n.most_common(6))
    return [p for p in pedacos if n[raiz(p[0][0])] >= minimo]


def limpar_nome(n):
    n = re.sub(r"\s+", " ", re.sub(r"[.]+(?=\s|$)", lambda m: m[0], n)).strip(" .")
    n = re.sub(r"^pra[cç]a\b\.?", "Praça", n, flags=re.I)
    if re.match(r"(area|área) (verde|de lazer)$|rotat|bifurca|estacion|planta|quadra$|green$|goroteiro|p[aá]tio|parque$|area$|pracinha$|luiz$", n, re.I):
        return ""
    return n[:1].upper() + n[1:]


def pracas(elementos, arvores, cidade, linhas, nomes_linha):
    formas = defaultdict(list)
    soltas = []
    for e in elementos:
        if e.get("tags", {}).get("access") in ("private", "no"):
            continue
        if e["type"] == "way" and "geometry" in e:
            contornos = [e["geometry"]]
        elif e["type"] == "relation":  # o contorno vem em pedaços, que precisam ser emendados
            contornos = [m["geometry"] for m in e.get("members", []) if m.get("role") == "outer" and m.get("geometry")]
        else:
            continue
        ls = [LineString([xy(p["lat"], p["lon"]) for p in a if p]) for a in contornos if len(a) > 1]
        ps = [p.buffer(0) for p in polygonize(unary_union(ls))] if ls else []
        g = unary_union(ps) if ps else None
        if g is None or g.is_empty or g.area < 150 or not cidade.contains(g.representative_point()):
            continue
        nome = limpar_nome(e.get("tags", {}).get("name", ""))
        (formas[nome] if nome else soltas).append(g)
    juntas = []
    for nome, gs in formas.items():  # a mesma praça aparece em vários pedaços
        while gs:
            g = gs.pop()
            while True:
                pertos = [x for x in gs if x.distance(g) < 120]
                if not pertos:
                    break
                gs = [x for x in gs if x.distance(g) >= 120]
                g = unary_union([g, *pertos])
            juntas.append((nome, g))
    com_nome = STRtree([g for _, g in juntas]) if juntas else None
    for g in soltas:  # sem nome e encostada numa com nome: é a mesma área desenhada duas vezes
        if com_nome is None or not any(juntas[i][1].intersection(g).area > .5 * g.area for i in com_nome.query(g)):
            juntas.append(("", g))
    pts = STRtree([Point(p) for p in arvores])
    ruas = STRtree(linhas)
    r = []
    for nome, g in juntas:
        n = len(pts.query(g.buffer(4), predicate="contains"))
        if not nome and n < 5 or n == 0 and g.area < 800:
            continue
        rua = ""
        if not nome:
            cand = [(linhas[i].distance(g), nomes_linha[i]) for i in ruas.query(g.buffer(60)) if nomes_linha[i]]
            rua = min(cand)[1] if cand else ""
        r.append({"n": nome or (f"Área verde na {rua}" if rua else "Área verde"), "s": int(not nome), "q": n, "g": g})
    r.sort(key=lambda p: -p["q"])
    return r


def codar_aneis(g):
    g = g.simplify(2.5)
    s = []
    for p in getattr(g, "geoms", [g]):
        a, ant = [], (0, 0)
        for x, y in list(p.exterior.coords)[:-1]:
            q = round(x / MX * 1e5), round(y / MY * 1e5)
            a += [q[0] - ant[0], q[1] - ant[1]]
            ant = q
        s.append(a)
    return s


def main():
    d, parques = (json.load(gzip.open(BRUTO / f"{n}.json.gz", "rt", encoding="utf-8")) for n in ("osm_ruas", "osm_pracas"))
    nos = {e["id"]: (e["lat"], e["lon"]) for e in d["elements"] if e["type"] == "node"}
    vias = [e for e in d["elements"] if e["type"] == "way" and "nodes" in e and "highway" in e.get("tags", {})]
    arvores = ler_arvores()
    cel = {(int(x // LONGE), int(y // LONGE)) for x, y in arvores}
    grade = defaultdict(list)
    for x, y in arvores:
        grade[int(x // 100), int(y // 100)].append((x, y))
    todas = STRtree([box(i * 100, j * 100, i * 100 + 100, j * 100 + 100) for i, j in grade])

    def perto(p):
        x, y = xy(*p)
        i, j = int(x // LONGE), int(y // LONGE)
        if not any((i + a, j + b) in cel for a in (-1, 0, 1) for b in (-1, 0, 1)):
            return False
        return len(todas.query(Point(x, y), predicate="dwithin", distance=LONGE)) > 0
    pedacos = ligados(malha(nos, vias, perto, Altitude()))
    linhas = [LineString([xy(p[0], p[1]) for p in pts]) for _, pts, _, _ in pedacos]
    ps = pracas(parques["elements"], arvores, municipio(), linhas, [p[3] for p in pedacos])

    # Esquinas em ordem geográfica: vizinhas ficam com números próximos e as diferenças, pequenas.
    pos = {}
    for ids, pts, _, _ in pedacos:
        pos[ids[0]], pos[ids[-1]] = pts[0], pts[-1]
    ordem = sorted(pos, key=lambda n: (int(pos[n][0] * 250), pos[n][1]))
    num = {n: i for i, n in enumerate(ordem)}
    nomes = [""] + [n for n, _ in Counter(p[3] for p in pedacos if p[3]).most_common()]
    inome = {n: i for i, n in enumerate(nomes)}

    def q(p):
        return round((p[1] - LON0) * 1e5), round((p[0] - LAT0) * 1e5), round(p[2] * 10)
    nx, ny, nz, ant = [], [], [], (0, 0, 0)
    for n in ordem:
        c = q(pos[n])
        nx.append(c[0] - ant[0]); ny.append(c[1] - ant[1]); nz.append(c[2] - ant[2])
        ant = c
    pedacos.sort(key=lambda p: num[p[0][0]])
    ea, eb, ec, en, ek, eg, ult = [], [], [], [], [], [], 0
    for ids, pts, c, nome in pedacos:
        a, b = num[ids[0]], num[ids[-1]]
        ea.append(a - ult); eb.append(b - a); ec.append(c); en.append(inome[nome]); ek.append(len(pts) - 2)
        ult = a
        ant = q(pts[0])
        for p in pts[1:-1]:
            v = q(p)
            eg += [v[0] - ant[0], v[1] - ant[1], v[2] - ant[2]]
            ant = v
    saida = {"data": d["osm3s"]["timestamp_osm_base"][:10], "nx": nx, "ny": ny, "nz": nz, "ea": ea, "eb": eb, "ec": "".join(map(str, ec)),
             "en": en, "ek": ek, "eg": eg, "nomes": nomes, "pracas": [{"n": p["n"], "s": p["s"], "q": p["q"], "g": codar_aneis(p["g"])} for p in ps]}
    SAIDA.write_text("window.SJC_RUAS=" + json.dumps(saida, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    km = sum(l.length for l in linhas) / 1000
    print(f"{len(ordem)} esquinas, {len(pedacos)} trechos, {km:.0f} km, {len(nomes)-1} nomes de rua, "
          f"{len(ps)} praças ({sum(not p['s'] for p in ps)} com nome, {sum(p['q'] for p in ps)} árvores), {SAIDA.stat().st_size/1e6:.2f} MB")
    print("km por tipo:", {k: round(sum(l.length for l, p in zip(linhas, pedacos) if p[2] == k) / 1000) for k in range(7)})
    tr = STRtree(linhas)
    d20 = tr.query_nearest([Point(p) for p in arvores], return_distance=True, all_matches=False)[1]
    print("árvores a até 20 m de um caminho:", f"{(d20 <= 20).mean():.1%}", "até 30 m:", f"{(d20 <= 30).mean():.1%}")


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    main()
