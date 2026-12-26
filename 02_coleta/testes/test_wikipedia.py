"""Regras do link da Wikipédia, sem usar a internet."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import consultar_wikipedia as w


class Wikipedia(unittest.TestCase):
    def test_nomes_a_procurar(self):
        for cadastro, esperado in {
            "Cenostigma pluviosum, Poincianella pluviosa": ["Cenostigma pluviosum", "Poincianella pluviosa"],
            "Morus sp.": ["Morus"], "Hibiscus tiliaceus L.": ["Hibiscus tiliaceus"], "Pinus sp., Pinus spp.": ["Pinus", "Pinus"],
            "Annona × atemoya": ["Annona × atemoya"], "Indeterminado": [], "": [],
        }.items():
            with self.subTest(cadastro):
                self.assertEqual(w.candidatos(cadastro), esperado)

    def test_so_aceita_artigo_da_planta(self):
        manga = {"title": "Mangueira (árvore)", "extract": "A mangueira (Mangifera indica) é uma árvore."}
        self.assertTrue(w.fala_da_planta("Mangifera indica", manga))
        self.assertFalse(w.fala_da_planta("Ficus benjamina", manga))
        self.assertFalse(w.fala_da_planta("Mangifera indica", {**manga, "missing": True}))
        self.assertFalse(w.fala_da_planta("Mangifera indica", {**manga, "pageprops": {"disambiguation": ""}}))

    def test_pelo_nome_popular_exige_o_nome_cientifico(self):
        p = {"title": "Aroeira-vermelha", "extract": "Aroeira-vermelha (nome científico: Schinus terebinthifolia) é..."}
        self.assertTrue(w.cita_por_inteiro("Schinus terebinthifolius", p))          # outra concordância do latim
        self.assertFalse(w.cita_por_inteiro("Schinus molle", p))
        self.assertFalse(w.cita_por_inteiro("Schinus sp.", p))


if __name__ == "__main__":
    unittest.main()
