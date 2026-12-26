// "Comece pelo seu bairro": um mapa vivo na página inicial.
// Enquanto a biblioteca do mapa não chega (ou se ela falhar), vale um desenho fixo dos mesmos pontos.
(function (S) {
  const $ = id => document.getElementById(id), OFM = 'https://tiles.openfreemap.org';
  const area = $('retrato-area'), FRUTA = '#ffc629', DEMAIS = '#a8e07a', MATA = '#123f2d';
  let regiao = -1, bairro = -1, mapa = null, vivo = false;

  // ---------------------------------------------------------------- desenho fixo
  function retrato() {
    const cv = $('retrato'), L = cv.clientWidth, A = cv.clientHeight;
    if (vivo || L < 60 || A < 60) return;
    const cx = regiao < 0 ? null : S.regioes[regiao].caixa;
    const [[o, s], [l, t]] = cx ? [[cx[0], cx[1]], [cx[2], cx[3]]] : S.limites, k = Math.cos((s + t) / 2 * Math.PI / 180);
    const esc = Math.min((L - 24) / ((l - o) * k), (A - 24) / (t - s));
    const mx = (L - (l - o) * k * esc) / 2, my = (A - (t - s) * esc) / 2;
    const px = x => mx + (x - o) * k * esc, py = y => my + (t - y) * esc;
    const r = Math.min(devicePixelRatio || 1, 2), c = cv.getContext('2d');
    cv.width = L * r;
    cv.height = A * r;
    c.scale(r, r);
    const raio = regiao >= 0 ? 1.7 : S.n > 60000 ? .9 : S.n > 25000 ? 1.1 : 1.4;
    // Em blocos pequenos, para nenhuma das duas cores cobrir a outra.
    c.globalAlpha = .85;
    for (let b = 0; b < S.noMapa.length; b += 400) for (const fruta of [false, true]) {
      c.fillStyle = fruta ? FRUTA : DEMAIS;
      c.beginPath();
      for (const i of S.noMapa.slice(b, b + 400)) {
        if (S.especies[S.col.e[i]].fruta !== fruta || regiao >= 0 && S.col.r[i] !== regiao) continue;
        const x = px(S.col.lon[i]), y = py(S.col.lat[i]);
        c.moveTo(x + raio, y);
        c.arc(x, y, raio, 0, 6.283);
      }
      c.fill();
    }
    const sv = $('retrato-bairros');
    sv.setAttribute('viewBox', `0 0 ${L} ${A}`);
    sv.innerHTML = S.bairros.map(b => `<path data-bairro="${b.i}" class="${regiao >= 0 && b.regiao !== regiao ? 'fora' : ''}" d="${b.poligonos.flat().map(a => 'M' + a.map(([x, y]) => `${px(x).toFixed(1)} ${py(y).toFixed(1)}`).join('L') + 'Z').join('')}"/>`).join('');
  }
  new ResizeObserver(retrato).observe(area);
  $('retrato-bairros').addEventListener('click', ev => { const b = S.bairros[ev.target.dataset.bairro]; if (b) escolher(b); });

  // ---------------------------------------------------------------- mapa vivo
  const col = f => ({ type: 'FeatureCollection', features: f });
  const largura = (a, b, c) => ['interpolate', ['exponential', 1.5], ['zoom'], 10, a, 14, b, 18, c];
  const estilo = () => ({
    version: 8, glyphs: OFM + '/fonts/{fontstack}/{range}.pbf',
    sources: {
      base: { type: 'vector', url: OFM + '/planet' },
      arvores: { type: 'geojson', data: S.pontos(), attribution: 'Árvores: Prefeitura de São José dos Campos' },
      bairros: { type: 'geojson', data: col(S.bairros.map(b => ({ type: 'Feature', id: b.i + 1, properties: {}, geometry: { type: 'MultiPolygon', coordinates: b.poligonos } }))) },
      nomes: { type: 'geojson', data: col(S.bairros.map(b => ({ type: 'Feature', properties: { nome: b.nome, qtd: S.num(b.qtd), ordem: -b.qtd }, geometry: { type: 'Point', coordinates: b.rotulo } }))) } },
    layers: [
      { id: 'chao', type: 'background', paint: { 'background-color': MATA } },
      { id: 'agua', type: 'fill', source: 'base', 'source-layer': 'water', paint: { 'fill-color': '#0c3440' } },
      { id: 'ruas', type: 'line', source: 'base', 'source-layer': 'transportation', minzoom: 11, filter: ['in', ['get', 'class'], ['literal', ['secondary', 'tertiary', 'minor', 'service']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-opacity': ['interpolate', ['linear'], ['zoom'], 11, .05, 14, .14], 'line-width': largura(.4, 1.6, 14) } },
      { id: 'avenidas', type: 'line', source: 'base', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-opacity': .2, 'line-width': largura(.8, 3, 20) } },
      { id: 'bairro', type: 'fill', source: 'bairros', paint: { 'fill-color': ['case', ['boolean', ['feature-state', 'sobre'], false], FRUTA, ['boolean', ['feature-state', 'fora'], false], '#0b2a1d', '#fff'],
        'fill-opacity': ['case', ['boolean', ['feature-state', 'sobre'], false], .22, ['boolean', ['feature-state', 'fora'], false], .6, .03] } },
      { id: 'arvores', type: 'circle', source: 'arvores', filter: ['<', ['get', 's'], 3], paint: {
        'circle-color': ['case', ['==', ['get', 'frutiferas'], 1], FRUTA, DEMAIS], 'circle-opacity': .88,
        'circle-radius': ['interpolate', ['exponential', 1.6], ['zoom'], 10, 1, 13, 2.2, 15, ['*', 4, ['sqrt', ['/', ['get', 'h'], 50]]], 18, ['*', 12, ['sqrt', ['/', ['get', 'h'], 50]]]] } },
      { id: 'limite', type: 'line', source: 'bairros', paint: { 'line-color': ['case', ['boolean', ['feature-state', 'eleito'], false], FRUTA, '#fff'], 'line-opacity': ['case', ['boolean', ['feature-state', 'eleito'], false], 1, .38], 'line-width': ['case', ['boolean', ['feature-state', 'eleito'], false], 3, 1] } },
      { id: 'rua-nome', type: 'symbol', source: 'base', 'source-layer': 'transportation_name', minzoom: 14.5, layout: { 'symbol-placement': 'line', 'text-field': ['coalesce', ['get', 'name'], ''], 'text-font': ['Noto Sans Regular'], 'text-size': 13 },
        paint: { 'text-color': '#cfe6cd', 'text-halo-color': MATA, 'text-halo-width': 1.6 } },
      { id: 'bairro-nome', type: 'symbol', source: 'nomes', minzoom: 11, maxzoom: 15, layout: { 'text-field': ['format', ['get', 'nome'], {}, '\n', {}, ['get', 'qtd'], { 'font-scale': .88 }], 'text-font': ['Noto Sans Bold'],
        'text-size': 14, 'text-max-width': 8, 'text-padding': 4, 'symbol-sort-key': ['get', 'ordem'] }, paint: { 'text-color': '#fff', 'text-halo-color': '#0b2a1de6', 'text-halo-width': 2 } }] });

  function criar() {
    if (mapa) return;
    try {
      mapa = new maplibregl.Map({
        container: 'cidade-mapa', style: estilo(), bounds: S.limites, fitBoundsOptions: { padding: 12 }, minZoom: 8.5, maxZoom: 19,
        dragRotate: false, pitchWithRotate: false, attributionControl: { compact: true },
        // A roda do mouse e um dedo só continuam rolando a página.
        cooperativeGestures: true,
        locale: { 'NavigationControl.ZoomIn': 'Aproximar', 'NavigationControl.ZoomOut': 'Afastar', 'AttributionControl.ToggleAttribution': 'Mostrar créditos do mapa',
          'CooperativeGesturesHandler.WindowsHelpText': 'Segure Ctrl e role para aproximar', 'CooperativeGesturesHandler.MacHelpText': 'Segure ⌘ e role para aproximar',
          'CooperativeGesturesHandler.MobileHelpText': 'Use dois dedos para mover o mapa' } });
    } catch { return; } // sem WebGL, fica o desenho fixo
    mapa.touchZoomRotate.disableRotation();
    mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    mapa.once('load', () => {
      const c = document.querySelector('#cidade-mapa .maplibregl-ctrl-attrib');
      if (c) { c.classList.remove('maplibregl-compact-show'); c.removeAttribute('open'); }
    });
    // Troca o desenho pelo mapa quando as árvores já estão nele, mesmo que as ruas ainda não.
    mapa.on('sourcedata', function pronto(ev) {
      if (vivo || ev.sourceId !== 'arvores' || !mapa.isSourceLoaded('arvores')) return;
      vivo = true;
      mapa.off('sourcedata', pronto);
      area.classList.add('vivo');
      marcar();
      if (regiao >= 0 || bairro >= 0) enquadrar(0);
    });

    const dica = $('retrato-dica');
    let sobre = 0;
    const realcar = b => {
      const id = b ? b.i + 1 : 0;
      if (id === sobre) return;
      if (sobre) mapa.setFeatureState({ source: 'bairros', id: sobre }, { sobre: false });
      if (id) mapa.setFeatureState({ source: 'bairros', id }, { sobre: true });
      sobre = id;
    };
    const arvoreEm = p => {
      if (mapa.getZoom() < 14) return null;
      const f = mapa.queryRenderedFeatures([[p.x - 10, p.y - 10], [p.x + 10, p.y + 10]], { layers: ['arvores'] });
      const d = x => { const q = mapa.project(x.geometry.coordinates); return (q.x - p.x) ** 2 + (q.y - p.y) ** 2; };
      return f.length ? f.reduce((a, b) => d(b) < d(a) ? b : a) : null;
    };
    const bairroEm = q => S.bairros.find(b => S.dentro(b, q.lng, q.lat));
    mapa.on('mousemove', e => {
      if (!vivo || !matchMedia('(hover:hover)').matches) return;
      const f = arvoreEm(e.point), b = f ? null : bairroEm(e.lngLat), outro = b && b.i !== bairro ? b : null;
      mapa.getCanvas().style.cursor = f || outro ? 'pointer' : '';
      realcar(outro);
      dica.hidden = !f && !outro;
      if (dica.hidden) return;
      dica.innerHTML = f ? `<b>${S.esc(S.especies[f.properties.e].nome)}</b> árvore ${S.col.id[f.properties.i]}` : `<b>${S.esc(b.nome)}</b> ${S.num(b.qtd)} árvore${b.qtd === 1 ? '' : 's'}`;
      dica.style.left = Math.min(area.clientWidth - 230, e.point.x + 14) + 'px';
      dica.style.top = Math.max(4, e.point.y - 42) + 'px';
    });
    mapa.on('mouseout', () => { dica.hidden = true; if (vivo) realcar(null); });
    mapa.on('click', e => {
      if (!vivo) return;
      const f = arvoreEm(e.point), b = bairroEm(e.lngLat);
      if (f) location.hash = `#/arvore/${S.col.id[f.properties.i]}`;
      else if (b && b.i !== bairro) escolher(b);
    });
  }
  // Só abre o mapa quando a pessoa chega perto dele.
  new IntersectionObserver((v, o) => {
    if (!v.some(x => x.isIntersecting)) return;
    o.disconnect();
    S.biblioteca.then(criar, () => {});
  }, { rootMargin: '300px' }).observe(area);

  // ---------------------------------------------------------------- escolher um lugar
  function marcar() {
    if (vivo) for (const b of S.bairros) mapa.setFeatureState({ source: 'bairros', id: b.i + 1 }, { fora: regiao >= 0 && b.regiao !== regiao, eleito: b.i === bairro });
  }
  function enquadrar(tempo = 900) {
    const l = S.bairros[bairro] || S.regioes[regiao], c = l && l.caixa;
    mapa.fitBounds(c ? [[c[0], c[1]], [c[2], c[3]]] : S.limites, { padding: 24, maxZoom: 16, duration: tempo });
  }
  function lista() {
    $('regioes').innerHTML = [{ i: -1, nome: 'Todas' }, ...S.regioes].map(r => `<button type="button" data-r="${r.i}" aria-pressed="${r.i === regiao}">${S.esc(r.nome)}</button>`).join('');
    const l = S.bairros.filter(b => b.qtd && (regiao < 0 || b.regiao === regiao)).sort((a, b) => b.qtd - a.qtd), maior = l.length ? l[0].qtd : 1;
    const topo = l.slice(0, 8);
    if (bairro >= 0 && !topo.some(b => b.i === bairro)) topo.splice(7, 1, S.bairros[bairro]);
    $('bairros-lista').innerHTML = topo.map(b => `<li><button type="button" data-b="${b.i}" aria-pressed="${b.i === bairro}"><span>${S.esc(b.nome)}</span><i><u style="width:${(b.qtd / maior * 100).toFixed(1)}%"></u></i><b>${S.num(b.qtd)}</b></button></li>`).join('');
    const lugar = S.bairros[bairro] || S.regioes[regiao];
    $('cidade-abrir').textContent = lugar ? `Abrir ${lugar.nome} com filtros` : 'Abrir o mapa com filtros';
    $('cidade-abrir').href = lugar ? `#/mapa?${lugar.tipo}=${lugar.slug}` : '#/mapa';
  }
  function mostrar() {
    lista();
    marcar();
    if (vivo) enquadrar(); else retrato();
  }
  function escolher(b) {
    bairro = b.i;
    regiao = b.regiao;
    mostrar();
  }
  $('regioes').addEventListener('click', ev => { const b = ev.target.closest('[data-r]'); if (b) { regiao = +b.dataset.r; bairro = -1; mostrar(); } });
  $('bairros-lista').addEventListener('click', ev => { const b = ev.target.closest('[data-b]'); if (b) escolher(S.bairros[b.dataset.b]); });
  lista();
})(window.SJC);
