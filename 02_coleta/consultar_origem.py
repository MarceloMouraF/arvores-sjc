"""Descobre se cada espécie do cadastro é nativa do Brasil ou exótica.

    python consultar_origem.py        completa origem.csv com as espécies que faltam

Fonte: Flora e Funga do Brasil (Jardim Botânico do Rio de Janeiro), lida pela API do GBIF.
Lá, uma espécie "nativa" ocorre naturalmente em algum lugar do Brasil, não
necessariamente em São José dos Campos. "Exótica" reúne as cultivadas e as naturalizadas.

origem.csv pode ser corrigido à mão: linhas com origem preenchida não são consultadas de novo.
"""
import concurrent.futures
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

TABELA = Path(__file__).with_name("origem.csv")
CAMPOS = ("nome_cientifico", "nome_popular", "origem", "detalhe")
API = "https://api.gbif.org/v1/"
FLORA = "aacd816d-662c-49d2-ad1a-97e66e2a2908"      # Flora e Funga do Brasil no GBIF


def ler_api(caminho):
    pedido = urllib.request.Request(API + caminho, headers={"User-Agent": "Mozilla/5.0"})
    for tentativa in range(4):
        try:
            with urllib.request.urlopen(pedido, timeout=30) as r:
                return json.load(r)
        except (urllib.error.URLError, TimeoutError):
            if tentativa == 3:
                raise
            time.sleep(2 * (tentativa + 1))


def onde_ocorre(chave):
    """Distribuição da espécie; se só as variedades dela tiverem registro, junta as delas."""
    return (ler_api(f"species/{chave}/distributions?limit=100")["results"]
            or [x for f in ler_api(f"species/{chave}/children?limit=20")["results"]
                for x in ler_api(f"species/{f['key']}/distributions?limit=100")["results"]])


def tem_nativa(locais):
    return any(x.get("establishmentMeans") == "NATIVE" for x in locais)


def variantes(nome):
    """O nome e as outras concordâncias do latim: terebinthifolius, terebinthifolia..."""
    for fim in ("us", "um", "a"):
        if nome.endswith(fim):
            return [nome] + [nome.removesuffix(fim) + f for f in ("us", "a", "um") if f != fim]
    return [nome]


def da_especie(nome):
    return next((r for v in variantes(nome) if (r := da_flora(v))), None)


def genero_exotico(genero):
    """Se nenhuma espécie do gênero é nativa, um 'Pinus sp.' é exótico com certeza."""
    for a in ler_api(f"species?datasetKey={FLORA}&limit=20&name={urllib.parse.quote(genero)}")["results"]:
        if a.get("rank") == "GENUS" and a.get("taxonomicStatus") == "ACCEPTED":
            filhas = [f for f in ler_api(f"species/{a['key']}/children?limit=200")["results"] if f.get("rank") == "SPECIES"]
            registros = 0
            for f in filhas:
                locais = ler_api(f"species/{f['key']}/distributions?limit=100")["results"]
                if tem_nativa(locais):
                    return False
                registros += bool(locais)
            return registros > 0
    return False


def da_flora(nome):
    """('nativa' | 'exotica', nome aceito) ou None se a Flora não tem esse nome."""
    achados = ler_api(f"species?datasetKey={FLORA}&limit=20&name={urllib.parse.quote(nome)}")["results"]
    achados = [a for a in achados if a.get("rank") in ("SPECIES", "SUBSPECIES", "VARIETY")]
    achados.sort(key=lambda a: a.get("taxonomicStatus") != "ACCEPTED")
    for a in achados:
        chave = a.get("acceptedKey") or a["key"]
        aceito = re.sub(r"^(\S+ \S+).*", r"\1", a.get("accepted") or a["scientificName"])
        locais = onde_ocorre(chave)
        if locais:
            return ("nativa" if tem_nativa(locais) else "exotica"), aceito
    return None


def do_cadastro(cientificos):
    """O portal junta sinônimos e, às vezes, espécies diferentes no mesmo campo."""
    partes = [re.sub(r"\s+", " ", n.strip()) for n in cientificos.split(",")]
    partes = [re.sub(r" [A-Z][\w.]*$", "", n) for n in partes]           # tira o autor: "tiliaceus L."
    nomes = [n for n in partes if re.fullmatch(r"[A-Z][a-z-]+ (x |× )?[a-z-]+", n)]
    achados = {n: r for n in nomes if (r := da_especie(n))}
    origens = {o for o, _ in achados.values()}
    detalhe = ", ".join(sorted({a for _, a in achados.values()}))
    if not nomes and partes[0] and not partes[0].lower().startswith("indetermin"):
        generos = sorted({n.split(" ")[0] for n in partes if n})
        if all(genero_exotico(g) for g in generos):
            return "exotica", "gênero sem espécie nativa no Brasil"
    if not achados:
        return "", "nome não encontrado na Flora e Funga do Brasil" if nomes else "sem espécie definida"
    if len(origens) > 1:
        return "", "o cadastro junta nativa e exótica: " + ", ".join(f"{n} ({o})" for n, (o, _) in achados.items())
    return origens.pop(), detalhe


def main():
    db, _ = comparar.abrir_coleta(None)
    _, fichas = comparar.ler_coleta(db)
    populares = {}
    for f in fichas.values():
        populares.setdefault(f["nome_cientifico"] or "", f["nome_popular"] or "")
    for b in comparar.ler_base().values() if comparar.BASE.exists() else ():      # as que saíram
        populares.setdefault(b["nome_cientifico"], b["nome_popular"])
    linhas = {}
    if TABELA.exists():
        with open(TABELA, encoding="utf-8-sig") as f:
            linhas = {l["nome_cientifico"]: l for l in csv.DictReader(f, delimiter=";")}
    faltam = [c for c in populares if c and not linhas.get(c, {}).get("origem")]
    with concurrent.futures.ThreadPoolExecutor(6) as grupo:
        for c, (origem, detalhe) in zip(faltam, grupo.map(do_cadastro, faltam)):
            linhas[c] = dict(zip(CAMPOS, (c, populares[c], origem, detalhe)))
    with open(TABELA, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, CAMPOS, delimiter=";")
        w.writeheader()
        w.writerows(linhas[c] for c in sorted(linhas))
    conta = {}
    for l in linhas.values():
        conta[l["origem"] or "sem dado"] = conta.get(l["origem"] or "sem dado", 0) + 1
    print(f"{len(faltam)} consultadas agora; na tabela: {conta}")


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    main()
