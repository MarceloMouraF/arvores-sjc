"""Atualização semanal, feita no GitHub toda segunda-feira de madrugada.

    python atualizar.py                 consulta a parte da semana e refaz o arquivo do site
    python atualizar.py --aceitar       publica mesmo se uma trava reclamar
    python atualizar.py --iniciar       cria 01_dados/rotina/ a partir da coleta completa mais recente

Toda semana: os códigos vazios da faixa em que o portal cria fichas, que é onde aparecem
as árvores novas. O resto é dividido em quatro partes, uma por semana: em um mês, todos
os códigos foram consultados de novo.

Nada é gravado se o portal falhar demais ou se os números mudarem mais do que o normal.
Uma ficha que some é consultada outra vez antes de sair do site.
"""
import argparse
import contextlib
import datetime as dt
import json
import shutil
import sys
import time

import coletor
import comparar
import estado
import publicar

TMP = estado.PASTA / "tmp"
PARTES = 4
FAIXA_NOVA = (35_000, 5_000)    # antes e depois da última ficha: em 2026, 94% dos códigos novos caíram aí
# Limites de uma semana. De abril de 2025 a dezembro de 2026, a média foi de 60 saídas e 110 fichas novas por semana.
MAX_SAIDAS, MAX_NOVAS, MAX_MUDADAS, MAX_FALHAS = 300, 3_000, .05, .02


class Trava(Exception):
    """Algo fora do normal: melhor deixar o site como está e avisar."""


def codigos_da_semana(e, parte):
    maior = max(e["fichas"])
    ini, fim = maior - FAIXA_NOVA[0], maior + FAIXA_NOVA[1]
    # A última ficha fica de fora: é ela que diz ao coletor até onde ir.
    return {i for i in range(1, e["ate"] + 1)
            if i != maior and (i % PARTES == parte or (ini <= i <= fim and i not in e["fichas"]))}


def consultar(e, alvo, a):
    """Consulta os códigos de `alvo` e devolve (fichas, resumo), já com as conferências."""
    shutil.rmtree(TMP, ignore_errors=True)
    coletor.PASTA_BRUTO = TMP
    with contextlib.closing(estado.para_banco(e, coletor.abrir("semana"), alvo)) as db:
        return consultar_no_banco(e, alvo, a, db)


def consultar_no_banco(e, alvo, a, db):
    pedido = argparse.Namespace(rodada="semana", ini=1, fim=None, ritmo=a.ritmo, threads=a.threads,
                                passadas=3, relato=600, host=a.host)

    def rodar():
        if coletor.coletar(pedido) == 2:
            raise Trava("o portal parou de responder no meio da consulta")
        return estado.do_banco(db)

    fichas, situacao = rodar()
    sumiram = [i for i in alvo if i in e["fichas"] and situacao.get(i) == "nao_encontrada"]
    if sumiram:
        print(f"{len(sumiram)} fichas não apareceram: consultando de novo", flush=True)
        time.sleep(a.espera)
        db.executemany("DELETE FROM ficha WHERE id=?", [(i,) for i in sumiram])
        db.commit()
        fichas, situacao = rodar()

    falhas = [i for i, s in situacao.items() if s == "falha"]
    for i in falhas:            # sem resposta: vale o que já se sabia
        if i in e["fichas"]:
            fichas[i] = e["fichas"][i]
    antes, consultados = e["fichas"], len(alvo) + max(0, max(situacao) - e["ate"])
    comuns = [i for i in alvo if i in antes and i in fichas]
    return fichas, {
        "consultados": consultados, "falhas": len(falhas),
        "novas": sorted(set(fichas) - set(antes)), "sairam": sorted(set(antes) - set(fichas)),
        "mudadas": [i for i in comuns if antes[i] != fichas[i]], "conferidas": len(comuns),
        "ate": max(fichas) + coletor.VAZIOS_NO_FIM,
    }


def travas(r):
    """O que está fora do normal nesta semana."""
    lista = []
    if r["falhas"] > MAX_FALHAS * r["consultados"]:
        lista.append(f"{r['falhas']} códigos sem resposta em {r['consultados']}")
    if len(r["sairam"]) > MAX_SAIDAS:
        lista.append(f"{len(r['sairam'])} fichas sumiram de uma vez (limite: {MAX_SAIDAS})")
    if len(r["novas"]) > MAX_NOVAS:
        lista.append(f"{len(r['novas'])} fichas novas de uma vez (limite: {MAX_NOVAS})")
    if len(r["mudadas"]) > max(50, MAX_MUDADAS * r["conferidas"]):
        lista.append(f"{len(r['mudadas'])} de {r['conferidas']} fichas mudaram: o portal pode ter trocado o formato da página")
    return lista


def marcar_saidas(e, base, rodada):
    """Guarda o mês em que cada árvore da base deixou de ser encontrada, para ele não mudar depois."""
    situacao, fichas = comparar.ler_coleta(estado.para_banco(e))
    antigas, _ = comparar.classificar(base, situacao, fichas)
    e["saidas"] = {i: e["saidas"].get(i, rodada) for i, r in antigas.items() if r["situacao"] in ("saiu", "troca")}


def especies_novas(fichas):
    """Completa a origem e o artigo de espécies que apareceram agora. Se a fonte falhar, fica para a próxima."""
    novas = {f["nome_cientifico"] for f in fichas.values()} - {None, *publicar.carregar_origem()}
    if not novas:
        return []
    import consultar_origem
    import consultar_wikipedia
    for m in (consultar_origem, consultar_wikipedia):
        try:
            m.main()
        except Exception as erro:       # a rotina não pode parar por causa disto
            print(f"{m.__name__} falhou: {type(erro).__name__}: {erro}")
    return sorted(novas)


def iniciar():
    if estado.existe():
        print("a rotina já tem dados em", estado.PASTA)
        return 1
    arq = max(comparar.BRUTO.glob("coleta_*.sqlite"))
    db, rodada = comparar.abrir_coleta(arq.stem.removeprefix("coleta_"))
    faltam = len(coletor.pendentes(db, 1, coletor.ultimo_codigo(db)))
    if faltam:
        print(f"a coleta {rodada} ainda tem {faltam} códigos por consultar")
        return 1
    dia = db.execute("SELECT substr(MAX(coletado_em), 1, 10) FROM ficha").fetchone()[0]
    fichas, _ = estado.do_banco(db)
    e = {"data": dia, "rodada": rodada, "ate": coletor.ultimo_codigo(db), "parte": PARTES - 1, "fichas": fichas, "saidas": {}}
    marcar_saidas(e, comparar.ler_base(), rodada)
    estado.gravar(e)
    print(f"{len(fichas)} fichas da coleta {rodada}, {len(e['saidas'])} saídas")
    return 0


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--iniciar", action="store_true")
    p.add_argument("--aceitar", action="store_true")
    p.add_argument("--ritmo", type=float, default=8, help="máximo de consultas por segundo")
    p.add_argument("--threads", type=int, default=5)
    p.add_argument("--amostra", type=int, help="consulta só esta quantidade de códigos, para testar")
    p.add_argument("--resumo", help="arquivo onde escrever o resumo da semana")
    p.add_argument("--espera", type=float, default=60, help=argparse.SUPPRESS)
    p.add_argument("--host", default=coletor.HOST, help=argparse.SUPPRESS)
    a = p.parse_args()
    if a.iniciar:
        return iniciar()

    e, hoje = estado.ler(), dt.date.today()
    parte, rodada = (e["parte"] + 1) % PARTES, f"{hoje:%Y-%m}"
    alvo = codigos_da_semana(e, parte)
    if a.amostra:
        alvo = set(sorted(alvo)[::max(1, len(alvo) // a.amostra)])
    print(f"parte {parte + 1} de {PARTES}: {len(alvo)} códigos", flush=True)

    linhas = []
    try:
        fichas, r = consultar(e, alvo, a)
        linhas = [f"{len(fichas)} árvores com ficha", f"{len(r['novas'])} novas", f"{len(r['sairam'])} saíram",
                  f"{len(r['mudadas'])} com dados alterados", f"{r['consultados']} códigos consultados, {r['falhas']} sem resposta"]
        problemas = travas(r)
        if problemas and not a.aceitar:
            raise Trava("; ".join(problemas))
    except Trava as t:
        texto = f"Site mantido como estava: {t}.\n" + "".join(f"- {x}\n" for x in linhas)
        if a.resumo:
            open(a.resumo, "w", encoding="utf-8").write(texto)
        print(texto)
        print(f"::error title=Atualização das árvores::Site mantido como estava: {t}")
        return 3

    e.update(fichas=fichas, ate=r["ate"], data=hoje.isoformat(), rodada=rodada, parte=e["parte"] if a.amostra else parte)
    base = comparar.ler_base()
    marcar_saidas(e, base, rodada)
    estado.gravar(e)
    nomes = especies_novas(fichas)
    if nomes:
        linhas.append("espécies que apareceram agora: " + "; ".join(nomes))
    publicar.gravar(*publicar.montar(estado.para_banco(e), base, rodada, e))
    shutil.rmtree(TMP, ignore_errors=True)
    texto = f"Árvores atualizadas em {hoje:%d/%m/%Y}: {len(r['novas'])} novas, {len(r['sairam'])} saíram\n\n" + "".join(f"- {x}\n" for x in linhas)
    if a.resumo:
        open(a.resumo, "w", encoding="utf-8").write(texto)
    print(texto)
    print(json.dumps({"novas": r["novas"][:20], "sairam": r["sairam"][:20], "mudadas": r["mudadas"][:20]}))
    return 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
