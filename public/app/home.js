import { S, el, avatar, route, MAPS, settings, toast, modeOf, pick, logo } from './ui.js';
import { nav } from './menu.js';
import { send } from './net.js';
import { garage, homeCar } from './garage.js';
import { VEHICLES } from '/shared/vehicles.js';
import { icon } from './icons.js';

const go = (screen, ...args) => () => nav.go(screen, ...args);
const tracks = {
  kaist: { location: '대전, 대한민국', surface: '아스팔트', temp: '18°', weather: 'CLEAR' },
  wasteland: { location: '레드 캐니언', surface: '모래 · 비포장', temp: '32°', weather: 'DRY' },
  frozen: { location: '알파인 마운틴', surface: '눈 · 빙판', temp: '−8°', weather: 'SNOW' },
  jungle: { location: '트로피컬 포레스트', surface: '진흙 · 비포장', temp: '27°', weather: 'HUMID' },
};

export function siteHeader(active = 'home') {
  return el('header', { className: 'site-header' },
    el('button', { className: 'brand', onclick: go('home'), 'aria-label': "Who's Driving? 홈" }, logo()),
    el('nav', { className: 'main-nav', 'aria-label': '메인 메뉴' },
      [['home', 'Play', '플레이'], ['history', 'Records', '대전 기록'], ['ranking', 'Leaderboard', '리더보드'], ['howto', 'How to play', '게임 방법']].map(([s, t, ko]) =>
        el('button', { className: active === s ? 'active' : '', 'aria-current': active === s ? 'page' : null, onclick: go(s), textContent: t, 'aria-label': ko, title: ko }))),
    el('div', { className: 'header-account' },
      el('span', { className: 'connection' }, el('i'), S.online ? 'ONLINE' : 'CONNECTING'),
      el('button', { className: 'driver-chip', onclick: go('account') }, avatar(S.user?.avatar), el('span', {}, el('small', { textContent: S.user?.guest ? 'GUEST' : 'DRIVER' }), el('b', { textContent: S.user?.nickname ?? '드라이버' })), icon('chevron')),
      el('button', { className: 'icon-button settings-link', onclick: go('settings'), 'aria-label': '설정' }, icon('settings'))));
}

export function siteFooter() {
  return el('footer', { className: 'site-footer' },
    el('span', { className: 'footer-brand' }, logo("Who's Driving?")),
    el('div', { className: 'footer-links' }, el('button', { onclick: go('howto'), textContent: '게임 방법' }), el('button', { onclick: go('settings'), textContent: '설정' }), el('span', { textContent: "© 2027 WHO'S DRIVING?" })));
}

/** 모드마다 나눠 잡는 부품. 경기 화면과 같은 그림을 쓴다 */
const PART = { nav: 'map', steer: 'wheel', drive: 'wheel', pedal: 'gas', solo: 'wheel' };
const MODES = [['SOLO', '혼자서 기록 도전'], ['DUO', '안내와 운전, 둘이서'], ['TRIO', '길 · 핸들 · 페달, 셋이서']];

/** 한 화면짜리 출발선: 모드를 고르고, 트랙을 고르고, 출발한다 */
export function raceHome() {
  let selected = MAPS.some(m => m.mapId === localStorage.getItem('track')) ? localStorage.getItem('track') : 'kaist';
  const scenery = MAPS.map(m => el('div', { className: `scenery photo-${m.mapId}` })), place = el('div', { className: 'place' }), actions = el('div', { className: 'launch' });
  const code = el('input', { id: 'code', maxLength: 4, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: '방 코드', 'aria-label': '방 코드 네 글자' });
  const thumbs = el('div', { className: 'strip', role: 'radiogroup', 'aria-label': '트랙' }, MAPS.map(m => el('label', { className: 'thumb' }, el('input', { type: 'radio', name: 'track', value: m.mapId, checked: m.mapId === selected, onchange: () => select(m.mapId) }), el('div', { className: `shot photo-${m.mapId}` }), el('span', {}, el('b', { textContent: m.name }), el('small', { textContent: `${m.difficulty} · ${m.estimate}` })))));
  function select(id) {
    selected = id; localStorage.setItem('track', id); const m = MAPS.find(x => x.mapId === id), t = tracks[id];
    scenery.forEach((e, i) => e.classList.toggle('on', MAPS[i].mapId === id));
    place.replaceChildren(route(id), el('div', {}, el('strong', { textContent: m.name }), el('span', { textContent: `${t.location} · ${t.surface}` }), el('span', { className: 'num', textContent: `${t.weather}  ${t.temp}` }))); draw();
  }
  const modes = el('div', { className: 'modes', role: 'radiogroup', 'aria-label': '게임 모드' }, MODES.map(([k, text]) => el('label', { className: 'mode' }, el('input', { type: 'radio', name: 'gamemode', value: k, checked: pick.mode === k, onchange: () => { pick.mode = k; draw(); } }),
    el('span', { className: 'parts', 'aria-hidden': 'true' }, modeOf(k).roles.map(r => el('i', { className: `part ${PART[r]}` })), k === 'SOLO' && el('i', { className: 'part gas' })), el('b', { textContent: k }), el('small', { textContent: text }))));
  /** 솔로는 대기실을 거치지 않으므로 여기서 차를 고른다 */
  const mine = () => { const c = localStorage.getItem('car'); return Object.hasOwn(VEHICLES, c ?? '') ? c : null; }, carName = () => VEHICLES[mine() ?? homeCar(selected)].name;
  function pickCar() {
    const box = el('dialog', { className: 'cardlg', onclose: () => box.remove() }), fill = () => box.replaceChildren(el('header', {}, el('h2', { textContent: '차 고르기' }), el('button', { className: 'primary', id: 'carOk', textContent: '확인', onclick: () => box.close() })), garage({ value: mine(), mapId: selected, name: 'mycar', onpick: id => { id ? localStorage.setItem('car', id) : localStorage.removeItem('car'); fill(); draw(); } }));
    fill(); document.body.append(box); box.showModal();
  }
  function draw() {
    const solo = pick.mode === 'SOLO', make = o => () => send({ t: 'create', mode: 'coop', gameMode: pick.mode, visibility: 'private', mapId: selected, ...o });
    actions.replaceChildren(
      solo ? el('button', { className: 'go', id: 'solo', onclick: () => make({ start: true, car: mine() })() }, '출발', icon('arrow')) : el('button', { className: 'go', id: 'quick', onclick: go('quick') }, '빠른 시작', icon('arrow')),
      ...(solo ? [el('button', { className: 'side', id: 'car', onclick: pickCar }, icon('wheel'), `차: ${carName()}`), el('button', { className: 'side', onclick: go('ranking') }, icon('trophy'), '기록 보기')] : [el('button', { className: 'side', id: 'friends', onclick: make({}) }, icon('users'), '친구와 플레이'), el('button', { className: 'side', id: 'make', onclick: () => nav.go('create', selected) }, icon('plus'), '방 만들기'), el('button', { className: 'side', id: 'go-browse', onclick: go('browse') }, icon('grid'), '공개 방'),
        el('form', { className: 'codebox', onsubmit: e => { e.preventDefault(); if (code.value.trim().length !== 4) return toast('방 코드는 네 글자예요.'); send({ t: 'join', code: code.value.trim().toUpperCase() }); } }, code, el('button', { 'aria-label': '코드로 방 참여' }, icon('arrow')))]));
  }
  select(selected);
  return el('div', { className: `race-home stagefront ${settings.menu3d ? 'with-motion' : ''}` }, el('div', { className: 'sceneries', 'aria-hidden': 'true' }, scenery), siteHeader(),
    el('main', {}, el('div', { className: 'pitch' }, el('h1', { id: 'hero-title' }, logo("Who's Driving?")), modes, actions), place), thumbs);
}
