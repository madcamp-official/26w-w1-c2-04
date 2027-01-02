// 화면 전체가 함께 쓰는 도구와 상태
import { MAPS, getTrack } from '/shared/maps/index.js';
import { GAME_MODES, modeOf, playable } from '/shared/modes.js';
export { MAPS, getTrack, GAME_MODES, modeOf, playable };

export const $ = id => document.getElementById(id);
export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v === undefined || v === null) continue; if (k in e && k !== 'list' && k !== 'form') e[k] = v; else e.setAttribute(k, v); }
  e.append(...kids.flat(9).filter(k => k !== null && k !== undefined && k !== false)); return e;
}
export const html = s => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstChild; };
export const txt = (e, v) => { if (e.textContent !== String(v)) e.textContent = v; };
export const fmt = t => `${Math.floor(t / 60)}:${(Math.floor(t * 10) / 10 % 60).toFixed(1).padStart(4, '0')}`;
export const fmt2 = t => { const c = Math.round(t * 100); return `${Math.floor(c / 6000)}:${(c % 6000 / 100).toFixed(2).padStart(5, '0')}`; };
export const when = t => new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export const S = { user: null, lan: [], room: null, queue: null, screen: 'home', result: null, resultOpen: false, online: false, pendingJoin: null };

export const ROLES = {
  nav: { name: '네비게이터', full: '네비게이터', job: '길 안내 · 부스터', desc: '앞길을 보는 유일한 사람 · 장애물 미션 · 부스터 발동', keys: 'E 부스터 · C 시점 · R 복귀 · 화면을 끌어 둘러보기' },
  steer: { name: '핸들', full: '핸들', job: '조향 · 드리프트', desc: '핸들 각도 · 도로 이탈 경고 · 드리프트로 부스터 충전', keys: 'A / D 조향 · 스페이스 드리프트 · 마우스 드래그' },
  drive: { name: '운전자', full: '운전자', job: '조향 · 가속 · 부스터', desc: '운전석 · 핸들 · 속도 · 자동 변속 · 드리프트 · 부스터', keys: 'A / D 조향 · W / S 가속, 브레이크 · 스페이스 드리프트 · Shift 부스터' },
  solo: { name: '솔로', full: '솔로 드라이버', job: '모든 조작', desc: '도로 · 미니맵 · 핸들 · 페달 · 드리프트 · 부스터 · 장애물 미션', keys: 'WASD 또는 방향키 운전 · 스페이스 드리프트 · Shift 부스터 · R 복귀 · C 시점' },
  pedal: { name: '페달', full: '악셀과 브레이크', job: '가속 · 제동 · 미니맵', desc: '속도와 엔진 회전수 · 팀에서 혼자 미니맵을 봐요', keys: 'W 가속 · S 브레이크, 멈춘 뒤 계속 누르면 후진' },
};
/** 같은 네비게이터라도 모드에 따라 맡는 일이 다르다 */
export const roleInfo = (gameMode, r) => (r === 'nav' && gameMode === 'DUO' ? { ...ROLES.nav, job: '경로 안내 · 지름길', desc: '도로 · 미니맵 · 장애물 미션 · 지름길 차단기 개방 · 차량 복구', keys: 'F 지름길 열기 · C 시점 · R 복구' } : ROLES[r]);
const MODE = { SOLO: { coop: '솔로 기록 도전' }, TRIO: { coop: '3인 협동', versus: '3대3 대전' }, DUO: { coop: '2인 협동', versus: '2대2 대전' } };
export const modeName = (gameMode, mode) => (mode === 'practice' ? '연습' : MODE[gameMode ?? 'TRIO'][mode]);
/** 메인 화면에서 고른 게임 모드. 방 만들기, 빠른 시작, 기록 화면이 함께 쓴다 */
export const pick = { get mode() { return Object.hasOwn(GAME_MODES, localStorage.getItem('gameMode') ?? '') ? localStorage.getItem('gameMode') : 'TRIO'; }, set mode(v) { localStorage.setItem('gameMode', v); } };
export const modePicker = (value, onpick, name = 'gamemode', solo = false) => el('div', { className: 'modepick', role: 'radiogroup', 'aria-label': '게임 모드' }, [...(solo ? [['SOLO', '혼자']] : []), ['DUO', '2인 1팀'], ['TRIO', '3인 1팀']].map(([v, t]) => el('label', {}, el('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onpick(v) }), el('span', {}, el('b', { textContent: v }), el('small', { textContent: t })))));
export const TEAM = [{ name: '레드', color: '#d9482b' }, { name: '블루', color: '#3c7cc4' }];
export const MEDAL = ['금메달', '은메달', '동메달'];
export const mapOf = id => MAPS.find(m => m.mapId === id);
export const mapName = id => (id === 'random' ? '무작위 맵' : mapOf(id)?.name ?? id);
export const OUTCOME = { win: '승리', loss: '패배', draw: '무승부', finish: '완주', dnf: '미완주' };

// 로고: 세 사람이 나눠 잡은 핸들 하나
export const mark = () => html('<svg class="mark" viewBox="-50 -50 100 100" aria-hidden="true"><g fill="none" stroke-width="15"><path stroke="var(--mint)" d="M-31.2 -20.3A37 37 0 0 1 31.2 -20.3"/><path stroke="var(--orange)" d="M35.9 -9A37 37 0 0 1 9 35.9"/><path stroke="var(--cream)" d="M-9 35.9A37 37 0 0 1 -35.9 -9"/></g><path d="M0 0L0 -28M0 0L24 15M0 0L-24 15" stroke="currentColor" stroke-width="7"/><circle r="10" fill="currentColor"/></svg>');
const HELMET = [['#f36c32', '#f5e8cd'], ['#9ed6b5', '#15231f'], ['#f5e8cd', '#d9482b'], ['#3c7cc4', '#f5e8cd'], ['#e3b23c', '#15231f'], ['#d9482b', '#f5e8cd'], ['#5d7f6c', '#e3b23c'], ['#8a6fb0', '#9ed6b5']];
export const avatar = (i = 0, label = '') => { const [a, b] = HELMET[i % 8]; const e = html(`<svg class="avatar" viewBox="0 0 48 48"><rect width="48" height="48" rx="8" fill="#343e39"/><path d="M8 27C8 15 15 8 25 8s16 8 16 18v9q0 4-4 4H15q-7 0-7-12z" fill="${a}"/><path d="M21 8.4q4-.8 8 0L27 20h-5z" fill="${b}"/><path d="M20 21h21v8H24q-4 0-4-4z" fill="#15231f"/><path d="M24 23h13v2H25z" fill="#9ed6b5" opacity=".6"/></svg>`); if (label) { e.setAttribute('role', 'img'); e.setAttribute('aria-label', label); } else e.setAttribute('aria-hidden', 'true'); return e; };
export const person = (u, extra) => el('span', { className: 'person' }, avatar(u.avatar), el('b', { textContent: u.nickname }), extra);

/** 맵 경로 그림. 미니맵과 같은 좌표를 쓴다 */
export function route(id) {
  const m = getTrack(id).minimap, d = (l, c) => `M${l.map(p => p.map(v => (v * 100).toFixed(1)).join(' ')).join('L')}${c ? 'Z' : ''}`, dot = (p, r, f) => `<circle cx="${(p[0] * 100).toFixed(1)}" cy="${(p[1] * 100).toFixed(1)}" r="${r}" fill="${f}"/>`;
  return html(`<svg class="route" viewBox="0 0 100 100" role="img" aria-label="코스 모양"><g fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="${d(m.main, m.closed)}" stroke="currentColor" stroke-width="3"/></g>${m.checkpoints.map(p => dot(p, 1.9, 'var(--mint)')).join('')}${dot(m.start, 3, 'var(--orange)')}</svg>`);
}
export const level = n => el('span', { className: 'level', role: 'img', 'aria-label': `난이도 4단계 중 ${n}` }, [1, 2, 3, 4].map(i => el('i', { className: i <= n ? 'on' : '' })));

/** 로고. 이름을 이미 읽어 주는 버튼이나 제목 안에서는 alt를 비운다 */
export const logo = (alt = '') => el('img', { className: 'wd-logo', src: new URL('../img/logo.svg', import.meta.url).href, alt, width: 634, height: 234, draggable: false });
let toastT;
export function toast(m, ms = 2200) { const t = $('toast'); txt(t, m); t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
/** 확인 창. 확인을 누르면 true */
export function ask(title, body, yes, no = '취소') {
  return new Promise(ok => {
    const d = el('dialog', { className: 'dialog' }, el('h2', { textContent: title }), typeof body === 'string' ? el('p', { textContent: body }) : body, el('div', { className: 'row' }, el('button', { className: 'primary', textContent: yes, onclick: () => d.close('y') }), no && el('button', { textContent: no, onclick: () => d.close() })));
    d.onclose = () => { d.remove(); ok(d.returnValue === 'y'); }; document.body.append(d); d.showModal();
  });
}
export async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); } catch { // http 주소로 접속하면 clipboard API가 막혀 있다
    const t = el('textarea', { value: text, style: 'position:fixed;opacity:0' }); document.body.append(t); t.select(); const ok = document.execCommand('copy'); t.remove(); if (!ok) return toast('복사하지 못했어요. 주소를 직접 선택해 주세요.');
  }
  toast(done);
}
const SAVED = JSON.parse(localStorage.getItem('settings') ?? '{}');
export const settings = { volume: 0.5, quality: 'high', menu3d: true, ...SAVED,
  bgmVolume: Number.isFinite(SAVED.bgmVolume) ? Math.max(0, Math.min(1, SAVED.bgmVolume)) : .25,
  bgmMuted: SAVED.bgmMuted === true,
};
export const settings = { volume: 0.6, engine: 0.8, effects: 0.9, ambient: 0.7, voice: 1, mic: 0.62, quality: 'medium', menu3d: true, motion: true, ...SAVED };
export const saveSettings = () => localStorage.setItem('settings', JSON.stringify(settings));
