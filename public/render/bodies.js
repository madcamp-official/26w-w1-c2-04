// 차종별 차체. 세단과 랠리는 실사 모델의 윤곽을 바꾸고, 지프와 버기는 각진 판과 파이프라서 코드로 만든다.
// 재질 이름은 실사 모델과 같아서 도색·흙먼지·긁힘·등 켜짐(concept.js의 createPaint)이 네 차에 똑같이 적용된다.
// 좌표는 차 좌표: +z 앞, +x 왼쪽, 바닥이 y=0. 바퀴 자리는 네 차가 같다.
import * as THREE from 'three';
import { mergeGeometries } from '/vendor/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from '/vendor/jsm/geometries/RoundedBoxGeometry.js';

/** 꺾은선. 사이는 직선으로 잇는다 */
const ramp = (pts, v) => { if (v <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (v <= pts[i][0]) { const [a, p] = pts[i - 1], [b, q] = pts[i], t = (v - a) / (b - a); return p + (q - p) * t; } return pts.at(-1)[1]; };

// ---------- 윤곽 바꾸기 ----------
/** 실사 모델의 지붕선 (z, 높이). 허리선 위를 이 선에서 차종의 선으로 늘린다 */
const ROOF = [[-2, 0.67], [-1.85, 0.911], [-1.7, 0.991], [-1.4, 1.048], [-1.1, 1.094], [-0.8, 1.123], [-0.5, 1.143], [-0.05, 1.148], [0.25, 1.131], [0.55, 1.093], [0.85, 1.019], [1.15, 0.94], [1.45, 0.888], [1.75, 0.819], [2.05, 0.787], [2.35, 0.629]];
const BELT = 0.76;
const SHAPES = {
  // 세 칸짜리 세단: 지붕을 높이고 뒷유리를 세워서 평평한 트렁크를 낸다
  sedan: { roof: [[-2, 0.7], [-1.86, 0.98], [-1.7, 1.03], [-1.28, 1.05], [-1.2, 1.08], [-0.8, 1.34], [-0.5, 1.38], [0.1, 1.38], [0.38, 1.3], [1.06, 0.98], [1.5, 0.93], [2, 0.84], [2.35, 0.66]], cabin: -0.03 },
  // 해치백: 지붕이 뒤끝까지 이어지다 가파르게 떨어진다
  rally: { roof: [[-2, 0.72], [-1.87, 1.0], [-1.66, 1.2], [-1.45, 1.35], [-1.1, 1.41], [-0.1, 1.43], [0.25, 1.37], [1.0, 1.0], [1.5, 0.94], [2, 0.84], [2.35, 0.66]], cabin: -0.02, tail: 0.75, nose: 0.85 },
};
/** 차종의 윤곽으로 한 점을 옮긴다 */
export function bend(type, p) {
  const S = SHAPES[type]; if (!S) return p;
  const old = ramp(ROOF, p.z), want = ramp(S.roof, p.z), base = Math.min(BELT, old - 0.06), up = p.y - base;
  if (up > 0) p.y = base + up * (want - base) / (old - base);
  const k = S.cabin && up > 0 ? 1 + S.cabin * Math.min(1, up / 0.3) * ramp([[-2.1, 0], [-1.5, 1], [0.7, 1], [1.2, 0]], p.z) : 1; p.x *= k;
  if (S.tail && p.z < -1.75) p.z = -1.75 + (p.z + 1.75) * S.tail; if (S.nose && p.z > 1.95) p.z = 1.95 + (p.z - 1.95) * S.nose;
  return p;
}
/** root 안의 메시를 차 좌표로 옮기면서 윤곽을 바꾼다. cell을 주면 가까운 꼭짓점을 합쳐 가벼운 모델로 만든다 */
export function reshape(root, type, cell = 0) {
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), list = []; root.traverse(o => { if (o.isMesh) list.push(o); });
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3(), N3 = new THREE.Matrix3(), E = 0.004, warp = !!SHAPES[type];
  for (const o of list) {
    if (cell && /^(Interior|Panel|Floormat)/.test(o.material.name)) { o.removeFromParent(); continue; }
    if (!warp && !cell) continue;
    const M = inv.clone().multiply(o.matrixWorld), G = o.geometry.clone(), P = G.attributes.position, Q = G.attributes.normal, pos = new Float32Array(P.count * 3), nor = new Float32Array(P.count * 3); N3.getNormalMatrix(M);
    for (let i = 0; i < P.count; i++) {
      a.fromBufferAttribute(P, i).applyMatrix4(M); n.fromBufferAttribute(Q, i).applyMatrix3(N3).normalize();
      if (warp) { // 법선은 여인자 행렬(J^-T)로 옮긴다
        b.copy(a).x += E; c.copy(a).y += E; d.copy(a).z += E; bend(type, a); bend(type, b).sub(a); bend(type, c).sub(a); bend(type, d).sub(a);
        const x = n.x, y = n.y, z = n.z, u = new THREE.Vector3().crossVectors(c, d), v = new THREE.Vector3().crossVectors(d, b), w = new THREE.Vector3().crossVectors(b, c); n.set(0, 0, 0).addScaledVector(u, x).addScaledVector(v, y).addScaledVector(w, z).normalize();
      }
      a.toArray(pos, i * 3); n.toArray(nor, i * 3);
    }
    if (cell) { const seen = new Map(), to = new Uint32Array(P.count), I = G.index, out = []; for (let i = 0; i < P.count; i++) { const k = `${Math.round(pos[i * 3] / cell)},${Math.round(pos[i * 3 + 1] / cell)},${Math.round(pos[i * 3 + 2] / cell)},${Math.round(nor[i * 3] * 1.4)},${Math.round(nor[i * 3 + 1] * 1.4)},${Math.round(nor[i * 3 + 2] * 1.4)}`; if (!seen.has(k)) seen.set(k, i); to[i] = seen.get(k); } for (let i = 0; i < I.count; i += 3) { const x = to[I.getX(i)], y = to[I.getX(i + 1)], z = to[I.getX(i + 2)]; if (x !== y && y !== z && z !== x) out.push(x, y, z); } G.setIndex(out); }
    G.setAttribute('position', new THREE.BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); G.deleteAttribute('tangent'); G.computeBoundingSphere(); G.computeBoundingBox();
    o.geometry = G; root.add(o); o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1);
  }
  return root;
}

// ---------- 판과 파이프로 만드는 차체 ----------
const V = (x, y, z) => new THREE.Vector3(x, y, z);
/** 재질 이름별로 도형을 모았다가 하나씩의 메시로 합친다 */
function kit() {
  const bin = new Map(), put = (mat, g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1))); if (!bin.has(mat)) bin.set(mat, []); bin.get(mat).push(g); return g;
  };
  const K = {
    put,
    box: (mat, w, h, d, x, y, z, r = 0.02, rx = 0, ry = 0, rz = 0) => put(mat, new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), x, y, z, rx, ry, rz),
    /** 양쪽에 하나씩 */
    pair: (mat, w, h, d, x, y, z, r = 0.02, rx = 0, ry = 0, rz = 0) => { for (const s of [-1, 1]) K.box(mat, w, h, d, s * x, y, z, r, rx, s * ry, s * rz); },
    tube: (mat, pts, r = 0.025, n = 8) => { const c = new THREE.CatmullRomCurve3(pts.map(p => V(...p)), false, 'catmullrom', 0.12); put(mat, new THREE.TubeGeometry(c, Math.max(4, pts.length * 5), r, n, false)); for (const p of [pts[0], pts.at(-1)]) put(mat, new THREE.SphereGeometry(r, n, 6), ...p); },
    pipes: (mat, pts, r, n) => { K.tube(mat, pts, r, n); K.tube(mat, pts.map(([x, y, z]) => [-x, y, z]), r, n); },
    cyl: (mat, r0, r1, h, x, y, z, rx = 0, ry = 0, rz = 0, n = 24) => put(mat, new THREE.CylinderGeometry(r0, r1, h, n), x, y, z, rx, ry, rz),
    /** 옆모습(z, y)을 두께 w로 밀어낸 판. 모서리는 둥글다 */
    side: (mat, pts, w, x = 0, bevel = 0.03) => { const s = new THREE.Shape(); pts(s); const g = new THREE.ExtrudeGeometry(s, { depth: w - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 14 }); g.translate(0, 0, -(w - bevel * 2) / 2).rotateY(-Math.PI / 2); return put(mat, g, x); },
    build() { const g = new THREE.Group(); for (const [name, list] of bin) { const m = new THREE.Mesh(mergeGeometries(list), stock(name)); m.name = name; g.add(m); } return g; },
  };
  return K;
}
const STOCK = {
  Trim: { color: '#17191b', roughness: 0.62, metalness: 0.15 }, Mechanical: { color: '#3a3d40', roughness: 0.5, metalness: 0.7 }, Hardware: { color: '#c9ced2', roughness: 0.22, metalness: 1 },
  'Interior 1': { color: '#1c1e20', roughness: 0.75 }, 'Interior 2': { color: '#24262a', roughness: 0.8 }, Spring: { color: '#c23a12', roughness: 0.4, metalness: 0.3 }, Plate: { roughness: 0.5 }, Rubber: { color: '#141415', roughness: 0.92 },
};
let plateMap = null;
/** 번호판: 게임 이름만 적은 가짜 번호 */
const plateTexture = () => { if (plateMap) return plateMap; const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#eceae2'; x.fillRect(0, 0, 256, 64); x.strokeStyle = '#23262a'; x.lineWidth = 3; x.strokeRect(4, 4, 248, 56); x.fillStyle = '#1b1d20'; x.font = '700 46px "Barlow Condensed", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('WHO  2027', 128, 34); return plateMap = c; };
const plate = (K, w, h, x, y, z) => { K.box('Trim', w + 0.02, h + 0.02, 0.016, x, y, z + 0.004, 0.006); K.put('Plate', new THREE.PlaneGeometry(w, h).rotateY(Math.PI), x, y, z - 0.006); };
const stock = name => Object.assign(new THREE.MeshStandardMaterial({ ...STOCK[name], ...(name === 'Plate' ? { map: Object.assign(new THREE.CanvasTexture(plateTexture()), { colorSpace: THREE.SRGBColorSpace, anisotropy: 4 }) } : {}) }), { name });
/** 세로로 갈수록 좁아지는 옆면 (지프의 유리칸) */
const taper = (g, y0, k) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getY(i) - y0; if (u > 0) p.setX(i, p.getX(i) * (1 - u * k)); } g.computeVertexNormals(); return g; };
const coil = (K, x, y0, y1, z, r = 0.05) => { const pts = []; for (let i = 0; i <= 48; i++) { const a = i / 48, q = a * Math.PI * 12; pts.push(V(x + Math.cos(q) * r, y0 + (y1 - y0) * a, z + Math.sin(q) * r)); } K.put('Spring', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 72, 0.011, 5)); K.cyl('Hardware', 0.018, 0.018, y1 - y0 + 0.08, x, (y0 + y1) / 2, z, 0, 0, 0, 10); };
const seat = (K, x, y, z, mat = 'Interior 3') => { K.box('Interior 2', 0.5, 0.14, 0.52, x, y, z, 0.05); K.box('Interior 2', 0.5, 0.66, 0.13, x, y + 0.36, z - 0.29, 0.055, -0.2); K.box(mat, 0.26, 0.56, 0.05, x, y + 0.37, z - 0.225, 0.02, -0.2); K.box('Interior 2', 0.26, 0.17, 0.1, x, y + 0.79, z - 0.39, 0.045, -0.2); };
const rod = (K, mat, a, b, r = 0.02) => K.put(mat, new THREE.TubeGeometry(new THREE.LineCurve3(V(...a), V(...b)), 1, r, 8));
const podLamp = (K, x, y, z, r = 0.085) => { K.cyl('Trim', r, r * 0.75, 0.09, x, y, z, Math.PI / 2); K.put('Headlight', new THREE.SphereGeometry(r * 0.9, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.25, 1).rotateX(Math.PI / 2), x, y, z + 0.046); };

function jeep() {
  const K = kit(), F = 1.486, R = -1.314, arch = 0.56, y0 = 0.56;
  // 아래 차체: 바퀴 자리를 둥글게 파낸 옆모습
  K.side('Paint 1', s => { s.moveTo(-2.06, y0 + 0.05); s.lineTo(-2.08, 1.16); s.lineTo(0.86, 1.18); s.lineTo(0.95, 1.2); s.lineTo(2.02, 1.13); s.lineTo(2.07, 1.05); s.lineTo(2.07, 0.66); s.lineTo(F + arch, y0); s.absarc(F, 0.46, arch, 0.18, Math.PI - 0.18, false); s.lineTo(R + arch, y0 - 0.06); s.absarc(R, 0.46, arch, 0.1, Math.PI - 0.18, false); s.lineTo(-2.06, y0 + 0.05); }, 1.74);
  K.box('Mechanical', 0.9, 0.12, 3.9, 0, 0.5, 0.05, 0.03); K.cyl('Mechanical', 0.055, 0.055, 1.8, 0, 0.47, F, 0, 0, Math.PI / 2, 10); K.cyl('Mechanical', 0.055, 0.055, 1.8, 0, 0.47, R, 0, 0, Math.PI / 2, 10); K.put('Mechanical', new THREE.SphereGeometry(0.15, 14, 10), 0.12, 0.47, R); K.put('Mechanical', new THREE.SphereGeometry(0.14, 14, 10), -0.2, 0.47, F);
  // 두꺼운 펜더
  for (const z of [F, R]) for (const s of [-1, 1]) { const g = new THREE.Shape(); g.absarc(0, 0, arch + 0.07, 0.05, Math.PI - 0.05, false); g.absarc(0, 0, arch - 0.02, Math.PI - 0.05, 0.05, true); K.put('Trim', new THREE.ExtrudeGeometry(g, { depth: 0.24, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 20 }).translate(0, 0, -0.12).rotateY(-Math.PI / 2), s * 0.98, 0.48, z); }
  // 앞얼굴: 가로 그릴과 동그란 전조등
  K.box('Paint 1', 1.3, 0.14, 0.99, 0, 1.175, 1.45, 0.06, 0.065); K.box('Trim', 0.5, 0.02, 0.5, 0, 1.25, 1.42, 0.01, 0.065); for (let i = 0; i < 5; i++) K.box('Mechanical', 0.42, 0.012, 0.03, 0, 1.262, 1.24 + i * 0.09, 0.005, 0.065);
  K.box('Trim', 1.56, 0.34, 0.06, 0, 0.94, 2.08, 0.03); for (let i = 0; i < 4; i++) K.box('Hardware', 0.84, 0.022, 0.03, 0, 0.84 + i * 0.067, 2.115, 0.01);
  for (const s of [-1, 1]) { K.cyl('Hardware', 0.135, 0.135, 0.07, s * 0.58, 0.945, 2.1, Math.PI / 2); K.put('Headlight', new THREE.SphereGeometry(0.115, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.3, 1).rotateX(Math.PI / 2), s * 0.58, 0.945, 2.13); K.box('Signallight', 0.1, 0.06, 0.05, s * 0.8, 1.02, 2.06, 0.02); }
  // 범퍼, 견인 고리, 윈치, 앞보호대
  K.box('Trim', 1.84, 0.2, 0.2, 0, 0.64, 2.2, 0.05); K.cyl('Hardware', 0.05, 0.05, 0.34, 0, 0.77, 2.2, 0, 0, Math.PI / 2); for (const s of [-1, 1]) K.put('Spring', new THREE.TorusGeometry(0.045, 0.014, 8, 16), s * 0.5, 0.6, 2.33, 0, 0.4); K.tube('Trim', [[-0.46, 0.7, 2.26], [-0.44, 1.02, 2.28], [0.44, 1.02, 2.28], [0.46, 0.7, 2.26]], 0.028); for (const s of [-1, 1]) podLamp(K, s * 0.24, 0.86, 2.31, 0.075);
  // 유리칸: 어두운 유리 상자를 기둥과 지붕이 둘러싼다
  const cab = (mat, pts, w, b) => { const g = K.side(mat, pts, w, 0, b); taper(g, 1.18, 0.09); };
  cab('Glass', s => { s.moveTo(-2.02, 1.14); s.lineTo(-1.97, 1.82); s.lineTo(0.44, 1.82); s.lineTo(0.78, 1.17); s.lineTo(-2.02, 1.14); }, 1.66, 0.01);
  cab('Paint 2', s => { s.moveTo(-2.06, 1.8); s.lineTo(-2.0, 1.89); s.lineTo(0.36, 1.9); s.lineTo(0.5, 1.8); s.lineTo(-2.06, 1.8); }, 1.72, 0.03);
  for (const s of [-1, 1]) for (const [za, zb, w] of [[0.79, 0.46, 0.075], [-0.33, -0.33, 0.07], [-1.22, -1.2, 0.09], [-2.0, -1.96, 0.13]]) { const a = V(s * 0.835, 1.16, za), b = V(s * 0.785, 1.84, zb), d = b.clone().sub(a), g = new RoundedBoxGeometry(0.05, d.length(), w, 2, 0.015); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize())); K.put('Paint 1', g, ...a.add(b).multiplyScalar(0.5)); }
  K.box('Paint 1', 1.66, 0.07, 0.05, 0, 1.18, 0.8, 0.02); K.box('Paint 1', 1.58, 0.09, 0.05, 0, 1.2, -2.0, 0.02); K.pair('Trim', 0.02, 0.03, 2.7, 0.865, 1.19, -0.66, 0.008); K.box('Trim', 1.1, 0.025, 0.02, -0.1, 1.25, 0.78, 0.005, -0.46, 0, 0.16);
  // 문: 틈, 손잡이, 경첩, 거울, 발판
  for (const z of [0.72, -0.33, -0.86]) K.pair('Trim', 0.012, 0.62, 0.014, 0.872, 0.87, z, 0.004); K.pair('Trim', 0.012, 0.014, 1.58, 0.872, 0.575, -0.07, 0.004); K.pair('Trim', 0.035, 0.035, 0.17, 0.885, 1.07, -0.18, 0.012); K.pair('Trim', 0.035, 0.035, 0.15, 0.885, 1.07, -0.73, 0.012); for (const y of [0.74, 1.04]) K.pair('Hardware', 0.03, 0.07, 0.05, 0.88, y, 0.74, 0.01);
  K.pair('Trim', 0.15, 0.2, 0.09, 1.02, 1.32, 0.66, 0.035); K.pair('Trim', 0.16, 0.03, 0.03, 0.92, 1.24, 0.68, 0.01); K.pair('Mirror', 0.12, 0.16, 0.01, 1.02, 1.32, 0.612, 0.004); K.pipes('Trim', [[0.93, 0.46, 0.84], [0.98, 0.45, 0.78], [0.98, 0.45, -0.62], [0.93, 0.46, -0.7]], 0.038);
  // 지붕 짐대와 보조등, 흡기관
  K.pipes('Trim', [[0.72, 1.91, 0.2], [0.72, 2.0, 0.2], [0.72, 2.0, -1.86], [0.72, 1.91, -1.86]], 0.02); for (let i = 0; i < 7; i++) rod(K, 'Trim', [-0.72, 1.97, 0.16 - i * 0.33], [0.72, 1.97, 0.16 - i * 0.33], 0.014); rod(K, 'Trim', [-0.72, 2.0, 0.2], [0.72, 2.0, 0.2]); rod(K, 'Trim', [-0.72, 2.0, -1.86], [0.72, 2.0, -1.86]); for (const x of [-0.48, -0.16, 0.16, 0.48]) podLamp(K, x, 2.0, 0.27);
  K.box('Interior 1', 0.8, 0.22, 0.56, 0.1, 2.09, -1.36, 0.05); K.box('Spring', 0.24, 0.32, 0.12, -0.5, 2.14, -1.5, 0.03); K.tube('Trim', [[-0.9, 1.08, 1.02], [-0.94, 1.24, 0.9], [-0.9, 1.86, 0.52], [-0.9, 2.0, 0.5]], 0.034); K.box('Trim', 0.1, 0.14, 0.12, -0.9, 2.04, 0.53, 0.03);
  // 뒤: 덮개 씌운 예비 바퀴, 세로등, 뒤범퍼, 흙받이
  K.cyl('Rubber', 0.4, 0.4, 0.22, -0.12, 1.06, -2.22, Math.PI / 2, 0, 0, 32); K.cyl('Paint 2', 0.3, 0.33, 0.06, -0.12, 1.06, -2.35, Math.PI / 2, 0, 0, 28); K.cyl('Hardware', 0.07, 0.07, 0.03, -0.12, 1.06, -2.385, Math.PI / 2); K.pair('Trim', 0.16, 0.36, 0.05, 0.76, 0.93, -2.09, 0.02); K.pair('Brakelight', 0.12, 0.15, 0.04, 0.76, 1.01, -2.115, 0.02); K.pair('Signallight', 0.12, 0.08, 0.04, 0.76, 0.88, -2.115, 0.02); K.pair('Headlight', 0.12, 0.05, 0.03, 0.76, 0.8, -2.112, 0.012);
  K.box('Trim', 1.8, 0.17, 0.17, 0, 0.6, -2.15, 0.04); plate(K, 0.4, 0.1, 0.45, 0.62, -2.246); K.pair('Rubber', 0.26, 0.34, 0.02, 0.98, 0.42, -1.94, 0.008, 0.1); K.cyl('Hardware', 0.035, 0.035, 0.2, 0.62, 0.45, -2.16, Math.PI / 2);
  // 실내
  for (const x of [-0.38, 0.38]) { seat(K, x, 0.98, -0.08); seat(K, x, 0.98, -1.0, 'Interior 1'); } K.box('Interior 1', 1.56, 0.24, 0.3, 0, 1.18, 0.62, 0.05); K.put('Interior 1', new THREE.TorusGeometry(0.18, 0.022, 8, 24), 0.38, 1.3, 0.36, 0.45);
  return K.build();
}

function buggy() {
  const K = kit(), F = 1.486, R = -1.314, fr = 0.032, P = 'Paint 1';
  // 뼈대: 아래 틀, 앞뒤 지붕 기둥, 지붕, 대각 보강
  K.pipes(P, [[0.34, 0.5, 1.95], [0.5, 0.42, 1.2], [0.72, 0.42, 0.55], [0.74, 0.42, -0.75], [0.42, 0.5, -1.75]], fr); K.pipes(P, [[0.3, 0.72, 1.98], [0.5, 0.86, 1.1], [0.76, 0.84, 0.6], [0.78, 0.82, -0.72], [0.5, 0.92, -1.55], [0.42, 0.9, -1.85]], fr);
  K.pipes(P, [[0.5, 0.87, 1.06], [0.62, 1.1, 0.78], [0.62, 1.62, 0.12], [0.62, 1.68, -0.1], [0.62, 1.66, -0.78], [0.56, 1.28, -1.35], [0.44, 0.91, -1.82]], fr); K.pipes(P, [[0.78, 0.43, -0.72], [0.76, 1.1, -0.76], [0.62, 1.66, -0.78]], fr); K.pipes(P, [[0.76, 0.84, 0.6], [0.74, 0.42, 0.55]], fr);
  for (const [a, b] of [[[-0.62, 1.68, -0.1], [0.62, 1.68, -0.1]], [[-0.62, 1.66, -0.78], [0.62, 1.66, -0.78]], [[-0.62, 1.1, 0.78], [0.62, 1.1, 0.78]], [[-0.76, 1.1, -0.76], [0.76, 1.1, -0.76]], [[-0.42, 0.91, -1.84], [0.42, 0.91, -1.84]], [[-0.42, 0.5, -1.75], [0.42, 0.5, -1.75]], [[-0.62, 1.66, -0.78], [0.76, 0.84, -0.74]], [[0.62, 1.66, -0.78], [-0.76, 0.84, -0.74]], [[-0.62, 1.68, -0.1], [0.62, 1.66, -0.78]], [[0.62, 1.68, -0.1], [-0.62, 1.66, -0.78]], [[-0.3, 0.72, 1.98], [0.3, 0.72, 1.98]], [[-0.34, 0.5, 1.95], [0.34, 0.5, 1.95]]]) rod(K, P, a, b, 0.026);
  for (const s of [-1, 1]) { rod(K, P, [s * 0.56, 1.28, -1.35], [s * 0.78, 0.82, -0.72], 0.024); rod(K, P, [s * 0.42, 0.5, -1.75], [s * 0.56, 1.28, -1.35], 0.024); rod(K, P, [s * 0.72, 0.42, 0.5], [s * 0.78, 0.82, -0.72], 0.022); }
  // 바닥과 겉판
  K.box('Mechanical', 1.4, 0.03, 1.5, 0, 0.4, -0.08, 0.01); K.box('Mechanical', 0.72, 0.03, 1.4, 0, 0.47, 1.3, 0.01, 0.05);
  const nose = K.side('Paint 1', s => { s.moveTo(0.78, 0.88); s.quadraticCurveTo(1.5, 1.0, 2.05, 0.66); s.lineTo(2.03, 0.58); s.lineTo(1.9, 0.56); s.quadraticCurveTo(1.4, 0.7, 0.8, 0.62); s.lineTo(0.78, 0.88); }, 1.1); { const p = nose.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - (p.getZ(i) - 0.78) * 0.3)); nose.computeVertexNormals(); }
  K.box('Paint 2', 0.2, 0.012, 0.95, 0, 0.965, 1.3, 0.004, 0.12);
  for (const s of [-1, 1]) { const q = new THREE.Shape(); q.moveTo(0.52, 0.48); q.lineTo(0.5, 0.84); q.lineTo(-0.1, 0.72); q.lineTo(-0.66, 0.84); q.lineTo(-0.7, 0.46); q.lineTo(0.52, 0.48); K.put('Paint 1', new THREE.ExtrudeGeometry(q, { depth: 0.02, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 }).translate(0, 0, -0.01).rotateY(-Math.PI / 2), s * 0.775); }
  K.box('Paint 1', 1.24, 0.03, 0.72, 0, 1.715, -0.44, 0.012); K.box('Trim', 0.5, 0.03, 0.34, 0, 1.735, -0.42, 0.01);
  // 바퀴 위 흙받이
  for (const z of [F, R]) for (const s of [-1, 1]) { const g = new THREE.Shape(), a = z > 0 ? 0.55 : 0.35, b = z > 0 ? 2.5 : 2.3; g.absarc(0, 0, 0.6, a, b, false); g.absarc(0, 0, 0.575, b, a, true); K.put('Paint 1', new THREE.ExtrudeGeometry(g, { depth: 0.3, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1, curveSegments: 16 }).translate(0, 0, -0.15).rotateY(-Math.PI / 2), s * 1.0, 0.46, z); rod(K, 'Trim', [s * 0.6, 0.86, z * 0.86], [s * 0.9, 1.04, z], 0.014); }
  // 드러난 완충 장치와 축
  for (const s of [-1, 1]) { for (const z of [F, R]) { for (const d of [-0.2, 0.2]) { rod(K, 'Mechanical', [s * 0.42, 0.42, z + d], [s * 0.86, 0.38, z], 0.022); rod(K, 'Mechanical', [s * 0.44, 0.62, z + d * 0.7], [s * 0.86, 0.54, z], 0.018); } rod(K, 'Hardware', [s * 0.2, 0.47, z], [s * 0.9, 0.46, z], 0.024); } coil(K, s * 0.62, 0.5, 0.92, F - 0.1); coil(K, s * 0.64, 0.5, 1.0, R + 0.02, 0.06); }
  // 뒤에 얹힌 엔진
  K.box('Mechanical', 0.6, 0.36, 0.62, 0, 0.72, -1.32, 0.05); for (let i = 0; i < 7; i++) K.box('Hardware', 0.66, 0.012, 0.5, 0, 0.6 + i * 0.045, -1.32, 0.004); for (const s of [-1, 1]) K.box('Spring', 0.13, 0.1, 0.46, s * 0.2, 0.96, -1.32, 0.03, 0, 0, s * 0.5); K.cyl('Trim', 0.15, 0.15, 0.14, 0, 1.12, -1.3); K.cyl('Hardware', 0.16, 0.16, 0.025, 0, 1.2, -1.3); K.cyl('Mechanical', 0.13, 0.13, 0.05, 0, 0.7, -1.66, Math.PI / 2);
  K.pipes('Hardware', [[0.3, 0.66, -1.3], [0.4, 0.6, -1.6], [0.45, 0.58, -1.95]], 0.034); K.pipes('Mechanical', [[0.45, 0.58, -1.7], [0.45, 0.58, -2.0]], 0.056); K.box('Mechanical', 1.0, 0.03, 0.3, 0, 0.43, -1.62, 0.01, -0.35);
  // 등
  for (const x of [-0.42, -0.14, 0.14, 0.42]) podLamp(K, x, 1.79, -0.06, 0.08); for (const s of [-1, 1]) { podLamp(K, s * 0.26, 0.8, 1.93, 0.1); K.cyl('Trim', 0.065, 0.065, 0.05, s * 0.46, 1.0, -1.84, Math.PI / 2); K.cyl('Brakelight', 0.055, 0.055, 0.03, s * 0.46, 1.0, -1.875, Math.PI / 2); K.cyl('Signallight', 0.035, 0.035, 0.03, s * 0.33, 1.0, -1.865, Math.PI / 2); }
  K.tube('Trim', [[-0.4, 0.5, 2.06], [-0.36, 0.84, 2.1], [0.36, 0.84, 2.1], [0.4, 0.5, 2.06]], 0.03); plate(K, 0.36, 0.1, 0, 0.78, -1.9);
  // 실내: 통좌석, 벨트, 핸들, 소화기
  for (const x of [-0.36, 0.36]) { seat(K, x, 0.56, -0.18); for (const d of [-0.1, 0.1]) K.box('Spring', 0.045, 0.62, 0.012, x + d, 0.92, -0.37, 0.004, -0.2); } K.box('Interior 1', 1.1, 0.16, 0.14, 0, 0.98, 0.7, 0.04); K.put('Interior 1', new THREE.TorusGeometry(0.155, 0.02, 8, 24), 0.36, 1.04, 0.42, 0.5); rod(K, 'Mechanical', [0.36, 1.04, 0.42], [0.36, 0.92, 0.72], 0.018); K.cyl('Spring', 0.055, 0.055, 0.34, 0, 0.58, -0.5);
  rod(K, 'Trim', [-0.62, 1.66, -0.8], [-0.66, 2.5, -1.02], 0.007); K.box('Spring', 0.012, 0.16, 0.26, -0.66, 2.42, -1.14, 0.004);
  return K.build();
}

/** 실사 모델에 더하는 부품 */
function sedanExtras() {
  const K = kit(); plate(K, 0.46, 0.11, 0, 0.5, -1.935); K.pair('Hardware', 0.14, 0.05, 0.08, 0.56, 0.24, -1.88, 0.02); K.put('Trim', new THREE.ConeGeometry(0.035, 0.1, 4).scale(0.4, 1, 1.5), 0, 1.41, -0.62); return K.build();
}
function rallyExtras() {
  const K = kit(), F = 1.486, R = -1.314;
  // 넓은 펜더
  for (const z of [F, R]) for (const s of [-1, 1]) { const g = new THREE.Shape(); g.absarc(0, 0, 0.52, 0.2, Math.PI - 0.2, false); g.absarc(0, 0, 0.45, Math.PI - 0.2, 0.2, true); K.put('Paint 1', new THREE.ExtrudeGeometry(g, { depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 20 }).translate(0, 0, -0.05).rotateY(-Math.PI / 2), s * 1.1, 0.38, z); }
  // 큰 뒷날개
  K.box('Paint 1', 1.5, 0.04, 0.34, 0, 1.56, -1.56, 0.018, 0.14); K.box('Paint 2', 1.46, 0.02, 0.05, 0, 1.6, -1.72, 0.008); K.pair('Paint 2', 0.025, 0.2, 0.4, 0.76, 1.53, -1.56, 0.01); K.pair('Trim', 0.035, 0.3, 0.16, 0.4, 1.42, -1.48, 0.01, 0.35);
  // 지붕 흡기구, 앞 공기 구멍, 보조등 상자
  K.box('Paint 2', 0.4, 0.09, 0.42, 0, 1.45, 0.02, 0.035, 0.08); K.box('Trim', 0.32, 0.05, 0.03, 0, 1.46, 0.225, 0.01); K.pair('Trim', 0.24, 0.02, 0.26, 0.38, 0.985, 1.36, 0.008, 0.17); for (let i = 0; i < 4; i++) K.pair('Mechanical', 0.2, 0.01, 0.025, 0.38, 1.0, 1.27 + i * 0.058, 0.003, 0.17);
  K.box('Trim', 1.16, 0.2, 0.1, 0, 0.84, 2.1, 0.05, -0.2); for (const x of [-0.42, -0.14, 0.14, 0.42]) podLamp(K, x, 0.85, 2.17, 0.1);
  // 앞날, 옆치마, 흙받이, 뒤 공기 정류판, 배기구, 견인 고리, 안테나
  K.box('Trim', 1.76, 0.03, 0.3, 0, 0.15, 2.05, 0.01); K.pair('Trim', 0.1, 0.05, 1.7, 1.08, 0.17, 0.08, 0.015); K.pair('Rubber', 0.24, 0.27, 0.014, 0.97, 0.26, -1.8, 0.005, 0.12); K.pair('Rubber', 0.24, 0.24, 0.018, 0.98, 0.24, 0.94, 0.006, 0.12); K.box('Trim', 1.3, 0.03, 0.34, 0, 0.2, -1.72, 0.01, -0.25); for (const x of [-0.4, -0.13, 0.13, 0.4]) K.box('Trim', 0.016, 0.15, 0.34, x, 0.2, -1.74, 0.005, -0.25); K.cyl('Hardware', 0.055, 0.055, 0.2, -0.56, 0.32, -1.85, Math.PI / 2);
  K.put('Spring', new THREE.TorusGeometry(0.05, 0.014, 8, 16), 0.5, 0.42, 2.27, 0, Math.PI / 2); rod(K, 'Trim', [0.3, 1.42, -0.7], [0.3, 1.78, -0.9], 0.006); plate(K, 0.42, 0.11, 0, 0.56, -1.9);
  return K.build();
}

/** 바퀴: 크기, 폭, 휠 색. 험로용은 바닥 무늬를 굵은 덩어리로 세운다 */
export const WHEEL = {
  sedan: { r: 1, w: 1, rim: '#9aa1a8' }, rally: { r: 1.05, w: 1.05, rim: '#d9b45a' }, jeep: { r: 1.2, w: 1.12, rim: '#2a2c2e', lugs: 20 }, buggy: { r: 1.18, w: 1.22, rim: '#c9ced2', lugs: 16 },
};
export function lugs(type, lite) {
  const W = WHEEL[type]; if (!W?.lugs || lite) return null; const list = [], n = W.lugs, hw = 0.13;
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const a = (i + (s > 0 ? 0.5 : 0)) / n * Math.PI * 2; for (const [w, x, d] of [[0.085, 0.075, 0.05], [0.05, hw, 0.062]]) list.push(new THREE.BoxGeometry(w, 0.03, d).rotateY(s * 0.3).translate(s * x, 0.386, 0).rotateX(a).toNonIndexed()); }
  const g = mergeGeometries(list), m = new THREE.Mesh(g, Object.assign(new THREE.MeshStandardMaterial(), { name: 'Tiretread' })); return m;
}
export const CODED = new Set(['jeep', 'buggy']);
/** 코드로 만든 부분. 지프와 버기는 차체 전체, 나머지는 덧붙이는 부품 */
export const parts = type => ({ jeep, buggy, rally: rallyExtras, sedan: sedanExtras })[type]();
