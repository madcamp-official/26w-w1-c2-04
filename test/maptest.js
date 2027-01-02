import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../shared/sim.js';
import { getTrack } from '../shared/maps/index.js';
import { race } from './bot.js';

const DT = 1 / 60;
const FIELDS = ['mapId', 'name', 'description', 'difficulty', 'vehicleType', 'spawnPosition', 'roadSegments', 'checkpoints', 'shortcuts', 'obstacles', 'decorativeObjects', 'terrain', 'physicsConfig', 'weatherConfig', 'lightingConfig', 'minimapData'];

export function testMap(id) {
  const t = getTrack(id), go = () => { const g = new Game(t); g.cd = 0; g.step(DT); g.events.length = 0; return g; };
  const putAt = (g, path, s, v = 0) => { const p = t.at(path, s); Object.assign(g, { x: p.x, y: p.y, z: p.z, h: p.h, path, s, d: 0, v, vy: 0, prog: t.progOf(path, s), spot: p, lastRoadY: p.y, gear: v > 15 ? 3 : 2 }); g.cp = t.checkpoints.filter(c => c.s <= g.prog).length; g.solved = t.blockers.map(b => b.s < g.prog + 260); };

  test(`${id}: 맵 데이터 항목이 모두 있고 JSON으로 직렬화된다`, () => {
    for (const f of FIELDS) assert.ok(t.data[f] !== undefined, f);
    assert.deepEqual(JSON.parse(JSON.stringify(t.data)), t.data);
  });
  test(`${id}: 도로가 끊김 없이 이어지고 벽이 접히지 않는다`, () => {
    for (const P of t.paths) {
      for (let i = 1; i < P.N; i++) assert.ok(Math.hypot(P.samples[i].x - P.samples[i - 1].x, P.samples[i].z - P.samples[i - 1].z) < 3, `${P.id} ${i}`);
      const k = Math.max(...P.samples.map(p => Math.abs(p.k)));
      assert.ok(1 / k > P.wall, `${P.id} 최소 반경 ${(1 / k).toFixed(1)}`);
    }
    for (const P of t.paths.slice(1)) for (const [s, m] of [[0, P.from], [P.length, P.to]]) {
      const a = t.at(P.index, s), b = t.at(0, m);
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 2.5 && Math.abs(a.y - b.y) < 0.8, `${P.id} 연결부`);
    }
  });
  test(`${id}: 떨어진 구간끼리 겹치지 않는다`, () => {
    const S = t.main.samples;
    for (let i = 0; i < S.length; i += 4) for (let j = i + 40; j < S.length; j += 4) {
      if (t.main.closed && S.length - (j - i) < 40) continue;
      const d = Math.hypot(S[i].x - S[j].x, S[i].z - S[j].z);
      assert.ok(d > t.main.wall * 2 + 2 || Math.abs(S[i].y - S[j].y) > 6, `p${S[i].p} ~ p${S[j].p} ${d.toFixed(1)}`);
    }
  });
  test(`${id}: 체크포인트 순서, 스폰, 미션 위치가 올바르다`, () => {
    const c = t.checkpoints.map(x => x.s);
    assert.ok(c.every((s, i) => s > (c[i - 1] ?? t.spawn.s) + 60) && c.at(-1) < t.finish - 20, c.join());
    for (const b of t.blockers) for (const P of t.paths.slice(1)) assert.ok(b.s < P.from - 15 || b.s > P.to + 15, `${b.type} 이 ${P.id} 로 우회된다`);
    for (const o of t.obstacles) { assert.ok(Math.abs(o.d) < t.paths[o.path].half + 1); for (const b of t.blockers) assert.ok(o.path || Math.abs(o.s - b.s) > 6); }
    const g = go(); assert.ok(Math.abs(g.d) < 1 && Math.abs(g.y - t.at(0, t.spawn.s).y) < 0.1);
    assert.ok(Math.abs(t.spawn.s - t.obstacles[0].s) > 20);
  });
  test(`${id}: 미니맵이 실제 도로 좌표와 일치한다`, () => {
    for (let s = 0; s < t.main.length; s += 37) {
      const p = t.at(0, s), [u, v] = t.minimap.to(p.x, p.z);
      assert.ok(u >= 0 && u <= 1 && v >= 0 && v <= 1);
      const k = Math.hypot(...[0, 1].map(i => t.minimap.to(p.x + 100, p.z)[i] - [u, v][i])) / 100;
      assert.ok(Math.min(...t.minimap.main.map(q => Math.hypot(q[0] - u, q[1] - v))) / k < 8);
      assert.ok(t.minimap.to(p.x - 50, p.z)[0] > u && t.minimap.to(p.x, p.z + 50)[1] < v, '동쪽이 오른쪽, 북쪽이 위');
    }
  });
  const mid = t.data.medals;
  for (const [label, opt, lo, hi] of [
    ['본선, 보통 팀', { top: 19, lat: 5, interval: 0.9 }, 110, 300],
    ['지름길 전부, 보통 팀', { top: 19, lat: 5, interval: 0.9, use: t.paths.slice(1).map(p => p.id) }, 90, 285],
    ['본선, 빠른 팀', { top: 30, lat: 8, interval: 0.35 }, 80, 240],
  ]) test(`${id}: 완주 (${label})`, () => {
    let last = -1;
    const g = race(go(), { ...opt, each: q => { assert.ok(q.cp === last || q.cp === last + 1 || last < 0 || q.cp >= last); last = q.cp; } });
    console.log(id, label, g.time.toFixed(1), 'cp', g.cp, JSON.stringify(g.stats));
    assert.equal(g.phase, 'finished', `prog ${g.prog.toFixed()} path ${g.path} d ${g.d.toFixed(1)} v ${g.v.toFixed(1)}`);
    assert.equal(g.cp, t.checkpoints.length); assert.ok(g.solved.every(Boolean));
    if (opt.top < 25) assert.equal(g.stats.shortcuts, (opt.use ?? []).length, '지름길 이용 횟수');
    assert.ok(g.time > lo && g.time < hi, `${g.time}`); assert.ok(mid[0] < mid[1]);
  });
  test(`${id}: 체크포인트를 건너뛰면 완주가 인정되지 않는다`, () => {
    const g = go(); putAt(g, 0, t.finish - 30, 10); g.cp = 0; g.solved.fill(true);
    for (let i = 0; i < 600; i++) { g.input.thr = 1; g.step(DT); }
    assert.notEqual(g.phase, 'finished'); assert.equal(g.cp, 0);
  });
  test(`${id}: 장애물 충돌은 감속, 벽 충돌은 튕김, 도로 밖은 이탈로 기록`, () => {
    const solid = t.obstacles.find(o => o.fx === 'crash' && !o.path) ?? t.obstacles.find(o => o.keep < 1 && !o.path), g = go();
    putAt(g, 0, solid.s - 12, 14); const q = t.at(0, solid.s - 12, solid.d); g.x = q.x; g.z = q.z; g.d = solid.d;
    for (let i = 0; i < 60; i++) g.step(DT);
    assert.ok(g.hit[t.obstacles.indexOf(solid)]); assert.ok(g.v < 14 * (solid.keep + 0.3));
    const w = go(); putAt(w, 0, t.spawn.s + 5, 14); w.h -= 0.8;
    for (let i = 0; i < 120; i++) { w.input.thr = 0.6; w.step(DT); assert.ok(Math.abs(w.d) < t.main.wall + 0.5); }
    assert.ok(w.stats.crash > 0 && w.stats.offCount > 0);
  });
  test(`${id}: 미션을 안 풀면 막힌다`, () => {
    t.blockers.forEach((b, i) => {
      const g = go(); putAt(g, 0, b.s - 40, 8); g.solved = t.blockers.map((_, j) => j < i); g.hit.fill(true);
      for (let k = 0; k < 500; k++) { g.input.thr = 1; const p = t.at(0, g.s + 8); g.input.steer = Math.max(-1, Math.min(1, Math.sin(g.h - Math.atan2(p.x - g.x, p.z - g.z)) * 3)); g.step(DT); }
      assert.ok(g.prog < b.s, b.type); assert.equal(g.mission.type, b.type);
    });
  });
  for (const P of t.paths.slice(1)) { const gap = P.samples.findIndex(p => p.gap); if (gap > 0) test(`${id}: 끊긴 길은 느리면 떨어져 체크포인트로, 빠르면 넘는다`, () => {
    for (const [v, ok] of [[6, false], [20, true]]) {
      const g = go(); putAt(g, P.index, gap * P.ds - 30, v); g.hit.fill(true);
      for (let i = 0; i < 600 && !(ok && g.s > gap * P.ds + 30); i++) { g.input.thr = g.v < v ? 1 : 0; const p = t.at(g.path, g.s + 9); g.input.steer = Math.max(-1, Math.min(1, Math.sin(g.h - Math.atan2(p.x - g.x, p.z - g.z)) * 3)); g.step(DT); if (g.stats.respawn) break; }
      assert.equal(g.stats.respawn, ok ? 0 : 1, `v=${v} s=${g.s} gap=${gap * P.ds} y=${g.y} air=${g.air} path=${g.path}`);
      if (!ok) assert.ok(g.path === 0 && Math.abs(g.prog - t.checkpoints[g.cp - 1].s) < 3);
    }
  }); }
}
