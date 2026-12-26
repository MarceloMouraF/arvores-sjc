// Troca de páginas pelo endereço (#/mapa, #/especies, #/arvore/85000...).
(function (S) {
  const titulos = { inicio: 'Árvores de São José', mapa: 'Mapa', rotas: 'Rotas', gpx: 'Como usar o GPX', app: 'No celular', especies: 'Espécies', historico: 'Histórico do cadastro', sobre: 'Sobre os dados' };
  let anterior = null;

  function rota(ev) {
    const [caminho, q = ''] = location.hash.replace(/^#\/?/, '').split('?');
    const [nome, valor] = caminho.split('/');
    const arvore = (nome === 'arvore' || nome === 'saiu') && /^\d{1,8}$/.test(valor || '');
    const pagina = arvore ? 'mapa' : titulos[nome] ? nome : 'inicio';

    document.querySelectorAll('[data-pagina]').forEach(p => { p.hidden = p.dataset.pagina !== pagina; });
    document.querySelectorAll('[data-rota]').forEach(a => a.dataset.rota === (pagina === 'gpx' ? 'rotas' : pagina) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    document.body.classList.toggle('no-mapa', pagina === 'mapa' || pagina === 'rotas');
    document.body.dataset.na = pagina;
    document.title = arvore ? `Árvore ${+valor}, Árvores de São José` : pagina === 'inicio' ? titulos.inicio : `${titulos[pagina]}, Árvores de São José`;

    if (arvore) S.mapa.abrirArvore(+valor, nome === 'saiu');
    else if (pagina === 'mapa') S.mapa.abrir(q);
    else if (pagina === 'rotas') S.rotas.abrir(valor, q);
    else if (pagina === 'gpx') {
      const v = document.getElementById('gpx-voltar'), antes = ev && ev.oldURL ? ev.oldURL.split('#')[1] || '' : '';
      if (antes !== '/gpx') {
        const havia = antes.startsWith('/rotas/');
        v.href = havia ? '#' + antes : '#/rotas';
        v.textContent = havia ? 'Voltar para a rota' : 'Fazer uma rota';
      }
    }
    if (pagina !== anterior) {
      window.scrollTo(0, 0);
      if (anterior) document.getElementById('conteudo').focus({ preventScroll: true });
    }
    anterior = pagina;
  }

  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-especie]');
    if (b) location.hash = `#/mapa?especie=${S.especies[+b.dataset.especie].slug}`;
  });
  window.addEventListener('hashchange', rota);
  rota();
})(window.SJC);
