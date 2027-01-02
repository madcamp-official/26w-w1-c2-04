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
  if (pts) { pts.frustumCulled = false; scene.add(pts); }
  const seeds = pos.slice(); let gust = 0;
  // 돌풍이 불면 하늘도 흙먼지나 눈보라 색으로 덮는다
  const veil = cfg.gust ? new THREE.Mesh(new THREE.SphereGeometry(1400, 24, 12), new THREE.MeshBasicMaterial({ color: cfg.fog, transparent: true, opacity: 0, side: THREE.BackSide, depthWrite: false, fog: false })) : null;
  if (veil) { veil.frustumCulled = false; veil.renderOrder = -1; veil.visible = false; scene.add(veil); }
  return {
    get gust() { return gust; },
    update(dt, t, cam) {
      const G = cfg.gust; gust = 0;
      if (G) { const u = t % G.period - (G.period - G.length); gust = u > 0 ? Math.sin(u / G.length * Math.PI) : 0; scene.fog.near = cfg.near + (G.near - cfg.near) * gust; scene.fog.far = cfg.far + (G.far - cfg.far) * gust; }
      if (veil) { veil.visible = gust > 0.01; veil.material.opacity = gust * 0.9; veil.position.copy(cam); }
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
/** 바퀴가 일으키는 먼지, 눈, 진흙, 물보라 */
export function createSpray(scene, quality = 1) {
  const N = Math.round(64 * quality), pos = new Float32Array(N * 3).fill(-999), col = new Float32Array(N * 3), vel = Array.from({ length: N }, () => [0, 0, 0, 0]), g = new THREE.BufferGeometry(); let i = 0, acc = 0; const C = new THREE.Color();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.15, map: softParticle(), vertexColors: true, transparent: true, opacity: 0.34, depthWrite: false })); p.frustumCulled = false; scene.add(p);
  const COLORS = { sand: '#c9986a', dirt: '#8f7355', snow: '#f4f8fb', ice: '#dbe7ee', mud: '#54402b', water: '#b9cfcb', broken: '#a8896f' };
  return (s, dt, ground) => {
    const c = s.drift && !COLORS[s.surface] ? '#d4d4d2' : COLORS[s.surface] ?? (s.off ? ground : Math.abs(s.lat ?? 0) > 2 ? '#d9d9d2' : null); acc += c && !s.air ? Math.abs(s.v) * dt * (s.drift ? 3 : 1.3) : 0;
    while (acc > 1) { acc--; i = (i + 1) % N; const sd = i % 2 ? 0.9 : -0.9, fx = Math.sin(s.h), fz = Math.cos(s.h); pos.set([s.x - fx * 1.6 + fz * sd, s.y + 0.2, s.z - fz * 1.6 - fx * sd], i * 3); C.set(c); col.set([C.r, C.g, C.b], i * 3); vel[i] = [-fx * 1.5 + Math.random() * 2 - 1, 1.5 + Math.random() * 2, -fz * 1.5 + Math.random() * 2 - 1, 0.6]; }
    for (let k = 0; k < N; k++) { const v = vel[k]; if (v[3] <= 0) { pos[k * 3 + 1] = -999; continue; } v[3] -= dt; v[1] -= 5 * dt; for (let a = 0; a < 3; a++) pos[k * 3 + a] += v[a] * dt; }
    g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
  };
}
