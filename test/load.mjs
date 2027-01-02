// 부하 시험: 3대3 방 여러 개를 동시에 돌리며 서버 루프 시간을 잰다. 접속자는 별도 프로세스. 실행: npm run test:load [방 수]
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boot, Client, until, sleep } from './client.js';

if (process.send) {
  const [port, rooms] = process.argv.slice(2).map(Number), app = { port };
  const ids = ['kaist', 'wasteland', 'frozen', 'jungle'];
  await Promise.all(Array.from({ length: rooms }, async (_, k) => {
    const cs = []; for (let i = 0; i < 6; i++) cs.push(await new Client(app).connect());
    cs[0].send({ t: 'create', mode: 'versus', mapId: ids[k % 4] }); await until(() => cs[0].room, '방', 15000); for (const c of cs.slice(1)) { c.send({ t: 'join', code: cs[0].room.code }); await until(() => c.room, '입장', 15000); }
    for (const t of [0, 1]) cs.filter(c => c.me().team === t).forEach((c, i) => { c.role = ['nav', 'steer', 'pedal'][i]; c.send({ t: 'role', role: c.role }); }); await until(() => cs[0].room.state === 'READY', '역할', 15000);
    cs.forEach(c => c.send({ t: 'ready', v: true })); await until(() => cs[0].room.canStart, '준비', 15000); cs[0].send({ t: 'start' }); await until(() => cs[0].room.state === 'PLAYING', '출발', 20000);
    cs.forEach(c => { let n = 0; setInterval(() => { n++; c.log.length = 0; if (c.role === 'steer') c.send({ t: 'steer', v: +Math.sin(n / 20).toFixed(3) }); if (c.role === 'pedal' && n === 1) c.send({ t: 'pedal', thr: 1, brk: 0 }); if (c.role === 'nav' && n === 9) c.send({ t: 'gear', d: 1 }); if (n % 30 === 0) c.send({ t: 'ping', c: 0 }); }, 33); });
  }));
  process.send('ready');
} else {
  const rooms = Number(process.argv[2]) || 30, app = await boot(), kid = fork(fileURLToPath(import.meta.url), [app.port, rooms]);
  await new Promise((ok, no) => { kid.once('message', ok); kid.once('exit', c => no(new Error(`접속 프로세스 종료 ${c}`))); });
  const a = app.metrics(), cpu = process.cpuUsage(); await sleep(15000); const b = app.metrics(), c = process.cpuUsage(cpu);
  console.log(`방 ${b.rooms}, 접속 ${b.connections}, 진행 중 ${b.playing}\n틱 평균 ${b.loopAvgMs}ms, 늦은 틱 ${b.lateTicks - a.lateTicks}, 초당 틱 ${((b.ticks - a.ticks) / 15).toFixed(1)}\n초당 메시지 ${Math.round((b.messagesSent - a.messagesSent) / 15)}, 전송 ${((b.bytesSent - a.bytesSent) / 15 / 1e6).toFixed(2)}MB/s, CPU 코어 ${((c.user + c.system) / 15e6 * 100).toFixed(0)}%, 힙 ${b.heapMb}MB`);
  kid.removeAllListeners('exit'); kid.kill(); await app.close(); process.exit(0);
}
