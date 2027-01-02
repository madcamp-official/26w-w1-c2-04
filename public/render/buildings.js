// KAIST 건물과 캠퍼스 시설. 외곽선과 높이는 OpenStreetMap, 외벽은 그 건물을 찍은 공개 라이선스 사진을 펴서 만든 텍스처다 (ASSETS_LICENSES.md).
import * as THREE from 'three';
import { Geo, Surf, LOWPOLY, hash, instances, label } from './kit.js';

const FLOOR = 3.6;
/** 외벽: [사진 한 장의 폭 m, 층수, 창 없는 구간(가로 시작), 난간 색, 글자 색] */
const SKIN = {
  grid: [12, 3, null, '#eceeee', '#3a4046'], tile: [10, 2, 0, '#dfe0d6', '#e8641c'], dorm: [27, 5, null, '#dedfda', '#33383c'], hall: [18, 2, 0.34, '#bdbab8', '#25282b'],
  stone: [12, 1, 0, '#cfc7b6', '#2c2f31'], brick: [11, 2, null, '#8a6a5c', '#e9e4da'], ki: [12, 4, null, '#56666d', '#f0691e'], red: [10, 2, 0.64, '#d9cdc0', '#2b2b2b'], granite: [10, 2, 0.77, '#c9b8a8', '#2b2b2b'],
};
/** 건물 번호 → 외벽. 사진으로 확인한 건물이 먼저고, 사진이 없는 건물은 이웃과 어울리는 것으로 */
const LOOKS = [[/^E9$/, 'grid'], [/^E11$/, 'hall'], [/^E4$/, 'ki'], [/^E3/, 'tile'], [/^W4-/, 'dorm'], [/^(E16|E16-1)$/, 'red'], [/^(N4|N1[0-9]|N2[01]?|N12-1)$/, 'brick'], [/^(W6|W7|W5)/, 'dorm'], [/^(N1|E19|E22|N24|W8)$/, 'ki'], [/^(E14|E15|E13|N3|E5)$/, 'stone'], [/^E6|^N5|^N9|^E8|^E20|^W3|^N25/, 'brick'], [/^E2/, 'granite'], [/^(W1|N7|W2|E12|E10)/, 'hall'], [/미술관/, 'stone']];
const skinOf = (code, name, x, z) => LOOKS.find(([r]) => r.test(code || name))?.[1] ?? ['tile', 'stone', 'granite', 'hall'][Math.floor(hash(x, z) * 4)];

/** 건물 번호와 이름을 한 장에 모아 그린다. 반환: 글자 → [u0, v0, u1, v1, 가로/세로 비] */
function lettering(words) {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 2048; const x = c.getContext('2d'), at = new Map(); x.fillStyle = '#fff'; x.textBaseline = 'middle'; let X = 4, Y = 0; const H = 72;
  for (const w of new Set(words)) { x.font = '800 54px "Pretendard","Malgun Gothic",sans-serif'; const W = Math.ceil(x.measureText(w).width) + 10; if (X + W > 2044) { X = 4; Y += H; } x.fillText(w, X + 4, Y + H / 2 + 2); at.set(w, [X / 2048, 1 - (Y + H) / 2048, (X + W) / 2048, 1 - Y / 2048, W / H]); X += W + 8; }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return [t, at];
}
/** 다각형을 바깥(+)이나 안(−)으로 d만큼 민다 */
const offset = (P, d) => P.map((p, i) => { const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length], n = (u, v) => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; return [-(v[1] - u[1]) / l, (v[0] - u[0]) / l]; }, m = n(a, p), k = n(p, b), s = Math.max(0.35, 1 + m[0] * k[0] + m[1] * k[1]); return [p[0] + (m[0] + k[0]) / s * d, p[1] + (m[1] + k[1]) / s * d]; });
const within = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };

export function buildings({ root, mats, height, roadGap, fill }, list) {
  const M = Object.fromEntries(Object.keys(SKIN).map(n => [n, mats.keep(new THREE.MeshStandardMaterial({ map: mats.tex(`kaist/facade-${n}.webp`, { srgb: true }), roughnessMap: mats.tex(`kaist/facade-${n}-orm.webp`), metalnessMap: mats.tex(`kaist/facade-${n}-orm.webp`), roughness: 1, metalness: 1, vertexColors: true, side: THREE.DoubleSide, envMapIntensity: n === 'ki' ? 1.35 : 1, color: n === 'red' ? '#f1ddd4' : '#ffffff' }))]));
  const roofMat = mats.pbr('concrete', { size: 5, color: '#ffffff', side: THREE.DoubleSide }), chunks = new Map(), [sheet, words] = lettering(list.flatMap(([c, n]) => [c, n]).filter(Boolean)), signs = new Surf(), glow = new Surf();
  const tri3 = (roof, P, y, col) => { for (const t of THREE.ShapeUtils.triangulateShape(P.map(p => new THREE.Vector2(...p)), [])) { const [A, B, D] = t.map(k => [P[k][0], y, P[k][1]]); (B[2] - A[2]) * (D[0] - A[0]) - (B[0] - A[0]) * (D[2] - A[2]) > 0 ? roof.tri(A, B, D, col) : roof.tri(A, D, B, col); } };
  for (const [code, name, h, poly] of list) {
    let P = []; let cx = 0, cz = 0; for (let i = 0; i < poly.length; i += 2) { P.push([-poly[i], poly[i + 1]]); cx -= poly[i]; cz += poly[i + 1]; } cx /= P.length; cz /= P.length;
    for (const p of P) for (let k = 0; k < 14 && roadGap(...p) < 1.2; k++) { p[0] += (cx - p[0]) * 0.1; p[1] += (cz - p[1]) * 0.1; } // 게임용으로 넓힌 길과 겹치는 벽만 안쪽으로 당긴다
    if (roadGap(cx, cz) < 2) continue;
    P = P.filter((p, i) => Math.hypot(p[0] - P[(i + 1) % P.length][0], p[1] - P[(i + 1) % P.length][1]) > 0.3);
    if (THREE.ShapeUtils.area(P.map(p => new THREE.Vector2(...p))) > 0) P.reverse();
    const kind = skinOf(code, name, cx, cz), [TW, TF, blank, rim, ink] = SKIN[kind], bag = k => { const q = `${k}|${Math.floor(cx / 320)},${Math.floor(cz / 320)}`; return chunks.get(q) ?? chunks.set(q, k === 'roof' ? new Geo() : new Surf()).get(q); };
    const wall = bag(kind), roof = bag('roof'), y0 = Math.min(...P.map(p => height(...p))) - 0.3, floors = Math.max(1, Math.round(h / FLOOR)), top = y0 + floors * FLOOR, tone = 0.93 + hash(cx) * 0.1, faces = [];
    P.forEach((a, i) => {
      const b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L, q = (f, y, o = 0) => [a[0] + (b[0] - a[0]) * f + nx * o, y, a[1] + (b[1] - a[1]) * f + nz * o], solid = blank !== null && L < 2.4, n = Math.max(1, Math.round(L / TW));
      faces.push({ L, q, nx, nz, gap: roadGap(...q(0.5, 0, 3).filter((_, k) => k !== 1), 5) });
      const ys = [y0 - 1.5, y0, y0 + 2.5, top]; wall.grid(3, 1, (r, c) => [q(c, ys[r]), [solid ? blank + c * L / TW : L < TW * 0.75 ? c * L / TW : c * n, (ys[r] - y0) / (TF * FLOOR)], Array(3).fill(tone * (r < 2 ? 0.6 : 1))]);
      if (kind === 'brick') return;
      roof.quad(q(0, top - 0.35, 0.14), q(1, top - 0.35, 0.14), q(1, top + 0.9, 0.14), q(0, top + 0.9, 0.14), rim).quad(q(0, top + 0.9, 0.14), q(1, top + 0.9, 0.14), q(1, top + 0.9, -0.3), q(0, top + 0.9, -0.3), rim).quad(q(1, top, -0.3), q(0, top, -0.3), q(0, top + 0.9, -0.3), q(1, top + 0.9, -0.3), rim);
    });
    // 지붕: 벽돌 건물은 사진처럼 넓은 처마와 붉은 기와, 나머지는 난간을 두른 평지붕
    if (kind === 'brick') {
      const E = offset(P, 1.5), I = offset(P, -3.2), ok = I.every(p => within(P, ...p)) && P.every((_, i) => { const j = (i + 1) % P.length; return (I[j][0] - I[i][0]) * (P[j][0] - P[i][0]) + (I[j][1] - I[i][1]) * (P[j][1] - P[i][1]) > 0; }), yE = top + 0.1, yI = ok ? top + 2 : yE + 0.45, R = ok ? I : E;
      E.forEach((p, i) => { const j = (i + 1) % E.length, e = E[j], a = P[i], b = P[j]; roof.quad([p[0], yE, p[1]], [e[0], yE, e[1]], [e[0], yE + 0.45, e[1]], [p[0], yE + 0.45, p[1]], '#4d342c').quad([a[0], yE, a[1]], [b[0], yE, b[1]], [e[0], yE, e[1]], [p[0], yE, p[1]], '#8f8272'); if (ok) roof.quad([p[0], yE + 0.45, p[1]], [e[0], yE + 0.45, e[1]], [I[j][0], yI, I[j][1]], [I[i][0], yI, I[i][1]], hash(i, cx) > 0.5 ? '#8a4a3a' : '#7f4436'); });
      tri3(roof, R, yI, ok ? '#7a6a62' : '#8a4a3a');
    } else tri3(roof, P, top, '#a9aaa6');
    if (kind !== 'brick') for (let k = 0; k < 7; k++) { const p = P[k % P.length], f = 0.35 + hash(k, cx) * 0.45, x = p[0] + (cx - p[0]) * f, z = p[1] + (cz - p[1]) * f, w = 1.4 + hash(k, 3) * 2.6; if (floors < 3 || ![[w, w], [-w, w], [w, -w], [-w, -w]].every(([u, v]) => within(P, x + u, z + v))) continue; roof.box(w, 1 + hash(k, 4) * 1.6, w * 0.8, k % 3 ? '#b4b8b9' : '#d0cdc4', x, top + 0.8, z); }

    // 길에서 보이는 두 면의 위쪽 모서리에 번호와 이름을 단다. 실제 건물도 이 자리에 붙어 있다
    const word = (S, f, w, hgt, u, y, o, col) => { const [u0, v0, u1, v1] = words.get(w), C = new THREE.Color(col), W = words.get(w)[4] * hgt; S.grid(1, 1, (r, c) => [f.q((u + (c ? W : 0)) / f.L, y + r * hgt, o), [c ? u1 : u0, r ? v1 : v0], [C.r, C.g, C.b]]); return W; };
    const view = faces.filter(f => f.L > 7).sort((a, b) => (a.gap - a.L * 0.35) - (b.gap - b.L * 0.35)), picks = view.slice(0, 1); const other = view.find(f => Math.abs(f.nx * view[0].nx + f.nz * view[0].nz) < 0.6); if (other) picks.push(other);
    for (const f of picks) {
      const big = code && name ? 2 : 0, wc = code ? words.get(code)[4] * 2.3 : 0, sub = name ? Math.max(0.75, Math.min(code ? 1.35 : 1.6, (f.L - wc - 2.6) / words.get(name)[4])) : 0, wn = name ? words.get(name)[4] * sub : 0, W = wc + wn + (big ? 1.4 : 0.9); if (!(code || name) || W > f.L - 1) { if (!code || wc + 1 > f.L) continue; }
      const full = W <= f.L - 1, w = full ? W : wc + 0.9, y = top - (kind === 'brick' ? 2.75 : 2.3), x0 = f.L - w - 0.6;
      roof.quad(f.q(x0 / f.L, y - 0.1, 0.17), f.q((x0 + w) / f.L, y - 0.1, 0.17), f.q((x0 + w) / f.L, y + 2.5, 0.17), f.q(x0 / f.L, y + 2.5, 0.17), kind === 'brick' ? '#5b4038' : kind === 'ki' ? '#3d4b52' : '#f3f2ec');
      const S = kind === 'ki' ? glow : signs; let u = x0 + 0.4; if (code) u += word(S, f, code, 2.3, u, y, 0.24, ink) + 0.35; if (name && full) word(S, f, name, sub, u, y + (code ? 0.45 : 0.3), 0.24, ink);
    }
    // 현관: 길을 보는 면 한가운데 유리문과 차양
    const door = view[0]; if (door && door.L > 9 && floors > 1) {
      const at = door.L * (0.3 + hash(cz) * 0.25), yb = Math.max(y0, height(...door.q(at / door.L, 0, 1).filter((_, k) => k !== 1))) + 0.05, W = 6.4, D = 2.6, c = kind === 'tile' ? '#e0651f' : kind === 'brick' ? '#5a3a30' : '#d5d6d2', p = (u, y, o) => door.q((at + u) / door.L, y, o), bx = (u0, u1, y1, y2, o1, o2, col) => { const v = (u, y, o) => p(u, y, o); roof.quad(v(u0, y1, o2), v(u1, y1, o2), v(u1, y2, o2), v(u0, y2, o2), col).quad(v(u0, y2, o1), v(u0, y2, o2), v(u1, y2, o2), v(u1, y2, o1), col).quad(v(u0, y1, o1), v(u1, y1, o1), v(u1, y1, o2), v(u0, y1, o2), col).quad(v(u0, y1, o1), v(u0, y1, o2), v(u0, y2, o2), v(u0, y2, o1), col).quad(v(u1, y1, o2), v(u1, y1, o1), v(u1, y2, o1), v(u1, y2, o2), col); };
      bx(-0.4, W + 0.4, yb + 3, yb + 3.5, 0, D, c); bx(0, W, yb - 0.3, yb + 0.12, 0, D + 0.4, '#b9b5ac'); for (const u of [0, W - 0.35]) bx(u, u + 0.35, yb, yb + 3, D - 0.5, D - 0.15, '#cfcdc6'); bx(0.5, W - 0.5, yb + 0.1, yb + 2.9, 0, 0.12, '#1d2a2f'); for (let u = 0.5; u < W - 0.3; u += (W - 1) / 4) bx(u - 0.04, u + 0.04, yb + 0.1, yb + 2.9, 0.1, 0.18, '#aeb6b9');
    }
    if (kind === 'ki' && code === 'E4') { // 기둥 위에 뜬 유리 상자와 옥상 틀
      P.forEach((a, i) => { const f = faces[i]; if (!f) return; for (let u = 2; u < f.L - 1; u += 6) { const q = f.q(u / f.L, 0, 0.9); roof.cyl(0.38, 0.38, FLOOR + 1, '#e3e5e4', q[0], y0 + FLOOR / 2, q[2]); } const s = (o1, o2, y1, y2) => roof.quad(f.q(0, y1, o2), f.q(1, y1, o2), f.q(1, y2, o2), f.q(0, y2, o2), '#dfe3e5').quad(f.q(0, y2, o1), f.q(0, y2, o2), f.q(1, y2, o2), f.q(1, y2, o1), '#dfe3e5').quad(f.q(0, y1, o1), f.q(1, y1, o1), f.q(1, y1, o2), f.q(0, y1, o2), '#c8ccce'); s(0, 1.5, y0 + FLOOR, y0 + FLOOR + 0.5); });
      for (let i = 0; i < 3; i++) roof.box(46 - i * 6, 0.5, 30 - i * 5, '#dfe3e5', cx, top + 2.2 + i * 1.1, cz, 0, 0.6, 0);
    }
    if (code === 'N3') { // 류근철 스포츠 컴플렉스: 둥근 금속 지붕
      const s = new Surf(); s.grid(36, 18, (i, j) => { const u = i / 36 * 2 - 1, a = j / 18 * Math.PI, e = Math.sqrt(1 - Math.abs(u) ** 3.2 * 0.75), c = i % 2 ? 0.72 : 1; return [[cx + 4 - Math.cos(a) * 33 * e, top - 2 + Math.sin(a) ** 0.9 * 8.5 * e, 273 + u * 58], [j, i], [c, c, c]]; });
      root.add(s.mesh(mats.keep(new THREE.MeshStandardMaterial({ color: '#8f9aa1', vertexColors: true, metalness: 0.3, roughness: 0.55, side: THREE.DoubleSide })), { cast: true }));
    }
    P.forEach((a, i) => { const b = P[(i + 1) % P.length]; for (let f = 0; f < 1; f += 0.08) for (const r of [1, 0.6, 0.25]) fill(cx + (a[0] + (b[0] - a[0]) * f - cx) * r, cz + (a[1] + (b[1] - a[1]) * f - cz) * r, 3); });
  }
  for (const [k, g] of chunks) root.add(k.startsWith('roof') ? g.mesh(roofMat, { cast: true, receive: true }) : g.mesh(M[k.split('|')[0]], { cast: true }));
  const ink = o => mats.keep(new THREE.MeshStandardMaterial({ map: sheet, vertexColors: true, alphaTest: 0.35, roughness: 0.6, side: THREE.DoubleSide, ...o }));
  if (signs.pos.length) root.add(signs.mesh(ink({}))); if (glow.pos.length) root.add(glow.mesh(ink({ emissive: '#ff7a2a', emissiveMap: sheet, emissiveIntensity: 0.55 })));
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
}
