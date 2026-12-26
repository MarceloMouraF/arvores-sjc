import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import comparar as c

GRAU = 1 / 111_000  # um metro em graus de latitude


def f(especie="Ficus benjamina", dap="30 cm", coleta="01/06/2020", norte=0.0, lat=-23.2, lon=-45.9):
    return {"nome_cientifico": especie, "dap": dap, "altura": "5 m", "data_coleta": coleta,
            "latitude": str(lat + norte * GRAU), "longitude": str(lon)}


NOVA = "01/06/2026"


class MesmaArvore(unittest.TestCase):
    def test_sem_vistoria_nova_e_sempre_a_mesma(self):
        # caso real 8025: a posição no portal passou a apontar para 82 km dali
        self.assertTrue(c.mesma_arvore(f(), f("Roystonea oleracea", norte=82_000)))

    def test_posicao_corrigida(self):
        self.assertTrue(c.mesma_arvore(f(), f(coleta=NOVA, norte=108)))

    def test_codigo_reaproveitado_longe(self):
        # caso real 477: leucena que virou saboneteira a 7 km
        self.assertFalse(c.mesma_arvore(f("Leucaena leucocephala"),
                                        f("Sapindus saponaria", coleta=NOVA, norte=7_175)))
        self.assertFalse(c.mesma_arvore(f("Indeterminado"), f(coleta=NOVA, norte=1_600)))

    def test_identificacao_corrigida_no_lugar(self):
        self.assertTrue(c.mesma_arvore(f("Caryota sp."), f("Syagrus romanzoffiana", coleta=NOVA, norte=4)))

    def test_arvore_nova_plantada_no_lugar(self):
        self.assertFalse(c.mesma_arvore(f(dap="40 cm"), f("Handroanthus albus", "4 cm", NOVA, 1)))

    def test_mesma_especie_longe_depende_do_tronco(self):
        self.assertTrue(c.mesma_arvore(f(dap="37 cm"), f(dap="37 cm", coleta=NOVA, norte=601)))
        self.assertFalse(c.mesma_arvore(f(dap="55 cm"), f(dap="46 cm", coleta=NOVA, norte=548)))

    def test_sem_coordenada(self):
        self.assertTrue(c.mesma_arvore(f(), {**f(coleta=NOVA), "latitude": None}))
        self.assertFalse(c.mesma_arvore(f(), {**f("Persea americana", coleta=NOVA), "latitude": ""}))


class Parentesco(unittest.TestCase):
    def test_nomes(self):
        self.assertEqual(c.parentesco("Sapindus saponaria", "Sapindus saponaria, Cupania saponaria"), "mesma")
        self.assertEqual(c.parentesco("Ligustrum vulgare", "Ligustrum lucidum"), "genero")
        self.assertEqual(c.parentesco("Indeterminado", "Ficus sp."), "indefinida")
        self.assertEqual(c.parentesco("Caryota sp.", "Syagrus romanzoffiana"), "outra")


class Classificar(unittest.TestCase):
    def rodar(self):
        base = {1: f(), 2: f(lat=-23.21), 3: f("Leucaena leucocephala", lat=-23.22),
                4: f(lat=-23.23), 5: f(lat=-23.24), 6: f("Tipuana tipu", lat=-23.25)}
        fichas = {1: f(), 3: f("Persea americana", coleta=NOVA, lat=-23.30),
                  95_000: f(dap="33 cm", coleta=NOVA, lat=-23.21, norte=4),   # a 2 com outro código
                  95_001: f("Tipuana tipu", "5 cm", NOVA, 2, lat=-23.25)}     # muda no lugar da 6
        situacao = {1: "ok", 2: "nao_encontrada", 3: "ok", 4: "falha", 6: "nao_encontrada",
                    95_000: "ok", 95_001: "ok"}
        return base, fichas, *c.classificar(base, situacao, fichas)

    def test_situacoes(self):
        _, _, antigas, atuais = self.rodar()
        self.assertEqual({i: r["situacao"] for i, r in antigas.items()},
                         {1: "continua", 2: "troca", 3: "saiu", 4: "pendente", 5: "pendente", 6: "saiu"})
        self.assertEqual({i: r["situacao"] for i, r in atuais.items()},
                         {1: "continua", 3: "nova", 95_000: "troca", 95_001: "nova"})
        self.assertEqual(antigas[2]["novo_codigo"], 95_000)
        self.assertEqual(antigas[3]["motivo"], "codigo_reaproveitado")
        self.assertEqual(atuais[3]["motivo"], "codigo_reaproveitado")

    def test_a_conta_fecha(self):
        base, fichas, antigas, atuais = self.rodar()
        self.assertEqual(set(antigas), set(base))
        self.assertEqual(set(atuais), set(fichas))
        for s in ("continua", "troca"):
            self.assertEqual(sum(r["situacao"] == s for r in antigas.values()),
                             sum(r["situacao"] == s for r in atuais.values()))


class Trocas(unittest.TestCase):
    def test_uma_para_uma_e_a_mais_proxima(self):
        r = c.procurar_trocas({1: f(), 2: f(norte=6)}, {10: f(coleta=NOVA, norte=5), 11: f(coleta=NOVA, norte=1)})
        self.assertEqual({i: j for i, (j, _) in r.items()}, {1: 11, 2: 10})

    def test_limites(self):
        self.assertFalse(c.procurar_trocas({1: f()}, {10: f(norte=11)}))
        self.assertTrue(c.procurar_trocas({1: f()}, {10: f(norte=9.9)}))
        self.assertFalse(c.procurar_trocas({1: f("Indeterminado")}, {10: f("Indeterminado")}))



class Periodo(unittest.TestCase):
    def test_so_se_sabe_entre_as_duas_consultas(self):
        self.assertEqual(c.periodo({"consultada_em": "2025-04"}, None, "2026-12"), ("2025-04", "2026-12"))

    def test_vistoria_da_arvore_que_herdou_o_codigo_aperta_o_fim(self):
        antiga = {"consultada_em": "2024-06"}       # caso real 477
        self.assertEqual(c.periodo(antiga, {"data_coleta": "06/08/2025"}, "2026-12"), ("2024-06", "2025-08"))
        # vistoria anterior à última consulta não ajuda
        self.assertEqual(c.periodo(antiga, {"data_coleta": "01/02/2021"}, "2026-12"), ("2024-06", "2026-12"))
        self.assertEqual(c.periodo(antiga, {"data_coleta": None}, "2026-12"), ("2024-06", "2026-12"))


if __name__ == "__main__":
    unittest.main()
