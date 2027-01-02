// 실사 차량 (assets/car, ASSETS_LICENSES.md 참고). 맵 장면, 운전석 화면, 뒷바퀴 화면이 같은 모델과 도색을 쓴다.
import * as THREE from 'three';
import { GLTFLoader } from '/vendor/jsm/loaders/GLTFLoader.js';
import { softParticle } from './materials.js';

const ROOT = new URL('..', import.meta.url).pathname, gltf = new GLTFLoader();
export const AXLE = { x: 0.983, r: 0.384, front: 1.486, rear: -1.314 }, MID = (AXLE.front + AXLE.rear) / 2;
/** 부스터 불꽃과 게이지의 형광색. 대전 상대는 분홍 */
export const NEON = { own: '#00f5ff', rival: '#ff2bd6' };
/** 맵마다 다른 도색, 차고, 흙먼지 */
const TRIM = {
  sedan: { color: '#dfe3e6', second: '#17191c', lift: 0, dirt: 0.0, dust: '#8d8878', rough: 0.22 },
  buggy: { color: '#c8551f', second: '#1a1715', lift: 0.13, dirt: 0.85, dust: '#b98a62', rough: 0.4, lamps: true },
  rally: { color: '#1f5fa8', second: '#14171b', lift: 0.05, dirt: 0.55, dust: '#dfe8ef', rough: 0.25, lamps: true },
  jeep: { color: '#4d6b2f', second: '#15170f', lift: 0.15, dirt: 0.95, dust: '#5b452f', rough: 0.45, lamps: true },
};
export const trimOf = type => TRIM[type] ?? TRIM.sedan;

export async function loadPart(name) { const g = await gltf.loadAsync(`${ROOT}assets/car/${name}.glb`); return g.scene; }

/** 모델의 재질을 도색에 맞게 다시 칠한다. 같은 이름의 재질은 하나로 합친다 */
export function createPaint(type, color, { quality = 'high', accent = '#b8400f', ghost = false } = {}) {
  const T = trimOf(type), made = new Map(), glossy = quality === 'high' && !ghost, uDirt = { value: ghost ? 0 : T.dirt }, uDust = { value: new THREE.Color(T.dust) }, uWear = { value: 0 }; // uWear 0~1: 달리며 쌓인 긁힘과 흙먼지
  // 아래쪽과 뒤쪽일수록 흙이 많이 튄다
  const soil = m => { if (ghost) return m; m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uDirt, uDust, uWear });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; uniform mat3 local; uniform vec3 localT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = local * position + localT;');
    s.uniforms.local = m.userData.local; s.uniforms.localT = m.userData.localT;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vP; uniform float uDirt, uWear; uniform vec3 uDust; float gSoil;
      float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float grain = n3(vP * 7.0) * 0.5 + n3(vP * 31.0) * 0.3 + n3(vP * 90.0) * 0.2;
      gSoil = min(1.0, uDirt + uWear * 1.1) * smoothstep(0.25 - uWear * 0.22 * uDirt, 0.75 - uWear * 0.2, grain + (0.62 - vP.y) * 0.9 + max(0.0, -vP.z - 1.2) * 0.12);
      diffuseColor.rgb = mix(diffuseColor.rgb, uDust * (0.65 + grain * 0.5), gSoil * 0.9);
      if (uWear > 0.01) { // 옆으로 길게 난 긁힘. 찌그러뜨리는 대신 칠만 벗긴다
        float cut = n3(vec3(vP.x * 5.0, vP.y * 170.0 + vP.z * 9.0 + vP.x * 14.0, vP.z * 1.6)), where_ = n3(vP * 2.3 + 7.0), sc = smoothstep(0.8 - uWear * 0.14, 0.86 - uWear * 0.1, cut) * smoothstep(0.62 - uWear * 0.34, 0.74 - uWear * 0.3, where_);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.135, 0.14), sc * 0.8); gSoil = max(gSoil, sc * 0.75);
      }`)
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
    Rim1: src => { src.color.set('#2b2e32'); src.metalness = 0.75; src.roughness = 0.38; return src; },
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
    setColor(c) { for (const m of this.get('Paint 1')) m.color.set(c); },
  };
}

/** 맵 안에서 달리는 차. 모델을 받기 전에는 비어 있고, 다 받으면 그 자리에서 나타난다. 로컬 +z가 앞, +x가 왼쪽 */
export function buildCar(type, color, { ghost = false, quality = 'high', flame = NEON.own } = {}) {
  const g = new THREE.Group(), sway = new THREE.Group(), paint = createPaint(type, color ?? trimOf(type).color, { quality, ghost }), { T } = paint, r = AXLE.r * (T.lamps ? 1.09 : 1);
  const own = m => { if (ghost) Object.assign(m, { transparent: true, opacity: 0.25, depthWrite: false }); return m; };
  g.add(sway); sway.visible = false;
  const wheels = [[1, AXLE.front], [-1, AXLE.front], [1, AXLE.rear], [-1, AXLE.rear]].map(([x, z]) => { const w = new THREE.Group(), spin = new THREE.Group(); w.add(spin); w.position.set(x * AXLE.x, r, z - MID); g.add(w); return { w, spin, r, side: x }; });
  const skin = { emissiveIntensity: 0.55 }; let flames = null, worn = 0;
  const car = { g, body: sway, wheels, skin, flames, length: 4.36, v: 0, acc: 0, setColor: c => c && paint.setColor(c), ready: null,
    wear(v, dt) { if (!ghost) paint.wear(worn += (v - worn) * Math.min(1, dt * 2.5)); },
    update() { for (const m of paint.get('Brakelight')) m.emissiveIntensity = skin.emissiveIntensity * 1.6; } };
  car.ready = Promise.all([loadPart('body'), loadPart('wheel')]).then(([body, wheel]) => {
    paint.apply(body); body.position.set(0, T.lift, -MID); sway.add(body); sway.visible = true;
    paint.apply(wheel);
    for (const { spin, side } of wheels) { const c = wheel.clone(); c.position.set(-AXLE.x, -AXLE.r, -AXLE.rear); const turn = new THREE.Group(); turn.add(c); turn.scale.setScalar(r / AXLE.r); if (side < 0) turn.rotation.y = Math.PI; spin.add(turn); }
  }).catch(e => console.warn('차량 모델을 못 받음', e));
  if (T.lamps) { // 험로용 보조등
    const dark = own(new THREE.MeshStandardMaterial({ color: '#15171a', roughness: 0.5, metalness: 0.4 })), lens = own(new THREE.MeshStandardMaterial({ color: '#f4f6ff', emissive: '#fff3d6', emissiveIntensity: 0.9, roughness: 0.15 })), bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.16, 8).rotateZ(Math.PI / 2), dark);
    bar.position.set(0, 1.18 + T.lift, 0.22 - MID); sway.add(bar);
    const pod = new THREE.CylinderGeometry(0.085, 0.065, 0.09, 20).rotateX(Math.PI / 2), glass = new THREE.CircleGeometry(0.074, 20);
    for (const x of [-0.42, -0.14, 0.14, 0.42]) { const p = new THREE.Mesh(pod, dark), l = new THREE.Mesh(glass, lens); p.position.set(x, 1.25 + T.lift, 0.24 - MID); l.position.set(x, 1.25 + T.lift, 0.287 - MID); p.castShadow = !ghost; sway.add(p, l); }
  }
  if (!ghost) {
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3, 5.4), new THREE.MeshBasicMaterial({ color: '#000000', map: softParticle(), transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -24 }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.03; shadow.renderOrder = 2; g.add(shadow);
    car.flames = flames = exhaust(0.42 + T.lift, -1.95 - MID, flame); g.add(flames);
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
