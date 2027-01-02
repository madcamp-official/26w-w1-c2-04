import { MAIN, CHANGUI, OREUM, BUILDINGS, ROADS, CROSSINGS, PITCHES, POND } from './kaist-osm.js';

// 실제 좌표로 위치를 적기 위한 도우미: (동, 북)에서 가장 가까운 제어점 번호
const near = (pts, closed) => (e, n) => {
  let best = 0, bd = Infinity;
  for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dy = b[1] - a[1];
    const f = Math.max(0, Math.min(1, ((e - a[0]) * dx + (n - a[1]) * dy) / (dx * dx + dy * dy)));
    const q = Math.hypot(a[0] + dx * f - e, a[1] + dy * f - n);
    if (q < bd) { bd = q; best = i + f; }
  }
  return +best.toFixed(3);
};
const m = near(MAIN, true), o = near(OREUM), c = near(CHANGUI);

export default {
  mapId: 'kaist', version: 2, name: 'KAIST CAMPUS', difficulty: '초급', level: 1, estimate: '2분 ~ 3분 30초', medals: [145, 190, 260],
  description: 'KAIST 대전 본원의 실제 도로망을 달리는 캠퍼스 일주. 정문에서 출발해 카이북로와 학사길을 돌아옵니다.',
  features: ['실제 도로와 건물 위치', '거위 떼 횡단', '창의길 · 오름길 지름길'],
  attribution: '도로·건물 데이터 © OpenStreetMap contributors (ODbL)',
  vehicleType: 'sedan', vehicleColor: '#e9edf0',
  spawnPosition: { p: 0, d: 0 },
  roadSegments: [{
    id: 'main', closed: true, half: 6, wall: 9.5, linear: true, smooth: 11, surface: 'asphalt', edge: 'hedge', points: MAIN,
  }],
  shortcuts: [
    { id: 'changui', name: '창의길', half: 4, wall: 6.5, linear: true, smooth: 8, surface: 'asphalt', edge: 'bollard', points: CHANGUI },
    { id: 'oreum', name: '오름길', half: 4, wall: 6.5, smooth: 7, surface: 'asphalt', edge: 'bollard', points: [[-190, 498.3], [-214, 489], [-223, 462], [-225, 405], [-240, 376], [-258, 345], [-261.8, 241.1], [-265, 130], [-262, 104], [-250, 79]] },
  ],
  checkpoints: [
    { p: m(436, -180), name: '동측 순환도로' }, { p: m(-60, 216), name: '카이북로' }, { p: m(165, 480), name: '학사길' },
    { p: m(-450, 385), name: '벚꽃길' }, { p: m(-188, 23), name: '중앙로' }, { p: m(-62, -155), name: '오리연못' },
  ],
  blockers: [
    { type: 'wires', p: 25.13, skin: 'signalbox', title: '신호 제어함이 고장 났다' },
    { type: 'timing', p: m(60, 276.6), skin: 'gate', title: '주차 차단기가 내려와 있다' },
    { type: 'quiz', p: 35.46, skin: 'quizgate', title: '무인 게이트가 문제를 낸다' },
    { type: 'arrows', p: m(0, 498), skin: 'robots', title: '배달 로봇이 길에 엉켰다' },
    { type: 'horn', p: m(-37, -207), skin: 'geese', title: '거위 떼가 길을 건넌다' },
    { type: 'code', p: m(36, -353), skin: 'door', title: '정문 전자 게이트가 닫혀 있다' },
  ],
  obstacles: [
    ['cone', m(200, -392), -3], ['cone', m(205, -390), -1.2], ['barricade', m(330, -308), 3.4], ['scooter', m(400, -105), -2.5],
    ['bike', m(300, 48), 2], ['cone', m(297, 53), 3.6], ['oil', m(170, 97), 1.5],
    ['scooter', m(200, 324), -2.6], ['bike', m(225, 418), 2.8], ['cone', m(100, 497), 0], ['scooter', m(-90, 498), -3], ['scooter', m(-94, 498), -1.4],
    ['barricade', m(-420, 384.6), -3.4], ['bike', m(-566, 325), 2.5], ['cone', m(-430, 175), 1], ['oil', m(-210, 45), -2],
    ['scooter', m(-120, -62), 3], ['bike', m(0, -280), -2.8],
    ['cone', c(200, -231), 1.6, 'changui'], ['scooter', c(110, -37), -1.6, 'changui'],
    ['bike', 6.3, 1.7, 'oreum'], ['cone', 6.7, -1.5, 'oreum'], ['cone', 7.3, 1.2, 'oreum'],
  ],
  decorativeObjects: {
    buildings: BUILDINGS, roads: ROADS, crossings: CROSSINGS, pitches: PITCHES,
    scatter: [
      { type: 'broadleaf', count: 620, min: 4, max: 130, scale: [0.8, 1.5] },
      { type: 'cherry', count: 90, min: 3, max: 16, scale: [0.8, 1.2] },
      { type: 'broadleaf', count: 380, min: 4, max: 130, scale: [1, 1.7], area: [-250, -150, 170] },
    ],
    lamps: { every: 46, type: 'lamp' },
    placed: [
      ['parked', 300, 20, 124, 1], ['parked', 215, 80, 60, 1], ['parked', -130, 130, 33, 1], ['parked', -118, 138, 33, 1], ['parked', -106, 146, 33, 1],
      ['parked', -400, 360, 0, 1], ['parked', -388, 360, 0, 1], ['parked', 40, 480, 90, 1], ['parked', 46, 480, 90, 1],
    ],
    signs: [
      [m(110, -411), 'KAIST 정문'], [m(330, -308), '카이동로'], [m(425, -140), '대운동장'], [m(20, 86), '창의학습관 E11'], [m(-90, 194), '카이북로'],
      [m(60, 276.6) - 0.3, '대강당 E15'], [m(70, 497.5), '학사길'], [m(-170, 498.2), '카이마루 N11'], [m(-380, 384.4), '생활관 구역'], [m(-400, 165), '노천극장 W9'],
      [m(-170, 3), '중앙로'], [m(-40, -200), '오리연못'],
    ],
  },
  terrain: {
    base: 0, roadFollows: true, ground: '#86b35a', corridor: '#93bd63', noise: 0.5, skyline: 0.42,
    // 실제 지형의 완만한 높낮이를 게임용으로 단순화했다 (어은동산, 구성동산)
    hills: [[-270, -160, 120, 24], [150, 190, 75, 9], [-430, 20, 110, 15], [-30, 300, 210, 5], [330, 190, 90, 8]],
    water: [{ type: 'area', points: POND, y: -0.6, color: '#4f9fb0' }],
  },
  physicsConfig: { grip: 14, offroadGrip: 10, offroadDrag: 0.24, accel: 1, brake: 14, topSpeed: 1, steer: 1, bite: 14, impact: 0.8, slope: 0.5 },
  weatherConfig: { type: 'clear', fog: '#cfe6ee', near: 180, far: 620, particles: { type: 'petal', count: 160 } },
  lightingConfig: { sky: '#9fd0ea', horizon: '#dff0f2', hemiSky: '#ffffff', hemiGround: '#7d9a5c', hemi: 2.0, sun: '#fff3d6', sunPower: 2.5, sunDir: [55, 80, -35] },
  palette: { road: '#555b60', line: '#f6f3e6', kerb: ['#f6f3e6', '#3a6ea5'], accent: '#1f5fa8', hill: ['#7fa27a', '#6f9573'] },
  minimapData: { padding: 0.07, road: '#f5e8cd', shortcut: '#f36c32' },
};
