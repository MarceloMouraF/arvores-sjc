// Página de rotas: as seis formas de fazer uma rota, o resultado, o perfil de subidas e a exportação.
// As contas ficam em caminhos.js.
(function (S) {
  const $ = id => document.getElementById(id), esc = S.esc, num = S.num;
  const COR = '#6d2e8f', IGREME = .08; // roxo de ipê; 8% ou mais é trecho íngreme
  const ICONES = {
    montar: '<path d="M5 19c6 0 3-7 7-7s1-7 7-7"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/>',
    sugerir: '<path d="M12 3l1.8 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800zM19 16v4M17 18h4"/>',
    pracas: '<path d="M12 21v-6M4 21h16"/><circle cx="12" cy="9" r="6"/>',
    ate: '<path d="M4 12h15M13 6l6 6-6 6"/>',
    prontas: '<path d="M4 6h16M4 12h16M4 18h10"/>',
    arquivo: '<path d="M12 15V4M8 8l4-4 4 4M5 14v5h14v-5"/>',
  };
  const MODOS = {
    montar: ['Montar a minha', 'Toque no mapa e veja os km na hora.'],
    sugerir: ['Sugerir uma para mim', 'Diga os km e as árvores que quer ver.'],
    pracas: ['Passar por praças', 'Escolha as praças ou só a distância.'],
    ate: ['Ir de um lugar a outro', 'Pelo caminho mais arborizado.'],
    prontas: ['Rotas prontas', 'Para sair agora, com km e subidas.'],
    arquivo: ['Ver uma rota que já faço', 'Abra o arquivo do relógio ou do Strava.'],
  };
  const PACE = { de: 210, ate: 600, passo: 5, padrao: 390 }; // segundos por km
  const minSeg = m => { const s = Math.round(m * 60), h = Math.floor(s / 3600), d = n => String(n).padStart(2, '0'); return h ? `${h}:${d(Math.floor(s / 60) % 60)}:${d(s % 60)}` : `${Math.floor(s / 60)}:${d(s % 60)}`; };
  function lerPace() {
    try { const v = +localStorage.getItem('pace'); return v >= PACE.de && v <= PACE.ate ? v : PACE.padrao; } catch { return PACE.padrao; }
  }
  const CURTOS = { montar: 'Sua rota', sugerir: 'Sugestão', pracas: 'Praças', ate: 'Ida', prontas: 'Prontas', arquivo: 'Seu trajeto' };
  const E = { modo: '', tela: 'pedido', de: null, ate: null, pontos: [], volta: 'fechar', entre: '', ranking: ['ipes', 'frutiferas'], km: 5, voltar: true, subida: '', pracas: true, escolhidas: [], aMais: .25, opcoes: [], atual: 0, nome: '', pace: lerPace(), ver: { vistas: true, todas: true, pracas: true }, nomes: null };
  let R = null, mapa, camadas, pronto = false, marcas = [], cursor, conta = 0;
  const celular = () => matchMedia('(max-width:860px)').matches;
  const atual = () => E.opcoes[E.atual] || null;
  const tempo = m => m < 60 ? `${Math.max(1, Math.round(m))} min` : `${Math.floor(Math.round(m) / 60)} h ${String(Math.round(m) % 60).padStart(2, '0')}`;
  const nomeInteresse = k => k[0] === '=' ? (S.porSlug.get(k.slice(1)) || {}).nome : S.interesses[k][0].split(',')[0];
  const plural = (q, um, varios) => `${num(q)} ${q === 1 ? um : varios}`;

  // ---------------------------------------------------------------- dados das ruas, só quando a página abre
  let ruas;
  function carregarRuas() {
    return ruas || (ruas = new Promise((ok, erro) => {
      if (window.SJC_RUAS) return ok();
      const s = document.createElement('script');
      s.src = 'dados/ruas.js';
      s.onload = ok;
      s.onerror = () => { ruas = null; erro(); };
      document.head.append(s);
    }).then(() => new Promise(ok => setTimeout(() => { R = R || S.abrirRuas(window.SJC_RUAS); ok(); }, 30))));
  }

  // ---------------------------------------------------------------- mapa
  const col = f => ({ type: 'FeatureCollection', features: f });
  const linha = (c, p = {}) => ({ type: 'Feature', properties: p, geometry: { type: 'LineString', coordinates: c } });
  const ponto = (c, p = {}) => ({ type: 'Feature', properties: p, geometry: { type: 'Point', coordinates: c } });
  // Regiões de longe e bairros mais de perto, para a pessoa se achar antes de marcar a saída.
  // Com um ponto ou uma rota no mapa, eles saem e só as regiões voltam, se ela se afastar bastante.
  const ATE_REGIAO = 12.4, ATE_BAIRRO = 14.2, comRota = () => celular() ? 11 : 11.6; // a cidade inteira na tela
  let nomesDoFundo = [];
  function porLugares() {
    for (const [id, lista, tamanho] of [['regioes', S.regioes, 18], ['bairros', S.bairros, 14]]) {
      mapa.addSource(id, { type: 'geojson', data: col(lista.map(l => ({ type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: l.poligonos } }))) });
      mapa.addSource(id + '-nome', { type: 'geojson', data: col(lista.map(l => ponto(l.rotulo, { nome: l.nome, ordem: -l.qtd }))) });
      mapa.addLayer({ id: id + '-linha', type: 'line', source: id, layout: { 'line-join': 'round' }, paint: { 'line-color': '#123f2d', 'line-opacity': .6, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 14, 1.8] } });
      mapa.addLayer({ id: id + '-nome', type: 'symbol', source: id + '-nome', layout: { 'text-field': ['get', 'nome'], 'text-font': ['Noto Sans Bold'], 'text-size': tamanho, 'text-max-width': 8, 'text-line-height': 1.15, 'text-padding': 3, 'symbol-sort-key': ['get', 'ordem'] },
        paint: { 'text-color': '#123f2d', 'text-halo-color': '#fffffff2', 'text-halo-width': 2.2 } });
    }
  }
  /** Ainda sem ponto nem rota: os bairros ajudam a escolher a saída. */
  const livre = () => !E.opcoes.length && !(E.modo === 'montar' ? E.pontos.length : ['sugerir', 'pracas', 'ate'].includes(E.modo) && (E.de || E.ate));
  const cor = classe => `<i class="ponto ${classe}"></i>`;
  const gruposDeCamadas = () => [
    { titulo: 'Árvores', itens: [{ k: 'vistas', nome: 'Da rota', selo: cor('verde'), sim: E.ver.vistas }, { k: 'todas', nome: 'Outras', selo: cor('claro'), sim: E.ver.todas }] },
    { titulo: 'Cidade', itens: [{ k: 'pracas', nome: 'Praças', selo: '<i class="camada-cor praca"></i>', sim: E.ver.pracas }, { k: 'nomes', nome: 'Bairros', selo: '<i class="camada-cor limite"></i>', sim: E.nomes ?? livre() }] }];
  function verCamadas() {
    for (const [k, camadasDela] of [['vistas', ['vistas']], ['todas', ['todas']], ['pracas', ['pracas', 'pracas-linha', 'pracas-nome']]]) for (const c of camadasDela) mapa.setLayoutProperty(c, 'visibility', E.ver[k] ? 'visible' : 'none');
    localizar();
    camadas.pintar();
  }
  function localizar() {
    // Sem escolha em Camadas (null), valem as regras acima. Ligado, os bairros ficam em qualquer zoom.
    const comBairros = E.nomes ?? livre(), sempre = E.nomes === true;
    for (const t of ['-linha', '-nome']) {
      mapa.setLayerZoomRange('regioes' + t, 0, comBairros ? ATE_REGIAO : comRota());
      mapa.setLayerZoomRange('bairros' + t, ATE_REGIAO, sempre ? 24 : ATE_BAIRRO);
      mapa.setLayoutProperty('regioes' + t, 'visibility', E.nomes === false ? 'none' : 'visible');
      mapa.setLayoutProperty('bairros' + t, 'visibility', comBairros ? 'visible' : 'none');
    }
    // Os nomes do mapa de fundo dão lugar aos nossos enquanto eles aparecem.
    for (const [id, min] of nomesDoFundo) mapa.setLayerZoomRange(id, E.nomes === false ? min : Math.max(min, sempre ? 23 : comBairros ? ATE_BAIRRO : comRota()), 24);
  }
  function criarMapa() {
    if (mapa) return mapa.resize();
    mapa = new maplibregl.Map({ container: 'mapa-rotas', style: 'https://tiles.openfreemap.org/styles/positron', bounds: S.limites, fitBoundsOptions: { padding: { ...margem(), top: 30 } },
      minZoom: 9, maxZoom: 19, ...S.GIRO, attributionControl: { compact: true, customAttribution: 'Altitude: IGC e Copernicus' },
      locale: { 'NavigationControl.ZoomIn': 'Aproximar', 'NavigationControl.ZoomOut': 'Afastar', 'AttributionControl.ToggleAttribution': 'Mostrar créditos do mapa', ...S.GIRO_TEXTOS } });
    window.addEventListener('resize', () => mapa.resize());
    S.controles(mapa, t => avisar(t));
    camadas = S.camadas(mapa, { grupos: gruposDeCamadas, aoAbrir: () => { if (celular()) gaveta(false); },
      mudar: (k, sim) => { if (k === 'nomes') E.nomes = sim; else E.ver[k] = sim; if (pronto) verCamadas(); } });
    mapa.on('style.load', () => {
      S.tingir(mapa, true);
      nomesDoFundo = mapa.getStyle().layers.filter(c => c['source-layer'] === 'place').map(c => [c.id, c.minzoom || 0]);
      for (const id of ['pracas', 'outras', 'rota', 'ingreme', 'vistas', 'kms', 'cursor']) mapa.addSource(id, { type: 'geojson', data: col([]) });
      mapa.addSource('todas', { type: 'geojson', data: S.pontos(), attribution: 'Árvores: Prefeitura de São José dos Campos' });
      const naPraca = ['boolean', ['get', 'sim'], false];
      mapa.addLayer({ id: 'pracas', type: 'fill', source: 'pracas', paint: { 'fill-color': ['case', naPraca, '#ffc629', '#8fc873'], 'fill-opacity': ['case', naPraca, .75, .45] } });
      mapa.addLayer({ id: 'pracas-linha', type: 'line', source: 'pracas', paint: { 'line-color': ['case', naPraca, '#8a6400', '#3f7d3a'], 'line-width': ['case', naPraca, 2, 1] } });
      mapa.addLayer({ id: 'todas', type: 'circle', source: 'todas', filter: ['<', ['get', 's'], 3], paint: { 'circle-color': '#1c7c43', 'circle-opacity': ['interpolate', ['linear'], ['zoom'], 12, .12, 16, .35], 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, .8, 15, 2.2, 18, 6] } });
      porLugares();
      const larga = (a, b) => ['interpolate', ['linear'], ['zoom'], 11, a, 16, b], canto = { 'line-join': 'round', 'line-cap': 'round' };
      mapa.addLayer({ id: 'outras', type: 'line', source: 'outras', layout: canto, paint: { 'line-color': '#5f6b63', 'line-width': larga(3, 5), 'line-opacity': .65 } });
      mapa.addLayer({ id: 'outras-toque', type: 'line', source: 'outras', paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 22 } });
      mapa.addLayer({ id: 'rota-borda', type: 'line', source: 'rota', layout: canto, paint: { 'line-color': '#fff', 'line-width': larga(7, 12) } });
      mapa.addLayer({ id: 'rota', type: 'line', source: 'rota', layout: canto, paint: { 'line-color': COR, 'line-width': larga(4, 7) } });
      mapa.addLayer({ id: 'ingreme', type: 'line', source: 'ingreme', paint: { 'line-color': '#fff', 'line-width': larga(1.6, 3), 'line-dasharray': [1.2, 1.2] } });
      mapa.addImage('sentido', seta(), { pixelRatio: 2 });
      mapa.addLayer({ id: 'sentido', type: 'symbol', source: 'rota', minzoom: 12, layout: { 'symbol-placement': 'line', 'symbol-spacing': 130, 'icon-image': 'sentido', 'icon-size': ['interpolate', ['linear'], ['zoom'], 12, .7, 16, 1.1], 'icon-allow-overlap': true } });
      mapa.addLayer({ id: 'vistas', type: 'circle', source: 'vistas', paint: { 'circle-color': ['case', ['==', ['get', 'f'], 1], '#f39c18', '#1c7c43'],
        'circle-opacity': ['case', ['==', ['get', 'q'], 1], .95, .4], 'circle-stroke-color': ['case', ['==', ['get', 'f'], 1], '#7a4700', '#fff'],
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 13, 0, 15, ['*', ['get', 'q'], 1.2]],
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, ['+', .6, ['get', 'q']], 14, ['+', 1.4, ['*', ['get', 'q'], 1.8]], 17, ['+', 4, ['*', ['get', 'q'], 4]]] } });
      mapa.addLayer({ id: 'kms-ponto', type: 'circle', source: 'kms', paint: { 'circle-color': '#fff', 'circle-stroke-color': COR, 'circle-stroke-width': 2.5, 'circle-radius': 5 } });
      mapa.addLayer({ id: 'kms', type: 'symbol', source: 'kms', layout: { 'text-field': ['concat', ['get', 'k'], ' km'], 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': .7, 'text-padding': 4 }, paint: { 'text-color': '#4a1c63', 'text-halo-color': '#fff', 'text-halo-width': 2.2 } });
      mapa.addLayer({ id: 'pracas-nome', type: 'symbol', source: 'pracas', minzoom: 14.2, filter: ['==', ['get', 'v'], 0], layout: { 'text-field': ['get', 'nome'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-max-width': 9 }, paint: { 'text-color': '#123f2d', 'text-halo-color': '#fffffff2', 'text-halo-width': 1.8 } });
      mapa.addLayer({ id: 'cursor', type: 'circle', source: 'cursor', paint: { 'circle-radius': 8, 'circle-color': '#ffc629', 'circle-stroke-color': '#10291e', 'circle-stroke-width': 3 } });
      setTimeout(() => { const c = document.querySelector('#mapa-rotas .maplibregl-ctrl-attrib'); if (c) { c.classList.remove('maplibregl-compact-show'); c.removeAttribute('open'); } }, 5000);
      pronto = true;
      desenhar(true);
    });
    mapa.on('click', aoTocar);
    mapa.on('mousemove', e => {
      if (!pronto || !R) return;
      const opcao = mapa.queryRenderedFeatures(e.point, { layers: ['outras-toque'] }).length;
      const praca = E.modo === 'pracas' && R.pracaEm(e.lngLat.lng, e.lngLat.lat);
      mapa.getCanvas().style.cursor = opcao || praca ? 'pointer' : esperandoToque() ? 'crosshair' : '';
    });
  }
  function seta() {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = 24;
    g.strokeStyle = '#fff'; g.lineWidth = 4; g.lineCap = g.lineJoin = 'round';
    g.beginPath(); g.moveTo(8, 5); g.lineTo(16, 12); g.lineTo(8, 19); g.stroke();
    return g.getImageData(0, 0, 24, 24);
  }
  const esperandoToque = () => E.modo === 'montar' || E.modo === 'sugerir' && E.tela === 'pedido' || E.modo === 'ate' && !(E.de && E.ate) || E.modo === 'pracas' && !E.de;

  function lugarEm(lon, lat) {
    const { i, longe } = R.no(lon, lat);
    if (longe > 450) { avisar('Ainda não há ruas mapeadas aí. Escolha um ponto mais perto das árvores.'); return null; }
    return { i, nome: R.nomeDoNo(i) };
  }
  function aoTocar(e) {
    if (!R || !pronto || camadas.tocou() || !E.modo) return;
    const { lng, lat } = e.lngLat, outra = mapa.queryRenderedFeatures([[e.point.x - 8, e.point.y - 8], [e.point.x + 8, e.point.y + 8]], { layers: ['outras-toque'] })[0];
    if (outra && E.modo === 'prontas') return void (location.hash = `#/rotas/prontas?r=${outra.properties.i}`);
    if (outra && E.modo !== 'montar') return escolherOpcao(outra.properties.i);
    if (E.modo === 'pracas' && E.de) {
      const p = R.pracaEm(lng, lat);
      return p ? alternarPraca(p) : avisar('Toque em uma praça, em verde, para incluir ou tirar.');
    }
    if (!esperandoToque()) return;
    const l = lugarEm(lng, lat);
    if (!l) return;
    if (E.modo === 'montar') { if (!E.pontos.length || E.pontos[E.pontos.length - 1].i !== l.i) E.pontos.push(l); if (E.pontos.length === 1 && mapa.getZoom() < 13.5) mapa.easeTo({ center: R.grau(l.i), zoom: 14.5 }); return calcular(); }
    if (E.modo === 'ate' && E.de) E.ate = l; else E.de = l;
    mudou();
  }

  function margem() {
    const p = $('r-painel'), alto = celular() && p.classList.contains('aberto') ? p.offsetHeight - 64 : 0;
    return { top: 74, left: celular() ? 26 : 60, right: celular() ? 26 : 60, bottom: alto + 40 };
  }
  function enquadrar(pts, max = 16) {
    if (!pronto || !pts.length) return;
    mapa.resize();
    const lo = pts.map(p => p[0]), la = pts.map(p => p[1]);
    mapa.fitBounds([[Math.min(...lo), Math.min(...la)], [Math.max(...lo), Math.max(...la)]], { padding: margem(), maxZoom: max, duration: 600, bearing: mapa.getBearing() });
  }
  /** Coloca no mapa a rota escolhida, as outras opções, as praças e os pontos marcados. */
  function desenhar(mover) {
    if (!pronto) return;
    verCamadas();
    if (!R) return;
    const r = atual(), quer = E.ranking, pede = E.modo === 'sugerir' || E.modo === 'ate';
    const poe = (id, f) => mapa.getSource(id).setData(col(f));
    const naLista = E.modo === 'prontas' && !r;
    poe('outras', naLista ? lerProntas().map((o, i) => linha(o.desenho, { i })) : E.opcoes.map((o, i) => linha(o.linha, { i })).filter((_, i) => i !== E.atual));
    poe('rota', r ? [linha(r.linha)] : []);
    const fortes = [];
    if (r) for (let i = 1, t = null; i < r.perfil.length; i++) {
      const p = r.perfil[i], c = q => [S_LON(q), S_LAT(q)];
      if (Math.abs(p.i) >= IGREME) { if (!t) fortes.push(linha(t = [c(r.perfil[i - 1])])); t.push(c(p)); } else t = null;
    }
    poe('ingreme', fortes);
    const interessa = t => !pede || !quer.length || quer.some(k => k[0] === '=' ? S.especies[S.col.e[t]].slug === k.slice(1) : S.interesses[k][1](S.especies[S.col.e[t]], S.col.h[t]));
    poe('vistas', r ? r.arvores.map(t => ponto([S.col.lon[t], S.col.lat[t]], { f: +S.especies[S.col.e[t]].fruta, q: +interessa(t) })) : []);
    const kms = [];
    if (r) { const cada = r.km > 12 ? 2 : 1; let k = cada; for (const p of r.perfil) if (p.d >= k * 1000) { kms.push(ponto([S_LON(p), S_LAT(p)], { k: String(k) })); k += cada; } }
    poe('kms', kms);
    const doCaminho = new Set(E.modo === 'pracas' ? E.escolhidas.map(p => p.i) : r ? r.pracas.map(p => p.i) : []);
    poe('pracas', R.pracas.map(p => ({ type: 'Feature', properties: { nome: p.nome, v: +p.semNome, sim: doCaminho.has(p.i) }, geometry: { type: 'MultiPolygon', coordinates: p.contorno.map(a => [a]) } })));
    marcas.forEach(m => m.remove());
    marcas = [];
    const marcar = (l, texto, classe, arrastar) => {
      const d = document.createElement('div');
      d.className = 'marca-rota ' + classe;
      d.textContent = texto;
      d.setAttribute('aria-label', l.nome);
      const m = new maplibregl.Marker({ element: d, draggable: !!arrastar }).setLngLat(R.grau(l.i)).addTo(mapa);
      if (arrastar) m.on('dragend', () => { const { lng, lat } = m.getLngLat(), n = lugarEm(lng, lat); if (n) arrastar(n); else desenhar(); });
      marcas.push(m);
    };
    if (E.modo === 'montar') E.pontos.forEach((l, i) => marcar(l, i ? String(i + 1) : 'A', i ? '' : 'saida', n => { E.pontos[i] = n; calcular(); }));
    else {
      if (E.de && E.modo !== 'arquivo' && E.modo !== 'prontas') marcar(E.de, 'A', 'saida', E.tela === 'pedido' || E.modo === 'pracas' || E.modo === 'ate' ? n => { E.de = n; mudou(); } : null);
      if (E.ate && E.modo === 'ate') marcar(E.ate, 'B', 'chegada', n => { E.ate = n; mudou(); });
      if (r && E.modo === 'pracas' && r.ordem) r.ordem.forEach((p, i) => { const l = p.contorno[0], c = [l.reduce((s, q) => s + q[0], 0) / l.length, l.reduce((s, q) => s + q[1], 0) / l.length]; const d = document.createElement('div'); d.className = 'marca-rota'; d.textContent = i + 1; marcas.push(new maplibregl.Marker({ element: d }).setLngLat(c).addTo(mapa)); });
      if (r && (E.modo === 'prontas' || E.modo === 'arquivo' || !E.voltar && E.modo === 'sugerir' || !E.voltar && E.modo === 'pracas')) {
        const i = r.linha[0], f = r.linha[r.linha.length - 1], fixo = (c, t, k) => { const d = document.createElement('div'); d.className = 'marca-rota ' + k; d.textContent = t; marcas.push(new maplibregl.Marker({ element: d }).setLngLat([c[0], c[1]]).addTo(mapa)); };
        if (E.modo === 'prontas' || E.modo === 'arquivo') fixo(i, 'A', 'saida');
        if (Math.hypot(i[0] - f[0], i[1] - f[1]) > .0006) fixo(f, 'B', 'chegada');
      }
    }
    if (mover) { if (r) enquadrar(E.modo === 'montar' ? r.linha : E.opcoes.flatMap(o => o.linha)); else if (naLista) enquadrar(lerProntas().flatMap(o => o.desenho)); else if (E.de) enquadrar([R.grau(E.de.i)], 14.5); }
  }
  const G = Math.PI / 180, S_LON = p => -46 + p.x / (111320 * Math.cos(23.2 * G)), S_LAT = p => -23 + p.y / 110770;

  // ---------------------------------------------------------------- pedir e calcular
  let relogio;
  function avisar(texto, fixo) {
    const a = $('r-aviso');
    a.textContent = texto;
    a.hidden = !texto;
    clearTimeout(relogio);
    if (texto && !fixo) relogio = setTimeout(() => { a.hidden = true; }, 4500);
  }
  function mudou() {
    if (E.modo === 'ate' || E.modo === 'pracas') return calcular();
    pintar();
    desenhar(true);
  }
  const aoAndar = f => { const b = $('r-barra'); if (b) b.style.width = Math.round(f * 100) + '%'; };
  async function calcular(tudo) {
    const vez = ++conta, antes = atual();
    let opcoes = [];
    if (E.modo === 'montar') {
      const r = E.pontos.length > 1 && R.montar(E.pontos.map(p => p.i), { volta: E.volta, p: E.entre === 'verde' ? R.perfil({ forca: 2.5 }) : E.entre === 'plano' ? R.perfil({ forca: .01, subida: 'evitar' }) : undefined });
      if (E.pontos.length > 1 && !r) avisar('Não achei um caminho a pé entre esses pontos.');
      opcoes = r ? [r] : [];
    } else if (E.modo === 'sugerir') {
      if (!E.de) return avisar('Antes, diga de onde você sai.');
      ocupado(true);
      opcoes = await R.sugerir(E.de.i, E.km, { ranking: E.ranking, subida: E.subida, pracas: E.pracas, voltar: E.voltar, aoAndar });
      ocupado(false);
      if (vez !== conta) return;
      if (!opcoes.length) return avisar('Não achei uma rota desse tamanho saindo daí. Tente outra distância ou outro ponto.');
      E.tela = 'resultado';
    } else if (E.modo === 'pracas') {
      if (tudo && E.de) { ocupado(true); const r = await R.encherDePracas(E.de.i, E.km, { voltar: E.voltar, aoAndar }); ocupado(false); if (vez !== conta) return; if (!r) avisar('Não achei praças a essa distância. Aumente os km.'); else { E.escolhidas = r.ordem; opcoes = [r]; } }
      else if (E.de && E.escolhidas.length) { const r = R.porPracas(E.de.i, E.escolhidas, { voltar: E.voltar }); if (r) { E.escolhidas = r.ordem; opcoes = [r]; } }
    } else if (E.modo === 'ate' && E.de && E.ate) {
      if (E.de.i === E.ate.i) avisar('A saída e a chegada estão no mesmo lugar.');
      else opcoes = R.ateLa(E.de.i, E.ate.i, { ranking: E.ranking, subida: E.subida, aMais: E.aMais });
    }
    E.opcoes = opcoes;
    E.atual = 0;
    if (!E.nome || E.modo !== 'prontas') E.nome = '';
    pintar();
    desenhar(E.modo !== 'montar' || !antes && !!atual() && !naTela(atual().linha));
    gravar();
  }
  const naTela = l => { if (!pronto) return false; const b = mapa.getBounds(); return l.every(p => b.contains([p[0], p[1]])); };
  function ocupado(sim) {
    const b = $('r-corpo').querySelector('[data-acao=buscar]');
    if (b) { b.disabled = sim; if (sim) b.innerHTML = '<span class="r-trilho"><i id="r-barra"></i></span>Procurando…'; }
  }
  function alternarPraca(p) {
    if (E.escolhidas.includes(p)) E.escolhidas = E.escolhidas.filter(q => q !== p);
    else if (E.escolhidas.length >= R.MAIS_PRACAS) return avisar(`São no máximo ${R.MAIS_PRACAS} praças por rota.`);
    else E.escolhidas = [...E.escolhidas, p];
    calcular();
  }
  function escolherOpcao(i) { E.atual = i; pintar(); desenhar(); gravar(); }

  // ---------------------------------------------------------------- endereço da página: guarda a rota
  const cod = i => { const [lon, lat] = R.grau(i); return `${lat.toFixed(5)},${lon.toFixed(5)}`; };
  const LIGA = { mesmo: 'mesmo', '': 'nao', fechar: 'fechar' };
  function endereco(r) {
    if (!r || !r.passos) return '#/rotas' + (E.modo ? '/' + E.modo : '');
    // Guarda só os pontos que refazem o caminho. O "nome" vai junto quando a rota é pronta.
    return `#/rotas/montar?p=${R.essenciais(r.passos).map(cod).join('~')}${E.nome ? '&n=' + encodeURIComponent(E.nome) : ''}`;
  }
  function gravar() {
    const u = E.modo === 'montar' && E.pontos.length ? `#/rotas/montar?p=${E.pontos.map(p => cod(p.i)).join('~')}&v=${LIGA[E.volta]}${E.entre ? '&c=' + E.entre : ''}` : '#/rotas' + (E.modo ? '/' + E.modo : '');
    if (location.hash !== u) history.replaceState(null, '', u);
  }
  const lerPontos = t => (t || '').split('~').map(q => q.split(',').map(Number)).filter(q => q.length === 2 && q.every(Number.isFinite)).slice(0, 60).map(([la, lo]) => R.no(lo, la)).filter(q => q.longe < 450).map(q => ({ i: q.i, nome: R.nomeDoNo(q.i) }));

  // ---------------------------------------------------------------- painel
  const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONES[k]}</svg>`;
  const seg = (campo, valor, itens) => `<div class="segmentos" role="group">${itens.map(([v, t]) => `<button type="button" data-campo="${campo}" data-valor="${v}" aria-pressed="${String(valor) === String(v)}">${t}</button>`).join('')}</div>`;
  const campoLugar = (k, rotulo, l) => l ? `<div class="r-lugar"><i class="marca-rota ${k === 'ate' ? 'chegada' : 'saida'}">${k === 'ate' ? 'B' : 'A'}</i><span><small>${rotulo}</small>${esc(l.nome)}</span><button type="button" data-tirar-lugar="${k}" aria-label="Trocar: ${esc(rotulo)}">Trocar</button></div>`
    : `<div class="r-campo"><label for="r-${k}">${rotulo}</label>
        <div class="busca r-busca"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.500"/><path d="m15.500 15.500 5 5"/></svg>
          <input id="r-${k}" data-lugar="${k}" type="text" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="r-sug-${k}" placeholder="Praça, rua ou bairro"><ul class="sugestoes" id="r-sug-${k}" role="listbox" hidden></ul></div>
        <p class="nota">Ou toque no mapa. ${'geolocation' in navigator && isSecureContext ? `<button type="button" class="r-link" data-onde="${k}">Usar onde estou</button>` : ''}</p></div>`;
  const campoKm = rotulo => `<div class="r-campo"><label for="r-km-campo">${rotulo} <output id="r-km-valor">${num(E.km, 1)} km</output></label>
      <input id="r-km-campo" type="range" min="1" max="25" step="0.5" value="${E.km}">
      <div class="r-atalhos">${[3, 5, 10, 21].map(k => `<button type="button" data-km="${k}" aria-pressed="${E.km === k}">${k} km</button>`).join('')}</div></div>`;
  const campoRanking = () => `<div class="r-campo"><span class="r-rotulo" id="r-rot-rank">O que você mais quer ver?</span>
      <p class="nota">Toque na ordem de preferência.</p>
      <div class="r-ranking" role="group" aria-labelledby="r-rot-rank">${[...Object.keys(S.interesses), ...E.ranking.filter(k => k[0] === '=')].map(k => { const i = E.ranking.indexOf(k); return `<button type="button" data-rank="${esc(k)}" aria-pressed="${i >= 0}">${i >= 0 ? `<b>${i + 1}º</b>` : ''}${esc(nomeInteresse(k))}</button>`; }).join('')}</div>
      <input class="r-especie" id="r-especie" list="r-especies" placeholder="Incluir uma espécie, como jacarandá" aria-label="Incluir uma espécie no ranking" autocomplete="off">
      <datalist id="r-especies">${S.especies.filter(e => e.qtd > 20 && !e.indefinida).map(e => `<option value="${esc(e.nome)}">`).join('')}</datalist></div>`;
  const campoSubida = () => `<div class="r-campo"><span class="r-rotulo">Subidas</span>${seg('subida', E.subida, [['evitar', 'Evitar'], ['', 'Tanto faz'], ['quero', 'Quero subir']])}</div>`;

  const pedidos = {
    '': () => `<h1 class="r-titulo">Que rota vai ser hoje?</h1>
      <ul class="r-modos">${Object.entries(MODOS).map(([k, [t, d]]) => `<li><a href="#/rotas/${k}">${svg(k)}<span><b>${t}</b>${d}</span></a></li>`).join('')}</ul>
      <p><a href="#/gpx">Como levar a rota para o relógio ou o app de corrida</a></p>`,
    montar: () => `<p class="nota">${E.pontos.length ? 'Toque no próximo ponto. Arraste um marcador para mudar o lugar dele.' : 'Toque no mapa onde a rota começa, ou procure o lugar.'}</p>
      ${E.pontos.length ? '' : campoLugar('de', 'De onde você sai?', null)}
      ${E.pontos.length ? `<ol class="r-pontos">${E.pontos.map((p, i) => `<li><i class="marca-rota ${i ? '' : 'saida'}">${i ? i + 1 : 'A'}</i><span>${esc(p.nome)}</span><button type="button" data-tirar-ponto="${i}" aria-label="Tirar ${esc(p.nome)}">&times;</button></li>`).join('')}</ol>
      <div class="r-linha"><button type="button" class="r-link" data-acao="desfazer">Desfazer</button><button type="button" class="r-link" data-acao="limpar">Recomeçar</button></div>
      <div class="r-campo"><span class="r-rotulo">No fim</span>${seg('volta', E.volta, [['fechar', 'Fechar a volta'], ['mesmo', 'Voltar igual'], ['', 'Não voltar']])}</div>
      <div class="r-campo"><span class="r-rotulo">Entre um ponto e outro</span>${seg('entre', E.entre, [['', 'Mais curto'], ['verde', 'Mais árvores'], ['plano', 'Menos subida']])}</div>` : ''}`,
    sugerir: () => `${campoLugar('de', 'De onde você sai?', E.de)}${campoKm('Quanto quer andar?')}
      <div class="r-campo"><span class="r-rotulo">No fim</span>${seg('voltar', E.voltar, [['true', 'Voltar ao início'], ['false', 'Ir mais longe']])}</div>
      ${campoRanking()}${campoSubida()}
      <label class="marcar"><input type="checkbox" data-marca="pracas" ${E.pracas ? 'checked' : ''}> Passar por praças</label>
      <button class="botao" type="button" data-acao="buscar">Sugerir rotas</button>`,
    pracas: () => `${campoLugar('de', 'De onde você sai?', E.de)}
      ${E.de ? `<div class="r-campo"><span class="r-rotulo">No fim</span>${seg('voltar', E.voltar, [['true', 'Voltar ao início'], ['false', 'Terminar na última']])}</div>
      <p class="nota">Toque em até ${R.MAIS_PRACAS} praças, em verde no mapa. A ordem sai sozinha, pelo caminho mais curto.</p>
      ${E.escolhidas.length ? `<ol class="r-pontos">${E.escolhidas.map((p, i) => `<li><i class="marca-rota">${i + 1}</i><span>${esc(p.nome)}<small>${plural(p.qtd, 'árvore', 'árvores')}</small></span><button type="button" data-tirar-praca="${p.i}" aria-label="Tirar ${esc(p.nome)}">&times;</button></li>`).join('')}</ol>` : ''}
      <div class="r-caixa">${campoKm(E.escolhidas.length ? 'Ou escolher de novo por mim, em até' : 'Escolher por mim, em até')}<button class="botao" type="button" data-acao="buscar">Escolher praças</button></div>` : ''}`,
    ate: () => `${campoLugar('de', 'De onde você sai?', E.de)}${campoLugar('ate', 'Para onde vai?', E.ate)}
      <div class="r-campo"><span class="r-rotulo">Quanto a mais aceita andar?</span>${seg('aMais', E.aMais, [[.1, '10%'], [.25, '25%'], [.5, '50%']])}</div>
      ${campoRanking()}${campoSubida()}`,
    prontas: () => `<ul class="r-prontas">${(window.SJC_ROTAS || []).map((r, i) => S.cartaoRota(r, i)).join('')}</ul>`,
    arquivo: () => `<p>Abra o arquivo da sua corrida ou caminhada e veja por quais árvores e praças ela passa.</p>
      <label class="botao r-arquivo">Escolher arquivo<input type="file" id="r-arquivo"></label>
      <p class="nota">Aceita GPX, TCX e KML. O arquivo não sai do seu aparelho.</p>
      <details class="r-mais"><summary>Como pegar o arquivo</summary><p><b>Strava:</b> no computador, abra a atividade, toque nos três pontos e em "Exportar GPX".</p><p><b>Garmin Connect:</b> no computador, abra a atividade, toque na engrenagem e em "Exportar para GPX".</p></details>`,
  };

  S.cartaoRota = (r, i) => `<li><a href="#/rotas/prontas?r=${i}">${esboco(r.desenho)}<span><b>${esc(r.nome)}</b><span>${num(r.km, 1)} km, ${r.sobe < 5 ? 'plana' : `sobe ${num(r.sobe)} m`}</span><small>${esc(r.texto)}</small></span></a></li>`;
  function esboco(d) {
    const xs = d.map(p => p[0] * .92), ys = d.map(p => -p[1]), a = Math.min(...xs), b = Math.min(...ys), t = Math.max(Math.max(...xs) - a, Math.max(...ys) - b) || 1;
    const f = (v, o, m) => (8 + (v - o) / t * 56 + (56 - (m - o) / t * 56) / 2).toFixed(1), mx = Math.max(...xs), my = Math.max(...ys);
    return `<svg class="esboco" viewBox="0 0 72 72" aria-hidden="true"><path d="M${xs.map((v, i) => f(v, a, mx) + ' ' + f(ys[i], b, my)).join('L')}"/><circle cx="${f(xs[0], a, mx)}" cy="${f(ys[0], b, my)}" r="5"/></svg>`;
  }

  // Em que cada opção se destaca, para não serem só "1, 2 e 3".
  function destaques(l) {
    if (E.modo === 'ate') return l.map((_, i) => l.length < 2 ? 'O mais curto já é o melhor' : i ? 'Mais curto' : 'Mais arborizado');
    const k1 = E.ranking[0], conta1 = r => k1 ? k1[0] === '=' ? r.arvores.filter(t => S.especies[S.col.e[t]].slug === k1.slice(1)).length : r.tipos[k1] : 0;
    const criterios = [...(k1 ? [['Mais ' + nomeInteresse(k1).toLowerCase(), conta1]] : []), ['Menos subida', r => -r.sobe], ['Mais praças', r => r.pracas.length], ['Mais árvores', r => r.arvores.length], ['Menos avenida', r => -r.avenida], ['Mais variada', r => r.especies.length]];
    const usados = new Set();
    return l.map(r => { const c = criterios.find(([t, f]) => !usados.has(t) && l.every(o => o === r || f(r) > f(o))); if (c) usados.add(c[0]); return c ? c[0] : 'Outra opção'; });
  }
  function relevo(r) {
    const m = r.sobe / r.km;
    return (m < 8 ? 'Quase toda plana' : m < 16 ? 'Com algumas subidas' : 'Com bastante subida') + (r.maxima >= IGREME ? `${m < 8 ? ', com' : ' e'} trechos de até ${num(r.maxima * 100)}%` : '');
  }
  /** Tempo para a meta de pace escolhida, com o que as subidas somam. */
  function textoPace(r) {
    const c = R.correr(r, E.pace / 60), extra = Math.round(c.min) - Math.round(c.plano);
    let soma = 0;
    return {
      total: tempo(c.min),
      nota: r.temAltitude === false ? 'Sem contar as subidas, que o arquivo não traz.' : extra < 1 ? 'As subidas quase não mudam o tempo desta rota.' : `No plano daria ${tempo(c.plano)}. As subidas somam ${tempo(extra)}.`,
      parciais: c.parciais.map((p, i) => { soma += p.min; return `<tr><th scope="row">${p.km > .995 && p.km < 1.005 ? i + 1 : num(i + p.km, 1)}</th><td>${minSeg(p.pace)}</td><td>${minSeg(soma)}</td></tr>`; }).join(''),
    };
  }
  function mudarPace(v) {
    E.pace = v;
    try { localStorage.setItem('pace', v); } catch { /* sem memória no aparelho: vale só para esta visita */ }
    const t = textoPace(atual());
    $('r-pace-valor').textContent = `${minSeg(v / 60)} por km`;
    $('r-pace').setAttribute('aria-valuetext', `${minSeg(v / 60)} por km`);
    $('r-correndo').textContent = t.total;
    $('r-pace-nota').textContent = t.nota;
    $('r-parciais').innerHTML = t.parciais;
  }
  function resultado(r) {
    const pace = textoPace(r);
    const rot = E.opcoes.length > 1 ? destaques(E.opcoes) : [], ps = r.pracas.filter(p => !p.semNome), semNome = r.pracas.length - ps.length;
    const nomes = { ipes: ['ipê', 'ipês'], frutiferas: ['frutífera', 'frutíferas'], nativas: ['nativa', 'nativas'], palmeiras: ['palmeira', 'palmeiras'], altas: ['com mais de 10 m', 'com mais de 10 m'] };
    return `${E.opcoes.length > 1 ? `<div class="r-opcoes" role="group" aria-label="Opções de rota">${E.opcoes.map((o, i) => `<button type="button" data-opcao="${i}" aria-pressed="${i === E.atual}"><b>${rot[i]}</b><span>${num(o.km, 1)} km, sobe ${num(o.sobe)} m</span><span>${plural(o.arvores.length, 'árvore', 'árvores')}, ${plural(o.pracas.length, 'praça', 'praças')}</span></button>`).join('')}</div>` : ''}
      ${E.nome ? `<div><h2>${esc(E.nome)}</h2>${r.passos ? `<p>Saída: ${esc(R.nomeDoNo(r.passos[0][1]))}</p>` : ''}</div>` : ''}
      <dl class="r-numeros"><div><dt>distância</dt><dd>${num(r.km, 1)} km</dd></div><div><dt>de subida</dt><dd>${r.temAltitude === false ? '?' : num(r.sobe) + ' m'}</dd></div><div><dt>andando</dt><dd>${tempo(r.andando)}</dd></div><div><dt>correndo</dt><dd id="r-correndo">${pace.total}</dd></div></dl>
      <div class="r-campo"><label for="r-pace">Meta de pace <output id="r-pace-valor">${minSeg(E.pace / 60)} por km</output></label>
        <input id="r-pace" type="range" min="${PACE.de}" max="${PACE.ate}" step="${PACE.passo}" value="${E.pace}" aria-valuetext="${minSeg(E.pace / 60)} por km">
        <p class="nota" id="r-pace-nota">${pace.nota}</p>
        <details class="r-mais"><summary>Tempo em cada km</summary><table class="r-tabela"><thead><tr><th scope="col">km</th><th scope="col">pace</th><th scope="col">no relógio</th></tr></thead><tbody id="r-parciais">${pace.parciais}</tbody></table>
          <p class="nota">O pace muda para o esforço ser parecido: mais lento onde sobe, na sua meta onde é plano.</p></details></div>
      ${r.temAltitude === false ? '<p class="nota">O arquivo não traz a altitude, e o caminho sai das ruas que o site tem.</p>' : `<div class="r-relevo"><p>${relevo(r)}</p><div id="r-perfil"></div></div>`}
      ${r.passos ? `<div class="r-sair"><a class="botao" id="r-google" target="_blank" rel="noopener" href="https://www.google.com/maps">Abrir no Google Maps</a><div id="r-trechos" class="r-linha" hidden></div>
        <div class="r-linha"><button type="button" class="botao limpar" data-acao="gpx">Baixar GPX</button>${/^http/.test(location.protocol) ? '<button type="button" class="botao limpar" data-acao="link">Copiar link</button>' : ''}</div>
        <p class="nota" id="r-google-nota"></p>
        <details class="r-mais"><summary>Como usar o GPX</summary>
          <p>Ele leva a rota para o relógio ou para o app de corrida. O Google Maps não abre esse arquivo: para ele, use o botão verde.</p>
          <ol><li>Toque em "Baixar GPX".</li><li>Abra o arquivo no app do seu relógio e salve a rota. No Strava e no Polar, envie pelo site.</li><li>Mande para o relógio e selecione a rota antes de começar.</li></ol>
          <p><a href="#/gpx">Passo a passo para cada app e relógio</a></p></details>
        ${E.modo === 'montar' ? '' : '<button type="button" class="r-link" data-acao="ajustar">Mudar esta rota no mapa</button>'}</div>` : ''}
      <div class="r-vai"><h2>No caminho</h2>
        <p><b>${plural(r.arvores.length, 'árvore', 'árvores')}</b> de ${plural(r.especies.length, 'espécie', 'espécies')}${Object.entries(r.tipos).some(([, q]) => q) ? ':' : '.'}</p>
        <ul class="r-tipos">${Object.entries(r.tipos).filter(([, q]) => q).map(([k, q]) => `<li><b>${num(q)}</b> ${nomes[k][q === 1 ? 0 : 1]}</li>`).join('')}</ul>
        ${r.especies.length ? `<ol class="barras">${S.barras(r.especies.slice(0, 6))}</ol>` : ''}
        ${r.pracas.length ? `<p><b>${plural(r.pracas.length, 'praça ou parque', 'praças e parques')}:</b> ${ps.slice(0, 14).map(p => esc(p.nome)).join(', ')}${ps.length > 14 ? ` e mais ${ps.length - 14}` : ''}${semNome ? `${ps.length ? ' e ' : ''}${plural(semNome, 'área verde sem nome', 'áreas verdes sem nome')}` : ''}.</p>` : ''}
        <p class="r-legenda"><span><i style="background:#1c7c43"></i>árvore</span><span><i style="background:#f39c18"></i>frutífera</span><span><i class="praca"></i>praça no caminho</span></p>
        ${r.ruas && r.ruas.length ? `<details class="r-mais"><summary>Rua por rua</summary><ol>${r.ruas.map(q => `<li>${esc(q.nome)} <small>${q.m < 1000 ? num(Math.round(q.m / 10) * 10) + ' m' : num(q.m / 1000, 1) + ' km'}</small></li>`).join('')}</ol></details>` : ''}</div>
      ${r.arvores.length ? '<div class="r-pins"><button type="button" class="botao limpar" data-acao="pins">Exportar pins das árvores</button><p class="nota">Procure uma espécie, marque as árvores que quer visitar e leve o ponto de cada uma para o Google Maps.</p></div>' : ''}
      <p class="nota">Distância, tempo e subida são estimativas. O mapa não sabe como estão a calçada, a iluminação e o movimento: confira antes de ir.</p>`;
  }

  function pintar() {
    const c = $('r-corpo'), r = atual(), [titulo] = MODOS[E.modo] || [], sozinho = E.modo === 'sugerir' && E.tela === 'resultado' || E.modo === 'prontas' && r || E.modo === 'arquivo' && r;
    const topo = E.modo ? `<div class="r-topo">${sozinho ? `<button type="button" data-acao="voltar">${E.modo === 'sugerir' ? 'Mudar o pedido' : E.modo === 'prontas' ? 'Outras rotas prontas' : 'Abrir outro arquivo'}</button>` : '<a href="#/rotas">Todas as formas</a>'}</div>${sozinho ? '' : `<h1 class="r-titulo">${titulo}</h1>`}` : '';
    const y = c.scrollTop, foco = document.activeElement && c.contains(document.activeElement) ? seletor(document.activeElement) : '';
    c.innerHTML = topo + (!R && E.modo && E.modo !== 'prontas' ? '<p class="nota" role="status">Preparando as ruas…</p>' : (sozinho ? '' : pedidos[E.modo]()) + (r ? resultado(r) : ''));
    c.scrollTop = sozinho ? 0 : y;
    if (foco) { const f = c.querySelector(foco); if (f) f.focus({ preventScroll: true }); }
    $('r-contagem').innerHTML = r ? `<b>${num(r.km, 1)} km</b> sobe ${num(r.sobe)} m` : `<b>${CURTOS[E.modo] || 'Rotas'}</b>`;
    rotuloGaveta();
    dica();
    if (r) { if ($('r-perfil')) desenharPerfil(r); if (r.passos) setTimeout(() => ligarGoogle(r)); }
  }
  const seletor = e => e.id ? '#' + e.id : ['campo', 'rank', 'opcao', 'km', 'acao'].filter(k => e.dataset[k] !== undefined).map(k => `[data-${k}="${CSS.escape(e.dataset[k])}"]`).concat(e.dataset.valor !== undefined ? [`[data-valor="${CSS.escape(e.dataset.valor)}"]`] : []).join('');
  function dica() {
    const d = $('r-dica'), t = !R ? '' : E.modo === 'montar' ? E.pontos.length ? E.pontos.length < 2 ? 'Toque no próximo ponto' : '' : 'Toque onde a rota começa' : E.modo === 'sugerir' && !E.de || E.modo === 'ate' && !E.de ? 'Toque de onde você sai' : E.modo === 'ate' && !E.ate ? 'Toque aonde quer chegar' : E.modo === 'pracas' ? E.de ? E.escolhidas.length ? '' : 'Toque nas praças' : 'Toque de onde você sai' : '';
    d.textContent = t;
    d.hidden = !t;
    $('r-desfazer').hidden = !(E.modo === 'montar' && E.pontos.length);
  }

  // ---------------------------------------------------------------- perfil de subidas
  function desenharPerfil(r) {
    const v = r.perfil, L = 340, A = 132, x0 = 34, x1 = L - 6, y0 = 10, y1 = A - 24, zs = v.map(p => p.z);
    const min = Math.min(...zs), max = Math.max(...zs), folga = Math.max(0, 30 - (max - min)) / 2, a = Math.floor((min - folga) / 5) * 5, b = a + Math.ceil((max + folga - a) / 10) * 10;
    const X = d => x0 + d / r.metros * (x1 - x0), Y = z => y1 - (z - a) / (b - a) * (y1 - y0), P = p => `${X(p.d).toFixed(1)} ${Y(p.z).toFixed(1)}`;
    const passo = [.25, .5, 1, 2, 5, 10].find(s => r.km / s <= 6) || 10, marcasX = [];
    for (let k = 0; k <= r.km + .001; k += passo) marcasX.push(k);
    let fortes = '';
    for (let i = 1, t = []; i <= v.length; i++) {
      if (v[i] && Math.abs(v[i].i) >= IGREME) { if (!t.length) t.push(v[i - 1]); t.push(v[i]); }
      else if (t.length) { fortes += `<path class="forte" d="M${P(t[0])}${t.slice(1).map(p => 'L' + P(p)).join('')}L${X(t[t.length - 1].d).toFixed(1)} ${y1}L${X(t[0].d).toFixed(1)} ${y1}Z"/>`; t = []; }
    }
    const c = $('r-perfil');
    c.innerHTML = `<svg viewBox="0 0 ${L} ${A}" tabindex="0" role="img" aria-label="Perfil de altitude: de ${num(min)} a ${num(max)} metros. Use as setas para percorrer.">
      ${[a, (a + b) / 2, b].map(z => `<path class="grade" d="M${x0} ${Y(z)}H${x1}"/><text x="${x0 - 5}" y="${Y(z) + 4}" text-anchor="end">${num(z)}</text>`).join('')}
      <path class="area" d="M${P(v[0])}${v.slice(1).map(p => 'L' + P(p)).join('')}L${x1} ${y1}L${x0} ${y1}Z"/>${fortes}<path class="linha" d="M${P(v[0])}${v.slice(1).map(p => 'L' + P(p)).join('')}"/>
      ${marcasX.map(k => `<text x="${X(k * 1000)}" y="${A - 7}" text-anchor="${k ? 'middle' : 'start'}">${num(k, 2)}${k ? '' : ' km'}</text>`).join('')}
      <g class="mira" hidden><path d="M0 ${y0}V${y1}"/><circle r="5"/></g></svg>
      <p class="r-leitura" aria-live="polite">${fortes ? '<i class="r-forte"></i>Trecho íngreme, com 8% ou mais. No mapa, é o tracejado.' : 'Altitude em metros'}</p>`;
    const s = c.querySelector('svg'), mira = c.querySelector('.mira'), leitura = c.querySelector('.r-leitura'), base = leitura.innerHTML;
    let j = -1;
    const ir = i => {
      j = Math.max(0, Math.min(v.length - 1, i));
      const p = v[j], inc = Math.round(p.i * 100);
      mira.hidden = false;
      mira.setAttribute('transform', `translate(${X(p.d).toFixed(1)} 0)`);
      mira.querySelector('circle').setAttribute('cy', Y(p.z).toFixed(1));
      leitura.innerHTML = `<b>${num(p.d / 1000, 1)} km</b> a ${num(p.z)} m de altitude, ${Math.abs(inc) < 2 ? 'plano' : `${inc > 0 ? 'subindo' : 'descendo'} ${Math.abs(inc)}%`}`;
      if (pronto) mapa.getSource('cursor').setData(col([ponto([S_LON(p), S_LAT(p)])]));
    };
    const sair = () => { mira.hidden = true; leitura.innerHTML = base; j = -1; if (pronto) mapa.getSource('cursor').setData(col([])); };
    s.addEventListener('pointermove', e => { const q = s.getBoundingClientRect(); ir(Math.round(((e.clientX - q.left) / q.width * L - x0) / (x1 - x0) * (v.length - 1))); });
    s.addEventListener('pointerdown', e => { const q = s.getBoundingClientRect(); ir(Math.round(((e.clientX - q.left) / q.width * L - x0) / (x1 - x0) * (v.length - 1))); });
    s.addEventListener('pointerleave', sair);
    s.addEventListener('blur', sair);
    s.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); ir(j < 0 ? 0 : j + d * Math.max(1, Math.round(v.length / 60))); } });
  }

  // ---------------------------------------------------------------- exportar
  const latlon = p => `${p[1].toFixed(5)},${p[0].toFixed(5)}`;
  const linkGoogle = ps => `https://www.google.com/maps/dir/?api=1&origin=${latlon(ps[0])}&destination=${latlon(ps[ps.length - 1])}${ps.length > 2 ? '&waypoints=' + encodeURIComponent(ps.slice(1, -1).map(latlon).join('|')) : ''}&travelmode=walking`;
  /** O Google aceita 9 paradas por link. Rota que precisa de mais vira dois ou três links. */
  function ligarGoogle(r) {
    if (!$('r-google') || r !== atual()) return;
    let partes = r.google;
    if (!partes) {
      let q;
      for (const n of [1, 2, 3]) { q = R.paradas(r.passos, 9 * n + n - 1); if (q.parecido > .85) break; }
      partes = [];
      for (let i = 0; i < q.pontos.length - 1; i += 10) partes.push(q.pontos.slice(i, i + 11));
      r.google = partes;
    }
    const varios = partes.length > 1, t = $('r-trechos');
    $('r-google').href = linkGoogle(partes[0]);
    $('r-google').textContent = varios ? 'Google Maps: trecho 1' : 'Abrir no Google Maps';
    t.hidden = !varios;
    t.innerHTML = partes.slice(1).map((p, i) => `<a class="botao limpar" target="_blank" rel="noopener" href="${linkGoogle(p)}">Trecho ${i + 2}</a>`).join('');
    $('r-google-nota').textContent = `O Google refaz o caminho entre as paradas e pode mudar um pouco.${varios ? ' Ele aceita 9 paradas por vez, por isso os trechos.' : ''} O GPX guarda o traçado exato, para relógio e Strava.`;
  }
  function baixarGpx(r) {
    const nome = E.nome || `Rota das árvores, ${num(r.km, 1)} km`;
    const t = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Árvores de São José" xmlns="http://www.topografix.com/GPX/1/1">\n<trk><name>${esc(nome)}</name><type>running</type><trkseg>\n${r.linha.map(p => `<trkpt lat="${p[1].toFixed(6)}" lon="${p[0].toFixed(6)}"><ele>${p[2].toFixed(1)}</ele></trkpt>`).join('\n')}\n</trkseg></trk>\n</gpx>\n`;
    S.baixar(t, 'application/gpx+xml', `rota-arvores-sjc-${num(r.km, 1).replace(',', '_')}km.gpx`);
  }
  async function copiarLink(r) {
    const u = location.href.split('#')[0] + endereco(r);
    try { await navigator.clipboard.writeText(u); avisar('Link copiado.'); }
    catch { window.prompt('Copie o link da rota:', u); }
  }
  function lerArquivo(texto) {
    const d = new DOMParser().parseFromString(texto, 'text/xml'), nome = q => [...d.getElementsByTagNameNS('*', q)], um = (e, q) => { const f = e.getElementsByTagNameNS('*', q)[0]; return f ? parseFloat(f.textContent) : undefined; };
    let p = nome('trkpt');
    if (!p.length) p = nome('rtept');
    if (p.length) return p.map(e => [+e.getAttribute('lon'), +e.getAttribute('lat'), um(e, 'ele')]);
    p = nome('Trackpoint').filter(e => um(e, 'LatitudeDegrees') !== undefined);
    if (p.length) return p.map(e => [um(e, 'LongitudeDegrees'), um(e, 'LatitudeDegrees'), um(e, 'AltitudeMeters')]);
    return nome('LineString').flatMap(l => { const c = l.getElementsByTagNameNS('*', 'coordinates')[0]; return c ? c.textContent.trim().split(/\s+/).map(q => q.split(',').map(Number)) : []; }).map(q => [q[0], q[1], q[2] || undefined]);
  }
  async function abrirArquivo(f) {
    let pts = [];
    try { pts = lerArquivo(await f.text()).filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1])); } catch { /* cai no aviso abaixo */ }
    if (pts.length < 2) return avisar('Não achei um trajeto nesse arquivo. Ele precisa ser GPX, TCX ou KML.');
    const r = R.lerTraco(pts);
    if (!r) return avisar('O trajeto desse arquivo é curto demais.');
    if (r.naCidade < .02) return avisar('Esse trajeto passa longe das árvores de São José dos Campos.');
    E.opcoes = [r]; E.atual = 0; E.nome = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    pintar();
    desenhar(true);
  }

  // ---------------------------------------------------------------- ligações com a página
  function gaveta(abrir) { if (abrir && camadas && celular()) camadas.fechar(); $('r-painel').classList.toggle('aberto', abrir); $('r-puxador').setAttribute('aria-expanded', abrir); rotuloGaveta(); }
  function rotuloGaveta() { $('r-puxador').querySelector('.abrir').textContent = $('r-painel').classList.contains('aberto') ? 'Ver mapa' : atual() ? 'Ver rota' : 'Opções'; }
  $('r-puxador').addEventListener('click', () => { gaveta(!$('r-painel').classList.contains('aberto')); if (atual()) enquadrar(atual().linha); });
  $('r-desfazer').addEventListener('click', () => { E.pontos.pop(); calcular(); });
  const corpo = $('r-corpo');
  corpo.addEventListener('click', ev => {
    const b = ev.target.closest('button, a');
    if (!b) return;
    const d = b.dataset;
    if (d.campo) {
      E[d.campo] = d.campo === 'voltar' ? d.valor === 'true' : d.campo === 'aMais' ? +d.valor : d.valor;
      return E.modo === 'sugerir' ? pintar() : calcular();
    }
    if (d.rank) { E.ranking = E.ranking.includes(d.rank) ? E.ranking.filter(k => k !== d.rank) : [...E.ranking, d.rank].slice(0, 4); return E.modo === 'ate' ? calcular() : pintar(); }
    if (d.km) { E.km = +d.km; return pintar(); }
    if (d.opcao) return escolherOpcao(+d.opcao);
    if (d.tirarPonto) { E.pontos.splice(+d.tirarPonto, 1); return calcular(); }
    if (d.tirarPraca) return alternarPraca(R.pracas[+d.tirarPraca]);
    if (d.tirarLugar) { E[d.tirarLugar] = null; E.opcoes = []; pintar(); desenhar(); const c = $('r-' + d.tirarLugar); if (c && !celular()) c.focus(); return; }
    if (d.onde) return navigator.geolocation.getCurrentPosition(p => { const l = lugarEm(p.coords.longitude, p.coords.latitude); if (l) definir(d.onde, l); }, () => avisar('Não consegui saber onde você está. Toque no mapa.'), { enableHighAccuracy: true, timeout: 12000 });
    const r = atual();
    switch (d.acao) {
      case 'buscar': if (!E.de) avisar('Antes, diga de onde você sai.'); else calcular(true); break;
      case 'voltar': E.opcoes = []; E.tela = 'pedido'; E.nome = ''; pintar(); desenhar(); gravar(); break;
      case 'desfazer': E.pontos.pop(); calcular(); break;
      case 'limpar': E.pontos = []; calcular(); break;
      case 'pins': S.exportarPins({ itens: S.itensPins(r.arvores), tipos: S.TIPOS_PINS, nome: E.nome || `Árvores do caminho, ${num(r.km, 1)} km`, arquivo: 'arvores-do-caminho' }); break;
      case 'gpx': baixarGpx(r); break;
      case 'link': copiarLink(r); break;
      case 'ajustar': E.nome = ''; location.hash = endereco(r); break;
    }
  });
  corpo.addEventListener('change', ev => {
    const t = ev.target;
    if (t.dataset.marca) E[t.dataset.marca] = t.checked;
    if (t.id === 'r-arquivo' && t.files[0]) abrirArquivo(t.files[0]);
    if (t.id === 'r-especie') { const e = S.especies.find(q => S.norm(q.nome) === S.norm(t.value.trim())); if (!e) return; const k = '=' + e.slug; if (!E.ranking.includes(k)) E.ranking = [k, ...E.ranking].slice(0, 4); E.modo === 'ate' ? calcular() : pintar(); }
  });
  corpo.addEventListener('input', ev => {
    const t = ev.target;
    if (t.id === 'r-km-campo') { E.km = +t.value; $('r-km-valor').textContent = num(E.km, 1) + ' km'; corpo.querySelectorAll('[data-km]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.km === E.km)); }
    if (t.id === 'r-pace') mudarPace(+t.value);
    if (t.dataset.lugar) sugerirLugar(t);
  });
  let achados = [], marcado = 0;
  function sugerirLugar(t) {
    const l = $('r-sug-' + t.dataset.lugar);
    achados = R ? R.lugares(t.value) : [];
    marcado = 0;
    l.hidden = t.value.trim().length < 2;
    t.setAttribute('aria-expanded', !l.hidden);
    l.innerHTML = achados.length ? achados.map((a, j) => `<li role="option" data-achado="${j}" aria-selected="${!j}"><b>${esc(a.nome)}</b><small>${esc(a.sub)}</small></li>`).join('') : '<li class="vazio">Não achei esse lugar. Toque no mapa.</li>';
  }
  function definir(k, l) {
    $('r-painel').classList.remove('buscando');
    if (E.modo === 'montar') { E.pontos = [l]; if (celular()) gaveta(false); calcular(); enquadrar([R.grau(l.i)], 15.5); return; }
    E[k] = l;
    mudou();
  }
  const usarAchado = (t, j) => { const a = achados[j]; if (a) definir(t.dataset.lugar, { i: a.no, nome: a.nome }); };
  corpo.addEventListener('mousedown', ev => { if (ev.target.closest('.sugestoes')) ev.preventDefault(); });
  corpo.addEventListener('click', ev => { const li = ev.target.closest('[data-achado]'); if (li) usarAchado(li.closest('.busca').querySelector('input'), +li.dataset.achado); });
  corpo.addEventListener('focusout', ev => { if (ev.target.dataset.lugar) setTimeout(() => { if (!(document.activeElement && document.activeElement.dataset.lugar)) $('r-painel').classList.remove('buscando'); const l = $('r-sug-' + ev.target.dataset.lugar); if (l) l.hidden = true; }, 150); });
  corpo.addEventListener('focusin', ev => {
    if (!ev.target.dataset.lugar) return;
    // No celular o teclado cobre meia tela: a gaveta sobe e o campo vai para o topo.
    if (celular()) { $('r-painel').classList.add('buscando'); ev.target.closest('.r-campo').scrollIntoView(); }
    if (ev.target.value) sugerirLugar(ev.target);
  });
  corpo.addEventListener('keydown', ev => {
    const t = ev.target;
    if (!t.dataset.lugar) return;
    if (ev.key === 'Enter') { ev.preventDefault(); usarAchado(t, marcado); }
    if (ev.key === 'Escape') $('r-sug-' + t.dataset.lugar).hidden = true;
    if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && achados.length) { ev.preventDefault(); marcado = (marcado + (ev.key === 'ArrowDown' ? 1 : achados.length - 1)) % achados.length; [...$('r-sug-' + t.dataset.lugar).children].forEach((li, j) => li.setAttribute('aria-selected', j === marcado)); }
  });

  const lerProntas = () => (window.SJC_ROTAS || []);
  S.rotas = {
    async abrir(modo = '', q = '') {
      const u = new URLSearchParams(q), novo = MODOS[modo] ? modo : '', trocou = novo !== E.modo;
      E.modo = novo;
      if (trocou || q) { E.opcoes = []; E.atual = 0; E.tela = 'pedido'; E.nome = ''; conta++; }
      pintar();
      gaveta(!(novo === 'montar' && celular())); // no celular, quem monta precisa do mapa inteiro
      S.biblioteca.then(() => { if (document.body.dataset.na === 'rotas') { criarMapa(); } }, () => avisar(S.SEM_MAPA, true));
      try { await carregarRuas(); } catch { return avisar('Não consegui abrir os dados das ruas. Recarregue a página.', true); }
      if (E.modo !== novo) return;
      if (novo === 'montar' && u.has('p')) {
        E.pontos = lerPontos(u.get('p'));
        E.volta = { fechar: 'fechar', mesmo: 'mesmo' }[u.get('v')] || '';
        E.entre = { verde: 'verde', plano: 'plano' }[u.get('c')] || '';
        await calcular();
        E.nome = (u.get('n') || '').slice(0, 80);
        pintar();
        return desenhar(true);
      }
      if (u.has('de')) { const [l] = lerPontos(u.get('de')); if (l) E.de = l; history.replaceState(null, '', '#/rotas/' + novo); }
      if (novo === 'prontas' && u.has('r')) {
        const r = lerProntas()[+u.get('r')];
        if (r) { E.opcoes = [R.montar(lerPontos(r.p).map(p => p.i))].filter(Boolean); E.nome = r.nome; }
      }
      if (novo === 'ate' && E.de && E.ate || novo === 'pracas' && E.de && E.escolhidas.length || novo === 'montar' && E.pontos.length > 1) return calcular();
      pintar();
      desenhar(true);
    },
  };
})(window.SJC);
