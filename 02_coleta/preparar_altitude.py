"""Junta as curvas de nível da prefeitura com a altitude de satélite, numa grade de uns 10 m.

    python preparar_altitude.py

Precisa de 01_dados/bruto/curvas_igc.zip e altitude.npz; grava altitude_fina.npz, que preparar_ruas.py usa.

As curvas (IGC, escala 1:10.000, a cada 5 m) saem de https://geo.sjc.sp.gov.br: camada "Curva de
Nível IGC escala 1:10.000", botão de download, Shapefile. Elas têm mais detalhe, mas são antigas e
não mostram aterros e avenidas novas. O Copernicus é atual, mas grosseiro. A soma fica com o
detalhe das curvas e corrige o que mudou no terreno. No fim, compara tudo com os marcos
geodésicos da prefeitura (marcos_geodesicos.csv), que tiveram a altitude medida em campo.
"""
import csv
import sys
import warnings
from pathlib import Path

import numpy as np
import pyogrio
import shapely
from pyproj import Transformer

from baixar_ruas import BRUTO

warnings.filterwarnings("ignore", message=".*Measured.*")
CURVAS = BRUTO / "curvas_igc.zip"
MARCOS = Path(__file__).with_name("marcos_geodesicos.csv")
FINURA = 3        # cada célula de 30 m do satélite vira 3 x 3
DESTOA = 12       # linha que passa disto do satélite no comprimento todo tem a cota errada
MUDOU = 4         # células (uns 40 m): só diferenças maiores que isto contam como mudança do terreno
SUAVE = 1.5       # células (uns 15 m)
SUSPEITO = {"M19"}  # todas as fontes discordam dele em mais de 20 m: erro na ficha


def suavizar(z, s):
    """Média gaussiana."""
    r = int(3 * s) + 1
    k = np.exp(-.5 * (np.arange(-r, r + 1) / s) ** 2)
    k = (k / k.sum()).astype(np.float32)

    def f(a):
        a = np.pad(a, ((r, r), (0, 0)), "edge")
        return sum(k[i] * a[i:len(a) - 2 * r + i] for i in range(2 * r + 1))
    return f(f(z.astype(np.float32)).T).T


def refinar(z, n):
    """Mesma grade com n vezes mais pontos, em linha reta entre os que já existem."""
    def eixo(a):
        q = np.arange((len(a) - 1) * n + 1) / n
        i = np.minimum(q.astype(int), len(a) - 2)
        f = (q - i)[:, None].astype(np.float32)
        return a[i] * (1 - f) + a[i + 1] * f
    return eixo(eixo(z.astype(np.float32)).T).T


def valor(z, r, c):
    i, j = np.clip(r.astype(int), 0, z.shape[0] - 2), np.clip(c.astype(int), 0, z.shape[1] - 2)
    a, b = r - i, c - j
    return z[i, j] * (1 - a) * (1 - b) + z[i + 1, j] * a * (1 - b) + z[i, j + 1] * (1 - a) * b + z[i + 1, j + 1] * a * b


def preencher(g, voltas=40):
    """Superfície que passa pelas curvas e vai reta de uma a outra. Começa em grades grosseiras e refina."""
    niveis = [g]
    while min(niveis[-1].shape) > 24:
        a = niveis[-1]
        h, w = (s // 2 * 2 for s in a.shape)
        b = a[:h, :w].reshape(h // 2, 2, w // 2, 2)
        m = np.isfinite(b)
        q = m.sum((1, 3))
        niveis.append(np.where(q > 0, np.where(m, b, 0).sum((1, 3)) / np.maximum(q, 1), np.nan).astype(np.float32))
    z = np.full(niveis[-1].shape, np.nanmean(niveis[-1]), np.float32)
    for g in reversed(niveis):
        if z.shape != g.shape:
            i, j = (np.minimum(np.arange(s) // 2, t - 1) for s, t in zip(g.shape, z.shape))
            z = z[i][:, j]
        m = np.isfinite(g)
        fixo = np.where(m, g, 0)
        for _ in range(voltas):
            z = np.where(m, fixo, z)
            q = np.pad(z, 1, "edge")
            z = (q[:-2, 1:-1] + q[2:, 1:-1] + q[1:-1, :-2] + q[1:-1, 2:]) / 4
        z = np.where(m, fixo, z)
    return z


def curvas(norte, oeste, passo, sat):
    """Cota média das curvas em cada célula, sem as linhas de cota errada."""
    h, w = sat.shape
    ir, volta = Transformer.from_crs(4326, 31983, always_xy=True), Transformer.from_crs(31983, 4326, always_xy=True)
    lo, la = np.array([oeste, oeste + w * passo] * 2), np.array([norte, norte, norte - h * passo, norte - h * passo])
    x, y = ir.transform(lo, la)
    g = pyogrio.read_dataframe(f"/vsizip/{CURVAS.as_posix()}/curva_igc_1_1000.shp", columns=["avg_z"],
                               bbox=(min(x), min(y), max(x), max(y)))
    c, i = shapely.get_coordinates(shapely.segmentize(g.geometry.values, 6), return_index=True)
    lo, la = volta.transform(c[:, 0], c[:, 1])
    r, k = (norte - la) / passo, (lo - oeste) / passo
    dentro = (r >= 0) & (r < h - 1) & (k >= 0) & (k < w - 1)
    r, k, i = r[dentro], k[dentro], i[dentro]
    cota = g.avg_z.values
    e = cota[i] - valor(sat, r, k)
    o = np.lexsort((e, i))  # mediana da diferença ao longo de cada linha
    ini = np.flatnonzero(np.r_[True, np.diff(i[o]) != 0])
    n = np.diff(np.r_[ini, len(o)])
    med = np.full(len(cota), np.nan)
    med[i[o][ini]] = e[o][ini + n // 2]
    boa = np.abs(med) <= DESTOA
    fica = boa[i]
    print(f"{len(ini)} linhas, {int((~boa[i[o][ini]]).sum())} fora por cota errada ({(~fica).mean():.1%} dos pontos)")
    cel = np.round(r[fica]).astype(int) * w + np.round(k[fica]).astype(int)
    soma, q = np.bincount(cel, cota[i][fica], h * w), np.bincount(cel, minlength=h * w)
    return np.where(q > 0, soma / np.maximum(q, 1), np.nan).reshape(h, w).astype(np.float32)


def conferir(grades, passo, titulo):
    with open(MARCOS, encoding="utf-8-sig") as f:
        ms = [m for m in csv.DictReader(f, delimiter=";") if m["marco"] not in SUSPEITO]
    e = []
    for m in ms:
        for z, n, o in grades:
            r, c = (n - float(m["latitude"])) / passo, (float(m["longitude"]) - o) / passo
            if 0 <= r < z.shape[0] - 1 and 0 <= c < z.shape[1] - 1:
                e.append(float(valor(z, np.array([r]), np.array([c]))[0]) - float(m["altitude"]))
    e = np.array(e)
    d = np.abs(e - np.median(e))
    print(f"{titulo}: {len(e)} marcos, diferença típica {np.median(d):.1f} m, 9 em 10 dentro de {np.percentile(d, 90):.1f} m, desvio {e.std():.1f} m")


def main():
    d = np.load(BRUTO / "altitude.npz")
    grosso, passo = float(d["passo"]), float(d["passo"]) / FINURA
    antes, depois, saida = [], [], {"passo": passo}
    for i in range(sum(k[0] == "z" for k in d.files)):
        z, (norte, oeste) = d[f"z{i}"], d[f"canto{i}"]
        antes.append((suavizar(z, 1.5), norte, oeste))
        sat = refinar(z, FINURA)
        s = preencher(curvas(norte, oeste, passo, refinar(antes[-1][0], FINURA)))
        s = suavizar(s + suavizar(sat - s, MUDOU), SUAVE)
        depois.append((s, norte, oeste))
        saida[f"z{i}"], saida[f"canto{i}"] = np.round(s * 10).astype(np.int16), np.array([norte, oeste])
    np.savez_compressed(BRUTO / "altitude_fina.npz", escala=10, **saida)
    conferir(antes, grosso, "só satélite")
    conferir(depois, passo, "curvas + satélite")
    print(f"altitude_fina.npz: {(BRUTO / 'altitude_fina.npz').stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    main()
