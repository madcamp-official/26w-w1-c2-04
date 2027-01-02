import { createVoiceServer } from './voice.js';
// HTTP + WebSocket 서버 조립. 테스트에서도 같은 함수를 쓴다.
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { readFile, readdir, stat as fileStat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { openDb } from './db.js';
import { createAuth, UserError } from './auth.js';
import { RoomManager } from './rooms.js';
import { Matchmaker } from './matchmaking.js';
import { createApi, sameOrigin } from './api.js';
import { GAME_MODES, modeOf, queueOf } from '../shared/modes.js';

// 음성 채팅이 서로의 주소를 찾을 때 쓰는 STUN 서버. 마이크를 켠 사람만 접속한다. ICE_SERVERS='[]'로 끌 수 있다
const ICE = (() => { try { return JSON.parse(process.env.ICE_SERVERS ?? '') } catch { return [{ urls: 'stun:stun.l.google.com:19302' }]; } })();

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain', '.mp3': 'audio/mpeg' };
const MOUNTS = { '/shared/': 'shared', '/vendor/three/': 'node_modules/three/build', '/': 'public' };
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain' };
const MOUNTS = { '/shared/': 'shared', '/vendor/three/': 'node_modules/three/build', '/vendor/jsm/': 'node_modules/three/examples/jsm', '/': 'public' };
// 화면 파일의 버전. 파일이 하나라도 바뀌면 달라진다.
// Cloudflare 같은 프록시가 no-cache를 긴 캐시로 바꿔도, 새 HTML이 예전 JS와 섞이지 않게 주소를 /v-<버전>/으로 나눈다
let build = { at: -Infinity, id: null };
function buildId() {
  if (performance.now() - build.at < 1000) return build.id;
  const id = (async () => {
    const list = (await Promise.all(['public', 'shared'].map(async d => (await readdir(path.join(ROOT, d), { recursive: true, withFileTypes: true })).filter(f => f.isFile()).map(f => path.join(f.parentPath, f.name))))).flat();
    list.push(path.join(ROOT, 'package-lock.json'));
    const rows = await Promise.all(list.sort().map(async f => { const s = await fileStat(f); return `${path.relative(ROOT, f)} ${s.size} ${Math.round(s.mtimeMs)}`; }));
    return createHash('sha256').update(rows.join('\n')).digest('hex').slice(0, 12);
  })();
  build = { at: performance.now(), id }; id.catch(() => { build.at = -Infinity; }); return id;
}
const versioned = (html, v) => html.replace(/(href|src)="(?![a-z]+:|[/#])/g, `$1="/v-${v}/`)
  .replace(/<script type="importmap">.*?<\/script>/s, `<script type="importmap">${JSON.stringify({ imports: { three: `/v-${v}/vendor/three/three.module.js`, '/vendor/': `/v-${v}/vendor/`, '/shared/': `/v-${v}/shared/` } })}</script>`);
// 다른 기기가 접속할 수 없는 가상 어댑터(WSL, VirtualBox, VPN)는 빼고, 핫스팟 주소를 맨 앞에 둔다
const HOTSPOT = '192.168.137.1', VIRTUAL_MAC = /^(00:15:5d|0a:00:27|08:00:27|00:ff|00:50:56|00:0c:29)/i;
const DT = 1 / 60, INPUT = new Set(['steer', 'pedal', 'drift', 'boost', 'act', 'reset', 'open', 'item']);

export async function startServer({ port = 3000, host, dbFile, databaseUrl = process.env.DATABASE_URL, schema, quiet = false } = {}) {
  const db = await openDb({dbFile,databaseUrl,schema}), auth = createAuth(db), socks = new Map(), profiles = new Map();
  const cacheProfile = u => { if(u) profiles.set(u.id,{id:u.id,nickname:u.nickname,avatar:u.avatar,guest:!!u.guest}); };
  const name = id => profiles.get(id) ?? {id,nickname:'?',avatar:0,guest:true};
  const stat = { loopMs: 0, loopMax: 0, late: 0, ticks: 0, sent: 0, bytes: 0, rtt: [], rejected: 0, started: Date.now() };
  let voice;
  const hub = {
    name, online: id => socks.has(id),
    send(id, msg, lossy = false) { if(['room','left','replaced'].includes(msg.t)) voice?.reconcile(); const ws = socks.get(id); if (!ws || ws.readyState !== 1 || (lossy && ws.bufferedAmount > 2e5)) return; const s = JSON.stringify(msg); stat.sent++; stat.bytes += s.length; ws.send(s); },
  };
  const rooms = new RoomManager(db, hub), queue = new Matchmaker(rooms, hub);
  const realPort = () => server.address()?.port ?? port;
  const lan = () => host === '127.0.0.1' ? [] : Object.values(os.networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.') && !VIRTUAL_MAC.test(a.mac)).sort((a, b) => (b.address === HOTSPOT) - (a.address === HOTSPOT)).map(a => `http://${a.address}:${realPort()}`);
  const metrics = () => { const r = [...stat.rtt].sort((a, b) => a - b), t = process.memoryUsage(); return { uptime: Math.round((Date.now() - stat.started) / 1000), connections: socks.size, rooms: rooms.rooms.size, playing: [...rooms.rooms.values()].filter(x => x.match && !x.match.over).length, loopAvgMs: +stat.loopMs.toFixed(2), loopMaxMs: +stat.loopMax.toFixed(2), lateTicks: stat.late, ticks: stat.ticks, messagesSent: stat.sent, bytesSent: stat.bytes, rejectedInputs: stat.rejected, rttMedian: r.length ? r[r.length >> 1] : null, rttP95: r.length ? r[Math.floor(r.length * 0.95)] : null, heapMb: Math.round(t.heapUsed / 1e6) }; };
  const api = createApi({ db, auth, rooms, queue, metrics, lan, onProfile: u => { cacheProfile(u); const r = rooms.of(u.id); if (r) rooms.broadcast(r); } });
  // 같은 기기의 터널(cloudflared)을 거쳐 온 요청만 실제 접속자 주소 헤더를 믿는다
  const ipOf = req => { const ip = req.socket.remoteAddress ?? '', via = req.headers['cf-connecting-ip']; return via && /^(127\.|::1$|::ffff:127\.)/.test(ip) ? String(via).slice(0, 45) : ip; };

  const server = http.createServer(async (req, res) => {
    res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'same-origin'); res.setHeader('x-frame-options', 'DENY');
    try {
      const url = new URL(req.url, 'http://x'); if (url.pathname.startsWith('/api/')) return await api(req, res, url, ipOf(req));
      let p = decodeURIComponent(url.pathname); if (p === '/') p = '/index.html';
      const tag = /^\/v-([0-9a-f]{12})(\/.+)$/.exec(p); if (tag) p = tag[2];
      if (p === '/index.html') { const html = versioned(await readFile(path.join(ROOT, 'public/index.html'), 'utf8'), await buildId()); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); return res.end(html); }
      const mount = Object.keys(MOUNTS).find(m => p.startsWith(m)), base = path.join(ROOT, MOUNTS[mount]), file = path.join(base, p.slice(mount.length));
      if (!file.startsWith(base + path.sep)) throw new Error('outside');
      const body = await readFile(file);
      if (path.extname(file) === '.mp3') res.setHeader('content-length', body.length);
      res.writeHead(200, { 'content-type': (MIME[path.extname(file)] ?? 'application/octet-stream') + '; charset=utf-8', 'cache-control': 'no-cache' }); res.end(body);
    } catch { if (!res.headersSent) res.writeHead(404); res.end('not found'); }
  });

  voice = createVoiceServer({server, authenticate: req=>auth.user(req), rooms, online: id=>socks.has(id), profile:name});
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
      const st = await fileStat(file); if (!st.isFile()) throw new Error('not a file');
      const etag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`, cache = tag ? (tag[1] === await buildId() ? 'public, max-age=31536000, immutable' : 'no-store') : p.startsWith('/fonts/') ? 'public, max-age=2592000' : 'no-cache';
      res.setHeader('etag', etag); res.setHeader('cache-control', cache);
      if (String(req.headers['if-none-match'] ?? '').replace(/^W\//, '') === etag) { res.writeHead(304); return res.end(); }
      const body = await readFile(file); res.writeHead(200, { 'content-type': (MIME[path.extname(file)] ?? 'application/octet-stream') + '; charset=utf-8' }); res.end(body);
    } catch { if (!res.headersSent) res.writeHead(404, { 'cache-control': 'no-store' }); res.end('not found'); }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 12288 });
  server.on('upgrade', async (req, sock, head) => {
    if(new URL(req.url,'http://local').pathname==='/voice') return;
    try {
    sock.on('error', () => {}); const user = sameOrigin(req) ? await auth.user(req) : null;
    if (!user) return sock.end('HTTP/1.1 401 Unauthorized\r\n\r\n');
    cacheProfile(user);
    wss.handleUpgrade(req, sock, head, ws => connect(ws, user.id));
    } catch(error) { console.error('[upgrade]',error.message); sock.destroy(); }
  });
  let controls = Promise.resolve();
  function connect(ws, id) {
    const old = socks.get(id); if (old) { old.replaced = true; if (old.readyState === 1) old.send(JSON.stringify({ t: 'replaced' })); old.close(4001); }
    socks.set(id, ws); ws.alive = true; let budget = 120, at = Date.now();
    ws.on('error', () => {}); ws.on('pong', () => { ws.alive = true; });
    ws.on('message', raw => {
      const now = Date.now(); budget = Math.min(120, budget + (now - at) * 0.1); at = now; if (--budget < 0) { stat.rejected++; return; }
      let m; try { m = JSON.parse(raw); } catch { return; } if (!m || typeof m !== 'object' || ws.replaced) return;
      if (raw.length > 1024 && m.t !== 'rtc') { stat.rejected++; return; } // 긴 메시지는 음성 연결 정보뿐이다
      const execute = async () => { if(ws.replaced || socks.get(id)!==ws || ws.readyState!==1) return; try { await handle(id, ws, m); } catch(e) { if(e instanceof UserError) hub.send(id,{t:'error',msg:e.message}); else { console.error('[ws]',m.t,e); hub.send(id,{t:'error',msg:'Database operation failed'}); } } };
      if(INPUT.has(m.t) || m.t==='ping') void execute(); else controls=controls.then(execute);
    });
    ws.on('close', () => { if (ws.replaced || socks.get(id) !== ws) return; socks.delete(id); queue.cancel(id); rooms.offline(id); });
    hub.send(id, { t: 'hello', user: name(id), now: Date.now(), ice: ICE, inRoom: !!rooms.of(id) }); rooms.resume(id);
  }
  async function handle(id, ws, m) {
    if (INPUT.has(m.t)) { if (!rooms.input(id, m)) stat.rejected++; return; }
    if (m.t === 'ping') { if (Number.isFinite(m.rtt) && m.rtt >= 0 && m.rtt < 1e4) { stat.rtt.push(Math.round(m.rtt)); if (stat.rtt.length > 500) stat.rtt.shift(); } return hub.send(id, { t: 'pong', c: Number(m.c) || 0 }); }
    if (m.t === 'create') { if (rooms.of(id)) throw new UserError('이미 방에 있어요.'); queue.cancel(id); const r = await rooms.create(m, id); const solo = r.mode === 'practice' || r.gameMode === 'SOLO'; rooms.add(r, id, { roles: solo ? [...modeOf(r.gameMode).roles] : [] }); rooms.sync(r); if (solo && m.start === true) rooms.load(r); return; }
    if (m.t === 'join') { queue.cancel(id); return void rooms.join(id, m.code); }
    if (m.t === 'leave') return rooms.leave(id);
    if (m.t === 'queue') {
      if (m.mode !== 'coop' && m.mode !== 'versus') throw new UserError('없는 대기열이에요.');
      const room = rooms.of(id), gameMode = room?.gameMode ?? m.gameMode ?? 'TRIO'; if (!Object.hasOwn(GAME_MODES, gameMode) || gameMode === 'SOLO') throw new UserError('자동 매칭이 없는 게임 모드예요.');
      if (!room) { if (!(await queue.enqueue(queueOf(gameMode, m.mode), [{ userId: id, pref: m.pref }]))) throw new UserError('이미 찾고 있어요.'); return; }
      // 모두 준비된 협동 방은 팀째로 대전 대기열에 들어간다
      if (m.mode !== 'versus' || room.mode !== 'coop' || room.hostId !== id || !rooms.canStart(room)) throw new UserError('모두 준비한 협동 방의 방장만 팀 대전을 찾을 수 있어요.');
      const team = [...room.members.values()].map(x => ({ userId: x.userId, pref: x.roles[0] })); for (const p of team) rooms.leave(p.userId); return await queue.enqueue(queueOf(gameMode, 'versus'), team);
    }
    if (m.t === 'unqueue') return queue.cancel(id);
    await rooms.act(id, m);
  }

  let last = performance.now(), acc = 0, n = 0;
  const loop = setInterval(() => {
    const t0 = performance.now(), d = (t0 - last) / 1000; last = t0; if (d > 0.1) stat.late++;
    acc = Math.min(acc + d, 0.25); const steps = Math.floor(acc / DT); if (!steps) return; acc -= steps * DT;
    rooms.tick(DT, steps, ++n % 2 === 0, Math.round(t0)); queue.tick(steps * DT);
    const ms = performance.now() - t0; stat.ticks++; stat.loopMs += (ms - stat.loopMs) * 0.02; stat.loopMax = Math.max(stat.loopMax * 0.9995, ms);
  }, 8);
  const beat = setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 15000);
  const prune = setInterval(() => Promise.resolve(db.prune()).catch(e=>console.error('[prune]',e.message)), 3600e3);

  await new Promise((ok, no) => { server.once('error', no); server.listen({ port, host }, ok); });
  if (!quiet) { console.log(`\n  Who's Driving?\n  이 PC:        http://localhost:${realPort()}`); lan().forEach(u => console.log(`  같은 네트워크: ${u}`)); console.log(''); }
  return { port: realPort(), db, rooms, queue, metrics, close: () => new Promise(ok => { clearInterval(loop); clearInterval(beat); clearInterval(prune); voice.close(); for (const ws of wss.clients) ws.terminate(); server.close(() => { setTimeout(async () => { try { await controls; await queue.pending; await Promise.all([...rooms.rooms.values()].map(r=>r.resultTask).filter(Boolean)); try { await rooms.persistence.flush(); } catch(e) { console.error('[shutdown persistence]',e.message); } await db.close(); } finally { ok(); } }, 30); }); server.closeAllConnections(); }) };
}
