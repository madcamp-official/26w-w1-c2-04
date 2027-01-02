// 사람이 만든 것들의 겉면. 모서리를 깎은 부품과, 녹·때·서리·이끼가 자리에 맞게 앉는 재질.
// 반듯한 상자에 단색을 칠하면 장난감처럼 보인다. 모서리에 빛이 걸리고 물이 흐른 자리에 녹이 내려오게 한다.
import * as THREE from 'three';
import { Geo } from './kit.js';

const memo = new Map();
/** 모서리를 깎은 상자. 면마다 정점을 따로 두어 깎인 면이 부드럽게 이어진다 */
function chamfer(w, h, d, b) {
  const k = `${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)},${b.toFixed(3)}`; if (memo.has(k)) return memo.get(k);
  const H = [w / 2, h / 2, d / 2], P = [], tri = (...v) => { const [a, q, c] = v, n = [0, 1, 2].map(i => { const j = (i + 1) % 3, l = (i + 2) % 3; return (q[j] - a[j]) * (c[l] - a[l]) - (q[l] - a[l]) * (c[j] - a[j]); }), o = n[0] * (a[0] + q[0] + c[0]) + n[1] * (a[1] + q[1] + c[1]) + n[2] * (a[2] + q[2] + c[2]); for (const p of o > 0 ? [a, q, c] : [a, c, q]) P.push(...p); }, quad = (a, q, c, e) => { tri(a, q, c); tri(a, c, e); };
  const at = (ax, s, u, v) => { const p = [0, 0, 0], j = (ax + 1) % 3, l = (ax + 2) % 3; p[ax] = s * H[ax]; p[j] = u * (H[j] - b); p[l] = v * (H[l] - b); return p; }; // 면 ax의 안쪽 네 귀
  for (let ax = 0; ax < 3; ax++) { const j = (ax + 1) % 3, l = (ax + 2) % 3; for (const s of [-1, 1]) { quad(at(ax, s, -1, -1), at(ax, s, 1, -1), at(ax, s, 1, 1), at(ax, s, -1, 1)); for (const q of [-1, 1]) quad(at(ax, s, q, -1), at(ax, s, q, 1), at(j, q, 1, s), at(j, q, -1, s)); } void l; }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(at(0, x, y, z), at(1, y, z, x), at(2, z, x, y));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); memo.set(k, g); return g;
}
/** Geo와 같지만 상자의 모서리를 깎는다. 나사, 사슬, 관처럼 자주 쓰는 부품이 더 있다 */
export class Fine extends Geo {
  box(w, h, d, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, bevel) { const m = Math.min(w, h, d), b = bevel ?? Math.min(0.045, m * 0.22); return m < 0.05 ? super.box(w, h, d, color, x, y, z, rx, ry, rz) : this.add(chamfer(w, h, d, b), color, [x, y, z], [rx, ry, rz]); }
  /** 육각 볼트 머리와 와셔. 기본은 -z를 본다 */
  bolt(x, y, z, r = 0.05, color = '#8d959a', rot = [1.5708, 0, 0]) { return this.cyl(r * 1.5, r * 1.5, r * 0.5, color, x, y, z, rot, 12).cyl(r, r, r * 1.5, color, x, y, z - (rot[0] ? r * 0.5 : 0), rot, 6); }
  /** 점들을 잇는 둥근 관 */
  pipe(pts, r, color, seg = 10) { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'centripetal'); return this.add(new THREE.TubeGeometry(c, Math.max(4, pts.length * 6), r, seg), color); }
  /** 아래로 늘어진 사슬 */
  chain(x, y0, y1, z, r = 0.07, color = '#6d757b') { const q = memo.get(`link${r}`) ?? memo.set(`link${r}`, new THREE.TorusGeometry(r, r * 0.28, 6, 10).scale(0.72, 1.25, 1)).get(`link${r}`); for (let y = y0, i = 0; y > y1; y -= r * 1.95, i++) this.add(q, color, [x, y, z], [0, i % 2 ? 1.5708 : 0, 0]); return this; }
  /** H형강 기둥 */
  beam(x, y0, y1, z, w, d, color) { const h = y1 - y0, y = (y0 + y1) / 2, t = Math.max(0.035, w * 0.12); return this.box(w, h, t, color, x, y, z - d / 2 + t / 2).box(w, h, t, color, x, y, z + d / 2 - t / 2).box(t, h, d - t * 2, color, x, y, z); }
}

/** 겉면의 종류. wear: 벗겨지고 녹스는 정도, metal/rough: 바탕, grime: 아래쪽에 앉은 때, streak: 흘러내린 자국, grain: 미세한 요철 */
const KIND = {
  paint: { metal: 0.12, rough: 0.46, wear: 0.34, grime: 0.5, streak: 0.4, grain: 0.5 }, // 칠한 철판
  steel: { metal: 0.85, rough: 0.34, wear: 0.24, grime: 0.35, streak: 0.35, grain: 0.35 }, // 드러난 철
  iron: { metal: 0.7, rough: 0.55, wear: 0.62, grime: 0.45, streak: 0.6, grain: 1.2 }, // 두드려 만든 무쇠
  chrome: { metal: 1, rough: 0.14, wear: 0, grime: 0.12, streak: 0.1, grain: 0.05 },
};
/** 맵의 날씨가 남긴 것: 녹의 빛깔, 위쪽 면에 쌓이는 것(눈, 흙먼지, 이끼)과 그 양 */
const PLACE = {
  kaist: { wear: 0.35, rust: '#7a4a2b', top: '#8d8a80', cover: 0.12 }, wasteland: { wear: 1.25, rust: '#8a4420', top: '#b97f55', cover: 0.55 },
  frozen: { wear: 0.6, rust: '#6d4a35', top: '#eef5fb', cover: 1 }, jungle: { wear: 0.95, rust: '#6f4422', top: '#5f7a34', cover: 0.6 },
};
/** 색은 정점색을 쓴다. 같은 종류는 한 벌만 만든다 */
export function finish(mats, kind = 'paint', over = {}) {
  const key = kind + JSON.stringify(over), box = (mats.finishes ??= new Map()); if (box.has(key)) return box.get(key);
  const K = { ...KIND[kind], ...over }, W = PLACE[mats.id] ?? PLACE.kaist, m = mats.keep(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: K.metal, roughness: K.rough, envMapIntensity: 1.1 })), low = !mats.Q.normals;
  const u = { tNoise: { value: mats.noise }, uK: { value: new THREE.Vector4(Math.min(0.95, K.wear * W.wear), K.grime, K.streak, W.cover * (K.cover ?? 1)) }, uRust: { value: new THREE.Color(W.rust) }, uTop: { value: new THREE.Color(W.top) } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 fP, fN, fUp;').replace('#include <begin_vertex>', `#include <begin_vertex>
      fP = position; fN = normal; vec3 fq = normal;
      #ifdef USE_INSTANCING
        fq = mat3(instanceMatrix) * fq; fP += instanceMatrix[3].xyz;
      #endif
      fUp = mat3(modelMatrix) * fq;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 fP, fN, fUp; uniform sampler2D tNoise; uniform vec4 uK; uniform vec3 uRust, uTop; float gRust, gTop, gBump;
      vec3 tri3(vec3 p, vec3 w) { return texture2D(tNoise, p.zy).rgb * w.x + texture2D(tNoise, p.xz).rgb * w.y + texture2D(tNoise, p.xy).rgb * w.z; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 fw = abs(normalize(fN)); fw = pow(fw, vec3(4.0)); fw /= fw.x + fw.y + fw.z;
      vec3 a = tri3(fP * 0.11, fw), b = tri3(fP * 0.43, fw), c = tri3(fP * 1.9, fw); float drip = texture2D(tNoise, vec2((fP.x + fP.z) * 0.62, fP.y * 0.035)).g;
      // 녹: 큰 얼룩 안에서 잔 얼룩으로 번지고, 아래로 흘러내린다
      float rustK = a.r * 0.34 + b.g * 0.4 + c.r * 0.26 + (drip - 0.5) * uK.z * 0.55; gRust = smoothstep(0.86 - uK.x * 0.46, 0.94 - uK.x * 0.38, rustK);
      float halo = smoothstep(0.76 - uK.x * 0.46, 0.94 - uK.x * 0.38, rustK);
      diffuseColor.rgb *= 0.84 + b.r * 0.32; diffuseColor.rgb *= 1.0 - smoothstep(0.52, 0.74, drip) * uK.z * 0.4;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * mix(uRust, vec3(1.0), 0.35), halo * 0.7);
      diffuseColor.rgb = mix(diffuseColor.rgb, uRust * (0.45 + c.g * 1.05) * mix(vec3(1.0), vec3(1.3, 0.8, 0.55), b.b), gRust);
      // 바닥에서 튄 흙과 구석의 때
      float low_ = (1.0 - smoothstep(0.0, 1.5, fP.y + (b.g - 0.5) * 1.4)) * uK.y; diffuseColor.rgb = mix(diffuseColor.rgb, uTop * 0.3, low_ * 0.5 * step(0.0, 1.5 - fP.y)); diffuseColor.rgb *= 1.0 - smoothstep(0.55, 0.8, c.b) * uK.y * 0.28;
      gTop = smoothstep(0.62, 0.86, normalize(fUp).y + (b.r - 0.5) * 0.7 + (c.g - 0.5) * 0.35) * uK.w; diffuseColor.rgb = mix(diffuseColor.rgb, uTop * (0.78 + c.r * 0.4), gTop); gBump = c.r * 0.35 + b.g * 0.3 + gRust * (c.g * 1.1 - 0.35) + gTop * 0.8;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(clamp(roughnessFactor + (b.g - 0.5) * 0.35, 0.05, 1.0), 0.95, max(gRust, gTop));')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - max(gRust * 0.85, gTop);')
      .replace('#include <normal_fragment_maps>', low ? '' : `{ vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition); float hx = dFdx(gBump), hy = dFdy(gBump); vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1); vec3 gr = sign(det) * (hx * r1 + hy * r2); normal = normalize(abs(det) * normal - gr * ${(0.006 * (1 + K.grain)).toFixed(4)} * smoothstep(60.0, 12.0, length(vViewPosition))); }`);
  }; m.customProgramCacheKey = () => `finish${low ? 0 : K.grain}`; box.set(key, m); return m;
}
/** 경고 줄무늬. 면을 따라 비스듬히 칠한다 */
export function hazard(g, w, h, x, y, z, [a, b] = ['#e0a81e', '#1b1a18'], n = Math.max(2, Math.round(w / (h * 0.9)))) {
  const e = w / n, k = h * 0.5; for (let i = 0; i < n * 2; i++) { const x0 = x - w / 2 + i * e / 2, q = v => Math.max(x - w / 2, Math.min(x + w / 2, v)), A = [q(x0), y - h / 2, z], B = [q(x0 + e / 2), y - h / 2, z], C = [q(x0 + e / 2 + k), y + h / 2, z], D = [q(x0 + k), y + h / 2, z]; g.quad(A, D, C, B, i % 2 ? a : b); } return g;
}
