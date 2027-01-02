import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../shared/sim.js';
import { loadMap } from '../shared/track.js';
import { MAPS, getTrack } from '../shared/maps/index.js';
import { MAIN, BUILDINGS } from '../shared/maps/kaist-osm.js';

const DT = 1 / 60, K = getTrack('kaist');
const racing = (t = K) => { const g = new Game(t); while (g.phase === 'countdown') g.step(DT); return g; };
const run = (g, n) => { for (let i = 0; i < n; i++) g.step(DT); };

test('자동 변속: 악셀만 밟으면 출발해 단이 올라가고, 멈춰서 브레이크를 밟으면 후진한다', () => {
  const g = racing(), P = K.main; let top = 1; g.input.thr = 1;
  run(g, 90); assert.ok(g.v > 5);
  for (let i = 0; i < 60; i++) { g.v = 24; g.d = 0; g.step(DT); top = Math.max(top, g.gear); } assert.ok(top >= 3); void P;
  g.input = { steer: 0, thr: 0, brk: 1 }; run(g, 260); assert.equal(g.gear, -1); assert.ok(g.v < -1, `후진 ${g.v}`);
  g.input = { steer: 0, thr: 1, brk: 0 }; run(g, 120); assert.ok(g.gear >= 1 && g.v > 1);
});
const wide = () => loadMap({ ...MAPS[0], mapId: 'pad', roadSegments: [{ id: 'main', half: 300, wall: 400, points: [[0, -800, 0], [0, 0, 0], [0, 800, 0]] }], shortcuts: [], blockers: [], obstacles: [], checkpoints: [{ p: 1 }], finish: 1.9 });
test('드리프트로 게이지를 채우면 부스터가 생기고, 두 개까지만 모인다', () => {
  const g = racing(wide()); g.v = 20; g.input = { steer: 1, thr: 1, brk: 0, drift: true }; let slip = 0, n = 0;
  while (g.boosts < 1 && n++ < 600) { g.step(DT); slip = Math.max(slip, Math.abs(g.lat)); }
  console.log('부스터 1개까지', (n * DT).toFixed(1), '초, 옆미끄럼', slip.toFixed(1), 'm/s, 속도', g.v.toFixed(1)); assert.ok(g.boosts === 1 && n > 90 && n < 360 && slip > 3);
  run(g, 1200); assert.ok(g.boosts <= 2);
  const s = racing(wide()); s.v = 20; s.input = { steer: 1, thr: 1, brk: 0, drift: false }; run(s, 300); assert.equal(s.gauge, 0);
});
test('드리프트: 0.3초 안에 스르르 미끄러지고, 더 작게 돌고, 제자리에서 돌지 않고, 손을 떼면 0.6초에 걸쳐 안정된다. 회전이 홱 바뀌지 않는다', () => {
  for (const M of MAPS) for (const v of [12, 16, 22, 30]) {
    const t = loadMap({ ...M, mapId: 'pad', roadSegments: [{ id: 'main', half: 900, wall: 1000, points: [[0, -900, 0], [0, 0, 0], [0, 900, 0]] }], shortcuts: [], blockers: [], obstacles: [], checkpoints: [{ p: 1 }], finish: 1.9 });
    const start = drift => { const g = racing(t); g.v = v; g.gear = 3; g.input = { steer: 1, thr: 1, brk: 0, drift }; return g; };
    const slip = g => Math.abs(Math.atan2(g.lat, g.v)), at = `${M.mapId} ${v}`;
    // 같은 속도를 유지한 채 진행 방향이 얼마나 돌아가는지로 반경을 잰다
    const radius = drift => { const g = start(drift); let a = 0, last = null, n = 0; for (let i = 0; i < 150; i++) { const k = v / Math.max(1, Math.hypot(g.v, g.lat)); g.v *= k; g.lat *= k; const { x, z } = g; g.step(DT); assert.ok(slip(g) < 1.05, `${at} 미끄럼각 ${slip(g)}`); const c = Math.atan2(g.x - x, g.z - z); if (i > 45) { if (last !== null) { a += Math.atan2(Math.sin(c - last), Math.cos(c - last)); n++; } last = c; } } return v * n * DT / Math.abs(a); };
    assert.ok(radius(true) < radius(false) * 0.7, `${at} 반경`);
    const g = start(true); let w0 = null, jerk = 0; const ride = (q, n) => { for (let i = 0; i < n; i++) { const h = q.h; q.step(DT); const w = Math.atan2(Math.sin(q.h - h), Math.cos(q.h - h)) / DT; if (w0 !== null) jerk = Math.max(jerk, Math.abs(w - w0) / DT); w0 = w; } };
    ride(g, 18); assert.ok(slip(g) > 0.12, `${at} 누른 직후 ${slip(g)}`);
    ride(g, 41); const c = start(true); run(c, 59); const before = slip(c); c.input.steer = -1; run(c, 22); assert.ok(slip(c) < before * 0.7, `${at} 카운터`);
    g.input = { steer: 0, thr: 1, brk: 0, drift: false }; ride(g, 36); assert.ok(Math.abs(g.lat) < 0.8 && !g.drift, `${at} 안정 ${g.lat}`); assert.ok(jerk < 20, `${at} 각가속도 ${jerk}`); // 예전에는 30이 넘었다
  }
});
test('부스터는 모은 만큼만 쓰고, 쓰면 더 빨라진다', () => {
  const go = b => { const g = racing(wide()); g.v = 20; g.boosts = b; g.input.thr = 1; g.boost(); run(g, 120); return g; };
  const a = go(0), b = go(1); assert.ok(a.events.includes('empty') && b.stats.boost === 1 && b.boosts === 0); assert.ok(b.v > a.v + 5, `${a.v} ${b.v}`);
});
test('핸들 오른쪽은 d를 증가시킨다', () => {
  const g = racing(); g.input = { steer: 0.3, thr: 1, brk: 0 }; run(g, 90); assert.ok(g.d > 0.3);
});
test('정보 분리: 도로는 시야, 회전수·암호는 나눠 본다', () => {
  const g = racing(); g.mission = { i: 3, type: 'code', seq: [1, 2, 3, 4], n: 0, lock: 0 };
  const nav = g.view(['nav']), st = g.view(['steer']), pd = g.view(['pedal']);
  for (const k of ['x', 'z', 'path']) assert.ok(k in nav && !(k in st), k);
  assert.ok('x' in pd && 'z' in pd); for (const k of ['y', 'path', 'prog', 'hit', 'm']) assert.ok(!(k in pd), k); // 페달은 미니맵에 찍을 위치만 받는다
  assert.ok(!('x' in g.view(['drive'])) && !('z' in g.view(['drive'])), 'DUO 운전자는 위치를 모른다');
  assert.ok(!('seq' in nav.m) && !nav.codeA && !('kmh' in st));
  assert.equal(st.codeA + pd.codeB, '1234'); assert.ok(!st.codeB && !pd.codeA);
});
test('빙판은 아스팔트보다 멀리 미끄러진다', () => {
  const slide = id => { const t = getTrack(id), ice = t.main.samples.findIndex(p => p.surface === (id === 'frozen' ? 'ice' : 'asphalt')) + 2, g = racing(t), p = t.at(0, ice * t.main.ds);
    Object.assign(g, { x: p.x, y: p.y, z: p.z, h: p.h, s: ice * t.main.ds, prog: ice * t.main.ds, v: 14, spot: p }); g.input.steer = 1; let m = 0; for (let i = 0; i < 40; i++) { g.step(DT); m = Math.max(m, Math.abs(g.lat)); } return m; };
  assert.ok(slide('frozen') > slide('kaist') * 2);
});
test('KAIST 본선은 OSM 실제 도로 중심선에서 따라간다 (95%는 4m, 깎은 모서리도 13m 이내)', () => {
  const seg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], f = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(a[0] + dx * f - p[0], a[1] + dy * f - p[1]); };
  const off = K.main.samples.map(s => Math.min(...MAIN.map((a, i) => seg([-s.x, s.z], a, MAIN[(i + 1) % MAIN.length]))));
  off.sort((a, b) => a - b); const p95 = off[Math.floor(off.length * 0.95)];
  console.log('KAIST 편차 중앙', off[off.length >> 1].toFixed(2), '95%', p95.toFixed(2), '최대', off.at(-1).toFixed(2)); assert.ok(p95 < 4 && off.at(-1) < 13);
});
test('맵 로더: 데이터만으로 새 맵을 만들 수 있다', () => {
  const t = loadMap({ ...MAPS[0], mapId: 'x', roadSegments: [{ id: 'main', half: 6, wall: 10, points: [[0, 0, 0], [0, 200, 0], [100, 400, 5], [100, 600, 5]] }], shortcuts: [], blockers: [], obstacles: [['rock', 1.5, 2]], checkpoints: [{ p: 1 }, { p: 2 }], finish: 2.8 });
  const g = racing(t); g.gear = 2; g.input.thr = 1;
  for (let i = 0; i < 6000 && g.phase !== 'finished'; i++) { const p = t.at(0, g.s + 9); g.input.steer = Math.max(-1, Math.min(1, Math.sin(g.h - Math.atan2(p.x - g.x, p.z - g.z)) * 3)); g.step(DT); }
  assert.equal(g.phase, 'finished');
});
test('KAIST 도로는 건물을 관통하지 않는다', () => {
  const inside = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) if ((P[i + 1] > y) !== (P[j + 1] > y) && x < (P[j] - P[i]) * (y - P[i + 1]) / (P[j + 1] - P[i + 1]) + P[i]) c = !c; return c; };
  for (const P of K.paths) for (const s of P.samples) { const b = BUILDINGS.find(q => inside(-s.x, s.z, q[3])); assert.ok(!b, `${P.id} p${s.p.toFixed(1)} ${b?.[1]}`); }
});
