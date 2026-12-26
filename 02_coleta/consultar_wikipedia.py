"""Acha o artigo da Wikipédia em português de cada espécie do cadastro.

    python consultar_wikipedia.py     completa wikipedia.csv com as espécies que faltam

O site só mostra o link quando o artigo existe. wikipedia.csv pode ser corrigido à mão:
linhas com artigo preenchido não são consultadas de novo.
"""
import csv
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import comparar
from consultar_origem import variantes

TABELA = Path(__file__).with_name("wikipedia.csv")
CAMPOS = ("nome_cientifico", "nome_popular", "artigo")
API = "https://pt.wikipedia.org/w/api.php?"


def candidatos(cientificos):
    """Nomes a procurar, do atual para os sinônimos; 'Morus sp.' vira o gênero."""
    nomes = []
    for n in cientificos.split(","):
        n = re.sub(r"\s+", " ", re.sub(r" (spp?\.?|[A-Z][\w.]*)$", "", n.strip()))
        if re.fullmatch(r"[A-Z][a-z-]+( (x |× )?[a-z-]+)?", n) and not n.lower().startswith("indetermin"):
            nomes.append(n)
    return nomes


def e_artigo(pagina):
    return "missing" not in pagina and "disambiguation" not in pagina.get("pageprops", {})


def fala_da_planta(nome, pagina):
    """Achado pelo nome científico: o começo cita a espécie (ou o gênero, se só há gênero)?"""
    return e_artigo(pagina) and nome.split(" ")[-1].lower() in (pagina["title"] + " " + pagina.get("extract", "")).lower()


def cita_por_inteiro(cientificos, pagina):
    """Achado pelo nome popular, que é ambíguo: o começo precisa citar gênero e espécie."""
    texto = pagina.get("extract", "").lower()
    return e_artigo(pagina) and any(v.lower() in texto for n in candidatos(cientificos) if " " in n for v in variantes(n))


def ler(pedido):
    """Se a Wikipédia pedir para esperar (429), espera o tempo que ela informar."""
    for tentativa in range(5):
        try:
            with urllib.request.urlopen(pedido, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code != 429 or tentativa == 4:
                raise
            espera = e.headers.get("Retry-After", "")
            time.sleep(int(espera) + 1 if espera.isdigit() else 15 * (tentativa + 1))


def procurar(nomes, serve=fala_da_planta):
    """{nome: página} para os nomes com artigo aprovado por serve(nome, página)."""
    achados = {}
    for k in range(0, len(nomes), 20):
        lote = nomes[k:k + 20]
        pedido = urllib.request.Request(API + urllib.parse.urlencode({
            "action": "query", "format": "json", "formatversion": 2, "redirects": 1, "titles": "|".join(lote),
            "prop": "extracts|pageprops", "ppprop": "disambiguation", "exintro": 1, "explaintext": 1, "exlimit": 20,
        }), headers={"User-Agent": "catalogo-de-arvores/1.0"})
        q = ler(pedido)["query"]
        vai = {x["from"]: x["to"] for x in q.get("normalized", []) + q.get("redirects", [])}
        paginas = {p["title"]: p for p in q["pages"]}
        for nome in lote:
            titulo = nome
            for _ in range(4):
                titulo = vai.get(titulo, titulo)
            if titulo in paginas and serve(nome, paginas[titulo]):
                achados[nome] = paginas[titulo]
        time.sleep(1.5)
    return achados


def main():
    db, _ = comparar.abrir_coleta(None)
    _, fichas = comparar.ler_coleta(db)
    populares = {}
    for f in [*fichas.values(), *(comparar.ler_base().values() if comparar.BASE.exists() else ())]:
        populares.setdefault(f["nome_cientifico"] or "", f["nome_popular"] or "")
    linhas = {}
    if TABELA.exists():
        with open(TABELA, encoding="utf-8-sig") as f:
            linhas = {l["nome_cientifico"]: l for l in csv.DictReader(f, delimiter=";")}
    faltam = [c for c in populares if c and not linhas.get(c, {}).get("artigo")]
    achados = procurar(sorted({n for c in faltam for n in candidatos(c)}))
    for c in faltam:
        artigo = next((achados[n]["title"] for n in candidatos(c) if n in achados), "")
        linhas[c] = dict(zip(CAMPOS, (c, populares[c], artigo)))
    # Segunda busca, pelo nome popular: "Cenostigma pluviosum" não tem página, "Sibipiruna" tem.
    faltam_ainda = {c: [p.strip() for p in populares[c].split(",") if p.strip()]
                    for c in faltam if not linhas[c]["artigo"] and any(" " in n for n in candidatos(c))}
    achados = procurar(sorted({p for ps in faltam_ainda.values() for p in ps}), lambda nome, pagina: e_artigo(pagina))
    for c, ps in faltam_ainda.items():
        linhas[c]["artigo"] = next((achados[p]["title"] for p in ps if p in achados and cita_por_inteiro(c, achados[p])), "")
    with open(TABELA, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, CAMPOS, delimiter=";")
        w.writeheader()
        w.writerows(linhas[c] for c in sorted(linhas))
    print(f"{len(faltam)} consultadas agora; com artigo: {sum(bool(l['artigo']) for l in linhas.values())} de {len(linhas)}")


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    main()
