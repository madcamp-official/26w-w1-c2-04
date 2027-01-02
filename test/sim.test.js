import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../shared/sim.js';
import { loadMap } from '../shared/track.js';
import { MAPS, getTrack } from '../shared/maps/index.js';
import { MAIN, BUILDINGS } from '../shared/maps/kaist-osm.js';

const DT = 1 / 60, K = getTrack('kaist');
const racing = (t = K) => { const g = new Game(t); while (g.phase === 'countdown') g.step(DT); return g; };
const run = (g, n) => { for (let i = 0; i < n; i++) g.step(DT); };

test('중립에서는 나아가지 않고, 1단을 넣으면 출발한다', () => {
  const g = racing(); g.input.thr = 1; run(g, 120); assert.ok(Math.abs(g.v) < 0.5);
  g.shift(1); run(g, 120); assert.ok(g.v > 5);
});
test('핸들 오른쪽은 d를 증가시킨다', () => {
  const g = racing(); g.input = { steer: 0.3, thr: 1, brk: 0 }; g.shift(1); run(g, 90); assert.ok(g.d > 0.3);
});
test('악셀을 밟고 변속하면 갈리고, 떼면 부드럽다', () => {
  const g = racing(); g.input.thr = 1; g.shift(1); run(g, 120); g.shift(1); assert.equal(g.stats.grind, 1);
  g.input.thr = 0; run(g, 60); g.shift(1); assert.equal(g.stats.grind, 1);
});
test('정보 분리: 도로는 시야, 회전수·암호는 나눠 본다', () => {
  const g = racing(); g.mission = { i: 3, type: 'code', seq: [1, 2, 3, 4], n: 0, lock: 0 };
  const nav = g.view(['nav']), st = g.view(['steer']), pd = g.view(['pedal']);
  for (const k of ['x', 'z', 'path']) assert.ok(k in nav && !(k in st) && !(k in pd), k);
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
