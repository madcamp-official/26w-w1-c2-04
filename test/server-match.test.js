import { describe, it as test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, clients, until, sleep, nearFinish } from './client.js';
import { pack, assignRoles } from '../server/matchmaking.js';
import { Match } from '../server/match.js';
import { getTrack } from '../shared/maps/index.js';
import { race } from './bot.js';

const go = async cs => { cs.forEach(c => c.send({ t: 'ready', v: true })); await until(() => cs[0].room.state === 'PLAYING', '자동 출발', 7000); };
// 테스트마다 서버를 따로 띄우므로 동시에 돌려도 서로 영향이 없다
describe('매칭과 대전', { concurrency: true }, () => {
test('매칭 계산: 선호 역할, 파티 단위 편성', () => {
  const r = assignRoles([{ pref: 'pedal' }, { pref: null }, { pref: 'nav' }]); assert.deepEqual([r[0].role, r[1].role, r[2].role], ['pedal', 'steer', 'nav']); assert.equal(new Set(assignRoles([{ pref: 'nav' }, { pref: 'nav' }, { pref: 'nav' }]).map(x => x.role)).size, 3);
  const e = n => ({ players: Array(n).fill({}) }), teams = pack([e(1), e(3), e(1), e(1)], 2); assert.deepEqual(teams.map(x => x.length).sort(), [1, 3]); assert.equal(pack([e(3), e(2)], 2), null);
});
test('빠른 협동 매칭: 인원 표시, 취소, 3명 모이면 자동 출발', async t => {
  const app = await boot(); t.after(() => app.close()); const cs = await clients(app, 3), [a, b, c] = cs;
  a.send({ t: 'queue', mode: 'coop', pref: 'pedal' }); b.send({ t: 'queue', mode: 'coop' }); await a.wait('queue', m => m.waiting === 2 && m.need === 3); b.send({ t: 'unqueue' }); await b.wait('queue', m => m.state === 'idle'); await until(() => a.log.at(-1).waiting === 1);
  b.send({ t: 'queue', mode: 'coop' }); c.send({ t: 'queue', mode: 'coop' }); await until(() => cs.every(x => x.room?.state === 'READY'), '매칭'); assert.equal(a.me().roles[0], 'pedal'); assert.equal(new Set(a.room.members.flatMap(m => m.roles)).size, 3); assert.ok(a.room.readyLeft > 30);
  c.send({ t: 'leave' }); await until(() => !a.room, '해산'); await a.wait('queue', m => m.state === 'waiting' && m.waiting === 2); c.send({ t: 'queue', mode: 'coop' }); await until(() => cs.every(x => x.room?.state === 'READY'), '재매칭'); await go(cs);
});
test('자동 팀 대전: 6명 편성, 상대 진행 표시, 먼저 완주한 팀 승리, 순위 점수', async t => {
  const app = await boot(); t.after(() => app.close()); const cs = await clients(app, 6); cs.forEach(c => c.send({ t: 'queue', mode: 'versus' })); await until(() => cs.every(x => x.room?.state === 'READY'), '매칭');
  for (const k of [0, 1]) assert.equal(new Set(cs[0].room.members.filter(m => m.team === k).flatMap(m => m.roles)).size, 3); await go(cs);
  const m = app.rooms.of(cs[0].user.id).match; assert.equal(m.teams[0].game.track, m.teams[1].game.track); const who = (k, r) => cs.find(c => { const x = c.room.members.find(y => y.id === c.user.id); return x.team === k && x.roles[0] === r; });
  nearFinish(m.teams[1].game, { back: 20 }); nearFinish(m.teams[0].game, { back: 45, v: 8 }); await sleep(120); const nav0 = who(0, 'nav'), st0 = who(0, 'steer'); assert.ok(nav0.s.rival.ratio > 0.9 && 'x' in nav0.s.rival && !('x' in st0.s.rival)); assert.equal(nav0.s.rank, 2);
  who(0, 'pedal').send({ t: 'pedal', thr: 1, brk: 0 }); who(1, 'pedal').send({ t: 'pedal', thr: 1, brk: 0 }); const r = await cs[0].wait('result');
  assert.deepEqual(r.teams.map(x => x.outcome), ['loss', 'win']); assert.ok(r.teams.every(x => x.finished)); const w = await who(1, 'nav').wait('result'), l = await nav0.wait('result'); assert.equal(w.me.ratingDelta, 16); assert.equal(l.me.ratingDelta, -16);
  const st = await nav0.api('/api/stats'); assert.deepEqual([st.total.versus, st.total.losses, st.total.rating], [1, 1, 984]);
});
test('사용자 지정 대전방: 공개 목록, 팀 정원, 제한 시간 판정, 기권', async t => {
  const app = await boot(); t.after(() => app.close()); const cs = await clients(app, 7); cs[0].send({ t: 'create', mode: 'versus', visibility: 'public', timeLimit: 180, mapId: 'frozen' }); await until(() => cs[0].room);
  assert.equal((await cs[6].api('/api/rooms')).rooms[0].code, cs[0].room.code); for (const c of cs.slice(1, 6)) { c.send({ t: 'join', code: cs[0].room.code }); await until(() => c.room); }
  assert.match(await cs[6].err({ t: 'join', code: cs[0].room.code }), /가득/); assert.equal((await cs[6].api('/api/rooms')).rooms.length, 0); assert.match(await cs[0].err({ t: 'team', team: 1 - cs[0].me().team }), /이미 3명/);
  for (const k of [0, 1]) cs.slice(0, 6).filter(c => c.me().team === k).forEach((c, i) => c.send({ t: 'role', role: ['nav', 'steer', 'pedal'][i] })); await until(() => cs[0].room.state === 'READY'); cs.slice(0, 6).forEach(c => c.send({ t: 'ready', v: true })); await until(() => cs[0].room.canStart); cs[0].send({ t: 'start' }); await until(() => cs[0].room.state === 'PLAYING', '출발', 6000);
  const m = app.rooms.of(cs[0].user.id).match; assert.equal(m.timeLimit, 180); m.teams[1].game.cp = 2; m.clock = 179.8; const r = await cs[0].wait('result'); assert.deepEqual(r.teams.map(x => [x.outcome, x.finished]), [['loss', false], ['win', false]]); assert.ok(!r.ranked && r.me.ratingDelta === 0);
});
test('3인 팀째로 대전 대기열에 들어간다', async t => {
  const app = await boot(); t.after(() => app.close()); const cs = await clients(app, 6), [a, b, c] = cs; a.send({ t: 'create', mode: 'coop' }); await until(() => a.room); for (const x of [b, c]) { x.send({ t: 'join', code: a.room.code }); await until(() => x.room); }
  [a, b, c].forEach((x, i) => x.send({ t: 'role', role: ['pedal', 'nav', 'steer'][i] })); await until(() => a.room.state === 'READY'); [a, b, c].forEach(x => x.send({ t: 'ready', v: true })); await until(() => a.room.canStart); a.send({ t: 'queue', mode: 'versus' }); await a.wait('queue', m => m.party === 3);
  cs.slice(3).forEach(x => x.send({ t: 'queue', mode: 'versus' })); await until(() => cs.every(x => x.room?.mode === 'versus')); assert.equal(new Set([a, b, c].map(x => x.me().team)).size, 1); assert.deepEqual([a, b, c].map(x => x.me().roles[0]), ['pedal', 'nav', 'steer']);
});
test('승패 규칙: 봇 두 팀의 전체 경주를 서버 Match로 판정', () => {
  const mk = () => new Match({ id: 1, mode: 'versus', track: getTrack('jungle'), timeLimit: 600, teams: [0, 1].map(k => ['nav', 'steer', 'pedal'].map((r, i) => ({ userId: k * 3 + i, roles: [r] }))) });
  const m = mk(); m.teams.forEach(t => { t.game.cd = 0; }); race(m.teams[0].game, { top: 18, lat: 5 }); race(m.teams[1].game, { top: 28, lat: 7, interval: 0.4 }); m.clock = 200; const r = m.result(); assert.ok(m.teams[1].game.time < m.teams[0].game.time); assert.deepEqual(r.teams.map(t => t.outcome), ['loss', 'win']);
  const f = mk(); f.clock = 60; f.teams[0].forfeit = true; f.teams[0].game.cp = 5; assert.deepEqual(f.result().teams.map(t => t.outcome), ['loss', 'win']); const d = mk(); d.clock = 60; assert.ok(d.result().teams.every(t => t.outcome === 'draw'));
});
});
