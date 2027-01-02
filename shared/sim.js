import { wrap, SURFACES } from './track.js';
import { blockersOf, seeded } from './missions.js';
import { tune } from './vehicles.js';
import { DAMAGE, EVENTS, REACH, over, touching } from './events.js';
import { ITEM } from './items.js';

export const GEARS = {
  '-1': { max: 9, acc: 6.5 },
  1: { max: 14, acc: 10.5 }, 2: { max: 24, acc: 8.2 }, 3: { max: 36, acc: 6.4 },
  4: { max: 50, acc: 5.2 }, 5: { max: 66, acc: 4.6 },
};
const TURN_RATE = 17, CALM = 30, YAW = 0.3, GRIP = 1.14, BRAKE = 1.3; // 핸들이 따라오는 속도, 이 속도(m/s)를 넘으면 차분해지는 정도, 저속 회전율, 높아진 속도에 맞춘 접지와 제동
const GATE_RANGE = 260;   // 지름길을 몇 m 앞에서부터 열 수 있는가
const TRIGGER = 200;       // 장애물 몇 m 앞에서 미션이 시작되는가
const HORN_GOAL = 14, TIMING_GOAL = 3, ZONE = 0.2, LOCK = 0.7;
const QUIZ_GOAL = 3, WHACK_GOAL = 6, WHACK_TIME = 1.6, TUNE_GOAL = 2, TUNE_STEP = 0.035, TUNE_OK = 0.03, HOLD_GOAL = 2.5, HOLD_ZONE = 0.34;
const RESET_PENALTY = 3;
// 드리프트와 부스터. 드리프트는 핸들, 가속은 페달, 부스터는 도로가 보이는 네비게이터가 맡는다
// yaw: 일반 조향보다 몇 배 빨리 도는가, slip: 유지되는 미끄럼각, max: 넘지 않는 미끄럼각, kick: 뒤가 빠지는 동안 더해지는 세기,
// counter: 반대로 꺾을 때 노면이 잡는 배율, in/out: 미끄러짐이 차오르고 가라앉는 시간(초), calm: 미끄러지는 동안 회전이 목표를 따라가는 빠르기
export const DRIFT = { enter: 8, exit: 6, steer: 0.15, yaw: 1.75, slip: 0.7, max: 0.95, kick: 0.55, counter: 3.2, in: 0.3, out: 0.55, calm: 11, charge: 0.5, keep: 0.9 };
export const BOOST = { max: 2, time: 2.2, acc: 13, top: 1.3 };
const GRAVITY = 10;        // 점프가 시원하도록 체공 시간을 넉넉히 둔 값
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const toward = (v, t, m) => v + clamp(t - v, -m, m);

// 회전수 비율에 따른 출력. 고단 저회전이면 힘이 없고, 레드존이면 더 나가지 않는다.
function power(r, gear) {
  if (r >= 1) return 0;
  if (r > 0.92) return (1 - r) / 0.08;
  return Math.abs(gear) === 1 ? 1 : clamp(0.1 + r * 1.7, 0.1, 1);
}

export class Game {
  /** missions: 자리마다 놓을 미니게임 종류(없으면 맵의 원래 배치), hazards: 맵 이벤트 계획, items: 아이템 상자, seed: 문제를 정하는 시드 */
  constructor(track, rng = Math.random, { gates = false, missions = null, hazards = [], items = [], vehicle = track.data.vehicleType, seed = Math.floor(rng() * 2 ** 32) } = {}) {
    this.track = track;
    this.vehicle = vehicle; this.physics = tune(track.physics, vehicle);
    this.blockers = blockersOf(track, missions);
    this.seed = seed;
    this.hazards = hazards; this.hazardN = 0; this.hazard = null; // 다음에 올 이벤트의 번호와 지금 벌어지는 이벤트 { i, t, mask, hurt }
    this.items = items; this.taken = items.map(() => false); this.item = null; this.shieldT = 0; this.inkT = 0; this.hinted = false; // 팀마다 하나만 들 수 있다
    this.damage = 0; this.bumpT = 0; this.fixing = false; this.notes = []; // notes: 팀에게는 보내지 않고 리플레이에만 남기는 기록
    const { path, s, d } = track.spawn, p = track.at(path, s, d);
    Object.assign(this, {
      x: p.x, y: p.y, z: p.z, h: p.h, v: 0, lat: 0, vy: 0, air: false,
      path, s, d, prog: s, spot: p, cp: 0, lastRoadY: p.y,
      input: { steer: 0, thr: 0, brk: 0, drift: false }, steer: 0, thr: 0, brk: 0,
      gear: 1, rpm: 0.15, shiftT: 0, drift: 0, driftT: 0, settleT: 0, slide: 0, spin: 0, way: 1, dents: '', gauge: 0, boosts: 0, boostT: 0, backT: 0, oilT: 0, resetT: 0, hold: 0, offRoad: false,
      phase: 'countdown', cd: 3, time: 0,
      solved: this.blockers.map(() => false), hit: track.obstacles.map(() => false),
      gates: gates ? track.paths.slice(1).map(() => false) : null, // null이면 지름길이 항상 열려 있다
      mission: null, events: [], trace: [], traceT: 0, splits: [],
      stats: { crash: 0, drift: 0, boost: 0, miss: 0, off: 0, offCount: 0, reset: 0, respawn: 0, shortcuts: 0, top: 0, dist: 0, damage: 0, repair: 0, items: 0 },
    });
  }

  emit(e) { this.events.push(e); }
  note(e) { this.notes.push(e); }
  /** 피해를 더한다(음수면 회복). 리플레이에서도 같은 상태를 그릴 수 있게 남긴다 */
  hurt(n) {
    if (n > 0 && this.shieldT > 0) { this.shieldT = 0; this.emit('guard'); return; }
    if (n > 0) n *= this.physics.hurt;
    const v = clamp(this.damage + n, 0, DAMAGE.max); if (v === this.damage) return;
    if (n > 0) this.stats.damage += Math.round(v - this.damage);
    this.damage = v; this.note(`hp${Math.round(v)}`);
  }
  /** 부딪힌 자리를 남긴다. F 앞, E 앞 왼쪽, G 앞 오른쪽, L 왼쪽, R 오른쪽, B 뒤. 작은 글자는 살짝 긁힌 것이다. 고치면 절반이 펴진다 */
  mark(c, big = true) { if (this.shieldT > 0) return; c = big ? c : c.toLowerCase(); this.dents = (this.dents + c).slice(-12); this.note(`dn${c}`); }
  mend() { if (!this.dents) return; this.dents = this.dents.slice(Math.ceil(this.dents.length / 2)); this.note('dn-'); }
  /** 세게 부딪힌 만큼만 쌓인다. 살짝 긁히거나 벽에 붙어 달리는 동안 거듭 쌓이지 않는다 */
  bump(impact) { if (impact < DAMAGE.big || this.bumpT > 0) return; this.bumpT = 1; this.hurt(Math.min(22, impact * 0.9)); }
  /** 반 넘게 부서진 차는 최고 속도가 조금 낮다 */
  get top() { return this.physics.topSpeed * (this.damage >= DAMAGE.limp ? DAMAGE.slow : 1); }
  int(n) { return Math.floor(this.rng() * n); }
  /** 새 문제를 낼 때마다 난수를 그 문제 전용으로 바꾼다. 몇 번 틀렸든 다음 문제와 다른 미니게임, 상대 팀의 문제는 달라지지 않는다 */
  fresh(m) { const k = Math.floor(m.n); m.tries ??= []; m.tries[k] = (m.tries[k] ?? 0) + 1; this.rng = seeded(this.seed, 2, m.i, k, m.tries[k]); }

  /** 자동 변속. 멈춘 채 브레이크를 계속 밟으면 후진, 악셀을 밟으면 다시 전진한다 */
  autoGear(dt) {
    const top = this.top;
    if (this.gear < 0) { if (this.thr > 0.1 && this.v > -0.6) this.gear = 1; return; }
    this.backT = this.brk > 0.5 && this.thr < 0.1 && this.v < 0.4 ? this.backT + dt : 0;
    if (this.backT > 0.35) { this.gear = -1; this.backT = 0; return; }
    if (this.shiftT > 0) return;
    if (this.gear < 5 && this.v > GEARS[this.gear].max * top * 0.88) this.gear++;
    else if (this.gear > 1 && this.v < GEARS[this.gear - 1].max * top * 0.72) this.gear--;
    else return;
    this.shiftT = 0.12;
    this.emit('shift');
  }

  /** 드리프트: 누르고 꺾으면 차가 옆으로 흐르며 게이지가 차고, 가득 차면 부스터가 하나 생긴다 */
  stepDrift(dt) {
    const on = this.input.drift && !this.air && this.hold <= 0;
    if (!this.drift) {
      if (on && this.v > DRIFT.enter && Math.abs(this.steer) > DRIFT.steer) { this.drift = this.way = Math.sign(this.steer); this.driftT = 0; this.stats.drift++; this.emit('drift'); }
      return;
    }
    this.driftT += dt;
    // 손을 떼거나, 반대로 꺾어 차가 다 펴지면 끝난다. 그대로 누르고 있으면 반대쪽 드리프트로 이어진다
    if (!on || this.v < DRIFT.exit || (this.steer * this.drift < -0.3 && this.slip < 0.04)) { this.drift = 0; return; }
    if (this.boosts >= BOOST.max) { this.gauge = 0; return; }
    this.gauge += DRIFT.charge * this.physics.charge * clamp(Math.abs(this.lat) / 4, 0, 1) * (this.offRoad ? 0.4 : 1) * dt;
    if (this.gauge >= 1) { this.gauge = 0; this.boosts++; this.emit('charged'); }
  }

  /** 드리프트 방향으로 차체가 진행 방향보다 얼마나 더 돌아가 있는가 (라디안) */
  get slip() { return Math.atan2(-this.drift * this.lat, Math.max(0.1, this.v)); }

  /** 모아 둔 부스터를 하나 쓴다 */
  boost() {
    if (this.phase !== 'race' || this.hold > 0) return;
    if (!this.boosts || this.boostT > 0) return this.emit('empty');
    this.boosts--;
    this.boostT = BOOST.time;
    this.stats.boost++;
    this.emit('boost');
  }

  /** 네비게이터가 열 수 있는 앞쪽 지름길: { i, dist } */
  gateAhead() {
    if (!this.gates || this.phase !== 'race') return null;
    let best = null;
    this.track.paths.slice(1).forEach((P, i) => {
      const dist = this.path === P.index ? 0 : this.path === 0 ? P.from - this.prog : -Infinity;
      if (!this.gates[i] && dist > -30 && dist < GATE_RANGE && (!best || Math.abs(dist) < Math.abs(best.dist))) best = { i, dist };
    });
    return best && { i: best.i, dist: Math.max(0, Math.round(best.dist)) };
  }
  openGate() { const g = this.gateAhead(); if (!g) return false; this.gates[g.i] = true; this.emit('open'); return true; }

  reset() {
    if (this.phase !== 'race' || this.resetT > 0) return;
    if (this.spot.gap) return this.respawn('reset');
    this.place(this.path, this.s, 'reset');
  }

  /** 마지막으로 통과한 체크포인트로 되돌린다 (낙하, 코스 이탈) */
  respawn(event = 'respawn') {
    const s = this.cp > 0 ? this.track.checkpoints[this.cp - 1].s : this.track.spawn.s;
    this.place(0, s, event);
  }

  place(path, s, event) {
    const p = this.track.at(path, s);
    Object.assign(this, { x: p.x, y: p.y, z: p.z, h: p.h, path, s, d: 0, v: 0, lat: 0, vy: 0, air: false, spot: p, lastRoadY: p.y, resetT: RESET_PENALTY + 1.5, offRoad: false, gear: 1, drift: 0, slide: 0, spin: 0, boostT: 0 });
    this.prog = this.track.progOf(path, s);
    this.hold = RESET_PENALTY;   // 시간을 더하는 대신 실제로 멈춰 세운다. 기록과 결승 통과 순서가 어긋나지 않는다
    this.stats[event]++;
    this.emit(event);
  }

  step(dt) {
    if (this.phase === 'finished') return;
    if (this.phase === 'countdown') {
      this.cd -= dt;
      this.thr = toward(this.thr, this.input.thr, dt * 5);
      this.rpm = toward(this.rpm, 0.15 + 0.8 * this.thr, dt * 3);
      if (this.cd > 0) return;
      this.phase = 'race';
      this.emit('go');
    }
    this.time += dt;
    this.steer = toward(this.steer, this.input.steer, dt * TURN_RATE * this.physics.steer / (1 + (this.drift ? 0.6 : (this.v / CALM) ** 2))); // 미끄러질 때는 빠르게 반대로 꺾을 수 있어야 한다
    this.slide = this.air ? this.slide : clamp(this.slide + (this.drift ? dt / DRIFT.in : -dt / DRIFT.out), 0, 1); // 미끄러짐은 켜지고 꺼지지 않고 차오르고 가라앉는다
    this.thr = toward(this.thr, this.input.thr, dt * 5);
    this.brk = toward(this.brk, this.input.brk, dt * 7);
    for (const k of ['shiftT', 'oilT', 'resetT', 'hold', 'boostT', 'bumpT', 'shieldT', 'inkT']) this[k] = Math.max(0, this[k] - dt);

    if (this.damage >= DAMAGE.max && !this.air && !this.fixing) { // 탈락은 없다. 그 자리에서 잠깐 고치고 다시 달린다
      Object.assign(this, { fixing: true, hold: Math.max(this.hold, DAMAGE.repair), lat: 0, drift: 0, slide: 0, spin: 0, boostT: 0, gear: 1 }); this.stats.repair++; this.emit('broken');
    } else if (this.fixing && this.hold <= 0) { this.fixing = false; this.hurt(DAMAGE.after - DAMAGE.max); this.mend(); this.emit('fixed'); }

    if (this.hold > 0) { this.v = 0; this.rpm = toward(this.rpm, 0.15 + 0.8 * this.thr, dt * 3); } else { this.autoGear(dt); this.stepDrift(dt); this.drive(dt); }
    this.collide();
    this.pickItem();
    this.stepHazard(dt);
    this.checkpoint();
    this.stepMission(dt);

    this.traceT -= dt;
    if (this.traceT <= 0) {
      this.traceT += 0.1;
      this.trace.push([+this.x.toFixed(2), +this.z.toFixed(2), +this.h.toFixed(3), +this.y.toFixed(2)]);
    }
    if (this.cp === this.track.checkpoints.length && this.prog >= this.track.finish) { this.phase = 'finished'; this.mission = null; this.emit('finish'); }
  }

  drive(dt) {
    const phy = this.physics, P = this.track.paths[this.path];
    const off = !this.air && Math.abs(this.d) > P.half + 0.5;
    if (off) this.stats.off += dt;
    if (off && !this.offRoad) this.stats.offCount++;
    if (!this.air) this.offRoad = off;
    const sf = SURFACES[this.spot.surface];
    let a = 0, rpm = 0.15 + 0.85 * this.thr;
    // 후진 중에는 브레이크 페달이 뒤로 가는 힘, 악셀이 제동이 된다
    const back = this.gear < 0, gas = back ? this.brk : this.thr, stop = back ? this.thr : this.brk, boost = this.boostT > 0 && !back;
    {
      const g = GEARS[this.gear], dir = Math.sign(this.gear), max = g.max * this.top * (boost ? BOOST.top : 1), r = this.v * dir / max;
      rpm = clamp(r, 0.15, 1.12);
      if (this.shiftT <= 0 && !this.air) {
        if (r >= 1) a -= dir * Math.min(9, (r - 1) * max * 2);
        else a += dir * gas * g.acc * phy.accel * sf.acc * power(Math.max(0, r), this.gear);
        if (gas < 0.05 && r > 0) a -= dir * 0.8;
      }
      // 부스터는 악셀과 따로 밀어 준다
      if (boost && !this.air && this.v < GEARS[5].max * this.top * BOOST.top) a += BOOST.acc * Math.max(0.6, sf.acc);
    }
    this.rpm = toward(this.rpm, rpm, dt * 4);
    if (!this.air) {
      const slope = 9.8 * phy.slope * this.spot.grade * Math.cos(this.h - this.spot.h);
      // 멈춘 차가 저절로 굴러가지 않을 만큼은 바퀴가 잡아 준다
      if (Math.abs(this.v) > 0.3 || gas > 0) a -= slope;
      this.v += a * dt;
      const av = Math.abs(this.v);
      const resist = (0.35 + 0.0009 * av * av + phy.brake * BRAKE * Math.sqrt(sf.g) * stop + (off ? phy.offroadDrag : sf.drag) * av) * dt;
      this.v -= Math.sign(this.v) * Math.min(av, resist);
    }
    const grip = this.oilT > 0 ? 3 : (off ? Math.min(phy.offroadGrip, phy.grip * sf.g) : phy.grip * sf.g) * GRIP;
    const speed = Math.abs(this.v), k = this.slide * this.slide * (3 - 2 * this.slide), pace = speed + (Math.hypot(this.v, this.lat) - speed) * k; // 옆으로 흐르는 속도까지 쳐야 미끄러지는 동안 제자리에서 돌지 않는다
    const yaw = (pace < 0.01 ? 0 : Math.min(pace * YAW, grip / pace)) * (this.air ? 0.2 : 1);
    // 드리프트: 뒤가 스르르 흘러 정해진 미끄럼각에 닿고, 그 각을 지키며 돈다. 반대로 꺾으면 펴진다. k가 0에서 1로 차오르는 동안 보통 주행과 섞인다
    let wheel = this.steer, bite = phy.bite * sf.bite * (this.oilT > 0 ? 0.3 : 1);
    if (this.drift) {
      const into = clamp(0.35 + this.steer * this.drift * 0.75, -1, 1), room = clamp((DRIFT.max - this.slip) / 0.25, 0, 1);
      wheel += (this.drift * (into > 0 ? into * room * (1 + DRIFT.kick * Math.sin(k * Math.PI)) : into) * DRIFT.yaw - wheel) * k;
      // 이 세기로 잡으면 끝까지 꺾었을 때 미끄럼각이 slip에서 멈춘다. 그만큼 진행 방향이 함께 돌아 회전 반경이 준다
      bite += (yaw * DRIFT.yaw / (Math.sin(DRIFT.slip) * Math.cos(DRIFT.slip)) * (1 + (DRIFT.counter - 1) * clamp(-into * 2, 0, 1)) - bite) * k;
    } else if (k > 0 && this.oilT <= 0) bite += (yaw * 5 - bite) * k * 0.8; // 손을 떼면 노면이 서서히 다시 잡는다
    const want = wheel * Math.sign(this.v) * yaw; this.spin = k > 0 ? this.spin + (want - this.spin) * (1 - Math.exp(-dt * (DRIFT.calm + (1 - k) * 50))) : want;
    const turn = this.spin * dt;
    this.h = wrap(this.h - turn);
    if (phy.bite) {
      // 차체는 돌았지만 속도 벡터는 그대로다. 옆 방향 성분은 노면이 잡아 줄 때까지 남는다
      const c = Math.cos(turn), s = Math.sin(turn), v = this.v, before = this.lat;
      this.v = v * c + this.lat * s;
      this.lat = (this.lat * c - v * s) * (this.air ? 1 : Math.exp(-bite * dt));
      // 미끄러지며 잃는 속도의 일부는 앞으로 돌려줘, 드리프트가 손해만 되지 않게 한다
      if (k > 0) this.v += (Math.hypot(v, before) - Math.hypot(this.v, this.lat)) * DRIFT.keep * k;
    }
    const sh = Math.sin(this.h), ch = Math.cos(this.h);
    this.x += (sh * this.v - ch * this.lat) * dt;
    this.z += (ch * this.v + sh * this.lat) * dt;
    this.stats.dist += speed * dt;
    this.stats.top = Math.max(this.stats.top, speed);
    this.locate();
    this.vertical(dt);
  }

  vertical(dt) {
    const g = this.spot, road = (g.y - this.y) / dt;
    if (!this.air) {
      // 점프대 끝과 끊긴 길에서만 뜬다. 코너 안쪽이나 갈림길에서 도로 높이가 조금 튀는 것은 점프가 아니다
      if (g.gap || (g.lip && road < this.vy - GRAVITY * dt - 1.5 && this.v > 7)) { this.air = true; this.emit('jump'); }
      else {
        const y = toward(this.y, g.y, (Math.abs(this.v) * 0.45 + 1.5) * dt);
        this.vy = clamp((y - this.y) / dt, -12, 12); this.y = y; this.lastRoadY = g.y; return;
      }
    }
    this.vy -= GRAVITY * dt;
    this.y += this.vy * dt;
    if (!g.gap && this.y <= g.y) {
      if (this.y < g.y - 2.2) { this.stats.crash++; this.emit('crash'); this.hurt(15); return this.respawn(); }
      if (this.vy < -4) this.emit('land');
      Object.assign(this, { air: false, y: g.y, vy: 0, lastRoadY: g.y });
    } else if (this.y < this.lastRoadY - 12) this.respawn();
  }

  /** 현재 경로에 투영하고, 갈림길 근처에서는 더 가까운 경로로 갈아탄다 */
  locate() {
    const t = this.track, M = 1;
    let p = t.project(this.path, this.x, this.z, this.s), pi = this.path;
    const P = t.paths[pi];
    if (pi === 0) {
      for (const S of t.paths.slice(1)) for (const [fork, base] of [[S.from, 0], [S.to, S.length]]) {
        if (Math.abs(p.s - fork) > 70) continue;
        const q = t.project(S.index, this.x, this.z, clamp(base + p.s - fork, 0, S.length), 20);
        if (q.s > 1 && q.s < S.length - 1 && Math.abs(q.d) < Math.abs(p.d) - M) { p = q; pi = S.index; this.entered = base === 0; }
      }
    } else {
      const end = p.s > P.length / 2, fork = end ? P.to : P.from, left = end ? P.length - p.s : p.s;
      if (left < 70) {
        const q = t.project(0, this.x, this.z, fork + (end ? -left : left), 25);
        if (left < 1.5 || Math.abs(q.d) < Math.abs(p.d) - M) {
          if (end && this.entered) { this.stats.shortcuts++; this.emit('shortcut'); }
          p = q; pi = 0; this.entered = false;
        }
      }
    }
    this.path = pi; this.s = p.s; this.d = p.d;
    this.prog = t.progOf(pi, p.s);
    this.spot = t.at(pi, p.s);
    return p;
  }

  /** 순서대로만 통과된다. 진행 거리는 연속으로만 변하므로 건너뛰면 다음 번호가 열리지 않는다 */
  checkpoint() {
    const c = this.track.checkpoints[this.cp];
    if (!c || this.prog < c.s || this.prog > c.s + 60) return;
    this.cp++;
    if (!this.fixing) this.hurt(-DAMAGE.heal);
    this.splits.push(+this.time.toFixed(2));
    this.emit('checkpoint');
  }

  collide() {
    const t = this.track, P = t.paths[this.path], phy = this.physics, p = this.spot, lim = P.wall - 1.2;
    if (Math.abs(this.d) > lim && !t.covering(this.x, this.z, this.y, 1.2, (pi, i) => pi === this.path && Math.abs(i * P.ds - this.s) < 40)) {
      const over = this.d - Math.sign(this.d) * lim;
      if (Math.abs(over) > 12) return this.respawn();
      this.x += Math.cos(p.h) * over; this.z -= Math.sin(p.h) * over;
      // 도로 방향으로 차체를 눕히고, 벽에 부딪힌 성분만큼 속도를 잃는다
      const fwd = Math.cos(this.h - p.h) >= 0 ? p.h : p.h + Math.PI;
      const diff = wrap(fwd - this.h), impact = Math.max(Math.abs(Math.sin(diff) * this.v), Math.abs(this.lat));
      if (impact > 3) { this.stats.crash++; this.emit('wall'); this.mark(Math.sign(over) * Math.cos(this.h - p.h) > 0 ? 'R' : 'L', impact > DAMAGE.big); this.bump(impact); this.v *= 1 - 0.45 * phy.impact; }
      this.h = wrap(this.h + diff * 0.12);
      this.lat = 0;
      this.locate();
    }
    const i = this.solved.indexOf(false);
    if (i >= 0 && this.path === 0) {
      const over = this.prog - (this.blockers[i].s - 4);
      if (over > 0) {
        this.x -= Math.sin(p.h) * over; this.z -= Math.cos(p.h) * over;
        const into = this.v * Math.cos(this.h - p.h);
        if (into > 3) { this.stats.crash++; this.emit('crash'); this.mark('F', into > DAMAGE.big); this.bump(into); }
        if (into > 0) this.v *= -0.25;
        this.lat = 0;
        this.locate();
      }
    }
    if (this.gates && this.path > 0 && !this.gates[this.path - 1]) {
      const over = this.s - (t.gateAt(this.path) - 3);
      if (over > 0 && over < 6) {
        this.x -= Math.sin(p.h) * over; this.z -= Math.cos(p.h) * over;
        const into = this.v * Math.cos(this.h - p.h); if (into > 3) { this.stats.crash++; this.emit('crash'); this.mark('F', into > DAMAGE.big); this.bump(into); }
        this.v *= -0.25; this.lat = 0;
        this.locate();
      }
    }
    if (this.air) return;
    t.obstacles.forEach((o, j) => {
      if (this.hit[j] || o.path !== this.path || Math.abs(o.s - this.s) > o.l + 2 || Math.abs(o.d - this.d) > o.w + 0.9) return;
      this.hit[j] = true;
      if (o.fx === 'oil') { this.oilT = 1.3; this.emit('oil'); return; }
      this.v *= 1 - (1 - o.keep) * phy.impact;
      this.mark(o.d - this.d > 0.6 ? 'G' : o.d - this.d < -0.6 ? 'E' : 'F', o.fx === 'crash');
      if (o.fx === 'crash') { this.stats.crash++; this.hurt(12); }
      this.emit(o.fx);
    });
  }

  // ---- 아이템 ----
  /** 지금 이 아이템이 쓸모 있는가. 아니면 상자에서 보호막이 나온다 */
  useful(type) { return type === 'boost' ? this.boosts < BOOST.max : type === 'repair' ? this.damage >= ITEM.worn : type === 'hint' ? !this.hinted && this.blockers.some((_, i) => !this.solved[i] && i !== this.mission?.i) : true; }
  pickItem() {
    if (this.item || this.path !== 0 || this.air) return;
    const i = this.items.findIndex((b, k) => !this.taken[k] && Math.abs(b.s - this.s) < 2.6 && Math.abs(b.d - this.d) < ITEM.reach); if (i < 0) return;
    this.taken[i] = true; this.item = this.useful(this.items[i].type) ? this.items[i].type : 'shield'; this.stats.items++; this.note(`box${i}`); this.emit('item');
  }
  /** 들고 있던 아이템을 쓴다. 지금 써 봐야 소용없으면 쓰지 않고 그대로 둔다 */
  useItem() {
    const it = this.item; if (!it || this.phase !== 'race' || (it === 'boost' && this.boosts >= BOOST.max) || (it === 'repair' && (this.damage <= 0 || this.fixing))) return false;
    this.item = null;
    if (it === 'shield') this.shieldT = ITEM.shield;
    if (it === 'boost') this.boosts++;
    if (it === 'repair') { this.hurt(-ITEM.heal); this.mend(); }
    if (it === 'sweep') this.track.obstacles.forEach((o, j) => { const a = o.s - this.s; if (!this.hit[j] && o.path === this.path && a > -2 && a < ITEM.sweep) this.hit[j] = 2; }); // 2: 부딪힌 것이 아니라 치운 것
    if (it === 'hint') this.hinted = true;
    this.emit(`use${it}`); return true;
  }
  /** 미니게임을 절반 푼 상태로 만든다. 틀려도 여기까지는 돌아가지 않는다 */
  half(m) { const g = { horn: HORN_GOAL, balance: HOLD_GOAL, tune: TUNE_GOAL, whack: WHACK_GOAL, quiz: QUIZ_GOAL, timing: TIMING_GOAL }[m.type] ?? m.seq.length; m.n = m.base = m.type === 'balance' ? g / 2 : Math.floor(g / 2); this.hinted = false; }

  // ---- 맵 이벤트 ----
  /** 팀의 차가 정해진 거리까지 오면 시작한다. 경고가 먼저 나가고, 어디가 언제 위험한지는 pieces()가 정한다 */
  stepHazard(dt) {
    const h = this.hazard, next = this.hazards[this.hazardN];
    if (!h) {
      if (!next || this.path !== 0) return;
      const dist = next.s - this.prog; if (dist > REACH) return;
      if (dist < 40) { this.hazardN++; return; } // 지름길로 바로 앞에 나온 경우. 피할 시간이 없으므로 일어나지 않는다
      if (this.blockers.some((b, i) => !this.solved[i] && b.s < next.s)) return;
      this.hazard = { i: this.hazardN++, t: 0, mask: 0, hurt: false }; this.emit('warn'); this.note(`ev${this.hazard.i}`); return;
    }
    h.t += dt; const e = this.hazards[h.i];
    if (this.path === 0 && this.hold <= 0 && !this.air) {
      const k = touching(e, h.t, h.mask, this.s, this.d, this.track.main);
      if (k >= 0) {
        h.mask |= 1 << k; this.note(`hit${k}`); this.emit(e.type); if (e.type !== 'fruit') this.mark(e.type === 'avalanche' ? (e.side * Math.cos(this.h - this.spot.h) > 0 ? 'L' : 'R') : 'F', e.type !== 'robot');
        if (e.type === 'fruit') this.oilT = 0.9; else this.v *= { avalanche: 0.25, rock: 0.45, robot: 0.6 }[e.type];
        if (!h.hurt) { h.hurt = true; this.hurt(EVENTS[this.track.id].dmg); } // 여러 조각에 닿아도 피해는 한 번
      }
    }
    if (over(e, h.t, this.prog)) this.hazard = null;
  }

  // ---- 시야 담당 미션 ----
  stepMission(dt) {
    const i = this.solved.indexOf(false);
    if (!this.mission && i >= 0 && this.blockers[i].s - this.prog < TRIGGER) {
      const m = { i, type: this.blockers[i].type, lock: 0, n: 0, tries: [] };
      this.fresh(m);
      if (m.type === 'arrows') m.seq = Array.from({ length: 7 }, () => 'LURD'[this.int(4)]);
      if (m.type === 'timing') m.zone = this.zone();
      if (m.type === 'memory') { m.seq = Array.from({ length: 4 }, () => this.int(4)); m.show = 0; }
      if (m.type === 'code') m.seq = Array.from({ length: 4 }, () => this.int(10));
      if (m.type === 'quiz') this.ask(m);
      if (m.type === 'wires') this.rewire(m);
      if (m.type === 'whack') { m.cell = this.int(6); m.left = WHACK_TIME; }
      if (m.type === 'tune') { m.pos = 0.5; m.target = this.station(0.5); } // 다음 주파수는 지금 바늘이 아니라 앞 주파수에서 떨어뜨린다
      if (m.type === 'balance') Object.assign(m, { x: this.rng() < 0.5 ? -0.2 : 0.2, vx: 0, wind: 0, windT: 0 });
      if (this.hinted) this.half(m);
      this.mission = m;
      this.emit('mission');
    }
    const m = this.mission;
    if (!m) return;
    m.lock = Math.max(0, m.lock - dt);
    if (m.type === 'horn') m.n = Math.max(m.base ?? 0, m.n - dt * 1.5);
    if (m.type === 'memory' && m.show !== null && m.lock <= 0) {
      m.show += dt;
      if (m.show > m.seq.length * 0.65 + 0.3) m.show = null;
    }
    if (m.type === 'whack' && m.lock <= 0 && (m.left -= dt) <= 0) this.nextCell(m);
    if (m.type === 'balance' && m.lock <= 0) {
      // 거꾸로 선 막대처럼 가만두면 한쪽으로 기운다
      if ((m.windT -= dt) <= 0) { m.windT = 0.6 + this.rng() * 0.8; m.wind = (this.rng() - 0.5) * 1.1; }
      m.vx += (m.x * 2.1 + m.wind - m.vx * 0.9) * dt; m.x += m.vx * dt;
      if (Math.abs(m.x) >= 1) { Object.assign(m, { x: 0, vx: 0, n: m.base ?? 0, held: false, lock: LOCK }); this.stats.miss++; this.emit('miss'); return; }
      m.n = m.held ? Math.max(m.base ?? 0, m.n + (Math.abs(m.x) < HOLD_ZONE ? dt : -dt * 0.8)) : m.base ?? 0; // 손을 대기 전에는 쌓이지 않는다
      if (m.n >= HOLD_GOAL) this.solve();
    }
  }

  nextCell(m) { this.fresh(m); m.cell = (m.cell + 1 + this.int(5)) % 6; m.left = WHACK_TIME; }
  station(from) { let t; do t = 0.06 + this.rng() * 0.88; while (Math.abs(t - from) < 0.22); return t; }
  /** 순서표의 색대로 선을 잘라야 한다. 선의 자리는 매번 섞인다 */
  rewire(m) {
    const mix = () => { const a = [0, 1, 2, 3]; for (let i = 3; i > 0; i--) { const j = this.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    m.wires = mix(); m.seq = mix().map(c => m.wires.indexOf(c)); m.n = m.base ?? 0;
  }
  /** 암산, 이진수, 수열 중 하나. 보기 넷 가운데 답의 자리만 기억한다 */
  ask(m) {
    const k = this.int(3), r = (a, b) => a + this.int(b - a + 1); let v;
    if (k === 0) { const a = r(3, 9), b = r(3, 9), c = r(2, 9); v = a * b + c; m.q = `${a} × ${b} + ${c}`; }
    else if (k === 1) { v = r(5, 30); m.q = `이진수 ${v.toString(2)}`; }
    else if (this.int(2)) { const a = r(1, 3), q = r(2, 3); v = a * q ** 4; m.q = `${[0, 1, 2, 3].map(i => a * q ** i).join(', ')}, ?`; }
    else { const a = r(1, 9), d = r(3, 9); v = a + d * 4; m.q = `${[0, 1, 2, 3].map(i => a + d * i).join(', ')}, ?`; }
    const set = new Set([v]); while (set.size < 4) { const w = v + (this.int(2) ? 1 : -1) * r(1, 7); if (w > 0) set.add(w); }
    m.opts = [...set]; for (let i = 3; i > 0; i--) { const j = this.int(i + 1); [m.opts[i], m.opts[j]] = [m.opts[j], m.opts[i]]; }
    m.answer = m.opts.indexOf(v);
  }

  zone() { return 0.15 + this.rng() * 0.7; }

  missionInput(val) {
    const m = this.mission;
    if (!m || m.lock > 0 || this.phase !== 'race') return;
    let ok = false, goal = m.seq?.length;
    if (m.type === 'horn') { m.n += 1; goal = HORN_GOAL; this.emit('horn'); if (m.n >= goal) this.solve(); return; }
    if (m.type === 'balance') { if (val !== 'L' && val !== 'R') return; m.held = true; m.vx += val === 'L' ? -0.62 : 0.62; return; }
    if (m.type === 'tune' && (val === 'L' || val === 'R')) { m.pos = clamp(m.pos + (val === 'L' ? -TUNE_STEP : TUNE_STEP), 0, 1); return; }
    if (m.type === 'tune') { ok = Math.abs(m.pos - m.target) <= TUNE_OK; goal = TUNE_GOAL; }
    else if (m.type === 'whack') { ok = val === m.cell; goal = WHACK_GOAL; }
    else if (m.type === 'quiz') { ok = val === m.answer; goal = QUIZ_GOAL; }
    else if (m.type === 'timing') {
      if (typeof val !== 'number') return;
      ok = Math.abs(val - m.zone) <= ZONE / 2; goal = TIMING_GOAL;
    } else {
      if (m.show != null) return;
      ok = val === m.seq[m.n];
    }
    if (ok) {
      m.n++;
      if (m.n >= goal) return this.solve();
      if (m.type === 'whack') this.nextCell(m); else this.fresh(m);
      if (m.type === 'timing') m.zone = this.zone();
      if (m.type === 'quiz') this.ask(m);
      if (m.type === 'tune') m.target = this.station(m.target);
      this.emit('tick');
    } else {
      this.stats.miss++;
      m.lock = LOCK;
      if (['arrows', 'memory', 'code'].includes(m.type)) m.n = m.base ?? 0;
      if (m.type === 'quiz' || m.type === 'wires') this.fresh(m);
      if (m.type === 'quiz') this.ask(m);
      if (m.type === 'wires') this.rewire(m);
      if (m.type === 'whack') { m.n = Math.max(m.base ?? 0, m.n - 1); this.nextCell(m); }
      if (m.type === 'memory') m.show = 0;
      this.emit('miss');
    }
  }

  solve() { this.solved[this.mission.i] = true; this.mission = null; this.emit('solve'); }

  get ratio() { const a = this.track.spawn.s; return clamp((this.prog - a) / (this.track.finish - a), 0, 1); }
  get wrongWay() { return this.v > 2 && Math.cos(this.h - this.spot.h) < -0.3; }

  /** 역할별로 보이는 정보만 담은 스냅샷. 도로 정보는 시야 담당에게만 간다. */
  view(roles) {
    const solo = roles.includes('solo'), nav = solo || roles.includes('nav'), drive = solo || roles.includes('drive'), steer = roles.includes('steer'), pedal = drive || roles.includes('pedal');
    const r = (v, n = 3) => +v.toFixed(n);
    const o = { phase: this.phase, cd: r(this.cd, 2), time: r(this.time, 2), gear: this.gear, rpm: r(this.rpm), drift: this.drift, slide: r(this.way * this.slide, 2), gauge: r(this.gauge, 2), boosts: this.boosts, boost: r(this.boostT, 2), hold: r(this.hold, 1), ...(this.fixing ? { fixing: true } : {}), cp: this.cp, ratio: r(this.ratio) };
    const m = this.mission, A = m?.type === 'code' ? m.seq.slice(0, 2).join('') : undefined, B = m?.type === 'code' ? m.seq.slice(2).join('') : undefined;
    if (nav) {
      Object.assign(o, { x: r(this.x), z: r(this.z), h: r(this.h, 4), v: r(this.v, 2), y: r(this.y), vy: r(this.vy, 2), air: this.air, grade: r(this.spot.grade), lat: r(this.lat, 2), kmh: Math.round(Math.abs(this.v) * 3.6), surface: this.spot.surface, off: this.offRoad, path: this.path, wrong: this.wrongWay, prog: r(this.prog, 1), steer: r(this.steer), brk: r(this.brk, 2), solved: this.solved, hit: this.hit });
      o.dmg = Math.round(this.damage); o.dents = this.dents; // 아이템은 네비게이터만 보고 쓴다
      if (this.items.length) Object.assign(o, { item: this.item, taken: this.taken, shield: r(this.shieldT, 1), ink: r(this.inkT, 1), hinted: this.hinted });
      if (this.hazard) { const { i, t, mask } = this.hazard; o.hz = { ...this.hazards[i], i, t: r(t), mask }; }
      if (this.gates) Object.assign(o, { gates: this.gates, gate: this.gateAhead(), thr: r(this.thr, 2), brkp: r(this.brk, 2) });
      if (m) {
        o.m = { i: m.i, type: m.type, lock: m.lock > 0, n: m.n, dist: Math.max(0, Math.round(this.blockers[m.i].s - 4 - this.prog)) };
        if (m.type === 'arrows') o.m.seq = m.seq;
        if (m.type === 'horn') o.m.goal = HORN_GOAL;
        if (m.type === 'timing') Object.assign(o.m, { zone: r(m.zone), width: ZONE, goal: TIMING_GOAL });
        if (m.type === 'code') o.m.goal = 4;
        if (m.type === 'quiz') Object.assign(o.m, { q: m.q, opts: m.opts, goal: QUIZ_GOAL });
        if (m.type === 'wires') Object.assign(o.m, { wires: m.wires, order: m.seq.map(i => m.wires[i]), goal: 4 });
        if (m.type === 'whack') Object.assign(o.m, { cell: m.lock > 0 ? -1 : m.cell, goal: WHACK_GOAL });
        // 전파의 위치는 알려 주지 않고, 얼마나 가까운지만 세기로 보여 준다
        if (m.type === 'tune') Object.assign(o.m, { pos: r(m.pos), sig: r(Math.max(0, 1 - Math.abs(m.pos - m.target) * 2.2), 2), ok: Math.abs(m.pos - m.target) <= TUNE_OK, goal: TUNE_GOAL });
        if (m.type === 'balance') Object.assign(o.m, { x: r(m.x), zone: HOLD_ZONE, n: r(m.n / HOLD_GOAL, 2), goal: 1 });
        if (m.type === 'memory') {
          const k = m.show === null ? -1 : Math.floor(m.show / 0.65);
          Object.assign(o.m, { goal: m.seq.length, showing: m.show !== null, lit: m.show !== null && m.lock <= 0 && k < m.seq.length && m.show % 0.65 < 0.48 ? m.seq[k] : -1 });
        }
      }
    }
    if (steer) {
      const half = this.track.paths[this.path].half; o.offL = this.d < -half; o.offR = this.d > half; o.oil = this.oilT > 0;
      if (A) o.codeA = A;
    }
    // 운전자는 차가 도로를 벗어났다는 것만 느낀다. 어느 쪽인지는 네비게이터가 알려 준다
    if (drive) { o.rough = this.offRoad; o.oil = this.oilT > 0; if (A) o.codeA = A; }
    if (pedal) {
      Object.assign(o, { kmh: Math.round(Math.abs(this.v) * 3.6), thr: r(this.thr, 2), brkp: r(this.brk, 2) });
      o.ground = this.spot.surface; // 바퀴 밑으로 보이는 바닥
      if (roles.includes('pedal')) Object.assign(o, { x: r(this.x, 1), z: r(this.z, 1), h: r(this.h, 2) }); // TRIO의 미니맵은 페달만 본다
      if (B) o.codeB = B;
    }
    return o;
  }
}
