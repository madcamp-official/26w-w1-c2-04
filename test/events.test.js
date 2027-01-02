// 맵 이벤트와 차량 피해
import { describe, it as test } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, getTrack } from '../shared/maps/index.js';
import { CLEAR, DAMAGE, EVENTS, REACH, WARN, drawEvents, laneAt, pieces } from '../shared/events.js';
import { drawMissions } from '../shared/missions.js';
import { Game } from '../shared/sim.js';
import { Match } from '../server/match.js';
import { boot, clients, until, nearFinish } from './client.js';
import { drive, race } from './bot.js';

const DT = 1 / 60;
/** 이벤트 하나만 있는 경기를, 시작 거리 바로 앞에서 v m/s로 달리는 상태로 만든다 */
const before = (track, e, v, d = 0) => { const g = new Game(track, Math.random, { hazards: [e] }), s = e.s - REACH - 2, p = track.at(0, s, d); g.cd = 0; g.step(DT); Object.assign(g, { x: p.x, y: p.y, z: p.z, h: p.h, path: 0, s, d, v, gear: 3, prog: s, spot: p, lastRoadY: p.y }); g.solved.fill(true); g.hit.fill(true); g.events = []; g.notes = []; return g; };
/** 지나갈 때까지. 나온 사건을 모두 모은다 */
const pass = (g, e, steer) => { const ev = []; for (let i = 0; i < 60 * 60 && g.prog < e.s + e.len + 50; i++) { steer(g); g.step(DT); ev.push(...g.events.splice(0)); } assert.ok(g.prog >= e.s + e.len + 50, `${e.type} 통과 못 함 ${g.prog | 0}/${e.s}`); return ev; };

describe('맵 이벤트와 차량 피해', { concurrency: true }, () => {
  test('한 판에 두세 번, 시드마다 다르게, 미니게임과 점프에서 60m 넘게 떨어져 놓인다', () => {
    for (const { mapId } of MAPS) {
      const t = getTrack(mapId), E = EVENTS[mapId], seen = new Set(), counts = new Set();
      for (let seed = 0; seed < 300; seed++) {
        const l = drawEvents(t, seed); assert.deepEqual(l, drawEvents(t, seed)); counts.add(l.length); seen.add(JSON.stringify(l)); assert.ok(l.length === 2 || l.length === 3, `${mapId} ${seed}: ${l.length}`);
        l.forEach((e, i) => {
          assert.equal(e.type, E.type); if (i) assert.ok(e.s - l[i - 1].s > 150);
          for (const b of t.blockers) assert.ok(e.s + e.len < b.s - CLEAR || e.s > b.s + CLEAR, `${mapId} ${e.s} 미니게임 ${b.s}`);
          for (let q = -CLEAR; q <= e.len + CLEAR; q++) { const p = t.at(0, e.s + q); assert.ok(!p.gap && !p.lip); }
          // 피할 차선에는 원래 있던 장애물도 없어야 한다
          for (const o of t.obstacles) if (o.path === 0 && o.s > e.s - 10 && o.s < e.s + e.len + 10) assert.ok(E.lanes && Math.abs(o.d - laneAt(t.main.half, e.lane)) > o.w + 1.5);
        });
      }
      assert.equal(counts.size, 2); assert.ok(seen.size > 280);
    }
  });
  test('경고 뒤 2.5초 동안은 어디에도 위험이 없다', () => {
    for (const { mapId } of MAPS) for (let seed = 0; seed < 20; seed++) { const t = getTrack(mapId); for (const e of drawEvents(t, seed)) for (let k = 0; k < WARN; k += 0.05) for (const p of pieces(e, k, t.main)) assert.ok(!p.on || Math.abs(p.d) - p.w > t.main.half - 0.1, `${e.type} ${k}`); }
  });
  test('어느 속도로 다가와도 피할 수 있다: 안전 차선으로 가거나 멈춰 기다린다', () => {
    for (const { mapId } of MAPS) { const t = getTrack(mapId); for (let seed = 0; seed < 8; seed++) for (const e of drawEvents(t, seed)) for (const v of [8, 14, 20, 26]) { const g = before(t, e, v), ev = pass(g, e, x => drive(x, { top: v, lat: 9 })); assert.ok(ev.includes('warn')); assert.ok(!ev.includes(e.type), `${mapId} ${v}m/s 시드 ${seed} s=${e.s}`); } }
  });
  test('눈사태는 부스터로 앞질러 지나갈 수 있고, 로봇 행렬에는 차가 지나갈 틈이 있다', () => {
    const f = getTrack('frozen'); let fast = 0, n = 0; for (let seed = 0; seed < 15; seed++) for (const e of drawEvents(f, seed)) { const g = before(f, e, 28); g.boosts = 1; let used = false; n++; if (!pass(g, e, x => { drive(x, { top: 60, lat: 30, dodge: false, lane: 0 }); if (x.hazard?.t > 0.4 && !used) { used = true; x.boost(); } }).includes('avalanche')) fast++; } assert.ok(fast > n * 0.35, `${fast}/${n}`);
    const k = getTrack('kaist'), r = drawEvents(k, 1)[0]; let widest = 0; for (let s = 2.5; s < 12; s += 0.1) { const on = pieces(r, s, k.main).filter(p => p.way === 0).map(p => p.d).sort((a, b) => a - b); for (let i = 1; i < on.length; i++) widest = Math.max(widest, on[i] - on[i - 1]); } assert.ok(widest > 1.9 + 0.7 + 2, `틈 ${widest}`);
  });
  test('피하지 않으면 정해진 피해를 한 번만 받고 느려진다', () => {
    for (const { mapId } of MAPS) {
      const t = getTrack(mapId), E = EVENTS[mapId]; let got = 0;
      for (let seed = 0; seed < 12; seed++) for (const e of drawEvents(t, seed)) for (const v of [14, 20, 26]) { const bad = E.lanes ? laneAt(t.main.half, [-1, 0, 1].find(k => k !== e.lane)) : 0, g = before(t, e, v, bad), ev = pass(g, { ...e, len: e.len - 20 }, x => { const p = t.at(0, x.s + 9, bad); x.input = { steer: Math.max(-1, Math.min(1, Math.atan2(Math.sin(x.h - Math.atan2(p.x - x.x, p.z - x.z)), Math.cos(x.h - Math.atan2(p.x - x.x, p.z - x.z))) * 2.6)), thr: x.v < v ? 1 : 0, brk: 0, drift: false }; }); if (ev.includes(e.type)) { got++; assert.ok(g.stats.damage >= Math.floor(E.dmg * g.physics.hurt) && g.stats.damage < E.dmg * g.physics.hurt + 23, `${mapId} ${g.stats.damage}`); } }
      assert.ok(got > 6, `${mapId}에서 ${got}번만 맞음`);
    }
  });
  test('피해: 가벼운 긁힘은 빼고, 50부터 8% 느려지고, 100이면 3초 고친 뒤 40이 되고, 체크포인트마다 20 회복한다', () => {
    const t = getTrack('kaist'), g = new Game(t); g.cd = 0; g.step(DT); g.bump(DAMAGE.big - 1); assert.equal(g.damage, 0); g.bump(12); const one = g.damage; assert.ok(one > 5 && one < 23); g.bump(12); assert.equal(g.damage, one, '곧바로 또 부딪혀도 한 번');
    const fast = g.top; g.damage = 49; assert.equal(g.top, fast); g.damage = 50; assert.ok(Math.abs(g.top / fast - 0.92) < 1e-9);
    g.cp = 0; g.prog = t.checkpoints[0].s + 1; g.checkpoint(); assert.equal(g.damage, 30);
    g.hurt(500); assert.equal(g.damage, 100); g.v = 20; g.step(DT); assert.ok(g.fixing && g.v === 0 && g.view(['drive']).fixing); let sec = 0; while (g.fixing) { g.step(DT); sec += DT; } assert.ok(Math.abs(sec - 3) < 0.05, `${sec}`); assert.equal(Math.round(g.damage), 40); assert.equal(g.phase, 'race'); assert.equal(g.stats.repair, 1);
  });
  test('대전 두 팀은 같은 곳에서 같은 이벤트를 겪고, 시작은 팀마다 자기 차를 따른다', () => {
    for (const { mapId } of MAPS) { const track = getTrack(mapId), hazards = drawEvents(track, 5), m = new Match({ id: 1, mode: 'versus', track, timeLimit: 600, hazards, seed: 5, teams: [0, 1].map(k => [{ userId: k, roles: ['nav', 'steer', 'pedal'] }]) }), [a, b] = m.teams.map(x => x.game); assert.equal(a.hazards, b.hazards);
      for (const g of [a, b]) { g.cd = 0; g.step(DT); g.solved.fill(true); } const p = track.at(0, hazards[0].s - 100); Object.assign(a, { ...p, path: 0, s: hazards[0].s - 100, d: 0, prog: hazards[0].s - 100, spot: p }); m.step(DT); assert.ok(a.hazard && !b.hazard);
      assert.ok(m.view(0).hz && !m.view(1).hz); assert.ok(m.teams[0].events.some(e => e[1] === 'ev0')); assert.ok(!m.teams[0].out.includes('ev0')); }
  });
  test('이벤트와 피해가 있어도 봇이 네 맵을 완주한다. 피하지 않아도 탈락하지 않는다', () => {
    for (const { mapId } of MAPS) for (const dodge of [true, false]) { const track = getTrack(mapId), g = race(new Game(track, Math.random, { missions: drawMissions(mapId, 3), hazards: drawEvents(track, 3), seed: 3 }), { dodge }); assert.equal(g.phase, 'finished', `${mapId} ${dodge}`); assert.ok(g.notes.filter(n => n.startsWith('ev')).length >= 2); }
  });
  test('이벤트 자리는 미리 알려 주지 않고, 그림은 네비게이터만 받고, 리플레이에는 남는다', async t => {
    const app = await boot(); t.after(() => app.close()); const cs = await clients(app, 2), [a, b] = cs;
    a.send({ t: 'create', mode: 'coop', gameMode: 'DUO', mapId: 'frozen' }); await until(() => a.room); b.send({ t: 'join', code: a.room.code }); await until(() => b.room);
    a.send({ t: 'role', role: 'nav' }); b.send({ t: 'role', role: 'drive' }); await until(() => a.room.state === 'READY'); cs.forEach(c => c.send({ t: 'ready', v: true })); await until(() => a.room.canStart); a.send({ t: 'start' }); await until(() => a.room.state === 'PLAYING', '출발', 9000);
    const g = app.rooms.of(a.user.id).match.teams[0].game, e = g.hazards[0]; assert.ok(!cs.some(c => JSON.stringify(c.log).includes('avalanche'))); g.solved.fill(true); g.hazardN = 0; const p = g.track.at(0, e.s - 110); Object.assign(g, { x: p.x, y: p.y, z: p.z, h: p.h, path: 0, s: e.s - 110, d: 0, prog: e.s - 110, spot: p, lastRoadY: p.y });
    await until(() => a.s?.hz, '이벤트'); assert.equal(a.s.hz.type, 'avalanche'); assert.equal(b.s.hz, undefined); assert.equal(a.s.dmg, 0); await until(() => cs.every(c => c.log.some(m => m.t === 's' && m.ev.includes('warn'))), '모두에게 경고');
    nearFinish(g); b.send({ t: 'pedal', thr: 1, brk: 0 }); const r = await a.wait('result'), rep = await a.api(`/api/replay?match=${r.matchId}&team=0`); assert.equal(rep.hazards.length, g.hazards.length); assert.ok(rep.events.some(x => x.type === 'ev0'));
  });
});
