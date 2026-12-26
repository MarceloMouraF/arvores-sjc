// Página inicial: as árvores em escala, os números, as mais comuns e o pomar. O mapa dela está em cidade.js.
(function (S) {
  const $ = id => document.getElementById(id), I = S.ilustra;
  const conhecidas = S.especies.filter(e => !e.indefinida && e.qtd).sort((a, b) => b.qtd - a.qtd);
  const achar = re => conhecidas.find(e => re.test(S.norm(e.cient)));
  const mapaDe = e => `#/mapa?especie=${e.slug}`;

  // ---------------------------------------------------------------- abertura
  // Da mais baixa à mais alta, na mesma escala. A altura é a mediana do cadastro.
  const ELENCO = [[/eugenia uniflora/, 'arbusto'], [/lagerstroemia/, 'reseda'], [/pleroma|tibouchina/, 'roxa'], [/handroanthus chrys/, 'amarela'],
    [/mangifera/, 'densa'], [/syagrus rom/, 'palmeira'], [/tabebuia pent|tabebuia ros(ea|$)/, 'rosa'], [/cenostigma|poincianella/, 'umbela']]
    .map(([re, tipo]) => ({ e: achar(re), tipo })).filter(x => x.e && x.e.altura);
  // Em telas estreitas, menos árvores, para os nomes não se encostarem.
  const NO_CELULAR = ['reseda', 'amarela', 'palmeira', 'rosa'], NO_TABLET = ['roxa', 'amarela', 'densa', 'palmeira', 'rosa', 'umbela'];

  let larguraFeita = 0;
  function cena() {
    const area = $('cena'), L = area.clientWidth, A = area.clientHeight;
    if (L < 200 || A < 200 || !ELENCO.length || Math.abs(L - larguraFeita) < 2) return;
    larguraFeita = L;
    const celular = L < 760, rodape = celular ? 74 : 82, chao = A - rodape - 22;
    const grupo = ELENCO.filter(x => L >= 1060 || (celular ? NO_CELULAR : NO_TABLET).includes(x.tipo));
    const larg = x => x.e.altura * I.TIPOS[x.tipo].larg;
    const soma = grupo.reduce((s, x) => s + larg(x) * .95, celular ? 0 : 2.6);
    const alta = Math.max(...grupo.map(x => x.e.altura));
    const e = Math.min((L - 24) / soma, (celular ? 250 : A * .66) / alta);
    const folga = Math.max(0, (L - 24 - soma * e) / grupo.length);

    const serra = (y, amp, sem) => { const r = I.sorteio(sem); let d = `M0 ${chao}V${y}`; for (let x = 0; x <= L + 90; x += 90) d += `S${x - 40} ${y - r() * amp} ${x} ${y - r() * amp * .7}`; return d + `V${chao}Z`; };
    let s = `<defs><linearGradient id="ceu" x2="0" y2="1"><stop stop-color="#ffffff"/><stop offset=".55" stop-color="#eef7dd"/><stop offset="1" stop-color="#d9edbd"/></linearGradient>
      <linearGradient id="grama" x2="0" y2="1"><stop stop-color="#9ccf5f"/><stop offset="1" stop-color="#5fa845"/></linearGradient></defs>
      <rect width="${L}" height="${A}" fill="url(#ceu)"/><circle cx="${L * (celular ? .8 : .73)}" cy="${chao - alta * e * (celular ? .92 : .8)}" r="${celular ? 54 : 104}" fill="#fff1a8"/>
      <path fill="#cfe6cd" d="${serra(chao - (celular ? 70 : 128), 74, 8)}"/><path fill="#bcdcb4" d="${serra(chao - (celular ? 38 : 74), 50, 21)}"/>`;
    s += I.fileira(L, chao + 4, e * .62, '#a3cf97', 5, [4, 8]);
    s += `<path fill="url(#grama)" d="M0 ${chao - 5}Q${L * .25} ${chao - 14} ${L * .5} ${chao - 6}T${L} ${chao - 8}V${A}H0Z"/>`;

    const nomes = [];
    let sombras = '', arvores = '', x = 12 + folga / 2 + (celular ? 0 : 2.6 * e);
    for (const [k, p] of grupo.entries()) {
      const w = larg(p) * e, cx = x + w * .475, y = chao + (k % 2 ? 7 : 1);
      sombras += `<ellipse cx="${cx + w * .1}" cy="${y + 2}" rx="${w * .46}" ry="${Math.max(3, w * .035)}" fill="#2d6b32" opacity=".35"/>`;
      arvores += I.arvore(cx, y, p.e.altura, e, p.tipo, k * 17 + 5);
      nomes.push([p.e, cx]);
      x += w * .95 + folga;
    }
    s += sombras + arvores + I.pessoa(celular ? 26 : 12 + folga / 2 + e * 1.1, chao + 12, e);
    s += `<path fill="#123f2d" d="M0 ${A - rodape + 4}Q${L * .3} ${A - rodape - 8} ${L * .55} ${A - rodape + 2}T${L} ${A - rodape - 2}V${A}H0Z"/>`;
    const arte = $('cena-arte');
    arte.setAttribute('viewBox', `0 0 ${L} ${A}`);
    arte.innerHTML = s;
    // Cada nome fica sob a sua árvore; se dois se encostarem, um empurra o outro.
    const curto = p => p.nome.replace(/-cascudo$/, ''), meia = nomes.map(([p]) => curto(p).length * (celular ? 4 : 4.3) + 6), cs = nomes.map(x => x[1]);
    for (let i = 0; i < cs.length; i++) cs[i] = Math.max(cs[i], i ? cs[i - 1] + meia[i - 1] + meia[i] : meia[0] + 4);
    for (let i = cs.length - 1; i >= 0; i--) cs[i] = Math.min(cs[i], i < cs.length - 1 ? cs[i + 1] - meia[i + 1] - meia[i] : L - meia[i] - 4);
    $('cena-nomes').innerHTML = nomes.map(([p], i) => `<li style="left:${cs[i].toFixed(0)}px;width:${(2 * meia[i]).toFixed(0)}px"><a href="${mapaDe(p)}">${S.esc(curto(p))}<b>${S.num(p.altura, 1)} m</b></a></li>`).join('');
  }
  new ResizeObserver(cena).observe($('cena'));

  // ---------------------------------------------------------------- números
  const soma = l => l.reduce((t, e) => t + e.qtd, 0), frutas = conhecidas.filter(e => e.fruta);
  $('numeros').innerHTML = [['árvores com ficha', S.n], ['espécies identificadas', conhecidas.length],
    ['árvores frutíferas', soma(frutas)], ['ipês', soma(conhecidas.filter(e => e.ipe))]]
    .map(([r, v]) => `<div><dt>${r}</dt><dd>${S.num(v)}</dd></div>`).join('');

  // ---------------------------------------------------------------- as mais comuns, com foto escolhida à mão
  // [espécie, código da árvore, número da foto no portal]
  const FOTOS = [['cenostigma|poincianella', 28352, 217514], ['tabebuia pent|tabebuia ros', 23789, 109078], ['handroanthus chrys', 30963, 186607], ['mangifera', 18643, 77897],
    ['ficus benjamina', 25450, 116813], ['syagrus rom', 36366, 202904], ['pleroma|tibouchina', 28537, 140150], ['delonix', 12795, 56235]];
  $('cartoes').innerHTML = FOTOS.map(([re, cod, foto]) => ({ e: achar(new RegExp(re)), cod, foto })).filter(x => x.e).sort((a, b) => b.e.qtd - a.e.qtd).map(({ e, cod, foto }) =>
    `<li><a href="${mapaDe(e)}"><img src="https://arvores.sjc.sp.gov.br/Arvore/DownloadImg/${foto}" alt="Foto da árvore ${cod}, ${S.esc(e.nome)}" loading="lazy" data-tipo="${I.tipoDe(e)}">
      <span><b>${S.esc(e.nome.replace(/-cascudo$/, ''))}</b><small>${S.num(e.qtd)} árvores</small></span></a></li>`).join('');
  // Se o portal não entregar a foto, entra o desenho da espécie.
  $('cartoes').addEventListener('error', ev => {
    const t = document.createElement('div');
    t.className = 'sem-foto';
    t.innerHTML = `<svg viewBox="0 0 200 240">${I.arvore(100, 215, 9, 20, ev.target.dataset.tipo, 9)}</svg>`;
    ev.target.replaceWith(t);
  }, true);

  // ---------------------------------------------------------------- pomar
  const CORES = { manga: '#ffb02e', mangueira: '#ffb02e', abacateiro: '#4d8f3a', pitangueira: '#e23c2e', goiabeira: '#a9cf4f', amoreira: '#5a2350', jambolao: '#4a2a68', 'uva-japonesa': '#a8713d', acerola: '#e0352b', limoeiro: '#cfe04a',
    nespereira: '#f5a623', ingazeiro: '#7fb24d', jaca: '#c9b23e', roma: '#c8323a', jaboticabeira: '#2c1a33', jambeiro: '#f0c9a0', graviola: '#6fa84a', 'fruta-do-conde': '#9dbf6a', araca: '#e2c12f', mixirica: '#ff8c1f', siriguela: '#e06a25',
    'coqueiro-da-bahia': '#8a5a3c', cajueiro: '#e8502f', 'caja-manga': '#d9b13b', uvaieira: '#f2b61f', grumixama: '#5b1d33', laranjeira: '#ff9a1f', tamarindo: '#8b5a32', 'cerejeira-do-rio-grande': '#8e1f3b', caramboleira: '#f2d13a', 'jambo-vermelho': '#d8425f', lichia: '#d13b4b' };
  const total = soma(frutas);
  $('pomar-frase').textContent = `São ${S.num(total)} árvores que dão fruto comestível, de ${S.num(frutas.length)} espécies. Escolha uma fruta para ver onde está.`;
  $('frutas').innerHTML = frutas.slice(0, 21).map(e => {
    const cor = CORES[S.norm(e.nome)] || '#f39c18';
    return `<li><a href="${mapaDe(e)}"><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 12Q20 6 24 3" stroke="#7a5b43" stroke-width="2.400" fill="none" stroke-linecap="round"/><path fill="#5fa845" d="M22 8Q30 1 36 6 31 13 22 8Z"/><circle cx="19" cy="24" r="13" fill="${cor}"/><path fill="#0003" d="M19 37A13 13 0 0 0 30 17 15 15 0 0 1 10 33.500 13 13 0 0 0 19 37Z"/><ellipse cx="14" cy="19" rx="3.600" ry="2.400" fill="#ffffff90" transform="rotate(-35 14 19)"/></svg>${S.esc(e.nome)}<b>${S.num(e.qtd)}</b></a></li>`;
  }).join('') + `<li><a class="todas" href="#/mapa?tipo=frutiferas">Todas no mapa</a></li>`;

  // ---------------------------------------------------------------- alturas
  const classes = [[0, 20, 'até 2'], [20, 40, '2 a 4'], [40, 60, '4 a 6'], [60, 80, '6 a 8'], [80, 100, '8 a 10'], [100, 150, '10 a 15'], [150, 1e9, '15 ou mais']];
  const q = classes.map(() => 0);
  for (const h of S.col.h.slice(0, S.n)) if (h !== null) q[classes.findIndex(c => h > c[0] && h <= c[1])]++;
  const teto = Math.max(1, ...q);
  $('alturas').innerHTML = classes.map((c, j) => {
    const p = q[j] / teto * 88;
    return `<div title="${c[2]} m: ${S.num(q[j])} árvores"><b style="bottom:${p}%">${S.num(q[j])}</b><i style="height:${p}%"></i><span>${j === 6 ? '15+' : c[2]}</span></div>`;
  }).join('');
  $('alturas').setAttribute('aria-label', 'Altura das árvores: ' + classes.map((c, j) => `${c[2]} metros, ${S.num(q[j])}`).join('; '));

  // ---------------------------------------------------------------- placa (desenho, o código não é lido pela câmera)
  const ac = I.sorteio(12);
  let mod = '';
  for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) {
    const canto = (x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12);
    if (!canto && ac() > .52) mod += `M${58 + x * 4} ${62 + y * 4}h4v4h-4z`;
  }
  const olho = (x, y) => `<path d="M${x} ${y}h28v28h-28zM${x + 4} ${y + 4}v20h20v-20z" fill-rule="evenodd"/><path d="M${x + 8} ${y + 8}h12v12h-12z"/>`;
  $('placa').innerHTML = `<path fill="#7a5b43" d="M0 0h200v250H0z"/><path fill="#5f4532" d="M14 0q14 60 0 130t8 120h-9q-14-60-4-120T4 0zM176 0q-10 70 4 130t-6 120h10q12-60 0-120t2-130zM196 40q-8 60 0 110t-2 100h6V40z"/><path fill="#93705a" d="M27 0q8 70-2 130t6 120h-4q-12-60-2-120T23 0zM168 0q-8 70 2 120t-4 130h-4q10-70 2-130t0-120z"/>
    <g transform="rotate(-3 100 125)"><rect x="40" y="26" width="120" height="196" rx="9" fill="#00000040" transform="translate(4 5)"/><rect x="40" y="26" width="120" height="196" rx="9" fill="#eef1ef"/><path fill="#fff" d="M49 26h40L44 150V35a9 9 0 0 1 5-9z" opacity=".8"/>
    <circle cx="100" cy="34" r="3.500" fill="#8b9691"/><circle cx="100" cy="214" r="3.500" fill="#8b9691"/>
    <g fill="#15241d" font-family="Figtree,sans-serif" font-weight="700" font-size="8.500" text-anchor="middle"><text x="100" y="49">SOU SUA ÁRVORE</text><text x="100" y="58">CUIDE BEM DE MIM</text>${olho(58, 62)}${olho(114, 62)}${olho(58, 118)}<path d="${mod}"/><text x="100" y="160" font-size="7">.../00028352</text></g>
    <rect x="76" y="165" width="48" height="12" rx="6" fill="none" stroke="#ffc629" stroke-width="0"/><path d="M79 164h42" stroke="#ffc629" stroke-width="3" stroke-linecap="round"/></g>`;

  // ---------------------------------------------------------------- rotas prontas em destaque
  const prontas = window.SJC_ROTAS || [];
  document.getElementById('passeio').hidden = !prontas.length;
  document.getElementById('passeio-rotas').innerHTML = prontas.slice(0, 4).map(S.cartaoRota).join('');
})(window.SJC);
