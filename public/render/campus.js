// KAIST 캠퍼스 바닥과 시설물: 주차장, 보행로, 자전거 거치대, 버스 정류장, 쉼터, 산울타리, 가로수와 숲, 조형물.
// 위치는 모두 OpenStreetMap의 실제 좌표(kaist-data.js)이고 생김새는 캠퍼스 사진을 보고 만들었다.
import * as THREE from 'three';
import { Geo, LOWPOLY, hash, instances } from './kit.js';
import { CAMPUS } from './kaist-data.js';

const pts = (f, k = 0) => { const P = []; for (let i = k; i < f.length; i += 2) P.push([-f[i], f[i + 1]]); return P; };
const inside = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };

/** 반환값: 심을 나무 목록 { 종류: [{x, y, z, ry, k}] } */
export function grounds({ root, track, mats, height, roadGap, fill, occ, key, wetAt }) {
  const near = (x, z, r) => roadGap(x, z, 4) < r, out = { broadleaf: [], pine: [], cherry: [], bush: [] }, built = new Set(occ); // built: 건물과 샛길이 차지한 칸
  const flat = (m, f) => { m = mats.keep(m.clone()); m.polygonOffset = true; m.polygonOffsetFactor = -f; m.polygonOffsetUnits = -f * 2; return m; };
  const lot = new Geo(), walk = new Geo(), line = new Geo(), kit = new Geo(), glass = new Geo(), cars = [], bikes = [], benches = new Geo();
  const on = (x, z, o) => [x, height(x, z) + o, z];
  /** 땅의 굴곡을 따라가게 세모를 잘게 나눠 깐다 */
  const drape = (G, a, b, c, o, col, n = 0) => { const L = [[a, b], [b, c], [c, a]].map(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1])), k = L.indexOf(Math.max(...L)); if (L[k] > 7 && n < 9) { const [p, q, r] = [[a, b, c], [b, c, a], [c, a, b]][k], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; drape(G, p, m, r, o, col, n + 1); drape(G, m, q, r, o, col, n + 1); return; } G.tri(...((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0 ? [a, b, c] : [a, c, b]).map(p => on(p[0], p[1], o)), col); };

  // ---- 주차장 ----
  for (const f of CAMPUS.parking) {
    const P = pts(f), cx = P.reduce((s, p) => s + p[0], 0) / P.length, cz = P.reduce((s, p) => s + p[1], 0) / P.length; if (!near(cx, cz, 120) || P.some(p => roadGap(...p) < 0.4)) continue;
    for (const t of THREE.ShapeUtils.triangulateShape(P.map(p => new THREE.Vector2(...p)), [])) drape(lot, ...t.map(k => P[k]), 0.05, '#8d8f90');
    const X = P.map(p => p[0]), Z = P.map(p => p[1]); for (let x = Math.min(...X); x <= Math.max(...X); x += 3) for (let z = Math.min(...Z); z <= Math.max(...Z); z += 3) if (inside(P, x, z)) fill(x, z, 1);
    P.forEach((a, i) => { // 긴 변을 따라 주차선을 긋고 차를 댄다
      const b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 9) return; const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L; let nx = -uz, nz = ux; if (!inside(P, (a[0] + b[0]) / 2 + nx, (a[1] + b[1]) / 2 + nz)) { nx = -nx; nz = -nz; }
      for (let s = 0.4; s < L - 0.3; s += 2.55) {
        const q = (u, v) => [a[0] + ux * u + nx * v, a[1] + uz * u + nz * v]; if (!inside(P, ...q(s + 0.1, 5.2)) || !near(...q(s, 2), 80)) continue;
        const A = q(s, 0.3), B = q(s + 0.12, 0.3), C = q(s + 0.12, 5.1), D = q(s, 5.1); drape(line, A, B, C, 0.075, '#e8e8e4'); drape(line, A, C, D, 0.075, '#e8e8e4');
        const m = q(s + 1.3, 2.8); if (s + 2.5 > L || hash(s, cx) < 0.38 || cars.length > 520 || cars.some(c => Math.abs(c.x - m[0]) + Math.abs(c.z - m[1]) < 3.1 && Math.hypot(c.x - m[0], c.z - m[1]) < 2.45)) continue;
        cars.push({ x: m[0], y: height(...m) + 0.07, z: m[1], ry: Math.atan2(nx, nz) + (hash(s, 9) > 0.7 ? Math.PI : 0) });
      }
    });
  }
  if (cars.length) mats.model('parked').then(ps => ps.length && root.add(instances(ps[0].geo, cars, { material: ps[0].mat, receive: true, cell: 90, tint: ['#ffffff', '#e9ebec', '#8f979c', '#2b2f33', '#c9ced1', '#4a617c', '#f2f2f0', '#55585b', '#8d332c'], range: [0, 190] })));

  // ---- 보행로: 붉은 벽돌 블록과 회색 블록 ----
  for (const f of CAMPUS.paths) {
    const P = pts(f, 1); if (!P.some(p => near(...p, 90))) continue; const tone = f[0] ? '#b9b6ae' : hash(f[1], f[2]) > 0.45 ? '#a98b7c' : '#b3aea4';
    for (let i = 1; i < P.length; i++) { const [a, b] = [P[i - 1], P[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 4)), nx = -(b[1] - a[1]) / L * 1.15, nz = (b[0] - a[0]) / L * 1.15; for (let k = 0; k < n; k++) { const [p, q] = [k / n, (k + 1) / n].map(t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); if (roadGap(...p) < 1.7 || roadGap(...q) < 1.7 || !near(...p, 90) || built.has(key(...p)) && built.has(key(...q)) || wetAt(...p)) continue; occ.add(key(...p)); const c = [[p[0] - nx, p[1] - nz], [q[0] - nx, q[1] - nz], [q[0] + nx, q[1] + nz], [p[0] + nx, p[1] + nz]]; drape(walk, c[0], c[1], c[2], 0.045, tone); drape(walk, c[0], c[2], c[3], 0.045, tone); } }
  }

  // ---- 자전거 거치대: 휘어진 지붕 아래 자전거가 빽빽하다 ----
  for (const [e, n, L, a] of CAMPUS.racks) {
    const x = -e, z = n, ry = -a, len = Math.max(5, L); if (!near(x, z, 70) || roadGap(x, z) < 2.6 || wetAt(x, z)) continue; const y = height(x, z), g = new Geo(), at = (u, v) => [x + Math.sin(ry) * u + Math.cos(ry) * v, z + Math.cos(ry) * u - Math.sin(ry) * v];
    const clear = [-len / 2, 0, len / 2].every(u => roadGap(...at(u, 0)) > 2.2); if (!clear) continue;
    for (let u = -len / 2 + 0.5; u <= len / 2 - 0.4; u += 3) { const p = at(u, -1); kit.cyl(0.05, 0.05, 2.4, '#d9dcdd', p[0], y + 1.2, p[1]); const q = at(u, -0.2); kit.add(new THREE.BoxGeometry(2.3, 0.07, 0.07), '#d9dcdd', [q[0], y + 2.45, q[1]], [0, ry, -0.14]); }
    for (let k = 0; k < 6; k++) { const v0 = -1.25 + k * 0.42, v1 = v0 + 0.42, r = v => 2.2 + 0.42 * Math.sin((v + 1.25) / 2.5 * 2.2 + 0.25); const [A, B] = [v0, v1].map(v => at(-len / 2, v)), [C, D] = [v1, v0].map(v => at(len / 2, v)); glass.quad([A[0], y + r(v0), A[1]], [B[0], y + r(v1), B[1]], [C[0], y + r(v1), C[1]], [D[0], y + r(v0), D[1]], '#dfe6e6'); }
    for (let u = -len / 2 + 0.5, i = 0; u < len / 2 - 0.3; u += 0.62, i++) if (hash(i, e) > 0.25) { const p = at(u, 0.15); bikes.push({ x: p[0], y: y + 0.02, z: p[1], ry: ry + Math.PI / 2 + (hash(i, n) - 0.5) * 0.24, rz: (hash(i, 4) - 0.5) * 0.2 }); }
    for (let u = -len / 2; u < len / 2; u += 3) fill(...at(u, 0), 2);
  }
  if (bikes.length) mats.model('bicycle').then(ps => ps.forEach(p => { const b = p.geo.boundingBox; root.add(instances(p.geo, bikes.filter(q => near(q.x, q.z, 45)), { material: p.mat, cell: 40, cast: false, receive: true, tint: ['#ffffff', '#c6d3e6', '#e6c6bd', '#9ca3a8', '#d5e0bf'], range: [0, 62] })); void b; }));

  // ---- 버스 정류장과 쉼터 ----
  const face = (x, z) => { let m = null; for (const [pi, i] of track.near(x, z, 2)) { const p = track.paths[pi].samples[i], d = Math.hypot(p.x - x, p.z - z); if (!m || d < m[0]) m = [d, p, track.paths[pi]]; } return m; }, stops = [];
  for (const [e, n] of CAMPUS.stops) { const m = face(-e, n); if (!m || m[0] > 30) continue; const [, p, P] = m, side = Math.sign((-e - p.x) * Math.cos(p.h) - (n - p.z) * Math.sin(p.h)) || 1, d = side * Math.max(P.wall + 2.2, Math.min(m[0], P.wall + 5)), x = p.x + Math.cos(p.h) * d, z = p.z - Math.sin(p.h) * d; if (roadGap(x, z) < 1.4 || built.has(key(x, z)) || stops.some(s => Math.hypot(s.x - x, s.z - z) < 14)) continue; stops.push({ x, y: height(x, z) + 0.06, z, ry: Math.atan2(p.x - x, p.z - z) }); fill(x, z, 4); }
  if (stops.length) mats.model('busstop').then(ps => { if (!ps.length) return; const box = new THREE.Box3(); ps.forEach(p => box.union(p.geo.boundingBox)); const s = box.getSize(new THREE.Vector3()), wide = s.x > s.z, k = 4.6 / Math.max(s.x, s.z); ps.forEach(p => root.add(instances(p.geo, stops.map(q => ({ ...q, k, y: q.y - box.min.y * k, ry: q.ry + (wide ? 0 : Math.PI / 2) })), { material: p.mat, receive: true, range: [0, 320] }))); });
  for (const [e, n, type] of CAMPUS.shelters) { const x = -e, z = n; if (type === 'public_transport' || roadGap(x, z) < 4 || built.has(key(x, z)) || wetAt(x, z)) continue; const y = height(x, z), ry = hash(e, n) * 3, g = (u, v) => [x + Math.cos(ry) * u + Math.sin(ry) * v, z - Math.sin(ry) * u + Math.cos(ry) * v]; for (const u of [-1.7, 1.7]) for (const v of [-1.7, 1.7]) { const p = g(u, v); benches.box(0.2, 2.7, 0.2, '#6d4a31', p[0], y + 1.3, p[1], 0, ry, 0); } for (let i = -5; i <= 5; i++) { const p = g(0, i * 0.42); benches.box(4.6, 0.12, 0.14, '#7b5438', p[0], y + 2.78, p[1], 0, ry, 0); } for (const v of [-1.1, 1.1]) { const p = g(0, v); benches.box(3, 0.09, 0.45, '#9a6b47', p[0], y + 0.5, p[1], 0, ry, 0).box(2.6, 0.45, 0.1, '#5d4130', p[0], y + 0.23, p[1], 0, ry, 0); } const t = g(0, 0); benches.box(2.4, 0.09, 0.8, '#a8764e', t[0], y + 0.8, t[1], 0, ry, 0).box(0.3, 0.8, 0.4, '#5d4130', t[0], y + 0.4, t[1], 0, ry, 0); fill(x, z, 4); }

  // ---- 조형물: 장영실상, 석림의 종, 급수탑, 굴뚝, 국기 게양대 ----
  const art = new Geo(), stone = new Geo(), free = (x, z) => roadGap(x, z) > 3 && !wetAt(x, z);
  { const x = 38, z = -91; if (free(x, z)) { const y = height(x, z); for (const [w, h, d] of [[15, 0.3, 7], [11.5, 0.6, 5.2], [8, 0.9, 3.6]]) stone.box(w, h, d, '#c9c8c2', x, y + h / 2, z); stone.box(2.4, 1.1, 2, '#d5d3cb', x, y + 1.4, z); const b = '#6f4a32', Y = y + 1.95; // 관모를 쓰고 도포를 입은 청동상
      art.add(new THREE.LatheGeometry([[0.62, 0], [0.56, 0.5], [0.5, 1.2], [0.44, 1.75], [0.5, 2.1], [0.47, 2.45], [0.2, 2.62], [0.13, 2.72]].map(p => new THREE.Vector2(...p)), 20), b, [x, Y, z], [0, 0, 0], [1, 1, 0.72]).ball(0.23, b, x, Y + 2.95, z, [0.9, 1.15, 1]).cyl(0.26, 0.27, 0.2, b, x, Y + 3.2, z, [0, 0, 0], 16).cyl(0.17, 0.2, 0.26, b, x, Y + 3.38, z - 0.05, [0, 0, 0], 16).box(0.66, 0.06, 0.12, b, x, Y + 3.25, z - 0.2); for (const s of [-1, 1]) art.cyl(0.13, 0.24, 1.15, b, x + s * 0.5, Y + 1.85, z + 0.14, [-0.35, 0, s * 0.28], 12); art.cyl(0.28, 0.33, 1.3, b, x - 0.85, Y + 0.65, z, [0, 0, 0], 14); fill(x, z, 8); } }
  { const x = -13, z = -218; if (free(x, z)) { const y = height(x, z); for (const u of [-1.5, 1.5]) for (const v of [-1.5, 1.5]) stone.box(0.5, 7, 0.5, '#d8d5cc', x + u, y + 3.5, z + v); stone.box(4.2, 0.5, 4.2, '#c9c5ba', x, y + 7.1, z).cone(3.1, 1.6, '#5d6a68', x, y + 8.1, z, 4, [0, Math.PI / 4, 0]); art.add(new THREE.LatheGeometry([[0.85, 0], [0.8, 0.25], [0.62, 0.9], [0.5, 1.35], [0.2, 1.55], [0, 1.58]].map(p => new THREE.Vector2(...p)), 20), '#7a6238', [x, y + 4.7, z]); fill(x, z, 4); } }
  { const x = 449, z = -11; if (free(x, z)) { const y = height(x, z); stone.cyl(1.5, 2, 20, '#d9d8d2', x, y + 10, z, [0, 0, 0], 20).cyl(5, 1.7, 4, '#dedcd5', x, y + 21.5, z, [0, 0, 0], 24).cyl(5, 5, 4, '#e6e4dd', x, y + 25.5, z, [0, 0, 0], 24).cone(5.1, 1.2, '#bdbbb4', x, y + 28, z, 24); fill(x, z, 6); } }
  { const x = 192, z = 492; if (free(x, z)) { const y = height(x, z); stone.cyl(0.9, 1.5, 34, '#cfcbc2', x, y + 17, z, [0, 0, 0], 18); for (const h of [24, 28, 32]) stone.cyl(1.25, 1.27, 1.6, '#b3433a', x, y + h, z, [0, 0, 0], 18); fill(x, z, 4); } }
  for (let i = 0; i < 3; i++) { const x = 230 + i * 3, z = -437; if (!free(x, z)) continue; const y = height(x, z); stone.cyl(0.06, 0.09, 11, '#e4e7e8', x, y + 5.5, z).box(0.04, 1.3, 2, ['#f4f4f2', '#14508c', '#f4f4f2'][i], x, y + 10.1, z + 1.05); }

  // ---- 나무: 실제 가로수 줄, 숲, 산울타리 ----
  const put = (t, x, z, k) => { if (roadGap(x, z) < 1.8 || occ.has(key(x, z)) || wetAt(x, z)) return; fill(x, z, 1); out[t].push({ x, y: height(x, z) - 0.12, z, ry: hash(x, z) * 6.28, k }); };
  for (const f of CAMPUS.rows) { const P = pts(f); for (let i = 1; i < P.length; i++) { const [a, b] = [P[i - 1], P[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = 3; s < L; s += 7.5) put(hash(f[0]) > 0.35 ? 'broadleaf' : 'pine', a[0] + (b[0] - a[0]) * s / L, a[1] + (b[1] - a[1]) * s / L, 1.05 + hash(s, f[1]) * 0.4); } }
  for (const [e, n] of CAMPUS.trees) put('pine', -e, n, 1.5);
  for (const f of CAMPUS.hedges) { const P = pts(f); for (let i = 1; i < P.length; i++) { const [a, b] = [P[i - 1], P[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = 0.5; s < L; s += 1.5) { const x = a[0] + (b[0] - a[0]) * s / L, z = a[1] + (b[1] - a[1]) * s / L; if (roadGap(x, z) > 0.8) out.bush.push({ x, y: height(x, z) - 0.1, z, ry: hash(s) * 6, k: 0.5 + hash(s, 3) * 0.12 }); } } }
  let wood = 0; for (const f of CAMPUS.woods) { const P = pts(f), X = P.map(p => p[0]), Z = P.map(p => p[1]); for (let x = Math.min(...X); x < Math.max(...X); x += 7.5) for (let z = Math.min(...Z); z < Math.max(...Z); z += 7.5) { const u = x + (hash(x, z) - 0.5) * 6, v = z + (hash(z, x) - 0.5) * 6; if (wood > 950 * mats.Q.density || !inside(P, u, v) || !near(u, v, 130)) continue; wood++; put(hash(u, v) > 0.42 ? 'pine' : 'broadleaf', u, v, 1 + hash(v, u) * 0.65); } }

  const add = (G, m, o = {}) => { if (G.pos.length) root.add(G.mesh(m, { cast: false, receive: true, ...o })); };
  add(lot, flat(mats.pbr('asphalt', { size: 5, side: THREE.DoubleSide, rough: 0.95 }), 2)); add(walk, flat(mats.pbr('concrete', { size: 2.2, side: THREE.DoubleSide, rough: 0.95 }), 1)); add(line, flat(LOWPOLY, 4));
  add(kit, LOWPOLY, { cast: true }); add(glass, mats.keep(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.72, roughness: 0.25, side: THREE.DoubleSide })), { cast: true }); add(benches, mats.pbr('planks', { size: 2.2 }), { cast: true });
  add(stone, mats.pbr('concrete', { size: 3 }), { cast: true }); if (art.pos.length) { const m = new THREE.Mesh(art.build({ smooth: 0.9 }), mats.keep(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.42 }))); m.castShadow = true; root.add(m); }
  return out;
}
