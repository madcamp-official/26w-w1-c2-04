// 아이템 상자. 자리와 내용은 경기 시드로 정하고 두 팀이 같은 것을 받는다. 내용은 먹기 전까지 서버만 안다.
import { seeded } from './missions.js';

export const ITEMS = {
  shield: { name: '보호막', help: '5초 안의 첫 충돌 피해를 막아요' },
  boost: { name: '부스터 충전', help: '부스터가 하나 늘어요' },
  repair: { name: '수리 키트', help: '차량 상태를 40 되돌려요' },
  sweep: { name: '청소차', help: '앞 80 m의 작은 장애물을 치워요' },
  hint: { name: '힌트', help: '다음 미니게임이 절반 풀린 채로 나와요' },
  ink: { name: '먹물', help: '상대 네비게이터의 화면 가장자리를 3초 가려요' },
};
export const ITEM = { shield: 5, heal: 40, worn: 20, sweep: 80, ink: 3, reach: 1.9 }; // worn: 피해가 이보다 적으면 수리 키트가 나오지 않는다

const shuffle = (a, rng) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** 상자를 놓을 수 있는 자리인가. 미니게임, 이벤트, 급커브, 점프, 갈림길, 다른 장애물을 피한다 */
function open(track, hazards, s, d) {
  if (s < track.spawn.s + 90 || s > track.finish - 90) return false;
  if (track.blockers.some(b => s > b.s - 75 && s < b.s + 45)) return false;
  if (hazards.some(e => s > e.s - 70 && s < e.s + e.len + 45)) return false;
  if (track.paths.slice(1).some(P => (s > P.from - 35 && s < P.from + 35) || (s > P.to - 35 && s < P.to + 35))) return false;
  for (let q = -45; q <= 20; q += 3) { const p = track.at(0, s + q); if (p.gap || p.lip || Math.abs(p.k) > 1 / 55) return false; }
  return track.obstacles.every(o => o.path !== 0 || Math.abs(o.s - s) > 16 || Math.abs(o.d - d) > o.w + 3.2);
}
/** 이 경기의 상자 대여섯 개: [{ s, d, type }] */
export function drawItems(track, seed, { hazards = [], versus = false } = {}) {
  const rng = seeded(seed, 4), n = 5 + Math.floor(rng() * 2), kinds = Object.keys(ITEMS).filter(k => versus || k !== 'ink'), half = track.main.half, out = [];
  const bag = [...shuffle([...kinds], rng), ...shuffle([...kinds], rng)].slice(0, n);
  for (let i = 0; i < 2500 && out.length < n; i++) {
    const s = Math.round(track.spawn.s + rng() * (track.finish - track.spawn.s)), d = +(half * [-0.45, 0, 0.45][Math.floor(rng() * 3)]).toFixed(2);
    if (out.some(b => Math.abs(b.s - s) < 380 - i * 0.12) || !open(track, hazards, s, d)) continue;
    out.push({ s, d });
  }
  return out.sort((a, b) => a.s - b.s).map((b, i) => ({ ...b, type: bag[i] }));
}
/** 화면에 보낼 것은 자리뿐이다 */
export const placesOf = items => items?.map(({ s, d }) => ({ s, d })) ?? [];
