// 미니게임 배치. 자리는 맵이 정하고, 어떤 종류가 어느 자리에 놓이는지는 경기마다 시드로 정한다.
// 맵 데이터(getTrack)는 모두가 함께 쓰므로 고치지 않는다. 경기마다 이 계획을 따로 들고 다닌다.

const P = (type, skin, title, help) => ({ type, skin, title, help });
/** 맵마다 후보 일곱이나 여덟 */
export const POOL = {
  kaist: [
    P('wires', 'signalbox', '신호 제어함이 고장 났다'), P('timing', 'gate', '주차 차단기가 내려와 있다'), P('quiz', 'quizgate', '무인 게이트가 문제를 낸다'),
    P('arrows', 'robots', '배달 로봇이 길에 엉켰다'), P('horn', 'geese', '거위 떼가 길을 건넌다'), P('code', 'door', '전자 게이트가 닫혀 있다'),
    P('tune', 'drones', '시험 비행 드론이 길을 막았다', '← → 로 조종 주파수를 찾아 신호가 가장 셀 때 스페이스. 두 번 맞추면 날아올라요.'), P('memory', 'ledwall', '전광판 벽이 길을 막았다', '화면이 켜지는 순서를 외웠다가 숫자 키 1~4로 똑같이 누르세요.'),
  ],
  wasteland: [
    P('horn', 'lizards', '사막 도마뱀 떼가 길에 누웠다'), P('tune', 'jammer', '교란 전파 탑이 길을 잠갔다'), P('arrows', 'scrap', '고철 더미가 무너졌다'),
    P('memory', 'laser', '버려진 경비 레이저가 살아 있다'), P('wires', 'fence', '약탈자가 전기 철조망을 쳐 두었다', '위에 적힌 색 순서대로 전선의 숫자 키를 눌러 전기를 끊으세요.'), P('code', 'bunker', '전초기지 철문이 잠겨 있다'),
    P('timing', 'crusher', '고철 압착기가 쉬지 않고 내리친다', '바늘이 색칠된 구간에 있을 때 스페이스. 세 번 맞추면 압착기가 멈춰요.'), P('whack', 'sheets', '녹슨 철판 담이 길을 막았다', '빛나는 철판의 숫자 키를 재빨리 눌러 뜯어내세요.'),
  ],
  frozen: [
    P('horn', 'goats', '산양 떼가 길을 막았다'), P('whack', 'icewall', '얼음벽이 길을 막았다'), P('arrows', 'snow', '눈사태로 길이 묻혔다'),
    P('timing', 'portcullis', '철창이 내려와 있다'), P('code', 'pass', '산악 관문이 잠겨 있다'),
    P('wires', 'generator', '얼어붙은 발전기가 제설문을 붙들고 있다', '위에 적힌 색 순서대로 전선의 숫자 키를 눌러 끊으세요.'), P('memory', 'crystals', '얼음 수정이 빛을 되풀이한다', '수정이 빛나는 순서를 외웠다가 숫자 키 1~4로 똑같이 누르세요.'),
  ],
  jungle: [
    P('arrows', 'logs', '통나무가 쏟아졌다'), P('whack', 'vines', '덩굴이 길을 뒤덮었다'), P('horn', 'monkeys', '원숭이 떼가 길을 차지했다'),
    P('memory', 'glyph', '고대 유적의 빛 장벽'), P('code', 'stonedoor', '유적의 돌문이 잠겨 있다'), P('timing', 'spikes', '가시 함정이 오르내린다'),
    P('balance', 'hanglog', '밧줄에 매달린 거목이 흔들린다', '← → 를 톡톡 눌러 거목을 가운데에 붙잡아 두면 끌어 올려져요.'), P('tune', 'idols', '토템이 낮게 울며 길을 막는다', '← → 로 울림을 맞춰 가장 셀 때 스페이스. 두 번 맞추면 잠잠해져요.'),
  ],
};

/** 시드와 숫자 몇 개로 정해지는 난수. 같은 값을 넣으면 언제나 같은 순서가 나온다 */
export function seeded(...key) {
  let a = 0x9e3779b9; for (const k of key) { a = Math.imul(a ^ (k >>> 0), 0x85ebca6b); a = Math.imul(a ^ a >>> 13, 0xc2b2ae35); a ^= a >>> 16; }
  return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const shuffle = (list, rng) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** 이 경기에 놓을 미니게임 종류. 겹치지 않게 n개를 고르고, 둘 이상이 나눠 맡는 모드에는 함께 푸는 암호를 꼭 넣는다 */
export function drawMissions(mapId, seed, { n = 6, code = true } = {}) {
  const rng = seeded(seed, 1), types = POOL[mapId].map(p => p.type);
  const picks = code ? ['code', ...shuffle(types.filter(t => t !== 'code'), rng).slice(0, n - 1)] : shuffle(types, rng).slice(0, n);
  return shuffle(picks, rng);
}
/** 자리에 종류를 얹은 장애물 목록. 계획이 없는 예전 경기는 맵에 적힌 원래 배치를 쓴다 */
export function blockersOf(track, missions) {
  if (!missions) return track.blockers;
  const pool = POOL[track.id]; // 지금은 없어진 종류가 적힌 예전 계획은 다른 것으로 채운다
  return track.blockers.map((b, i) => ({ ...b, ...(pool.find(p => p.type === missions[i]) ?? pool.find(p => !missions.includes(p.type)) ?? pool[0]) }));
}
