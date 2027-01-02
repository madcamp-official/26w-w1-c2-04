import { describe, it as test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, clients, Client, until, sleep, nearFinish } from './client.js';

const seat = async (cs, roles = ['nav', 'steer', 'pedal']) => { cs.forEach((c, i) => c.send({ t: 'role', role: roles[i % 3] })); await until(() => cs[0].room.members.every(m => m.roles.length), '역할'); cs.forEach(c => c.send({ t: 'ready', v: true })); await until(() => cs[0].room.canStart, '전원 준비'); };
const gather = async (cs, opt) => { cs[0].send({ t: 'create', ...opt }); await until(() => cs[0].room, '방'); for (const c of cs.slice(1)) { c.send({ t: 'join', code: cs[0].room.code }); await until(() => c.room, '입장'); } };

// 테스트마다 서버를 따로 띄우므로 동시에 돌려도 서로 영향이 없다
describe('방', { concurrency: true }, () => {
test('친구 방: 역할 중복, 교환, 준비 해제, 방장 권한, 정원, 잘못된 코드', async t => {
  const app = await boot(); t.after(() => app.close()); const cs = await clients(app, 4), [a, b, c, d] = cs;
  assert.match(await d.err({ t: 'join', code: 'ZZZZ' }), /없어요/); await gather([a, b, c], { mode: 'coop', mapId: 'kaist' });
  assert.match(await d.err({ t: 'join', code: a.room.code }), /가득/);
  a.send({ t: 'role', role: 'nav' }); await until(() => b.room.members[0].roles[0] === 'nav');
  assert.match(await b.err({ t: 'role', role: 'nav' }), /다른 팀원/); assert.match(await b.err({ t: 'config', mapId: 'frozen' }), /방장만/); assert.match(await b.err({ t: 'start' }), /방장만/);
  b.send({ t: 'role', role: 'steer' }); c.send({ t: 'role', role: 'pedal' }); b.send({ t: 'ready', v: true }); await until(() => a.room.state === 'READY' && a.room.members[1].ready);
  b.send({ t: 'swap', to: a.user.id }); await until(() => a.room.swaps.length); a.send({ t: 'swap', to: b.user.id }); await until(() => a.me().roles[0] === 'steer');
  assert.equal(b.me().roles[0], 'nav'); assert.ok(!b.me().ready, '역할이 바뀌면 준비가 풀린다');
  assert.match(await a.err({ t: 'start' }), /전원이 준비/);
  a.send({ t: 'config', mapId: 'frozen' }); await until(() => [a, b, c].every(x => x.room.mapId === 'frozen'), '맵 동기화');
  a.send({ t: 'leave' }); await until(() => !a.room && b.room.hostId === b.user.id, '방장 이전');
});
test('협동 경기: 상태 순서, 역할 검증, 정보 분리, 결과 저장', async t => {
  const app = await boot(); t.after(() => app.close()); const cs = await clients(app, 3), [a, b, c] = cs, outsider = (await clients(app, 1))[0];
  await gather(cs, { mode: 'coop', mapId: 'kaist' }); await seat(cs); c.lazy = true; a.send({ t: 'start' });
  const l = await c.wait('load'); await sleep(150); assert.equal(a.room.state, 'LOADING', '한 명이라도 로딩 중이면 시작하지 않는다');
  c.send({ t: 'loaded', version: 'old' }); await c.wait('stale'); assert.equal(a.room.state, 'LOADING'); c.send({ t: 'loaded', version: l.version });
  await until(() => a.room.state === 'COUNTDOWN'); assert.match(await outsider.err({ t: 'join', code: a.room.code }), /이미 시작/);
  const seen = a.log.filter(m => m.t === 'load').concat(b.log.filter(m => m.t === 'load')); assert.ok(seen.every(m => m.mapId === 'kaist' && m.version === l.version));
  await until(() => a.room.state === 'PLAYING', '출발', 5000); const g = app.rooms.of(a.user.id).match.teams[0].game;
  const rej = app.metrics().rejectedInputs; b.send({ t: 'pedal', thr: 1, brk: 0 }); c.send({ t: 'steer', v: 1 }); b.send({ t: 'boost' }); b.send({ t: 'steer', v: 'NaN' }); await sleep(80);
  assert.deepEqual([g.input.thr, g.input.steer, g.stats.boost], [0, 0, 0], '남의 역할 입력은 무시'); assert.equal(app.metrics().rejectedInputs - rej, 4);
  b.send({ t: 'steer', v: 9 }); await sleep(60); assert.equal(g.input.steer, 1); b.send({ t: 'steer', v: 0 });
  assert.ok('x' in a.s && !('x' in b.s) && 'x' in c.s && !('prog' in c.s) && !('kmh' in b.s));
  b.send({ t: 'call', i: 0 }); assert.equal((await c.wait('call')).text, '알겠어');
  nearFinish(g); c.send({ t: 'pedal', thr: 1, brk: 0 }); const r = await a.wait('result');
  assert.ok(r.official && r.teams[0].finished && r.teams[0].stats.top > 40 && r.me.personalBest && r.me.points > 0); assert.equal(r.teams[0].checkpoints, 6);
  const order = [...new Set(a.log.filter(m => m.t === 'room').map(m => m.room.state))]; assert.deepEqual(order, ['ROOM_LOBBY', 'ROLE_SELECTION', 'READY', 'LOADING', 'COUNTDOWN', 'PLAYING', 'FINISHED', 'RESULT']);
  const h = (await a.api('/api/history')).matches; assert.equal(h.length, 1); assert.deepEqual([h[0].role, h[0].outcome, h[0].players.length, h[0].mapId], ['nav', 'finish', 3, 'kaist']);
  const s = await a.api('/api/stats'); assert.equal(s.total.finishes, 1); assert.equal(s.total.nav, 1); assert.ok(Math.abs(s.maps[0].best - r.teams[0].time) < 0.01);
  assert.equal((await a.api('/api/ranking?map=kaist')).rows.length, 0, '게스트는 랭킹에 없다');
  await a.api('/api/register', { login: 'garam', password: 'longenough', nickname: '가람' }); assert.equal((await a.api('/api/ranking?map=kaist')).rows[0].nickname, '가람');
  assert.ok((await a.api(`/api/replay?match=${h[0].id}&team=0`)).replay.length > 5); assert.ok((await app.db.events(h[0].id)).some(e => e.type === 'finish'));
  a.send({ t: 'again', ready: true }); await until(() => a.room.state === 'READY' && a.me().ready, '다시 하기');
});
test('연습: 혼자 세 역할, 공식 기록 제외', async t => {
  const app = await boot(); t.after(() => app.close()); const [a] = await clients(app, 1); a.send({ t: 'create', mode: 'practice', mapId: 'jungle' }); await until(() => a.room?.canStart); assert.equal(a.me().roles.length, 3);
  a.send({ t: 'start' }); await until(() => a.room.state === 'PLAYING', '출발', 6000); const g = app.rooms.of(a.user.id).match.teams[0].game; nearFinish(g); a.send({ t: 'pedal', thr: 1, brk: 0 });
  const r = await a.wait('result'); assert.ok(!r.official && r.me.points === 0 && !r.me.personalBest); assert.equal((await a.api('/api/stats')).total.matches, 0); assert.equal((await a.api('/api/history')).matches[0].official, 0);
});
test('연결 끊김: 입력 해제, 재접속 복원, 중복 접속, 역할 이어받기, 출발 직전 이탈', async t => {
  const app = await boot(); t.after(() => app.close()); const cs = await clients(app, 3), [a, b, c] = cs; await gather(cs, { mode: 'coop', mapId: 'wasteland' }); await seat(cs); a.send({ t: 'start' });
  await until(() => a.room.state === 'COUNTDOWN'); b.send({ t: 'leave' }); await until(() => a.room.state === 'ROOM_LOBBY', '출발 취소'); assert.match(a.room.notice, /취소/);
  b.send({ t: 'join', code: a.room.code }); await until(() => a.room.members.length === 3); b.send({ t: 'role', role: 'steer' }); await until(() => b.me().roles.length); for (const x of cs) x.send({ t: 'ready', v: true }); await until(() => a.room.canStart); a.send({ t: 'start' });
  await until(() => a.room.state === 'PLAYING', '출발', 6000); const m = app.rooms.of(a.user.id).match, g = m.teams[0].game;
  c.send({ t: 'pedal', thr: 1, brk: 0 }); await until(() => g.input.thr === 1); c.close(); await until(() => g.input.thr === 0 && !a.room.members[1].online, '끊기면 악셀이 풀린다');
  const c2 = new Client(app); c2.cookie = c.cookie; c2.user = c.user; await c2.connect(); const re = await c2.wait('resume'); assert.deepEqual(re.roles, ['pedal']); assert.equal(re.mapId, 'wasteland'); await c2.wait('s'); c2.send({ t: 'pedal', thr: 1, brk: 0 }); await until(() => g.input.thr === 1, '복귀 후 조작');
  const c3 = new Client(app); c3.cookie = c.cookie; c3.user = c.user; await c3.connect(); await c2.wait('replaced'); await c3.wait('resume');
  assert.match(await a.err({ t: 'cover', role: 'pedal' }), /맡을 수 없/); c3.send({ t: 'leave' }); await until(() => a.room.members.length === 2); a.send({ t: 'cover', role: 'pedal' }); await until(() => m.find(a.user.id).player.roles.length === 2);
  nearFinish(g); a.send({ t: 'pedal', thr: 1, brk: 0 }); const r = await a.wait('result'); assert.ok(r.teams[0].covered && !r.me.personalBest, '둘을 맡은 팀은 타임어택 기록에서 빠진다');
});
});
