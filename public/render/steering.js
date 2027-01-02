// 핸들. 운전석(3D)과 화면 아래 조작용 그림(img/ctl/wheel-*.webp)이 모두 이 모델에서 나온다.
// 가죽 결, 바느질, 손때는 캔버스로 그려 내려받는 파일이 없다. 핸들 면은 xy, 운전자 쪽이 +z, 위가 +y.
import * as THREE from 'three';
import { mergeGeometries } from '/vendor/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from '/vendor/jsm/geometries/RoundedBoxGeometry.js';

const ROOT = new URL('..', import.meta.url).pathname, TAU = Math.PI * 2;
/** r 반지름, t 굵기, flat 아래쪽을 평평하게 깎는 높이 비율, spokes 각도(도, 12시가 90) */
const STYLE = {
  sedan: { r: 0.178, t: 0.0165, flat: 0.86, leather: '#202226', stitch: '#aeb4ba', metal: '#b9bfc5', spokes: [0, 180, 270], pad: 'soft', perf: true },
  rally: { r: 0.172, t: 0.0165, flat: 0.72, leather: '#1b1b1d', stitch: '#e0352b', metal: '#8f969d', spokes: [8, 172, 270], pad: 'cap', mark: '#f2c230', holes: true, suede: true, keys: ['#d8342a', '#2f7de0', '#3bb06a', '#e9b62c'] },
  jeep: { r: 0.188, t: 0.0185, flat: 1, leather: '#4a3222', stitch: '#d9bf8f', metal: '#3c4044', spokes: [8, 172, 232, 308], pad: 'soft' },
  buggy: { r: 0.165, t: 0.0175, flat: 1, leather: '#1d1b1a', stitch: '#ff7a33', metal: '#d3d8dc', spokes: [30, 150, 270], pad: 'bolt', mark: '#ff6a24', holes: true, suede: true },
};
const rand = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
/** 가죽 결: 불규칙한 칸 사이의 골. 256x256 타일이고 이어진다 */
function grain(cells, seed) {
  const R = rand(seed), N = 256, P = Array.from({ length: cells * cells }, () => [R(), R()]), h = new Float32Array(N * N), c = N / cells;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const gx = Math.floor(x / c), gy = Math.floor(y / c); let a = 9, b = 9; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = P[((gy + j + cells) % cells) * cells + (gx + i + cells) % cells], d = Math.hypot(gx + i + q[0] - x / c, gy + j + q[1] - y / c); if (d < a) { b = a; a = d; } else if (d < b) b = d; } h[y * N + x] = Math.min(1, (b - a) * 2.6); }
  const k = document.createElement('canvas'); k.width = k.height = N; const g = k.getContext('2d'), I = g.createImageData(N, N); for (let i = 0; i < N * N; i++) { const v = 90 + h[i] * 130 + (R() - 0.5) * 14; I.data.set([v, v, v, 255], i * 4); } g.putImageData(I, 0, 0); return k;
}
/** 테 한 바퀴를 편 그림: 가로가 둘레(0=3시, 반시계), 세로가 굵기 둘레 */
function rimMaps(S, own) {
  const W = 2048, H = 256, make = () => { const k = document.createElement('canvas'); k.width = W; k.height = H; return [k, k.getContext('2d')]; }, [bk, b] = make(), [ck, c] = make(), [rk, r] = make(), tile = grain(S.suede ? 40 : 15, 7), at = deg => deg / 360 * W;
  b.fillStyle = b.createPattern(tile, 'repeat'); b.fillRect(0, 0, W, H); if (S.suede) { b.globalAlpha = 0.55; b.fillStyle = '#9a9a9a'; b.fillRect(0, 0, W, H); b.globalAlpha = 1; }
  c.fillStyle = S.leather; c.fillRect(0, 0, W, H); r.fillStyle = S.suede ? '#f0f0f0' : '#a8a8a8'; r.fillRect(0, 0, W, H); r.globalAlpha = 0.28; r.drawImage(bk, 0, 0); r.globalAlpha = 1;
  const seam = x => { b.fillStyle = '#1a1a1a'; b.fillRect(x - 2, 0, 4, H); c.fillStyle = '#0a0a0a'; c.fillRect(x - 2, 0, 4, H); };
  // 양손이 잡는 자리의 작은 구멍 무늬
  if (S.perf) for (const d of [4, 142]) for (let x = at(d); x < at(d + 34); x += 11) for (let y = 4; y < H; y += 13) { const o = (Math.round(x / 11) % 2) * 6.5; for (const [g, f] of [[b, '#000'], [c, '#060606']]) { g.fillStyle = f; g.beginPath(); g.ellipse(x, y + o, 1.7, 2.4, 0, 0, TAU); g.fill(); } }
  for (const d of [3, 39, 141, 177, 216, 324]) seam(at(d)); if (S.mark) { c.fillStyle = S.mark; c.fillRect(at(87.2), 0, at(5.6), H); }
  // 손때: 10시와 2시가 닳아 밝고 매끈하다
  const R = rand(91); for (let i = 0; i < 260; i++) { const d = (i % 2 ? 38 : 142) + (R() + R() + R() - 1.5) * 26, x = at((d + 360) % 360), y = R() * H, s = 12 + R() * 46; for (const [g, col, k] of [[c, '150,138,122', 0.012], [r, '40,40,40', 0.055], [b, '150,150,150', 0.05]]) { if (!k) continue; const q = g.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, `rgba(${col},${k})`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.fillRect(x - s, y - s, s * 2, s * 2); } }
  const T = (k, srgb) => { const t = new THREE.CanvasTexture(k); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; own.push(t); return t; }; return { map: T(ck, true), bumpMap: T(bk), roughnessMap: T(rk) };
}
/** 솔질한 금속의 가는 결 */
function brushed(own) { const k = document.createElement('canvas'); k.width = k.height = 256; const g = k.getContext('2d'), R = rand(5); g.fillStyle = '#8c8c8c'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 900; i++) { const v = 90 + R() * 130 | 0; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.fillRect(R() * 256 - 60, R() * 256, 40 + R() * 180, 1); } const t = new THREE.CanvasTexture(k); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(9, 9); own.push(t); return t; }

/** @returns {{ g: THREE.Group, r: number, ready: Promise }} */
export function createSteering(type, { shadow = true } = {}) {
  const S = STYLE[type] ?? STYLE.sedan, g = new THREE.Group(), own = [], add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = shadow; g.add(m); return m; };
  const maps = rimMaps(S, own), lines = brushed(own), leather = new THREE.MeshStandardMaterial({ ...maps, bumpScale: S.suede ? 0.7 : 1.6, roughness: 1, metalness: 0 }), metal = new THREE.MeshStandardMaterial({ color: S.metal, metalness: 0.95, roughness: 0.62, roughnessMap: lines, bumpMap: lines, bumpScale: 0.15 }), dark = new THREE.MeshStandardMaterial({ color: '#141517', roughness: 0.5, metalness: 0.1 }), thread = new THREE.MeshStandardMaterial({ color: S.stitch, roughness: 0.75 });
  // 테: 아래가 평평한 원. 엄지가 걸리는 10시와 2시가 살짝 굵다
  const lim = -S.r * S.flat, k = 0.02, edge = q => { const x = Math.cos(q) * S.r; let y = Math.sin(q) * S.r; if (S.flat < 1) { const d = y - lim, s = Math.sqrt(d * d + k * k * 0.25); y = lim + (d + s) / 2; } return new THREE.Vector3(x, y, 0); };
  const thick = q => S.t * (1 + 0.16 * (Math.exp(-(((q / TAU * 360 - 38) / 13) ** 2)) + Math.exp(-(((q / TAU * 360 - 142) / 13) ** 2)))), N = 200, M = 20, pos = [], nor = [], uv = [], idx = [];
  const frame = q => { const p = edge(q), t = edge(q + 0.01).sub(edge(q - 0.01)).normalize(); return { p, out: new THREE.Vector3(t.y, -t.x, 0), t }; };
  for (let i = 0; i <= N; i++) { const q = i / N * TAU, { p, out } = frame(q), t = thick(q); for (let j = 0; j <= M; j++) { const a = j / M * TAU, x = Math.cos(a), z = Math.sin(a); pos.push(p.x + out.x * x * t, p.y + out.y * x * t, z * t * 1.12); nor.push(out.x * x, out.y * x, z); uv.push(i / N, j / M); } }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const rim = new THREE.BufferGeometry(); rim.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rim.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); rim.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); rim.setIndex(idx); add(rim, leather);
  // 바느질: 안쪽 면을 따라 어긋나게 두 줄
  const knots = []; for (let i = 0; i < 150; i++) { const q = i / 150 * TAU, { p, out } = frame(q), a = Math.PI - 0.72, t = thick(q) * 1.015; for (const s of [-1, 1]) { const c = new THREE.CapsuleGeometry(0.00052, 0.0036, 2, 5); c.rotateZ(Math.atan2(out.y, out.x) + s * 0.62); const e = a + s * 0.09; knots.push(c.translate(p.x + out.x * Math.cos(e) * t, p.y + out.y * Math.cos(e) * t, Math.sin(e) * t * 1.12)); } } add(mergeGeometries(knots), thread);
  // 금속 살: 가운데로 갈수록 뒤로 들어간다
  for (const deg of S.spokes) {
    const q = deg / 360 * TAU, L = edge(q).length() - S.t * 0.55, w0 = S.holes ? 0.021 : 0.024, w1 = S.holes ? 0.013 : 0.011, s = new THREE.Shape(); s.moveTo(0.03, -w0); s.lineTo(0.06, -w0); s.quadraticCurveTo(L * 0.7, -w1, L, -w1); s.lineTo(L, w1); s.quadraticCurveTo(L * 0.7, w1, 0.06, w0); s.lineTo(0.03, w0);
    if (S.holes) for (const [x, r] of [[0.074, 0.0095], [0.1, 0.0075], [0.122, 0.0058]]) if (x < L - 0.02) { const h = new THREE.Path(); h.absarc(x, 0, r, 0, TAU, true); s.holes.push(h); } else if (S.pad === 'soft') void 0;
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.003, bevelEnabled: true, bevelSize: 0.0016, bevelThickness: 0.0016, bevelSegments: 2, curveSegments: 14 }), P = geo.attributes.position; for (let i = 0; i < P.count; i++) { const u = (P.getX(i) - 0.03) / (L - 0.03); P.setZ(i, P.getZ(i) - 0.016 * Math.max(0, 1 - u) ** 1.5 - 0.002); } geo.computeVertexNormals(); add(geo.rotateZ(q), metal);
  }
  // 버튼: 좌우 살 위의 작은 조작부
  const btn = (x, y, w, h, mat, z = 0.001) => add(new RoundedBoxGeometry(w, h, 0.006, 3, Math.min(w, h) * 0.32).translate(x, y, z), mat), glow = new THREE.MeshStandardMaterial({ color: '#dfe6ea', emissive: '#cfe2ee', emissiveIntensity: 0.35, roughness: 0.5 });
  if (S.pad === 'soft') for (const s of [-1, 1]) { const c = s * S.r * 0.6, y = type === 'jeep' ? 0.014 : 0; btn(c, y, 0.036, 0.034, dark, -0.004); btn(c, y + 0.0095, 0.026, 0.01, metal, 0); btn(c, y - 0.0085, 0.026, 0.01, metal, 0); btn(c, y + 0.0095, 0.006, 0.0016, glow, 0.0016); btn(c - 0.006, y - 0.0085, 0.0045, 0.0014, glow, 0.0016); btn(c + 0.006, y - 0.0085, 0.0045, 0.0014, glow, 0.0016); }
  if (S.keys) S.keys.forEach((c, i) => { const s = i % 2 ? 1 : -1, x = s * 0.066, y = i < 2 ? 0.032 : -0.022, ring = new THREE.CylinderGeometry(0.0095, 0.0105, 0.008, 24).rotateX(Math.PI / 2).translate(x, y, -0.001); add(ring, dark); add(new THREE.CylinderGeometry(0.0066, 0.0072, 0.006, 24).rotateX(Math.PI / 2).translate(x, y, 0.005), new THREE.MeshStandardMaterial({ color: c, roughness: 0.3 })); add(new RoundedBoxGeometry(0.03, 0.02, 0.004, 2, 0.002).rotateZ(-s * (i < 2 ? 0.55 : -0.3)).translate(s * 0.05, y * 0.7, -0.006), dark); });
  // 가운데
  const R = S.pad === 'soft' ? 0.05 : 0.041;
  if (S.pad === 'soft') { const s = new THREE.Shape(), w = 0.056, h = 0.046, c = 0.02; s.moveTo(-w + c, h); s.lineTo(w - c, h); s.quadraticCurveTo(w + 0.004, h, w, h - c); s.lineTo(w * 0.72, -h + c); s.quadraticCurveTo(w * 0.62, -h, w * 0.4, -h); s.lineTo(-w * 0.4, -h); s.quadraticCurveTo(-w * 0.62, -h, -w * 0.72, -h + c); s.lineTo(-w, h - c); s.quadraticCurveTo(-w - 0.004, h, -w + c, h); const pad = new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.009, bevelSegments: 6, curveSegments: 10 }).translate(0, 0, -0.011), U = pad.attributes.uv, P = pad.attributes.position; for (let i = 0; i < U.count; i++) U.setXY(i, P.getX(i) * 9, P.getY(i) * 9); const t = new THREE.CanvasTexture(grain(20, 3)); t.wrapS = t.wrapT = THREE.RepeatWrapping; own.push(t); add(pad, new THREE.MeshStandardMaterial({ color: S.leather, bumpMap: t, bumpScale: 1, roughness: 0.66 })); }
  else { add(new THREE.CylinderGeometry(R, R * 1.05, 0.014, 48).rotateX(Math.PI / 2).translate(0, 0, -0.008), S.pad === 'bolt' ? metal : dark); for (let i = 0; i < 6; i++) { const q = (i + 0.5) / 6 * TAU, x = Math.cos(q) * R * 0.84, y = Math.sin(q) * R * 0.84; add(new THREE.CylinderGeometry(0.0034, 0.0034, 0.004, 6).rotateX(Math.PI / 2).translate(x, y, 0.001), metal); } }
  add(new THREE.CylinderGeometry(0.03, 0.036, 0.05, 32).rotateX(Math.PI / 2).translate(0, 0, -0.038), dark);
  const e = S.pad === 'soft' ? 0.0245 : 0.0275, z = S.pad === 'soft' ? 0.0045 : 0.0005; add(new THREE.TorusGeometry(e, 0.0018, 10, 48).translate(0, 0, z + 0.0008), metal);
  // 게임 로고. 그림을 받기 전에는 검은 원이다
  const face = document.createElement('canvas'); face.width = face.height = 256; const x = face.getContext('2d'); x.fillStyle = '#0c0e11'; x.fillRect(0, 0, 256, 256); const logo = new THREE.CanvasTexture(face); logo.colorSpace = THREE.SRGBColorSpace; logo.anisotropy = 8; own.push(logo);
  add(new THREE.CircleGeometry(e, 48).translate(0, 0, z + 0.001), new THREE.MeshStandardMaterial({ map: logo, roughness: 0.18, metalness: 0.2 }));
  const ready = new Promise(ok => { const im = new Image(); im.onload = () => { x.drawImage(im, 26, 26, 204, 204); logo.needsUpdate = true; ok(); }; im.onerror = ok; im.src = `${ROOT}img/mark.svg`; });
  return { g, r: S.r, ready, dispose: () => own.forEach(t => t.dispose()) };
}
