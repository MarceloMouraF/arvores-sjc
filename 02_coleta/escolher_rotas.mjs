// Escolhe as rotas prontas do site, uma por tema:  node 02_coleta/escolher_rotas.mjs
// Só refazer as contagens dos textos, sem mudar as rotas:  node 02_coleta/escolher_rotas.mjs textos
// Para cada tema, testa várias saídas da região e fica com a melhor. Grava 03_site/dados/rotas.js.
import fs from 'node:fs';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { abrir } from './testes/rotas.mjs';

const aqui = fileURLToPath(import.meta.url), SAIDA = path.join(path.dirname(aqui), '..', '03_site', 'dados', 'rotas.js');
// "vale" é o que faz uma rota do tema ser melhor que outra.
const TEMAS = [
  { nome: 'Rota dos ipês', regiao: 'sul', km: 5, pedido: { ranking: ['ipes'] }, vale: r => r.tipos.ipes / r.km, texto: r => `${r.tipos.ipes} ipês, na região Sul.` },
  { nome: 'Praças do Centro', regiao: 'centro', km: 4, praca: 'praca afonso pena', texto: r => `${r.pracas.length} praças e parques, saindo da Afonso Pena.` },
  { nome: 'Rota das frutas', regiao: 'leste', km: 5, pedido: { ranking: ['frutiferas'] }, vale: r => r.tipos.frutiferas / r.km, texto: r => `${r.tipos.frutiferas} frutíferas, na região Leste.` },
  { nome: 'Primeira corrida', regiao: 'sudeste', km: 3, pedido: { subida: 'evitar' }, vale: r => r.arvores.length / r.km / 100 - r.sobe / 8, texto: () => 'Curta e quase plana, na região Sudeste.' },
  { nome: 'Rota das nativas', regiao: 'oeste', km: 6, pedido: { ranking: ['nativas'] }, vale: r => r.tipos.nativas / r.km, texto: r => `${r.tipos.nativas} árvores nativas do Brasil, na região Oeste.` },
  { nome: 'Lado norte', regiao: 'norte', km: 5, pedido: { pracas: true }, vale: r => r.arvores.length / r.km / 60 + r.pracas.length, texto: r => `${r.arvores.length} árvores e ${r.pracas.length} praças, na região Norte.` },
  { nome: 'Treino de subida', regiao: '', km: 8, pedido: { subida: 'quero' }, vale: r => r.sobe / r.km + r.arvores.length / r.km / 20, texto: r => `${r.arvores.length} árvores para tomar fôlego.` },
  { nome: 'Meia maratona verde', regiao: '', km: 21, pedido: { ranking: ['ipes', 'altas'], pracas: true }, vale: r => r.arvores.length / r.km / 30 + r.pracas.length / 8, texto: r => `${r.arvores.length} árvores e ${r.pracas.length} praças em 21 km.` },
];

async function escolher(t) {
  const { S, R } = abrir(), regiao = S.regioes.find(r => r.slug === t.regiao);
  let melhor = null;
  if (t.praca) {
    const l = R.lugares(t.praca)[0];
    melhor = await R.encherDePracas(l.no, t.km);
  } else {
    // Saídas: praças com nome, espalhadas pela região, das mais arborizadas para as menos.
    const saidas = [];
    for (const p of R.pracas) {
      const i = R.portas(p)[0], [lon, lat] = R.grau(i);
      if (p.semNome || p.qtd < 8 || regiao && !S.dentro(regiao, lon, lat) || !regiao && lat > -23.05) continue;
      if (saidas.every(o => Math.hypot((o.lon - lon) * 102300, (o.lat - lat) * 110770) > (regiao ? 500 : 1500))) saidas.push({ i, lon, lat });
      if (saidas.length === (t.km > 15 ? 10 : 14)) break;
    }
    for (const s of saidas) for (const r of await R.sugerir(s.i, t.km, t.pedido)) {
      if (Math.abs(r.km / t.km - 1) > .05 || r.repetido > .06 || r.avenida > .45) continue;
      r.vale = t.vale(r);
      if (!melhor || r.vale > melhor.vale) melhor = r;
    }
  }
  if (!melhor) return null;
  const passo = Math.max(1, Math.floor(melhor.linha.length / 60)), cod = i => { const [lon, lat] = R.grau(i); return `${lat.toFixed(5)},${lon.toFixed(5)}`; };
  return { nome: t.nome, texto: t.texto(melhor), km: +melhor.km.toFixed(2), sobe: Math.round(melhor.sobe), saida: R.nomeDoNo(melhor.passos[0][1]), p: R.essenciais(melhor.passos).map(cod).join('~'),
    desenho: melhor.linha.filter((_, i, l) => i % passo === 0 || i === l.length - 1).map(p => [+p[0].toFixed(4), +p[1].toFixed(4)]) };
}

if (process.argv[2] === 'parte') {
  for (const i of process.argv.slice(3)) process.send([+i, await escolher(TEMAS[i])]);
  process.disconnect();
} else if (process.argv[2] === 'textos') {
  const { S, R } = abrir(), lista = JSON.parse(fs.readFileSync(SAIDA, 'utf8').replace(/^[^=]+=/, '').replace(/;\s*$/, ''));
  for (const q of lista) {
    const r = R.montar(q.p.split('~').map(c => R.no(...c.split(',').map(Number).reverse()).i)), novo = TEMAS.find(t => t.nome === q.nome).texto(r);
    if (Math.abs(r.km - q.km) > .02) throw new Error(`${q.nome}: ${r.km} km, e eram ${q.km}`);
    if (novo !== q.texto) console.log(`${q.nome}: "${q.texto}" vira "${novo}"`);
    q.texto = novo;
  }
  fs.writeFileSync(SAIDA, 'window.SJC_ROTAS=' + JSON.stringify(lista) + ';\n');
  console.log(lista.length + ' rotas prontas conferidas');
} else {
  // Quatro processos ao mesmo tempo, com os temas demorados separados.
  const prontas = [];
  await Promise.all([[7], [6, 1], [0, 3], [2, 4, 5]].map(g => new Promise((ok, erro) => {
    const f = fork(aqui, ['parte', ...g]);
    f.on('message', ([i, r]) => { prontas[i] = r; });
    f.on('exit', c => c ? erro(new Error('parte ' + g)) : ok());
  })));
  const lista = prontas.filter(Boolean);
  fs.writeFileSync(SAIDA, 'window.SJC_ROTAS=' + JSON.stringify(lista) + ';\n');
  for (const r of lista) console.log(`${r.nome}: ${r.km} km, sobe ${r.sobe} m, sai de ${r.saida}. ${r.texto} (${r.p.split('~').length} pontos)`);
}
