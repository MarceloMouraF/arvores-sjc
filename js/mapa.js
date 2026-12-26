// Página do mapa: pontos, bairros e regiões, filtros, ficha da árvore e "perto de mim".
(function (S) {
  const $ = id => document.getElementById(id);
  const PORTAL = 'https://arvores.sjc.sp.gov.br', OFM = 'https://tiles.openfreemap.org';
  const MATA = '#123f2d';
  // Uma camada para as fichas de hoje e outra para as antigas. Frutíferas e demais ficam juntas:
  // em camadas separadas, a de cima esconderia a de baixo e pareceria maior do que é.
  const CAMADAS = [['arvores', ['<', ['get', 's'], 3]], ['sairam', ['>', ['get', 's'], 2]]];
  const SE_FRUTA = (sim, nao) => ['case', ['==', ['get', 'frutiferas'], 1], sim, nao];
  // O CSS repete as três primeiras na legenda.
  const COR = { arvore: '#1c7c43', bordaArvore: '#fff', fruta: '#f39c18', bordaFruta: '#7a4700', antiga: '#5c5f58', miolo: '#fff', linha: MATA, texto: MATA, halo: '#fffffff2', marca: MATA, fora: '#f3f6ee', borda: 0 };
  const ROTULOS = { '': ['árvore', 'árvores'], sairam: ['árvore sem ficha hoje', 'árvores sem ficha hoje'], trocas: ['possível troca de QR Code', 'possíveis trocas de QR Code'] };
  let mapa, pronto = false, filtro = S.vazio(), selecionada = null, aoAbrir = null, geo, camada = 'regiao', nomesDoFundo = [];
  let fundo = 'claro', mostrarAntigas = !!S.meta.mudancas, camadas;
  const ver = { frutas: true, demais: true };   // do botão Camadas; vale só para as fichas de hoje
  const visivel = i => i >= S.n || (S.especies[S.col.e[i]].fruta ? ver.frutas : ver.demais);
  const passaTudo = f => { const p = S.passa(f); return i => p(i) && visivel(i); };

  // ---------------------------------------------------------------- mapa
  let feitos;
  S.pontos = () => feitos || (feitos = pontos());
  function pontos() {
    const c = S.col, marcas = S.especies.map(e => Object.fromEntries(Object.entries({ ...S.tipos, ...S.origens }).map(([k, t]) => [k, +t[1](e)])));
    return { type: 'FeatureCollection', features: S.comLugar.map(i => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [c.lon[i], c.lat[i]] },
      properties: { i, s: c.s[i], e: c.e[i], b: c.b[i], r: c.r[i], ...marcas[c.e[i]], x: S.faixaDe(c.h[i]), a: c.ano[i], l: c.laudo[i], h: c.h[i] || 30 } })) };
  }

  // A biblioteca do mapa vem da internet em paralelo, para não atrasar as outras páginas.
  const ABRINDO = 'Abrindo o mapa…';
  S.biblioteca = new Promise((ok, erro) => {
    const s = $('maplibre');
    if (window.maplibregl) return ok();
    if (s.dataset.falhou) return erro();
    s.addEventListener('load', ok);
    s.addEventListener('error', erro);
  });
  S.biblioteca.catch(() => {});
  // Vários visualizadores de arquivo do celular mostram a página, mas não deixam ela usar a internet.
  S.SEM_MAPA = /^http/.test(location.protocol) ? 'Não foi possível carregar o mapa. Verifique a internet e recarregue a página.' : 'O mapa precisa da internet, e este visualizador pode estar bloqueando. Abra o arquivo no Chrome.';
  function esperarBiblioteca() {
    avisar(ABRINDO, true);
    S.biblioteca.then(() => { if (document.body.dataset.na === 'mapa') criar(); },
      () => avisar(S.SEM_MAPA, true));
  }

  // ---------------------------------------------------------------- fundos
  const FUNDOS = { claro: () => OFM + '/styles/positron', ruas: () => OFM + '/styles/liberty' };
  async function trocarFundo(f) {
    if (f === fundo) return;
    const antes = fundo;
    fundo = f;
    marcarFundo();
    if (!mapa) return;
    try {
      const estilo = await FUNDOS[f]();
      if (fundo !== f) return; // já escolheram outro
      pronto = false;
      sobre = 0;
      mapa.setStyle(estilo, { diff: false }); // o "style.load" recoloca as árvores e os limites
    } catch {
      fundo = antes;
      marcarFundo();
      avisar('Não consegui abrir esse fundo agora.');
    }
  }
  function marcarFundo() {
    document.querySelector('.area-mapa').dataset.fundo = fundo;
    $('fundos').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.fundo === fundo));
  }

  /** Tira os prédios em 3D, que cobririam as árvores, e puxa o fundo claro para o verde. */
  S.tingir = (m, claro) => {
    for (const c of m.getStyle().layers) {
      if (c.type === 'fill-extrusion') m.removeLayer(c.id);
      if (!claro) continue;
      if (c.type === 'background') m.setPaintProperty(c.id, 'background-color', '#f3f6ee');
      else if (c.type === 'fill' && /park|wood|grass|landcover|green/.test(c.id)) m.setPaintProperty(c.id, 'fill-color', '#dcebcf');
      else if (c.type === 'fill' && /water/.test(c.id)) m.setPaintProperty(c.id, 'fill-color', '#bfdce0');
    }
  };

  function criar() {
    if (mapa) return mapa.resize();
    if (!window.maplibregl) return esperarBiblioteca();
    if ($('aviso-mapa').textContent === ABRINDO) $('aviso-mapa').hidden = true;
    mapa = new maplibregl.Map({
      container: 'mapa', style: OFM + '/styles/positron',
      bounds: S.limites, fitBoundsOptions: { padding: margens() }, minZoom: 9, maxZoom: 20,
      ...S.GIRO, attributionControl: { compact: true },
      locale: { 'NavigationControl.ZoomIn': 'Aproximar', 'NavigationControl.ZoomOut': 'Afastar',
        'AttributionControl.ToggleAttribution': 'Mostrar créditos do mapa', ...S.GIRO_TEXTOS } });
    window.addEventListener('resize', () => mapa.resize());
    S.controles(mapa, avisar);
    camadas = S.camadas(mapa, { grupos: gruposDeCamadas, mudar: mudarCamada, aoAbrir: () => gaveta(false) });
    geo = new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, fitBoundsOptions: { maxZoom: 17 }, trackUserLocation: false });
    mapa.addControl(geo, 'top-right');
    geo.on('error', e => avisar(e.code === 1 ? 'O navegador não liberou sua localização.' : 'Não consegui obter sua localização agora.'));

    mapa.on('style.load', () => { // não espera o mapa de fundo: as árvores aparecem antes
      // O mapa de fundo puxa para o verde, e os nomes dele dão lugar aos dos bairros.
      nomesDoFundo = [];
      for (const c of mapa.getStyle().layers) if (c['source-layer'] === 'place') nomesDoFundo.push([c.id, c.minzoom || 0]);
      S.tingir(mapa, fundo === 'claro');
      for (const id of ['lugares', 'nomes', 'escolhido', 'fora']) mapa.addSource(id, { type: 'geojson', data: col([]) });
      mapa.addLayer({ id: 'fora', type: 'fill', source: 'fora', paint: { 'fill-color': COR.fora, 'fill-opacity': .62 } });
      mapa.addLayer({ id: 'lug-fundo', type: 'fill', source: 'lugares', paint: { 'fill-color': COR.linha, 'fill-opacity': ['case', ['boolean', ['feature-state', 'sobre'], false], .16, .03] } });
      mapa.addSource('arvores', { type: 'geojson', data: S.pontos(), attribution: 'Árvores: Prefeitura de São José dos Campos' });
      mapa.addSource('sel', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      // De longe, um ponto por árvore. De perto, um círculo que cresce com a altura.
      for (const [id, grupo] of CAMADAS) mapa.addLayer({ id, type: 'circle', source: 'arvores', filter: grupo, paint: id === 'sairam' ? {
        'circle-color': ['step', ['zoom'], COR.antiga, 14, COR.miolo], 'circle-opacity': .85,
        'circle-stroke-color': COR.antiga, 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 13.9, 0, 14, 1.8, 15, 2.5, 18, 3.5],
        'circle-radius': raio(1, 2.2) } : {
        'circle-color': SE_FRUTA(COR.fruta, COR.arvore),
        'circle-opacity': ['interpolate', ['linear'], ['zoom'], 11, .75, 15, .9],
        'circle-stroke-color': SE_FRUTA(COR.bordaFruta, COR.bordaArvore),
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 13, COR.borda, 15, 1, 18, 1.5],
        'circle-radius': raio(1.3, 2.2) } });
      mapa.addLayer({ id: 'lug-linha', type: 'line', source: 'lugares', layout: { 'line-join': 'round' }, paint: { 'line-color': COR.linha, 'line-opacity': .75, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 15, 2.2] } });
      mapa.addLayer({ id: 'escolhido', type: 'line', source: 'escolhido', layout: { 'line-join': 'round' }, paint: { 'line-color': COR.marca, 'line-width': 4 } });
      mapa.addLayer({ id: 'lug-nome', type: 'symbol', source: 'nomes', maxzoom: 15.5, layout: {
        'text-field': ['format', ['get', 'nome'], {}, '\n', {}, ['get', 'qtd'], { 'font-scale': .88 }], 'text-font': ['Noto Sans Bold'], 'text-size': 15,
        'text-max-width': 8, 'text-line-height': 1.15, 'text-padding': 3, 'symbol-sort-key': ['get', 'ordem'] },
        paint: { 'text-color': COR.texto, 'text-halo-color': COR.halo, 'text-halo-width': 2.2 } });
      mapa.addLayer({ id: 'sel', type: 'circle', source: 'sel', paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 9, 17, 16, 20, 34], 'circle-color': 'transparent',
        'circle-stroke-color': COR.marca, 'circle-stroke-width': 4 } });
      // Os créditos começam abertos e se recolhem depois de alguns segundos (o "i" reabre).
      setTimeout(() => { const c = document.querySelector('#mapa .maplibregl-ctrl-attrib'); if (c) { c.classList.remove('maplibregl-compact-show'); c.removeAttribute('open'); } }, 5000);
      pronto = true;
      aplicar();
      if (selecionada !== null) destacar(S.arvore(selecionada));
      if (aoAbrir) { aoAbrir(); aoAbrir = null; }
    });
    mapa.on('click', e => {
      if (!pronto || camadas.tocou()) return;
      const r = 12, p = e.point;
      const perto = mapa.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers: CAMADAS.map(c => c[0]) });
      // De longe, o toque escolhe o lugar. De perto, ou dentro do lugar já escolhido, escolhe a árvore.
      const l = lugarEm(e.lngLat);
      if (l && !escolhido(l) && (perto.length ? mapa.getZoom() < 14 && total > 300 : mapa.getZoom() < 14 || filtro.bairro >= 0)) return escolherLugar(l);
      if (!perto.length) return;
      const dist = f => { const q = mapa.project(f.geometry.coordinates); return (q.x - p.x) ** 2 + (q.y - p.y) ** 2; };
      const alvo = perto.reduce((a, b) => dist(b) < dist(a) ? b : a);
      const i = alvo.properties.i;
      location.hash = `#/${i < S.n ? 'arvore' : 'saiu'}/${S.col.id[i]}`;
    });
    const dica = $('mapa-dica');
    const largar = () => { dica.hidden = true; if (pronto) realcar(null); };
    mapa.on('mousemove', e => {
      if (!pronto) return;
      const l = lugarEm(e.lngLat), vale = l && !escolhido(l) && (mapa.getZoom() < 14 || filtro.bairro >= 0);
      const arvore = !vale && mapa.queryRenderedFeatures(e.point, { layers: CAMADAS.map(c => c[0]) }).length;
      mapa.getCanvas().style.cursor = vale || arvore ? 'pointer' : '';
      if (!vale || !matchMedia('(hover:hover)').matches) return largar();
      realcar(l);
      const q = (l.tipo === 'regiao' ? porRegiao : porBairro)[l.i];
      dica.innerHTML = `<b>${S.esc(l.nome)}</b> ${S.num(q)} árvore${q === 1 ? '' : 's'}`;
      dica.hidden = false;
      dica.style.left = Math.min(mapa.getContainer().clientWidth - 230, e.point.x + 14) + 'px';
      dica.style.top = Math.max(6, e.point.y - 42) + 'px';
    });
    mapa.on('mouseout', largar);
    mapa.on('zoom', limitesPeloZoom);
    mapa.on('moveend', () => { limitesPeloZoom(); nestaTela(); });
  }

  const cor = c => `<i class="ponto ${c}"></i>`;
  function gruposDeCamadas() {
    const so = antigas(filtro);
    return [{ titulo: 'Árvores', nota: 'Círculo maior, árvore mais alta.' + (S.meta.mudancas ? ' <a href="#/historico">Por que sem ficha?</a>' : ''),
      itens: so ? [{ k: 'antigas', nome: ROTULOS[filtro.situacao][1].replace(/^./, c => c.toUpperCase()), selo: cor('vazio'), sim: true, qtd: S.num(total) }]
        : [{ k: 'frutas', nome: 'Frutíferas', selo: cor('fruta'), sim: ver.frutas, qtd: S.num(frutas) }, { k: 'demais', nome: 'Demais', selo: cor('verde'), sim: ver.demais, qtd: S.num(demais) },
          ...(S.meta.mudancas ? [{ k: 'antigas', nome: 'Sem ficha', selo: cor('vazio'), sim: mostrarAntigas, qtd: S.num(semFicha) }] : [])] },
      { titulo: 'Limites', k: 'limites', valor: camada, opcoes: [['regiao', 'Regiões'], ['bairro', 'Bairros'], ['', 'Nenhum']] },
      { titulo: 'Fundo', k: 'fundo', valor: fundo, opcoes: [['claro', 'Claro'], ['ruas', 'Ruas']] }];
  }
  function trocarCamada(c) {
    camada = c;
    if (pronto) realcar(null);
    aplicar();
  }
  function mudarCamada(k, v) {
    if (k === 'limites') return trocarCamada(v);
    if (k === 'fundo') return trocarFundo(v);
    if (k === 'antigas') { if (antigas(filtro)) return mudar({ situacao: '' }); mostrarAntigas = v; } else ver[k] = v;
    aplicar();
  }

  const porAltura = k => ['*', k, ['sqrt', ['/', ['get', 'h'], 50]]];
  const raio = (longe, medio) => ['interpolate', ['exponential', 1.6], ['zoom'], 10, longe, 13, medio, 15, porAltura(4.5), 17, porAltura(8), 20, porAltura(26)];

  // De longe aparecem as regiões; passando deste zoom, os bairros. Só troca ao cruzar o limite,
  // para respeitar quem escolheu uma das duas pelo botão.
  const ZOOM_BAIRROS = 12.4;
  let dePerto = null;
  function limitesPeloZoom() {
    if (!pronto) return;
    const agora = mapa.getZoom() >= ZOOM_BAIRROS;
    if (agora === dePerto) return;
    dePerto = agora;
    const c = agora ? 'bairro' : 'regiao';
    if (!camada || filtro.regiao >= 0 || camada === c) return;
    camada = c;
    realcar(null);
    marcarCamada();
    desenharLugares();
  }

  let relogio;
  function avisar(texto, fixo) {
    const a = $('aviso-mapa');
    a.textContent = texto;
    a.hidden = false;
    clearTimeout(relogio);
    if (!fixo) relogio = setTimeout(() => { a.hidden = true; }, 5000);
  }

  // ---------------------------------------------------------------- filtros
  function expressao(f) {
    const r = ['all'];
    if (f.especies.length) r.push(['in', ['get', 'e'], ['literal', f.especies]]);
    for (const g of [f.tipos, f.origens]) if (g.length) r.push(['any', ...g.map(t => ['==', ['get', t], 1])]);
    if (f.bairro >= 0) r.push(['==', ['get', 'b'], f.bairro]);
    else if (f.regiao >= 0) r.push(['==', ['get', 'r'], f.regiao]);
    if (f.laudo) r.push(['==', ['get', 'l'], 1]);
    if (f.faixas.length) r.push(['in', ['get', 'x'], ['literal', f.faixas]]);
    if (f.ano) r.push(['==', ['get', 'a'], +f.ano]);
    if (f.situacao) r.push(['==', ['get', 's'], { sairam: 3, trocas: 4 }[f.situacao]]);
    else r.push(mostrarAntigas ? ['<', ['get', 's'], 4] : ['<', ['get', 's'], 3]);
    return r;
  }
  const antigas = f => f.situacao === 'sairam' || f.situacao === 'trocas';
  const semFiltro = f => !f.situacao && expressao(f).length === 2;
  const lugarDe = f => S.bairros[f.bairro] || S.regioes[f.regiao];

  // Quantas árvores passam no filtro, na seleção e em cada bairro e região.
  let total = 0, frutas = 0, demais = 0, semFicha = 0, porBairro = [], porRegiao = [];
  function contar() {
    const passa = S.passa({ ...filtro, regiao: -1, bairro: -1 }), velha = S.passa({ ...filtro, situacao: 'sairam' }), { b, r, e } = S.col;
    total = frutas = demais = semFicha = 0;
    porBairro = S.bairros.map(() => 0);
    porRegiao = S.regioes.map(() => 0);
    for (let i = 0; i < S.total; i++) if (passa(i)) {
      const mostra = visivel(i);
      if (mostra && b[i] >= 0) { porBairro[b[i]]++; porRegiao[r[i]]++; }
      if (filtro.bairro >= 0 ? b[i] === filtro.bairro : filtro.regiao < 0 || r[i] === filtro.regiao) { total += mostra; if (S.especies[e[i]].fruta) frutas++; else demais++; }
    }
    for (let i = S.n; i < S.total; i++) if (velha(i)) semFicha++;
  }

  let regiaoListada = null;
  function listarBairros() {
    if (regiaoListada === filtro.regiao) return;
    regiaoListada = filtro.regiao;
    const op = b => `<option value="${b.i}">${S.esc(b.nome)} (${S.num(b.qtd)})</option>`, de = r => S.bairros.filter(b => b.regiao === r.i).map(op).join('');
    $('f-bairro').innerHTML = '<option value="-1">Todos</option>' + (filtro.regiao < 0 ? S.regioes.map(r => `<optgroup label="${S.esc(r.nome)}">${de(r)}</optgroup>`).join('') : de(S.regioes[filtro.regiao]));
  }

  function aplicar() {
    contar();
    listarBairros();
    $('contagem').textContent = S.num(total);
    $('contagem-rotulo').textContent = ROTULOS[filtro.situacao][total === 1 ? 0 : 1];
    $('f-regiao').value = filtro.regiao;
    $('f-bairro').value = filtro.bairro;
    $('f-situacao').value = filtro.situacao;
    if (filtro.situacao) $('historico').open = true;
    $('f-laudo').disabled = antigas(filtro); // as coletas de 2024 e 2025 não guardaram os laudos
    legenda();
    $('f-laudo').checked = filtro.laudo;
    $('f-ano').value = filtro.ano;
    for (const g of ['tipos', 'origens']) $('f-' + g).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', filtro[g].includes(b.dataset.grupo)));
    $('f-altura').querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-pressed', filtro.faixas.includes(j)));
    marcarCamada();
    const ficha = (chave, v, nome) => `<button type="button" data-${chave}="${v}" aria-label="Tirar ${S.esc(nome)} do filtro">${S.esc(nome)} &times;</button>`;
    $('escolhidas').innerHTML = (filtro.regiao >= 0 ? ficha('lugar', 'regiao', S.regioes[filtro.regiao].nome) : '') + (filtro.bairro >= 0 ? ficha('lugar', 'bairro', S.bairros[filtro.bairro].nome) : '')
      + filtro.especies.map(e => ficha('tirar', e, S.especies[e].nome)).join('');
    $('limpar').disabled = semFiltro(filtro);
    if (pronto) {
      const ex = expressao(filtro);
      for (const [id, grupo] of CAMADAS) mapa.setFilter(id, ['all', grupo, ex, ...(id === 'sairam' || ver.frutas && ver.demais ? [] : [['==', ['get', 'frutiferas'], ver.frutas ? 1 : ver.demais ? 0 : 2]])]);
      mapa.setPaintProperty('sairam', 'circle-radius', filtro.situacao === 'trocas' ? raio(5, 6) : antigas(filtro) ? raio(2, 3.4) : raio(1, 2.2)); // sozinhas, maiores; as trocas são poucas
      desenharLugares();
      nestaTela();
      camadas.pintar();
    }
  }

  const marcarCamada = () => $('contornos').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.camada === camada));
  // Os números da legenda seguem o filtro.
  function legenda() {
    const so = antigas(filtro);
    $('l-fruta').textContent = S.num(frutas);
    $('l-outra').textContent = S.num(demais);
    $('l-antiga').textContent = S.num(so ? total : semFicha);
    $('l-antiga-nome').textContent = filtro.situacao === 'trocas' ? 'Possível troca de QR Code' : 'Sem ficha hoje';
    $('l-item-fruta').hidden = $('l-item-outra').hidden = so;
    $('l-item-antiga').hidden = !S.meta.mudancas;
    $('l-nota').hidden = filtro.situacao === 'trocas';
    $('l-mostrar').hidden = so;
    $('l-mostrar').checked = mostrarAntigas;
  }

  function nestaTela() {
    if (!pronto) return;
    const tela = S.naTela(mapa), passa = passaTudo(filtro), c = S.col, conta = new Map();
    let soma = 0;
    for (const i of S.comLugar) if (tela(c.lon[i], c.lat[i]) && passa(i)) {
      soma++;
      conta.set(c.e[i], (conta.get(c.e[i]) || 0) + 1);
    }
    const tipos = [...conta.keys()].filter(e => !S.especies[e].indefinida).length;
    $('tela-total').textContent = soma ? `${S.num(soma)} árvore${soma > 1 ? 's' : ''}, ${S.num(tipos)} espécie${tipos === 1 ? '' : 's'}` : 'Nenhuma árvore com esses filtros aqui.';
    const topo = [...conta].sort((x, y) => y[1] - x[1]).slice(0, 6);
    $('tela-especies').innerHTML = S.barras(topo.map(([e, q]) => [S.especies[e], q]));
  }

  /** As já marcadas e as árvores da tela com os filtros de agora. São muitas de longe: vão as mais perto do centro. */
  $('m-pins').addEventListener('click', () => {
    if (!pronto) return;
    const tela = S.naTela(mapa), m = mapa.getCenter(), passa = passaTudo(filtro), c = S.col, CABEM = 3000;
    const l = S.comLugar.filter(i => tela(c.lon[i], c.lat[i]) && passa(i)), longe = i => (c.lon[i] - m.lng) ** 2 * .85 + (c.lat[i] - m.lat) ** 2;
    S.exportarPins({ itens: S.itensPins([...new Set([...S.pins, ...l.sort((p, q) => longe(p) - longe(q)).slice(0, CABEM)])]), tipos: S.TIPOS_PINS, nome: 'Árvores de São José dos Campos', arquivo: 'arvores-sjc',
      aviso: l.length > CABEM ? `Esta tela tem ${S.num(l.length)} árvores. Aqui estão as ${S.num(CABEM)} mais perto do centro do mapa: aproxime ou use os filtros para chegar às outras.` : '' });
  });
  const mudar = f => { Object.assign(filtro, f); gravarUrl(); aplicar(); };
  function gravarUrl() {
    const p = new URLSearchParams();
    if (filtro.bairro >= 0) p.set('bairro', S.bairros[filtro.bairro].slug);
    else if (filtro.regiao >= 0) p.set('regiao', S.regioes[filtro.regiao].slug);
    if (filtro.especies.length) p.set('especie', filtro.especies.map(e => S.especies[e].slug).join('.'));
    if (filtro.tipos.length) p.set('tipo', filtro.tipos.join('.'));
    if (filtro.origens.length) p.set('origem', filtro.origens.join('.'));
    if (filtro.situacao) p.set('situacao', filtro.situacao);
    if (filtro.laudo) p.set('laudo', 1);
    if (filtro.faixas.length) p.set('altura', filtro.faixas.join('.'));
    if (filtro.ano) p.set('ano', filtro.ano);
    const q = p.toString();
    history.replaceState(null, '', '#/mapa' + (q ? '?' + q : ''));
    esconderFicha();
  }
  function lerUrl(q) {
    const p = new URLSearchParams(q), lista = k => (p.get(k) || '').split('.').filter(Boolean);
    const bairro = S.bairros.find(b => b.slug === p.get('bairro')), regiao = S.regioes.find(r => r.slug === p.get('regiao'));
    return { regiao: bairro ? bairro.regiao : regiao ? regiao.i : -1, bairro: bairro ? bairro.i : -1,
      especies: lista('especie').map(s => S.porSlug.get(s)).filter(Boolean).map(e => e.i), tipos: lista('tipo').filter(t => Object.hasOwn(S.tipos, t)), origens: lista('origem').filter(t => Object.hasOwn(S.origens, t)),
      laudo: p.has('laudo'), faixas: lista('altura').map(Number).filter(x => S.faixas[x]), ano: /^\d{4}$/.test(p.get('ano')) ? p.get('ano') : '',
      situacao: S.meta.mudancas && Object.hasOwn(S.situacoes, p.get('situacao') || '') ? p.get('situacao') || '' : '' };
  }

  function enquadrar() {
    const passa = S.passa(filtro), c = S.col, xs = [], ys = [];
    let caixa;
    if (filtro.bairro >= 0) { const q = S.bairros[filtro.bairro].caixa; caixa = [[q[0], q[1]], [q[2], q[3]]]; }
    else if (semFiltro(filtro)) caixa = S.limites;
    else {
      for (const i of S.comLugar) if (passa(i)) { xs.push(c.lon[i]); ys.push(c.lat[i]); }
      if (!xs.length) { const l = lugarDe(filtro); if (!l) return; caixa = [[l.caixa[0], l.caixa[1]], [l.caixa[2], l.caixa[3]]]; }
      else {
        // Com muitas árvores, uma ou outra bem afastada não deve abrir demais o mapa.
        xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
        const k = xs.length > 60 ? Math.floor(xs.length * .01) : 0, f = xs.length - 1 - k;
        caixa = [[xs[k], ys[k]], [xs[f], ys[f]]];
      }
    }
    mapa.fitBounds(caixa, { padding: margens(), maxZoom: 16, duration: 700, bearing: mapa.getBearing() });
  }
  // Espaço ocupado pela busca, pela legenda aberta e pelos botões.
  function margens() {
    if (matchMedia('(max-width:860px)').matches) return { top: 84, bottom: 56, left: 24, right: 24 };
    return { top: 90, bottom: 50, left: $('legenda').open && $('mapa').clientWidth > 900 ? 306 : 50, right: 70 };
  }

  // ---------------------------------------------------------------- bairros e regiões
  // Tocar em uma região filtra, aproxima e troca para os bairros dela. Tocar em um bairro filtra e aproxima.
  const visiveis = () => !camada ? [] : camada === 'regiao' ? S.regioes : filtro.regiao >= 0 ? S.bairros.filter(b => b.regiao === filtro.regiao) : S.bairros;
  const escolhido = l => l.tipo === 'bairro' ? filtro.bairro === l.i : filtro.regiao === l.i;
  const lugarEm = p => visiveis().find(l => S.dentro(l, p.lng, p.lat));
  const col = f => ({ type: 'FeatureCollection', features: f });

  function desenharLugares() {
    const l = visiveis(), conta = camada === 'regiao' ? porRegiao : porBairro, sel = lugarDe(filtro);
    const area = x => ({ type: 'MultiPolygon', coordinates: x.poligonos });
    mapa.getSource('lugares').setData(col(l.map(x => ({ type: 'Feature', id: x.i + 1, geometry: area(x), properties: {} }))));
    mapa.getSource('nomes').setData(col(l.filter(x => !escolhido(x)).map(x => ({ type: 'Feature', geometry: { type: 'Point', coordinates: x.rotulo }, properties: { nome: x.nome, qtd: S.num(conta[x.i]), ordem: -conta[x.i] } }))));
    mapa.getSource('escolhido').setData(col(sel ? [{ type: 'Feature', geometry: area(sel), properties: {} }] : []));
    mapa.getSource('fora').setData(col(sel ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-60, -35], [-30, -35], [-30, -10], [-60, -10], [-60, -35]], ...sel.poligonos.map(p => p[0])] } }] : []));
    mapa.setLayoutProperty('lug-nome', 'text-size', camada === 'regiao' ? 18 : 14);
    for (const [id, min] of nomesDoFundo) mapa.setLayerZoomRange(id, camada ? Math.max(min, 14) : min, 24);
  }
  function escolherLugar(l) {
    if (l.tipo === 'regiao') { camada = 'bairro'; mudar({ regiao: l.i, bairro: -1 }); }
    else { if (!camada) camada = 'bairro'; mudar({ regiao: l.regiao, bairro: l.i }); }
    if (pronto) enquadrar();
  }
  function tirarLugar(tipo) {
    dePerto = null;
    if (tipo === 'regiao') { camada = 'regiao'; mudar({ regiao: -1, bairro: -1 }); } else mudar({ bairro: -1 });
    if (pronto) enquadrar();
  }
  let sobre = 0;
  function realcar(l) {
    const id = l ? l.i + 1 : 0;
    if (id === sobre) return;
    if (sobre) mapa.setFeatureState({ source: 'lugares', id: sobre }, { sobre: false });
    if (id) mapa.setFeatureState({ source: 'lugares', id }, { sobre: true });
    sobre = id;
  }

  // ---------------------------------------------------------------- ficha
  function destacar(a) {
    if (!pronto) return;
    const tem = a && !Number.isNaN(a.lat);
    mapa.getSource('sel').setData({ type: 'FeatureCollection', features: tem ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [a.lon, a.lat] } }] : [] });
  }
  // No celular os filtros ficam em uma gaveta; no computador estão sempre à vista.
  function gaveta(aberta) {
    if (aberta && camadas) camadas.fechar();
    $('filtros').classList.toggle('aberto', aberta);
    $('puxador').setAttribute('aria-expanded', aberta);
    $('puxador').querySelector('.abrir').textContent = aberta ? 'Fechar' : 'Filtros';
  }
  function esconderFicha() {
    $('ficha').hidden = true;
    document.querySelector('.pagina-mapa').classList.remove('com-ficha');
    selecionada = null;
    destacar(null);
  }
  const wikipedia = artigo => 'https://pt.wikipedia.org/wiki/' + encodeURIComponent(artigo.replaceAll(' ', '_'));

  // O que aconteceu com a árvore, quando não é só uma que continua no cadastro.
  function estado(a) {
    const antes = S.indiceSaiu(a.codigo);
    if (a.saiu && a.saiu.novo) return `<div class="estado"><b>Possível troca de QR Code</b><p>Tinha ficha em ${a.saiu.consulta}. Agora há uma ficha nova, da mesma espécie, no mesmo lugar.</p><a href="#/arvore/${a.saiu.novo}">Ver a árvore ${a.saiu.novo}</a></div>`;
    if (a.saiu && a.saiu.reaproveitado) return `<div class="estado"><b>Sem ficha hoje</b><p>A ficha saiu do ar entre ${a.saiu.consulta} e ${a.saiu.ate}. Hoje este código é de outra árvore. A anterior pode ter sido suprimida (cortada) ou ter recebido outro QR Code; o portal não informa.</p><a href="#/arvore/${a.codigo}">Ver a árvore que usa o código hoje</a></div>`;
    if (a.saiu) return `<div class="estado"><b>Sem ficha hoje</b><p>A ficha saiu do ar entre ${a.saiu.consulta} e ${a.saiu.ate}. Segundo o portal, ela pode ter sido suprimida (cortada), ter trocado de QR Code ou estar em cadastramento. Ele não diz qual foi o caso.</p><a href="#/historico">Entenda os motivos</a></div>`;
    const [motivo, link] = antes === undefined ? ['O código não estava na coleta de abril de 2025.', ''] : ['Este código já foi de outra árvore.', `<a href="#/saiu/${a.codigo}">Ver a ficha antiga</a>`];
    return a.nova ? `<div class="estado nova"><b>Ficha nova</b><p>${motivo} O registro é novo; a árvore pode ser antiga.</p>${link}</div>` : '';
  }

  // A árvore ao lado de uma pessoa de 1,70 m. A altura é a da ficha; a forma, a da espécie.
  function escala(a) {
    if (!a.altura) return '';
    const I = S.ilustra, tipo = I.tipoDe(a.especie), e = Math.min(118 / Math.max(a.altura, 2), 34, 300 / (a.altura * I.TIPOS[tipo].larg));
    return `<svg class="escala" viewBox="0 0 336 150" role="img" aria-label="Desenho em escala: a árvore, com ${S.num(a.altura, 1)} metros, ao lado de uma pessoa de 1,70 metro">
      <path fill="#7fbf57" d="M0 134Q90 128 170 132T336 130V150H0Z"/>${I.arvore(190, 136, a.altura, e, tipo, a.codigo)}${I.pessoa(Math.max(20, 190 - a.altura * e * I.TIPOS[tipo].larg / 2 - 12), 139, e)}</svg>`;
  }

  function mostrarFicha(a) {
    const e = a.especie, outros = e.populares.split(',').map(s => s.trim()).filter(s => s && s !== e.nome);
    const cient = e.cient.split(',').map(s => s.trim()).filter(Boolean), local = !Number.isNaN(a.lat);
    const med = (r, v) => `<div><dt>${r}</dt><dd>${v}</dd></div>`;
    const f = $('ficha');
    f.innerHTML = `<button class="fechar" type="button" aria-label="Fechar ficha">&times;</button>
      ${S.galeria(a.fotos, a.codigo)}
      <div class="ficha-corpo">
        ${estado(a)}
        <div><p class="codigo">Árvore ${a.codigo}</p>
          <h2>${S.esc(e.nome)}</h2><p class="cient">${S.esc(cient.join(', '))}</p>
          ${a.bairro ? `<p>${S.esc(a.bairro.nome)}${a.bairro.nome === a.regiao.nome ? '' : `, região ${S.esc(a.regiao.nome)}`}</p>` : ''}</div>
        ${e.fruta || e.nativa || e.exotica ? `<p class="etiquetas">${e.fruta ? '<span class="etiqueta">Frutífera</span>' : ''}${e.nativa ? '<span class="etiqueta nativa">Nativa do Brasil</span>' : e.exotica ? '<span class="etiqueta exotica">Exótica</span>' : ''}</p>` : ''}
        ${outros.length ? `<p>Também chamada de ${S.esc(outros.join(', '))}.</p>` : ''}
        <dl class="medidas">${med('Altura', a.altura === null ? 'sem dado' : S.num(a.altura, 1) + ' m')}${med(a.naBase ? 'Tronco (na base)' : 'Tronco (DAP)', a.dap === null ? 'sem dado' : S.num(a.dap, 1) + ' cm')}${med('Última vistoria', a.data || 'sem dado')}</dl>
        ${escala(a)}
        <div class="ligacoes">
          ${local ? `<a class="botao" href="https://www.google.com/maps/search/?api=1&query=${a.lat.toFixed(6)},${a.lon.toFixed(6)}" target="_blank" rel="noopener">${a.saiu ? 'Ver o lugar no Google Maps' : 'Como chegar'}</a>` : '<p class="nota">Sem localização válida no portal.</p>'}
          ${a.laudos.map(([n, t]) => `<a href="${PORTAL}/Arvore/DownloadLaudo/${+n}" target="_blank" rel="noopener">${S.esc(t)}</a>`).join('')}
          ${e.indefinida ? '' : `${a.saiu ? (e.qtd ? `<button class="simples-botao" type="button" data-especie="${e.i}">Ver as que continuam no cadastro (${S.num(e.qtd)})</button>` : '') : e.qtd > 1 ? `<button class="simples-botao" type="button" data-especie="${e.i}">Ver as ${S.num(e.qtd)} árvores desta espécie</button>` : '<p class="nota">É a única desta espécie no cadastro.</p>'}
          ${e.artigo ? `<a href="${S.esc(wikipedia(e.artigo))}" target="_blank" rel="noopener">Saiba mais na Wikipédia</a>` : ''}`}
          ${a.saiu || Number.isNaN(a.lat) ? '' : `<a href="#/rotas/sugerir?de=${a.lat.toFixed(5)},${a.lon.toFixed(5)}">Fazer uma rota saindo daqui</a>`}
          ${a.saiu ? '' : `<a href="${PORTAL}/${String(a.codigo).padStart(8, '0')}" target="_blank" rel="noopener">Ficha no portal da prefeitura</a>`}
        </div></div>`;
    f.hidden = false;
    f.scrollTop = 0;
    gaveta(false);
    if (camadas) camadas.fechar();
    document.querySelector('.pagina-mapa').classList.add('com-ficha');
    f.focus({ preventScroll: true });
  }

  function irAte(a) {
    if (Number.isNaN(a.lat)) return;
    const celular = matchMedia('(max-width:860px)').matches, p = mapa.project([a.lon, a.lat]), cv = mapa.getContainer();
    const dentro = p.x > 30 && p.y > 80 && p.x < cv.clientWidth - (celular ? 30 : 410) && p.y < cv.clientHeight * (celular ? .3 : .9);
    if (dentro && mapa.getZoom() >= 14) return;
    mapa.easeTo({ center: [a.lon, a.lat], zoom: Math.max(mapa.getZoom(), 16), duration: 700,
      offset: celular ? [0, -cv.clientHeight * .24] : [-200, 0] });
  }

  // ---------------------------------------------------------------- ligações com a página
  S.barras = pares => {
    const maior = Math.max(1, ...pares.map(p => p[1]));
    return pares.map(([e, q]) => `<li><button type="button" class="${e.fruta ? 'fruta' : ''}" data-especie="${e.i}" title="${S.esc(e.nome)}: ${S.num(q)} árvores">
      <span class="nome">${S.esc(e.nome)}</span><span class="trilho"><i style="width:${(q / maior * 100).toFixed(1)}%"></i></span><span class="valor">${S.num(q)}</span></button></li>`).join('');
  };

  S.mapa = {
    abrir(q) {
      filtro = lerUrl(q);
      dePerto = null;
      camada = filtro.regiao >= 0 ? 'bairro' : 'regiao';
      esconderFicha();
      criar();
      aplicar();
      if (pronto) enquadrar(); else aoAbrir = enquadrar;
    },
    abrirArvore(codigo, antiga) {
      const hoje = S.indice(codigo), i = antiga || hoje === undefined ? S.indiceSaiu(codigo) : hoje;
      criar();
      if (i === undefined) {
        esconderFicha();
        aplicar();
        return avisar(`Não há ficha para a árvore ${codigo}.`);
      }
      const visivel = S.passa(filtro)(i) || mostrarAntigas && !filtro.situacao && S.passa({ ...filtro, situacao: 'sairam' })(i);
      if (!visivel) filtro = { ...S.vazio(), situacao: { 3: 'sairam', 4: 'trocas' }[S.col.s[i]] || '' };
      aplicar();
      const a = S.arvore(i);
      selecionada = i;
      mostrarFicha(a);
      destacar(a);
      if (pronto) irAte(a); else aoAbrir = () => irAte(a);
    },
    escolherLugar,
    somarEspecie(e) {
      if (!filtro.especies.includes(e.i)) mudar({ especies: [...filtro.especies, e.i] });
      if (pronto) enquadrar();
    },
  };

  const alternar = (l, k) => l.includes(k) ? l.filter(x => x !== k) : [...l, k];
  for (const g of ['tipos', 'origens']) {
    $('f-' + g).innerHTML = S.botoes(S[g]);
    $('f-' + g).addEventListener('click', ev => { const k = ev.target.dataset.grupo; if (k) mudar({ [g]: alternar(filtro[g], k) }); });
  }
  $('f-regiao').innerHTML = '<option value="-1">Toda a cidade</option>' + S.regioes.map(r => `<option value="${r.i}">${S.esc(r.nome)} (${S.num(r.qtd)})</option>`).join('');
  $('f-regiao').addEventListener('change', ev => +ev.target.value < 0 ? tirarLugar('regiao') : escolherLugar(S.regioes[ev.target.value]));
  $('f-bairro').addEventListener('change', ev => +ev.target.value < 0 ? tirarLugar('bairro') : escolherLugar(S.bairros[ev.target.value]));
  $('contornos').addEventListener('click', ev => {
    const b = ev.target.closest('[data-camada]');
    if (b) trocarCamada(b.dataset.camada);
  });
  $('fundos').addEventListener('click', ev => { const b = ev.target.closest('[data-fundo]'); if (b) trocarFundo(b.dataset.fundo); });
  $('l-mostrar').addEventListener('change', ev => { mostrarAntigas = ev.target.checked; aplicar(); });
  if (matchMedia('(max-width:860px)').matches) $('legenda').open = false;
  marcarFundo();
  // No painel, escolher uma espécie soma aos outros filtros em vez de recomeçar.
  $('tela-especies').addEventListener('click', ev => {
    const b = ev.target.closest('[data-especie]');
    if (!b) return;
    ev.stopPropagation();
    mudar({ especies: [+b.dataset.especie] });
  });
  $('f-altura').innerHTML = S.faixas.map(f => `<button type="button" aria-pressed="false">${f.r}</button>`).join('');
  $('f-altura').addEventListener('click', ev => {
    const j = [...ev.currentTarget.children].indexOf(ev.target);
    if (j >= 0) mudar({ faixas: alternar(filtro.faixas, j) });
  });
  $('f-ano').insertAdjacentHTML('beforeend', [...new Set(S.col.ano)].filter(Boolean).sort((a, b) => b - a).map(a => `<option>${a}</option>`).join(''));
  $('historico').hidden = !S.meta.mudancas;
  $('f-situacao').addEventListener('change', ev => { mudar({ situacao: ev.target.value, laudo: filtro.laudo && !antigas({ situacao: ev.target.value }) }); if (pronto) enquadrar(); });
  $('f-ano').addEventListener('change', ev => mudar({ ano: ev.target.value }));
  $('f-laudo').addEventListener('change', ev => mudar({ laudo: ev.target.checked }));
  $('limpar').addEventListener('click', () => { camada = 'regiao'; dePerto = null; mudar(S.vazio()); if (pronto) enquadrar(); });
  $('escolhidas').addEventListener('click', ev => { const l = ev.target.closest('[data-lugar]'), b = ev.target.closest('[data-tirar]'); if (l) tirarLugar(l.dataset.lugar); else if (b) mudar({ especies: filtro.especies.filter(e => e !== +b.dataset.tirar) }); });
  $('puxador').addEventListener('click', () => gaveta(!$('filtros').classList.contains('aberto')));
  $('perto').addEventListener('click', () => { if (geo && !geo.trigger()) avisar('A localização não está disponível neste navegador.'); });
  $('ficha').addEventListener('click', ev => {
    if (ev.target.closest('.fechar')) gravarUrl();
  });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !$('ficha').hidden && !document.querySelector('dialog[open]')) gravarUrl(); });
})(window.SJC);
