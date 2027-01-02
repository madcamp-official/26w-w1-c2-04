// 네 맵을 동시에, 세 접속자가 역할을 나눠 WebSocket으로만 조작해 끝까지 달린다 (실시간 약 4분). 실행: npm run test:online
import { boot, clients, until, sleep } from './client.js';
import { drive } from './bot.js';
import { MAPS } from '../shared/maps/index.js';

const app = await boot(), only = process.argv[2], t0 = Date.now(); let bad = 0;
await Promise.all(MAPS.filter(m => !only || m.mapId === only).map(async ({ mapId }) => {
  const cs = await clients(app, 3), [nav, steer, pedal] = cs;
  nav.send({ t: 'create', mode: 'coop', mapId }); await until(() => nav.room); for (const c of [steer, pedal]) { c.send({ t: 'join', code: nav.room.code }); await until(() => c.room); }
  cs.forEach((c, i) => c.send({ t: 'role', role: ['nav', 'steer', 'pedal'][i] })); await until(() => nav.room.state === 'READY'); cs.forEach(c => c.send({ t: 'ready', v: true })); await until(() => nav.room.canStart); nav.send({ t: 'start' });
  await until(() => nav.room.state === 'PLAYING', '출발', 8000); const g = app.rooms.of(nav.user.id).match.teams[0].game; let n = 0, ps = '', dropped = false;
  while (!nav.log.some(m => m.t === 'result')) {
    await sleep(33); n++;
    const probe = Object.assign(Object.create(Object.getPrototypeOf(g)), g); drive(probe, { top: 21 }); const i = probe.input;
    steer.send({ t: 'steer', v: +i.steer.toFixed(3) }); const p = `${i.thr}${i.brk}`; if (p !== ps) { ps = p; pedal.send({ t: 'pedal', thr: i.thr, brk: i.brk }); }
    if (n % 90 === 0) { steer.send({ t: 'drift', on: true }); setTimeout(() => steer.send({ t: 'drift', on: false }), 300); }
    if (nav.s?.boosts && n % 30 === 0) nav.send({ t: 'boost' });
    const m = nav.s?.m; // 미션은 서버가 네비게이터에게 보내 준 정보만으로 푼다
    if (m && !m.lock && n % 5 === 0) {
      if (m.type === 'horn') nav.send({ t: 'act', v: 1 }); else if (n % 15 === 0 && m.type === 'timing') nav.send({ t: 'act', v: m.zone }); else if (n % 15 === 0 && m.type === 'arrows') nav.send({ t: 'act', v: m.seq[m.n] });
      else if (n % 15 === 0 && m.type === 'code') nav.send({ t: 'act', v: +((steer.s.codeA ?? '') + (pedal.s.codeB ?? ''))[m.n] });
      else if (n % 15 === 0 && m.type === 'memory' && !m.showing) nav.send({ t: 'act', v: (nav.seen ?? [])[m.n] });
    }
    if (m?.type === 'memory' && m.showing) { if (!nav.show) { nav.seen = []; nav.lit = -1; } nav.show = true; if (m.lit >= 0 && nav.lit < 0) nav.seen.push(m.lit); nav.lit = m.lit; } else nav.show = false;
    for (const c of cs) if (c.log.length > 400) c.log = c.log.filter(x => x.t !== 's');
    if (Date.now() - t0 > 420e3) break;
  }
  const r = nav.log.find(m => m.t === 'result'), T = r?.teams[0], ok = T?.finished && T.checkpoints === T.checkpointTotal; if (!ok) bad++;
  console.log(`${ok ? '통과' : '실패'} ${mapId}: ${T?.time}초, 체크포인트 ${T?.checkpoints}/${T?.checkpointTotal}, 충돌 ${T?.stats.crash}, 최고 ${T?.stats.top}km/h, 전적 저장 ${(await nav.api('/api/history')).matches.length}건`); void dropped;
}));
await app.close(); process.exit(bad ? 1 : 0);
