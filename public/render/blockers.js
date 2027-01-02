// 길을 막는 미션 장애물. 같은 미션이라도 맵마다 다른 것이 막고 선다 (skin).
// 각 함수는 update(p, t, m)을 돌려준다. p 0=막힘 → 1=해결됨, m은 지금 풀고 있는 미션의 상태(없으면 null)
import * as THREE from 'three';
import { Leaves, leaves, stone, vine } from './structures.js';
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
export const place = (mats, parent, name, size, { tint, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0 } = {}) => mats.model(name).then(ps => { if (!ps.length) return; const o = new THREE.Group(); for (const p of name === 'snowmobile' ? ps : ps.slice(0, 1)) { let mat = p.mat; if (tint) { mat = mats.keep(mat.clone()); mat.color.set(tint); } mesh(o, p.geo, mat); } const b = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()); o.scale.setScalar(size / Math.max(b.x, b.y, b.z)); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); parent.add(o); });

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
  timing(g, o) { return { gate: parkingGate, portcullis, spikes, crusher }[o.skin](g, o); },
  /** 암호 */
  code(g, o) { return { door: slidingGate, bunker, pass: mountainGate, stonedoor: stoneDoor }[o.skin](g, o); },
  /** 기억: 레이저 울타리, 빛나는 문양 벽 */
  memory(g, o) { return { laser, glyph, ledwall, crystals }[o.skin](g, o); },

  /** KAIST 퀴즈 게이트: 전광판이 달린 무인 정산소 */
  quiz(g, { wall, mats }) {
    const f = new Geo(), w = wall - 0.2; for (const s of [-1, 1]) f.box(0.7, 5.4, 0.9, '#e8eaec', s * w, 2.7, 0).box(0.74, 1.5, 0.94, '#1f5fa8', s * w, 1.1, 0).box(1.5, 0.2, 1.8, '#9aa0a5', s * w, 0.1, 0); f.box(w * 2 + 1.6, 1.5, 1.1, '#e8eaec', 0, 6, 0).box(w * 2 + 1.7, 0.2, 1.3, '#1f5fa8', 0, 6.85, 0); mesh(g, f, LOWPOLY);
    const sign = mesh(g, new THREE.PlaneGeometry(w * 1.5, 1.05), label('QUIZ GATE   ?', { bg: '#07101c', fg: '#6fd0ff', w: 768, h: 96 })); sign.position.set(0, 6, -0.57); sign.rotation.y = Math.PI;
    const lamps = [0, 1, 2].map(i => { const l = mesh(g, new THREE.SphereGeometry(0.17, 14, 10), glow(mats, '#3a4046'), { cast: false }); l.position.set(-0.6 + i * 0.6, 5.05, -0.5); return l; }), arm = boomArms(g, wall, ['#f4f5f6', '#1f5fa8']);
    return (p, t, m) => { lamps.forEach((l, i) => l.material.color.set(p > 0 || i < (m?.n ?? 0) ? '#46e08a' : Math.sin(t * 3 + i) > 0.3 ? '#ff6a3a' : '#3a2018')); arm(p); };
  },
  /** 배선: 고장 난 신호 제어함 / 폭발물 */
  wires(g, { skin, wall, mats, palette }) {
    if (skin === 'generator') return generator(g, { wall, mats });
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
  tune(g, { skin, wall, mats }) {
    if (skin === 'drones') return drones(g, { wall, mats }); if (skin === 'idols') return idols(g, { wall, mats });
    const f = new Geo(), rust = mats.pbr('rust', { size: 2, rough: 0.7, metal: 0.35 }); for (const s of [-1, 1]) { const x = s * (wall + 0.9); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) f.cyl(0.06, 0.1, 9.5, '#c9b3a6', x + a * 0.55, 4.7, b * 0.55, [b * -0.05, 0, a * 0.05], 8); for (let y = 0.8; y < 9; y += 1.05) { const w = 1.3 - y * 0.085; f.box(w, 0.06, 0.06, '#a89084', x, y, w / 2, 0, 0, 0.7).box(w, 0.06, 0.06, '#a89084', x, y, -w / 2, 0, 0, -0.7).box(0.06, 0.06, w, '#a89084', x + w / 2, y, 0, 0.7).box(0.06, 0.06, w, '#a89084', x - w / 2, y, 0, -0.7); } f.cyl(0.03, 0.05, 3, '#8a8078', x, 10.8, 0, [0, 0, 0], 8); } mesh(g, f, rust);
    const dishes = [-1, 1].map(s => { const d = new THREE.Group(), q = new THREE.LatheGeometry(Array.from({ length: 9 }, (_, i) => new THREE.Vector2(i / 8 * 1.5, (i / 8) ** 2 * 0.55)), 28); const m = mesh(d, q, mats.keep(new THREE.MeshStandardMaterial({ color: '#b9aa98', roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide }))); m.rotation.x = -Math.PI / 2; d.position.set(s * (wall + 0.9), 7.6, -0.8); g.add(d); return d; });
    const field = waves(g, mats, wall, 5, [1, 0.45, 0.16], [0.35, 0.9, 1]);
    return (p, t, m) => { field(p, t, m); dishes.forEach((d, i) => { d.rotation.set(0.25, t * (i ? -0.5 : 0.5) * (1 - p), 0); }); };
  },
  /** 두드려 부수기: 얼음벽 / 덩굴 벽. 맞힐 때마다 한 조각씩 떨어진다 */
  whack(g, { skin, wall, mats }) {
    if (skin === 'sheets') return sheets(g, { wall, mats });
    const ice = skin === 'icewall', all = [], r = rng(9), cols = Math.ceil(wall * 2 / (ice ? 2 : 1.5));
    if (ice) {
      const mat = mats.keep(new THREE.MeshPhysicalMaterial({ color: '#a7d3e6', roughness: 0.16, metalness: 0, transparent: true, opacity: 0.86, normalMap: mats.Q.normals ? mats.tex('tex/greyrock_n.webp', { repeat: 0.3 }) : null, normalScale: new THREE.Vector2(0.6, 0.6), envMapIntensity: 1.2, vertexColors: true })), snow = mats.pbr('snow', { size: 3 });
      for (let i = 0; i < cols; i++) for (let j = 0; j < 2; j++) { const o = new THREE.Group(), h = j ? 1.3 + r() * 1.5 : 2.2; o.position.set(-wall + 1 + i * (wall * 2 - 2) / (cols - 1), j ? 2.1 : 0, (r() - 0.5) * 0.7); mesh(o, new Geo().rock(1.35, i % 2 ? '#ffffff' : '#d5e9f2', 0, h / 2, 0, [0.95, h / 2.1, 0.8], [0, r() * 6, 0]).cone(0.42, 1.6, '#ffffff', r() - 0.5, h + 0.3, 0.2, 6, [0, 0, (r() - 0.5) * 0.4]).build({ smooth: 0.25 }), mat); if (j) mesh(o, new Geo().ball(0.95, '#ffffff', 0, h * 0.9, 0, [1.05, 0.34, 0.8]), snow); g.add(o); all.push(o); }
    } else {
      const bark = mats.pbr('bark', { size: 1.2, color: '#8e9a6a' }), leaf = leaves(mats);
      for (let i = 0; i < cols; i++) { const o = new THREE.Group(), x = -wall + 0.7 + i * (wall * 2 - 1.4) / (cols - 1); o.position.set(x, 0, (r() - 0.5) * 1.2); const f = new Geo(), L = new Leaves(); for (let k = 0; k < 3; k++) { let px = (r() - 0.5) * 1.4, pz = (r() - 0.5) * 0.5; const line = [[px, 0, pz]], R = 0.08 + r() * 0.07; for (let y = 0; y < 7; y += 0.7) { const nx = px + (r() - 0.5) * 0.7, nz = pz + (r() - 0.5) * 0.35; line.push([nx, y + 0.7, nz]); for (let q = 0; q < 3; q++) blade(L, nx + (r() - 0.5) * 0.5, y + r() * 0.7, nz + (r() - 0.5) * 0.5, 0.28 + r() * 0.3, r, ['#3f7a35', '#5c9a3e', '#2f5f2c', '#7aa84a'][Math.floor(r() * 4)]); px = nx; pz = nz; } vine(f, line, R * 0.55, R * 1.2, '#d8cfae', '#6f9a45'); } mesh(o, f, bark); mesh(o, L.build(), leaf); g.add(o); all.push(o); }
    }
    return (p, t, m) => { all.forEach((o, i) => { const u = o.userData, q = Math.min(1, p * (1 + (i * 0.618 % 1) * 0.6)), shake = stir(u, m, t, i); u.y ??= o.position.y; u.z ??= o.position.z; if (ice) { o.position.y = u.y - q * q * (u.y + 2.6); o.rotation.x = -q * 1.3 + shake * 0.6; o.position.z = u.z - q * 1.6; } else { o.position.y = u.y + q * q * 9; o.rotation.z = Math.sin(t * 1.4 + i) * 0.025 + shake; } o.visible = q < 1; }); };
  },
  /** 균형: 눈에 빠진 설상차를 견인줄로 끌어낸다 */
  balance(g, { skin, wall, mats }) {
    if (skin === 'hanglog') return hanglog(g, { wall, mats });
    const load = new THREE.Group(); g.add(load); place(mats, load, 'snowmobile', 3.6, { ry: 1.57, x: 2.9 }); place(mats, load, 'snowmobile', 3.6, { ry: 1.2, x: -3.2, z: 0.6 }); const sled = new Geo().box(4.6, 0.25, 2.1, '#c8a684', 0, 0.55, 0.2); for (const z of [-0.9, 1.2]) sled.cyl(0.08, 0.08, 5.4, '#8f969b', 0, 0.16, z, [0, 0, 1.5708], 10); for (let i = 0; i < 5; i++) sled.box(1.1 + hash(i) * 0.5, 0.8 + hash(i, 2) * 0.4, 1, ['#b58d63', '#c9a47b', '#8f6f4e'][i % 3], -1.7 + i * 0.85, 1.1 + (i % 2) * 0.55, (hash(i, 3) - 0.5) * 0.7, 0, hash(i) * 0.4, 0); mesh(load, sled, mats.pbr('planks', { size: 1.5 }));
    const banks = new Geo(); for (let i = 0; i < 9; i++) banks.ball(1.1 + hash(i) * 0.5, '#ffffff', -wall + i * wall * 2 / 8, 0, 1.6 + hash(i, 2), [1.3, 0.55, 1]); const snow = mesh(g, banks.build({ smooth: 1.3 }), mats.pbr('snow', { size: 3 }));
    const pole = mesh(g, new Geo().cyl(0.16, 0.2, 3.4, '#9aa2a8', -wall - 1.2, 1.6, -0.6, [0, 0, 0], 12).cyl(0.42, 0.42, 0.9, '#e0762c', -wall - 1.2, 1.5, -0.6, [1.57, 0, 0], 16), LOWPOLY), rope = mesh(g, new THREE.CylinderGeometry(0.035, 0.035, 1, 8).rotateZ(Math.PI / 2), mats.keep(new THREE.MeshStandardMaterial({ color: '#2b2d2f', roughness: 0.6 }))); void pole;
    return (p, t, m) => { const q = ease(p), x = m?.x ?? 0; load.position.set(-q * (wall * 2 + 5), 0, 0); load.rotation.z += ((p > 0 ? 0 : x * 0.16 + Math.sin(t * 2) * 0.012) - load.rotation.z) * 0.15; load.visible = p < 1; snow.scale.y = 1 - q; snow.visible = p < 1; const x0 = -wall - 1.2, x1 = load.position.x - 4.6; rope.visible = p < 0.35; rope.position.set((x0 + x1) / 2, 1.2, -0.5); rope.scale.x = Math.max(0.1, Math.abs(x1 - x0)); };
  },
};

// ---------- 부품 ----------
export function rod(g, a, b, r, color) { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); return g.add(tube(), color, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [e.x, e.y, e.z], [r, L, r]); }
let tubeGeo = null; const tube = () => (tubeGeo ??= new THREE.CylinderGeometry(1, 1, 1, 7, 1, true).toNonIndexed());
/** 잎 한 장. g는 Leaves 묶음이다 (structures.js) */
export const blade = (g, x, y, z, s, r, color) => g.leaf(x, y, z, s, r, color);
export { leaves };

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
  const moss = lit(mats, mats.pbr('mossrock', { size: 3, color: '#e6e9d6', bump: 1.4 })), f = new Geo(); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) f.add(stone(2.5 - i * 0.14 + hash(i, s + 3) * 0.3, 1.56, 2.5 - i * 0.16, i * 2 + s), hash(i, s) > 0.5 ? '#d9dbca' : '#b9bda7', [s * (wall + 0.8) + (hash(i, s + 7) - 0.5) * 0.2, 0.7 + i * 1.5, 0], [0, hash(i, s) * 0.16 - 0.08, (hash(i, s + 9) - 0.5) * 0.05]); for (let i = 0, n = 5, W = (wall * 2 + 4.8) / n; i < n; i++) f.add(stone(W - 0.04, 1.5 + hash(i, 4) * 0.25, 2.7 + hash(i, 5) * 0.3, i + 20), i % 2 ? '#d3d5c4' : '#bfc3ae', [-wall - 2.4 + (i + 0.5) * W, 8 + (hash(i, 6) - 0.5) * 0.14, 0], [0, 0, (hash(i, 7) - 0.5) * 0.04]); for (let i = 0; i < 3; i++) f.add(stone(wall * 0.46, 1.1 + hash(i) * 0.3, 2.2, i + 30), '#c3c6b3', [(i - 1) * wall * 0.46, 9.3, 0], [0, (hash(i, 2) - 0.5) * 0.1, (hash(i, 3) - 0.5) * 0.06]); mesh(g, f.build({ smooth: 0.9 }), moss); const L = new Leaves(), V2 = new Geo(), r = rng(77); for (let i = 0; i < 15; i++) { const x = -wall - 1.6 + i * (wall * 2 + 3.2) / 14, n = 3 + Math.floor(r() * (Math.abs(x) > wall * 0.7 ? 8 : 2)), line = [[x, 8.75, -1.3]]; for (let q = 1; q <= n; q++) { line.push([x + (r() - 0.5) * 0.2, 8.75 - q * 0.45, -1.5 - r() * 0.12]); for (let c = 0; c < 4; c++) blade(L, line[q][0] + (r() - 0.5) * 0.3, line[q][1] + r() * 0.4, line[q][2] - 0.05, 0.16 + r() * 0.16, r, ['#4d8a38', '#6ca548', '#38692f'][c % 3]); } vine(V2, line, 0.05, 0.015, '#9c9a70'); } mesh(g, V2, mats.pbr('bark', { size: 1.2 })); mesh(g, L.build(), leaves(mats));
  const d = new Geo(); d.add(stone(wall * 2 - 0.1, 7.2, 0.95, 41, { wear: 0.12, rough: 0.05 }), '#bfc2b0', [0, 3.6, 0]); const C = ['#e3e5d5', '#a9ad99']; for (let r = 2.5, i = 0; r > 0.4; r -= 0.52, i++) d.cyl(r, r, 0.24 + i * 0.14, C[i % 2], 0, 3.9, -0.45, [1.5708, 0, 0], 36); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; d.box(0.34, 0.6, 0.3, '#dfe1d1', Math.cos(a) * 3, 3.9 + Math.sin(a) * 3, -0.48, 0, 0, a + 1.57); } for (const s of [-1, 1]) for (let i = 0; i < 4; i++) d.box(1.5, 0.9, 0.26, C[i % 2], s * (wall - 1.5), 1.2 + i * 1.6, -0.48); const m = mesh(g, d, moss);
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
    [() => { L(-0.7, -0.7, 0, 0.8); L(0, 0.8, 0.7, -0.7); L(0.7, -0.7, -0.7, -0.7); L(0, -0.3, 0, 0.3); }, () => { L(-0.7, 0, 0, 0.8); L(0, 0.8, 0.7, 0); L(0.7, 0, 0, -0.8); L(0, -0.8, -0.7, 0); }, () => { L(-0.7, 0.7, 0.7, 0.7); L(0.7, 0.7, 0.7, -0.2); L(0.7, -0.2, -0.3, -0.2); L(-0.3, -0.2, -0.3, 0.3); L(-0.7, -0.7, 0.7, -0.7); }, () => { L(-0.7, 0.7, 0.7, -0.7); L(-0.7, -0.7, 0.7, 0.7); L(-0.8, 0, 0.8, 0); }][i](); mesh(o, s, mat, { cast: false }); o.position.x = wall - (i + 0.5) * w; g.add(o); return [o, mat, new THREE.Color(C[i])]; });
  return (p, t, m) => slabs.forEach(([o, mat, c], i) => { const on = m?.lit === i ? 1 : p > 0 ? 1 : 0.24 + 0.08 * Math.sin(t * 2 + i); mat.color.copy(c).multiplyScalar(on); o.position.y = -ease(Math.max(0, Math.min(1, p * 1.4 - i * 0.1))) * 6.6; o.visible = p < 1; });
}

// ---------- 판마다 섞여 나오는 장애물 ----------
/** 도로를 가로지르는 일렁이는 전파막. 주파수가 가까워질수록 from에서 to 색으로 바뀐다 */
function waves(g, mats, wall, h, from, to) {
  const u = { from: new THREE.Color(...from), to: new THREE.Color(...to) }, field = mats.keep(SHADER(u.from, u.to)), sheet = mesh(g, new THREE.PlaneGeometry(wall * 2, h), field, { cast: false }); sheet.position.y = h / 2;
  return (p, t, m) => { field.uniforms.uT.value = t; field.uniforms.uA.value = (1 - p) * (0.85 + 0.15 * Math.sin(t * 20)); field.uniforms.uS.value = m?.sig ?? 0; sheet.visible = p < 1; };
}
function SHADER(from, to) { return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uA: { value: 1 }, uS: { value: 0 }, uC: { value: new THREE.Color(from) }, uD: { value: new THREE.Color(to) } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 v; uniform float uT, uA, uS; uniform vec3 uC, uD; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); } void main(){ float a = 0.0; for (int i = 0; i < 4; i++) { float f = float(i), y = 0.16 + f * 0.22 + 0.035 * sin(v.x * 21.0 + uT * (5.0 + f) + f * 2.0) + 0.02 * sin(v.x * 67.0 - uT * 13.0); a += 0.0035 / abs(v.y - y); } float grid = step(0.94, fract(v.x * 26.0)) + step(0.94, fract(v.y * 10.0)); float n = h(floor(v * vec2(90.0, 40.0)) + floor(uT * 14.0)); vec3 c = mix(uC, uD, uS); gl_FragColor = vec4(c * (a + grid * 0.07 + n * 0.09), (a + grid * 0.16 + n * 0.14) * uA); }' }); }
/** KAIST: 길을 메운 드론 떼. 조종 전파가 잡히면 한꺼번에 날아오른다 */
function drones(g, { wall, mats }) {
  const body = new Geo().box(0.42, 0.16, 0.5, '#eceff1', 0, 0, 0).box(0.3, 0.1, 0.36, '#2b3238', 0, 0.12, 0).ball(0.1, '#11161a', 0, -0.12, -0.2); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { body.box(0.62, 0.05, 0.08, '#2b3238', x * 0.33, 0.02, z * 0.33, 0, x * z * 0.785, 0).cyl(0.075, 0.09, 0.16, '#1f5fa8', x * 0.56, 0.06, z * 0.56, [0, 0, 0], 12).cyl(0.02, 0.02, 0.22, '#9aa3a9', x * 0.3, -0.2, z * 0.26, [0, 0, 0], 6); }
  const geo = body.build({ smooth: 0.7 }), disc = new THREE.CircleGeometry(0.34, 24).rotateX(-Math.PI / 2), blur = mats.keep(new THREE.MeshBasicMaterial({ color: '#cfd8de', transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })), led = glow(mats, '#ff6a2a', 1.2), all = [];
  const cols = Math.ceil(wall * 2 / 1.45), rows = [0.75, 1.75, 2.75];
  rows.forEach((y, j) => { for (let i = 0; i < cols; i++) all.push({ x: -wall + 0.8 + (i + (j % 2) * 0.5) * (wall * 2 - 1.6) / (cols - 0.5), y, z: (j - 1) * 0.35, k: hash(i, j) * 6.28 }); });
  // 드론이 수십 대라 몸통, 날개, 불빛을 각각 한 번에 그린다
  const many = (q, mat, n, cast) => { const m = new THREE.InstancedMesh(q, mat, n); m.castShadow = cast; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 8, 0), wall + 12); g.add(m); return m; }, bodies = many(geo, LOWPOLY, all.length, true), discs = many(disc, blur, all.length * 4, false), leds = many(new THREE.SphereGeometry(0.055, 8, 6), led, all.length, false), o = new THREE.Object3D(), part = new THREE.Matrix4(), R = [[-1, -1], [1, -1], [-1, 1], [1, 1]]; o.scale.setScalar(1.3);
  const tape = rows.map(y => { const b = mesh(g, new THREE.CylinderGeometry(0.018, 0.018, wall * 2, 6).rotateZ(Math.PI / 2), led, { cast: false }); b.position.set(0, y - 0.3, -0.1); return b; }), C = [new THREE.Color('#ff6a2a'), new THREE.Color('#37e0ff')];
  return (p, t, m) => { led.color.lerpColors(C[0], C[1], p > 0 ? 1 : m?.sig ?? 0); tape.forEach(b => { b.visible = p <= 0; }); for (const m of [bodies, discs, leds]) m.visible = p < 1; all.forEach((d, i) => { const q = Math.max(0, Math.min(1, p * 1.5 - (i % 7) * 0.07)); o.position.set(d.x, d.y + Math.sin(t * 2.1 + d.k) * 0.07 + q * q * 16, d.z); o.rotation.set(Math.sin(t * 1.7 + d.k) * 0.05 - q * 0.25, 0, Math.cos(t * 1.9 + d.k) * 0.05); o.updateMatrix(); bodies.setMatrixAt(i, o.matrix); leds.setMatrixAt(i, part.makeTranslation(0, -0.02, -0.29).premultiply(o.matrix)); R.forEach(([x, z], j) => discs.setMatrixAt(i * 4 + j, part.makeTranslation(x * 0.56, 0.16, z * 0.56).premultiply(o.matrix))); }); for (const m of [bodies, discs, leds]) m.instanceMatrix.needsUpdate = true; };
}
/** KAIST: 화면 네 장을 세운 전광판 벽 */
function ledwall(g, { wall, mats }) {
  const w = wall * 2 / 4, f = new Geo(); for (const s of [-1, 1]) f.box(0.5, 5.6, 0.7, '#3b4248', s * (wall + 0.1), 2.8, 0.1).box(1.1, 0.3, 1.9, '#2a2f34', s * (wall + 0.1), 0.15, 0.1); f.box(wall * 2, 0.3, 1.1, '#2a2f34', 0, 0.1, 0.1); mesh(g, f, LOWPOLY);
  const C = ['#35d0ff', '#ffc043', '#62e07a', '#ff6f9c'], draw = [(c, s) => { c.beginPath(); c.arc(0, 0, s, 0, 7); c.stroke(); }, (c, s) => { c.beginPath(); c.moveTo(0, -s); c.lineTo(s, s * 0.8); c.lineTo(-s, s * 0.8); c.closePath(); c.stroke(); }, (c, s) => c.strokeRect(-s * 0.85, -s * 0.85, s * 1.7, s * 1.7), (c, s) => { c.beginPath(); c.moveTo(-s, -s); c.lineTo(s, s); c.moveTo(s, -s); c.lineTo(-s, s); c.stroke(); }];
  const panes = C.map((color, i) => {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 384; const c = cv.getContext('2d'); c.fillStyle = '#070a0e'; c.fillRect(0, 0, 256, 384); c.save(); c.translate(128, 170); c.strokeStyle = color; c.lineWidth = 20; c.lineJoin = 'round'; draw[i](c, 74); c.restore(); c.fillStyle = color; c.font = '800 64px "Barlow Condensed",sans-serif'; c.textAlign = 'center'; c.fillText(i + 1, 128, 350);
    c.fillStyle = '#0008'; for (let y = 0; y < 384; y += 4) c.fillRect(0, y, 256, 1.4); for (let x = 0; x < 256; x += 4) c.fillRect(x, 0, 1.4, 384);
    const tx = mats.keep(new THREE.CanvasTexture(cv)); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = mats.Q.aniso; const mat = mats.keep(new THREE.MeshBasicMaterial({ map: tx, toneMapped: false })), o = new THREE.Group(); mesh(o, new Geo().box(w * 0.97, 5, 0.34, '#1d2226', 0, 2.7, 0.1).box(w * 0.3, 0.2, 0.5, '#4a5258', 0, 5.25, 0.1), LOWPOLY); const q = mesh(o, new THREE.PlaneGeometry(w * 0.9, 4.7), mat, { cast: false }); q.position.set(0, 2.7, -0.09); q.rotation.y = Math.PI; o.position.x = wall - (i + 0.5) * w; /* 달려오는 차에서 보면 왼쪽이 +x다 */ g.add(o); return [o, mat];
  });
  return (p, t, m) => panes.forEach(([o, mat], i) => { mat.color.setScalar(m?.lit === i || p > 0 ? 1.5 : 0.34 + 0.05 * Math.sin(t * 3 + i * 2)); o.position.y = -ease(Math.max(0, Math.min(1, p * 1.4 - i * 0.1))) * 5.7; o.visible = p < 1; });
}
/** 황무지: 고철 압착기. 쇳덩이가 번갈아 내리친다 */
function crusher(g, { wall, mats }) {
  const rust = mats.pbr('rust', { size: 2.4, rough: 0.65, metal: 0.4 }), f = new Geo(), n = Math.max(3, Math.round(wall * 2 / 3.4)), w = wall * 2 / n; for (const s of [-1, 1]) f.box(1.3, 8.2, 2.4, '#d0b9ab', s * (wall + 0.6), 4.1, 0).box(1.9, 0.6, 3, '#9a877c', s * (wall + 0.6), 0.25, 0); f.box(wall * 2 + 3, 1.5, 2.6, '#c2aa9c', 0, 7.9, 0); for (let i = 0; i < 10; i++) f.cyl(0.1, 0.1, 2.7, '#8d7a6f', -wall + 0.6 + i * (wall * 2 - 1.2) / 9, 8.1, 0, [1.57, 0, 0], 8); mesh(g, f, rust);
  const rams = Array.from({ length: n }, (_, i) => { const o = new THREE.Group(); mesh(o, new Geo().box(w * 0.94, 3, 1.9, '#b9a295', 0, 1.5, 0).box(w * 0.98, 0.3, 2.1, '#8a776c', 0, 2.9, 0), rust); mesh(o, new Geo().cyl(0.3, 0.3, 5, '#d5dade', -w * 0.22, 5.4, 0, [0, 0, 0], 16).cyl(0.3, 0.3, 5, '#d5dade', w * 0.22, 5.4, 0, [0, 0, 0], 16), mats.keep(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.9, roughness: 0.22 }))); const h = new Geo(), k = Math.round(w / 0.5); for (let j = 0; j < k; j++) h.box(0.24, 0.72, 0.04, '#e2a91c', -w * 0.42 + (j + 0.5) * w * 0.84 / k, 0.55, -0.97, 0, 0, 0.6); mesh(o, h.box(w * 0.94, 0.6, 0.03, '#1b1a18', 0, 0.55, -0.955), LOWPOLY); o.position.x = -wall + (i + 0.5) * w; g.add(o); return o; });
  return (p, t) => rams.forEach((o, i) => { const c = (t * 0.55 + i * 0.37) % 1, y = (c < 0.6 ? ease(c / 0.6) : c < 0.72 ? 1 - ((c - 0.6) / 0.12) ** 2 : 0) * 0.75; o.position.y = p > 0 ? Math.max(y, ease(p) * 5.6) : y; });
}
/** 황무지: 골함석과 철판을 덧댄 담 */
function sheets(g, { wall, mats }) {
  const rust = lit(mats, mats.pbr('rust', { size: 2, rough: 0.72, metal: 0.3 }), 0.22), r = rng(23), posts = new Geo(), all = []; for (const s of [-1, 1]) posts.cyl(0.16, 0.18, 4.6, '#8f8078', s * (wall - 0.1), 2.3, 0.3, [0, 0, 0], 10); posts.cyl(0.07, 0.07, wall * 2, '#8f8078', 0, 3.9, 0.35, [0, 0, 1.5708], 8); mesh(g, posts, rust);
  const cols = Math.ceil(wall * 2 / 1.7), T = ['#e0cabb', '#b98f76', '#9fa7a8', '#c9a07e', '#8fa09a']; for (let j = 0; j < 2; j++) for (let i = 0; i < cols; i++) {
    const o = new THREE.Group(), w = 1.95 + r() * 0.4, h = 2.1 + r() * 0.5, c = T[Math.floor(r() * 5)], k = new Geo(); o.position.set(-wall + 0.95 + i * (wall * 2 - 1.9) / (cols - 1), 1.1 + j * 1.85, -0.05 - (i % 2) * 0.09 - j * 0.05);
    if (r() < 0.6) { const q = 11; for (let a = 0; a < q; a++) k.cyl(w / q * 0.62, w / q * 0.62, h, c, -w / 2 + (a + 0.5) * w / q, 0, 0, [0, 0, 0], 8); } else { k.box(w, h, 0.07, c, 0, 0, 0); for (let a = 0; a < 8; a++) k.cyl(0.05, 0.05, 0.05, '#efe2d8', (a % 4 - 1.5) * w * 0.29, (a < 4 ? 1 : -1) * h * 0.42, -0.05, [1.57, 0, 0], 8); }
    mesh(o, k, rust); o.userData = { p: o.position.clone(), rz: (r() - 0.5) * 0.12, s: r() - 0.5 }; g.add(o); all.push(o); }
  const sign = mesh(g, new THREE.PlaneGeometry(2.4, 0.9), label('출입 금지', { bg: '#d9a21b', fg: '#17130c', w: 384, h: 144, size: 84 }), { cast: false }); sign.position.set(0, 2.3, -0.42); sign.rotation.set(0, Math.PI, 0.05);
  return (p, t, m) => { sign.visible = p <= 0; all.forEach((o, i) => { const u = o.userData, q = Math.max(0, Math.min(1, p * 1.5 - (i * 0.618 % 1) * 0.5)); o.rotation.set(q * 1.45, u.s * q, u.rz + stir(u, m, t, i) + u.s * q); o.position.set(u.p.x + u.s * q * 2, u.p.y * (1 - q * q) - Math.max(0, q - 0.8) * 4, u.p.z + q * 2.4); o.visible = p < 1; }); };
}
/** 설원: 얼어붙은 발전기에 묶인 철제 제설문 */
function generator(g, { wall, mats }) {
  const f = new Geo(), steel = mats.keep(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.42 })), X = wall + 0.2; for (const s of [-1, 1]) f.box(0.5, 4.2, 0.5, '#6d7880', s * X, 2.1, 0).box(0.7, 0.3, 0.7, '#55606a', s * X, 4.3, 0);
  const gx = wall - 1.5; f.box(2.3, 1.5, 1.3, '#d9722c', gx, 1, -1.5).box(2.4, 0.14, 1.4, '#3a4147', gx, 0.2, -1.5).box(0.9, 0.8, 0.05, '#23282d', gx - 0.5, 1.15, -2.17).cyl(0.09, 0.09, 1, '#4a5157', gx + 0.8, 2.1, -1.3, [0, 0, 0], 10); for (let i = 0; i < 6; i++) f.box(0.75, 0.05, 0.05, '#8c3f12', gx + 0.55, 0.7 + i * 0.14, -2.17); mesh(g, f, steel);
  const w = new Geo(); ['#e0402c', '#2f7de0', '#e9b62c', '#3bb06a'].forEach((c, i) => w.cyl(0.035, 0.035, 0.72, c, gx - 0.8 + i * 0.2, 1.15, -2.21, [0, 0, (hash(i) - 0.5) * 0.35], 6).cyl(0.04, 0.04, X - gx + 0.9, c, (X + gx) / 2 - 0.2, 0.16 + i * 0.07, -0.9 - i * 0.12, [0, 0, 1.5708], 6)); mesh(g, w, LOWPOLY);
  const snow = new Geo().ball(1.1, '#ffffff', gx, 1.75, -1.5, [1.1, 0.24, 0.66]); for (const s of [-1, 1]) snow.ball(0.5, '#ffffff', s * X, 4.45, 0, [1, 0.45, 1]); for (let i = 0; i < 7; i++) snow.ball(0.9 + hash(i) * 0.4, '#ffffff', -wall + i * wall * 2 / 6, 0, 0.9 + hash(i, 2) * 0.5, [1.3, 0.45, 1]); const bank = mesh(g, snow.build({ smooth: 1.3 }), mats.pbr('snow', { size: 3 })); void bank;
  const doors = [-1, 1].map(s => { const h = new THREE.Group(), d = new Geo(), L = wall - 0.1; for (const y of [0.45, 1.9, 3.4]) d.box(L, 0.16, 0.16, '#7e8a93', -s * L / 2, y, 0); for (let i = 0; i <= 9; i++) d.box(0.1, 3.1, 0.1, '#8e9aa3', -s * (0.05 + i * (L - 0.1) / 9), 1.92, 0); for (let i = 0; i < 6; i++) d.box(L / 6, 0.5, 0.06, i % 2 ? '#f2f2ee' : '#d8401f', -s * (i + 0.5) * L / 6, 1.15, -0.1); mesh(h, d, steel); const ice = new Geo(); for (let i = 0; i < 12; i++) ice.cone(0.05 + hash(i) * 0.04, 0.3 + hash(i, 2) * 0.6, '#e2f3fb', -s * hash(i, 5) * L, 3.25 - hash(i, 2) * 0.3, -0.05, 6, [Math.PI, 0, 0]); mesh(h, ice, steel); h.position.x = s * wall; g.add(h); return [h, s]; });
  const lamp = mesh(g, new THREE.SphereGeometry(0.13, 12, 8), glow(mats, '#ff3a1c', 1.2), { cast: false }); lamp.position.set(gx - 0.5, 1.72, -2.18);
  return (p, t) => { lamp.material.color.set(p > 0 ? '#3ce07a' : Math.sin(t * 7) > 0 ? '#ff3a1c' : '#3a0d05'); doors.forEach(([h, s]) => { h.rotation.y = s * ease(p) * 1.6; h.position.y = p > 0 ? 0 : Math.abs(Math.sin(t * 17)) * 0.012; }); };
}
/** 설원: 제 빛깔로 빛나는 얼음 수정 네 무더기 */
function crystals(g, { wall, mats }) {
  const C = ['#39c8ff', '#b47bff', '#5dffc4', '#ffd27a'], w = wall * 2 / 4, r = rng(77), bed = new Geo(); for (let i = 0; i < 9; i++) bed.ball(1 + r() * 0.4, '#ffffff', -wall + i * wall * 2 / 8, 0, 0.3 + r() * 0.5, [1.3, 0.4, 1]); const snow = mesh(g, bed.build({ smooth: 1.3 }), mats.pbr('snow', { size: 3 }));
  const all = C.map((color, i) => { const k = new Geo(), o = new THREE.Group(); for (let j = 0; j < 9; j++) { const a = (j - 4) / 4, h = (4.6 - Math.abs(a) * 1.9) * (0.75 + r() * 0.35), q = 0.34 + r() * 0.24, z = (r() - 0.5) * 0.9, lean = -a * 0.3; k.cyl(q * 0.82, q, h * 0.76, '#ffffff', a * w * 0.44 - lean * h * 0.1, h * 0.38, z, [(r() - 0.5) * 0.15, r(), lean], 6).cyl(0, q * 0.82, h * 0.24, '#ffffff', a * w * 0.44 - lean * h * 0.55, h * 0.88, z, [0, r(), lean], 6); }
    const c = new THREE.Color(color), mat = mats.keep(new THREE.MeshPhysicalMaterial({ color: c.clone().lerp(new THREE.Color('#ffffff'), 0.06).multiplyScalar(0.3), emissive: c, emissiveIntensity: 0.1, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.94, envMapIntensity: 0.7, flatShading: true })); mesh(o, k.build({ smooth: 0 }), mat); o.position.x = wall - (i + 0.5) * w; g.add(o); return [o, mat]; });
  return (p, t, m) => { snow.visible = p < 1; snow.scale.y = Math.max(0.01, 1 - p); all.forEach(([o, mat], i) => { mat.emissiveIntensity = m?.lit === i || p > 0 ? 1.9 : 0.1 + 0.04 * Math.sin(t * 2 + i); o.position.y = -ease(Math.max(0, Math.min(1, p * 1.4 - i * 0.1))) * 5.6; o.visible = p < 1; }); };
}
/** 정글: 밧줄 두 줄에 매달린 거목 */
function hanglog(g, { wall, mats }) {
  const bark = mats.pbr('bark', { size: 1.5, color: '#b9a487' }), f = new Geo(), H = 8.6, posts = wall + 0.7; for (const s of [-1, 1]) for (const a of [-0.9, 0.9]) rod(f, [s * (posts + 0.3), -0.2, a * 1.7], [s * posts, H, a * 0.12], 0.22, '#cbb698'); rod(f, [-posts - 0.8, H - 0.3, 0], [posts + 0.8, H - 0.3, 0], 0.24, '#cbb698'); mesh(g, f, bark);
  const o = new THREE.Group(), L = wall * 2 - 0.5, k = new Geo().cyl(0.82, 0.95, L, '#d8c6a6', 0, 0, 0, [0, 0, 1.5708], 18).cyl(0.6, 0.6, L + 0.06, '#e8cf9f', 0, 0, 0, [0, 0, 1.5708], 18); for (let i = 0; i < 7; i++) k.cyl(0.07, 0.17, 0.8, '#b7a283', -L * 0.42 + i * L * 0.14, Math.cos(i * 2.1) * 1, Math.sin(i * 2.1) * 1, [i * 2.1, 0, 0], 8); mesh(o, k, bark);
  const moss = new Leaves(), r = rng(5); for (let i = 0; i < 46; i++) { const a = -0.9 + r() * 1.8; blade(moss, (r() - 0.5) * L * 0.95, Math.cos(a) * 0.9, Math.sin(a) * 0.9, 0.24 + r() * 0.3, r, ['#4d8a38', '#6ca548', '#38692f'][i % 3]); } mesh(o, moss.build(), leaves(mats)); const wrap = new Geo(); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) wrap.cyl(1, 1, 0.09, '#c9a566', s * L * 0.3 + (i - 1.5) * 0.11, 0, 0, [0, 0, 1.5708], 20); mesh(o, wrap, LOWPOLY); g.add(o);
  const rope = mats.keep(new THREE.MeshStandardMaterial({ color: '#b08d55', roughness: 0.95 })), lines = [-1, 1].map(s => [s, mesh(g, new THREE.CylinderGeometry(0.055, 0.055, 1, 8), rope)]); let tilt = 0;
  return (p, t, m) => { const q = ease(p); tilt += ((p > 0 ? 0 : (m?.x ?? 0) * 0.13 + Math.sin(t * 1.3) * 0.012) - tilt) * 0.15; const y = 1.25 + q * 5.9, z = Math.sin(t * 1.1) * 0.12 * (1 - q); o.position.set(0, y, z); o.rotation.z = tilt; lines.forEach(([s, l]) => { const x = s * L * 0.3, b = y + x * Math.sin(tilt) + 0.9, h = Math.max(0.05, H - 0.4 - b); l.position.set(x, b + h / 2, z / 2); l.scale.y = h; }); };
}
/** 정글: 낮게 우는 토템들. 사이를 울림이 메운다 */
function idols(g, { wall, mats }) {
  const n = Math.max(4, Math.round(wall * 2 / 2.7)), base = new Geo(), all = []; for (let i = 0; i < n; i++) base.cyl(0.95, 1.1, 0.3, '#d3d5c4', -wall + 1.1 + i * (wall * 2 - 2.2) / (n - 1), 0.1, 0, [0, hash(i) * 3, 0], 10); mesh(g, base, lit(mats, mats.pbr('mossrock', { size: 3, color: '#dfe2d0' })));
  for (let i = 0; i < n; i++) { const o = new THREE.Group(); o.position.set(-wall + 1.1 + i * (wall * 2 - 2.2) / (n - 1), 0.2, 0); o.userData.i = i; place(mats, o, 'totem', i % 2 ? 3.9 : 3.3, { tint: i % 2 ? '#aab694' : '#c0b48f', y: i % 2 ? 1.95 : 1.65, ry: Math.PI }).then(() => o.traverse(q => { if (q.material?.emissive) { q.material.emissive.set('#5c4a2c'); q.material.emissiveIntensity = 0.55; } })); g.add(o); all.push(o); }
  const eyes = all.map((o, i) => { const e = new THREE.Group(), mat = glow(mats, '#ffae3a', 1.3); for (const s of [-1, 1]) { const q = mesh(e, new THREE.SphereGeometry(0.075, 10, 8), mat, { cast: false }); q.position.set(s * 0.17, i % 2 ? 2.7 : 2.3, -0.5); } o.add(e); return mat; }), field = waves(g, mats, wall, 3.6, [1, 0.62, 0.15], [0.35, 1, 0.55]);
  return (p, t, m) => { field(p, t, m); eyes.forEach((q, i) => q.color.set(p > 0 || m?.sig > 0.9 ? '#63ffa0' : '#ffae3a').multiplyScalar(0.7 + 0.6 * Math.abs(Math.sin(t * 2.6 + i)))); all.forEach((o, i) => { o.position.y = 0.2 - ease(Math.max(0, Math.min(1, p * 1.3 - (i % 3) * 0.1))) * 4.6; o.rotation.z = p > 0 ? 0 : Math.sin(t * 24 + i) * 0.006 * (1 + (m?.sig ?? 0) * 3); o.visible = p < 1; }); };
}
