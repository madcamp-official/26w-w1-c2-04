// 식생. 가까운 나무는 줄기 + 잎 뭉치 카드로 만든 입체, 먼 나무는 사진 한 장을 겹친 판(vegetation-atlas)이다.
import * as THREE from 'three';
import { hash, instances } from './kit.js';

// 먼 나무: vegetation-atlas.webp 의 칸
const FAR = {
  broadleaf: { column: 0, width: 5.5, height: 7 }, cherry: { column: 0, width: 4.6, height: 5.5 }, snowpine: { column: 1, width: 4.2, height: 7 }, giant: { column: 2, width: 12, height: 20 }, palm: { column: 3, width: 6.5, height: 9 },
};
const SIZE = 1024, CELL = { leaf: [0, 0, 256, 256], dark: [256, 0, 256, 256], grass: [512, 0, 256, 256], bark: [768, 0, 256, 256], pine: [0, 256, 512, 256], frond: [512, 256, 512, 256], fern: [0, 512, 512, 256], vine: [512, 512, 128, 256], palmbark: [640, 512, 128, 256], hedge: [768, 512, 256, 256] };

/** 잎 뭉치, 솔가지, 야자잎을 한 장에 그린다 */
function leafAtlas() {
  const c = document.createElement('canvas'); c.width = c.height = SIZE; const x = c.getContext('2d'); let n = 0; const R = () => hash(++n, 3.3);
  const hsl = (h, s, l) => `hsl(${h} ${s}% ${l}%)`, leaf = (px, py, len, wid, a, col) => { x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = col; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(len * 0.45, -wid, len, 0); x.quadraticCurveTo(len * 0.45, wid, 0, 0); x.fill(); x.restore(); };
  const clip = ([a, b, w, h], f) => { x.save(); x.beginPath(); x.rect(a, b, w, h); x.clip(); x.translate(a, b); f(w, h); x.restore(); };
  const cluster = (k, hue, len, count) => clip(CELL[k], (w, h) => { for (let i = 0; i < count; i++) { const t = i / count, r = Math.sqrt(R()) * 104 * (1 - t * 0.12), a = R() * 6.28; leaf(w / 2 + Math.cos(a) * r * 0.98, h / 2 + Math.sin(a) * r * 0.9, len * (0.7 + R() * 0.6), len * 0.27, a + (R() - 0.5) * 2, hsl(hue + R() * 22 - 8, 26 + R() * 16, 12 + t * 18 + R() * 7)); } });
  cluster('leaf', 82, 25, 420); cluster('dark', 98, 42, 230);
  clip(CELL.hedge, (w, h) => { x.fillStyle = '#26341a'; x.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) leaf(R() * (w + 20) - 10, R() * (h + 20) - 10, 13, 4, R() * 6.28, hsl(84 + R() * 22, 30 + R() * 14, 14 + i / 2600 * 17 + R() * 6)); });
  clip(CELL.grass, (w, h) => { for (let i = 0; i < 120; i++) { const px = 20 + R() * (w - 40), H = 90 + R() * 155, b = (R() - 0.5) * 90, l = 52 + R() * 34; x.strokeStyle = `rgb(${l * 2.6},${l * 2.6},${l * 2.5})`; x.lineWidth = 2.5 + R() * 3; x.beginPath(); x.moveTo(px, h); x.quadraticCurveTo(px + b * 0.2, h - H * 0.6, px + b, h - H); x.stroke(); } });
  const bark = (k, hue, l0) => clip(CELL[k], (w, h) => { x.fillStyle = hsl(hue, 18, l0); x.fillRect(0, 0, w, h); for (let i = 0; i < 700; i++) { x.fillStyle = hsl(hue + R() * 10, 16, l0 - 9 + R() * 20); k === 'bark' ? x.fillRect(R() * w, R() * h, 2 + R() * 4, 14 + R() * 50) : x.fillRect(0, R() * h, w, 1 + R() * 3); } });
  bark('bark', 28, 25); bark('palmbark', 32, 33);
  // 솔가지: 왼쪽이 줄기 쪽. 위에 눈이 얹힌다
  clip(CELL.pine, (w, h) => {
    const twig = (x0, y0, a, len, d) => { const ex = x0 + Math.cos(a) * len, ey = y0 + Math.sin(a) * len; x.strokeStyle = '#3a2c20'; x.lineWidth = 5 - d * 1.5; x.beginPath(); x.moveTo(x0, y0); x.lineTo(ex, ey); x.stroke();
      for (let t = 0.02; t < 1; t += 5 / len) for (const s of [-1, 1]) { const q = a + s * (0.75 + R() * 0.35), L = (d ? 34 : 42) * (1.15 - t * 0.55), px = x0 + (ex - x0) * t, py = y0 + (ey - y0) * t; x.strokeStyle = hsl(150 + R() * 24, 22 + R() * 10, 12 + R() * 13); x.lineWidth = 5; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(q) * L, py + Math.sin(q) * L); x.stroke(); }
      if (d < 1) for (let t = 0.1; t < 0.94; t += 0.1) for (const s of [-1, 1]) twig(x0 + (ex - x0) * t, y0 + (ey - y0) * t, a + s * 0.72, len * 0.34 * (1.15 - t * 0.7), d + 1); };
    twig(4, h / 2, 0, w - 34, 0);
    x.globalCompositeOperation = 'source-atop'; for (let i = 0; i < 520; i++) { const px = R() * w, py = R() * h; x.fillStyle = `rgba(${226 + R() * 20},${234 + R() * 16},${244 + R() * 10},${0.55 + R() * 0.4})`; x.beginPath(); x.ellipse(px, py, 4 + R() * 13, 2 + R() * 6, 0, 0, 7); x.fill(); }
  });
  const pinnate = (k, hue, l, wide) => clip(CELL[k], (w, h) => { for (let t = 0.03; t < 0.98; t += 0.014) for (const s of [-1, 1]) { const L = wide * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.16)) * (0.85 + R() * 0.25); leaf(t * w, h / 2, L, k === 'fern' ? 8 : 6, s * (1.15 - t * 0.5), hsl(hue + R() * 14, 32 + R() * 12, l + R() * 12)); } x.strokeStyle = hsl(hue - 20, 28, l + 8); x.lineWidth = 5; x.beginPath(); x.moveTo(0, h / 2); x.lineTo(w * 0.97, h / 2); x.stroke(); });
  pinnate('frond', 88, 19, 118); pinnate('fern', 96, 17, 112);
  clip(CELL.vine, (w, h) => { for (let i = 0; i < 9; i++) { const px = 10 + R() * (w - 20), L = h * (0.45 + R() * 0.5); x.strokeStyle = '#33401f'; x.lineWidth = 3; x.beginPath(); x.moveTo(px, 0); x.lineTo(px + R() * 10 - 5, L); x.stroke(); for (let y = 8; y < L; y += 9) leaf(px, y, 15, 5, R() * 3.1, hsl(90 + R() * 16, 32, 17 + R() * 14)); } });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const uvOf = (k, u, v) => { const [x, y, w, h] = CELL[k]; return [(x + 3 + (w - 6) * u) / SIZE, 1 - (y + 3 + (h - 6) * (1 - v)) / SIZE]; };

class Leaves {
  pos = []; nor = []; uv = []; idx = [];
  /** 네 꼭짓점(왼아래, 오아래, 오위, 왼위) */
  card(k, q, normals) { const o = this.pos.length / 3; q.forEach((p, i) => { this.pos.push(...p); this.nor.push(...(Array.isArray(normals[0]) ? normals[i] : normals)); this.uv.push(...uvOf(k, i === 1 || i === 2 ? 1 : 0, i > 1 ? 1 : 0)); }); this.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  tube(k, pts, seg = 7) { // [x,y,z,r]
    const o = this.pos.length / 3; pts.forEach(([x, y, z, r], i) => { for (let j = 0; j <= seg; j++) { const a = j / seg * 6.2832; this.pos.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r); this.nor.push(Math.cos(a), 0.1, Math.sin(a)); this.uv.push(...uvOf(k, j / seg, i / (pts.length - 1))); } });
    for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < seg; j++) { const a = o + i * (seg + 1) + j, b = a + seg + 1; this.idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  /** 중심 둘레에 잎 뭉치를 둥글게 두른다. 법선은 바깥쪽이라 덩어리로 음영이 진다 */
  crown(k, [cx, cy, cz], [rx, ry, rz], n, size, seed) {
    for (let i = 0; i < n; i++) {
      const u = 1 - 2 * (i + 0.5) / n, a = i * 2.39996 + seed, m = Math.sqrt(1 - u * u), q = 0.62 + hash(i, seed) * 0.38, d = [m * Math.cos(a), u, m * Math.sin(a)], c = [cx + d[0] * rx * q, cy + d[1] * ry * q, cz + d[2] * rz * q];
      const s = size * (0.75 + hash(i, seed + 1) * 0.5), yaw = hash(i, seed + 2) * 6.28, tilt = (hash(i, seed + 3) - 0.5) * 1.5, X = [Math.cos(yaw), 0, Math.sin(yaw)], Y = [-Math.sin(yaw) * Math.sin(tilt), Math.cos(tilt), Math.cos(yaw) * Math.sin(tilt)], N = [d[0], d[1] * 0.8 + 0.45, d[2]], L = Math.hypot(...N);
      const at = (p, r) => [0, 1, 2].map(t => c[t] + (X[t] * p + Y[t] * r) * s / 2); this.card(k, [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], N.map(v => v / L));
    }
  }
  /** 줄기에서 뻗어 휘는 잎 (야자, 고사리, 솔가지) */
  frond(k, [x, y, z], yaw, len, width, rise, droop, bend = 3) {
    const C = Math.cos(yaw), S = Math.sin(yaw); let px = 0, py = 0, a = rise; const P = [[0, 0]]; for (let i = 0; i < bend; i++) { px += Math.cos(a) * len / bend; py += Math.sin(a) * len / bend; a -= droop / bend; P.push([px, py]); }
    const o = this.pos.length / 3; P.forEach(([d, h], i) => { for (const s of [-1, 1]) { this.pos.push(x + C * d - S * s * width / 2, y + h, z + S * d + C * s * width / 2); this.nor.push(C * 0.35, 0.93, S * 0.35); this.uv.push(...uvOf(k, i / bend, s > 0 ? 1 : 0)); } });
    for (let i = 0; i < bend; i++) { const b = o + i * 2; this.idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
  }
  build() { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['uv', this.uv, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(this.idx); return g; }
}
const NEAR = {
  broadleaf: [0, 1].map(v => () => { const g = new Leaves(); g.tube('bark', [[0, -0.3, 0, 0.27], [0.05, 1.3, 0, 0.19], [0.1, 2.8, 0.05, 0.14], [0.1, 4.4, 0, 0.06]]); for (let i = 0; i < 4; i++) { const a = i * 1.7 + v; g.tube('bark', [[0.08, 2.1 + i * 0.3, 0, 0.09], [Math.cos(a) * 1.1, 3.4 + i * 0.3, Math.sin(a) * 1.1, 0.04]], 5); } g.crown('leaf', [0, 4.5, 0], v ? [2.5, 2.2, 2.3] : [2.2, 2.5, 2.4], 44, 2.3, v * 3); return g; }),
  cherry: [() => { const g = new Leaves(); g.tube('bark', [[0, -0.3, 0, 0.24], [0.15, 1.2, 0.05, 0.16], [0.3, 2.4, 0.1, 0.1]]); g.tube('bark', [[0.1, 1.1, 0, 0.11], [-0.9, 2.6, 0.5, 0.05]], 5); g.crown('leaf', [0, 3.4, 0], [2.3, 1.45, 2.2], 36, 1.9, 1); return g; }],
  giant: [0, 1].map(v => () => { const g = new Leaves(); g.tube('bark', [[0, -0.6, 0, 1.9], [0, 0.7, 0, 1.15], [0.2, 4, 0, 0.8], [0.1 - v, 10, 0.3, 0.62], [0.4 - v, 16, 0, 0.3]], 10); for (let i = 0; i < 5; i++) { const a = i * 1.26 + v; g.tube('bark', [[Math.cos(a) * 2.1, -0.6, Math.sin(a) * 2.1, 0.34], [Math.cos(a) * 0.9, 2.4, Math.sin(a) * 0.9, 0.3]], 5); g.tube('bark', [[0, 11 + i * 0.5, 0, 0.28], [Math.cos(a) * 3.6, 15 + i * 0.3, Math.sin(a) * 3.6, 0.1]], 5); } g.crown('dark', [0, 17, 0], [5.6, 2.9, 5.4], 62, 4.4, v * 2); g.crown('dark', [v ? -3 : 3, 13.4, 1.6], [2.4, 1.2, 2.2], 12, 3, 5); for (let i = 0; i < 7; i++) { const a = i * 0.9 + v, r = 1.6 + i % 3 * 1.2, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 4 + i % 3 * 2; g.card('vine', [[x - 0.7, 15 - h, z], [x + 0.7, 15 - h, z], [x + 0.7, 15, z], [x - 0.7, 15, z]], [0, 0.6, 0.8]); } return g; }),
  palm: [0, 1].map(v => () => { const g = new Leaves(), b = v ? 1.3 : 0.5; g.tube('palmbark', [[0, -0.3, 0, 0.3], [b * 0.12, 2.3, 0, 0.19], [b * 0.45, 4.6, 0, 0.16], [b, 7, 0, 0.14]], 7); for (let i = 0; i < 15; i++) g.frond('frond', [b, 7, 0], i * 2.4, 3.1 + hash(i, v) * 0.9, 1.35, 1.0 - i * 0.085, 1.7, 4); return g; }),
  fern: [() => { const g = new Leaves(); for (let i = 0; i < 10; i++) g.frond('fern', [0, 0, 0], i * 2.4, 1.15 + hash(i) * 0.6, 0.62, 1.15 - i * 0.07, 1.5, 3); return g; }],
  bush: [0, 1].map(v => () => { const g = new Leaves(); g.crown('dark', [0, 0.65, 0], [1.05, 0.75, 0.95], 15, 1.35, v * 4); for (let i = 0; i < 5; i++) g.frond('frond', [0, 0.3, 0], i * 1.3 + v, 1.5 + hash(i, v) * 0.6, 0.75, 1.1, 1.3, 2); return g; }),
  shrub: [() => { const g = new Leaves(); g.crown('leaf', [0, 0.55, 0], [0.75, 0.5, 0.75], 13, 1, 2); return g; }],
  grass: [() => { const g = new Leaves(); for (let i = 0; i < 3; i++) { const a = i * 1.047, c = Math.cos(a) * 0.6, s = Math.sin(a) * 0.6; g.card('grass', [[-c, -0.05, -s], [c, -0.05, s], [c, 0.8, s], [-c, 0.8, -s]], [0, 1, 0]); } return g; }],
};

export function createVegetation(mats) {
  const { Q } = mats, atlas = leafAtlas(); atlas.anisotropy = mats.aniso;
  const near = mats.keep(new THREE.MeshLambertMaterial({ map: atlas, color: '#c9c8a8', side: THREE.DoubleSide, alphaTest: 0.42, alphaToCoverage: Q.aa }));
  // 양면 카드의 뒷면도 바깥쪽 법선을 쓰고, 해를 등진 잎은 조금 비친다
  const outward = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.0;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))), 0.3) * 0.34;'); };
  near.onBeforeCompile = outward;
  const far = mats.keep(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaTest: 0.45, map: mats.far, color: '#e6e4cc' })); far.onBeforeCompile = outward;
  const shapes = new Map(), made = (k, f) => shapes.get(k) ?? shapes.set(k, f()).get(k);
  const flat = type => made(`far${type}`, () => {
    const spec = FAR[type], pos = [], uv = [], nor = [], index = [];
    for (let i = 0, n = NEAR[type] ? 3 : 4; i < n; i++) { const a = i * Math.PI / n, x = Math.cos(a) * spec.width / 2, z = Math.sin(a) * spec.width / 2, b = pos.length / 3, l = spec.column / 4 + 0.015, r = (spec.column + 1) / 4 - 0.015; pos.push(-x, -0.25, -z, x, -0.25, z, x, spec.height, z, -x, spec.height, -z); nor.push(...[0, 1, 2, 3].flatMap(() => [0, 1, 0])); uv.push(l, 0, r, 0, r, 1, l, 1); index.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); return g;
  });
  /** 반환값은 장면에 넣을 그룹 목록. 가까운 것과 먼 것은 userData.range 로 번갈아 켠다 */
  return (type, list, { range, cast = true, tint } = {}) => {
    if (!(NEAR[type] || FAR[type]) || !list.length) return null;
    if (!NEAR[type]) return instances(flat(type), list, { material: far, cell: 110, cast: Q.shadow > 1024, receive: true, tint }); // 침엽수는 사진 판만으로 충분히 입체로 보인다
    const out = new THREE.Group(), R = range ?? Q.near, kinds = NEAR[type], plant = (v, L, o) => instances(made(`${type}${v}`, () => kinds[v]().build()), L, { material: near, receive: true, tint, ...o });
    if (!FAR[type]) { kinds.forEach((_, v) => { const L = list.filter((_, i) => i % kinds.length === v); if (L.length) out.add(plant(v, L, { cell: 70, cast, range: [0, R || 60] })); }); return out; }
    if (R) kinds.forEach((_, v) => { const L = list.filter((_, i) => i % kinds.length === v); if (L.length) out.add(plant(v, L, { cell: 85, cast, range: [0, R] })); });
    out.add(instances(flat(type), list, { material: far, tint, cell: 85, cast: false, receive: true, range: [R, 1e9] }));
    return out;
  };
}
