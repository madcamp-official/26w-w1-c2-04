// 길가의 구조물을 자연스럽게 만드는 도형: 잎, 덩굴 줄기, 다듬은 돌, 정글 밧줄 다리, 눈 쌓인 철교, 천막 관문.
// 모두 그림이다. 도로 폭, 부딪히는 벽, 체크포인트 자리는 track.js가 정하고 여기서는 바꾸지 않는다.
import * as THREE from 'three';
import { RoundedBoxGeometry } from '/vendor/jsm/geometries/RoundedBoxGeometry.js';
import { Geo, Surf, hash, instances } from './kit.js';

const add3 = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

// ---------- 잎 ----------
/** 잎 그림 네 장이 든 한 장. 내려받지 않고 그린다 */
let leafCanvas = null;
function leafAtlas() {
  if (leafCanvas) return leafCanvas; const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
  const shapes = [[0.34, 0.3, 0.12], [0.24, 0.42, 0.03], [0.42, 0.24, 0.2], [0.3, 0.36, 0.08]]; // 넓이, 가장 넓은 높이, 밑동의 파임
  shapes.forEach(([w, m, dip], k) => {
    x.save(); x.translate((k % 2) * 256, Math.floor(k / 2) * 256); x.scale(256, 256); const y = v => 0.97 - v * 0.94, path = new Path2D(); path.moveTo(0.5, y(dip)); for (const s of [1, -1]) { path.moveTo(0.5, y(dip * 0.6)); path.bezierCurveTo(0.5 + s * w * 0.9, y(-0.03), 0.5 + s * w * 1.45, y(m), 0.5 + s * w * 0.72, y(m + 0.28)); path.bezierCurveTo(0.5 + s * w * 0.4, y(0.84), 0.5 + s * 0.03, y(0.93), 0.5, y(1)); path.lineTo(0.5, y(dip * 0.6)); }
    const g = x.createLinearGradient(0, y(0), 0, y(1)); g.addColorStop(0, '#b9c9a4'); g.addColorStop(0.5, '#e4ecd2'); g.addColorStop(1, '#f6f8e6'); x.fillStyle = g; x.fill(path); x.save(); x.clip(path);
    x.strokeStyle = 'rgba(70,92,44,.5)'; x.lineWidth = 0.008; for (let i = 0; i < 7; i++) for (const s of [1, -1]) { x.beginPath(); x.moveTo(0.5, y(0.08 + i * 0.12)); x.quadraticCurveTo(0.5 + s * w * 0.5, y(0.12 + i * 0.12), 0.5 + s * w * 1.1, y(0.26 + i * 0.12)); x.stroke(); }
    for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(${i % 3 ? '60,80,36' : '250,250,215'},.1)`; x.beginPath(); x.ellipse(hash(i, k), hash(i, k + 9), 0.03 + hash(i, 3) * 0.09, 0.02 + hash(i, 4) * 0.05, hash(i) * 3, 0, 7); x.fill(); } x.restore();
    x.strokeStyle = '#f2f5d8'; x.lineWidth = 0.016; x.beginPath(); x.moveTo(0.5, y(-0.02)); x.lineTo(0.5, y(0.96)); x.stroke(); x.restore();
  }); return leafCanvas = c;
}
export const leaves = mats => mats.leafMat ??= (() => { const map = new THREE.CanvasTexture(leafAtlas()); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; return mats.keep(new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, vertexColors: true, roughness: 0.55, side: THREE.DoubleSide, envMapIntensity: 0.6, emissive: '#1c2a10', emissiveIntensity: 0.4 })); })();
/** 잎 묶음. 가운데 잎맥에서 접히고 끝이 처진 카드라서, 삼각형 수는 그대로인데 윤곽이 둥글다 */
export class Leaves {
  pos = []; nor = []; uv = []; col = [];
  leaf(x, y, z, s, r, color) {
    const a = r() * 6.28, c = Math.cos(a), n = Math.sin(a), d = -0.35 - r() * 0.9, k = Math.floor(r() * 4), L = s * 1.7, w = L * 0.5, C = new THREE.Color(color).multiplyScalar(0.8 + r() * 0.45), u0 = (k % 2) * 0.5, v0 = k < 2 ? 0.5 : 0, len = Math.hypot(1, d), dir = [c / len, d / len, n / len], side = [-n, 0, c], up = [-d * c / len, 1 / len, -d * n / len];
    const P = [0, 1].map(t => [-1, 0, 1].map(q => { let p = add3([x, y, z], dir, L * t); p = add3(p, side, w * q); return add3(p, up, (q ? 0.16 : 0) * w - t * t * L * 0.12); })), U = (t, q) => [u0 + 0.25 + q * 0.245, v0 + 0.01 + t * 0.48];
    for (const q of [0, 1]) { const N = add3(up, side, q ? -0.35 : 0.35), T = [[0, q], [0, q + 1], [1, q + 1], [0, q], [1, q + 1], [1, q]]; for (const [t, i] of T) { this.pos.push(...P[t][i]); this.nor.push(...N); this.uv.push(...U(t, i - 1)); this.col.push(C.r, C.g, C.b); } } return this;
  }
  build() { const g = new THREE.BufferGeometry(); for (const [k, v, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['uv', this.uv, 2], ['color', this.col, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); return g; }
}

// ---------- 덩굴 줄기 ----------
/** 점들을 따라 이어지는 둥근 줄기. 끝으로 갈수록 가늘고, 위쪽에는 이끼가 낀다 */
export function vine(g, pts, r0, r1, color, moss = null, sides = 7) {
  const n = pts.length, A = new THREE.Color(color), B = moss && new THREE.Color(moss), V = p => new THREE.Vector3(...p), ring = []; let side = null;
  for (let i = 0; i < n; i++) {
    const t = V(pts[Math.min(n - 1, i + 1)]).sub(V(pts[Math.max(0, i - 1)])).normalize(); side = (side ?? (Math.abs(t.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0))).clone().addScaledVector(t, -(side ?? (Math.abs(t.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0))).dot(t)).normalize(); const up = new THREE.Vector3().crossVectors(t, side), r = (r0 + (r1 - r0) * i / (n - 1)) * (0.88 + hash(i, pts[0][0] * 7) * 0.26);
    ring.push(Array.from({ length: sides }, (_, k) => { const a = k / sides * 6.2832, d = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)), c = A.clone().multiplyScalar(0.8 + hash(i, k) * 0.35); if (B && d.y > 0.1) c.lerp(B, Math.min(0.85, d.y * (0.5 + hash(i, k + 5)))); return [V(pts[i]).addScaledVector(d, r).toArray(), c]; }));
  }
  const put = (a, b, c) => { for (const [p, q] of [a, b, c]) { g.pos.push(...p); g.col.push(q.r, q.g, q.b); } };
  for (let i = 1; i < n; i++) for (let k = 0; k < sides; k++) { const a = ring[i - 1][k], b = ring[i - 1][(k + 1) % sides], c = ring[i][(k + 1) % sides], d = ring[i][k]; put(a, b, c); put(a, c, d); } return g;
}

// ---------- 다듬은 돌 ----------
/** 모서리가 닳고 면이 고르지 않은 돌. 상자 대신 쓴다 */
export function stone(w, h, d, seed = 0, { wear = 0.16, rough = 0.06 } = {}) {
  const g = new RoundedBoxGeometry(w, h, d, 4, Math.min(w, h, d) * wear), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = Math.sin(x * 2.3 + seed * 5) * Math.cos(y * 2.9 + seed) * 0.5 + Math.sin(z * 3.7 + x * 1.9 + seed * 3) * 0.3 + Math.sin(y * 6.1 + x * 5.3 + seed) * 0.2, k = rough * Math.min(w, h, d); p.setXYZ(i, x + n * k * Math.sign(x), y + n * k * 0.7 * Math.sign(y), z + n * k * Math.sign(z)); } return g;
}

// ---------- 다리 ----------
const sagged = (a, b, sag, n = 6) => Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - Math.sin(u * Math.PI) * sag, a[2] + (b[2] - a[2]) * u]; });

/** 정글: 통나무 기둥 사이로 밧줄이 늘어지고, 널빤지 끝이 들쭉날쭉한 다리 */
export function ropeBridge({ root, pt, mats, P, a, b }) {
  const w = P.wall, timber = mats.pbr('bark', { size: 1.4 }), ropes = new Geo(), posts = new Geo(), knots = new Geo(), planks = [[], [], []], R = '#b5935c';
  const at = (s, d, y) => { const i = Math.floor(s), f = s - i, p = pt(P, i, d, y), q = pt(P, i + 1, d, y); return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f]; };
  // 널빤지: 한 줄에 세 장, 이음매를 엇갈린다
  const step = 0.5 / P.ds, W = (w + 0.15) * 2; let n = 0; for (let s = a; s < b; s += step, n++) { const h = P.samples[Math.min(P.N - 1, Math.floor(s))].h, cut = [-W / 2 - hash(n, 1) * 0.45, -W / 6 + (n % 2 ? 1 : -1) * (0.5 + hash(n, 2)), W / 6 + (n % 2 ? -1 : 1) * (0.5 + hash(n, 3)), W / 2 + hash(n, 4) * 0.45]; for (let k = 0; k < 3; k++) { const d = (cut[k] + cut[k + 1]) / 2, q = at(s, d, -0.05 + hash(n, k + 6) * 0.012); planks[(n + k) % 3].push({ x: q[0], y: q[1], z: q[2], ry: h + (hash(n, k + 11) - 0.5) * 0.02, sx: cut[k + 1] - cut[k] - 0.03, k: 1 }); } }
  const slab = v => { const g = new RoundedBoxGeometry(1, 0.1, 0.455, 2, 0.014), q = new Geo().add(g, ['#fbf3e4', '#e0d2bd', '#f0e4cf'][v]); return q.build({ smooth: 0.6 }); }; planks.forEach((l, v) => root.add(instances(slab(v), l, { material: mats.pbr('planks', { size: 4.6, color: ['#ffffff', '#e6ddd0', '#fff6e6'][v] }), cast: false, receive: true, cell: 90 })));
  // 기둥과 밧줄
  const every = 3, B = pt(P, a, 0), rel = q => [q[0] - B[0], q[1] - B[1], q[2] - B[2]];
  for (const s of [-1, 1]) { let old = null; for (let i = a; i <= b; i += every) { const top = rel(pt(P, i, s * (w + 0.25), 1.55)), low = rel(pt(P, i, s * (w + 0.1), -1.2)); vine(posts, [low, add3(low, [top[0] - low[0], top[1] - low[1], top[2] - low[2]], 0.5), top], 0.15, 0.115, '#d6c3a2', '#6f8a4a', 9); knots.ball(0.125, '#c9b48f', ...top, [1, 0.5, 1]); for (const y of [1.3, 1.36, 1.42, 0.72, 0.78]) { const q = rel(pt(P, i, s * (w + 0.22), y)); knots.cyl(0.15, 0.15, 0.05, R, ...q, [0.1 * (y % 0.3), 0, 0.1], 12); }
      if (old) { for (const [y, sag, r] of [[1.38, 0.3, 0.05], [0.76, 0.2, 0.036]]) vine(ropes, sagged(rel(pt(P, i - every, s * (w + 0.22), y)), rel(pt(P, i, s * (w + 0.22), y)), sag, 7), r, r, R, null, 6); for (let k = 1; k < 7; k++) { const u = k / 7, e = at(i - every + u * every, s * (w + 0.22), 0), y0 = 1.38 - Math.sin(u * Math.PI) * 0.3; vine(ropes, [rel([e[0], e[1] + y0, e[2]]), rel([e[0], e[1] + y0 * 0.5, e[2]]), rel([e[0], e[1] - 0.05, e[2]])], 0.016, 0.016, '#a98752', null, 5); } } old = i; } }
  const rope = mats.keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })); for (const [g, m] of [[ropes, rope], [posts, timber], [knots, rope]]) { const o = new THREE.Mesh(g.build({ smooth: 1.1 }), m); o.position.set(...B); o.castShadow = true; o.receiveShadow = true; root.add(o); }
}

/** 설원: 철골 위의 눈, 이음판과 볼트, 얼어붙은 난간의 고드름, 길가로 밀린 눈 */
export function snowBridge({ root, pt, mats, P, a, b }) {
  const w = P.wall, snow = mats.pbr('snow', { size: 3, side: THREE.DoubleSide }), caps = new Surf(), plates = new Geo(), joints = new Geo(), ice = [], bolts = [], B = pt(P, a, 0), rel = q => [q[0] - B[0], q[1] - B[1], q[2] - B[2]];
  const wob = (i, k) => 0.65 + 0.55 * (0.5 + 0.5 * Math.sin(i * 0.9 + k * 2.1)) * (0.6 + hash(i, k) * 0.5);
  for (const s of [-1, 1]) {
    for (const [y, half, high] of [[4.9, 0.23, 0.3], [1.22, 0.19, 0.2], [0.58, 0.18, 0.13]]) caps.grid((b - a) * 2, 4, (i, j) => { const f = i / 2, i0 = a + Math.floor(f), fr = f - Math.floor(f), u = [-1.05, -0.8, 0, 0.8, 1.05][j], d = s * w + u * half, h = [-0.03, 0.55, 1, 0.55, -0.03][j] * high * wob(i, y), A = pt(P, i0, d, y + h), C = pt(P, Math.min(b, i0 + 1), d, y + h), p = A.map((v, c) => v + (C[c] - v) * fr); return [p, [f * P.ds, j * 0.1], [1, 1, 1]]; }, true);
    // 난간 밑동에 밀려 쌓인 눈
    caps.grid(b - a, 4, (i, j) => { const k = 0.6 + hash(i, s) * 0.7, p = pt(P, a + i, s * (w - [2.6 * k, 1.5 * k, 0.7, 0.1, -0.35][j]), [-0.01, 0.06, 0.26 * k, 0.45 * k, -0.1][j]); return [p, [p[0], p[2]], [1, 1, 1]]; }, s < 0);
    for (let i = a; i < b; i++) for (let k = 0; k < 4; k++) { const f = k / 4 + hash(i, k) * 0.2, y = hash(i, k + 3) > 0.45 ? 4.6 : 1.1, A = pt(P, i, s * w, y), C = pt(P, i + 1, s * w, y), L = (y > 2 ? 0.25 : 0.1) + hash(i, k + s + 5) * (y > 2 ? 0.55 : 0.22); if (hash(i, k + 20) > 0.25) ice.push({ x: A[0] + (C[0] - A[0]) * f, y: A[1] + (C[1] - A[1]) * f, z: A[2] + (C[2] - A[2]) * f, sy: L, sx: 0.5 + L, sz: 0.5 + L }); }
    for (let i = a; i < b; i += 3) { const h = P.samples[i].h; for (const y of [0.35, 1.18, 4.72]) { const q = rel(pt(P, i, s * (w - 0.17), y)); plates.box(0.03, y > 4 ? 0.5 : 0.3, 0.6, '#5d5552', q[0], q[1], q[2], 0, h, 0); for (const dz of [-0.24, 0, 0.24]) for (const dy of [-0.13, 0.13]) { const o = pt(P, i, s * (w - 0.2), y + dy); bolts.push({ x: o[0] + Math.sin(h) * dz, y: o[1], z: o[2] + Math.cos(h) * dz, ry: h, k: 1 }); } } }
  }
  // 상판 이음매
  for (let i = a; i <= b; i += 9) { const p = rel(pt(P, i, 0, 0.012)), h = P.samples[Math.min(P.N - 1, i)].h; joints.box(w * 2 - 1.2, 0.02, 0.26, '#4c5258', p[0], p[1], p[2], 0, h, 0); for (let k = 0; k < 16; k++) { const q = rel(pt(P, i, -w + 1 + k * (w * 2 - 2) / 15, 0.026)); joints.box(0.5, 0.012, 0.06, '#23272b', q[0], q[1], q[2], 0, h + 0.5, 0); } }
  root.add(caps.mesh(snow, { cast: true })); const steel = mats.keep(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.45 })); for (const g of [plates, joints]) { const o = new THREE.Mesh(g.build(), steel); o.position.set(...B); o.receiveShadow = true; root.add(o); }
  root.add(instances(new Geo().cyl(0.03, 0.035, 0.07, '#b9c1c8', 0, 0, 0, [0, 0, 1.5708], 6).build(), bolts, { material: steel, cast: false, cell: 120, range: [0, 60] }), instances(new Geo().cone(0.05, 1, '#e6f4fb', 0, -0.5, 0, 6, [Math.PI, 0, 0]).build({ smooth: 1.5 }), ice, { material: mats.keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, transparent: true, opacity: 0.75, envMapIntensity: 1.4 })), cast: false, cell: 120, range: [0, 170] }));
}

// ---------- 관문의 천막 ----------
const art = new Map();
/** 가운데 로고, 양 끝 빗금. 글자는 넣지 않는다 */
function bannerArt(color, done) {
  if (art.has(color)) { const c = art.get(color); c.wait?.push(done); return c; } const c = document.createElement('canvas'); c.wait = [done]; c.width = 2048; c.height = 192; const x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, 2048, 192); const g = x.createLinearGradient(0, 0, 0, 192); g.addColorStop(0, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(0,0,0,.22)'); x.fillStyle = g; x.fillRect(0, 0, 2048, 192);
  for (const s of [0, 1]) for (let i = 0; i < 5; i++) { x.fillStyle = `rgba(246,241,228,${0.9 - i * 0.16})`; const o = s ? 2048 - 90 - i * 92 : 90 + i * 92, k = s ? -1 : 1; x.beginPath(); x.moveTo(o - 30 * k, 30); x.lineTo(o + 14 * k, 30); x.lineTo(o + 58 * k, 96); x.lineTo(o + 14 * k, 162); x.lineTo(o - 30 * k, 162); x.lineTo(o + 14 * k, 96); x.fill(); } x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 5; x.setLineDash([14, 9]); x.strokeRect(9, 9, 2030, 174); art.set(color, c);
  const im = new Image(); im.onload = () => { x.setLineDash([]); x.save(); x.beginPath(); x.roundRect(946, 18, 156, 156, 30); x.clip(); x.drawImage(im, 946, 18, 156, 156); x.restore(); c.wait.forEach(f => f()); c.wait = null; }; im.src = `${new URL('..', import.meta.url).pathname}img/mark.svg`; return c;
}
/** 체크포인트 천막: 들보에 끈으로 묶여 살짝 처지고 주름진 천 */
export function banner({ mats, w, y, color, h = 1.15 }) {
  const g = new THREE.Group(), s = new Surf(), N = 36; for (const z of [1, -1]) s.grid(N, 4, (i, j) => { const u = i / N, v = j / 4, tie = Math.abs(Math.sin(u * Math.PI * 7)), sag = Math.sin(u * Math.PI) * 0.1; return [[-w + u * 2 * w, y + h / 2 - v * h - sag * v - tie * 0.05 * (1 - v), z * (0.27 + Math.sin(u * 40 + v * 2) * 0.025 * (0.3 + v) + Math.sin(u * 13) * 0.04 * v)], [z > 0 ? u : 1 - u, 1 - v], [1, 1, 1]]; }, z > 0);
  const m = mats.cloth ??= (() => { const t = new THREE.CanvasTexture(bannerArt(color, () => { t.needsUpdate = true; })); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return mats.keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, side: THREE.DoubleSide })); })(); g.add(s.mesh(m, { cast: true })); return g;
}

/** 얼음덩이: 둥글게 녹은 모서리, 안쪽의 흰 금, 위에 얹힌 눈 */
export function iceBoulder(mats) {
  const mat = mats.iceMat ??= mats.keep(new THREE.MeshPhysicalMaterial({ color: '#9fd0e6', vertexColors: true, roughness: 0.14, transparent: true, opacity: 0.93, normalMap: mats.Q.normals ? mats.tex('tex/greyrock_n.webp', { repeat: 0.35 }) : null, normalScale: new THREE.Vector2(0.55, 0.55), envMapIntensity: 1.25, emissive: '#1b4a63', emissiveIntensity: 0.25 })), o = new THREE.Group();
  const put = (g, m) => { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = true; o.add(q); };
  put(new Geo().add(stone(1.7, 1.5, 1.45, 3, { wear: 0.42, rough: 0.16 }), '#e9f7fd', [0, 0.66, 0], [0.12, 0.4, 0.1]).add(stone(1, 0.9, 0.9, 8, { wear: 0.42, rough: 0.18 }), '#d3ebf6', [0.95, 0.36, 0.35], [0.3, 1, 0.2]).add(stone(0.6, 0.5, 0.55, 5, { wear: 0.42, rough: 0.2 }), '#f4fbff', [-0.95, 0.2, 0.45], [0, 0.6, 0.3]).build({ smooth: 1.2 }), mat);
  put(new Geo().ball(0.78, '#ffffff', 0, 1.36, 0, [1.05, 0.26, 0.9]).ball(0.45, '#ffffff', 0.95, 0.78, 0.35, [1, 0.28, 0.9]).ball(1.5, '#ffffff', 0.1, -0.05, 0.1, [1.15, 0.16, 0.95]).build({ smooth: 1.4 }), mats.pbr('snow', { size: 3 })); return o;
}

/** 바위 재질 위에 눈을 얹는다: 위를 보는 면일수록 희고, 아래는 차가운 회색 */
export function snowy(mats, src) {
  const m = mats.keep(src.clone()); m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vUp, vAt;').replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\n{ vec3 q = objectNormal;\n#ifdef USE_INSTANCING\n q = mat3(instanceMatrix) * q;\n#endif\n vUp = normalize(mat3(modelMatrix) * q); }').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vUp, vAt; float gSnow;').replace('#include <color_fragment>', '#include <color_fragment>\nfloat lum = dot(diffuseColor.rgb, vec3(0.35, 0.5, 0.15)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.9, 1.0) * (lum * 1.25 + 0.03), 0.9); gSnow = smoothstep(0.28, 0.62, normalize(vUp).y + sin(vAt.x * 23.0) * 0.05 + sin(vAt.z * 31.0 + vAt.x * 9.0) * 0.05 + lum * 0.15); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.91, 0.95), gSnow);').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.85, gSnow);');
  }; m.customProgramCacheKey = () => 'snowy'; return m;
}
