// 맵 이벤트의 그림. 위치와 시각은 모두 shared/events.js의 pieces()에서 온다. 서버가 부딪혔다고 보는 자리와 늘 같다.
import * as THREE from 'three';
import { pieces } from '/shared/events.js';
import { hash } from './kit.js';
import { stone } from './structures.js';
import { Geo } from './kit.js';
import { mergeGeometries } from '/vendor/jsm/utils/BufferGeometryUtils.js';
import { animal } from './wildlife.js';
import { place } from './blockers.js';

/** 한 번에 하나만 벌어지므로 한 벌만 만들어 두고 자리를 옮겨 쓴다. update(h)의 h는 { ...계획, i, t, mask }거나 없음 */
export function createEvents({ root, track, mats, gridY }) {
  const g = new THREE.Group(), id = track.id, main = track.main, hitT = []; g.visible = false; root.add(g); let key = -1;
  const at = (s, d) => { const q = track.at(0, s, d); return Math.abs(d) > main.wall ? { ...q, y: gridY(q.x, q.z) } : q; };
  // 뿌연 먼지와 눈보라. 시각만으로 정해지는 덩어리라 리플레이를 감아도 그대로 나온다
  const soft = mats.keep(cloud()), puffs = Array.from({ length: id === 'frozen' ? 84 : id === 'wasteland' ? 20 : 0 }, () => { const s = new THREE.Sprite(mats.keep(new THREE.SpriteMaterial({ map: soft, color: id === 'frozen' ? '#f3f8ff' : id === 'wasteland' ? '#c98f62' : '#d8c27a', transparent: true, depthWrite: false }))); s.visible = false; g.add(s); return s; });
  const puff = (i, x, y, z, size, a) => { const s = puffs[i % puffs.length]; s.visible = a > 0.01; s.position.set(x, y, z); s.scale.setScalar(size); s.material.opacity = a; s.material.rotation = i * 2.4 + size * 0.05; };
  const draw = { frozen: snow, jungle: fruit, wasteland: rocks, kaist: robots }[id]();

  /** 눈사태: 비탈을 타고 밀려오는 눈의 파도. 앞은 가파르게 부서지고, 위에는 토막이 얹혀 구르고, 눈보라가 앞서 달린다 */
  function snow() {
    const FAR = 40, E = main.half + 4, NS = 34, NC = 76, C0 = -E - FAR, span = 2 * E + FAR + 8, n = (NS + 1) * (NC + 1), base = new Float32Array(n * 3), lane = new Float32Array(n * 2), dir = new Float32Array(n * 2), idx = []; for (let i = 0; i < NS; i++) for (let j = 0; j < NC; j++) { const a = i * (NC + 1) + j; idx.push(a, a + 1, a + NC + 1, a + 1, a + NC + 2, a + NC + 1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(base, 3)); geo.setAttribute('lane', new THREE.BufferAttribute(lane, 2)); geo.setAttribute('dir', new THREE.BufferAttribute(dir, 2)); geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0).map((_, i) => i % 3 === 1 ? 1 : 0), 3)); geo.setIndex(idx);
    const u = { uT: { value: 0 }, uF: { value: 0 }, uB: { value: 0 }, uL: { value: 18 }, tNoise: { value: mats.noise } }, mat = mats.keep(new THREE.MeshStandardMaterial({ color: '#f6f9fd', roughness: 0.92, envMapIntensity: 0.9, emissive: '#b9cbe0', emissiveIntensity: 0.34, side: THREE.DoubleSide }));
    mat.onBeforeCompile = q => { Object.assign(q.uniforms, u); q.vertexShader = q.vertexShader.replace('#include <common>', `#include <common>
      attribute vec2 lane, dir; uniform float uT, uF, uB, uL; uniform sampler2D tNoise; varying float vH; varying vec2 vL;
      float mass(vec2 p) { vec2 m = vec2(p.x * 0.045, p.y * 0.045 - uT * 0.5); float n = texture2D(tNoise, m * 0.55).g, k = texture2D(tNoise, m * 1.3 + 0.3).g, lobe = (texture2D(tNoise, vec2(p.x * 0.05, 0.37 + uT * 0.04)).g - 0.5) * 5.0, f = uF + lobe - p.y; // 앞머리는 들쭉날쭉한 혀 모양이다
        float front = smoothstep(0.0, 2.2, f), back = smoothstep(0.0, 9.0, p.y - uB), ends = smoothstep(-2.5, 4.5, p.x + lobe * 0.7) * smoothstep(-2.5, 4.5, uL - p.x + lobe * 0.7), crest = 1.0 + 1.1 * exp(-pow((f - 3.0) / 3.2, 2.0)); return front * back * ends * crest * (0.55 + n * 1.5 + (k - 0.5) * 1.1); }`)
      .replace('#include <beginnormal_vertex>', `float hh = mass(lane), hs = mass(lane + vec2(0.5, 0.0)) - hh, hc = mass(lane + vec2(0.0, 0.5)) - hh; vec3 across = vec3(dir.x, 0.0, dir.y), alongR = vec3(-dir.y, 0.0, dir.x); vec3 objectNormal = normalize(vec3(0.0, 0.5, 0.0) - across * hc - alongR * hs);`)
      .replace('#include <begin_vertex>', 'vec3 transformed = position + vec3(0.0, hh * 1.5 - 0.1, 0.0); vH = hh; vL = lane;');
      q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH; varying vec2 vL; uniform sampler2D tNoise; uniform float uT;').replace('#include <color_fragment>', '#include <color_fragment>\nif (vH < 0.05) discard; float g1 = texture2D(tNoise, vec2(vL.x * 0.16, vL.y * 0.16 - uT * 2.2)).g, g2 = texture2D(tNoise, vec2(vL.x * 0.5, vL.y * 0.5 - uT * 6.5)).r; diffuseColor.rgb *= mix(vec3(0.84, 0.91, 0.98), vec3(1.06), smoothstep(0.3, 0.72, g1 * 0.6 + g2 * 0.4)); diffuseColor.rgb *= 0.78 + 0.22 * smoothstep(0.1, 1.3, vH);'); };
    const wave = new THREE.Mesh(geo, mat); wave.frustumCulled = false; wave.receiveShadow = true; g.add(wave);
    const N = 90, block = new THREE.InstancedMesh(stone(1, 0.8, 0.9, 12, { wear: 0.24, rough: 0.24 }), mats.pbr('snow', { size: 1.5, vertexColors: false, color: '#f2f8ff' }), N), O = new THREE.Object3D(); block.frustumCulled = false; block.castShadow = true; g.add(block);
    const trunk = new Geo().cyl(0.1, 0.22, 6, '#8a705a', 0, 0, 0, [0, 0, 0], 10); for (let j = 0; j < 12; j++) trunk.cyl(0.02, 0.04, 1.3 - j * 0.06, '#7d6550', Math.cos(j * 2.4) * 0.5, -2 + j * 0.4, Math.sin(j * 2.4) * 0.5, [Math.sin(j * 2.4) * 1.1, 0, -Math.cos(j * 2.4) * 1.1], 6); const logs = new THREE.InstancedMesh(trunk.build({ smooth: 0.9 }), mats.pbr('bark', { size: 1.3 }), 5); logs.frustumCulled = false; logs.castShadow = true; g.add(logs); let laid = -1;
    return (h, t) => {
      if (laid !== h.i) { laid = h.i; for (let i = 0; i <= NS; i++) for (let j = 0; j <= NC; j++) { const o = i * (NC + 1) + j, c = C0 + span * j / NC, along = -2 + (h.len + 4) * i / NS, q = at(h.s + along, h.side * c); base.set([q.x, q.y, q.z], o * 3); lane.set([along, c], o * 2); dir.set([-Math.cos(q.h) * h.side, Math.sin(q.h) * h.side], o * 2); } for (const k of ['position', 'lane', 'dir']) geo.attributes[k].needsUpdate = true; u.uL.value = h.len; }
      const [p] = pieces(h, t, main), front = t < 4.7 ? -E - FAR + FAR * Math.max(0, (t - 1.2) / 3.5) ** 1.25 : p.b < E ? p.b : E + 7, tail = p.a > -E ? (p.a >= E ? E + 8 : p.a) : t > 6.6 ? -E - FAR * (1 - (t - 6.6)) : -E - FAR; u.uT.value = t; u.uF.value = front; u.uB.value = tail - 4; wave.visible = t > 1.2 && tail < E + 7;
      const ride = (m, i, k0, size, spin) => { const k = (hash(i, 1) + t * k0) % 1, c = front - 0.6 - k * k * Math.min(26, front - C0), on = wave.visible && c > tail && c > C0, s = h.s + hash(i, 2) * h.len, q = at(s, h.side * c), hop = Math.abs(Math.sin(t * (4 + hash(i, 6) * 3) + i * 2)); O.position.set(q.x, q.y + 0.9 + size * 0.3 + hop * 0.9 * (1 - k) + (1 - k) * 0.7, q.z); O.rotation.set(0, q.h, 0); O.rotateZ(h.side * (t * spin + i)); O.rotateX(i + t * hash(i, 9) * 2); O.scale.setScalar(on ? size * Math.min(1, (1 - k) * 4) : 0.0001); O.updateMatrix(); m.setMatrixAt(i, O.matrix); };
      for (let i = 0; i < N; i++) ride(block, i, 0.16 + hash(i, 8) * 0.14, 0.25 + hash(i, 3) ** 2.4 * 1.35, 5 + hash(i, 4) * 4); for (let i = 0; i < 5; i++) ride(logs, i, 0.13, 0.8 + hash(i, 3) * 0.3, 2.4); block.instanceMatrix.needsUpdate = logs.instanceMatrix.needsUpdate = true;
      puffs.forEach((_, i) => { const lead = i % 3 === 0, k = (hash(i, 7) + t * (lead ? 0.75 : 0.42)) % 1, c = lead ? front + 1 + k * 5 : front - k * Math.min(24, Math.max(1, front - tail)), q = at(h.s - 2 + (hash(i, 11) * 1.1) * (h.len + 2), h.side * c); puff(i, q.x, q.y + (lead ? 0.8 + k * 2.4 : 2.2 + k * 4.6), q.z, lead ? 4 + k * 7 : 7 + k * 11, wave.visible || (t < 9.5 && t > 8) ? (lead ? 0.72 : 0.85) * (1 - k) ** 0.8 * Math.min(1, k * 6) * Math.max(0, Math.min(1, (9.5 - t) / 1.5)) : 0); });
    };
  }
  function fruit() {
    // 송이와 으깨진 자국을 각각 한 번에 그린다
    const paint = (q, c) => { const C = new THREE.Color(c), n = q.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([C.r, C.g, C.b], i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); return q; }, M4 = new THREE.Matrix4(), E = new THREE.Euler(), parts = [], banana = k => { const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.02, 0.36, 0), new THREE.Vector3(0.44, 0.34, 0), new THREE.Vector3(0.46, -0.2, 0)), g0 = new THREE.TubeGeometry(c, 14, 1, 6), P = g0.attributes.position, n = 7, col = new Float32Array(P.count * 3), K = new THREE.Color(), m = new THREE.Vector3(); for (let i = 0; i <= 14; i++) { const u = i / 14, r = 0.088 * Math.min(1, 0.3 + Math.sin(Math.min(1, u * 1.06) * Math.PI) ** 0.45 * 0.8); c.getPointAt(u, m); for (let j = 0; j < n; j++) { const o = i * n + j; P.setXYZ(o, m.x + (P.getX(o) - m.x) * r, m.y + (P.getY(o) - m.y) * r, m.z + (P.getZ(o) - m.z) * r); const spot = hash(k * 15 + i, j % 6); K.set(u < 0.1 ? '#7f8530' : u > 0.95 ? '#33230f' : spot > 0.9 ? '#8a5a1c' : '#eebb26').multiplyScalar(0.85 + spot * 0.2); col.set([K.r, K.g, K.b], o * 3); } } g0.setAttribute('color', new THREE.BufferAttribute(col, 3)); g0.computeVertexNormals(); return g0.toNonIndexed(); };
    for (let k = 0; k < 9; k++) { const row = k < 5 ? 0 : 1, q = row ? k - 7 : k - 2; M4.makeRotationFromEuler(E.set(q * 0.27, (row ? 0.5 : 0), 0.55 - row * 0.22)).setPosition(-0.1 - row * 0.05, 0.05 + row * 0.13, q * 0.1); parts.push(banana(k).applyMatrix4(M4)); } parts.push(paint(new THREE.CylinderGeometry(0.05, 0.085, 0.3, 8).toNonIndexed(), '#6f6a2a').applyMatrix4(M4.makeRotationFromEuler(E.set(0, 0, 0.9)).setPosition(-0.3, 0.38, 0))); // 아홉 개가 꼭지에서 두 단으로 벌어진다
    const spill = new THREE.CircleGeometry(0.85, 18), SP = spill.attributes.position; for (let i = 1; i < SP.count; i++) { const k = 0.72 + hash(i % 18, 5) * 0.5; SP.setXY(i, SP.getX(i) * k, SP.getY(i) * k); } spill.rotateX(-Math.PI / 2).translate(0, 0.04, 0);
    const bunch = new THREE.InstancedMesh(mergeGeometries(parts), mats.keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: '#1c1500' })), 6), stain = new THREE.InstancedMesh(spill, mats.keep(new THREE.MeshStandardMaterial({ color: '#f6dd86', roughness: 0.35, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })), 6), O = new THREE.Object3D(); for (const m of [bunch, stain]) { m.frustumCulled = false; g.add(m); } bunch.castShadow = true;
    const monkeys = Array.from({ length: 6 }, () => { const o = new THREE.Group(), A = animal(mats, 'macaque', { feet: 4, own: true }); o.scale.setScalar(1.7); g.add(o); A.parts.then(ps => ps.forEach(p => { const m = new THREE.Mesh(p.geo, p.mat); m.castShadow = true; o.add(m); })); o.userData.A = A; return o; });
    return (h, t) => {
      pieces(h, t, main).forEach((p, i) => {
        const side = p.d ? Math.sign(p.d) : h.side, from = at(p.s + (i % 2 ? 2.2 : -1.2), side * (main.half + 0.9)), to = at(p.s, p.d), k = p.from, gone = h.mask >> i & 1, M = monkeys[i];
        if (M) { const A = M.userData.A, T = t - p.land + 1.1, inK = Math.max(0, Math.min(1, (T + 1.6) / 1.1)), outK = Math.max(0, Math.min(1, (T - 1) / 1.2)), run = inK < 1 || outK > 0, off = (1 - inK) * 7 + outK * 8, w = at(p.s + (i % 2 ? 2.2 : -1.2), side * (main.half + 0.9 + off)), throw_ = Math.max(0, 1 - Math.abs(T) / 0.28), ph = (off * 3.1), face = outK > 0 ? Math.atan2(from.x - to.x, from.z - to.z) : Math.atan2(to.x - from.x, to.z - from.z); // 덤불에서 뛰어나와, 몸을 젖혔다가 던지고, 다시 숨는다
          M.visible = inK > 0 && outK < 1; M.position.set(w.x, w.y + (run ? Math.abs(Math.sin(ph * 0.5)) * 0.35 : 0) + throw_ * 0.75, w.z); M.rotation.set(-throw_ * 0.5 + (T < -0.28 && T > -0.7 ? -0.35 : 0), face, 0, 'YXZ'); A.pose(t + i, { walk: run ? 1 : 0, phase: ph, run: run ? 1 : 0, head: 0 }); }
        O.position.set(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k + (1 - k) * 1.5 + Math.sin(k * Math.PI) * 3.2, from.z + (to.z - from.z) * k); O.rotation.set(-Math.atan(to.grade ?? 0) + (k < 1 ? t * 9 : 0), to.h + i * 1.3, 0, 'YXZ'); O.scale.setScalar(t > p.land - 1.1 && !gone ? (k < 1 ? 1.9 : 1.5) : 0.0001); O.updateMatrix(); bunch.setMatrixAt(i, O.matrix);
        O.position.set(to.x, to.y, to.z); O.rotation.set(-Math.atan(to.grade ?? 0), to.h, 0, 'YXZ'); O.scale.setScalar(k >= 1 ? Math.min(1, 0.4 + (t - p.land) * 5) * (gone ? 1.25 : 1) : 0.0001); O.updateMatrix(); stain.setMatrixAt(i, O.matrix);
      });
      bunch.instanceMatrix.needsUpdate = stain.instanceMatrix.needsUpdate = true;
    };
  }
  /** 낙석: 절벽 위에서 떨어져 나와 비탈을 튀기며 굴러 내리고, 길에 박히며 조각과 흙먼지를 일으킨다 */
  function rocks() {
    const dark = mats.keep(new THREE.MeshBasicMaterial({ map: soft, color: '#000000', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })), flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), crackM = mats.keep(new THREE.MeshBasicMaterial({ map: mats.keep(cracks()), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 }));
    const list = Array.from({ length: 4 }, (_, i) => { const o = new THREE.Group(), s = new THREE.Mesh(flat, mats.keep(dark.clone())), c = new THREE.Mesh(flat, crackM); place(mats, o, ['namaqualand_boulder_03', 'namaqualand_boulder_06'][i % 2], 2.3, { tint: '#ffd9bd' }).then(() => o.children.forEach(m => { m.position.y -= 0.85; })); o.scale.set(1, i % 2 ? 1.75 : 2, 1.15); c.scale.setScalar(6.2); g.add(o, s, c); return { o, s, c }; });
    const N = 84, bits = new THREE.InstancedMesh(stone(0.34, 0.27, 0.3, 7, { wear: 0.16, rough: 0.3 }), mats.pbr('redrock', { size: 2, vertexColors: false, color: '#f0c8ae' }), N), O = new THREE.Object3D(), A = new THREE.Vector3(), Q = new THREE.Quaternion(); bits.frustumCulled = false; bits.castShadow = true; g.add(bits);
    return (h, t) => {
      pieces(h, t, main).forEach((p, i) => {
        const q = at(p.s, p.d), { o, s, c } = list[i], gone = h.mask >> i & 1, age = t - p.land, side = Math.sign(p.d) || (i % 2 ? 1 : -1), R = 1.05, lead = 2.3, grow = Math.min(1, Math.max(0, (t - 0.3) / (p.land - 0.3)));
        // 떨어지기 2.3초 전에 절벽 끝에서 떨어져 나와 두 번 튀고, 마지막 포물선으로 길에 꽂힌다
        const e = 1 + age / lead, X = [main.wall + 11, main.wall + 7, main.wall + 2.6, Math.abs(p.d)], Y = [17, 12, 6.4, 0], K = [0, 0.3, 0.6, 1]; let d = p.d, y = 0, roll = 0;
        if (e < 1) { const u = Math.max(0, e), k = u < K[1] ? 0 : u < K[2] ? 1 : 2, f = (u - K[k]) / (K[k + 1] - K[k]); d = side * (X[k] + (X[k + 1] - X[k]) * f); y = Y[k] + (Y[k + 1] - Y[k]) * (k === 2 ? f * f : f) + [0.3, 1.5, 1.7][k] * 4 * f * (1 - f); roll = (X[0] - Math.abs(d)) * 1.15 + 0.4; } else { const b = Math.max(0, 1 - age / 0.55); y = Math.abs(Math.sin(Math.min(1, age / 0.55) * Math.PI * 2)) * 0.5 * b; roll = (X[0] - X[3]) * 1.15 + 0.4 + 0.5 * (1 - b * b); d = p.d; }
        const w = at(p.s + Math.sin(i * 3) * (e < 1 ? (1 - Math.max(0, e)) * 3 : 0), d); o.visible = e > -0.02 && !gone; o.position.set(w.x, (e < 1 ? q.y : w.y) + y + R - 0.24, w.z); A.set(Math.sin(w.h), 0, Math.cos(w.h)); Q.setFromAxisAngle(A, roll * side); o.quaternion.setFromEuler(new THREE.Euler(0.3, i * 1.7, 0)).premultiply(Q);
        s.visible = !gone; s.position.set(q.x, q.y + 0.05, q.z); s.scale.setScalar(2 + grow * 4); s.material.opacity = 0.15 + grow * 0.6; c.visible = age > 0; c.position.set(q.x, q.y + 0.06, q.z); c.rotation.y = i * 1.3;
        for (let j = 0; j < 5; j++) { const late = gone ? t - (hitT[i] ?? t) : age, a = j * 1.26 + i, r = 1.1 + Math.sqrt(Math.max(0, late)) * 3.2; puff(i * 5 + j, q.x + Math.cos(a) * r, q.y + 0.6 + late * 1.1, q.z + Math.sin(a) * r, 2.6 + late * 3.4, late > 0 && late < 1.9 ? 0.7 * (1 - late / 1.9) ** 1.4 : 0); }
        // 부딪힌 자리에서 튀는 조각
        for (let j = 0; j < 12; j++) { const late = gone ? t - (hitT[i] ?? t) : age, a = hash(i, j) * 6.28, v = 2 + hash(i, j + 20) * 5, up = 3 + hash(i, j + 40) * 4, T = up / 5.5, f = Math.min(late, T * 1.35), y2 = late < T ? up * late - 5.5 * late * late : Math.max(0, Math.sin((late - T) / (T * 0.35) * Math.PI)) * (late < T * 1.35 ? 0.25 : 0); O.position.set(q.x + Math.cos(a) * v * f, q.y + 0.1 + y2, q.z + Math.sin(a) * v * f); O.rotation.set(f * 9 + j, j, f * 7); O.scale.setScalar(late > 0 ? 0.35 + hash(j, i) ** 2 * 1.5 : 0.0001); O.updateMatrix(); bits.setMatrixAt(36 + i * 12 + j, O.matrix); }
      });
      for (let i = 0; i < 36; i++) { const T0 = hash(i, 9) * 3.6, k = (t - T0) / (1.1 + hash(i, 3) * 0.6), side = i % 2 ? 1 : -1, e = Math.max(0, Math.min(1, k)), q = at(h.s + hash(i, 2) * h.len, side * (main.wall + 4 - e * (4.5 + hash(i, 5) * 3.5))); O.position.set(q.x, q.y + 0.1 + (1 - e) ** 1.5 * 6 + Math.abs(Math.sin(e * 11)) * 0.7 * (1 - e), q.z); O.rotation.set(e * 14 + i, i, e * 8); O.scale.setScalar(k > 0 ? 0.35 + hash(i, 4) ** 2 * 1.1 : 0.0001); O.updateMatrix(); bits.setMatrixAt(i, O.matrix); } bits.instanceMatrix.needsUpdate = true; // 비탈에서 먼저 굴러 내리는 잔돌
    };
  }
  function robots() {
    const lamp = mats.keep(new THREE.MeshStandardMaterial({ color: '#ff7a1c', emissive: '#ff7a1c', emissiveIntensity: 2 })), list = Array.from({ length: 6 }, () => { const o = new THREE.Group(), in_ = new THREE.Group(); place(mats, in_, 'robot', 1.5); const l = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), lamp); l.position.set(0, 1.55, 0); in_.add(l); o.add(in_); g.add(o); return { o, in_ }; });
    return (h, t) => {
      lamp.emissiveIntensity = Math.sin(t * 9) > 0 ? 3 : 0.4;
      pieces(h, t, main).forEach((p, i) => {
        const q = at(p.s, p.d), { o, in_ } = list[i], late = h.mask >> i & 1 ? Math.max(0, t - (hitT[i] ?? t - 9)) : 0;
        { const T = 0.9, f = late < T ? late : T + (1 - Math.exp(-(late - T) * 2.6)) * 0.55, out = (i % 2 ? 1 : -1) * f * 3.4, y = late < T ? late * 5.4 - late * late * 6 : Math.abs(Math.sin((late - T) * 7)) * 0.4 * Math.exp(-(late - T) * 4); o.position.set(q.x + Math.sin(q.h) * f * 8 + Math.cos(q.h) * out, q.y + y + (late ? 0.25 : 0), q.z + Math.cos(q.h) * f * 8 - Math.sin(q.h) * out); in_.rotation.set(late ? Math.min(f * 5.5, 7.85) : Math.sin(t * 5 + i) * 0.02, late ? f * 1.3 : 0, late ? f * 1.1 : Math.sin(t * 3.7 + i * 2) * 0.02); } o.visible = true; if (!late) o.rotation.y = p.way < 0 ? q.h + Math.PI : p.way > 0 ? q.h : q.h - h.side * Math.PI / 2;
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

/** 연기 한 덩이. 둥근 점 여럿을 겹쳐 뭉게뭉게한 윤곽을 만들고, 위는 밝고 아래는 그늘지게 한다 */
export function cloud() {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); for (let i = 0; i < 46; i++) { const a = hash(i, 1) * 6.28, d = hash(i, 2) ** 0.7 * 34, r = 12 + hash(i, 3) * 15, X = 64 + Math.cos(a) * d, Y = 64 + Math.sin(a) * d, v = Math.round(255 - Math.max(0, Y - 58) * 0.45 - hash(i, 4) * 14), g = x.createRadialGradient(X, Y - r * 0.2, 0, X, Y, r); g.addColorStop(0, `rgba(${v},${v},${Math.min(255, v + 4)},.34)`); g.addColorStop(0.6, `rgba(${v},${v},${v},.13)`); g.addColorStop(1, `rgba(${v},${v},${v},0)`); x.fillStyle = g; x.fillRect(0, 0, S, S); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** 바위가 박힌 자리에서 길바닥으로 뻗는 금 */
function cracks() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); x.strokeStyle = 'rgba(28,14,8,.9)'; x.lineCap = 'round'; const walk = (X, Y, a, L, w, k) => { for (let i = 0; i < L; i++) { const n = [X + Math.cos(a) * 7, Y + Math.sin(a) * 7]; x.lineWidth = w * (1 - i / L) + 0.4; x.beginPath(); x.moveTo(X, Y); x.lineTo(...n); x.stroke(); [X, Y] = n; a += (hash(i + k, L) - 0.5) * 0.9; if (w > 2 && hash(i, k) > 0.72) walk(X, Y, a + (hash(i, k + 3) > 0.5 ? 0.8 : -0.8), L * 0.45 | 0, w * 0.5, k + i); } }; for (let i = 0; i < 11; i++) walk(128, 128, i * 0.571 + hash(i) * 0.4, 9 + hash(i, 2) * 6 | 0, 4.5, i * 7);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
