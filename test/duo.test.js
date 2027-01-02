// DUO(운전자 + 네비게이터). 물리와 경기 규칙은 TRIO와 같은 코드를 쓰므로, 여기서는 모드가 다른 부분만 본다.
import { describe, it as test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { boot, clients, until, sleep, nearFinish } from './client.js';
import { Game } from '../shared/sim.js';
import { MAPS, getTrack } from '../shared/maps/index.js';
import { openDb } from '../server/sqlite.js';

const gather = async (cs, opt) => { cs[0].send({ t: 'create', gameMode: 'DUO', ...opt }); await until(() => cs[0].room, '방'); for (const c of cs.slice(1)) { c.send({ t: 'join', code: cs[0].room.code }); await until(() => c.room, '입장'); } };
const seat = async cs => { for (const t of [0, 1]) cs.filter(c => c.me().team === t).forEach((c, i) => c.send({ t: 'role', role: ['nav', 'drive'][i] })); await until(() => cs[0].room.state === 'READY', '역할'); cs.forEach(c => c.send({ t: 'ready', v: true })); await until(() => cs[0].room.canStart, '준비'); };
const start = async cs => { cs[0].send({ t: 'start' }); await until(() => cs[0].room.state === 'PLAYING', '출발', 8000); };
const HIDDEN = ['x', 'y', 'z', 'h', 'path', 'prog', 'wrong', 'surface', 'off', 'solved', 'hit', 'm', 'gates', 'gate', 'offL', 'offR', 'grade'];

describe('DUO', { concurrency: true }, () => {
test('협동: 역할, 정원, 권한, 정보 분리, 지름길, 기록 구분', async t => {
  const app = await boot(); t.after(() => app.close()); const cs = await clients(app, 3), [a, b, c] = cs;
  await gather([a, b], { mode: 'coop', mapId: 'wasteland' }); assert.deepEqual([a.room.gameMode, a.room.type, a.room.size], ['DUO', 'COOP', 2]);
  assert.match(await c.err({ t: 'join', code: a.room.code }), /가득/); assert.match(await a.err({ t: 'role', role: 'steer' }), /없는 역할/);
  // 같은 역할을 동시에 누르면 한 명만 앉는다
  a.send({ t: 'role', role: 'drive' }); b.send({ t: 'role', role: 'drive' }); await until(() => [a, b].some(x => x.log.some(m => m.t === 'error' && /다른 팀원/.test(m.msg)))); assert.equal(a.room.members.filter(m => m.roles.includes('drive')).length, 1);
  for (const x of [a, b]) if (x.me().roles.length) x.send({ t: 'role', role: 'drive' }); await until(() => a.room.members.every(m => !m.roles.length)); await seat([a, b]); await start([a, b]);
  assert.match(await a.err({ t: 'role', role: 'drive' }), /바꿀 수 없어요/); assert.match(await a.err({ t: 'cover', role: 'drive' }), /맡을 수 없어요/);
  const m = app.rooms.of(a.user.id).match, g = m.teams[0].game; await until(() => a.s && b.s);
  // 네비게이터는 차를 몰 수 없고, 운전자는 네비게이터 기능을 쓸 수 없다
  g.boosts = 1; const rej = app.metrics().rejectedInputs; for (const x of [{ t: 'steer', v: 1 }, { t: 'pedal', thr: 1, brk: 0 }, { t: 'drift', on: true }, { t: 'boost' }]) a.send(x); for (const x of [{ t: 'act', v: 1 }, { t: 'reset' }, { t: 'open' }]) b.send(x); await sleep(120);
  assert.deepEqual({ ...g.input }, { steer: 0, thr: 0, brk: 0, drift: false }); assert.deepEqual([g.boosts, g.stats.reset], [1, 0]); assert.equal(app.metrics().rejectedInputs - rej, 7);
  for (const x of [{ t: 'steer', v: 0.5 }, { t: 'pedal', thr: 1, brk: 0 }, { t: 'drift', on: true }, { t: 'boost' }]) b.send(x); await sleep(120); assert.deepEqual([g.input.steer, g.input.thr, g.input.drift, g.stats.boost], [0.5, 1, true, 1]);
  // 운전자에게는 위치, 경로, 장애물이 전혀 가지 않는다
  const sent = b.log.filter(x => x.t === 's'); assert.ok(sent.length > 5 && sent.every(x => HIDDEN.every(k => !(k in x)))); for (const k of ['kmh', 'gear', 'thr', 'brkp', 'gauge', 'boosts', 'time', 'cp', 'ratio', 'rough']) assert.ok(k in b.s, k);
  assert.ok(['x', 'solved', 'gates', 'thr'].every(k => k in a.s)); assert.ok(!b.log.some(x => x.t === 'start' && x.ghost));
  // 지름길은 앞에 왔을 때 네비게이터가 연다
  a.send({ t: 'open' }); await sleep(60); assert.deepEqual(g.gates, [false, false]);
  const P = g.track.paths[1], s = P.from - 120, p = g.track.at(0, s); Object.assign(g, { x: p.x, y: p.y, z: p.z, h: p.h, path: 0, s, d: 0, v: 0, prog: s, spot: p, lastRoadY: p.y }); g.solved.fill(true);
  await until(() => a.s.gate?.i === 0, '지름길 안내'); a.send({ t: 'open' }); await until(() => a.s.gates[0], '개방');
  nearFinish(g); b.send({ t: 'steer', v: 0 }); b.send({ t: 'drift', on: false }); const r = await a.wait('result'); assert.equal(r.gameMode, 'DUO'); assert.ok(r.teams[0].finished && r.me.personalBest);
  const h = (await b.api('/api/history')).matches[0]; assert.deepEqual([h.gameMode, h.role, h.players.length], ['DUO', 'drive', 2]);
  const duo = await b.api('/api/stats?gameMode=DUO'), trio = await b.api('/api/stats'); assert.deepEqual([duo.total.finishes, duo.total.drive, duo.maps.length], [1, 1, 1]); assert.deepEqual([trio.total.finishes, trio.maps.length], [0, 0]);
  await b.api('/api/register', { login: 'duodriver', password: 'longenough', nickname: '듀오' });
  assert.equal((await b.api('/api/ranking?map=wasteland&gameMode=DUO')).rows[0].nickname, '듀오'); assert.equal((await b.api('/api/ranking?map=wasteland')).rows.length, 0); assert.equal((await b.api('/api/ranking?gameMode=QUAD')).status, 400);
  assert.equal((await b.api('/api/ranking?kind=points&gameMode=DUO')).rows.length, 1); assert.equal((await b.api('/api/ranking?kind=points')).rows.length, 0);
});
test('2대2 자동 매칭: 대기열 분리, 편성, 순위 점수, 음성은 같은 팀만', async t => {
  const app = await boot(); t.after(() => app.close()); const cs = await clients(app, 6), duo = cs.slice(0, 4);
  cs.slice(4).forEach(c => c.send({ t: 'queue', mode: 'versus' })); duo.forEach((c, i) => c.send({ t: 'queue', mode: 'versus', gameMode: 'DUO', pref: i < 2 ? 'nav' : 'drive' }));
  await until(() => duo.every(x => x.room?.state === 'READY'), '매칭'); assert.ok(cs.slice(4).every(c => !c.room)); assert.deepEqual([duo[0].room.gameMode, duo[0].room.type, duo[0].room.size, duo[0].room.origin], ['DUO', 'VERSUS', 4, 'ranked']);
  for (const k of [0, 1]) assert.deepEqual(duo[0].room.members.filter(m => m.team === k).flatMap(m => m.roles).sort(), ['drive', 'nav']);
  const who = (k, r) => duo.find(c => c.me().team === k && c.me().roles[0] === r), [n0, d0, n1, d1] = [who(0, 'nav'), who(0, 'drive'), who(1, 'nav'), who(1, 'drive')];
  duo.forEach(c => c.send({ t: 'voice', on: true })); await until(() => n0.room.members.every(m => m.voice)); n0.send({ t: 'rtc', to: d0.user.id, data: { sdp: 'x'.repeat(4000) } }); n0.send({ t: 'rtc', to: n1.user.id, data: { sdp: 'y' } }); n0.send({ t: 'rtc', to: d1.user.id, data: { sdp: 'y' } });
  assert.equal((await d0.wait('rtc')).from, n0.user.id); d0.send({ t: 'voice', on: false }); await until(() => !n0.room.members.find(m => m.id === d0.user.id).voice); n0.send({ t: 'rtc', to: d0.user.id, data: { sdp: 'z' } }); await sleep(100); assert.equal(d0.log.filter(m => m.t === 'rtc').length, 1); assert.ok(![n1, d1].some(c => c.log.some(m => m.t === 'rtc')));
  duo.forEach(c => c.send({ t: 'ready', v: true })); await until(() => n0.room.state === 'PLAYING', '출발', 8000); const m = app.rooms.of(n0.user.id).match; await until(() => n0.s?.rival && d0.s?.rival); assert.ok('x' in n0.s.rival && !('x' in d0.s.rival) && d0.s.rank);
  nearFinish(m.teams[1].game, { back: 20 }); d1.send({ t: 'pedal', thr: 1, brk: 0 }); await until(() => m.teams[1].game.phase === 'finished'); nearFinish(m.teams[0].game, { time: 130 }); d0.send({ t: 'pedal', thr: 1, brk: 0 });
  const r = await n0.wait('result'); assert.deepEqual(r.teams.map(x => x.outcome), ['loss', 'win']); assert.equal(r.me.ratingDelta, -16); assert.equal((await n0.api('/api/stats')).total.rating, 1000); assert.equal((await n0.api('/api/stats?gameMode=DUO')).total.rating, 984);
});
test('재접속하면 모드와 역할이 그대로 돌아오고, 오래 비면 팀원이 이어받는다', async t => {
  const app = await boot(); t.after(() => app.close()); const [a, b] = await clients(app, 2); await gather([a, b], { mode: 'coop', mapId: 'kaist' }); await seat([a, b]); await start([a, b]); const m = app.rooms.of(a.user.id).match, g = m.teams[0].game;
  b.send({ t: 'pedal', thr: 1, brk: 0 }); b.send({ t: 'steer', v: 1 }); await until(() => g.input.thr === 1); b.close(); await until(() => g.input.thr === 0 && g.input.steer === 0, '손을 뗀다'); await until(() => !a.room.members[1].online);
  b.log = []; await b.connect(); const r = await b.wait('resume'); assert.deepEqual([r.gameMode, r.roles], ['DUO', ['drive']]); assert.ok(!('ghost' in r) || r.ghost === null); b.send({ t: 'pedal', thr: 1, brk: 0 }); await until(() => g.input.thr === 1);
  b.close(); await until(() => !a.room.members[1].online); m.teams[0].players[1].offT = 30; await until(() => !a.room.members[1].roles.length); a.send({ t: 'cover', role: 'drive' }); await until(() => a.me().roles.length === 2); a.send({ t: 'pedal', thr: 1, brk: 0 }); await until(() => g.input.thr === 1); assert.ok(m.teams[0].covered);
});
test('방장이 로비에서 모드를 바꾸면 없는 역할은 비워지고 정원을 지킨다', async t => {
  const app = await boot(); t.after(() => app.close()); const [a, b, c] = await clients(app, 3); await gather([a, b], { mode: 'coop' }); a.send({ t: 'role', role: 'nav' }); b.send({ t: 'role', role: 'drive' }); await until(() => a.room.state === 'READY');
  a.send({ t: 'config', gameMode: 'TRIO' }); await until(() => a.room.gameMode === 'TRIO' && a.room.size === 3); assert.deepEqual([a.me().roles, b.me().roles], [['nav'], []]); c.send({ t: 'join', code: a.room.code }); await until(() => c.room); assert.match(await a.err({ t: 'config', gameMode: 'DUO' }), /인원이 많아서/);
  a.send({ t: 'config', mode: 'versus', gameMode: 'DUO' }); await until(() => a.room.size === 4); assert.deepEqual(a.room.members.map(m => m.team), [0, 0, 1]);
});
test('닫힌 지름길은 모든 맵에서 차를 막고, 열면 지나간다. TRIO의 지름길은 그대로 열려 있다', () => {
  for (const { mapId } of MAPS) { const T = getTrack(mapId); for (const P of T.paths.slice(1)) {
    const at = T.gateAt(P.index), run = opts => {
      const g = new Game(T, Math.random, opts), s = at - 10, p = T.at(P.index, Math.max(4, s)); g.phase = 'race'; g.solved.fill(true); g.hit.fill(true); Object.assign(g, { x: p.x, y: p.y, z: p.z, h: p.h, path: P.index, s: Math.max(4, s), d: 0, v: 0, spot: p, lastRoadY: p.y, entered: true });
      return [g, () => { let far = 0; for (let i = 0; i < 600; i++) { g.input.thr = 1; const e = Math.atan2(Math.sin(g.spot.h - g.h), Math.cos(g.spot.h - g.h)); g.input.steer = Math.max(-1, Math.min(1, -e * 3 + g.d * -0.15)); g.step(1 / 60); if (g.path === P.index) far = Math.max(far, g.s); } return far; }];
    };
    const [, shut] = run({ gates: true }), far = shut(); assert.ok(far <= at + 1, `${mapId} ${P.name}: 닫힘 ${far} > ${at}`);
    const [g, pass] = run({ gates: true }); g.gates.fill(true); assert.ok(pass() > at + 10, `${mapId} ${P.name}: 열림`); const [free, go] = run(); assert.equal(free.gates, null); assert.ok(go() > at + 10, `${mapId} ${P.name}: TRIO`);
  } }
});
test('예전 SQLite 기록은 TRIO로 보존된다', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'duo-')), file = path.join(dir, 'old.db');
  try {
    const db = openDb(file), u = db.createGuest('예전', 1), room = db.saveRoom({ code: 'AAAA', mode: 'coop', gameMode: 'TRIO', origin: 'custom', visibility: 'private', mapId: 'kaist', timeLimit: 300, hostId: u.id, state: 'X' }); const id = db.startMatch({ roomId: room, mode: 'coop', origin: 'custom', mapId: 'kaist', mapVersion: '1', timeLimit: 300 }); db.close();
    // 모드 구분이 없던 시절의 표로 되돌린다
    const raw = new DatabaseSync(file); raw.exec(`DROP TABLE map_records; DROP TABLE user_statistics; DROP INDEX IF EXISTS records_mode_board; ALTER TABLE rooms DROP COLUMN game_mode; ALTER TABLE matches DROP COLUMN game_mode;
      CREATE TABLE map_records (user_id INTEGER NOT NULL REFERENCES users(id), map_id TEXT NOT NULL, map_rev INTEGER NOT NULL, best_time REAL NOT NULL, match_id INTEGER NOT NULL REFERENCES matches(id), team INTEGER NOT NULL, role TEXT NOT NULL, achieved_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, map_id, map_rev));
      CREATE TABLE user_statistics (user_id INTEGER PRIMARY KEY REFERENCES users(id), matches INTEGER NOT NULL DEFAULT 0, finishes INTEGER NOT NULL DEFAULT 0, versus INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0, draws INTEGER NOT NULL DEFAULT 0, ranked INTEGER NOT NULL DEFAULT 0, rating INTEGER NOT NULL DEFAULT 1000, points INTEGER NOT NULL DEFAULT 0, nav INTEGER NOT NULL DEFAULT 0, steer INTEGER NOT NULL DEFAULT 0, pedal INTEGER NOT NULL DEFAULT 0);
      INSERT INTO map_records VALUES (${u.id},'kaist',1,123.4,${id},0,'nav',5); INSERT INTO user_statistics (user_id,matches,points) VALUES (${u.id},7,70);`); raw.close();
    for (let i = 0; i < 2; i++) { const d = openDb(file), rec = d.raw.prepare('SELECT * FROM map_records').all(), st = d.raw.prepare('SELECT * FROM user_statistics').all(); assert.deepEqual([rec.length, rec[0].game_mode, rec[0].best_time], [1, 'TRIO', 123.4]); assert.deepEqual([st.length, st[0].game_mode, st[0].matches, st[0].points], [1, 'TRIO', 7, 70]); assert.equal(d.raw.prepare('SELECT game_mode FROM matches').get().game_mode, 'TRIO'); d.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
});

test('지름길 안에서는 그 지름길만 열린다', () => {
  for (const { mapId } of MAPS) { const t = getTrack(mapId); t.paths.slice(1).forEach((P, i) => {
    const g = new Game(t, () => 0.5, { gates: true }); g.phase = 'race'; g.path = P.index; assert.equal(g.gateAhead()?.i, i, `${mapId} ${P.name}`);
    g.openGate(); assert.ok(g.gates.every((v, k) => v === (k === i))); assert.equal(g.gateAhead(), null);
  }); }
});
