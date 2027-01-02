// 길을 막는 미션 장애물. 같은 미션이라도 맵마다 다른 것이 막고 선다 (skin).
// 각 함수는 update(p, t, m)을 돌려준다. p 0=막힘 → 1=해결됨, m은 지금 풀고 있는 미션의 상태(없으면 null)
import * as THREE from 'three';
import { Geo, Surf, LOWPOLY, hash, rng, label } from './kit.js';
import { animal } from './wildlife.js';

const ease = p => p * p * (3 - 2 * p);
/** 하나 맞힐 때마다 더미가 덜컹거린다. 다 풀기 전에는 길이 막혀 있으므로 하나라도 먼저 치우지 않는다 (틈이 보이면 지나갈 수 있는 줄 안다) */
function stir(u, m, t, i) { const n = m?.n ?? 0; if (n > (u.n ?? 0)) u.at = t; u.n = n; const k = t - (u.at ?? -9); return k < 0.6 ? Math.sin(k * 42 + i) * 0.09 * (1 - k / 0.6) : 0; }
/** 그늘진 쪽도 무늬가 보이게 스스로 조금 밝힌다 */
const lit = (mats, m, k = 0.5) => { const c = mats.keep(m.clone()); c.emissive.set('#ffffff'); c.emissiveMap = c.map; c.emissiveIntensity = k; return c; };
const glow = (mats, color, k = 1) => mats.keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: k <= 1 }));
const mesh = (g, geo, mat, { cast = true } = {}) => { const m = new THREE.Mesh(geo instanceof Geo ? geo.build({ smooth: 0.7 }) : geo, mat); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
/** 모델 하나를 원하는 크기(가장 긴 변)로 놓는다 */
const place = (mats, parent, name, size, { tint, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0 } = {}) => mats.model(name).then(ps => { if (!ps.length) return; const o = new THREE.Group(); for (const p of name === 'snowmobile' ? ps : ps.slice(0, 1)) { let mat = p.mat; if (tint) { mat = mats.keep(mat.clone()); mat.color.set(tint); } mesh(o, p.geo, mat); } const b = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()); o.scale.setScalar(size / Math.max(b.x, b.y, b.z)); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); parent.add(o); });

const HERD = { geese: ['goose', 1.35, 1.5, 2], lizards: ['komodo', 1, 2.5, 4], goats: ['goat', 1.05, 1.9, 4], monkeys: ['macaque', 1.25, 1.6, 2] };
const PILE = {
  robots: { list: [['robot', 1.35]], n: 1.25, y: 0 }, logs: { list: [['dead_tree_trunk', 6.2]], n: 1.7, y: 0.15 },
  scrap: { list: [['parked', 4.1, '#8d5233'], ['old_tyre', 1], ['barrel_stove', 1.25], ['old_tyre', 1.1]], n: 1.2, y: 0 },
};

export const BLOCKERS = {
  /** 경적: 진짜 동물 떼가 길에 모여 있다가 달아난다 */
  horn(g, { skin, wall, mats }) {
    const [name, k, gap, feet] = HERD[skin], n = Math.ceil(wall * 2 / gap), r = rng(31), all = [], A = animal(mats, name, { feet, own: true });
    for (let i = 0; i < n; i++) { const c = new THREE.Group(); c.position.set(-wall + 0.8 + i * (wall * 2 - 1.6) / (n - 1), 0, i % 3 * 1.5 + r() * 0.8); c.userData = { x: c.position.x, r: r() * 6.28, s: k * (0.85 + r() * 0.3) }; c.scale.setScalar(c.userData.s); g.add(c); all.push(c); }
    A.parts.then(ps => all.forEach(c => ps.forEach(p => mesh(c, p.geo, p.mat))));
    return (p, t) => { A.set(t, p > 0 ? 1 : 0); all.forEach((c, i) => {
      const u = c.userData, side = i < n / 2 ? -1 : 1; c.visible = p < 1;
      c.position.x = u.x + side * ease(p) * 24; c.position.y = p > 0 ? Math.abs(Math.sin(t * 11 + i)) * 0.22 : 0;
      c.rotation.y = p > 0 ? side * Math.PI / 2 : u.r + Math.sin(t * 0.5 + i * 2) * 0.5; c.rotation.z = p > 0 ? Math.sin(t * 13 + i) * 0.09 : 0;
    }); };
  },
  /** 방향키: 엉킨 더미를 하나씩 치운다 */
  arrows(g, { skin, wall, mats }) {
    const r = rng(17), all = [], K = PILE[skin], n = Math.ceil(wall * (K?.n ?? 1.5));
    for (let i = 0; i < n; i++) {
      const o = new THREE.Group(), s = 0.85 + r() * 0.4; const lay = skin === 'logs' ? Math.floor(i / (n / 3)) : 0, row = Math.ceil(n / 3); o.position.set(lay || skin === 'logs' ? -wall + 1.6 + (i - lay * row) * (wall * 2 - 3.2) / (row - 1) + lay % 2 * 0.9 : -wall + 1.2 + i * (wall * 2 - 2.4) / (n - 1), (K?.y ?? 0) + lay * 0.62, skin === 'logs' ? lay * 0.5 + r() * 0.5 : r() * 2.2); o.userData = { p: o.position.clone(), a: r() * 2 - 1, ry: skin === 'logs' ? (r() - 0.5) * 0.35 : r() * 6.28 }; o.rotation.y = o.userData.ry; g.add(o); all.push(o);
      if (K) { const [name, size, tint] = K.list[i % K.list.length]; place(mats, o, name, size * s, { tint, rx: skin === 'robots' && i % 3 === 0 ? 1.45 : skin === 'scrap' && i % 4 === 1 ? 1.57 : 0, y: skin === 'robots' && i % 3 === 0 ? 0.4 : 0 }); }
      else { const q = 1.3 + r() * 1.1; mesh(o, new Geo().rock(q * 1.1, '#ffffff', 0, q * 0.55, 0, [1.15, 0.85, 1]).rock(q * 0.5, '#eef4f8', q * 0.9, 0.3, 0.5).build({ smooth: 1.2 }), mats.pbr('snow', { size: 3 })); if (i % 3 === 0) mesh(o, new Geo().cyl(0.14, 0.22, 4.5, '#cdb9a2', 0.3, q, 0, [0.4, 0, 1.1], 10), mats.pbr('bark', { size: 1.5 })); } // 눈사태: 눈덩이와 부러진 나무
    }
    return (p, t, m) => all.forEach((o, i) => { const u = o.userData, q = p, shake = stir(u, m, t, i), s = Math.sign(u.p.x + 0.01); o.visible = p < 1; o.position.set(u.p.x + s * q * (wall + 7), u.p.y + Math.sin(Math.min(1, q) * Math.PI) * 2.6, u.p.z + u.a * q * 6); o.rotation.set(q * 3 * u.a + shake * 0.5, u.ry + q * 2, q * -s * 2.6 + shake); });
  },
  /** 타이밍 */
  timing(g, o) { return { gate: parkingGate, portcullis, spikes }[o.skin](g, o); },
  /** 암호 */
  code(g, o) { return { door: slidingGate, bunker, pass: mountainGate, stonedoor: stoneDoor }[o.skin](g, o); },
  /** 기억: 레이저 울타리, 빛나는 문양 벽 */
  memory(g, o) { return { laser, glyph }[o.skin](g, o); },

  /** KAIST 퀴즈 게이트: 전광판이 달린 무인 정산소 */
  quiz(g, { wall, mats }) {
    const f = new Geo(), w = wall - 0.2; for (const s of [-1, 1]) f.box(0.7, 5.4, 0.9, '#e8eaec', s * w, 2.7, 0).box(0.74, 1.5, 0.94, '#1f5fa8', s * w, 1.1, 0).box(1.5, 0.2, 1.8, '#9aa0a5', s * w, 0.1, 0); f.box(w * 2 + 1.6, 1.5, 1.1, '#e8eaec', 0, 6, 0).box(w * 2 + 1.7, 0.2, 1.3, '#1f5fa8', 0, 6.85, 0); mesh(g, f, LOWPOLY);
    const sign = mesh(g, new THREE.PlaneGeometry(w * 1.5, 1.05), label('QUIZ GATE   ?', { bg: '#07101c', fg: '#6fd0ff', w: 768, h: 96 })); sign.position.set(0, 6, -0.57); sign.rotation.y = Math.PI;
    const lamps = [0, 1, 2].map(i => { const l = mesh(g, new THREE.SphereGeometry(0.17, 14, 10), glow(mats, '#3a4046'), { cast: false }); l.position.set(-0.6 + i * 0.6, 5.05, -0.5); return l; }), arm = boomArms(g, wall, ['#f4f5f6', '#1f5fa8']);
    return (p, t, m) => { lamps.forEach((l, i) => l.material.color.set(p > 0 || i < (m?.n ?? 0) ? '#46e08a' : Math.sin(t * 3 + i) > 0.3 ? '#ff6a3a' : '#3a2018')); arm(p); };
  },
  /** 배선: 고장 난 신호 제어함 / 폭발물 */
  wires(g, { skin, wall, mats, palette }) {
    if (skin === 'signalbox') {
      const f = new Geo(); for (const s of [-1, 1]) f.cyl(0.14, 0.18, 6.4, '#7c858a', s * (wall + 0.1), 3.2, 0.4, [0, 0, 0], 14); f.cyl(0.11, 0.11, wall * 2 + 0.4, '#7c858a', 0, 6.1, 0.4, [0, 0, 1.5708], 12); for (const x of [-wall * 0.45, wall * 0.45]) f.box(1.9, 0.66, 0.3, '#15181a', x, 5.9, 0.15); f.box(1.1, 1.7, 0.75, '#c3c8c6', wall - 1.1, 0.95, -0.5).box(1.2, 0.12, 0.85, '#8c9290', wall - 1.1, 1.85, -0.5).box(0.9, 1.35, 0.03, '#2a2d2e', wall - 1.1, 0.98, -0.89); mesh(g, f, LOWPOLY);
      const wire = new Geo(); ['#e0402c', '#2f7de0', '#e9b62c', '#3bb06a'].forEach((c, i) => wire.cyl(0.03, 0.03, 1.1 + i * 0.06, c, wall - 1.4 + i * 0.2, 0.95, -0.93, [0, 0, (hash(i) - 0.5) * 0.4], 6)); mesh(g, wire, LOWPOLY);
      const reds = []; for (const x of [-wall * 0.45, wall * 0.45]) for (let i = 0; i < 3; i++) { const l = mesh(g, new THREE.CircleGeometry(0.23, 20), glow(mats, '#200'), { cast: false }); l.position.set(x + (i - 1) * 0.58, 5.9, -0.02); l.rotation.y = Math.PI; reds.push([l, i]); } // 신호등: 빨강·노랑·초록이 뒤죽박죽 깜박인다
      const bars = []; for (let i = 0, n = Math.ceil(wall * 2 / 2.6); i < n; i++) { const b = new THREE.Group(); b.position.set(-wall + 1.3 + i * (wall * 2 - 2.6) / (n - 1), 0, 0.2); b.userData.x = b.position.x; g.add(b); bars.push(b); place(mats, b, 'concrete_road_barrier_02', 2.4); mesh(b, new Geo().box(0.16, 0.16, 0.16, '#ff8a2a', 0, 1.15, 0), glow(mats, '#ff8a2a', 1)); }
      const C = ['#ff2b1a', '#ffc02e', '#31e07a']; return (p, t) => { reds.forEach(([l, i], k) => l.material.color.set(p > 0 ? (i === 2 ? C[2] : '#111') : hash(Math.floor(t * 5), k) > 0.55 ? C[i] : '#141414')); bars.forEach(b => { const s = Math.sign(b.userData.x + 0.01); b.position.x = b.userData.x + s * ease(p) * (wall + 2); b.visible = p < 1; }); };
    }
    // 드럼통에 묶은 폭발물. 전선과 시한 장치가 달려 있다
    const all = [], f = new Geo(), C = ['#e0402c', '#2f7de0', '#e9b62c', '#3bb06a'], n = Math.ceil(wall * 2 / 2.1); for (let i = 0; i < n; i++) { const b = new THREE.Group(), x = -wall + 1 + i * (wall * 2 - 2) / (n - 1); b.position.set(x, 0, hash(i) * 0.8); g.add(b); all.push(b); place(mats, b, 'barrel_stove', 1.45, { tint: i % 2 ? '#b5563a' : '#9a8a6a' }); mesh(b, new Geo().cyl(0.09, 0.09, 0.62, '#b3241a', -0.13, 1.55, 0, [0, 0, 1.57], 10).cyl(0.09, 0.09, 0.62, '#b3241a', 0, 1.72, 0, [0, 0, 1.57], 10).cyl(0.09, 0.09, 0.62, '#b3241a', 0.1, 1.55, 0.15, [0, 0, 1.57], 10).box(0.3, 0.24, 0.1, '#1d1f20', 0, 1.62, -0.16), LOWPOLY); if (i) { const px = -wall + 1 + (i - 1) * (wall * 2 - 2) / (n - 1); for (let k = 0; k < 2; k++) f.cyl(0.028, 0.028, Math.hypot(x - px, 0.2), C[(i + k) % 4], (x + px) / 2, 1.62 - k * 0.3, 0.35, [0, 0, 1.5708 + (k ? 0.1 : -0.08)], 6); } }
    const cable = mesh(g, f, LOWPOLY), led = all.map(b => { const l = mesh(b, new THREE.SphereGeometry(0.06, 8, 6), glow(mats, '#ff2b1a', 1), { cast: false }); l.position.set(0, 1.64, -0.24); return l; }); void palette;
    return (p, t) => { cable.visible = p <= 0.02; led.forEach((l, i) => l.material.color.set(p > 0 ? '#35e07a' : Math.sin(t * 9 + i) > 0 ? '#ff2b1a' : '#300500')); all.forEach((b, i) => { const s = Math.sign(b.position.x + 0.01); b.visible = p < 1; b.position.x += p > 0 ? s * 0.02 : 0; b.position.y = -ease(p) * 2.4; void i; }); };
  },
  /** 전파: 교란 탑과 전기장 */
  tune(g, { wall, mats }) {
    const f = new Geo(), rust = mats.pbr('rust', { size: 2, rough: 0.7, metal: 0.35 }); for (const s of [-1, 1]) { const x = s * (wall + 0.9); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) f.cyl(0.06, 0.1, 9.5, '#c9b3a6', x + a * 0.55, 4.7, b * 0.55, [b * -0.05, 0, a * 0.05], 8); for (let y = 0.8; y < 9; y += 1.05) { const w = 1.3 - y * 0.085; f.box(w, 0.06, 0.06, '#a89084', x, y, w / 2, 0, 0, 0.7).box(w, 0.06, 0.06, '#a89084', x, y, -w / 2, 0, 0, -0.7).box(0.06, 0.06, w, '#a89084', x + w / 2, y, 0, 0.7).box(0.06, 0.06, w, '#a89084', x - w / 2, y, 0, -0.7); } f.cyl(0.03, 0.05, 3, '#8a8078', x, 10.8, 0, [0, 0, 0], 8); } mesh(g, f, rust);
    const dishes = [-1, 1].map(s => { const d = new THREE.Group(), q = new THREE.LatheGeometry(Array.from({ length: 9 }, (_, i) => new THREE.Vector2(i / 8 * 1.5, (i / 8) ** 2 * 0.55)), 28); const m = mesh(d, q, mats.keep(new THREE.MeshStandardMaterial({ color: '#b9aa98', roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide }))); m.rotation.x = -Math.PI / 2; d.position.set(s * (wall + 0.9), 7.6, -0.8); g.add(d); return d; });
    const field = mats.keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uA: { value: 1 }, uS: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 v; uniform float uT, uA, uS; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); } void main(){ float a = 0.0; for (int i = 0; i < 4; i++) { float f = float(i), y = 0.16 + f * 0.22 + 0.035 * sin(v.x * 21.0 + uT * (5.0 + f) + f * 2.0) + 0.02 * sin(v.x * 67.0 - uT * 13.0); a += 0.0035 / abs(v.y - y); } float grid = step(0.94, fract(v.x * 26.0)) + step(0.94, fract(v.y * 10.0)); float n = h(floor(v * vec2(90.0, 40.0)) + floor(uT * 14.0)); vec3 c = mix(vec3(1.0, 0.45, 0.16), vec3(0.35, 0.9, 1.0), uS); gl_FragColor = vec4(c * (a + grid * 0.07 + n * 0.09), (a + grid * 0.16 + n * 0.14) * uA); }' }));
    const sheet = mesh(g, new THREE.PlaneGeometry(wall * 2, 5), field, { cast: false }); sheet.position.y = 2.5;
    return (p, t, m) => { field.uniforms.uT.value = t; field.uniforms.uA.value = (1 - p) * (0.85 + 0.15 * Math.sin(t * 20)); field.uniforms.uS.value = m?.sig ?? 0; sheet.visible = p < 1; dishes.forEach((d, i) => { d.rotation.set(0.25, t * (i ? -0.5 : 0.5) * (1 - p), 0); }); };
  },
  /** 두드려 부수기: 얼음벽 / 덩굴 벽. 맞힐 때마다 한 조각씩 떨어진다 */
  whack(g, { skin, wall, mats }) {
    const ice = skin === 'icewall', all = [], r = rng(9), cols = Math.ceil(wall * 2 / (ice ? 2 : 1.5));
    if (ice) {
      const mat = mats.keep(new THREE.MeshPhysicalMaterial({ color: '#a7d3e6', roughness: 0.16, metalness: 0, transparent: true, opacity: 0.86, normalMap: mats.Q.normals ? mats.tex('tex/greyrock_n.webp', { repeat: 0.3 }) : null, normalScale: new THREE.Vector2(0.6, 0.6), envMapIntensity: 1.2, vertexColors: true })), snow = mats.pbr('snow', { size: 3 });
      for (let i = 0; i < cols; i++) for (let j = 0; j < 2; j++) { const o = new THREE.Group(), h = j ? 1.3 + r() * 1.5 : 2.2; o.position.set(-wall + 1 + i * (wall * 2 - 2) / (cols - 1), j ? 2.1 : 0, (r() - 0.5) * 0.7); mesh(o, new Geo().rock(1.35, i % 2 ? '#ffffff' : '#d5e9f2', 0, h / 2, 0, [0.95, h / 2.1, 0.8], [0, r() * 6, 0]).cone(0.42, 1.6, '#ffffff', r() - 0.5, h + 0.3, 0.2, 6, [0, 0, (r() - 0.5) * 0.4]).build({ smooth: 0.25 }), mat); if (j) mesh(o, new Geo().ball(0.95, '#ffffff', 0, h * 0.9, 0, [1.05, 0.34, 0.8]), snow); g.add(o); all.push(o); }
    } else {
      const bark = mats.pbr('bark', { size: 1.2, color: '#8e9a6a' }), leaf = leaves(mats);
      for (let i = 0; i < cols; i++) { const o = new THREE.Group(), x = -wall + 0.7 + i * (wall * 2 - 1.4) / (cols - 1); o.position.set(x, 0, (r() - 0.5) * 1.2); const f = new Geo(), L = new Geo(); for (let k = 0; k < 3; k++) { let px = (r() - 0.5) * 1.4, pz = (r() - 0.5) * 0.5; for (let y = 0; y < 7; y += 0.7) { const nx = px + (r() - 0.5) * 0.7, nz = pz + (r() - 0.5) * 0.35; rod(f, [px, y, pz], [nx, y + 0.76, nz], 0.07 + r() * 0.07, '#d8cfae'); for (let q = 0; q < 3; q++) blade(L, nx + (r() - 0.5) * 0.5, y + r() * 0.7, nz + (r() - 0.5) * 0.5, 0.28 + r() * 0.3, r, ['#3f7a35', '#5c9a3e', '#2f5f2c', '#7aa84a'][Math.floor(r() * 4)]); px = nx; pz = nz; } } mesh(o, f, bark); mesh(o, L.build(), leaf); g.add(o); all.push(o); }
    }
    return (p, t, m) => { all.forEach((o, i) => { const u = o.userData, q = Math.min(1, p * (1 + (i * 0.618 % 1) * 0.6)), shake = stir(u, m, t, i); u.y ??= o.position.y; u.z ??= o.position.z; if (ice) { o.position.y = u.y - q * q * (u.y + 2.6); o.rotation.x = -q * 1.3 + shake * 0.6; o.position.z = u.z - q * 1.6; } else { o.position.y = u.y + q * q * 9; o.rotation.z = Math.sin(t * 1.4 + i) * 0.025 + shake; } o.visible = q < 1; }); };
  },
  /** 균형: 눈에 빠진 설상차를 견인줄로 끌어낸다 */
  balance(g, { wall, mats }) {
    const load = new THREE.Group(); g.add(load); place(mats, load, 'snowmobile', 3.6, { ry: 1.57, x: 2.9 }); place(mats, load, 'snowmobile', 3.6, { ry: 1.2, x: -3.2, z: 0.6 }); const sled = new Geo().box(4.6, 0.25, 2.1, '#c8a684', 0, 0.55, 0.2); for (const z of [-0.9, 1.2]) sled.cyl(0.08, 0.08, 5.4, '#8f969b', 0, 0.16, z, [0, 0, 1.5708], 10); for (let i = 0; i < 5; i++) sled.box(1.1 + hash(i) * 0.5, 0.8 + hash(i, 2) * 0.4, 1, ['#b58d63', '#c9a47b', '#8f6f4e'][i % 3], -1.7 + i * 0.85, 1.1 + (i % 2) * 0.55, (hash(i, 3) - 0.5) * 0.7, 0, hash(i) * 0.4, 0); mesh(load, sled, mats.pbr('planks', { size: 1.5 }));
    const banks = new Geo(); for (let i = 0; i < 9; i++) banks.ball(1.1 + hash(i) * 0.5, '#ffffff', -wall + i * wall * 2 / 8, 0, 1.6 + hash(i, 2), [1.3, 0.55, 1]); const snow = mesh(g, banks.build({ smooth: 1.3 }), mats.pbr('snow', { size: 3 }));
    const pole = mesh(g, new Geo().cyl(0.16, 0.2, 3.4, '#9aa2a8', -wall - 1.2, 1.6, -0.6, [0, 0, 0], 12).cyl(0.42, 0.42, 0.9, '#e0762c', -wall - 1.2, 1.5, -0.6, [1.57, 0, 0], 16), LOWPOLY), rope = mesh(g, new THREE.CylinderGeometry(0.035, 0.035, 1, 8).rotateZ(Math.PI / 2), mats.keep(new THREE.MeshStandardMaterial({ color: '#2b2d2f', roughness: 0.6 }))); void pole;
    return (p, t, m) => { const q = ease(p), x = m?.x ?? 0; load.position.set(-q * (wall * 2 + 5), 0, 0); load.rotation.z += ((p > 0 ? 0 : x * 0.16 + Math.sin(t * 2) * 0.012) - load.rotation.z) * 0.15; load.visible = p < 1; snow.scale.y = 1 - q; snow.visible = p < 1; const x0 = -wall - 1.2, x1 = load.position.x - 4.6; rope.visible = p < 0.35; rope.position.set((x0 + x1) / 2, 1.2, -0.5); rope.scale.x = Math.max(0.1, Math.abs(x1 - x0)); };
  },
};

// ---------- 부품 ----------
export function rod(g, a, b, r, color) { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); return g.add(tube(), color, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [e.x, e.y, e.z], [r, L, r]); }
let tubeGeo = null; const tube = () => (tubeGeo ??= new THREE.CylinderGeometry(1, 1, 1, 7, 1, true).toNonIndexed());
/** 잎 한 장: 가운데가 접힌 마름모 */
export function blade(g, x, y, z, s, r, color) { const a = r() * 6.28, d = -0.3 - r() * 0.9, c = Math.cos(a), n = Math.sin(a), tip = [x + c * s * 1.5, y + d * s * 1.5, z + n * s * 1.5], m = [x + c * s * 0.7, y + d * s * 0.45, z + n * s * 0.7], w = s * 0.42, L = [m[0] - n * w, m[1] - 0.05, m[2] + c * w], R = [m[0] + n * w, m[1] - 0.05, m[2] - c * w]; g.tri([x, y, z], L, m, color).tri(m, L, tip, color).tri([x, y, z], m, R, color).tri(m, tip, R, color); }
export const leaves = mats => (mats.leafMat ??= mats.keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide, envMapIntensity: 0.5, emissive: '#1c2a10', emissiveIntensity: 0.5 })));

/** 양쪽에서 내려오는 차단봉 */
function boomArms(g, wall, [a, b]) {
  const arms = [-1, 1].map(s => { const k = new Geo(), n = Math.round((wall - 1.2) / 1.1); for (let i = 0; i < n; i++) k.box(1.1, 0.16, 0.09, i % 2 ? a : b, -s * (0.6 + i * 1.1), 0, 0); const m = mesh(g, k, LOWPOLY); m.position.set(s * (wall - 0.9), 1.12, -0.1); return [m, s]; });
  return p => arms.forEach(([m, s]) => { m.rotation.z = -s * ease(p) * 1.45; });
}
/** KAIST: 주차 차단기. 관리 부스와 카드 단말기 */
function parkingGate(g, { wall }) {
  const f = new Geo(); for (const s of [-1, 1]) f.box(0.42, 1.15, 0.42, '#e6b21e', s * (wall - 0.8), 0.58, -0.1).box(0.5, 0.08, 0.5, '#2a2d30', s * (wall - 0.8), 1.18, -0.1).box(1.2, 0.16, 1.6, '#a9aeb0', s * (wall - 0.8), 0.06, 0); f.box(1.5, 2.3, 1.6, '#dfe3e5', wall + 1, 1.15, 1.2).box(1.8, 0.16, 2, '#1f5fa8', wall + 1, 2.4, 1.2).box(1.3, 0.9, 0.05, '#26343c', wall + 1, 1.5, 0.38).box(0.06, 0.9, 1.3, '#26343c', wall + 0.23, 1.5, 1.2).box(0.24, 1.1, 0.2, '#33383b', -wall + 1.7, 0.55, -1.1); mesh(g, f, LOWPOLY);
  return boomArms(g, wall, ['#f3f2ec', '#d8401f']);
}
/** 설원: 터널 철창이 위로 올라간다 */
function portcullis(g, { wall, mats }) {
  const st = mats.pbr('concrete', { size: 3 }), f = new Geo(); for (const s of [-1, 1]) f.box(1.7, 7, 2.2, '#dfe4e8', s * (wall + 0.5), 3.5, 0).box(2, 0.6, 2.5, '#ffffff', s * (wall + 0.5), 7.2, 0); f.box(wall * 2 + 1, 1.8, 2.2, '#dfe4e8', 0, 7.2, 0).box(wall * 2 + 3, 0.5, 2.6, '#ffffff', 0, 8.3, 0); mesh(g, f, st);
  const k = new Geo(), n = Math.round(wall * 2 / 0.62); for (let i = 0; i <= n; i++) k.cyl(0.07, 0.07, 6.1, '#6f7a82', -wall + i * wall * 2 / n, 3.2, 0, [0, 0, 0], 8).cone(0.1, 0.35, '#8d979e', -wall + i * wall * 2 / n, 0.1, 0, 8, [Math.PI, 0, 0]); for (let y = 0.7; y < 6; y += 1.05) k.box(wall * 2, 0.11, 0.16, '#59646b', 0, y, 0); for (let i = 0; i < 16; i++) k.cone(0.07, 0.3 + hash(i) * 0.5, '#e7f4fb', -wall + hash(i, 2) * wall * 2, 5.5, -0.1, 6, [Math.PI, 0, 0]); const m = mesh(g, k, mats.keep(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.45 })));
  return (p, t, q) => { m.position.y = ease(p) * 5.9 + (q && !p ? q.n * 0.3 + Math.abs(Math.sin(t * 2)) * 0.06 : 0); m.visible = p < 1; };
}
/** 정글: 가시 말뚝이 땅에서 오르내린다 */
function spikes(g, { wall, mats }) {
  const base = new Geo().box(wall * 2, 0.16, 3.2, '#d8d6c8', 0, 0.02, 0); for (const s of [-1, 1]) base.box(1.3, 3.6, 1.6, '#cfd0c0', s * (wall + 0.5), 1.8, 0).box(1.6, 0.5, 1.9, '#e0e0d2', s * (wall + 0.5), 3.8, 0); mesh(g, base, lit(mats, mats.pbr('mossrock', { size: 3, color: '#dfe2d0' })));
  const bark = mats.pbr('bark', { size: 1.2, color: '#c9ab86' }), rows = [0, 1, 2].map(j => { const k = new Geo(), n = Math.round(wall * 2 / 0.85); for (let i = 0; i < n; i++) { const x = -wall + 0.5 + (i + (j % 2) * 0.5) * (wall * 2 - 1) / n, h = 2 + hash(i, j) * 0.7; k.cyl(0.13, 0.16, h, '#d9c3a2', x, h / 2, 0, [-0.16, 0, (hash(i, 3) - 0.5) * 0.14], 8).cone(0.14, 0.75, '#f1e3c8', x, h + 0.3, -h * 0.16, 8, [-0.16, 0, 0]); } const m = mesh(g, k, bark); m.position.z = (j - 1) * 1.05; return m; });
  return (p, t) => rows.forEach((m, j) => { m.position.y = p > 0 ? -ease(p) * 3.4 : -1.5 * Math.max(0, Math.sin(t * 2.2 + j * 2.1)) ** 2; m.visible = p < 1; });
}
/** KAIST 정문: 접이식 전동문 */
function slidingGate(g, { wall, mats }) {
  const f = new Geo(); for (const s of [-1, 1]) f.box(1.5, 4.6, 1.5, '#e9e5db', s * (wall + 0.6), 2.3, 0).box(1.7, 0.25, 1.7, '#c9c4b8', s * (wall + 0.6), 4.7, 0); mesh(g, f, mats.pbr('concrete', { size: 2.5 })); const sg = mesh(g, new THREE.PlaneGeometry(1.2, 2.6), label('KAIST', { bg: '#1f5fa8', fg: '#ffffff', w: 220, h: 480, size: 64 }), { cast: false }); sg.position.set(-wall - 0.6, 2.9, -0.77); sg.rotation.y = Math.PI;
  const steel = mats.keep(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.3 })), N = 9, panes = [-1, 1].map(s => Array.from({ length: N }, (_, i) => { const k = new Geo(), w = wall / N; for (const x of [-w * 0.45, w * 0.45]) k.cyl(0.05, 0.05, 1.75, '#dfe5e9', x, 0.95, 0, [0, 0, 0], 10); k.box(w, 0.07, 0.07, '#c4ccd1', 0, 1.75, 0).box(w, 0.07, 0.07, '#c4ccd1', 0, 0.3, 0).box(w * 1.25, 0.05, 0.05, '#b4bcc1', 0, 1.02, 0.03, 0, 0, 0.9).box(w * 1.25, 0.05, 0.05, '#b4bcc1', 0, 1.02, -0.03, 0, 0, -0.9).cyl(0.1, 0.1, 0.06, '#2a2d30', 0, 0.1, 0, [1.57, 0, 0], 10); const m = mesh(g, k, steel); m.userData = { s, i }; return m; })).flat();
  const head = [-1, 1].map(s => { const m = mesh(g, new Geo().box(0.5, 2.1, 0.45, '#1f5fa8', 0, 1.05, 0).box(0.2, 0.2, 0.2, '#ffb02a', 0, 2.2, 0), LOWPOLY); m.userData.s = s; return m; });
  return p => { const w = wall * (1 - ease(p) * 0.9); panes.forEach(m => { const { s, i } = m.userData; m.position.x = s * (wall - (i + 0.5) * w / N); m.scale.x = Math.max(0.12, w / wall); }); head.forEach(m => { m.position.x = m.userData.s * (wall - w + 0.25); }); };
}
/** 황무지: 경고 줄무늬를 칠한 벙커 철문 */
function bunker(g, { wall, mats }) {
  const con = mats.pbr('concrete', { size: 3, color: '#cbb497' }), rust = mats.pbr('rust', { size: 2.5, rough: 0.65, metal: 0.45 }), f = new Geo(); for (const s of [-1, 1]) f.box(2.6, 7.2, 3, '#e6dccb', s * (wall + 1), 3.4, 0, 0, 0, s * 0.06).box(1, 1, 0.3, '#3a3026', s * (wall + 0.9), 5, -1.55); f.box(wall * 2 + 4.6, 1.8, 3, '#e6dccb', 0, 7.5, 0); for (let i = 0; i < 9; i++) f.box(0.9 + hash(i), 0.55, 0.7, '#d8c39f', -wall - 1 + i * (wall * 2 + 2) / 8, 8.6, -0.5, 0, hash(i, 2), 0); mesh(g, f, con);
  const doors = [-1, 1].map(s => { const d = new Geo().box(wall, 6.6, 0.55, '#c6b4a8', s * wall / 2, 3.3, 0); for (let i = 0; i < 4; i++) d.box(wall * 0.94, 0.34, 0.75, '#9c8b80', s * wall / 2, 0.9 + i * 1.6, 0); for (let i = 0; i < 24; i++) d.cyl(0.07, 0.07, 0.72, '#e8dcd2', s * (0.5 + (i % 6) * (wall - 1) / 5), 0.9 + Math.floor(i / 6) * 1.6, 0, [1.57, 0, 0], 8); const m = mesh(g, d, rust), h = new Geo(); for (let i = 0; i < 7; i++) h.box(0.62, 0.5, 0.04, i % 2 ? '#1b1a18' : '#e2a91c', s * 0.34, 0.5 + i * 0.95, -0.31, 0, 0, 0.5); mesh(m, h, LOWPOLY); return [m, s]; });
  const lamp = mesh(g, new THREE.SphereGeometry(0.24, 14, 10), glow(mats, '#ff3a1c'), { cast: false }); lamp.position.set(0, 7.4, -1.6);
  return (p, t) => { lamp.material.color.set(p > 0 ? '#3ce07a' : Math.sin(t * 5) > 0 ? '#ff3a1c' : '#3a0d05'); doors.forEach(([m, s]) => { m.position.x = s * ease(p) * (wall + 1); m.visible = p < 1; }); };
}
/** 설원: 눈 덮인 통나무 관문 */
function mountainGate(g, { wall, mats }) {
  const bark = mats.pbr('bark', { size: 1.6 }), plank = mats.pbr('planks', { size: 2 }), f = new Geo(); for (const s of [-1, 1]) for (const z of [-0.6, 0.6]) f.cyl(0.42, 0.5, 7.4, '#cdb9a2', s * (wall + 0.5), 3.6, z, [0, 0, 0], 12); f.cyl(0.36, 0.36, wall * 2 + 4, '#cdb9a2', 0, 6.6, -0.6, [0, 0, 1.5708], 12).cyl(0.36, 0.36, wall * 2 + 4, '#cdb9a2', 0, 6.6, 0.6, [0, 0, 1.5708], 12); mesh(g, f, bark);
  const roof = new Geo(); for (const s of [-1, 1]) roof.box(wall * 2 + 5, 0.22, 2.2, '#9a7d62', 0, 7.7, s * 0.85, s * 0.62, 0, 0); mesh(g, roof, plank); const cap = new Geo(); for (const s of [-1, 1]) cap.box(wall * 2 + 5.2, 0.34, 2.2, '#ffffff', 0, 7.95, s * 0.87, s * 0.62, 0, 0); mesh(g, cap, mats.pbr('snow', { size: 4 }));
  const ice = new Geo(); for (let i = 0; i < 26; i++) ice.cone(0.07 + hash(i) * 0.06, 0.4 + hash(i, 2) * 0.9, '#dff1f9', -wall - 1.6 + i * (wall * 2 + 3.2) / 25, 6.7 - hash(i, 2) * 0.45, -1.75, 7, [Math.PI, 0, 0]); mesh(g, ice, mats.keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, transparent: true, opacity: 0.8 })));
  const doors = [-1, 1].map(s => { const h = new THREE.Group(), d = new Geo(); for (let i = 0; i < 8; i++) d.box(wall / 8 * 0.95, 5.9, 0.28, i % 2 ? '#c9ab8b' : '#b8977a', -s * (i + 0.5) * wall / 8, 3.05, 0); for (const y of [1, 5]) d.box(wall * 0.98, 0.42, 0.42, '#6f5a48', -s * wall / 2, y, 0); d.box(wall * 1.25, 0.34, 0.36, '#6f5a48', -s * wall / 2, 3, 0, 0, 0, s * 0.68); mesh(h, d, plank); h.position.x = s * wall; g.add(h); return [h, s]; });
  return p => doors.forEach(([h, s]) => { h.rotation.y = s * ease(p) * 1.7; });
}
/** 정글: 유적의 돌문이 땅으로 꺼진다 */
function stoneDoor(g, { wall, mats }) {
  const moss = lit(mats, mats.pbr('mossrock', { size: 3, color: '#e6e9d6', bump: 1.4 })), f = new Geo(); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) f.box(2.3 - i * 0.16, 1.5, 2.4 - i * 0.16, hash(i, s) > 0.5 ? '#d9dbca' : '#c4c7b4', s * (wall + 0.8), 0.7 + i * 1.5, 0, 0, hash(i, s) * 0.08, 0); f.box(wall * 2 + 4.6, 1.4, 2.6, '#d3d5c4', 0, 8, 0).box(wall * 1.3, 1.1, 2.3, '#c3c6b3', 0, 9.2, 0); mesh(g, f, moss);
  const d = new Geo(); d.box(wall * 2 - 0.1, 7.2, 0.9, '#bfc2b0', 0, 3.6, 0); const C = ['#e3e5d5', '#a9ad99']; for (let r = 2.5, i = 0; r > 0.4; r -= 0.52, i++) d.cyl(r, r, 0.24 + i * 0.14, C[i % 2], 0, 3.9, -0.45, [1.5708, 0, 0], 36); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; d.box(0.34, 0.6, 0.3, '#dfe1d1', Math.cos(a) * 3, 3.9 + Math.sin(a) * 3, -0.48, 0, 0, a + 1.57); } for (const s of [-1, 1]) for (let i = 0; i < 4; i++) d.box(1.5, 0.9, 0.26, C[i % 2], s * (wall - 1.5), 1.2 + i * 1.6, -0.48); const m = mesh(g, d, moss);
  const eye = mesh(m, new THREE.CircleGeometry(0.42, 28), glow(mats, '#ff7a2a'), { cast: false }); eye.position.set(0, 3.9, -1.2); eye.rotation.y = Math.PI;
  return (p, t) => { m.position.y = -ease(p) * 7.6; m.position.x = p > 0 && p < 1 ? Math.sin(t * 50) * 0.03 : 0; eye.material.color.setRGB(1, 0.35 + Math.sin(t * 3) * 0.15, 0.1); m.visible = p < 1; };
}
/** 황무지: 레이저 울타리 */
function laser(g, { wall, mats }) {
  const posts = new Geo(); for (const s of [-1, 1]) { posts.box(1, 4.6, 1, '#cdbaae', s * (wall - 0.4), 2.3, 0).box(1.4, 0.5, 1.4, '#a8968a', s * (wall - 0.4), 0.2, 0).box(1.2, 0.4, 1.2, '#a8968a', s * (wall - 0.4), 4.7, 0).cyl(0.05, 0.05, 2, '#8a7a70', s * (wall - 0.4), 5.8, 0, [0, 0, 0], 8); for (const y of [0.6, 1.3, 2, 2.7, 3.4]) posts.cyl(0.13, 0.13, 0.3, '#3a302a', s * (wall - 0.95), y, 0, [0, 0, 1.57], 12); } mesh(g, posts, mats.pbr('rust', { size: 2, rough: 0.7, metal: 0.35 }));
  const mk = (r, o) => mats.keep(new THREE.MeshBasicMaterial({ color: r, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false })), core = mk('#ffd0c8', 1), halo = mk('#ff2a3a', 0.35), beams = [0.6, 1.3, 2, 2.7, 3.4].map(y => { const b = new THREE.Group(), L = wall * 2 - 1.6; for (const [r, m] of [[0.03, core], [0.11, halo]]) { const q = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, 10, 1, true).rotateZ(Math.PI / 2), m); b.add(q); } b.position.y = y; g.add(b); return b; });
  return (p, t, m) => { halo.opacity = 0.3 + 0.14 * Math.sin(t * 9); beams.forEach((b, i) => { b.visible = p < 1 && (p <= 0 || hash(Math.floor(t * 20), i) > p); b.position.z = m ? Math.sin(t * 1.5 + i) * 0.1 : 0; }); };
}
/** 정글: 빛나는 문양 네 개가 새겨진 돌벽 */
function glyph(g, { wall, mats }) {
  const moss = lit(mats, mats.pbr('mossrock', { size: 3, color: '#dfe3cf', bump: 1.4 })), C = ['#3ee0a0', '#ffb03a', '#4fb4ff', '#ff5d7a'], slabs = [0, 1, 2, 3].map(i => {
    const w = wall * 2 / 4, o = new THREE.Group(), k = new Geo().box(w * 0.96, 5.4 + hash(i) * 0.9, 1, hash(i) > 0.5 ? '#dadccb' : '#c5c8b5', 0, 2.7, 0).box(w * 0.7, 2.3, 0.2, '#8f9382', 0, 2.9, -0.52); mesh(o, k, moss); const mat = glow(mats, C[i]), s = new Geo(), L = (x0, y0, x1, y1) => { const a = Math.atan2(y1 - y0, x1 - x0); s.box(Math.hypot(x1 - x0, y1 - y0) + 0.1, 0.13, 0.06, '#ffffff', (x0 + x1) / 2, 2.9 + (y0 + y1) / 2, -0.66, 0, 0, a); };
    [() => { L(-0.7, -0.7, 0, 0.8); L(0, 0.8, 0.7, -0.7); L(0.7, -0.7, -0.7, -0.7); L(0, -0.3, 0, 0.3); }, () => { L(-0.7, 0, 0, 0.8); L(0, 0.8, 0.7, 0); L(0.7, 0, 0, -0.8); L(0, -0.8, -0.7, 0); }, () => { L(-0.7, 0.7, 0.7, 0.7); L(0.7, 0.7, 0.7, -0.2); L(0.7, -0.2, -0.3, -0.2); L(-0.3, -0.2, -0.3, 0.3); L(-0.7, -0.7, 0.7, -0.7); }, () => { L(-0.7, 0.7, 0.7, -0.7); L(-0.7, -0.7, 0.7, 0.7); L(-0.8, 0, 0.8, 0); }][i](); mesh(o, s, mat, { cast: false }); o.position.x = -wall + (i + 0.5) * w; g.add(o); return [o, mat, new THREE.Color(C[i])]; });
  return (p, t, m) => slabs.forEach(([o, mat, c], i) => { const on = m?.lit === i ? 1 : p > 0 ? 1 : 0.24 + 0.08 * Math.sin(t * 2 + i); mat.color.copy(c).multiplyScalar(on); o.position.y = -ease(Math.max(0, Math.min(1, p * 1.4 - i * 0.1))) * 6.6; o.visible = p < 1; });
}
