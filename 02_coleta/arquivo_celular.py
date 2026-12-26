"""Junta o site inteiro num arquivo só, para abrir direto no celular.

    python arquivo_celular.py

Lê 03_site e grava 05_celular/arvores_sjc.html. Mapa de fundo, fotos e fontes
continuam vindo da internet.
"""
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SITE = RAIZ / "03_site"
SAIDA = RAIZ / "05_celular" / "arvores_sjc.html"


def juntar(html, ler):
    """Troca cada arquivo local citado na página pelo conteúdo dele."""
    html = re.sub(r'<link rel="stylesheet" href="((?!https?:)[^"]+)">',
                  lambda m: "<style>\n" + ler(m[1]) + "\n</style>", html)
    return re.sub(r'<script src="((?!https?:)[^"]+)" defer></script>',
                  lambda m: "<script>\n" + ler(m[1]).replace("</script", "<\\/script") + "\n</script>", html)


def main():
    html = (SITE / "index.html").read_text(encoding="utf-8")
    # No site, as ruas só são buscadas ao abrir a página de rotas. Aqui precisam ir junto.
    primeiro = '<script src="dados/rotas.js" defer></script>'
    if primeiro not in html:
        print("não achei onde colocar as ruas no index.html")
        return 1
    html = html.replace(primeiro, primeiro + '\n<script src="dados/ruas.js" defer></script>')
    html = re.sub(r'<link rel="(?:manifest|apple-touch-icon)"[^>]*>\n', '', html)  # o arquivo único não instala como aplicativo
    html = juntar(html, lambda c: (SITE / c).read_text(encoding="utf-8"))
    sobrou = re.findall(r'(?:src|href)="((?:js|css|dados)/[^"]+)"', html)
    if sobrou:
        print("ficaram de fora:", ", ".join(sobrou))
        return 1
    SAIDA.parent.mkdir(exist_ok=True)
    SAIDA.write_text(html, encoding="utf-8")
    print(f"{SAIDA} ({SAIDA.stat().st_size/1e6:.1f} MB)")
    return 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
