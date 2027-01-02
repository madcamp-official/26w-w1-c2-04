import { S, el, avatar, route, MAPS, settings, saveSettings, toast, modeOf, modePicker, pick, ROLES } from './ui.js';
import { nav } from './menu.js';
import { send } from './net.js';
import { setVolume } from '../audio.js';
import { icon } from './icons.js';

const go = (screen, ...args) => () => nav.go(screen, ...args);
const tracks = {
  kaist: { location: '대전, 대한민국', surface: '아스팔트', tag: 'BEGINNER', temp: '18°', weather: 'CLEAR', coordinates: '36° 22′ 12.0″ N  /  127° 21′ 36.0″ E' },
  wasteland: { location: '레드 캐니언', surface: '모래 · 비포장', tag: 'INTERMEDIATE', temp: '32°', weather: 'DRY', coordinates: 'RED CANYON  /  DESERT STAGE' },
  frozen: { location: '알파인 마운틴', surface: '눈 · 빙판', tag: 'ADVANCED', temp: '−8°', weather: 'SNOW', coordinates: 'ALPINE MOUNTAIN  /  WINTER STAGE' },
  jungle: { location: '트로피컬 포레스트', surface: '진흙 · 비포장', tag: 'EXPERT', temp: '27°', weather: 'HUMID', coordinates: 'TROPICAL FOREST  /  WILD STAGE' },
};

export function siteHeader(active = 'home') {
  return el('header', { className: 'site-header' },
    el('button', { className: 'brand', onclick: go('home'), 'aria-label': "Who's Driving? 홈" },
      el('span', { className: 'brand-type' }, el('b', {}, "Who's", el('br'), 'Driving', el('i', { textContent: '?' })))),
    el('nav', { className: 'main-nav', 'aria-label': '메인 메뉴' },
      [['home', '플레이'], ['history', '대전 기록'], ['ranking', '리더보드'], ['howto', '게임 방법']].map(([s, t]) =>
        el('button', { className: active === s ? 'active' : '', 'aria-current': active === s ? 'page' : null, onclick: go(s), textContent: t }))),
    el('div', { className: 'header-account' },
      el('span', { className: 'connection' }, el('i'), S.online ? 'ONLINE' : 'CONNECTING'),
      el('button', { className: 'driver-chip', onclick: go('account') }, avatar(S.user?.avatar), el('span', {}, el('small', { textContent: S.user?.guest ? 'GUEST' : 'DRIVER' }), el('b', { textContent: S.user?.nickname ?? '드라이버' })), icon('chevron')),
      el('button', { className: 'icon-button settings-link', onclick: go('settings'), 'aria-label': '설정' }, icon('settings'))));
}

export function siteFooter() {
  return el('footer', { className: 'site-footer' },
    el('span', { className: 'footer-brand' }, "Who's Driving", el('i', { textContent: '?' })),
    el('div', { className: 'footer-links' }, el('button', { onclick: go('howto'), textContent: '게임 방법' }), el('button', { onclick: go('settings'), textContent: '설정' }), el('span', { textContent: "© 2027 WHO'S DRIVING?" })));
}

export function raceHome() {
  let selected = 'frozen', filter = 'all';
  const code = el('input', { id: 'code', maxLength: 4, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: '방 코드 입력', 'aria-label': '방 코드 네 글자' });
  const heroName = el('b', { textContent: 'FROZEN PEAK' });
  const heroLocation = el('span', { textContent: tracks.frozen.location });
  const heroNumber = el('b', { textContent: '03' });
  const heroImage = el('div', { className: 'hero-image hero-frozen' });
  const weather = el('span', { textContent: '−8° / SNOW' });
  const coordinates = el('div', { className: 'hero-coordinate', textContent: tracks.frozen.coordinates });
  const trackGrid = el('div', { className: 'track-grid', role: 'radiogroup', 'aria-label': '레이스 트랙 선택' });
  const selectedName = el('b', { textContent: 'FROZEN PEAK' });
  const select = id => {
    selected = id;
    const m = MAPS.find(m => m.mapId === id), info = tracks[id];
    heroName.textContent = selectedName.textContent = m.name;
    heroLocation.textContent = info.location;
    heroNumber.textContent = String(MAPS.indexOf(m) + 1).padStart(2, '0');
    weather.textContent = `${info.temp} / ${info.weather}`;
    coordinates.textContent = info.coordinates;
    heroImage.className = `hero-image hero-${id}`;
    trackGrid.querySelectorAll('input').forEach(input => { input.checked = input.value === id; });
  };
  const drawTracks = () => {
    trackGrid.replaceChildren(...MAPS.filter(m => filter === 'all' || (filter === 'road' ? m.mapId === 'kaist' : m.mapId !== 'kaist')).map(m => {
      const info = tracks[m.mapId];
      return el('label', { className: `track-card track-${m.mapId}` },
        el('input', { type: 'radio', name: 'home-track', value: m.mapId, checked: selected === m.mapId, onchange: () => select(m.mapId) }),
        el('div', { className: `track-photo photo-${m.mapId}` },
          el('span', { className: `difficulty difficulty-${m.level}`, textContent: info.tag }),
          el('span', { className: 'track-selected' }, icon('flag'), '선택됨'),
          el('span', { className: 'track-number', textContent: `0${MAPS.indexOf(m) + 1}` }), route(m.mapId)),
        el('div', { className: 'track-copy' }, el('div', { className: 'track-title-row' }, el('h3', { textContent: m.name }), icon('arrow')),
          el('p', { className: 'track-location' }, icon('pin'), info.location),
          el('div', { className: 'track-specs' }, el('span', { textContent: info.surface }), el('span', {}, icon('clock'), '2:30 – 4:00'), el('span', { className: 'track-level' }, Array.from({ length: 4 }, (_, i) => el('i', { className: i < m.level ? 'on' : '' }))))));
    }));
  };
  drawTracks();
  const filters = el('div', { className: 'track-filters', role: 'group', 'aria-label': '트랙 종류' },
    [['all', '전체 트랙'], ['road', '온로드'], ['offroad', '오프로드']].map(([value, label]) => el('button', {
      className: value === filter ? 'active' : '', 'aria-pressed': String(value === filter), textContent: label,
      onclick: e => { filter = value; filters.querySelectorAll('button').forEach(b => { b.classList.toggle('active', b === e.currentTarget); b.setAttribute('aria-pressed', String(b === e.currentTarget)); }); drawTracks(); },
    })));
  const cycle = n => () => select(MAPS[(MAPS.findIndex(m => m.mapId === selected) + n + MAPS.length) % MAPS.length].mapId);
  const sound = el('button', { className: 'icon-button hero-sound', 'aria-label': '메뉴 소리 끄기', 'aria-pressed': String(settings.volume > 0), onclick: () => {
    settings.volume = settings.volume > 0 ? 0 : .5; setVolume(settings.volume); saveSettings();
    sound.replaceChildren(icon(settings.volume > 0 ? 'volume' : 'soundoff'));
    sound.setAttribute('aria-pressed', String(settings.volume > 0)); sound.setAttribute('aria-label', settings.volume > 0 ? '메뉴 소리 끄기' : '메뉴 소리 켜기');
  } }, icon(settings.volume > 0 ? 'volume' : 'soundoff'));

  const eyebrow = el('span'), crew = el('section', { className: 'crew-strip', 'aria-label': '협동 레이싱 역할' });
  const KEYS = { nav: ['pin', pick => (pick === 'DUO' ? 'F 지름길 · R 복구' : 'E 부스터')], steer: ['wheel', () => 'A / D · 드리프트'], pedal: ['pedal', () => 'W / S'], drive: ['wheel', () => 'A / D · W / S · 부스터'] };
  const drawMode = () => {
    const G = pick.mode; eyebrow.textContent = `${G} · ${modeOf(G).size}-PLAYER CO-OP`; crew.className = `crew-strip n${modeOf(G).size}`;
    crew.replaceChildren(el('div', { className: 'crew-strip-intro' }, el('b', { textContent: 'CONTROLS' })), ...modeOf(G).roles.map(r => el('div', { className: 'crew-role' }, icon(KEYS[r][0]), el('span', {}, el('b', { textContent: ROLES[r].name }), el('small', { textContent: KEYS[r][1](G) })))));
  };
  drawMode();

  return el('div', { className: 'race-home' }, siteHeader(),
    el('main', {},
      el('section', { className: `race-hero ${settings.menu3d ? 'with-motion' : ''}`, 'aria-labelledby': 'hero-title' }, heroImage, el('div', { className: 'hero-shade' }),
        el('div', { className: 'hero-content' },
          el('div', { className: 'hero-eyebrow' }, el('span', { className: 'live-square' }), eyebrow),
          el('h1', { id: 'hero-title', 'aria-label': "Who's Driving?" }, "Who's", el('br'), el('span', { textContent: 'Driving?' })),
          modePicker(pick.mode, v => { pick.mode = v; drawMode(); }),
          el('div', { className: 'hero-actions' }, el('button', { className: 'race-primary', id: 'quick', onclick: go('quick') }, icon('flag'), '레이스 시작', icon('arrow')), el('button', { className: 'hero-help', onclick: go('howto') }, icon('help'), '조작법'))),
        coordinates,
        el('div', { className: 'hero-bottom' },
          el('div', { className: 'featured-track' }, el('span', { className: 'featured-index' }, heroNumber, el('small', { textContent: '/ 04' })), el('span', { className: 'featured-label' }, el('small', { textContent: 'FEATURED TRACK' }), heroName), el('span', { className: 'featured-location' }, icon('pin'), heroLocation)),
          el('div', { className: 'hero-controls' }, weather, sound, el('button', { className: 'icon-button', onclick: cycle(-1), 'aria-label': '이전 트랙' }, icon('left')), el('button', { className: 'icon-button', onclick: cycle(1), 'aria-label': '다음 트랙' }, icon('chevron'))))),
      crew,
      el('section', { className: 'track-section', 'aria-labelledby': 'tracks-title' },
        el('div', { className: 'section-heading' }, el('h2', { id: 'tracks-title', textContent: 'SELECT TRACK' }), filters),
        trackGrid,
        el('div', { className: 'track-selection-bar' }, el('span', {}, icon('flag'), '선택한 트랙', selectedName), el('button', { className: 'text-button', id: 'go-practice', onclick: () => nav.go('practice', selected) }, '이 트랙에서 연습하기', icon('arrow')))),
      el('section', { className: 'play-together', 'aria-label': '친구와 플레이' },
        el('div', { className: 'together-heading' }, icon('users'), el('b', { textContent: 'MULTIPLAYER' })),
        el('div', { className: 'together-actions' },
          el('button', { className: 'utility-button', id: 'friends', onclick: () => send({ t: 'create', mode: 'coop', gameMode: pick.mode, visibility: 'private', mapId: selected }) }, icon('users'), '친구와 플레이'),
          el('button', { className: 'utility-button', id: 'make', onclick: () => nav.go('create', selected) }, icon('plus'), '방 만들기'),
          el('button', { className: 'utility-button', id: 'go-browse', onclick: go('browse') }, icon('grid'), '공개 방')),
        el('form', { className: 'join-form', onsubmit: e => { e.preventDefault(); if (code.value.trim().length !== 4) return toast('방 코드는 네 글자예요.'); send({ t: 'join', code: code.value.trim().toUpperCase() }); } }, icon('key'), code, el('button', { 'aria-label': '코드로 방 참여' }, icon('arrow'))))),
    siteFooter());
}
