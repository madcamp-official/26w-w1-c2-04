// 달리는 느낌을 더하는 것들: 옆을 스치는 공기 줄기, 바닥의 타이어 자국, 부딪혀 튀는 파편과 날아가는 장애물.
import * as THREE from 'three';
import { hash } from './kit.js';

/** 공기 줄기. 세상에 떠 있는 티끌을 속도만큼 길게 늘인 것이라, 빨라질수록 저절로 길고 촘촘해 보인다 */
export function createStreaks(scene, color, quality = 1) {
  const N = Math.round(300 * quality), pos = new Float32Array(N * 12), seed = new Float32Array(N * 12), idx = [], B = new THREE.Vector3(34, 9, 46);
  for (let i = 0; i < N; i++) { const s = [hash(i, 1), hash(i, 2) ** 1.4, hash(i, 3)]; for (let k = 0; k < 4; k++) { pos.set([k & 1 ? 1 : -1, k & 2 ? 1 : 0, hash(i, 4)], (i * 4 + k) * 3); seed.set(s, (i * 4 + k) * 3); } const o = i * 4; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 3)); g.setIndex(idx);
  const u = { uAt: { value: new THREE.Vector3() }, uV: { value: new THREE.Vector3() }, uB: { value: B }, uA: { value: 0 }, uC: { value: new THREE.Color(color) } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 seed; uniform vec3 uAt, uV, uB; uniform float uA; varying float vA; varying float vE;
      void main() { vec3 p = uAt + mod(seed * uB - uAt, uB) - uB * 0.5; p.y = uAt.y + 0.25 + seed.y * uB.y; vec3 dir = normalize(uV + 1e-5), side = cross(vec3(0.0, 1.0, 0.0), dir);
        float off = abs(dot(p - uAt, side)), ahead = dot(p - uAt, dir); vec4 a = viewMatrix * vec4(p, 1.0), b = viewMatrix * vec4(p + uV * (0.6 + position.z * 0.8), 1.0), q = position.y > 0.5 ? b : a; vec2 d = normalize((b.xy / min(b.z, -0.5)) - (a.xy / min(a.z, -0.5)) + 1e-5);
        q.xy += vec2(-d.y, d.x) * position.x * (0.011 + position.z * 0.016); vE = position.y; vA = uA * smoothstep(2.2, 5.5, off + seed.y * 3.0) * smoothstep(-0.6, -4.0, max(a.z, b.z)) * smoothstep(24.0, 12.0, length(p - uAt)) * (0.35 + position.z * 0.65); if (max(a.z, b.z) > -0.6) q = vec4(0.0, 0.0, 9.0, 1.0); gl_Position = projectionMatrix * q; }`,
    fragmentShader: 'uniform vec3 uC; varying float vA, vE; void main() { gl_FragColor = vec4(uC, vA * sin(vE * 3.1416)); }' })); m.frustumCulled = false; m.renderOrder = 7; m.visible = false; scene.add(m);
  /** k 0~1: 세기 */
  return (s, k) => { m.visible = k > 0.02; if (!m.visible) return; u.uAt.value.set(s.x, s.y, s.z); const L = s.v * 0.034; u.uV.value.set(Math.sin(s.h) * L, 0, Math.cos(s.h) * L); u.uA.value = Math.min(1, k * 0.7); };
}

/** 미끄러질 때 뒷바퀴가 바닥에 남기는 자국. 오래된 것부터 지워 쓴다 */
export function createSkids(scene, mapId) {
  const N = 260, pos = new Float32Array(N * 2 * 12).fill(-999), al = new Float32Array(N * 2 * 4), idx = [], g = new THREE.BufferGeometry(); for (let i = 0; i < N * 2; i++) { const o = i * 4; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  const P = new THREE.BufferAttribute(pos, 3), A = new THREE.BufferAttribute(al, 1); g.setAttribute('position', P); g.setAttribute('al', A); g.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ color: { frozen: '#5d7385', wasteland: '#3a2416', jungle: '#1d130b' }[mapId] ?? '#0c0c0e', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -9, polygonOffsetUnits: -18 }); mat.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float al; varying float vAl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAl = al;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAl;').replace('#include <color_fragment>', 'diffuseColor.a *= vAl;'); };
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 3; scene.add(m); let n = 0, last = null;
  return s => {
    const k = s.air ? 0 : Math.max(Math.min(1, Math.abs(s.slide ?? s.drift ?? 0) * 1.2), (s.brk ?? 0) > 0.8 && s.v > 12 ? 0.55 : 0) * Math.min(1, Math.abs(s.v) / 7); if (k < 0.08) { last = null; return; }
    const fx = Math.sin(s.h), fz = Math.cos(s.h), at = [1, -1].map(d => { const x = s.x - fx * 1.4 + fz * 0.86 * d, z = s.z - fz * 1.4 - fx * 0.86 * d; return [x, s.y + 0.035 - (s.grade ?? 0) * 1.4, z]; }); if (!last) { last = { at, k }; return; } const dx = at[0][0] - last.at[0][0], dz = at[0][2] - last.at[0][2], L = Math.hypot(dx, dz); if (L < 0.35) return; if (L > 5) { last = { at, k }; return; }
    const w = 0.11, nx = -dz / L * w, nz = dx / L * w; at.forEach((p, i) => { const o = ((n % N) * 2 + i) * 4, q = last.edge?.[i] ?? [last.at[i][0] + nx, last.at[i][2] + nz, last.at[i][0] - nx, last.at[i][2] - nz]; pos.set([q[0], last.at[i][1], q[1], q[2], last.at[i][1], q[3], p[0] + nx, p[1], p[2] + nz, p[0] - nx, p[1], p[2] - nz], o * 3); al.set([last.k * 0.62, last.k * 0.62, k * 0.62, k * 0.62], o); });
    for (const [a, c] of [[P, 24], [A, 8]]) { a.clearUpdateRanges(); a.addUpdateRange((n % N) * c, c); a.needsUpdate = true; } last = { at, k, edge: at.map(p => [p[0] + nx, p[2] + nz, p[0] - nx, p[2] - nz]) }; n++;
  };
}

/** 부딪힌 자리에서 튀는 조각: 땅에 떨어져 튀고 구르다 멈춘다 */
export function createDebris(scene, floor) {
  const N = 90, geo = new THREE.IcosahedronGeometry(1, 0), P = geo.attributes.position; for (let i = 0; i < P.count; i++) { const k = 0.7 + hash(Math.round(P.getX(i) * 9), Math.round(P.getY(i) * 9 + P.getZ(i) * 31)) * 0.6; P.setXYZ(i, P.getX(i) * k, P.getY(i) * k * 0.7, P.getZ(i) * k); } geo.computeVertexNormals();
  const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.85 }), N), O = new THREE.Object3D(), C = new THREE.Color(), list = Array.from({ length: N }, () => ({ life: 0 })); m.frustumCulled = false; m.castShadow = true; m.setColorAt(0, C.set('#fff')); m.visible = false; scene.add(m); let at = 0, live = 0; O.scale.setScalar(0.0001); O.updateMatrix(); for (let i = 0; i < N; i++) m.setMatrixAt(i, O.matrix);
  return {
    /** v: 날아가는 쪽 속도, thin이면 나뭇조각처럼 길쭉하다 */
    burst(x, y, z, colors, { n = 16, v = [0, 0], size = 0.12, thin = 1, up = 4 } = {}) { for (let i = 0; i < n; i++) { const k = at++ % N, a = Math.random() * 6.28, r = Math.random() * 3; Object.assign(list[k], { x: x + Math.cos(a) * 0.5, y: y + 0.3 + Math.random() * 0.8, z: z + Math.sin(a) * 0.5, vx: v[0] * (0.35 + Math.random() * 0.6) + Math.cos(a) * r, vy: up * (0.4 + Math.random()), vz: v[1] * (0.35 + Math.random() * 0.6) + Math.sin(a) * r, rx: a, rz: r, sx: Math.random() * 14 - 7, sz: Math.random() * 14 - 7, life: 2.2 + Math.random(), s: size * (0.35 + Math.random() ** 2 * 1.6), thin }); m.setColorAt(k, C.set(colors[i % colors.length]).multiplyScalar(0.75 + Math.random() * 0.4)); } m.instanceColor.needsUpdate = true; live = 3.4; },
    update(dt) { m.visible = live > 0; if (!m.visible) return; live -= dt; list.forEach((p, i) => { if (p.life <= 0) return; p.life -= dt; p.vy -= 11 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const f = floor(p.x, p.z, p.y) + p.s * 0.5; if (p.y < f) { p.y = f; p.vy = Math.abs(p.vy) > 1 ? -p.vy * 0.36 : 0; const k = 0.62; p.vx *= k; p.vz *= k; p.sx *= k; p.sz *= k; } p.rx += p.sx * dt; p.rz += p.sz * dt; O.position.set(p.x, p.y, p.z); O.rotation.set(p.rx, i, p.rz); const s = p.s * Math.min(1, Math.max(0.001, p.life * 2)); O.scale.set(s, s, s * p.thin); O.updateMatrix(); m.setMatrixAt(i, O.matrix); }); m.instanceMatrix.needsUpdate = true; },
  };
}

/** 부딪힌 장애물이 어떻게 움직이는가. [남는 속도 비율, 튀어 오르는 세기, 반지름, 조각 색, 조각 모양] */
const TOSS = {
  rock: [0.34, 1.6, 0.9, ['#8c7a6c', '#6e6259'], {}], iceblock: [0.3, 1.4, 0.8, ['#dff3fb', '#b5dced'], { n: 26, size: 0.16 }], log: [0.3, 1.5, 0.45, ['#7a5a3c', '#a98860'], { thin: 4, size: 0.07 }], stump: [0.22, 1.2, 0.5, ['#7a5a3c', '#a98860'], { thin: 4, size: 0.07 }], totem: [0.26, 1.5, 0.5, ['#8d8f7c'], {}], barricade: [0.28, 1, 0.45, ['#b9b7b0'], {}], wreck: [0.2, 0.9, 0.7, ['#6d4327'], {}],
  cone: [0.95, 4.2, 0.25, [], { n: 0 }], crate: [0.6, 3, 0.6, ['#a57f52', '#c9a777'], { n: 26, thin: 5, size: 0.08 }], barrel: [0.8, 3, 0.45, [], { n: 0 }], tyres: [0.7, 3.2, 0.5, [], { n: 0 }], scooter: [0.55, 2, 0.4, ['#c9d2d8', '#22262a'], { n: 10, size: 0.07 }], bike: [0.6, 2.4, 0.35, ['#c9d2d8'], { n: 6, size: 0.05 }],
};
const SNOW = new Set(['drift', 'snowman']);
/** 차에 부딪힌 장애물을 밀려난 쪽으로 튀기고 굴린다. 멈춘 자리에 그대로 남는다. h: world.obstacles의 한 칸 */
export function toss(h, s, debris, half) {
  const fx = Math.sin(s.h), fz = Math.cos(s.h), v = Math.max(9, Math.abs(s.v) * 1.5), side = Math.sign(h.d || 1) * (3.2 + Math.random() * 1.6), T = TOSS[h.type]; // 길 가운데에 남지 않게 도로 바깥쪽으로 흐른다
  if (SNOW.has(h.type)) { debris.burst(h.g.position.x, h.y, h.g.position.z, ['#ffffff', '#e9f2f8'], { n: 42, v: [fx * v * 0.7, fz * v * 0.7], size: 0.2, up: 5 }); return { gone: true }; }
  const [k, up, r, colors, opt] = T ?? TOSS.crate, sx = -Math.cos(h.h) * side, sz = Math.sin(h.h) * side; if (opt.n !== 0) debris.burst(h.g.position.x, h.y, h.g.position.z, colors, { v: [fx * v * 0.6, fz * v * 0.6], ...opt }); void half;
  return { vx: fx * v * k + sx, vy: up * (0.8 + Math.random() * 0.4), vz: fz * v * k + sz, r, spin: new THREE.Vector3(), hard: !!T && k < 0.5, t: 0 };
}
const AX = new THREE.Vector3(), DQ = new THREE.Quaternion();
export function tumble(h, dt, floor) {
  const f = h.fly; if (f.gone || f.rest) return; f.t += dt; f.vy -= 12 * dt; const p = h.g.position; p.x += f.vx * dt; p.y += f.vy * dt; p.z += f.vz * dt; const y = floor(p.x, p.z, p.y); let on = false;
  if (p.y < y) { p.y = y; on = true; f.vy = f.vy < -1.4 ? -f.vy * (f.hard ? 0.2 : 0.42) : 0; const k = Math.exp(-dt * (f.hard ? 2.6 : 1.7)) * (f.vy ? 0.85 : 1); f.vx *= k; f.vz *= k; }
  const sp = Math.hypot(f.vx, f.vz); if (on && sp < 0.25 && !f.vy || f.t > 7) { f.rest = true; return; } // 구르는 축은 움직이는 방향에 수직이다
  AX.set(f.vz, 0, -f.vx).normalize(); DQ.setFromAxisAngle(AX, Math.min(0.5, sp / f.r * dt * (on ? 0.8 : 0.55))); h.g.quaternion.premultiply(DQ);
}
