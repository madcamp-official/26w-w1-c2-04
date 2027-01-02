// 살아 있는 것들: 길가의 동물, 날아다니는 새, 정글 위를 덮는 덩굴, 황무지의 회오리.
// 모두 그림일 뿐이라 주행에는 영향을 주지 않는다. 길을 막는 동물 떼는 blockers.js가 같은 모델로 그린다.
import * as THREE from 'three';
import { Geo, hash, instances, rng } from './kit.js';
import { blade, leaves } from './blockers.js';
import { Leaves, vine } from './structures.js';

/** 동물 재질: 숨쉬고 고개를 돌리며, walk가 1이면 다리를 번갈아 내딛는다. 뼈대 없이 정점 셰이더로만 움직인다 */
export function animal(mats, name, { feet = 4, own = false, tint } = {}) {
  const box = (mats.beasts ??= new Map()), key = own ? null : `${name}${tint ?? ''}`; if (key && box.has(key)) return box.get(key);
  const u = { uT: { value: 0 }, uW: { value: 0 }, uG: { value: new THREE.Vector4() }, uB: { value: new THREE.Vector3(1, 1, feet) } };
  const parts = mats.model(name).then(ps => {
    let H = 0.01, L = 0.01; for (const p of ps) { H = Math.max(H, p.geo.boundingBox.max.y); L = Math.max(L, p.geo.boundingBox.max.z); } u.uB.value.set(H, L, feet);
    return ps.map(p => { const mat = mats.keep(p.mat.clone()); if (tint) mat.color.set(tint); mat.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT, uW; uniform vec3 uB; uniform vec4 uG; // uG: 발걸음 위상, 질주, 고개 숙임, 위상을 밖에서 정하는가').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float aP = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z;
      #else
        float aP = modelMatrix[3].x * 0.37 + float(uB.x) * 3.0;
      #endif
      float aH = position.y / uB.x, aLeg = clamp(1.0 - aH / 0.45, 0.0, 1.0), aHind = uB.z > 3.0 && position.z < 0.0 ? 1.0 : 0.0, aL = position.x > 0.0 ? 1.0 : 0.0, aTrot = aL * 3.1416 + aHind * 3.1416, aGal = uB.z > 3.0 ? aL * 0.55 + aHind * 2.5 : aL * 3.1416, aS = mix(uT * 12.0 + aP * (1.0 - uW), uG.x, uG.w) + mix(aTrot, aGal, uG.y);
      aLeg *= aLeg * (3.0 - 2.0 * aLeg);
      transformed.z += sin(aS) * aLeg * uW * uB.x * (0.26 + uG.y * 0.2); transformed.y += max(0.0, cos(aS)) * aLeg * uW * uB.x * (0.1 + uG.y * 0.07); transformed.y += sin(uG.x + position.z / uB.y * 1.5) * uG.y * uB.x * 0.045 * (1.0 - aLeg); transformed.z += sin(uG.x) * uG.y * position.z * 0.07 * (1.0 - aLeg);
      float aHead = smoothstep(0.5, 1.0, aH) * smoothstep(-0.1, 0.7, position.z / uB.y), aK = 1.0 - uW * 0.6;
      transformed.x += sin(uT * 0.8 + aP) * aHead * uB.x * 0.09 * aK; transformed.y += sin(uT * 0.57 + aP * 2.0) * aHead * uB.x * 0.04; transformed.y -= aHead * uG.z * uB.x * (0.5 + 0.03 * sin(uT * 7.0)); transformed.z += aHead * uG.z * uB.x * 0.12;
      transformed.xy *= 1.0 + sin(uT * 1.9 + aP) * 0.006;`); }; mat.customProgramCacheKey = () => 'beast'; return { geo: p.geo, mat }; });
  });
  const a = { parts, set(t, walk) { u.uT.value = t; u.uW.value += (walk - u.uW.value) * 0.2; },
    /** 한 마리의 자세를 바로 정한다 */
    pose(t, { walk, phase, run, head }) { u.uT.value = t; u.uW.value = walk; u.uG.value.set(phase, run, head, 1); }, u }; if (key) box.set(key, a); return a;
}

// [모델, 발 수, 무리 수, 한 무리 마리 수, 크기 범위, 길에서 떨어진 거리, 물가만, 색]
const HERDS = {
  kaist: [['goose', 2, 7, 3, [0.9, 1.15], [0.8, 9], 'pond'], ['goose', 2, 6, 4, [1, 1.2], [2.6, 5]]],
  wasteland: [['camel', 4, 7, 3, [0.9, 1.1], [3, 26]], ['komodo', 4, 9, 1, [0.6, 0.95], [0.6, 8]], ['lizard', 4, 7, 2, [0.3, 0.5], [0.5, 5]], ['vulture', 2, 10, 1, [0.9, 1.2], [0.8, 12]]],
  frozen: [['polarbear', 4, 8, 2, [0.85, 1.15], [1.5, 20]], ['penguin', 2, 12, 7, [0.95, 1.2], [0.7, 5]], ['emperor', 2, 6, 5, [0.85, 1.1], [1, 12]], ['seal', 4, 8, 2, [0.9, 1.35], [1, 12]], ['buck', 4, 6, 2, [0.9, 1.1], [5, 26], null, '#d9dbd8']],
  jungle: [['jaguar', 4, 7, 1, [0.9, 1.1], [0.8, 8]], ['macaque', 2, 11, 3, [0.8, 1.1], [0.5, 7]], ['lizard', 4, 8, 1, [0.4, 0.7], [0.3, 4], null, '#a9c77a']],
};
/** 걸어 다니는 무리: [모델, 발 수, 마리, 속도, 크기, 길에서 떨어진 거리, 시작 위치(m)들]. 두 발 동물은 줄지어 걷는다. 눈둑이나 절벽에 가리지 않는 구간을 골랐다 */
const WALKERS = { wasteland: [['camel', 4, 6, 0.9, 1, 5, [60, 110, 3350, 3420, 3510, 4080]]], frozen: [['polarbear', 4, 5, 0.8, 1.2, 3.2, [680, 1400, 1960, 2770, 3100]], ['penguin', 2, 21, 0.6, 1.3, 1.6, [740, 1390, 1850]], ['emperor', 2, 12, 0.45, 1.15, 2.2, [1010, 2920]]], jungle: [['jaguar', 4, 3, 1.5, 1.1, 3, [600, 1540, 3080]]], kaist: [['goose', 2, 12, 0.6, 1.1, 2.2, [220, 2250]]] };

export function wildlife({ root, track, mats, id, gridY, roadGap, occ, key, fill, wetAt, anim, lakes }) {
  const r = rng(4021), M = track.paths[0], add = (A, list, range) => A.parts.then(ps => ps.forEach(p => root.add(instances(p.geo, list, { material: p.mat, receive: true, cell: 110, range: [0, range] })))), used = new Set(), free = (x, z, gap) => roadGap(x, z, 2) > gap && !occ.has(key(x, z)) && !wetAt(x, z);
  const live = [];
  const ponds = lakes.length ? (() => { const P = lakes[0].points, out = []; for (let i = 0; i < P.length; i += 2) out.push([-P[i], P[i + 1]]); const cx = out.reduce((a, p) => a + p[0], 0) / out.length, cz = out.reduce((a, p) => a + p[1], 0) / out.length; return out.map(p => { const L = Math.hypot(p[0] - cx, p[1] - cz); return [p[0] + (p[0] - cx) / L * 2.2, p[1] + (p[1] - cz) / L * 2.2]; }); })() : [];
  for (const [name, feet, groups, size, K, off, where, tint] of HERDS[id] ?? []) {
    const list = [];
    for (let i = 0; i < groups; i++) for (let tries = 0; tries < 14; tries++) {
      let x, z, face = r() * 6.28; if (where === 'pond' && ponds.length) [x, z] = ponds[Math.floor(r() * ponds.length)]; else { const s = (i + 0.2 + r() * 0.7) / groups * M.length, d = (r() < 0.5 ? -1 : 1) * (M.wall + off[0] + r() * (off[1] - off[0])), q = track.at(0, s, d); if (q.struct) continue; x = q.x; z = q.z; face = Math.atan2(Math.sin(q.h) + (d > 0 ? 1 : -1) * Math.cos(q.h) * 0.6, Math.cos(q.h)); }
      if (!free(x, z, off[0] * 0.8)) continue; let n = 0;
      for (let k = 0; k < size * 3 && n < size; k++) { const a = r() * 6.28, d = k ? 0.8 + r() * size * 0.7 * (feet > 2 ? 1.9 : 0.8) : 0, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, s = K[0] + r() * (K[1] - K[0]); if (!free(px, pz, 0.5) || list.some(o => Math.hypot(o.x - px, o.z - pz) < (feet > 2 ? 2.2 : 0.75) * s)) continue; n++; list.push({ x: px, y: gridY(px, pz) - (name === 'emperor' ? 0.06 : 0.02), z: pz, ry: face + (r() - 0.5) * 2, k: size > 1 && name === 'polarbear' && k ? s * 0.55 : s }); }
      fill(x, z, 3); break;
    }
    if (list.length) { const A = animal(mats, name, { feet, tint }); add(A, list, 240); if (!used.has(A)) { used.add(A); live.push(A); } }
  }
  // 나뭇가지에 앉은 앵무새
  if (id === 'jungle') { const perch = new Geo(), list = [], K = []; for (let i = 0; i < 20; i++) { const d = (i % 2 ? 1 : -1) * (M.wall + 0.9), q = track.at(0, (i + r()) / 20 * M.length, d); if (q.struct || roadGap(q.x, q.z) < 0.3) continue; const y = gridY(q.x, q.z), h = 2.2 + r() * 1.3; K.push({ x: q.x, y, z: q.z, ry: r() * 6, k: h / 3 }); for (let k = 0; k < 2; k++) list.push({ x: q.x + (k ? 0.35 : -0.2), y: y + h * (k ? 0.985 : 0.985) - 0.1, z: q.z, ry: q.h + Math.PI + (r() - 0.5) * 1.6, k: 0.85 + r() * 0.3 }); }
    perch.cyl(0.1, 0.16, 3, '#cdb99c', 0, 1.5, 0, [0, 0, 0.04], 9).cyl(0.05, 0.07, 1.7, '#cdb99c', 0, 2.94, 0, [0, 0, 1.52], 8); root.add(instances(perch.build({ smooth: 0.7 }), K, { material: mats.pbr('bark', { size: 1.2 }), cell: 110, range: [0, 200] })); const A = animal(mats, 'parrot', { feet: 2 }); add(A, list, 170); live.push(A); }

  // ---- 걸어 다니는 동물 ----
  const walks = []; for (const [name, feet, n, v, k, off, from] of WALKERS[id] ?? []) {
    const A = animal(mats, name, { feet, own: true }); for (let i = 0; i < n; i++) { const herd = feet === 2, g = new THREE.Group(), row = i % from.length, s0 = from[row] + (herd ? Math.floor(i / from.length) * 1.25 : 0), side = (herd ? row : i) % 2 ? -1 : 1; g.scale.setScalar(k * (0.9 + r() * 0.2)); g.visible = false; root.add(g); walks.push({ g, s0, v, side, off: off + (herd ? Math.sin(i * 2.1) * 0.12 : 0), clock: 0, stares: name === 'polarbear', turn: 0, A }); A.parts.then(ps => ps.forEach(p => { const m = new THREE.Mesh(p.geo, p.mat); m.castShadow = true; g.add(m); })); }
    A.walk = true; live.push(A);
  }
  let tick = 0;
  anim.push((dt, t, s) => {
    for (const A of live) A.set(t, A.walk && !A.still ? 0.55 : 0); tick++; for (const w of walks) w.A.still = false;
    walks.forEach((w, i) => { const gx = s ? s.x - w.g.position.x : 99, gz = s ? s.z - w.g.position.z : 99, stare = w.stares && w.g.visible && Math.hypot(gx, gz) < 34; if (stare) w.A.still = true; else w.clock += dt; /* 북극곰은 차가 다가오면 멈춰 서서 쳐다본다 */ const span = 46, u = (w.clock * w.v + w.turn * 9) % (span * 2), fwd = u < span, a = w.s0 + (fwd ? u : span * 2 - u); if (!s || (i + tick) % 30 === 0 || w.near === undefined) { const q = track.at(0, a, 0); w.near = !s || Math.hypot(q.x - s.x, q.z - s.z) < 230; } w.g.visible = false; if (!w.near) return; const q = track.at(0, a, w.side * (M.wall + w.off)); if (q.struct || roadGap(q.x, q.z) < w.off * 0.5) return; w.g.visible = true; w.g.position.set(q.x, gridY(q.x, q.z), q.z); w.h ??= q.h; const want = stare ? Math.atan2(gx, gz) : q.h + (fwd ? 0 : Math.PI); w.h += Math.atan2(Math.sin(want - w.h), Math.cos(want - w.h)) * Math.min(1, dt * 2.5); w.g.rotation.y = w.h; });
  });
  birds({ root, track, mats, id, anim });
}

/** 하늘을 도는 새. 날개는 셰이더로 퍼덕인다 */
function birds({ root, track, mats, id, anim }) {
  const K = { kaist: [18, ['#2b2f33', '#e9ecee'], 0.55, 17], wasteland: [9, ['#1d1a18', '#2a2420'], 1.3, 30], frozen: [14, ['#eef2f5', '#c4ccd3'], 0.75, 20], jungle: [22, ['#d8322a', '#2b6fd0', '#e8b42c'], 0.6, 13] }[id]; if (!K) return;
  const [n, colors, size, high] = K, g = new Geo(), c = '#ffffff'; for (const s of [-1, 1]) g.quad([0, 0, 0.24], [s * 0.55, 0.02, 0.16], [s * 0.5, 0.02, -0.14], [0, 0, -0.2], c).tri([s * 0.55, 0.02, 0.16], [s * 1.25, 0, -0.16], [s * 0.5, 0.02, -0.14], c); g.ball(0.13, c, 0, 0, 0.05, [0.8, 0.75, 2.5]).tri([-0.12, 0, -0.25], [0.12, 0, -0.25], [0, 0.02, -0.62], c);
  const u = { uT: { value: 0 } }, mat = mats.keep(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); mat.onBeforeCompile = s => { s.uniforms.uT = u.uT; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>\nfloat bp = float(gl_InstanceID) * 1.9, bg = ${id === 'wasteland' ? 'smoothstep(0.6, 1.0, sin(uT * 0.35 + bp)) * 0.8 + 0.06' : '1.0'}; transformed.y += abs(position.x) * sin(uT * ${id === 'wasteland' ? '5.0' : '11.0'} + bp) * 0.75 * bg + abs(position.x) * 0.12;`); };
  const m = new THREE.InstancedMesh(g.build({ smooth: 0.5 }), mat, n), C = new THREE.Color(), O = new THREE.Object3D(); m.frustumCulled = false; for (let i = 0; i < n; i++) m.setColorAt(i, C.set(colors[i % colors.length])); root.add(m);
  anim.push((dt, t, s) => { u.uT.value = t; const c = s ?? { x: 0, y: 0, z: 0 }; for (let i = 0; i < n; i++) { const flock = i % 3, R = 26 + flock * 20 + hash(i) * 12, a = t * (0.16 + flock * 0.05) * (flock % 2 ? 1 : -1) + hash(i, 2) * 1.1 + flock * 2.1, gx = Math.round(c.x / 180) * 180, gz = Math.round(c.z / 180) * 180; O.position.set(gx + Math.sin(flock * 2.4) * 45 + Math.cos(a) * R, c.y + high + flock * 5 + Math.sin(t * 0.7 + i) * 1.6, gz + Math.cos(flock * 2.4) * 45 + Math.sin(a) * R); O.rotation.set(0, -a + (flock % 2 ? 0 : Math.PI), (flock % 2 ? -1 : 1) * 0.28); O.scale.setScalar(size); O.updateMatrix(); m.setMatrixAt(i, O.matrix); } m.instanceMatrix.needsUpdate = true; });
}

/** 정글: 길 위를 가로지르는 덩굴과 늘어진 줄기, 공중뿌리. 차와 카메라가 지나는 높이는 비워 둔다 */
export function canopy({ root, track, mats, anim, plant, open = [] }) {
  const bark = mats.pbr('bark', { size: 1.1, color: '#a9a984' }), leaf = mats.keep(leaves(mats).clone()), sway = { value: 0 }, M = track.paths[0], GREEN = ['#3c7434', '#54913b', '#2c5b2b', '#77a548', '#47803a'];
  const wind = m => { m.onBeforeCompile = s => { s.uniforms.uT = sway; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat wk = max(0.0, 8.5 - position.y) * 0.05; transformed.x += sin(uT * 1.1 + instanceMatrix[3].x + position.x * 0.6) * wk; transformed.z += cos(uT * 0.9 + instanceMatrix[3].z + position.x * 0.9) * wk;'); }; m.customProgramCacheKey = () => 'vine'; return m; }; wind(leaf); const stem = wind(mats.keep(bark.clone()));
  const V = 5, W = M.wall + 2.6, kinds = Array.from({ length: V }, (_, v) => {
    const r = rng(91 + v * 37), f = new Geo(), L = new Leaves(), seats = [], lianas = 2 + v % 3, top = 7.6 + r() * 1.2;
    for (let k = 0; k < lianas; k++) { const z0 = (r() - 0.5) * 5, z1 = (r() - 0.5) * 5, a = top + r() * 2, b = top + r() * 2, sag = 1 + r() * 1.5, n = 13, R = 0.06 + r() * 0.1, pts = Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return [-W + u * 2 * W, a + (b - a) * u - Math.sin(u * Math.PI) * sag + (r() - 0.5) * 0.16, z0 + (z1 - z0) * u + Math.sin(u * 9 + k) * 0.3]; });
      vine(f, pts, R * 1.25, R * 0.65, '#d5cdb0', '#6f9a45', 6); if (R > 0.12) vine(f, pts.map(([x, y, z], i) => [x, y + Math.cos(i * 1.3) * R * 1.3, z + Math.sin(i * 1.3) * R * 1.3]), R * 0.45, R * 0.3, '#b8ae86', '#5f8a3c', 4); // 굵은 줄기에는 가는 줄기가 감긴다
      for (const i of [3 + k, n - 3 - k]) seats.push({ p: pts[i], r: R, hang: true });
      for (let i = 0; i < n; i++) { for (let q = 0; q < 9; q++) blade(L, pts[i][0] + r() * 1.3, pts[i][1] + (r() - 0.5) * 0.3, pts[i][2] + (r() - 0.5) * 0.4, 0.2 + r() * 0.24, r, GREEN[Math.floor(r() * 5)]);
        // 늘어진 줄기: 길 가운데는 짧게, 가장자리는 길게
        if (i && r() < 0.72) { const mid = 1 - Math.abs(pts[i][0]) / W, low = Math.max(4.5 + mid * 0.5, pts[i][1] - 1 - r() * 4.2 - (1 - mid) * 1.5) - (1 - mid) ** 3 * 2.6; let p = pts[i].slice(); const line = [p]; while (p[1] > low + 0.3) { const q = [p[0] + (r() - 0.5) * 0.22, p[1] - 0.55, p[2] + (r() - 0.5) * 0.22]; line.push(q); for (let c = 0; c < 4; c++) blade(L, q[0], q[1] + r() * 0.4, q[2], 0.13 + r() * 0.17, r, GREEN[Math.floor(r() * 5)]); p = q; } if (line.length > 1) vine(f, line, 0.022 + r() * 0.03, 0.008, '#bdb88f', null, 3); } } }
    // 나무에서 길 위로 뻗은 굵은 가지
    const s = v % 2 ? 1 : -1; let p = [s * (W + 1.5), 5.4, 0]; const R = 0.34, limb = [p]; for (let i = 0; i < 6; i++) { const q = [p[0] - s * (1.7 + r() * 0.7), p[1] + 0.95 - i * 0.16, p[2] + (r() - 0.5) * 1.1]; limb.push(q); if (i < 2) seats.push({ p: q, r: R * (1 - i * 0.16) }); for (let c = 0; c < 20; c++) blade(L, q[0] + (r() - 0.5) * 2, q[1] + (r() - 0.3) * 1.1, q[2] + (r() - 0.5) * 2, 0.26 + r() * 0.3, r, GREEN[Math.floor(r() * 5)]); p = q; } vine(f, limb, R, R * 0.3, '#c9bb9c', '#64893f', 10);
    return [f.build({ smooth: 1 }), L.build(), seats];
  });
  const lists = kinds.map(() => []), crown = []; for (const P of track.paths) for (let s = 12, i = 0; s < P.length - 8; s += P.index ? 10 : 8.5, i++) { const q = track.at(P.index, s + (hash(i, 7) - 0.5) * 4, 0), dense = 0.5 + 0.5 * Math.sin(s / 46 + P.index); if (q.struct || q.gap || open.some(([a, b]) => !P.index && s > a && s < b) || hash(i, 5 + P.index) > 0.45 + dense * 0.5) continue; if (track.checkpoints.some(c => !P.index && Math.abs(c.s - s) < 8) || !P.index && (Math.abs(track.finish - s) < 9 || track.blockers.some(b => Math.abs(b.s - s) < 9))) continue; lists[Math.floor(hash(i, 3) * V)].push({ x: q.x, y: q.y, z: q.z, ry: q.h + (hash(i, 9) > 0.5 ? Math.PI : 0), sx: (P.wall + 2.6) / W, k: 1 });
    if (dense > 0.45) for (const d of [-1, 1]) { const c = track.at(P.index, s, d * (P.wall * 0.72 + hash(i, d) * 2.5)); crown.push({ x: c.x, y: c.y + 8.3 + hash(i, 11 + d) * 1.5, z: c.z, ry: hash(i) * 6, k: 1.25 + hash(i, 12) * 0.9 }); } }
  kinds.forEach(([a, b], v) => { if (!lists[v].length) return; root.add(instances(a, lists[v], { material: stem, cell: 70, range: [0, 190], receive: true }), instances(b, lists[v], { material: leaf, cell: 70, range: [0, 190], receive: true })); });
  // 가지에 앉거나 덩굴에 매달린 원숭이. 길 위 이벤트에 나오는 원숭이와 같은 모델이다
  const sit = [], hang = []; lists.forEach((l, v) => l.forEach((o, i) => { if (hash(i, v + 40) > 0.5) return; const near = kinds[v][2], e = near[Math.floor(hash(i, v + 41) * near.length)], k = o.sx, c = Math.cos(o.ry), s = Math.sin(o.ry), x = e.p[0] * k, z = e.p[2], side = Math.sign(e.p[0]) || 1; (e.hang ? hang : sit).push({ x: o.x + x * c + z * s, y: o.y + e.p[1] + (e.hang ? -e.r + 0.02 : e.r - 0.03), z: o.z - x * s + z * c, ry: o.ry + (e.hang ? Math.PI / 2 : Math.PI) + side * 0.5, rz: e.hang ? Math.PI : 0, yx: true, k: 1.25 }); }));
  const ape = animal(mats, 'macaque', { feet: 2, tint: '#f3e6d6' }); ape.parts.then(ps => ps.forEach(p => { for (const l of [sit, hang]) if (l.length) root.add(instances(p.geo, l, { material: p.mat, cell: 110, range: [0, 110] })); })); anim.push((dt, t) => ape.set(t, 0));
  plant('bush', crown, { range: 210, tint: ['#9fb77c', '#c0cc96', '#86a368'] }); anim.push((dt, t) => { sway.value = t; });
}

/** 황무지: 들판을 떠도는 모래 회오리 */
export function desert({ root, track, mats, anim, gridY }, soft) {
  const M = track.paths[0], N = Math.round(210 * mats.Q.density), devils = Array.from({ length: 5 }, (_, i) => {
    const pos = new Float32Array(N * 3), seed = new Float32Array(N * 2); for (let k = 0; k < N; k++) { seed[k * 2] = Math.random(); seed[k * 2 + 1] = Math.random() * 6.28; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 2));
    const m = mats.keep(new THREE.PointsMaterial({ color: '#d9a673', size: 7.5, map: soft, transparent: true, opacity: 0.3, depthWrite: false })); const u = { value: 0 }; m.onBeforeCompile = s => { s.uniforms.uT = u; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 seed; uniform float uT;').replace('#include <begin_vertex>', 'float h = fract(seed.x + uT * 0.11), a = seed.y + uT * (5.5 - h * 3.0), rr = 1.2 + h * h * 13.0 + sin(h * 9.0 + uT) * 0.8; vec3 transformed = vec3(cos(a) * rr + sin(uT * 0.7 + h * 4.0) * h * 5.0, h * 42.0, sin(a) * rr + cos(uT * 0.6 + h * 3.0) * h * 5.0);'); };
    const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 5; root.add(p); return { p, u, s: (i + 0.35) / 5 * M.length, side: i % 2 ? 1 : -1, i };
  });
  anim.push((dt, t, s) => {
    for (const d of devils) { const q = track.at(0, d.s + Math.sin(t * 0.07 + d.i) * 60, d.side * (M.wall + 30 + Math.sin(t * 0.13 + d.i * 2) * 18)); d.u.value = t; d.p.position.set(q.x, gridY(q.x, q.z) - 1, q.z); d.p.visible = !s || Math.hypot(q.x - s.x, q.z - s.z) < 420; }
  });
}
