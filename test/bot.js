// 테스트용 자동 운전. 실제 게임과 똑같이 input / boost / missionInput 만 쓴다.
import { SURFACES, wrap } from '../shared/track.js';
import { laneAt } from '../shared/events.js';

export function solveOne(g) {
  const m = g.mission;
  if (!m || m.lock > 0) return;
  if (m.type === 'timing') g.missionInput(m.zone);
  else if (m.type === 'horn') g.missionInput(1);
  else if (m.type === 'quiz') g.missionInput(m.answer);
  else if (m.type === 'whack') g.missionInput(m.cell);
  else if (m.type === 'tune') g.missionInput(Math.abs(m.target - m.pos) <= 0.03 ? 'U' : m.target < m.pos ? 'L' : 'R');
  else if (m.type === 'balance') { const a = m.x + m.vx * 0.5; if (Math.abs(a) > 0.1) g.missionInput(a > 0 ? 'L' : 'R'); }
  else if (m.show == null) g.missionInput(m.seq[m.n]);
}
/** use: 들어갈 지름길 id 목록 */
export function drive(g, { top = 20, lat = 6, use = [], dodge = true, lane = null } = {}) {
  const t = g.track, phy = t.physics;
  const ahead = (q, d = 0) => {
    if (g.path) { const P = t.paths[g.path]; return g.s + q <= P.length ? t.at(g.path, g.s + q, d) : t.at(0, P.to + g.s + q - P.length, d); }
    const S = t.paths.slice(1).find(P => use.includes(P.id) && g.s <= P.from + 30 && g.s + q > P.from);
    return S ? t.at(S.index, g.s + q - S.from, d) : t.at(0, g.s + q, d);
  };
  const P = t.paths[g.path], av = Math.abs(g.v);
  let d = 0, od = 1e9;
  for (const o of t.obstacles) {
    const ds = o.s - g.s;
    if (o.path !== g.path || ds < -3 || ds > 45 || ds > od) continue;
    od = ds; const room = P.half + 1;
    d = o.d > 0 ? Math.max(-room, Math.min(0, o.d - o.w - 1.7)) : Math.min(room, Math.max(0, o.d + o.w + 1.7));
  }
  // 맵 이벤트: 안전 차선이 있으면 그리로, 없으면 지나갈 때까지 앞에서 기다린다. 0.5초 뒤에야 알아챈다
  const h = g.hazard, e = h && g.hazards[h.i], alert = e && dodge && h.t > 0.5 && g.path === 0 && g.s < e.s + e.len + 4;
  const to = alert && ['fruit', 'rock'].includes(e.type) ? laneAt(P.half, e.lane) : lane;
  if (to !== null) { d = to; d += (d - g.d) * 0.9 - (g.lat - g.v * Math.sin(wrap(g.h - g.spot.h))) * 0.5; } // 굽이에서 안쪽으로 쏠리지 않게 차선을 더 바짝 따라가되, 옆으로 흐르는 만큼 미리 푼다
  const p = ahead(7 + av * 0.45, d), err = wrap(g.h - Math.atan2(p.x - g.x, p.z - g.z));
  let want = top;
  for (let q = 0; q < 70; q += 5) {
    const a = ahead(q), s = SURFACES[a.surface];
    want = Math.min(want, Math.sqrt(lat * s.g / Math.max(1e-4, Math.abs(a.k)) + 2 * 5 * s.g * q));
  }
  if (g.mission && g.path === 0) want = Math.min(want, Math.sqrt(2 * 5 * Math.max(0, t.blockers[g.mission.i].s - 9 - g.prog)));
  if (alert && e.type === 'rock') want = Math.min(want, 20); // 모래 위에서는 차선을 옮길 만큼만 늦춘다
  if (alert && g.s < e.s - 2 && h.t < (e.type === 'avalanche' ? 8.4 : e.type === 'robot' ? 13 : 0)) want = Math.min(want, Math.sqrt(2 * 5 * Math.max(0, e.s - 7 - g.s)));
  // 갈림길은 꺾이는 각도만큼 미리 줄인다
  for (const S of t.paths.slice(1)) if (use.includes(S.id)) for (const [f, a, b] of [[S.from - g.s, t.at(0, S.from).h, t.at(S.index, 6).h]]) if (g.path === 0 && f > -25 && f < 50 && Math.abs(wrap(a - b)) > 0.4) want = Math.min(want, Math.sqrt(64 + 8 * Math.max(0, f)));
  // 끊긴 길 앞에서는 속도를 늦추지 않는다
  if (g.path) for (let q = 0; q < 60; q += 2) if (ahead(q).gap) want = Math.max(want, 19);
  // 멈춘 채 브레이크를 밟고 있으면 후진이 들어가므로, 설 때는 살짝만 밟는다
  g.input = { steer: Math.max(-1, Math.min(1, err * 2.6)), thr: g.v < want ? 1 : 0, brk: g.v > want + 1 ? 1 : 0, drift: false };
}
export function race(g, opt = {}) {
  const DT = 1 / 60; let t = 0;
  while (g.phase !== 'finished' && g.time < (opt.limit ?? 700)) {
    drive(g, opt);
    if ((t += DT) > (['horn', 'tune', 'balance'].includes(g.mission?.type) ? 0.16 : opt.interval ?? 0.6)) { t = 0; solveOne(g); }
    g.step(DT); opt.each?.(g);
    g.events.length = 0;
  }
  return g;
}
