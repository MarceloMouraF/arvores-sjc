"""Testes do leitor de fichas com páginas reais salvas em 24/12/2026.

    python -m unittest discover -s 02_coleta/testes
"""
import argparse
import contextlib
import io
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI.parent))
import coletor  # noqa: E402
from coletor import Ritmo, ler_pagina  # noqa: E402


def pagina(nome):
    return (AQUI / "paginas" / nome).read_text(encoding="utf-8")


class AteOndeIr(unittest.TestCase):
    FICHAS = {1, 2, 5, 12, 21, 40}      # depois da 21 há mais de 10 vazios: a 40 fica de fora

    def coletar(self, pasta, **opcoes):
        def portal(ids, saida, ritmo, parar, host):
            while not ids.empty():
                i = ids.get()
                saida.put((i, 200, {"status": "ok" if i in self.FICHAS else "nao_encontrada"}, None))
            saida.put(None)

        a = argparse.Namespace(**{"rodada": "teste", "ini": 1, "fim": None, "ritmo": 1e6, "threads": 1,
                                  "passadas": 2, "relato": 300, "host": "teste", **opcoes})
        with (mock.patch.multiple(coletor, PASTA_BRUTO=Path(pasta), VAZIOS_NO_FIM=10, trabalhador=portal),
              contextlib.redirect_stdout(io.StringIO())):
            self.assertEqual(coletor.coletar(a), 0)
        with contextlib.closing(sqlite3.connect(Path(pasta) / "coleta_teste.sqlite")) as db:
            return [i for (i,) in db.execute("SELECT id FROM ficha ORDER BY id")]

    def test_segue_enquanto_houver_ficha_perto_do_fim(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as pasta:
            self.assertEqual(self.coletar(pasta), list(range(1, 32)))
            self.FICHAS = self.FICHAS | {31}                # rodar de novo não repete nem estende à toa
            self.assertEqual(self.coletar(pasta), list(range(1, 32)))

    def test_fim_escolhido_e_respeitado(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as pasta:
            self.assertEqual(self.coletar(pasta, fim=7), list(range(1, 8)))


class Leitura(unittest.TestCase):
    def test_ficha_completa(self):
        d = ler_pagina(85000, 200, pagina("t85000.html"))
        self.assertEqual(d["status"], "ok")
        self.assertEqual(
            d["nome_popular"],
            "Brassaia, Sheflera, Cheflera, Árvore-polvo, Árvore-guarda-chuva")
        self.assertEqual(d["nome_cientifico"], "Schefflera actinophylla, Schefflera sp.")
        self.assertEqual((d["dap"], d["altura"]), ("20 cm", "5 m"))
        self.assertEqual(d["data_coleta"], "16/04/2025")
        self.assertEqual((d["latitude"], d["longitude"]), ("-23,255233", "-45,898766"))
        self.assertEqual(d["comentario"], "")
        self.assertEqual(d["fotos"], [440962, 440963, 440964, 440965])
        self.assertEqual((d["laudos"], d["extras"]), ([], {}))

    def test_ficha_com_laudo(self):
        d = ler_pagina(1, 200, pagina("a1.html"))
        self.assertEqual(d["laudos"], [[238, "Laudo Nº 2602/2020"]])
        self.assertEqual(ler_pagina(96650, 200, pagina("a96650.html"))["laudos"],
                         [[495294, "Laudo Nº 94/2026"]])

    def test_nao_encontrada(self):
        self.assertEqual(ler_pagina(10729, 200, pagina("a10729.html")),
                         {"status": "nao_encontrada"})

    def test_erro_nunca_vira_nao_encontrada(self):
        for http, corpo in [(500, ""), (503, pagina("a10729.html")), (200, ""),
                            (200, "<html>manutenção</html>")]:
            self.assertEqual(ler_pagina(5, http, corpo)["status"], "falha")

    def test_ficha_trocada_e_falha(self):
        self.assertEqual(ler_pagina(2, 200, pagina("a1.html"))["status"], "falha")


class Desaceleracao(unittest.TestCase):
    def test_pausa_quando_portal_falha(self):
        r = Ritmo(12)
        avisos = [r.registrar(True, 0.1) for _ in range(60)]
        self.assertIn("pausa", avisos[-1])
        self.assertEqual(r.atual, 6)


if __name__ == "__main__":
    unittest.main()
