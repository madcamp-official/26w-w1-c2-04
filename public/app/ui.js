// 화면 전체가 함께 쓰는 도구와 상태
import { MAPS, getTrack } from '/shared/maps/index.js';
export { MAPS, getTrack };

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
  nav: { name: '기어', full: '기어와 시야', job: '변속 · 경로 안내', desc: '도로 · 미니맵 · 장애물 미션', keys: 'Q / E 변속 · C 시점 · R 복귀' },
  steer: { name: '핸들', full: '핸들', job: '조향', desc: '핸들 각도 · 도로 이탈 경고', keys: 'A / D 조향 · 마우스 드래그' },
  pedal: { name: '페달', full: '악셀과 브레이크', job: '가속 · 제동', desc: '속도 · RPM · 변속 시 악셀 해제', keys: 'W 가속 · S 브레이크' },
};
export const MODE = { coop: '3인 협동', versus: '3대3 대전', practice: '연습' };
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
  return html(`<svg class="route" viewBox="0 0 100 100" role="img" aria-label="코스 모양"><g fill="none" stroke-linejoin="round" stroke-linecap="round">${m.shortcuts.map(s => `<path d="${d(s)}" stroke="var(--orange)" stroke-width="1.6" stroke-dasharray="2.5 2.5"/>`).join('')}<path d="${d(m.main, m.closed)}" stroke="currentColor" stroke-width="3"/></g>${m.checkpoints.map(p => dot(p, 1.9, 'var(--mint)')).join('')}${dot(m.start, 3, 'var(--orange)')}</svg>`);
}
export const level = n => el('span', { className: 'level', role: 'img', 'aria-label': `난이도 4단계 중 ${n}` }, [1, 2, 3, 4].map(i => el('i', { className: i <= n ? 'on' : '' })));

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
export const saveSettings = () => localStorage.setItem('settings', JSON.stringify(settings));
