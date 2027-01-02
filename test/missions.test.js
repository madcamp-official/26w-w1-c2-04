// 판마다 달라지는 미니게임 배치
import { describe, it as test } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, getTrack } from '../shared/maps/index.js';
import { POOL, blockersOf, drawMissions } from '../shared/missions.js';
import { Game } from '../shared/sim.js';
import { Match } from '../server/match.js';
import { openDb } from '../server/sqlite.js';
import { boot, clients, until, nearFinish } from './client.js';
import { race, solveOne } from './bot.js';

const DT = 1 / 60, types = ['horn', 'arrows', 'timing', 'code', 'memory', 'quiz', 'wires', 'whack', 'tune', 'balance'];
/** i번째 장애물 앞에 세워 미션을 띄운다 */
const face = (g, i) => { const s = g.blockers[i].s - 20, p = g.track.at(0, s); g.cd = 0; Object.assign(g, { x: p.x, y: p.y, z: p.z, h: p.h, path: 0, s, d: 0, v: 0, prog: s, spot: p, mission: null, solved: g.blockers.map((_, j) => j < i) }); g.step(DT); return g.mission; };
const wrong = g => { const m = g.mission; g.missionInput(m.type === 'timing' ? (m.zone > 0.5 ? 0 : 1) : m.type === 'quiz' ? (m.answer + 1) % 4 : m.type === 'arrows' ? 'LURD'.replace(m.seq[m.n], '')[0] : m.type === 'whack' ? (m.cell + 1) % 6 : m.type === 'tune' ? 'U' : ['memory', 'code', 'wires'].includes(m.type) ? (m.seq[m.n] + 1) % 4 : 1); };
/** 지금 나온 문제. 답과 보기까지 모두 */
const asked = m => JSON.stringify([m.type, m.seq, m.zone, m.q, m.opts, m.answer, m.wires, m.target]);

describe('미니게임 랜덤', { concurrency: true }, () => {
  test('맵마다 후보 7종 이상에서 6개를 겹치지 않게 뽑고, DUO와 TRIO에는 암호가 꼭 있다', () => {
    for (const { mapId, blockers } of MAPS) {
      const pool = POOL[mapId].map(p => p.type); assert.ok(pool.length >= 7 && pool.every(t => types.includes(t)) && new Set(pool).size === pool.length, mapId);
      for (const b of blockers) assert.ok(POOL[mapId].some(p => p.type === b.type && p.skin === b.skin), `${mapId} ${b.type}`);
      const seen = blockers.map(() => new Set()), orders = new Set(); let noCode = 0;
      for (let seed = 0; seed < 400; seed++) {
        const a = drawMissions(mapId, seed), solo = drawMissions(mapId, seed, { code: false }); assert.deepEqual(a, drawMissions(mapId, seed));
        for (const l of [a, solo]) assert.ok(l.length === 6 && new Set(l).size === 6 && l.every(t => pool.includes(t)));
        assert.ok(a.includes('code')); noCode += !solo.includes('code'); orders.add(a.join()); a.forEach((t, i) => seen[i].add(t));
      }
      assert.ok(orders.size > 350, `${mapId} 배치 ${orders.size}가지`); assert.ok(noCode > 0); for (const s of seen) assert.equal(s.size, pool.length);
    }
    const skins = Object.values(POOL).flat().map(p => p.skin); assert.equal(new Set(skins).size, skins.length);
  });
  test('맵 데이터는 그대로 두고, 계획이 없으면 원래 배치를 쓴다', () => {
    for (const { mapId } of MAPS) {
      const t = getTrack(mapId), before = JSON.stringify([t.blockers, t.data.blockers]), g = new Game(t, Math.random, { missions: drawMissions(mapId, 7), seed: 7 });
      assert.deepEqual(g.blockers.map(b => b.s), t.blockers.map(b => b.s)); assert.equal(JSON.stringify([t.blockers, t.data.blockers]), before); assert.equal(blockersOf(t, null), t.blockers); assert.equal(new Game(t).blockers, t.blockers);
    }
  });
  test('대전 두 팀은 같은 문제를 받고, 실수해도 다음 문제와 상대 팀 문제가 바뀌지 않는다', () => {
    for (const { mapId } of MAPS) for (let seed = 1; seed <= 6; seed++) {
      const missions = drawMissions(mapId, seed), m = new Match({ id: 1, mode: 'versus', track: getTrack(mapId), timeLimit: 600, missions, seed, teams: [0, 1].map(k => [{ userId: k, roles: ['nav', 'steer', 'pedal'] }]) });
      const [a, b] = m.teams.map(t => t.game); assert.deepEqual(a.blockers, b.blockers);
      for (let i = 0; i < 6; i++) {
        face(a, i); face(b, i); assert.equal(asked(a.mission), asked(b.mission)); const type = a.mission.type; if (type === 'horn' || type === 'balance') continue;
        // b만 두 번 틀린다. 순서를 외우는 미션은 틀려도 같은 문제를 다시 푼다
        for (let k = 0; k < 2; k++) { if (b.mission.show != null) b.mission.show = null; wrong(b); assert.ok(b.mission.lock > 0, type); b.mission.lock = 0; if (b.mission.show != null) b.mission.show = null; }
        if (a.mission.show != null) a.mission.show = null;
        if (!['quiz', 'timing', 'tune'].includes(type)) continue;
        const step = g => { const n = g.mission.n; for (let k = 0; k < 400 && g.mission?.n === n; k++) { g.mission.lock = 0; solveOne(g); } }; step(a); step(b);
        assert.equal(asked(a.mission), asked(b.mission), `${mapId} ${type} 다음 문제`);
      }
    }
  });
  test('새로 더한 미니게임까지 봇이 네 맵을 완주한다', () => {
    const add = { kaist: ['tune', 'memory'], wasteland: ['timing', 'whack'], frozen: ['wires', 'memory'], jungle: ['balance', 'tune'] };
    for (const { mapId } of MAPS) { let seed = 0; while (!add[mapId].every(t => drawMissions(mapId, seed).includes(t))) seed++; const g = race(new Game(getTrack(mapId), Math.random, { missions: drawMissions(mapId, seed), seed })); assert.equal(g.phase, 'finished', mapId); assert.ok(g.solved.every(Boolean)); }
  });
  test('배치는 도로를 보는 사람에게만, 시드와 정답은 아무에게도 보내지 않는다. 리플레이는 그 배치를 돌려준다', async t => {
    const app = await boot(); t.after(() => app.close()); const cs = await clients(app, 2), [a, b] = cs;
    a.send({ t: 'create', mode: 'coop', gameMode: 'DUO', mapId: 'kaist' }); await until(() => a.room); b.send({ t: 'join', code: a.room.code }); await until(() => b.room);
    a.send({ t: 'role', role: 'nav' }); b.send({ t: 'role', role: 'drive' }); await until(() => a.room.state === 'READY'); cs.forEach(c => c.send({ t: 'ready', v: true })); await until(() => a.room.canStart); a.send({ t: 'start' });
    const la = await a.wait('load'), lb = await b.wait('load'), room = app.rooms.of(a.user.id); assert.deepEqual(la.missions, room.missions); assert.ok(room.missions.includes('code')); assert.equal(lb.missions, undefined);
    assert.deepEqual((await a.wait('start')).missions, room.missions); assert.equal((await b.wait('start')).missions, undefined); await until(() => a.room.state === 'PLAYING', '출발', 8000);
    const g = room.match.teams[0].game; assert.equal(g.seed, room.seed); face(g, Math.max(0, g.blockers.findIndex(x => x.type === 'quiz'))); nearFinish(g); b.send({ t: 'pedal', thr: 1, brk: 0 }); const r = await a.wait('result');
    for (const c of cs) assert.ok(!c.log.some(m => { const s = JSON.stringify(m); return s.includes('"seed"') || s.includes(String(room.seed)) || s.includes('"answer"'); }));
    const rep = await a.api(`/api/replay?match=${r.matchId}&team=0`); assert.deepEqual(rep.missions, la.missions); assert.ok(!('plan' in rep) && !JSON.stringify(rep).includes('"seed"'));
  });
  test('배치를 저장하지 않던 때의 DB도 그대로 열리고, 그 경기는 원래 배치로 본다', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs'), { tmpdir } = await import('node:os'), path = await import('node:path'), { DatabaseSync } = await import('node:sqlite'), dir = mkdtempSync(path.join(tmpdir(), 'plan-')), file = path.join(dir, 'a.db');
    try {
      const db = openDb(file), u = db.createGuest('가', 0), roomId = db.saveRoom({ code: 'ABCD', mode: 'coop', origin: 'custom', visibility: 'private', mapId: 'kaist', timeLimit: 300, hostId: u.id, state: 'PLAYING' });
      const id = db.startMatch({ roomId, mode: 'coop', origin: 'custom', mapId: 'kaist', mapVersion: '1', timeLimit: 300 }), m = new Match({ id, mode: 'coop', track: getTrack('kaist'), timeLimit: 300, teams: [[{ userId: u.id, roles: ['nav', 'steer', 'pedal'] }]] });
      Object.assign(m.teams[0].game, { phase: 'finished', time: 100, trace: [[1, 2, 3, 4], [1, 2, 3, 4], [1, 2, 3, 4]] }); db.finishMatch({ id, official: false, ranked: false, mapId: 'kaist', mapRev: 1, teams: m.result().teams }); db.close();
      const raw = new DatabaseSync(file); raw.exec('ALTER TABLE matches DROP COLUMN plan'); raw.close();
      const again = openDb(file), r = again.replay(id, 0); assert.equal(r.missions, null); assert.equal(r.replay.length, 3); again.close();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
