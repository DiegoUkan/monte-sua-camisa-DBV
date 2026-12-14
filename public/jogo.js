/* Motor do jogo "Monte sua camisa". As regras ficam em dados.js. */
{
  const D = window.DADOS;
  const $ = s => document.querySelector(s);
  const NS = 'http://www.w3.org/2000/svg';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const itemPorId = Object.fromEntries(D.itens.map(it => [it.id, it]));
  const COR = { ok: '#1d8048', meio: '#d08a00', erro: '#c8102e' };
  const OFFSET_TOQUE = 46; // no celular a peça fica acima do dedo, para dar para ver
  document.querySelectorAll('.versao-num').forEach(el => { el.textContent = window.VERSAO || '?'; });
  document.querySelectorAll('.versao-curta').forEach(el => { el.textContent = String(window.VERSAO || '?').split(' ')[0]; });

  const ler = (k, p) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : p; } catch { return p; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };

  let st = { pos: {}, avaliado: false, ordem: [], sel: null, inicio: 0 };
  let nome = ler('insignias.nome', '');
  let servidor = false;
  let melhor = ler('insignias.melhor', null);
  const embaralhar = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // ---------- Desenho da camisa cáqui (6 unidades = 1 cm)
  // Mangas no formato do quadro: parte de cima redonda (centro y 101, raio 39) e barra de 2,6 cm.
  const CORPO = 'M222,36 L90,72 L104,206 L106,400 L414,400 L416,206 L430,72 L298,36 Q260,54 222,36 Z';
  const MANGA_D = 'M34,101 A39,39 0 0 1 112,101 L114,206 L30,206 Z';
  const MANGA_E = 'M408,101 A39,39 0 0 1 486,101 L490,206 L406,206 Z';
  const espelho = pts => pts.split(' ').map(p => { const [x, y] = p.split(','); return `${520 - x},${y}`; }).join(' ');
  const bolso = cx => {
    const x0 = cx - 38.5;
    return `<rect x="${x0}" y="144" width="77" height="92" rx="2" fill="#cdb68c" stroke="#7d6845" stroke-width="2"/>
      <rect x="${cx - 12}" y="168" width="24" height="68" fill="#c4ad80" stroke="#8c7650" stroke-width="1.2"/>
      <rect x="${x0 - 3}" y="140" width="83" height="28" rx="2" fill="#d8c49c" stroke="#7d6845" stroke-width="2"/>`;
  };
  const barra = (x1, x2) => `<path d="M${x1},190 L${x2},190" stroke="#8c7650" stroke-width="1.6"/><path d="M${x1 + 1},194.5 L${x2 - 1},194.5" stroke="#8c7650" stroke-width="1.2" stroke-dasharray="4 3"/>`;
  const platina = '214,41 106,70 108,79 216,50';
  const frenteSVG = () => `
    <defs><clipPath id="cl-camisa"><path d="${CORPO}"/></clipPath><clipPath id="cl-manga-d"><path d="${MANGA_D}"/></clipPath><clipPath id="cl-manga-e"><path d="${MANGA_E}"/></clipPath></defs>
    <ellipse cx="260" cy="406" rx="190" ry="7" fill="#000" opacity=".13"/>
    <path d="${CORPO}" fill="#d3bd93"/>
    <g clip-path="url(#cl-camisa)">
      <path d="M300,20 L520,20 L520,420 L332,420 Q306,250 300,20 Z" fill="#b1996b" opacity=".42"/>
    </g>
    <path d="${CORPO}" fill="none" stroke="#7d6845" stroke-width="3" stroke-linejoin="round"/>
    <path d="M216,40 Q260,16 304,40 Q260,52 216,40 Z" fill="#bba377" stroke="#7d6845" stroke-width="2"/>
    <polygon points="${platina}" fill="#ccb68b" stroke="#7d6845" stroke-width="2" stroke-linejoin="round"/>
    <polygon points="${espelho(platina)}" fill="#c0a97e" stroke="#7d6845" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="206" cy="48" r="3.4" fill="#b09868" stroke="#6e5a38" stroke-width="1.2"/>
    <circle cx="314" cy="48" r="3.4" fill="#b09868" stroke="#6e5a38" stroke-width="1.2"/>
    <rect x="252" y="56" width="16" height="344" fill="#cdb68c" stroke="#8c7650" stroke-width="1.5"/>
    ${[72, 128, 184, 240, 296, 352].map(y => `<circle cx="260" cy="${y}" r="4.2" fill="#b09868" stroke="#6e5a38" stroke-width="1.3"/>`).join('')}
    ${bolso(178)}${bolso(342)}
    <path d="M222,36 L261,58 L238,96 L206,48 Z" fill="#dbc8a2" stroke="#7d6845" stroke-width="2" stroke-linejoin="round"/>
    <path d="M298,36 L259,58 L282,96 L314,48 Z" fill="#cfb98f" stroke="#7d6845" stroke-width="2" stroke-linejoin="round"/>
    <path d="${MANGA_D}" fill="#d6c096"/>
    <g clip-path="url(#cl-manga-d)"><path d="M20,60 L50,60 Q40,140 44,220 L20,220 Z" fill="#b1996b" opacity=".35"/></g>
    ${barra(30.6, 113.7)}
    <path d="${MANGA_D}" fill="none" stroke="#7d6845" stroke-width="3" stroke-linejoin="round"/>
    <path d="${MANGA_E}" fill="#c3ab7f"/>
    <g clip-path="url(#cl-manga-e)"><path d="M500,60 L470,60 Q480,140 476,220 L500,220 Z" fill="#9c8456" opacity=".35"/></g>
    ${barra(406.3, 489.4)}
    <path d="${MANGA_E}" fill="none" stroke="#7d6845" stroke-width="3" stroke-linejoin="round"/>`;


  const paineis = () => [...document.querySelectorAll('svg[data-painel]')];
  const svgDe = p => document.querySelector(`svg[data-painel="${p}"]`);

  function montarPaineis() {
    paineis().forEach(svg => {
      const p = svg.dataset.painel;
      svg.innerHTML = `<g class="base">${frenteSVG()}</g><g class="pecas"></g><g class="marcas"></g>`;
    });
  }

  // ---------- Peças
  const ancora = it => it.ancora || [0.5, 0.5];
  const arteHTML = it => `<svg viewBox="${it.arte.vb}" aria-hidden="true">${it.arte.svg}</svg>`;
  const caixa = (it, x, y) => { const [ax, ay] = ancora(it); return { x: x - ax * it.tam.w, y: y - ay * it.tam.h, w: it.tam.w, h: it.tam.h }; };

  function grupo(it, x, y, cls) {
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', cls);
    g.dataset.item = it.id;
    g.dataset.camada = it.camada || 0;
    const c = caixa(it, x, y);
    g.innerHTML = `<svg x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" viewBox="${it.arte.vb}" overflow="visible">${it.arte.svg}</svg>`;
    return g;
  }
  function moverGrupo(g, it, x, y) { const c = caixa(it, x, y), s = g.firstElementChild; s.setAttribute('x', c.x); s.setAttribute('y', c.y); }
  function inserir(camada, g) {
    const depois = [...camada.children].find(c => c !== g && +c.dataset.camada > +g.dataset.camada);
    camada.insertBefore(g, depois || null);
  }

  function renderPecas() {
    paineis().forEach(svg => { svg.querySelector('.pecas').innerHTML = ''; });
    Object.entries(st.pos).forEach(([id, p]) => {
      const it = itemPorId[id], svg = svgDe(p.painel);
      if (!it || !svg) return;
      const g = grupo(it, p.x, p.y, 'colocado' + (st.sel === id ? ' pego' : ''));
      inserir(svg.querySelector('.pecas'), g);
    });
  }

  function renderBandeja() {
    const resta = st.ordem.filter(id => !st.pos[id]);
    $('#bandeja').innerHTML = resta.length
      ? resta.map(id => { const it = itemPorId[id]; return `<button class="peca" type="button" data-item="${id}" aria-pressed="${st.sel === id}">${arteHTML(it)}<span>${esc(it.nome)}</span></button>`; }).join('')
      : '<p class="vazio">Todas as peças estão na camisa.</p>';
    const n = Object.keys(st.pos).length, t = D.itens.length;
    $('#contagem').innerHTML = `${n} de ${t} peças na camisa${n === t ? '' : '<span class="longo">. As que ficarem fora valem 0.</span>'}`;
  }

  function dizer(titulo, texto) { $('#msg').innerHTML = `<b>${esc(titulo)}</b>${esc(texto)}`; }
  const instrucao = () => dizer('Vista a camisa', 'Arraste cada peça até o lugar dela. Para tirar, arraste de volta para cá.');

  // ---------- Coordenadas
  // Área da camisa na tela: o desenho é centralizado e encolhido para caber, então
  // usa o retângulo do viewBox (e não o do elemento <svg>, que pode ter sobras).
  function areaNaTela(svg) {
    const vb = svg.viewBox.baseVal, m = svg.getScreenCTM();
    const a = new DOMPoint(vb.x, vb.y).matrixTransform(m), b = new DOMPoint(vb.x + vb.width, vb.y + vb.height).matrixTransform(m);
    return { left: Math.min(a.x, b.x), right: Math.max(a.x, b.x), top: Math.min(a.y, b.y), bottom: Math.max(a.y, b.y) };
  }
  function painelEm(cx, cy) {
    return paineis().find(svg => { const r = areaNaTela(svg); return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom; }) || null;
  }
  function paraSVG(svg, cx, cy) {
    const p = new DOMPoint(cx, cy).matrixTransform(svg.getScreenCTM().inverse());
    const vb = svg.viewBox.baseVal;
    return { x: Math.max(vb.x, Math.min(vb.x + vb.width, p.x)), y: Math.max(vb.y, Math.min(vb.y + vb.height, p.y)) };
  }

  // ---------- Arrastar (mouse e toque) e tocar-tocar
  let drag = null, suprimirClique = false;
  const fantasma = document.createElement('div');
  fantasma.className = 'fantasma';
  fantasma.hidden = true;
  document.body.appendChild(fantasma);

  // No celular as insígnias ficam pequenas (algumas com 6 a 10 pixels de altura), menores
  // que a ponta do dedo. Então o dedo pega a peça mais próxima dentro de uma folga, e não
  // só a que está exatamente embaixo dele. Com o mouse, vale a peça exata.
  const FOLGA_DEDO = 26;
  let ultimoToque = false;
  function pecaPerto(cx, cy, toque, alvo) {
    const exata = alvo?.closest?.('.colocado:not(.previa)') || null;
    if (!toque) return exata;
    let melhor = null;
    document.querySelectorAll('svg .colocado:not(.previa)').forEach(g => {
      const r = g.getBoundingClientRect();
      const d = Math.hypot(Math.max(r.left - cx, 0, cx - r.right), Math.max(r.top - cy, 0, cy - r.bottom));
      if (d > FOLGA_DEDO) return;
      // peças grandes (o lenço) perdem para as pequenas que ficam em cima ou ao lado delas
      const nota = d + 0.15 * Math.sqrt(r.width * r.height);
      if (!melhor || nota < melhor.nota) melhor = { g, nota };
    });
    return melhor ? melhor.g : exata;
  }

  function comecar(e, id, origem, el) {
    if (st.avaliado || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const toque = e.pointerType !== 'mouse';
    drag = { id, origem, el, pid: e.pointerId, x0: e.clientX, y0: e.clientY, ativo: false, toque, previa: null, dx: 0, dy: toque ? -OFFSET_TOQUE : 0 };
    // Peça que já está na camisa: ela anda junto com o dedo a partir de onde está, sem pular.
    const p = origem === 'camisa' && st.pos[id], svg = p && svgDe(p.painel);
    if (svg) {
      const s = new DOMPoint(p.x, p.y).matrixTransform(svg.getScreenCTM());
      drag.dx = s.x - e.clientX; drag.dy = s.y - e.clientY;
    }
  }
  function ativar() {
    drag.ativo = true;
    st.sel = null;
    if (drag.origem === 'camisa') drag.el.style.visibility = 'hidden'; else drag.el.classList.add('pego');
    const it = itemPorId[drag.id];
    const esc0 = svgDe('frente').getScreenCTM().a; // pixels de tela por unidade da camisa
    fantasma.style.width = `${it.tam.w * esc0}px`;
    fantasma.style.height = `${it.tam.h * esc0}px`;
    fantasma.innerHTML = arteHTML(it);
  }
  const pontoDe = (e, d = drag) => ({ x: e.clientX + d.dx, y: e.clientY + d.dy });
  function sobreBandeja(e) {
    const b = $('#jogando').getBoundingClientRect();
    return e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom;
  }
  // Onde a peça vai cair. Peça que já está na camisa só sai dela se for solta na área das
  // peças; solta fora da camisa em outro lugar, ela fica na beirada (não some sem querer).
  function destino(e, d) {
    if (d.origem === 'camisa' && sobreBandeja(e)) return null;
    const pt = pontoDe(e, d);
    const svg = painelEm(pt.x, pt.y) || (d.origem === 'camisa' ? svgDe(st.pos[d.id].painel) : null);
    return svg ? { svg, p: paraSVG(svg, pt.x, pt.y) } : null;
  }
  function mover(e) {
    const it = itemPorId[drag.id], alvo = destino(e, drag);
    if (alvo) {
      const { svg, p } = alvo;
      if (!drag.previa) drag.previa = grupo(it, p.x, p.y, 'colocado previa');
      const camada = svg.querySelector('.pecas');
      if (drag.previa.parentNode !== camada) inserir(camada, drag.previa);
      moverGrupo(drag.previa, it, p.x, p.y);
      fantasma.hidden = true;
    } else {
      if (drag.previa) drag.previa.remove();
      const pt = pontoDe(e), [ax, ay] = ancora(it), w = parseFloat(fantasma.style.width), h = parseFloat(fantasma.style.height);
      fantasma.style.transform = `translate(${pt.x - ax * w}px, ${pt.y - ay * h}px)`;
      fantasma.hidden = false;
    }
    $('#bandeja').classList.toggle('alvo', drag.origem === 'camisa' && !alvo);
  }
  function soltar(e, cancelado) {
    const d = drag; drag = null;
    fantasma.hidden = true;
    $('#bandeja').classList.remove('alvo');
    if (d.previa) d.previa.remove();
    d.el.classList.remove('pego');
    suprimirClique = true;
    setTimeout(() => { suprimirClique = false; }, 0);
    if (cancelado) { renderPecas(); return; }
    const alvo = destino(e, d);
    if (alvo) { st.pos[d.id] = { painel: alvo.svg.dataset.painel, x: Math.round(alvo.p.x), y: Math.round(alvo.p.y) }; st.inicio = st.inicio || Date.now(); }
    else delete st.pos[d.id];
    renderPecas(); renderBandeja();
  }

  window.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.pid) return;
    if (!drag.ativo) {
      const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      // na camisa nada rola, então o arrasto começa logo; na barra, espera para saber o sentido
      if (Math.hypot(dx, dy) < (drag.origem === 'camisa' ? 4 : 8)) return;
      // Na barra de peças, com o dedo: deslizar no sentido da barra rola a barra;
      // puxar para o outro lado (em direção à camisa) pega a peça.
      if (drag.toque && drag.origem === 'bandeja') {
        const eixo = getComputedStyle(drag.el).touchAction;
        if ((eixo === 'pan-x' && Math.abs(dx) > Math.abs(dy)) || (eixo === 'pan-y' && Math.abs(dy) > Math.abs(dx))) { drag = null; return; }
      }
      ativar();
    }
    e.preventDefault();
    mover(e);
  }, { passive: false });
  // Tela travada: o dedo nunca rola nem dá zoom na página. Só rolam a barra de peças
  // e a lista da nota (e, enquanto uma peça é arrastada, nem elas).
  const ROLAVEIS = '#bandeja, #res-corpo, dialog';
  document.addEventListener('touchmove', e => {
    if ((drag && drag.ativo) || e.touches.length > 1 || !e.target.closest?.(ROLAVEIS)) e.preventDefault();
  }, { passive: false });
  ['gesturestart', 'gesturechange'].forEach(t => document.addEventListener(t, e => e.preventDefault()));
  // Se o navegador rolar a página por conta própria (foco num botão, teclado que fecha no
  // iPhone...), ela volta para o lugar na hora. Enquanto alguém digita o nome, deixa quieto.
  const digitando = () => document.activeElement?.matches?.('input, textarea');
  document.addEventListener('scroll', e => {
    const el = e.target === document ? document.scrollingElement : e.target;
    if (!el || digitando() || el.closest?.(ROLAVEIS)) return;
    if (el.scrollTop || el.scrollLeft) { el.scrollTop = 0; el.scrollLeft = 0; }
  }, true);
  const voltarAoTopo = () => { if (!digitando() && (scrollX || scrollY)) scrollTo(0, 0); };
  document.addEventListener('focusout', () => setTimeout(voltarAoTopo, 50));
  window.visualViewport?.addEventListener('resize', voltarAoTopo);
  document.addEventListener('dblclick', e => { if (!e.target.closest('dialog')) e.preventDefault(); });
  document.addEventListener('contextmenu', e => { if (e.target.closest('main')) e.preventDefault(); });

  window.addEventListener('pointerup', e => { if (drag && e.pointerId === drag.pid) { if (drag.ativo) soltar(e, false); else drag = null; } });
  window.addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.pid) { if (drag.ativo) soltar(e, true); else drag = null; } });

  $('#bandeja').addEventListener('pointerdown', e => { const b = e.target.closest('.peca'); if (b) comecar(e, b.dataset.item, 'bandeja', b); });
  $('#tabuleiro').addEventListener('pointerdown', e => {
    ultimoToque = e.pointerType !== 'mouse';
    const g = pecaPerto(e.clientX, e.clientY, ultimoToque, e.target);
    if (g) comecar(e, g.dataset.item, 'camisa', g);
  });

  // tocar numa peça e depois tocar no lugar
  $('#bandeja').addEventListener('click', e => {
    if (suprimirClique || st.avaliado) return;
    const b = e.target.closest('.peca');
    if (b) {
      st.sel = st.sel === b.dataset.item ? null : b.dataset.item;
      renderBandeja(); renderPecas();
      if (st.sel) dizer(itemPorId[st.sel].nome, 'Agora toque no lugar da camisa ou da manga onde ela vai.'); else instrucao();
      return;
    }
    if (st.sel && st.pos[st.sel]) { delete st.pos[st.sel]; st.sel = null; renderPecas(); renderBandeja(); instrucao(); }
  });
  $('#tabuleiro').addEventListener('click', e => {
    if (suprimirClique || st.avaliado) return;
    const svg = painelEm(e.clientX, e.clientY);
    if (st.sel && svg) {
      const p = paraSVG(svg, e.clientX, e.clientY);
      st.pos[st.sel] = { painel: svg.dataset.painel, x: Math.round(p.x), y: Math.round(p.y) };
      st.inicio = st.inicio || Date.now();
      st.sel = null;
      renderPecas(); renderBandeja(); instrucao();
      return;
    }
    const g = pecaPerto(e.clientX, e.clientY, ultimoToque, e.target);
    if (g) {
      st.sel = g.dataset.item;
      renderPecas(); renderBandeja();
      dizer(itemPorId[st.sel].nome, 'Arraste para o lugar certo ou toque onde ela deve ir. Para tirar, toque na área das peças.');
    }
  });

  // ---------- Nota
  const calcular = () => window.NOTA.calcular(D, st.pos);

  const classe = n => n === 100 ? 'ok' : n >= 60 ? 'meio' : 'erro';
  const selo = (x, y, n, cor) => `<circle cx="${x}" cy="${y}" r="7.5" fill="${cor}" stroke="#fff" stroke-width="1.3"/><text x="${x}" y="${y + 3.4}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#fff" font-family="Barlow,Arial,sans-serif">${n}</text>`;

  function desenharGabarito(res) {
    paineis().forEach(svg => { svg.querySelector('.marcas').innerHTML = ''; });
    res.forEach(r => {
      const cor = COR[classe(r.nota)], it = r.it;
      const alvo = caixa(it, it.alvo.x, it.alvo.y);
      if (r.nota === 100) {
        svgDe(it.painel).querySelector('.marcas').insertAdjacentHTML('beforeend', `<g class="gabarito">${selo(alvo.x + alvo.w + 2, alvo.y - 2, r.n, cor)}</g>`);
        return;
      }
      let html = `<g class="gabarito"><svg x="${alvo.x}" y="${alvo.y}" width="${alvo.w}" height="${alvo.h}" viewBox="${it.arte.vb}" overflow="visible" opacity=".35">${it.arte.svg}</svg>
        <rect x="${alvo.x - 3}" y="${alvo.y - 3}" width="${alvo.w + 6}" height="${alvo.h + 6}" rx="5" fill="none" stroke="${cor}" stroke-width="2" stroke-dasharray="5 4"/>`;
      if (r.p && r.p.painel === it.painel && r.nota < 100) {
        html += `<line x1="${r.p.x}" y1="${r.p.y}" x2="${it.alvo.x}" y2="${it.alvo.y}" stroke="${cor}" stroke-width="2.5" stroke-dasharray="4 3"/><circle cx="${r.p.x}" cy="${r.p.y}" r="3.5" fill="${cor}"/><circle cx="${it.alvo.x}" cy="${it.alvo.y}" r="3.5" fill="none" stroke="${cor}" stroke-width="2"/>`;
      }
      html += selo(alvo.x - 3, alvo.y - 3, r.n, cor) + '</g>';
      svgDe(it.painel).querySelector('.marcas').insertAdjacentHTML('beforeend', html);
      if (r.p && (r.p.painel !== it.painel || r.nota < 100)) {
        const c = caixa(it, r.p.x, r.p.y);
        const extra = r.p.painel !== it.painel || r.nota < 60 ? `<rect x="${c.x - 2}" y="${c.y - 2}" width="${c.w + 4}" height="${c.h + 4}" rx="4" fill="none" stroke="${cor}" stroke-width="2"/>` : '';
        svgDe(r.p.painel).querySelector('.marcas').insertAdjacentHTML('beforeend', `<g class="gabarito">${extra}${selo(c.x + c.w + 2, c.y - 2, r.n, cor)}</g>`);
      }
    });
  }

  function mostrarNota(salvar = salvarTreino) {
    const { res, total } = calcular();
    st.avaliado = true; st.sel = null;
    document.body.classList.add('avaliado');
    renderPecas();
    desenharGabarito(res);
    const duracao = st.inicio ? Math.round((Date.now() - st.inicio) / 1000) : 0;
    const novo = melhor === null || total > melhor;
    if (novo) { melhor = total; gravar('insignias.melhor', melhor); }
    $('#nota-num').textContent = total;
    $('#nota-txt').textContent = total >= 95 ? 'Excelente! Pronto para a inspeção.' : total >= 80 ? 'Muito bom!' : total >= 60 ? 'Bom, mas dá para melhorar.' : 'Vamos treinar mais.';
    $('#nota-melhor').textContent = novo ? 'Sua melhor nota neste aparelho!' : `Sua melhor nota neste aparelho: ${melhor}`;
    if (salvar) salvar(duracao);
    $('#lista').innerHTML = res.map(r => `<li><span class="num n-${classe(r.nota)}">${r.n}</span><div><strong>${esc(r.it.nome)}</strong><p>${esc(r.txt)}</p><p class="regra">Onde vai: ${esc(r.it.regra)}</p></div><span class="pts">${r.nota}</span></li>`).join('');
    $('#jogando').hidden = true;
    $('#resultado').hidden = false;
    $('#res-corpo').scrollTop = 0;
  }

  function novaTentativa() {
    st = { pos: {}, avaliado: false, ordem: embaralhar(D.itens.map(i => i.id)), sel: null, inicio: 0 };
    document.body.classList.remove('avaliado');
    paineis().forEach(svg => { svg.querySelector('.marcas').innerHTML = ''; });
    $('#jogando').hidden = false;
    $('#resultado').hidden = true;
    renderPecas(); renderBandeja(); instrucao();
  }

  $('#ver-nota').addEventListener('click', () => mostrarNota());
  $('#nova').addEventListener('click', novaTentativa);
  $('#recomecar').addEventListener('click', novaTentativa);

  // ---------- Servidor (no modo demonstração nada é salvo)
  async function salvarTreino(duracao) {
    const el = $('#nota-salvo');
    if (!servidor) { el.textContent = 'Modo demonstração: este treino não foi salvo.'; return; }
    el.textContent = 'Salvando o treino...';
    try {
      const r = await fetch('api/tentativas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome, pos: st.pos, duracao_s: duracao }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || 'erro');
      const t = j.resumo.tentativas;
      el.textContent = `Treino salvo. ${nome}, você já treinou ${t} ${t === 1 ? 'vez' : 'vezes'}. Melhor nota: ${j.resumo.melhor}. Média: ${j.resumo.media}.`;
    } catch (e) {
      el.textContent = `Não foi possível salvar este treino. ${e.message && e.message !== 'erro' ? e.message : 'Verifique a conexão.'}`;
    }
  }
  fetch('api/saude', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => { servidor = !!(j && j.ok); }).catch(() => { servidor = false; })
    .finally(() => { $('#demo').hidden = servidor; });

  // ---------- Nome do jogador
  const limparNome = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  function mostrarNome() {
    $('#trocar-nome').textContent = nome || 'Seu nome';
    $('#trocar-nome').setAttribute('aria-label', nome ? `Jogador: ${nome}. Trocar nome` : 'Informar nome');
  }
  function pedirNome() {
    $('#nome').value = nome;
    $('#nome-erro').textContent = '';
    $('#dlg-nome').showModal();
    $('#nome').focus();
  }
  $('#form-nome').addEventListener('submit', e => {
    e.preventDefault();
    const v = limparNome($('#nome').value);
    if (v.length < 2) { $('#nome-erro').textContent = 'Escreva seu nome (pelo menos 2 letras).'; return; }
    nome = v; gravar('insignias.nome', nome); mostrarNome();
    $('#dlg-nome').close();
  });
  $('#dlg-nome').addEventListener('cancel', e => { if (!nome) e.preventDefault(); });
  $('#trocar-nome').addEventListener('click', pedirNome);

  // ---------- Início (mantém a montagem se a página for atualizada pelo Claude)
  window.claude?.hot?.snapshot?.(() => ({ pos: st.pos, avaliado: st.avaliado, ordem: st.ordem }));
  function iniciar(dados) {
    dados = dados || {};
    montarPaineis();
    novaTentativa();
    const ids = D.itens.map(i => i.id);
    if (Array.isArray(dados.ordem) && dados.ordem.length === ids.length && dados.ordem.every(id => ids.includes(id))) st.ordem = dados.ordem;
    if (dados.pos && typeof dados.pos === 'object') {
      Object.entries(dados.pos).forEach(([id, p]) => { if (itemPorId[id] && p && svgDe(p.painel)) st.pos[id] = { painel: p.painel, x: +p.x, y: +p.y }; });
    }
    renderPecas(); renderBandeja();
    if (dados.avaliado) mostrarNota(null);
    mostrarNome();
    if (!nome) pedirNome();
  }
  if (window.claude?.hot?.ready) window.claude.hot.ready(iniciar); else iniciar(window.claude?.hot?.data ?? {});
}
