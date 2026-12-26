"""Compara a coleta nova com a base de 2025 e diz o que aconteceu com cada árvore.

    python comparar.py                    usa a última atualização (01_dados/rotina/)
    python comparar.py --rodada 2026-12   usa uma coleta completa

Situações
    continua   a ficha antiga e a atual são da mesma árvore
    saiu       tinha ficha e não tem mais: o portal não acha o código (sem_ficha)
               ou o código hoje é de outra árvore (codigo_reaproveitado)
    troca      saiu, mas há uma ficha nova da mesma espécie no mesmo lugar
    nova       ficha atual de árvore que não estava na base
    pendente   código ainda não consultado nesta rodada, ou que falhou por rede

Sair do cadastro não prova que a árvore foi cortada.

O código sozinho não basta para dizer que a árvore é a mesma: a prefeitura
reaproveita códigos. Os limites abaixo vieram dos primeiros 11 mil códigos da
rodada 2026-12: quando a espécie bate, a posição mudou no máximo 108 m (fora
correções); quando não bate, ou mudou menos de 30 m ou mais de 300 m.
"""
import argparse
import collections
import csv
import datetime as dt
import math
import re
import sqlite3
import sys
import unicodedata
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
BRUTO = RAIZ / "01_dados" / "bruto"
TRATADO = RAIZ / "01_dados" / "tratado"
BASE = TRATADO / "base_2025.csv"

MESMA_ESPECIE_M = 150   # até aqui, é a mesma árvore com a posição corrigida
OUTRA_ESPECIE_M = 50    # espécie diferente bem perto: identificação corrigida
TROCA_M = 10            # ficha nova da mesma espécie no lugar da que saiu
SEM_ESPECIE = "indetermin"


def numero(s):
    m = re.search(r"\d[\d.]*(?:,\d+)?", s or "")
    return float(m.group().replace(".", "").replace(",", ".")) if m else None


def data(s):
    try:
        return dt.datetime.strptime(s or "", "%d/%m/%Y").date()
    except ValueError:
        return None


def nomes(cientificos):
    s = unicodedata.normalize("NFKD", cientificos or "").encode("ascii", "ignore").decode().lower()
    return {re.sub(r"\s+", " ", n).strip() for n in s.split(",")} - {""}


def parentesco(a, b):
    """'mesma', 'genero', 'indefinida' ou 'outra', pelos nomes científicos."""
    a, b = nomes(a), nomes(b)
    if any(SEM_ESPECIE in n for n in a | b) or not a or not b:
        return "indefinida"
    if a & b:
        return "mesma"
    return "genero" if {n.split()[0] for n in a} & {n.split()[0] for n in b} else "outra"


def coord(f):
    try:
        y, x = (float(str(f[k]).replace(",", ".")) for k in ("latitude", "longitude"))
    except (TypeError, ValueError):
        return None
    return (y, x) if math.isfinite(y) and math.isfinite(x) else None


def distancia(a, b):
    """Metros entre duas fichas; None se faltar posição."""
    a, b = coord(a), coord(b)
    if not a or not b:
        return None
    return math.hypot((a[0] - b[0]) * 111_000,
                      (a[1] - b[1]) * 111_320 * math.cos(math.radians(a[0])))


def mesma_arvore(antiga, atual):
    """A ficha atual deste código é da mesma árvore da ficha antiga?"""
    if data(antiga["data_coleta"]) == data(atual["data_coleta"]):
        return True     # não houve vistoria nova: no máximo corrigiram o cadastro
    p, m = parentesco(antiga["nome_cientifico"], atual["nome_cientifico"]), distancia(antiga, atual)
    d0, d1 = numero(antiga["dap"]), numero(atual["dap"])
    if p == "outra":
        # Outra espécie com metade do tronco: plantaram uma nova no lugar.
        encolheu = d0 and d1 and d0 >= 10 and d1 <= d0 / 2
        return m is not None and m <= OUTRA_ESPECIE_M and not encolheu
    if m is None or m <= MESMA_ESPECIE_M:
        return True
    return p == "mesma" and bool(d0 and d1) and abs(d1 - d0) <= .1 * d0


def tronco_compativel(antiga, atual):
    """Árvore não encolhe; aceita erro de medida e alguns anos de crescimento."""
    d0, d1 = numero(antiga["dap"]), numero(atual["dap"])
    return d0 is None or d1 is None or .7 * d0 <= d1 <= 1.3 * d0 + 15


def procurar_trocas(sairam, novas, raio=TROCA_M, desvio=(0, 0)):
    """Liga cada árvore que saiu à ficha nova mais próxima da mesma espécie (uma para uma).

    `desvio` (metros norte, leste) desloca as fichas novas: serve de controle, para
    saber quantos pares apareceriam por acaso.
    """
    passo = raio / 111_000
    grade, pares = collections.defaultdict(list), []
    for cod, f in novas.items():
        c = coord(f)
        if c:
            c = (c[0] + desvio[0] / 111_000,
                 c[1] + desvio[1] / (111_320 * math.cos(math.radians(c[0]))))
            f = {**f, "latitude": c[0], "longitude": c[1]}
            grade[round(c[0] / passo), round(c[1] / passo)].append((cod, f))
    for cod, a in sairam.items():
        c = coord(a)
        if not c:
            continue
        gy, gx = round(c[0] / passo), round(c[1] / passo)
        for y in range(gy - 1, gy + 2):
            for x in range(gx - 2, gx + 3):
                for cod2, f in grade.get((y, x), ()):
                    m = distancia(a, f)
                    if (m <= raio and tronco_compativel(a, f)
                            and parentesco(a["nome_cientifico"], f["nome_cientifico"]) == "mesma"):
                        pares.append((m, cod, cod2))
    ligadas, usadas = {}, set()
    for m, cod, cod2 in sorted(pares):
        if cod not in ligadas and cod2 not in usadas:
            ligadas[cod] = (cod2, m)
            usadas.add(cod2)
    return ligadas


def periodo(antiga, nova, rodada):
    """Entre que meses a ficha antiga saiu do ar: ('2024-06', '2026-12').

    O portal não diz quando uma ficha some. Só se sabe que existia na última consulta e
    não existe na de agora. Se o código já é de outra árvore, a vistoria dela aperta o fim.
    """
    de, d = antiga["consultada_em"], data(nova["data_coleta"]) if nova else None
    mes = f"{d:%Y-%m}" if d else ""
    return de, mes if de < mes < rodada else rodada


def classificar(base, situacao, fichas):
    """base: {id: ficha antiga}; situacao: {id: status da coleta}; fichas: {id: ficha atual}.

    Devolve ({id antigo: resultado}, {id atual: resultado}).
    """
    antigas, atuais = {}, {}
    for i, a in base.items():
        if situacao.get(i) not in ("ok", "nao_encontrada"):
            antigas[i] = {"situacao": "pendente"}
        elif situacao[i] == "nao_encontrada":
            antigas[i] = {"situacao": "saiu", "motivo": "sem_ficha"}
        elif mesma_arvore(a, fichas[i]):
            f = fichas[i]
            antigas[i] = {"situacao": "continua", "novo_codigo": i, "distancia": distancia(a, f),
                          "vistoria_nova": data(a["data_coleta"]) != data(f["data_coleta"])}
            atuais[i] = {"situacao": "continua"}
        else:
            antigas[i] = {"situacao": "saiu", "motivo": "codigo_reaproveitado"}
    for i in fichas:
        if i not in atuais:
            atuais[i] = {"situacao": "nova",
                         "motivo": "codigo_reaproveitado" if i in base else "codigo_novo"}
    sairam = {i: base[i] for i, r in antigas.items() if r["situacao"] == "saiu"}
    novas = {i: fichas[i] for i, r in atuais.items() if r["situacao"] == "nova"}
    for i, (j, m) in procurar_trocas(sairam, novas).items():
        antigas[i].update(situacao="troca", novo_codigo=j, distancia=m)
        atuais[j].update(situacao="troca", codigo_antigo=i)
    return antigas, atuais


def ler_base(arquivo=BASE):
    with open(arquivo, encoding="utf-8-sig", newline="") as f:
        return {int(l["id"]): l for l in csv.DictReader(f, delimiter=";")}


def ler_coleta(db):
    """Uma consulta só, para a foto ser coerente mesmo com a coleta em andamento."""
    db.row_factory = sqlite3.Row
    situacao, fichas = {}, {}
    for l in db.execute("""SELECT id, status, nome_popular, nome_cientifico, dap, altura,
                                  data_coleta, latitude, longitude, fotos, laudos
                           FROM ficha ORDER BY id"""):
        situacao[l["id"]] = l["status"]
        if l["status"] == "ok":
            fichas[l["id"]] = dict(l)
    return situacao, fichas


def abrir_coleta(rodada=None):
    """Sem rodada, vale a última atualização semanal; se não houver, a coleta completa mais recente."""
    import estado       # aqui dentro porque estado depende do coletor, e este módulo não
    if not rodada and estado.existe():
        e = estado.ler()
        return estado.para_banco(e), e["rodada"]
    arq = (BRUTO / f"coleta_{rodada}.sqlite" if rodada
           else max(BRUTO.glob("coleta_*.sqlite"), default=None))
    if not arq or not arq.exists():
        return None, None
    return sqlite3.connect(f"file:{arq.as_posix()}?mode=ro", uri=True), arq.stem.removeprefix("coleta_")


def gravar(base, fichas, antigas, atuais, rodada):
    """Três tabelas para consulta no Excel: as que saíram, as novas e as que continuam."""
    TRATADO.mkdir(parents=True, exist_ok=True)
    campos = ["nome_popular", "nome_cientifico", "dap", "altura", "data_coleta", "latitude", "longitude"]
    virgula = lambda v: "" if v is None else f"{v:.1f}".replace(".", ",")

    def tabela(nome, cab, linhas):
        with open(TRATADO / f"{nome}_{rodada}.csv", "w", encoding="utf-8-sig", newline="") as f:
            w = csv.writer(f, delimiter=";")
            w.writerow(cab)
            w.writerows(linhas)

    tabela("sairam", ["codigo", "situacao", "motivo", "novo_codigo", "distancia_m", "tinha_ficha_em", "saiu_ate",
                      *campos, "bairro", "regiao"],
           ([i, r["situacao"], r["motivo"], r.get("novo_codigo", ""), virgula(r.get("distancia")),
             *periodo(base[i], fichas.get(i), rodada), *(base[i][c] for c in campos), base[i]["bairro"], base[i]["regiao"]]
            for i, r in sorted(antigas.items()) if r["situacao"] in ("saiu", "troca")))
    tabela("novas", ["codigo", "situacao", "motivo", "codigo_antigo", *campos],
           ([i, r["situacao"], r["motivo"], r.get("codigo_antigo", ""), *(fichas[i][c] for c in campos)]
            for i, r in sorted(atuais.items()) if r["situacao"] in ("nova", "troca")))
    tabela("continuam", ["codigo", "vistoria_nova", "distancia_m", *campos,
                         "especie_antes", "dap_antes", "altura_antes", "vistoria_antes", "bairro", "regiao"],
           ([i, "sim" if r["vistoria_nova"] else "nao", virgula(r["distancia"]),
             *(fichas[i][c] for c in campos), base[i]["nome_cientifico"], base[i]["dap"],
             base[i]["altura"], base[i]["data_coleta"], base[i]["bairro"], base[i]["regiao"]]
            for i, r in sorted(antigas.items()) if r["situacao"] == "continua"))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--rodada")
    a = p.parse_args()
    db, rodada = abrir_coleta(a.rodada)
    if not db:
        print("nenhuma coleta encontrada em", BRUTO)
        return 1
    if not BASE.exists():
        print("falta", BASE.name, "- rode antes: python 02_coleta/preparar_base.py")
        return 1
    base = ler_base()
    situacao, fichas = ler_coleta(db)
    antigas, atuais = classificar(base, situacao, fichas)
    gravar(base, fichas, antigas, atuais, rodada)

    ca = collections.Counter(r["situacao"] for r in antigas.values())
    cn = collections.Counter(r["situacao"] for r in atuais.values())
    motivos = collections.Counter(r["motivo"] for r in antigas.values() if "motivo" in r)
    print(f"base de 2025: {len(base)} | continuam {ca['continua']}, saíram {ca['saiu']}, "
          f"possível troca {ca['troca']}, pendentes {ca['pendente']}")
    print(f"fichas de hoje: {len(fichas)} | continuam {cn['continua']}, novas {cn['nova']}, "
          f"possível troca {cn['troca']}")
    print("motivo da saída (com trocas):", dict(motivos))

    # Quanto o raio da troca pesa, e quantos pares surgiriam por acaso.
    sairam = {i: base[i] for i, r in antigas.items() if r["situacao"] in ("saiu", "troca")}
    novas = {i: fichas[i] for i, r in atuais.items() if r["situacao"] in ("nova", "troca")}
    for raio in (5, 10, 15, 20):
        acaso = [len(procurar_trocas(sairam, novas, raio, d))
                 for d in ((60, 0), (-60, 0), (0, 60), (0, -60))]
        print(f"  troca até {raio:2d} m: {len(procurar_trocas(sairam, novas, raio)):4d} "
              f"(por acaso, cerca de {sum(acaso) / 4:.0f})")
    return 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
