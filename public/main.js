// 화면 전환과 서버 메시지 연결
import { S, $, el, toast, txt } from './app/ui.js';
import { net, connect, send } from './app/net.js';
import { nav, screens } from './app/menu.js';
import { lobby, loading } from './app/lobby.js';
import { result, pages } from './app/records.js';
import * as race from './app/race.js';
import { siteHeader, siteFooter } from './app/home.js';
import { initAudio, setVolume } from './audio.js';
import { bgm } from './bgm.js';

const LOBBY = ['ROOM_LOBBY', 'ROLE_SELECTION', 'READY'], LIVE = ['COUNTDOWN', 'PLAYING', 'FINISHED'];
let shownKey = '', args = [];
setVolume(settings.volume);
bgm.setVolume(settings.bgmVolume); bgm.setMuted(settings.bgmMuted);
import { initAudio } from './audio.js';
import { applySound } from './app/mixer.js';
import { onRtc, onVoice, syncVoice } from './app/voice.js';

const LOBBY = ['ROOM_LOBBY', 'ROLE_SELECTION', 'READY'], LIVE = ['COUNTDOWN', 'PLAYING', 'FINISHED'];
let shownKey = '', args = [];
applySound();
addEventListener('pointerdown', initAudio); addEventListener('keydown', initAudio, { once: true });

// ---------- 메인 화면 배경 ----------
function background(on) {
  document.body.classList.toggle('hasbg', on);
}

// ---------- 화면 ----------
function show(name, node, key = null) {
  const focus = document.activeElement?.id, same = document.body.dataset.screen === name, y = $('page').scrollTop;
  document.body.dataset.screen = name;
  if (node) $('page').replaceChildren(['home', 'loading', 'welcome'].includes(name) ? node : el('div', { className: 'app-shell' }, siteHeader(name), node, siteFooter()));
  else $('page').replaceChildren();
  if (same) { $('page').scrollTop = y; if (focus) $(focus)?.focus(); } else $('page').scrollTop = 0;
  shownKey = key ?? ''; background(name === 'home');
}
nav.go = (s, ...a) => { S.screen = s; args = a; if (s !== 'result') S.resultOpen = false; route(true); };
nav.route = () => route(true);
nav.showGame = () => show('game', null);
/** 서버 상태가 먼저다. 방이나 대기열에 있으면 그 화면을, 아니면 고른 메뉴를 보여 준다 */
function route(force = false) {
  const r = S.room; if (!S.user) return;
  if (r && LIVE.includes(r.state)) { if (document.body.dataset.screen !== 'game') show('game', null); return; }
  if (race.active() && document.body.dataset.screen === 'game' && !force && $('game').classList.contains('replay')) return;
  if (r?.state === 'LOADING') { const k = JSON.stringify(r); if (k !== shownKey || force) show('loading', loading(), k); return; }
  if (S.resultOpen && S.result) { if (document.body.dataset.screen !== 'result' || force) show('result', result()); return; }
  if (r?.state === 'RESULT') return;
  if (r && LOBBY.includes(r.state)) { const k = JSON.stringify(r); if (k !== shownKey || force) show('lobby', lobby(), k); return; }
  if (S.queue) return show('queue', screens.queue());
  if (['queue', 'result'].includes(S.screen)) S.screen = 'home';
  if (force || document.body.dataset.screen !== S.screen) show(S.screen, (screens[S.screen] ?? pages[S.screen])(...args));
}

// ---------- 매칭방 준비 시간 ----------
setInterval(() => { const e = $('readyLeft'); if (e) txt(e, Math.max(0, +e.textContent - 1)); }, 1000);

// ---------- 서버 메시지 ----------
const url = code => history.replaceState(null, '', code ? `?room=${code}` : location.pathname);
S.pendingJoin = new URLSearchParams(location.search).get('room');
function load(d) {
  background(false); route(true);
  setTimeout(() => { // 로딩 화면이 먼저 그려지게 한다
    const r = S.room, me = r?.members.find(m => m.id === S.user.id); if (r?.state !== 'LOADING' || !me) return;
    if (race.trackVersion(d.mapId) !== d.version) return on.stale();
    try { race.stop(); race.prepare(d.mapId, me.roles, me.team, r.mode, r.gameMode, d.missions, d.cars?.[me.team], d.items); } catch (e) { console.error(e); toast('3D 화면을 만들지 못했어요. 브라우저의 하드웨어 가속을 확인해 주세요.', 5000); return; }
    const room = r.id ?? r.code; // 받는 동안 방이 바뀌었으면 보내지 않는다
    race.ready().then(() => { if (S.room?.state === 'LOADING' && (S.room.id ?? S.room.code) === room) send({ t: 'loaded', version: d.version }); });
  }, 60);
}
const on = net.on = {
  hello(d) {
    S.user = { ...S.user, ...d.user }; S.ice = d.ice; $('lost').hidden = true;
    if (!d.inRoom && S.room) { S.room = null; race.stop(); S.screen = 'home'; url(); toast('방이 닫혀서 메인 화면으로 왔어요.'); }
    S.queue = null; if (S.user.guest && !localStorage.getItem('named') && !d.inRoom) { url(); S.screen = 'welcome'; return route(true); }
    const code = S.pendingJoin; S.pendingJoin = null;
    if (code && !d.inRoom) { url(); send({ t: 'join', code: code.slice(0, 4) }); }
    if (!d.inRoom) route(true);
  },
  error(d) { toast(d.msg, 3200); },
  room(d) { S.room = d.room; S.queue = null; url(d.room.code); if (['FINISHED', 'RESULT'].includes(d.room.state)) bgm.stop(); if (LIVE.includes(d.room.state)) S.resultOpen = false; else if (LOBBY.includes(d.room.state) && race.active() && !$('game').classList.contains('replay')) race.stop(); race.crew(); route(); },
  left(d) { S.room = null; url(); race.stop(); if (!S.resultOpen) S.screen = 'home'; if (d.notice) toast(d.notice, 3500); route(true); },
  room(d) { S.room = d.room; S.queue = null; url(d.room.code); if (LIVE.includes(d.room.state)) S.resultOpen = false; else if (LOBBY.includes(d.room.state) && race.active() && !$('game').classList.contains('replay')) race.stop(); syncVoice(); race.crew(); route(); },
  left(d) { S.room = null; syncVoice(); url(); race.stop(); if (!S.resultOpen) S.screen = 'home'; if (d.notice) toast(d.notice, 3500); route(true); },
  queue(d) { if (d.state === 'waiting') { S.queue = d; S.resultOpen = false; } else { S.queue = null; if (d.state === 'idle') S.screen = 'home'; if (d.reason) toast(d.reason, 4000); } if (d.state !== 'matched') route(true); },
  load, start(d) { S.resultOpen = false; race.start(d); route(); }, resume(d) { race.start(d, true); route(); },
  s: race.snap, call: race.heard, rtc: onRtc,
  result(d) { race.stop(); S.result = d; S.resultOpen = true; S.screen = 'result'; route(true); },
  stale() { lost('새 버전이 나왔어요', '서버의 맵이 바뀌었어요. 새로고침하면 그대로 이어져요.', '새로고침', () => location.reload()); },
  replaced() { race.stop(); lost('다른 창에서 접속했어요', '한 계정은 한 창에서만 달릴 수 있어요.', '이 창에서 계속하기', () => { $('lost').hidden = true; connect(); }); },
};
function lost(title, text, label, fn) { txt($('lostTitle'), title); txt($('lostText'), text); $('lostBtn').hidden = !label; if (label) { txt($('lostBtn'), label); $('lostBtn').onclick = fn; } $('lost').hidden = false; }
onVoice(() => { race.crew(); if (document.body.dataset.screen === 'lobby') route(true); });
net.status = ok => { if (ok) $('lost').hidden = true; else lost('연결이 끊겼어요', '다시 연결하고 있어요. 경기 중이었다면 이어서 달릴 수 있어요.'); };
connect();
