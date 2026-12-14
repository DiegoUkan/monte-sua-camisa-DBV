/* Painel do diretor: lê os treinos do servidor (só com login). */
{
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const data = iso => iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
  const tempo = s => { s = Math.round(s || 0); if (s < 60) return `${s} s`; const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; };
  const nota = v => v === null || v === undefined ? '—' : String(v).replace('.', ',');
  const barra = v => v === null || v === undefined ? '—' : `<span class="barra"><i style="--v:${Math.max(0, Math.min(100, v))}%"></i><b>${nota(v)}</b></span>`;

  let resumo = null, ordem = { col: 'media', desc: true }, aberto = null;

  async function pedir(url, opcoes = {}) {
    const r = await fetch(url, { ...opcoes, headers: { 'X-Requested-With': 'painel', ...(opcoes.body ? { 'Content-Type': 'application/json' } : {}) } });
    if (r.status === 401 && !url.endsWith('/login')) { mostrarLogin(); throw new Error('login'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'Erro ao falar com o servidor.');
    return j;
  }

  function mostrarLogin() {
    $('#painel').hidden = true; $('#botoes').hidden = true; $('#login').hidden = false;
    $('#senha').value = ''; $('#senha').focus();
  }
  $('#login').addEventListener('submit', async e => {
    e.preventDefault();
    $('#login-erro').textContent = '';
    try { await pedir('api/admin/login', { method: 'POST', body: JSON.stringify({ senha: $('#senha').value }) }); carregar(); }
    catch (err) { $('#login-erro').textContent = err.message; }
  });
  $('#sair').addEventListener('click', async () => { await pedir('api/admin/logout', { method: 'POST' }).catch(() => { }); mostrarLogin(); });
  $('#atualizar').addEventListener('click', () => carregar());

  async function carregar() {
    try { resumo = await pedir('api/admin/resumo'); } catch (e) { if (e.message !== 'login') alert(e.message); return; }
    $('#login').hidden = true; $('#painel').hidden = false; $('#botoes').hidden = false;
    const g = resumo.geral;
    $('#cartoes').innerHTML = [
      [g.jogadores, 'desbravadores treinando'],
      [g.tentativas, 'treinos feitos'],
      [nota(g.media), 'nota média geral'],
      [g.semana, 'treinos nos últimos 7 dias'],
    ].map(([v, t]) => `<div class="cartao"><b>${esc(v ?? '—')}</b><span>${esc(t)}</span></div>`).join('');
    desenharRanking();
    $('#pecas').innerHTML = resumo.pecas.map(p => `<tr><td>${esc(p.nome)}</td><td>${barra(p.media)}</td><td class="num">${p.perfeito_pct === null ? '—' : p.perfeito_pct + '%'}</td><td class="num">${p.errado_pct === null ? '—' : p.errado_pct + '%'}</td></tr>`).join('');
    if (aberto) abrir(aberto);
  }

  function desenharRanking() {
    const lista = [...resumo.jogadores].sort((a, b) => {
      const va = a[ordem.col], vb = b[ordem.col];
      if (ordem.col === 'nome') return ordem.desc ? vb.localeCompare(va, 'pt-BR') : va.localeCompare(vb, 'pt-BR');
      return ((vb ?? -1) - (va ?? -1)) * (ordem.desc ? 1 : -1) || a.nome.localeCompare(b.nome, 'pt-BR');
    });
    document.querySelectorAll('th button').forEach(b => {
      if (b.dataset.col === ordem.col) b.setAttribute('aria-sort', ordem.desc ? 'descending' : 'ascending'); else b.removeAttribute('aria-sort');
    });
    $('#ranking').innerHTML = lista.length ? lista.map((j, i) => `<tr>
      <td class="pos">${i + 1}</td>
      <td><button type="button" class="nome" data-id="${j.id}">${esc(j.nome)}</button></td>
      <td class="num">${j.tentativas}</td>
      <td class="num">${tempo(j.tempo_total_s)}</td>
      <td>${barra(j.media)}</td>
      <td class="num">${nota(j.melhor)}</td>
      <td class="num">${nota(j.ultima_nota)}</td>
      <td>${data(j.ultima)}</td></tr>`).join('')
      : '<tr><td colspan="8" class="vazio quebra">Ninguém treinou ainda. Quando alguém pedir a nota no jogo, o treino aparece aqui.</td></tr>';
  }
  document.querySelectorAll('th button').forEach(b => b.addEventListener('click', () => {
    ordem = ordem.col === b.dataset.col ? { col: ordem.col, desc: !ordem.desc } : { col: b.dataset.col, desc: b.dataset.col !== 'nome' };
    desenharRanking();
  }));
  $('#ranking').addEventListener('click', e => { const b = e.target.closest('.nome'); if (b) abrir(Number(b.dataset.id), true); });

  async function abrir(id, rolar) {
    let j;
    try { j = await pedir(`api/admin/jogador/${id}`); } catch (e) { if (e.message !== 'login') { aberto = null; $('#detalhe').hidden = true; } return; }
    aberto = id;
    const t = j.tentativas, notas = t.map(x => x.nota);
    const media = notas.length ? Math.round(notas.reduce((a, b) => a + b, 0) / notas.length * 10) / 10 : null;
    $('#det-nome').textContent = j.nome;
    $('#det-resumo').textContent = notas.length
      ? `${t.length} ${t.length === 1 ? 'treino' : 'treinos'} · média ${nota(media)} · melhor ${Math.max(...notas)} · primeira nota ${notas[notas.length - 1]}, última ${notas[0]} · ${tempo(t.reduce((s, x) => s + x.duracao_s, 0))} treinando`
      : 'Nenhum treino registrado.';
    $('#det-lista').innerHTML = t.map(x => `<tr>
      <td>${data(x.criado_em)}</td>
      <td>${barra(x.nota)}</td>
      <td class="num">${tempo(x.duracao_s)}</td>
      <td class="quebra"><span class="chips">${x.itens.map(i => `<span class="chip${i.nota === 0 ? ' z' : ''}">${esc(i.nome)}: ${i.nota}</span>`).join('')}</span></td>
      <td><button type="button" class="acao" data-apagar="${x.id}">Apagar</button></td></tr>`).join('');
    $('#detalhe').hidden = false;
    if (rolar) $('#detalhe').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('#det-fechar').addEventListener('click', () => { aberto = null; $('#detalhe').hidden = true; });
  $('#det-lista').addEventListener('click', async e => {
    const b = e.target.closest('[data-apagar]');
    if (!b || !confirm('Apagar este treino? Não dá para desfazer.')) return;
    try { await pedir(`api/admin/tentativa/${b.dataset.apagar}`, { method: 'DELETE' }); carregar(); } catch (err) { if (err.message !== 'login') alert(err.message); }
  });
  $('#det-apagar').addEventListener('click', async () => {
    if (!aberto || !confirm(`Apagar ${$('#det-nome').textContent} e todos os treinos dessa pessoa? Não dá para desfazer.`)) return;
    try { await pedir(`api/admin/jogador/${aberto}`, { method: 'DELETE' }); aberto = null; $('#detalhe').hidden = true; carregar(); } catch (err) { if (err.message !== 'login') alert(err.message); }
  });

  carregar();
}
