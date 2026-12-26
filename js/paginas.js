// Espécies, Histórico e Sobre.
(function (S) {
  const $ = id => document.getElementById(id), I = S.ilustra;
  const m = S.meta, conhecidas = S.especies.filter(e => !e.indefinida && e.qtd);
  const pct = Math.floor(m.consultados / m.total * 100);

  if (!m.completa) {
    $('previa').textContent = `Prévia com ${S.num(S.n)} árvores: a coleta ainda está em andamento (${pct}%).`;
    $('previa').hidden = false;
  }

  // Silhueta de árvores no fundo das capas.
  const mata = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1100 260">${I.fileira(1100, 262, 22, '#1b5a3f', 31, [4, 10])}</svg>`;
  document.querySelectorAll('.capa').forEach(c => { c.style.backgroundImage = `linear-gradient(90deg, #123f2d 20%, #123f2d00 75%), url("data:image/svg+xml,${encodeURIComponent(mata)}")`; });

  // ---------------------------------------------------------------- espécies
  const PASSO = 48;
  let limite = PASSO, grupos = { tipos: [], origens: [] }, inverso = false;
  // Cada critério começa pelo sentido mais útil; o botão inverte. Quem não tem a medida vai para o fim.
  const texto = k => (a, b) => a[k].localeCompare(b[k], 'pt-BR'), numero = k => (a, b) => b[k] - a[k];
  const ORDENS = { n: [numero('qtd'), 'Mais árvores primeiro', 'Menos árvores primeiro'], p: [texto('nome'), 'A a Z', 'Z a A'], c: [texto('cient'), 'A a Z', 'Z a A'],
    h: [numero('altura'), 'Mais altas primeiro', 'Mais baixas primeiro', 'altura'], d: [numero('tronco'), 'Mais grossas primeiro', 'Mais finas primeiro', 'tronco'] };
  function listar() {
    const t = S.norm($('q-especie').value.trim()), o = $('q-ordem').value, [comparar, direto, contrario, medida] = ORDENS[o];
    const semMedida = e => medida && e[medida] === null, ordem = (a, b) => semMedida(a) - semMedida(b) || (inverso ? comparar(b, a) : comparar(a, b));
    $('q-sentido').innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16M7 20l-3-4M7 20l3-4M17 20V4M17 4l-3 4M17 4l3 4"/></svg>${inverso ? contrario : direto}`;
    const r = S.especies.filter(e => e.qtd && Object.entries(grupos).every(([g, l]) => !l.length || l.some(k => S[g][k][1](e))) && (!t || e.chave.includes(t))).sort((a, b) => a.indefinida - b.indefinida || ordem(a, b));
    // Os desenhos da lista estão todos na mesma escala: 4,4 pixels por metro.
    $('lista-especies').innerHTML = r.slice(0, limite).map(e => `<li><button type="button" data-especie="${e.i}">
      <svg viewBox="0 0 64 74" aria-hidden="true"><path fill="#cfe3b9" d="M2 70h60v3H2z"/>${e.altura ? I.arvore(32, 71, Math.min(e.altura, 16), 4.4, I.tipoDe(e), e.i + 3) : ''}</svg>
      <span><b>${S.esc(e.nome)}</b><em>${S.esc(e.cient.split(',')[0])}</em></span>
      <span><strong>${S.num(e.qtd)}</strong><small>${o === 'd' ? (e.tronco === null ? '' : S.num(e.tronco) + ' cm de tronco') : e.altura === null ? '' : S.num(e.altura, 1) + ' m'}</small></span></button></li>`).join('') || '<li class="vazio">Nenhuma espécie com esse nome.</li>';
    $('mais-especies').hidden = r.length <= limite;
    $('mais-especies').textContent = `Mostrar mais (${S.num(Math.max(0, r.length - limite))} restantes)`;
  }
  $('especies-resumo').textContent = `São ${S.num(conhecidas.length)} espécies identificadas. Os desenhos estão na mesma escala. Escolha uma para ver onde ela está.`;
  for (const g of ['tipos', 'origens']) {
    $('q-' + g).innerHTML = S.botoes(S[g]);
    $('q-' + g).addEventListener('click', ev => {
      const b = ev.target.closest('[data-grupo]');
      if (!b) return;
      const k = b.dataset.grupo, tinha = grupos[g].includes(k);
      grupos[g] = tinha ? grupos[g].filter(x => x !== k) : [...grupos[g], k];
      b.setAttribute('aria-pressed', !tinha);
      limite = PASSO;
      listar();
    });
  }
  $('q-especie').addEventListener('input', () => { limite = PASSO; listar(); });
  $('q-ordem').addEventListener('input', () => { limite = PASSO; inverso = false; listar(); });
  $('q-sentido').addEventListener('click', () => { limite = PASSO; inverso = !inverso; listar(); });
  $('mais-especies').addEventListener('click', () => { limite += PASSO * 2; listar(); });
  listar();

  // ---------------------------------------------------------------- histórico
  function historico(M) {
    const conferidas = M.antigas - M.pendente, parte = (a, b) => b ? S.num(a / b * 100, 1) + '%' : '', agora = S.mesAno(m.rodada);
    const maiuscula = s => s[0].toUpperCase() + s.slice(1);
    $('historico-estado').textContent = `Resultado parcial: ${S.num(conferidas)} das ${S.num(M.antigas)} fichas antigas foram conferidas até agora (${parte(conferidas, M.antigas)}). Os números mudam até a coleta terminar.`;
    $('historico-estado').hidden = !M.pendente;
    $('historico-corpo').hidden = false;

    const c = [['junho de 2024', M.de2024, 'Primeira coleta.'], ['abril de 2025', M.antigas, `Inclui as ${S.num(M.de2024)} de 2024, que não foram consultadas de novo nessa vez.`],
      [agora, S.n, m.semanal ? 'Atualizada toda semana. Em um mês, todos os códigos são consultados de novo.' : m.completa ? 'Todos os códigos foram consultados de novo.' : 'Fichas encontradas até agora. A coleta está em andamento.']];
    const maior = Math.max(...c.map(x => x[1]));
    $('consultas').innerHTML = c.map(([q, v, t], j) => `<li class="${j === 2 ? 'agora' : ''}"><b style="font-size:19px">${maiuscula(q)}</b><span><i style="width:${(v / maior * 76).toFixed(1)}%"></i><b>${S.num(v)}</b></span><small>${t}</small></li>`).join('');

    // Sem contar as possíveis trocas de QR Code, que têm linha própria.
    const grupo = [0, 0];
    M.col.id.forEach((_, j) => { if (!M.col.c[j]) grupo[M.col.q[j]]++; });
    const linha = (nome, q, detalhe, url) => `<li><span>${nome}</span><b>${S.num(q)}</b><small>${detalhe}</small>${url && q ? `<a href="${url}">Ver no mapa</a>` : ''}</li>`;
    $('sem-ficha').innerHTML = ['junho de 2024', 'abril de 2025'].map((d, j) => linha(`Entre ${d} e ${agora}`, grupo[j], `${parte(grupo[j], M.confQ[j])} das ${S.num(M.confQ[j])} fichas desse grupo${M.pendente ? ' já conferidas' : ''}`)).join('')
      + linha('Desse total, com período mais curto', M.curtos, 'O código já é de outra árvore, e a data da vistoria dela aparece na ficha', '')
      + linha('Possível troca de QR Code', M.troca, 'A ficha antiga sumiu, mas há uma nova da mesma espécie no mesmo lugar', '#/mapa?situacao=trocas')
      + `<li><a href="#/mapa?situacao=sairam">Ver no mapa as ${S.num(M.saiu)} sem ficha</a></li>`;

    const anos = new Map();
    for (let i = 0; i < S.n; i++) if (S.col.s[i] === 1) anos.set(S.col.ano[i], (anos.get(S.col.ano[i]) || 0) + 1);
    $('fichas-novas').innerHTML = [...anos].sort((a, b) => b[0] - a[0]).map(([a, q]) => linha(a ? `Vistoria em ${a}` : 'Sem data de vistoria', q, '')).join('')
      + linha('Total de fichas novas', M.novas.length, '');
  }
  if (m.mudancas) historico(m.mudancas);
  else $('historico-estado').textContent = 'A comparação com as coletas anteriores ainda não foi publicada.';

  // ---------------------------------------------------------------- textos
  $('sobre-coleta').textContent = m.semanal
    ? `Os dados são atualizados toda semana. As árvores novas entram na atualização seguinte, e cada ficha é conferida de novo uma vez por mês. A última atualização foi em ${S.dataBR(m.gerado)}, com ${S.num(S.n)} fichas.`
    : `Esta versão foi gerada em ${S.dataBR(m.gerado)}, com ${S.num(S.n)} fichas` + (m.completa ? '.' : ', e a coleta ainda está em andamento.');
})(window.SJC);
