// 차량 외형. 물리 크기는 모두 같고 모양만 다르다. 로컬 +z가 앞, +x가 왼쪽.
// 차체는 옆모습·폭 곡선으로 만든 매끄러운 곡면이고, 유리·등·패널선·도색·녹은 차체 도면(캔버스)에 그려 입힌다.
import * as THREE from 'three';
import { Geo, hash } from './kit.js';
import { softParticle } from './materials.js';

/** 점들을 지나는 넘치지 않는 곡선 (monotone cubic) */
function mono(P) {
  const n = P.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return x => {
    if (x <= P[0][0]) return P[0][1]; if (x >= P[n - 1][0]) return P[n - 1][1];
    let i = 0; while (x > P[i + 1][0]) i++;
    const h = P[i + 1][0] - P[i][0], t = (x - P[i][0]) / h, a = t * t, b = a * t;
    return (2 * b - 3 * a + 1) * P[i][1] + (b - 2 * a + t) * h * m[i] + (-2 * b + 3 * a) * P[i + 1][1] + (b - a) * h * m[i + 1];
  };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// top: 중심선 지붕선, belt: 어깨선, wide: 반폭, roof: 윗면 가장자리 반폭, sill: 차체 아랫단. [z, 값]
const SPEC = {
  sedan: {
    r: 0.36, w: 0.25, z: 1.42, x: 0.83, arch: 0.425, flare: 0.02, rear: -2.34, front: 2.3, color: '#dfe5ea', paint: { rough: 0.24, metal: 0.35 }, spokes: 5, rim: '#8d949b', tread: 0,
    top: [[-2.34, 0.98], [-1.95, 1.05], [-1.6, 1.13], [-0.75, 1.415], [-0.2, 1.45], [0.35, 1.4], [1.15, 1.03], [1.35, 0.98], [1.9, 0.87], [2.3, 0.72]],
    belt: [[-2.34, 0.92], [-1.6, 0.98], [0, 0.93], [1.1, 0.9], [1.9, 0.8], [2.3, 0.64]],
    wide: [[-2.34, 0.72], [-2.1, 0.87], [-1.5, 0.935], [0, 0.92], [1.5, 0.93], [2.05, 0.84], [2.3, 0.62]],
    roof: [[-2.34, 0.64], [-1.6, 0.72], [-0.7, 0.6], [0.3, 0.6], [1.15, 0.74], [2.3, 0.56]], drop: [[-2.34, 0.04], [-1.5, 0.06], [-0.6, 0.1], [0.3, 0.1], [1.2, 0.04], [2.3, 0.05]],
    sill: [[-2.34, 0.34], [-1.9, 0.24], [0, 0.19], [1.9, 0.2], [2.3, 0.26]], tailEnd: [[0.2, 0.1], [0.45, -0.03], [0.62, 0], [0.9, 0.0], [1, -0.03]], noseEnd: [[0.2, -0.06], [0.4, 0.02], [0.7, 0]],
    glass: { shield: [0.36, 1.13], back: [-1.66, -0.78], side: [-1.5, 0.98], posts: [-0.28] },
  },
  rally: {
    r: 0.37, w: 0.28, z: 1.3, x: 0.86, arch: 0.45, flare: 0.075, rear: -2.02, front: 2.06, color: '#f1f4f6', paint: { rough: 0.3, metal: 0.05 }, spokes: 8, rim: '#e8ebee', tread: 1,
    top: [[-2.02, 1.02], [-1.82, 1.2], [-1.45, 1.43], [-0.8, 1.5], [0.05, 1.5], [0.4, 1.43], [1.08, 1.05], [1.25, 1.0], [1.75, 0.9], [2.06, 0.74]],
    belt: [[-2.02, 0.96], [-1.3, 1.0], [0, 0.95], [1.1, 0.93], [1.75, 0.82], [2.06, 0.66]],
    wide: [[-2.02, 0.78], [-1.85, 0.9], [-1.3, 0.94], [0, 0.89], [1.3, 0.94], [1.8, 0.87], [2.06, 0.66]],
    roof: [[-2.02, 0.7], [-1.7, 0.66], [-0.7, 0.62], [0.3, 0.62], [1.1, 0.74], [2.06, 0.6]], drop: [[-2.02, 0.04], [-1.6, 0.09], [0.3, 0.1], [1.15, 0.04], [2.06, 0.05]],
    sill: [[-2.02, 0.38], [-1.7, 0.27], [0, 0.22], [1.7, 0.24], [2.06, 0.3]], tailEnd: [[0.25, 0.12], [0.45, -0.04], [0.68, -0.02], [0.95, 0.03], [1.05, 0.05]], noseEnd: [[0.2, -0.05], [0.4, 0.04], [0.7, 0]],
    glass: { shield: [0.42, 1.06], back: [-1.98, -1.5], side: [-1.5, 0.92], posts: [-0.25, -1.02] },
  },
  buggy: {
    r: 0.53, w: 0.42, z: 1.48, x: 0.94, arch: 0.62, flare: 0.07, rear: -2.35, front: 2.3, lift: 0.3, color: '#8a5234', paint: { rough: 0.78, metal: 0.25 }, spokes: 6, rim: '#3c342e', tread: 2, worn: 1,
    top: [[-2.35, 0.92], [-1.9, 0.99], [-1.35, 1.1], [-0.55, 1.34], [0.05, 1.37], [0.4, 1.32], [0.95, 1.0], [1.15, 0.97], [1.9, 0.92], [2.3, 0.84]],
    belt: [[-2.35, 0.86], [-1.3, 0.95], [-0.4, 0.88], [1, 0.9], [1.9, 0.86], [2.3, 0.78]],
    wide: [[-2.35, 0.78], [-2.1, 0.88], [-1.3, 0.94], [0, 0.88], [1.5, 0.92], [2.1, 0.88], [2.3, 0.8]],
    roof: [[-2.35, 0.7], [-1.4, 0.72], [-0.5, 0.6], [0.3, 0.6], [1, 0.76], [2.3, 0.72]], drop: [[-2.35, 0.04], [-1.3, 0.06], [-0.4, 0.11], [0.3, 0.1], [1.05, 0.04], [2.3, 0.04]],
    sill: [[-2.35, 0.4], [-1.9, 0.3], [0, 0.26], [1.9, 0.3], [2.3, 0.4]], tailEnd: [[0.3, 0.1], [0.5, 0], [0.9, -0.05]], noseEnd: [[0.3, -0.08], [0.55, 0.04], [0.85, 0.06]],
    glass: { shield: [0.42, 0.94], back: [-1.3, -0.62], side: [-1.0, 0.8], posts: [] },
  },
  jeep: {
    r: 0.49, w: 0.36, z: 1.38, x: 0.89, arch: 0.6, flare: 0.085, rear: -2.02, front: 2.05, lift: 0.2, color: '#3f5a44', paint: { rough: 0.42, metal: 0.1 }, spokes: 6, rim: '#2b2f31', tread: 2, mud: 1,
    top: [[-2.02, 1.5], [-1.97, 1.66], [-1.6, 1.71], [-0.6, 1.73], [0.35, 1.68], [0.5, 1.62], [0.95, 1.17], [1.1, 1.12], [1.85, 1.07], [2.05, 0.98]],
    belt: [[-2.02, 1.06], [-1, 1.07], [0.9, 1.06], [1.85, 0.99], [2.05, 0.9]],
    wide: [[-2.02, 0.85], [-1.9, 0.9], [-1.3, 0.92], [0, 0.89], [1.4, 0.92], [1.9, 0.88], [2.05, 0.78]],
    roof: [[-2.02, 0.72], [-1.8, 0.74], [0.35, 0.72], [1, 0.8], [2.05, 0.7]], drop: [[-2.02, 0.05], [0.4, 0.07], [1.0, 0.05], [2.05, 0.05]],
    sill: [[-2.02, 0.42], [-1.7, 0.34], [0, 0.3], [1.7, 0.34], [2.05, 0.44]], tailEnd: [[0.3, 0.06], [0.5, 0], [1.05, 0.02], [1.6, 0.12]], noseEnd: [[0.3, -0.04], [0.55, 0.02], [0.95, 0]],
    glass: { shield: [0.48, 0.98], back: null, side: [-1.82, 0.78], posts: [-0.2, -1.05] },
  },
};

// ---------- 도면 ----------
const PX = 2048, YMAX = 1.85;
/** 영역마다 미터 → 픽셀. 색 캔버스와 거칠기·금속 캔버스, 발광 캔버스에 같은 도형을 그린다 */
function sheet(K, size) {
  const L = K.front - K.rear + 0.3, s = PX / L, top0 = 690, es = 480;
  const map = { side: ([z, y]) => [(z - K.rear + 0.15) * s, (YMAX - 0.15 - y) * s * 0.97], top: ([z, x]) => [(z - K.rear + 0.15) * s, top0 + (x + 1) * 395], rear: ([x, y]) => [512 - x * es, 2040 - (y - 0.15) * es * 0.66], front: ([x, y]) => [1536 + x * es, 2040 - (y - 0.15) * es * 0.66] };
  const mk = n => { const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'); x.scale(n / PX, n / PX); return [c, x]; };
  const [cc, C] = mk(size), [oc, O] = mk(size / 2), [ec, E] = mk(size / 2); E.fillStyle = '#000'; E.fillRect(0, 0, PX, PX);
  const both = (col, ro, me, f) => { C.fillStyle = C.strokeStyle = col; f(C); if (ro !== null) { O.fillStyle = O.strokeStyle = `rgb(0,${Math.round(ro * 255)},${Math.round(me * 255)})`; f(O); } };
  const path = (x, r, pts) => { x.beginPath(); pts.forEach(p => x.lineTo(...map[r](p))); };
  const D = {
    map, C, O, cc, oc, ec,
    all(col, ro, me) { both(col, ro, me, x => x.fillRect(0, 0, PX, PX)); },
    poly(r, pts, col, ro = 0.5, me = 0, glow) { both(col, ro, me, x => { path(x, r, pts); x.closePath(); x.fill(); }); if (glow) { E.fillStyle = glow; path(E, r, pts); E.closePath(); E.fill(); } },
    line(r, pts, col, w = 3, ro = 0.7, me = 0) { both(col, ro, me, x => { x.lineWidth = w; x.lineJoin = 'round'; path(x, r, pts); x.stroke(); }); },
    rect(r, a, b, c, d, col, ro, me, glow) { D.poly(r, [[a, b], [c, b], [c, d], [a, d]], col, ro, me, glow); },
    disc(r, p, rad, col, ro = 0.3, me = 0, glow) { const [x0, y0] = map[r](p); both(col, ro, me, x => { x.beginPath(); x.arc(x0, y0, rad, 0, 7); x.fill(); }); if (glow) { E.fillStyle = glow; E.beginPath(); E.arc(x0, y0, rad, 0, 7); E.fill(); } },
    text(r, p, str, px, col, rot = 0) { const [x0, y0] = map[r](p); C.save(); C.translate(x0, y0); C.rotate(rot); C.fillStyle = col; C.font = `800 ${px}px "Barlow Condensed","Arial Narrow",sans-serif`; C.textAlign = 'center'; C.textBaseline = 'middle'; C.fillText(str, 0, 0); C.restore(); },
    /** 넓게 흩뿌린 얼룩: 녹, 먼지, 진흙 */
    grime(n, colors, { size = [4, 30], alpha = 0.25, where } = {}) { for (let i = 0; i < n; i++) { const x = hash(i, 1) * PX, y = hash(i, 2) * PX; if (where && !where(x, y, i)) continue; const q = size[0] + hash(i, 3) ** 3 * (size[1] - size[0]); C.globalAlpha = alpha * (0.4 + hash(i, 4)); C.fillStyle = colors[i % colors.length]; C.beginPath(); C.ellipse(x, y, q * (0.6 + hash(i, 5) * 1.6), q * (0.4 + hash(i, 6) * 0.8), hash(i, 7) * 3, 0, 7); C.fill(); O.globalAlpha = 0.4; O.fillStyle = 'rgb(0,230,0)'; O.beginPath(); O.ellipse(x, y, q, q * 0.7, 0, 0, 7); O.fill(); } C.globalAlpha = O.globalAlpha = 1; },
  };
  return D;
}

function shape(K) {
  const f = Object.fromEntries(['top', 'belt', 'wide', 'roof', 'drop', 'sill', 'tailEnd', 'noseEnd'].map(k => [k, mono(K[k])])), lift = K.lift ?? 0, hub = K.r - lift;
  f.edge = z => Math.max(f.belt(z) + 0.015, f.top(z) - f.drop(z));
  f.bottom = z => { let y = f.sill(z); for (const c of [K.z, -K.z]) { const q = Math.abs(z - c); if (q < K.arch) y = Math.max(y, hub + Math.sqrt(K.arch ** 2 - q * q)); } return y; };
  f.hub = hub; return f;
}

const NB = 7, NG = 4, NT = 7, ROWS = NB + NG + NT;
function shell(K, f, D, fine) {
  const pos = [], uv = [], idx = [], inner = [], innerIdx = [], uvOf = (r, p) => { const [x, y] = D.map[r](p); return [x / PX, 1 - y / PX]; };
  const Z = []; for (let i = 0, n = fine ? 84 : 48; i <= n; i++) Z.push(K.rear + (K.front - K.rear) * i / n); for (const c of [K.z, -K.z]) for (const e of [-K.arch, K.arch]) Z.push(c + e - 0.004, c + e + 0.004); Z.sort((a, b) => a - b);
  const section = z => {
    const W = f.wide(z), b = f.belt(z), t = f.top(z), e = f.edge(z), ew = Math.min(f.roof(z), W * 0.97), y0 = f.bottom(z), s0 = f.sill(z), out = [];
    for (let i = 0; i <= ROWS; i++) {
      let x, y;
      if (i <= NB) { const q = i / NB; y = y0 + (b - y0) * q; const h = (y - s0) / (b - s0); x = W * (0.925 + 0.075 * Math.sin(Math.PI * clamp(h * 0.86 + 0.08, 0, 1)) - (h > 0.9 ? (h - 0.9) * 0.25 : 0)); for (const c of [K.z, -K.z]) { const r = Math.hypot(z - c, y - f.hub); x += K.flare * Math.exp(-(((r - K.arch) / 0.09) ** 2)) * (y > f.hub - 0.1 ? 1 : 0); } }
      else if (i <= NB + NG) { const q = (i - NB) / NG; y = b + (e - b) * q; x = W * 0.975 + (ew - W * 0.975) * q ** 0.85; }
      else { const q = (i - NB - NG) / NT; x = ew * (1 - q); y = e + (t - e) * (1 - (1 - q) ** 2.4); }
      out.push([x, y]);
    }
    return out;
  };
  const endZ = (z, y) => { const a = clamp(1 - (z - K.rear) / 0.45, 0, 1), b = clamp(1 - (K.front - z) / 0.45, 0, 1); return z + f.tailEnd(y) * a * a + f.noseEnd(y) * b * b; };
  const grid = (rows, cols, at, flip) => { const o = pos.length / 3; for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) { const [p, t] = at(i, j); pos.push(...p); uv.push(...t); } for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = o + i * (cols + 1) + j, b = a + 1, c = a + cols + 1, d = c + 1; flip ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d); } };
  const S = Z.map(section), n = Z.length - 1;
  for (const s of [1, -1]) {
    grid(n, NB + NG, (i, j) => { const [x, y] = S[i][j]; return [[s * x, y, endZ(Z[i], y)], uvOf('side', [Z[i], y])]; }, s < 0);
    grid(n, NT, (i, j) => { const [x, y] = S[i][j + NB + NG]; return [[s * x, y, endZ(Z[i], y)], uvOf('top', [Z[i], s * x])]; }, s < 0);
    const o = inner.length / 3; S.forEach((p, i) => { const [x, y] = p[0], z = endZ(Z[i], y); inner.push(s * x, y, z, s * (x - 0.3), y + 0.02, z); if (i) { const a = o + i * 2; innerIdx.push(a - 2, a - 1, a, a, a - 1, a + 1); } });
  }
  for (const [i, r, dir] of [[0, 'rear', -1], [n, 'front', 1]]) grid(ROWS, 12, (a, b) => { const [x, y] = S[i][a], q = b / 6 - 1; return [[q * x, y, endZ(Z[i], y) + dir * 0.07 * (1 - q * q) * clamp((f.top(Z[i]) - y) * 4, 0, 1)], uvOf(r, [q * x, y])]; }, dir < 0);
  const make = (p, t, ix) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (t) g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setIndex(ix); g.computeVertexNormals(); return g; };
  const g = make(pos, uv, idx); weldNormals(g);
  return { body: g, inner: make(inner, null, innerIdx) };
}
/** 옆면과 윗면이 만나는 자리의 법선을 합쳐 경계선이 보이지 않게 한다 */
function weldNormals(g) {
  const p = g.attributes.position, n = g.attributes.normal, m = new Map();
  for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 500)).join(); const a = m.get(k) ?? m.set(k, { v: new THREE.Vector3(), i: [] }).get(k); a.v.x += n.getX(i); a.v.y += n.getY(i); a.v.z += n.getZ(i); a.i.push(i); }
  for (const { v, i } of m.values()) { if (i.length < 2) continue; v.normalize(); i.forEach(j => n.setXYZ(j, v.x, v.y, v.z)); }
}

const GLASS = ['#1b262c', 0.06, 0.55], SEAM = '#0b0d0f';
function draw(D, K, f, type, color) {
  const body = new THREE.Color(color), css = (k = 1, l = 0) => `#${body.clone().lerp(new THREE.Color('#ffffff'), l).multiplyScalar(k).getHexString()}`, { rough, metal } = K.paint;
  D.C.globalAlpha = D.O.globalAlpha = 1; D.all(css(), rough, metal);
  const span = (a, b, n = 26) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n), G = K.glass, zs = span(K.rear, K.front, 80);
  // 아랫단과 범퍼 아래: 무도색 플라스틱
  const low = type === 'sedan' ? 0.07 : 0.13;
  D.poly('side', [...zs.map(z => [z, 0.1]), ...zs.toReversed().map(z => [z, f.sill(z) + low])], '#15181a', 0.75, 0);
  // 휠하우스 테두리
  for (const c of [K.z, -K.z]) { const a = span(0, Math.PI, 30); D.line('side', a.map(t => [c + Math.cos(t) * K.arch, f.hub + Math.sin(t) * K.arch]), type === 'sedan' ? css(0.5) : '#15181a', type === 'sedan' ? 8 : type === 'rally' ? 16 : 46, 0.7); }
  // 옆 유리
  const sideGlass = (a, b) => { const q = span(a, b); D.poly('side', [...q.map(z => [z, f.belt(z) + 0.035]), ...q.toReversed().map(z => [z, Math.max(f.belt(z) + 0.05, f.edge(z) - 0.035)])], ...GLASS); D.line('side', [...q.map(z => [z, f.belt(z) + 0.03]), ...q.toReversed().map(z => [z, Math.max(f.belt(z) + 0.045, f.edge(z) - 0.03)]), [a, f.belt(a) + 0.03]], type === 'sedan' ? '#9aa3aa' : '#101315', type === 'sedan' ? 4 : 7, 0.3, type === 'sedan' ? 0.8 : 0); };
  const cuts = [G.side[1], ...G.posts.flatMap(p => [p + 0.035, p - 0.035]), G.side[0]]; for (let i = 0; i < cuts.length; i += 2) sideGlass(cuts[i + 1], cuts[i]);
  // 앞·뒤 유리
  const wide = (a, b, m) => { const q = span(a, b, 14); D.poly('top', [...q.map(z => [z, f.roof(z) - m]), ...q.toReversed().map(z => [z, -f.roof(z) + m])], ...GLASS); D.line('top', [...q.map(z => [z, f.roof(z) - m]), ...q.toReversed().map(z => [z, -f.roof(z) + m]), [a, f.roof(a) - m]], '#0c0e10', 6, 0.5); };
  wide(...G.shield, 0.055); if (G.back) wide(...G.back, 0.075);
  // 문, 보닛, 트렁크 패널선
  const seam = (r, p) => { D.line(r, p, css(0.72, 0.12), 5, rough); D.line(r, p, SEAM, 2.4, 0.9); };
  const d0 = Math.min(K.z - K.arch - 0.02, 0.86), mid = G.posts[0] ?? -0.55, d2 = -K.z + K.arch * 0.55;
  seam('side', [[d0 + 0.04, f.belt(d0) + 0.01], [d0, 0.62], [d0 - 0.06, f.sill(0) + low + 0.03], [mid, f.sill(0) + low + 0.03], [mid, f.belt(mid) + 0.02]]);
  if (type !== 'buggy') seam('side', [[mid, f.sill(0) + low + 0.03], [-K.z + K.arch + 0.02, f.sill(0) + low + 0.03], [d2, 0.78], [d2 - 0.12, f.belt(d2) + 0.01]]);
  seam('top', [[1.22, 0.66], [1.16, 0.3], [1.15, 0], [1.16, -0.3], [1.22, -0.66], [K.front - 0.16, -0.58], [K.front - 0.16, 0.58], [1.22, 0.66]]);
  if (type === 'sedan' || type === 'buggy') seam('top', [[G.back[0] - 0.04, 0.6], [G.back[0] - 0.04, -0.6], [K.rear + 0.03, -0.62], [K.rear + 0.03, 0.62], [G.back[0] - 0.04, 0.6]]);
  for (const z of [mid + 0.1, type === 'buggy' ? null : d2 + 0.22]) if (z !== null) { const y = f.belt(z) - 0.1; D.rect('side', z - 0.02, y - 0.022, z + 0.19, y + 0.022, css(0.45), 0.5, metal); D.rect('side', z, y - 0.008, z + 0.17, y + 0.014, type === 'sedan' ? '#c9d0d5' : css(0.9), 0.25, 0.7); }
  // 캐릭터 라인: 빛이 꺾이는 옆면 주름
  if (type === 'sedan') { D.line('side', span(-2.2, 1.9).map(z => [z, f.belt(z) - 0.17]), css(0.8), 5, rough, metal); D.line('side', span(-2.2, 1.9).map(z => [z, f.belt(z) - 0.155]), css(1, 0.35), 3, rough, metal); }
  TYPE[type](D, K, f, css);
  const plate = (r, y, t) => { D.rect(r, -0.27, y - 0.065, 0.27, y + 0.065, '#e9edf0', 0.5, 0); D.text(r, [0, y - 0.004], t, 42, '#151a20'); };
  if (type !== 'buggy') { plate('rear', type === 'jeep' ? 0.62 : type === 'rally' ? 0.64 : 0.66, 'TRIO 08'); if (type === 'sedan') plate('front', 0.42, 'TRIO 08'); }
}
const RED = '#ff1a10', WHITE = '#dfe9ff';
const TYPE = {
  sedan(D, K, f, css) {
    for (const s of [-1, 1]) {
      // 뒤: 가로로 긴 램프와 안쪽 발광선
      D.poly('rear', [[s * 0.25, 0.86], [s * 0.72, 0.89], [s * 0.72, 0.76], [s * 0.3, 0.78]], '#3a0a0c', 0.12, 0.1); D.poly('rear', [[s * 0.27, 0.85], [s * 0.72, 0.878], [s * 0.72, 0.85], [s * 0.28, 0.825]], '#e02018', 0.15, 0, RED); D.poly('rear', [[s * 0.66, 0.85], [s * 0.72, 0.85], [s * 0.72, 0.775], [s * 0.66, 0.78]], '#e02018', 0.15, 0, RED);
      D.rect('rear', s * 0.36, 0.265, s * 0.62, 0.325, '#b7bec4', 0.2, 0.95); D.rect('rear', s * 0.385, 0.278, s * 0.595, 0.312, '#08090a', 0.8, 0);
      D.poly('front', [[s * 0.3, 0.6], [s * 0.62, 0.645], [s * 0.62, 0.53], [s * 0.36, 0.53]], '#1a2026', 0.08, 0.4); D.poly('front', [[s * 0.33, 0.6], [s * 0.62, 0.635], [s * 0.62, 0.605], [s * 0.35, 0.575]], '#f2f6ff', 0.1, 0, WHITE);
      D.rect('front', s * 0.34, 0.3, s * 0.58, 0.4, '#101316', 0.6, 0);
    }
    D.rect('rear', -0.25, 0.835, 0.25, 0.85, '#d6261d', 0.15, 0, '#a00c08'); D.rect('rear', -0.72, 0.2, 0.72, 0.37, '#121517', 0.7, 0); for (let i = -2; i < 3; i++) D.rect('rear', i * 0.13 - 0.01, 0.2, i * 0.13 + 0.01, 0.33, '#2a2e31', 0.6);
    D.line('rear', [[-0.72, 0.53], [0.72, 0.53]], css(0.6), 4); D.line('rear', [[-0.7, 0.735], [0.7, 0.735]], css(0.62), 3);
    D.poly('side', [[K.rear - 0.1, 0.89], [K.rear + 0.34, 0.905], [K.rear + 0.3, 0.83], [K.rear - 0.1, 0.77]], '#8d1512', 0.12, 0, '#a00c08'); D.poly('side', [[K.front + 0.1, 0.63], [K.front - 0.42, 0.735], [K.front - 0.3, 0.63], [K.front + 0.1, 0.53]], '#cfd9e2', 0.08, 0.3, '#56606c');
    D.poly('front', [[-0.3, 0.57], [0.3, 0.57], [0.36, 0.3], [-0.36, 0.3]], '#0b0d0f', 0.5, 0.2); for (let i = 0; i < 6; i++) D.line('front', [[-0.34, 0.33 + i * 0.045], [0.34, 0.33 + i * 0.045]], '#59616a', 3, 0.3, 0.8);
  },
  rally(D, K, f, css) {
    const A = '#d8342a', B = '#14243f', zs = a => a;
    // 독자 도색: 대각선 띠와 번호판
    D.poly('side', zs([[-2.3, 0.28], [-0.9, 0.28], [0.15, 0.93], [-0.35, 0.95], [-1.3, 0.62], [-2.3, 0.56]]), B, 0.32); D.poly('side', [[-2.3, 0.56], [-1.3, 0.62], [-0.35, 0.95], [-0.62, 0.96], [-1.45, 0.72], [-2.3, 0.68]], A, 0.32);
    D.poly('side', [[0.9, 0.28], [2.3, 0.28], [2.3, 0.5]], B, 0.32);
    D.rect('side', 0.16, 0.46, 0.66, 0.84, '#f6f8f9', 0.35); D.text('side', [0.41, 0.645], '8', 190, '#10161e');
    D.poly('top', [[1.25, 0.2], [2.2, 0.42], [2.2, 0.16], [1.25, 0.03]], A, 0.32); D.poly('top', [[1.25, -0.05], [2.2, -0.05], [2.2, -0.3], [1.25, -0.24]], B, 0.32);
    D.rect('top', -1.35, -0.62, 0.35, 0.62, B, 0.35); D.rect('top', -1.35, -0.1, 0.35, 0.1, A, 0.35); D.rect('top', -1, -0.3, -0.45, 0.3, '#f6f8f9', 0.35); D.text('top', [-0.72, 0], '8', 210, '#10161e', -Math.PI / 2);
    D.rect('rear', -0.95, 0.2, 0.95, 0.5, '#15191d', 0.7); D.rect('rear', -0.8, 0.53, 0.8, 0.585, A, 0.35); D.text('rear', [0, 0.875], 'TRIO RALLY', 62, '#14243f');
    for (const s of [-1, 1]) {
      D.poly('rear', [[s * 0.5, 0.98], [s * 0.82, 1.0], [s * 0.82, 0.72], [s * 0.62, 0.74], [s * 0.54, 0.86]], '#3a0a0c', 0.12); D.poly('rear', [[s * 0.53, 0.965], [s * 0.8, 0.985], [s * 0.8, 0.76], [s * 0.73, 0.77], [s * 0.73, 0.93], [s * 0.55, 0.915]], '#e02018', 0.15, 0, RED);
      D.disc('rear', [s * 0.42, 0.33], 30, '#c2c8cc', 0.25, 0.95); D.disc('rear', [s * 0.42, 0.33], 20, '#050606', 0.9);
      D.poly('front', [[s * 0.34, 0.62], [s * 0.66, 0.7], [s * 0.66, 0.53], [s * 0.4, 0.53]], '#1a2026', 0.08, 0.4); D.disc('front', [s * 0.53, 0.6], 26, '#f2f6ff', 0.1, 0, WHITE);
    }
    D.poly('side', [[K.rear - 0.1, 0.99], [K.rear + 0.26, 0.98], [K.rear + 0.16, 0.76], [K.rear - 0.1, 0.72]], '#8d1512', 0.12, 0, '#a00c08'); D.poly('side', [[K.front + 0.1, 0.68], [K.front - 0.34, 0.77], [K.front - 0.24, 0.62], [K.front + 0.1, 0.53]], '#cfd9e2', 0.08, 0.3, '#56606c');
    D.poly('front', [[-0.5, 0.48], [0.5, 0.48], [0.56, 0.26], [-0.56, 0.26]], '#0b0d0f', 0.7); D.grime(420, ['#dfe6ec', '#c5ced6', '#ffffff'], { size: [3, 22], alpha: 0.35, where: (x, y, i) => (y < 690 ? y > 470 : y > 1800) && i >= 0 });
  },
  buggy(D, K, f, css) {
    // 전조등과 그릴
    for (const s of [-1, 1]) { D.disc('front', [s * 0.56, 0.68], 46, '#1a1512', 0.5); D.disc('front', [s * 0.56, 0.68], 34, '#ffe9b4', 0.1, 0, '#b08a4c'); D.rect('rear', s * 0.45, 0.66, s * 0.76, 0.78, '#4a0f0c', 0.2); D.rect('rear', s * 0.47, 0.675, s * 0.74, 0.765, '#d5221a', 0.2, 0, RED); }
    D.rect('front', -0.44, 0.55, 0.44, 0.8, '#0c0a09', 0.8); for (let i = 0; i < 9; i++) D.line('front', [[-0.42 + i * 0.105, 0.56], [-0.42 + i * 0.105, 0.79]], '#5b4a3c', 5, 0.6, 0.6);
    D.grime(2600, ['#3d2115', '#5e2f1b', '#a8623a', '#7b4a2e', '#c69467'], { size: [3, 46], alpha: 0.42 }); D.grime(500, ['#b9946c', '#a88360'], { size: [10, 70], alpha: 0.16 });
    // 낡은 도색 조각과 덧댄 철판
    D.rect('side', -0.55, 0.42, 0.35, 0.78, '#6d6257', 0.6, 0.6); for (let i = 0; i < 9; i++) for (const y of [0.45, 0.75]) D.disc('side', [-0.5 + i * 0.1, y], 5, '#2a2420', 0.5, 0.7); D.text('side', [-0.1, 0.6], '8', 190, '#c9a071');
    D.grime(900, ['#4a2a1a', '#8f5433', '#2c1a12'], { size: [3, 22], alpha: 0.5 });
  },
  jeep(D, K, f, css) {
    for (const s of [-1, 1]) {
      D.disc('front', [s * 0.58, 0.82], 56, '#14181a', 0.5); D.disc('front', [s * 0.58, 0.82], 44, '#eef3fa', 0.08, 0.1, WHITE); D.disc('front', [s * 0.58, 0.82], 18, '#8fa0ad', 0.1, 0.4);
      D.rect('rear', s * 0.66, 0.76, s * 0.82, 1.02, '#3a0a0c', 0.2); D.rect('rear', s * 0.675, 0.78, s * 0.805, 1.0, '#d5221a', 0.15, 0, RED); D.rect('rear', s * 0.675, 0.86, s * 0.805, 0.91, '#f0e4d6', 0.15);
      D.rect('top', -1.7, s * 0.05, 0.25, s * 0.6, '#1a1e1c', 0.85);
    }
    D.rect('front', -0.42, 0.64, 0.42, 0.95, css(0.55), 0.5); for (let i = -3; i < 4; i++) D.rect('front', i * 0.11 - 0.033, 0.66, i * 0.11 + 0.033, 0.93, '#090b0a', 0.8);
    D.rect('rear', -0.6, 1.14, 0.6, 1.5, ...GLASS); D.line('rear', [[-0.62, 0.5], [-0.62, 1.12], [0.62, 1.12], [0.62, 0.5]], SEAM, 3); D.rect('rear', -0.9, 0.28, 0.9, 0.5, '#15181a', 0.8); D.rect('front', -0.9, 0.28, 0.9, 0.56, '#15181a', 0.8);
    // 정글 진흙은 아래로 갈수록 짙다
    D.grime(3200, ['#5a4028', '#6b4d31', '#47321f', '#7d5d3c'], { size: [3, 34], alpha: 0.5, where: (x, y, i) => (y < 690 ? hash(i, 11) < (y - 330) / 330 : y < 1500 ? hash(i, 12) < 0.05 : hash(i, 13) < (y - 1640) / 400) });
  },
};

// ---------- 바퀴와 부착물 ----------
function wheelParts(K) {
  const { r, w } = K, h = w / 2, inner = r * 0.62, tire = new Geo(), rim = new Geo(), ry = [0, 0, Math.PI / 2];
  const P = [[inner, -h * 0.82], [r * 0.8, -h], [r * 0.93, -h * 0.96], [r * 0.985, -h * 0.78], [r, -h * 0.4], [r, h * 0.4], [r * 0.985, h * 0.78], [r * 0.93, h * 0.96], [r * 0.8, h], [inner, h * 0.82]].map(p => new THREE.Vector2(...p));
  tire.add(new THREE.LatheGeometry(P, 36), '#17181a', [0, 0, 0], ry);
  const blocks = [0, 26, 22][K.tread]; for (let i = 0; i < blocks; i++) for (const s of [-1, 1]) { const a = (i + (s > 0 ? 0.5 : 0)) / blocks * 6.283; tire.box(h * 0.92, r * 0.055 * K.tread, r * 0.15, '#101112', s * h * 0.55, Math.cos(a) * r * 1.005, Math.sin(a) * r * 1.005, a, 0, 0); }
  rim.add(new THREE.LatheGeometry([[inner * 0.3, h * 0.25], [inner * 0.86, h * 0.1], [inner * 0.93, h * 0.7], [inner * 1.03, h * 0.86], [inner * 1.03, -h * 0.8]].map(p => new THREE.Vector2(...p)), 32), '#4a4f53', [0, 0, 0], [0, 0, -Math.PI / 2]).add(new THREE.LatheGeometry([[inner * 0.3, h * 0.25], [inner * 0.86, h * 0.1], [inner * 0.93, h * 0.7], [inner * 1.03, h * 0.86]].map(p => new THREE.Vector2(...p)), 32), '#4a4f53', [0, 0, 0], ry);
  for (const s of [-1, 1]) {
    for (let i = 0; i < K.spokes; i++) for (const o of K.spokes < 6 ? [-0.13, 0.13] : [0]) { const a = i / K.spokes * 6.283 + o; rim.box(h * 0.16, inner * 0.86, inner * (K.spokes < 6 ? 0.13 : 0.2), K.rim, s * h * 0.62, Math.cos(a) * inner * 0.5, Math.sin(a) * inner * 0.5, a, 0, 0); }
    rim.cyl(inner * 0.24, inner * 0.24, h * 0.2, K.rim, s * h * 0.64, 0, 0, ry, 14);
    for (let i = 0; i < 5; i++) { const a = i * 1.257; rim.cyl(inner * 0.045, inner * 0.045, h * 0.26, '#2a2d30', s * h * 0.68, Math.cos(a) * inner * 0.14, Math.sin(a) * inner * 0.14, ry, 6); }
  }
  rim.cyl(inner * 0.72, inner * 0.72, 0.03, '#7c8082', 0, 0, 0, ry, 22);
  return [tire.build(), rim.build()];
}
/** matte: 플라스틱·고무·철, shiny: 광택 금속. 좌표는 차체 기준 */
const PARTS = {
  sedan(m, c, K, color) { for (const s of [-1, 1]) m.add(new THREE.SphereGeometry(1, 12, 8), color, [s * 0.98, 1.0, 0.72], [0, 0, 0], [0.12, 0.075, 0.09]).box(0.12, 0.03, 0.06, '#15181a', s * 0.9, 0.96, 0.74); m.box(0.02, 0.05, 0.16, '#15181a', 0, 1.47, -0.72); },
  rally(m, c, K, color) {
    for (const s of [-1, 1]) m.add(new THREE.SphereGeometry(1, 12, 8), color, [s * 0.97, 1.03, 0.66], [0, 0, 0], [0.12, 0.08, 0.09]).box(0.035, 0.3, 0.36, '#14243f', s * 0.55, 1.57, -1.78, -0.25).box(0.03, 0.26, 0.42, '#14243f', s * 0.86, 1.72, -2.0).box(0.16, 0.4, 0.02, '#1b1d1f', s * 0.84, 0.22, -1.74, 0.15).box(0.16, 0.34, 0.02, '#1b1d1f', s * 0.84, 0.24, 0.84, 0.15);
    m.box(1.72, 0.035, 0.36, '#d8342a', 0, 1.74, -1.98, -0.12).box(1.72, 0.03, 0.12, '#14243f', 0, 1.8, -2.14, -0.45).box(0.42, 0.11, 0.42, '#14243f', 0, 1.53, 0.02, 0.1).box(0.36, 0.07, 0.02, '#050607', 0, 1.535, 0.235).cyl(0.008, 0.008, 0.5, '#111', 0.3, 1.75, -0.9, [-0.3, 0, 0], 5).box(1.5, 0.03, 0.2, '#15181a', 0, 0.27, 2.0);
    for (let i = 0; i < 4; i++) m.cyl(0.115, 0.1, 0.1, '#15181a', -0.42 + i * 0.28, 0.86, 2.06, [1.57, 0, 0], 16), c.cyl(0.1, 0.1, 0.02, '#eef4ff', -0.42 + i * 0.28, 0.86, 2.12, [1.57, 0, 0], 16);
  },
  buggy(m, c) {
    // 보닛을 뚫고 나온 엔진, 배기관, 가시, 사슬
    m.box(0.5, 0.2, 0.7, '#3b342e', 0, 1.04, 1.5).box(0.4, 0.1, 0.55, '#6e655b', 0, 1.18, 1.5); c.box(0.3, 0.13, 0.42, '#a79f93', 0, 1.28, 1.5).cyl(0.15, 0.15, 0.1, '#b8afa2', 0, 1.39, 1.52, [0, 0, 0], 16); m.cyl(0.17, 0.17, 0.05, '#2c2622', 0, 1.45, 1.52, [0, 0, 0], 16);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) c.cyl(0.035, 0.035, 0.34, '#9c8f80', s * 0.33, 1.1, 1.24 + i * 0.17, [0, 0, s * 1.1], 8);
      c.cyl(0.07, 0.07, 1.3, '#8f8375', s * 0.52, 1.5, 0.95, [-0.62, 0, 0], 12); m.cyl(0.078, 0.074, 0.14, '#1a1512', s * 0.52, 2.03, 0.57, [-0.62, 0, 0], 12);
      for (let i = 0; i < 6; i++) m.cone(0.025, 0.2, '#4b3b30', s * 0.9, 1.03, 1.95 - i * 0.16, 5, [0, 0, -s * 0.5]); for (let i = 0; i < 5; i++) m.cone(0.025, 0.2, '#4b3b30', s * 0.86, 1.06, -1.0 - i * 0.22, 5, [0, 0, -s * 0.5]);
      for (let i = 0; i < 12; i++) m.add(new THREE.TorusGeometry(0.045, 0.014, 5, 8), '#6a5d50', [s * 0.945, 0.84 - Math.sin(i / 11 * Math.PI) * 0.16, -0.5 + i * 0.085], [0, i % 2 ? 1.57 : 0.5, 0]);
      m.box(0.1, 0.1, 4.2, '#3a2f27', s * 0.62, 0.3, 0).cyl(0.04, 0.04, 0.8, '#5a4d41', s * 0.62, 0.18, 1.48, [0, 0, 0.9], 8).cyl(0.04, 0.04, 0.8, '#5a4d41', s * 0.62, 0.18, -1.48, [0, 0, 0.9], 8);
      m.cyl(0.16, 0.16, 0.4, '#7a3a22', s * 0.34, 1.13, -1.78, [1.57, 0, 0], 14).cyl(0.165, 0.165, 0.03, '#2c2622', s * 0.34, 1.13, -1.7, [1.57, 0, 0], 14);
    }
    m.box(1.75, 0.14, 0.14, '#3f332a', 0, 0.56, 2.42).box(1.75, 0.12, 0.12, '#3f332a', 0, 0.55, -2.42).cyl(0.07, 0.07, 1.9, '#4a3c31', 0, 0.2, 1.48, [0, 0, 1.57], 8).cyl(0.07, 0.07, 1.9, '#4a3c31', 0, 0.2, -1.48, [0, 0, 1.57], 8).cyl(0.14, 0.14, 0.24, '#2c2622', 0, 0.2, -1.48, [1.57, 0, 0], 12);
    for (let i = 0; i < 7; i++) m.cone(0.03, 0.26, '#5a4a3d', -0.75 + i * 0.25, 0.58, 2.58, 5, [1.57, 0, 0]); for (let i = 0; i < 5; i++) m.box(1.1 - Math.abs(i - 2) * 0.05, 0.025, 0.06, '#3a2c22', 0, 1.34 - i * 0.055, -0.66 - i * 0.14, 0.38);
    m.box(1.0, 0.05, 0.05, '#3f332a', 0, 1.47, 0.1); for (const x of [-0.36, -0.12, 0.12, 0.36]) m.cyl(0.08, 0.07, 0.09, '#2c2622', x, 1.54, 0.12, [1.57, 0, 0], 12), c.cyl(0.07, 0.07, 0.02, '#ffe9b4', x, 1.54, 0.18, [1.57, 0, 0], 12);
  },
  jeep(m, c, K, color) {
    // 예비 타이어, 루프랙과 짐, 스노클, 윈치 범퍼
    m.add(new THREE.TorusGeometry(0.33, 0.13, 12, 28), '#141516', [0, 1.0, -2.2]).cyl(0.24, 0.24, 0.16, '#2b2f31', 0, 1.0, -2.2, [1.57, 0, 0], 20).cyl(0.09, 0.09, 0.2, '#4b5154', 0, 1.0, -2.22, [1.57, 0, 0], 12);
    for (const s of [-1, 1]) { m.add(new THREE.SphereGeometry(1, 12, 8), '#15181a', [s * 1.02, 1.17, 0.62], [0, 0, 0], [0.12, 0.11, 0.07]).box(0.07, 0.08, 2.3, '#101213', s * 0.9, 0.3, 0).box(0.03, 0.03, 2.0, '#15181a', s * 0.72, 1.86, -0.75); for (const z of [-1.65, -0.75, 0.15]) m.box(0.03, 0.16, 0.03, '#15181a', s * 0.72, 1.78, z); m.box(0.12, 0.05, 0.12, '#c0392b', s * 0.5, 0.42, 2.26); }
    for (let i = 0; i < 9; i++) m.box(1.44, 0.025, 0.04, '#15181a', 0, 1.82, -1.7 + i * 0.24);
    m.box(0.62, 0.3, 0.9, '#5a5138', -0.33, 1.99, -1.05).box(0.5, 0.24, 0.62, '#3b4434', 0.34, 1.96, -1.2).cyl(0.14, 0.14, 1.0, '#6b5a3c', 0.33, 1.98, -0.62, [0, 0, 1.57], 12); for (const x of [-0.5, -0.16]) m.box(0.04, 0.32, 0.92, '#23251f', x, 1.99, -1.05); for (const z of [0.1, 0.28]) m.box(0.32, 0.36, 0.14, '#7a2c20', 0.5, 2.0, z - 0.3);
    m.cyl(0.05, 0.05, 1.0, '#15181a', 0.93, 1.42, 0.78, [-0.12, 0, 0], 10).box(0.13, 0.17, 0.16, '#15181a', 0.93, 1.96, 0.7).box(1.7, 0.2, 0.24, '#17191a', 0, 0.45, 2.12).cyl(0.09, 0.09, 0.36, '#4b5154', 0, 0.6, 2.14, [0, 0, 1.57], 12).box(1.6, 0.17, 0.2, '#17191a', 0, 0.44, -2.1);
    for (const s of [-1, 1]) c.cyl(0.03, 0.03, 0.62, '#2a2d2e', s * 0.36, 0.84, 2.2, [0.12, 0, 0], 8); c.cyl(0.03, 0.03, 0.78, '#2a2d2e', 0, 1.14, 2.24, [0, 0, 1.57], 8); m.box(1.2, 0.09, 0.08, '#15181a', 0, 1.83, 0.28); for (let i = 0; i < 6; i++) c.box(0.16, 0.06, 0.02, '#eef4ff', -0.46 + i * 0.184, 1.83, 0.33);
  },
};

export function buildCar(type, color, { ghost = false, quality = 'high' } = {}) {
  type = SPEC[type] ? type : 'rally';
  const K = SPEC[type], f = shape(K), g = new THREE.Group(), sway = new THREE.Group(), fine = quality !== 'low', lift = K.lift ?? 0; color ??= K.color;
  const own = m => { m.userData.vehicle = true; if (ghost) Object.assign(m, { transparent: true, opacity: 0.3, depthWrite: false }); return m; };
  const D = sheet(K, ghost ? 256 : fine ? 2048 : 1024); draw(D, K, f, type, color);
  const tx = (c, srgb) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = fine ? 8 : 2; return t; };
  const maps = [tx(D.cc, true), tx(D.oc), tx(D.ec, true)];
  const glossy = quality === 'high' && !ghost && !K.worn, Body = glossy ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const skin = own(new Body({ map: maps[0], roughnessMap: maps[1], metalnessMap: maps[1], roughness: 1, metalness: 1, emissiveMap: maps[2], emissive: '#ffffff', emissiveIntensity: 0.55, envMapIntensity: 1.25, side: THREE.DoubleSide, ...(glossy ? { clearcoat: 0.9, clearcoatRoughness: 0.06 } : {}) }));
  const { body: geo, inner } = shell(K, f, D, fine && !ghost), body = new THREE.Mesh(geo, skin); body.position.y = lift;
  const black = own(new THREE.MeshStandardMaterial({ color: '#0b0c0d', roughness: 0.95, side: THREE.DoubleSide }));
  body.add(new THREE.Mesh(inner, black));
  const under = new Geo().box(1.2, 0.34, K.front - K.rear - 0.5, '#0b0c0d', 0, 0.46, 0).box(1.3, 0.14, K.front - K.rear - 0.25, '#0b0c0d', 0, 0.36, 0); body.add(under.mesh(black, { cast: false }));
  if (!ghost) {
    const m = new Geo(), c = new Geo(); PARTS[type](m, c, K, color);
    body.add(m.mesh(own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: K.worn ? 0.8 : 0.5, metalness: 0.15 }))));
    if (c.pos.length) body.add(c.mesh(own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.75 }))));
  }
  sway.add(body); g.add(sway);
  const [tg, rg] = wheelParts(K), rubber = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })), alloy = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: K.worn ? 0.7 : 0.3, metalness: 0.75 }));
  const wheels = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, z]) => {
    const w = new THREE.Group(), spin = new THREE.Group(); spin.add(new THREE.Mesh(tg, rubber), new THREE.Mesh(rg, alloy)); w.add(spin); w.position.set(x * K.x, K.r, z * K.z); g.add(w); return { w, spin, r: K.r };
  });
  let flames = null;
  if (!ghost) {
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3, 5.9), own(new THREE.MeshBasicMaterial({ color: '#000000', map: softParticle(), transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -24 })));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.03; shadow.renderOrder = 2; g.add(shadow);
    const fl = own(new THREE.MeshBasicMaterial({ color: '#5cc8ff', transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false })), cone = new THREE.ConeGeometry(0.15, 1.9, 12, 1, true); cone.rotateX(-Math.PI / 2); cone.translate(0, 0, -0.95);
    flames = new THREE.Group(); for (const s of [-1, 1]) { const m = new THREE.Mesh(cone, fl); m.position.set(s * 0.45, 0.42 + lift, K.rear + 0.05); flames.add(m); const glow = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: softParticle(), color: '#8fdcff', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }))); glow.scale.setScalar(0.95); glow.position.set(s * 0.45, 0.42 + lift, K.rear - 0.25); flames.add(glow); } flames.visible = false; g.add(flames);
  }
  g.traverse(o => { if (o.isMesh && !o.material.isMeshBasicMaterial) { o.castShadow = !ghost && o.castShadow !== false; if (!ghost && [geo, tg, rg].includes(o.geometry)) o.castShadow = true; o.receiveShadow = !ghost; } });
  return { g, body: sway, wheels, skin, flames, length: K.front - K.rear, v: 0, acc: 0, setColor(c2) { if (!c2 || c2 === color) return; color = c2; draw(D, K, f, type, color); maps[0].needsUpdate = maps[1].needsUpdate = true; } };
}

/** 길가에 버려진 차: 차체 하나짜리 지오메트리와 재질. 여러 대를 인스턴스로 그린다 */
export function hulk(worn = true, color = '#7a4630') {
  const K = { ...SPEC.sedan, paint: worn ? { rough: 0.85, metal: 0.2 } : SPEC.sedan.paint }, f = shape(K), D = sheet(K, 1024); draw(D, K, f, 'sedan', color);
  if (worn) { D.grime(1800, ['#3d2115', '#5e2f1b', '#a8623a', '#7b4a2e', '#c69467'], { size: [3, 50], alpha: 0.5 }); D.grime(700, ['#4a2a1a', '#2c1a12'], { size: [3, 30], alpha: 0.6 }); }
  const t = new THREE.CanvasTexture(D.cc), o = new THREE.CanvasTexture(D.oc); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { geo: shell(K, f, D, false).body, mat: new THREE.MeshStandardMaterial({ map: t, roughnessMap: o, metalnessMap: o, roughness: 1, metalness: 1, side: THREE.DoubleSide }), wheel: wheelParts(K), x: K.x, z: K.z, r: K.r };
}

/** 상태(위치, 자세, 조향)를 차량 모델에 반영한다 */
export function poseCar(car, s, dt) {
  const k = Math.min(1, dt * 10), slope = s.air ? Math.atan2(s.vy ?? 0, Math.max(6, Math.abs(s.v))) * 0.6 : Math.atan(s.grade ?? 0);
  car.g.position.set(s.x, s.y, s.z); car.g.rotation.order = 'YXZ'; car.g.rotation.y = s.h;
  car.g.rotation.x += (-slope - car.g.rotation.x) * k;
  // 가속하면 앞이 들리고, 제동하면 숙이고, 꺾으면 바깥으로 기운다
  if (dt > 0) { const a = (s.v - car.v) / dt; car.v = s.v; if (Math.abs(a) < 60) car.acc += (Math.max(-12, Math.min(10, a)) - car.acc) * Math.min(1, dt * 5); }
  const B = car.body.rotation, turn = (s.steer ?? 0) * Math.min(1, Math.abs(s.v) / 20), road = s.off || ['dirt', 'mud', 'sand', 'broken', 'snow'].includes(s.surface) ? Math.min(1, Math.abs(s.v) / 15) : 0.15 * Math.min(1, Math.abs(s.v) / 25);
  car.t = (car.t ?? 0) + dt * (8 + Math.abs(s.v));
  B.z += (turn * 0.065 + (s.drift ?? 0) * 0.03 + Math.sin(car.t * 0.9) * 0.006 * road - B.z) * k;
  B.x += (-car.acc * 0.0045 + (s.brk ?? 0) * Math.min(1, Math.abs(s.v) / 12) * 0.016 + Math.sin(car.t * 1.3) * 0.005 * road - B.x) * k;
  car.body.position.y = Math.sin(car.t * 1.7) * 0.008 * road;
  car.wheels.forEach(({ w, spin, r }, i) => { if (i < 2) w.rotation.y = -(s.steer ?? 0) * 0.45; spin.rotation.x += s.v * dt / r; });
  car.skin.emissiveIntensity += (((s.brk ?? 0) > 0.1 ? 2.6 : 0.55) - car.skin.emissiveIntensity) * Math.min(1, dt * 18);
  if (car.flames) { const on = s.boost > 0; car.flames.visible = on; if (on) car.flames.scale.set(1, 1, 0.75 + Math.random() * 0.5); }
}
