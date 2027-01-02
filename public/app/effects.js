// 화면 전체로 전하는 효과. 글로 된 알림 대신 빛, 얼룩, 금, 성에, 물방울로 무슨 일이 일어났는지 보여 준다.
import { $, settings } from './ui.js';
import { fx } from '../audio.js';

let cv = null, c = null, W = 0, H = 0, marks = [], boostK = 0, last = '', kindAt = 0;
const R = (a = 1, b = 0) => b + Math.random() * (a - b), calm = () => !settings.motion;
function setup() { if (cv) return; cv = $('fxcanvas'); c = cv.getContext('2d'); const fit = () => { W = cv.width = Math.max(1, Math.round(innerWidth * 0.6)); H = cv.height = Math.max(1, Math.round(innerHeight * 0.6)); }; fit(); addEventListener('resize', fit); }

/** 색 덮개 하나를 잠깐 씌운다. CSS(ui.css)의 #wash.<이름>이 모양을 정한다 */
function wash(name, ms) { const e = $('wash'); e.className = ''; void e.offsetWidth; e.className = name; clearTimeout(wash.t); wash.t = setTimeout(() => { e.className = ''; }, ms); }
function jolt(name, ms) { if (calm()) return; const g = $('game'); g.classList.remove('jolt', 'jolt2', 'sway', 'cough'); void g.offsetWidth; g.classList.add(name); clearTimeout(jolt.t); jolt.t = setTimeout(() => g.classList.remove(name), ms); }

// ---------- 유리에 남는 자국 ----------
function crack(power) {
  const x = W * R(0.72, 0.28), y = H * R(0.6, 0.25), lines = [], n = Math.round(9 + power * 5); for (let i = 0; i < n; i++) { let a = i / n * 6.283 + R(0.3, -0.3), p = [x, y]; const l = [p]; for (let k = 0; k < 7; k++) { a += R(0.34, -0.34); const d = R(34, 12) * power * (1 + k * 0.3); p = [p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d]; l.push(p); } lines.push(l); }
  for (let r = 1; r < 4; r++) for (let i = 0; i < n; i++) if (Math.random() < 0.72) lines.push([lines[i][r], lines[(i + 1) % n][r]]);
  marks.push({ t: 0, life: 2.6, draw(k) { c.globalAlpha = Math.min(1, (1 - k) * 2.2); c.lineJoin = 'round'; for (const [w, s] of [[3, 'rgba(0,0,0,.3)'], [1, 'rgba(255,255,255,.75)']]) { c.lineWidth = w; c.strokeStyle = s; c.beginPath(); for (const l of lines) l.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.stroke(); } const g = c.createRadialGradient(x, y, 0, x, y, 34 * power); g.addColorStop(0, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(x - 60, y - 60, 120, 120); } });
}
/** 물방울·진흙·기름·눈이 앞유리에 튄다 */
function splat(kind, n) {
  const K = { water: ['rgba(205,232,244,.34)', 1.5, 70], mud: ['rgba(62,42,24,.92)', 2.8, 24], oil: ['rgba(8,9,13,.92)', 2.8, 34], snow: ['rgba(255,255,255,.88)', 2, 16], fruit: ['rgba(246,196,58,.9)', 2.2, 34] }[kind], list = Array.from({ length: n }, () => ({ x: R(W), y: R(H), r: R(1, 0.15) ** 2 * (kind === 'water' ? 15 : 24) + 2, v: R(1, 0.15), d: R(0.25), lobes: Array.from({ length: 9 }, () => R(1.35, 0.7)) }));
  marks.push({ t: 0, life: K[1], draw(k, t) { for (const p of list) { const q = Math.min(1, Math.max(0, t - p.d) * 11); if (!q) continue; const y = p.y + p.v * K[2] * Math.max(0, t - p.d) ** 1.6, r = p.r * q * (kind === 'snow' ? 1 - k * 0.7 : 1); c.globalAlpha = Math.min(1, (1 - k) * 2);
    if (kind === 'water') { const g = c.createRadialGradient(p.x - r * 0.3, y - r * 0.4, r * 0.1, p.x, y, r); g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(0.35, 'rgba(190,220,235,.14)'); g.addColorStop(0.85, 'rgba(120,160,180,.3)'); g.addColorStop(1, 'rgba(255,255,255,.5)'); c.fillStyle = g; c.beginPath(); c.ellipse(p.x, y, r * 0.86, r * (1 + p.v * k), 0, 0, 7); c.fill(); continue; }
    c.fillStyle = K[0]; c.beginPath(); p.lobes.forEach((l, i) => { const a = i / 9 * 6.283, a2 = (i + 0.5) / 9 * 6.283, X = p.x + Math.cos(a2) * r * l, Y = y + Math.sin(a2) * r * l; i ? c.quadraticCurveTo(p.x + Math.cos(a) * r * 1.2, y + Math.sin(a) * r * 1.2, X, Y) : c.moveTo(X, Y); }); c.closePath(); c.fill(); if (kind !== 'snow' && p.v > 0.6 && r > 5) { const L = p.v * K[2] * Math.max(0, t - p.d); c.fillRect(p.x - r * 0.07, y, r * 0.14, r + L); c.beginPath(); c.arc(p.x, y + r + L, r * 0.13, 0, 7); c.fill(); } } } });
}
/** 가장자리부터 얼어붙는 성에 */
function frost() {
  const arms = []; for (let i = 0; i < 150; i++) { const u = R(2 * (W + H)), [x, y, a] = u < W ? [u, 0, 1.57] : u < W + H ? [W, u - W, 3.14] : u < 2 * W + H ? [u - W - H, H, -1.57] : [0, u - 2 * W - H, 0]; arms.push([x, y, a + R(0.7, -0.7), R(H * 0.26, H * 0.05)]); }
  marks.push({ t: 0, life: 2.3, draw(k, t) { const g = Math.min(1, t * 4); c.globalAlpha = Math.min(1, (1 - k) * 1.7); c.strokeStyle = 'rgba(232,248,255,.72)'; c.lineWidth = 1; c.beginPath(); for (const [x, y, a, L] of arms) { const l = L * g; c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); for (let i = 1; i < 6; i++) { const d = l * i / 6, e = l * 0.24 * (1 - i / 7), px = x + Math.cos(a) * d, py = y + Math.sin(a) * d; for (const s of [-1.05, 1.05]) { c.moveTo(px, py); c.lineTo(px + Math.cos(a + s) * e, py + Math.sin(a + s) * e); } } } c.stroke(); } });
}
/** 벽을 긁을 때 튀는 불티 */
function sparks(side) { const x = side < 0 ? 0 : W, l = Array.from({ length: 46 }, () => [R(H * 0.95, H * 0.45), R(560, 120) * -side, R(60, -330), R(0.75, 0.25)]); marks.push({ t: 0, life: 0.8, draw(k, t) { c.lineCap = 'round'; for (const [y, vx, vy, L] of l) { if (t > L) continue; const X = x + vx * t, Y = y + vy * t + 420 * t * t; c.globalAlpha = 1 - t / L; c.strokeStyle = t < 0.15 ? '#fff3c8' : '#ff9a3c'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(X, Y); c.lineTo(X - vx * 0.035, Y - (vy + 840 * t) * 0.035); c.stroke(); } } }); }

/** 상대가 던진 먹물: 화면 가장자리만 3초 가린다. 가운데 도로는 그대로 보인다 */
function ink() {
  const list = []; for (let i = 0; i < 46; i++) { const a = i / 46 * 6.283 + R(0.1, -0.1), q = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); list.push({ x: W / 2 + Math.cos(a) * q * W * R(0.52, 0.46), y: H / 2 + Math.sin(a) * q * H * R(0.53, 0.46), r: Math.min(W, H) * R(0.105, 0.04), d: R(0.2), drip: Math.sin(a) < -0.4 ? R(H * 0.09) : 0, lobes: Array.from({ length: 10 }, () => R(1.25, 0.75)) }); }
  marks.push({ t: 0, life: 3, draw(k, t) { c.fillStyle = '#0a0c14'; for (const p of list) { const q = Math.min(1, Math.max(0, t - p.d) * 9), r = p.r * q * (k > 0.85 ? 1 - (k - 0.85) * 4 : 1); if (r <= 0) continue; c.globalAlpha = Math.min(0.96, (1 - k) * 6); c.beginPath(); p.lobes.forEach((l, i) => { const a = (i + 0.5) / 10 * 6.283, b = i / 10 * 6.283, X = p.x + Math.cos(a) * r * l, Y = p.y + Math.sin(a) * r * l; i ? c.quadraticCurveTo(p.x + Math.cos(b) * r * 1.2, p.y + Math.sin(b) * r * 1.2, X, Y) : c.moveTo(X, Y); }); c.closePath(); c.fill(); if (p.drip) { const L = p.drip * Math.min(1, t / 2); c.fillRect(p.x - r * 0.1, p.y, r * 0.2, r + L); c.beginPath(); c.arc(p.x, p.y + r + L, r * 0.16, 0, 7); c.fill(); } } } });
}

// ---------- 사건 ----------
const SHOW = {
  crash: () => { wash('crash', 1100); jolt('jolt', 560); crack(1); navigator.vibrate?.(280); }, wall: () => { wash('scrape', 620); jolt('jolt2', 320); sparks(Math.random() < 0.5 ? -1 : 1); navigator.vibrate?.(110); }, blast: () => { wash('blast', 1900); jolt('jolt', 900); crack(1.7); splat('oil', 14); navigator.vibrate?.([300, 60, 200]); },
  warn: () => { wash('alert', 1300); navigator.vibrate?.([120, 90, 120, 90, 240]); },
  avalanche: () => { wash('snowed', 1900); jolt('jolt', 900); splat('snow', 90); frost(); navigator.vibrate?.([300, 60, 200]); }, rock: () => { wash('crash', 1100); jolt('jolt', 560); crack(1.3); navigator.vibrate?.(280); }, robot: () => { wash('scrape', 620); jolt('jolt2', 320); navigator.vibrate?.(140); }, fruit: () => { jolt('sway', 1000); splat('fruit', 16); navigator.vibrate?.(110); },
  broken: () => { wash('empty', 1600); jolt('cough', 620); splat('oil', 12); navigator.vibrate?.([200, 80, 200, 80, 400]); }, fixed: () => wash('solve', 900),
  item: () => pulse('itemBtn', 'ready'), useshield: () => wash('shield', 900), guard: () => { wash('shield', 700); jolt('jolt2', 240); navigator.vibrate?.(80); }, useboost: () => { wash('charged', 900); pulse('boostBtn', 'ready'); }, userepair: () => { wash('solve', 900); pulse('health', 'ready'); }, usesweep: () => wash('gold', 900), usehint: () => wash('solve', 700), useink: () => wash('drift', 400), inked: () => { if ($('game').classList.contains('nav')) ink(); navigator.vibrate?.(140); },
  cone: () => { wash('scrape', 320); jolt('jolt2', 200); }, slip: map => { jolt('sway', 1100); if (map === 'frozen') { frost(); wash('ice', 1500); fx('ice'); } else if (map === 'jungle') { splat('mud', 40); wash('mud', 900); fx('mud'); } else { splat('oil', 30); wash('oil', 1100); } },
  empty: () => { wash('empty', 950); jolt('cough', 620); pulse('boostBtn', 'deny'); }, charged: () => { wash('charged', 900); pulse('boostBtn', 'ready'); }, boost: () => wash('boost', 900), drift: () => wash('drift', 500),
  solve: () => wash('solve', 1000), mission: () => wash('alert', 1300), miss: () => { wash('miss', 420); pulse('mission', 'deny'); }, checkpoint: () => { wash('gate', 900); pulse('line', 'ready'); }, shortcut: () => wash('gold', 1000), open: () => wash('solve', 700), respawn: () => wash('blink', 1300), reset: () => wash('blink', 1300), land: () => jolt('jolt2', 220), go: () => wash('go', 800),
};
const pulse = (id, k) => { const e = $(id); if (!e) return; e.classList.remove(k); void e.offsetWidth; e.classList.add(k); setTimeout(() => e.classList.remove(k), 900); };
/** 서버가 알린 사건 하나를 화면과 소리로 바꾼다 */
export function show(e, map) { setup(); fx(e === 'oil' && map !== 'kaist' && map !== 'wasteland' ? '' : e); SHOW[e === 'oil' ? 'slip' : e]?.(map); }

/** 물웅덩이나 눈밭에 들어서는 순간, 그리고 그 위를 빠르게 달리는 동안 앞유리에 튄다 */
export function wheels(surface, kmh, dt, air, glass) {
  setup(); if (air || $('game').classList.contains('cine')) return; const now = performance.now(), wet = { water: 'water', mud: 'mud', snow: 'snow' }[surface];
  if (surface !== last) { if (wet && kmh > 24 && now - kindAt > 1300) { kindAt = now; fx(wet === 'water' ? 'splash' : wet === 'mud' ? 'mud' : 'powder'); if (glass) splat(wet, wet === 'water' ? 42 : wet === 'mud' ? 16 : 24); } last = surface; }
  else if (wet && glass && kmh > 45 && Math.random() < dt * (wet === 'water' ? 7 : 1.1) * kmh / 120) splat(wet, wet === 'water' ? 7 : 3);
}
/** 매 프레임. boost 0~1: 속도선의 세기 */
export function paint(dt, boost) {
  if (!cv) { if (!boost) return; setup(); } boostK += ((calm() ? boost * 0.35 : boost) - boostK) * Math.min(1, dt * 7); if (boostK < 0.01 && !marks.length) { if (paint.on) { c.clearRect(0, 0, W, H); paint.on = false; } return; }
  paint.on = true; c.clearRect(0, 0, W, H); if (boostK > 0.01) { c.lineCap = 'butt'; const X = W / 2, Y = H * 0.46, D = Math.hypot(X, Y); for (let i = 0; i < 46; i++) { const a = R(6.283), r0 = D * R(0.95, 0.52), L = D * R(0.5, 0.12); c.globalAlpha = boostK * R(0.5, 0.08); c.strokeStyle = i % 3 ? '#d6feff' : '#00f5ff'; c.lineWidth = R(2.4, 0.5); c.beginPath(); c.moveTo(X + Math.cos(a) * r0, Y + Math.sin(a) * r0); c.lineTo(X + Math.cos(a) * (r0 + L), Y + Math.sin(a) * (r0 + L)); c.stroke(); } }
  marks = marks.filter(m => (m.t += dt) < m.life); for (const m of marks) { c.save(); m.draw(m.t / m.life, m.t); c.restore(); } c.globalAlpha = 1;
}
export function clear() { marks = []; boostK = 0; last = ''; if (c) c.clearRect(0, 0, W, H); const w = $('wash'); if (w) w.className = ''; }
