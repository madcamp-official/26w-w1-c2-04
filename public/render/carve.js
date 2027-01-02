// 손으로 새긴 돌과 얼어붙은 물줄기. 그림이 아니라 실제로 파이고 튀어나온 면이라 빛과 그림자가 진다. 앞은 -z.
import * as THREE from 'three';
import { Surf, hash, noise2 } from './kit.js';
/** 마야풍 뇌문 한 칸 */
const KEY = ['11111111', '10000001', '10111101', '10100101', '10110101', '10000101', '11111101', '00000001'];
const fret = (u, v) => { const i = ((Math.floor(u * 8) % 8) + 8) % 8, j = ((Math.floor(v * 8) % 8) + 8) % 8; return KEY[j][i] === '1' ? 1 : 0; };
/** 네모 칸에 새긴 글자. 테두리 안에 점과 막대가 씨앗마다 다르다 */
const sign = (u, v, k) => { const a = Math.abs(u - 0.5) * 2, b = Math.abs(v - 0.5) * 2, m = Math.max(a, b); if (m > 0.92) return 0; if (m > 0.74) return 1; if (m > 0.62) return 0.15; const i = Math.floor((u - 0.19) / 0.124), j = Math.floor((v - 0.19) / 0.124), q = Math.min(i, 4 - i); return hash(q * 3.1 + j * 7.7, k) > 0.46 ? 0.9 : 0.15; };
/** relief(x, y) → 앞으로 나온 정도(m). 넓이 W, 높이 rim(x)인 돌판 */
function slab(mats, W, rim, relief, { nx = 120, ny = 96, depth = 0.5, seed = 0 } = {}) {
  const s = new Surf(), e = 0.05; s.grid(ny + 3, nx, (j, i) => { const u = (i / nx * 2 - 1), top = rim(u * W), edge = Math.min(1, (1 - Math.abs(u)) * W / 0.16), x = u * W, y = Math.min(ny, j) / ny * top, worn = noise2(x * 0.9 + seed, y * 0.9 + 4, 7), chip = noise2(x * 2.3 + seed, y * 2.3, 9), keep = worn > 0.7 ? Math.max(0.1, 1 - (worn - 0.7) * 6) : 1, r0 = relief(x, y), h = r0 * keep + (chip - 0.5) * 0.07 - Math.max(0, chip - 0.8) * 0.5 - (1 - Math.min(1, (top - y) / 0.18)) * 0.12;
    const around = (relief(x - e, y) + relief(x + e, y) + relief(x, y - e) + relief(x, y + e)) / 4, pit = Math.max(-1, Math.min(1, (r0 - around) * 9)), moss = Math.max(0, Math.min(1, (noise2(x * 0.6 + 9, y * 0.5 + seed, 3) - 0.38) * 2.2 + (1 - y / top) * 0.45 - r0 * 1.2)), c = (0.6 + Math.min(0.5, r0 * 1.25) + pit * 0.36) * (0.9 + noise2(x * 3, y * 3, 5) * 0.2), back = j > ny ? (j - ny) * 0.45 : 0;
    return [[x, y + (back ? 0.03 : 0), -depth - h * edge * (back ? 0.4 : 1) + (1 - edge) * 0.5 + back], [x / 2.4, (y + back) / 2.4], [c * (1 - moss * 0.5), c * (1 - moss * 0.16), c * (0.93 - moss * 0.6)]]; }, true);
  const m = s.mesh(mats.carved ??= (() => { const k = mats.keep(mats.pbr('greyrock', { size: 1, side: THREE.DoubleSide, bump: 0.9, color: '#e6dfcb' }).clone()); k.emissive.set('#ffffff'); k.emissiveMap = k.map; k.emissiveIntensity = 0.16; return k; })(), { cast: true }); return m;
}
/** 해 모양 원판을 새긴 큰 돌문 */
export function sunDoor(mats, wall, H) {
  const W = wall - 0.05, cy = H * 0.53, band = 0.84, disc = (x, y) => {
    const dx = W - Math.abs(x), dy = Math.min(y, H - y); if (Math.min(dx, dy) < band) { if (Math.min(dx, dy) < 0.07) return 0.04; return fret(dx < dy ? y / band : x / band, dx < dy ? dx / band : dy / band) * 0.15 + 0.05; }
    const r = Math.hypot(x, y - cy), a = Math.atan2(y - cy, x) / 6.2832 + 1;
    if (r < 0.5) return 0.34 + Math.sqrt(Math.max(0, 0.25 - r * r)) * 0.5; if (r < 0.62) return 0.02; if (r < 1.15) { const q = Math.abs(((a * 8) % 1) - 0.5) * 2; return q < 1 - (r - 0.62) * 0.9 ? 0.3 - (r - 0.62) * 0.14 : 0.06; } if (r < 1.25) return 0.02;
    if (r < 1.98) return sign((a * 16) % 1, (r - 1.25) / 0.73, Math.floor((a * 16) % 16)) * 0.17 + 0.05; if (r < 2.08) return 0.02; if (r < 2.62) { const q = Math.abs(((a * 24) % 1) - 0.5) * 2; return q < 1 - (r - 2.08) / 0.54 ? 0.2 : 0.05; } if (r < 2.72) return 0.17; if (r < 2.95) return -0.16;
    const S = (H - band * 2) / 4, u = (Math.abs(x) - 2.3) / S, v = (y - band) / S; if (u < 0) return 0.02; return sign(u % 1, ((v % 1) + 1) % 1, Math.floor(u) * 5 + Math.floor(v) * 11) * 0.15;
  };
  return slab(mats, W, () => H, (x, y) => disc(x, y) + (Math.hypot(x, y - cy) < 2.82 ? 0.16 : 0), { nx: 210, ny: 150 });
}
/** 무늬 홈이 파인 선돌. lines: [x0, y0, x1, y1] 홈의 선분, 가운데 높이 cy */
export function glyphStone(mats, w, H, lines, cy, seed) {
  const W = w / 2 - 0.03, near = (x, y) => Math.min(...lines.map(([a, b, c, d]) => { const k = Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2))); return Math.hypot(x - a - (c - a) * k, y - b - (d - b) * k); }));
  return slab(mats, W, x => H + (noise2(x * 1.7 + seed * 9, 3, seed) - 0.5) * 0.8 - Math.max(0, Math.abs(x) / W - 0.72) * 1.3, (x, y) => {
    const q = Math.max(Math.abs(x) / (W * 0.8), Math.abs(y - cy) / 1.25); if (q < 1) { const d = near(x, y - cy); return d < 0.1 ? -0.04 : d < 0.19 ? 0.2 : q > 0.9 ? 0.02 : 0.11; } if (q < 1.09) return 0.24;
    const dx = W - Math.abs(x), b = W * 0.19; if (y > cy - 1.5 && y < cy + 1.5) return dx < b ? fret(y / b, dx / b) * 0.1 + 0.08 : 0.06; const S = W * 2 / 3, v = (y > cy ? y - cy - 1.5 : cy - 1.5 - y) / S; return sign(((x + W) / S) % 1, ((v % 1) + 1) % 1, Math.floor((x + W) / S) + Math.floor(v) * 7 + seed * 13 + (y > cy ? 40 : 0)) * 0.15 + 0.04;
  }, { nx: 84, ny: 130, seed: seed * 5 });
}
/** 얼어붙은 물줄기 벽의 한 토막. 이웃 토막과 면이 이어진다 */
export function frozenFall(mats, x0, x1, wall) {
  const s = new Surf(), N = 46, nx = 18, rim = x => 3.5 + (noise2(x * 0.7 + 20, 1, 2) - 0.4) * 2.6 + noise2(x * 2.6, 2, 3) * 0.5, cols = Array.from({ length: Math.ceil(wall * 2 / 0.46) + 4 }, (_, i) => [-wall - 0.6 + i * 0.46 + (hash(i, 61) - 0.5) * 0.3, 0.26 + hash(i, 62) ** 2 * 0.5, hash(i, 63)]);
  const at = (x, y) => { const H = rim(x), v = Math.min(1, y / H), sway = (noise2(y * 0.7, 5, 4) - 0.5) * 0.3; let z = 0; for (const [cx, r, k] of cols) { const q = r * (1.5 - v * 0.65 + Math.sin(y * (2 + k * 2) + k * 9) * 0.09), d = x + sway - cx; if (Math.abs(d) < q) z = Math.max(z, Math.sqrt(q * q - d * d) * (0.9 + k * 0.5)); } return z + (1 - v) ** 3 * 0.55 + (noise2(x * 3, y * 1.4, 6) - 0.5) * 0.12; };
  s.grid(N + 4, nx, (j, i) => { const x = x0 + (x1 - x0) * i / nx, H = rim(x), y = Math.min(N, j) / N * H, back = Math.max(0, j - N), z = at(x, y) * (back ? 1 - back * 0.3 : 1), crest = Math.min(1, z / 0.95), snow = Math.max(0, Math.min(1, (y - H + 0.5) * 2.4 + noise2(x * 2, y * 3, 8) * 0.6 - 0.2)) + (back ? 1 : 0), w = Math.min(1, crest ** 2 * (noise2(x * 5, y * 0.9, 7) * 0.8) + snow + Math.max(0, 0.5 - y) * 1.4), c = [[0.1, 0.36, 0.52], [0.86, 0.95, 1]]; return [[x, y + Math.sin(Math.min(1, back / 2) * 1.57) * 0.16, -z + back * 0.38], [x / 1.8, y / 3.4], c[0].map((a, k) => a + (c[1][k] - a) * w)]; }, true);
  return s.mesh(mats.fallIce ??= mats.keep(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.2, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1.15, emissive: '#2c7ba0', emissiveIntensity: 0.16, side: THREE.DoubleSide, normalMap: mats.Q.normals ? mats.tex('tex/greyrock_n.webp', { repeat: 1 }) : null, normalScale: new THREE.Vector2(0.35, 0.35) })), { cast: true });
}
