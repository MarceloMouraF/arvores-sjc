// Abre o arquivo compacto gerado por 02_coleta/publicar.py e responde às consultas.
window.SJC = {};
(function (S) {
  const B = window.SJC_DADOS, A = B.col, M = B.mudancas, n = A.id.length, total = n + (M ? M.col.id.length : 0);
  // As que saíram do cadastro vão no fim das mesmas listas: de 0 a n-1 são as fichas
  // de hoje; de n a total-1, as fichas antigas. S.col.s diz a situação de cada uma.
  const C = {};
  for (const k of ['id', 'lat', 'lon', 'e', 'd', 'h', 't', 'fo']) C[k] = M ? A[k].concat(M.col[k]) : A[k];
  const ZERO = Date.UTC(2000, 0, 1), DIA = 86400000;

  const id = new Int32Array(total), lat = new Float64Array(total), lon = new Float64Array(total);
  const ano = new Int16Array(total), laudo = new Uint8Array(total), porId = new Map(), porIdSaiu = new Map();
  for (let i = 0, soma = 0; i < total; i++) {
    if (i === n) soma = 0;
    id[i] = soma += C.id[i];
    (i < n ? porId : porIdSaiu).set(soma, i);
    lat[i] = C.lat[i] === null ? NaN : B.lat0 + C.lat[i] / 1e6;
    lon[i] = C.lon[i] === null ? NaN : B.lon0 + C.lon[i] / 1e6;
    ano[i] = C.t[i] === null ? 0 : new Date(ZERO + C.t[i] * DIA).getUTCFullYear();
    laudo[i] = i < n && B.laudos[soma] ? 1 : 0;
  }
  // 0 continua, 1 nova, 2 atual que parece ser troca de QR Code, 3 saiu, 4 saiu com possível troca
  const sit = new Uint8Array(total);
  if (M) {
    let soma = 0;
    for (const d of M.novas) sit[porId.get(soma += d)] = 1;
    M.col.c.forEach((novo, j) => { sit[n + j] = novo ? 4 : 3; if (novo) sit[porId.get(novo)] = 2; });
  }

  const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const PALMEIRAS = /(^|[ ,])(syagrus|dypsis|roystonea|livistona|archontophoenix|cocos|caryota|phoenix|wodyetia|latania|licuala|washingtonia|rh?aphis|carpentaria|euterpe|hyophorbe|acrocomia|ptychosperma|attalea|sabal|butia|areca|chamaedorea) /;
  const porEspecie = v => { const l = B.especies.map(() => []); for (let i = 0; i < n; i++) if (v[i] !== null) l[C.e[i]].push(v[i]); return l; };
  const mediana = l => l.length ? l.sort((a, b) => a - b)[l.length >> 1] : null;
  const alturas = porEspecie(C.h), troncos = porEspecie(C.d);
  const qtd = new Int32Array(B.especies.length);
  for (let i = 0; i < n; i++) qtd[C.e[i]]++;
  const especies = B.especies.map((e, i) => {
    const h = mediana(alturas[i]);
    return { i, slug: e.s, nome: e.p, populares: e.n, cient: e.c, fruta: !!e.f, qtd: qtd[i],
      altura: h === null ? null : h / 10, tronco: mediana(troncos[i]), chave: norm(e.n + ' ' + e.c),
      indefinida: /^indeterminad/i.test(e.c), nativa: e.o === 'n', exotica: e.o === 'x', artigo: e.w,
      ipe: /(^|[ ,])ipe/.test(norm(e.n)), palmeira: PALMEIRAS.test(norm(e.c)) };
  });

  // ---------------------------------------------------------------- bairros e regiões
  const L = window.SJC_LUGARES || { regioes: [], bairros: [] };
  const abrir = d => { const r = []; for (let k = 0, x = 0, y = 0; k < d.length; k += 2) r.push([-46 + (x += d[k]) / 1e5, -23 + (y += d[k + 1]) / 1e5]); return r; };
  const lugar = tipo => (l, i) => {
    const poligonos = l.poligonos.map(p => p.map(abrir)), pts = poligonos.flatMap(p => p[0]);
    return { i, tipo, nome: l.nome, slug: l.slug, regiao: l.regiao, rotulo: l.rotulo, poligonos, qtd: 0, chave: norm(l.nome),
      caixa: [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))] };
  };
  const regioes = L.regioes.map(lugar('regiao')), bairros = L.bairros.map(lugar('bairro'));
  S.dentro = (l, x, y) => {
    if (x < l.caixa[0] || x > l.caixa[2] || y < l.caixa[1] || y > l.caixa[3]) return false;
    let d = false;
    for (const p of l.poligonos) for (const a of p) for (let i = 0, j = a.length - 1; i < a.length; j = i++)
      if ((a[i][1] > y) !== (a[j][1] > y) && x < (a[j][0] - a[i][0]) * (y - a[i][1]) / (a[j][1] - a[i][1]) + a[i][0]) d = !d;
    return d;
  };
  // Árvores de códigos seguidos costumam ser vizinhas: testa primeiro o bairro da anterior.
  const bairro = new Int8Array(total).fill(-1), regiao = new Int8Array(total).fill(-1);
  for (let i = 0, ultimo = null; i < total; i++) {
    if (Number.isNaN(lat[i])) continue;
    const b = ultimo && S.dentro(ultimo, lon[i], lat[i]) ? ultimo : bairros.find(x => S.dentro(x, lon[i], lat[i]));
    if (!b) continue;
    ultimo = b;
    bairro[i] = b.i;
    regiao[i] = b.regiao;
    if (i < n) { b.qtd++; regioes[b.regiao].qtd++; }
  }
  S.regioes = regioes;
  S.bairros = bairros;

  S.n = n;
  S.total = total;
  S.meta = B;
  S.col = { id, lat, lon, ano, laudo, s: sit, b: bairro, r: regiao, e: C.e, h: C.h, d: C.d };
  S.especies = especies;
  S.porSlug = new Map(especies.map(e => [e.slug, e]));
  S.indice = codigo => porId.get(+codigo);
  S.indiceSaiu = codigo => porIdSaiu.get(+codigo);
  S.norm = norm;
  S.num = (x, casas = 0) => x.toLocaleString('pt-BR', { maximumFractionDigits: casas });
  S.esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  S.dataBR = iso => iso.split('-').reverse().join('/');
  S.mesAno = am => { const [a, m] = am.split('-'); return `${['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][m - 1]} de ${a}`; };

  S.faixas = [
    { r: 'Até 3 m', min: 0, max: 30 }, { r: '3 a 6 m', min: 30, max: 60 },
    { r: '6 a 10 m', min: 60, max: 100 }, { r: 'Mais de 10 m', min: 100, max: 1e9 }];
  // Cada faixa inclui o limite de cima: 3 m entra em "Até 3 m".
  S.faixaDe = h => h === null ? -1 : S.faixas.findIndex(f => h > f.min && h <= f.max);

  S.arvore = i => {
    const cod = id[i], t = C.t[i], foto0 = C.fo[i];
    const saiu = i < n ? null : { reaproveitado: !!M.col.m[i - n], novo: M.col.c[i - n], consulta: S.mesAno(M.col.q[i - n] ? '2025-04' : '2024-06'), ate: S.mesAno(String(M.col.a[i - n]).replace(/(..)$/, '-$1')) };
    return { i, codigo: cod, saiu, nova: sit[i] === 1, especie: especies[C.e[i]], lat: lat[i], lon: lon[i],
      bairro: bairros[bairro[i]], regiao: regioes[regiao[i]],
      dap: C.d[i], altura: C.h[i] === null ? null : C.h[i] / 10, naBase: !saiu && B.base.includes(cod),
      data: t === null ? null : new Date(ZERO + t * DIA).toLocaleDateString('pt-BR', { timeZone: 'UTC' }),
      fotos: !foto0 ? [] : saiu ? [foto0] : B.padroes[A.fp[i]].map(d => foto0 + d), laudos: saiu ? [] : B.laudos[cod] || [] };
  };

  /** Árvores no formato da janela de exportar pins. O número é o da plaquinha com QR Code. */
  S.itensPins = l => l.map(i => {
    const e = especies[C.e[i]], h = C.h[i] === null ? '' : `${S.num(C.h[i] / 10, 1)} m de altura`, b = bairros[bairro[i]];
    return { id: i, nome: e.nome, lon: lon[i], lat: lat[i], selo: `<i${e.fruta ? ' class="fruta"' : ''}></i>`, tipos: [...Object.entries(S.tipos), ['nativas', S.origens.nativas]].filter(([, t]) => t[1](e)).map(([k]) => k),
      sub: [`Árvore ${id[i]}`, h, b && b.nome].filter(Boolean).join(', '), desc: [e.indefinida ? '' : e.cient, `árvore ${id[i]}`, h].filter(Boolean).join(', ') + (i < n ? `. Ficha: https://arvores.sjc.sp.gov.br/${String(id[i]).padStart(8, '0')}` : '. Sem ficha hoje no portal.') };
  });
  S.TIPOS_PINS = [['frutiferas', 'Frutíferas'], ['ipes', 'Ipês'], ['palmeiras', 'Palmeiras'], ['outras', 'Outras'], ['nativas', 'Nativas do Brasil']];
  S.tipos = { frutiferas: ['Frutíferas', e => e.fruta], ipes: ['Ipês', e => e.ipe], palmeiras: ['Palmeiras', e => e.palmeira],
    outras: ['Outras', e => !e.fruta && !e.ipe && !e.palmeira] };
  S.botoes = g => Object.entries(g).map(([k, t]) => `<button type="button" data-grupo="${k}" aria-pressed="false">${t[0]}</button>`).join('');
  S.origens = { nativas: ['Nativas do Brasil', e => e.nativa], exoticas: ['Exóticas', e => e.exotica] };
  S.vazio = () => ({ regiao: -1, bairro: -1, especies: [], tipos: [], origens: [], laudo: false, faixas: [], ano: '', situacao: '' });
  // Sem situação escolhida, vale o cadastro de hoje.
  S.situacoes = { '': s => s < 3, sairam: s => s === 3, trocas: s => s === 4 };
  S.passa = f => {
    const es = new Set(f.especies), fx = new Set(f.faixas), a = +f.ano, naSituacao = S.situacoes[f.situacao];
    const algum = (escolhidos, grupos) => escolhidos.length && especies.map(e => escolhidos.some(k => grupos[k][1](e)));
    const doTipo = algum(f.tipos, S.tipos), daOrigem = algum(f.origens, S.origens);
    return i => naSituacao(sit[i]) && (!es.size || es.has(C.e[i])) && (!doTipo || doTipo[C.e[i]]) && (!daOrigem || daOrigem[C.e[i]]) &&
      (f.bairro < 0 || bairro[i] === f.bairro) && (f.regiao < 0 || regiao[i] === f.regiao) &&
      (!f.laudo || laudo[i]) && (!fx.size || fx.has(S.faixaDe(C.h[i]))) && (!a || ano[i] === a);
  };

  const comLugar = [];
  for (let i = 0; i < total; i++) if (!Number.isNaN(lat[i])) comLugar.push(i);
  const noMapa = comLugar.filter(i => i < n);
  S.comLugar = comLugar;
  S.noMapa = noMapa;
  // O distrito de São Francisco Xavier fica 25 km ao norte: entra no mapa, mas não no enquadramento inicial.
  const longe = regioes.findIndex(r => r.slug === 'sao-francisco-xavier'), perto = noMapa.filter(i => regiao[i] !== longe || longe < 0);
  const pct = (v, p) => { const o = perto.map(i => v[i]).sort((a, b) => a - b); return o[Math.floor((o.length - 1) * p)]; };
  S.limites = noMapa.length ? [[pct(lon, .005), pct(lat, .005)], [pct(lon, .995), pct(lat, .995)]]
    : [[-45.98, -23.28], [-45.80, -23.14]];
})(window.SJC);
