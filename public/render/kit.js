// 부품 상자. 도형을 하나의 지오메트리로 합쳐 드로우콜을 줄인다. UV는 상자 투영(1=1m)이라 어느 재질이든 그대로 입힌다.
import * as THREE from 'three';
import { toCreasedNormals } from '/vendor/jsm/utils/BufferGeometryUtils.js';

export const LOWPOLY = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, envMapIntensity: 0.7 });
export const DOUBLE = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.7 });
const shared = new Map();
const cached = (k, f) => shared.get(k) ?? shared.set(k, f()).get(k);
const unitBox = () => cached('box', () => new THREE.BoxGeometry(1, 1, 1).toNonIndexed());
const C = new THREE.Color(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), EU = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();

export function rng(seed) { let s = seed % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
export const hash = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
/** 부드러운 값 잡음 0~1 */
export const noise2 = (x, y, k = 0) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), h = (p, q) => hash(p + q * 57.3, k); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };

export class Geo {
  pos = []; col = [];
  tri(a, b, c, color) { C.set(color); this.pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) this.col.push(C.r, C.g, C.b); return this; }
  quad(a, b, c, d, color) { return this.tri(a, b, c, color).tri(a, c, d, color); }
  /** at: [x,y,z], rot: [x,y,z], scale */
  add(geometry, color, at = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
    M.compose(V.set(...at), Q.setFromEuler(EU.set(...rot)), S.set(...scale));
    const g = geometry.index ? geometry.toNonIndexed() : geometry, p = g.attributes.position;
    C.set(color);
    for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i).applyMatrix4(M); this.pos.push(V.x, V.y, V.z); this.col.push(C.r, C.g, C.b); }
    return this;
  }
  box(w, h, d, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { return this.add(unitBox(), color, [x, y, z], [rx, ry, rz], [w, h, d]); }
  cyl(rt, rb, h, color, x = 0, y = 0, z = 0, rot = [0, 0, 0], seg = 7) { if (seg < 10 && rt > 0.09) seg = 14; return this.add(cached(`c${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg).toNonIndexed()), color, [x, y, z], rot); }
  cone(r, h, color, x = 0, y = 0, z = 0, seg = 6, rot = [0, 0, 0]) { return this.add(cached(`n${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg).toNonIndexed()), color, [x, y, z], rot); }
  rock(r, color, x = 0, y = 0, z = 0, scale = [1, 1, 1], rot = [0, 0, 0]) { return this.add(cached('rock', () => boulder()), color, [x, y, z], rot, scale.map(s => s * r)); }
  ball(r, color, x = 0, y = 0, z = 0, scale = [1, 1, 1]) { return this.add(cached('ball', () => new THREE.IcosahedronGeometry(1, 2)), color, [x, y, z], [0, 0, 0], scale.map(s => s * r)); }
  /** smooth: 이 각도(라디안)보다 완만한 모서리는 둥글게 음영을 준다 */
  build({ smooth = 0 } = {}) {
    const P = this.pos, uv = new Float32Array(P.length / 3 * 2);
    for (let i = 0, o = 0; i < P.length; i += 9, o += 6) {
      const ax = P[i + 3] - P[i], ay = P[i + 4] - P[i + 1], az = P[i + 5] - P[i + 2], bx = P[i + 6] - P[i], by = P[i + 7] - P[i + 1], bz = P[i + 8] - P[i + 2], nx = Math.abs(ay * bz - az * by), ny = Math.abs(az * bx - ax * bz), nz = Math.abs(ax * by - ay * bx);
      const [u, v] = ny >= nx && ny >= nz ? [0, 2] : nx > nz ? [2, 1] : [0, 1];
      for (let k = 0; k < 3; k++) { uv[o + k * 2] = P[i + k * 3 + u]; uv[o + k * 2 + 1] = P[i + k * 3 + v]; }
    }
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (smooth) g = toCreasedNormals(g, smooth); else g.computeVertexNormals();
    return g;
  }
  mesh(material = LOWPOLY, { cast = true, receive = false } = {}) { const m = new THREE.Mesh(this.build(), material); m.castShadow = cast; m.receiveShadow = receive; return m; }
}

/** 울퉁불퉁한 돌. 정이십면체를 잡음으로 밀어 만든다 */
function boulder() {
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i); const k = 0.86 + 0.16 * Math.sin(V.x * 3.1 + 1) * Math.cos(V.y * 2.7) + 0.1 * Math.sin(V.z * 5.3 + V.x * 4) + (V.y < -0.4 ? -0.05 : 0); V.multiplyScalar(k); p.setXYZ(i, V.x, V.y, V.z); }
  return g;
}

/** 이어진 곡면(지형, 길, 벽). 정점을 나눠 써서 음영이 매끄럽다 */
export class Surf {
  pos = []; uv = []; col = []; road = []; idx = [];
  /** at(i, j) → [위치, uv, 색, road] */
  grid(rows, cols, at, flip = false) {
    const o = this.pos.length / 3, n = cols + 1;
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) { const [p, uv, c = [1, 1, 1], r = [0, 0, 1]] = at(i, j); this.pos.push(...p); this.uv.push(...uv); this.col.push(...c); this.road.push(...r); }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = o + i * n + j, b = a + 1, c = a + n, d = c + 1; flip ? this.idx.push(a, c, b, b, c, d) : this.idx.push(a, b, c, b, d, c); }
    return this;
  }
  mesh(material, { cast = false, receive = true, road = false, normals } = {}) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (road) g.setAttribute('road', new THREE.Float32BufferAttribute(this.road, 3));
    g.setIndex(this.idx); if (normals) g.setAttribute('normal', new THREE.BufferAttribute(normals, 3)); else g.computeVertexNormals();
    const m = new THREE.Mesh(g, material); m.castShadow = cast; m.receiveShadow = receive; return m;
  }
}

/** 같은 모양을 지역별 InstancedMesh로 나눠 담는다. 화면 밖 지역은 통째로 그리지 않고, range가 있으면 그 거리에서만 켠다. */
export function instances(geometry, list, { cell = 220, cast = true, receive = false, material = LOWPOLY, range, tint } = {}) {
  const cells = new Map(), out = new THREE.Group();
  for (const p of list) { const k = `${Math.floor(p.x / cell)},${Math.floor(p.z / cell)}`; (cells.get(k) ?? cells.set(k, []).get(k)).push(p); }
  for (const [key, ps] of cells) {
    const m = new THREE.InstancedMesh(geometry, material, ps.length);
    ps.forEach((p, i) => {
      m.setMatrixAt(i, M.compose(V.set(p.x, p.y, p.z), Q.setFromEuler(EU.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0, p.yx ? 'YXZ' : 'XYZ')), S.set((p.k ?? 1) * (p.sx ?? 1), (p.k ?? 1) * (p.sy ?? 1), (p.k ?? 1) * (p.sz ?? 1))));
      if (tint) m.setColorAt(i, C.set(tint[i % tint.length]).multiplyScalar(0.85 + hash(p.x, p.z) * 0.3));
    });
    m.castShadow = cast; m.receiveShadow = receive; m.computeBoundingSphere();
    if (range) { m.userData.range = range; const [ci, cj] = key.split(',').map(Number); m.userData.at = new THREE.Vector3((ci + 0.5) * cell, 0, (cj + 0.5) * cell); m.userData.r = m.boundingSphere.radius; m.visible = false; }
    out.add(m);
  }
  return out;
}

/** 글자가 들어간 간판용 텍스처 */
export function label(text, { bg = '#15231f', fg = '#f5e8cd', w = 512, h = 96, size = 58, checker = false } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  if (checker) for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) for (const x of [0, w - 6 * h / 4]) { g.fillStyle = (i + j) % 2 ? '#15231f' : '#f5e8cd'; g.fillRect(x + i * h / 4, j * h / 4, h / 4, h / 4); }
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  const room = w - (checker ? 3.4 * h : 24);
  do g.font = `800 ${size}px "Pretendard","Malgun Gothic",sans-serif`; while (g.measureText(text).width > room && (size -= 3) > 12);
  g.fillText(text, w / 2, h / 2 + 3);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map: t });
}
