import { persistence } from './persistence.js';
// 방과 경기 진행 상태. 상태는 서버만 바꾸며, 허용된 전환만 통과한다.
import { MAPS, getTrack } from '../shared/maps/index.js';
import { drawMissions } from '../shared/missions.js';
import { isVehicle } from '../shared/vehicles.js';
import { drawEvents } from '../shared/events.js';
import { drawItems, placesOf } from '../shared/items.js';
import { Match } from './match.js';
import { MATCH_TYPES, modeOf, playable, sizeOf } from '../shared/modes.js';
import { UserError } from './auth.js';
import { CALLS } from '../shared/calls.js';

const teamsOf = room => MATCH_TYPES[room.mode].teams, rolesOf = room => modeOf(room.gameMode).roles, full = room => sizeOf(room.gameMode, room.mode), perTeam = room => modeOf(room.gameMode).size;
const NEXT = {
  ROOM_LOBBY: ['ROLE_SELECTION', 'READY', 'LOADING'], ROLE_SELECTION: ['ROOM_LOBBY', 'READY'], READY: ['ROOM_LOBBY', 'ROLE_SELECTION', 'LOADING'],
  LOADING: ['COUNTDOWN', 'ROOM_LOBBY'], COUNTDOWN: ['PLAYING', 'ROOM_LOBBY'], PLAYING: ['FINISHED', 'ROOM_LOBBY'], FINISHED: ['RESULT'], RESULT: ['ROOM_LOBBY'],
};
const LOBBY = new Set(['ROOM_LOBBY', 'ROLE_SELECTION', 'READY']), LIVE = new Set(['COUNTDOWN', 'PLAYING']);
const T = { load: 30, away: 30, ready: 40, finished: 6.5, coopLimit: 600 };
export const LIMITS = [180, 300, 420, 600];
const fail = m => { throw new UserError(m); };
const mapIds = MAPS.map(m => m.mapId);

export class RoomManager {
  /** hub: { send(userId, msg), name(userId) -> 공개 프로필, online(userId) } */
  constructor(db, hub, { rng = Math.random } = {}) { Object.assign(this, { db, hub, rng, rooms: new Map(), pendingCodes: new Set(), byUser: new Map(), onRequeue: null }); this.persistence = persistence(db); }
  of(userId) { return this.byUser.get(userId) ?? null; }
  code() { const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let c; do c = Array.from({ length: 4 }, () => abc[Math.floor(this.rng() * abc.length)]).join(''); while (this.rooms.has(c) || this.pendingCodes.has(c)); return c; }

  async create({ mode = 'coop', gameMode = 'TRIO', visibility = 'private', mapId = 'kaist', timeLimit = 300, origin = 'custom', car = null }, hostId = null) {
    if (!playable(gameMode, mode) && mode !== 'practice') fail('없는 게임 모드예요.');
    if (mode === 'practice') gameMode = 'TRIO'; // 혼자 하는 연습은 모든 조작을 맡으므로 모드 구분이 없다
    if (this.rooms.size >= 300) fail('서버에 방이 가득 찼어요. 잠시 뒤 다시 시도해 주세요.');
    const room = {
      code: this.code(), mode, gameMode, origin, visibility: visibility === 'public' && mode !== 'practice' && gameMode !== 'SOLO' ? 'public' : 'private', mapId: mapId === 'random' || mapIds.includes(mapId) ? mapId : 'kaist',
      timeLimit: LIMITS.includes(timeLimit) ? timeLimit : 300, hostId, state: 'ROOM_LOBBY', members: new Map(), match: null, timer: null, result: null, notice: null, swaps: new Map(), cars: [null, null], // 팀마다 고른 차. null이면 맵의 원래 차
    };
    if (isVehicle(car) && origin === 'custom') room.cars[0] = car;
    this.pendingCodes.add(room.code);
    try { room.id = await this.persistence.run('saveRoom', room); this.rooms.set(room.code, room); return room; } finally { this.pendingCodes.delete(room.code); }
  }
  join(userId, code) {
    const room = this.rooms.get(String(code ?? '').toUpperCase().trim());
    if (!room) fail('그런 방이 없어요. 코드를 다시 확인해 주세요.');
    if (room.members.has(userId)) return room;
    if (this.of(userId)) fail('이미 다른 방에 있어요. 먼저 그 방에서 나와 주세요.');
    if (!LOBBY.has(room.state)) fail(room.state === 'RESULT' ? '경기가 막 끝난 방이에요. 로비로 돌아오면 들어갈 수 있어요.' : '이미 시작한 방이에요. 경기가 끝나면 들어갈 수 있어요.');
    if (room.members.size >= full(room)) fail('방이 가득 찼어요.');
    this.add(room, userId); this.sync(room); return room;
  }
  add(room, userId, { team = null, roles = [] } = {}) {
    const n = teamsOf(room), count = t => [...room.members.values()].filter(m => m.team === t).length;
    const member = { userId, team: team ?? (n > 1 && count(0) > count(1) ? 1 : 0), roles, ready: false, online: true, away: 0, loaded: false, voice: false };
    room.members.set(userId, member); this.byUser.set(userId, room); room.hostId ??= userId;
    this.persistence.write('saveMember', room.id, userId, member.team, roles.join('+')); return member;
  }

  // ---- 상태 머신 ----
  go(room, next) {
    if (room.state === next) return;
    if (!NEXT[room.state].includes(next)) throw new Error(`허용되지 않은 전환 ${room.state} → ${next}`);
    room.state = next; room.timer = null; this.persistence.write('updateRoom', room);
  }
  complete(room) { // 팀마다 역할이 빠짐없이 찼는가
    for (let t = 0; t < teamsOf(room); t++) { const r = [...room.members.values()].filter(m => m.team === t).flatMap(m => m.roles); if (!rolesOf(room).every(x => r.includes(x))) return false; }
    return true;
  }
  /** 로비 안의 세부 상태를 다시 계산하고 모두에게 알린다 */
  sync(room) {
    if (LOBBY.has(room.state)) {
      const all = room.mode === 'practice' ? room.members.size > 0 : room.members.size === full(room), next = !all ? 'ROOM_LOBBY' : this.complete(room) ? 'READY' : 'ROLE_SELECTION';
      if (next !== room.state) { const keep = room.timer; this.go(room, next); if (room.origin !== 'custom') room.timer = keep; }
      if (room.origin !== 'custom' && room.state === 'READY' && [...room.members.values()].every(m => m.ready && m.online)) return this.load(room);
    }
    this.broadcast(room);
  }
  canStart(room) { const ms = [...room.members.values()]; return room.state === 'READY' && ms.every(m => m.online && (m.ready || ms.length === 1)); }
  broadcast(room) { const v = this.view(room); for (const id of room.members.keys()) this.hub.send(id, { t: 'room', room: v }); }
  view(room) {
    const m = room.match;
    return {
      code: room.code, mode: room.mode, gameMode: room.gameMode, type: MATCH_TYPES[room.mode].type, origin: room.origin, visibility: room.visibility, mapId: room.mapId, timeLimit: room.timeLimit, state: room.state, hostId: room.hostId, cars: room.cars, size: full(room), teams: teamsOf(room),
      canStart: this.canStart(room), readyLeft: room.origin !== 'custom' && room.timer !== null ? Math.ceil(room.timer) : null, notice: room.notice, swaps: [...room.swaps].map(([from, to]) => ({ from, to })),
      members: [...room.members.values()].map(x => { const p = m?.find(x.userId)?.player; return { ...this.hub.name(x.userId), team: x.team, roles: p && !LOBBY.has(room.state) ? p.roles : x.roles, ready: x.ready, online: x.online, loaded: x.loaded, voice: x.voice && x.online }; }),
    };
  }

  // ---- 로비 조작 ----
  lobbyOnly(room) { if (!LOBBY.has(room.state)) fail('지금은 바꿀 수 없어요.'); }
  hostOnly(room, userId) { if (room.hostId !== userId) fail('방장만 할 수 있어요.'); }
  act(userId, msg) {
    const room = this.of(userId); if (!room) fail('방에 들어가 있지 않아요.');
    const me = room.members.get(userId), others = [...room.members.values()].filter(m => m !== me);
    const save = m => this.persistence.write('saveMember', room.id, m.userId, m.team, m.roles.join('+'));
    switch (msg.t) {
      case 'role': {
        this.lobbyOnly(room); if (!rolesOf(room).includes(msg.role)) fail('없는 역할이에요.');
        if (me.roles.includes(msg.role)) me.roles = me.roles.filter(r => r !== msg.role);
        else { if (others.some(m => m.team === me.team && m.roles.includes(msg.role))) fail('이미 다른 팀원이 맡은 역할이에요. 교환을 요청해 보세요.'); me.roles = room.mode === 'practice' ? [...me.roles, msg.role] : [msg.role]; }
        me.ready = false; room.swaps.delete(userId); save(me); break;
      }
      case 'swap': { // 상대가 나에게 이미 요청했다면 교환 성사, 아니면 요청을 남긴다
        this.lobbyOnly(room); const o = room.members.get(msg.to);
        if (!o || o === me || o.team !== me.team) fail('같은 팀원과만 바꿀 수 있어요.');
        if (room.swaps.get(o.userId) === userId) { [me.roles, o.roles] = [o.roles, me.roles]; me.ready = o.ready = false; room.swaps.clear(); save(me); save(o); } else if (room.swaps.get(userId) === o.userId) room.swaps.delete(userId); else room.swaps.set(userId, o.userId);
        break;
      }
      case 'team': {
        this.lobbyOnly(room); if (room.mode !== 'versus' || room.origin === 'ranked') fail('이 방에서는 팀을 옮길 수 없어요.');
        const t = msg.team === 1 ? 1 : 0; if (t === me.team) return;
        if (others.filter(m => m.team === t).length >= perTeam(room)) fail(`그 팀은 이미 ${perTeam(room)}명이에요.`);
        me.team = t; if (others.some(m => m.team === t && m.roles.some(r => me.roles.includes(r)))) me.roles = [];
        me.ready = false; room.swaps.clear(); save(me); break;
      }
      case 'car': { // 팀원 누구나 바꾼다. 준비한 사람이 있으면 그 사람이 본 차와 달라지므로 막는다
        this.lobbyOnly(room); if (room.origin !== 'custom') fail('자동 매칭은 맵의 원래 차로 달려요.'); if (msg.car !== null && !isVehicle(msg.car)) fail('없는 차예요.');
        if ([me, ...others].some(m => m.team === me.team && m.ready)) fail('준비한 뒤에는 차를 바꿀 수 없어요. 준비를 먼저 풀어 주세요.');
        room.cars[me.team] = msg.car; break;
      }
      case 'ready': this.lobbyOnly(room); if (msg.v && !me.roles.length) fail('먼저 역할을 골라 주세요.'); me.ready = !!msg.v; break;
      case 'config': {
        this.lobbyOnly(room); this.hostOnly(room, userId); if (room.origin !== 'custom') fail('자동 매칭 방의 설정은 바꿀 수 없어요.');
        if (msg.mapId !== undefined) { if (msg.mapId !== 'random' && !mapIds.includes(msg.mapId)) fail('없는 맵이에요.'); room.mapId = msg.mapId; }
        if (msg.timeLimit !== undefined) { if (!LIMITS.includes(msg.timeLimit)) fail('고를 수 없는 제한 시간이에요.'); room.timeLimit = msg.timeLimit; }
        if (msg.visibility !== undefined && full(room) > 1 && room.mode !== 'practice') room.visibility = msg.visibility === 'public' ? 'public' : 'private';
        const mode = msg.mode ?? room.mode, gameMode = mode === 'practice' ? 'TRIO' : msg.gameMode ?? room.gameMode;
        if (mode !== room.mode || gameMode !== room.gameMode) {
          if (!playable(gameMode, mode)) fail('없는 게임 모드예요.'); if (room.members.size > sizeOf(gameMode, mode)) fail('인원이 많아서 그 모드로 바꿀 수 없어요.');
          Object.assign(room, { mode, gameMode }); if (mode === 'practice' || gameMode === 'SOLO') room.visibility = 'private'; room.swaps.clear();
          // 새 모드에 없는 역할은 비우고, 한 팀에 몰리지 않게 나눈다
          let i = 0; const held = new Set(); for (const m of room.members.values()) { m.team = teamsOf(room) > 1 ? Math.floor(i++ / perTeam(room)) : 0; m.roles = m.roles.filter(r => rolesOf(room).includes(r) && !held.has(`${m.team}${r}`)); if (mode !== 'practice') m.roles = m.roles.slice(0, 1); m.roles.forEach(r => held.add(`${m.team}${r}`)); save(m); }
          if (gameMode === 'SOLO') me.roles = ['solo'];
        }
        for (const m of room.members.values()) m.ready = false; this.persistence.write('updateRoom', room); break;
      }
      case 'start': this.hostOnly(room, userId); if (!this.canStart(room)) fail('모든 자리가 차고 전원이 준비해야 출발할 수 있어요.'); return this.load(room);
      case 'loaded': {
        if (room.state !== 'LOADING') return; if (msg.version !== room.track.version) return this.hub.send(userId, { t: 'stale' });
        me.loaded = true; if ([...room.members.values()].every(m => m.loaded)) return this.countdown(room); break;
      }
      // 음성 채팅: 켜고 끄는 상태만 방에 알리고, 연결 정보는 같은 팀에게만 전달한다
      case 'voice': { const on = !!msg.on; if (me.voice === on) return; me.voice = on; return this.broadcast(room); }
      case 'rtc': {
        const o = room.members.get(msg.to); if (!o || o === me || o.team !== me.team || !me.voice || !o.voice || !o.online) return;
        if (!msg.data || typeof msg.data !== 'object') return; this.hub.send(o.userId, { t: 'rtc', from: userId, data: msg.data }); return;
      }
      case 'again': if (room.state !== 'RESULT') return; this.toLobby(room, null); if (msg.ready && me.roles.length) me.ready = true; if (msg.ready && room.gameMode === 'SOLO') { this.sync(room); return this.load(room); } break;
      case 'cover': if (!LIVE.has(room.state) || !room.match.cover(userId, msg.role)) fail('지금은 그 역할을 맡을 수 없어요.'); this.hub.send(userId, { t: 'resume', ...this.startInfo(room, userId) }); break;
      case 'call': { const f = room.match?.find(userId); if (!f || !LIVE.has(room.state)) return; const r = f.player.roles.find(x => CALLS[x]?.[msg.i]); const text = msg.i === 'code' ? this.codeCall(f) : r && CALLS[r][msg.i]; if (!text || (f.player.callAt ?? 0) > Date.now() - 350) return; f.player.callAt = Date.now(); for (const p of f.team.players) this.hub.send(p.userId, { t: 'call', from: userId, role: f.player.roles[0], text }); return; }
      default: return;
    }
    room.notice = null; this.sync(room);
  }
  codeCall({ team, player }) { const m = team.game.mission; if (m?.type !== 'code') return null; const s = m.seq.join(''); return player.roles.includes('drive') ? `암호: ${s}` : player.roles.includes('steer') ? `암호 앞: ${s.slice(0, 2)}` : player.roles.includes('pedal') ? `암호 뒤: ${s.slice(2)}` : null; }

  leave(userId, { silent = false } = {}) {
    const room = this.of(userId); if (!room) return;
    room.members.delete(userId); this.byUser.delete(userId); room.swaps.clear(); this.persistence.write('dropMember', room.id, userId);
    if (!silent) this.hub.send(userId, { t: 'left' });
    if (LIVE.has(room.state) || room.state === 'FINISHED') room.match?.quit(userId);
    if (!room.members.size) return this.close(room);
    if (room.hostId === userId) { const ms = [...room.members.values()]; room.hostId = (ms.find(m => m.online) ?? ms[0]).userId; this.persistence.write('updateRoom', room); }
    const who = this.hub.name(userId).nickname;
    if (room.state === 'LOADING' || room.state === 'COUNTDOWN') { this.cancel(room, `${who} 님이 나가서 출발을 취소했어요.`); return; }
    if (LOBBY.has(room.state) && room.origin !== 'custom') return this.disband(room, `${who} 님이 나가서 다시 상대를 찾고 있어요.`);
    if (LOBBY.has(room.state)) for (const m of room.members.values()) m.ready = false;
    room.notice = `${who} 님이 나갔어요.`; this.sync(room);
  }
  close(room) { if (room.match && !room.saved) this.persistence.write('abortMatch', room.match.id); this.rooms.delete(room.code); for (const id of room.members.keys()) this.byUser.delete(id); this.persistence.write('closeRoom', room.id); }
  /** 자동 매칭 방이 깨지면 남은 사람을 대기열 앞으로 돌려보낸다 */
  disband(room, notice) { const ids = [...room.members.keys()]; for (const id of ids) { this.hub.send(id, { t: 'left', notice }); this.persistence.write('dropMember', room.id, id); } this.close(room); this.onRequeue?.(room, ids); }
  cancel(room, notice) { if (room.match) { this.persistence.write('abortMatch', room.match.id); room.match = null; } room.notice = notice; this.go(room, 'ROOM_LOBBY'); for (const m of room.members.values()) { m.ready = false; m.loaded = false; } if (room.origin !== 'custom') return this.disband(room, notice); this.sync(room); }
  toLobby(room, notice) {
    this.go(room, 'ROOM_LOBBY'); room.match = null; room.result = null; room.notice = notice; room.saved = false; room.finishing = false; if (room.picked) { room.mapId = room.picked; room.picked = null; }
    room.origin = 'custom'; // 매칭된 사람들끼리 다시 할 때는 순위 점수가 걸리지 않는다
    for (const m of [...room.members.values()]) { m.ready = false; m.loaded = false; if (!m.online) this.leave(m.userId); }
    this.persistence.write('updateRoom', room);
  }

  // ---- 경기 ----
  load(room) {
    if (room.mapId === 'random') { room.picked = 'random'; room.mapId = mapIds[Math.floor(this.rng() * mapIds.length)]; }
    // 이번 판의 배치를 정한다. 시드와 정답은 서버 밖으로 나가지 않는다
    room.seed = Math.floor(this.rng() * 2 ** 32); room.missions = drawMissions(room.mapId, room.seed, { code: room.gameMode !== 'SOLO' }); room.hazards = drawEvents(getTrack(room.mapId), room.seed); room.items = drawItems(getTrack(room.mapId), room.seed, { hazards: room.hazards, versus: room.mode === 'versus' });
    room.track = getTrack(room.mapId); this.go(room, 'LOADING'); room.timer = T.load; room.notice = null;
    for (const m of room.members.values()) m.loaded = false;
    this.broadcast(room);
    for (const id of room.members.keys()) this.sendLoad(room, id);
  }
  /** 길을 막는 것이 무엇인지는 도로를 보는 사람에게만 알린다 */
  sendLoad(room, id) { const sees = room.members.get(id).roles.some(r => r === 'nav' || r === 'solo'); this.hub.send(id, { t: 'load', mapId: room.mapId, version: room.track.version, missions: sees ? room.missions : undefined, items: sees ? placesOf(room.items) : undefined, cars: this.carsOf(room) }); }
  /** 실제로 달리는 차. 고르지 않은 팀과 자동 매칭은 맵의 원래 차 */
  carsOf(room) { return room.cars.slice(0, teamsOf(room)).map(c => (room.origin === 'custom' && c) || room.track.data.vehicleType); }
  async countdown(room) {
    if (room.starting) return; room.starting = true;
    try {
    const teams = Array.from({ length: teamsOf(room) }, (_, t) => [...room.members.values()].filter(m => m.team === t));
    const limit = room.mode === 'versus' ? room.timeLimit : T.coopLimit;
    const id = await this.persistence.run('startMatch', { roomId: room.id, mode: room.mode, gameMode: room.gameMode, origin: room.origin, mapId: room.mapId, mapVersion: room.track.version, timeLimit: limit, plan: { seed: room.seed, missions: room.missions, hazards: room.hazards, items: room.items } });
    room.match = new Match({ id, mode: room.mode, gameMode: room.gameMode, track: room.track, timeLimit: limit, teams, missions: room.missions, hazards: room.hazards, items: room.items, seed: room.seed, cars: this.carsOf(room) }); room.saved = false; room.finishing = false;
    for (const m of room.members.values()) if (!m.online) room.match.setOnline(m.userId, false);
    if (!this.rooms.has(room.code) || room.state !== 'LOADING' || ![...room.members.values()].every(m=>m.online && m.loaded)) { this.persistence.write('abortMatch', id); return; }
    room.ghosts = new Map();
    if (room.mode !== 'versus') for (const team of room.match.teams) room.ghosts.set(team.index, await this.db.ghost(team.players.map(p=>p.userId),room.mapId,room.track.data.version,room.gameMode));
    if (!this.rooms.has(room.code) || room.state !== 'LOADING' || ![...room.members.values()].every(m=>m.online && m.loaded)) { this.persistence.write('abortMatch', id); return; }
    this.go(room, 'COUNTDOWN'); this.broadcast(room);
    for (const uid of room.members.keys()) this.hub.send(uid, { t: 'start', ...this.startInfo(room, uid) });
    } finally { room.starting = false; }
  }
  startInfo(room, userId) {
    const f = room.match.find(userId); if (!f) return {};
    const sees = f.player.roles.some(r => r === 'nav' || r === 'solo'), ghost = sees && room.mode !== 'versus' ? room.ghosts?.get(f.team.index) ?? null : null;
    return { matchId: room.match.id, mapId: room.mapId, version: room.track.version, mode: room.mode, gameMode: room.gameMode, team: f.team.index, roles: f.player.roles, limit: room.match.timeLimit, ghost: ghost?.replay ?? null, ghostCar: ghost?.vehicle ?? room.track.data.vehicleType, cars: room.match.teams.map(t => t.game.vehicle), missions: sees ? room.missions : undefined, items: sees ? placesOf(room.items) : undefined };
  }
  /** 재접속한 사람에게 현재 상태를 그대로 돌려준다 */
  resume(userId) {
    const room = this.of(userId); if (!room) return;
    const me = room.members.get(userId); me.online = true; me.away = 0; room.match?.setOnline(userId, true); this.broadcast(room);
    if (room.state === 'LOADING') { me.loaded = false; this.sendLoad(room, userId); }
    if (LIVE.has(room.state) || room.state === 'FINISHED') this.hub.send(userId, { t: 'resume', ...this.startInfo(room, userId) });
    if (room.state === 'RESULT') this.hub.send(userId, { t: 'result', ...room.result, me: room.gains?.get(userId) ?? null });
  }
  offline(userId) {
    const room = this.of(userId); if (!room) return;
    const me = room.members.get(userId); me.online = false; me.voice = false; me.away = 0; if (LOBBY.has(room.state)) me.ready = false;
    room.match?.setOnline(userId, false); this.broadcast(room);
  }
  input(userId, msg) { const room = this.of(userId); return !!room && LIVE.has(room.state) && !!room.match && room.match.input(userId, msg); }

  tick(dt, steps, send, now) {
    for (const room of [...this.rooms.values()]) {
      try { this.tickRoom(room, dt, steps, send, now); } catch (e) { console.error(`[방 ${room.code}]`, e); if (room.match && !room.saved) { room.saved = true; try { this.persistence.write('abortMatch', room.match.id); } catch { /* DB 오류는 위에서 기록했다 */ } } for (const id of room.members.keys()) this.hub.send(id, { t: 'left', notice: '서버 오류로 방을 닫았어요. 이 경기는 기록되지 않았습니다.' }); this.close(room); }
    }
  }
  tickRoom(room, dt, steps, send, now) {
    const el = dt * steps;
    if (!LIVE.has(room.state)) {
      for (const m of [...room.members.values()]) if (!m.online && (m.away += el) > T.away) { this.leave(m.userId); if (!this.rooms.has(room.code)) return; }
      if (room.timer !== null) {
        const sec = Math.ceil(room.timer); room.timer -= el;
        if (room.timer <= 0) this.timeout(room); else if (Math.ceil(room.timer) !== sec && LOBBY.has(room.state) && sec % 5 === 0) this.broadcast(room);
      }
      return;
    }
    for (let i = 0; i < steps; i++) room.match.step(dt);
    for (const t of room.match.teams) if (t.changed) { t.changed = false; this.broadcast(room); }
    if (room.state === 'COUNTDOWN' && room.match.teams[0].game.phase !== 'countdown') { this.go(room, 'PLAYING'); this.broadcast(room); }
    if (send || room.match.teams.some(t => t.out?.length) || room.match.over) for (const t of room.match.teams) { const ev = room.match.drain(t); for (const p of t.players) if (p.online) this.hub.send(p.userId, { t: 's', T: now, ev, ...room.match.view(p.userId) }, true); }
    if (room.match.over) { if (room.state === 'COUNTDOWN') return this.cancel(room, '출발을 취소했어요.'); if (!room.finishing) { room.finishing = true; room.resultTask = new Promise(resolve=>setImmediate(resolve)).then(()=>this.finish(room)).catch(error => { console.error('[result save]',error); for(const id of room.members.keys()) this.hub.send(id,{t:'left',notice:'Result storage failed'}); this.close(room); }); } }
  }
  timeout(room) {
    room.timer = null;
    if (room.state === 'FINISHED') { this.go(room, 'RESULT'); this.broadcast(room); for (const id of room.members.keys()) this.hub.send(id, { t: 'result', ...room.result, me: room.gains?.get(id) ?? null }); }
    else if (room.state === 'LOADING') this.cancel(room, `맵을 불러오지 못한 사람이 있어 출발을 취소했어요: ${[...room.members.values()].filter(m => !m.loaded).map(m => this.hub.name(m.userId).nickname).join(', ')}`);
    else if (LOBBY.has(room.state) && room.origin !== 'custom') { for (const m of [...room.members.values()]) if (!m.ready) { this.hub.send(m.userId, { t: 'left', notice: '준비 시간이 지나 매칭에서 빠졌어요.' }); room.members.delete(m.userId); this.byUser.delete(m.userId); this.persistence.write('dropMember', room.id, m.userId); } this.disband(room, '준비하지 않은 사람이 있어 다시 찾고 있어요.'); }
  }
  async finish(room) {
    await this.persistence.flush();
    const m = room.match, r = m.result(), ranked = room.origin === 'ranked' && !r.aborted, official = room.mode !== 'practice' && !r.aborted;
    room.gains = new Map();
    if (r.aborted) await this.persistence.run('abortMatch', m.id); else room.gains = await this.persistence.run('finishMatch', { id: m.id, gameMode: room.gameMode, official, ranked, mapId: room.mapId, mapRev: room.track.data.version, teams: r.teams });
    room.saved = true;
    if (!this.rooms.has(room.code) || room.match !== m) return;
    const names = new Map([...new Set(r.teams.flatMap(t => t.players.map(p => p.userId)))].map(id => [id, this.hub.name(id)]));
    room.result = { matchId: m.id, mode: room.mode, gameMode: room.gameMode, origin: room.origin, mapId: room.mapId, official, aborted: r.aborted, ranked, teams: r.teams.map(({ replay, events, players, ...t }) => ({ ...t, players: players.map(p => ({ ...names.get(p.userId), role: p.role })) })) };
    this.go(room, 'FINISHED'); room.timer = T.finished; this.broadcast(room);
  }
  publicRooms() { return [...this.rooms.values()].filter(r => r.visibility === 'public' && LOBBY.has(r.state) && r.members.size < full(r)).map(r => ({ code: r.code, mode: r.mode, gameMode: r.gameMode, mapId: r.mapId, timeLimit: r.timeLimit, players: r.members.size, size: full(r), host: this.hub.name(r.hostId).nickname })); }
}
