// 경기 화면: 역할별 계기판, 입력, 미션, 3D 시야, 리플레이
import { wrap } from '/shared/track.js';
import { CALLS } from '/shared/calls.js';
import { createScene } from '../scene.js';
import { initAudio, engine, fx, toggleMute } from '../audio.js';
import { bgm } from '../bgm.js';
import { S, $, el, txt, fmt, fmt2, toast, ask, avatar, mark, ROLES, TEAM, getTrack, settings } from './ui.js';
import { createBooth } from '../booth.js';
import { toggleMic, micOn, voiceState, VOICE } from './voice.js';
import { ambience, engine, fx, hush, rolling } from '../audio.js';
import { mixer } from './mixer.js';
import * as effects from './effects.js';
import { blockersOf } from '/shared/missions.js';
import { DAMAGE } from '/shared/events.js';
import { ITEMS } from '/shared/items.js';
import { S, $, el, txt, fmt, fmt2, toast, ask, avatar, mark, ROLES, TEAM, modeOf, getTrack, mapOf, settings } from './ui.js';
import { send } from './net.js';

const KEYS = Object.keys(ROLES), team = () => modeOf(info?.gameMode), gearName = g => (g < 0 ? 'R' : `D${g}`), MAXDEG = 120;
const SURFACE = { broken: '갈라진 길', dirt: '흙길', sand: '모래', snow: '눈길', ice: '빙판', mud: '진흙', wood: '나무다리', water: '물' };
const KMH = 280, CUE = ['arrows', 'tune', 'balance'], WIRE = [['#e0402c', '빨강'], ['#2f7de0', '파랑'], ['#e9b62c', '노랑'], ['#3bb06a', '초록']]; // CUE: 방향키를 쓰는 미션
let ride = null, info = null, mine = [], snaps = [], offset = null, last = null, scene = null, booth = null, track = null, blocks = [], playing = false, shown = null, replay = null, spare = [];
const has = r => mine.includes(r) || (mine.includes('solo') && (r === 'nav' || r === 'drive')), sees = roles => roles.includes('nav') || roles.includes('solo'), steers = () => has('steer') || has('drive'), drives = () => has('pedal') || has('drive');
/** 미니맵: TRIO는 페달만, DUO는 네비게이터만 본다 */
const boosts = () => mine.some(r => team().can[r]?.includes('boost'));
const mapped = () => (info?.gameMode === 'TRIO' ? has('pedal') : has('nav'));

// ---------- 장면 ----------
/** 맵은 네비게이터만 만든다. 나머지 역할은 운전석이나 뒷바퀴만 있는 작은 장면을 쓴다. WebGL 컨텍스트가 섞이지 않게 캔버스를 매번 새로 단다 */
export function prepare(mapId, roles, teamIdx, mode, gameMode = 'TRIO', missions = null, car = null, items = null) {
  track = getTrack(mapId); ride = car ?? track.data.vehicleType; $('wheel').dataset.car = ride; blocks = blockersOf(track, missions); $('mission').dataset.map = mapId; clear();
  if (!roles.length) return;
  const c = el('canvas', { id: 'c' });
  backdrop(mapId);
  if (!sees(roles)) {
    const pedals = roles.includes('pedal') || roles.includes('drive'), kind = roles.includes('steer') || roles.includes('drive') ? 'cockpit' : 'wheel'; $('boothCanvas').replaceChildren(c);
    booth = createBooth(c, { kind, mapId, type: ride, color: mode === 'versus' ? TEAM[teamIdx].color : undefined, quality: settings.quality, motion: settings.motion, speed: pedals, pedals }); return;
  }
  $('canvas').replaceChildren(c);
  scene = createScene(c, track, { quality: settings.quality, motion: settings.motion, gates: !!modeOf(gameMode).gates, missions, items, vehicle: ride, color: mode === 'versus' ? TEAM[teamIdx].color : undefined });
}
function clear() { scene?.dispose(); booth?.dispose(); scene = booth = null; $('canvas').replaceChildren(); $('boothCanvas').replaceChildren(); }
export const trackVersion = mapId => getTrack(mapId).version;
export function stop() { bgm.stop(); playing = false; replay = null; engine(0, false); releaseAll(); scene?.dispose(); scene = null; $('canvas').replaceChildren(); snaps = []; info = null; mine = []; }
/** 장면의 텍스처와 모델이 준비될 때까지 */
export const ready = () => (scene ?? booth)?.ready ?? Promise.resolve();
export function stop() { playing = false; replay = null; hush(); releaseAll(); clear(); effects.clear(); curtain(false); snaps = []; info = null; mine = []; }
export const active = () => playing;

// ---------- 시작 / 재개 ----------
export function start(d, resumed = false) {
  const changed = d.roles.join() !== mine.join(), fresh = !info || info.matchId !== d.matchId;
  info = d; mine = d.roles; replay = null;
  const want = !mine.length ? '' : has('nav') ? 'map' : steers() ? 'cockpit' : 'wheel', now = scene ? 'map' : booth?.kind ?? '';
  const car = d.cars?.[d.team] ?? null;
  if (track?.id !== d.mapId || want !== now || (car && car !== ride) || (scene && blocks.map(b => b.type).join() !== blockersOf(track, d.missions).map(b => b.type).join()) || (changed && booth)) prepare(d.mapId, mine, d.team, d.mode, d.gameMode, d.missions, car, d.items);
  if (fresh || resumed) { snaps = []; last = null; offset = null; mKey = ''; $('mission').hidden = $('alarm').hidden = $('itemBtn').hidden = true; }
  if (fresh) { shown = null; curtain(false); blocked = false; if (!resumed) { wheel = 0; scene?.restart(); booth?.restart(); } txt($('big'), ''); }
  if (changed || resumed) releaseAll();
  playing = true; spare = [];
  if (['FINISHED', 'RESULT'].includes(S.room?.state)) bgm.stop(); else bgm.start(d.mapId, d.matchId);
  for (const r of KEYS) $('game').classList.toggle(r, has(r));
  for (const [k, v] of [['nav', has('nav')], ['steer', steers()], ['pedal', drives()], ['drive', has('drive')], ['booth', mine.length > 0 && !has('nav')], ['canboost', boosts()], ['duo', d.gameMode === 'DUO'], ['solo', has('nav') && steers() && drives()], ['hasmap', mapped()]]) $('game').classList.toggle(k, v);
  $('game').classList.toggle('versus', d.mode === 'versus'); $('game').classList.remove('replay');
  $('replaybar').hidden = true;
  txt($('attr'), track.data.attribution ? '© OpenStreetMap' : '');
  $('roleTag').replaceChildren(mark(), el('b', { textContent: mine.length === team().size ? (info.gameMode === 'SOLO' ? '솔로' : '모든 역할') : mine.map(r => ROLES[r].name).join(', ') || '관전' }), d.mode === 'versus' ? el('span', { className: `pill t${d.team}`, textContent: `${TEAM[d.team].name} 팀` }) : '');
  txt($('kDrift'), has('nav') && !has('drive') ? 'Shift' : '스페이스'); txt($('kBoost'), has('drive') ? 'Shift' : 'E'); $('mic').hidden = !S.room || S.room.mode === 'practice' || d.gameMode === 'SOLO';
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
// 글로 된 알림 대신 화면 전체의 효과와 소리로 알린다 (effects.js)
let blocked = false;
function event(e) {
  effects.show(e, track.id); if (e === 'tick' || e === 'miss') stamp(e === 'tick');
  fx(e);
  if (SAY[e]) toast(SAY[e]);
  if (e === 'checkpoint') { flash('f-cp', 800); const n = last.cp; toast(`체크포인트 ${n}/${track.checkpoints.length}, ${track.checkpoints[n - 1]?.name ?? ''}`); }
  if (e === 'mission' && !has('nav')) toast('앞이 막혔어요! 기어 담당이 미션 중');
  if (e === 'go') { txt($('big'), '출발!'); setTimeout(() => txt($('big'), ''), 900); }
  if (e === 'finish') { bgm.stop(); txt($('big'), '완주!'); flash('f-fin', 2500); }
  if (e === 'crash' || e === 'wall') { scene?.bump(e === 'crash' ? 1 : 0.5); flash('f-hit'); navigator.vibrate?.(e === 'crash' ? 300 : 120); }
  effects.show(e, track.id);
  if (e === 'mission') blocked = true; if (e === 'solve') blocked = false;
  if (e === 'go') { txt($('big'), 'GO'); setTimeout(() => txt($('big'), ''), 900); }
  if (e === 'finish') return curtain(true);
  const k = { crash: 1, wall: 0.5, blast: 1.3, avalanche: 1.1, rock: 1, robot: 0.5, fruit: 0.3, cone: 0.3, oil: 0.25, land: 0.4 }[e]; if (k) (scene ?? booth)?.bump(k);
  if (e === 'blast') { const s = last; if (s && 'x' in s) scene?.blast(s.x, s.y ?? 0, s.z); }
}
/** 완주 시네마틱: 계기판이 걷히고 결승선에서 카메라가 차를 따라간다 */
function curtain(on) {
  $('game').classList.toggle('cine', on); if (!on) return; effects.clear();
  $('mission').hidden = true; txt($('big'), ''); (scene ?? booth)?.finish();
  const crewmates = S.room?.members.filter(m => S.room.teams === 1 || m.team === info.team) ?? [], m = mapOf(track.id);
  $('cineBox').replaceChildren(el('small', { textContent: m.name }), el('b', { className: 'num', textContent: fmt2(last?.time ?? 0) }), el('ul', {}, crewmates.map(p => el('li', {}, avatar(p.avatar), el('span', { textContent: p.nickname }), el('i', { textContent: p.roles.map(r => ROLES[r]?.name).join(' · ') })))));
}

// ---------- 계기판 ----------
const tanks = document.querySelectorAll('#game .tank i'), slots = document.querySelectorAll('#game .slots');
const scale = (e, axis, v) => { e.style.transform = `scale${axis}(${v})`; };
/** 눌린 정도(0~1)에 맞는 그림 한 칸. 페달과 핸드브레이크는 8칸짜리 렌더링 그림이다 */
const frame = (e, v) => { const k = `${Math.round(Math.max(0, Math.min(1, v)) * 7) / 7 * 100}% 0`; if (e.dataset.k !== k) { e.dataset.k = k; e.style.backgroundPosition = k; } };
const pol = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return [Math.cos(a) * r, Math.sin(a) * r].map(v => +v.toFixed(1)); };
const arcPath = (a, b, r) => { if (a > b) [a, b] = [b, a]; return `M${pol(a, r)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${pol(b, r)}`; };
const dialDeg = k => -125 + Math.min(1, k / KMH) * 250;
$('dial').innerHTML = `<defs><linearGradient id="ndl" x1="0" x2="1"><stop offset="0" stop-color="#ff8a4a"/><stop offset=".5" stop-color="#ff5a1c"/><stop offset=".52" stop-color="#b83208"/><stop offset="1" stop-color="#d8430f"/></linearGradient><radialGradient id="hubg" cx=".4" cy=".35"><stop offset="0" stop-color="#5a5f66"/><stop offset="1" stop-color="#121417"/></radialGradient></defs><path d="${arcPath(dialDeg(200), 125, 94)}" fill="none" stroke="#c8381c" stroke-width="4"/><path id="dialOn" fill="none" stroke="#ff7a33" stroke-opacity=".55" stroke-width="3"/>${Array.from({ length: 29 }, (_, i) => { const big = i % 2 === 0, a = dialDeg(i * 10), [x, y] = pol(a, 88), [u, v] = pol(a, big ? 76 : 82), [p, q] = pol(a, 60); return `<path d="M${x} ${y}L${u} ${v}" stroke="var(--cream)" stroke-width="${big ? 2.6 : 1.2}"/>${i % 4 === 0 ? `<text x="${p}" y="${q + 4}" class="num">${i * 10}</text>` : ''}`; }).join('')}<g id="needle"><path d="M-3.4 20L-1 -82L1 -82L3.4 20Z" fill="url(#ndl)"/></g><circle r="12" fill="url(#hubg)" stroke="#000" stroke-width="1"/>`;
$('arcBg').setAttribute('d', arcPath(-MAXDEG, MAXDEG, 110)); $('arcEnds').setAttribute('d', [-MAXDEG, 0, MAXDEG].map(a => `M${pol(a, 102)}L${pol(a, 119)}`).join(''));
let needleK = 0;

function hud(d) {
  if (d.phase === 'finished' || d.forfeit) bgm.stop();
  if (d.phase === 'countdown') { const n = Math.ceil(d.cd); if (n !== shown && n > 0) { shown = n; txt($('big'), n); fx('count'); } }
  engine(d.rpm, d.phase !== 'finished', drives() ? d.thr : undefined, d.boost);
  const left = d.limit - d.clock, low = info.mode === 'versus' && left < 60;
  txt($('clock'), fmt(d.time)); const N = track.checkpoints.length;
  $('myCar').style.left = `${d.ratio * 100}%`; $('line').querySelectorAll('.cp').forEach((c, i) => c.classList.toggle('on', i < d.cp));
  if (d.rival) $('rivalCar').style.left = `${d.rival.ratio * 100}%`;
  txt($('tinfo'), `체크포인트 ${d.cp}/${N}, 진행 ${Math.round(d.ratio * 100)}%${d.rival ? `, 상대 ${d.rival.cp}/${N}` : ''}`);
  if (booth && N > 1 && d.cp >= N - 1 && d.phase === 'race') booth.prepare(); // 완주 장면을 미리 준비한다
  if (d.rank) $('roleTag').dataset.rank = `${d.rank}위`; else delete $('roleTag').dataset.rank;
  const msg = d.phase === 'finished' ? (d.rival && !d.rival.done && !d.rival.out ? '완주했어요. 상대 팀을 기다려요.' : '') : d.forfeit ? '팀 전원이 나가 기권 처리됐어요.' : d.hold > 0 ? `${d.fixing ? '응급 수리' : '복귀'} 중, ${Math.ceil(d.hold)}초` : d.rival?.done ? `상대가 ${fmt2(d.rival.time)}에 완주! ${Math.ceil(d.grace ?? 0)}초 안에 들어오세요` : low && d.phase === 'race' ? `남은 시간 ${Math.ceil(left)}초` : d.wrong ? '반대 방향이에요' : blocked && !has('nav') ? '앞이 막혔어요 · 네비게이터가 미션 중' : '';
  $('bar2').hidden = !msg; txt($('bar2'), msg);
  if ('gauge' in d) {
    $('boostBtn').style.setProperty('--g', d.boost > 0 ? d.boost / 2.2 : d.boosts > 1 ? 1 : d.gauge);
    for (const t of tanks) t.style.transform = `scaleX(${d.boost > 0 ? d.boost / 2.2 : d.boosts > 1 ? 1 : d.gauge})`;
    for (const s of slots) [...s.children].forEach((b, i) => b.classList.toggle('on', i < d.boosts));
    const g = $('game').classList; g.toggle('drifting', !!d.drift); g.toggle('boosting', d.boost > 0); g.toggle('charged', d.boosts > 0);
  }
  if (has('nav') && 'x' in d) {
    txt($('navkmh'), d.kmh);
    $('edge').classList.toggle('on', !!d.off); txt($('surface'), d.off ? '도로 밖' : SURFACE[d.surface] ?? '');
    mission(d.m); itemSlot(d); alarm(d.hz); health(d.dmg, d.fixing);
    const G = d.gate; $('gateBtn').hidden = !G; if (G) txt($('gateDist'), `${G.dist} m`);
    if (d.gates && !has('drive')) { scale($('dThr'), 'X', d.thr); scale($('dBrk'), 'X', d.brkp); $('dSteer').style.left = `${50 + d.steer * 46}%`; txt($('dState'), d.boost > 0 ? '부스터' : d.drift ? '드리프트' : d.brkp > 0.1 ? '브레이크' : d.thr > 0.1 ? '가속' : '대기'); }
  }
  if (steers()) { $('game').classList.toggle('rough', !!(d.rough || d.offL || d.offR)); $('offL').classList.toggle('on', !!d.offL); $('offR').classList.toggle('on', !!d.offR); $('steerPanel').classList.toggle('slip', !!d.oil); secret($('codeA'), has('drive') ? '암호' : '암호 앞 두 자리', has('drive') && d.codeA ? d.codeA + d.codeB : d.codeA); }
  if (drives() && 'thr' in d) {
    txt($('kmh'), d.kmh); txt($('pGear'), gearName(d.gear));
    scale($('rpm').firstChild, 'X', Math.min(1, d.rpm)); $('rpm').classList.toggle('red', d.rpm > 0.82);
    txt($('rpmNote'), d.gear < 0 ? '후진 중이에요. 악셀을 밟으면 다시 전진해요' : d.boost > 0 ? '부스터! 악셀을 계속 밟으세요' : d.drift ? '드리프트 중. 악셀을 밟아 속도를 지키세요' : '');
    for (const [k, v] of [['thr', d.thr], ['brk', d.brkp]]) { frame($(k).firstChild, v); txt($(k).lastChild, `${Math.round(v * 100)}%`); $(k).classList.toggle('on', v > 0.05); }
    secret($('codeB'), '암호 뒤 두 자리', has('drive') ? undefined : d.codeB);
  }
}
function secret(e, label, code) {
  if (e.dataset.code === (code ?? '')) return;
  e.dataset.code = code ?? '';
  e.replaceChildren(...(code && has('nav') ? [`${label} `, el('b', { className: 'num', textContent: code })] : code ? [`${label}. 네비게이터에게 불러 주세요`, el('b', { className: 'num', textContent: code }), el('button', { textContent: '화면에 띄워 주기', onclick: () => send({ t: 'call', i: 'code' }) })] : []));
}

// ---------- 맵 이벤트 경고와 차량 상태 ----------
const SIGN = { // 삼각 표지 안에 들어가는 그림. 글 대신 모양으로 무엇이 오는지 알린다
  avalanche: '<path d="M22 66 46 30l10 13 7-9 15 32z"/><circle cx="36" cy="27" r="5"/><circle cx="27" cy="38" r="4"/><circle cx="25" cy="51" r="5"/>',
  fruit: '<path d="M29 33c4 22 18 33 42 30-3 7-11 10-20 9-16-2-25-18-25-36z"/><circle cx="62" cy="40" r="7"/>',
  rock: '<path d="M38 24l14-3 9 9-4 13-15 2-8-9z"/><path d="M30 58l10-5 8 5-1 10H29zM56 55l11-2 6 8-4 7H56z"/>',
  robot: '<rect x="33" y="33" width="34" height="25" rx="6"/><path d="M62 33V21h3v12z"/><circle cx="41" cy="63" r="6"/><circle cx="59" cy="63" r="6"/>',
};
const PACK = { // 아이템 그림
  shield: '<path d="M24 5 41 11v12c0 11-7 17-17 21C14 40 7 34 7 23V11z"/><path class="cut" d="m16 24 6 6 11-13"/>', boost: '<path d="M27 3 9 27h12l-3 18 21-26H26z"/>', repair: '<path d="M43 12a11 11 0 0 1-15 12L14 42a5 5 0 0 1-8-7l16-15A11 11 0 0 1 35 5l-7 8 1 6 6 1z"/>',
  sweep: '<path d="M31 4h5l-7 21h-5zM12 26h24l5 17H7z"/><path class="cut" d="M15 42v-8m8 8v-8m9 8v-8"/>', hint: '<path d="M24 4a14 14 0 0 0-8 25v5h16v-5A14 14 0 0 0 24 4zM17 37h14v3l-4 4h-6l-4-4z"/>', ink: '<path d="M24 4c6 10 14 16 14 25a14 14 0 0 1-28 0C10 20 18 14 24 4z"/><path class="cut" d="M16 30a8 8 0 0 0 7 7"/>',
};
/** 들고 있는 아이템. 비어 있으면 빈 칸만 보인다 */
function itemSlot(d) {
  const e = $('itemBtn'), on = 'item' in d; e.hidden = !on || d.phase === 'finished'; if (!on) return; const k = `${d.item}|${d.hinted}`; e.style.setProperty('--k', d.shield > 0 ? d.shield / 5 : 0); e.classList.toggle('live', d.shield > 0);
  if (e.dataset.k === k) return; e.dataset.k = k; e.disabled = !d.item; const I = ITEMS[d.item]; e.classList.toggle('full', !!I); e.classList.toggle('hinted', !!d.hinted); e.title = I?.help ?? ''; e.setAttribute('aria-label', I ? `아이템 쓰기: ${I.name}. ${I.help}` : '가진 아이템 없음');
  e.innerHTML = `<i><svg viewBox="0 0 48 48" aria-hidden="true">${PACK[d.item] ?? ''}</svg></i><strong>${I?.name ?? '아이템'}</strong><kbd>Q</kbd>`;
}
let hzKey = '';
/** 경고: 표지판 그림, 도로 단면에서 비어 있는 쪽, 위험해지기까지 줄어드는 테두리 */
function alarm(h) {
  const e = $('alarm'), on = !!h && h.t < 12 && track && last.prog < h.s + h.len; e.hidden = !on; if (!on) { hzKey = ''; return; }
  if (hzKey !== `${h.i}`) {
    hzKey = `${h.i}`; const lanes = h.type === 'fruit' || h.type === 'rock'; e.className = h.type;
    e.setAttribute('aria-label', { avalanche: '눈사태', fruit: '원숭이가 과일을 던져요', rock: '낙석', robot: '배달 로봇 행렬' }[h.type]);
    e.innerHTML = `<svg viewBox="0 0 100 92" aria-hidden="true"><path class="tri" d="M50 5 96 86H4z"/><g transform="translate(18 27) scale(.64)">${SIGN[h.type]}</g></svg><div class="lanes" aria-hidden="true">${lanes ? [-1, 0, 1].map(k => `<i class="${k === h.lane ? 'safe' : 'bad'}">${k === h.lane ? '▲' : '✕'}</i>`).join('') : `<i class="flow ${h.side < 0 ? 'rev' : ''}">${'›'.repeat(5)}</i>`}</div>`;
  }
  e.classList.toggle('now', h.t > 2.5);
}
function health(v = 0, fixing = false) {
  const e = $('health'), k = fixing ? 'fix' : v >= DAMAGE.limp ? 'bad' : v >= 25 ? 'mid' : 'ok'; if (e.dataset.v === `${v}${k}`) return; e.dataset.v = `${v}${k}`; e.className = k;
  e.style.setProperty('--hp', fixing ? 1 : (100 - v) / 100); e.setAttribute('aria-label', `차량 상태 ${100 - v}%`);
}

// ---------- 미션 ----------
const ARROW = { L: '←', U: '↑', R: '→', D: '↓' };
const HELP = {
  horn: '스페이스를 연타해 경적을 울리세요. 쉬면 줄어들어요.', arrows: '방향키를 순서대로 누르세요. 틀리면 처음부터예요.', timing: '바늘이 색칠된 구간에 있을 때 스페이스. 세 번 맞추면 열려요.',
  quiz: '맞는 답의 숫자 키를 누르세요. 세 문제를 맞히면 열려요.', wires: '위에 적힌 색 순서대로 전선의 숫자 키를 눌러 자르세요.', whack: '빛나는 칸의 숫자 키를 재빨리 누르세요.', tune: '← → 로 주파수를 돌려 신호가 가장 셀 때 스페이스. 두 번 맞추면 꺼져요.', balance: '← → 를 톡톡 눌러 바늘을 가운데에 붙잡아 두세요.',
  memory: '켜지는 순서를 외웠다가 숫자 키 1~4로 똑같이 누르세요.', code: '암호 네 자리. 앞 두 자리는 핸들, 뒤 두 자리는 페달이 알아요. 물어보세요.',
};
const helpOf = t => (t === 'code' && info.gameMode === 'SOLO' ? '아래에 적힌 암호 네 자리를 숫자 키로 누르세요.' : t === 'code' && info.gameMode === 'DUO' ? '암호 네 자리는 운전자가 알아요. 물어보세요.' : HELP[t]);
const needle = () => { const p = (performance.now() / 1500) % 2; return p < 1 ? p : 2 - p; };
const act = v => send({ t: 'act', v });
const key = (label, v, cls = '') => el('button', { type: 'button', textContent: label, className: cls, onpointerdown: e => { e.preventDefault(); act(typeof v === 'function' ? v() : v); } });
let mKey = '', ink = {};
/** 맞으면 ✓가 튀어 오르고, 틀리면 ✕가 흔들린다. 색을 구분하기 어려워도 모양과 움직임으로 알 수 있다 */
function stamp(ok) { const e = $('mMark'); txt(e, ok ? '✓' : '✕'); e.className = ''; void e.offsetWidth; e.className = ok ? 'ok' : 'bad'; }
function mission(m) {
  $('mission').hidden = !m;
  if (!m) { mKey = ''; return; }
  txt($('mDist'), `${m.dist} m`); $('mission').classList.toggle('lock', m.lock);
  const fresh = `${m.i}${m.q ?? ''}${m.wires ?? ''}`;
  if (mKey !== fresh) {
    const st = getComputedStyle($('mission')); ink = Object.fromEntries(['well', 'line', 'wave', 'ok'].map(k => [k, st.getPropertyValue(`--m-${k}`).trim()]));
    mKey = fresh; $('mission').dataset.type = m.type; txt($('mTitle'), blocks[m.i].title); txt($('mHelp'), blocks[m.i].help ?? helpOf(m.type));
    const seq = n => el('div', { className: 'seq' }, Array.from({ length: n }, () => el('i')));
    const pad = (c, ...k) => el('div', { className: `pad ${c}` }, k);
    $('mBody').replaceChildren(...{
      horn: () => [el('div', { className: 'gauge' }, el('i')), key('빵! (스페이스)', 1, 'wide')],
      timing: () => [el('div', { className: 'gauge' }, el('i'), el('b')), seq(m.goal), key('지금! (스페이스)', needle, 'wide')],
      arrows: () => [seq(m.seq?.length), pad('', ...'LUDR'.split('').map(k => key(ARROW[k], k)))],
      memory: () => [seq(m.goal), pad('sig', ...[0, 1, 2, 3].map(k => key(k + 1, k)))],
      code: () => [seq(4), pad('ten', ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(k => key(k, k)))],
      quiz: () => [el('p', { className: 'ask', textContent: m.q }), el('div', { className: 'opts' }, m.opts.map((o, k) => { const b = key('', k); b.append(el('kbd', { textContent: k + 1 }), ` ${o}`); return b; })), seq(m.goal)],
      wires: () => [el('ol', { className: 'order' }, m.order.map(c => el('li', { style: `--w:${WIRE[c][0]}`, textContent: WIRE[c][1] }))), el('div', { className: 'wires' }, m.wires.map((c, k) => { const b = key('', k); b.style.setProperty('--w', WIRE[c][0]); b.setAttribute('aria-label', `${k + 1}번 ${WIRE[c][1]} 전선`); b.append(el('i'), el('small', { textContent: WIRE[c][1] }), el('kbd', { textContent: k + 1 })); return b; }))],
      whack: () => [el('div', { className: 'gauge' }, el('i')), el('div', { className: 'pad hit' }, [0, 1, 2, 3, 4, 5].map(k => key(k + 1, k)))],
      tune: () => [el('canvas', { className: 'scope', width: 420, height: 92 }), el('div', { className: 'band' }, el('i')), el('div', { className: 'pad' }, key('◀', 'L'), key('맞추기 (스페이스)', 'U'), key('▶', 'R')), seq(m.goal)],
      balance: () => [el('div', { className: 'level2' }, el('b'), el('i')), el('div', { className: 'gauge' }, el('i')), el('div', { className: 'pad' }, key('◀ 왼쪽', 'L'), key('오른쪽 ▶', 'R'))],
    }[m.type]());
  }
  const B = $('mBody'); const bar = B.querySelector('.gauge i');
  if (m.type === 'horn' || m.type === 'whack') bar.style.width = `${m.n / m.goal * 100}%`;
  if (m.type === 'whack') [...B.querySelector('.hit').children].forEach((b, i) => b.classList.toggle('lit', i === m.cell));
  if (m.type === 'wires') { const cut = m.order.slice(0, m.n); [...B.querySelector('.wires').children].forEach((b, i) => b.classList.toggle('cut', cut.includes(m.wires[i]))); [...B.querySelector('.order').children].forEach((l, i) => { l.className = i < m.n ? 'done' : i === m.n ? 'now' : ''; }); }
  if (m.type === 'tune') { B.querySelector('.band i').style.left = `${m.pos * 100}%`; B.querySelector('.band').classList.toggle('ok', !!m.ok); scope(B.querySelector('.scope'), m); }
  if (m.type === 'balance') { bar.style.width = `${m.n * 100}%`; const z = B.querySelector('.level2'); z.style.setProperty('--z', m.zone); z.querySelector('i').style.left = `${50 + m.x * 50}%`; z.classList.toggle('ok', Math.abs(m.x) < m.zone); }
  if (m.type === 'timing') { bar.style.left = `${(m.zone - m.width / 2) * 100}%`; bar.style.width = `${m.width * 100}%`; }
  B.querySelectorAll('.seq i').forEach((e, i) => { txt(e, m.type === 'arrows' ? ARROW[m.seq[i]] : i < m.n ? '✓' : m.type === 'code' ? '?' : ''); e.className = i < m.n ? 'done' : i === m.n && !m.showing ? 'now' : ''; });
  if (m.type === 'memory') { const p = B.querySelector('.pad'); p.classList.toggle('ready', !m.showing); [...p.children].forEach((b, i) => b.classList.toggle('lit', m.lit === i)); }
}

function scope(cv, m) { // 잡음 속에 묻힌 파형이 가까워질수록 또렷해진다
  const c = cv.getContext('2d'), W = cv.width, H = cv.height, t = performance.now() / 1000, k = m.sig; c.fillStyle = ink.well; c.fillRect(0, 0, W, H); c.strokeStyle = ink.line; c.lineWidth = 1; c.beginPath(); for (let x = 0; x <= W; x += 30) { c.moveTo(x, 0); c.lineTo(x, H); } for (let y = 1; y < H; y += 30) { c.moveTo(0, y); c.lineTo(W, y); } c.stroke();
  c.strokeStyle = m.ok ? ink.ok : ink.wave; c.lineWidth = 2.5; c.beginPath(); for (let x = 0; x <= W; x += 3) c.lineTo(x, H / 2 + Math.sin(x * 0.07 + t * 9) * H * 0.38 * k * k + (Math.random() - 0.5) * H * 0.75 * (1 - k)); c.stroke();
}

// ---------- 입력 ----------
const down = new Set(), touch = { thr: false, brk: false, drift: false };
let heldAt = 0, lever = 0, wheel = 0, drag = null, sentSteer = null, sentPedal = '', sentDrift = false, steerAt = 0;
function releaseAll() { down.clear(); touch.thr = touch.brk = touch.drift = false; drag = null; sentSteer = null; sentPedal = ''; sentDrift = null; }
// 창을 벗어나면 화면 갱신이 멈출 수 있으므로 그 자리에서 바로 놓는다
function letGo() { releaseAll(); if (!playing || replay) return; if (steers()) { wheel = 0; send({ t: 'steer', v: 0 }); send({ t: 'drift', on: false }); } if (drives()) send({ t: 'pedal', thr: 0, brk: 0 }); }
addEventListener('blur', letGo); document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); });
addEventListener('keydown', e => {
  if (!playing || replay || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
  const c = e.code;
  if (/^(Arrow|Space)/.test(c)) e.preventDefault();
  if (e.repeat) { if (has('nav') && last?.m?.type === 'tune' && /^Arrow[LR]/.test(c) && e.timeStamp - heldAt > 55) { heldAt = e.timeStamp; act(c[5]); } return; }
  down.add(c);
  if ($('game').classList.contains('cine')) return;
  if (c === 'KeyM') return mute();
  if (c === 'KeyV') return $('mic').click();
  if (has('drive') && /^Shift/.test(c)) return send({ t: 'boost' });
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(c)?.[1], m = has('nav') ? last?.m : null;
  if (digit && !(m && ['memory', 'code', 'quiz', 'wires', 'whack'].includes(m.type))) { $('calls').children[digit - 1]?.click(); return; }
  if (!has('nav')) return;
  if (c === 'KeyE' && boosts()) send({ t: 'boost' });
  if (c === 'KeyQ' && last?.item) send({ t: 'item' });
  if (c === 'KeyF' && last?.gate) send({ t: 'open' });
  if (c === 'KeyR') send({ t: 'reset' });
  if (c === 'KeyC') scene?.toggleCam();
  if (!m) return;
  if (c === 'Space' && m.type === 'horn') act(1);
  if (c === 'Space' && m.type === 'timing') act(needle());
  if (c === 'Space' && m.type === 'tune') act('U');
  if (m.type === 'arrows' && c.startsWith('Arrow')) act(c[5]);
  if ((m.type === 'tune' || m.type === 'balance') && /^Arrow[LR]/.test(c)) act(c[5]);
  if ((m.type === 'quiz' || m.type === 'wires') && digit >= 1 && digit <= 4) act(digit - 1);
  if (m.type === 'whack' && digit >= 1 && digit <= 6) act(digit - 1);
  if (m.type === 'memory' && digit >= 1 && digit <= 4) act(digit - 1);
  if (m.type === 'code' && digit !== undefined) act(+digit);
});
addEventListener('keyup', e => down.delete(e.code));
$('boostBtn').onclick = e => { send({ t: 'boost' }); e.currentTarget.blur(); };
$('driftBtn').onpointerdown = e => { e.preventDefault(); $('driftBtn').setPointerCapture(e.pointerId); touch.drift = true; };
$('driftBtn').onpointerup = $('driftBtn').onpointercancel = $('driftBtn').onlostpointercapture = () => { touch.drift = false; };
$('gateBtn').onclick = e => { send({ t: 'open' }); e.currentTarget.blur(); };
$('itemBtn').onclick = e => { send({ t: 'item' }); e.currentTarget.blur(); };
$('mic').onclick = e => { toggleMic(); e.currentTarget.blur(); };
$('resetBtn').onclick = e => { send({ t: 'reset' }); e.currentTarget.blur(); };
$('camBtn').onclick = e => { scene?.toggleCam(); e.currentTarget.blur(); };
function mute() { $('mute').click(); }
$('mixbox').replaceChildren(mixer({ mute: true })); $('sound').onclick = e => { $('mixbox').hidden = !$('mixbox').hidden; $('sound').setAttribute('aria-expanded', String(!$('mixbox').hidden)); e.currentTarget.blur(); };
addEventListener('pointerdown', e => { if (!$('mixbox').hidden && !e.target.closest('#mixbox,#sound')) { $('mixbox').hidden = true; $('sound').setAttribute('aria-expanded', 'false'); } });
// 화면을 끌면 시점이 돌고, 휠로 거리를 바꾼다. 두 번 누르면 처음 시점으로 돌아온다
for (const box of [$('canvas'), $('boothCanvas')]) {
  let at = null; const cam = () => scene ?? booth; box.style.touchAction = 'none';
  box.onpointerdown = e => { at = [e.clientX, e.clientY]; box.setPointerCapture(e.pointerId); box.classList.add('held'); };
  box.onpointermove = e => { if (!at) return; cam()?.look(e.clientX - at[0], e.clientY - at[1]); at = [e.clientX, e.clientY]; };
  box.onpointerup = box.onpointercancel = () => { at = null; box.classList.remove('held'); cam()?.lookEnd(); }; box.ondblclick = () => cam()?.resetLook();
  box.addEventListener('wheel', e => { e.preventDefault(); cam()?.zoom(e.deltaY); }, { passive: false });
}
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
  const arrows = !has('nav') || !CUE.includes(last?.m?.type);   // 방향키를 쓰는 미션이 떠 있는 동안만 운전에 쓰지 않는다
  if (steers()) {
    const l = down.has('KeyA') || (arrows && down.has('ArrowLeft')), r = down.has('KeyD') || (arrows && down.has('ArrowRight'));
    if (drag === null) { const t = (r ? 1 : 0) - (l ? 1 : 0), rate = (t === 0 || t * wheel < 0 ? 7 : 3.6) * dt; wheel += Math.max(-rate, Math.min(rate, t - wheel)); }
    const deg = Math.round(wheel * MAXDEG), full = Math.abs(wheel) > 0.985;
    $('wheel').style.transform = `rotate(${wheel * MAXDEG}deg)`; $(booth ? 'grip' : 'wheel').setAttribute('aria-valuenow', deg);
    $('arcOn').setAttribute('d', arcPath(0, wheel * MAXDEG || 0.01, 110));
    txt($('angDir'), full ? (wheel < 0 ? '왼쪽 끝까지' : '오른쪽 끝까지') : deg === 0 ? '가운데' : deg < 0 ? '왼쪽' : '오른쪽'); txt($('angNum'), `${Math.abs(deg)}°`);
    $('steerPanel').classList.toggle('full', full); $('kA').classList.toggle('on', l); $('kD').classList.toggle('on', r);
    const v = +wheel.toFixed(3); if (v !== sentSteer && now - steerAt > 32) { sentSteer = v; steerAt = now; send({ t: 'steer', v }); }   // 초당 30회까지만
    // 미션에서 스페이스를 쓰는 네비게이터를 겸하면 Shift만 드리프트로 쓴다
    const shift = down.has('ShiftLeft') || down.has('ShiftRight'), busy = has('nav') && ['horn', 'timing', 'tune'].includes(last?.m?.type);
    const on = touch.drift || (has('drive') ? down.has('Space') && !busy : shift || (arrows && down.has('Space')));
    if (on !== sentDrift) { sentDrift = on; send({ t: 'drift', on }); } $('driftBtn').classList.toggle('on', on); lever += ((on ? 1 : 0) - lever) * Math.min(1, dt * 16); frame($('driftBtn').firstElementChild, lever);
  }
  if (drives()) {
    const thr = touch.thr || down.has('KeyW') || (arrows && down.has('ArrowUp')) ? 1 : 0, brk = touch.brk || down.has('KeyS') || (arrows && down.has('ArrowDown')) ? 1 : 0;
    const k = `${thr}${brk}`; if (k !== sentPedal) { sentPedal = k; send({ t: 'pedal', thr, brk }); }
    needleK += ((last?.kmh ?? 0) - needleK) * Math.min(1, dt * 9); const a = dialDeg(needleK);
    $('needle').setAttribute('transform', `rotate(${a.toFixed(1)})`); $('dialOn').setAttribute('d', arcPath(-125, a + 0.01, 98));
  }
}

// ---------- 지도 ----------
// 배경은 게임 맵을 위에서 찍은 그림이다 (img/map). 지름길과 장애물은 표시하지 않는다
const photo = new Image(); let spot = null;
function backdrop(id) { const src = new URL(`../img/map/${id}.webp`, import.meta.url).href; if (photo.src !== src) photo.src = src; spot = null; }
function drawMap(s) {
  const M = track.minimap, c = $('map').getContext('2d'), W = 480; c.clearRect(0, 0, W, W); if (photo.complete && photo.naturalWidth) c.drawImage(photo, 0, 0, W, W); c.lineJoin = c.lineCap = 'round';
  const line = (style, w) => { c.beginPath(); M.main.forEach(p => c.lineTo(p[0] * W, p[1] * W)); if (M.closed) c.closePath(); c.strokeStyle = style; c.lineWidth = w; c.stroke(); };
  const dot = (p, r, f) => { c.beginPath(); c.arc(p[0] * W, p[1] * W, r, 0, 7); c.fillStyle = f; c.fill(); };
  line('#0a0c0fd0', 13); line('#f7f3ea', 7);
  M.checkpoints.forEach((p, i) => { dot(p, i === s.cp ? 12 : 8, '#0a0c0f'); dot(p, i === s.cp ? 8.5 : 5, i < s.cp ? '#6f7780' : i === s.cp ? '#ff6b2c' : '#dfe4e8'); });
  const f = M.to(...(({ x, z }) => [x, z])(track.at(0, track.finish))); c.save(); c.translate(f[0] * W, f[1] * W); for (let i = 0; i < 9; i++) { c.fillStyle = i % 2 ? '#fff' : '#0a0c0f'; c.fillRect((i % 3) * 6 - 9, Math.floor(i / 3) * 6 - 9, 6, 6); } c.restore();
  if (s.rival?.x !== undefined) { const p = M.to(s.rival.x, s.rival.z); dot(p, 13, '#0a0c0f'); dot(p, 9.5, TEAM[1 - (info?.team ?? 0)].color); }
  const [x, y] = M.to(s.x, s.z); c.save(); c.translate(x * W, y * W); c.rotate(-s.h); c.beginPath(); c.moveTo(0, -23); c.lineTo(15, 17); c.lineTo(0, 9); c.lineTo(-15, 17); c.closePath(); c.fillStyle = '#ff6b2c'; c.strokeStyle = '#fff'; c.lineWidth = 4; c.shadowColor = '#000'; c.shadowBlur = 10; c.stroke(); c.shadowBlur = 0; c.fill(); c.restore();
}
/** 도로 화면이 없는 페달에게는 서버가 위치만 준다. 드문드문 오는 값을 부드럽게 잇는다 */
function pedalMap(d, dt) { spot ??= { x: d.x, z: d.z, h: d.h }; const k = Math.hypot(d.x - spot.x, d.z - spot.z) > 25 ? 1 : Math.min(1, dt * 9); spot.x += (d.x - spot.x) * k; spot.z += (d.z - spot.z) * k; spot.h += wrap(d.h - spot.h) * k; drawMap({ ...spot, cp: d.cp, rival: d.rival }); }

// ---------- 리플레이 ----------
let closeReplay = () => {};
/** runs: [{ team, replay:[x,z,h,y], splits, events }]. 저장된 주행 경로를 그대로 다시 그린다 */
export function openReplay(mapId, runs, onclose) {
  prepare(mapId, ['nav'], runs[0].team, runs.length > 1 ? 'versus' : 'coop', 'TRIO', runs[0].missions, runs[0].vehicle, runs[0].items); /* 그 경기에 놓였던 배치 그대로 */ info = { team: runs[0].team, mode: 'replay', gameMode: 'TRIO' }; mine = ['nav'];
  const len = (Math.max(...runs.map(r => r.replay.length)) - 1) / 10;
  replay = { runs, t: 0, len, on: true, rate: 1, wait: true }; playing = true; const run_ = replay; ready().then(() => { run_.wait = false; }); // 차와 맵이 다 뜬 뒤에 돌린다
  $('game').className = 'nav replay hasmap'; effects.clear(); $('mic').hidden = true;
  for (const id of ['mission', 'itemBtn', 'alarm', 'cover', 'bar2']) $(id).hidden = true; $('calls').replaceChildren(); $('heard').replaceChildren(); $('crew').replaceChildren(); txt($('big'), ''); txt($('tinfo'), ''); $('line').replaceChildren(); $('edge').classList.remove('on');
  txt($('attr'), track.data.attribution ? '© OpenStreetMap' : '');
  $('roleTag').replaceChildren(mark(), el('b', { textContent: '리플레이' })); delete $('roleTag').dataset.rank;
  const play = el('button', { textContent: '멈춤', onclick: () => { if (replay.t >= len) replay.t = 0; replay.on = !replay.on; txt(play, replay.on ? '멈춤' : '재생'); } });
  const seek = el('input', { type: 'range', min: 0, max: len, step: 0.1, value: 0, 'aria-label': '재생 위치', oninput: () => { replay.t = +seek.value; } });
  const rate = el('button', { textContent: '1배속', onclick: () => { replay.rate = { 1: 2, 2: 4, 4: 1 }[replay.rate]; txt(rate, `${replay.rate}배속`); } });
  replay.seek = seek; $('replaybar').replaceChildren(play, seek, rate, el('button', { textContent: '시점', onclick: () => scene?.toggleCam() })); $('replaybar').hidden = false;
  closeReplay = () => { stop(); $('game').classList.remove('replay', 'hasmap'); $('replaybar').hidden = true; onclose(); };
}
function pose(run, t) {
  const tr = run.replay, i = Math.min(tr.length - 2, Math.floor(t * 10)), f = Math.min(1, t * 10 - i), a = tr[i], b = tr[i + 1], L = k => a[k] + (b[k] - a[k]) * f, dh = wrap(b[2] - a[2]), v = Math.hypot(b[0] - a[0], b[1] - a[1]) * 10, d = Math.max(0.3, v * 0.1);
  return { x: L(0), z: L(1), y: L(3), h: a[2] + dh * f, v: v > 90 ? 0 : v, steer: v > 1 ? Math.max(-1, Math.min(1, -dh * 10 / (v * 0.23))) : 0, brk: 0, grade: v > 1 ? Math.max(-0.3, Math.min(0.3, (b[3] - a[3]) / d)) : 0, air: false };
}
/** 남겨 둔 기록으로 그때의 이벤트와 차량 상태를 되살린다 */
function hazardAt(run, past, t) {
  const hp = past.findLast(e => /^hp\d/.test(e.type)), k = past.findLastIndex(e => /^ev\d/.test(e.type)), out = { dmg: hp ? +hp.type.slice(2) : 0 }; if (k < 0) return out;
  const i = +past[k].type.slice(2), e = run.hazards?.[i]; if (e && t - past[k].t < 30) out.hz = { ...e, i, t: t - past[k].t, mask: past.slice(k).reduce((m, x) => (/^hit\d/.test(x.type) ? m | 1 << +x.type.slice(3) : m), 0) }; return out;
}
function playReplay(dt) {
  const R = replay; if (R.on && !R.wait) { R.t = Math.min(R.len, R.t + dt * R.rate); R.seek.value = R.t; }
  const run = R.runs[0], t = R.t, past = run.events.filter(e => e.t <= t), n = past.filter(e => e.type === 'solve').length, cp = run.splits.filter(x => x <= t).length;
  const used = past.findLast(e => e.type === 'useshield'), kept = used && !past.some(e => e.type === 'guard' && e.t >= used.t) ? Math.max(0, 5 - (t - used.t)) : 0, taken = []; for (const e of past) if (/^box\d/.test(e.type)) taken[+e.type.slice(3)] = true;
  const s = { ...pose(run, t), shield: kept, taken, time: t, phase: 'race', cp, solved: track.blockers.map((_, i) => i < n), hit: [], ...hazardAt(run, past, t) }; if (R.runs[1]) s.rival = pose(R.runs[1], t);
  scene.render(s, dt, { other: s.rival, otherColor: TEAM[R.runs[1]?.team ?? 1].color, otherCar: R.runs[1]?.vehicle }); drawMap(s);
  txt($('clock'), fmt(t)); txt($('navkmh'), Math.round(s.v * 3.6)); txt($('tinfo'), `체크포인트 ${cp}/${track.checkpoints.length}`); txt($('surface'), ''); health(s.dmg);
}

// ---------- 루프 ----------
function sample(now) {
  const T = now - offset - 70;   // 스냅샷 사이를 보간하기 위해 70ms 늦게 그린다
  let i = snaps.length - 1;
  while (i > 0 && snaps[i].T > T) i--;
  const a = snaps[i], b = snaps[i + 1];
  if (!b || !('x' in a) || !('x' in b)) return a;
  const f = Math.max(0, Math.min(1, (T - a.T) / (b.T - a.T || 1))), mix = (p, q) => { const o = { ...q, h: p.h + wrap(q.h - p.h) * f }, jump = Math.hypot(q.x - p.x, q.z - p.z) > 12; for (const k of ['x', 'y', 'z', 'v', 'steer', 'grade', 'time']) if (k in q && k in p) o[k] = jump ? q[k] : p[k] + (q[k] - p[k]) * f; return o; };
  const s = mix(a, b); if (a.rival?.x !== undefined && b.rival?.x !== undefined) s.rival = mix(a.rival, b.rival);
  if (a.hz && b.hz?.i === a.hz.i) s.hz = { ...b.hz, t: a.hz.t + (b.hz.t - a.hz.t) * f }; return s;
}
let prev = performance.now(), gripT = 1, micT = 0;
(function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - prev) / 1000)); prev = now;
  if (!playing || document.body.dataset.screen !== 'game') return;
  if (replay) return scene && playReplay(dt);
  inputs(dt, now);
  if (has('nav') && scene && snaps.length) { const s = sample(now); if ('x' in s) { scene.render(s, dt, { trace: info.ghost, ghostCar: info.ghostCar, otherCar: info.cars?.[1 - info.team], other: s.rival?.x !== undefined ? s.rival : undefined, otherColor: TEAM[1 - info.team].color }); if (mapped()) drawMap(s); effects.wheels(s.surface, last.kmh ?? 0, dt, s.air, !s.off); rolling(s.surface, last.kmh ?? 0, !!last.drift, s.air); ambience(track.id, scene.gust, last.kmh ?? 0); } }
  if (last) effects.paint(dt, last.phase === 'race' && last.boost > 0 ? 1 : 0);
  if (booth && last) {
    if (mapped() && 'x' in last) pedalMap(last, dt); if (last.ground) { effects.wheels(last.ground, last.kmh ?? 0, dt, false, booth.kind === 'wheel'); rolling(last.ground, last.kmh ?? 0, !!last.drift); } ambience(track.id, 0, 0);
    booth.render(last, { steer: wheel, thr: drives() ? +(sentPedal[0] ?? 0) : undefined, brk: drives() ? +(sentPedal[1] ?? 0) : undefined }, dt);
    if (steers() && (gripT += dt) > 0.5) { gripT = 0; const g = booth.grip(); if (g) Object.assign($('grip').style, { left: `${g.x - g.r}px`, top: `${g.y - g.r}px`, width: `${g.r * 2}px`, height: `${g.r * 2}px` }); }
  }
  if ((micT += dt) > 0.25) { micT = 0; for (const e of $('crew').querySelectorAll('[data-mic]')) { const m = S.room?.members.find(x => x.id === +e.dataset.mic), k = m ? voiceState(m) : 'off'; if (e.className !== `mic ${k}`) { e.className = `mic ${k}`; e.title = VOICE[k]; e.setAttribute('aria-label', VOICE[k]); } } }
  const n = $('mBody').querySelector('.gauge b'); if (n) n.style.left = `${needle() * 100}%`;
})(prev);
