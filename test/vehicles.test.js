// 차량 선택: 능력치, 권한, 저장
import { describe, it as test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { boot, clients, until, nearFinish } from './client.js';
import { VEHICLES, bars, tune } from '../shared/vehicles.js';
import { MAPS, getTrack } from '../shared/maps/index.js';
import { Game } from '../shared/sim.js';
import { openDb } from '../server/sqlite.js';
import { race } from './bot.js';

const IDS = Object.keys(VEHICLES);
describe('차량', { concurrency: true }, () => {
  test('배수는 모두 ±8% 안이고, 맵의 물리값을 바꾸지 않고, 장점과 단점이 막대에 드러난다', () => {
    assert.deepEqual(IDS, ['sedan', 'rally', 'jeep', 'buggy']);
    for (const { mapId, vehicleType } of MAPS) {
      assert.ok(VEHICLES[vehicleType]); const t = getTrack(mapId), before = JSON.stringify(t.physics);
      for (const id of IDS) { const p = tune(t.physics, id); for (const k of Object.keys(p)) assert.ok(Math.abs(p[k] / (t.physics[k] ?? 1) - 1) <= 0.0801, `${id} ${k}`); const g = new Game(t, Math.random, { vehicle: id }); assert.equal(g.vehicle, id); }
      assert.equal(JSON.stringify(t.physics), before); assert.equal(new Game(t).vehicle, vehicleType);
    }
    const b = Object.fromEntries(IDS.map(i => [i, bars(i)])); assert.ok(b.rally.조향 > b.sedan.조향 && b.rally.속도 < b.sedan.속도); assert.ok(b.jeep.튼튼함 > b.sedan.튼튼함 && b.jeep.가속 < b.sedan.가속); assert.ok(b.buggy.가속 > b.sedan.가속 && b.buggy.튼튼함 < b.sedan.튼튼함);
    const hurt = id => { const g = new Game(getTrack('kaist'), Math.random, { vehicle: id }); g.hurt(50); return g.damage; }; assert.ok(hurt('jeep') < hurt('sedan') && hurt('sedan') < hurt('buggy'));
  });
  for (const { mapId } of MAPS) test(`네 차 모두 ${mapId}를 완주하고, 어느 차도 10% 넘게 앞서지 않는다`, () => {
    const time = IDS.map(vehicle => { const g = new Game(getTrack(mapId), Math.random, { vehicle }); race(g); assert.equal(g.phase, 'finished', vehicle); return g.time; });
    assert.ok(Math.max(...time) / Math.min(...time) < 1.1, time.map(x => x.toFixed(1)).join());
  });
  test('팀원 누구나 자기 팀 차만 바꾸고, 준비한 뒤에는 거절되고, 모두에게 바로 보인다', async () => {
    const app = await boot();
    try {
      const [a, b, c, d] = await clients(app, 4); a.send({ t: 'create', mode: 'versus', gameMode: 'DUO', mapId: 'kaist' }); await until(() => a.room); for (const x of [b, c, d]) { x.send({ t: 'join', code: a.room.code }); await until(() => x.room); }
      const mate = [b, c, d].find(x => x.me().team === a.me().team), foes = [b, c, d].filter(x => x !== mate); assert.deepEqual(a.room.cars, [null, null]);
      mate.send({ t: 'car', car: 'jeep' }); await until(() => [a, b, c, d].every(x => x.room.cars[0] === 'jeep')); foes[0].send({ t: 'car', car: 'buggy', team: 0 }); await until(() => a.room.cars[1] === 'buggy'); assert.equal(a.room.cars[0], 'jeep');
      assert.match(await a.err({ t: 'car', car: '__proto__' }), /없는 차/); assert.match(await a.err({ t: 'car' }), /없는 차/);
      a.send({ t: 'role', role: 'nav' }); mate.send({ t: 'role', role: 'drive' }); await until(() => a.room.members.filter(m => m.roles.length).length === 2); a.send({ t: 'ready', v: true }); await until(() => a.me().ready);
      assert.match(await mate.err({ t: 'car', car: 'rally' }), /준비/); assert.match(await a.err({ t: 'car', car: null }), /준비/); foes[0].send({ t: 'car', car: null }); await until(() => a.room.cars[1] === null);
      mate.send({ t: 'ready', v: true }); foes[0].send({ t: 'role', role: 'nav' }); foes[1].send({ t: 'role', role: 'drive' }); await until(() => a.room.members.every(m => m.roles.length)); for (const f of foes) f.send({ t: 'ready', v: true }); await until(() => a.room.canStart); a.send({ t: 'start' });
      const s = await foes[0].wait('start'); assert.deepEqual(s.cars, ['jeep', 'sedan']); assert.deepEqual((await mate.wait('load')).cars, ['jeep', 'sedan']); assert.match(await a.err({ t: 'car', car: 'rally' }), /지금은/);
      const m = app.rooms.of(a.user.id).match; assert.deepEqual(m.teams.map(t => t.game.vehicle), ['jeep', 'sedan']); await until(() => a.room.state === 'PLAYING', '출발', 9000); m.teams.forEach(t => nearFinish(t.game)); mate.send({ t: 'pedal', thr: 1, brk: 0 }); foes[1].send({ t: 'pedal', thr: 1, brk: 0 });
      const r = await a.wait('result'); assert.equal((await a.api(`/api/replay?match=${r.matchId}&team=0`)).vehicle, 'jeep'); assert.equal((await a.api(`/api/replay?match=${r.matchId}&team=1`)).vehicle, 'sedan');
    } finally { await app.close(); }
  });
  test('솔로는 만들 때 차를 정하고, 고스트에 그때의 차가 따라온다', async () => {
    const app = await boot();
    try {
      const [a] = await clients(app, 1); a.send({ t: 'create', gameMode: 'SOLO', mapId: 'kaist', car: 'buggy', start: true }); assert.deepEqual((await a.wait('start')).cars, ['buggy']); await until(() => a.room.state === 'PLAYING', '출발', 9000);
      a.send({ t: 'pedal', thr: 1, brk: 0 }); nearFinish(app.rooms.of(a.user.id).match.teams[0].game); await a.wait('result'); a.send({ t: 'leave' }); await until(() => !a.room); a.log = [];
      a.send({ t: 'create', gameMode: 'SOLO', mapId: 'kaist', car: 'nope', start: true }); const s = await a.wait('start'); assert.deepEqual(s.cars, ['sedan']); assert.equal(s.ghostCar, 'buggy'); assert.ok(Array.isArray(s.ghost));
    } finally { await app.close(); }
  });
  test('차를 고를 수 없던 때의 DB도 열리고, 예전 기록은 맵의 원래 차로 남는다', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'wd-')), file = path.join(dir, 'a.db');
    try {
      const team = { team: 0, finished: true, time: 90, checkpoints: 5, progress: 1, rank: 1, outcome: 'finish', replay: [[0, 0, 0, 0]], stats: { top: 1, avg: 1, crash: 0, offCount: 0, off: 0, shortcuts: 0, respawn: 0, reset: 0, miss: 0, drift: 0, boost: 0 }, splits: [], events: [], players: [], points: 0 };
      let db = openDb(file); const room = db.saveRoom({ code: 'ABCD', mode: 'coop', gameMode: 'DUO', origin: 'custom', visibility: 'private', mapId: 'kaist', timeLimit: 300, hostId: null, state: 'ROOM_LOBBY' }), add = v => { const id = db.startMatch({ roomId: room, mode: 'coop', gameMode: 'DUO', origin: 'custom', mapId: 'kaist', mapVersion: 'x', timeLimit: 300 }); db.finishMatch({ id, gameMode: 'DUO', official: false, mapId: 'kaist', mapRev: 1, teams: [{ ...team, vehicle: v }] }); return id; };
      const old = add(undefined); db.close(); const raw = new DatabaseSync(file); raw.exec('ALTER TABLE match_teams DROP COLUMN vehicle'); raw.close();
      db = openDb(file); assert.equal(db.replay(old, 0).vehicle, null); assert.equal(db.replay(add('rally'), 0).vehicle, 'rally'); db.close();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
