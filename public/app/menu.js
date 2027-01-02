// 메인 화면, 방 만들기, 방 찾기, 매칭 대기, 게임 방법, 설정, 계정
import { S, el, mark, avatar, person, MAPS, MODE, ROLES, mapName, level, toast, settings, saveSettings, txt } from './ui.js';
import { api, send, reconnect } from './net.js';
import { setVolume, initAudio } from '../audio.js';
import { bgm } from '../bgm.js';
import { raceHome } from './home.js';

export const nav = { go: () => {} };
const go = s => () => nav.go(s);
export const head = (title, ...right) => el('header', { className: 'top' }, el('button', { className: 'back', onclick: go('home'), 'aria-label': '메인 화면으로' }, mark()), el('h1', { textContent: title }), el('div', { className: 'right' }, right));
export const chip = () => S.user && el('button', { className: 'me', onclick: go('account') }, avatar(S.user.avatar), el('span', {}, el('b', { textContent: S.user.nickname }), el('small', { textContent: S.user.guest ? '게스트, 계정 만들기' : '내 정보' })));
const radios = (name, opts, value, onchange) => el('div', { className: 'seg', role: 'radiogroup', 'aria-label': name }, opts.map(([v, label]) => el('label', {}, el('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onchange(v) }), el('span', { textContent: label }))));
const PREF = [['', '상관없음'], ...Object.entries(ROLES).map(([k, r]) => [k, r.name])];
let pref = localStorage.getItem('pref') ?? '';
const setPref = v => { pref = v; localStorage.setItem('pref', v); };
export const LIMIT = [[180, '3분'], [300, '5분'], [420, '7분'], [600, '10분']];

export const screens = {
  home() {
    return raceHome();
  },
  quick() {
    const start = mode => () => send({ t: 'queue', mode, pref: pref || null });
    return el('main', { className: 'page' }, head('빠른 시작', chip()),
      el('section', {}, el('h2', { textContent: '선호 역할' }), radios('pref', PREF, pref, setPref)),
      el('div', { className: 'choices' },
        el('button', { className: 'choice', id: 'q-coop', onclick: start('coop') }, el('strong', { textContent: '3인 협동' }), el('span', { textContent: '3 PLAYERS / TIME ATTACK' })),
        el('button', { className: 'choice', id: 'q-versus', onclick: start('versus') }, el('strong', { textContent: '3대3 대전' }), el('span', { textContent: '6 PLAYERS / RANKED' }))));
  },
  create(selectedMap = 'kaist') {
    const o = { mode: 'coop', visibility: 'private', mapId: selectedMap, timeLimit: 300 }, limit = el('section', { hidden: true }, el('h2', { textContent: '제한 시간' }), radios('limit', LIMIT, 300, v => { o.timeLimit = v; }));
    return el('main', { className: 'page' }, head('방 만들기', chip()),
      el('section', {}, el('h2', { textContent: '모드' }), radios('mode', [['coop', '3인 협동'], ['versus', '3대3 대전']], 'coop', v => { o.mode = v; limit.hidden = v !== 'versus'; })),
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
    const load = async () => { try { const { rooms } = await api('/api/rooms'); if (!box.isConnected) return; box.replaceChildren(...(rooms.length ? rooms.map(r => el('button', { className: 'roomrow', onclick: () => send({ t: 'join', code: r.code }) }, el('b', { className: 'num', textContent: r.code }), el('span', { textContent: `${MODE[r.mode]}, ${mapName(r.mapId)}` }), el('span', { textContent: `방장 ${r.host}` }), el('span', { className: 'num', textContent: `${r.players}/${r.size}` }))) : [el('p', { className: 'empty', textContent: '공개 방 없음' })])); } catch (e) { box.replaceChildren(el('p', { textContent: e.message })); } };
    load(); const t = setInterval(() => (box.isConnected ? load() : clearInterval(t)), 3000);
    return el('main', { className: 'page' }, head('공개 방', chip()), box, el('div', { className: 'row' }, el('button', { textContent: '방 만들기', onclick: go('create') })));
  },
  queue() {
    const q = S.queue, skew = Date.now() - q.now, clock = el('b', { className: 'num' });
    const tick = () => { const s = Math.max(0, Math.round((Date.now() - skew - q.since) / 1000)); txt(clock, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); }; tick(); const t = setInterval(() => (clock.isConnected ? tick() : clearInterval(t)), 500);
    return el('main', { className: 'page center' }, el('h1', { textContent: q.mode === 'versus' ? '대전 매칭 중' : '협동 매칭 중' }),
      el('div', { className: 'seats', role: 'img', 'aria-label': `${q.need}명 중 ${q.waiting}명` }, Array.from({ length: q.need }, (_, i) => { const m = mark(); if (i >= q.waiting) m.classList.add('off'); return m; })),
      el('p', { className: 'bignum' }, el('span', { className: 'num', textContent: `${Math.min(q.waiting, q.need)}/${q.need}` }), '명'),
      el('p', {}, '대기 시간 ', clock, q.averageWait !== null ? ` · 평균 ${q.averageWait}초` : ''), q.party > 1 && el('p', { textContent: '3인 파티' }),
      el('div', { className: 'row' }, el('button', { id: 'unqueue', textContent: '그만 찾기', onclick: () => send({ t: 'unqueue' }) })));
  },
  howto() {
    return el('main', { className: 'page' }, head('게임 방법', chip()),
      el('div', { className: 'rolecards' }, Object.entries(ROLES).map(([k, r]) => el('article', { className: `rolecard ${k}` }, el('h2', { textContent: r.full }), el('p', { textContent: r.desc }), el('p', { className: 'keys', textContent: r.keys })))),
      el('section', { className: 'prose' }, el('h2', { textContent: '미션' }), el('p', { textContent: '기어: 미션 조작 · 핸들: 암호 앞 2자리 · 페달: 암호 뒤 2자리' }),
        el('h2', { textContent: '변속' }), el('p', { textContent: '악셀 해제 → 변속 · 숫자 키: 팀원 호출' }),
        el('h2', { textContent: '체크포인트' }), el('p', { textContent: '순서대로 통과 · 복귀 시 3초 정지' }),
        el('h2', { textContent: '3대3' }), el('p', { textContent: '선착순 승리 · 상대 완주 유예 30초 · 시간 초과 시 체크포인트 → 진행 거리 순' }),
        el('h2', { textContent: '공식 기록' }), el('p', { textContent: '3인 · 1인 1역할 · 연습 및 중단 경기 제외' }),
        el('p', { className: 'note', textContent: `KAIST 맵 ${MAPS[0].attribution}` })));
  },
  settings() {
    const bgmLevel = el('output', { className: 'num', textContent: `${Math.round(settings.bgmVolume * 100)}%` });
    return el('main', { className: 'page' }, head('설정', chip()),
      el('section', {}, el('h2', { textContent: '소리 크기' }), el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: settings.volume, 'aria-label': '소리 크기', oninput: e => { settings.volume = +e.target.value; initAudio(); setVolume(settings.volume); saveSettings(); } })),
      el('section', {}, el('h2', { textContent: '배경음악' }),
        el('div', { className: 'row' }, el('input', { id: 'bgmVolume', type: 'range', min: 0, max: 1, step: 0.05, value: settings.bgmVolume, 'aria-label': '배경음악 음량', oninput: e => { settings.bgmVolume = +e.target.value; bgm.setVolume(settings.bgmVolume); bgmLevel.textContent = `${Math.round(settings.bgmVolume * 100)}%`; saveSettings(); } }), bgmLevel),
        el('label', {}, el('input', { type: 'checkbox', checked: settings.bgmMuted, 'aria-label': '배경음악 음소거', onchange: e => { settings.bgmMuted = e.target.checked; bgm.setMuted(settings.bgmMuted); saveSettings(); } }), ' 음소거')),
      el('section', {}, el('h2', { textContent: '그래픽' }), radios('quality', [['high', '높음'], ['low', '낮음']], settings.quality, v => { settings.quality = v; saveSettings(); })),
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
