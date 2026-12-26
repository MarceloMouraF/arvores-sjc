"""Baixa o que a página de rotas precisa: ruas, praças e parques (OpenStreetMap) e altitude.

    python baixar_ruas.py

Grava em 01_dados/bruto: osm_ruas.json.gz, osm_pracas.json.gz e altitude.npz. Depois rode preparar_ruas.py.
A altitude é do Copernicus DEM GLO-30 (30 m), lida direto do arquivo público na nuvem,
só no pedaço da cidade.
"""
import gzip
import json
import sqlite3
import struct
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib
from pathlib import Path

import numpy as np

RAIZ = Path(__file__).resolve().parent.parent
BRUTO = RAIZ / "01_dados" / "bruto"
AGENTE = {"User-Agent": "catalogo-de-arvores/1.0"}
OVERPASS = "https://overpass-api.de/api/interpreter"
MARGEM = 0.012  # cerca de 1,2 km além da última árvore
VIAS = ("residential|tertiary|secondary|primary|unclassified|living_street|pedestrian|footway|path|steps|"
        "cycleway|track|service|trunk|road|tertiary_link|secondary_link|primary_link|trunk_link|bridleway")


def caixas():
    """A cidade e o distrito de São Francisco Xavier, que fica longe, separados."""
    banco = sorted(BRUTO.glob("coleta_*.sqlite"))[-1]
    db = sqlite3.connect(f"file:{banco.as_posix()}?mode=ro", uri=True)
    pts = []
    for la, lo in db.execute("select latitude, longitude from ficha where latitude <> ''"):
        try:
            la, lo = float(la.replace(",", ".")), float(lo.replace(",", "."))
        except ValueError:
            continue
        if -23.5 < la < -22.7 and -46.3 < lo < -45.6:
            pts.append((la, lo))
    p = np.array(pts)
    grupos = [p[p[:, 0] < -23.02], p[p[:, 0] >= -23.02]]
    return [tuple(np.round([g[:, 0].min() - MARGEM, g[:, 1].min() - MARGEM,
                            g[:, 0].max() + MARGEM, g[:, 1].max() + MARGEM], 4).tolist())
            for g in grupos if len(g)]


def pedir(url, dados=None, extra=None, tentativas=4):
    for t in range(tentativas):
        try:
            return urllib.request.urlopen(
                urllib.request.Request(url, dados, {**AGENTE, **(extra or {})}), timeout=150)
        except urllib.error.HTTPError as e:
            if e.code not in (429, 504) or t == tentativas - 1:
                raise
            espera = int(e.headers.get("Retry-After") or 20 * (t + 1))
            print("servidor ocupado, espero", espera, "s", flush=True)
            time.sleep(espera)


def osm(cs):
    b = [f"({','.join(map(str, c))})" for c in cs]
    ruas = "".join(f'way["highway"~"^({VIAS})$"]{x};' for x in b)
    parques = "".join(f'way["leisure"="park"]{x};relation["leisure"="park"]{x};way["place"="square"]{x};' for x in b)
    for nome, q in (("osm_ruas", f"({ruas});out body;>;out skel qt;"), ("osm_pracas", f"({parques});out body geom;")):
        r = pedir(OVERPASS, urllib.parse.urlencode({"data": "[out:json][timeout:140];" + q}).encode()).read()
        d = json.loads(r)
        if d.get("remark"):
            raise RuntimeError(d["remark"])
        with gzip.open(BRUTO / f"{nome}.json.gz", "wt", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False)
        print(f"{nome}: {len(d['elements'])} itens, {len(r)/1e6:.1f} MB, {d['osm3s']['timestamp_osm_base']}", flush=True)


# ---------------------------------------------------------------- altitude
def trecho(url, ini, n):
    return pedir(url, extra={"Range": f"bytes={ini}-{ini + n - 1}"}).read()


TIPOS = {1: ("B", 1), 2: ("c", 1), 3: ("H", 2), 4: ("I", 4), 5: ("II", 8), 12: ("d", 8), 16: ("Q", 8)}


def abrir_cog(url):
    """Lê o cabeçalho de um GeoTIFF e devolve as etiquetas da imagem principal."""
    cab = trecho(url, 0, 65536)
    if cab[:4] != b"II*\0":
        raise ValueError("formato inesperado")
    pos, tags = struct.unpack("<I", cab[4:8])[0], {}
    for i in range(struct.unpack("<H", cab[pos:pos + 2])[0]):
        tag, tipo, n, v = struct.unpack("<HHI4s", cab[pos + 2 + 12 * i:pos + 14 + 12 * i])
        letra, tam = TIPOS.get(tipo, ("B", 1))
        ini = struct.unpack("<I", v)[0]
        bruto = v[:n * tam] if n * tam <= 4 else cab[ini:ini + n * tam] if ini + n * tam <= len(cab) else trecho(url, ini, n * tam)
        tags[tag] = bruto if letra == "c" else struct.unpack("<" + letra * n, bruto)
    return tags


def desfazer(bruto, larg, alt, preditor):
    d = np.frombuffer(zlib.decompress(bruto), np.uint8).reshape(alt, larg * 4)
    if preditor == 3:  # bytes separados por ordem de grandeza e somados
        d = np.cumsum(d, axis=1, dtype=np.uint8).reshape(alt, 4, larg)
        return d[:, ::-1].transpose(0, 2, 1).copy().view("<f4")[..., 0]
    if preditor == 2:
        return np.cumsum(d.copy().view("<u4"), axis=1, dtype=np.uint32).view("<f4")
    return d.copy().view("<f4")


def ladrilho(lat_sul, lon_oeste):
    nome = f"Copernicus_DSM_COG_10_S{-lat_sul:02d}_00_W{-lon_oeste:03d}_00_DEM"
    return f"https://copernicus-dem-30m.s3.amazonaws.com/{nome}/{nome}.tif"


def altitude(cx):
    """Grade de altitude da caixa (sul, oeste, norte, leste), juntando os arquivos de 1 grau."""
    s, o, n, l = cx
    passo = 1 / 3600
    linhas = np.arange(int(np.floor(n / passo)), int(np.ceil(s / passo)) - 1, -1)
    colunas = np.arange(int(np.floor(o / passo)), int(np.ceil(l / passo)) + 1)
    z = np.full((len(linhas), len(colunas)), np.nan, np.float32)
    baixado = 0
    for la in range(int(np.floor(s)), int(np.floor(n)) + 1):
        for lo in range(int(np.floor(o)), int(np.floor(l)) + 1):
            url = ladrilho(la, lo)
            t = abrir_cog(url)
            L, A, lb, ab = t[256][0], t[257][0], t[322][0], t[323][0]
            if t[259][0] not in (8, 32946) or t[258][0] != 32:
                raise ValueError("compressão inesperada")
            x0, y0, dx = t[33922][3], t[33922][4], t[33550][0]
            # Canto do primeiro pixel; o centro fica meio pixel para dentro.
            ci = np.round((colunas * passo - x0) / dx - .5).astype(int)
            li = np.round((y0 - linhas * passo) / dx - .5).astype(int)
            cok, lok = (ci >= 0) & (ci < L), (li >= 0) & (li < A)
            por_linha = -(-L // lb)
            for tl in sorted(set(li[lok] // ab)):
                for tc in sorted(set(ci[cok] // lb)):
                    k = tl * por_linha + tc
                    b = trecho(url, t[324][k], t[325][k])
                    baixado += len(b)
                    bloco = desfazer(b, lb, ab, t.get(317, (1,))[0])
                    ml, mc = lok & (li // ab == tl), cok & (ci // lb == tc)
                    z[np.ix_(ml, mc)] = bloco[np.ix_(li[ml] % ab, ci[mc] % lb)]
    print(f"altitude: {z.shape}, de {np.nanmin(z):.0f} a {np.nanmax(z):.0f} m, faltam {int(np.isnan(z).sum())}, "
          f"{baixado/1e6:.1f} MB", flush=True)
    return linhas[0] * passo, colunas[0] * passo, z


def main():
    cs = caixas()
    print("caixas:", cs, flush=True)
    grades = {}
    for i, c in enumerate(cs):
        n, o, z = altitude(c)
        grades[f"z{i}"], grades[f"canto{i}"] = z, np.array([n, o])
    np.savez_compressed(BRUTO / "altitude.npz", passo=1 / 3600, **grades)
    osm(cs)


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    main()
