// 실사 차량 (assets/car, ASSETS_LICENSES.md 참고). 맵 장면, 운전석 화면, 뒷바퀴 화면이 같은 모델과 도색을 쓴다.
import * as THREE from 'three';
import { GLTFLoader } from '/vendor/jsm/loaders/GLTFLoader.js';
import { softParticle } from './materials.js';
import { hash } from './kit.js';
import { CODED, lugs, parts, reshape, WHEEL } from './bodies.js';

const ROOT = new URL('..', import.meta.url).pathname, gltf = new GLTFLoader();
const DENTS = 12;
export const AXLE = { x: 0.983, r: 0.384, front: 1.486, rear: -1.314 }, MID = (AXLE.front + AXLE.rear) / 2;
/** 부스터 불꽃과 게이지의 형광색. 대전 상대는 분홍 */
export const NEON = { own: '#00f5ff', rival: '#ff2bd6' };
/** 맵마다 다른 도색, 차고, 흙먼지 */
const TRIM = {
  sedan: { color: '#dfe3e6', second: '#17191c', lift: 0, dirt: 0.0, dust: '#8d8878', rough: 0.22 },
  buggy: { color: '#c8551f', second: '#1a1715', lift: 0, dirt: 0.85, dust: '#b98a62', rough: 0.4, lamps: true },
  rally: { color: '#1f5fa8', second: '#14171b', lift: 0.05, dirt: 0.38, dust: '#dfe8ef', rough: 0.25, lamps: true },
  jeep: { color: '#4d6b2f', second: '#e6e3d6', lift: 0, dirt: 0.95, dust: '#5b452f', rough: 0.45, lamps: true },
};
export const trimOf = type => TRIM[type] ?? TRIM.sedan;

export async function loadPart(name) { const g = await gltf.loadAsync(`${ROOT}assets/car/${name}.glb`); return g.scene; }

/** 모델의 재질을 도색에 맞게 다시 칠한다. 같은 이름의 재질은 하나로 합친다 */
export function createPaint(type, color, { quality = 'high', accent = '#b8400f', ghost = false } = {}) {
  const T = trimOf(type), made = new Map(), glossy = quality === 'high' && !ghost, uDirt = { value: ghost ? 0 : T.dirt }, uDust = { value: new THREE.Color(T.dust) }, uWear = { value: 0 }, uDent = { value: Array.from({ length: DENTS }, () => new THREE.Vector4()) }; // uWear 0~1: 달리며 쌓인 긁힘과 흙먼지, uDent: 부딪힌 자리(차 좌표)와 세기
  // 아래쪽과 뒤쪽일수록 흙이 많이 튄다
  const soil = m => { if (ghost) return m; m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uDirt, uDust, uWear, uDent, uBody: { value: /^(Paint|Trim|Mechanical)/.test(m.name) ? 1 : 0 } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vP; uniform mat3 local; uniform vec3 localT; uniform float uBody; uniform vec4 uDent[${DENTS}];`).replace('#include <begin_vertex>', `#include <begin_vertex>
      vP = local * position + localT;
      if (uBody > 0.5) { // 부딪힌 자리를 안으로 밀어 넣는다
        vec3 push = vec3(0.0); for (int i = 0; i < ${DENTS}; i++) { vec4 d = uDent[i]; if (d.w < 0.01) continue; vec3 q = vP - d.xyz; q.y *= 0.8; float k = 1.0 - smoothstep(0.0, 0.3 + d.w * 0.42, length(q)); if (k <= 0.0) continue;
          vec3 in_ = abs(d.z) > 1.75 ? vec3(-d.x * 0.35, 0.05, -sign(d.z)) : vec3(-sign(d.x), 0.04, 0.0); push += in_ * k * d.w * (0.1 + 0.022 * sin(vP.y * 11.0 + d.x * 9.0) * sin(vP.z * 8.0 + vP.x * 7.0 + d.z)); }
        transformed += inverse(local) * clamp(push, -0.13, 0.13);
      }`);
    s.uniforms.local = m.userData.local; s.uniforms.localT = m.userData.localT;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vP; uniform float uDirt, uWear, uBody; uniform vec4 uDent[${DENTS}]; uniform vec3 uDust; float gSoil, gHit;
      float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float grain = n3(vP * 7.0) * 0.5 + n3(vP * 31.0) * 0.3 + n3(vP * 90.0) * 0.2;
      gSoil = min(1.0, uDirt + uWear * 1.1) * smoothstep(0.25 - uWear * 0.22 * uDirt, 0.75 - uWear * 0.2, grain + (0.62 - vP.y) * 0.9 + max(0.0, -vP.z - 1.2) * 0.12);
      diffuseColor.rgb = mix(diffuseColor.rgb, uDust * (0.65 + grain * 0.5), gSoil * 0.9);
      if (uWear > 0.01) { // 옆으로 길게 난 긁힘. 찌그러뜨리는 대신 칠만 벗긴다
        float cut = n3(vec3(vP.x * 5.0, vP.y * 170.0 + vP.z * 9.0 + vP.x * 14.0, vP.z * 1.6)), where_ = n3(vP * 2.3 + 7.0), sc = smoothstep(0.8 - uWear * 0.14, 0.86 - uWear * 0.1, cut) * smoothstep(0.62 - uWear * 0.34, 0.74 - uWear * 0.3, where_);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.135, 0.14), sc * 0.8); gSoil = max(gSoil, sc * 0.75);
      }
      gHit = 0.0; if (uBody > 0.5) { // 부딪힌 자리: 칠이 쓸려 나가고, 속의 쇠가 드러나고, 둘레에 검은 자국이 번진다
        for (int i = 0; i < ${DENTS}; i++) { vec4 d = uDent[i]; if (d.w < 0.01) continue; vec3 q = vP - d.xyz; if (abs(d.z) <= 1.75) q.z *= 0.45; gHit = max(gHit, (1.0 - smoothstep(0.05, 0.28 + d.w * 0.4, length(q))) * (0.45 + d.w * 0.55)); }
        if (gHit > 0.01) { float rub = n3(vec3(vP.x * 6.0, vP.y * 95.0, vP.z * 4.0)), chip = n3(vP * 26.0) * 0.6 + rub * 0.4, scuff = smoothstep(1.02 - gHit * 0.75, 1.12 - gHit * 0.6, rub + gHit * 0.35), bare = smoothstep(0.98 - gHit * 0.5, 1.02 - gHit * 0.46, chip);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45 + 0.03, gHit * 0.45); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.1, 0.105), scuff * 0.75); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.51, 0.53), bare * 0.9); gSoil = max(gSoil, scuff * 0.7); }
      }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (gHit > 0.02) { vec3 e = vec3(0.02, 0.0, 0.0), w = vP * 5.5; float n0 = n3(w); normal = normalize(normal + mat3(viewMatrix) * (vec3(n3(w + e.xyy * 9.0), n3(w + e.yxy * 9.0), n3(w + e.yyx * 9.0)) - n0) * gHit * 5.0); } // 우그러진 판의 울퉁불퉁한 반사`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.95, gSoil);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - gSoil;');
    if (m.isMeshPhysicalMaterial) s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - gSoil;');
  }; return m; };
  const P = {
    'Paint 1': () => Object.assign(new (glossy ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ color, roughness: T.rough, metalness: 0.35, side: THREE.DoubleSide, envMapIntensity: 1.15, ...(glossy ? { clearcoat: 1, clearcoatRoughness: 0.05 } : {}) }), { name: 'Paint 1' }),
    'Paint 2': () => new THREE.MeshStandardMaterial({ color: T.second, roughness: 0.34, metalness: 0.2, side: THREE.DoubleSide }),
    Glass: () => new THREE.MeshStandardMaterial({ color: '#0b1013', roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.72, envMapIntensity: 1.3, side: THREE.DoubleSide, depthWrite: false }),
    'Interior 3': src => { src.color.set(accent); src.roughness = 0.55; return src; },
    Brakelight: () => new THREE.MeshStandardMaterial({ color: '#3a0505', emissive: '#ff1a0c', emissiveIntensity: 0.55, roughness: 0.3 }),
    Headlight: () => new THREE.MeshStandardMaterial({ color: '#dfe6ee', emissive: '#dcebff', emissiveIntensity: 1.6, roughness: 0.2 }),
    Signallight: () => new THREE.MeshStandardMaterial({ color: '#5a2c06', emissive: '#ff8a1c', emissiveIntensity: 0.35, roughness: 0.3 }),
    Tireside: src => { src.roughness = 0.82; src.color.set('#1b1b1c'); return src; },
    Tiretread: src => { src.roughness = 0.9; src.color.set('#19191a'); return src; },
    Rim1: src => { src.color.set(src.userData.rim ?? '#2b2e32'); src.metalness = 0.75; src.roughness = 0.38; return src; },
    Brake: src => { src.color.set('#c8480f'); src.roughness = 0.35; return src; },
  };
  const DIRTY = new Set(['Paint 1', 'Paint 2', 'Trim', 'Mechanical', 'Tireside', 'Tiretread', 'Rim1', 'Rim2']);
  const swap = (src, mesh) => {
    const k = src.name, id = DIRTY.has(k) && !ghost ? `${k}|${mesh.uuid}` : k; // 흙은 부품 좌표로 계산하므로 부품마다 재질이 필요하다
    if (!made.has(id)) {
      const m = P[k]?.(src.clone()) ?? src.clone(); m.name = k;
      if (quality === 'low') { m.normalMap = null; m.aoMap = null; }
      if (ghost) Object.assign(m, { transparent: true, opacity: 0.25, depthWrite: false });
      if (DIRTY.has(k)) { m.userData.local = { value: new THREE.Matrix3() }; m.userData.localT = { value: new THREE.Vector3() }; soil(m); }
      made.set(id, m);
    }
    return made.get(id);
  };
  return {
    T, made,
    /** root 안의 모든 메시에 적용한다. root 좌표가 차 좌표다 */
    apply(root, { cast = true } = {}) {
      root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), M = new THREE.Matrix4();
      root.traverse(o => { if (!o.isMesh) return; o.material = swap(o.material, o); o.castShadow = cast && !ghost && !/Glass|Interior|light|Dashboard|Hardware/.test(o.material.name); o.receiveShadow = !ghost; const u = o.material.userData; if (u.local) { M.multiplyMatrices(inv, o.matrixWorld); u.local.value.setFromMatrix4(M); u.localT.value.setFromMatrixPosition(M); } });
      return root;
    },
    get(name) { return [...made.values()].filter(m => m.name === name); },
    wear(v) { uWear.value = v; },
    /** 부딪힌 기록(shared/sim.js의 mark)을 차체 위의 자리로 옮긴다. 같은 기록이면 언제나 같은 모양이다 */
    dent(s) { const seen = {}; uDent.value.forEach((d, i) => { const c = s[i]; if (!c) return d.set(0, 0, 0, 0); const k = c.toUpperCase(), n = seen[k] = (seen[k] ?? 0) + 1, r = q => hash(n * 3.7 + q, k.charCodeAt(0)), side = k === 'L' || k === 'E' ? 1 : -1, big = c === k ? 0.75 + r(4) * 0.35 : 0.34; if (k === 'L' || k === 'R') d.set(side * 0.93, 0.5 + r(1) * 0.32, 1.5 - r(2) * 3, big); else if (k === 'B') d.set(r(1) * 1.2 - 0.6, 0.6, -2, big); else if (k === 'F') d.set(r(1) * 0.9 - 0.45, 0.55 + r(2) * 0.25, 2.2, big); else d.set(side * (0.62 + r(1) * 0.2), 0.58 + r(2) * 0.2, 1.98, big); }); },
    setColor(c) { for (const m of this.get('Paint 1')) m.color.set(c); },
  };
}

/** 바퀴 모델에 차종의 휠 색과 바닥 무늬를 입힌다. 바퀴 자리는 AXLE.x, r, rear다 */
export function roll(wheel, type, lite) {
  const W = WHEEL[type] ?? WHEEL.sedan, l = lugs(type, lite); if (l) { l.position.set(AXLE.x, AXLE.r, AXLE.rear); wheel.add(l); }
  wheel.traverse(o => { if (o.isMesh && /^Rim/.test(o.material.name)) { o.material = o.material.clone(); o.material.userData.rim = o.material.name === 'Rim1' ? W.rim : null; } }); return wheel;
}

/** 맵 안에서 달리는 차. 모델을 받기 전에는 비어 있고, 다 받으면 그 자리에서 나타난다. 로컬 +z가 앞, +x가 왼쪽 */
export function buildCar(type, color, { ghost = false, lite = false, quality = 'high', flame = NEON.own } = {}) {
  const g = new THREE.Group(), sway = new THREE.Group(), paint = createPaint(type, color ?? trimOf(type).color, { quality, ghost }), { T } = paint, W = WHEEL[type] ?? WHEEL.sedan, r = AXLE.r * W.r;
  g.add(sway); sway.visible = false;
  const wheels = [[1, AXLE.front], [-1, AXLE.front], [1, AXLE.rear], [-1, AXLE.rear]].map(([x, z]) => { const w = new THREE.Group(), spin = new THREE.Group(); w.add(spin); w.position.set(x * AXLE.x, r, z - MID); g.add(w); return { w, spin, r, side: x }; });
  const skin = { emissiveIntensity: 0.55 }; let flames = null, worn = 0, marks = '';
  const car = { g, body: sway, wheels, skin, flames, length: 4.36, v: 0, acc: 0, setColor: c => c && paint.setColor(c), ready: null,
    dent(s) { if (!ghost && s !== marks) paint.dent(marks = s); },
    wear(v, dt) { if (!ghost) paint.wear(worn += (v - worn) * Math.min(1, dt * 2.5)); },
    update() { for (const m of paint.get('Brakelight')) m.emissiveIntensity = skin.emissiveIntensity * 1.6; } };
  const coded = CODED.has(type), light = lite || ghost;
  const dress = () => { const own = parts(type); paint.apply(own); own.position.z = -MID; sway.add(own); };
  car.ready = Promise.all([coded ? null : loadPart('body'), loadPart('wheel')]).then(([body, wheel]) => {
    if (body) { reshape(body, type, light ? 0.045 : 0); paint.apply(body); body.position.set(0, 0, -MID); const up = new THREE.Group(); up.position.y = T.lift; up.add(body); sway.add(up); }
    dress(); sway.visible = true; roll(wheel, type, light); paint.apply(wheel);
    for (const { spin, side } of wheels) { const c = wheel.clone(), turn = new THREE.Group(); c.position.set(-AXLE.x, -AXLE.r, -AXLE.rear); turn.add(c); turn.scale.set(W.w, W.r, W.r); if (side < 0) turn.rotation.y = Math.PI; spin.add(turn); }
  }).catch(e => console.warn('차량 모델을 못 받음', e));
  if (!ghost) {
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3, 5.4), new THREE.MeshBasicMaterial({ color: '#000000', map: softParticle(), transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -24 }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.03; shadow.renderOrder = 2; g.add(shadow);
    car.flames = flames = exhaust(type === 'buggy' ? 0.58 : 0.42 + T.lift, (type === 'jeep' ? -2.2 : -1.95) - MID, flame); g.add(flames);
  }
  return car;
}
/** 부스터 불꽃: 가운데는 거의 흰색, 바깥으로 갈수록 형광색이 번진다. 톤매핑과 안개를 거치지 않아 어느 맵에서도 같은 색이다 */
export function exhaust(y, z, color = NEON.own) {
  const neon = new THREE.Color(color), cone = new THREE.CylinderGeometry(0.14, 0.02, 1.25, 20, 6, true).rotateX(-Math.PI / 2).translate(0, 0, -0.625);
  // rgb는 더하고 알파만큼 뒤를 가린다. 눈밭처럼 밝은 배경에서도 색이 날아가지 않는다
  const fire = new THREE.ShaderMaterial({ uniforms: { uC: { value: neon } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying float vK, vE; void main() { vK = clamp(-position.z / 1.25, 0.0, 1.0); vec4 p = modelViewMatrix * vec4(position, 1.0); vE = abs(dot(normalize(normalMatrix * normal), normalize(-p.xyz))); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform vec3 uC; varying float vK, vE; void main() { float core = smoothstep(0.35, 0.95, vE) * (1.0 - smoothstep(0.1, 0.75, vK)), a = pow(max(1.0 - vK, 0.0001), 1.5) * smoothstep(0.05, 0.85, vE); gl_FragColor = vec4(mix(uC, vec3(1.0), core * 0.9) * min(1.0, a * 1.5), a * 0.7);\n#include <colorspace_fragment>\n}' });
  const halo = new THREE.SpriteMaterial({ map: softParticle(), color: neon, transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false, fog: false }), bloom = new THREE.SpriteMaterial({ map: softParticle(), color: neon, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }), heart = new THREE.SpriteMaterial({ map: softParticle(), color: '#ffffff', transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false, fog: false });
  const f = new THREE.Group();
  for (const s of [-1, 1]) { const m = new THREE.Mesh(cone, fire), q = new THREE.Sprite(halo), h = new THREE.Sprite(heart), o = new THREE.Sprite(bloom); m.position.set(s * 0.45, y, z); q.scale.setScalar(0.8); q.position.set(s * 0.45, y, z - 0.25); o.scale.setScalar(0.95); o.position.copy(q.position); o.renderOrder = 8; h.scale.setScalar(0.42); h.position.set(s * 0.45, y, z - 0.12); m.renderOrder = 9; q.renderOrder = 8; h.renderOrder = 10; f.add(q, o, m, h); }
  f.visible = false; return f;
}
