import sqlite3
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import coletor  # noqa: E402
import publicar as p  # noqa: E402


class Publicacao(unittest.TestCase):
    def test_medidas(self):
        self.assertEqual(p.numero("7,5 m"), 7.5)
        self.assertEqual(p.numero("20 cm (base)"), 20)
        self.assertEqual(p.numero("1.200 cm"), 1200)
        self.assertIsNone(p.numero(""))

    def test_nome_principal(self):
        for entrada, saida in [
            ("Manga, Mangueira", "Mangueira"), ("Limão, Limoeiro", "Limoeiro"),
            ("Ipê", "Ipê"), ("Nêspera, Nespereira", "Nespereira"),
            ("Figueira, Ficus-benjamim, Ficus", "Figueira"), ("", "Sem nome popular"),
        ]:
            self.assertEqual(p.nome_principal(entrada), saida)

    def test_frutiferas_com_acento_entram(self):
        t = p.carregar_frutiferas()
        for c in ["Syzygium jambolanum, Syzygium cumini", "Punica granatum",
                  "Spondias mombin", "Morus sp., Morus nigra", "Citrus sp., Citrus limon"]:
            self.assertTrue(p.eh_frutifera(c, t), c)
        for c in ["Ficus benjamina", "Tabebuia sp.", "Indeterminado", ""]:
            self.assertFalse(p.eh_frutifera(c, t), c)

    def test_ida_e_volta(self):
        db = sqlite3.connect(":memory:")
        db.executescript(coletor.SCHEMA)
        for i, nome in [(1, "a1.html"), (85000, "t85000.html")]:
            corpo = (Path(__file__).parent / "paginas" / nome).read_text(encoding="utf-8")
            coletor.gravar(db, i, 200, coletor.ler_pagina(i, 200, corpo))
        d, fora = p.montar(db)
        c = d["col"]
        self.assertEqual((c["id"], fora), ([1, 84999], []))
        self.assertAlmostEqual(d["lat0"] + c["lat"][1] / 1e6, -23.255233, places=6)
        self.assertAlmostEqual(d["lon0"] + c["lon"][1] / 1e6, -45.898766, places=6)
        self.assertEqual((c["d"][1], c["h"][1]), (20, 50))
        self.assertEqual([c["fo"][1] + x for x in d["padroes"][c["fp"][1]]],
                         [440962, 440963, 440964, 440965])
        self.assertEqual(d["laudos"], {1: [[238, "Laudo Nº 2602/2020"]]})
        self.assertIsNone(d["mudancas"])

        # Com a base: 1 continua, 2 saiu (nome antigo vira a espécie atual), 85000 é nova.
        atual = db.execute("SELECT * FROM ficha WHERE id=1").fetchone()
        campos = ("nome_popular", "nome_cientifico", "dap", "altura", "data_coleta", "latitude", "longitude")
        a1 = {**{k: atual[k] for k in campos}, "foto": "13", "regiao": "Centro", "consultada_em": "2024-06"}
        a2 = {**a1, "nome_popular": "Jatobá antigo", "regiao": "", "consultada_em": "2025-04"}
        coletor.gravar(db, 2, 200, {"status": "nao_encontrada"})
        d, _ = p.montar(db, {1: a1, 2: a2, 3: a1}, "2026-12")
        m = d["mudancas"]
        self.assertEqual((m["antigas"], m["continua"], m["saiu"], m["troca"], m["pendente"]), (3, 1, 1, 0, 1))
        self.assertEqual((m["novas"], m["col"]["id"], m["col"]["fo"]), ([85000], [2], [13]))
        self.assertEqual((m["col"]["r"], m["col"]["q"], m["col"]["m"]), ([-1], [1], [0]))
        self.assertEqual(m["col"]["e"], [d["col"]["e"][0]])
        self.assertEqual(len(d["especies"]), 2)


if __name__ == "__main__":
    unittest.main()
