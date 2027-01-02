// 완주 시네마틱. 같은 안무를 실제 맵(네비게이터, 솔로)과 작은 무대(핸들, 페달, 운전자)에서 함께 쓴다.
// t초 뒤에 차가 결승선에서 얼마나 갔고(along) 얼마나 틀어졌는지(yaw), 카메라가 차의 어느 쪽에 있는지를 정한다.
import * as THREE from 'three';
import { softParticle } from './materials.js';

export const CINE = 6.4;
const s01 = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

/** 차의 움직임: 느린 화면으로 결승선을 지나 → 옆으로 미끄러지며 멈춘다 */
export function coast(t, room = 34) {
  const far = Math.min(room, 31), slow = -9 + t * 8.2, a = t < 1.55 ? slow : 3.7 + (far - 3.7) * (1 - Math.exp(-(t - 1.55) * 1.35)), spin = s01(1.75, 3.5, t) * 1.95;
  return { along: a, yaw: spin, v: t < 1.55 ? 14 : (far - 3.7) * 1.35 * Math.exp(-(t - 1.55) * 1.35), drift: t > 1.7 && t < 3.7 };
}
/** 카메라: 결승선 옆 낮은 자리 → 차를 돌아 오르기 → 앞모습 */
export function shoot(camera, t, car, line, calm) {
  const at = (o, f, r, y) => new THREE.Vector3(o.x + Math.sin(o.h) * f - Math.cos(o.h) * r, o.y + y, o.z + Math.cos(o.h) * f + Math.sin(o.h) * r), body = new THREE.Vector3(car.x, car.y + 0.75, car.z);
  let pos, look, fov;
  if (t < 1.55) { pos = at(line, 7.5 - t * 0.9, 4.3 - t * 0.35, 0.42 + t * 0.12); look = body.clone().lerp(at(line, 0, 0, 1.6), 0.25); fov = 40 - t * 5; }
  else if (t < 3.9) { const k = (t - 1.55) / 2.35, e = k * k * (3 - 2 * k), a = line.h + 2.55 - e * 2.3, D = 10.5 - e * 3.4; pos = new THREE.Vector3(car.x + Math.sin(a) * D, car.y + 4.6 - e * 3.5, car.z + Math.cos(a) * D); look = body; fov = 52 - e * 8; }
  else { const k = t - 3.9, a = car.h + 0.62 - (calm ? 0 : k * 0.1), D = 6.6 - Math.min(1.2, k * 0.34); pos = new THREE.Vector3(car.x + Math.sin(a) * D, car.y + 0.92 + k * 0.05, car.z + Math.cos(a) * D); look = body.clone().add(new THREE.Vector3(0, 0.12, 0)); fov = 36; }
  camera.position.copy(pos); camera.lookAt(look); if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
/** 결승선 양쪽의 불꽃 분수와 색종이 */
export function party(scene, line, half) {
  const N = 520, pos = new Float32Array(N * 3).fill(-999), col = new Float32Array(N * 3), g = new THREE.BufferGeometry(), C = new THREE.Color(), seed = Array.from({ length: N }, () => [Math.random(), Math.random(), Math.random(), Math.random()]);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const spark = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.34, map: softParticle(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); spark.frustumCulled = false; spark.renderOrder = 8; scene.add(spark);
  const M = 260, paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.2), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.4, metalness: 0.25 }), M), O = new THREE.Object3D(), K = ['#ff6b2c', '#ffd25a', '#f6f1e6', '#39b6ff', '#e0402c', '#3ed6a0']; paper.frustumCulled = false; scene.add(paper); for (let i = 0; i < M; i++) paper.setColorAt(i, C.set(K[i % 6]));
  // 불꽃의 빛은 바닥과 기둥에 겹쳐 그린다. 광원을 더하면 장면의 모든 셰이더를 다시 만들어야 해서 완주 순간에 몇 초씩 멈춘다
  const soft = softParticle(), glare = new THREE.SpriteMaterial({ map: soft, color: '#ff9a3c', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), pool = new THREE.MeshBasicMaterial({ map: soft, color: '#ff8a2c', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -14, polygonOffsetUnits: -28 }), disc = new THREE.PlaneGeometry(15, 15).rotateX(-Math.PI / 2);
  const lamp = [-1, 1].flatMap(s => { const x = line.x - Math.cos(line.h) * s * half, z = line.z + Math.sin(line.h) * s * half, a = new THREE.Sprite(glare), b = new THREE.Mesh(disc, pool); a.position.set(x, line.y + 2, z); a.scale.setScalar(7); a.renderOrder = 8; b.position.set(x, line.y + 0.06, z); b.renderOrder = 7; scene.add(a, b); return [a, b]; }), all = [spark, paper, ...lamp]; for (const o of all) o.visible = false;
  const R = (f, r) => [line.x + Math.sin(line.h) * f - Math.cos(line.h) * r, line.z + Math.cos(line.h) * f + Math.sin(line.h) * r];
  return {
    hide() { for (const o of all) o.visible = false; },
    update(t, car) {
      for (const o of all) o.visible = true; const on = t > 0.25 && t < 5.4 ? 1 : 0;
      for (let i = 0; i < N; i++) { const q = seed[i], L = 0.7 + q[0] * 0.7, k = ((t * 1.1 + q[1] * 9) % L) / L, u = k * L, side = i % 2 ? 1 : -1, sp = 7 + q[2] * 5, [x, z] = R((q[3] - 0.5) * 3.2 * u, side * (half - 0.4) + (q[0] - 0.5) * 2.6 * u); pos.set(on ? [x, line.y + 0.3 + sp * u - 6.5 * u * u, z] : [0, -999, 0], i * 3); C.setHSL(0.09 + q[2] * 0.05, 1, 0.62 - k * 0.3).multiplyScalar(1.6 * (1 - k)); col.set([C.r, C.g, C.b], i * 3); }
      g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true; const k = on * (0.75 + Math.sin(t * 41) * 0.16 + Math.sin(t * 67) * 0.09); glare.opacity = k * 0.5; pool.opacity = k * 0.42;
      const u0 = t - 1.5; paper.visible = u0 > 0; if (u0 > 0) { for (let i = 0; i < M; i++) { const a = i * 2.399, r = 1 + (i % 29) / 29 * 9, u = u0 - (i % 17) * 0.07, h = Math.max(0.03, 7.5 + (i % 13) * 0.35 - Math.max(0, u) * 1.75); O.position.set(car.x + Math.cos(a) * r + Math.sin(u * 2 + i) * 0.35, car.y + (u < 0 ? -9 : h), car.z + Math.sin(a) * r + Math.cos(u * 1.7 + i) * 0.35); O.rotation.set(h > 0.05 ? u * 5 + i : 1.57, i, h > 0.05 ? u * 3.4 : 0); O.updateMatrix(); paper.setMatrixAt(i, O.matrix); } paper.instanceMatrix.needsUpdate = true; }
    },
    dispose() { scene.remove(...all); g.dispose(); disc.dispose(); glare.dispose(); pool.dispose(); soft.dispose(); spark.material.map.dispose(); spark.material.dispose(); paper.geometry.dispose(); paper.material.dispose(); paper.dispose(); },
  };
}
