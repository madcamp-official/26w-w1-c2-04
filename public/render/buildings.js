// KAIST 건물과 캠퍼스 시설. 외곽선과 높이는 OpenStreetMap, 벽돌·화강석 외벽은 실제 캠퍼스 사진(CC BY-SA 4.0)에서 만든 텍스처다.
import * as THREE from 'three';
import { Geo, Surf, LOWPOLY, hash, instances, label } from './kit.js';
import { hulk } from './vehicles.js';

const RED = /^(N5|N9|N1[0-9]|N2$|N20|N21|N4|N25|W3|W5|W1$|W1-|E8|E6|E20|N6)/, GLASS = /^(E4|E11|E16|E22|E19|N1$|N24|N26|N27|N28|W2|W8|E9|E7)/;
const FLOOR = 3.6, TILE = 10;
/** 사진이 없는 외벽: 유리 커튼월과 콘크리트 띠창. 사진 타일과 같은 크기(2층 × 10m) */
function drawn(kind) {
  const mk = () => { const c = document.createElement('canvas'); c.width = 512; c.height = 384; return [c, c.getContext('2d')]; }, [c, x] = mk(), [o, y] = mk(), both = (a, b, w, h, col, rough, metal) => { x.fillStyle = col; x.fillRect(a, b, w, h); y.fillStyle = `rgb(0,${rough * 255},${metal * 255})`; y.fillRect(a, b, w, h); };
  const pane = (a, b, w, h, i) => { const l = 20 + hash(i, 4) * 15; both(a, b, w, h, `hsl(${192 + hash(i) * 14} 24% ${l}%)`, 0.08, 0.55); x.fillStyle = `rgba(214,228,232,${0.05 + hash(i, 2) * 0.12})`; x.fillRect(a, b, w, h * (0.25 + hash(i, 3) * 0.3)); if (hash(i, 7) > 0.82) { x.fillStyle = 'rgba(255,232,180,.35)'; x.fillRect(a + w * 0.2, b + 8, w * 0.6, 5); } };
  if (kind === 'glass') { both(0, 0, 512, 384, '#aeb6ba', 0.35, 0.7); for (let j = 0; j < 2; j++) for (let i = 0; i < 8; i++) { pane(i * 64 + 3, j * 192 + 4, 58, 132, i + j * 9); both(i * 64 + 3, j * 192 + 142, 58, 46, '#4d6067', 0.2, 0.4); } }
  else { both(0, 0, 512, 384, '#c9c6be', 0.88, 0); for (let i = 0; i < 2600; i++) { const v = 170 + hash(i, 5) * 60; x.fillStyle = `rgba(${v},${v},${v - 6},.16)`; x.fillRect(hash(i) * 512, hash(i, 2) * 384, 2 + hash(i, 3) * 8, 1 + hash(i, 4) * 12); } for (let j = 0; j < 2; j++) { both(0, j * 192 + 186, 512, 3, '#98958d', 0.9, 0); for (let i = 0; i < 4; i++) { both(i * 128 + 14, j * 192 + 38, 100, 92, '#8d9294', 0.4, 0.5); pane(i * 128 + 18, j * 192 + 42, 45, 84, i + j * 5 + 30); pane(i * 128 + 66, j * 192 + 42, 45, 84, i + j * 5 + 50); both(i * 128 + 10, j * 192 + 130, 108, 6, '#a9a69e', 0.8, 0); } } }
  return [c, o].map((q, i) => { const t = new THREE.CanvasTexture(q); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (!i) t.colorSpace = THREE.SRGBColorSpace; return t; });
}
export function buildings({ root, mats, height, roadGap, fill }, list) {
  const skin = (map, orm, k = {}) => mats.keep(new THREE.MeshStandardMaterial({ map, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1, vertexColors: true, side: THREE.DoubleSide, ...k }));
  const photo = (n, k) => skin(mats.tex(`kaist/facade-${n}.webp`, { srgb: true }), mats.tex(`kaist/facade-${n}-orm.webp`), k);
  const M = { red: photo('red', { color: '#f1ddd4' }), granite: photo('granite'), glass: skin(...drawn('glass'), { envMapIntensity: 1.25 }), plain: skin(...drawn('plain')), roof: mats.pbr('concrete', { size: 5, color: '#ffffff', side: THREE.DoubleSide }) };
  const SOLID = { red: [0.64, 3.4], granite: [0.77, 2.2] }, chunks = new Map();
  for (const [code, name, h, poly] of list) {
    const P = []; let cx = 0, cz = 0; for (let i = 0; i < poly.length; i += 2) { P.push([-poly[i], poly[i + 1]]); cx -= poly[i]; cz += poly[i + 1]; } cx /= P.length; cz /= P.length;
    for (const p of P) for (let k = 0; k < 14 && roadGap(...p) < 1.2; k++) { p[0] += (cx - p[0]) * 0.1; p[1] += (cz - p[1]) * 0.1; } // 게임용으로 넓힌 길과 겹치는 벽만 안쪽으로 당긴다
    if (roadGap(cx, cz) < 2) continue;
    if (THREE.ShapeUtils.area(P.map(p => new THREE.Vector2(...p))) > 0) P.reverse();
    const kind = GLASS.test(code) ? 'glass' : RED.test(code) ? 'red' : hash(cx, cz) > 0.5 ? 'granite' : 'plain', bag = k => { const q = `${k}|${Math.floor(cx / 320)},${Math.floor(cz / 320)}`; return chunks.get(q) ?? chunks.set(q, k === 'roof' ? new Geo() : new Surf()).get(q); };
    const wall = bag(kind), roof = bag('roof'), y0 = Math.min(...P.map(p => height(...p))) - 0.3, floors = Math.max(1, Math.round(h / FLOOR)), top = y0 + floors * FLOOR, tone = 0.9 + hash(cx) * 0.12, rim = kind === 'red' ? '#d9cdc0' : '#dcdcd6';
    P.forEach((a, i) => {
      const b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.3) return;
      const nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L, q = (f, y, o = 0) => [a[0] + (b[0] - a[0]) * f + nx * o, y, a[1] + (b[1] - a[1]) * f + nz * o], S = SOLID[kind], solid = S && L <= S[1], n = Math.max(1, Math.round(L / TILE));
      const ys = [y0 - 1.5, y0, y0 + 2.5, top]; wall.grid(3, 1, (r, c) => [q(c, ys[r]), [solid ? S[0] + c * L / TILE : L < 6 ? c * L / TILE : c * n, (ys[r] - y0) / (2 * FLOOR)], Array(3).fill(tone * (r < 2 ? 0.55 : 1))]);
      // 난간벽
      roof.quad(q(0, top - 0.35, 0.14), q(1, top - 0.35, 0.14), q(1, top + 0.8, 0.14), q(0, top + 0.8, 0.14), rim).quad(q(0, top + 0.8, 0.14), q(1, top + 0.8, 0.14), q(1, top + 0.8, -0.3), q(0, top + 0.8, -0.3), rim).quad(q(1, top, -0.3), q(0, top, -0.3), q(0, top + 0.8, -0.3), q(1, top + 0.8, -0.3), rim);
    });
    for (const t of THREE.ShapeUtils.triangulateShape(P.map(p => new THREE.Vector2(...p)), [])) { const [A, B, D] = t.map(k => [P[k][0], top, P[k][1]]); (B[2] - A[2]) * (D[0] - A[0]) - (B[0] - A[0]) * (D[2] - A[2]) > 0 ? roof.tri(A, B, D, '#a9aaa6') : roof.tri(A, D, B, '#a9aaa6'); }
    const inside = (x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
    for (let k = 0; k < 7; k++) { const p = P[k % P.length], f = 0.35 + hash(k, cx) * 0.45, x = p[0] + (cx - p[0]) * f, z = p[1] + (cz - p[1]) * f, w = 1.4 + hash(k, 3) * 2.6; if (floors < 3 || ![[w, w], [-w, w], [w, -w], [-w, -w]].every(([u, v]) => inside(x + u, z + v))) continue; roof.box(w, 1 + hash(k, 4) * 1.6, w * 0.8, k % 3 ? '#b4b8b9' : '#d0cdc4', x, top + 0.8, z); }
    if (code === 'N3') { // 류근철 스포츠 컴플렉스: 둥근 금속 지붕
      const s = new Surf(); s.grid(36, 18, (i, j) => { const u = i / 36 * 2 - 1, a = j / 18 * Math.PI, e = Math.sqrt(1 - Math.abs(u) ** 3.2 * 0.75), c = i % 2 ? 0.72 : 1; return [[cx + 4 - Math.cos(a) * 33 * e, top - 2 + Math.sin(a) ** 0.9 * 8.5 * e, 273 + u * 58], [j, i], [c, c, c]]; });
      root.add(s.mesh(mats.keep(new THREE.MeshStandardMaterial({ color: '#8f9aa1', vertexColors: true, metalness: 0.3, roughness: 0.55, side: THREE.DoubleSide })), { cast: true }));
    }
    if (code === 'E4') for (let i = 0; i < 3; i++) roof.box(46 - i * 6, 0.5, 30 - i * 5, '#dfe3e5', cx, top + 2.2 + i * 1.1, cz, 0, 0.6, 0);
    P.forEach((a, i) => { const b = P[(i + 1) % P.length]; for (let f = 0; f < 1; f += 0.08) for (const r of [1, 0.6, 0.25]) fill(cx + (a[0] + (b[0] - a[0]) * f - cx) * r, cz + (a[1] + (b[1] - a[1]) * f - cz) * r, 3); });
  }
  for (const [k, g] of chunks) root.add(k.startsWith('roof') ? g.mesh(M.roof, { receive: true }) : g.mesh(M[k.split('|')[0]], { cast: true }));
}

/** 정문, 오리연못, 운동장, 주차된 차 */
export function campus({ root, track, mats, height, roadGap, fill, anim, lakes }, deco) {
  const P = track.paths[0], stone = mats.keep(new THREE.MeshStandardMaterial({ map: mats.tex('kaist/gate.webp', { srgb: true }), roughness: 0.85 })), put = (m, x, y, z, ry = 0) => { m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; root.add(m); return m; };
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) { const q = track.at(0, 42 + i * 2.6, s * (P.wall + 1.9 + i * 1.5)); if (roadGap(q.x, q.z) < 0.9) continue; put(new THREE.Mesh(new THREE.BoxGeometry(1.5, 7.4 - i * 2.4, 1.5), stone), q.x, q.y + 3.4 - i * 1.2, q.z, q.h); fill(q.x, q.z, 3); }
  { const q = track.at(0, 47, P.wall + 6); if (roadGap(q.x, q.z) > 4) { const g = new THREE.Group(); g.add(new Geo().box(9, 1.9, 0.9, '#d8d4ca', 0, 0.8, 0).mesh(mats.pbr('concrete', { size: 3 }))); const m = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 1.35), label('KAIST', { bg: '#d8d4ca', fg: '#14508c' })); m.rotation.y = Math.PI; m.position.set(0, 0.95, -0.47); g.add(m); g.position.set(q.x, q.y, q.z); g.rotation.y = q.h - 0.25; root.add(g); } }

  const turf = mats.keep(mats.pbr('grass', { size: 3, color: '#b9d99a', side: THREE.DoubleSide }).clone()), court = mats.keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })), lines = new Geo();
  for (const m of [turf, court]) { m.polygonOffset = true; m.polygonOffsetFactor = -3; m.polygonOffsetUnits = -6; }
  const A = new Surf(), B = new Surf();
  for (const p of deco.pitches ?? []) {
    const c = [0, 2, 4, 6].map(i => [-p[i], p[i + 1]]), at = (u, v) => [0, 1].map(k => (c[0][k] * (1 - u) + c[1][k] * u) * (1 - v) + (c[3][k] * (1 - u) + c[2][k] * u) * v), size = Math.hypot(c[0][0] - c[1][0], c[0][1] - c[1][1]) * Math.hypot(c[1][0] - c[2][0], c[1][1] - c[2][1]), big = size > 1200;
    if (c.some(q => roadGap(...q) < 1)) continue;
    const y = Math.max(...c.map(q => height(...q)), height(...at(0.5, 0.5))) + 0.12, pt = (u, v, o = 0.03) => { const q = at(u, v); return [q[0], y + o, q[1]]; };
    (big ? A : B).grid(1, 1, (i, j) => { const q = pt(i, j, 0); return [q, [q[0], q[2]], big ? [1, 1, 1] : [0.16, 0.34, 0.27]]; }); for (let i = 0.1; i < 1; i += 0.2) for (let j = 0.1; j < 1; j += 0.2) fill(...at(i, j), 4);
    const t = big ? 0.004 : 0.008, bar = (u0, v0, u1, v1) => lines.quad(pt(u0, v0), pt(u1, v0), pt(u1, v1), pt(u0, v1), '#e9e9e2'); for (const e of [0.03, 0.97]) { bar(0.03, e - t, 0.97, e + t); bar(e - t, 0.03, e + t, 0.97); } bar(0.03, 0.5 - t, 0.97, 0.5 + t);
  }
  if (A.pos.length) root.add(A.mesh(turf)); if (B.pos.length) root.add(B.mesh(court)); if (lines.pos.length) root.add(lines.mesh(court, { cast: false, receive: true }));

  // 오리연못 분수와 조형물
  const pond = lakes[0]; if (pond) {
    // 물가에서 가장 먼 세 곳에 분수를 둔다
    const P2 = []; for (let i = 0; i < pond.points.length; i += 2) P2.push([-pond.points[i], pond.points[i + 1]]);
    const wet = (x, z) => { let c = false; for (let i = 0, j = P2.length - 1; i < P2.length; j = i++) if ((P2[i][1] > z) !== (P2[j][1] > z) && x < (P2[j][0] - P2[i][0]) * (z - P2[i][1]) / (P2[j][1] - P2[i][1]) + P2[i][0]) c = !c; return c; }, spots = [];
    for (let x = Math.min(...P2.map(p => p[0])); x < Math.max(...P2.map(p => p[0])); x += 3) for (let z = Math.min(...P2.map(p => p[1])); z < Math.max(...P2.map(p => p[1])); z += 3) if (wet(x, z) && roadGap(x, z) > 2) spots.push([x, z, Math.min(...P2.map(p => Math.hypot(p[0] - x, p[1] - z)))]);
    const jets = []; for (const s of spots.sort((a, b) => b[2] - a[2])) if (jets.length < 3 && s[2] > 1.5 && jets.every(j => Math.hypot(j[0] - s[0], j[1] - s[1]) > 11)) jets.push(s);
    const N = 70, pos = new Float32Array(jets.length * N * 3), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), r = x.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, '#ffffff'); r.addColorStop(1, '#ffffff00'); x.fillStyle = r; x.fillRect(0, 0, 32, 32);
    const m = new THREE.Points(g, mats.keep(new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), color: '#eef6fa', size: 0.85, transparent: true, opacity: 0.5, depthWrite: false }))); m.frustumCulled = false; root.add(m);
    anim.push((dt, t) => { jets.forEach(([jx, jz], j) => { for (let i = 0; i < N; i++) { const k = (t * 0.55 + i / N) % 1, u = k * 2.2, a = hash(i, j) * 6.28, o = (j * N + i) * 3, sp = 0.35 + hash(i, j + 5) * 0.75; pos[o] = jx + Math.cos(a) * sp * u; pos[o + 1] = pond.y + 10.5 * u - 4.9 * u * u; pos[o + 2] = jz + Math.sin(a) * sp * u; } }); g.attributes.position.needsUpdate = true; });
    for (const [k, col] of [[0, '#b8392f'], [1, '#2d5f9e']]) { class Twist extends THREE.Curve { getPoint(t, out = new THREE.Vector3()) { const a = t * 5.2 + k * Math.PI; return out.set(Math.cos(a) * (1.5 - t * 0.7), t * 7, Math.sin(a) * (1.5 - t * 0.7)); } } const s = new THREE.Mesh(new THREE.TubeGeometry(new Twist(), 50, 0.26, 10), mats.keep(new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.2 }))), q = [-44, -214]; if (roadGap(...q) > 2) put(s, q[0], height(...q) - 0.2, q[1]); }
  }

  // 주차된 차
  const h = hulk(false, '#e8ecef'), cars = [], wheels = []; mats.keep(h.mat);
  for (const [type, e, n, rot] of deco.placed ?? []) if (type === 'parked') for (let i = -1; i < 3; i++) { const ry = -rot * Math.PI / 180, x = -e + Math.cos(ry) * i * 2.9, z = n - Math.sin(ry) * i * 2.9; if (hash(i, e) < 0.2 || roadGap(x, z) < 2.6 || cars.some(c => Math.hypot(c.x - x, c.z - z) < 2.7)) continue; const y = height(x, z) + 0.05; cars.push({ x, y, z, ry }); fill(x, z, 3); for (const a of [-1, 1]) for (const b of [-1, 1]) { const u = a * h.x, v = b * h.z; wheels.push({ x: x + Math.cos(ry) * u + Math.sin(ry) * v, y: y + h.r, z: z - Math.sin(ry) * u + Math.cos(ry) * v, ry }); } }
  if (cars.length) { root.add(instances(h.geo, cars, { material: h.mat, receive: true, tint: ['#ffffff', '#8f979c', '#3b4046', '#c9ced1', '#4a617c', '#a14a40'], range: [0, 320] })); h.wheel.forEach(w => root.add(instances(w, wheels, { material: LOWPOLY, cast: false, range: [0, 160] }))); }
}
