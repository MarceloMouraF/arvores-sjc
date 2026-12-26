"""Regras de origem, sem usar a internet: a Flora é trocada por um dicionário."""
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import consultar_origem as o

FLORA = {"Schinus terebinthifolia": "nativa", "Mangifera indica": "exotica", "Bauhinia variegata": "exotica",
         "Bauhinia forficata": "nativa", "Hibiscus tiliaceus": "exotica"}


class Origem(unittest.TestCase):
    def setUp(self):
        for alvo, troca in (("da_flora", lambda n: (FLORA[n], n) if n in FLORA else None),
                            ("genero_exotico", lambda g: g == "Pinus")):
            p = mock.patch.object(o, alvo, troca)
            p.start()
            self.addCleanup(p.stop)

    def test_casos(self):
        casos = {"Mangifera indica": "exotica", "Schinus terebinthifolius": "nativa",   # concordância do latim
                 "Hibiscus tiliaceus L.": "exotica", "Pinus sp., Pinus spp.": "exotica",
                 "Ficus sp.": "", "Indeterminado": "", "Planta inexistente": "", "": "",
                 "Bauhinia variegata, Bauhinia forficata": ""}                          # nativa e exótica juntas
        for nome, esperado in casos.items():
            with self.subTest(nome):
                self.assertEqual(o.do_cadastro(nome)[0], esperado)


if __name__ == "__main__":
    unittest.main()
