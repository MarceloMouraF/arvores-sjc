"""Coletor do Cadastro de Árvores de São José dos Campos.

Lê https://arvores.sjc.sp.gov.br/00000001, 00000002... e grava em SQLite.
Usa só a biblioteca padrão do Python (não precisa de Selenium).

    python coletor.py coletar               coleta (ou retoma) a rodada atual
    python coletor.py status                mostra o andamento
    python coletor.py coletar --ini 1 --fim 500 --rodada teste

Pode interromper quando quiser (Ctrl+C ou criando um arquivo chamado PARAR ao
lado do banco): ao rodar de novo, continua de onde parou.

Situação gravada para cada código:
    ok              a ficha existe
    nao_encontrada  o portal respondeu que não encontrou a árvore
    falha           erro de rede ou página inesperada; tenta de novo sozinho
"""
import argparse
import collections
import contextlib
import datetime as dt
import html
import http.client
import json
import queue
import re
import sqlite3
import sys
import threading
import time
import zlib
from pathlib import Path

HOST = "arvores.sjc.sp.gov.br"
PASTA_BRUTO = Path(__file__).resolve().parent.parent / "01_dados" / "bruto"
RODADA_PADRAO = "2026-12"
# O portal não diz qual é o último código, e há lotes depois de milhares de códigos
# vazios. A coleta só termina depois desta quantidade de códigos seguidos sem ficha.
VAZIOS_NO_FIM = 10_000

CAMPOS = {
    "Nome Popular": "nome_popular",
    "Nome Científico": "nome_cientifico",
    "DAP (Diâmetro à altura do peito)": "dap",
    "Altura": "altura",
    "Data da Coleta": "data_coleta",
    "Latitude": "latitude",
    "Longitude": "longitude",
    "Comentário": "comentario",
}

SCHEMA = """
CREATE TABLE IF NOT EXISTS ficha (
    id INTEGER PRIMARY KEY,
    status TEXT NOT NULL,
    http INTEGER,
    detalhe TEXT,
    tentativas INTEGER NOT NULL DEFAULT 1,
    coletado_em TEXT NOT NULL,
    nome_popular TEXT, nome_cientifico TEXT, dap TEXT, altura TEXT,
    data_coleta TEXT, latitude TEXT, longitude TEXT, comentario TEXT,
    fotos TEXT, laudos TEXT, extras TEXT,
    trecho_zlib BLOB
);
CREATE INDEX IF NOT EXISTS ficha_status ON ficha(status);
"""


# ---------------------------------------------------------------- leitura
def _texto(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


def ler_pagina(site_id, http_status, corpo):
    """Transforma a página em um dicionário. Nunca inventa valor ausente."""
    if http_status != 200:
        return {"status": "falha", "detalhe": f"HTTP {http_status}"}
    if "pesquisada não foi encontrada" in corpo:
        return {"status": "nao_encontrada"}

    titulo = re.search(r"<h3>\s*Árvore:\s*(\d+)\s*</h3>", corpo)
    if not titulo:
        return {"status": "falha", "detalhe": "página sem ficha e sem aviso"}
    if int(titulo.group(1)) != site_id:
        return {"status": "falha", "detalhe": f"veio a ficha {titulo.group(1)}"}

    ini = corpo.rfind('<div class="panel panel-default">', 0, titulo.start())
    fim = corpo.find('<div id="myModal"', titulo.end())
    trecho = corpo[ini if ini >= 0 else titulo.start(): fim if fim >= 0 else None]

    d = {"status": "ok", "extras": {}}
    for rotulo, valor in re.findall(
        r"([^<>:/]+?):\s*<strong>(.*?)</strong>", trecho, flags=re.S
    ):
        rotulo = _texto(rotulo)
        if rotulo in CAMPOS:
            d[CAMPOS[rotulo]] = _texto(valor)
        else:
            d["extras"][rotulo] = _texto(valor)
    faltando = [r for r, c in CAMPOS.items() if c not in d]
    if faltando:
        d["extras"]["_rotulos_ausentes"] = faltando

    d["fotos"] = [int(x) for x in re.findall(r"/Arvore/DownloadImg/(\d+)", trecho)]
    d["laudos"] = [
        [int(n), _texto(t)]
        for n, t in re.findall(
            r'/Arvore/DownloadLaudo/(\d+)"[^>]*>(.*?)</a>', trecho, flags=re.S
        )
    ]
    d["trecho"] = trecho
    return d


# ---------------------------------------------------------------- ritmo
class Ritmo:
    """Limita consultas por segundo e desacelera se o portal der sinal de carga."""

    def __init__(self, por_segundo):
        self.maximo = self.atual = float(por_segundo)
        self.trava = threading.Lock()
        self.proximo = time.monotonic()
        self.recentes = collections.deque(maxlen=60)
        self.pausas_seguidas = 0

    def esperar(self):
        with self.trava:
            agora = time.monotonic()
            vez = max(self.proximo, agora)
            self.proximo = vez + 1 / self.atual
        time.sleep(max(0, vez - agora))

    def registrar(self, falhou, segundos):
        """Devolve uma mensagem quando muda o ritmo."""
        with self.trava:
            self.recentes.append((falhou, segundos))
            if len(self.recentes) < self.recentes.maxlen:
                return None
            falhas = sum(f for f, _ in self.recentes) / len(self.recentes)
            media = sum(s for _, s in self.recentes) / len(self.recentes)
            if falhas > 0.25:
                self.recentes.clear()
                self.pausas_seguidas += 1
                self.atual = max(1.0, self.atual / 2)
                espera = min(600, 30 * 2 ** (self.pausas_seguidas - 1))
                self.proximo = time.monotonic() + espera
                return f"{falhas:.0%} de falhas: pausa de {espera}s, ritmo {self.atual:.1f}/s"
            if media > 4 and self.atual > 2:
                self.recentes.clear()
                self.atual = max(2.0, self.atual * 0.7)
                return f"portal lento ({media:.1f}s): ritmo {self.atual:.1f}/s"
            if falhas == 0:
                self.pausas_seguidas = 0
                self.atual = min(self.maximo, self.atual * 1.002)
            return None


# ---------------------------------------------------------------- rede
def trabalhador(ids, saida, ritmo, parar, host):
    con = None
    while not parar.is_set():
        try:
            site_id = ids.get_nowait()
        except queue.Empty:
            break
        ritmo.esperar()
        if parar.is_set():
            break
        t0 = time.monotonic()
        codigo = None
        try:
            if con is None:
                con = http.client.HTTPSConnection(host, timeout=25)
            con.request("GET", f"/{site_id:08d}", headers={"User-Agent": "Mozilla/5.0"})
            r = con.getresponse()
            codigo = r.status
            d = ler_pagina(site_id, codigo, r.read().decode("utf-8", "replace"))
        except (OSError, http.client.HTTPException) as e:
            d = {"status": "falha", "detalhe": f"{type(e).__name__}: {e}"[:200]}
            if con is not None:
                con.close()
            con = None
        aviso = ritmo.registrar(d["status"] == "falha", time.monotonic() - t0)
        saida.put((site_id, codigo, d, aviso))
    if con is not None:
        con.close()
    saida.put(None)


# ---------------------------------------------------------------- banco
def abrir(rodada):
    PASTA_BRUTO.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(PASTA_BRUTO / f"coleta_{rodada}.sqlite", timeout=30)
    db.execute("PRAGMA journal_mode=WAL")
    db.executescript(SCHEMA)
    return db


def gravar(db, site_id, codigo, d):
    js = lambda v: json.dumps(v, ensure_ascii=False) if v else None
    trecho = d.get("trecho")
    db.execute(
        """INSERT INTO ficha (id, status, http, detalhe, coletado_em, nome_popular,
               nome_cientifico, dap, altura, data_coleta, latitude, longitude,
               comentario, fotos, laudos, extras, trecho_zlib)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(id) DO UPDATE SET
               status=excluded.status, http=excluded.http, detalhe=excluded.detalhe,
               tentativas=ficha.tentativas+1, coletado_em=excluded.coletado_em,
               nome_popular=excluded.nome_popular,
               nome_cientifico=excluded.nome_cientifico, dap=excluded.dap,
               altura=excluded.altura, data_coleta=excluded.data_coleta,
               latitude=excluded.latitude, longitude=excluded.longitude,
               comentario=excluded.comentario, fotos=excluded.fotos,
               laudos=excluded.laudos, extras=excluded.extras,
               trecho_zlib=excluded.trecho_zlib""",
        (
            site_id, d["status"], codigo, d.get("detalhe"),
            dt.datetime.now().isoformat(timespec="seconds"),
            *(d.get(c) for c in CAMPOS.values()),
            js(d.get("fotos")), js(d.get("laudos")), js(d.get("extras")),
            zlib.compress(trecho.encode("utf-8"), 9) if trecho else None,
        ),
    )


def pendentes(db, ini, fim):
    prontos = {
        i for (i,) in db.execute(
            "SELECT id FROM ficha WHERE status IN ('ok','nao_encontrada') "
            "AND id BETWEEN ? AND ?", (ini, fim))
    }
    return [i for i in range(ini, fim + 1) if i not in prontos]


def maior_ficha(db):
    return db.execute("SELECT MAX(id) FROM ficha WHERE status='ok'").fetchone()[0] or 0


def ultimo_codigo(db):
    """Até onde consultar, pelo que já se sabe; cresce quando aparece ficha mais adiante."""
    return maior_ficha(db) + VAZIOS_NO_FIM


# ---------------------------------------------------------------- comandos
def coletar(a):
    """Devolve 0 (completa), 1 (sobraram códigos em falha) ou 2 (parou antes do fim)."""
    with (contextlib.closing(abrir(a.rodada)) as db,
          open(PASTA_BRUTO / f"coleta_{a.rodada}.log", "a", encoding="utf-8") as log):
        return consultar_pendentes(a, db, log)


def consultar_pendentes(a, db, log):
    arq_parar = PASTA_BRUTO / "PARAR"

    def diz(msg):
        linha = f"{dt.datetime.now():%Y-%m-%d %H:%M:%S}  {msg}"
        print(linha, flush=True)
        print(linha, file=log, flush=True)

    ritmo = Ritmo(a.ritmo)
    fim, passada = a.fim or ultimo_codigo(db), 0
    while passada < a.passadas:
        lista = pendentes(db, a.ini, fim)
        if not lista:
            novo = a.fim or ultimo_codigo(db)
            if novo <= fim:
                break
            diz(f"há ficha no código {maior_ficha(db)}: a coleta segue até {novo}")
            fim, passada = novo, 0
            continue
        passada += 1
        if passada > 1:
            diz(f"passada {passada}: tentando de novo {len(lista)} códigos em 30s")
            time.sleep(0 if a.host != HOST else 30)
        diz(f"passada {passada}: {len(lista)} códigos pendentes de {a.ini} a {fim}")

        ids, saida, parar = queue.Queue(), queue.Queue(maxsize=2000), threading.Event()
        for i in lista:
            ids.put(i)
        ths = [
            threading.Thread(target=trabalhador, args=(ids, saida, ritmo, parar, a.host),
                             daemon=True)
            for _ in range(a.threads)
        ]
        for t in ths:
            t.start()

        conta, vivos, feitos = collections.Counter(), len(ths), 0
        t0 = ultimo = gravado = time.monotonic()
        try:
            while vivos:
                item = saida.get()
                if item is None:
                    vivos -= 1
                    continue
                site_id, codigo, d, aviso = item
                gravar(db, site_id, codigo, d)
                conta[d["status"]] += 1
                feitos += 1
                if aviso:
                    diz(aviso)
                agora = time.monotonic()
                if agora - gravado >= 2:  # uma queda brusca perde no máximo 2 s
                    db.commit()
                    gravado = agora
                if agora - ultimo >= a.relato:
                    ultimo = agora
                    vel = feitos / (agora - t0)
                    diz(f"{feitos}/{len(lista)} ({feitos/len(lista):.1%}) {dict(conta)} "
                        f"{vel:.1f}/s, faltam {(len(lista)-feitos)/vel/60:.0f} min")
                if arq_parar.exists() or ritmo.pausas_seguidas >= 8:
                    if not parar.is_set():
                        diz("parando: " + ("arquivo PARAR encontrado" if arq_parar.exists()
                                           else "o portal continua falhando"))
                    parar.set()
        except KeyboardInterrupt:
            parar.set()
            diz("interrompido; rode de novo para continuar")
        db.commit()
        diz(f"fim da passada {passada}: {feitos} consultas, {dict(conta)}")
        if parar.is_set():
            return 2
    faltam = len(pendentes(db, a.ini, fim))
    diz("coleta completa" if not faltam else f"terminou com {faltam} códigos em falha")
    db.execute("PRAGMA wal_checkpoint(TRUNCATE)")
    return 0 if not faltam else 1




def status(a):
    db = abrir(a.rodada)
    total = db.execute("SELECT COUNT(*) FROM ficha").fetchone()[0]
    print(f"rodada {a.rodada}: {total} códigos consultados")
    for s, n in db.execute("SELECT status, COUNT(*) FROM ficha GROUP BY 1 ORDER BY 2 DESC"):
        print(f"  {s:15} {n:>7}")
    print("  maior ficha existente:", maior_ficha(db))
    return 0


def main():
    p = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("comando", choices=["coletar", "status"])
    p.add_argument("--rodada", default=RODADA_PADRAO)
    p.add_argument("--ini", type=int, default=1)
    p.add_argument("--fim", type=int, help="padrão: até 10 mil códigos seguidos sem ficha")
    p.add_argument("--ritmo", type=float, default=12, help="máximo de consultas por segundo")
    p.add_argument("--threads", type=int, default=6)
    p.add_argument("--passadas", type=int, default=5)
    p.add_argument("--relato", type=float, default=300, help="segundos entre os avisos")
    p.add_argument("--host", default=HOST, help=argparse.SUPPRESS)
    a = p.parse_args()
    return {"coletar": coletar, "status": status}[a.comando](a)


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
