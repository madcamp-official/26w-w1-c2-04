// 자동 매칭. 대기 단위는 "파티"(혼자~한 팀)라서 혼자 온 사람과 미리 짠 팀을 같은 대기열에서 섞을 수 있다. 대기열은 모드와 유형마다 따로다.
import { QUEUES, GAME_MODES, MATCH_TYPES, modeOf, sizeOf, queueOf } from '../shared/modes.js';

const TIMEOUT = 120;
/** 선호를 가장 많이 들어주는 역할 배치. 동점이면 무작위 */
const permute = l => (l.length < 2 ? [l] : l.flatMap((x, i) => permute([...l.slice(0, i), ...l.slice(i + 1)]).map(r => [x, ...r])));
export function assignRoles(players, rng = Math.random, ROLES = GAME_MODES.TRIO.roles) {
  const perms = permute(ROLES.map((_, i) => i));
  let best = null, score = -1;
  for (const p of perms) { const s = players.reduce((a, x, i) => a + (x.pref === ROLES[p[i]] ? 1 : 0), 0) + rng() * 0.5; if (s > score) { score = s; best = p; } }
  return players.map((x, i) => ({ ...x, role: ROLES[best[i]] }));
}
/** 오래 기다린 파티부터 팀 칸에 채운다. 모두 차면 팀 배열을, 아니면 null */
export function pack(entries, teams, size = 3) {
  const bins = Array.from({ length: teams }, () => ({ left: size, e: [] }));
  for (const e of entries) { const b = bins.filter(x => x.left >= e.players.length).sort((a, c) => a.left - c.left)[0]; if (b) { b.left -= e.players.length; b.e.push(e); } if (bins.every(x => !x.left)) return bins.map(x => x.e); }
  return null;
}
export class Matchmaker {
  constructor(rooms, hub, rng = Math.random) { Object.assign(this, { rooms, hub, rng, q: Object.fromEntries(Object.keys(QUEUES).map(k => [k, []])), waits: Object.fromEntries(Object.keys(QUEUES).map(k => [k, []])), acc: 0, pending: Promise.resolve() }); rooms.onRequeue = (room, ids) => ids.forEach(id => { const r = room.prefs?.get(id); void this.enqueue(queueOf(room.gameMode, room.mode), [{ userId: id, pref: r ?? null }], true).catch(error => { console.error('[requeue]',error.message); this.hub.send(id,{t:'queue',state:'idle',reason:'Matchmaking storage failed'}); }); }); }
  entry(userId) { for (const mode in this.q) { const e = this.q[mode].find(x => x.players.some(p => p.userId === userId)); if (e) return [mode, e]; } return null; }
  async enqueue(mode, players, front = false) {
    if (!Object.hasOwn(this.q, mode) || players.some(p => this.entry(p.userId) || this.rooms.of(p.userId))) return false;
    const e = { players: players.map(p => ({ userId: p.userId, pref: modeOf(QUEUES[mode].gameMode).roles.includes(p.pref) ? p.pref : null })), at: Date.now(), waited: 0 };
    front ? this.q[mode].unshift(e) : this.q[mode].push(e); const job = this.pending.then(()=>this.run(mode)); this.pending = job.catch(()=>{}); await job; this.notify(mode); return true;
  }
  cancel(userId, reason = null) {
    const f = this.entry(userId); if (!f) return;
    const [mode, e] = f; this.q[mode] = this.q[mode].filter(x => x !== e);
    for (const p of e.players) this.hub.send(p.userId, { t: 'queue', state: 'idle', reason: reason ?? (p.userId === userId ? null : '팀원이 매칭을 취소했어요.') });
    this.notify(mode);
  }
  async run(mode) {
    const Q = QUEUES[mode], team = modeOf(Q.gameMode);
    for (;;) {
      const bins = pack(this.q[mode], MATCH_TYPES[Q.mode].teams, team.size); if (!bins) return;
      const used = new Set(bins.flat()); this.q[mode] = this.q[mode].filter(e => !used.has(e));
      for (const e of used) { this.waits[mode].push((Date.now() - e.at) / 1000); if (this.waits[mode].length > 20) this.waits[mode].shift(); }
      const room = await this.rooms.create({ ...Q, mapId: 'random', timeLimit: 300, origin: Q.mode === 'versus' ? 'ranked' : 'quick' }); room.prefs = new Map();
      bins.forEach((es, t) => { for (const p of assignRoles(es.flatMap(e => e.players), this.rng, team.roles)) { room.prefs.set(p.userId, p.pref); this.rooms.add(room, p.userId, { team: t, roles: [p.role] }); } });
      for (const id of room.members.keys()) this.hub.send(id, { t: 'queue', state: 'matched' });
      this.rooms.sync(room); room.timer = 40; this.rooms.broadcast(room);
      for (const id of room.members.keys()) if (!this.hub.online(id)) this.rooms.offline(id);
    }
  }
  notify(mode) {
    const list = this.q[mode], people = list.reduce((a, e) => a + e.players.length, 0), w = this.waits[mode], avg = w.length >= 3 ? Math.round(w.reduce((a, b) => a + b, 0) / w.length) : null;
    for (const e of list) for (const p of e.players) this.hub.send(p.userId, { t: 'queue', state: 'waiting', ...QUEUES[mode], waiting: people, need: sizeOf(QUEUES[mode].gameMode, QUEUES[mode].mode), since: e.at, now: Date.now(), averageWait: avg, party: e.players.length, timeout: TIMEOUT });
  }
  tick(dt) { if ((this.acc += dt) < 1) return; this.acc = 0; for (const mode in this.q) for (const e of [...this.q[mode]]) if ((Date.now() - e.at) / 1000 > TIMEOUT) this.cancel(e.players[0].userId, '2분 동안 상대가 모이지 않아 매칭을 멈췄어요. 다시 찾거나 친구를 초대해 보세요.'); }
  sizes() { return Object.fromEntries(Object.entries(this.q).map(([k, l]) => [k, l.reduce((a, e) => a + e.players.length, 0)])); }
}
