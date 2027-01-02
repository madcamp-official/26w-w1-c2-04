// 팀이 고르는 차 네 종. 능력치는 맵의 기본 물리값에 곱하는 배수이고, 모두 ±8% 안이다. 부딪히는 크기는 네 차가 같다.
export const VEHICLES = {
  sedan: { name: '세단', note: '고루 무난한 균형형', k: {} },
  rally: { name: '랠리', note: '조향과 드리프트가 좋고 최고 속도가 낮아요', k: { steer: 1.08, grip: 1.03, charge: 1.08, topSpeed: 0.96 } },
  jeep: { name: '지프', note: '험로에 강하고 튼튼하지만 가속이 느려요', k: { offroadGrip: 1.08, offroadDrag: 0.92, hurt: 0.92, impact: 0.93, accel: 0.94 } },
  buggy: { name: '버기', note: '가속이 빠르고 충돌에 약해요', k: { accel: 1.08, hurt: 1.08, impact: 1.06 } },
};
export const isVehicle = id => typeof id === 'string' && Object.hasOwn(VEHICLES, id);
/** 맵의 물리값에 차의 배수를 곱한 새 객체. 맵 데이터는 건드리지 않는다 */
export function tune(physics, id) { const out = { charge: 1, hurt: 1, ...physics }; for (const [k, v] of Object.entries(VEHICLES[id]?.k ?? {})) out[k] *= v; return out; }
/** 카드에 그리는 막대 네 개 (0~1). 실제 배수에서 계산한다 */
export function bars(id) { const k = VEHICLES[id].k, b = v => Math.max(0.12, Math.min(1, 0.6 + (v - 1) * 4.5)); return { 속도: b(k.topSpeed ?? 1), 가속: b(k.accel ?? 1), 조향: b(k.steer ?? 1), 튼튼함: b(2 - (k.hurt ?? 1)) }; }
