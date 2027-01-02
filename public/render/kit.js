// 로우폴리 부품 상자. 색이 들어간 도형을 하나의 지오메트리로 합쳐 드로우콜을 줄인다.
import * as THREE from 'three';

export const LOWPOLY = new THREE.MeshLambertMaterial({ vertexColors: true });
export const DOUBLE = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
const shared = new Map();
const cached = (k, f) => shared.get(k) ?? shared.set(k, f()).get(k);
const unitBox = () => cached('box', () => new THREE.BoxGeometry(1, 1, 1).toNonIndexed());
const C = new THREE.Color(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), EU = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();

export function rng(seed) { let s = seed % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
export const hash = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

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
  cyl(rt, rb, h, color, x = 0, y = 0, z = 0, rot = [0, 0, 0], seg = 7) { return this.add(cached(`c${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg).toNonIndexed()), color, [x, y, z], rot); }
  cone(r, h, color, x = 0, y = 0, z = 0, seg = 6, rot = [0, 0, 0]) { return this.add(cached(`n${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg).toNonIndexed()), color, [x, y, z], rot); }
  rock(r, color, x = 0, y = 0, z = 0, scale = [1, 1, 1], rot = [0, 0, 0]) { return this.add(cached('rock', () => new THREE.DodecahedronGeometry(1)), color, [x, y, z], rot, scale.map(s => s * r)); }
  ball(r, color, x = 0, y = 0, z = 0, scale = [1, 1, 1]) { return this.add(cached('ball', () => new THREE.IcosahedronGeometry(1, 1)), color, [x, y, z], [0, 0, 0], scale.map(s => s * r)); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const uv = [];
    for (let i = 0; i < this.pos.length; i += 3) uv.push(this.pos[i] / 6, this.pos[i + 2] / 6);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  }
  mesh(material = LOWPOLY, { cast = true, receive = false } = {}) { const m = new THREE.Mesh(this.build(), material); m.castShadow = cast; m.receiveShadow = receive; return m; }
}

/** 같은 프리팹을 지역별 InstancedMesh로 나눠 담는다. 화면 밖 지역은 통째로 그리지 않는다. */
export function instances(geometry, list, { cell = 220, cast = true, material = LOWPOLY } = {}) {
  const cells = new Map(), out = new THREE.Group();
  for (const p of list) { const k = `${Math.floor(p.x / cell)},${Math.floor(p.z / cell)}`; (cells.get(k) ?? cells.set(k, []).get(k)).push(p); }
  for (const ps of cells.values()) {
    const m = new THREE.InstancedMesh(geometry, material, ps.length);
    ps.forEach((p, i) => m.setMatrixAt(i, M.compose(V.set(p.x, p.y, p.z), Q.setFromEuler(EU.set(0, p.ry ?? 0, 0)), S.setScalar(p.k ?? 1))));
    m.castShadow = cast; m.computeBoundingSphere(); out.add(m);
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
