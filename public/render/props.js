// 장식 오브젝트 프리팹과 장애물, 미션 장애물. 이름은 맵 데이터의 type / skin 과 같다.
import * as THREE from 'three';
import { Geo, rng, hash } from './kit.js';

const tower = (g, h, c, w = 1.6) => { for (const x of [-w, w]) for (const z of [-w, w]) g.box(0.18, h, 0.18, c, x * 0.7, h / 2, z * 0.7, z * 0.03, 0, -x * 0.03); for (let y = 1.5; y < h; y += 2) g.box(w * 1.7, 0.12, 0.12, c, 0, y, w * 0.7).box(w * 1.7, 0.12, 0.12, c, 0, y, -w * 0.7).box(0.12, 0.12, w * 1.7, c, w * 0.7, y, 0).box(0.12, 0.12, w * 1.7, c, -w * 0.7, y, 0); return g; };

export const PROPS = {
  broadleaf: g => g.cyl(0.2, 0.32, 2.4, '#6f5138', 0, 1.2, 0, [0, 0, 0], 5).ball(1.9, '#4f8a42', 0, 3.7, 0, [1, 0.9, 1]).ball(1.3, '#64a04e', 0.9, 4.5, 0.5).ball(1.2, '#427838', -0.9, 3.9, -0.6),
  cherry: g => g.cyl(0.18, 0.3, 2, '#5d4338', 0, 1, 0, [0, 0, 0], 5).ball(1.5, '#7fae58', 0, 3.1, 0, [1.15, 0.75, 1.15]).ball(1.05, '#a5c46d', 0.8, 3.6, -0.4),
  lamp: g => g.cyl(0.07, 0.11, 6, '#4b5556', 0, 3, 0, [0, 0, 0], 5).box(1.8, 0.1, 0.12, '#4b5556', -0.85, 6, 0).box(0.7, 0.12, 0.28, '#fff3c4', -1.6, 5.9, 0),
  snowpole: g => g.cyl(0.08, 0.08, 3.4, '#1b2f52', 0, 1.7, 0, [0, 0, 0], 5).box(0.2, 0.5, 0.2, '#f36c32', 0, 3.1, 0).box(0.34, 0.16, 0.34, '#fff', 0, 3.45, 0),
  parked: g => g.box(1.8, 0.6, 4.2, '#6d7f8c', 0, 0.65, 0).box(1.55, 0.5, 2.1, '#2c3a42', 0, 1.2, -0.1).box(1.5, 0.08, 1.8, '#6d7f8c', 0, 1.48, -0.1).box(1.9, 0.5, 0.7, '#1c2422', 0, 0.32, 1.3).box(1.9, 0.5, 0.7, '#1c2422', 0, 0.32, -1.3),
  // 황무지
  mesa: g => { const c = ['#a54a2a', '#b85a34', '#c86f43', '#a54a2a', '#d08753']; let y = -3; [[15, 7], [13.5, 5], [12.2, 6], [10.4, 4], [9.4, 3]].forEach(([r, h], i) => { g.cyl(r * 0.93, r, h, c[i], hash(i) * 1.4, y + h / 2, hash(i, 3) * 1.4, [0, i * 0.5, 0], 9); y += h; }); return g; },
  redrock: g => g.rock(1.5, '#b2542f', 0, 0.7, 0, [1, 1.2, 0.9], [0.4, 0.3, 0]).rock(0.9, '#c76b40', 1.3, 0.4, 0.5, [1, 0.8, 1.1], [0, 1, 0.3]),
  cactus: g => g.cyl(0.26, 0.3, 3, '#586443', 0, 1.5, 0, [0, 0, 0], 12).cyl(0.18, 0.18, 0.9, '#616d49', 0.55, 1.6, 0, [0, 0, 1.57], 6).cyl(0.18, 0.18, 1.1, '#616d49', 0.95, 2.1, 0, [0, 0, 0], 6).cyl(0.16, 0.16, 0.7, '#616d49', -0.45, 1.2, 0, [0, 0, 1.57], 6).cyl(0.16, 0.16, 0.8, '#616d49', -0.75, 1.55, 0, [0, 0, 0], 6),
  deadtree: g => g.cyl(0.12, 0.28, 3.4, '#5b4232', 0, 1.7, 0, [0, 0, 0.1], 5).cyl(0.06, 0.12, 1.8, '#5b4232', 0.6, 2.8, 0, [0, 0, -0.8], 4).cyl(0.06, 0.1, 1.5, '#6b503d', -0.6, 2.5, 0.2, [0.3, 0, 0.9], 4),
  ruin: g => { const c = '#b39a7c', d = '#9a8267'; g.box(7, 4.4, 0.5, c, 0, 2.2, -3).box(0.5, 3, 6, d, -3.3, 1.5, 0).box(0.5, 5.4, 2.4, c, 3.3, 2.7, -1.8).box(2.2, 1.4, 0.55, c, -2.2, 5, -3).box(1.3, 1.5, 0.6, '#4b382c', 0.8, 2.3, -2.95).box(1.3, 1.5, 0.6, '#4b382c', -1.5, 2.3, -2.95); for (let i = 0; i < 5; i++) g.box(0.9, 0.5, 0.7, d, hash(i) * 5 - 2.5, 0.25, hash(i, 2) * 4 - 1, 0, i, 0.2); return g.box(0.1, 2, 0.1, '#8a4a2a', 3.2, 6.2, -1, 0, 0, 0.2).box(0.1, 1.4, 0.1, '#8a4a2a', 3.4, 6, -2.2, 0.2); },
  pylon: g => tower(g, 11, '#8f4b2b').box(7, 0.2, 0.3, '#7a3f25', 0, 10.4, 0, 0, 0, 0.16).box(1.4, 1, 1.4, '#a65f35', 0, 11.3, 0),
  wreckage: g => g.box(1.9, 0.6, 4, '#8f4f2f', 0, 0.55, 0, 0.05, 0, 0.12).box(1.6, 0.55, 1.8, '#5d3524', 0, 1.05, -0.3, 0, 0, 0.12).cyl(0.4, 0.4, 0.3, '#2a2320', 1.9, 0.2, 1.2, [0, 0, 0.1], 9).box(0.8, 0.06, 1.2, '#a8623a', -1.6, 0.1, 1.4, 0, 0.5, 0),
  // 설원
  snowpine: g => g.cyl(0.18, 0.3, 1.4, '#4b3a33', 0, 0.7, 0, [0, 0, 0], 5).cone(1.9, 2.6, '#254a52', 0, 2.3, 0).cone(1.95, 0.9, '#eef5fa', 0, 3.1, 0).cone(1.35, 2.1, '#2f5a61', 0, 3.9, 0).cone(1.25, 0.9, '#f6fafd', 0, 4.55, 0).cone(0.75, 1.5, '#f6fafd', 0, 5.4, 0),
  snowrock: g => g.rock(1.5, '#71839a', 0, 0.6, 0, [1.1, 1, 0.9], [0.3, 0.5, 0]).rock(1.25, '#f2f8fc', 0.05, 1.25, 0, [1.05, 0.55, 0.9], [0.1, 0.5, 0]),
  icecrystal: g => g.cone(0.5, 2.6, '#9ed7ef', 0, 1.2, 0, 5, [0.1, 0, 0.1]).cone(0.35, 1.7, '#c8ecf8', 0.55, 0.8, 0.2, 5, [0.2, 0, -0.4]).cone(0.3, 1.4, '#7fc3e2', -0.45, 0.6, -0.2, 5, [-0.2, 0, 0.5]),
  cabin: g => { g.box(7, 3, 5.4, '#6b4630', 0, 1.5, 0).box(7.1, 0.5, 5.5, '#54362a', 0, 0.4, 0).box(1.1, 2, 0.1, '#33231c', 1.6, 1.1, -2.75); for (const x of [-2, 0]) g.box(1, 1, 0.12, '#ffd98a', x, 1.8, -2.75); for (const s of [-1, 1]) g.box(7.9, 0.35, 3.9, '#f4f9fc', 0, 4.1, s * 1.6, s * 0.62, 0, 0); return g.box(0.8, 2, 0.8, '#7c8fa6', -2.3, 5, 0.6).box(0.95, 0.25, 0.95, '#fff', -2.3, 6.1, 0.6); },
  peak: g => g.cone(34, 62, '#8ba0b8', 0, 20, 0, 6).cone(19.5, 35, '#f5fafd', 0, 34.5, 0, 6, [0, 0.12, 0]).cone(20, 34, '#9db0c5', 22, 8, 8, 5),
  // 정글
  giant: g => { g.cyl(1, 1.9, 15, '#5a4128', 0, 7.5, 0, [0, 0, 0], 8); for (let i = 0; i < 5; i++) g.box(0.5, 3, 2.4, '#4c3621', Math.sin(i * 1.26) * 1.9, 0.9, Math.cos(i * 1.26) * 1.9, 0.5, i * 1.26, 0); g.ball(6, '#1f5e38', 0, 16.5, 0, [1, 0.5, 1]).ball(4.4, '#2c7a45', 3.4, 18.4, 1.6, [1, 0.5, 1]).ball(4, '#18502f', -3.6, 17.6, -1.4, [1, 0.5, 1]); for (let i = 0; i < 6; i++) g.box(0.12, 5 + i % 3 * 2, 0.12, '#4f9145', Math.sin(i * 1.05) * 4.2, 12.4 - i % 3, Math.cos(i * 1.05) * 4.2); return g; },
  palm: g => { for (let i = 0; i < 5; i++) g.cyl(0.2 - i * 0.015, 0.25 - i * 0.015, 1.5, i % 2 ? '#8a6a43' : '#7a5c39', i * i * 0.06, 0.7 + i * 1.4, 0, [0, 0, -i * 0.05], 6); for (let i = 0; i < 7; i++) { const a = i * 0.9, s = Math.sin(a), c = Math.cos(a); for (const [r, y, t] of [[1.1, 7.35, 0.1], [2.6, 6.95, 0.5]]) g.box(0.75, 0.07, 1.7, i % 2 ? '#3d9950' : '#2f8344', 1 + s * r, y, c * r, t, a, 0); } return g; },
  fern: g => { for (let i = 0; i < 6; i++) { const a = i * 1.05; g.box(0.45, 0.06, 1.5, i % 2 ? '#3f9a48' : '#2d7c3c', Math.sin(a) * 0.65, 0.55, Math.cos(a) * 0.65, -0.55, a, 0); } return g; },
  moss: g => g.rock(1.4, '#66735a', 0, 0.6, 0, [1.1, 0.95, 1], [0.3, 0.2, 0]).rock(1.15, '#4b8a45', 0, 1.15, 0, [1.1, 0.5, 1], [0, 0.4, 0]),
  hut: g => { for (const x of [-2, 2]) for (const z of [-1.6, 1.6]) g.cyl(0.14, 0.14, 3.4, '#6b4a2c', x, 1.7, z, [0, 0, 0], 5); g.box(4.8, 0.2, 4, '#8a6840', 0, 1.3, 0).box(4.4, 1.3, 0.15, '#a07c4e', 0, 2.1, 1.7).box(0.15, 1.3, 3.5, '#a07c4e', -2.1, 2.1, 0); for (const s of [-1, 1]) g.box(5.6, 0.22, 3, '#b59a55', 0, 4, s * 1.2, s * 0.6, 0, 0); return g; },
};

const OB = {
  cone: g => g.cone(0.36, 1, '#f36c32', 0, 0.55, 0, 28).cyl(0.2, 0.26, 0.2, '#f6f3e6', 0, 0.55, 0, [0, 0, 0], 28).box(0.8, 0.08, 0.8, '#1c2422', 0, 0.05),
  crate: g => g.box(1.3, 1.2, 1.3, '#a77b46', 0, 0.6, 0).box(1.38, 0.16, 1.38, '#7e5a31', 0, 0.12, 0).box(1.38, 0.16, 1.38, '#7e5a31', 0, 1.1, 0).box(0.16, 1.2, 1.38, '#7e5a31', 0.62, 0.6, 0).box(0.16, 1.2, 1.38, '#7e5a31', -0.62, 0.6, 0),
  barrel: g => g.cyl(0.5, 0.5, 1.3, '#a5532d', 0, 0.65, 0, [0, 0, 0], 10).cyl(0.54, 0.54, 0.1, '#6d3a22', 0, 0.4, 0, [0, 0, 0], 10).cyl(0.54, 0.54, 0.1, '#6d3a22', 0, 0.9, 0, [0, 0, 0], 10).cyl(0.42, 0.42, 0.05, '#e3a94c', 0, 1.32, 0, [0, 0, 0], 10),
  drift: g => g.ball(1.9, '#f4f9fd', 0, 0.1, 0, [1, 0.45, 0.75]).ball(1.1, '#dcebf5', 0.9, 0.2, 0.4, [1, 0.6, 0.8]),
  rock: (g, p) => g.rock(1.15, p.rock ?? '#8d8272', 0, 0.6, 0, [1, 0.95, 1.05], [0.3, 0.4, 0.1]).rock(0.6, p.hill?.[0] ?? '#a39580', 0.8, 0.3, -0.5),
  wreck: g => PROPS.wreckage(g),
  barricade: (g, p) => { g.box(3.4, 0.35, 0.16, '#f6f3e6', 0, 1.05, 0).box(3.4, 0.35, 0.16, '#f6f3e6', 0, 0.55, 0); for (let i = 0; i < 4; i++) g.box(0.4, 0.37, 0.18, p.accent === '#1f5fa8' ? '#f36c32' : '#c23b1e', -1.3 + i * 0.87, 1.05, 0).box(0.4, 0.37, 0.18, '#c23b1e', -0.9 + i * 0.75, 0.55, 0); return g.box(0.14, 1.3, 0.8, '#4b5556', -1.4, 0.6, 0).box(0.14, 1.3, 0.8, '#4b5556', 1.4, 0.6, 0); },
  log: g => g.cyl(0.5, 0.58, 4.9, '#6a4a2e', 0, 0.5, 0, [0, 0, 1.57], 8).cyl(0.51, 0.51, 0.1, '#c79f6c', 2.45, 0.5, 0, [0, 0, 1.57], 8).cyl(0.14, 0.2, 1.1, '#6a4a2e', -0.9, 1.1, 0, [0.3, 0, 0.4], 5).ball(0.5, '#4b8a45', 0.7, 0.95, 0, [1.4, 0.35, 0.8]),
};
const cache = new Map();
/** lift: 텍스처 재질과 곱할 때 정점색을 흰색 쪽으로 들어 올리는 비율 */
export const prefab = (table, type, palette = {}, lift = 0) => {
  const k = `${table === OB}${type}${palette.rock ?? ''}${palette.accent ?? ''}${lift}`;
  if (!cache.has(k)) { const g = table[type](new Geo(), palette).build({ smooth: 0.75 }), c = g.attributes.color; if (lift) for (let i = 0; i < c.array.length; i++) c.array[i] += (1 - c.array[i]) * lift; cache.set(k, g); }
  return cache.get(k);
};
/** 소품 → [재질 이름, 텍스처 크기, 색 들어 올림] */
export const PROP_LOOK = { ruin: ['plaster', 4, 0.55], pylon: ['rust', 2, 0.5], cabin: ['planks', 2.6, 0.45], hut: ['planks', 2.4, 0.45], deadtree: ['bark', 1.6, 0.4], log: ['bark', 2, 0.5], crate: ['planks', 1.4, 0.5], scrap: ['rust', 2.2, 0.55], logs: ['bark', 2, 0.5], rocks: ['greyrock', 3, 0.5], snow: ['snow', 4, 0.6], drift: ['snow', 4, 0.6] };
export const OBSTACLE_PROPS = OB;

// ---- 미션 장애물: update(p, t)를 돌려준다. p 0=막힘 → 1=해결됨 ----
const beast = ({ body, dark, w = 0.9, h = 0.9, l = 1.9, leg = 0.8, neck = 0, horn = 0, tail = 0 }) => () => {
  const g = new Geo(), y = leg + h / 2;
  g.ball(1, body, 0, y, 0, [w * 0.56, h * 0.58, l * 0.54]).ball(1, body, 0, y + h * 0.06, l * 0.3, [w * 0.5, h * 0.56, l * 0.26]).ball(1, dark, w * 0.12, y + h * 0.12, -l * 0.12, [w * 0.5, h * 0.5, l * 0.24]);
  g.cyl(w * 0.2, w * 0.3, neck + h * 0.6, body, 0, y + h * 0.35 + neck / 2, l * 0.5, [0.6, 0, 0], 10).ball(1, body, 0, y + h * 0.5 + neck, l * 0.62, [w * 0.27, h * 0.27, l * 0.17]).ball(1, dark, 0, y + h * 0.42 + neck, l * 0.76, [w * 0.18, h * 0.17, l * 0.1]);
  for (const x of [-1, 1]) { for (const z of [-1, 1]) g.cyl(w * 0.12, w * 0.075, leg + h * 0.25, body, x * w * 0.34, (leg + h * 0.25) / 2, z * l * 0.35, [0, 0, 0], 8).cyl(w * 0.08, w * 0.09, 0.09, dark, x * w * 0.34, 0.045, z * l * 0.35, [0, 0, 0], 8); g.ball(1, dark, x * w * 0.3, y + h * 0.62 + neck, l * 0.54, [w * 0.12, h * 0.06, l * 0.04]); if (horn) g.cone(0.06, horn, '#a79a80', x * w * 0.17, y + h * 0.75 + neck + horn / 2, l * 0.5, 8, [-0.6, 0, x * -0.25]); }
  if (tail) g.cone(w * 0.16, tail, body, 0, y * 0.9, -l / 2 - tail / 2, 8, [-1.62, 0, 0]);
  return g;
};
const ANIMALS = {
  cows: beast({ body: '#f3efe2', dark: '#33302c' }),
  lizards: beast({ body: '#a8743c', dark: '#6f8a4a', w: 1, h: 0.55, l: 2.4, leg: 0.35, tail: 1.7 }),
  goats: beast({ body: '#e7e1d4', dark: '#6b5d50', w: 0.7, h: 0.75, l: 1.4, leg: 0.8, neck: 0.2, horn: 0.7 }),
  monkeys: () => { const g = new Geo(); g.ball(1, '#6b4528', 0, 0.95, 0, [0.32, 0.5, 0.28]).ball(0.38, '#7d5433', 0, 1.7, 0.1).box(0.4, 0.3, 0.12, '#dcb183', 0, 1.66, 0.42); for (const s of [-1, 1]) g.cyl(0.07, 0.06, 0.95, '#5a3a22', s * 0.38, 0.85, 0.15, [0.3, 0, s * 0.15], 8).cyl(0.1, 0.08, 0.55, '#5a3a22', s * 0.18, 0.27, 0, [0, 0, 0], 8).ball(0.14, '#dcb183', s * 0.38, 1.75, 0.08); return g.box(0.1, 1, 0.1, '#5a3a22', 0, 1, -0.5, -0.7); },
  geese: () => { const g = new Geo(); g.ball(0.45, '#f7f5ec', 0, 0.65, 0, [0.8, 0.75, 1.25]).cyl(0.1, 0.14, 0.7, '#f7f5ec', 0, 1.15, 0.42, [0.15, 0, 0], 6).ball(0.17, '#f7f5ec', 0, 1.52, 0.5).cone(0.08, 0.28, '#f08a2c', 0, 1.5, 0.74, 5, [1.57, 0, 0]).cone(0.2, 0.5, '#e6e2d4', 0, 0.75, -0.65, 5, [-1.3, 0, 0]); for (const s of [-1, 1]) g.box(0.07, 0.35, 0.07, '#f08a2c', s * 0.16, 0.18, 0).box(0.16, 0.04, 0.24, '#f08a2c', s * 0.16, 0.03, 0.08); return g; },
};
const HEAPS = {
  rocks: (g, r) => g.rock(r, '#8d8272'), snow: (g, r) => g.rock(r * 1.15, r > 1.5 ? '#f4f9fd' : '#d5e6f2'),
  scrap: (g, r, i) => (i % 3 ? g.box(r * 1.7, r * 0.9, r * 1.3, ['#8f4f2f', '#6d6a63', '#a8623a'][i % 3]).box(r * 1.8, 0.12, 0.2, '#3a302a', 0, r * 0.3, 0) : g.cyl(r * 0.7, r * 0.7, 0.5, '#2a2320', 0, 0, 0, [0.6, 0, 0.5], 10)),
  logs: (g, r) => g.cyl(0.55, 0.6, 5.5, '#6a4a2e', 0, 0, 0, [0, 0, 1.57 + r * 0.2], 8).cyl(0.56, 0.56, 0.08, '#c79f6c', 2.7, r * 0.28, 0, [0, 0, 1.57], 8),
  robots: (g, r) => g.box(1.1, 0.9, 1.4, '#f6f3e6', 0, 0.3, 0).box(1.12, 0.25, 1.42, '#1f5fa8', 0, 0.45, 0).box(0.7, 0.25, 0.06, '#9ed6b5', 0, 0.15, 0.72).cyl(0.03, 0.03, 0.9, '#343e39', 0.4, 1.1, -0.5, [0, 0, 0], 4).box(0.25, 0.18, 0.03, '#f36c32', 0.52, 1.45, -0.5).cyl(0.24, 0.24, 1.25, '#1c2422', 0, -0.2, 0.4, [0, 0, 1.57], 8).cyl(0.24, 0.24, 1.25, '#1c2422', 0, -0.2, -0.4, [0, 0, 1.57], 8),
};
export const BLOCKERS = {
  horn(g, { skin, wall }) {
    const geo = ANIMALS[skin]().build({ smooth: 1.2 }), n = Math.ceil(wall * 2 / (skin === 'geese' ? 1.5 : 2.3)), r = rng(31);
    const all = Array.from({ length: n }, (_, i) => {
      const c = new THREE.Mesh(geo, MAT); c.castShadow = true;
      c.position.set(-wall + 0.8 + i * (wall * 2 - 1.6) / (n - 1), 0, i % 2 * 1.8 + r() * 0.6); c.userData = { x: c.position.x, r: r() * 6 }; g.add(c); return c;
    });
    return (p, t) => all.forEach((c, i) => {
      const side = i < n / 2 ? -1 : 1;
      c.position.x = c.userData.x + side * p * 20; c.position.y = p > 0 && p < 1 ? Math.abs(Math.sin(t * 9 + i)) * 0.35 : 0;
      c.rotation.y = p > 0 ? side * Math.PI / 2 : c.userData.r + Math.sin(t + i) * 0.15; c.visible = p < 1;
    });
  },
  arrows(g, { skin, wall, mats }) {
    const look = PROP_LOOK[skin], mat = look && mats ? mats.pbr(look[0], { size: look[1] }) : MAT;
    const r = rng(17), n = Math.ceil(wall * 1.5), all = Array.from({ length: n }, (_, i) => {
      const s = 1.05 + r() * 0.9, geo = HEAPS[skin](new Geo(), s, i).build({ smooth: 0.75 }), m = new THREE.Mesh(geo, mat); m.castShadow = true; if (look) { const c = geo.attributes.color; for (let q = 0; q < c.array.length; q++) c.array[q] += (1 - c.array[q]) * look[2]; }
      m.position.set(-wall + 1 + i * (wall * 2 - 2) / (n - 1), skin === 'robots' ? 0.45 : s * 0.6, r() * 2.4); m.rotation.y = skin === 'logs' ? r() * 0.6 : r() * 6;
      m.userData = { p: m.position.clone(), a: r() * 2 - 1 }; g.add(m); return m;
    });
    return p => all.forEach(m => { const o = m.userData; m.visible = p < 1; m.position.set(o.p.x * (1 + p * 1.8), o.p.y + Math.sin(p * Math.PI) * 9, o.p.z + o.a * p * 15); m.rotation.x = p * 9 * o.a; m.scale.setScalar(1 - p * 0.8); });
  },
  timing(g, { wall, palette }) {
    const arms = [-1, 1].map(s => {
      g.add(new Geo().box(1, 1.9, 1, palette.accent, s * (wall - 0.6), 0.95).box(1.1, 0.25, 1.1, '#f5e8cd', s * (wall - 0.6), 1.9).box(0.3, 0.3, 0.3, '#ff3a1c', s * (wall - 0.6), 2.2).mesh());
      const a = new Geo(), n = Math.round((wall - 1) / 1.3); for (let i = 0; i < n; i++) a.box(1.3, 0.32, 0.22, i % 2 ? '#f6f3e6' : '#d8401f', -s * (0.65 + i * 1.3), 0, 0);
      const m = a.mesh(); m.position.set(s * (wall - 0.6), 1.35, 0); g.add(m); return [m, s];
    });
    return p => arms.forEach(([a, s]) => { a.rotation.z = -s * p * 1.45; });
  },
  memory(g, { wall, palette }) {
    const posts = new Geo(); for (const s of [-1, 1]) posts.box(0.9, 4.4, 0.9, palette.rock ?? '#2b3a44', s * (wall - 0.5), 2.2).box(1.2, 0.4, 1.2, palette.accent, s * (wall - 0.5), 4.5); g.add(posts.mesh());
    const beams = [0.6, 1.3, 2, 2.7, 3.4].map(y => { const b = new THREE.Mesh(new THREE.BoxGeometry(wall * 2 - 1, 0.13, 0.13), new THREE.MeshBasicMaterial({ color: '#ff3355', transparent: true })); b.position.y = y; g.add(b); return b; });
    return (p, t) => beams.forEach((b, i) => { b.visible = p < 1; b.material.opacity = (1 - p) * (0.75 + 0.25 * Math.sin(t * 8 + i)); b.scale.y = 1 + p * 4; });
  },
  code(g, { wall, palette }) {
    const f = new Geo(); for (const s of [-1, 1]) f.box(1.2, 5.6, 1.4, '#343e39', s * (wall + 0.3), 2.8); f.box(wall * 2 + 2, 0.9, 1.4, palette.accent, 0, 5.9, 0); g.add(f.mesh());
    const doors = [-1, 1].map(s => { const d = new Geo().box(wall, 5, 0.4, '#6d7671', s * wall / 2, 2.6, 0); for (let i = 0; i < 4; i++) d.box(wall * 0.96, 0.14, 0.5, '#4d5652', s * wall / 2, 0.9 + i * 1.2, 0); d.box(0.5, 5, 0.5, '#f36c32', s * 0.3, 2.6, 0); const m = d.mesh(); g.add(m); return [m, s]; });
    return p => doors.forEach(([d, s]) => { d.position.x = s * p * (wall + 1); d.visible = p < 1; });
  },
};
import { LOWPOLY as MAT } from './kit.js';
