// 맵 데이터(Track)를 3D 세계로 만든다. 맵별 분기 없이 데이터에 적힌 것만 그린다.
import * as THREE from 'three';
import { hills, SURFACES } from '/shared/track.js';
import { Geo, LOWPOLY, DOUBLE, hash, rng, instances, label } from './kit.js';
import { PROPS, OBSTACLE_PROPS, BLOCKERS, prefab } from './props.js';
import { surfaceMaterial } from './materials.js';
import { createVegetation } from './vegetation.js';

const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, f) => new THREE.Color(a).lerp(new THREE.Color(b), f);
const inPoly = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) if ((P[i + 1] > y) !== (P[j + 1] > y) && x < (P[j] - P[i]) * (y - P[i + 1]) / (P[j + 1] - P[i + 1]) + P[i]) c = !c; return c; };
const segDist = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], f = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(a[0] + dx * f - x, a[1] + dz * f - z); };
const SURFACE_COLOR = { ice: '#9fdcf2', mud: '#4d3522', sand: '#dba763', water: '#3fa79f', wood: '#9a7448', snow: '#dbe6ee', dirt: '#96683f', broken: '#6d5a4e', asphalt: '#50575b' };

export function buildWorld(track, quality = 1) {
  const { data, paths } = track, T = data.terrain, pal = data.palette, deco = data.decorativeObjects;
  const root = new THREE.Group(), rnd = rng(77), water = T.water ?? [];
  const terrainMaterial = surfaceMaterial({ bumpScale: .12 });
  const vegetation = createVegetation();
  const P2 = pts => pts.map(([e, n]) => [-e, n]);
  const rivers = water.filter(w => w.type === 'river').map(w => ({ ...w, pts: P2(w.points) }));
  const lakes = water.filter(w => w.type === 'area');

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

  const B = track.minimap.bounds, PAD = 260, cell = quality < 1 ? 15 : 11, W = Math.ceil((B.x1 - B.x0 + PAD * 2) / cell), H = Math.ceil((B.z1 - B.z0 + PAD * 2) / cell), ox = B.x0 - PAD, oz = B.z0 - PAD;
  const hs = new Float32Array((W + 1) * (H + 1));
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) hs[j * (W + 1) + i] = height(ox + i * cell, oz + j * cell);
  const gridY = (x, z) => { const u = Math.max(0, Math.min(W - 1.001, (x - ox) / cell)), v = Math.max(0, Math.min(H - 1.001, (z - oz) / cell)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, q = (m, n) => hs[(j + n) * (W + 1) + i + m]; return (q(0, 0) * (1 - a) + q(1, 0) * a) * (1 - b) + (q(0, 1) * (1 - a) + q(1, 1) * a) * b; };
  {
    const c0 = new THREE.Color(T.ground), c1 = mix(T.ground, pal.rock ?? pal.hill[0], 0.75), chunks = 4;
    for (let cj = 0; cj < chunks; cj++) for (let ci = 0; ci < chunks; ci++) {
      const g = new Geo(), pt = (i, j) => [ox + i * cell, hs[j * (W + 1) + i], oz + j * cell], c = new THREE.Color();
      for (let j = Math.floor(H * cj / chunks); j < Math.floor(H * (cj + 1) / chunks); j++) for (let i = Math.floor(W * ci / chunks); i < Math.floor(W * (ci + 1) / chunks); i++) {
        const a = pt(i, j), b = pt(i + 1, j), d = pt(i, j + 1), e = pt(i + 1, j + 1);
        const steep = (Math.max(a[1], b[1], d[1], e[1]) - Math.min(a[1], b[1], d[1], e[1])) / cell;
        c.copy(c0).lerp(c1, smooth(0.35, 1, steep)).multiplyScalar(0.93 + hash(i, j) * 0.13);
        g.tri(a, d, b, c); g.tri(b, d, e, c.multiplyScalar(0.98));
      }
      root.add(g.mesh(terrainMaterial, { cast: false, receive: true }));
    }
    const far = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshLambertMaterial({ color: T.ground }));
    far.rotation.x = -Math.PI / 2; far.position.set((B.x0 + B.x1) / 2, (T.base ?? 0) - 12, (B.z0 + B.z1) / 2); root.add(far);
    const ring = new Geo(), cx = far.position.x, cz = far.position.z, R = Math.max(B.x1 - B.x0, B.z1 - B.z0) / 2 + 520;
    for (let i = 0; i < 30; i++) { const a = i / 30 * 6.283, h = (110 + rnd() * 150) * (T.skyline ?? 1); ring.cone(110 + rnd() * 70, 1, pal.hill[i % 2], cx + Math.sin(a) * R, h / 2 - 14, cz + Math.cos(a) * R, 5); const n = 5 * 2 * 9; for (let k = ring.pos.length - n + 1; k < ring.pos.length; k += 3) ring.pos[k] = h / 2 - 14 + (ring.pos[k] - h / 2 + 14) * h; }
    if (data.mapId !== 'frozen') {
      const m = new THREE.Mesh(ring.build(), new THREE.MeshLambertMaterial({ vertexColors: true, fog: false })); root.add(m);
    }
  }

  // ---- 물 ----
  for (const l of lakes) {
    const s = new THREE.Shape(); for (let i = 0; i < l.points.length; i += 2) s.lineTo(-l.points[i], -l.points[i + 1]);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshPhongMaterial({ color: l.color, shininess: 90, specular: '#8fb7c0', side: THREE.DoubleSide, transparent: !l.ice, opacity: l.ice ? 1 : 0.9 }));
    m.rotation.x = -Math.PI / 2; m.position.y = l.y; m.receiveShadow = true; root.add(m);
  }
  for (const r of rivers) {
    const g = new Geo(), dense = []; for (let i = 1; i < r.pts.length; i++) for (let k = 0; k < 6; k++) dense.push([0, 1].map(q => r.pts[i - 1][q] + (r.pts[i][q] - r.pts[i - 1][q]) * k / 6)); dense.push(r.pts.at(-1));
    for (let i = 1; i < dense.length; i++) { const [a, b] = [dense[i - 1], dense[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / L * r.width, nz = -(b[0] - a[0]) / L * r.width; g.quad([a[0] - nx, r.y, a[1] - nz], [b[0] - nx, r.y, b[1] - nz], [b[0] + nx, r.y, b[1] + nz], [a[0] + nx, r.y, a[1] + nz], i % 2 ? r.color : mix(r.color, '#ffffff', 0.12)); }
    root.add(g.mesh(DOUBLE, { cast: false, receive: true }));
  }

  // ---- 도로 ----
  const pt = (P, i, d, y = 0) => { const p = P.samples[P.closed ? (i + P.N) % P.N : Math.max(0, Math.min(P.N - 1, i))]; return [p.x - Math.cos(p.h) * d, p.y + y, p.z + Math.sin(p.h) * d]; };
  const segs = P => (P.closed ? P.N : P.N - 1);
  const hole = (P, i) => { const a = P.samples[i], b = P.samples[(i + 1) % P.N]; return a.gap || b.gap; };
  // 지름길 포장은 본선 포장 위에 겹치지 않게 본선 폭 안에서는 그리지 않는다
  const inMain = (P, i, d) => { if (!P.index) return false; const q = pt(P, i, d); return !!track.covering(q[0], q[2], q[1], paths[0].wall - paths[0].half + 0.2, pi => pi !== 0); };
  const layer = o => new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -o, polygonOffsetUnits: -o * 2 });
  const strip = (g, P, d0, d1, y, color, skip) => { for (let i = 0; i < segs(P); i++) { if (hole(P, i) || skip?.(i)) continue; const c = color(i, P.samples[i]); g.quad(pt(P, i, d0, y), pt(P, i, d1, y), pt(P, i + 1, d1, y), pt(P, i + 1, d0, y), c); } };
  const ground = new Geo(), road = new Geo(), paint = new Geo(), side = new Geo();
  const roadColor = (P, i, p) => {
    const own = P.index === 0 && p.surface === (P.def.surface ?? 'asphalt') ? pal.road : SURFACE_COLOR[p.surface], v = 0.95 + hash(i, P.index) * 0.1;
    return new THREE.Color(own).multiplyScalar(p.surface === 'wood' ? (i % 2 ? 1 : 0.84) : p.surface === 'broken' && hash(i, 9) > 0.82 ? 0.86 : v);
  };
  for (const P of paths) {
    const h = P.half, w = P.wall, paved = p => ['asphalt', 'broken'].includes(p.surface);
    // 지름길의 길섶은 좁은 띠로 나눠, 본선 포장 위를 덮는 띠만 뺀다
    const bands = P.index ? Math.ceil(w) : 1, bw = w * 2 / bands;
    for (let b = 0; b < bands; b++) strip(ground, P, -w + b * bw, -w + (b + 1) * bw, -0.06, (i, p) => (p.struct === 'bridge' ? '#7b6a55' : new THREE.Color(p.surface === 'ice' ? '#c9e7f4' : T.corridor).multiplyScalar(0.96 + hash(i, 4) * 0.08)), i => inMain(P, i, -w + (b + 0.5) * bw));
    for (const s of [-1, 1]) for (let i = 0; i < segs(P); i++) { if (hole(P, i) || P.samples[i].struct === 'bridge') continue; const a = pt(P, i, s * w, -0.06), b = pt(P, i + 1, s * w, -0.06), c = pt(P, i + 1, s * (w + 5), -3.5), d = pt(P, i, s * (w + 5), -3.5); s > 0 ? side.quad(a, d, c, b, T.ground) : side.quad(a, b, c, d, T.ground); }
    strip(road, P, -h, h, 0, (i, p) => roadColor(P, i, p), i => inMain(P, i, 0));
    if (P.index) { // 지름길 가장자리: 실제 도로와 구분되는 주황 점선
      for (const s of [-1, 1]) strip(paint, P, s * h - 0.18, s * h + 0.18, 0.03, () => '#f36c32', i => i % 4 > 1 || inMain(P, i, s * h));
      continue;
    }
    strip(paint, P, -0.1, 0.1, 0.03, () => pal.line, i => i % 6 > 2 || !paved(P.samples[i]) || (P.samples[i].surface === 'broken' && hash(i >> 3) > 0.55));
    for (const s of [-1, 1]) {
      const c = s * (h - 0.5);
      strip(paint, P, c - 0.09, c + 0.09, 0.03, () => pal.line, i => !paved(P.samples[i]) || (P.samples[i].surface === 'broken' && hash(i >> 2, s) > 0.6));
      strip(paint, P, s * h - 0.4, s * h + 0.4, 0.04, i => pal.kerb[i % 2], i => Math.abs(P.samples[i].k) < 0.012 || P.samples[i].struct === 'bridge');
      // 비포장 길의 바퀴 자국
      strip(paint, P, s * 1.1 - 0.28, s * 1.1 + 0.28, 0.02, (i, p) => roadColor(P, i, p).multiplyScalar(0.84), i => paved(P.samples[i]) || ['wood', 'water', 'ice'].includes(P.samples[i].surface));
    }
  }
  const add = (g, m, o) => root.add(g.mesh(m, { cast: false, receive: true, ...o }));
  add(ground, terrainMaterial); add(side, DOUBLE);
  add(road, surfaceMaterial({ roughness: data.mapId === 'frozen' ? .5 : data.mapId === 'jungle' ? .64 : .91, bumpScale: .035, offset: 2 }));
  add(paint, layer(4), { receive: false });

  // ---- 코스 가장자리 ----
  const edge = new Geo(), posts = {}, post = (type, P, i, d, y = 0, k = 1) => { const q = pt(P, i, d, y); (posts[type] ??= []).push({ x: q[0], y: q[1], z: q[2], ry: P.samples[i % P.N].h, k }); };
  const PROFILE = {
    hedge: { c: ['#5c8f3f', '#6c9f4a', '#527f38'], p: [[-0.3, 0], [-0.3, 0.75], [0.7, 0.8], [0.7, -0.4]], j: 0.08 },
    rock: { c: [pal.rock, mix(pal.rock ?? '#888', '#000000', 0.15), pal.hill[0]], p: [[0, -0.3], [0.5, 1.3], [1.9, 2.3], [3.8, 1.5], [5, -2]], j: 0.55 },
    mossrock: { c: ['#5f7358', '#4b6a44', '#6d7d62'], p: [[0, -0.3], [0.3, 1.5], [1.5, 2.6], [3, 1.9], [4.4, -2]], j: 0.5 },
    icerock: { c: ['#8ea3ba', '#f1f7fb', '#a9bed1'], p: [[0, -0.3], [0.3, 2], [1.4, 4], [3.5, 3.2], [5, -3]], j: 0.6 },
    snowbank: { c: ['#f4f9fc', '#e2edf5', '#edf4f9'], p: [[-0.5, 0], [0.2, 0.85], [1.4, 1.05], [3.2, -0.6]], j: 0.16 },
    bush: { c: ['#2f7a3c', '#3c8f46', '#25663a'], p: [[-0.3, 0], [-0.1, 1.05], [1.1, 1.45], [2.4, 0.9], [3, -1.5]], j: 0.35 },
    root: { c: ['#5a4128', '#4c3621', '#3f7d3c'], p: [[-0.1, 0], [0.1, 0.8], [0.9, 1.1], [2, -1]], j: 0.35 },
    log: { c: ['#6a4a2e', '#7d5a39', '#5c4028'], p: [[-0.2, 0], [-0.2, 0.7], [0.3, 0.9], [0.5, -0.4]], j: 0.05 },
    flags: { c: ['#eef6fb', '#dcebf4', '#f6fafd'], p: [[-0.3, 0], [0.3, 0.35], [1.4, -0.5]], j: 0.08 },
    ruin: { c: ['#a98f72', '#927a61', '#bda487'], p: [[0, 0], [0, 2.3], [0.7, 2.2], [0.7, -1]], j: 0.25, broken: true },
    scrap: { c: ['#8f4f2f', '#6d6a63', '#a8623a', '#55504a'], p: [[0, 0], [0.1, 1.5], [0.25, 1.5], [0.3, -0.5]], j: 0.12 },
  };
  for (const P of paths) for (const s of [-1, 1]) for (let i = 0; i < segs(P); i++) {
    const p = P.samples[i], type = p.edge ?? P.edge, w = P.wall;
    if (hole(P, i) || p.struct === 'tunnel') continue;
    const far = (pi, k) => pi === P.index && (Math.abs(k - i) < 14 || (P.closed && Math.abs(k - i) > P.N - 14));
    const a = pt(P, i, s * w), b = pt(P, i + 1, s * w);
    if (track.covering(a[0], a[2], a[1], 0.3, far) || track.covering(b[0], b[2], b[1], 0.3, far)) continue;
    const pr = PROFILE[type];
    if (pr) {
      const lift = pr.broken ? 0.35 + hash(i >> 2, s + 5) * 0.9 : 1, J = (k, n, m) => (n && n < pr.p.length - 1 ? (hash(k * 3.7 + m, n + s * 7 + P.index * 13) - 0.5) * 2 * pr.j : 0);
      const v = (k, n) => pt(P, k, s * (w + pr.p[n][0] + J(k, n, 1)), pr.p[n][1] * lift + J(k, n, 2));
      for (let n = 1; n < pr.p.length; n++) { const q = [v(i, n - 1), v(i + 1, n - 1), v(i + 1, n), v(i, n)]; if (s < 0) q.reverse(); edge.quad(...q, pr.c[(type === 'scrap' ? i >> 1 : i + n) % pr.c.length]); }
      if (type === 'flags' && i % 5 === 0) post('flag', P, i, s * w);
    } else if (type === 'rail') {
      for (const [y0, y1, o] of [[0.45, 0.85, 0], [0.55, 0.72, -0.07]]) { const q = [pt(P, i, s * (w + o), y0), pt(P, i + 1, s * (w + o), y0), pt(P, i + 1, s * (w + o), y1), pt(P, i, s * (w + o), y1)]; if (s < 0) q.reverse(); edge.quad(...q, o ? '#f36c32' : '#aeb9c2'); }
      if (i % 2 === 0) post('railpost', P, i, s * (w + 0.12));
    } else if (type === 'truss') {
      for (const y of [0.5, 1.1, 3.6]) { const q = [pt(P, i, s * w, y), pt(P, i + 1, s * w, y), pt(P, i + 1, s * w, y + 0.28), pt(P, i, s * w, y + 0.28)]; if (s < 0) q.reverse(); edge.quad(...q, '#a8402a'); }
      if (i % 2 === 0) post('trusspost', P, i, s * w);
    } else if (type === 'bollard' && i % 3 === 0) post('bollard', P, i, s * w);
  }
  add(edge, DOUBLE, { cast: true });
  const POST = {
    flag: g => g.cyl(0.05, 0.05, 1.9, '#1b2f52', 0, 0.95, 0, [0, 0, 0], 4).box(0.05, 0.4, 0.7, '#f36c32', 0, 1.65, -0.35), railpost: g => g.box(0.14, 1.1, 0.14, '#6f7c87', 0, 0.35, 0),
    trusspost: g => g.box(0.22, 4.1, 0.22, '#8f3524', 0, 1.9, 0).box(0.12, 4.6, 0.12, '#a8402a', 0, 2.1, 1, 0.75), bollard: g => g.cyl(0.13, 0.15, 0.9, '#f36c32', 0, 0.45, 0, [0, 0, 0], 7).cyl(0.14, 0.14, 0.14, '#fff', 0, 0.65, 0, [0, 0, 0], 7),
  };
  for (const [k, l] of Object.entries(posts)) root.add(instances(POST[k](new Geo()).build(), l, { cast: false }));

  // ---- 다리와 터널 ----
  for (const P of paths) for (let i = 0; i < segs(P); i++) {
    const p = P.samples[i];
    if (p.struct === 'bridge' && i % 7 === 0) { const g = new Geo(), low = height(p.x, p.z) - 2, h = Math.max(1, p.y - low); for (const s of [-1, 1]) g.box(0.9, h, 0.9, pal.rock ?? '#6b4a2c', s * (P.wall - 1), -h / 2 - 0.4, 0); g.box(P.wall * 2 + 0.6, 0.7, 0.9, '#54493c', 0, -0.5, 0); const m = g.mesh(); m.position.set(p.x, p.y, p.z); m.rotation.y = p.h; root.add(m); }
  }
  for (const P of paths) for (const t of P.def.structures ?? []) if (t.type === 'tunnel') {
    const a = Math.round(P.sOf(t.from) / P.ds), b = Math.round(P.sOf(t.to) / P.ds), w = P.wall, g = new Geo(), out = new Geo();
    const arch = [[-w, -0.5], [-w, 3.6], [-w * 0.72, 6], [-w * 0.3, 7.3], [w * 0.3, 7.3], [w * 0.72, 6], [w, 3.6], [w, -0.5]];
    const mound = [[-34, -6], [-24, 8], [-13, 14], [-4, 18], [6, 17], [15, 13], [26, 7], [34, -6]];
    for (let i = a; i < b; i++) for (let n = 1; n < 8; n++) {
      const v = (pr, k, m, j) => pt(P, k, pr[m][0] + (j ? (hash(k, m) - 0.5) * j : 0), pr[m][1] + (j && m % 7 ? (hash(m, k) - 0.5) * j : 0));
      g.quad(v(arch, i, n - 1), v(arch, i + 1, n - 1), v(arch, i + 1, n), v(arch, i, n), (i >> 2) % 2 ? '#5d6a78' : '#667483');
      if (!((i - a) % 2) && i + 2 <= b) out.quad(v(mound, i, n - 1, 3), v(mound, i, n, 3), v(mound, i + 2, n, 3), v(mound, i + 2, n - 1, 3), ['#eef5fa', '#8397ad', '#dde9f2', '#f8fbfd'][(n + (i >> 1)) % 4]);
    }
    for (const k of [a, b]) for (let n = 1; n < 8; n++) out.quad(pt(P, k, arch[n - 1][0], arch[n - 1][1]), pt(P, k, mound[n - 1][0] * 0.98, mound[n - 1][1]), pt(P, k, mound[n][0] * 0.98, mound[n][1]), pt(P, k, arch[n][0], arch[n][1]), n % 2 ? '#7c8fa6' : '#8fa1b6');
    root.add(g.mesh(DOUBLE, { cast: false })); root.add(out.mesh(DOUBLE));
    const lights = new Geo(); for (let i = a + 3; i < b; i += 6) { const p = pt(P, i, 0, 7.1); lights.box(1.6, 0.14, 0.5, '#ffe9b0', ...p, 0, P.samples[i].h); }
    root.add(new THREE.Mesh(lights.build(), new THREE.MeshBasicMaterial({ vertexColors: true })));
  }

  // ---- 빈 자리 검사용 점유 격자 (건물, 샛길, 물, 터널) ----
  const occ = new Set(), key = (x, z) => `${Math.round(x / 4)},${Math.round(z / 4)}`;
  const fill = (x, z, r) => { for (let i = -r; i <= r; i += 3) for (let j = -r; j <= r; j += 3) occ.add(key(x + i, z + j)); };
  const wet = (x, z) => lakes.some(l => inPoly(-x, z, l.points)) || rivers.some(r => r.pts.some((p, i) => i && segDist(x, z, r.pts[i - 1], p) < r.width + 2));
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
        const [p, q] = [k / n, (k + 1) / n].map(f => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]), g1 = roadGap(...p), near = g1 < 0;
        const c = [[p, -1], [q, -1], [q, 1], [p, 1]].map(([v, s]) => { const x = v[0] + nx * s, z = v[1] + nz * s, y = surfaceY(x, z); return [x, roadGap(x, z) < 0 ? y - 0.02 : Math.max(y, gridY(x, z)) + 0.05, z]; });
        if (onRoad((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)) { was = near; continue; }
        sides.quad(...c, T.roadFollows ? '#666d70' : mix(pal.road, T.ground, 0.45));
        if (!near) fill(...p, w);
        if (was !== null && was !== near && L > 12) { const m = near ? p : q; bar.push({ x: p[0], y: surfaceY(...p), z: p[1], ry: Math.atan2(b[0] - a[0], b[1] - a[1]) }); void m; }
        was = near;
      }
    }
  }
  if (sides.pos.length) add(sides, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
  if (bar.length) root.add(instances(prefab(OBSTACLE_PROPS, 'barricade', pal), bar.filter(b => roadGap(b.x, b.z) > -1.5 && roadGap(b.x, b.z) < 9), { cast: false }));

  // ---- 건물 (KAIST: 실제 외곽선) ----
  if (deco.buildings) buildings(root, deco.buildings, { height: gridY, roadGap, fill });
  for (const P of deco.pitches ?? []) {
    const s = new THREE.Shape(); let cx = 0, cz = 0; for (let i = 0; i < P.length; i += 2) { s.lineTo(-P[i], -P[i + 1]); cx -= P[i]; cz += P[i + 1]; }
    cx /= P.length / 2; cz /= P.length / 2; if (roadGap(cx, cz) < 5) continue;
    const big = Math.abs(THREE.ShapeUtils.area(s.getPoints())) > 3000, m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshLambertMaterial({ color: big ? '#5f9f4b' : '#c27a52', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
    m.rotation.x = -Math.PI / 2; m.position.y = gridY(cx, cz) + 0.5; root.add(m); for (let i = 0; i < P.length; i += 2) for (let f = 0; f < 1; f += 0.15) fill(-P[i] + (cx + P[i]) * f, P[i + 1] + (cz - P[i + 1]) * f, 6);
  }
  const zebra = new Geo();
  for (const [e, n] of deco.crossings ?? []) {
    let best = null; for (const [pi, i] of track.near(-e, n)) { const p = paths[pi].samples[i], d = Math.hypot(p.x + e, p.z - n); if (pi === 0 && (!best || d < best[1])) best = [i, d]; }
    if (!best || best[1] > 7 || track.blockers.some(b => Math.abs(b.s - best[0] * paths[0].ds) < 6 && b.type !== 'horn')) continue;
    for (let d = -5.2; d < 5.4; d += 1.2) zebra.quad(pt(paths[0], best[0], d, 0.045), pt(paths[0], best[0], d + 0.6, 0.045), pt(paths[0], best[0] + 2, d + 0.6, 0.045), pt(paths[0], best[0] + 2, d, 0.045), '#f6f3e6');
  }
  if (zebra.pos.length) add(zebra, layer(5));

  // ---- 흩뿌리는 장식 ----
  const M = paths[0];
  for (const s of deco.scatter ?? []) {
    if (s.type === 'peak' && data.mapId === 'frozen') continue;
    const list = [], want = Math.round(s.count * (quality < 1 ? 0.5 : 1));
    for (let t = 0; t < want * 8 && list.length < want; t++) {
      let x, z;
      if (s.area) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * s.area[2]; x = -s.area[0] + Math.sin(a) * r; z = s.area[1] + Math.cos(a) * r; }
      else { const P = rnd() < 0.85 ? M : paths[Math.floor(rnd() * paths.length)], q = track.at(P.index, rnd() * P.length, (rnd() < 0.5 ? -1 : 1) * (P.wall + s.min + rnd() ** 1.7 * (s.max - s.min))); x = q.x; z = q.z; }
      const k = s.scale[0] + rnd() * (s.scale[1] - s.scale[0]), big = { mesa: 15, peak: 36, ruin: 5, hut: 4, cabin: 5, giant: 2.6, pylon: 2 }[s.type] ?? 0.8;
      if (roadGap(x, z, big > 10 ? 3 : 1) < Math.max(s.min, big * k * 1.05) || occ.has(key(x, z)) || wet(x, z)) continue;
      if (big > 3) fill(x, z, big * k);
      list.push({ x, y: gridY(x, z) - 0.15, z, ry: rnd() * 6.283, k });
    }
    root.add(vegetation(s.type, list) ?? instances(prefab(PROPS, s.type), list, { cast: s.type !== 'peak' && s.type !== 'fern' }));
  }
  if (deco.lamps) { const l = []; for (let s = 20, i = 0; s < M.length - 10; s += deco.lamps.every, i++) { const d = (i % 2 ? 1 : -1) * (M.wall + 0.9), q = track.at(0, s, d); if (!q.struct && roadGap(q.x, q.z) > 0.3) l.push({ x: q.x, y: q.y - 0.1, z: q.z, ry: q.h + (d > 0 ? Math.PI : 0) }); } root.add(instances(prefab(PROPS, deco.lamps.type), l)); }

  const anim = [];
  for (const [type, e, n, rot, k] of deco.placed ?? []) {
    const y = gridY(-e, n);
    if (type === 'waterfall') { const w = waterfall(); w.g.position.set(-e, y - 1, n); w.g.rotation.y = rot * Math.PI / 180; root.add(w.g); anim.push(w.update); continue; }
    if (roadGap(-e, n) < 0.5) continue;
    const m = new THREE.Mesh(prefab(PROPS, type), LOWPOLY); m.position.set(-e, y, n); m.rotation.y = -rot * Math.PI / 180; m.scale.setScalar(k); m.castShadow = true; root.add(m);
  }

  // ---- 표지판, 급커브 표시 ----
  const sign = (s, text) => { const P = M, q = track.at(0, s, P.wall + 0.9), g = new THREE.Group(); const f = new Geo().box(0.14, 3.4, 0.14, '#4b5556', -1.9, 1.5, 0.1).box(0.14, 3.4, 0.14, '#4b5556', 1.9, 1.5, 0.1).box(4.9, 1.1, 0.12, pal.accent, 0, 2.9, 0.06); g.add(f.mesh()); const m = new THREE.Mesh(new THREE.PlaneGeometry(4.7, 0.9), label(text, { bg: pal.accent, fg: '#fffaf0' })); m.position.set(0, 2.9, -0.02); m.rotation.y = Math.PI; g.add(m); g.position.set(q.x, q.y, q.z); g.rotation.y = q.h; root.add(g); };
  for (const [p, text] of deco.signs ?? []) sign(M.sOf(p), text);
  const chev = new Geo(), chevs = { 1: [], '-1': [] };
  for (let i = 0; i < M.N; i += 7) { const k = M.samples[i].k; if (Math.abs(k) < 0.017 || M.samples[i].struct) continue; const q = track.at(0, i * M.ds, -Math.sign(k) * (M.wall + 0.9)); if (roadGap(q.x, q.z) > 0.2) chevs[Math.sign(k)].push({ x: q.x, y: q.y, z: q.z, ry: q.h }); }
  for (const s of [1, -1]) { const g = new Geo().box(1.9, 1.5, 0.1, '#15231f', 0, 1.9, 0).box(0.14, 1.6, 0.14, '#4b5556', 0, 0.5, 0.05); for (const [y, r] of [[2.15, 1], [1.65, -1]]) g.box(0.95, 0.24, 0.06, '#f36c32', 0, y, -0.07, 0, 0, s * r * 0.55); root.add(instances(g.build(), chevs[s], { cast: false })); } void chev;

  // ---- 출발·결승·체크포인트·지름길 관문 ----
  const gate = (pi, s, text, color, { checker = false, tall = 6.4 } = {}) => {
    const P = paths[pi], q = track.at(pi, s), g = new THREE.Group(), w = P.wall - 0.3, f = new Geo();
    for (const sd of [-1, 1]) { f.box(0.55, tall, 0.55, '#f5e8cd', sd * w, tall / 2, 0).box(1, 0.5, 1, '#343e39', sd * w, 0.25, 0); for (let i = 0; i < 4; i++) f.box(0.58, 0.45, 0.58, color, sd * w, 1 + i * 1.3, 0); }
    f.box(w * 2 + 0.6, 1.5, 0.5, color, 0, tall - 0.3, 0); g.add(f.mesh());
    const bw = Math.min(w * 2, 13), m = new THREE.Mesh(new THREE.PlaneGeometry(bw, bw * 96 / 512 * 0.62), label(text, { bg: '#15231f', checker })); m.position.set(0, tall - 0.3, -0.28); m.rotation.y = Math.PI; g.add(m);
    g.position.set(q.x, q.y, q.z); g.rotation.y = q.h; root.add(g); return g;
  };
  const startS = track.main.closed ? 12 : track.spawn.s + 10;
  const line = s => { const g = new Geo(), n = Math.round(M.half * 2), i = Math.round(s / M.ds); for (let c = 0; c < n; c++) for (let r = 0; r < 2; r++) { const d = -M.half + c * M.half * 2 / n, e = d + M.half * 2 / n; const P = k => (x => pt(M, i + k, x, 0.05)); g.quad(P(r)(d), P(r)(e), P(r + 1)(e), P(r + 1)(d), (c + r) % 2 ? '#15231f' : '#f5e8cd'); } add(g, layer(6)); };
  gate(0, startS, track.main.closed ? 'START / FINISH' : 'START', '#f36c32', { checker: true, tall: 7.2 }); line(startS);
  if (!track.main.closed) { gate(0, track.finish, 'FINISH', '#f36c32', { checker: true, tall: 7.2 }); line(track.finish); }
  const cps = track.checkpoints.map(c => [[0, c.s], ...c.alt.map(a => [a.path, a.s])].map(([pi, s]) => {
    gate(pi, s, `CHECK ${c.i + 1}  ${c.name}`, pal.accent, { tall: 6 });
    const P = paths[pi], q = track.at(pi, s), m = new THREE.Mesh(new THREE.PlaneGeometry(P.wall * 2 - 1, 4.6), new THREE.MeshBasicMaterial({ color: '#f36c32', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
    m.position.set(q.x, q.y + 2.6, q.z); m.rotation.y = q.h; root.add(m); return m;
  }));
  for (const P of paths.slice(1)) gate(P.index, Math.min(26, P.length * 0.2), `지름길  ${P.name}`, '#f36c32', { tall: 5.4 });

  // ---- 장애물 ----
  const at = (p, h) => { const g = new THREE.Group(); g.position.set(p.x, p.y, p.z); g.rotation.y = h; root.add(g); return g; };
  const blockers = track.blockers.map(b => { const p = track.at(0, b.s), g = at(p, p.h); return { update: BLOCKERS[b.type](g, { skin: b.skin, wall: M.wall, palette: pal }), p: 0, g }; });
  const slick = data.mapId === 'frozen' ? '#bfe9fa' : '#15151c';
  const obstacles = track.obstacles.map(o => {
    const g = at(o, o.h);
    if (o.type === 'oil') { const c = new THREE.Mesh(new THREE.CircleGeometry(1.9, 18), new THREE.MeshPhongMaterial({ color: slick, shininess: 120, specular: '#8877aa', polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -12 })); c.rotation.x = -Math.PI / 2; c.position.y = 0.07; c.scale.y = 1.3; g.add(c); }
    else { const m = new THREE.Mesh(prefab(OBSTACLE_PROPS, o.type, pal), LOWPOLY); m.castShadow = true; g.add(m); }
    return { g, y: o.y, oil: o.type === 'oil', p: 0 };
  });
  return { root, blockers, obstacles, cps, anim, gridY, surfaces: SURFACES };
}

function waterfall() {
  const g = new THREE.Group(), f = new Geo();
  for (let i = 0; i < 9; i++) f.rock(6 + hash(i) * 4, ['#5f7358', '#6d7d62', '#4b6a44'][i % 3], -18 + i * 4.5, 6 + hash(i, 2) * 7, 4 + hash(i, 5) * 3, [1, 1.9, 0.9], [0, i, 0]);
  f.rock(4, '#5f7358', -7, 1, -5).rock(3, '#6d7d62', 8, 1, -5); g.add(f.mesh());
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#bfeee8'; x.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 60; i++) { x.fillStyle = i % 3 ? '#ffffff' : '#8fd8d2'; x.fillRect(hash(i) * 64, hash(i, 1) * 128, 2 + hash(i, 2) * 3, 16 + hash(i, 3) * 40); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 1.5); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(11, 26), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide })); m.position.set(0, 11, -3.4); g.add(m);
  const foam = new Geo(); for (let i = 0; i < 9; i++) foam.ball(1.4 + hash(i), '#eafaf7', -6 + i * 1.5, 0.4, -5 - hash(i, 4) * 2, [1, 0.6, 1]); g.add(foam.mesh(LOWPOLY, { cast: false }));
  return { g, update: (dt, time) => { t.offset.y = time * 0.9 % 1; } };
}

function buildings(root, list, { height, roadGap, fill }) {
  const chunks = new Map(), W = { N: ['#a8563f', '#b5664a'], W: ['#c9a98c', '#b98f72'], E: ['#d9dad2', '#c4cbc9'], '': ['#d8d3c6', '#c8c3b6'] }, GL = '#5f8ea6';
  const RED = /^(N5|N9|N1[0-9]|N2$|N20|N21|N4|N25|W3|W5|W1$|W1-|E8|E6|E20|N6)/, GLASS = /^(E4|E11|E16|E22|E19|N1$|N24|N26|N27|N28|W2|W8|E9|E7)/;
  for (const [code, , h, poly] of list) {
    const P = []; let cx = 0, cz = 0; for (let i = 0; i < poly.length; i += 2) { P.push([-poly[i], poly[i + 1]]); cx -= poly[i]; cz += poly[i + 1]; } cx /= P.length; cz /= P.length;
    // 게임용으로 넓힌 길과 겹치는 벽만 안쪽으로 당긴다
    for (const p of P) for (let k = 0; k < 14 && roadGap(...p) < 1.2; k++) { p[0] += (cx - p[0]) * 0.1; p[1] += (cz - p[1]) * 0.1; }
    if (roadGap(cx, cz) < 2) continue;
    const key = `${Math.floor(cx / 260)},${Math.floor(cz / 260)}`, g = chunks.get(key) ?? chunks.set(key, new Geo()).get(key);
    const y0 = Math.min(...P.map(p => height(...p))) - 0.6, c = RED.test(code) ? W.N : W[code[0]] ?? W[''], glass = GLASS.test(code), top = y0 + h + 0.6, fl = 3.6;
    if (THREE.ShapeUtils.area(P.map(p => new THREE.Vector2(p[0], p[1]))) > 0) P.reverse();
    P.forEach((a, i) => {
      const b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), q = (f, y, o = 0) => [a[0] + (b[0] - a[0]) * f - (b[1] - a[1]) / L * o, y, a[1] + (b[1] - a[1]) * f + (b[0] - a[0]) / L * o];
      if (L < 0.5) return;
      g.quad(q(0, y0), q(1, y0), q(1, top), q(0, top), c[i % 2]);
      if (L < 5) return;
      const m = 1.2 / L;
      for (let y = y0 + 1.9; y + 1.7 < top; y += fl) for (const o of [0.08]) { if (glass) g.quad(q(m, y, o), q(1 - m, y, o), q(1 - m, y + 2.4, o), q(m, y + 2.4, o), GL); else { const n = Math.max(1, Math.min(9, Math.floor(L / 5))); for (let k = 0; k < n; k++) { const s = (k + 0.18) / n, e = (k + 0.82) / n; g.quad(q(s, y, o), q(e, y, o), q(e, y + 1.5, o), q(s, y + 1.5, o), '#4b6672'); } } }
    });
    const pts = P.map(p => new THREE.Vector2(p[0], p[1]));
    for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(pts, [])) { const v = k => [P[k][0], top, P[k][1]]; const A = v(a), Bq = v(b), D = v(d); (Bq[2] - A[2]) * (D[0] - A[0]) - (Bq[0] - A[0]) * (D[2] - A[2]) > 0 ? g.tri(A, Bq, D, RED.test(code) ? '#8f4634' : '#aeb4b2') : g.tri(A, D, Bq, RED.test(code) ? '#8f4634' : '#aeb4b2'); }
    if (code === 'N3') g.ball(1, '#6fb7d6', cx, top - 3, cz, [34, 15, 46]);
    if (code === 'E4') g.box(50, 1.2, 50, '#e9edf0', cx, top + 1, cz, 0, 0.6, 0);
    P.forEach((a, i) => { const b = P[(i + 1) % P.length]; for (let f = 0; f < 1; f += 0.08) for (const r of [1, 0.6, 0.25]) fill(cx + (a[0] + (b[0] - a[0]) * f - cx) * r, cz + (a[1] + (b[1] - a[1]) * f - cz) * r, 3); });
  }
  for (const g of chunks.values()) root.add(g.mesh(DOUBLE, { receive: true }));
}
