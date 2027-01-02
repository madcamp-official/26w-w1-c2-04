// 경기 하나. 팀마다 Game(차 한 대)을 돌리고, 승패와 통계를 서버 데이터로만 계산한다.
import { Game } from '../shared/sim.js';
import { ITEM } from '../shared/items.js';
import { GAME_MODES, modeOf, allows } from '../shared/modes.js';

export const ROLES = GAME_MODES.TRIO.roles;
const GRACE = 30, EMPTY_LIMIT = 30, COVER_AFTER = 12, MAX_LOG = 6000;
const num = (v, a, b) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : null);

export class Match {
  /** teams: [[{ userId, roles }]], missions, hazards, seed: 이 경기의 미니게임과 맵 이벤트 배치. 두 팀이 같은 것을 받는다 */
  constructor({ id, mode, gameMode = 'TRIO', track, timeLimit, teams, rng, missions, hazards, items, cars = [], seed = Math.floor((rng ?? Math.random)() * 2 ** 32) }) {
    Object.assign(this, { id, mode, gameMode, roles: modeOf(gameMode).roles, track, timeLimit, missions, hazards, items, seed, over: false, graceEnd: null, clock: 0 });
    this.teams = teams.map((players, index) => ({
      index, game: new Game(track, rng, { gates: !!modeOf(gameMode).gates, missions, hazards, items, seed, vehicle: cars[index] ?? undefined }), players: players.map(p => ({ userId: p.userId, roles: [...p.roles], home: p.roles.join('+'), online: true, inputs: 0, log: [] })),
      events: [], empty: 0, forfeit: false, covered: false,
    }));
  }
  find(userId) { for (const team of this.teams) { const player = team.players.find(p => p.userId === userId); if (player) return { team, player }; } return null; }

  /** 자기 역할의 입력만 받는다. 형식이 틀리거나 남의 역할이면 false */
  input(userId, m) {
    const f = this.find(userId); if (!f || this.over) return false;
    const { team, player } = f, g = team.game, has = a => allows(this.gameMode, player.roles, a);
    if (team.forfeit || g.phase === 'finished') return false;
    const note = (k, v) => { player.inputs++; if (player.log.length < MAX_LOG) player.log.push([+g.time.toFixed(2), k, v]); };
    if (m.t === 'steer' && has('steer')) { const v = num(m.v, -1, 1); if (v === null || v === g.input.steer) return false; g.input.steer = v; note('s', +v.toFixed(2)); return true; }
    if (m.t === 'pedal' && has('pedal')) { const a = num(m.thr, 0, 1), b = num(m.brk, 0, 1); if (a === null || b === null) return false; Object.assign(g.input, { thr: a, brk: b }); note('p', [a, b]); return true; }
    if (m.t === 'drift' && has('drift')) { if (typeof m.on !== 'boolean') return false; g.input.drift = m.on; note('d', +m.on); return true; }
    if (g.phase !== 'race' || !has(m.t)) return false;
    if (m.t === 'open') { if (!g.openGate()) return false; note('o', 1); return true; }
    if (m.t === 'item') { if (!g.useItem()) return false; note('i', 1); return true; }
    if (m.t === 'boost') { g.boost(); note('b', 1); return true; }
    if (m.t === 'act' && (typeof m.v === 'number' || typeof m.v === 'string' && /^[LURD]$/.test(m.v))) { g.missionInput(m.v); note('a', m.v); return true; }
    if (m.t === 'reset') { g.reset(); note('r', 1); return true; }
    return false;
  }
  release(team, role) { const i = team.game.input; const drive = role === 'drive' || role === 'solo'; if (drive || role === 'steer') { i.steer = 0; i.drift = false; } if (drive || role === 'pedal') i.thr = i.brk = 0; }
  setOnline(userId, on) { const f = this.find(userId); if (!f) return; f.player.online = on; if (!on) return f.player.roles.forEach(r => this.release(f.team, r)); f.player.offT = 0; if (f.player.stash && !f.player.left) { const v = this.vacant(f.team); f.player.roles = f.player.stash.filter(r => v.includes(r)); f.player.stash = null; } }
  quit(userId) { const f = this.find(userId); if (!f) return; this.setOnline(userId, false); f.player.left = true; f.player.roles = []; }
  vacant(team) { const held = team.players.flatMap(p => p.roles); return this.roles.filter(r => !held.includes(r)); }
  /** 팀원이 나가 빈 역할을 이어받는다. 한 사람이 둘을 맡으면 그 팀 기록은 타임어택에서 빠진다 */
  cover(userId, role) { const f = this.find(userId); if (!f || this.over || f.player.left || !this.vacant(f.team).includes(role)) return false; f.player.roles.push(role); f.team.covered = true; return true; }

  step(dt) {
    if (this.over) return;
    const live = this.teams.filter(t => !t.forfeit && t.game.phase !== 'finished');
    for (const t of live) {
      const g = t.game; g.step(dt);
      for (const e of g.events) { t.out = (t.out ?? []).concat(e); if (e !== 'horn' && e !== 'tick' && e !== 'shift' && e !== 'empty' && t.events.length < 2000) t.events.push([+g.time.toFixed(2), e]); }
      for (const e of g.notes) if (t.events.length < 2000) t.events.push([+g.time.toFixed(2), e]);
      if (g.events.includes('useink')) for (const o of live) if (o !== t) { o.game.inkT = ITEM.ink; (o.out ??= []).push('inked'); } // 먹물은 상대 팀에게 간다
      g.events.length = g.notes.length = 0;
      // 오래 끊긴 사람의 역할은 팀원이 이어받을 수 있게 풀어 둔다. 돌아왔을 때 아직 비어 있으면 되찾는다
      for (const p of t.players) if (!p.online && p.roles.length && (p.offT = (p.offT ?? 0) + dt) > COVER_AFTER) { p.stash = p.roles; p.roles = []; t.changed = true; }
      t.empty = t.players.some(p => p.online) ? 0 : t.empty + dt;
      if (t.empty > EMPTY_LIMIT) t.forfeit = true;
    }
    if (this.teams[0].game.phase !== 'countdown') this.clock += dt;
    const done = this.teams.filter(t => t.game.phase === 'finished');
    if (done.length && this.graceEnd === null) this.graceEnd = this.clock + GRACE;
    const left = this.teams.filter(t => !t.forfeit && t.game.phase !== 'finished');
    if (!left.length || this.clock >= this.timeLimit || (this.graceEnd !== null && this.clock >= this.graceEnd) || (this.teams.length > 1 && left.length === 1 && !done.length && this.teams.some(t => t.forfeit))) this.over = true;
  }
  drain(team) { const e = team.out ?? []; team.out = []; return e; }

  /** 완주(빠른 순) → 체크포인트 수 → 진행 거리. 기권은 항상 마지막 */
  order() {
    const key = t => [t.forfeit ? 1 : 0, t.game.phase === 'finished' ? 0 : 1, t.game.phase === 'finished' ? t.game.time : 0, -t.game.cp, -Math.round(t.game.prog)];
    return [...this.teams].sort((a, b) => { const x = key(a), y = key(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; });
  }
  view(userId) {
    const f = this.find(userId); if (!f) return null;
    const o = f.team.game.view(f.player.roles), other = this.teams.find(t => t !== f.team);
    o.clock = +this.clock.toFixed(2); o.limit = this.timeLimit; o.forfeit = f.team.forfeit;
    if (this.graceEnd !== null) o.grace = Math.max(0, +(this.graceEnd - this.clock).toFixed(1));
    if (other) {
      const g = other.game;
      o.rank = this.order().indexOf(f.team) + 1;
      o.rival = { ratio: +g.ratio.toFixed(3), cp: g.cp, done: g.phase === 'finished', time: g.phase === 'finished' ? +g.time.toFixed(2) : null, out: other.forfeit };
      if (this.gameMode === 'TRIO' && f.player.roles.includes('pedal')) Object.assign(o.rival, { x: +g.x.toFixed(1), z: +g.z.toFixed(1) }); // 미니맵에 찍을 자리만
      if (f.player.roles.includes('nav')) Object.assign(o.rival, { x: +g.x.toFixed(2), y: +g.y.toFixed(2), z: +g.z.toFixed(2), h: +g.h.toFixed(3), v: +g.v.toFixed(1), grade: +g.spot.grade.toFixed(2), air: g.air, boost: +g.boostT.toFixed(2), drift: g.drift, slide: +(g.way * g.slide).toFixed(2), lat: +g.lat.toFixed(1), dmg: Math.round(g.damage), dents: g.dents });
    }
    return o;
  }
  /** 저장용 결과. aborted면 전적에 남기지 않는다 */
  result() {
    const order = this.order(), same = (a, b) => { const k = t => [t.forfeit, t.game.phase === 'finished' ? t.game.time : -1, t.game.cp, Math.round(t.game.prog)].join(); return k(a) === k(b); };
    const medals = this.track.data.medals, draw = order.length > 1 && same(order[0], order[1]);
    const aborted = this.teams.every(t => t.forfeit) || (this.clock < 5 && !this.teams.some(t => t.game.phase === 'finished'));
    return {
      aborted,
      teams: this.teams.map(t => {
        const g = t.game, finished = g.phase === 'finished' && !t.forfeit, rank = draw ? 1 : order.indexOf(t) + 1;
        const outcome = this.teams.length > 1 ? (draw ? 'draw' : rank === 1 ? 'win' : 'loss') : finished ? 'finish' : 'dnf';
        const medal = finished ? medals.findIndex(m => g.time <= m) : -1;
        const points = finished ? 10 + ([30, 20, 10][medal] ?? 0) : 0;
        return {
          team: t.index, vehicle: g.vehicle, finished, time: +g.time.toFixed(3), checkpoints: g.cp, checkpointTotal: this.track.checkpoints.length, progress: +g.ratio.toFixed(4), rank, outcome, medal, forfeit: t.forfeit, covered: t.covered,
          points: points + (outcome === 'win' ? 25 : outcome === 'loss' && !t.forfeit ? 5 : outcome === 'draw' ? 12 : 0),
          stats: { ...g.stats, top: +(g.stats.top * 3.6).toFixed(1), avg: +(g.stats.dist / Math.max(1, g.time) * 3.6).toFixed(1), off: +g.stats.off.toFixed(1) },
          splits: g.splits, replay: g.trace, events: t.events,
          players: t.players.map(p => ({ userId: p.userId, role: p.home, inputs: p.inputs, log: p.log })),
        };
      }),
    };
  }
}
