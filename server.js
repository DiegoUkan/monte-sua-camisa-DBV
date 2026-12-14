'use strict';
/*
  Servidor do "Monte sua camisa".
  - Serve o jogo (pasta public/).
  - Salva cada treino num banco SQLite local (arquivo em DB_PATH).
  - Painel do diretor num link secreto: /admin/<chave>/. A chave é sorteada no primeiro
    início, fica salva em link-admin.txt (na pasta do banco) e aparece no log ao iniciar.
    Quem tem o link entra sem senha; sem ele, o painel nem parece existir.
  Sem dependências externas: usa só o Node (22.13 ou mais novo).
*/
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { DatabaseSync } = require('node:sqlite');

const PORTA = Number(process.env.PORT) || 3000;
const PUBLICO = path.join(__dirname, 'public');
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'dados', 'treinos.db');
const ADMIN = path.join(__dirname, 'admin');
const CONFIAR_PROXY = process.env.CONFIAR_PROXY === '1';

// ---------- Regras do jogo: os MESMOS arquivos que o navegador usa
const ctx = vm.createContext({ window: {} });
for (const f of ['versao.js', 'dados.js', 'nota.js']) vm.runInContext(fs.readFileSync(path.join(PUBLICO, f), 'utf8'), ctx, { filename: f });
const D = ctx.window.DADOS;
const NOTA = ctx.window.NOTA;
const VERSAO = ctx.window.VERSAO || '?';
const IDS = new Set(D.itens.map(i => i.id));
const NOME_ITEM = Object.fromEntries(D.itens.map(i => [i.id, i.nome]));
const TAMANHO = { frente: [520, 420] };

// ---------- Banco de dados
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);

// ---------- Link secreto do painel do diretor
// 32 bytes aleatórios = 43 letras e números: impossível de adivinhar.
// Para trocar o link (se ele vazar): apague link-admin.txt e reinicie o app.
const ARQ_LINK = path.join(path.dirname(DB_PATH), 'link-admin.txt');
function lerOuCriarChave() {
  try {
    const c = fs.readFileSync(ARQ_LINK, 'utf8').trim();
    if (/^[A-Za-z0-9_-]{32,}$/.test(c)) return c;
    console.warn(`AVISO: ${ARQ_LINK} não tem uma chave válida (mínimo 32 letras, números, - ou _). Criando outra.`);
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const c = crypto.randomBytes(32).toString('base64url');
  fs.writeFileSync(ARQ_LINK, c + '\n', { mode: 0o600 });
  return c;
}
const CHAVE = lerOuCriarChave();
const hash = v => crypto.createHash('sha256').update(String(v)).digest();
const HASH_CHAVE = hash(CHAVE);
const chaveOk = c => crypto.timingSafeEqual(hash(c), HASH_CHAVE);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS jogadores (
    id INTEGER PRIMARY KEY,
    nome TEXT NOT NULL,
    chave TEXT NOT NULL UNIQUE,
    criado_em TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS tentativas (
    id INTEGER PRIMARY KEY,
    jogador_id INTEGER NOT NULL REFERENCES jogadores(id) ON DELETE CASCADE,
    nota INTEGER NOT NULL,
    duracao_s INTEGER NOT NULL DEFAULT 0,
    detalhes TEXT NOT NULL,
    criado_em TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_tentativas_jogador ON tentativas(jogador_id, criado_em);
`);
const sql = {
  jogadorPorChave: db.prepare('SELECT id, nome FROM jogadores WHERE chave = ?'),
  novoJogador: db.prepare('INSERT INTO jogadores (nome, chave, criado_em) VALUES (?, ?, ?)'),
  novaTentativa: db.prepare('INSERT INTO tentativas (jogador_id, nota, duracao_s, detalhes, criado_em) VALUES (?, ?, ?, ?, ?)'),
  resumoJogador: db.prepare('SELECT COUNT(*) AS tentativas, MAX(nota) AS melhor, ROUND(AVG(nota), 1) AS media FROM tentativas WHERE jogador_id = ?'),
  ranking: db.prepare(`
    SELECT j.id, j.nome, COUNT(t.id) AS tentativas, MAX(t.nota) AS melhor, ROUND(AVG(t.nota), 1) AS media,
           COALESCE(SUM(t.duracao_s), 0) AS tempo_total_s, MIN(t.criado_em) AS primeira, MAX(t.criado_em) AS ultima,
           (SELECT t2.nota FROM tentativas t2 WHERE t2.jogador_id = j.id ORDER BY t2.criado_em DESC, t2.id DESC LIMIT 1) AS ultima_nota
    FROM jogadores j LEFT JOIN tentativas t ON t.jogador_id = j.id
    GROUP BY j.id ORDER BY media DESC, melhor DESC, j.nome`),
  todas: db.prepare('SELECT t.id, t.jogador_id, j.nome, t.nota, t.duracao_s, t.detalhes, t.criado_em FROM tentativas t JOIN jogadores j ON j.id = t.jogador_id ORDER BY t.criado_em'),
  jogador: db.prepare('SELECT id, nome, criado_em FROM jogadores WHERE id = ?'),
  tentativasDe: db.prepare('SELECT id, nota, duracao_s, detalhes, criado_em FROM tentativas WHERE jogador_id = ? ORDER BY criado_em DESC, id DESC'),
  apagarTentativa: db.prepare('DELETE FROM tentativas WHERE id = ?'),
  apagarJogador: db.prepare('DELETE FROM jogadores WHERE id = ?'),
};

// ---------- Utilidades
const limparNome = v => String(v || '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
const chaveNome = n => n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const agora = () => new Date().toISOString();
const FUSO = process.env.TZ || 'America/Sao_Paulo';
const dataLocal = iso => new Date(iso).toLocaleString('pt-BR', { timeZone: FUSO, dateStyle: 'short', timeStyle: 'short' });

function ipDe(req) {
  if (CONFIAR_PROXY) { const f = req.headers['x-forwarded-for']; if (f) return String(f).split(',')[0].trim(); }
  return req.socket.remoteAddress || '?';
}
const limites = new Map();
function permitir(chave, max, janelaMs) {
  const t = Date.now(), r = limites.get(chave);
  if (!r || r.fim < t) { limites.set(chave, { n: 1, fim: t + janelaMs }); return true; }
  r.n++;
  return r.n <= max;
}
setInterval(() => { const t = Date.now(); for (const [k, v] of limites) if (v.fim < t) limites.delete(k); }, 60_000).unref();

const CABECALHOS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};
function enviar(res, status, corpo, tipo = 'application/json; charset=utf-8', extra = {}) {
  const dados = typeof corpo === 'string' || Buffer.isBuffer(corpo) ? corpo : JSON.stringify(corpo);
  res.writeHead(status, { ...CABECALHOS, 'Content-Type': tipo, 'Cache-Control': 'no-store', ...extra });
  res.end(dados);
}
const erro = (res, status, msg) => enviar(res, status, { erro: msg });

function lerCorpo(req, max = 32 * 1024) {
  return new Promise((ok, falha) => {
    let tam = 0; const partes = [];
    req.on('data', c => { tam += c.length; if (tam > max) { falha(Object.assign(new Error('Envio grande demais.'), { status: 413 })); req.destroy(); } else partes.push(c); });
    req.on('end', () => { try { ok(partes.length ? JSON.parse(Buffer.concat(partes).toString('utf8')) : {}); } catch { falha(Object.assign(new Error('JSON inválido.'), { status: 400 })); } });
    req.on('error', falha);
  });
}

// ---------- Validação do envio do jogador
function validarPos(pos) {
  if (!pos || typeof pos !== 'object' || Array.isArray(pos)) return null;
  const limpo = {};
  for (const [id, p] of Object.entries(pos)) {
    if (!IDS.has(id) || !p || !TAMANHO[p.painel]) return null;
    const x = Number(p.x), y = Number(p.y), [w, h] = TAMANHO[p.painel];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    limpo[id] = { painel: p.painel, x: Math.max(0, Math.min(w, Math.round(x))), y: Math.max(0, Math.min(h, Math.round(y))) };
  }
  return limpo;
}

// ---------- Rotas da API
async function api(req, res, url) {
  const rota = url.pathname;

  if (rota === '/api/saude' && req.method === 'GET') return enviar(res, 200, { ok: true, versao: VERSAO });

  if (rota === '/api/tentativas' && req.method === 'POST') {
    if (!permitir('t:' + ipDe(req), 30, 60_000)) return erro(res, 429, 'Muitos envios seguidos. Espere um minuto.');
    const corpo = await lerCorpo(req);
    const nome = limparNome(corpo.nome);
    if (nome.length < 2) return erro(res, 400, 'Informe o nome (pelo menos 2 letras).');
    const pos = validarPos(corpo.pos);
    if (!pos) return erro(res, 400, 'Posições inválidas.');
    const duracao = Math.max(0, Math.min(6 * 3600, Math.round(Number(corpo.duracao_s) || 0)));
    const { res: itens, total } = NOTA.calcular(D, pos);
    const detalhes = itens.map(r => ({ id: r.id, nota: r.nota, ...(r.p || {}) }));
    const chave = chaveNome(nome);
    let j = sql.jogadorPorChave.get(chave);
    if (!j) { const r = sql.novoJogador.run(nome, chave, agora()); j = { id: Number(r.lastInsertRowid), nome }; }
    sql.novaTentativa.run(j.id, total, duracao, JSON.stringify(detalhes), agora());
    const resumo = sql.resumoJogador.get(j.id);
    return enviar(res, 201, { nota: total, resumo: { tentativas: resumo.tentativas, melhor: resumo.melhor, media: resumo.media } });
  }

  return erro(res, 404, 'Rota não encontrada.');
}

// ---------- Painel do diretor: /admin/<chave>/...
// Cabeçalhos extras: o link nunca vai para outro site (Referer), nem para buscadores.
const PRIVADO = { 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow, noarchive' };
const enviarAdm = (res, status, corpo, tipo, extra = {}) => enviar(res, status, corpo, tipo, { ...PRIVADO, ...extra });
const naoEncontrada = res => enviar(res, 404, 'Página não encontrada.', 'text/plain; charset=utf-8');

async function admin(req, res, chave, resto) {
  if (!chaveOk(chave)) return naoEncontrada(res);
  if (!resto) return enviarAdm(res, 308, '', 'text/plain; charset=utf-8', { Location: `/admin/${CHAVE}/` });
  if (req.method === 'GET' || req.method === 'HEAD') {
    if (resto === '/') {
      res.writeHead(200, { ...CABECALHOS, ...PRIVADO, 'Content-Type': TIPOS['.html'], 'Cache-Control': 'no-store' });
      return res.end(req.method === 'HEAD' ? undefined : PAGINA_ADMIN);
    }
    const arq = { '/admin.js': 'admin.js' }[resto];
    if (arq) {
      res.writeHead(200, { ...CABECALHOS, ...PRIVADO, 'Content-Type': TIPOS[path.extname(arq)], 'Cache-Control': 'no-store' });
      return req.method === 'HEAD' ? res.end() : fs.createReadStream(path.join(ADMIN, arq)).on('error', () => res.destroy()).pipe(res);
    }
  }
  if (!resto.startsWith('/api/')) return naoEncontrada(res);
  const rota = resto.slice(4);
  // pedidos que mudam dados precisam vir da própria página
  if (req.method !== 'GET' && req.headers['x-requested-with'] !== 'painel') return enviarAdm(res, 403, { erro: 'Pedido recusado.' });

  if (rota === '/resumo' && req.method === 'GET') {
    const jogadores = sql.ranking.all().map(r => ({ ...r }));
    const todas = sql.todas.all();
    const semana = Date.now() - 7 * 86400_000;
    const pecas = D.itens.map(it => ({ id: it.id, nome: it.nome, n: 0, soma: 0, perfeito: 0, errado: 0 }));
    const porId = Object.fromEntries(pecas.map(p => [p.id, p]));
    for (const t of todas) {
      for (const d of JSON.parse(t.detalhes)) {
        const p = porId[d.id]; if (!p) continue;
        p.n++; p.soma += d.nota; if (d.nota === 100) p.perfeito++; if (d.nota === 0) p.errado++;
      }
    }
    const geral = {
      jogadores: jogadores.filter(j => j.tentativas > 0).length,
      tentativas: todas.length,
      media: todas.length ? Math.round(todas.reduce((s, t) => s + t.nota, 0) / todas.length * 10) / 10 : null,
      semana: todas.filter(t => Date.parse(t.criado_em) >= semana).length,
    };
    return enviarAdm(res, 200, {
      geral, jogadores,
      pecas: pecas.map(p => ({ id: p.id, nome: p.nome, media: p.n ? Math.round(p.soma / p.n) : null, perfeito_pct: p.n ? Math.round(p.perfeito / p.n * 100) : null, errado_pct: p.n ? Math.round(p.errado / p.n * 100) : null })),
    });
  }

  let m = /^\/jogador\/(\d+)$/.exec(rota);
  if (m && req.method === 'GET') {
    const j = sql.jogador.get(Number(m[1]));
    if (!j) return enviarAdm(res, 404, { erro: 'Jogador não encontrado.' });
    const tentativas = sql.tentativasDe.all(j.id).map(t => ({
      id: t.id, nota: t.nota, duracao_s: t.duracao_s, criado_em: t.criado_em,
      itens: JSON.parse(t.detalhes).map(d => ({ id: d.id, nome: NOME_ITEM[d.id] || d.id, nota: d.nota })),
    }));
    return enviarAdm(res, 200, { id: j.id, nome: j.nome, criado_em: j.criado_em, tentativas });
  }
  if (m && req.method === 'DELETE') { sql.apagarJogador.run(Number(m[1])); return enviarAdm(res, 200, { ok: true }); }

  m = /^\/tentativa\/(\d+)$/.exec(rota);
  if (m && req.method === 'DELETE') { sql.apagarTentativa.run(Number(m[1])); return enviarAdm(res, 200, { ok: true }); }

  if (rota === '/planilha.csv' && req.method === 'GET') {
    const esc = v => { const s = String(v ?? ''); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : (/^[=+\-@]/.test(s) ? `'${s}` : s); };
    const linhas = [['data', 'jogador', 'nota', 'duracao_segundos', ...D.itens.map(i => i.nome)].map(esc).join(';')];
    for (const t of sql.todas.all()) {
      const det = Object.fromEntries(JSON.parse(t.detalhes).map(d => [d.id, d.nota]));
      linhas.push([dataLocal(t.criado_em), t.nome, t.nota, t.duracao_s, ...D.itens.map(i => det[i.id] ?? '')].map(esc).join(';'));
    }
    return enviarAdm(res, 200, '﻿' + linhas.join('\r\n'), 'text/csv; charset=utf-8', { 'Content-Disposition': 'attachment; filename="treinos-camisa.csv"' });
  }

  return enviarAdm(res, 404, { erro: 'Rota não encontrada.' });
}

// ---------- Arquivos do site
// As páginas citam cada script com a impressão digital do conteúdo (jogo.js?v=1a2b3c4d5e).
// Assim o celular sempre baixa o código novo depois de uma atualização, mesmo que um proxy
// (o Cloudflare do túnel, por exemplo) mande o navegador guardar os .js por horas.
const digital = arq => crypto.createHash('sha256').update(fs.readFileSync(arq)).digest('hex').slice(0, 10);
function comDigitais(pasta, html) {
  return fs.readFileSync(path.join(pasta, html), 'utf8').replace(/(<script src=")([\w.-]+\.js)(")/g, (m, a, nome, b) => {
    const arq = path.join(pasta, nome);
    return fs.existsSync(arq) ? `${a}${nome}?v=${digital(arq)}${b}` : m;
  });
}
// a versão já vai escrita na página: aparece mesmo que o navegador ainda tenha um jogo.js antigo
const PAGINA_JOGO = comDigitais(PUBLICO, 'index.html')
  .replaceAll('<span class="versao-num"></span>', `<span class="versao-num">${VERSAO.replace(/[<>&"]/g, '')}</span>`)
  .replaceAll('<span class="versao-curta"></span>', `<span class="versao-curta">${VERSAO.split(' ')[0].replace(/[<>&"]/g, '')}</span>`);
const PAGINA_ADMIN = comDigitais(ADMIN, 'index.html');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json' };
function arquivo(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || rel === '' || rel === '/index.html') {
    res.writeHead(200, { ...CABECALHOS, 'Content-Type': TIPOS['.html'], 'Cache-Control': 'no-cache' });
    return res.end(req.method === 'HEAD' ? undefined : PAGINA_JOGO);
  }
  const alvo = path.normalize(path.join(PUBLICO, rel));
  if (!alvo.startsWith(PUBLICO + path.sep)) return erro(res, 403, 'Proibido.');
  fs.stat(alvo, (e, st) => {
    if (e || !st.isFile()) return enviar(res, 404, 'Página não encontrada.', 'text/plain; charset=utf-8');
    res.writeHead(200, { ...CABECALHOS, 'Content-Type': TIPOS[path.extname(alvo)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(alvo).pipe(res);
  });
}

const servidor = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    const adm = /^\/admin\/([^/]+)(\/.*)?$/.exec(url.pathname);
    if (adm) return await admin(req, res, adm[1], adm[2] || '');
    if (req.method !== 'GET' && req.method !== 'HEAD') return erro(res, 405, 'Método não permitido.');
    return arquivo(req, res, url);
  } catch (e) {
    if (!res.headersSent) erro(res, e.status || 500, e.status ? e.message : 'Erro interno.');
    if (!e.status) console.error(e);
  }
});
servidor.listen(PORTA, () => {
  console.log(`Monte sua camisa ${VERSAO} rodando na porta ${PORTA}. Banco: ${DB_PATH}`);
  console.log(`Painel do diretor (link secreto, não compartilhe): /admin/${CHAVE}/`);
  console.log(`  No navegador: http://IP-DO-SERVIDOR:PORTA/admin/${CHAVE}/   (o link também fica em ${ARQ_LINK})`);
});
const fechar = () => { servidor.close(() => { db.close(); process.exit(0); }); setTimeout(() => process.exit(0), 3000).unref(); };
process.on('SIGTERM', fechar);
process.on('SIGINT', fechar);
