// 공통 재질: PBR 텍스처, 지형 섞기 셰이더, 노면 셰이더, 하늘과 환경광.
// 맵 하나에 필요한 파일만 그 맵을 열 때 받는다. 장면을 지우면 함께 해제한다.
import * as THREE from 'three';
import { HDRLoader } from '/vendor/jsm/loaders/HDRLoader.js';
import { GLTFLoader } from '/vendor/jsm/loaders/GLTFLoader.js';

// 이 파일이 /v-<버전>/ 아래에서 왔으면 이미지와 모델도 같은 버전으로 받는다
const ROOT = new URL('..', import.meta.url).pathname;

/** 그래픽 단계. 물리와 통신에는 영향을 주지 않는다 */
export const QUALITY = {
  low: { ratio: 1, aa: false, shadow: 0, aniso: 2, density: 0.45, near: 0, grass: 0, particles: 0.4, clearcoat: false, normals: false, cell: 15 },
  medium: { ratio: 1, aa: true, shadow: 1024, aniso: 4, density: 0.8, near: 75, grass: 0.5, particles: 0.75, clearcoat: false, normals: true, cell: 11 },
  high: { ratio: 1.5, aa: true, shadow: 2048, aniso: 8, density: 1, near: 125, grass: 1, particles: 1, clearcoat: true, normals: true, cell: 9 },
};

/** 여러 조각으로 된 모델. 조각마다 가운데를 맞추지 않고 서로의 자리를 지킨다 */
const WHOLE = new Set(['goose', 'goat', 'penguin', 'emperor', 'polarbear', 'komodo', 'lizard', 'macaque', 'buck', 'camel', 'vulture', 'parrot', 'seal', 'jaguar', 'bicycle', 'scooter', 'robot', 'snowman', 'busstop', 'totem']);
const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };

export function softParticle() {
  const [c, x] = canvas(64), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.3, '#ffffff90'); g.addColorStop(1, '#ffffff00');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** 이음매 없이 반복되는 잡음. 지형의 큰 얼룩과 노면 경계에 쓴다 */
function noiseTexture(size = 128) {
  const [c, x] = canvas(size), img = x.createImageData(size, size), grids = [4, 8, 16, 32].map((n, k) => { let s = 911 + k * 77; return [n, Array.from({ length: n * n }, () => (s = (s * 16807) % 2147483647) / 2147483647)]; });
  const at = (n, g, u, v) => { const X = u * n, Y = v * n, i = Math.floor(X), j = Math.floor(Y), a = X - i, b = Y - j, f = t => t * t * (3 - 2 * t), q = (p, r) => g[((j + r) % n) * n + (i + p) % n]; return (q(0, 0) * (1 - f(a)) + q(1, 0) * f(a)) * (1 - f(b)) + (q(0, 1) * (1 - f(a)) + q(1, 1) * f(a)) * f(b); };
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const o = (j * size + i) * 4, V = grids.map(([n, g]) => at(n, g, i / size, j / size)), v = V[0] * 0.4 + V[1] * 0.3 + V[2] * 0.2 + V[3] * 0.1;
    img.data[o] = v * 255; img.data[o + 1] = V[2] * 255; img.data[o + 2] = V[3] * 255; img.data[o + 3] = 255;
  }
  x.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function createMaterials(mapId, quality, renderer) {
  const Q = QUALITY[quality], images = new THREE.TextureLoader(), textures = new Map(), materials = new Set(), pending = [], models = new Map(); let dead = false;
  const aniso = Math.min(Q.aniso, renderer.capabilities.getMaxAnisotropy());
  const keep = m => { materials.add(m); return m; };
  /** 같은 파일은 한 번만 받는다. 받기 전에는 회색 1픽셀이 대신한다 */
  const tex = (path, { srgb = false, repeat } = {}) => {
    const key = `${path}|${repeat ?? ''}`;
    if (textures.has(key)) return textures.get(key);
    let done; const ready = new Promise(r => { done = r; });
    const t = images.load(ROOT + (path.startsWith('/') ? path.slice(1) : `assets/${path}`), () => { if (dead) t.dispose(); done(); }, undefined, () => { console.warn('텍스처를 못 받음', path); done(); });
    pending.push(ready); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.repeat.set(...[repeat].flat(), ...([repeat].flat().length < 2 ? [[repeat].flat()[0]] : []));
    textures.set(key, t); return t;
  };
  const noise = noiseTexture(); textures.set('noise', noise);
  const cache = new Map();
  /** 상자 투영 UV(1=1m)를 쓰는 일반 재질. size는 텍스처 한 장이 덮는 미터 */
  const pbr = (name, { size = 3, color = '#ffffff', rough = 0.9, metal = 0, bump = 1, side = THREE.FrontSide, vertexColors = true } = {}) => {
    const key = [name, size, color, rough, metal, side, vertexColors].join();
    if (!cache.has(key)) cache.set(key, keep(new THREE.MeshStandardMaterial({ color, vertexColors, roughness: rough, metalness: metal, side, map: tex(`tex/${name}_d.webp`, { srgb: true, repeat: 1 / size }), normalMap: Q.normals ? tex(`tex/${name}_n.webp`, { repeat: 1 / size }) : null, normalScale: new THREE.Vector2(bump, bump) })));
    return cache.get(key);
  };
  const wpos = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vWN; ').replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);'); };

  /** 지형: 평지는 바닥 재질, 비탈은 바위 재질. 넓은 얼룩을 곱해 반복 무늬를 숨긴다. 정점색 r=밝기, g=바위, b=길섶 */
  function terrain({ ground, rock, shoulder, size = 5, rockSize = 9, tint = '#ffffff', rockTint = '#ffffff', rough = 0.95 }) {
    const m = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0, color: '#ffffff', map: tex(`tex/${ground}_d.webp`, { srgb: true }) }));
    const u = { tRock: { value: tex(`tex/${rock}_d.webp`, { srgb: true }) }, tSide: { value: tex(`tex/${shoulder}_d.webp`, { srgb: true }) }, tN: { value: Q.normals ? tex(`tex/${ground}_n.webp`) : null }, tRN: { value: Q.normals ? tex(`tex/${rock}_n.webp`) : null }, tNoise: { value: noise }, uS: { value: new THREE.Vector2(1 / size, 1 / rockSize) }, uTint: { value: new THREE.Color(tint) }, uRock: { value: new THREE.Color(rockTint) } };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u); wpos(s);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vW; varying vec3 vWN; uniform sampler2D tRock, tSide, tNoise, tN, tRN; uniform vec2 uS; uniform vec3 uTint, uRock; float gRock; vec2 rk, rdx, rdy;`)
        .replace('#include <map_fragment>', `
        vec3 wn = normalize(vWN); vec3 an = abs(wn); vec2 ruv = (an.x > an.z ? vW.zy : vW.xy) * uS.y; vec2 guv = vW.xz * uS.x;
        vec3 big = texture2D(tNoise, vW.xz / 190.0).rgb; vec3 mid = texture2D(tNoise, vW.xz / 31.0).rgb;
        vec3 g = mix(texture2D(map, guv).rgb, texture2D(map, guv * 0.37 + 0.31).rgb, 0.4) * uTint;
        g *= 0.72 + big.r * 0.42 + mid.g * 0.14;
        float gs = smoothstep(0.35, 0.65, vColor.b + (mid.g - 0.5) * 0.5);
        gRock = smoothstep(0.38, 0.62, vColor.g + (mid.r - 0.5) * 0.55);
        // 섞이는 곳에서만 바위·길섶 텍스처를 읽는다
        vec2 dx = dFdx(guv) * 1.3, dy = dFdy(guv) * 1.3; if (gs > 0.004) g = mix(g, textureGrad(tSide, guv * 1.3, dx, dy).rgb, gs);
        rk = an.y > 0.86 ? vW.xz * uS.y : ruv; rdx = dFdx(rk); rdy = dFdy(rk);
        if (gRock > 0.004) g = mix(g, textureGrad(tRock, rk, rdx, rdy).rgb * uRock * (0.8 + big.g * 0.4), gRock);
        diffuseColor.rgb = g * (0.55 + vColor.r * 0.45);`)
        .replace('#include <color_fragment>', '')
        .replace('#include <normal_fragment_maps>', Q.normals ? `
        vec3 n1 = texture2D(tN, guv).xyz * 2.0 - 1.0, n2 = gRock > 0.004 ? textureGrad(tRN, rk, rdx, rdy).xyz * 2.0 - 1.0 : vec3(0.0);
        vec3 pg = vec3(n1.x, 0.0, -n1.y) * 0.8, pr = (an.y > 0.86 ? vec3(n2.x, 0.0, -n2.y) : an.x > an.z ? vec3(0.0, n2.y, n2.x) : vec3(n2.x, n2.y, 0.0)) * 1.1;
        normal = normalize((viewMatrix * vec4(normalize(wn + mix(pg, pr, gRock)), 0.0)).xyz);` : '');
    };
    return m;
  }

  /** 셔터가 열린 동안 바닥이 흘러간 거리(월드 m). 빠르게 달리면 노면 무늬가 진행 방향으로 번진다 */
  const flow = { value: new THREE.Vector2() };
  /** 노면. uv = (중심선에서의 거리 m, 진행 거리 m), 정점색 r=밝기, a는 가장자리 섞기 */
  function road({ name, size = 4, tint = '#ffffff', rough = 0.9, bump = 0.8, soft = false, ruts = 0, rutColor = '#000000', wet = 0, metal = 0, layer = 2, along = false }) {
    const m = keep(new THREE.MeshStandardMaterial({ vertexColors: true, color: tint, roughness: rough, metalness: metal, transparent: soft, depthWrite: !soft, map: tex(`tex/${name}_d.webp`, { srgb: true }), polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer * 2 }));
    const u = { tNoise: { value: noise }, tN: { value: Q.normals ? tex(`tex/${name}_n.webp`) : null }, uS: { value: 1 / size }, uRut: { value: ruts }, uRutC: { value: new THREE.Color(rutColor) }, uWet: { value: wet }, uFlow: flow };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u); wpos(s);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 road; varying vec3 vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = road;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vW; varying vec3 vWN; varying vec3 vR; uniform sampler2D tNoise, tN; uniform float uS, uRut, uWet; uniform vec3 uRutC; uniform vec2 uFlow; float gWet;`)
        .replace('#include <map_fragment>', `
        vec2 ruv = ${along ? 'vR.xy' : 'vW.xz'} * uS; vec3 mid = texture2D(tNoise, vW.xz / 23.0).rgb; vec3 lng = texture2D(tNoise, vec2(vR.x / 5.0, vR.y / 90.0)).rgb; vec3 fine = texture2D(tNoise, vW.xz / 5.0).rgb;
        vec3 c = ${along ? 'texture2D(map, ruv).rgb' : 'mix(texture2D(map, ruv).rgb, texture2D(map, ruv * 0.41 + 0.2).rgb, 0.35)'};
        ${Q.near ? `{ vec2 gx = dFdx(ruv), gy = dFdy(ruv); if (dot(uFlow, uFlow) > 0.004) { vec2 f = ${along ? 'vec2(0.0, length(uFlow))' : 'uFlow'} * uS; vec3 b = (textureGrad(map, ruv + f * 0.5, gx, gy).rgb + textureGrad(map, ruv - f * 0.5, gx, gy).rgb + textureGrad(map, ruv + f * 0.25, gx, gy).rgb + textureGrad(map, ruv - f * 0.25, gx, gy).rgb) * 0.25; c = mix(c, b, 0.85); } }` : ''}
        c *= 0.82 + mid.r * 0.36;
        float w = abs(abs(vR.x + (lng.r - 0.5) * 1.1) - 0.95), w2 = abs(abs(vR.x + (mid.r - 0.5) * 1.6) - 2.5);
        float rut = (1.0 - smoothstep(0.12, 0.55, w)) * (0.55 + lng.g * 0.9) + (1.0 - smoothstep(0.05, 0.5, w2)) * 0.5 * lng.b;
        c = mix(c, uRutC, clamp(rut * uRut, 0.0, 0.85));
        gWet = uWet * smoothstep(0.5, 0.62, mid.g * 0.6 + lng.r * 0.4);
        diffuseColor.rgb *= c * (1.0 - gWet * 0.4);
        ${soft ? 'diffuseColor.a *= smoothstep(0.32, 0.68, vR.z + (fine.g - 0.5) * 0.55 + (mid.b - 0.5) * 0.25);' : ''}`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, gWet);')
        .replace('#include <normal_fragment_maps>', Q.normals && !along ? `
        vec3 n1 = texture2D(tN, ruv).xyz * 2.0 - 1.0;
        normal = normalize((viewMatrix * vec4(normalize(normalize(vWN) + vec3(n1.x, 0.0, -n1.y) * ${bump.toFixed(2)} * (1.0 - gWet)), 0.0)).xyz);` : '');
    };
    return m;
  }

  const gltf = new GLTFLoader();
  /** 모델의 메시들을 [지오메트리, 재질] 목록으로 돌려준다. 각 메시는 바닥 중앙이 원점이고 높이·폭은 미터 그대로 */
  const model = name => {
    if (!models.has(name)) {
      const p = gltf.loadAsync(`${ROOT}assets/models/${name}.glb`).then(g => {
        const out = []; g.scene.updateMatrixWorld(true);
        g.scene.traverse(o => {
          if (!o.isMesh) return;
          const geo = plain(o.geometry).applyMatrix4(o.matrixWorld); geo.computeBoundingBox(); const b = geo.boundingBox; if (!WHOLE.has(name)) geo.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); geo.computeBoundingBox(); geo.computeBoundingSphere();
          const m = keep(name === 'parked' ? new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.4 }) : o.material); m.metalnessMap = null; if (!m.roughnessMap && name !== 'parked') m.roughness = 0.9; if (m.map) { m.map.anisotropy = aniso; textures.set(`${name}${out.length}`, m.map); } if (!Q.normals) m.normalMap = null;
          if (m.alphaTest || m.transparent) { m.transparent = false; m.alphaTest = 0.4; m.side = THREE.DoubleSide; }
          out.push({ geo, mat: m, node: o.parent?.name ?? '' });
        });
        return out;
      }).catch(e => { console.warn('모델을 못 받음', name, e); return []; });
      models.set(name, p); pending.push(p);
    }
    return models.get(name);
  };
  return {
    id: mapId, Q, tex, pbr, terrain, road, flow, model, keep, noise, aniso, pending,
    ready: () => Promise.all(pending),
    dispose() { dead = true; for (const t of textures.values()) t.dispose(); for (const m of materials) { for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose(); } noise.dispose(); models.clear(); },
  };
}
/** 양자화된 정점을 일반 실수로 푼다 (행렬을 적용하려면 필요) */
function plain(src) {
  const g = new THREE.BufferGeometry(); if (src.index) g.setIndex(src.index.clone());
  for (const k of ['position', 'normal', 'uv', 'color']) { const a = src.attributes[k]; if (!a) continue; const f = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c); g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize)); }
  return g;
}

async function dome(scene, renderer, mapId, L, made) {
  const t = await new THREE.TextureLoader().loadAsync(`${ROOT}assets/sky/${mapId}-wide.webp`); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping;
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false, uniforms: { map: { value: t }, k: { value: L.skyPower ?? 1 }, band: { value: L.skyBand }, spin: { value: L.skyTurn ?? 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); }',
    fragmentShader: 'uniform sampler2D map; uniform float k, band, spin; varying vec3 d; void main(){ vec3 q = normalize(d); vec2 uv = vec2((atan(q.z, q.x) + spin) * 0.15915494 + 0.5, 1.0 - (0.5 - asin(clamp(q.y, -1.0, 1.0)) * 0.31830989) / band); gl_FragColor = vec4(texture2D(map, vec2(uv.x, clamp(uv.y, 0.002, 0.998))).rgb * k, 1.0);\n#include <colorspace_fragment>\n}' });
  const s = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), m); s.frustumCulled = false; s.renderOrder = -10; scene.add(s); made.push(t, m, s.geometry);
}
/** 하늘 사진(LDR)은 배경, 작은 HDR은 환경광. 받기 전에는 맵 색으로 만든 그러데이션을 쓴다 */
export function createSky(scene, renderer, mapId, L, fog) {
  const [c, x] = canvas(2, 128), g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, L.sky); g.addColorStop(0.5, L.horizon); g.addColorStop(1, fog); x.fillStyle = g; x.fillRect(0, 0, 2, 128);
  const first = new THREE.CanvasTexture(c); first.colorSpace = THREE.SRGBColorSpace; scene.background = first;
  const pmrem = new THREE.PMREMGenerator(renderer), made = [first]; let dead = false, env = null;
  const spin = L.skyTurn ?? 0;
  // 아주 큰 하늘 사진(위쪽 띠만 담은 것)은 three의 큐브 변환을 거치면 흐려지므로 구면에 바로 입힌다
  const wide = L.skyBand && renderer.capabilities.maxTextureSize >= 6144, bg = wide ? dome(scene, renderer, mapId, L, made).catch(() => {}) : new THREE.TextureLoader().loadAsync(`${ROOT}assets/sky/${mapId}.webp`).then(t => {
    if (dead) return t.dispose();
    t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; made.push(t); scene.background = t; scene.backgroundIntensity = L.skyPower ?? 1; scene.backgroundRotation.y = spin;
  }).catch(() => {});
  const hdr = new HDRLoader().loadAsync(`${ROOT}assets/sky/${mapId}.hdr`).then(t => {
    if (dead) return t.dispose();
    t.mapping = THREE.EquirectangularReflectionMapping; env = pmrem.fromEquirectangular(t); t.dispose(); scene.environment = env.texture; scene.environmentIntensity = L.envPower ?? 0.8; scene.environmentRotation.y = spin;
  }).catch(() => {});
  return { ready: Promise.all([bg, hdr]), dispose() { dead = true; made.forEach(t => t.dispose()); env?.dispose(); pmrem.dispose(); } };
}
