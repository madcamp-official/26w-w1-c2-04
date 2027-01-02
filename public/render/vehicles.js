// 차량 외형. 물리 크기는 모두 같고 모양만 다르다. 로컬 +z가 앞.
import * as THREE from 'three';
import { Geo } from './kit.js';

const D = '#1c2422', GL = '#8fb9c4', CR = '#f5e8cd';
const SHAPES = {
  sedan: { r: 0.36, w: 0.26, z: 1.35, x: 0.88, body: (g, c, c2) => g.box(1.82, 0.5, 4.4, c, 0, 0.66).box(1.84, 0.14, 4.42, c2, 0, 0.5).box(1.58, 0.26, 2.5, GL, 0, 1.03, -0.25).box(1.44, 0.3, 1.9, GL, 0, 1.27, -0.3).box(1.42, 0.08, 1.7, c, 0, 1.45, -0.3).box(0.06, 0.5, 2, c, 0.74, 1.15, -0.3).box(0.06, 0.5, 2, c, -0.74, 1.15, -0.3)
    .box(0.9, 0.16, 0.06, D, 0, 0.62, 2.21).box(0.44, 0.16, 0.08, '#fff8dc', 0.62, 0.78, 2.19).box(0.44, 0.16, 0.08, '#fff8dc', -0.62, 0.78, 2.19).box(0.2, 0.14, 0.24, c, 0.98, 1.05, 0.7).box(0.2, 0.14, 0.24, c, -0.98, 1.05, 0.7).box(0.6, 0.16, 0.05, CR, 0, 0.66, -2.22) },
  buggy: { r: 0.52, w: 0.42, z: 1.5, x: 1.02, body: (g, c, c2) => { g.box(1.3, 0.4, 3.6, c, 0, 0.85).box(0.9, 0.3, 1.1, c, 0, 1.02, 1.7, 0.18).box(1.5, 0.12, 2.2, '#6d4a34', 0, 0.62, 0).box(0.9, 0.5, 0.8, D, 0, 1.15, -1.5).cyl(0.12, 0.12, 0.9, '#8d8f88', 0.42, 1.55, -1.7, [-0.3, 0, 0], 6).cyl(0.12, 0.12, 0.9, '#8d8f88', -0.42, 1.55, -1.7, [-0.3, 0, 0], 6);
    for (const s of [-1, 1]) g.box(0.1, 1.2, 0.1, c2, s * 0.68, 1.55, 0.75, 0.35).box(0.1, 1.2, 0.1, c2, s * 0.68, 1.55, -0.8, -0.2).box(0.1, 0.1, 1.5, c2, s * 0.68, 2.1, -0.1).box(0.1, 0.1, 1.7, c2, s * 0.8, 1.1, 0).cyl(0.17, 0.17, 0.12, '#fff3c0', s * 0.35, 2.25, 0.55, [1.57, 0, 0], 8).box(0.5, 0.5, 0.45, '#3a302a', s * 0.33, 1.25, -0.35);
    return g.box(1.4, 0.1, 0.1, c2, 0, 2.1, 0.6).box(1.4, 0.1, 0.1, c2, 0, 2.1, -0.85).box(1.3, 0.08, 1.2, c, 0, 2.17, -0.15).box(1.7, 0.14, 0.14, '#8d8f88', 0, 0.75, 2.3).box(0.5, 0.3, 0.1, CR, 0, 1.25, 1.4, -0.9); } },
  rally: { r: 0.38, w: 0.3, z: 1.3, x: 0.9, body: (g, c, c2) => { g.box(1.85, 0.55, 4.1, c, 0, 0.68).box(1.87, 0.18, 4.12, c2, 0, 0.56).box(1.55, 0.52, 1.95, GL, 0, 1.2, -0.25).box(1.58, 0.1, 1.75, c, 0, 1.5, -0.25).box(0.5, 0.03, 1.25, c2, 0, 0.97, 1.35).box(0.5, 0.03, 1.7, c2, 0, 1.57, -0.25).box(1.8, 0.1, 0.45, c2, 0, 1.55, -1.95).box(0.1, 0.55, 0.3, D, 0.75, 1.25, -1.9).box(0.1, 0.55, 0.3, D, -0.75, 1.25, -1.9).box(0.6, 0.18, 0.5, D, 0, 1.65, 0.25);
    for (let i = 0; i < 4; i++) g.cyl(0.15, 0.15, 0.12, '#fff3c0', -0.57 + i * 0.38, 0.98, 2.05, [1.57, 0, 0], 8); return g.box(2, 0.3, 0.9, c, 0, 0.72, 1.3).box(2, 0.3, 0.9, c, 0, 0.72, -1.3).box(0.5, 0.35, 0.04, CR, 0.95, 0.8, 0).box(0.04, 0.4, 0.7, CR, 0.95, 0.8, 0).box(0.04, 0.4, 0.7, CR, -0.95, 0.8, 0); } },
  jeep: { r: 0.48, w: 0.36, z: 1.35, x: 0.95, body: (g, c, c2) => { g.box(1.75, 0.6, 3.9, c, 0, 0.95).box(1.5, 0.28, 1.3, c, 0, 1.36, 1.2).box(1.6, 0.6, 0.08, GL, 0, 1.75, 0.5, -0.12).box(1.7, 0.09, 2.1, c2, 0, 2.15, -0.65).box(2.15, 0.14, 1.1, D, 0, 1.05, 1.35).box(2.15, 0.14, 1.1, D, 0, 1.05, -1.35).box(0.14, 0.9, 0.05, D, 0, 1.15, 1.97).box(1.2, 0.5, 0.06, D, 0, 1.15, 1.96);
    for (let i = 0; i < 5; i++) g.box(0.1, 0.44, 0.08, CR, -0.4 + i * 0.2, 1.15, 1.98); for (const s of [-1, 1]) g.cyl(0.17, 0.17, 0.1, '#fff3c0', s * 0.68, 1.2, 1.98, [1.57, 0, 0], 8).box(0.09, 0.9, 0.09, c2, s * 0.78, 1.7, -1.65).box(0.09, 0.9, 0.09, c2, s * 0.78, 1.7, 0.42, -0.12);
    return g.cyl(0.46, 0.46, 0.3, D, 0, 1.25, -2.1, [1.57, 0, 0], 10).box(1.9, 0.2, 0.2, '#4b5556', 0, 0.72, 2.1).cyl(0.06, 0.06, 1.3, D, 0.95, 2, 0.35, [0, 0, 0], 5).box(1.2, 0.35, 0.9, '#8a6840', 0, 2.38, -0.8); } },
};
export function buildCar(type, color, { ghost = false, second = '#f5e8cd' } = {}) {
  const S = SHAPES[type] ?? SHAPES.rally, g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, ...(ghost ? { transparent: true, opacity: 0.35, depthWrite: false } : {}) });
  const body = S.body(new Geo(), color, second).mesh(mat, { cast: !ghost }); g.add(body);
  const tail = new THREE.MeshBasicMaterial({ color: '#7a1c10', transparent: ghost, opacity: ghost ? 0.35 : 1 });
  for (const s of [-1, 1]) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.08), tail); t.position.set(s * 0.64, type === 'sedan' ? 0.78 : 0.95, type === 'sedan' ? -2.22 : -2.06); g.add(t); }
  const wg = new Geo().cyl(S.r, S.r, S.w, D, 0, 0, 0, [0, 0, 1.5708], 14).box(S.w + 0.03, S.r * 0.3, S.r * 1.2, CR).box(S.w + 0.03, S.r * 1.2, S.r * 0.3, CR).build();
  const wheels = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, z]) => { const w = new THREE.Group(), spin = new THREE.Mesh(wg, mat); spin.castShadow = !ghost; w.add(spin); w.position.set(x * S.x, S.r, z * S.z); g.add(w); return { w, spin, r: S.r }; });
  return { g, body, wheels, tail };
}
/** 상태(위치, 자세, 조향)를 차량 모델에 반영한다 */
export function poseCar(car, s, dt) {
  const k = Math.min(1, dt * 10), slope = s.air ? Math.atan2(s.vy ?? 0, Math.max(6, Math.abs(s.v))) * 0.6 : Math.atan(s.grade ?? 0);
  car.g.position.set(s.x, s.y, s.z); car.g.rotation.order = 'YXZ'; car.g.rotation.y = s.h;
  car.g.rotation.x += (-slope - car.g.rotation.x) * k;
  car.body.rotation.z += (-(s.steer ?? 0) * Math.min(1, Math.abs(s.v) / 20) * 0.06 - car.body.rotation.z) * k;
  car.body.rotation.x += ((s.brk ?? 0) * Math.min(1, Math.abs(s.v) / 12) * 0.03 - car.body.rotation.x) * k;
  car.wheels.forEach(({ w, spin, r }, i) => { if (i < 2) w.rotation.y = -(s.steer ?? 0) * 0.45; spin.rotation.x += s.v * dt / r; });
  car.tail.color.set((s.brk ?? 0) > 0.1 ? '#ff3a1c' : '#7a1c10');
}
