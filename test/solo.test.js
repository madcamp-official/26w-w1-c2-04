import { POOL } from '../shared/missions.js';
// SOLO(혼자서 모든 조작)와 새 미션, 점프 판정
import { describe, it as test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { boot, clients, until, nearFinish } from './client.js';
import { Game } from '../shared/sim.js';
import { MAPS, getTrack } from '../shared/maps/index.js';
import { race, solveOne } from './bot.js';
import { openDb } from '../server/sqlite.js';

const DT = 1 / 60;
/** 그 미션이 떠 있는 상태를 만든다 */
const facing = type => {
  for (const { mapId } of MAPS) { const t = getTrack(mapId); if (!POOL[mapId].some(p => p.type === type)) continue; const i = 0;
    const g = new Game(t, Math.random, { missions: [type, ...POOL[mapId].map(p => p.type).filter(k => k !== type)] }), b = t.blockers[i], p = t.at(0, b.s - 20); g.cd = 0; g.step(DT); Object.assign(g, { x: p.x, y: p.y, z: p.z, h: p.h, path: 0, s: b.s - 20, d: 0, v: 0, prog: b.s - 20, spot: p }); g.solved = t.blockers.map((_, j) => j < i); g.step(DT); assert.equal(g.mission?.type, type); return g; }
  throw new Error(type);
};
const run = (g, sec) => { for (let i = 0; i < sec * 60; i++) g.step(DT); };

describe('SOLO', { concurrency: true }, () => {
  test('혼자 만들자마자 출발하고, 모든 조작을 맡고, 솔로 기록이 따로 남는다', async () => {
    const app = await boot();
    try {
      const [a] = await clients(app, 1); await a.api('/api/register', { login: 'solodriver', password: 'longenough', nickname: '솔로' }); // 순위표에는 회원만 오른다
      a.send({ t: 'create', gameMode: 'SOLO', mapId: 'jungle', start: true });
      await until(() => a.room?.state === 'PLAYING', '출발', 9000); assert.deepEqual([a.room.size, a.room.visibility, a.me().roles], [1, 'private', ['solo']]);
      const g = app.rooms.of(a.user.id).match.teams[0].game;
      a.send({ t: 'steer', v: 0.5 }); a.send({ t: 'pedal', thr: 1, brk: 0 }); a.send({ t: 'drift', on: true }); await until(() => g.input.steer === 0.5 && g.input.thr === 1 && g.input.drift);
      await until(() => a.s?.x !== undefined); for (const k of ['x', 'z', 'h', 'kmh', 'thr', 'boost', 'prog']) assert.ok(k in a.s, k);
      a.send({ t: 'steer', v: 0 }); a.send({ t: 'drift', on: false }); nearFinish(g);
      const r = await a.wait('result'); assert.deepEqual([r.gameMode, r.official, r.me.personalBest], ['SOLO', true, true]);
      assert.equal((await a.api('/api/stats?gameMode=SOLO')).total.solo, 1); assert.equal((await a.api('/api/stats')).total.matches, 0);
      assert.equal((await a.api('/api/ranking?map=jungle&gameMode=SOLO')).rows.length, 1); assert.equal((await a.api('/api/ranking?map=jungle')).rows.length, 0);
      a.log = []; a.send({ t: 'again', ready: true }); await a.wait('load'); await until(() => a.room.state === 'COUNTDOWN' || a.room.state === 'PLAYING', '다시 출발', 8000);
    } finally { await app.close(); }
  });
  test('솔로 대전과 솔로 자동 매칭은 없다', async () => {
    const app = await boot();
    try { const [a, b] = await clients(app, 2); await a.err({ t: 'create', gameMode: 'SOLO', mode: 'versus' }); await a.err({ t: 'queue', mode: 'coop', gameMode: 'SOLO' }); assert.ok(!a.room);
      a.send({ t: 'create', gameMode: 'SOLO' }); await until(() => a.room); assert.match(await b.err({ t: 'join', code: a.room.code }), /가득/);
    } finally { await app.close(); }
  });
  test('솔로가 없던 SQLite를 열면 기록을 지키면서 넓힌다', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'solo-')), f = path.join(dir, 'g.db');
    try {
      let db = openDb(f); const u = (await db.createGuest('옛사람', 0)).id; const id = await db.startMatch({ roomId: null, mode: 'coop', gameMode: 'DUO', origin: 'custom', mapId: 'kaist', mapVersion: 'x', timeLimit: 300 }); await db.close();
      const raw = new DatabaseSync(f); raw.exec('PRAGMA foreign_keys=OFF'); raw.exec('ALTER TABLE user_statistics DROP COLUMN solo');
      const sql = raw.prepare("SELECT sql FROM sqlite_master WHERE name='matches'").get().sql.replace("'SOLO',", '').replace(/^CREATE TABLE\s+"?\w+"?/, 'CREATE TABLE m2'); raw.exec(`${sql}; INSERT INTO m2 SELECT * FROM matches; DROP TABLE matches; ALTER TABLE m2 RENAME TO matches`); raw.close();
      db = openDb(f); await db.startMatch({ roomId: null, mode: 'coop', gameMode: 'SOLO', origin: 'custom', mapId: 'kaist', mapVersion: 'x', timeLimit: 300 }); await db.close();
      const c = new DatabaseSync(f); assert.deepEqual(c.prepare('SELECT game_mode g FROM matches ORDER BY id').all().map(x => x.g), ['DUO', 'SOLO']); assert.equal(c.prepare('SELECT solo FROM user_statistics WHERE user_id = ?').get(u).solo, 0); assert.equal(c.prepare('PRAGMA foreign_key_check').all().length, 0); assert.ok(id); c.close();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('새 미션', () => {
  for (const type of ['quiz', 'wires', 'whack', 'tune', 'balance']) test(`${type}: 풀면 열리고, 답은 화면에 보내지 않는다`, () => {
    const g = facing(type), o = g.view(['nav']).m; assert.ok(!('answer' in o) && !('target' in o) && !('seq' in o)); assert.ok(!('m' in g.view(['steer'])) && !('m' in g.view(['pedal'])));
    for (let i = 0; i < 400 && g.mission; i++) { solveOne(g); run(g, 0.1); } assert.ok(!g.mission, '풀림');
  });
  test('틀리면 잠깐 잠기고 다시 시작한다', () => {
    const q = facing('quiz'); q.missionInput((q.mission.answer + 1) % 4); assert.ok(q.mission.lock > 0 && q.stats.miss === 1);
    const w = facing('wires'); w.missionInput(w.mission.seq[0]); assert.equal(w.mission.n, 1); run(w, 0.3); w.missionInput(w.mission.seq[0]); assert.equal(w.mission.n, 0);
    const b = facing('balance'); let fell = 0; for (let i = 0; i < 20 && !fell; i++) { run(b, 1); if (!b.mission) break; fell = b.stats.miss; } assert.ok(fell > 0 && b.mission, '가만두면 넘어진다');
  });
  test('맵마다 미션 구성이 다르고 겉모습이 겹치지 않는다', () => {
    const sets = MAPS.map(m => m.blockers.map(b => b.type).sort().join()); assert.equal(new Set(sets).size, MAPS.length);
    const skins = MAPS.flatMap(m => m.blockers.map(b => b.skin)); assert.equal(new Set(skins).size, skins.length, skins.join());
  });
});

describe('점프', () => {
  for (const { mapId } of MAPS) test(`${mapId}: 점프대가 아닌 곳에서는 차가 뜨지 않는다`, () => {
    const t = getTrack(mapId), lips = t.paths.map(P => P.samples.flatMap((p, i) => (p.lip ? [i * P.ds] : [])));
    for (const use of [[], t.paths.slice(1).map(p => p.id)]) { const g = new Game(t); g.cd = 0; let was = false; race(g, { top: 60, lat: 9, interval: 0.3, use, each: q => { if (q.air && !was) assert.ok(lips[q.path].some(s => Math.abs(s - q.s) < 9), `${q.path}:${q.s}`); was = q.air; } }); assert.equal(g.phase, 'finished'); }
  });
});
