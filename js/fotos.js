// Fotos da ficha: setas, contador, teclado, deslizar no celular e ver em tela cheia.
(function (S) {
  const PORTAL = 'https://arvores.sjc.sp.gov.br/Arvore/DownloadImg/';
  const seta = (d, nome) => `<button type="button" class="seta ${d < 0 ? 'antes' : 'depois'}" data-passo="${d}" aria-label="${nome}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg></button>`;

  S.galeria = (fotos, codigo) => !fotos.length ? '<div class="galeria"><p class="sem">Sem fotos no portal</p></div>'
    : `<div class="galeria" data-foto="0"><div class="fotos">${fotos.map((x, j) => `<img src="${PORTAL}${+x}" alt="Foto ${j + 1} de ${fotos.length} da árvore ${codigo}" loading="${j < 2 ? 'eager' : 'lazy'}">`).join('')}</div>
      ${fotos.length > 1 ? `${seta(-1, 'Foto anterior')}${seta(1, 'Próxima foto')}<span class="conta-fotos" aria-live="polite">1 de ${fotos.length}</span>` : ''}</div>`;

  function marcar(g, k) {
    const imgs = g.querySelectorAll('.fotos img'), conta = g.querySelector('.conta-fotos');
    g.dataset.foto = k;
    if (conta) conta.textContent = `${k + 1} de ${imgs.length}`;
    for (const j of [k, k + 1]) if (imgs[j]) imgs[j].loading = 'eager'; // a próxima já vem carregada
  }
  // Depois da última volta para a primeira.
  function ir(g, k, suave) {
    const f = g.querySelector('.fotos'), n = f ? f.children.length : 0;
    if (!n) return;
    k = (k + n) % n;
    marcar(g, k);
    f.scrollTo({ left: f.children[k].offsetLeft - f.children[0].offsetLeft, behavior: suave && !matchMedia('(prefers-reduced-motion:reduce)').matches ? 'smooth' : 'instant' });
  }

  // Deslizar com o dedo também atualiza o contador, quando a foto para.
  let parou;
  document.addEventListener('scroll', ev => {
    const f = ev.target;
    if (!f.classList || !f.classList.contains('fotos')) return;
    clearTimeout(parou);
    parou = setTimeout(() => marcar(f.parentElement, Math.round(f.scrollLeft / f.clientWidth)), 140);
  }, true);

  function ampliar(g) {
    const d = document.createElement('dialog'), k = +g.dataset.foto;
    d.className = 'ampliada';
    d.setAttribute('aria-label', 'Fotos em tela cheia');
    d.innerHTML = `<button type="button" class="fechar-fotos" aria-label="Fechar fotos">&times;</button>${g.outerHTML}`;
    d.addEventListener('click', ev => { if (!ev.target.closest('.seta') && !ev.target.matches('img')) d.close(); });
    d.addEventListener('close', () => { ir(g, +d.querySelector('.galeria').dataset.foto); d.remove(); });
    document.body.append(d);
    d.showModal();
    ir(d.querySelector('.galeria'), k);
  }

  document.addEventListener('click', ev => {
    const b = ev.target.closest('.seta'), g = ev.target.closest('.galeria');
    if (b) ir(g, +g.dataset.foto + +b.dataset.passo, true);
    else if (g && ev.target.matches('img') && !g.closest('dialog')) ampliar(g);
  });
  document.addEventListener('keydown', ev => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key], onde = document.querySelector('dialog.ampliada[open]') || ev.target.closest?.('.ficha');
    const g = d && onde && onde.querySelector('.galeria');
    if (!g || !g.dataset.foto) return;
    ev.preventDefault();
    ir(g, +g.dataset.foto + d, true);
  });
})(window.SJC);
