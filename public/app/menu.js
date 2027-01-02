// 메인 화면, 방 만들기, 방 찾기, 매칭 대기, 게임 방법, 설정, 계정
import { logo, S, el, avatar, person, MAPS, GAME_MODES, modeOf, modeName, modePicker, pick, roleInfo, ROLES, mapName, level, toast, settings, saveSettings, txt } from './ui.js';
import { api, send, reconnect } from './net.js';
import { setVolume, initAudio } from '../audio.js';
import { bgm } from '../bgm.js';
import { mixer } from './mixer.js';
import { raceHome } from './home.js';
import { icon } from './icons.js';

export const nav = { go: () => {} };
const go = s => () => nav.go(s);
/** 화면 제목: 빗금 두 개, 영문 제목, 한글 이름, 주황 선 */
export const head = (title, ko, ...right) => el('header', { className: 'top' }, el('h1', {}, el('span', { textContent: title }), el('small', { textContent: ko })), el('i', { className: 'rule', 'aria-hidden': 'true' }), el('div', { className: 'right' }, right));
const radios = (name, opts, value, onchange) => el('div', { className: 'seg', role: 'radiogroup', 'aria-label': name }, opts.map(([v, label]) => el('label', {}, el('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onchange(v) }), el('span', { textContent: label }))));
const prefs = () => [['', '상관없음'], ...modeOf(pick.mode).roles.map(k => [k, ROLES[k].name])];
let pref = localStorage.getItem('pref') ?? '';
const setPref = v => { pref = v; localStorage.setItem('pref', v); };
/** 게임 방법 화면에 그리는 키 */
const CAPS = { nav: [['E', '부스터'], ['Q', '아이템'], ['C', '시점'], ['R', '복귀']], navduo: [['F', '지름길 열기'], ['Q', '아이템'], ['C', '시점'], ['R', '복귀']], steer: [['A', '왼쪽'], ['D', '오른쪽'], ['스페이스', '드리프트']], pedal: [['W', '가속'], ['S', '브레이크, 후진']], drive: [['A D', '조향'], ['W S', '가속, 브레이크'], ['스페이스', '드리프트'], ['Shift', '부스터']], solo: [['A D', '조향'], ['W S', '가속, 브레이크'], ['스페이스', '드리프트'], ['Shift', '부스터'], ['Q', '아이템'], ['R', '복귀'], ['C', '시점']] };
export const LIMIT = [[180, '3분'], [300, '5분'], [420, '7분'], [600, '10분']];

export const screens = {
  home() {
    return raceHome();
  },
  /** 처음 들어온 사람: 이름과 헬멧을 정하고 시작한다 */
  welcome() {
    let helmet = S.user.avatar; const err = el('p', { className: 'err', role: 'alert' }), name = el('input', { id: 'nick', name: 'nickname', maxLength: 12, minLength: 1, required: true, autocomplete: 'off', placeholder: '닉네임', 'aria-label': '닉네임' });
    const done = async e => { e.preventDefault(); err.textContent = ''; try { S.user = (await api('/api/profile', { nickname: name.value.trim(), avatar: helmet })).user; localStorage.setItem('named', '1'); const code = S.pendingJoin; S.pendingJoin = null; nav.go('home'); if (code) send({ t: 'join', code: code.slice(0, 4) }); } catch (x) { err.textContent = x.message; } };
    setTimeout(() => name.isConnected && name.focus(), 50);
    return el('main', { className: 'welcome' }, el('div', { className: 'scenery photo-kaist on' }), el('form', { onsubmit: done }, el('p', { className: 'wordmark' }, logo("Who's Driving?")), el('h1', { textContent: '뭐라고 부를까요?' }), el('p', { textContent: '팀원과 순위표에 보이는 이름이에요. 나중에 바꿀 수 있어요.' }), name,
      el('div', { className: 'avatars', role: 'radiogroup', 'aria-label': '헬멧' }, Array.from({ length: 8 }, (_, i) => el('label', {}, el('input', { type: 'radio', name: 'av', checked: i === helmet, onchange: () => { helmet = i; } }), avatar(i, `헬멧 ${i + 1}`)))), err,
      el('button', { className: 'go', id: 'nickGo' }, '시작하기'), el('button', { type: 'button', className: 'textlink', onclick: () => { localStorage.setItem('named', '1'); nav.go('account'); } }, '계정이 있어요')));
  },
  quick() {
    if (pick.mode === 'SOLO') pick.mode = 'TRIO'; const G = pick.mode, n = modeOf(G).size; if (pref && !modeOf(G).roles.includes(pref)) setPref('');
    const start = mode => () => send({ t: 'queue', mode, gameMode: G, pref: pref || null });
    return el('main', { className: 'page' }, head('Quick start', '빠른 시작'), modePicker(G, v => { pick.mode = v; nav.go('quick'); }),
      el('section', {}, el('h2', { textContent: '선호 역할' }), radios('pref', prefs(), pref, setPref)),
      el('div', { className: 'choices' },
        el('button', { className: 'choice', id: 'q-coop', onclick: start('coop') }, el('strong', { textContent: modeName(G, 'coop') }), el('span', { textContent: `${n} PLAYERS / TIME ATTACK` })),
        el('button', { className: 'choice', id: 'q-versus', onclick: start('versus') }, el('strong', { textContent: modeName(G, 'versus') }), el('span', { textContent: `${n * 2} PLAYERS / RANKED` }))));
  },
  create(selectedMap = 'kaist') {
    if (pick.mode === 'SOLO') pick.mode = 'TRIO'; const G = pick.mode, o = { mode: 'coop', gameMode: G, visibility: 'private', mapId: selectedMap, timeLimit: 300 }, limit = el('section', { hidden: true }, el('h2', { textContent: '제한 시간' }), radios('limit', LIMIT, 300, v => { o.timeLimit = v; }));
    return el('main', { className: 'page' }, head('Create room', '방 만들기'), modePicker(G, v => { pick.mode = v; nav.go('create', o.mapId); }),
      el('section', {}, el('h2', { textContent: '경기' }), radios('mode', [['coop', modeName(G, 'coop')], ['versus', modeName(G, 'versus')]], 'coop', v => { o.mode = v; limit.hidden = v !== 'versus'; })),
      el('section', {}, el('h2', { textContent: '맵' }), mapCards(o.mapId, id => { o.mapId = id; }, true)), limit,
      el('section', {}, el('h2', { textContent: '공개' }), radios('vis', [['private', '코드나 링크로만'], ['public', '공개 방 목록에 표시']], 'private', v => { o.visibility = v; })),
      el('div', { className: 'row' }, el('button', { className: 'primary', id: 'createGo', textContent: '방 만들기', onclick: () => send({ t: 'create', ...o }) })));
  },
  practice(mapId = 'kaist') {
    return el('main', { className: 'page' }, head('Practice', '연습'), el('p', { className: 'lead', textContent: '1인 · 전체 조작 · 비공식 기록' }),
      mapCards(mapId, id => { mapId = id; }, false), el('div', { className: 'row' }, el('button', { className: 'primary', id: 'practiceGo', textContent: '연습 방 열기', onclick: () => send({ t: 'create', mode: 'practice', mapId }) })));
  },
  browse() {
    const box = el('div', { className: 'list' }, el('p', { textContent: '불러오는 중이에요.' }));
    const load = async () => { try { const { rooms } = await api('/api/rooms'); if (!box.isConnected) return; box.replaceChildren(...(rooms.length ? rooms.map(r => el('button', { className: 'roomrow', onclick: () => send({ t: 'join', code: r.code }) }, el('b', { className: 'num', textContent: r.code }), el('span', { textContent: `${r.gameMode} · ${modeName(r.gameMode, r.mode)}, ${mapName(r.mapId)}` }), el('span', { textContent: `방장 ${r.host}` }), el('span', { className: 'num', textContent: `${r.players}/${r.size}` }))) : [el('p', { className: 'empty', textContent: '공개 방 없음' })])); } catch (e) { box.replaceChildren(el('p', { textContent: e.message })); } };
    load(); const t = setInterval(() => (box.isConnected ? load() : clearInterval(t)), 3000);
    return el('main', { className: 'page' }, head('Open rooms', '공개 방'), box, el('div', { className: 'row' }, el('button', { textContent: '방 만들기', onclick: go('create') })));
  },
  queue() {
    const q = S.queue, skew = Date.now() - q.now, clock = el('b', { className: 'num' });
    const tick = () => { const s = Math.max(0, Math.round((Date.now() - skew - q.since) / 1000)); txt(clock, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); }; tick(); const t = setInterval(() => (clock.isConnected ? tick() : clearInterval(t)), 500);
    const n = Math.min(q.waiting, q.need);
    return el('main', { className: 'matching' }, el('div', { className: 'garage photo-kaist', 'aria-hidden': 'true' }),
      el('section', {}, head('Finding your crew', `${modeName(q.gameMode, q.mode)} 매칭 중`),
        el('div', { className: 'finding' },
          el('ul', { className: `racers n${q.need}`, 'aria-label': `${q.need}명 중 ${n}명` }, Array.from({ length: q.need }, (_, i) => el('li', { className: i < n ? 'on' : '' }, el('div', {}, avatar(i === 0 ? S.user.avatar : (S.user.avatar + i) % 8), i >= n && el('i', { className: 'spin' })), el('span', { textContent: i === 0 ? S.user.nickname : i < n ? '참가' : '찾는 중' })))),
          el('div', { className: 'count' }, el('p', { className: 'bignum num' }, el('b', { textContent: n }), ` / ${q.need}`), el('p', { className: 'wait' }, icon('clock'), clock), q.averageWait !== null && el('p', { className: 'note', textContent: `평균 ${q.averageWait}초` }), q.party > 1 && el('p', { className: 'note', textContent: `${q.party}인 파티` }),
            el('button', { id: 'unqueue', className: 'slant', onclick: () => send({ t: 'unqueue' }) }, '그만 찾기')))));
  },
  howto(G = pick.mode) {
    const roles = modeOf(G).roles, keys = list => el('div', { className: 'caps' }, list.map(([k, t]) => el('span', {}, k.split(' ').map(x => el('kbd', { textContent: x })), el('small', { textContent: t }))));
    return el('main', { className: 'page howto' }, head('How to play', '게임 방법', modePicker(G, v => nav.go('howto', v), 'howmode', true)),
      el('div', { className: `rolecards n${roles.length}` }, roles.map(k => [k, roleInfo(G, k)]).map(([k, r]) => el('article', { className: `rolecard ${k}` }, el('div', { className: `rolepic role-${k}` }), el('div', {}, el('h2', { textContent: r.full }), el('p', { textContent: r.desc }), keys(G === 'DUO' && k === 'nav' ? CAPS.navduo : CAPS[k]))))),
      el('div', { className: 'shared' }, el('strong', {}, el('span', { textContent: '공통 조작' })), G !== 'SOLO' && el('span', {}, '마이크', el('kbd', { textContent: 'V' })), G !== 'SOLO' && el('span', {}, '팀원 호출', ...'1234'.split('').map(x => el('kbd', { textContent: x }))), el('span', {}, '음소거', el('kbd', { textContent: 'M' })), el('span', { textContent: '화면을 끌면 시점이 돌아요' })),
      el('section', { className: 'prose' }, el('h2', { textContent: '미션' }), el('p', { textContent: '맵마다 다른 장애물이 길을 막아요 · 네비게이터가 풀고, 솔로는 직접 풀어요 · 암호는 TRIO에서 핸들과 페달이 두 자리씩, DUO에서 운전자가 네 자리를 알려 줘요' }),
        el('h2', { textContent: '시야' }), el('p', { textContent: '앞길은 네비게이터만 봐요 · 미니맵은 TRIO에서는 페달이, DUO에서는 네비게이터가 가지고 있어요 · 핸들과 운전자는 운전석, 페달은 뒷바퀴를 봐요 · 화면을 마우스로 끌면 시점이 돌고 휠로 가까워져요' }),
        el('h2', { textContent: '지름길' }), el('p', { textContent: '지도에는 나오지 않아요. 갈림길을 눈으로 찾아야 해요 · DUO에서는 차단기가 내려와 있어서 네비게이터가 가까이 왔을 때 F로 열어야 해요' }),
        el('h2', { textContent: '음성 채팅' }), el('p', { textContent: '대기실과 경기에서 마이크를 켜면 같은 팀끼리만 들려요 · 경기 중에는 V 키' }),
        el('h2', { textContent: '드리프트와 부스터' }), el('p', { textContent: '핸들이 드리프트(스페이스)로 게이지를 채우면 부스터가 생겨요. 최대 2개까지 모으고, TRIO는 네비게이터가 E로, DUO는 운전자가 Shift로 써요 · 변속은 자동 · 숫자 키: 팀원 호출' }),
        el('h2', { textContent: '체크포인트' }), el('p', { textContent: '순서대로 통과 · 복귀 시 3초 정지' }),
        el('h2', { textContent: '팀 대전' }), el('p', { textContent: '선착순 승리 · 상대 완주 유예 30초 · 시간 초과 시 체크포인트 → 진행 거리 순' }),
        el('h2', { textContent: '공식 기록' }), el('p', { textContent: '1인 1역할 · SOLO, DUO, TRIO 따로 집계 · 연습 및 중단 경기 제외' }),
        el('p', { className: 'note' }, `KAIST 맵 ${MAPS[0].attribution} · 사진, 차량, 동물 모델의 출처: `, el('a', { href: 'credits.html', target: '_blank', rel: 'noopener', textContent: '제작 정보' }))));
  },
  settings() {
    return el('main', { className: 'page' }, head('Settings', '설정'),
    const bgmLevel = el('output', { className: 'num', textContent: `${Math.round(settings.bgmVolume * 100)}%` });
    return el('main', { className: 'page' }, head('설정', chip()),
      el('section', {}, el('h2', { textContent: '소리 크기' }), el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: settings.volume, 'aria-label': '소리 크기', oninput: e => { settings.volume = +e.target.value; initAudio(); setVolume(settings.volume); saveSettings(); } })),
      el('section', {}, el('h2', { textContent: '배경음악' }),
        el('div', { className: 'row' }, el('input', { id: 'bgmVolume', type: 'range', min: 0, max: 1, step: 0.05, value: settings.bgmVolume, 'aria-label': '배경음악 음량', oninput: e => { settings.bgmVolume = +e.target.value; bgm.setVolume(settings.bgmVolume); bgmLevel.textContent = `${Math.round(settings.bgmVolume * 100)}%`; saveSettings(); } }), bgmLevel),
        el('label', {}, el('input', { type: 'checkbox', checked: settings.bgmMuted, 'aria-label': '배경음악 음소거', onchange: e => { settings.bgmMuted = e.target.checked; bgm.setMuted(settings.bgmMuted); saveSettings(); } }), ' 음소거')),
      el('section', {}, el('h2', { textContent: '그래픽' }), radios('quality', [['high', '높음'], ['low', '낮음']], settings.quality, v => { settings.quality = v; saveSettings(); })),
      el('section', {}, el('h2', { textContent: '소리' }), mixer(), el('p', { className: 'note', textContent: '경기 중에도 위쪽 소리 단추로 바꿀 수 있어요.' })),
      el('section', {}, el('h2', { textContent: '그래픽' }), radios('quality', [['high', '높음'], ['medium', '중간'], ['low', '낮음']], settings.quality, v => { settings.quality = v; saveSettings(); })),
      el('section', {}, el('h2', { textContent: '주행 연출' }), radios('camera', [['on', '켜기'], ['off', '끄기']], settings.motion ? 'on' : 'off', v => { settings.motion = v === 'on'; saveSettings(); }), el('p', { className: 'note', textContent: '출발 전 연출, 시야각 변화, 충돌 때 화면 흔들림이에요. 어지러우면 꺼 주세요.' })),
      el('section', {}, el('h2', { textContent: '시네마틱 배경 모션' }), radios('menu3d', [['on', '켜기'], ['off', '끄기']], settings.menu3d ? 'on' : 'off', v => { settings.menu3d = v === 'on'; saveSettings(); })));
  },
  account() {
    const u = S.user, run = fn => async e => { e.preventDefault(); const f = new FormData(e.target), err = e.target.querySelector('.err'); err.textContent = ''; try { await fn(Object.fromEntries(f)); } catch (x) { err.textContent = x.message; } };
    const field = (label, p) => el('label', { className: 'field' }, el('span', { textContent: label }), el('input', p)), err = () => el('p', { className: 'err', role: 'alert' });
    let pick = u.avatar;
    const busy = S.room || S.queue;
    return el('main', { className: 'page' }, head('Driver', '내 정보'),
      el('form', { className: 'panel', onsubmit: run(async f => { S.user = (await api('/api/profile', { nickname: f.nickname, avatar: pick })).user; toast('저장했어요.'); nav.go('account'); }) }, el('h2', { textContent: '프로필' }),
        el('div', { className: 'avatars', role: 'radiogroup', 'aria-label': '헬멧' }, Array.from({ length: 8 }, (_, i) => el('label', {}, el('input', { type: 'radio', name: 'av', checked: i === pick, onchange: () => { pick = i; } }), avatar(i, `헬멧 ${i + 1}`)))),
        field('닉네임', { name: 'nickname', value: u.nickname, maxLength: 12, required: true, autocomplete: 'off' }), err(), el('button', { className: 'primary', textContent: '저장' })),
      u.guest ? el('div', { className: 'two' },
        el('form', { className: 'panel', id: 'register', onsubmit: run(async f => { S.user = (await api('/api/register', f)).user; toast('가입 완료'); nav.go('account'); }) }, el('h2', { textContent: '계정 만들기' }), el('p', { textContent: '게스트 기록 유지' }),
          field('닉네임', { name: 'nickname', value: u.nickname, maxLength: 12, required: true, autocomplete: 'off' }), field('아이디', { name: 'login', required: true, autocomplete: 'username', placeholder: '영문, 숫자 4~20자' }), field('비밀번호', { name: 'password', type: 'password', required: true, minLength: 8, autocomplete: 'new-password', placeholder: '8자 이상' }), err(), el('button', { className: 'primary', textContent: '계정 만들기' })),
        el('form', { className: 'panel', id: 'login', onsubmit: run(async f => { if (busy) throw new Error('방이나 대기열에서 나온 뒤 로그인해 주세요.'); S.user = (await api('/api/login', f)).user; await reconnect(); toast('로그인 완료'); nav.go('home'); }) }, el('h2', { textContent: '로그인' }), el('p', { textContent: '다른 계정으로 로그인 시 게스트 기록 병합 불가' }),
          field('아이디', { name: 'login', required: true, autocomplete: 'username' }), field('비밀번호', { name: 'password', type: 'password', required: true, autocomplete: 'current-password' }), err(), el('button', { textContent: '로그인' })))
        : el('div', { className: 'row' }, el('span', { textContent: `아이디 ${u.login}` }), el('button', { id: 'logout', textContent: '로그아웃', onclick: async () => { send({ t: 'leave' }); await api('/api/logout', {}); await reconnect(); nav.go('home'); } })));
  },
};
/** 맵 선택 카드 */
export function mapCards(value, onpick, random) {
  const box = el('div', { className: 'maps', role: 'radiogroup', 'aria-label': '맵' });
  const card = m => el('label', { className: 'map' }, el('input', { type: 'radio', name: 'map', value: m.mapId, checked: m.mapId === value, onchange: () => onpick(m.mapId) }), el('div', { className: `map-photo photo-${m.mapId}`, role: 'img', 'aria-label': m.name }), el('div', {}, el('strong', { textContent: m.name }), el('p', { className: 'mapmeta' }, level(m.level), ` ${m.difficulty}, ${m.estimate}`), el('p', { textContent: m.features.join(', ') })));
  box.append(...MAPS.map(card)); if (random) box.append(el('label', { className: 'map rnd' }, el('input', { type: 'radio', name: 'map', value: 'random', checked: value === 'random', onchange: () => onpick('random') }), el('div', {}, el('strong', { textContent: '무작위' }))));
  return box;
}
