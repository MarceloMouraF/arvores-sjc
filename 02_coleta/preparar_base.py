"""Extrai das planilhas antigas a base de comparação: 01_dados/tratado/base_2025.csv.

Roda uma vez só (precisa do openpyxl). Uma linha por código, só com o que a
comparação e o site usam. A tabela de 2025 repete sem recoleta as árvores de
junho de 2024, por isso cada linha guarda quando foi mesmo consultada.
"""
import csv
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
FINAIS = RAIZ / "Backup_Antigo" / "04_Tabelas" / "Finais"
T2024 = FINAIS / "02_Juntos" / "arvores_sjc_1_53362.xlsx"
T2025 = FINAIS / "05_Shape_e_Planilha" / "arvores_bairros_regioes_frut_pesq_google_20250511.xlsx"
SAIDA = RAIZ / "01_dados" / "tratado" / "base_2025.csv"
CAMPOS = ["id", "consultada_em", "nome_popular", "nome_cientifico", "dap", "altura",
          "data_coleta", "latitude", "longitude", "foto", "bairro", "regiao"]


def linhas(arquivo):
    import openpyxl
    folha = openpyxl.load_workbook(arquivo, read_only=True).active
    it = folha.iter_rows(values_only=True)
    cab = next(it)
    for valores in it:
        yield dict(zip(cab, valores))


def codigo(v):
    return int(re.search(r"\d+", str(v)).group())


def texto(v):
    return "" if v is None else re.sub(r"\s+", " ", str(v)).strip()


def main():
    de_2024 = {codigo(l["Numero Site"]) for l in linhas(T2024)}
    vistos, repetidos = set(), 0
    SAIDA.parent.mkdir(parents=True, exist_ok=True)
    with open(SAIDA, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(CAMPOS)
        for l in linhas(T2025):
            i = codigo(l["Numero Site"])
            if i in vistos:
                repetidos += 1
                continue
            vistos.add(i)
            coleta = l["Data_Coleta"]
            coleta = coleta.strftime("%d/%m/%Y") if hasattr(coleta, "strftime") else texto(coleta)
            foto = re.search(r"DownloadImg/(\d+)", texto(l["Foto1"]))
            # Na planilha os nomes populares vêm separados por ponto; no portal, por vírgula.
            w.writerow([i, "2024-06" if i in de_2024 else "2025-04",
                        ", ".join(re.split(r"[.,]\s+", texto(l["Nome_Popular"]))),
                        texto(l["Nome_Cientifico"]), texto(l["DAP"]), texto(l["Altura"]), coleta,
                        texto(l["Latitude"]).replace(",", "."), texto(l["Longitude"]).replace(",", "."),
                        foto.group(1) if foto else "", texto(l["Bairros"]), texto(l["Regiao"])])
    print(f"{len(vistos)} códigos ({len(vistos & de_2024)} de junho de 2024), "
          f"{repetidos} linhas repetidas ignoradas -> {SAIDA.name}")


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    main()
