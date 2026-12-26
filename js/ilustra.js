// Desenha as árvores da abertura, das capas e da ficha. Tudo em metros: quem chama
// diz a altura e quantos pixels vale um metro, e o desenho sai em escala.
(function (S) {
  const f1 = x => Math.round(x * 10) / 10;
  // Sorteio com semente: a mesma árvore sai sempre igual.
  function sorteio(s) { return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const mistura = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.substr(i, 2), 16) * (1 - t) + parseInt(b.substr(i, 2), 16) * t).toString(16).padStart(2, '0')).join('');

  // Contorno de um tufo de folhas: um círculo com a borda ondulada.
  function tufo(x, y, r, ac, achata = .86) {
    const n = Math.max(7, Math.round(6 + r * .22)), g0 = ac() * 6.28, p = [];
    for (let i = 0; i < n; i++) { const g = g0 + i / n * 6.283, q = r * (.93 + ac() * .12); p.push([x + Math.cos(g) * q, y + Math.sin(g) * q * achata]); }
    let d = `M${f1(p[0][0])} ${f1(p[0][1])}`;
    for (let i = 1; i <= n; i++) { const b = p[i % n], a = p[i - 1], c = Math.hypot(b[0] - a[0], b[1] - a[1]) * .56; d += `A${f1(c)} ${f1(c)} 0 0 1 ${f1(b[0])} ${f1(b[1])}`; }
    return d + 'Z';
  }
  const bolinhas = (l, r) => l.map(([x, y, k = 1]) => `M${f1(x - r * k)} ${f1(y)}a${f1(r * k)} ${f1(r * k)} 0 1 0 ${f1(2 * r * k)} 0a${f1(r * k)} ${f1(r * k)} 0 1 0 ${f1(-2 * r * k)} 0`).join('');

  // Copa: tufos do fundo para a frente, mais claros em cima e à esquerda, de onde vem a luz.
  function copa(cx, cy, rx, ry, t, ac, e) {
    const base = Math.min(rx, ry) * (t.tufo || .5), l = [];
    const voltas = [[1, Math.round(9 * Math.max(1, rx / ry))], [.55, Math.round(6 * Math.max(1, rx / ry))], [0, 2]];
    for (const [k, n] of voltas) for (let i = 0; i < n; i++) {
      const g = i / n * 6.283 + ac() * .5, q = k * (.72 + ac() * .12);
      l.push([cx + Math.cos(g) * rx * q + (k ? 0 : (i - .5) * rx * .5), cy + Math.sin(g) * ry * q, base * (.82 + ac() * .36)]);
    }
    l.sort((a, b) => a[1] - b[1]);
    let s = `<path fill="${t.cor[0]}" d="${l.map(([x, y, r]) => tufo(x + r * .1, y + r * .16, r * 1.04, ac)).join('')}"/>`;
    const enfeites = [];
    for (const [x, y, r] of l) {
      const luz = Math.max(0, Math.min(1, .52 - (x - cx) / rx * .3 - (y - cy) / ry * .42)), meio = mistura(t.cor[0], t.cor[1], .35 + luz * .65);
      s += `<path fill="${meio}" d="${tufo(x, y, r * .93, ac)}"/><path fill="${mistura(meio, t.cor[2], .3 + luz * .6)}" d="${tufo(x - r * .2, y - r * .24, r * .56, ac)}"/>`;
      for (let i = 0; i < (t.n || 0); i++) { const g = ac() * 6.283, q = Math.sqrt(ac()) * r * .84; enfeites.push([x + Math.cos(g) * q - r * .06, y + Math.sin(g) * q * .86 - r * .06, .7 + ac() * .6]); }
    }
    const folhas = [];
    for (let i = 0; i < l.length * 5; i++) { const [x, y, r] = l[i % l.length], g = ac() * 6.283, q = Math.sqrt(ac()) * r * .8; folhas.push([x - r * .1 + Math.cos(g) * q, y - r * .12 + Math.sin(g) * q * .86, .6 + ac() * .8]); }
    s += `<path fill="${t.cor[3] || t.cor[2]}" opacity=".5" d="${bolinhas(folhas, base * .045)}"/>`;
    if (t.n) s += `<path fill="${t.enfeite}" d="${bolinhas(enfeites, t.re ? t.re * e : base * .07)}"/>`;
    return s;
  }

  function galho(x0, y0, x1, y1, a, b, curva = 0) {
    const mx = (x0 + x1) / 2 + curva, my = (y0 + y1) / 2;
    return `M${f1(x0 - a)} ${f1(y0)}Q${f1(mx - (a + b) / 2)} ${f1(my)} ${f1(x1 - b)} ${f1(y1)}L${f1(x1 + b)} ${f1(y1)}Q${f1(mx + (a + b) / 2)} ${f1(my)} ${f1(x0 + a)} ${f1(y0)}Z`;
  }

  function palmeira(x, chao, h, e, t, ac) {
    const topo = chao - h * .7, tr = .15 * e;
    let s = `<path fill="#a99a86" d="${galho(x, chao, x + .12 * e, topo, tr * 1.35, tr, .1 * e)}"/><path fill="#7d705f" opacity=".75" d="M${f1(x + tr * .25)} ${chao}Q${f1(x + .1 * e + tr * .3)} ${f1((chao + topo) / 2)} ${f1(x + .12 * e + tr * .2)} ${f1(topo)}h${f1(tr * .8)}L${f1(x + tr * 1.35)} ${chao}Z"/>`;
    let aneis = '';
    for (let y = chao - .5 * e; y > topo + .4 * e; y -= .42 * e) aneis += `M${f1(x - tr)} ${f1(y)}q${f1(tr)} ${f1(tr * .5)} ${f1(tr * 2.1)} 0`;
    s += `<path d="${aneis}" stroke="#7d705f" stroke-width="${f1(Math.max(.6, .03 * e))}" fill="none" opacity=".6"/>`;
    const cx = x + .12 * e, folhas = [-168, -12, -150, -30, -128, -52, -108, -72, 168, 12, -90, 148, 32];
    for (const [k, g] of folhas.entries()) {
      const a = (g + ac() * 8 - 4) * Math.PI / 180, c = h * .34 * (.9 + ac() * .2), px = cx + Math.cos(a) * c, py = topo + Math.sin(a) * c * .72 + h * .1;
      const qx = cx + Math.cos(a) * c * .55, qy = topo + Math.sin(a) * c * .95 - h * .035;
      let fios = '';
      for (let i = 2; i <= 17; i++) {
        const u = i / 17, w = 1 - u, bx = w * w * cx + 2 * w * u * qx + u * u * px, by = w * w * topo + 2 * w * u * qy + u * u * py, m = h * .085 * Math.sin(Math.min(1, u * 1.25) * 2.6);
        const lado = Math.cos(a) >= 0 ? 1 : -1;
        fios += `M${f1(bx)} ${f1(by)}l${f1(lado * m * .55)} ${f1(m)}M${f1(bx)} ${f1(by)}l${f1(lado * m * .8)} ${f1(-m * .35)}`;
      }
      const cor = t.cor[k < 6 ? 0 : k < 10 ? 1 : 2];
      s += `<path d="M${f1(cx)} ${f1(topo)}Q${f1(qx)} ${f1(qy)} ${f1(px)} ${f1(py)}${fios}" stroke="${cor}" stroke-width="${f1(Math.max(1, .075 * e))}" stroke-linecap="round" fill="none"/>`;
    }
    const cocos = [];
    for (let i = 0; i < 16; i++) cocos.push([cx + .2 * e + ac() * .42 * e, topo + .25 * e + ac() * .9 * e]);
    return s + `<path fill="#e79a2e" d="${bolinhas(cocos, .085 * e)}"/>`;
  }

  // cor: sombra, meio, luz, brilho. larg: copa em relação à altura. pe: onde a copa começa.
  const VERDE = ['#1d5b36', '#2f8a4c', '#7cc06a', '#c4e59a'];
  const TIPOS = {
    copa: { cor: VERDE, larg: .8, pe: .3 },
    umbela: { cor: ['#1f6136', '#3a9950', '#93cd68', '#d4ec9b'], larg: .98, pe: .42, tufo: .56, n: 7, enfeite: '#ffd23e', re: .1 },
    densa: { cor: ['#143f2a', '#22653b', '#4b9a4f', '#a5d07c'], larg: .92, pe: .24, n: 2, enfeite: '#ffb02e', re: .14 },
    amarela: { cor: ['#cf8a00', '#f7b90f', '#ffe066', '#fff3b0'], larg: .82, pe: .36, tufo: .42, galhos: 1, petalas: '#f7b90f' },
    rosa: { cor: ['#b83f7a', '#e56fa3', '#f9b2cf', '#ffe3ee'], larg: .8, pe: .34, tufo: .44, galhos: 1, petalas: '#ec86b1' },
    roxa: { cor: ['#553083', '#8650b8', '#bb8fe0', '#e3cdf5'], larg: .84, pe: .3, tufo: .46, n: 3, enfeite: '#3a9950' },
    branca: { cor: ['#b9c7b4', '#e6ede0', '#ffffff', '#ffffff'], larg: .76, pe: .34, tufo: .44, galhos: 1, petalas: '#ffffff' },
    vermelha: { cor: ['#a92a18', '#de4b2a', '#ff8a5c', '#ffc2a0'], larg: 1.15, pe: .44, tufo: .5, n: 3, enfeite: '#3a9950' },
    reseda: { cor: ['#1f6136', '#3a9950', '#93cd68', '#d4ec9b'], larg: .74, pe: .36, hastes: 1, n: 9, enfeite: '#e8498f' },
    arbusto: { cor: ['#1b5a37', '#2f8a4c', '#74bd66', '#c4e59a'], larg: .86, pe: .12, hastes: 1, n: 6, enfeite: '#e23c2e' },
    palmeira: { cor: ['#1b5a37', '#2f8a4c', '#5fae58'], larg: .7, palma: 1 },
  };

  // Uma árvore com o pé em (x, chao). h em metros, e = pixels por metro.
  function arvore(x, chao, h, e, tipo, semente = 1, cor) {
    const t = { ...TIPOS[tipo] || TIPOS.copa, ...(cor && { cor }) }, ac = sorteio(semente), H = h * e;
    if (t.palma) return palmeira(x, chao, H, e, t, ac);
    const ry = H * (1 - t.pe) / 2, rx = H * t.larg / 2, cy = chao - H + ry, tr = Math.max(1.2, H * (t.hastes ? .016 : .032));
    const madeira = t.madeira || '#7a5b43', escura = '#533b2b', y1 = cy + ry * .45;
    let s = '', g = '';
    if (t.petalas) { const p = []; for (let i = 0; i < 46; i++) { const a = ac() * 6.283, q = Math.sqrt(ac()); p.push([x + Math.cos(a) * rx * q * 1.05, chao + 2 + Math.sin(a) * H * .035 * q, .6 + ac() * .8]); } s += `<path fill="${t.petalas}" opacity=".9" d="${bolinhas(p, Math.max(.9, .07 * e))}"/>`; }
    if (t.hastes) for (const k of [-.5, -.18, .16, .5]) g += galho(x + k * rx * .22, chao, x + k * rx * 1.1, y1, tr, tr * .55, k * rx * .1);
    else {
      g = galho(x, chao, x + rx * .03, y1, tr, tr * .7, -tr * .5);
      for (const k of [-.55, .5, -.25, .3]) g += galho(x, chao - (chao - y1) * (.55 + Math.abs(k) * .25), x + k * rx, cy + ry * (.32 - (1 - Math.abs(k)) * .3), tr * .55, tr * .22, k * rx * .12);
      g += `M${f1(x - tr * 1.7)} ${f1(chao + 1)}Q${f1(x - tr)} ${f1(chao - tr)} ${f1(x - tr * .8)} ${f1(chao - tr * 4)}h${f1(tr * 1.6)}Q${f1(x + tr)} ${f1(chao - tr)} ${f1(x + tr * 1.7)} ${f1(chao + 1)}Z`;
    }
    s += `<path fill="${madeira}" d="${g}"/>`;
    if (!t.hastes) s += `<path fill="${escura}" opacity=".55" d="${galho(x + tr * .45, chao, x + rx * .03 + tr * .35, y1, tr * .52, tr * .32, -tr * .5)}"/>`;
    s += copa(x, cy, rx, ry, t, ac, e);
    if (t.galhos) { let r = ''; for (const k of [-.5, -.2, .15, .45]) r += `M${f1(x)} ${f1(cy + ry * .5)}Q${f1(x + k * rx * .3)} ${f1(cy)} ${f1(x + k * rx)} ${f1(cy - ry * (.5 - Math.abs(k) * .5))}`; s += `<path d="${r}" fill="none" stroke="${escura}" stroke-width="${f1(tr * .35)}" stroke-linecap="round" opacity=".16"/>`; }
    return s;
  }

  // Pessoa de 1,70 m, para dar a escala.
  function pessoa(x, chao, e, roupa = '#ffc629') {
    const m = v => f1(v * e);
    return `<g transform="translate(${f1(x)} ${f1(chao)})"><path fill="#24443a" d="M${m(-.17)} 0L${m(-.13)} ${m(-.84)}H${m(.15)}L${m(.2)} 0H${m(.07)}L${m(.01)} ${m(-.62)}L${m(-.05)} 0Z"/>
      <path fill="${roupa}" d="M${m(-.2)} ${m(-1.32)}Q${m(-.18)} ${m(-1.45)} 0 ${m(-1.45)}Q${m(.2)} ${m(-1.45)} ${m(.21)} ${m(-1.32)}L${m(.17)} ${m(-.8)}H${m(-.15)}Z"/>
      <path d="M${m(.16)} ${m(-1.34)}L${m(.34)} ${m(-1.08)}L${m(.44)} ${m(-1.36)}" stroke="#8a5a3c" stroke-width="${m(.09)}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${m(.02)}" cy="${m(-1.57)}" r="${m(.125)}" fill="#8a5a3c"/><path fill="#2a1c15" d="M${m(-.11)} ${m(-1.57)}A${m(.135)} ${m(.135)} 0 0 1 ${m(.12)} ${m(-1.65)}Q${m(.02)} ${m(-1.6)} ${m(-.03)} ${m(-1.5)}Z"/></g>`;
  }

  // Fileira distante, só a silhueta: fundo da abertura e capas das páginas.
  function fileira(L, chao, e, cor, semente, alt = [4, 9]) {
    const ac = sorteio(semente);
    let d = '', t = '';
    for (let x = -20; x < L + 20;) {
      const h = (alt[0] + ac() * (alt[1] - alt[0])) * e, r = Math.max(3, h * .3), cy = chao - h + r;
      for (let i = 0; i < 6; i++) { const g = i / 6 * 6.283; d += tufo(x + Math.cos(g) * r * .55, cy + Math.sin(g) * r * .5, r * .62, ac); }
      t += galho(x, chao + 2, x, cy, h * .022, h * .014);
      x += r * (1.3 + ac() * 1.7);
    }
    return `<path fill="${cor}" d="${t}${d}"/>`;
  }

  // Que desenho serve para cada espécie. A primeira regra que combinar vale.
  const REGRAS = [[/syagrus|roystonea|dypsis|archontophoenix|phoenix|livistona|washingtonia|caryota|cocos|euterpe|sabal|butia|areca|palmeira/, 'palmeira'],
    [/handroanthus (chrys|alb|vell|serrat|ochr|umb)|cassia|senna|peltophorum|ipe-amarelo/, 'amarela'], [/roseoalba/, 'branca'],
    [/tabebuia (pent|ros|avel|heptap)|handroanthus (avel|hept|imp)|bauhinia|ceiba|chorisia/, 'rosa'], [/jacaranda|tibouchina|pleroma/, 'roxa'], [/delonix|erythrina|spathodea/, 'vermelha'],
    [/cenostigma|poincianella|caesalpinia|albizia|enterolobium|terminalia/, 'umbela'], [/lagerstroemia/, 'reseda'], [/mangifera|ficus|syzygium|persea|artocarpus/, 'densa'], [/eugenia|murraya|malpighia|plinia/, 'arbusto']];
  const tipoDe = e => { const n = S.norm(e.cient); return (REGRAS.find(r => r[0].test(n)) || [0, 'copa'])[1]; };

  S.ilustra = { arvore, pessoa, fileira, tufo, bolinhas, sorteio, tipoDe, TIPOS };
})(window.SJC);
