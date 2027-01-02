// 메인 화면, 방 만들기, 방 찾기, 매칭 대기, 게임 방법, 설정, 계정
import { S, el, mark, avatar, person, MAPS, GAME_MODES, modeOf, modeName, modePicker, pick, roleInfo, ROLES, mapName, level, toast, settings, saveSettings, txt } from './ui.js';
import { api, send, reconnect } from './net.js';
import { setVolume, initAudio } from '../audio.js';
import { bgm } from '../bgm.js';
import { mixer } from './mixer.js';
import { raceHome } from './home.js';

export const nav = { go: () => {} };
const go = s => () => nav.go(s);
export const head = (title, ...right) => el('header', { className: 'top' }, el('button', { className: 'back', onclick: go('home'), 'aria-label': '메인 화면으로' }, mark()), el('h1', { textContent: title }), el('div', { className: 'right' }, right));
export const chip = () => S.user && el('button', { className: 'me', onclick: go('account') }, avatar(S.user.avatar), el('span', {}, el('b', { textContent: S.user.nickname }), el('small', { textContent: S.user.guest ? '게스트, 계정 만들기' : '내 정보' })));
const radios = (name, opts, value, onchange) => el('div', { className: 'seg', role: 'radiogroup', 'aria-label': name }, opts.map(([v, label]) => el('label', {}, el('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onchange(v) }), el('span', { textContent: label }))));
const prefs = () => [['', '상관없음'], ...modeOf(pick.mode).roles.map(k => [k, ROLES[k].name])];
let pref = localStorage.getItem('pref') ?? '';
const setPref = v => { pref = v; localStorage.setItem('pref', v); };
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
    return el('main', { className: 'welcome' }, el('div', { className: 'scenery photo-kaist on' }), el('form', { onsubmit: done }, el('p', { className: 'wordmark' }, "Who's Driving", el('i', { textContent: '?' })), el('h1', { textContent: '뭐라고 부를까요?' }), el('p', { textContent: '팀원과 순위표에 보이는 이름이에요. 나중에 바꿀 수 있어요.' }), name,
      el('div', { className: 'avatars', role: 'radiogroup', 'aria-label': '헬멧' }, Array.from({ length: 8 }, (_, i) => el('label', {}, el('input', { type: 'radio', name: 'av', checked: i === helmet, onchange: () => { helmet = i; } }), avatar(i, `헬멧 ${i + 1}`)))), err,
      el('button', { className: 'go', id: 'nickGo' }, '시작하기'), el('button', { type: 'button', className: 'textlink', onclick: () => { localStorage.setItem('named', '1'); nav.go('account'); } }, '계정이 있어요')));
  },
  quick() {
    if (pick.mode === 'SOLO') pick.mode = 'TRIO'; const G = pick.mode, n = modeOf(G).size; if (pref && !modeOf(G).roles.includes(pref)) setPref('');
    const start = mode => () => send({ t: 'queue', mode, gameMode: G, pref: pref || null });
    return el('main', { className: 'page' }, head('빠른 시작', chip()), modePicker(G, v => { pick.mode = v; nav.go('quick'); }),
      el('section', {}, el('h2', { textContent: '선호 역할' }), radios('pref', prefs(), pref, setPref)),
      el('div', { className: 'choices' },
        el('button', { className: 'choice', id: 'q-coop', onclick: start('coop') }, el('strong', { textContent: modeName(G, 'coop') }), el('span', { textContent: `${n} PLAYERS / TIME ATTACK` })),
        el('button', { className: 'choice', id: 'q-versus', onclick: start('versus') }, el('strong', { textContent: modeName(G, 'versus') }), el('span', { textContent: `${n * 2} PLAYERS / RANKED` }))));
  },
  create(selectedMap = 'kaist') {
    if (pick.mode === 'SOLO') pick.mode = 'TRIO'; const G = pick.mode, o = { mode: 'coop', gameMode: G, visibility: 'private', mapId: selectedMap, timeLimit: 300 }, limit = el('section', { hidden: true }, el('h2', { textContent: '제한 시간' }), radios('limit', LIMIT, 300, v => { o.timeLimit = v; }));
    return el('main', { className: 'page' }, head('방 만들기', chip()), modePicker(G, v => { pick.mode = v; nav.go('create', o.mapId); }),
      el('section', {}, el('h2', { textContent: '경기' }), radios('mode', [['coop', modeName(G, 'coop')], ['versus', modeName(G, 'versus')]], 'coop', v => { o.mode = v; limit.hidden = v !== 'versus'; })),
      el('section', {}, el('h2', { textContent: '맵' }), mapCards(o.mapId, id => { o.mapId = id; }, true)), limit,
      el('section', {}, el('h2', { textContent: '공개' }), radios('vis', [['private', '코드나 링크로만'], ['public', '공개 방 목록에 표시']], 'private', v => { o.visibility = v; })),
      el('div', { className: 'row' }, el('button', { className: 'primary', id: 'createGo', textContent: '방 만들기', onclick: () => send({ t: 'create', ...o }) })));
  },
  practice(mapId = 'kaist') {
    return el('main', { className: 'page' }, head('연습', chip()), el('p', { className: 'lead', textContent: '1인 · 전체 조작 · 비공식 기록' }),
      mapCards(mapId, id => { mapId = id; }, false), el('div', { className: 'row' }, el('button', { className: 'primary', id: 'practiceGo', textContent: '연습 방 열기', onclick: () => send({ t: 'create', mode: 'practice', mapId }) })));
  },
  browse() {
    const box = el('div', { className: 'list' }, el('p', { textContent: '불러오는 중이에요.' }));
    const load = async () => { try { const { rooms } = await api('/api/rooms'); if (!box.isConnected) return; box.replaceChildren(...(rooms.length ? rooms.map(r => el('button', { className: 'roomrow', onclick: () => send({ t: 'join', code: r.code }) }, el('b', { className: 'num', textContent: r.code }), el('span', { textContent: `${r.gameMode} · ${modeName(r.gameMode, r.mode)}, ${mapName(r.mapId)}` }), el('span', { textContent: `방장 ${r.host}` }), el('span', { className: 'num', textContent: `${r.players}/${r.size}` }))) : [el('p', { className: 'empty', textContent: '공개 방 없음' })])); } catch (e) { box.replaceChildren(el('p', { textContent: e.message })); } };
    load(); const t = setInterval(() => (box.isConnected ? load() : clearInterval(t)), 3000);
    return el('main', { className: 'page' }, head('공개 방', chip()), box, el('div', { className: 'row' }, el('button', { textContent: '방 만들기', onclick: go('create') })));
  },
  queue() {
    const q = S.queue, skew = Date.now() - q.now, clock = el('b', { className: 'num' });
    const tick = () => { const s = Math.max(0, Math.round((Date.now() - skew - q.since) / 1000)); txt(clock, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); }; tick(); const t = setInterval(() => (clock.isConnected ? tick() : clearInterval(t)), 500);
    return el('main', { className: 'page center' }, el('h1', { textContent: `${modeName(q.gameMode, q.mode)} 매칭 중` }),
      el('div', { className: 'seats', role: 'img', 'aria-label': `${q.need}명 중 ${q.waiting}명` }, Array.from({ length: q.need }, (_, i) => { const m = mark(); if (i >= q.waiting) m.classList.add('off'); return m; })),
      el('p', { className: 'bignum' }, el('span', { className: 'num', textContent: `${Math.min(q.waiting, q.need)}/${q.need}` }), '명'),
      el('p', {}, '대기 시간 ', clock, q.averageWait !== null ? ` · 평균 ${q.averageWait}초` : ''), q.party > 1 && el('p', { textContent: `${q.party}인 파티` }),
      el('div', { className: 'row' }, el('button', { id: 'unqueue', textContent: '그만 찾기', onclick: () => send({ t: 'unqueue' }) })));
  },
  howto() {
    return el('main', { className: 'page' }, head('게임 방법', chip()),
      Object.entries(GAME_MODES).reverse().map(([g, G]) => el('section', {}, el('h2', { textContent: g === 'SOLO' ? 'SOLO · 혼자' : `${g} · ${G.size}인 1팀` }), el('div', { className: `rolecards n${G.size}` }, G.roles.map(k => [k, roleInfo(g, k)]).map(([k, r]) => el('article', { className: `rolecard ${k}` }, el('h2', { textContent: r.full }), el('p', { textContent: r.desc }), el('p', { className: 'keys', textContent: r.keys })))))),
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
    return el('main', { className: 'page' }, head('내 정보'),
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
