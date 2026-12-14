'use strict';
/*
  Servidor do "Monte sua camisa".
  - Serve o jogo (pasta public/).
  - Salva cada treino num banco SQLite local (arquivo em DB_PATH).
  - /admin: painel do diretor, protegido por senha (ADMIN_SENHA).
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
const SENHA = process.env.ADMIN_SENHA || '';
const SEGREDO = process.env.SEGREDO_SESSAO || crypto.randomBytes(32).toString('hex');
const CONFIAR_PROXY = process.env.CONFIAR_PROXY === '1';
const SESSAO_HORAS = 12;

if (SENHA.length < 8 || /^troque-esta-senha$/i.test(SENHA)) {
  console.error('ERRO: defina a variável ADMIN_SENHA com pelo menos 8 caracteres (e troque a senha de exemplo).');
  process.exit(1);
}

// ---------- Regras do jogo: os MESMOS arquivos que o navegador usa
const ctx = vm.createContext({ window: {} });
for (const f of ['dados.js', 'nota.js']) vm.runInContext(fs.readFileSync(path.join(PUBLICO, f), 'utf8'), ctx, { filename: f });
const D = ctx.window.DADOS;
const NOTA = ctx.window.NOTA;
const IDS = new Set(D.itens.map(i => i.id));
const NOME_ITEM = Object.fromEntries(D.itens.map(i => [i.id, i.nome]));
const TAMANHO = { frente: [520, 420] };

// ---------- Banco de dados
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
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

// ---------- Sessão do admin (cookie assinado)
const assinar = v => crypto.createHmac('sha256', SEGREDO).update(v).digest('base64url');
const hash = v => crypto.createHash('sha256').update(String(v)).digest();
function cookieSessao(req) {
  const m = /(?:^|;\s*)adm=([^;]+)/.exec(req.headers.cookie || '');
  return m ? decodeURIComponent(m[1]) : '';
}
function adminOk(req) {
  const [exp, sig] = cookieSessao(req).split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const a = Buffer.from(sig), b = Buffer.from(assinar(exp));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const ehHttps = req => req.socket.encrypted || (CONFIAR_PROXY && req.headers['x-forwarded-proto'] === 'https');
function definirCookie(req, valor, maxAge) {
  return `adm=${encodeURIComponent(valor)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${ehHttps(req) ? '; Secure' : ''}`;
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

  if (rota === '/api/saude' && req.method === 'GET') return enviar(res, 200, { ok: true });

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

  if (rota === '/api/admin/login' && req.method === 'POST') {
    if (!permitir('l:' + ipDe(req), 10, 15 * 60_000)) return erro(res, 429, 'Muitas tentativas. Espere 15 minutos.');
    const corpo = await lerCorpo(req, 4096);
    if (!crypto.timingSafeEqual(hash(corpo.senha || ''), hash(SENHA))) return erro(res, 401, 'Senha incorreta.');
    const exp = String(Date.now() + SESSAO_HORAS * 3600_000);
    return enviar(res, 200, { ok: true }, undefined, { 'Set-Cookie': definirCookie(req, `${exp}.${assinar(exp)}`, SESSAO_HORAS * 3600) });
  }
  if (rota === '/api/admin/logout' && req.method === 'POST') {
    return enviar(res, 200, { ok: true }, undefined, { 'Set-Cookie': definirCookie(req, '', 0) });
  }

  if (rota.startsWith('/api/admin/')) {
    if (!adminOk(req)) return erro(res, 401, 'Faça login.');
    // pedidos que mudam dados precisam vir da própria página
    if (req.method !== 'GET' && req.headers['x-requested-with'] !== 'painel') return erro(res, 403, 'Pedido recusado.');

    if (rota === '/api/admin/resumo' && req.method === 'GET') {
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
      return enviar(res, 200, {
        geral, jogadores,
        pecas: pecas.map(p => ({ id: p.id, nome: p.nome, media: p.n ? Math.round(p.soma / p.n) : null, perfeito_pct: p.n ? Math.round(p.perfeito / p.n * 100) : null, errado_pct: p.n ? Math.round(p.errado / p.n * 100) : null })),
      });
    }

    let m = /^\/api\/admin\/jogador\/(\d+)$/.exec(rota);
    if (m && req.method === 'GET') {
      const j = sql.jogador.get(Number(m[1]));
      if (!j) return erro(res, 404, 'Jogador não encontrado.');
      const tentativas = sql.tentativasDe.all(j.id).map(t => ({
        id: t.id, nota: t.nota, duracao_s: t.duracao_s, criado_em: t.criado_em,
        itens: JSON.parse(t.detalhes).map(d => ({ id: d.id, nome: NOME_ITEM[d.id] || d.id, nota: d.nota })),
      }));
      return enviar(res, 200, { id: j.id, nome: j.nome, criado_em: j.criado_em, tentativas });
    }
    if (m && req.method === 'DELETE') { sql.apagarJogador.run(Number(m[1])); return enviar(res, 200, { ok: true }); }

    m = /^\/api\/admin\/tentativa\/(\d+)$/.exec(rota);
    if (m && req.method === 'DELETE') { sql.apagarTentativa.run(Number(m[1])); return enviar(res, 200, { ok: true }); }

    if (rota === '/api/admin/csv' && req.method === 'GET') {
      const esc = v => { const s = String(v ?? ''); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : (/^[=+\-@]/.test(s) ? `'${s}` : s); };
      const linhas = [['data', 'jogador', 'nota', 'duracao_segundos', ...D.itens.map(i => i.nome)].map(esc).join(';')];
      for (const t of sql.todas.all()) {
        const det = Object.fromEntries(JSON.parse(t.detalhes).map(d => [d.id, d.nota]));
        linhas.push([dataLocal(t.criado_em), t.nome, t.nota, t.duracao_s, ...D.itens.map(i => det[i.id] ?? '')].map(esc).join(';'));
      }
      return enviar(res, 200, '﻿' + linhas.join('\r\n'), 'text/csv; charset=utf-8', { 'Content-Disposition': 'attachment; filename="treinos-camisa.csv"' });
    }
  }
  return erro(res, 404, 'Rota não encontrada.');
}

// ---------- Arquivos do site
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json' };
function arquivo(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  if (rel === '/admin' || rel === '/admin/') rel = '/admin.html';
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
    if (req.method !== 'GET' && req.method !== 'HEAD') return erro(res, 405, 'Método não permitido.');
    return arquivo(req, res, url);
  } catch (e) {
    if (!res.headersSent) erro(res, e.status || 500, e.status ? e.message : 'Erro interno.');
    if (!e.status) console.error(e);
  }
});
servidor.listen(PORTA, () => console.log(`Monte sua camisa rodando na porta ${PORTA}. Banco: ${DB_PATH}`));
const fechar = () => { servidor.close(() => { db.close(); process.exit(0); }); setTimeout(() => process.exit(0), 3000).unref(); };
process.on('SIGTERM', fechar);
process.on('SIGINT', fechar);
