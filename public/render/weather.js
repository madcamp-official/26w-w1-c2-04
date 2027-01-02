// 안개, 돌풍, 입자. 입자는 카메라를 둘러싼 상자 안에서만 순환해 개수가 일정하다.
import * as THREE from 'three';
import { softParticle } from './materials.js';
const KIND = {
  snow: { color: '#ffffff', size: 0.26, fall: 4.5, wind: [3, 1.5], sway: 1.2 }, dust: { color: '#f3c48c', size: 0.22, fall: 0.5, wind: [11, 4], sway: 0.8 },
  leaf: { color: '#a9d36a', size: 0.24, fall: 1.1, wind: [1.5, 0.8], sway: 1.8 }, petal: { color: '#fff6dc', size: 0.16, fall: 0.7, wind: [1.2, 0.6], sway: 1.2 },
};
export function createWeather(scene, cfg, quality) {
  scene.fog = new THREE.Fog(cfg.fog, cfg.near, cfg.far);
  const k = KIND[cfg.particles?.type], n = k ? Math.round(cfg.particles.count * quality) : 0, B = [56, 24, 56], pos = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) pos[i] = Math.random() * B[i % 3];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = n ? new THREE.Points(g, new THREE.PointsMaterial({ color: k.color, size: k.size, map: softParticle(), transparent: true, opacity: 0.75, depthWrite: false })) : null;
  if (pts) { pts.frustumCulled = false; pts.renderOrder = 7; scene.add(pts); }
  const seeds = pos.slice(); let gust = 0;
  // 돌풍이 불면 하늘도 흙먼지나 눈보라 색으로 덮는다
  const veil = cfg.gust ? new THREE.Mesh(new THREE.SphereGeometry(1400, 24, 12), new THREE.MeshBasicMaterial({ color: cfg.fog, transparent: true, opacity: 0, side: THREE.BackSide, depthWrite: false, fog: false })) : null;
  if (veil) { veil.frustumCulled = false; veil.renderOrder = -1; veil.visible = false; scene.add(veil); }
  const storm = cfg.gust?.storm ? sandstorm(scene, quality) : null, drift = cfg.sheets ? sheets(scene, cfg.sheets, quality) : null, boom = blaster(scene);
  return {
    blast: boom.fire,
    get gust() { return gust; },
    update(dt, t, cam, car) {
      boom.update(dt);
      const G = cfg.gust; gust = 0;
      if (G) { const u = t % G.period - (G.period - G.length); gust = u > 0 ? Math.sin(u / G.length * Math.PI) ** (G.storm ? 0.55 : 1) : 0; scene.fog.near = cfg.near + (G.near - cfg.near) * gust; scene.fog.far = cfg.far + (G.far - cfg.far) * gust; }
      if (veil) { veil.visible = gust > 0.01; veil.material.opacity = gust * 0.9; veil.position.copy(cam); }
      storm?.(t, cam, G, gust); drift?.(t, cam, car, gust);
      if (!pts) return;
      pts.material.opacity = 0.75 + gust * 0.25;
      const sp = 1 + gust * 2.5, w = [k.wind[0] * sp, -k.fall, k.wind[1] * sp], c = [cam.x, cam.y, cam.z];
      for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) {
        const j = i * 3 + a; seeds[j] += (w[a] + (a !== 1 ? Math.sin(t * 1.7 + i) * k.sway : 0)) * dt;
        const o = c[a] - B[a] / 2; pos[j] = o + ((((seeds[j] - o) % B[a]) + B[a]) % B[a]);
      }
      g.attributes.position.needsUpdate = true;
    },
  };
}
/** 모래폭풍: 지평선을 가로막은 모래 벽이 뭉게뭉게 다가와 차를 삼키고 지나간다 */
function sandstorm(scene, quality) {
  const u = { uT: { value: 0 }, uA: { value: 0 }, uS: { value: 1 } }, mat = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 v; varying vec3 p; void main(){ v = uv; p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 v; varying vec3 p; uniform float uT, uA, uS;
      float h(vec3 q){ q = fract(q * 0.3183 + 0.1); q *= 17.0; return fract(q.x * q.y * q.z * (q.x + q.y + q.z)); }
      float n(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float f(vec3 x){ float a = 0.5, r = 0.0; for (int i = 0; i < ${quality < 0.6 ? 3 : 5}; i++) { r += a * n(x); x = x * 2.03 + 7.1; a *= 0.5; } return r; }
      void main(){ vec3 q = vec3(p.x * 5.0, v.y * 3.4 - uT * 0.16, p.z * 5.0 + uT * 0.1); float a = f(q), b = f(q + vec3(0.13, 0.22, 0.05)), top = smoothstep(0.0, 0.32, a * 1.15 + 0.12 - v.y * 0.92), side = smoothstep(0.0, 0.16, v.x) * smoothstep(1.0, 0.84, v.x);
        float lit = clamp((a - b) * 4.5 + 0.5, 0.0, 1.0); vec3 c = mix(vec3(0.27, 0.125, 0.055), vec3(0.86, 0.5, 0.25), lit * (0.35 + v.y * 0.9)); c = mix(c, vec3(0.62, 0.33, 0.16), 0.25);
        gl_FragColor = vec4(c, top * side * uA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 72, 1, true, -1.9, 3.8).translate(0, 0.5, 0), mat); wall.frustumCulled = false; wall.renderOrder = 4; wall.visible = false; scene.add(wall); const dir = Math.atan2(-0.94, -0.34);
  return (t, cam, G) => {
    const k = t % G.period - (G.period - G.length), lead = 15, q = (k + lead) / (lead + 2.5); wall.visible = q > 0 && q < 1; if (!wall.visible) return; // 덮치기 15초 전부터 지평선에 벽이 선다
    const R = 620 - q * 585; u.uT.value = t; u.uA.value = Math.min(1, q * 6) * Math.min(1, (1 - q) * 7) * 0.97; wall.position.set(cam.x, cam.y - 26 - R * 0.05, cam.z); wall.rotation.y = dir; wall.scale.set(R, 95 + R * 0.24, R);
  };
}
/** 바닥을 스치며 흐르는 모래·눈 띠 */
function sheets(scene, { color, count }, quality) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); for (let i = 0; i < 170; i++) { const y = 32 + (Math.random() - 0.5) * 44, L = 50 + Math.random() * 120, a = (1 - Math.abs(y - 32) / 30) * 0.2, X = Math.random() * (250 - L), g = x.createLinearGradient(X, 0, X + L, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(X, y, L, 1 + Math.random() * 3); }
  const n = Math.round(count * quality), m = new THREE.InstancedMesh(new THREE.PlaneGeometry(13, 2.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color, transparent: true, opacity: 0.5, depthWrite: false }), Math.max(1, n)), O = new THREE.Object3D(), B = 74, q = Array.from({ length: n }, () => [Math.random() * B, Math.random() * B, 0.7 + Math.random() * 0.7, Math.random() * 6]); m.frustumCulled = false; m.renderOrder = 5; scene.add(m);
  return (t, cam, car, gust) => { m.visible = !!car; if (!car) return; m.material.opacity = 0.34 + gust * 0.5; q.forEach((p, i) => { const sp = 15 * p[2] * (1 + gust), wx = p[0] + t * sp, wz = p[1] + t * sp * 0.36, X = cam.x - B / 2 + (((wx - cam.x) % B) + B) % B, Z = cam.z - B / 2 + (((wz - cam.z) % B) + B) % B, D = Math.hypot(X - car.x, Z - car.z); O.position.set(X, car.y + 0.1 + (car.grade ?? 0) * ((X - car.x) * Math.sin(car.h) + (Z - car.z) * Math.cos(car.h)) + Math.sin(t * 2 + p[3]) * 0.05, Z); O.rotation.set(0, -0.35 + Math.sin(t + p[3]) * 0.05, 0); O.scale.setScalar(Math.max(0.01, Math.min(1, (B / 2 - D) / 9) * (0.8 + 0.4 * Math.sin(t * 1.3 + p[3])))); O.updateMatrix(); m.setMatrixAt(i, O.matrix); }); m.instanceMatrix.needsUpdate = true; };
}
/** 지뢰 폭발: 섬광, 불덩이, 연기 */
function blaster(scene) {
  let all = null, lamp = null, k = 9; const at = new THREE.Vector3();
  return {
    fire(x, y, z) { if (!all) { const map = softParticle(); all = Array.from({ length: 26 }, (_, i) => { const hot = i < 14, m = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: hot ? '#ffb04a' : '#3a322c', transparent: true, depthWrite: false, blending: hot ? THREE.AdditiveBlending : THREE.NormalBlending })); m.renderOrder = 8; scene.add(m); return { m, hot, a: Math.random() * 6.28, u: Math.random(), r: Math.random() }; }); lamp = new THREE.PointLight('#ff9a3c', 0, 50, 1.3); scene.add(lamp); } k = 0; at.set(x, y, z); lamp.position.set(x, y + 2, z); },
    update(dt) { if (!all || k > 2.4) return; k += dt; lamp.intensity = Math.max(0, 1 - k * 3) * 300; for (const p of all) { const L = p.hot ? 0.75 : 2.3, q = k / L; p.m.visible = q < 1; if (q >= 1) continue; const R = (1 - Math.exp(-k * 5)) * (p.hot ? 3.4 : 4.6) * (0.4 + p.r); p.m.position.set(at.x + Math.cos(p.a) * R, at.y + 0.6 + p.u * R * 1.1 + (p.hot ? 0 : k * 2.6), at.z + Math.sin(p.a) * R); p.m.scale.setScalar((p.hot ? 3.2 : 4.4) * (0.5 + q * 1.3)); p.m.material.opacity = (1 - q) * (p.hot ? 0.95 : 0.6); } },
  };
}

/** 바퀴가 일으키는 먼지, 눈보라, 진흙, 물보라. 물과 눈은 양옆으로 크게 튀고 알갱이가 떨어진다 */
const KICK = {
  water: { puff: '#dfeef2', drop: '#eaf6fb', up: 6, out: 5, size: 1.7, rate: 4.4, drops: 6, grav: 11 }, snow: { puff: '#ffffff', drop: '#ffffff', up: 4.6, out: 3.3, size: 2.1, rate: 4.2, drops: 4, grav: 6 }, ice: { puff: '#eaf4fa', drop: '#f4fbff', up: 3, out: 2.4, size: 1.3, rate: 2.2, drops: 4, grav: 8 },
  mud: { puff: '#54402b', drop: '#33241a', up: 3.4, out: 2.2, size: 0.9, rate: 2, drops: 4, grav: 12 }, sand: { puff: '#dcae80', up: 2.6, out: 1.8, size: 2.2, rate: 2.8, drops: 0, grav: 2 }, dirt: { puff: '#8f7355', up: 1.6, out: 1.1, size: 1.5, rate: 1.5, drops: 1, drop: '#4d3b28', grav: 4 }, broken: { puff: '#a8896f', up: 1.5, out: 1, size: 1.2, rate: 1.1, drops: 0, grav: 4 }, smoke: { puff: '#f4f4f4', up: 1, out: 0.8, size: 1.9, rate: 2.2, drops: 0, grav: -0.4 },
};
export function createSpray(scene, quality = 1) {
  const pool = (N, size, opacity) => { const pos = new Float32Array(N * 3).fill(-999), col = new Float32Array(N * 3), big = new Float32Array(N), vel = Array.from({ length: N }, () => [0, 0, 0, 0, 1, 1]), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('big', new THREE.BufferAttribute(big, 1)); const m = new THREE.PointsMaterial({ size, map: softParticle(), vertexColors: true, transparent: true, opacity, depthWrite: false, fog: false }); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float big;').replace('gl_PointSize = size;', 'gl_PointSize = size * big; vec4 near = projectionMatrix * (mvPosition + vec4(0.0, 0.0, min(big * size * 0.9, -mvPosition.z * 0.5), 0.0)); gl_Position.z = near.z / near.w * gl_Position.w;'); /* 덩어리의 깊이를 앞으로 당겨 도로면에 반듯하게 잘리지 않게 한다 */ }; const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 6; scene.add(p); return { N, pos, col, big, vel, g, i: 0 }; };
  const puff = pool(Math.round(240 * quality), 1, 0.5), drop = pool(Math.round(520 * quality), 0.13, 1), C = new THREE.Color(); let acc = 0, wet = '', burst = 0;
  const emit = (P, at, v, life, size, color, grav, hue = 1) => { P.i = (P.i + 1) % P.N; const k = P.i; P.pos.set(at, k * 3); C.set(color).multiplyScalar(hue); P.col.set([C.r, C.g, C.b], k * 3); P.vel[k] = [...v, life, life, grav]; P.big[k] = size; };
  const step = (P, dt, grow) => { for (let k = 0; k < P.N; k++) { const v = P.vel[k]; if (v[3] <= 0) { P.pos[k * 3 + 1] = -999; continue; } v[3] -= dt; v[1] -= v[5] * dt; for (let a = 0; a < 3; a++) P.pos[k * 3 + a] += v[a] * dt; if (grow) P.big[k] += dt * grow; } for (const a of ['position', 'color', 'big']) P.g.attributes[a].needsUpdate = true; };
  return (s, dt, ground) => {
    const kind = s.off && !KICK[s.surface] ? 'dirt' : KICK[s.surface] ? s.surface : s.drift || Math.abs(s.lat ?? 0) > 2 ? 'smoke' : null, K = KICK[kind], sp = Math.abs(s.v);
    if (kind !== wet) { if (['water', 'snow', 'mud'].includes(kind) && sp > 6) burst = kind === 'water' ? 26 : 12; wet = kind; } // 물이나 눈에 뛰어든 순간 크게 튄다
    if (K && !s.air) acc += sp * dt * K.rate * (s.drift ? 1.9 : 1) + burst; burst = 0; let n = 0;
    while (acc > 1) { acc--; if (!K || ++n > 40) continue; const sd = Math.random() < 0.5 ? 0.86 : -0.86, fx = Math.sin(s.h), fz = Math.cos(s.h), q = Math.min(1.25, 0.3 + sp / 32), front = kind === 'water' && Math.random() < 0.6 ? 1.3 : -1.5, at = [s.x + fx * front + fz * sd, s.y + 0.16, s.z + fz * front - fx * sd], o = Math.sign(sd) * K.out * q * (0.15 + Math.random() * 1.2), up = K.up * q * (0.45 + Math.random() * 0.75), car = 0.5 + Math.random() * 0.24, hue = kind === 'smoke' ? 0.94 + Math.random() * 0.06 : 0.82 + Math.random() * 0.6; // 타이어 연기는 어디서나 흰색
      const v = [fz * o + fx * s.v * car + (Math.random() - 0.5), up, -fx * o + fz * s.v * car + (Math.random() - 0.5)]; emit(puff, at, v, 0.55 + Math.random() * 0.5, K.size * (0.55 + Math.random() * 0.6), s.off && kind === 'dirt' ? ground : K.puff, K.grav * 0.6, hue);
      for (let d = 0; d < K.drops; d++) emit(drop, at, [v[0] * (0.7 + Math.random() * 0.9) + Math.random() - 0.5, up * (0.9 + Math.random() * 0.7), v[2] * (0.7 + Math.random() * 0.9) + Math.random() - 0.5], 0.6 + Math.random() * 0.5, 0.6 + Math.random() * 1.1, K.drop, K.grav); }
    if (s.dmg >= 50 && Math.random() < dt * (14 + (s.dmg - 50) * 0.5)) { const f = 1.7, x = (Math.random() - 0.5) * 0.7; emit(puff, [s.x + Math.sin(s.h) * f + Math.cos(s.h) * x, s.y + 1, s.z + Math.cos(s.h) * f - Math.sin(s.h) * x], [Math.sin(s.h) * s.v * 0.72, 1.5 + Math.random(), Math.cos(s.h) * s.v * 0.72], 0.6 + Math.random() * 0.4, 0.35, '#f2f4f5', -0.5); } // 반 넘게 망가진 차의 보닛에서 나는 흰 연기
    step(puff, dt, 1.7); step(drop, dt, 0);
  };
}
