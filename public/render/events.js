// 맵 이벤트의 그림. 위치와 시각은 모두 shared/events.js의 pieces()에서 온다. 서버가 부딪혔다고 보는 자리와 늘 같다.
import * as THREE from 'three';
import { pieces } from '/shared/events.js';
import { hash } from './kit.js';
import { softParticle } from './materials.js';
import { mergeGeometries } from '/vendor/jsm/utils/BufferGeometryUtils.js';
import { animal } from './wildlife.js';
import { place } from './blockers.js';

/** 한 번에 하나만 벌어지므로 한 벌만 만들어 두고 자리를 옮겨 쓴다. update(h)의 h는 { ...계획, i, t, mask }거나 없음 */
export function createEvents({ root, track, mats, gridY }) {
  const g = new THREE.Group(), id = track.id, main = track.main, hitT = []; g.visible = false; root.add(g); let key = -1;
  const at = (s, d) => { const q = track.at(0, s, d); return Math.abs(d) > main.wall ? { ...q, y: gridY(q.x, q.z) } : q; };
  // 뿌연 먼지와 눈보라. 시각만으로 정해지는 덩어리라 리플레이를 감아도 그대로 나온다
  const soft = mats.keep(softParticle()), puffs = Array.from({ length: id === 'frozen' ? 22 : id === 'wasteland' ? 8 : 0 }, () => { const s = new THREE.Sprite(mats.keep(new THREE.SpriteMaterial({ map: soft, color: id === 'frozen' ? '#ffffff' : id === 'wasteland' ? '#c98f62' : '#d8c27a', transparent: true, depthWrite: false }))); s.visible = false; g.add(s); return s; });
  const puff = (i, x, y, z, size, a) => { const s = puffs[i % puffs.length]; s.visible = a > 0.01; s.position.set(x, y, z); s.scale.setScalar(size); s.material.opacity = a; };
  const draw = { frozen: snow, jungle: fruit, wasteland: rocks, kaist: robots }[id]();

  function snow() {
    const N = 300, geo = new THREE.SphereGeometry(1, 14, 10), P = geo.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = 0.86 + Math.sin(x * 4.1 + y * 2.3) * 0.09 + Math.sin(z * 5.3 - y * 3.7) * 0.08 + Math.sin(x * 9.7 + z * 8.1 + y * 7) * 0.05; P.setXYZ(i, x * k, y * k, z * k); } geo.computeVertexNormals();
    const m = new THREE.InstancedMesh(geo, mats.keep(new THREE.MeshStandardMaterial({ color: '#f3f8fc', roughness: 0.95, envMapIntensity: 0.9 })), N), O = new THREE.Object3D(); m.frustumCulled = false; m.castShadow = true; g.add(m);
    const FAR = 34, E = main.half + 4, span = 2 * E + FAR + 7;
    return (h, t) => {
      const [p] = pieces(h, t, main), front = t < 4.7 ? -E - FAR + FAR * Math.max(0, (t - 1.4) / 3.3) : p.b < E ? p.b : E + 7, tail = p.a > -E ? (p.a >= E ? E + 7 : p.a) : t > 6.6 ? -E - FAR * (1 - (t - 6.6)) : -E - FAR;
      for (let i = 0; i < N; i++) {
        const k = (hash(i, 1) + t * 0.55) % 1, c = -E - FAR + span * k, on = t > 1.4 && c < front && c > tail, s = h.s + hash(i, 2) * h.len, size = on ? (0.45 + hash(i, 3) ** 2 * 1.9) * Math.min(1, (front - c) / 2 + 0.35) : 0, q = at(s, h.side * c);
        O.position.set(q.x, q.y + size * 0.45 + Math.abs(Math.sin(t * 7 + i)) * 0.5 * (1 - hash(i, 4)) + hash(i, 5) ** 2 * 1.9, q.z); O.rotation.set(t * 5 + i, i, t * 4); O.scale.setScalar(size || 0.0001); O.updateMatrix(); m.setMatrixAt(i, O.matrix);
      }
      m.instanceMatrix.needsUpdate = true;
      puffs.forEach((_, i) => { const k = (hash(i, 7) + t * 0.5) % 1, c = tail + (Math.max(tail, front) - tail) * (1 - k * k), q = at(h.s + (i + 0.5) / puffs.length * h.len, h.side * c); puff(i, q.x, q.y + 1.8 + k * 3.4, q.z, 6 + k * 8, t > 1.4 && front > tail ? 0.6 * (1 - k) : 0); });
    };
  }
  function fruit() {
    // 송이와 으깨진 자국을 각각 한 번에 그린다
    const paint = (q, c) => { const C = new THREE.Color(c), n = q.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([C.r, C.g, C.b], i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); return q; }, M4 = new THREE.Matrix4(), E = new THREE.Euler(), parts = [];
    for (let k = 0; k < 4; k++) { M4.makeRotationFromEuler(E.set((k - 1.5) * 0.22, 0, 0.6)).setPosition(-0.1, 0.05, (k - 1.5) * 0.13); parts.push(paint(new THREE.TorusGeometry(0.42, 0.1, 7, 9, 1.9), '#f2c22c').applyMatrix4(M4), paint(new THREE.SphereGeometry(0.06, 6, 5).translate(0.42, 0, 0), '#4a3413').applyMatrix4(M4)); }
    const spill = new THREE.CircleGeometry(0.85, 18), SP = spill.attributes.position; for (let i = 1; i < SP.count; i++) { const k = 0.72 + hash(i % 18, 5) * 0.5; SP.setXY(i, SP.getX(i) * k, SP.getY(i) * k); } spill.rotateX(-Math.PI / 2).translate(0, 0.04, 0);
    const bunch = new THREE.InstancedMesh(mergeGeometries(parts), mats.keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: '#3a2b00' })), 6), stain = new THREE.InstancedMesh(spill, mats.keep(new THREE.MeshStandardMaterial({ color: '#f6dd86', roughness: 0.35, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })), 6), O = new THREE.Object3D(); for (const m of [bunch, stain]) { m.frustumCulled = false; g.add(m); } bunch.castShadow = true;
    const A = animal(mats, 'macaque', { feet: 2, own: true }), monkeys = Array.from({ length: 4 }, () => { const o = new THREE.Group(); o.scale.setScalar(2.1); g.add(o); A.parts.then(ps => ps.forEach(p => { o.add(new THREE.Mesh(p.geo, p.mat)); })); return o; });
    return (h, t) => {
      A.set(t, 0.4);
      pieces(h, t, main).forEach((p, i) => {
        const side = p.d ? Math.sign(p.d) : h.side, from = at(p.s + (i % 2 ? 2.2 : -1.2), side * (main.half + 0.9)), to = at(p.s, p.d), k = p.from, gone = h.mask >> i & 1, M = monkeys[i], jump = Math.max(0, Math.sin(Math.min(1, Math.max(0, (t - p.land + 1.35) / 0.5)) * Math.PI));
        if (M) { M.position.set(from.x, from.y + jump * 0.8, from.z); M.rotation.y = Math.atan2(to.x - from.x, to.z - from.z); }
        O.position.set(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k + (1 - k) * 1.5 + Math.sin(k * Math.PI) * 3.2, from.z + (to.z - from.z) * k); O.rotation.set(-Math.atan(to.grade ?? 0) + (k < 1 ? t * 9 : 0), to.h + i * 1.3, 0, 'YXZ'); O.scale.setScalar(t > p.land - 1.1 && !gone ? (k < 1 ? 1.9 : 1.5) : 0.0001); O.updateMatrix(); bunch.setMatrixAt(i, O.matrix);
        O.position.set(to.x, to.y, to.z); O.rotation.set(-Math.atan(to.grade ?? 0), to.h, 0, 'YXZ'); O.scale.setScalar(k >= 1 ? Math.min(1, 0.4 + (t - p.land) * 5) * (gone ? 1.25 : 1) : 0.0001); O.updateMatrix(); stain.setMatrixAt(i, O.matrix);
      });
      bunch.instanceMatrix.needsUpdate = stain.instanceMatrix.needsUpdate = true;
    };
  }
  function rocks() {
    const dark = mats.keep(new THREE.MeshBasicMaterial({ map: soft, color: '#000000', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })), flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), list = Array.from({ length: 4 }, (_, i) => { const o = new THREE.Group(), s = new THREE.Mesh(flat, dark.clone()); mats.keep(s.material); place(mats, o, ['namaqualand_boulder_03', 'namaqualand_boulder_06'][i % 2], 2.3, { tint: '#ffd9bd' }); o.scale.set(1, i % 2 ? 1.9 : 2.3, 1.15); g.add(o, s); return { o, s }; });
    // 비탈에서 먼저 굴러 내리는 잔돌
    const bits = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.16), mats.keep(new THREE.MeshStandardMaterial({ color: '#8d4f31', roughness: 1 })), 40), O = new THREE.Object3D(); bits.frustumCulled = false; g.add(bits);
    return (h, t) => {
      pieces(h, t, main).forEach((p, i) => {
        const q = at(p.s, p.d), { o, s } = list[i], gone = h.mask >> i & 1, age = t - p.land, grow = Math.min(1, Math.max(0, (t - 0.3) / (p.land - 0.3)));
        o.visible = p.from > 0 && !gone; o.position.set(q.x, q.y - 0.25 + p.y * p.y * 30 + (age > 0 && age < 0.3 ? Math.sin(age / 0.3 * Math.PI) * 0.35 : 0), q.z); o.rotation.set(p.y * 3, i * 1.7, p.y * 2);
        s.visible = !gone; s.position.set(q.x, q.y + 0.05, q.z); s.scale.setScalar(2 + grow * 4); s.material.opacity = 0.2 + grow * 0.65;
        for (let j = 0; j < 2; j++) { const late = gone ? t - (hitT[i] ?? t) : age, a = j * 3.1 + i, r = 1 + late * 2.6; puff(i * 2 + j, q.x + Math.cos(a) * r, q.y + 0.7 + late * 0.9, q.z + Math.sin(a) * r, 3 + late * 2.4, late > 0 && late < 1.3 ? 0.75 * (1 - late / 1.3) : 0); }
      });
      for (let i = 0; i < 40; i++) { const k = (t * 0.8 + hash(i, 1)) % 1, side = i % 2 ? 1 : -1, q = at(h.s + hash(i, 2) * h.len, side * (main.wall + 2.5 - k * (3.5 + hash(i, 3) * 3))); O.position.set(q.x, q.y + 0.15 + (1 - k) ** 2 * 5 + Math.abs(Math.sin(k * 14)) * 0.5 * (1 - k), q.z); O.rotation.set(t * 9 + i, i, 0); O.scale.setScalar(t < 5 ? 0.6 + hash(i, 4) * 1.5 : 0.0001); O.updateMatrix(); bits.setMatrixAt(i, O.matrix); } bits.instanceMatrix.needsUpdate = true;
    };
  }
  function robots() {
    const lamp = mats.keep(new THREE.MeshStandardMaterial({ color: '#ff7a1c', emissive: '#ff7a1c', emissiveIntensity: 2 })), list = Array.from({ length: 6 }, () => { const o = new THREE.Group(), in_ = new THREE.Group(); place(mats, in_, 'robot', 1.5); const l = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), lamp); l.position.set(0, 1.55, 0); in_.add(l); o.add(in_); g.add(o); return { o, in_ }; });
    return (h, t) => {
      lamp.emissiveIntensity = Math.sin(t * 9) > 0 ? 3 : 0.4;
      pieces(h, t, main).forEach((p, i) => {
        const q = at(p.s, p.d), { o, in_ } = list[i], late = h.mask >> i & 1 ? Math.max(0, t - (hitT[i] ?? t - 9)) : 0;
        o.position.set(q.x + Math.sin(q.h) * late * 6, q.y + Math.max(0, late * 5 - late * late * 6), q.z + Math.cos(q.h) * late * 6); o.visible = late < 1.6; in_.rotation.set(late * 7, 0, late * 4); if (!late) o.rotation.y = p.way < 0 ? q.h + Math.PI : p.way > 0 ? q.h : q.h - h.side * Math.PI / 2;
        if (!late) in_.position.y = Math.abs(Math.sin(t * 11 + i)) * 0.02;
      });
    };
  }
  return h => {
    g.visible = !!h; if (!h) { key = -1; return; } if (key !== h.i) { key = h.i; hitT.length = 0; }
    for (let i = 0; i < 6; i++) if (!(h.mask >> i & 1)) hitT[i] = undefined; else hitT[i] ??= h.t;
    draw(h, h.t);
  };
}
