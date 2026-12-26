"""O que o portal tinha na última atualização, em texto simples.

Fica em 01_dados/rotina/, e a rotina semanal (atualizar.py) reescreve a cada semana:
    fichas.csv    uma linha por árvore com ficha no portal
    saidas.csv    mês em que se notou a saída de cada árvore da base de 2025
    estado.json   data, último código consultado e parte da vez

Código que não está em fichas.csv, até o último consultado, é código sem ficha.
"""
import csv
import json
import sqlite3
from pathlib import Path

import coletor

PASTA = Path(__file__).resolve().parent.parent / "01_dados" / "rotina"
CAMPOS = ("nome_popular", "nome_cientifico", "dap", "altura", "data_coleta", "latitude", "longitude", "fotos", "laudos")


def existe():
    return (PASTA / "estado.json").exists()


def ler():
    e = json.loads((PASTA / "estado.json").read_text(encoding="utf-8"))
    with open(PASTA / "fichas.csv", encoding="utf-8", newline="") as f:
        e["fichas"] = {int(l["id"]): {c: l[c] or None for c in CAMPOS} for l in csv.DictReader(f, delimiter=";")}
    with open(PASTA / "saidas.csv", encoding="utf-8", newline="") as f:
        e["saidas"] = {int(l["id"]): l["mes"] for l in csv.DictReader(f, delimiter=";")}
    return e


def gravar(e):
    PASTA.mkdir(parents=True, exist_ok=True)

    def tabela(nome, cab, linhas):
        with open(PASTA / nome, "w", encoding="utf-8", newline="") as f:
            w = csv.writer(f, delimiter=";", lineterminator="\n")
            w.writerow(cab)
            w.writerows(linhas)

    tabela("fichas.csv", ("id", *CAMPOS), ((i, *(d[c] or "" for c in CAMPOS)) for i, d in sorted(e["fichas"].items())))
    tabela("saidas.csv", ("id", "mes"), sorted(e["saidas"].items()))
    resto = {k: v for k, v in e.items() if k not in ("fichas", "saidas")}
    (PASTA / "estado.json").write_text(json.dumps(resto, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")


def para_banco(e, db=None, menos=()):
    """Refaz o banco da coleta, deixando de fora os códigos de `menos` (os que serão consultados)."""
    if db is None:
        db = sqlite3.connect(":memory:")
        db.executescript(coletor.SCHEMA)
    menos, vazia = set(menos), dict.fromkeys(CAMPOS)
    db.executemany(
        f"INSERT INTO ficha (id, status, coletado_em, {', '.join(CAMPOS)}) VALUES (?, ?, ?{', ?' * len(CAMPOS)})",
        ((i, "ok" if i in e["fichas"] else "nao_encontrada", e["data"], *(e["fichas"].get(i, vazia)[c] for c in CAMPOS))
         for i in range(1, e["ate"] + 1) if i not in menos))
    db.commit()
    return db


def do_banco(db):
    """{código: ficha} e {código: situação} de um banco da coleta."""
    situacao, fichas = {}, {}
    for i, s, *v in db.execute(f"SELECT id, status, {', '.join(CAMPOS)} FROM ficha ORDER BY id"):
        situacao[i] = s
        if s == "ok":
            fichas[i] = {c: x or None for c, x in zip(CAMPOS, v)}
    return fichas, situacao
