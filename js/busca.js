// Campo de busca por número do QR Code, espécie, bairro ou região (usado no início e no mapa).
(function (S) {
  function sugerir(texto) {
    const t = S.norm(texto.trim());
    if (!t) return [];
    // Aceita "85000", "00085000" e o endereço completo lido do QR Code.
    const cod = t.match(/^(?:https?:\/\/)?(?:arvores\.sjc\.sp\.gov\.br\/)?0*(\d{1,8})$/);
    if (cod) {
      const i = S.indice(cod[1]);
      const k = S.indiceSaiu(cod[1]);
      if (i === undefined && k !== undefined) return [{ url: `#/saiu/${+cod[1]}`, nome: `Árvore ${+cod[1]}`, sub: `${S.arvore(k).especie.nome}, sem ficha hoje`, qtd: '' }];
      if (i === undefined) return [{ vazio: `Não há ficha para a árvore ${cod[1]}.` }];
      const a = S.arvore(i);
      return [{ url: `#/arvore/${a.codigo}`, nome: `Árvore ${a.codigo}`, sub: a.especie.nome, qtd: '' }];
    }
    const comeca = [], contem = [];
    const lugares = [...S.regioes, ...S.bairros].filter(l => l.qtd && (l.chave.startsWith(t) || t.length > 2 && l.chave.split(' ').some(p => p.startsWith(t)))).slice(0, 4)
      .map(l => ({ lugar: l, url: `#/mapa?${l.tipo}=${l.slug}`, nome: l.nome, sub: l.tipo === 'regiao' ? 'Região' : `Bairro, região ${S.regioes[l.regiao].nome}`, qtd: S.num(l.qtd) }));
    for (const e of S.especies) {
      if (!e.qtd) continue;
      if (e.chave.split(/[ ,]+/).some(p => p.startsWith(t)) || e.chave.startsWith(t)) comeca.push(e);
      else if (e.chave.includes(t)) contem.push(e);
    }
    const r = comeca.concat(contem).slice(0, 8 - lugares.length);
    if (!r.length && !lugares.length) return [{ vazio: 'Nenhuma espécie ou bairro com esse nome.' }];
    return lugares.concat(r.map(e => ({ especie: e, url: `#/mapa?especie=${e.slug}`, nome: e.nome, sub: e.cient, qtd: S.num(e.qtd) })));
  }

  document.querySelectorAll('[data-busca]').forEach(caixa => {
    const k = caixa.dataset.busca;
    caixa.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.500"/><path d="m15.500 15.500 5 5"/></svg>
      <input id="busca-${k}" type="text" enterkeyhint="search" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="sug-${k}"
        aria-label="Buscar por número do QR Code, espécie ou bairro" placeholder="Número, espécie ou bairro">
      <button class="apagar" type="button" aria-label="Apagar busca" hidden>&times;</button>
      <ul class="sugestoes" id="sug-${k}" role="listbox" hidden></ul>`;
    const campo = caixa.querySelector('input'), lista = caixa.querySelector('ul'), apagar = caixa.querySelector('.apagar');
    let itens = [], atual = -1;

    const fechar = () => { lista.hidden = true; campo.setAttribute('aria-expanded', 'false'); campo.removeAttribute('aria-activedescendant'); atual = -1; };
    const marcar = j => {
      atual = j;
      [...lista.children].forEach((li, x) => li.setAttribute('aria-selected', x === j));
      if (j >= 0) { campo.setAttribute('aria-activedescendant', `sug-${k}-${j}`); lista.children[j].scrollIntoView({ block: 'nearest' }); }
    };
    const abrir = () => {
      itens = sugerir(campo.value);
      apagar.hidden = !campo.value;
      if (!itens.length) return fechar();
      lista.innerHTML = itens.map((s, j) => s.vazio ? `<li class="vazio">${S.esc(s.vazio)}</li>`
        : `<li role="option" id="sug-${k}-${j}" data-j="${j}"><b>${S.esc(s.nome)}</b><span class="qtd">${s.qtd}</span><small>${S.esc(s.sub)}</small></li>`).join('');
      lista.hidden = false;
      campo.setAttribute('aria-expanded', 'true');
      marcar(itens[0].vazio ? -1 : 0);
    };
    const escolher = j => {
      const s = itens[j];
      if (!s || s.vazio) return;
      campo.value = '';
      apagar.hidden = true;
      fechar();
      campo.blur();
      if (s.especie && k === 'mapa') S.mapa.somarEspecie(s.especie);
      else if (s.lugar && k === 'mapa') S.mapa.escolherLugar(s.lugar);
      else location.hash = s.url;
    };
    campo.addEventListener('input', abrir);
    campo.addEventListener('focus', () => campo.value && abrir());
    campo.addEventListener('blur', () => setTimeout(fechar, 150));
    campo.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') { ev.preventDefault(); escolher(Math.max(atual, 0)); }
      else if (ev.key === 'Escape') fechar();
      else if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && !lista.hidden && !itens[0].vazio) {
        ev.preventDefault();
        marcar((atual + (ev.key === 'ArrowDown' ? 1 : itens.length - 1)) % itens.length);
      }
    });
    lista.addEventListener('mousedown', ev => ev.preventDefault());
    lista.addEventListener('click', ev => { const li = ev.target.closest('[data-j]'); if (li) escolher(+li.dataset.j); });
    apagar.addEventListener('click', () => { campo.value = ''; abrir(); campo.focus(); });
  });
})(window.SJC);
