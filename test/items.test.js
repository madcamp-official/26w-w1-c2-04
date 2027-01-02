// 아이템 상자: 배치, 효과, 권한, 두 팀 같은 조건, 저장
import { describe, it as test } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, getTrack } from '../shared/maps/index.js';
import { ITEM, ITEMS, drawItems } from '../shared/items.js';
import { drawEvents } from '../shared/events.js';
import { drawMissions, POOL } from '../shared/missions.js';
import { Game } from '../shared/sim.js';
import { Match } from '../server/match.js';
import { boot, clients, nearFinish, until } from './client.js';
import { solveOne } from './bot.js';

const DT = 1 / 60, track = getTrack('kaist');
const put = (g, s, d = 0, v = 0) => { const q = g.track.at(0, s, d); Object.assign(g, { x: q.x, y: q.y, z: q.z, h: q.h, path: 0, s, d, v, lat: 0, prog: s, spot: q, lastRoadY: q.y, air: false }); return g; };
const begin = (t = track, o = {}) => { const g = new Game(t, Math.random, { seed: 7, ...o }); g.cd = 0; g.step(DT); g.events.length = 0; return g; };
const give = (type, o) => { const g = begin(track, o); g.item = type; return g; };

describe('아이템', { concurrency: true }, () => {
  test('맵마다 대여섯 개, 시드마다 다르게, 미니게임과 이벤트와 급커브를 피해 놓인다', () => {
    for (const { mapId } of MAPS) { const t = getTrack(mapId), seen = new Set(); for (let seed = 0; seed < 200; seed++) {
      const hazards = drawEvents(t, seed), l = drawItems(t, seed, { hazards, versus: seed % 2 === 0 }); assert.deepEqual(l, drawItems(t, seed, { hazards, versus: seed % 2 === 0 })); seen.add(JSON.stringify(l)); assert.ok(l.length === 5 || l.length === 6);
      l.forEach((b, i) => { if (i) assert.ok(b.s - l[i - 1].s > 70); assert.ok(ITEMS[b.type] && (b.type !== 'ink' || seed % 2 === 0)); assert.ok(Math.abs(b.d) < t.main.half - 1); for (const m of t.blockers) assert.ok(b.s < m.s - 74 || b.s > m.s + 44); for (const e of hazards) assert.ok(b.s < e.s - 69 || b.s > e.s + e.len + 44); for (const o of t.obstacles) if (o.path === 0 && Math.abs(o.s - b.s) < 10) assert.ok(Math.abs(o.d - b.d) > o.w + 3); });
    } assert.ok(seen.size > 190); }
  });
  test('지나가면 하나를 얻고, 들고 있으면 더 먹지 않는다. 팀마다 따로 남는다', () => {
    const items = [{ s: 200, d: 0, type: 'sweep' }, { s: 204, d: 0, type: 'hint' }], a = begin(track, { items }), b = begin(track, { items });
    put(a, 200); a.step(DT); assert.equal(a.item, 'sweep'); assert.deepEqual(a.taken, [true, false]); put(a, 204); a.step(DT); assert.equal(a.item, 'sweep'); assert.equal(a.taken[1], false); assert.deepEqual(b.taken, [false, false]);
    assert.ok(a.useItem()); a.step(DT); assert.equal(a.item, 'hint'); put(b, 200, 4); b.step(DT); assert.equal(b.item, null);
  });
  test('조건에 맞지 않으면 보호막이 나온다', () => {
    const box = (type, f) => { const g = begin(track, { items: [{ s: 200, d: 0, type }] }); f?.(g); put(g, 200); g.step(DT); return g.item; };
    assert.equal(box('boost', g => { g.boosts = 2; }), 'shield'); assert.equal(box('boost'), 'boost'); assert.equal(box('repair'), 'shield'); assert.equal(box('repair', g => { g.damage = 20; }), 'repair'); assert.equal(box('hint', g => g.solved.fill(true)), 'shield');
  });
  test('보호막은 5초 안의 첫 피해만 막는다', () => {
    const g = give('shield'); g.useItem(); g.hurt(20); assert.equal(g.damage, 0); assert.ok(g.events.includes('guard')); g.hurt(20); assert.ok(g.damage > 15);
    const h = give('shield'); h.useItem(); for (let i = 0; i < 5.1 * 60; i++) h.step(DT); h.hurt(20); assert.ok(h.damage > 15);
  });
  test('부스터, 수리, 청소차', () => {
    const b = give('boost'); b.useItem(); assert.equal(b.boosts, 1); b.boosts = 2; b.item = 'boost'; assert.equal(b.useItem(), false); assert.equal(b.item, 'boost');
    const r = give('repair'); assert.equal(r.useItem(), false); r.damage = 70; r.useItem(); assert.equal(r.damage, 30);
    const o = track.obstacles.filter(o => o.path === 0), s = give('sweep'); put(s, o[2].s - ITEM.sweep + 5); s.useItem(); track.obstacles.forEach((q, j) => { if (q.path === 0) assert.equal(!!s.hit[j], q.s > s.s - 2 && q.s < s.s + ITEM.sweep); });
  });
  test('힌트: 모든 미니게임이 절반 풀린 채로 나오고, 틀려도 그 아래로 내려가지 않는다', () => {
    for (const { mapId } of MAPS) { const t = getTrack(mapId); for (const p of POOL[mapId]) {
      const missions = [p.type, ...drawMissions(mapId, 3).filter(x => x !== p.type)].slice(0, 6), run = hint => { const g = begin(t, { missions }); if (hint) { g.item = 'hint'; g.useItem(); } put(g, t.blockers[0].s - 40); g.step(DT); assert.equal(g.mission.type, p.type); return g; };
      const g = run(true), m = g.mission; assert.ok(m.n > 0 && m.base > 0, p.type); assert.equal(g.hinted, false); if (!['horn', 'balance', 'tune'].includes(p.type)) { m.show = null; g.missionInput(-1); assert.ok(m.n >= m.base, p.type); }
      let n = 0; while (g.mission && n++ < 60 * 90) { if (n % 12 === 0) solveOne(g); g.step(DT); } assert.ok(g.solved[0], `${mapId} ${p.type}`);
    } }
  });
  test('먹물은 상대 네비게이터에게만 가고, 내용은 네비게이터만 본다', () => {
    const teams = [[{ userId: 1, roles: ['nav'] }, { userId: 2, roles: ['drive'] }], [{ userId: 3, roles: ['nav'] }, { userId: 4, roles: ['drive'] }]], items = [{ s: 200, d: 0, type: 'ink' }];
    const m = new Match({ id: 1, mode: 'versus', gameMode: 'DUO', track, timeLimit: 600, teams, hazards: [], items, seed: 5 }); for (let i = 0; i < 200; i++) m.step(DT); const g = m.teams[0].game;
    put(g, 200); m.step(DT); assert.equal(g.item, 'ink'); assert.equal(m.view(1).item, 'ink'); assert.ok(!('item' in m.view(2))); assert.ok(!JSON.stringify(m.view(3)).includes('"ink":"'));
    assert.equal(m.input(2, { t: 'item' }), false, '운전자는 쓸 수 없다'); assert.equal(m.input(3, { t: 'item' }), false, '상대는 가진 것이 없다'); assert.ok(m.input(1, { t: 'item' })); m.step(DT); assert.ok(m.view(3).ink > 2.9); assert.equal(m.view(1).ink, 0); assert.ok(m.teams[1].out.includes('inked'));
    const t3 = new Match({ id: 2, mode: 'coop', gameMode: 'TRIO', track, timeLimit: 600, teams: [[['nav'], ['steer'], ['pedal']].map((roles, i) => ({ userId: i + 1, roles }))], hazards: [], items, seed: 5 }); for (let i = 0; i < 200; i++) t3.step(DT); t3.teams[0].game.item = 'sweep'; assert.equal(t3.input(2, { t: 'item' }), false); assert.equal(t3.input(3, { t: 'item' }), false); assert.ok(t3.input(1, { t: 'item' }));
  });
  test('서버: 자리만 네비게이터에게 보내고, 리플레이에는 그 경기의 상자가 남는다', async () => {
    const app = await boot(); try {
      const [a, b] = await clients(app, 2); a.send({ t: 'create', mode: 'coop', gameMode: 'DUO', mapId: 'kaist' }); await a.wait('room'); b.send({ t: 'join', code: a.room.code }); await b.wait('room'); a.send({ t: 'role', role: 'nav' }); b.send({ t: 'role', role: 'drive' }); await until(() => a.room.members.every(m => m.roles.length)); a.send({ t: 'ready', v: true }); b.send({ t: 'ready', v: true });
      await until(() => a.room.members.every(m => m.ready)); a.send({ t: 'start' });
      const load = await a.wait('load'); assert.ok(load.items.length >= 5); assert.ok(load.items.every(i => !('type' in i))); assert.equal((await b.wait('load')).items, undefined); const st = await a.wait('start'); assert.deepEqual(st.items, load.items);
      const room = [...app.rooms.rooms.values()][0], g = room.match.teams[0].game; await until(() => g.phase === 'race', '출발', 8000); const box = room.items[0]; put(g, box.s, box.d); await until(() => a.s?.item, '아이템'); b.send({ t: 'item' }); await new Promise(r => setTimeout(r, 120)); assert.ok(g.item); a.send({ t: 'item' }); await until(() => !g.item || g.item === 'repair', '사용'); nearFinish(g); g.input.thr = 1; b.send({ t: 'pedal', thr: 1, brk: 0 });
      await a.wait('result'); const rep = await until(() => room.saved && a, '저장').then(() => a.api(`/api/replay?match=${st.matchId}&team=0`)); assert.equal(rep.status, 200, JSON.stringify(rep).slice(0, 200)); assert.deepEqual(rep.items, room.items); assert.ok(rep.events.some(e => e.type === 'box0'));
    } finally { await app.close(); }
  });
});
