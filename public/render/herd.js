// 길을 차지한 동물 떼. 저마다 걷고 뛰고 멈춰 풀을 뜯으며 돌아다니다가, 경적에 놀라면 길섶을 뛰어넘어 흩어진다.
// 그림일 뿐이다. 길이 막혔는지는 서버가 정하고, 여기서는 떼가 늘 길 폭 안에 머물게만 한다.
import * as THREE from 'three';
import { hash, rng } from './kit.js';
import { animal } from './wildlife.js';

/** walk/run: 속도(m/s), hop: 뛸 때 몸이 뜨는 높이, leap: 제자리에서 뛰어오르는 잦기와 높이, rest: 멈춰 있는 비율, turn: 도는 빠르기 */
const KIND = {
  geese: { model: 'goose', feet: 2, size: 1.35, gap: 1.35, walk: 1.5, run: 7.5, hop: 0.1, leap: [0.22, 0.5], rest: 0.25, turn: 5, flap: true },
  lizards: { model: 'komodo', feet: 4, size: 1, gap: 2.3, walk: 1.5, run: 8, hop: 0.03, leap: [0, 0], rest: 0.35, turn: 2.6 },
  goats: { model: 'goat', feet: 4, size: 1.05, gap: 1.8, walk: 2.1, run: 10.5, hop: 0.3, leap: [0.3, 1], rest: 0.2, turn: 4 },
  monkeys: { model: 'macaque', feet: 4, size: 1.25, gap: 1.5, walk: 2.4, run: 9.5, hop: 0.26, leap: [0.38, 1.15], rest: 0.2, turn: 6 },
};
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export function herd(g, { skin, wall, mats, ground = () => 0, cliff = false }) {
  const K = KIND[skin], n = Math.ceil(wall * 2 / K.gap) + 2, r = rng(31), W = wall - 0.7, all = [];
  for (let i = 0; i < n; i++) {
    const o = new THREE.Group(), body = new THREE.Group(), A = animal(mats, K.model, { feet: K.feet, own: true }), size = K.size * (0.8 + r() * 0.35); o.add(body); body.scale.setScalar(size); g.add(o); // 한 마리씩 따로 걷게 저마다의 재질을 쓴다 (셰이더는 함께 쓴다)
    A.parts.then(ps => ps.forEach(p => { const m = new THREE.Mesh(p.geo, p.mat); m.castShadow = m.receiveShadow = true; body.add(m); }));
    all.push({ o, body, A, i, size, x0: -W + (i + 0.5) * W * 2 / n, z0: (i % 3) * 1.5 + r() * 0.8 });
  }
  const reset = a => Object.assign(a, { x: a.x0, z: a.z0, h: r() * 6.28, v: 0, phase: r() * 6.28, run: 0, head: 0, mode: 'rest', left: r() * 1.5, tx: a.x0, tz: a.z0, jt: -1, jd: 0.5, jh: 0, fled: -1, pitch: 0, over: false });
  all.forEach(reset); let last = null, t0 = -1, n0 = 0;
  const leap = (a, h, d) => { if (a.jt < 0) { a.jt = 0; a.jh = h; a.jd = d; } };
  /** 다음에 할 일: 길 반대편으로 뛰어가거나, 가까이로 걷거나, 멈춰 고개를 숙인다 */
  const next = a => { const q = r(); if (q < K.rest) { a.mode = 'rest'; a.left = 0.7 + r() * 1.6; a.graze = r() < 0.6; return; } a.mode = q < K.rest + 0.42 ? 'run' : 'walk'; a.left = 3; a.tx = (r() * 2 - 1) * W; a.tz = -0.2 + r() * 4.6; if (a.mode === 'run') a.tx = -Math.sign(a.x || 1) * (0.35 + r() * 0.65) * W; };
  return (p, t, m) => {
    const dt = last === null ? 0 : Math.max(0, Math.min(0.05, t - last)); last = t;
    if (p <= 0 && t0 >= 0) { t0 = -1; all.forEach(reset); } if (p > 0 && t0 < 0) t0 = t; const since = t0 < 0 ? -1 : t - t0;
    const hits = m?.n ?? 0, scare = hits > n0; n0 = hits;
    for (const a of all) {
      const flee = since > hash(a.i, 5) * 0.28; if (!a.o.visible && since > 0) continue; a.o.visible = true;
      if (scare && p <= 0) { a.mode = 'run'; a.left = 1.2; a.tx = (r() * 2 - 1) * W; a.tz = r() * 4.4; leap(a, K.leap[1] * (0.3 + r() * 0.4) + 0.12, 0.34); } // 경적 한 번마다 움찔 뛴다
      let want = a.h, speed = 0;
      if (flee) { // 가까운 쪽 길섶으로, 조금씩 다른 각도로 내뺀다
        if (a.fled < 0) { a.fled = t; a.side = Math.abs(a.x) < 1 ? (a.i % 2 ? 1 : -1) : Math.sign(a.x); a.away = (hash(a.i, 8) - 0.35) * 0.9; leap(a, K.hop + 0.3, 0.32); }
        want = Math.atan2(a.side, a.away); speed = K.run * (0.85 + hash(a.i, 9) * 0.3);
        if (!a.over && Math.abs(a.x) > wall - 1.5) { a.over = true; leap(a, 0.9 + K.leap[1] * 0.5, 0.55); } // 길섶을 훌쩍 넘는다
      } else {
        a.left -= dt; const dx = a.tx - a.x, dz = a.tz - a.z, D = Math.hypot(dx, dz); if (a.left <= 0 || (a.mode !== 'rest' && D < 0.5)) next(a);
        if (a.mode !== 'rest') { let px = dx / (D || 1), pz = dz / (D || 1); for (const b of all) { if (b === a) continue; const ex = a.x - b.x, ez = a.z - b.z, e = ex * ex + ez * ez, R = K.gap * 1.05; if (e < R * R && e > 1e-4) { const q = (1 - Math.sqrt(e) / R) * 2.2 / Math.sqrt(e); px += ex * q; pz += ez * q; } } want = Math.atan2(px, pz); speed = a.mode === 'run' ? K.run * 0.52 : K.walk; if (a.mode === 'run' && K.leap[0] && r() < K.leap[0] * dt * 2.4) leap(a, K.leap[1] * (0.5 + r() * 0.5), 0.5); }
      }
      // 몸을 돌리는 동안은 속도를 줄여 둥글게 돈다
      const off = wrap(want - a.h), rate = K.turn * (flee ? 1.9 : 1); a.h += Math.max(-rate * dt, Math.min(rate * dt, off * Math.min(1, dt * 9))); a.lean = ease(a.lean ?? 0, Math.max(-1, Math.min(1, off)) * Math.min(1, a.v / 3), 6, dt);
      a.v = ease(a.v, speed * (0.35 + 0.65 * Math.max(0, Math.cos(off))), flee ? 5 : 3.4, dt); a.x += Math.sin(a.h) * a.v * dt; a.z += Math.cos(a.h) * a.v * dt; if (!flee) { a.x = Math.max(-W, Math.min(W, a.x)); a.z = Math.max(-0.6, Math.min(5, a.z)); }
      // 발은 나아간 거리만큼만 구른다. 그래야 미끄러져 보이지 않는다
      const fast = Math.min(1, Math.max(0, (a.v - K.walk) / (K.run * 0.5 - K.walk + 0.01))), H = 0.72 * a.size, stride = H * (1.5 + fast * 2.1); a.run = ease(a.run, fast, 7, dt); a.phase += a.v * dt / stride * 6.2832; a.head = ease(a.head, a.mode === 'rest' && a.graze && !flee && p <= 0 ? 1 : 0, 3, dt);
      let up = Math.max(0, Math.sin(a.phase)) * K.hop * a.run, pitch = Math.sin(a.phase + 0.7) * 0.11 * a.run * (K.feet === 4 && K.hop > 0.1 ? 1 : 0.3);
      if (a.jt >= 0) { a.jt += dt / a.jd; if (a.jt >= 1) a.jt = -1; else { up += 4 * a.jt * (1 - a.jt) * a.jh; pitch += (a.jt - 0.5) * 0.75 * Math.min(1, a.jh); } }
      const out = Math.max(0, Math.abs(a.x) - wall), y = cliff ? Math.min(9, out * 1.5) : ground(a.x, a.z), ahead = cliff ? y + (out > 0 ? 1 : 0) : ground(a.x + Math.sin(a.h) * 0.5, a.z + Math.cos(a.h) * 0.5); a.pitch = ease(a.pitch, Math.max(-0.9, Math.min(0.9, Math.atan2(ahead - y, 0.5))), 8, dt);
      a.o.position.set(a.x, y + up, a.z); a.o.rotation.set(pitch - a.pitch, a.h, -(a.lean ?? 0) * 0.16 + (K.feet === 2 ? Math.sin(a.phase) * 0.09 * Math.min(1, a.v / 2) : 0), 'YXZ');
      a.A.pose(t + a.i * 1.7, { walk: Math.min(1, a.v / (K.walk * 0.7)), phase: a.phase, run: a.run, head: a.head });
      if (since > 5 || (flee && Math.abs(a.x) > wall + (cliff ? 6.5 : 24))) a.o.visible = false;
    }
  };
}
