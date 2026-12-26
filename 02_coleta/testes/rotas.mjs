// Confere o cálculo das rotas com os dados do site:  node 02_coleta/testes/rotas.mjs
// Para ir mais rápido, dá para rodar as duas partes ao mesmo tempo: rotas.mjs contas e rotas.mjs sugestoes
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const site = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '03_site');
export function abrir() {
  const janela = { setTimeout };
  janela.window = janela;
  vm.createContext(janela);
  for (const a of ['dados/arvores.js', 'dados/lugares.js', 'dados/ruas.js', 'js/dados.js', 'js/caminhos.js']) vm.runInContext(fs.readFileSync(path.join(site, a), 'utf8'), janela, { filename: a });
  const t = performance.now(), R = janela.SJC.abrirRuas(janela.SJC_RUAS);
  return { S: janela.SJC, R, ms: performance.now() - t };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { S, R } = abrir(), I = R._, parte = process.argv[2] || 'tudo';
  let falhas = 0;
  const certo = (nome, ok, extra = '') => { if (!ok) falhas++; console.log(ok ? 'ok   ' : 'FALHA', nome, extra); };
  let semente = 7;
  const sorte = n => { semente = semente * 48271 % 2147483647; return semente % n; };
  const lugar = q => R.lugares(q)[0].no;
  const chaves = r => r.passos.map(p => p[0]).join();

  // 1. Menor caminho: igual ao de um Dijkstra simples, escrito à parte, sem atalhos.
  const viz = Array.from({ length: R.n }, () => []);
  for (let e = 0; e < R.m; e++) { viz[I.A[e]].push([I.B[e], e, 0]); viz[I.B[e]].push([I.A[e], e, 1]); }
  const simples = (de, ate, p) => {
    const d = new Map([[de, 0]]), feito = new Set(), fila = new Map([[de, 0]]);
    while (fila.size) {
      let u = -1, c = Infinity;
      for (const [k, v] of fila) if (v < c) { c = v; u = k; }
      fila.delete(u);
      feito.add(u);
      if (u === ate) return c;
      for (const [v, e, s] of viz[u]) { const k = c + (s ? p.volta[e] : p.ida[e]); if (!feito.has(v) && !(d.get(v) <= k)) { d.set(v, k); fila.set(v, k); } }
    }
    return Infinity;
  };
  if (parte !== 'sugestoes') for (const op of [{ forca: 0 }, { ranking: ['ipes'], subida: 'evitar' }, { ranking: ['frutiferas'], subida: 'quero', pracas: true }]) {
    const p = R.perfil(op);
    let ok = true, n = 0;
    while (n < 12) {
      const a = sorte(R.n), b = R.no(...R.grau(a).map((v, i) => v + (sorte(200) - 100) / 1e4)).i, passos = a !== b && I.ligar([a, b], p);
      if (!passos) continue;
      n++;
      const c = passos.reduce((s, [e, de]) => s + (I.A[e] === de ? p.ida[e] : p.volta[e]), 0);
      if (Math.abs(c - simples(a, b, p)) > .01) ok = false;
    }
    certo('menor caminho ' + JSON.stringify(op), ok, `${n} pares`);
  }

  // 2. Km e árvores: refeitos por fora, com outra fórmula de distância e testando todas as árvores.
  const v = lugar('parque vicentina'), u = lugar('praca deputado ulysses'), a = lugar('praca afonso pena');
  const haver = (p, q) => { const g = Math.PI / 180, s = Math.sin((q[1] - p[1]) * g / 2) ** 2 + Math.cos(p[1] * g) * Math.cos(q[1] * g) * Math.sin((q[0] - p[0]) * g / 2) ** 2; return 12742017.6 * Math.asin(Math.sqrt(s)); };
  const r = R.montar([v, a, u], { volta: 'fechar' });
  const km = r.linha.slice(1).reduce((s, p, i) => s + haver(r.linha[i], p), 0) / 1000;
  certo('km', Math.abs(km / r.km - 1) < .004, `${r.km.toFixed(3)} e ${km.toFixed(3)} por fora`);
  let continua = true;
  r.passos.forEach(([e, de, ate], i) => { if (i && r.passos[i - 1][2] !== de) continua = false; if (![I.A[e], I.B[e]].includes(ate)) continua = false; });
  certo('caminho sem saltos', continua);
  const g = Math.cos(23.2 * Math.PI / 180), M = ([lo, la]) => [lo * 111320 * g, la * 110770], L = r.linha.map(M);
  const perto = S.noMapa.filter(t => {
    const [x, y] = M([S.col.lon[t], S.col.lat[t]]);
    for (let i = 1; i < L.length; i++) { const [ax, ay] = L[i - 1], dx = L[i][0] - ax, dy = L[i][1] - ay, q = dx * dx + dy * dy, k = q ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / q)) : 0; if ((x - ax - k * dx) ** 2 + (y - ay - k * dy) ** 2 <= 400) return true; }
    return false;
  });
  certo('árvores a até 20 m', Math.abs(perto.length - r.arvores.length) <= 2, `${r.arvores.length} e ${perto.length} por fora`);

  // 3. Subidas: relevo inventado, com resposta conhecida.
  const morro = Array.from({ length: 201 }, (_, i) => [i * 10, 0, i <= 100 ? i * .5 : 50 - (i - 100) * .5]);
  const pf = I.perfilDe(morro);
  certo('morro de 50 m', Math.abs(pf.sobe - 50) < 1.5 && Math.abs(pf.desce - 50) < 1.5 && Math.abs(pf.maxima - .05) < .002, `sobe ${pf.sobe.toFixed(1)}, ${(pf.maxima * 100).toFixed(1)}%`);
  certo('chão com ruído de 1 m não vira subida', I.perfilDe(morro.map((p, i) => [p[0], 0, Math.sin(i) * 1])).sobe === 0);
  certo('volta: sobe igual a desce', Math.abs(r.sobe - r.desce) < .01, `${r.sobe.toFixed(1)}`);
  const vai = R.montar([v, u]), vem = R.montar([u, v]);
  certo('ida e volta trocam subida por descida', Math.abs(vai.sobe - vai.desce + vem.sobe - vem.desce) < 3);
  const ig = R.montar([v, u], { volta: 'mesmo' });
  certo('voltar pelo mesmo caminho dobra', Math.abs(ig.metros - 2 * vai.metros) < .5 && ig.arvores.length === vai.arvores.length);

  // 4. Sugestões: distância, volta fechada e diferença entre as opções.
  if (parte !== 'contas') {
  for (const [nome, de] of [['Vicentina', v], ['Ulysses', u], ['Afonso Pena', a]]) for (const kms of [3, 5, 10, 21]) {
    const t = performance.now(), l = await R.sugerir(de, kms, { ranking: ['ipes', 'frutiferas'] }), ms = performance.now() - t;
    certo(`volta de ${kms} km, ${nome}`, l.length && l.every(q => Math.abs(q.km / kms - 1) <= .15 && q.passos[0][1] === de && q.passos.at(-1)[2] === de), `${l.map(q => `${q.km.toFixed(1)} km sobe ${q.sobe.toFixed(0)} rep ${(q.repetido * 100).toFixed(0)}%`).join(', ')} (${ms.toFixed(0)} ms)`);
  }
  let ganhou = 0, plana = 0, casos = 0;
  for (const de of [v, u, a, lugar('praca aldo'), lugar('parque santos')]) {
    const base = (await R.sugerir(de, 5, {}))[0], ip = (await R.sugerir(de, 5, { ranking: ['ipes'] }))[0], pl = (await R.sugerir(de, 5, { subida: 'evitar' }))[0], mr = (await R.sugerir(de, 5, { subida: 'quero' }))[0];
    casos++; ganhou += ip.tipos.ipes / ip.km >= base.tipos.ipes / base.km; plana += pl.sobe < mr.sobe;
    console.log(`      ipês/km ${(base.tipos.ipes / base.km).toFixed(0)} → ${(ip.tipos.ipes / ip.km).toFixed(0)}; subida evitar ${pl.sobe.toFixed(0)}, tanto faz ${base.sobe.toFixed(0)}, quero ${mr.sobe.toFixed(0)}`);
  }
  certo('pedir ipês traz mais ipês', ganhou >= casos - 1, `${ganhou} de ${casos}`);
  certo('evitar subida sobe menos que querer subida', plana === casos, `${plana} de ${casos}`);

  }
  if (parte === 'sugestoes') { console.log(falhas ? `${falhas} falha(s)` : 'tudo certo'); process.exit(falhas ? 1 : 0); }

  const ida = await R.sugerir(v, 6, { ranking: ['frutiferas'], voltar: false });
  certo('só ida de 6 km', ida.length === 3 && ida.every(q => Math.abs(q.km / 6 - 1) <= .06), ida.map(q => q.km.toFixed(1)).join());

  // 5. Praças: a ordem escolhida é a melhor entre todas as possíveis.
  const cinco = ['praca afonso pena', 'praca kennedy', 'parque santos', 'praca melvin', 'praca rotary'].map(q => R.lugares(q).find(l => l.praca).praca);
  const pr = R.porPracas(v, cinco), ordens = l => l.length < 2 ? [l] : l.flatMap((q, i) => ordens(l.filter((_, j) => j !== i)).map(o => [q, ...o]));
  const custo = passos => passos.reduce((s, [e]) => s + R.perfil({ forca: 0 }).ida[e], 0);
  const menor = Math.min(...ordens(cinco).map(o => custo(I.ligar([v, ...o.map(p => R.portas(p)[0]), v]))));
  certo('ordem das praças', custo(pr.passos) <= menor + .01 && cinco.every(p => pr.pracas.includes(p)), `${(custo(pr.passos)).toFixed(0)} m; pela porta principal, a melhor das 120 dá ${menor.toFixed(0)}`);
  for (const k of [4, 8]) { const t = performance.now(), e = await R.encherDePracas(v, k); certo(`praças em ${k} km`, e && e.km <= k * 1.05 && e.ordem.every(p => e.pracas.includes(p)), `${e.ordem.length} praças, ${e.km.toFixed(1)} km (${(performance.now() - t).toFixed(0)} ms)`); }

  // Acima de 12 praças a ordem sai de uma busca. Ela precisa empatar com a resposta exata.
  const grandes = R.pracas.filter(p => !p.semNome && p.qtd >= 20 && Math.hypot(p.x - I.X[v], p.y - I.Y[v]) < 5000);
  let piores = [], tempoBusca = 0;
  for (let c = 0; c < 6; c++) {
    const k = 13 + c % 3, l = Array.from({ length: k }, (_, i) => grandes[(i * 7 + c * 11) % grandes.length]).filter((q, i, a) => a.indexOf(q) === i), volta = c % 2 === 0;
    const g = [[v], ...l.map(R.portas)], ida = I.medir([...new Set(g.flat())], R.perfil({ forca: 0 }), new Map());
    const entre = g.map(a => g.map(b => Math.min(...a.flatMap(x => b.map(y => ida.get(x).get(y)))))), t = performance.now();
    const boa = I.ordemBoa(entre, volta, l.map((_, i) => i), 40);
    tempoBusca = Math.max(tempoBusca, performance.now() - t);
    piores.push(I.custoDaOrdem(boa, entre, volta) / I.custoDaOrdem(I.ordemExata(entre, volta), entre, volta) - 1);
  }
  certo('ordem de 13 a 15 praças', Math.max(...piores) < 1e-9, `no pior caso, ${(Math.max(...piores) * 100).toFixed(2)}% acima da exata (até ${tempoBusca.toFixed(0)} ms)`);
  const vinte = grandes.slice(0, 20), t20 = performance.now(), r20 = R.porPracas(v, vinte);
  certo('vinte praças', r20 && r20.ordem.length === 20 && new Set(r20.ordem).size === 20 && vinte.every(p => r20.pracas.includes(p)) && !R.porPracas(v, grandes.slice(0, 21)), `${r20.km.toFixed(1)} km (${(performance.now() - t20).toFixed(0)} ms)`);
  { const t = performance.now(), e = await R.encherDePracas(v, 15); certo('praças em 15 km', e && e.km <= 15.75 && e.ordem.length <= 20 && e.ordem.every(p => e.pracas.includes(p)), `${e.ordem.length} praças, ${e.km.toFixed(1)} km (${(performance.now() - t).toFixed(0)} ms)`); }

  // 6. De um lugar a outro: o verde respeita o limite e tem mais árvores.
  const al = R.ateLa(v, u, { ranking: ['ipes'], aMais: .25 });
  certo('caminho arborizado', al.length === 2 && al[0].metros <= al[1].metros * 1.25 + 30 && al[0].tipos.ipes > al[1].tipos.ipes, al.map(q => `${q.km.toFixed(2)} km, ${q.tipos.ipes} ipês`).join(' e '));

  // 7. O link guarda a rota inteira em poucos pontos, e o arquivo GPX dá os mesmos números.
  let igual = true, pontos = 0;
  for (const q of [...await R.sugerir(u, 8, { ranking: ['nativas'] }), ...ida, pr, r]) { const es = R.essenciais(q.passos); pontos = Math.max(pontos, es.length); const de = es.map(i => R.no(...R.grau(i).map(c => +c.toFixed(5))).i); if (chaves(R.montar(de)) !== chaves(q)) igual = false; }
  certo('link refaz a rota', igual, `até ${pontos} pontos`);
  const tr = R.lerTraco(r.linha.map(p => [p[0], p[1], undefined]));
  certo('rota lida de arquivo', Math.abs(tr.km / r.km - 1) < .005 && Math.abs(tr.arvores.length / r.arvores.length - 1) < .02, `${tr.km.toFixed(2)} km, ${tr.arvores.length} árvores`);
  // A soma de subidas dá saltos de 3 m, então uma rota só não prova nada: valem dezenas, sorteadas sempre iguais.
  const erros = [];
  for (let k = 0, s = 11, sorteio = () => (s = s * 16807 % 2147483647) % R.n; k < 150; k++) {
    const q = R.montar([sorteio(), sorteio()]);
    if (q && q.km > 3 && q.km < 14 && q.sobe > 20) erros.push(Math.abs(R.lerTraco(q.linha.map(p => [p[0], p[1], undefined])).sobe / q.sobe - 1));
  }
  erros.sort((a, b) => a - b);
  const meio = erros[erros.length >> 1], quase = erros[Math.floor(erros.length * .9)];
  certo('subida lida de arquivo', erros.length > 40 && meio < .03 && quase < .1, `${erros.length} trajetos: diferença de ${(meio * 100).toFixed(1)}% na mediana, ${(quase * 100).toFixed(1)}% em 9 de cada 10`);
  // O pace entra na conta do tempo, e as subidas somam mais para quem corre mais devagar.
  const p5 = R.correr(r, 5), p7 = R.correr(r, 7), soma = p5.parciais.reduce((t, q) => t + q.min, 0);
  certo('meta de pace', Math.abs(p5.plano - r.km * 5) < 1e-9 && Math.abs(p7.min / p5.min - 1.4) < 1e-9 && p5.min > p5.plano && Math.abs(soma - p5.min) < 1e-6 && Math.abs(p5.parciais.reduce((t, q) => t + q.km, 0) - r.km) < 1e-6, `${r.km.toFixed(1)} km a 5:00 dão ${p5.min.toFixed(0)} min, ${(p5.min - p5.plano).toFixed(1)} pelas subidas; ${p5.parciais.length} parciais fecham com o total`);
  const pg = R.paradas(r.passos, 9);
  certo('paradas para o Google', pg.pontos.length <= 11 && pg.parecido > .5, `${pg.pontos.length - 2} paradas, ${(pg.parecido * 100).toFixed(0)}% igual`);
  console.log(falhas ? `${falhas} falha(s)` : 'tudo certo');
  process.exit(falhas ? 1 : 0);
}
