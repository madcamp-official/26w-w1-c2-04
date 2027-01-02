// 게임 모드(한 팀이 몇 명이고 어떤 역할로 나뉘는가)와 경기 유형. 서버와 화면이 같은 표를 쓴다.
// 차 한 대를 움직이는 입력은 모드와 상관없이 같고, 누가 그 입력을 보낼 수 있는지만 다르다.
export const GAME_MODES = {
  SOLO: {
    size: 1, roles: ['solo'], types: ['coop'], // 혼자서 모든 조작을 맡는 기록 도전
    can: { solo: ['steer', 'drift', 'pedal', 'boost', 'act', 'reset', 'item'] },
  },
  TRIO: {
    size: 3, roles: ['nav', 'steer', 'pedal'],
    can: { nav: ['boost', 'act', 'reset', 'item'], steer: ['steer', 'drift'], pedal: ['pedal'] },
  },
  DUO: {
    size: 2, roles: ['nav', 'drive'], gates: true, // 지름길은 네비게이터가 열어야 지나갈 수 있다
    can: { nav: ['act', 'reset', 'open', 'item'], drive: ['steer', 'drift', 'pedal', 'boost'] },
  },
};
export const MATCH_TYPES = { coop: { type: 'COOP', teams: 1 }, versus: { type: 'VERSUS', teams: 2 }, practice: { type: 'PRACTICE', teams: 1 } };
export const ALL_ROLES = ['nav', 'steer', 'pedal', 'drive', 'solo'];

export const modeOf = gameMode => GAME_MODES[gameMode] ?? GAME_MODES.TRIO;
export const sizeOf = (gameMode, mode) => modeOf(gameMode).size * MATCH_TYPES[mode].teams;
/** 이 모드에 그 경기 유형이 있는가 */
export const playable = (gameMode, mode) => Object.hasOwn(GAME_MODES, gameMode) && Object.hasOwn(MATCH_TYPES, mode) && (modeOf(gameMode).types?.includes(mode) ?? true);
/** 이 역할들을 맡은 사람이 그 입력을 보낼 수 있는가 */
export const allows = (gameMode, roles, action) => roles.some(r => modeOf(gameMode).can[r]?.includes(action));
/** 자동 매칭 대기열. 모드와 유형마다 따로 둔다 */
export const QUEUES = {
  coop: { gameMode: 'TRIO', mode: 'coop' }, versus: { gameMode: 'TRIO', mode: 'versus' },
  'duo-coop': { gameMode: 'DUO', mode: 'coop' }, 'duo-versus': { gameMode: 'DUO', mode: 'versus' },
};
export const queueOf = (gameMode, mode) => (gameMode === 'DUO' ? `duo-${mode}` : mode);
