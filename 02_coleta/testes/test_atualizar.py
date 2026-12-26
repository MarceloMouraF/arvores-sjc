"""A rotina semanal diante de um portal de mentira: o que deve mudar no site e o que não pode mudar."""
import argparse
import http.client
import io
import json
import re
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import atualizar as a  # noqa: E402
import coletor  # noqa: E402
import estado  # noqa: E402

MODELO = (Path(__file__).parent / "paginas" / "a1.html").read_text(encoding="utf-8")
FICHA = coletor.ler_pagina(1, 200, MODELO)


def pagina(i, altura):
    return re.sub(r"(Árvore:\s*)\d+", rf"\g<1>{i}", MODELO).replace(FICHA["altura"], altura)


class Portal:
    """fichas: {código: altura}; soluco: não acha na primeira vez; mudo: nunca responde."""
    def __init__(self, fichas, soluco=(), mudo=()):
        self.fichas, self.soluco, self.mudo, self.pedidos = fichas, set(soluco), set(mudo), []

    def __call__(self, host, timeout):
        portal = self

        class Conexao:
            def request(self, metodo, caminho, headers):
                self.i = int(caminho[1:])

            def getresponse(self):
                i, primeira = self.i, self.i not in portal.pedidos
                portal.pedidos.append(i)
                if i in portal.mudo:
                    raise http.client.RemoteDisconnected("caiu")
                achou = i in portal.fichas and not (primeira and i in portal.soluco)
                corpo = pagina(i, portal.fichas[i]) if achou else "A árvore pesquisada não foi encontrada"
                return argparse.Namespace(status=200, read=lambda: corpo.encode())

            def close(self):
                pass
        return Conexao()


class Semana(unittest.TestCase):
    def setUp(self):
        self.pasta = tempfile.TemporaryDirectory()
        self.addCleanup(self.pasta.cleanup)
        for alvo in (mock.patch.object(estado, "PASTA", Path(self.pasta.name)), mock.patch.object(a, "TMP", Path(self.pasta.name) / "tmp"),
                     mock.patch.object(coletor, "PASTA_BRUTO", coletor.PASTA_BRUTO), mock.patch.object(coletor, "VAZIOS_NO_FIM", 40),
                     mock.patch.object(a, "FAIXA_NOVA", (60, 20)), mock.patch.object(coletor.time, "sleep", lambda s: None)):
            alvo.start()
            self.addCleanup(alvo.stop)
        ficha = {c: FICHA.get(c) or None for c in estado.CAMPOS} | {c: json.dumps(FICHA[c], ensure_ascii=False) for c in ("fotos", "laudos")}
        self.antes = {i: dict(ficha, altura="5 m") for i in range(1, 201) if i % 10}
        self.e = {"data": "2026-12-24", "rodada": "2026-12", "ate": 239, "parte": 3, "fichas": self.antes, "saidas": {}}
        self.no_ar = {i: "5 m" for i in self.antes}

    def semana(self, portal, parte=0):
        alvo = a.codigos_da_semana(self.e, parte)
        pedido = argparse.Namespace(ritmo=1e6, threads=4, host="portal", espera=0)
        with mock.patch.object(coletor.http.client, "HTTPSConnection", portal), redirect_stdout(io.StringIO()):
            return (alvo, *a.consultar(self.e, alvo, pedido))

    def test_quatro_semanas_cobrem_tudo(self):
        partes = [a.codigos_da_semana(self.e, k) for k in range(4)]
        self.assertEqual(set.union(*partes), set(range(1, 240)) - {199})
        for p in partes:        # vazios da faixa nova: toda semana
            self.assertLessEqual({150, 160, 200, 210, 219}, p)

    def test_semana_sem_novidade(self):
        portal = Portal(self.no_ar)
        alvo, fichas, r = self.semana(portal)
        self.assertEqual(sorted(portal.pedidos), sorted(alvo))      # uma consulta por código, nada além da parte
        self.assertEqual(fichas, self.antes)
        self.assertEqual((r["novas"], r["sairam"], r["mudadas"], r["falhas"], r["ate"]), ([], [], [], 0, 239))
        self.assertEqual(a.travas(r), [])

    def test_nova_saida_e_mudanca(self):
        no_ar = {**self.no_ar, 150: "2 m", 215: "1 m", 8: "9 m"}    # 215 estende a coleta
        del no_ar[4]
        portal = Portal(no_ar)
        _, fichas, r = self.semana(portal)
        self.assertEqual((r["novas"], r["sairam"], r["mudadas"], r["ate"]), ([150, 215], [4], [8], 255))
        self.assertEqual((fichas[8]["altura"], fichas[150]["altura"]), ("9 m", "2 m"))
        self.assertEqual(portal.pedidos.count(4), 2)                # só sai depois de duas consultas
        self.assertIn(255, portal.pedidos)

    def test_soluco_do_portal_nao_tira_ninguem(self):
        _, fichas, r = self.semana(Portal(self.no_ar, soluco=self.antes))
        self.assertEqual((fichas, r["sairam"]), (self.antes, []))

    def test_sem_resposta_vale_o_que_se_sabia(self):
        _, fichas, r = self.semana(Portal(self.no_ar, mudo=[4, 8]))
        self.assertEqual((fichas, r["sairam"], r["falhas"]), (self.antes, [], 2))
        self.assertTrue(a.travas({**r, "falhas": 10}))

    def test_portal_fora_do_ar(self):
        _, fichas, r = self.semana(Portal(self.no_ar, mudo=range(1000)))
        self.assertEqual((fichas, r["sairam"], r["novas"]), (self.antes, [], []))
        self.assertTrue(a.travas(r))
        with mock.patch.object(coletor, "coletar", lambda pedido: 2), self.assertRaises(a.Trava):   # o coletor desistiu
            self.semana(Portal(self.no_ar))

    def test_travas(self):
        r = {"falhas": 0, "consultados": 50_000, "sairam": [], "novas": [], "mudadas": [], "conferidas": 21_000}
        self.assertEqual(a.travas(r), [])
        for k, v in {"falhas": 1_001, "sairam": range(301), "novas": range(3_001), "mudadas": range(1_051)}.items():
            self.assertEqual(len(a.travas({**r, k: v})), 1, k)

    def test_estado_vai_e_volta(self):
        self.e["saidas"] = {4: "2026-12"}
        estado.gravar(self.e)
        self.assertEqual(estado.ler(), self.e)
        self.assertEqual(estado.do_banco(estado.para_banco(self.e))[0], self.antes)

    def test_mes_da_saida_nao_anda(self):
        base = {i: {**self.antes[1], "consultada_em": "2025-04"} for i in (1, 10, 20)}
        a.marcar_saidas(self.e, base, "2026-12")
        self.assertEqual(self.e["saidas"], {10: "2026-12", 20: "2026-12"})
        del self.e["fichas"][1]
        self.e["fichas"][20] = dict(self.antes[2])                  # voltou ao portal
        a.marcar_saidas(self.e, base, "2027-02")
        self.assertEqual(self.e["saidas"], {1: "2027-02", 10: "2026-12"})


if __name__ == "__main__":
    unittest.main()
