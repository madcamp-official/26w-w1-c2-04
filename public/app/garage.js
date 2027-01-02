// 차 고르기 카드: 미리보기, 이름, 능력치 막대. 고른 차만 3D로 돌고 나머지는 그림이다
import { VEHICLES, bars } from '/shared/vehicles.js';
import { MAPS as DATA } from '/shared/maps/index.js';
import { createShowroom } from '../render/showroom.js';
import { el, settings } from './ui.js';

let room = null;
/** 맵의 원래 차. 무작위 맵이면 null */
export const homeCar = mapId => DATA.find(m => m.mapId === mapId)?.vehicleType ?? null;
export function garage({ value, mapId, onpick, disabled = false, color, name = 'car', note }) {
  const base = homeCar(mapId), now = value ?? base;
  const card = id => {
    const on = id === now, V = VEHICLES[id], view = el('div', { className: 'carview' }, el('img', { src: `img/car/${id}.webp`, alt: '', loading: 'lazy' }));
    if (on) { if (!room || room.dead) room = createShowroom({ quality: settings.quality, spin: settings.menu3d && !matchMedia('(prefers-reduced-motion:reduce)').matches }); view.append(room.canvas); room.show(id, color); }
    return el('label', { className: 'carcard', 'data-car': id }, el('input', { type: 'radio', name, value: id, checked: on, disabled, onchange: () => onpick(id === base ? null : id) }), view,
      el('div', { className: 'carname' }, el('strong', { textContent: V.name }), id === base && el('span', { className: 'tag', textContent: '맵 기본' })), el('p', { textContent: V.note }),
      el('dl', { className: 'bars' }, Object.entries(bars(id)).map(([k, v]) => { const i = el('i'); i.style.width = `${Math.round(v * 100)}%`; return el('div', {}, el('dt', { textContent: k }), el('dd', { 'aria-label': `${Math.round(v * 100)}점` }, i)); })));
  };
  return el('div', { className: 'garage2' }, note && el('p', { className: 'note', textContent: note }), el('div', { className: 'cars', role: 'radiogroup', 'aria-label': '차' }, Object.keys(VEHICLES).map(card)));
}
