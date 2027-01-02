import WebSocket from 'ws';
import { startServer } from '../server/app.js';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';

export const boot = async () => {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return startServer({ port: 0, databaseUrl: '', dbFile: ':memory:', quiet: true });
  const pool = new Pool({ connectionString: url }), schema = `test_${randomUUID().replaceAll('-', '')}`;
  await pool.query(`CREATE SCHEMA ${schema}`);
  try {
    const app = await startServer({ port: 0, databaseUrl: url, schema, quiet: true }), close = app.close;
    app.close = async () => { await close(); await pool.query(`DROP SCHEMA ${schema} CASCADE`); await pool.end(); };
    return app;
  } catch(e) { await pool.query(`DROP SCHEMA ${schema} CASCADE`); await pool.end(); throw e; }
};
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const until = async (fn, what = '조건', ms = 6000) => { const t = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t > ms) throw new Error(`시간 초과: ${what}`); await sleep(15); } };
export class Client {
  constructor(app) { this.base = `http://localhost:${app.port}`; this.app = app; this.log = []; this.cookie = ''; }
  async api(path, body, headers = {}) {
    const r = await fetch(this.base + path, { method: body ? 'POST' : 'GET', headers: { cookie: this.cookie, ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body && JSON.stringify(body) });
    const c = r.headers.get('set-cookie'); if (c) this.cookie = c.split(';')[0]; return { status: r.status, ...(await r.json()) };
  }
  async connect() {
    if (!this.cookie) this.user = (await this.api('/api/me')).user;
    this.ws = new WebSocket(this.base.replace('http', 'ws'), { headers: { cookie: this.cookie } });
    this.ws.on('message', d => { const m = JSON.parse(d); this.log.push(m); if (m.t === 'room') this.room = m.room; if (m.t === 'left') this.room = null; if (m.t === 's') { this.s = m; } if (m.t === 'load' && !this.lazy) this.send({ t: 'loaded', version: m.version }); });
    await new Promise((ok, no) => { this.ws.once('open', ok); this.ws.once('error', no); }); await this.wait('hello'); return this;
  }
  send(m) { this.ws.send(JSON.stringify(m)); }
  wait(t, f = () => true) { return until(() => this.log.find(m => m.t === t && f(m)), t, 15000); }
  async err(m) { const n = this.log.length; this.send(m); return (await until(() => this.log.slice(n).find(x => x.t === 'error'), `error ${m.t}`)).msg; }
  me() { return this.room.members.find(m => m.id === this.user.id); }
  close() { this.ws.terminate(); }
}
export const clients = (app, n) => Promise.all(Array.from({ length: n }, () => new Client(app).connect()));
/** 결승선 직전으로 옮긴다. 이후 주행과 판정은 서버가 평소대로 한다 */
export function nearFinish(game, { v = 15, time = 120, back = 25 } = {}) {
  const t = game.track, s = t.finish - back, p = t.at(0, s);
  Object.assign(game, { x: p.x, y: p.y, z: p.z, h: p.h, path: 0, s, d: 0, v, prog: s, spot: p, lastRoadY: p.y, gear: 2, time, cp: t.checkpoints.length, air: false }); game.solved.fill(true); game.stats.dist = 2000; game.hit.fill(true);
}
