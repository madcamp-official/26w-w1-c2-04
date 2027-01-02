// 맵 데이터(Track)를 3D 세계로 만든다. 길과 장애물의 위치는 주행 데이터 그대로 쓰고, 재질과 색은 look.js 에서 고른다.
import * as THREE from 'three';
import { hills, SURFACES } from '/shared/track.js';
import { Geo, Surf, LOWPOLY, hash, rng, instances, label } from './kit.js';
import { PROPS, OBSTACLE_PROPS, PROP_LOOK, prefab } from './props.js';
import { blockersOf } from '/shared/missions.js';
import { cloud, createEvents } from './events.js';
import { raise, rod } from './blockers.js';
import { Fine, finish } from './finish.js';
import { buildFalls } from './falls.js';
import { banner, iceBoulder, ropeBridge, snowBridge, snowy } from './structures.js';
import { canopy, desert, wildlife } from './wildlife.js';
import { LOOK, SURFACE_LOOK } from './look.js';
import { createVegetation } from './vegetation.js';
import { softParticle } from './materials.js';
import { grounds } from './campus.js';
import { buildings, campus } from './buildings.js';

const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, f) => new THREE.Color(a).lerp(new THREE.Color(b), f);
const inPoly = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) if ((P[i + 1] > y) !== (P[j + 1] > y) && x < (P[j] - P[i]) * (y - P[i + 1]) / (P[j + 1] - P[i + 1]) + P[i]) c = !c; return c; };
const segDist = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], f = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(a[0] + dx * f - x, a[1] + dz * f - z); };
/** 부드럽게 이어지는 1차원·2차원 잡음 */
const wave = (s, k = 0) => { const i = Math.floor(s), f = s - i, t = f * f * (3 - 2 * f); return hash(i, k) * (1 - t) + hash(i + 1, k) * t; };
const wave2 = (x, y, k = 0) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), h = (p, q) => hash(p + q * 57.3, k); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
const PAVED = new Set(['asphalt', 'broken']);

export function buildWorld(track, mats, { gates: barred = false, missions = null } = {}) {
  const { data, paths } = track, { Q } = mats, T = data.terrain, pal = data.palette, deco = data.decorativeObjects, look = LOOK[data.mapId] ?? LOOK.kaist, id = data.mapId;
  const root = new THREE.Group(), rnd = rng(77), water = T.water ?? [], anim = [];
  const ground = mats.terrain(look.terrain), vegetation = createVegetation(mats, look.light.sunDir);
  const P2 = pts => pts.map(([e, n]) => [-e, n]);
  const rivers = water.filter(w => w.type === 'river').map(w => ({ ...w, pts: P2(w.points) })), lakes = water.filter(w => w.type === 'area');

  // ---- 지형 높이 ----
  const ns = 1 / (T.noiseScale ?? 70), amp = T.noise ?? 0;
  const noise = (x, z) => (Math.sin(x * ns * 2.1 + 1.3) * Math.cos(z * ns * 1.7) + 0.5 * Math.sin((x + z) * ns * 3.3) + (T.dunes ? 0.9 * Math.abs(Math.sin((x * 0.6 + z) * ns * 2.4)) : 0)) * amp * 0.6;
  const shore = water.length ? Math.max(...water.map(w => w.y)) + 0.4 : -1e9;
  const base = (x, z) => Math.max(shore, hills(T, -x, z) + noise(x, z));
  const height = (x, z) => {
    let sw = 0, sy = 0, dn = 1e9, cap = 1e9;
    for (const [pi, i] of track.near(x, z, 4)) {
      const P = paths[pi], p = P.samples[i], d = Math.hypot(p.x - x, p.z - z), open = p.gap || p.struct === 'bridge';
      if (d < P.wall + 11) cap = Math.min(cap, p.y - (p.gap ? 15 : open ? 5 : T.roadFollows ? 0.35 : 0.9));
      if (open || i % 3) continue;
      const w = 1 / (d * d + 40) ** 1.6; sw += w; sy += w * p.y; dn = Math.min(dn, d - P.wall);
    }
    let h = base(x, z);
    if (sw) h = sy / sw + (h - sy / sw) * smooth(10, 95, dn);
    h = Math.min(h, cap);
    for (const r of rivers) for (let i = 1; i < r.pts.length; i++) { const d = segDist(x, z, r.pts[i - 1], r.pts[i]); if (d < r.width) h = Math.min(h, r.y - 3 + Math.max(0, d - r.width * 0.55) * 0.5); }
    for (const l of lakes) if (inPoly(-x, z, l.points)) h = Math.min(h, l.y - (l.ice ? 1 : 1.6));
    return h;
  };
  // 도로 위면 도로 높이, 아니면 지형 높이
  const surfaceY = (x, z) => { const h = height(x, z); for (const [pi, i] of track.near(x, z)) { const P = paths[pi], p = P.samples[i]; if (!p.gap && !p.struct && Math.hypot(p.x - x, p.z - z) < P.wall) return p.y - 0.03; } return h; };

  const B = track.minimap.bounds, PAD = 260, cell = Q.cell, W = Math.ceil((B.x1 - B.x0 + PAD * 2) / cell), H = Math.ceil((B.z1 - B.z0 + PAD * 2) / cell), ox = B.x0 - PAD, oz = B.z0 - PAD;
  const hs = new Float32Array((W + 1) * (H + 1));
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) hs[j * (W + 1) + i] = height(ox + i * cell, oz + j * cell);
  const gridY = (x, z) => { const u = Math.max(0, Math.min(W - 1.001, (x - ox) / cell)), v = Math.max(0, Math.min(H - 1.001, (z - oz) / cell)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, q = (m, n) => hs[(j + n) * (W + 1) + i + m]; return (q(0, 0) * (1 - a) + q(1, 0) * a) * (1 - b) + (q(0, 1) * (1 - a) + q(1, 1) * a) * b; };
  {
    const chunks = 5, H0 = (i, j) => hs[Math.max(0, Math.min(H, j)) * (W + 1) + Math.max(0, Math.min(W, i))];
    for (let cj = 0; cj < chunks; cj++) for (let ci = 0; ci < chunks; ci++) {
      const i0 = Math.floor(W * ci / chunks), i1 = Math.floor(W * (ci + 1) / chunks), j0 = Math.floor(H * cj / chunks), j1 = Math.floor(H * (cj + 1) / chunks), s = new Surf(), nor = new Float32Array((j1 - j0 + 1) * (i1 - i0 + 1) * 3); let k = 0;
      s.grid(j1 - j0, i1 - i0, (a, b) => {
        const i = i0 + b, j = j0 + a, x = ox + i * cell, z = oz + j * cell, nx = (H0(i - 1, j) - H0(i + 1, j)) / (2 * cell), nz = (H0(i, j - 1) - H0(i, j + 1)) / (2 * cell), L = Math.hypot(nx, 1, nz), steep = Math.hypot(nx, nz);
        nor.set([nx / L, 1 / L, nz / L], k); k += 3;
        return [[x, H0(i, j), z], [x, z], [1 - smooth(0.1, 1.2, steep) * 0.15, smooth(0.28, 0.85, steep), 0]];
      }, true);
      { const m = s.mesh(ground, { normals: nor }); m.renderOrder = 3; root.add(m); }
    }
    const far = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), mats.keep(new THREE.MeshStandardMaterial({ color: mix(look.weather.fog, T.ground, 0.35), roughness: 1 })));
    far.rotation.x = -Math.PI / 2; far.position.set((B.x0 + B.x1) / 2, (T.base ?? 0) - 12, (B.z0 + B.z1) / 2); root.add(far);
    if (id !== 'kaist') { // 멀리 안개에 잠긴 능선
      const s = new Surf(), R = Math.max(B.x1 - B.x0, B.z1 - B.z0) / 2 + 330, top = { jungle: 95, wasteland: 80, frozen: 46 }[id];
      s.grid(96, 6, (i, j) => { const a = i / 96 * 6.28319, q = j / 6, r = R + q * 260, h = (wave(i % 96 / 5, 3) * 0.6 + wave(i % 96 / 1.9, 4) * 0.4) * top * Math.sin(Math.min(1, q * 1.5) * Math.PI / 2) - 16; const x = far.position.x + Math.sin(a) * r, z = far.position.z + Math.cos(a) * r; return [[x, h + (T.base ?? 0), z], [x, z], [1, id === 'wasteland' ? 0.9 : 0.15, 0]]; }, true);
      root.add(s.mesh(ground, { receive: false }));
    }
  }

  // ---- 물 ----
  const wave3 = mats.tex('tex/snow_n.webp', { repeat: 1 / 7 }), wet = (c, o = {}) => mats.keep(new THREE.MeshStandardMaterial({ color: c, roughness: 0.16, metalness: 0.05, normalMap: wave3, normalScale: new THREE.Vector2(0.13, 0.13), side: THREE.DoubleSide, envMapIntensity: 0.6, ...o }));
  const calm = wet(id === 'kaist' ? '#3f6157' : '#4b6a5c', { transparent: true, opacity: 0.93 }), frost = wet('#a9c3d0', { roughness: 0.16, metalness: 0.12 });
  for (const l of lakes) {
    const s = new THREE.Shape(); for (let i = 0; i < l.points.length; i += 2) s.lineTo(-l.points[i], -l.points[i + 1]);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s), l.ice ? frost : calm); m.rotation.x = -Math.PI / 2; m.position.y = l.y; m.receiveShadow = true; root.add(m);
  }
  for (const r of rivers) {
    const s = new Surf(), D = []; for (let i = 1; i < r.pts.length; i++) for (let k = 0; k < 6; k++) D.push([0, 1].map(q => r.pts[i - 1][q] + (r.pts[i][q] - r.pts[i - 1][q]) * k / 6)); D.push(r.pts.at(-1));
    s.grid(D.length - 1, 1, (i, j) => { const a = D[Math.max(0, i - 1)], b = D[Math.min(D.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]), q = (j * 2 - 1) * r.width, x = D[i][0] - (b[1] - a[1]) / L * q, z = D[i][1] + (b[0] - a[0]) / L * q; return [[x, r.y, z], [x, z]]; }); root.add(s.mesh(calm));
  }
  if (water.some(w => !w.ice)) anim.push((dt, t) => { wave3.offset.set(t * 0.02, t * 0.035); });

  // ---- 도로 ----
  const pt = (P, i, d, y = 0) => { const p = P.samples[P.closed ? (i + P.N) % P.N : Math.max(0, Math.min(P.N - 1, i))]; return [p.x - Math.cos(p.h) * d, p.y + y, p.z + Math.sin(p.h) * d]; };
  const segs = P => (P.closed ? P.N : P.N - 1);
  const hole = (P, i) => { const a = P.samples[i], b = P.samples[(i + 1) % P.N]; return a.gap || b.gap; };
  // 지름길 포장은 본선 포장 위에 겹치지 않게 본선 폭 안에서는 그리지 않는다
  const inMain = (P, i, d) => { if (!P.index) return false; const q = pt(P, i, d); return !!track.covering(q[0], q[2], q[1], paths[0].wall - paths[0].half + 0.2, pi => pi !== 0); };
  const layer = o => mats.keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -o, polygonOffsetUnits: -o * 2 }));
  const strip = (g, P, d0, d1, y, color, skip) => { for (let i = 0; i < segs(P); i++) { if (hole(P, i) || skip?.(i)) continue; g.quad(pt(P, i, d0, y), pt(P, i, d1, y), pt(P, i + 1, d1, y), pt(P, i + 1, d0, y), color(i, P.samples[i])); } };
  /** 조건이 이어지는 구간들 [시작, 끝] */
  const runs = (P, ok) => { const out = []; let a = null; for (let i = 0; i <= segs(P); i++) { const on = i < segs(P) && ok(i); if (on && a === null) a = i; if (!on && a !== null) { out.push([a, i]); a = null; } } return out; };
  const road = new Map(), layers = new Map();
  const surf = (name, over) => { const k = `${name}${over}`; if (!road.has(k)) { const L = id === 'frozen' && name === 'wood' ? { ...SURFACE_LOOK.wood, tint: '#a9b6c2' } : SURFACE_LOOK[name]; layers.set(k, mats.road({ ...L, soft: !L.hard || over && !L.hard, layer: over ? 4 : 2, ...(id === 'wasteland' && name === 'dirt' ? { name: 'desertroad', rutColor: '#5a3524' } : {}) })); road.set(k, new Surf()); } return road.get(k); };
  const verge = new Surf(), paint = new Geo(), walk = new Surf(), curb = new Geo();
  for (const P of paths) {
    const h = P.half, w = P.wall, paved = p => PAVED.has(p.surface), main = P.def.surface ?? 'asphalt';
    const bridge = i => P.samples[i].struct === 'bridge';
    // 길섶: 길 쪽은 다져진 흙, 바깥은 지형과 같은 재질이라 경계가 드러나지 않는다
    const cols = P.index ? Math.ceil(w) * 2 : 8, sideOf = j => -w + j * 2 * w / cols;
    if (P.index) { for (let i = 0; i < segs(P); i++) for (let b = 0; b < cols; b++) if (!hole(P, i) && !inMain(P, i, sideOf(b + 0.5))) verge.grid(1, 1, (a, c) => { const d = sideOf(b + c), q = pt(P, i + a, d, -0.06); return [q, [q[0], q[2]], [0.95, 0, id === 'kaist' ? 0 : 1 - smooth(h * 0.7, w, Math.abs(d))]]; }); }
    else for (const [a, b] of runs(P, i => !hole(P, i) && !bridge(i))) verge.grid(b - a, cols, (i, j) => { const d = sideOf(j), q = pt(P, a + i, d, -0.06); return [q, [q[0], q[2]], [0.97, 0, id === 'kaist' ? 0 : 1 - smooth(h * 0.8, w, Math.abs(d))]]; });
    for (const s of [-1, 1]) for (const [a, b] of runs(P, i => !hole(P, i) && !bridge(i))) verge.grid(b - a, 2, (i, j) => { const q = pt(P, a + i, s * (w + j * 2.5), [-0.06, -1.3, -3.5][j]); return [q, [q[0], q[2]], [0.95, j * 0.35, 0]]; }, s < 0);
    const lay = (S, a, b, L, y, fade) => { const e = L.hard ? 0 : 0.9, D = L.hard ? [-h, h] : [-h - e, -h + 0.6, 0, h - 0.6, h + e], A = L.hard ? [1, 1] : [0, 1, 1, 1, 0], ds = P.ds; S.grid(b - a, D.length - 1, (i, j) => { const q = pt(P, a + i, D[j], y), f = fade ? Math.min(1, i / 3, (b - a - i) / 3) : 1; return [q, [q[0], q[2]], [1, 1, 1], [D[j], (a + i) * ds, Math.min(A[j], f)]]; }); };
    for (const [a, b] of runs(P, i => !hole(P, i) && !inMain(P, i, 0) && !(bridge(i) && P.samples[i].surface === 'wood'))) lay(surf(main, false), a, b, SURFACE_LOOK[main], 0);
    for (const k of new Set(P.samples.map(p => p.surface))) if (k !== main) for (const [a, b] of runs(P, i => P.samples[i].surface === k && !hole(P, i) && !inMain(P, i, 0) && !(id === 'jungle' && bridge(i)))) /* 정글 다리는 널빤지를 한 장씩 놓는다 */ lay(surf(k, true), a, b, SURFACE_LOOK[k], 0.012, true);
    if (P.index) continue; // 지름길에는 차선도 표시도 없다
    const faded = i => P.samples[i].surface === 'broken' && hash(i >> 3) > 0.5, line = look.line;
    if (id === 'kaist') for (const c of [-0.14, 0.14]) strip(paint, P, c - 0.055, c + 0.055, 0.02, () => look.centre, i => !paved(P.samples[i])); // 국내 도로의 황색 복선
    else strip(paint, P, -0.07, 0.07, 0.02, () => line, i => i % 6 > 2 || !paved(P.samples[i]) || faded(i));
    for (const s of [-1, 1]) {
      const c = s * (h - 0.5);
      strip(paint, P, c - 0.07, c + 0.07, 0.02, () => line, i => !paved(P.samples[i]) || (P.samples[i].surface === 'broken' && hash(i >> 2, s) > 0.55));
      if (!look.sidewalk) { strip(paint, P, s * h - 0.3, s * h + 0.3, 0.03, i => pal.kerb && look.kerb[i % 2], i => Math.abs(P.samples[i].k) < 0.016 || !paved(P.samples[i]) || bridge(i)); continue; }
      // 연석과 보도블록
      const ok = i => !hole(P, i) && !bridge(i);
      for (const [a, b] of runs(P, ok)) walk.grid(b - a, 2, (i, j) => { const q = pt(P, a + i, s * (h + 0.3 + j * (w - h - 0.75) / 2), 0.07); return [q, [s * j * (w - h - 0.75) / 2, (a + i) * P.ds], [1, 1, 1]]; }, s < 0);
      for (let i = 0; i < segs(P); i++) if (ok(i)) { const d0 = s * (h + 0.06), d1 = s * (h + 0.32), c2 = i % 2 ? '#bdbdb8' : '#c6c6c1', q = (a, b, c3, d) => (s > 0 ? curb.quad(a, b, c3, d, c2) : curb.quad(b, a, d, c3, c2)); q(pt(P, i, d0, 0.1), pt(P, i, d1, 0.1), pt(P, i + 1, d1, 0.1), pt(P, i + 1, d0, 0.1)); q(pt(P, i, d0, -0.05), pt(P, i, d0, 0.1), pt(P, i + 1, d0, 0.1), pt(P, i + 1, d0, -0.05)); }
    }
  }
  { const m = verge.mesh(ground); m.renderOrder = 2; root.add(m); } for (const [k, s] of road) if (s.pos.length) { const m = s.mesh(layers.get(k), { road: true }); m.renderOrder = k.endsWith('true') ? 2 : 1; root.add(m); }
  if (walk.pos.length) { const m = mats.pbr('paving', { size: 1.5, side: THREE.DoubleSide }); root.add(walk.mesh(m)); root.add(curb.mesh(mats.pbr('concrete', { size: 2.5, side: THREE.DoubleSide }), { cast: false, receive: true })); }
  const add = (g, m, o) => root.add(g.mesh(m, { cast: false, receive: true, ...o }));
  if (paint.pos.length) { const m = add(paint, layer(5)); void m; }

  // ---- 코스 가장자리: 부딪히는 선(wall)은 그대로이고 겉모습만 바뀐다 ----
  const steel = mats.keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.7, side: THREE.DoubleSide }));
  const edges = new Map(), bag = (k, mat) => { if (!edges.has(k)) edges.set(k, [new Surf(), mat]); return edges.get(k)[0]; }, rail = new Geo(), posts = {}, bushes = [], ferns = [], post = (type, P, i, d, y = 0, k = 1, ry = 0) => { const q = pt(P, i, d, y); (posts[type] ??= []).push({ x: q[0], y: q[1], z: q[2], ry: P.samples[i % P.N].h + ry, k }); };
  const hedgeTex = (() => { const m = mats.pbr('hedge', { size: 1.4, color: '#e6e8c8', rough: 0.95, bump: 1.1, side: THREE.DoubleSide }); return m; })();
  // 절벽형: 높이 [최소, 최대], 폭, 거칠기. 재질은 지형 셰이더를 그대로 써서 땅과 이어진다
  const CLIFF = { rock: [2.6, 11, 15, 1.5], mossrock: [2.4, 7, 11, 1.1], icerock: [3, 8, 11, 1.3] };
  for (const P of paths) for (const s of [-1, 1]) {
    const w = P.wall, far = i => (pi, k) => pi === P.index && (Math.abs(k - i) < 14 || (P.closed && Math.abs(k - i) > P.N - 14));
    const clear = i => { const a = pt(P, i, s * w), b = pt(P, i + 1, s * w); return !track.covering(a[0], a[2], a[1], 0.3, far(i)) && !track.covering(b[0], b[2], b[1], 0.3, far(i)); };
    const typeOf = i => P.samples[i].edge ?? P.edge, good = Array.from({ length: segs(P) }, (_, i) => !hole(P, i) && P.samples[i].struct !== 'tunnel' && clear(i));
    for (const type of new Set(P.samples.map((_, i) => typeOf(i)))) {
      const list = runs(P, i => good[i] && typeOf(i) === type), k0 = P.index * 7 + s;
      for (const [a, b] of list) {
        const n = b - a, S = i => (a + i) * P.ds, ends = i => Math.min(1, Math.min(i, n - i) / 4 + 0.12);
        if (CLIFF[type]) {
          const [lo, hi, wide, rough] = CLIFF[type], R = 9;
          // 다른 길과 겹치지 않는 폭까지만 넓힌다
          const room = Array.from({ length: n + 1 }, (_, i) => { for (let o = 3; o <= wide; o += 3) { const q = pt(P, a + i, s * (w + o)); if (track.covering(q[0], q[2], q[1], 3, far(a + i))) return Math.max(1.5, o - 3); } return wide; });
          for (let t = 0; t < 2; t++) for (let i = 1; i < n; i++) room[i] = Math.min(room[i], room[i - 1] + 1.5, room[i + 1] + 1.5); for (let i = n - 1; i >= 0; i--) room[i] = Math.min(room[i], room[i + 1] + 1.5);
          bag('cliff', ground).grid(n, R, (i, j) => {
            const q = j / R, big = wave(S(i) / 26, k0 + 9), h = (lo + (hi - lo) * big ** 1.3) * ends(i) * Math.min(1, room[i] / 7), shelf = type === 'rock' ? Math.floor(q * 4 + wave(S(i) / 9, k0) * 0.9) / 4 : q;
            const up = j === 0 ? -0.3 : h * (q < 0.7 ? Math.sin(Math.min(1, q / 0.62) * Math.PI / 2) : 1 - ((q - 0.7) / 0.3) ** 1.6 * 1.25), out = j === 0 ? 0 : room[i] * (q < 0.62 ? (0.28 * q * 0.5 + 0.72 * shelf * 0.5) : 0.3 + (q - 0.62) / 0.38 * 0.7), nz = (wave2(S(i) / 3.1, j * 0.9, k0) - 0.35) * rough * (j ? 1 : 0.35);
            const p = pt(P, a + i, s * (w + Math.max(0.02, out + nz * Math.min(1, room[i] / 6))), up + (j && j < R ? (wave2(S(i) / 2.3, j * 1.7, k0 + 3) - 0.5) * rough * 0.7 * ends(i) : 0)); return [p, [p[0], p[2]], [0.8 + wave2(S(i) / 5, j, 2) * 0.3, type === 'mossrock' ? 0.72 : type === 'icerock' ? (q > 0.55 ? 0.3 : 0.85) : 1, 0]];
          }, s < 0);
        } else if (type === 'hedge') {
          const pr = [[-0.32, 0], [-0.36, 0.45], [-0.28, 0.8], [0.02, 0.94], [0.45, 0.92], [0.72, 0.7], [0.75, -0.4]];
          bag('hedge', hedgeTex).grid(n * 2, 6, (i, j) => { const f = i / 2, i0 = a + Math.floor(f), fr = f - Math.floor(f), d = s * (w + pr[j][0] + (wave2(f * 1.9, j, k0) - 0.5) * 0.16), y = pr[j][1] + (j && j < 6 ? (wave2(f * 2.3, j * 1.3, k0 + 1) - 0.5) * 0.18 : 0), A = pt(P, i0, d, y), C = pt(P, Math.min(a + n, i0 + 1), d, y), p = A.map((v, c) => v + (C[c] - v) * fr), g = 0.45 + j * 0.09 + wave2(f, j, 5) * 0.2; return [p, [f * P.ds, j * 0.35], [g * 0.82, g, g * 0.6]]; }, s < 0);
        } else if (type === 'snowbank' || type === 'flags') {
          const big = type === 'flags' ? 0.35 : 1, pr = [[-0.9, -0.05], [-0.25, 0.32], [0.35, 0.8], [1.2, 1.05], [2.3, 0.72], [3.6, -0.6]];
          bag('bank', ground).grid(n, 5, (i, j) => { const k = big * (0.55 + wave(S(i) / 11, k0) * 0.9) * ends(i), p = pt(P, a + i, s * (w + pr[j][0] + (wave2(S(i) / 3, j, k0) - 0.5) * 0.35), pr[j][1] * (j === 5 ? 1 : k)); return [p, [p[0], p[2]], [1, 0, j < 1 ? 0.5 : j === 1 ? 0.28 : 0]]; }, s < 0);
          if (type === 'flags') for (let i = a; i < b; i += 5) post('flag', P, i, s * w);
        } else if (type === 'bush' || type === 'root') {
          bag('bank', ground).grid(n, 3, (i, j) => { const p = pt(P, a + i, s * (w + [-0.5, 0.3, 1.5, 3][j]), [-0.05, 0.35 + wave(S(i) / 4, k0) * 0.45, 0.55, -1][j] * (j ? ends(i) : 1)); return [p, [p[0], p[2]], [0.9, type === 'root' ? 0.5 : 0.15, j < 2 ? 0.45 : 0]]; }, s < 0);
          for (let i = a; i < b; i++) for (let c = 0; c < 2; c++) { const q = pt(P, i, s * (w + 0.45 + hash(i, c + k0) * 1.9), 0.15); (c && hash(i, 3) > 0.5 ? ferns : bushes).push({ x: q[0], y: q[1], z: q[2], ry: hash(i, c) * 6, k: 0.75 + hash(i, c + 4) * 0.7 }); }
          if (type === 'root') for (let i = a; i < b; i += 4) post('root', P, i, s * (w + 0.1), 0.1, 0.8 + hash(i) * 0.5, 0.3);
        } else if (type === 'log') { const on = i => !(id === 'jungle' && P.samples[i].struct === 'bridge'); for (let i = a; i < b; i += 2) if (on(i)) post('timber', P, i, s * (w + 0.05), 0.35); for (let i = a; i < b; i += 2) if (on(i)) post('timberpost', P, i, s * (w + 0.1)); }
        else if (type === 'rail') {
          // W자 단면 가드레일
          const pr = [[0, 0.42], [-0.09, 0.5], [0, 0.58], [0, 0.63], [-0.09, 0.71], [0, 0.8]]; bag('rail', steel).grid(n, 5, (i, j) => { const p = pt(P, a + i, s * (w + pr[j][0]), pr[j][1]); return [p, [0, 0], [0.62, 0.66, 0.7]]; }, s < 0);
          for (let i = a; i < b; i += 2) post('railpost', P, i, s * (w + 0.13));
        } else if (type === 'truss') {
          for (let i = a; i < b; i++) for (const [y, t] of [[0.45, 0.16], [1.1, 0.16], [4.6, 0.34], [0, 0.4]]) { const o = 0.14, q = (d, e) => [pt(P, i, s * (w + d), e), pt(P, i + 1, s * (w + d), e)]; const [A, A2] = q(-o, y), [C, C2] = q(-o, y + t), [E, E2] = q(o, y + t), [F, F2] = q(o, y), c = '#8d8580'; rail.quad(A, A2, C2, C, c).quad(C, C2, E2, E, c).quad(F2, F, E, E2, c).quad(A2, A, F, F2, c); }
          for (let i = a; i < b; i += 3) post('trusspost', P, i, s * w);
        } else if (type === 'ruin') {
          bag('ruin', mats.pbr('plaster', { size: 5, color: '#c9ad8e', side: THREE.DoubleSide })).grid(n * 2, 5, (i, j) => { const f = i / 2, h = 0.5 + 3.4 * wave(Math.floor(f / 1.5) * 0.37, k0) * (hash(Math.floor(f / 3), k0) > 0.22 ? 1 : 0.15), pr = [[0, 0], [0, 0.5], [0, 1], [0.45, 1], [0.45, 0.4], [0.45, -0.5]], i0 = a + Math.floor(f), fr = f - Math.floor(f), d = s * (w + pr[j][0]), y = pr[j][1] * h, A = pt(P, i0, d, y), C = pt(P, Math.min(a + n, i0 + 1), d, y), p = A.map((v, c) => v + (C[c] - v) * fr); return [p, [f * P.ds, j > 2 ? h + 0.4 * (j - 2) : pr[j][1] * h], [0.95, 0.9, 0.85]]; }, s < 0);
        } else if (type === 'scrap') {
          for (let i = a; i < b; i++) post(hash(i, k0) > 0.72 ? 'tyres' : 'sheet', P, i, s * (w + 0.15), 0, 0.85 + hash(i, 6) * 0.45, hash(i, 7) * 0.3 - 0.15);
        } else if (type === 'bollard') for (let i = a; i < b; i++) if (i % 3 === 0) post('bollard', P, i, s * w);
      }
    }
  }
  for (const [k, [s, m]] of edges) root.add(s.mesh(m, { cast: k !== 'bank' }));
  if (rail.pos.length) add(rail, mats.pbr('rust', { size: 3, color: '#c9a99c', rough: 0.7, metal: 0.4, side: THREE.DoubleSide }), { cast: true });
  const rust = mats.pbr('rust', { size: 2, rough: 0.75, metal: 0.35 }), timber = mats.pbr('bark', { size: 1.8 });
  const POST = {
    flag: [g => g.cyl(0.035, 0.035, 1.9, '#31383f', 0, 0.95, 0, [0, 0, 0], 6).box(0.02, 0.34, 0.5, '#c9502c', 0, 1.65, -0.26)], railpost: [g => g.box(0.08, 1.1, 0.14, '#868d93', 0, 0.28, 0), steel],
    trusspost: [g => g.box(0.24, 4.9, 0.26, '#a8897c', 0, 2.3, 0).box(0.14, 7.3, 0.14, '#a8897c', 0, 2.5, 3, 0.9).box(0.03, 0.6, 0.7, '#8f7468', 0.13, 4.5, 0), rust], bollard: [g => g.cyl(0.09, 0.1, 0.85, '#c9562c', 0, 0.42, 0, [0, 0, 0], 12).cyl(0.095, 0.095, 0.12, '#e9e9e4', 0, 0.62, 0, [0, 0, 0], 12)],
    root: [g => g.cyl(0.16, 0.24, 4.4, '#b9a58c', 0, 0.3, 0, [1.45, 0, 0.1], 8).cyl(0.1, 0.16, 3, '#b9a58c', 0.3, 0.5, 0.4, [1.2, 0.3, 0], 7), timber], timber: [g => g.cyl(0.19, 0.19, 4.2, '#c2ab90', 0, 0.3, 2, [Math.PI / 2, 0, 0], 10), timber], timberpost: [g => g.cyl(0.13, 0.15, 1.5, '#c2ab90', 0.1, 0.35, 0, [0, 0, 0], 9), timber],
    sheet: [g => g.box(0.06, 1.7, 2.3, '#d9c4b6', 0, 0.75, 0, 0, 0, 0.06).box(0.12, 0.1, 2.3, '#a08a7c', -0.06, 1.2, 0).box(0.12, 0.1, 2.3, '#a08a7c', -0.06, 0.4, 0).box(0.1, 2.1, 0.1, '#8b7668', 0.1, 0.9, 1.05), rust], tyres: [g => { for (let i = 0; i < 3; i++) for (const z of [-0.5, 0.5]) g.add(new THREE.TorusGeometry(0.34, 0.16, 8, 18), '#232221', [0.2, 0.17 + i * 0.3, z], [Math.PI / 2, 0, 0]); return g; }],
  };
  for (const [k, l] of Object.entries(posts)) root.add(instances(POST[k][0](new Geo()).build({ smooth: 0.7 }), l, { cast: k !== 'railpost' && k !== 'bollard', material: POST[k][1] ?? LOWPOLY, cell: 120, range: [0, 420] }));
  const plant = (type, list, o) => { const g = vegetation(type, list, o); if (g) root.add(g); };
  plant('bush', bushes, { range: Math.max(150, Q.near * 1.5), cast: false, tint: ['#d8d8b8', '#bcc79a', '#a9b88c'] }); plant('fern', ferns, { range: 90, cast: false });

  // ---- 다리와 터널 ----
  for (const P of paths) for (let i = 0; i < segs(P); i++) {
    const p = P.samples[i];
    if (p.struct === 'bridge' && i % 7 === 0) { const g = new Geo(), low = height(p.x, p.z) - 2, h = Math.max(1, p.y - low), wood = id === 'jungle'; for (const s of [-1, 1]) wood ? g.cyl(0.34, 0.42, h, '#cdb89c', s * (P.wall - 1), -h / 2 - 0.4, 0, [0, 0, 0], 12) : g.box(1.3, h, 1.3, '#b9bec2', s * (P.wall - 1.2), -h / 2 - 0.9, 0); g.box(P.wall * 2 + 0.6, 0.7, 0.9, '#b9a68e', 0, -0.5, 0); const m = new THREE.Mesh(g.build({ smooth: 0.6 }), wood ? timber : mats.pbr('concrete', { size: 3 })); m.castShadow = true; m.position.set(p.x, p.y, p.z); m.rotation.y = p.h; root.add(m); }
  }
  for (const P of paths) for (const [a, b] of runs(P, i => P.samples[i].struct === 'bridge')) { const s = new Surf(), w = P.wall; s.grid(b - a, 3, (i, j) => { const p = pt(P, a + i, [-w, -w, w, w][j], [-0.5, -0.11, -0.11, -0.5][j]); return [p, [[-w, -w - 0.5, w, w + 0.5][j], (a + i) * P.ds], [0.8, 0.78, 0.75]]; }); root.add(s.mesh(mats.pbr(id === 'jungle' ? 'planks' : 'snow', { size: 3, side: THREE.DoubleSide, ...(id === 'jungle' ? { color: '#4a4036' } : {}) }), { cast: true })); }
  for (const P of paths) for (const [a, b] of runs(P, i => P.samples[i].struct === 'bridge')) (id === 'jungle' ? ropeBridge : snowBridge)({ root, pt, mats, P, a, b });
  for (const P of paths) for (const t of P.def.structures ?? []) if (t.type === 'tunnel') {
    const a = Math.round(P.sOf(t.from) / P.ds), b = Math.round(P.sOf(t.to) / P.ds), w = P.wall, inner = new Surf(), out = new Surf();
    const arch = [[-w, -0.5], [-w, 3.4], [-w * 0.86, 5.1], [-w * 0.62, 6.4], [-w * 0.3, 7.2], [0, 7.4], [w * 0.3, 7.2], [w * 0.62, 6.4], [w * 0.86, 5.1], [w, 3.4], [w, -0.5]], mound = [[-36, -6], [-25, 7], [-15, 12.5], [-9, 15.5], [-4, 17.5], [0, 18.2], [5, 17.4], [10, 15], [16, 12], [26, 7], [36, -6]];
    inner.grid(b - a, 10, (i, j) => [pt(P, a + i, ...arch[j]), [j * 2.1, (a + i) * P.ds], [0.42, 0.43, 0.45]], true);
    out.grid(b - a, 10, (i, j) => { const q = pt(P, a + i, mound[j][0] + (wave2(i * 0.5, j, 4) - 0.5) * 3, mound[j][1] + (j % 10 ? (wave2(i * 0.45, j * 1.3, 8) - 0.5) * 4.5 : 0)); return [q, [q[0], q[2]], [1, 0.15 + wave2(i * 0.4, j, 6) * 0.75, 0]]; });
    for (const [k, f] of [[a, 1], [b, -1]]) { const e = new Surf(); e.grid(1, 10, (i, j) => { const q = pt(P, k, ...(i ? mound[j].map(v => v * 0.99) : arch[j])); return [q, [q[0], q[1]], [0.95, i ? 0.25 : 1, 0]]; }, f < 0); root.add(e.mesh(ground, { cast: true })); const c = new Geo(); for (let j = 1; j < 11; j++) { const A = arch[j - 1], C = arch[j], o = 1.13, q = (p, m, z) => pt(P, k + z, p[0] * m, p[1] * (m > 1 ? 1.1 : 1)); for (const z of [-f]) c.quad(q(A, 1, z), q(C, 1, z), q(C, o, z), q(A, o, z), '#c9ced2').quad(q(A, o, z), q(C, o, z), q(C, o, 0), q(A, o, 0), '#b6bcc1'); } add(c, mats.pbr('concrete', { size: 3, side: THREE.DoubleSide }), { cast: true }); }
    root.add(inner.mesh(mats.pbr('concrete', { size: 4, side: THREE.DoubleSide, rough: 0.8 }))); root.add(out.mesh(ground, { cast: true }));
    const lights = new Geo(); for (let i = a + 3; i < b; i += 5) for (const s of [-1, 1]) lights.box(0.3, 0.1, 1.6, '#ffe2ae', ...pt(P, i, s * w * 0.42, 6.75), 0, P.samples[i].h, 0); root.add(new THREE.Mesh(lights.build(), mats.keep(new THREE.MeshBasicMaterial({ vertexColors: true }))));
  }

  // ---- 빈 자리 검사용 점유 격자 (건물, 샛길, 물, 터널) ----
  const occ = new Set(), key = (x, z) => `${Math.round(x / 4)},${Math.round(z / 4)}`;
  const fill = (x, z, r) => { for (let i = -r; i <= r; i += 3) for (let j = -r; j <= r; j += 3) occ.add(key(x + i, z + j)); };
  const wetAt = (x, z) => lakes.some(l => inPoly(-x, z, l.points)) || rivers.some(r => r.pts.some((p, i) => i && segDist(x, z, r.pts[i - 1], p) < r.width + 2));
  const roadGap = (x, z, r = 1) => { let m = 1e9; for (const [pi, i] of track.near(x, z, r)) { const P = paths[pi], p = P.samples[i]; m = Math.min(m, Math.hypot(p.x - x, p.z - z) - P.wall - (p.struct === 'tunnel' ? 34 : 0)); } return m; };

  // ---- 샛길: 코스와 만나는 곳은 교차로가 되고, 차단물로 막혀 있음을 보인다 ----
  const onRoad = (x, z) => track.near(x, z).some(([pi, i]) => Math.hypot(paths[pi].samples[i].x - x, paths[pi].samples[i].z - z) < paths[pi].half - 0.6);
  const sides = new Geo(), bar = [];
  for (const [w, flat] of deco.roads ?? []) {
    const line = []; for (let i = 0; i < flat.length; i += 2) line.push([-flat[i], flat[i + 1]]);
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 2)), nx = (b[1] - a[1]) / L * w, nz = -(b[0] - a[0]) / L * w;
      let was = null;
      for (let k = 0; k < n; k++) {
        const [p, q] = [k / n, (k + 1) / n].map(f => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]), near = roadGap(...p) < 0;
        const c = [[p, -1], [q, -1], [q, 1], [p, 1]].map(([v, s]) => { const x = v[0] + nx * s, z = v[1] + nz * s, y = surfaceY(x, z); return [x, roadGap(x, z) < 0 ? y + (look.sidewalk ? 0.11 : -0.02) : Math.max(y, gridY(x, z)) + 0.05, z]; });
        if (onRoad((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)) { was = near; continue; }
        const ys = c.map(v => v[1]); if (Math.max(...ys) - Math.min(...ys) > 0.45 + w * 0.12) { was = near; continue; } // 길가 둑에 비스듬히 걸치는 조각은 그리지 않는다
        sides.quad(...c, '#ffffff');
        if (!near) fill(...p, w);
        if (was !== null && was !== near && L > 12) bar.push({ x: p[0], y: surfaceY(...p), z: p[1], ry: Math.atan2(b[0] - a[0], b[1] - a[1]) });
        was = near;
      }
    }
  }
  if (sides.pos.length) { const k = id === 'kaist' ? 'asphalt' : id === 'wasteland' ? 'desertroad' : id === 'frozen' ? 'snowroad' : 'dirt', m = mats.keep(mats.pbr(k, { size: 5, side: THREE.DoubleSide, rough: 0.92 }).clone()); m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2; add(sides, m); }
  if (bar.length) root.add(instances(prefab(OBSTACLE_PROPS, 'barricade', pal), bar.filter(b => roadGap(b.x, b.z) > -1.5 && roadGap(b.x, b.z) < 9), { cast: false }));

  // ---- 건물 (KAIST: 실제 외곽선) ----
  const ctx = { root, track, mats, height: gridY, roadGap, fill, occ, key, wetAt, pt, anim, lakes, rnd };
  const planted = {}; if (deco.buildings) { buildings(ctx, deco.buildings); campus(ctx, deco); Object.assign(planted, grounds(ctx)); }
  const zebra = new Geo();
  for (const [e, n] of deco.crossings ?? []) {
    let best = null; for (const [pi, i] of track.near(-e, n)) { const p = paths[pi].samples[i], d = Math.hypot(p.x + e, p.z - n); if (pi === 0 && (!best || d < best[1])) best = [i, d]; }
    if (!best || best[1] > 7 || track.blockers.some(b => Math.abs(b.s - best[0] * paths[0].ds) < 6)) continue;
    const half = paths[0].half - 0.55; for (let d = -half; d < half - 0.3; d += 0.95) zebra.quad(pt(paths[0], best[0], d, 0.03), pt(paths[0], best[0], d + 0.48, 0.03), pt(paths[0], best[0] + 2, d + 0.48, 0.03), pt(paths[0], best[0] + 2, d, 0.03), '#e4e2da');
    for (const [k, c] of [[-2.5, -1], [4, 1]]) { const i = best[0] + Math.round(k / 2); zebra.quad(pt(paths[0], i, c < 0 ? 0.3 : -half, 0.03), pt(paths[0], i, c < 0 ? half : -0.3, 0.03), pt(paths[0], i + 0.999 | 0, c < 0 ? half : -0.3, 0.03), pt(paths[0], i + 0.999 | 0, c < 0 ? 0.3 : -half, 0.03), '#e4e2da'); }
  }
  if (zebra.pos.length) add(zebra, layer(6));

  // ---- 흩뿌리는 장식 ----
  const M = paths[0], spots = (s, want, big) => {
    const list = [];
    for (let t = 0; t < want * 8 && list.length < want; t++) {
      let x, z;
      if (s.area) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * s.area[2]; x = -s.area[0] + Math.sin(a) * r; z = s.area[1] + Math.cos(a) * r; }
      else { const P = rnd() < 0.85 ? M : paths[Math.floor(rnd() * paths.length)], q = track.at(P.index, rnd() * P.length, (rnd() < 0.5 ? -1 : 1) * (P.wall + s.min + rnd() ** 1.7 * (s.max - s.min))); x = q.x; z = q.z; }
      const k = s.scale[0] + rnd() * (s.scale[1] - s.scale[0]);
      if (roadGap(x, z, big > 10 ? 3 : 1) < Math.max(s.min, big * k * 1.05) || occ.has(key(x, z)) || wetAt(x, z)) continue;
      if (big > 3) fill(x, z, big * k);
      list.push({ x, y: gridY(x, z) - 0.15, z, ry: rnd() * 6.283, k });
    }
    return list;
  };
  /** 스캔 모델(CC0)을 인스턴스로. size는 가장 긴 변의 미터 */
  const scan = (names, list, { size = 1, tint, cold, cast = true, range = [0, 420], sink = 0.12 } = {}) => names.forEach((name, n) => { const mine = list.filter((_, i) => i % names.length === n); if (mine.length) mats.model(name).then(parts => { if (!parts.length) return; parts.forEach((p, j) => { const L = mine.filter((_, i) => i % parts.length === j); if (!L.length) return; const b = p.geo.boundingBox, d = Math.max(b.max.x - b.min.x, b.max.y, b.max.z - b.min.z), g = p.geo; if (!g.userData.unit) { g.scale(1 / d, 1 / d, 1 / d); g.userData.unit = true; } let m = cold ? snowy(mats, p.mat) : p.mat; if (tint && !cold) { m = mats.keep(p.mat.clone()); m.color.set(tint); } root.add(instances(g, L.map(q => ({ ...q, k: q.k * size, y: q.y - q.k * size * sink, sy: 0.8 + hash(q.x) * 0.5 })), { material: m, cast, receive: true, cell: 110, range })); }); }); });
  /** 버려진 차: 녹슨 차와 덮개를 씌운 차 */
  const rusty = () => mats.model('parked').then(ps => { if (!ps.length) return null; const m = mats.keep(ps[0].mat.clone()); m.color.set('#a5623c'); m.roughness = 0.95; m.envMapIntensity = 0.4; return [ps[0].geo, m]; });
  const junk = L => { rusty().then(r => r && root.add(instances(r[0], L.filter((_, i) => i % 2), { material: r[1], receive: true, cell: 120, range: [0, 380] }))); mats.model('covered_car').then(ps => ps.forEach(p => { if (p.geo.boundingBox.max.z - p.geo.boundingBox.min.z > 2) root.add(instances(p.geo, L.filter((_, i) => !(i % 2)).map(q => ({ ...q, y: q.y + 0.1 })), { material: p.mat, receive: true, cell: 120, range: [0, 380] })); })); };
  const ROCKS = ['namaqualand_boulder_03', 'namaqualand_boulder_04', 'namaqualand_boulder_06'];
  // 폭포 앞은 길에서 보이게 비워 둔다
  for (const [type, e, n, rot] of deco.placed ?? []) if (type === 'waterfall') { const a = rot * Math.PI / 180; for (let d = 0; d < 80; d += 5) fill(-e - Math.sin(a) * d, n - Math.cos(a) * d, 13); }
  // 길가의 큰 폭포. 달려오는 쪽을 바라보게 세우고, 벼랑이 서는 자리와 그 앞을 비운다
  const falls = (look.falls ?? []).map(f => { const s = M.sOf(f.p), q = track.at(0, s, f.side * (M.wall + f.d)), o = track.at(0, s - f.look, 0), a = Math.atan2(q.x - o.x, q.z - o.z); for (let d = -34; d < 26; d += 4) for (let e = -44; e <= 26; e += 6) { const x = q.x + Math.sin(a) * d + Math.cos(a) * e, z = q.z + Math.cos(a) * d - Math.sin(a) * e; if (d > -16 || Math.abs(e) < 16) fill(x, z, 4); } const w = buildFalls(mats, { puff: mats.cloudTex ??= mats.keep(cloud()), ...f.size }); w.g.position.set(q.x, track.at(0, s, 0).y - 0.35, q.z); w.g.rotation.y = a; root.add(w.g); anim.push(w.update); for (const o of w.green) { const x = q.x + Math.cos(a) * o.u + Math.sin(a) * o.v, z = q.z - Math.sin(a) * o.u + Math.cos(a) * o.v; if (o.y === null && roadGap(x, z) < 3) continue; (planted[o.big ? 'broadleaf' : 'bush'] ??= []).push({ x, y: o.y === null ? gridY(x, z) - 0.2 : w.g.position.y + o.y, z, ry: o.u * 7, k: o.big ? o.k : o.k * 1.6 }); } return { x: q.x, y: w.g.position.y, z: q.z }; });
  const trees = planted; // 종류마다 한 번에 심어 드로우콜을 아낀다
  if (look.avenue) for (const [type, every, off, k] of look.avenue) {
    const L = []; for (const P of paths) for (const s of [-1, 1]) for (let q = every * (s > 0 ? 0.5 : 0.1); q < P.length; q += every) { const p = track.at(P.index, q + (hash(q, s) - 0.5) * 3, s * (P.wall + off)); if (p.struct || roadGap(p.x, p.z) < off - 0.4 || occ.has(key(p.x, p.z)) || wetAt(p.x, p.z) || hash(q, s + 4) < 0.14) continue; fill(p.x, p.z, 3); L.push({ x: p.x, y: gridY(p.x, p.z) - 0.1, z: p.z, ry: hash(q) * 6, k: k[0] + hash(q, 2) * (k[1] - k[0]) }); }
    (trees[type] ??= []).push(...L);
  }
  for (const s of deco.scatter ?? []) {
    if (s.type === 'peak') continue;
    const big = { mesa: 15, ruin: 5, hut: 4, cabin: 5, giant: 2.6, pylon: 2, wreckage: 1.6 }[s.type] ?? 0.8, list = spots(s, Math.round(s.count * (big > 1 ? 1 : Q.density)), big);
    if (s.type === 'mesa') { for (let v = 0; v < 3; v++) { const L = list.filter((_, i) => i % 3 === v); root.add(instances(mesa(v), L.map(p => ({ ...p, sx: 0.93, sz: 0.93 })), { material: mats.pbr('redrock', { size: 15, color: '#cfc4bc', bump: 1.6 }), receive: true })); }
      // 둘레에 스캔한 절벽을 층층이 세운다. 안쪽 기둥은 절벽 사이 빈틈을 메우는 속이다
      const faces = []; list.forEach((p, i) => { const v = i % 3, H = [25, 19, 31][v] * p.k + 7, R = [15, 17, 11.5][v] * p.k, s = R * 1.75 / 20, h = 7.2 * s * 0.84, n = Math.max(2, Math.ceil(H / h)); for (let t = 0; t < n; t++) { const r = R * (0.84 - t / n * 0.27); for (let c = 0; c < 5; c++) { const a = (c + t * 0.5) / 5 * 6.2832 + hash(i, t) * 0.5; faces.push({ x: p.x + Math.sin(a) * r, y: p.y - 9 + t * H / n * 0.95, z: p.z + Math.cos(a) * r, ry: a, k: s * (1 - t / n * 0.22), sy: H / n / (7.2 * s) * 1.3 }); } } });
      mats.model('namaqualand_cliff_02').then(ps => { if (!ps.length) return; const m = mats.keep(ps[0].mat.clone()); m.color.set('#dc9a78'); m.side = THREE.DoubleSide; root.add(instances(ps[0].geo, faces, { material: m, cast: false, receive: true, cell: 90, range: [0, 320] })); });
      continue; }
    if (s.type === 'redrock') { scan(ROCKS, list, { size: 2.7, tint: '#d98c66' }); continue; }
    if (s.type === 'snowrock') { scan(ROCKS, list, { size: 2.9, cold: true }); continue; }
    if (s.type === 'icecrystal') { scan(ROCKS, list, { size: 1.2, tint: '#a9bccb' }); continue; }
    if (s.type === 'moss') { scan(['rock_moss_set_01', ...ROCKS], list, { size: 2.6, tint: '#a3b08a' }); continue; }
    if (s.type === 'wreckage') { const L = list.map((p, i) => ({ ...p, y: p.y - 0.25 - hash(i) * 0.3, rz: (hash(i, 2) - 0.5) * 0.4, rx: (hash(i, 3) - 0.5) * 0.2 })); junk(L); scan(['old_tyre'], list.flatMap((p, i) => [0, 1].map(k => ({ ...p, x: p.x + Math.cos(i + k * 2) * 2.6, z: p.z + Math.sin(i + k * 2) * 2.6, k: 1 }))).map(p => ({ ...p, y: gridY(p.x, p.z) })), { size: 0.85, range: [0, 130], sink: 0 }); continue; }
    if (['broadleaf', 'cherry', 'snowpine', 'giant', 'palm', 'fern', 'bush', 'shrub'].includes(s.type)) { (trees[s.type] ??= []).push(...list); continue; }
    const L = PROP_LOOK[s.type]; root.add(instances(prefab(PROPS, s.type, {}, L?.[2] ?? 0), list, { material: L ? mats.pbr(L[0], { size: L[1] }) : LOWPOLY, receive: true, cell: 160, range: [0, 520] }));
  }
  if (id === 'wasteland') { (trees.quiver ??= []).push(...spots({ min: 4, max: 90, scale: [0.6, 1.25] }, Math.round(120 * Q.density), 0.8)); (trees.shrub ??= []).push(...spots({ min: 1.5, max: 60, scale: [0.5, 1.1] }, Math.round(420 * Q.density), 0.5)); }
  for (const [type, list] of Object.entries(trees)) plant(type, list, { tint: type === 'shrub' && id === 'wasteland' ? ['#e6c39a', '#d9b184', '#cfc09a'] : type === 'snowpine' ? ['#ffffff', '#dfe8f0', '#f4f6f6'] : ['#ffffff', '#eef0d8', '#dfe5c6', '#f6ecc9'] });
  if (look.grass && Q.grass) { const s = look.grass, list = spots({ min: id === 'kaist' ? 1.4 : 0.4, max: id === 'kaist' ? 26 : 38, scale: s.scale }, Math.round(s.count * Q.grass), 0.3); plant(s.type ?? 'grass', list, { range: 62, cast: false, tint: s.color }); }
  if (deco.lamps) { const l = []; for (let s = 20, i = 0; s < M.length - 10; s += deco.lamps.every, i++) { const d = (i % 2 ? 1 : -1) * (M.wall + 0.9), q = track.at(0, s, d); if (!q.struct && roadGap(q.x, q.z) > 0.3) l.push({ x: q.x, y: q.y - 0.1, z: q.z, ry: q.h + (d > 0 ? Math.PI : 0) }); } root.add(instances(prefab(PROPS, deco.lamps.type), l, { material: LOWPOLY })); }

  for (const [type, e, n, rot, k] of deco.placed ?? []) {
    const y = gridY(-e, n);
    if (type === 'waterfall') { const w = buildFalls(mats, { puff: mats.cloudTex ??= mats.keep(cloud()), tall: 23, wide: 10 }); w.g.position.set(-e, y - 0.5, n); w.g.rotation.y = rot * Math.PI / 180; root.add(w.g); anim.push(w.update); falls.push({ x: -e, y, z: n }); continue; }
    if (type === 'parked' || roadGap(-e, n) < 0.5) continue; // 주차된 차는 campus.js가 실제 주차장에 놓는다
    const m = new THREE.Mesh(prefab(PROPS, type), LOWPOLY); m.position.set(-e, y, n); m.rotation.y = -rot * Math.PI / 180; m.scale.setScalar(k); m.castShadow = true; root.add(m);
  }

  // ---- 살아 있는 것들 ----
  wildlife({ root, track, mats, id, gridY, roadGap, occ, key, fill, wetAt, anim, lakes });
  if (id === 'jungle') canopy({ root, track, mats, anim, plant, open: (look.falls ?? []).map(f => [M.sOf(f.p) - 95, M.sOf(f.p) + 25]) });
  if (id === 'wasteland') desert({ root, track, mats, anim, gridY }, mats.keep(softParticle()));

  // ---- 맵별 큰 구조물 (길을 막지 않는 장식) ----
  for (const x of look.extras ?? []) {
    const q = track.at(0, M.sOf(x.p), x.side ? x.side * (M.wall + x.d) : 0), g = new THREE.Group(); if (x.type !== 'temple' && q.struct) continue; if (x.type === 'temple' && roadGap(q.x, q.z, 2) < 8) continue;
    g.position.set(q.x, x.type === 'temple' ? gridY(q.x, q.z) - 0.5 : q.y, q.z); g.rotation.y = q.h; const [geo, mat] = EXTRA[x.type](M.wall, mats); const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m); root.add(g);
  }

  // ---- 나뭇잎 사이로 드는 빛줄기 ----
  if (look.shafts && Q.near) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d'); for (let i = 0; i < 64; i++) { const a = Math.sin(i / 63 * Math.PI) ** 1.5 * (0.5 + 0.5 * wave(i / 7, 2)), g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.3, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(i, 0, 1, 128); }
    const geo = new THREE.PlaneGeometry(8, 24), list = [], sd = look.light.sunDir, tilt = Math.atan2(Math.hypot(sd[0], sd[2]), sd[1]); geo.translate(0, 9, 0);
    for (let i = 0; i < look.shafts; i++) { const q = track.at(0, (i + hash(i)) * M.length / look.shafts, (hash(i, 2) - 0.5) * 26); list.push({ x: q.x, y: q.y, z: q.z, rx: tilt, ry: Math.atan2(sd[0], sd[2]), k: 0.8 + hash(i, 3) * 0.7 }); }
    const m = mats.keep(new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: '#ffe7ae', transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.onBeforeCompile = s => { // 옆에서 보면 선으로 보이므로 비스듬할수록 흐리게
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vA;').replace('#include <project_vertex>', '#include <project_vertex>\nvec3 sn = normalize((modelViewMatrix * vec4(mat3(instanceMatrix) * vec3(0.0, 0.0, 1.0), 0.0)).xyz); vA = smoothstep(0.25, 0.8, abs(dot(sn, normalize(mvPosition.xyz)))) * smoothstep(4.0, 22.0, -mvPosition.z);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vA;').replace('#include <color_fragment>', 'diffuseColor.a *= vA;'); };
    const g = instances(geo, list.map(p => ({ ...p, yx: true })), { material: m, cast: false, cell: 120, range: [0, 170] }); root.add(g);
  }

  // ---- 표지판, 급커브 표시 ----
  const sign = (s, text) => { const P = M, q = track.at(0, s, P.wall + 0.9), g = new THREE.Group(); const f = new Geo().cyl(0.06, 0.06, 3.5, '#8a9094', -1.9, 1.6, 0.1, [0, 0, 0], 10).cyl(0.06, 0.06, 3.5, '#8a9094', 1.9, 1.6, 0.1, [0, 0, 0], 10).box(4.9, 1.1, 0.07, mix(pal.accent, '#22282c', 0.25), 0, 2.9, 0.06); g.add(f.mesh()); const m = new THREE.Mesh(new THREE.PlaneGeometry(4.7, 0.95), label(text, { bg: `#${mix(pal.accent, '#1c2430', 0.25).getHexString()}`, fg: '#f4f2ea' })); m.position.set(0, 2.9, 0.02); m.rotation.y = Math.PI; g.add(m); g.position.set(q.x, q.y, q.z); g.rotation.y = q.h; root.add(g); };
  for (const [p, text] of deco.signs ?? []) if (!/^[←→]/.test(text)) sign(M.sOf(p), text); // 지름길은 도로에도 미니맵에도 표시하지 않는다
  const chevs = { 1: [], '-1': [] };
  for (let i = 0; i < M.N; i += 7) { const k = M.samples[i].k; if (Math.abs(k) < 0.017 || M.samples[i].struct) continue; const q = track.at(0, i * M.ds, -Math.sign(k) * (M.wall + 0.9)); if (roadGap(q.x, q.z) > 0.2) chevs[Math.sign(k)].push({ x: q.x, y: q.y, z: q.z, ry: q.h }); }
  for (const s of [1, -1]) { const g = new Geo().box(1.5, 1.2, 0.05, '#1b1d1f', 0, 2, 0).cyl(0.05, 0.05, 2, '#8a9094', 0, 0.6, 0.06, [0, 0, 0], 8); for (const [y, r] of [[2.2, 1], [1.8, -1]]) g.box(0.78, 0.2, 0.03, '#e0b02e', 0, y, -0.035, 0, 0, s * r * 0.55); root.add(instances(g.build(), chevs[s], { cast: false, range: [0, 260] })); }

  // ---- 출발·결승·체크포인트 관문 (글자 없음) ----
  const gate = (pi, s, color, { checker = false, tall = 6.4 } = {}) => {
    const P = paths[pi], q = track.at(pi, s), g = new THREE.Group(), w = P.wall - 0.3, f = new Fine(), d = new Fine(), H = 0.24, alu = finish(mats, 'steel', { wear: 0.12, rough: 0.3, cover: 0.5 }), paint = finish(mats, 'paint', { wear: 0.25 }), tone = `#${mix(color, '#22262a', 0.15).getHexString()}`, tube = (a, b, r) => rod(f, a, b, r, '#c6ccd0');
    /** 네 줄 관을 살로 엮은 무대용 트러스. 1.5m마다 이음 고리가 있다 */
    const truss = (A, B) => { const L = Math.hypot(B[0] - A[0], B[1] - A[1]), up = Math.abs(B[1] - A[1]) > Math.abs(B[0] - A[0]), at = (u, a, b) => up ? [A[0] + a, A[1] + (B[1] - A[1]) * u, b] : [A[0] + (B[0] - A[0]) * u, A[1] + a, b], n = Math.max(2, Math.round(L / 0.5)); for (const a of [-H, H]) for (const b of [-H, H]) tube(at(0, a, b), at(1, a, b), 0.038); for (let i = 0; i < n; i++) { const u = i / n, v = (i + 1) / n, k = i % 2 ? 1 : -1; for (const b of [-H, H]) tube(at(u, -H * k, b), at(v, H * k, b), 0.016); for (const a of [-H, H]) tube(at(u, a, -H * k), at(v, a, H * k), 0.016); if (i % 3 === 0) for (const a of [-H, H]) for (const b of [-H, H]) { const c = at(u, a, b); f.cyl(0.055, 0.055, 0.1, '#9aa2a7', ...c, up ? [0, 0, 0] : [0, 0, 1.5708], 10); } } };
    for (const sd of [-1, 1]) {
      truss([sd * w, 0.28], [sd * w, tall - 0.5]); d.box(1.15, 0.05, 1.15, '#9aa2a7', sd * w, 0.27, 0).box(1.3, 0.26, 1.3, '#4c5357', sd * w, 0.13, 0, 0, 0, 0, 0.05); for (const a of [-1, 1]) for (const b of [-1, 1]) d.bolt(sd * w + a * 0.48, 0.31, b * 0.48, 0.035, '#8d959a', [0, 0, 0]); // 밑판과 무게추
      d.box(0.72, 0.72, 0.72, '#aeb5b9', sd * w, tall - 0.28, 0, 0, 0, 0, 0.05); tube([sd * (w + 0.2), 3.2, 0], [sd * (w + 1.4), 0.1, 0.6], 0.03); tube([sd * (w + 0.2), 3.2, 0], [sd * (w + 1.4), 0.1, -0.6], 0.03);
      const sl = new Surf(), N = 14; sl.grid(N, 4, (i, j) => { const v = i / N, a = (j / 4 - 0.5) * 2; return [[sd * w + a * 0.36, 0.55 + v * 2.5, -0.34 - Math.cos(a * 1.4) * 0.05 - Math.sin(v * 26 + a * 3) * 0.012], [j / 4, v], [1, 1, 1]]; }); g.add(sl.mesh(gateCloth(mats, tone, checker), { cast: true })); // 기둥을 감싼 천
    }
    truss([-w + 0.36, tall - 0.28], [w - 0.36, tall - 0.28]);
    if (checker) { // 천 현수막: 가운데에 글자, 양 끝에 체크무늬. 바람에 조금 처진다
      for (const z of [-1, 1]) { const b = new Surf(), N = 40, hh = 1.35; b.grid(N, 5, (i, j) => { const u = i / N, v = j / 5, tie = Math.abs(Math.sin(u * Math.PI * 9)); return [[-w + 0.42 + u * (w * 2 - 0.84), tall + 0.1 - v * hh - tie * 0.045 * (1 - v) - Math.sin(u * Math.PI) * 0.07 * v, z * (0.33 + Math.sin(u * 33 + v * 2.2) * 0.02 + Math.sin(u * 11) * 0.035 * v)], [z > 0 ? u : 1 - u, 1 - v], [1, 1, 1]]; }, z > 0); g.add(b.mesh(finishCloth(mats, tone, track.main.closed ? 'START · FINISH' : s === track.finish ? 'FINISH' : 'START'), { cast: true })); }
      for (const sd of [-1, 1]) { const fl = new Surf(), N = 18; fl.grid(N, 3, (i, j) => { const v = i / N, u = j / 3, wide = 0.82 * Math.sin(Math.min(1, (1 - v) * 1.25 + 0.16) * 1.5708); return [[sd * (w + 1.25) + sd * u * wide, 0.7 + v * 4.3, Math.sin(v * 5 + u * 2) * 0.06 * u], [u, v], [1, 1, 1]]; }); g.add(fl.mesh(gateCloth(mats, tone, true), { cast: true })); d.pipe([[sd * (w + 1.22), 0, 0], [sd * (w + 1.22), 3.4, 0], [sd * (w + 1.26), 4.8, 0], [sd * (w + 1.6), 5.2, 0]], 0.025, '#2b3034', 8).box(0.6, 0.1, 0.6, '#3b4145', sd * (w + 1.22), 0.05, 0); } // 깃발
    } else g.add(banner({ mats, w: w - 0.42, y: tall - 0.34, color: tone, h: 0.95 }));
    add_(g, f, alu); add_(g, d, paint); g.position.set(q.x, q.y, q.z); g.rotation.y = q.h; root.add(g); return g;
  };
  const add_ = (g, f, m) => { const o = new THREE.Mesh(f.build({ smooth: 0.9 }), m); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const startS = track.main.closed ? 12 : track.spawn.s + 10;
  const line = s => { const g = new Geo(), n = Math.round(M.half * 2), i = Math.round(s / M.ds); for (let c = 0; c < n; c++) for (let r = 0; r < 2; r++) { const d = -M.half + c * M.half * 2 / n, e = d + M.half * 2 / n, p = k => (x => pt(M, i + k, x, 0.04)); g.quad(p(r)(d), p(r)(e), p(r + 1)(e), p(r + 1)(d), (c + r) % 2 ? '#1d2124' : '#dcd8cc'); } add(g, layer(7)); };
  gate(0, startS, '#e0622c', { checker: true, tall: 7.2 }); line(startS);
  if (!track.main.closed) { gate(0, track.finish, '#e0622c', { checker: true, tall: 7.2 }); line(track.finish); }
  const cps = track.checkpoints.map(c => [[0, c.s], ...c.alt.map(a => [a.path, a.s])].map(([pi, s]) => {
    gate(pi, s, pal.accent, { tall: 6 });
    const P = paths[pi], q = track.at(pi, s), m = new THREE.Mesh(new THREE.PlaneGeometry(P.wall * 2 - 1, 4.6), new THREE.MeshBasicMaterial({ color: '#f36c32', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
    m.position.set(q.x, q.y + 2.6, q.z); m.rotation.y = q.h; root.add(m); return m;
  }));
  // DUO에서 지름길 입구를 막는 차단기. 네비게이터가 열면 팔이 올라간다
  const gates = barred ? paths.slice(1).map(P => {
    const q = track.at(P.index, track.gateAt(P.index)), g = new THREE.Group(), arm = new THREE.Group(), w = P.wall - 0.2, f = new Fine(), b = new Fine(), n = Math.ceil(w * 2 / 0.8), e = w * 2 / n;
    f.box(0.5, 1.1, 0.46, '#c9962a', -w, 0.62, 0).box(0.54, 0.07, 0.5, '#33393d', -w, 1.2, 0).box(0.95, 0.14, 0.95, '#7c8286', -w, 0.07, 0).box(0.34, 0.5, 0.03, '#2a2f33', -w, 0.6, -0.24).cyl(0.05, 0.06, 1, '#a5adb2', w, 0.45, 0, [0, 0, 0], 16).pipe([[w, 0.9, 0.12], [w, 0.92, 0.02], [w, 1.08, -0.02], [w, 1.1, 0.12]], 0.025, '#a5adb2', 8); for (const a of [-1, 1]) for (const c of [-1, 1]) f.bolt(-w + a * 0.38, 0.16, c * 0.38, 0.035, '#8d959a', [0, 0, 0]);
    for (let i = 0; i < n; i++) b.box(e, 0.13 - i / n * 0.03, 0.075, i % 2 ? '#efece2' : '#b32a1c', (i + 0.5) * e, 0, 0, 0, 0, 0, 0.02).cyl(0.012, 0.012, 0.56, '#aab2b6', (i + 0.5) * e, -0.33, 0, [0, 0, 0], 6); b.cyl(0.014, 0.014, w * 2, '#aab2b6', w, -0.6, 0, [0, 0, 1.5708], 6).box(0.7, 0.36, 0.26, '#33393d', -0.42, 0, 0).cyl(0.16, 0.16, 0.34, '#4a5156', 0, 0, 0, [1.5708, 0, 0], 20);
    add_(g, f, finish(mats, 'paint')); add_(arm, b, finish(mats, 'paint', { rough: 0.3 })); arm.position.set(-w, 0.98, 0); g.add(arm); g.position.set(q.x, q.y, q.z); g.rotation.y = q.h; root.add(g); return { g, arm, p: 0 };
  }) : [];

  // ---- 장애물 ----
  const at = (p, h) => { const g = new THREE.Group(); g.position.set(p.x, p.y, p.z); g.rotation.y = h; root.add(g); return g; };
  /** 장애물 둘레의 땅: 길 위는 길의 높이, 밖은 지형의 높이 (장애물이 놓인 자리 기준) */
  const around = (b, p) => { const c = Math.cos(p.h), sn = Math.sin(p.h), e = M.samples[Math.round(b.s / M.ds) % M.N].edge ?? M.edge; return { cliff: !!CLIFF[e], ground: (x, z) => { const k = Math.min(1, Math.max(0, (Math.abs(x) - M.wall) / 1.6)), a = k < 1 ? track.at(0, b.s + z, 0).y - p.y : 0; return k > 0 ? a * (1 - k) + (gridY(p.x + x * c + z * sn, p.z - x * sn + z * c) - p.y) * k : a; } }; };
  const blockers = blockersOf(track, missions).map(b => { const p = track.at(0, b.s), g = at(p, p.h); return { update: raise(g, b, { wall: M.wall, palette: pal, mats, ...around(b, p) }), p: 0, g }; });
  const slick = mats.keep(new THREE.MeshStandardMaterial({ color: id === 'frozen' ? '#8fb6c8' : '#0b0c10', roughness: 0.05, metalness: 0.35, transparent: true, opacity: 0.88, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -12 }));
  let wreck = null; const SCAN = { rock: [ROCKS[1], 2.5, { wasteland: '#cf7f58', jungle: '#a3b08a', frozen: '#a9b8c6' }[id] ?? '#bdb5a8'], barrel: ['barrel_stove', 1.3], log: ['dead_tree_trunk', 4.9], crate: ['wooden_crate_01', 1.5], barricade: ['concrete_road_barrier_02', 1.7, null, [-0.85, 0.85]], scooter: ['scooter', 1.3], bike: ['bicycle', 1.75], snowman: ['snowman', 2.3], totem: ['totem', 2.9, '#9aa886'], tyres: ['old_tyre', 1] };
  const FLAT = { oil: '#0b0c10', blackice: '#9cc6d8', mudpit: '#3b2716' };
  const obstacles = track.obstacles.map(o => {
    const g = at(o, o.h);
    if (FLAT[o.type]) { // 웅덩이: 테두리가 고르지 않다
      const s = new THREE.Shape(), R = o.type === 'oil' ? 1.9 : 2.3; for (let i = 0; i < 26; i++) { const a = i / 26 * 6.2832, k = R * (0.82 + 0.3 * wave2(Math.cos(a) * 2 + 9, Math.sin(a) * 2 + 9 + o.s, 3)); s.lineTo(Math.cos(a) * k, Math.sin(a) * k * 1.3); }
      const m = slick.clone(); m.color.set(FLAT[o.type]); if (o.type === 'mudpit') { m.metalness = 0; m.roughness = 0.14; m.opacity = 0.96; } mats.keep(m); const c = new THREE.Mesh(new THREE.ShapeGeometry(s), m); c.rotation.x = -Math.PI / 2; c.position.y = 0.05; c.receiveShadow = true; g.add(c);
    }
    else if (o.type === 'iceblock') { const m = iceBoulder(mats); m.rotation.y = hash(o.s) * 6; g.add(m); }
    else if (o.type === 'tyres') mats.model('old_tyre').then(p => { if (!p.length) return; const b = p[0].geo.boundingBox, d = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z), flat = (b.max.y - b.min.y) > d * 0.7; for (let i = 0; i < 7; i++) { const q = new THREE.Group(), m = new THREE.Mesh(p[0].geo, p[0].mat); m.scale.setScalar(1.05 / d); m.castShadow = m.receiveShadow = true; if (flat) { m.rotation.x = Math.PI / 2; m.position.y = 0.16; } q.add(m); const c = i < 5 ? i : i - 5; q.position.set(i < 5 ? 0 : 0.95, c * 0.27, hash(i, o.s) * 0.14); q.rotation.y = i; g.add(q); } });
    else if (o.type === 'wreck') (wreck ??= rusty()).then(r => { if (!r) return; const m = new THREE.Mesh(...r); m.position.y = -0.16; m.rotation.z = 0.05; m.castShadow = m.receiveShadow = true; g.add(m); });
    else if (SCAN[o.type]) { const [name, size, tint, at = [0]] = SCAN[o.type]; mats.model(name).then(p => { if (!p.length) return; const b = p[0].geo.boundingBox, d = p[0].geo.userData.unit ? 1 : Math.max(b.max.x - b.min.x, b.max.y, b.max.z - b.min.z); let mat = p[0].mat; if (id === 'frozen' && o.type === 'rock') mat = snowy(mats, mat); else if (tint) { mat = mats.keep(mat.clone()); mat.color.set(tint); } for (const x of at) { const m = new THREE.Mesh(p[0].geo, mat); if (o.type === 'scooter' || o.type === 'bike') { m.rotation.set(0, hash(o.s) * 3, hash(o.s, 2) > 0.5 ? 1.35 : 0.06); } m.scale.setScalar(size / d); m.castShadow = m.receiveShadow = true; m.position.set(x, -0.08, 0); g.add(m); } }); }
    else { const L = PROP_LOOK[o.type], m = new THREE.Mesh(prefab(OBSTACLE_PROPS, o.type, pal, L?.[2] ?? 0), L ? mats.pbr(L[0], { size: L[1] }) : LOWPOLY); m.castShadow = m.receiveShadow = true; g.add(m); }
    return { g, y: o.y, h: o.h, d: o.d, type: o.type, oil: !!FLAT[o.type], p: 0, home: g.position.clone(), fly: null };
  });

  // ---- 거리별 표시: 가까운 나무 ↔ 먼 나무 ----
  let ranged = null, tick = 0;
  const lod = cam => { if (tick++ % 8) return; if (!ranged || ranged.n !== root.children.length) { ranged = []; root.traverse(o => { if (o.userData.range) ranged.push(o); }); ranged.n = root.children.length; } for (const o of ranged) { const d = Math.hypot(o.userData.at.x - cam.x, o.userData.at.z - cam.z), [a, b] = o.userData.range; o.visible = a ? d >= a : d < b + (b > 200 ? 0 : 0); } };
  const events = createEvents({ root, track, mats, gridY });
  return { root, falls, events, blockers, obstacles, gates, cps, anim, gridY, lod, relod() { tick = 0; }, surfaces: SURFACES };
}

/** 깎인 지층 기둥. 층마다 단이 지고 잡음으로 울퉁불퉁하다 */
const mesas = [];
function mesa(v) {
  if (mesas[v]) return mesas[v];
  const s = new Surf(), N = 48, R = 17, tall = [25, 19, 31][v];
  s.grid(R, N, (i, j) => { const a = j % N / N * 6.28319, q = Math.min(1, i / (R - 2)), y = -4 + q * (tall + 4), step = Math.floor(q * 5 + wave2(a * 1.5, 1, v) * 0.6) / 5, r0 = [15, 17, 11.5][v] * (1 - step * 0.34 - q * 0.08) * (1 + (i ? 0 : 0.15)), n = 1 + (wave2(Math.cos(a) * 2 + 5, Math.sin(a) * 2 + y * 0.05 + 5, v) - 0.5) * 0.55 + (wave2(Math.cos(a) * 6 + 9, Math.sin(a) * 6 + y * 0.35 + 9, v + 4) - 0.5) * 0.16, r = i > R - 2 ? (i === R ? 0 : r0 * n * 0.72) : r0 * n; return [[Math.cos(a) * r, y + (i > R - 2 ? 0.5 : 0), Math.sin(a) * r], [j / N * 90, i > R - 2 ? y + (R - i) * 5 : y], Array(3).fill(0.72 + 0.3 * hash(Math.floor(y / 2.3), v))]; });
  return (mesas[v] = s.mesh(LOWPOLY).geometry);
}

const EXTRA = {
  /** 무너진 철교 고가: 길 위를 가로지른다 */
  overpass(w, mats) {
    const g = new Geo(), c = '#c7a797', L = w + 9; for (const z of [-2.6, 2.6]) { g.box(L * 2, 0.5, 0.3, c, 0, 9, z).box(L * 2, 0.35, 0.3, c, 0, 12.6, z); for (let x = -L + 2; x < L - 1; x += 3.6) g.box(0.24, 3.8, 0.24, c, x, 10.8, z).box(0.16, 5.1, 0.16, c, x + 1.8, 10.8, z, 0, 0, x % 7 > 3 ? 0.78 : -0.78); }
    for (let x = -L + 1; x < L; x += 1.7) if (hash(x) > 0.18) g.box(0.5, 0.16, 5.2, '#a98b7a', x, 9.35, 0); for (const s of [-1, 1]) for (const z of [-2.2, 2.2]) g.box(0.7, 18, 0.7, '#b59a8a', s * (w + 3.4), 0.5, z).box(1.9, 2.6, 1.9, '#d1c2b3', s * (w + 3.4), 0.6, z); g.box(5, 0.2, 2.6, '#9f7c69', -w * 0.3, 8.1, 1.2, 0.2, 0.3, 0.34).cyl(0.03, 0.03, 3.4, '#4b3b33', w * 0.5, 7.4, 2.4, [0, 0, 0.1], 5).cyl(0.03, 0.03, 2.2, '#4b3b33', w * 0.1, 7.9, -2.4, [0, 0, -0.1], 5);
    return [g.build(), mats.pbr('rust', { size: 2.6, rough: 0.75, metal: 0.35 })];
  },
  /** 길 위에 걸쳐 쓰러진 거목 */
  logarch(w, mats) { const g = new Geo(), L = w * 2 + 15; g.cyl(0.95, 1.5, L, '#cbbda4', 0, 7.2, 0, [0.06, 0.25, Math.PI / 2 - 0.12], 16); for (let i = 0; i < 9; i++) g.cyl(0.12, 0.3, 3 + hash(i) * 2.5, '#c2b194', (hash(i, 2) - 0.5) * L * 0.9, 8.4, (hash(i, 3) - 0.5) * 1.5, [hash(i, 4) - 0.5, 0, (hash(i, 5) - 0.5) * 2], 7); for (let i = 0; i < 9; i++) g.cyl(0.35, 0.1, 4.5, '#b9a88b', w + 5.5, 4.4 + Math.sin(i) * 2.4, Math.cos(i) * 2.2, [i, 0, 1.2], 7); for (const s of [-1, 1]) g.rock(4.4, '#b7b7a4', s * (w + 5.6), 2.2, 0, [0.9, 1, 1.2], [0, s, 0]); return [g.build({ smooth: 0.8 }), mats.pbr('bark', { size: 3 })]; },
  /** 이끼 낀 계단식 유적 */
  temple(w, mats) { const g = new Geo(); for (let i = 0; i < 6; i++) { const q = 17 - i * 2.5, n = Math.round(q / 1.9); for (let a = 0; a < n; a++) for (const s of [-1, 1]) { const c = 0.72 + hash(a, i + s) * 0.28, k = new THREE.Color(c, c, c * 0.94), x = -q / 2 + (a + 0.5) * q / n; if (hash(a, i * 7 + s) > 0.07) { g.box(q / n * 0.96, 1.85, 1.9, k, x, 0.9 + i * 1.9, s * q / 2).box(1.9, 1.85, q / n * 0.96, k, s * q / 2, 0.9 + i * 1.9, x); } } g.box(q, 1.8, q, '#8f8f84', 0, 0.85 + i * 1.9, 0); } for (let i = 0; i < 13; i++) for (const s of [-1, 1]) g.box(1.7, 0.9, 3.4, '#c9c9bb', s * (10.2 - i * 0.56), 0.3 + i * 0.86, 0); for (const x of [-1.6, 1.6]) for (const z of [-1.6, 1.6]) g.box(0.9, 3.4, 0.9, '#bdbdae', x, 13, z); g.box(5.2, 0.9, 5.2, '#c9c9bb', 0, 15, 0).box(3.4, 0.9, 3.4, '#b4b4a6', 0, 15.9, 0); return [g.build(), mats.pbr('mossrock', { size: 4, color: '#e6e9d6', bump: 1.4 })]; },
};


/** 관문의 천: 기둥을 감싼 것과 깃발. 짙은 바탕에 로고와 가는 체크 띠 */
function gateCloth(mats, color, bright) {
  const key = `cloth${bright}`; if (mats[key]) return mats[key]; const c = document.createElement('canvas'); c.width = 128; c.height = 512; const x = c.getContext('2d'); x.fillStyle = bright ? '#e2581d' : color; x.fillRect(0, 0, 128, 512); const g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#0000'); g.addColorStop(0.55, '#0003'); g.addColorStop(1, '#000a'); x.fillStyle = g; x.fillRect(0, 0, 128, 512);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 8; i++) { x.fillStyle = (i + j) % 2 ? '#14171a' : '#ece7da'; x.fillRect(i * 16, 464 + j * 16, 16, 16); } x.save(); x.translate(64, 250); x.rotate(-Math.PI / 2); x.fillStyle = '#f5efe0'; x.font = 'italic 800 58px "Barlow Condensed",Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText("WHO'S DRIVING?", 0, 4); x.restore(); weave(x, 128, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return (mats[key] = mats.keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.82, side: THREE.DoubleSide })));
}
function finishCloth(mats, color, text) {
  const key = `cloth${text}`; if (mats[key]) return mats[key]; const W = 2048, H = 192, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), e = H / 4, n = 11; x.fillStyle = '#dd5418'; x.fillRect(0, 0, W, H); x.fillStyle = color; x.globalAlpha = 0.25; for (let i = 0; i < 9; i++) { x.beginPath(); const a = W * 0.27 + i * 130; x.moveTo(a, H); x.lineTo(a + 34, H); x.lineTo(a + 110, 0); x.lineTo(a + 76, 0); x.fill(); } x.globalAlpha = 1;
  for (const s of [0, 1]) for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#15181b' : '#efeade'; x.fillRect(s ? W - (i + 1) * e : i * e, j * e, e + 1, e + 1); } x.fillStyle = '#f7f1e2'; x.font = `italic 900 ${text.length > 8 ? 148 : 168}px "Barlow Condensed","Arial Black",Arial`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, W / 2, H / 2 + 10); x.fillStyle = '#15181b'; x.fillRect(0, 0, W, 7); x.fillRect(0, H - 7, W, 7); weave(x, W, H);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return (mats[key] = mats.keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.82, side: THREE.DoubleSide })));
}
/** 천의 결과 빗물 자국 */
function weave(x, w, h) { x.fillStyle = '#0000000d'; for (let i = 0; i < h; i += 3) x.fillRect(0, i, w, 1); for (let i = 0; i < w; i += 3) x.fillRect(i, 0, 1, h); for (let i = 0; i < w / 9; i++) { x.fillStyle = `rgba(30,22,14,${hash(i, 3) * 0.09})`; x.fillRect(hash(i) * w, hash(i, 2) * h * 0.4, 2 + hash(i, 4) * 10, h); } }
