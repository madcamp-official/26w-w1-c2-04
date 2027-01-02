// 맵 이벤트. 서버의 판정과 화면의 그림이 같은 pieces()를 쓰므로, 눈에 보이는 자리에서만 부딪힌다.
import { seeded } from './missions.js';

/** dmg: 차량 피해, len: 도로를 따라 차지하는 길이, turn: 놓을 수 있는 가장 급한 굽이(반경 m), run: 앞쪽 몇 m까지 곧아야 속도를 높여 지나갈 수 있는가, lanes: 안전 차선이 있는가 */
export const EVENTS = {
  frozen: { type: 'avalanche', dmg: 30, len: 18, turn: 90, run: 30 },
  jungle: { type: 'fruit', dmg: 15, len: 26, turn: 34, lanes: true },
  wasteland: { type: 'rock', dmg: 25, len: 33, turn: 100, lanes: true },
  kaist: { type: 'robot', dmg: 15, len: 4, turn: 60 },
};
export const REACH = 130, WARN = 2.5, CLEAR = 60; // 이 거리까지 다가오면 시작, 경고 뒤 위험해지기까지의 시간, 미니게임과 점프에서 떨어뜨리는 거리
const SKIP = 40, CAR = 0.95, NOSE = 2.1; // 이보다 가까이에서는 새로 시작하지 않는다. 차의 반폭과 반길이
export const laneAt = (half, k) => k * half * 0.62;
const SWEEP = { in: 4.7, full: 5.7, out: 7.6, gone: 8.4 }, WALK = 2.6, LINE = [0, 1.9, 3.8, 10.4, 12.3, 14.2];

/** 이 자리에 놓을 수 있는가. 안전 차선 번호(차선이 없으면 0)나 null. easy: 미니게임이 떠 있는 구간도 허락 */
function spotAt(track, E, s, rng, easy) {
  if (s < track.spawn.s + 150 || s + E.len > track.finish - 90) return null;
  for (const b of track.blockers) if ((s < b.s + CLEAR + 4 && s + E.len > b.s - CLEAR - 4) || (!easy && s < b.s && s + E.len > b.s - 200)) return null;
  for (const P of track.paths.slice(1)) if ((s > P.from - 60 && s < P.from + 40) || (s > P.to - 40 && s < P.to + REACH + 5)) return null;
  const run = E.run ?? 14; for (let q = -Math.max(CLEAR + 2, run); q <= E.len + CLEAR + 2; q += 1.5) { const p = track.at(0, s + q); if (q > -CLEAR - 2 && (p.gap || p.lip)) return null; if (q > -14 && p.struct && q < E.len + 14) return null; if (q > -run && q < E.len + 14 && Math.abs(p.k) > 1 / E.turn) return null; }
  const near = track.obstacles.filter(o => o.path === 0 && o.s > s - 16 && o.s < s + E.len + 16);
  if (!E.lanes) return near.length ? null : 0;
  const open = [-1, 0, 1].filter(k => near.every(o => Math.abs(o.d - laneAt(track.main.half, k)) > o.w + 1.6));
  return open.length ? open[Math.floor(rng() * open.length)] : null;
}
/** 이 경기에 놓을 이벤트 두세 개. 가까운 곳에 몰리지 않게 고르고, 코스 순서대로 돌려준다 */
export function drawEvents(track, seed) {
  const E = EVENTS[track.id], rng = seeded(seed, 3), n = 2 + Math.floor(rng() * 2), out = [];
  for (let i = 0; i < 1500 && out.length < n; i++) {
    const s = Math.round(track.spawn.s + rng() * (track.finish - track.spawn.s)); if (out.some(e => Math.abs(e.s - s) < 320 - i * 0.1)) continue;
    const lane = spotAt(track, E, s, rng, i > 400); if (lane === null) continue;
    out.push({ type: E.type, s, len: E.len, lane, side: rng() < 0.5 ? -1 : 1, alt: Math.floor(rng() * 2) });
  }
  return out.sort((a, b) => a.s - b.s);
}
/** t초가 지났을 때의 조각들. { s, d: 도로 좌표, w, l: 반폭과 반길이, y: 높이, on: 닿으면 부딪히는가, from: 날아오기 시작한 정도 } */
export function pieces(e, t, { half }) {
  if (e.type === 'avalanche') { // 길 한쪽에서 쏟아져 반대쪽으로 빠져나간다. a~b가 지금 눈에 덮인 폭
    const E = half + 4, go = (from, to) => -E + 2 * E * Math.max(0, Math.min(1, (t - from) / (to - from))), a = go(SWEEP.out, SWEEP.gone), b = go(SWEEP.in, SWEEP.full);
    return [{ s: e.s + e.len / 2, d: e.side * (a + b) / 2, w: (b - a) / 2, l: e.len / 2, y: 0, a, b, on: b > a && t < SWEEP.gone }];
  }
  if (e.type === 'robot') { // 인도를 따라 오다가 줄지어 건너고, 건너편 인도로 빠진다. 가운데에 차 한 대가 지나갈 틈이 있다
    const E = half + 2; return LINE.map(o => { const u = t * WALK - 5 - o, x = Math.max(0, Math.min(2 * E, u)); return { s: e.s + 2 + Math.max(0, -u) + Math.max(0, u - 2 * E), d: e.side * (x - E), w: 0.35, l: 0.4, y: 0, on: u > -14, way: u < 0 ? -1 : u > 2 * E ? 1 : 0 }; });
  }
  const bad = [-1, 0, 1].filter(k => k !== e.lane), row = (k, lane, gap, fall, size) => { const land = WARN + 0.1 + k * 0.45, f = Math.max(0, Math.min(1, (t - land + fall) / fall)); return { s: e.s + 2 + k * gap, d: laneAt(half, lane), w: size, l: size, y: 1 - f, from: f, land, on: t >= land }; };
  if (e.type === 'rock') return [0, 1, 2, 3].map(k => row(k, bad[(k + e.alt) % 2], 9.5, 0.9, 1));
  return [0, 1, 2].flatMap(k => bad.map(lane => row(k, lane, 11, 1.1, 0.4)));
}
/** 부딪힌 조각의 번호. 없으면 -1. mask는 이미 부딪혀 사라진 조각들 */
export function touching(e, t, mask, s, d, main) {
  if (s < e.s - 20 || s > e.s + e.len + 24) return -1;
  return pieces(e, t, main).findIndex((p, i) => p.on && !(mask >> i & 1) && Math.abs(p.s - s) < p.l + NOSE && Math.abs(p.d - d) < p.w + CAR);
}
/** 다 끝나 치워도 되는가 */
export const over = (e, t, s) => s > e.s + e.len + 45 || (t > 24 && (e.type === 'avalanche' || e.type === 'robot'));

// ---------- 차량 피해 ----------
export const DAMAGE = { max: 100, limp: 50, slow: 0.92, repair: 3, after: 40, heal: 20, big: 7 }; // limp부터 느려지고 연기가 난다. big보다 세게 부딪혀야 쌓인다
