// 메인 화면, 방 만들기, 방 찾기, 매칭 대기, 게임 방법, 설정, 계정
import { S, el, mark, avatar, person, MAPS, MODE, ROLES, mapName, level, toast, settings, saveSettings, txt } from './ui.js';
import { api, send, reconnect } from './net.js';
import { setVolume, initAudio } from '../audio.js';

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
    const code = el('input', { id: 'code', maxLength: 4, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: 'ABCD', 'aria-label': '방 코드 네 글자' });
    return el('main', { className: 'home' },
      el('div', { className: 'slab' },
        el('div', { className: 'logo' }, mark(), el('h1', {}, '셋이서', el('br'), '한 대')),
        el('p', { className: 'lead', textContent: '한 명은 길을 보고, 한 명은 핸들을 잡고, 한 명은 페달을 밟아요.' }),
        el('button', { className: 'primary big', id: 'quick', textContent: '빠른 시작', onclick: go('quick') }),
        el('div', { className: 'duo' }, el('button', { id: 'friends', textContent: '친구와 플레이', onclick: () => send({ t: 'create', mode: 'coop', visibility: 'private' }) }), el('button', { id: 'make', textContent: '방 만들기', onclick: go('create') })),
        el('form', { className: 'codeform', onsubmit: e => { e.preventDefault(); if (code.value.trim().length !== 4) return toast('방 코드는 네 글자예요.'); send({ t: 'join', code: code.value }); } }, code, el('button', { textContent: '코드로 참여' })),
        el('nav', { className: 'links' }, [['browse', '공개 방'], ['practice', '연습'], ['history', '대전 기록'], ['ranking', '랭킹'], ['howto', '게임 방법'], ['settings', '설정']].map(([s, t]) => el('button', { id: `go-${s}`, textContent: t, onclick: go(s) })))),
      el('div', { className: 'corner' }, chip()));
  },
  quick() {
    const start = mode => () => send({ t: 'queue', mode, pref: pref || null });
    return el('main', { className: 'page' }, head('빠른 시작', chip()),
      el('section', {}, el('h2', { textContent: '원하는 역할' }), radios('pref', PREF, pref, setPref), el('p', { className: 'note', textContent: '겹치면 서버가 무작위로 나눠요. 방에서 팀원과 바꿀 수도 있어요.' })),
      el('div', { className: 'choices' },
        el('button', { className: 'choice', id: 'q-coop', onclick: start('coop') }, el('strong', { textContent: '3인 협동' }), el('span', { textContent: '세 명이 모이면 한 차를 몰고 기록에 도전해요.' })),
        el('button', { className: 'choice', id: 'q-versus', onclick: start('versus') }, el('strong', { textContent: '3대3 대전' }), el('span', { textContent: '여섯 명이 두 팀으로 나뉘어 같은 맵에서 겨뤄요. 순위 점수가 걸려요.' }))));
  },
  create() {
    const o = { mode: 'coop', visibility: 'private', mapId: 'kaist', timeLimit: 300 }, limit = el('section', { hidden: true }, el('h2', { textContent: '제한 시간' }), radios('limit', LIMIT, 300, v => { o.timeLimit = v; }));
    return el('main', { className: 'page' }, head('방 만들기', chip()),
      el('section', {}, el('h2', { textContent: '모드' }), radios('mode', [['coop', '3인 협동'], ['versus', '3대3 대전']], 'coop', v => { o.mode = v; limit.hidden = v !== 'versus'; })),
      el('section', {}, el('h2', { textContent: '맵' }), mapCards(o.mapId, id => { o.mapId = id; }, true)), limit,
      el('section', {}, el('h2', { textContent: '공개' }), radios('vis', [['private', '코드나 링크로만'], ['public', '공개 방 목록에 표시']], 'private', v => { o.visibility = v; })),
      el('div', { className: 'row' }, el('button', { className: 'primary', id: 'createGo', textContent: '방 만들기', onclick: () => send({ t: 'create', ...o }) })));
  },
  practice() {
    let mapId = 'kaist';
    return el('main', { className: 'page' }, head('연습', chip()), el('p', { className: 'lead', textContent: '혼자서 기어, 핸들, 페달을 모두 맡아요. 방이 열리면 친구를 불러 나눠 맡을 수도 있어요. 기록과 랭킹에는 들어가지 않아요.' }),
      mapCards(mapId, id => { mapId = id; }, false), el('div', { className: 'row' }, el('button', { className: 'primary', id: 'practiceGo', textContent: '연습 방 열기', onclick: () => send({ t: 'create', mode: 'practice', mapId }) })));
  },
  browse() {
    const box = el('div', { className: 'list' }, el('p', { textContent: '불러오는 중이에요.' }));
    const load = async () => { try { const { rooms } = await api('/api/rooms'); if (!box.isConnected) return; box.replaceChildren(...(rooms.length ? rooms.map(r => el('button', { className: 'roomrow', onclick: () => send({ t: 'join', code: r.code }) }, el('b', { className: 'num', textContent: r.code }), el('span', { textContent: `${MODE[r.mode]}, ${mapName(r.mapId)}` }), el('span', { textContent: `방장 ${r.host}` }), el('span', { className: 'num', textContent: `${r.players}/${r.size}` }))) : [el('p', { className: 'empty', textContent: '지금 열린 공개 방이 없어요. 방을 만들 때 공개를 고르면 여기에 나타나요.' })])); } catch (e) { box.replaceChildren(el('p', { textContent: e.message })); } };
    load(); const t = setInterval(() => (box.isConnected ? load() : clearInterval(t)), 3000);
    return el('main', { className: 'page' }, head('공개 방', chip()), box, el('div', { className: 'row' }, el('button', { textContent: '방 만들기', onclick: go('create') })));
  },
  queue() {
    const q = S.queue, skew = Date.now() - q.now, clock = el('b', { className: 'num' });
    const tick = () => { const s = Math.max(0, Math.round((Date.now() - skew - q.since) / 1000)); txt(clock, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); }; tick(); const t = setInterval(() => (clock.isConnected ? tick() : clearInterval(t)), 500);
    return el('main', { className: 'page center' }, el('h1', { textContent: q.mode === 'versus' ? '대전 상대를 찾고 있어요' : '함께 탈 사람을 찾고 있어요' }),
      el('div', { className: 'seats', role: 'img', 'aria-label': `${q.need}명 중 ${q.waiting}명` }, Array.from({ length: q.need }, (_, i) => { const m = mark(); if (i >= q.waiting) m.classList.add('off'); return m; })),
      el('p', { className: 'bignum' }, el('span', { className: 'num', textContent: `${Math.min(q.waiting, q.need)}/${q.need}` }), '명'),
      el('p', {}, '기다린 시간 ', clock, q.averageWait !== null ? `, 최근 평균 ${q.averageWait}초` : ', 예상 시간은 매칭이 몇 번 쌓이면 보여요'), q.party > 1 && el('p', { textContent: '팀 세 명이 함께 찾는 중이에요.' }),
      el('div', { className: 'row' }, el('button', { id: 'unqueue', textContent: '그만 찾기', onclick: () => send({ t: 'unqueue' }) })));
  },
  howto() {
    return el('main', { className: 'page' }, head('게임 방법', chip()), el('p', { className: 'lead', textContent: '세 사람이 보는 화면이 모두 달라요. 옆자리에서, 또는 음성 통화를 켜고 말로 맞춰 결승선까지 가세요.' }),
      el('div', { className: 'rolecards' }, Object.entries(ROLES).map(([k, r]) => el('article', { className: `rolecard ${k}` }, el('h2', { textContent: r.full }), el('p', { textContent: r.desc }), el('p', { className: 'keys', textContent: r.keys })))),
      el('section', { className: 'prose' }, el('h2', { textContent: '장애물 미션' }), el('p', { textContent: '길이 막히면 기어 담당 화면에 미션이 떠요. 다리 암호는 앞 두 자리를 핸들, 뒤 두 자리를 페달 담당만 알고 있으니 불러 줘야 해요.' }),
        el('h2', { textContent: '변속' }), el('p', { textContent: '회전수가 높아지면 페달이 악셀을 떼고, 그 순간 기어가 올려요. 숫자 키를 누르면 짧은 외침을 팀원 화면에 띄울 수 있어요.' }),
        el('h2', { textContent: '체크포인트와 복귀' }), el('p', { textContent: '체크포인트는 순서대로 모두 지나야 완주예요. 떨어지면 마지막 체크포인트에서 다시 서고, 복귀할 때마다 3초 멈춰요.' }),
        el('h2', { textContent: '3대3 승패' }), el('p', { textContent: '먼저 완주한 팀이 이겨요. 한 팀이 들어오면 다른 팀은 30초 안에 들어와야 완주로 남아요. 아무도 못 들어오고 시간이 끝나면 체크포인트 수, 그다음 진행 거리로 정해요.' }),
        el('h2', { textContent: '기록과 점수' }), el('p', { textContent: '맵 기록은 세 명이 한 역할씩 맡아 완주한 경기만 올라가요. 자동 대전만 순위 점수가 오르내리고, 연습과 중단된 경기는 빠져요.' }),
        el('p', { className: 'note', textContent: `KAIST 맵 ${MAPS[0].attribution}. 게임에 맞게 일부 길과 장애물을 바꿨어요.` })));
  },
  settings() {
    return el('main', { className: 'page' }, head('설정', chip()),
      el('section', {}, el('h2', { textContent: '소리 크기' }), el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: settings.volume, 'aria-label': '소리 크기', oninput: e => { settings.volume = +e.target.value; initAudio(); setVolume(settings.volume); saveSettings(); } })),
      el('section', {}, el('h2', { textContent: '그래픽' }), radios('quality', [['high', '기본'], ['low', '가볍게']], settings.quality, v => { settings.quality = v; saveSettings(); }), el('p', { className: 'note', textContent: '기본으로 두어도 느린 컴퓨터에서는 해상도와 그림자를 자동으로 낮춰요. 다음 경기부터 적용돼요.' })),
      el('section', {}, el('h2', { textContent: '메인 화면 배경' }), radios('menu3d', [['on', '달리는 차'], ['off', '정지 그림']], settings.menu3d ? 'on' : 'off', v => { settings.menu3d = v === 'on'; saveSettings(); })));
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
        el('form', { className: 'panel', id: 'register', onsubmit: run(async f => { S.user = (await api('/api/register', f)).user; toast('계정을 만들었어요. 지금까지의 기록도 이어졌어요.'); nav.go('account'); }) }, el('h2', { textContent: '계정 만들기' }), el('p', { textContent: '게스트로 쌓은 기록이 그대로 이어지고 랭킹에 올라가요.' }),
          field('닉네임', { name: 'nickname', value: u.nickname, maxLength: 12, required: true, autocomplete: 'off' }), field('아이디', { name: 'login', required: true, autocomplete: 'username', placeholder: '영문, 숫자 4~20자' }), field('비밀번호', { name: 'password', type: 'password', required: true, minLength: 8, autocomplete: 'new-password', placeholder: '8자 이상' }), err(), el('button', { className: 'primary', textContent: '계정 만들기' })),
        el('form', { className: 'panel', id: 'login', onsubmit: run(async f => { if (busy) throw new Error('방이나 대기열에서 나온 뒤 로그인해 주세요.'); S.user = (await api('/api/login', f)).user; await reconnect(); toast('로그인했어요.'); nav.go('home'); }) }, el('h2', { textContent: '로그인' }), el('p', { textContent: '다른 계정으로 바뀌므로 지금 게스트 기록은 합쳐지지 않아요.' }),
          field('아이디', { name: 'login', required: true, autocomplete: 'username' }), field('비밀번호', { name: 'password', type: 'password', required: true, autocomplete: 'current-password' }), err(), el('button', { textContent: '로그인' })))
        : el('div', { className: 'row' }, el('span', { textContent: `아이디 ${u.login}` }), el('button', { id: 'logout', textContent: '로그아웃', onclick: async () => { send({ t: 'leave' }); await api('/api/logout', {}); await reconnect(); nav.go('home'); } })));
  },
};
/** 맵 선택 카드 */
export function mapCards(value, onpick, random) {
  const box = el('div', { className: 'maps', role: 'radiogroup', 'aria-label': '맵' });
  const card = m => el('label', { className: 'map' }, el('input', { type: 'radio', name: 'map', value: m.mapId, checked: m.mapId === value, onchange: () => onpick(m.mapId) }), el('img', { src: `img/${m.mapId}.jpg`, alt: '', width: 720, height: 405 }), el('div', {}, el('strong', { textContent: m.name }), el('p', { className: 'mapmeta' }, level(m.level), ` ${m.difficulty}, ${m.estimate}`), el('p', { textContent: m.features.join(', ') })));
  box.append(...MAPS.map(card)); if (random) box.append(el('label', { className: 'map rnd' }, el('input', { type: 'radio', name: 'map', value: 'random', checked: value === 'random', onchange: () => onpick('random') }), el('div', {}, el('strong', { textContent: '무작위' }), el('p', { textContent: '출발할 때 서버가 네 맵 중 하나를 골라요.' }))));
  return box;
}
