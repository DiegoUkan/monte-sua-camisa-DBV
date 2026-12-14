/*
  Cálculo da nota. O mesmo arquivo roda no navegador (para mostrar a nota na hora)
  e no servidor (que recalcula a nota a partir das posições antes de salvar,
  para ninguém conseguir enviar uma nota inventada).
*/
(function (raiz) {
  const nomePainel = { frente: 'frente da camisa' };
  const dentro = (r, p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  function noPoligono(pts, p) {
    const v = pts.split(' ').map(s => s.split(',').map(Number));
    let d = false;
    for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
      const [xi, yi] = v[i], [xj, yj] = v[j];
      if ((yi > p.y) !== (yj > p.y) && p.x < (xj - xi) * (p.y - yi) / (yj - yi) + xi) d = !d;
    }
    return d;
  }
  const naArea = (a, p) => a.pontos ? noPoligono(a.pontos, p) : dentro(a, p);
  const zonaDe = (D, p) => D.zonas.find(z => z.painel === p.painel && (z.pontos ? noPoligono(z.pontos, p) : dentro(z, p))) || null;

  function direcao(it, dx, dy) {
    const v = Math.abs(dy) > it.tol.ry ? `${Math.abs(dy) > it.tol.ry * 2.5 ? 'muito' : 'um pouco'} ${dy > 0 ? 'baixo' : 'alto'}` : '';
    const h = Math.abs(dx) > it.tol.rx ? `${Math.abs(dx) > it.tol.rx * 2.5 ? 'bem' : 'um pouco'} ${dx > 0 ? 'à direita' : 'à esquerda'} (na tela)` : '';
    if (!v && !h) return 'Ficou só um pouquinho fora.';
    return `Ficou ${[v, h].filter(Boolean).join(' e ')}.`;
  }

  // pos = { idDaPeca: { painel, x, y } }
  function calcular(D, pos) {
    const res = D.itens.map((it, i) => {
      const p = pos[it.id], r = { it, id: it.id, n: i + 1, p: p || null, nota: 0, txt: '' };
      if (!p) { r.txt = 'Não foi colocada na camisa.'; return r; }
      if (p.painel === it.painel && naArea(it.area, p)) {
        const dx = p.x - it.alvo.x, dy = p.y - it.alvo.y, e = Math.hypot(dx / it.tol.rx, dy / it.tol.ry);
        const piso = it.piso ?? 70, queda = it.queda ?? 8;
        r.certo = true;
        r.nota = e <= 1 ? 100 : Math.max(piso, Math.round(100 - (e - 1) * queda));
        r.txt = e <= 1 ? 'Perfeito!' : `Lugar certo. ${direcao(it, dx, dy)}`;
        return r;
      }
      const z = zonaDe(D, p);
      r.txt = `Lugar errado: ficou ${z ? z.nome : "fora da camisa"}.`;
      return r;
    });
    // Ordem trocada: perdem pontos só as peças que não estão no ponto certo
    // (a que está perfeita não é culpada pela troca).
    res.forEach(r => { r.base = r.nota; });
    (D.ordem || []).forEach(o => {
      const a = res.find(r => r.id === o.acima), b = res.find(r => r.id === o.abaixo);
      if (a && b && a.certo && b.certo && a.p.y >= b.p.y) {
        [a, b].filter(r => r.base < 100).forEach(r => { r.nota = Math.min(r.nota, o.teto); r.txt = `Ordem trocada. ${o.texto}`; });
      }
    });
    return { res, total: Math.round(res.reduce((s, r) => s + r.nota, 0) / res.length) };
  }

  raiz.NOTA = { calcular, zonaDe, nomePainel };
})(typeof window !== 'undefined' ? window : globalThis);
