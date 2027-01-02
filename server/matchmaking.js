// 자동 매칭. 대기 단위는 "파티"(1~3명)라서 혼자 온 사람과 미리 짠 3인 팀을 같은 대기열에서 섞을 수 있다.
import { ROLES } from './match.js';
import { MODES } from './rooms.js';

const TIMEOUT = 120;
/** 선호를 가장 많이 들어주는 역할 배치. 동점이면 무작위 */
export function assignRoles(players, rng = Math.random) {
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  let best = null, score = -1;
  for (const p of perms) { const s = players.reduce((a, x, i) => a + (x.pref === ROLES[p[i]] ? 1 : 0), 0) + rng() * 0.5; if (s > score) { score = s; best = p; } }
  return players.map((x, i) => ({ ...x, role: ROLES[best[i]] }));
}
/** 오래 기다린 파티부터 3인 팀 칸에 채운다. 모두 차면 팀 배열을, 아니면 null */
export function pack(entries, teams) {
  const bins = Array.from({ length: teams }, () => ({ left: 3, e: [] }));
  for (const e of entries) { const b = bins.filter(x => x.left >= e.players.length).sort((a, c) => a.left - c.left)[0]; if (b) { b.left -= e.players.length; b.e.push(e); } if (bins.every(x => !x.left)) return bins.map(x => x.e); }
  return null;
}
export class Matchmaker {
  constructor(rooms, hub, rng = Math.random) { Object.assign(this, { rooms, hub, rng, q: { coop: [], versus: [] }, waits: { coop: [], versus: [] }, acc: 0, pending: Promise.resolve() }); rooms.onRequeue = (room, ids) => ids.forEach(id => { const r = room.prefs?.get(id); void this.enqueue(room.mode, [{ userId: id, pref: r ?? null }], true).catch(error => { console.error('[requeue]',error.message); this.hub.send(id,{t:'queue',state:'idle',reason:'Matchmaking storage failed'}); }); }); }
  entry(userId) { for (const mode in this.q) { const e = this.q[mode].find(x => x.players.some(p => p.userId === userId)); if (e) return [mode, e]; } return null; }
  async enqueue(mode, players, front = false) {
    if (!this.q[mode] || players.some(p => this.entry(p.userId) || this.rooms.of(p.userId))) return false;
    const e = { players: players.map(p => ({ userId: p.userId, pref: ROLES.includes(p.pref) ? p.pref : null })), at: Date.now(), waited: 0 };
    front ? this.q[mode].unshift(e) : this.q[mode].push(e); const job = this.pending.then(()=>this.run(mode)); this.pending = job.catch(()=>{}); await job; this.notify(mode); return true;
  }
  cancel(userId, reason = null) {
    const f = this.entry(userId); if (!f) return;
    const [mode, e] = f; this.q[mode] = this.q[mode].filter(x => x !== e);
    for (const p of e.players) this.hub.send(p.userId, { t: 'queue', state: 'idle', reason: reason ?? (p.userId === userId ? null : '팀원이 매칭을 취소했어요.') });
    this.notify(mode);
  }
  async run(mode) {
    for (;;) {
      const bins = pack(this.q[mode], MODES[mode].teams); if (!bins) return;
      const used = new Set(bins.flat()); this.q[mode] = this.q[mode].filter(e => !used.has(e));
      for (const e of used) { this.waits[mode].push((Date.now() - e.at) / 1000); if (this.waits[mode].length > 20) this.waits[mode].shift(); }
      const room = await this.rooms.create({ mode, mapId: 'random', timeLimit: 300, origin: mode === 'versus' ? 'ranked' : 'quick' }); room.prefs = new Map();
      bins.forEach((es, team) => { for (const p of assignRoles(es.flatMap(e => e.players), this.rng)) { room.prefs.set(p.userId, p.pref); this.rooms.add(room, p.userId, { team, roles: [p.role] }); } });
      for (const id of room.members.keys()) this.hub.send(id, { t: 'queue', state: 'matched' });
      this.rooms.sync(room); room.timer = 40; this.rooms.broadcast(room);
      for (const id of room.members.keys()) if (!this.hub.online(id)) this.rooms.offline(id);
    }
  }
  notify(mode) {
    const list = this.q[mode], people = list.reduce((a, e) => a + e.players.length, 0), w = this.waits[mode], avg = w.length >= 3 ? Math.round(w.reduce((a, b) => a + b, 0) / w.length) : null;
    for (const e of list) for (const p of e.players) this.hub.send(p.userId, { t: 'queue', state: 'waiting', mode, waiting: people, need: MODES[mode].size, since: e.at, now: Date.now(), averageWait: avg, party: e.players.length, timeout: TIMEOUT });
  }
  tick(dt) { if ((this.acc += dt) < 1) return; this.acc = 0; for (const mode in this.q) for (const e of [...this.q[mode]]) if ((Date.now() - e.at) / 1000 > TIMEOUT) this.cancel(e.players[0].userId, '2분 동안 상대가 모이지 않아 매칭을 멈췄어요. 다시 찾거나 친구를 초대해 보세요.'); }
  sizes() { return { coop: this.q.coop.reduce((a, e) => a + e.players.length, 0), versus: this.q.versus.reduce((a, e) => a + e.players.length, 0) }; }
}
