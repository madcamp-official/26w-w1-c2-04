// 차의 움직임: 서버가 보낸 상태를 차체 기울기, 바퀴, 브레이크등, 불꽃으로 옮긴다. 모델은 concept.js에 있다.

/** 상태(위치, 자세, 조향)를 차량 모델에 반영한다 */
export function poseCar(car, s, dt) {
  const k = Math.min(1, dt * 10), slide = car.slide = (car.slide ?? 0) + ((s.slide ?? s.drift ?? 0) - (car.slide ?? 0)) * Math.min(1, dt * 9), slope = s.air ? Math.atan2(s.vy ?? 0, Math.max(6, Math.abs(s.v))) * 0.6 : Math.atan(s.grade ?? 0);
  car.g.position.set(s.x, s.y, s.z); car.g.rotation.order = 'YXZ'; car.g.rotation.y = s.h;
  car.g.rotation.x += (-slope - car.g.rotation.x) * k;
  // 가속하면 앞이 들리고, 제동하면 숙이고, 꺾으면 바깥으로 기운다
  if (dt > 0) { const a = (s.v - car.v) / dt; car.v = s.v; if (Math.abs(a) < 60) car.acc += (Math.max(-12, Math.min(10, a)) - car.acc) * Math.min(1, dt * 5); }
  const B = car.body.rotation, turn = (s.steer ?? 0) * Math.min(1, Math.abs(s.v) / 20), road = s.off || ['dirt', 'mud', 'sand', 'broken', 'snow'].includes(s.surface) ? Math.min(1, Math.abs(s.v) / 15) : 0.15 * Math.min(1, Math.abs(s.v) / 25);
  car.t = (car.t ?? 0) + dt * (8 + Math.abs(s.v));
  B.z += (turn * 0.065 + slide * 0.05 + Math.sin(car.t * 0.9) * 0.006 * road - B.z) * k;
  B.x += (-car.acc * 0.0045 + (s.brk ?? 0) * Math.min(1, Math.abs(s.v) / 12) * 0.016 + Math.sin(car.t * 1.3) * 0.005 * road - B.x) * k;
  car.body.position.y = Math.sin(car.t * 1.7) * 0.008 * road;
  car.wheels.forEach(({ w, spin, r }, i) => { if (i < 2) w.rotation.y = -((s.steer ?? 0) * (1 - Math.abs(slide) * 0.35) - slide * 0.95) * 0.45; /* 드리프트 중에는 앞바퀴가 미는 쪽을 향한다 */ spin.rotation.x += s.v * dt / r; });
  car.skin.emissiveIntensity += (((s.brk ?? 0) > 0.1 ? 2.6 : 0.55) - car.skin.emissiveIntensity) * Math.min(1, dt * 18);
  car.wear?.((s.dmg ?? 0) / 100, dt); car.dent?.(s.dents ?? ''); car.update?.();
  if (car.flames) { const on = s.boost > 0; car.flames.visible = on; if (on) car.flames.scale.set(1, 1, 0.75 + Math.random() * 0.5); }
}
