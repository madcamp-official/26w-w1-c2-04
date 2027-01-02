// 경기 화면: 역할별 계기판, 입력, 미션, 3D 시야, 리플레이
import { wrap } from '/shared/track.js';
import { CALLS } from '/shared/calls.js';
import { createScene } from '../scene.js';
import { createBooth } from '../booth.js';
import { toggleMic, micOn, voiceState, VOICE } from './voice.js';
import { initAudio, engine, fx, toggleMute } from '../audio.js';
import { S, $, el, txt, fmt, fmt2, toast, ask, avatar, mark, ROLES, TEAM, modeOf, getTrack, settings } from './ui.js';
import { send } from './net.js';

const KEYS = Object.keys(ROLES), team = () => modeOf(info?.gameMode), gearName = g => (g < 0 ? 'R' : `D${g}`), MAXDEG = 120;
const SURFACE = { broken: '갈라진 길', dirt: '흙길', sand: '모래', snow: '눈길', ice: '빙판', mud: '진흙', wood: '나무다리', water: '물' };
const KMH = 200;
let info = null, mine = [], snaps = [], offset = null, last = null, scene = null, booth = null, track = null, playing = false, shown = null, replay = null, spare = [];
const has = r => mine.includes(r), steers = () => has('steer') || has('drive'), drives = () => has('pedal') || has('drive');

// ---------- 장면 ----------
/** 맵은 네비게이터만 만든다. 나머지 역할은 운전석이나 뒷바퀴만 있는 작은 장면을 쓴다. WebGL 컨텍스트가 섞이지 않게 캔버스를 매번 새로 단다 */
export function prepare(mapId, roles, teamIdx, mode, gameMode = 'TRIO') {
  track = getTrack(mapId); clear();
  if (!roles.length) return;
  const c = el('canvas', { id: 'c' });
  if (!roles.includes('nav')) {
    const pedals = roles.includes('pedal') || roles.includes('drive'), kind = roles.includes('steer') || roles.includes('drive') ? 'cockpit' : 'wheel'; $('boothCanvas').replaceChildren(c);
    booth = createBooth(c, { kind, mapId, type: track.data.vehicleType, color: mode === 'versus' ? TEAM[teamIdx].color : undefined, quality: settings.quality, motion: settings.camera, speed: pedals, pedals }); return;
  }
  $('canvas').replaceChildren(c);
  scene = createScene(c, track, { quality: settings.quality, motion: settings.camera, gates: !!modeOf(gameMode).gates, color: mode === 'versus' ? TEAM[teamIdx].color : undefined });
}
function clear() { scene?.dispose(); booth?.dispose(); scene = booth = null; $('canvas').replaceChildren(); $('boothCanvas').replaceChildren(); }
export const trackVersion = mapId => getTrack(mapId).version;
/** 장면의 텍스처와 모델이 준비될 때까지 */
export const ready = () => (scene ?? booth)?.ready ?? Promise.resolve();
export function stop() { playing = false; replay = null; engine(0, false); releaseAll(); clear(); snaps = []; info = null; mine = []; }
export const active = () => playing;

// ---------- 시작 / 재개 ----------
export function start(d, resumed = false) {
  const changed = d.roles.join() !== mine.join(), fresh = !info || info.matchId !== d.matchId;
  info = d; mine = d.roles; replay = null;
  const want = !mine.length ? '' : has('nav') ? 'map' : steers() ? 'cockpit' : 'wheel', now = scene ? 'map' : booth?.kind ?? '';
  if (track?.id !== d.mapId || want !== now || (changed && booth)) prepare(d.mapId, mine, d.team, d.mode, d.gameMode);
  if (fresh || resumed) { snaps = []; last = null; offset = null; mKey = ''; $('mission').hidden = true; }
  if (fresh) { shown = null; if (!resumed) { wheel = 0; scene?.restart(); } txt($('big'), ''); }
  if (changed || resumed) releaseAll();
  playing = true; spare = [];
  for (const [k, v] of [['nav', has('nav')], ['steer', steers()], ['pedal', drives()], ['drive', has('drive')], ['booth', mine.length > 0 && !has('nav')], ['canboost', team().can[has('drive') ? 'drive' : 'nav'].includes('boost') && (has('nav') || has('drive'))], ['duo', d.gameMode === 'DUO']]) $('game').classList.toggle(k, v);
  $('game').classList.toggle('versus', d.mode === 'versus'); $('game').classList.remove('replay');
  $('replaybar').hidden = true;
  txt($('attr'), track.data.attribution ? '© OpenStreetMap' : '');
  $('roleTag').replaceChildren(mark(), el('b', { textContent: mine.length === team().size ? '모든 역할' : mine.map(r => ROLES[r].name).join(', ') || '관전' }), d.mode === 'versus' ? el('span', { className: `pill t${d.team}`, textContent: `${TEAM[d.team].name} 팀` }) : '');
  txt($('kDrift'), has('nav') && !has('drive') ? 'Shift' : '스페이스'); txt($('kBoost'), has('drive') ? 'Shift' : 'E'); $('mic').hidden = !S.room || S.room.mode === 'practice';
  buildLine(d.mode === 'versus'); buildCalls(); crew(); secret($('codeA'), '', ''); secret($('codeB'), '', ''); document.activeElement?.blur();
}
function buildLine(vs) {
  const a = track.spawn.s, L = track.finish - a;
  $('line').replaceChildren(...track.checkpoints.map(c => { const i = el('i', { className: 'cp' }); i.style.left = `${(c.s - a) / L * 100}%`; return i; }), ...(vs ? [el('b', { className: `car t${1 - info.team}`, id: 'rivalCar' })] : []), el('b', { className: `car ${vs ? `t${info.team}` : 'own'}`, id: 'myCar' }));
}
/** 접속한 팀원과 빈 역할 */
let offNames = '';
export function crew() {
  if (!info || !S.room) return;
  const crewmates = S.room.members.filter(m => S.room.teams === 1 || m.team === info.team);
  $('crew').replaceChildren(...crewmates.filter(m => m.id !== S.user.id).map(m => el('span', { className: `mate ${m.online ? '' : 'off'}`, title: m.nickname }, avatar(m.avatar), el('b', { textContent: m.nickname }), el('small', { textContent: !m.online ? '끊김' : m.roles.map(r => ROLES[r].name).join(', ') }), el('i', { className: `mic ${voiceState(m)}`, 'data-mic': m.id, role: 'img', 'aria-label': VOICE[voiceState(m)], title: VOICE[voiceState(m)] }))));
  $('mic').classList.toggle('on', micOn()); $('mic').setAttribute('aria-pressed', String(micOn())); txt($('mic').firstChild, micOn() ? '마이크 켜짐 ' : '마이크 꺼짐 ');
  const off = crewmates.filter(m => !m.online).map(m => m.nickname).join(', ');
  if (off && off !== offNames) toast(`${off} 님의 연결이 끊겼어요. 돌아오기를 기다려요.`, 3500); offNames = off;
  const held = crewmates.flatMap(m => m.roles); spare = team().roles.filter(r => !held.includes(r));
  $('cover').hidden = !spare.length || !playing;
  $('cover').replaceChildren(el('span', { textContent: '맡은 사람이 없어요' }), ...spare.map(r => el('button', { className: 'primary', textContent: `${ROLES[r].name} 이어받기`, onclick: () => send({ t: 'cover', role: r }) })));
}

// ---------- 외침 ----------
function buildCalls() {
  const r = mine.find(x => CALLS[x]), many = S.room && S.room.members.filter(m => m.team === info.team).length > 1;
  $('calls').replaceChildren(...(r && many ? CALLS[r].map((c, i) => el('button', { onclick: e => { send({ t: 'call', i }); e.currentTarget.blur(); } }, el('kbd', { textContent: i + 1 }), ` ${c}`)) : []));
}
export function heard(d) {
  const who = S.room?.members.find(m => m.id === d.from), e = el('p', { className: d.role }, el('small', { textContent: `${ROLES[d.role]?.name ?? ''} ${who?.nickname ?? ''}` }), el('b', { textContent: d.text }));
  $('heard').append(e); while ($('heard').children.length > 3) $('heard').firstChild.remove(); setTimeout(() => e.remove(), 2600); if (d.from !== S.user.id) fx('call');
}

// ---------- 스냅샷 ----------
export function snap(d) {
  if (!playing) return;
  const now = performance.now(), o = now - d.T;
  offset = offset === null ? o : Math.min(offset + 0.05, o);
  snaps.push(d); if (snaps.length > 40) snaps.shift();
  last = d; d.ev.forEach(event); hud(d);
}
const SAY = {
  open: '지름길이 열렸어요', crash: '쾅! 부딪혔어요', wall: '벽에 긁혔어요', oil: '기름이에요! 미끄러져요', charged: '부스터가 하나 찼어요', empty: '부스터가 없어요. 드리프트로 채워요',
  reset: '도로로 복귀해요. 3초 멈춥니다', respawn: '마지막 체크포인트로 돌아가요. 3초 멈춥니다', solve: '길이 열렸어요', shortcut: '지름길 성공!',
};
const flash = (c, ms = 500) => { const g = $('game'); g.classList.remove(c); void g.offsetWidth; g.classList.add(c); setTimeout(() => g.classList.remove(c), ms); };
function event(e) {
  fx(e);
  if (SAY[e]) toast(SAY[e]);
  if (e === 'checkpoint') { flash('f-cp', 800); const n = last.cp; toast(`체크포인트 ${n}/${track.checkpoints.length}, ${track.checkpoints[n - 1]?.name ?? ''}`); }
  if (e === 'mission' && !has('nav')) toast('앞이 막혔어요! 네비게이터가 미션 중');
  if (e === 'go') { txt($('big'), '출발!'); setTimeout(() => txt($('big'), ''), 900); }
  if (e === 'boost') flash('f-boost', 900);
  if (e === 'finish') { txt($('big'), '완주!'); flash('f-fin', 2500); }
  if (e === 'crash' || e === 'wall') { (scene ?? booth)?.bump(e === 'crash' ? 1 : 0.5); flash('f-hit'); navigator.vibrate?.(e === 'crash' ? 300 : 120); }
}

// ---------- 계기판 ----------
const tanks = document.querySelectorAll('#game .tank i'), slots = document.querySelectorAll('#game .slots');
const scale = (e, axis, v) => { e.style.transform = `scale${axis}(${v})`; };
const pol = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return [Math.cos(a) * r, Math.sin(a) * r].map(v => +v.toFixed(1)); };
const arcPath = (a, b, r) => { if (a > b) [a, b] = [b, a]; return `M${pol(a, r)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${pol(b, r)}`; };
const dialDeg = k => -125 + Math.min(1, k / KMH) * 250;
$('dial').innerHTML = `<path d="${arcPath(-125, 125, 98)}" fill="none" stroke="var(--char)" stroke-width="10"/><path id="dialOn" fill="none" stroke="var(--mint)" stroke-width="10"/>${Array.from({ length: 21 }, (_, i) => { const big = i % 2 === 0, a = dialDeg(i * 10), [x, y] = pol(a, 88), [u, v] = pol(a, big ? 76 : 82), [p, q] = pol(a, 63); return `<path d="M${x} ${y}L${u} ${v}" stroke="var(--cream)" stroke-width="${big ? 2.6 : 1.2}"/>${i % 4 === 0 ? `<text x="${p}" y="${q + 4}" class="num">${i * 10}</text>` : ''}`; }).join('')}<g id="needle"><path d="M-3 12L0 -80L3 12Z" fill="var(--orange)"/></g><circle r="9" fill="var(--cream)"/>`;
$('arcBg').setAttribute('d', arcPath(-MAXDEG, MAXDEG, 110)); $('arcEnds').setAttribute('d', [-MAXDEG, 0, MAXDEG].map(a => `M${pol(a, 102)}L${pol(a, 119)}`).join(''));
let needleK = 0;

function hud(d) {
  if (d.phase === 'countdown') { const n = Math.ceil(d.cd); if (n !== shown && n > 0) { shown = n; txt($('big'), n); fx('count'); } }
  engine(d.rpm, d.phase !== 'finished', drives() ? d.thr : undefined);
  const left = d.limit - d.clock, low = info.mode === 'versus' && left < 60;
  txt($('clock'), fmt(d.time)); const N = track.checkpoints.length;
  $('myCar').style.left = `${d.ratio * 100}%`; $('line').querySelectorAll('.cp').forEach((c, i) => c.classList.toggle('on', i < d.cp));
  if (d.rival) $('rivalCar').style.left = `${d.rival.ratio * 100}%`;
  txt($('tinfo'), `체크포인트 ${d.cp}/${N}, 진행 ${Math.round(d.ratio * 100)}%${d.rival ? `, 상대 ${d.rival.cp}/${N}` : ''}`);
  if (d.rank) $('roleTag').dataset.rank = `${d.rank}위`; else delete $('roleTag').dataset.rank;
  const msg = d.phase === 'finished' ? (d.rival && !d.rival.done && !d.rival.out ? '완주했어요. 상대 팀을 기다려요.' : '') : d.forfeit ? '팀 전원이 나가 기권 처리됐어요.' : d.hold > 0 ? `복귀 중, ${Math.ceil(d.hold)}초` : d.rival?.done ? `상대가 ${fmt2(d.rival.time)}에 완주! ${Math.ceil(d.grace ?? 0)}초 안에 들어오세요` : low && d.phase === 'race' ? `남은 시간 ${Math.ceil(left)}초` : d.wrong ? '반대 방향이에요' : '';
  $('bar2').hidden = !msg; txt($('bar2'), msg);
  if ('gauge' in d) {
    for (const t of tanks) t.style.transform = `scaleX(${d.boost > 0 ? d.boost / 2.2 : d.boosts > 1 ? 1 : d.gauge})`;
    for (const s of slots) [...s.children].forEach((b, i) => b.classList.toggle('on', i < d.boosts));
    const g = $('game').classList; g.toggle('drifting', !!d.drift); g.toggle('boosting', d.boost > 0); g.toggle('charged', d.boosts > 0);
  }
  if (has('nav') && 'x' in d) {
    txt($('navkmh'), d.kmh);
    $('edge').classList.toggle('on', !!d.off); txt($('surface'), d.off ? '도로 밖' : SURFACE[d.surface] ?? '');
    mission(d.m);
    const G = d.gate; $('gateBtn').hidden = !G; if (G) txt($('gateDist'), `${G.dist} m`);
    if (d.gates && !has('drive')) { scale($('dThr'), 'X', d.thr); scale($('dBrk'), 'X', d.brkp); $('dSteer').style.left = `${50 + d.steer * 46}%`; txt($('dState'), d.boost > 0 ? '부스터' : d.drift ? '드리프트' : d.brkp > 0.1 ? '브레이크' : d.thr > 0.1 ? '가속' : '대기'); }
  }
  if (steers()) { $('offRoad').hidden = !d.rough; $('offL').classList.toggle('on', !!d.offL); $('offR').classList.toggle('on', !!d.offR); $('steerPanel').classList.toggle('slip', !!d.oil); secret($('codeA'), has('drive') ? '암호' : '암호 앞 두 자리', has('drive') && d.codeA ? d.codeA + d.codeB : d.codeA); }
  if (drives() && 'thr' in d) {
    txt($('kmh'), d.kmh); txt($('pGear'), gearName(d.gear));
    scale($('rpm').firstChild, 'X', Math.min(1, d.rpm)); $('rpm').classList.toggle('red', d.rpm > 0.82);
    txt($('rpmNote'), d.gear < 0 ? '후진 중이에요. 악셀을 밟으면 다시 전진해요' : d.boost > 0 ? '부스터! 악셀을 계속 밟으세요' : d.drift ? '드리프트 중. 악셀을 밟아 속도를 지키세요' : '');
    for (const [k, v] of [['thr', d.thr], ['brk', d.brkp]]) { scale($(k).firstChild, 'Y', v); txt($(k).lastChild, `${Math.round(v * 100)}%`); $(k).classList.toggle('on', v > 0.05); }
    secret($('codeB'), '암호 뒤 두 자리', has('drive') ? undefined : d.codeB);
  }
}
function secret(e, label, code) {
  if (e.dataset.code === (code ?? '')) return;
  e.dataset.code = code ?? '';
  e.replaceChildren(...(code && has('nav') ? [`${label} `, el('b', { className: 'num', textContent: code })] : code ? [`${label}. 네비게이터에게 불러 주세요`, el('b', { className: 'num', textContent: code }), el('button', { textContent: '화면에 띄워 주기', onclick: () => send({ t: 'call', i: 'code' }) })] : []));
}

// ---------- 미션 ----------
const ARROW = { L: '←', U: '↑', R: '→', D: '↓' };
const HELP = {
  horn: '스페이스를 연타해 경적을 울리세요. 쉬면 줄어들어요.', arrows: '방향키를 순서대로 누르세요. 틀리면 처음부터예요.', timing: '바늘이 색칠된 구간에 있을 때 스페이스. 세 번 맞추면 열려요.',
  memory: '켜지는 순서를 외웠다가 숫자 키 1~4로 똑같이 누르세요.', code: '암호 네 자리. 앞 두 자리는 핸들, 뒤 두 자리는 페달이 알아요. 물어보세요.',
};
const helpOf = t => (t === 'code' && info.gameMode === 'DUO' ? '암호 네 자리는 운전자가 알아요. 물어보세요.' : HELP[t]);
const needle = () => { const p = (performance.now() / 1500) % 2; return p < 1 ? p : 2 - p; };
const act = v => send({ t: 'act', v });
const key = (label, v, cls = '') => el('button', { type: 'button', textContent: label, className: cls, onpointerdown: e => { e.preventDefault(); act(typeof v === 'function' ? v() : v); } });
let mKey = '';
function mission(m) {
  $('mission').hidden = !m;
  if (!m) { mKey = ''; return; }
  txt($('mDist'), `${m.dist} m`); $('mission').classList.toggle('lock', m.lock);
  if (mKey !== `${m.i}`) {
    mKey = `${m.i}`; txt($('mTitle'), track.data.blockers[m.i].title); txt($('mHelp'), helpOf(m.type));
    const seq = n => el('div', { className: 'seq' }, Array.from({ length: n }, () => el('i')));
    const pad = (c, ...k) => el('div', { className: `pad ${c}` }, k);
    $('mBody').replaceChildren(...{
      horn: () => [el('div', { className: 'gauge' }, el('i')), key('빵! (스페이스)', 1, 'wide')],
      timing: () => [el('div', { className: 'gauge' }, el('i'), el('b')), seq(m.goal), key('지금! (스페이스)', needle, 'wide')],
      arrows: () => [seq(m.seq?.length), pad('', ...'LUDR'.split('').map(k => key(ARROW[k], k)))],
      memory: () => [seq(m.goal), pad('sig', ...[0, 1, 2, 3].map(k => key(k + 1, k)))],
      code: () => [seq(4), pad('ten', ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(k => key(k, k)))],
    }[m.type]());
  }
  const B = $('mBody'), bar = B.querySelector('.gauge i');
  if (m.type === 'horn') bar.style.width = `${m.n / m.goal * 100}%`;
  if (m.type === 'timing') { bar.style.left = `${(m.zone - m.width / 2) * 100}%`; bar.style.width = `${m.width * 100}%`; }
  B.querySelectorAll('.seq i').forEach((e, i) => { txt(e, m.type === 'arrows' ? ARROW[m.seq[i]] : i < m.n ? '✓' : m.type === 'code' ? '?' : ''); e.className = i < m.n ? 'done' : i === m.n && !m.showing ? 'now' : ''; });
  if (m.type === 'memory') { const p = B.querySelector('.pad'); p.classList.toggle('ready', !m.showing); [...p.children].forEach((b, i) => b.classList.toggle('lit', m.lit === i)); }
}

// ---------- 입력 ----------
const down = new Set(), touch = { thr: false, brk: false, drift: false };
let wheel = 0, drag = null, sentSteer = null, sentPedal = '', sentDrift = false, steerAt = 0;
function releaseAll() { down.clear(); touch.thr = touch.brk = touch.drift = false; drag = null; sentSteer = null; sentPedal = ''; sentDrift = null; }
// 창을 벗어나면 화면 갱신이 멈출 수 있으므로 그 자리에서 바로 놓는다
function letGo() { releaseAll(); if (!playing || replay) return; if (steers()) { wheel = 0; send({ t: 'steer', v: 0 }); send({ t: 'drift', on: false }); } if (drives()) send({ t: 'pedal', thr: 0, brk: 0 }); }
addEventListener('blur', letGo); document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); });
addEventListener('keydown', e => {
  if (!playing || replay || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
  const c = e.code;
  if (/^(Arrow|Space)/.test(c)) e.preventDefault();
  if (e.repeat) return;
  down.add(c);
  if (c === 'KeyM') return mute();
  if (c === 'KeyV') return $('mic').click();
  if (has('drive') && /^Shift/.test(c)) return send({ t: 'boost' });
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(c)?.[1], m = has('nav') ? last?.m : null;
  if (digit && !(m && (m.type === 'memory' || m.type === 'code'))) { $('calls').children[digit - 1]?.click(); return; }
  if (!has('nav')) return;
  if (c === 'KeyE' && team().can.nav.includes('boost')) send({ t: 'boost' });
  if (c === 'KeyF' && last?.gate) send({ t: 'open' });
  if (c === 'KeyR') send({ t: 'reset' });
  if (c === 'KeyC') scene?.toggleCam();
  if (!m) return;
  if (c === 'Space' && m.type === 'horn') act(1);
  if (c === 'Space' && m.type === 'timing') act(needle());
  if (m.type === 'arrows' && c.startsWith('Arrow')) act(c[5]);
  if (m.type === 'memory' && digit >= 1 && digit <= 4) act(digit - 1);
  if (m.type === 'code' && digit !== undefined) act(+digit);
});
addEventListener('keyup', e => down.delete(e.code));
$('boostBtn').onclick = e => { send({ t: 'boost' }); e.currentTarget.blur(); };
$('driftBtn').onpointerdown = e => { e.preventDefault(); $('driftBtn').setPointerCapture(e.pointerId); touch.drift = true; };
$('driftBtn').onpointerup = $('driftBtn').onpointercancel = $('driftBtn').onlostpointercapture = () => { touch.drift = false; };
$('gateBtn').onclick = e => { send({ t: 'open' }); e.currentTarget.blur(); };
$('mic').onclick = e => { toggleMic(); e.currentTarget.blur(); };
$('resetBtn').onclick = e => { send({ t: 'reset' }); e.currentTarget.blur(); };
$('camBtn').onclick = e => { scene?.toggleCam(); e.currentTarget.blur(); };
function mute() { initAudio(); $('mute').firstChild.textContent = toggleMute() ? '소리 켜기 ' : '소리 끄기 '; }
$('mute').onclick = e => { mute(); e.currentTarget.blur(); };
$('quit').onclick = async e => { e.currentTarget.blur(); if (replay) return closeReplay(); if (await ask('경기에서 나갈까요?', '팀원이 남은 역할을 이어받아야 해요. 이 경기로는 돌아올 수 없어요.', '나가기', '계속 달리기')) send({ t: 'leave' }); };
for (const k of ['thr', 'brk']) {
  const b = $(k);
  b.onpointerdown = e => { e.preventDefault(); b.setPointerCapture(e.pointerId); touch[k] = true; };
  b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => { touch[k] = false; };
}
// 핸들 자체는 돌지만 바깥 상자는 그대로라 중심을 상자에서 잰다
const angle = e => { const r = (booth ? $('grip') : $('wheel').parentElement).getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2); };
for (const h of [$('wheel'), $('grip')]) {
h.onpointerdown = e => { h.setPointerCapture(e.pointerId); drag = angle(e); };
h.onpointermove = e => { if (drag === null) return; const a = angle(e); wheel = Math.max(-1, Math.min(1, wheel + wrap(a - drag) / (MAXDEG * Math.PI / 180))); drag = a; };
h.onpointerup = h.onpointercancel = () => { drag = null; };
}

function inputs(dt, now) {
  const arrows = !has('nav');   // 시야까지 맡았으면 방향키는 미션용
  if (steers()) {
    const l = down.has('KeyA') || (arrows && down.has('ArrowLeft')), r = down.has('KeyD') || (arrows && down.has('ArrowRight'));
    if (drag === null) { const t = (r ? 1 : 0) - (l ? 1 : 0), rate = (t === 0 || t * wheel < 0 ? 3.2 : 1.5) * dt; wheel += Math.max(-rate, Math.min(rate, t - wheel)); }
    const deg = Math.round(wheel * MAXDEG), full = Math.abs(wheel) > 0.985;
    $('wheel').style.transform = `rotate(${wheel * MAXDEG}deg)`; $(booth ? 'grip' : 'wheel').setAttribute('aria-valuenow', deg);
    $('arcOn').setAttribute('d', arcPath(0, wheel * MAXDEG || 0.01, 110));
    txt($('angDir'), full ? (wheel < 0 ? '왼쪽 끝까지' : '오른쪽 끝까지') : deg === 0 ? '가운데' : deg < 0 ? '왼쪽' : '오른쪽'); txt($('angNum'), `${Math.abs(deg)}°`);
    $('steerPanel').classList.toggle('full', full); $('kA').classList.toggle('on', l); $('kD').classList.toggle('on', r);
    const v = +wheel.toFixed(3); if (v !== sentSteer && now - steerAt > 32) { sentSteer = v; steerAt = now; send({ t: 'steer', v }); }   // 초당 30회까지만
    // 미션에서 스페이스를 쓰는 네비게이터를 겸하면 Shift만 드리프트로 쓴다
    const shift = down.has('ShiftLeft') || down.has('ShiftRight'), busy = has('nav') && ['horn', 'timing'].includes(last?.m?.type);
    const on = touch.drift || (has('drive') ? down.has('Space') && !busy : shift || (arrows && down.has('Space')));
    if (on !== sentDrift) { sentDrift = on; send({ t: 'drift', on }); } $('driftBtn').classList.toggle('on', on);
  }
  if (drives()) {
    const thr = touch.thr || down.has('KeyW') || (arrows && down.has('ArrowUp')) ? 1 : 0, brk = touch.brk || down.has('KeyS') || (arrows && down.has('ArrowDown')) ? 1 : 0;
    const k = `${thr}${brk}`; if (k !== sentPedal) { sentPedal = k; send({ t: 'pedal', thr, brk }); }
    needleK += ((last?.kmh ?? 0) - needleK) * Math.min(1, dt * 9); const a = dialDeg(needleK);
    $('needle').setAttribute('transform', `rotate(${a.toFixed(1)})`); $('dialOn').setAttribute('d', arcPath(-125, a + 0.01, 98));
  }
}

// ---------- 지도 ----------
function drawMap(s) {
  const M = track.minimap, c = $('map').getContext('2d'), W = 360; c.clearRect(0, 0, W, W); c.lineJoin = c.lineCap = 'round';
  const line = (pts, closed, style, w, dash = []) => { c.beginPath(); pts.forEach(p => c.lineTo(p[0] * W, p[1] * W)); if (closed) c.closePath(); c.setLineDash(dash); c.strokeStyle = style; c.lineWidth = w; c.stroke(); c.setLineDash([]); };
  const dot = (p, r, f) => { c.beginPath(); c.arc(p[0] * W, p[1] * W, r, 0, 7); c.fillStyle = f; c.fill(); };
  M.shortcuts.forEach((l, i) => line(l, false, s.gates && !s.gates[i] ? '#8d97a3' : '#f36c32', 4, s.gates?.[i] ? [] : [8, 8])); line(M.main, M.closed, '#f5e8cd', 7);
  M.checkpoints.forEach((p, i) => dot(p, i === s.cp ? 9 : 6, i < s.cp ? '#5d7f6c' : '#9ed6b5'));
  M.blockers.forEach((p, i) => { if (!s.solved?.[i]) { c.fillStyle = '#f36c32'; c.fillRect(p[0] * W - 7, p[1] * W - 7, 14, 14); } });
  if (s.rival?.x !== undefined) { const p = M.to(s.rival.x, s.rival.z); dot(p, 11, '#15231f'); dot(p, 8, TEAM[1 - (info?.team ?? 0)].color); }
  const [x, y] = M.to(s.x, s.z); c.save(); c.translate(x * W, y * W); c.rotate(-s.h); c.beginPath(); c.moveTo(0, -17); c.lineTo(11, 13); c.lineTo(0, 7); c.lineTo(-11, 13); c.closePath(); c.fillStyle = '#f36c32'; c.strokeStyle = '#15231f'; c.lineWidth = 4; c.stroke(); c.fill(); c.restore();
}

// ---------- 리플레이 ----------
let closeReplay = () => {};
/** runs: [{ team, replay:[x,z,h,y], splits, events }]. 저장된 주행 경로를 그대로 다시 그린다 */
export function openReplay(mapId, runs, onclose) {
  prepare(mapId, ['nav'], runs[0].team, runs.length > 1 ? 'versus' : 'coop'); info = { team: runs[0].team, mode: 'replay', gameMode: 'TRIO' }; mine = ['nav'];
  const len = (Math.max(...runs.map(r => r.replay.length)) - 1) / 10;
  replay = { runs, t: 0, len, on: true, rate: 1, wait: true }; playing = true; const run_ = replay; ready().then(() => { run_.wait = false; }); // 차와 맵이 다 뜬 뒤에 돌린다
  $('game').className = 'nav replay'; $('mic').hidden = true;
  for (const id of ['mission', 'cover', 'bar2']) $(id).hidden = true; $('calls').replaceChildren(); $('heard').replaceChildren(); $('crew').replaceChildren(); txt($('big'), ''); txt($('tinfo'), ''); $('line').replaceChildren(); $('edge').classList.remove('on');
  txt($('attr'), track.data.attribution ? '© OpenStreetMap' : '');
  $('roleTag').replaceChildren(mark(), el('b', { textContent: '리플레이' })); delete $('roleTag').dataset.rank;
  const play = el('button', { textContent: '멈춤', onclick: () => { if (replay.t >= len) replay.t = 0; replay.on = !replay.on; txt(play, replay.on ? '멈춤' : '재생'); } });
  const seek = el('input', { type: 'range', min: 0, max: len, step: 0.1, value: 0, 'aria-label': '재생 위치', oninput: () => { replay.t = +seek.value; } });
  const rate = el('button', { textContent: '1배속', onclick: () => { replay.rate = { 1: 2, 2: 4, 4: 1 }[replay.rate]; txt(rate, `${replay.rate}배속`); } });
  replay.seek = seek; $('replaybar').replaceChildren(play, seek, rate, el('button', { textContent: '시점', onclick: () => scene?.toggleCam() })); $('replaybar').hidden = false;
  closeReplay = () => { stop(); $('game').classList.remove('replay'); $('replaybar').hidden = true; onclose(); };
}
function pose(run, t) {
  const tr = run.replay, i = Math.min(tr.length - 2, Math.floor(t * 10)), f = Math.min(1, t * 10 - i), a = tr[i], b = tr[i + 1], L = k => a[k] + (b[k] - a[k]) * f, dh = wrap(b[2] - a[2]), v = Math.hypot(b[0] - a[0], b[1] - a[1]) * 10, d = Math.max(0.3, v * 0.1);
  return { x: L(0), z: L(1), y: L(3), h: a[2] + dh * f, v: v > 90 ? 0 : v, steer: v > 1 ? Math.max(-1, Math.min(1, -dh * 10 / (v * 0.23))) : 0, brk: 0, grade: v > 1 ? Math.max(-0.3, Math.min(0.3, (b[3] - a[3]) / d)) : 0, air: false };
}
function playReplay(dt) {
  const R = replay; if (R.on && !R.wait) { R.t = Math.min(R.len, R.t + dt * R.rate); R.seek.value = R.t; }
  const run = R.runs[0], t = R.t, past = run.events.filter(e => e.t <= t), n = past.filter(e => e.type === 'solve').length, cp = run.splits.filter(x => x <= t).length;
  const s = { ...pose(run, t), time: t, phase: 'race', cp, solved: track.blockers.map((_, i) => i < n), hit: [] }; if (R.runs[1]) s.rival = pose(R.runs[1], t);
  scene.render(s, dt, { other: s.rival, otherColor: TEAM[R.runs[1]?.team ?? 1].color }); drawMap(s);
  txt($('clock'), fmt(t)); txt($('navkmh'), Math.round(s.v * 3.6)); txt($('tinfo'), `체크포인트 ${cp}/${track.checkpoints.length}`); txt($('surface'), '');
}

// ---------- 루프 ----------
function sample(now) {
  const T = now - offset - 70;   // 스냅샷 사이를 보간하기 위해 70ms 늦게 그린다
  let i = snaps.length - 1;
  while (i > 0 && snaps[i].T > T) i--;
  const a = snaps[i], b = snaps[i + 1];
  if (!b || !('x' in a) || !('x' in b)) return a;
  const f = Math.max(0, Math.min(1, (T - a.T) / (b.T - a.T || 1))), mix = (p, q) => { const o = { ...q, h: p.h + wrap(q.h - p.h) * f }, jump = Math.hypot(q.x - p.x, q.z - p.z) > 12; for (const k of ['x', 'y', 'z', 'v', 'steer', 'grade', 'time']) if (k in q && k in p) o[k] = jump ? q[k] : p[k] + (q[k] - p[k]) * f; return o; };
  const s = mix(a, b); if (a.rival?.x !== undefined && b.rival?.x !== undefined) s.rival = mix(a.rival, b.rival); return s;
}
let prev = performance.now(), gripT = 1, micT = 0;
(function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - prev) / 1000)); prev = now;
  if (!playing || document.body.dataset.screen !== 'game') return;
  if (replay) return scene && playReplay(dt);
  inputs(dt, now);
  if (has('nav') && scene && snaps.length) { const s = sample(now); if ('x' in s) { scene.render(s, dt, { trace: info.ghost, other: s.rival?.x !== undefined ? s.rival : undefined, otherColor: TEAM[1 - info.team].color }); drawMap(s); } }
  if (booth && last) {
    booth.render(last, { steer: wheel, thr: drives() ? +(sentPedal[0] ?? 0) : undefined, brk: drives() ? +(sentPedal[1] ?? 0) : undefined }, dt);
    if (steers() && (gripT += dt) > 0.5) { gripT = 0; const g = booth.grip(); if (g) Object.assign($('grip').style, { left: `${g.x - g.r}px`, top: `${g.y - g.r}px`, width: `${g.r * 2}px`, height: `${g.r * 2}px` }); }
  }
  if ((micT += dt) > 0.25) { micT = 0; for (const e of $('crew').querySelectorAll('[data-mic]')) { const m = S.room?.members.find(x => x.id === +e.dataset.mic), k = m ? voiceState(m) : 'off'; if (e.className !== `mic ${k}`) { e.className = `mic ${k}`; e.title = VOICE[k]; e.setAttribute('aria-label', VOICE[k]); } } }
  const n = $('mBody').querySelector('.gauge b'); if (n) n.style.left = `${needle() * 100}%`;
})(prev);
