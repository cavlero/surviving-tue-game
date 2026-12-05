#!/usr/bin/env node
/* Everything Is Fine: Surviving TU/e: classroom server. Zero dependencies (Node >= 18).
 *
 * Serves the game, plus a live session that pairs every phone with a projector page at /host.
 *   Phones   POST /api/progress   anonymous progress: flow step, clock time, 5 stats, final outcome and,
 *                                 once the day is done, per principle whether the cue option was picked.
 *            GET  /api/stream     server-sent events: session id + phase + reveal step.
 *   Projector GET /host           login + live overview. Data needs the host cookie.
 *            POST /api/host/login, /api/host/phase, /api/host/step, /api/host/reset; GET /api/host/stream.
 *
 * Phases: "live" (people play) -> "outcomes" (projector shows how the day turned out)
 *         -> "reveal" (the projector steps through the seven principles; phones follow and show the
 *            player's own choice at each step). The host sees cue choices only as class totals.
 * State is in memory only: restarting the server starts a new session. Nothing is written to disk.
 *
 * Env: PORT (8123), HOST (0.0.0.0), HOST_PASSWORD,
 *      PUBLIC_URL (address phones should open, for the join QR; default: detected from the network).
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 8123;
const BIND = process.env.HOST || '0.0.0.0';
const PASSWORD = process.env.HOST_PASSWORD;
const ROOT = __dirname;
const MAX_PLAYERS = 1000;
const STALE_MS = 3 * 60 * 1000; // a phone not heard from for this long counts as "away"

// ---------- static files (whitelist: never serve server code or anything outside the game) ----------
const STATIC = {
  '/': 'index.html', '/index.html': 'index.html', '/styles.css': 'styles.css', '/engine.js': 'engine.js',
  '/app.js': 'app.js', '/data.json': 'data.json', '/manifest.webmanifest': 'manifest.webmanifest',
  '/icon.svg': 'icon.svg', '/sw.js': 'sw.js',
  '/host': 'host.html', '/host/': 'host.html', '/host.css': 'host.css', '/host.js': 'host.js',
  '/vendor/qrcode.min.js': 'vendor/qrcode.min.js'
};
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2'
};
function staticFile(p) {
  if (STATIC[p]) return STATIC[p];
  const m = /^\/fonts\/([A-Za-z0-9-]+\.woff2)$/.exec(p);
  return m ? 'fonts/' + m[1] : null;
}

// ---------- session ----------
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data.json'), 'utf8'));
const FLOW_IDS = new Set(data.flow.map((f) => f.id).concat('selfreport'));
const OUTCOMES = new Set(Object.keys(data.outcomes));
const PRINCIPLES = data.flow.filter((f) => f.type === 'principle').map((f) => f.principle);
const LAST_STEP = 2 + PRINCIPLES.length * 2; // hold, intro, (cue, name) per principle, results (see engine.revealSteps)
let session = newSession();
function newSession() { return { id: crypto.randomBytes(6).toString('hex'), phase: 'live', step: 0, startedAt: Date.now(), players: new Map() }; }

const num = (v, lo, hi) => (typeof v === 'number' && isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null);
function cleanProgress(b) {
  if (!b || typeof b.id !== 'string' || !/^[a-z0-9]{8,32}$/.test(b.id)) return null;
  const st = b.stats || {};
  return {
    id: b.id,
    flowId: FLOW_IDS.has(b.flowId) ? b.flowId : 'opening',
    step: num(b.step, 0, data.flow.length) || 0,
    time: typeof b.time === 'string' && /^\d{2}:\d{2}$/.test(b.time) ? b.time : data.start.time,
    stats: {
      project: num(st.project, 0, 100), battery: num(st.battery, 0, 100), hunger: num(st.hunger, 0, 100),
      stress: num(st.stress, 0, 100), money: num(st.money, 0, 999)
    },
    outcome: OUTCOMES.has(b.outcome) ? b.outcome : null,
    cues: cleanCues(b.cues)
  };
}
// { principle: { f: 1 if the cue option was picked, r: chance a random pick would have been the cue } }
function cleanCues(c) {
  if (!c || typeof c !== 'object') return null;
  const out = {};
  for (const p of PRINCIPLES) {
    const x = c[p];
    if (!x || (x.f !== 0 && x.f !== 1)) return null;
    const r = num(x.r, 0, 1);
    if (r === null) return null;
    out[p] = { f: x.f, r };
  }
  return out;
}
// Class totals per principle. Players are only counted once they have finished the day.
function cueTotals() {
  const t = {};
  PRINCIPLES.forEach((p) => { t[p] = { n: 0, chosen: 0, expected: 0 }; });
  for (const pl of session.players.values()) {
    if (!pl.cues) continue;
    for (const p of PRINCIPLES) { t[p].n++; t[p].chosen += pl.cues[p].f; t[p].expected += pl.cues[p].r; }
  }
  return t;
}

// ---------- server-sent events ----------
const hostClients = new Set();
const playerClients = new Set();
function sse(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no'
  });
  res.write('retry: 2000\n\n');
}
const send = (res, obj) => res.write('data: ' + JSON.stringify(obj) + '\n\n');
function phaseMsg() { return { session: session.id, phase: session.phase, step: session.step }; }
function broadcastPhase() { for (const c of playerClients) send(c, phaseMsg()); pushHost(true); }

function hostSnapshot() {
  const now = Date.now();
  return {
    session: session.id, phase: session.phase, step: session.step, startedAt: session.startedAt, now,
    cues: cueTotals(),
    players: [...session.players.values()].map((p) => ({
      n: p.n, flowId: p.flowId, step: p.step, time: p.time, stats: p.stats, outcome: p.outcome,
      away: now - p.lastSeen > STALE_MS
    }))
  };
}
let hostTimer = null;
function pushHost(now) {
  // Coalesce bursts (30 phones tapping at once) into at most ~4 updates per second.
  if (now) { clearTimeout(hostTimer); hostTimer = null; const s = hostSnapshot(); for (const c of hostClients) send(c, s); return; }
  if (hostTimer) return;
  hostTimer = setTimeout(() => pushHost(true), 250);
}
setInterval(() => {
  for (const c of hostClients) c.write(': ping\n\n');
  for (const c of playerClients) c.write(': ping\n\n');
  if (hostClients.size) pushHost(); // refresh "away" status
}, 20000).unref();

// ---------- host auth ----------
const hostTokens = new Set();
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();
function isHost(req) {
  const m = /(?:^|;\s*)survive_host=([a-f0-9]{64})/.exec(req.headers.cookie || '');
  return !!(m && hostTokens.has(m[1]));
}
let lastFail = 0;

// ---------- http ----------
function readJson(req, limit = 4096) {
  return new Promise((resolve) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (c) => { body += c; if (body.length > limit) { resolve(null); req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(body)); } catch (e) { resolve(null); } });
    req.on('error', () => resolve(null));
  });
}
function json(res, code, obj, headers) {
  res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers));
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    // --- phones ---
    if (p === '/api/session' && req.method === 'GET') return json(res, 200, phaseMsg());
    if (p === '/api/progress' && req.method === 'POST') {
      const b = cleanProgress(await readJson(req));
      if (!b) return json(res, 400, { error: 'bad progress' });
      let pl = session.players.get(b.id);
      if (!pl) {
        if (session.players.size >= MAX_PLAYERS) return json(res, 503, { error: 'session full' });
        pl = { n: session.players.size + 1 };
        session.players.set(b.id, pl);
      }
      if (!b.cues) delete b.cues; // keep earlier cue data if a later report (e.g. after a reload) has none
      Object.assign(pl, b, { lastSeen: Date.now() });
      delete pl.id; // the host never sees device ids
      pushHost();
      return json(res, 200, phaseMsg());
    }
    if (p === '/api/stream' && req.method === 'GET') {
      sse(res); send(res, phaseMsg());
      playerClients.add(res);
      req.on('close', () => playerClients.delete(res));
      return;
    }

    // --- host ---
    if (p === '/api/host/login' && req.method === 'POST') {
      const b = await readJson(req, 512);
      const ok = b && typeof b.password === 'string' && crypto.timingSafeEqual(sha(b.password), sha(PASSWORD));
      if (!ok) {
        const wait = Math.max(0, lastFail + 1000 - Date.now()); lastFail = Date.now() + wait;
        return setTimeout(() => json(res, 401, { error: 'wrong password' }), 400 + wait);
      }
      const t = crypto.randomBytes(32).toString('hex');
      hostTokens.add(t);
      return json(res, 200, { ok: true }, { 'Set-Cookie': `survive_host=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200` });
    }
    if (p.startsWith('/api/host/')) {
      if (!isHost(req)) return json(res, 401, { error: 'login required' });
      if (p === '/api/host/stream' && req.method === 'GET') {
        sse(res); send(res, hostSnapshot());
        hostClients.add(res);
        req.on('close', () => hostClients.delete(res));
        return;
      }
      if (p === '/api/host/info' && req.method === 'GET') return json(res, 200, { joinUrls: joinUrls(req) });
      if (p === '/api/host/phase' && req.method === 'POST') {
        const b = await readJson(req, 256);
        if (!b || !['live', 'outcomes', 'reveal'].includes(b.phase)) return json(res, 400, { error: 'bad phase' });
        session.phase = b.phase; broadcastPhase();
        return json(res, 200, phaseMsg());
      }
      if (p === '/api/host/step' && req.method === 'POST') {
        const b = await readJson(req, 256);
        if (!b || !Number.isInteger(b.step)) return json(res, 400, { error: 'bad step' });
        session.step = Math.max(0, Math.min(LAST_STEP, b.step)); broadcastPhase();
        return json(res, 200, phaseMsg());
      }
      if (p === '/api/host/reset' && req.method === 'POST') {
        session = newSession(); broadcastPhase();
        return json(res, 200, phaseMsg());
      }
      if (p === '/api/host/logout' && req.method === 'POST') {
        const m = /(?:^|;\s*)survive_host=([a-f0-9]{64})/.exec(req.headers.cookie || '');
        if (m) hostTokens.delete(m[1]);
        return json(res, 200, { ok: true }, { 'Set-Cookie': 'survive_host=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
      }
      return json(res, 404, { error: 'not found' });
    }
    if (p.startsWith('/api/')) return json(res, 404, { error: 'not found' });

    // --- static ---
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    const f = staticFile(p);
    if (!f) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    fs.readFile(path.join(ROOT, f), (err, buf) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : buf);
    });
  } catch (err) {
    console.error(err);
    if (!res.headersSent) json(res, 500, { error: 'server error' });
  }
});

// The address phones should open: the Host header the projector used, unless that is localhost,
// in which case every LAN address is offered.
function lanAddresses() {
  // Typical Wi-Fi/LAN ranges first; container bridges (docker0 = 172.17.x) last.
  const rank = (a) => (a.startsWith('192.168.') ? 0 : a.startsWith('10.') ? 1 : a.startsWith('172.17.') ? 3 : 2);
  return Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address).sort((a, b) => rank(a) - rank(b));
}
function joinUrls(req) {
  if (process.env.PUBLIC_URL) return [process.env.PUBLIC_URL.replace(/\/?$/, '/')];
  const host = req.headers.host || '';
  const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  if (host && !/^(localhost|127\.|\[::1\])/.test(host)) return [`${proto}://${host}/`];
  return lanAddresses().map((a) => `http://${a}${PORT === 80 ? '' : ':' + PORT}/`);
}

server.listen(PORT, BIND, () => {
  console.log(`Everything Is Fine: Surviving TU/e on http://localhost:${PORT}/`);
  lanAddresses().forEach((a) => console.log(`  phones:    http://${a}:${PORT}/`));
  console.log(`  projector: http://localhost:${PORT}/host`);
  console.log(`  host password: ${process.env.HOST_PASSWORD ? 'from HOST_PASSWORD' : PASSWORD}`);
});
