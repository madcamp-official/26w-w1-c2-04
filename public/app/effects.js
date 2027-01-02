// 화면 전체로 전하는 효과. 글로 된 알림 대신 빛, 얼룩, 금, 성에, 물방울로 무슨 일이 일어났는지 보여 준다.
import { $, settings } from './ui.js';
import { fx } from '../audio.js';

let cv = null, c = null, W = 0, H = 0, marks = [], boostK = 0, last = '', kindAt = 0;
const R = (a = 1, b = 0) => b + Math.random() * (a - b), calm = () => !settings.motion;
function setup() { if (cv) return; cv = $('fxcanvas'); c = cv.getContext('2d'); const fit = () => { W = cv.width = Math.max(1, Math.round(innerWidth * 0.8)); H = cv.height = Math.max(1, Math.round(innerHeight * 0.8)); }; fit(); addEventListener('resize', fit); }

/** 색 덮개 하나를 잠깐 씌운다. CSS(ui.css)의 #wash.<이름>이 모양을 정한다 */
function wash(name, ms) { const e = $('wash'); e.className = ''; void e.offsetWidth; e.className = name; clearTimeout(wash.t); wash.t = setTimeout(() => { e.className = ''; }, ms); }
function jolt(name, ms) { if (calm()) return; const g = $('game'); g.classList.remove('jolt', 'jolt2', 'sway', 'cough'); void g.offsetWidth; g.classList.add(name); clearTimeout(jolt.t); jolt.t = setTimeout(() => g.classList.remove(name), ms); }

// ---------- 유리에 남는 자국 ----------
/** 접합유리(앞유리)가 깨지는 모양. 부딪힌 점은 하얗게 으스러지고, 가는 금이 들쭉날쭉 뻗으며 갈라지고, 동심원 금이 그 사이를 토막토막 잇는다.
 *  금으로 나뉜 조각은 저마다 조금 다르게 빛을 꺾는다. 한 번 그려 두고 퍼지는 동안은 잘라서만 보여 준다 */
function shatter(S, power) {
  const cv2 = document.createElement('canvas'); cv2.width = cv2.height = S; const q = cv2.getContext('2d'), C = S / 2, n = Math.round(13 + power * 5), reach = S * 0.49, rays = [], radii = [0.045, 0.085, 0.14, 0.21, 0.31, 0.44, 0.62, 0.82, 1]; q.lineJoin = q.lineCap = 'round';
  // 방사형 금: 간격도 길이도 고르지 않다
  let a = R(6.28); for (let i = 0; i < n; i++) { a += 6.2832 / n * R(1.55, 0.45); const L = R(1, 0.42) ** 1.2, pts = [[C, C]]; let b = a; for (const r of radii) { b += R(0.07, -0.07) * (1.3 - r); const d = Math.min(r, L) * reach; pts.push([C + Math.cos(b) * d, C + Math.sin(b) * d]); if (r >= L) break; } rays.push({ a, pts, L }); }
  rays.sort((x, y) => x.a % 6.2832 - y.a % 6.2832);
  const poly = pts => { q.beginPath(); pts.forEach((p, i) => (i ? q.lineTo(p[0], p[1]) : q.moveTo(p[0], p[1]))); };
  // 조각마다 다른 밝기: 유리가 저마다 다른 각도로 기울어 하늘이나 그늘을 비춘다
  rays.forEach((r, i) => { const o = rays[(i + 1) % n], m = Math.min(r.pts.length, o.pts.length); for (let k = 0; k < m - 1; k++) { const f = (1 - k / radii.length) ** 1.2, t = R(1), g = q.createLinearGradient(...r.pts[k], ...o.pts[k + 1]); const [x, y] = t < 0.3 ? ['rgba(10,16,22,', 0.3] : ['rgba(236,246,252,', 0.34]; g.addColorStop(0, `${x}${(R(y) * f).toFixed(3)})`); g.addColorStop(1, `${x}${(R(y * 0.35) * f).toFixed(3)})`); q.fillStyle = g; poly([r.pts[k], r.pts[k + 1], o.pts[k + 1], o.pts[k]]); q.fill(); } });
  /** 금 하나: 안쪽 그늘, 밝은 모서리, 군데군데 번쩍이는 곳 */
  const vein = (pts, w, al) => { q.save(); q.translate(w * 0.9, w * 1.1); q.strokeStyle = `rgba(0,0,0,${al * 0.55})`; q.lineWidth = w * 1.7; poly(pts); q.stroke(); q.restore(); q.strokeStyle = `rgba(226,240,246,${al})`; q.lineWidth = w; poly(pts); q.stroke(); for (let i = 1; i < pts.length; i++) if (Math.random() < 0.45) { q.strokeStyle = `rgba(255,255,255,${Math.min(1, al * 1.5)})`; q.lineWidth = w * R(2, 1.2); poly([pts[i - 1], pts[i]]); q.stroke(); } };
  const rough = (p, o, k, amp) => { const out = [p]; for (let i = 1; i < k; i++) { const u = i / k, dx = o[0] - p[0], dy = o[1] - p[1]; out.push([p[0] + dx * u + R(amp, -amp) * -dy, p[1] + dy * u + R(amp, -amp) * dx]); } out.push(o); return out; };
  rays.forEach((r, i) => {
    const o = rays[(i + 1) % n], line = [r.pts[0]]; for (let k = 1; k < r.pts.length; k++) line.push(...rough(r.pts[k - 1], r.pts[k], 3, 0.05).slice(1)); vein(line, R(1.5, 0.8), 0.72);
    for (let k = 3; k < r.pts.length - 1; k++) if (Math.random() < 0.42) { const p = r.pts[k], b2 = r.a + R(0.75, 0.3) * (Math.random() < 0.5 ? -1 : 1), L = reach * R(0.2, 0.05), e = [p[0] + Math.cos(b2) * L, p[1] + Math.sin(b2) * L]; vein(rough(p, e, 4, 0.08), 0.7, 0.5); } // 곁가지
    for (let k = 1; k < Math.min(r.pts.length, o.pts.length); k++) if (Math.random() < (k < 5 ? 0.9 : 0.42)) { const p = r.pts[k], e = o.pts[k], mid = [(p[0] + e[0]) / 2 + (((p[0] + e[0]) / 2 - C) * 0.06), (p[1] + e[1]) / 2 + (((p[1] + e[1]) / 2 - C) * 0.06)]; vein([...rough(p, mid, 2, 0.05), ...rough(mid, e, 2, 0.05).slice(1)], R(1.2, 0.6), 0.6 - k * 0.03); }
  });
  // 부딪힌 점: 으스러진 유리 가루와 검은 구멍
  for (let i = 0; i < 420 * power; i++) { const d = R(1) ** 1.9 * reach * 0.19 * power, b = R(6.28), s2 = R(3.2, 0.6), x = C + Math.cos(b) * d, y = C + Math.sin(b) * d; q.fillStyle = `rgba(${Math.random() < 0.2 ? '30,40,48' : '245,251,255'},${R(0.75, 0.2)})`; q.beginPath(); q.moveTo(x, y); q.lineTo(x + R(s2, -s2), y + R(s2, -s2)); q.lineTo(x + R(s2, -s2), y + R(s2, -s2)); q.fill(); }
  const g = q.createRadialGradient(C, C, 0, C, C, reach * 0.16 * power); g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(0.35, 'rgba(240,248,252,.4)'); g.addColorStop(1, 'rgba(240,248,252,0)'); q.fillStyle = g; q.fillRect(0, 0, S, S); q.fillStyle = 'rgba(8,11,14,.8)'; q.beginPath(); for (let i = 0; i < 9; i++) q.lineTo(C + Math.cos(i * 0.7) * R(6, 2.5) * power, C + Math.sin(i * 0.7) * R(6, 2.5) * power); q.fill(); return cv2;
}
function crack(power) {
  const x = W * R(0.72, 0.28), y = H * R(0.58, 0.22), S = Math.round(Math.min(Math.max(W, H) * (0.62 + power * 0.28), 1300)), glass = shatter(S, power), life = calm() ? 2 : 3.6;
  const chips = calm() ? [] : Array.from({ length: Math.round(26 * power) }, () => { const a = R(6.28), v = R(330, 60) * power; return { vx: Math.cos(a) * v, vy: Math.sin(a) * v - 90, r: R(7), w: R(16, -16), s: R(1, 0.25) ** 2 * 11 + 1.5, p: [R(1.3, 0.5), R(1.2, 0.4), R(1.3, 0.5)], d: R(0.05) }; });
  marks.push({ t: 0, life, draw(k, t) {
    const near = 1 - (1 - Math.min(1, t / 0.09)) ** 2, r = S * 0.5 * (0.34 * near + 0.66 * (1 - Math.exp(-t * 5.5)) * near); c.save(); c.globalAlpha = Math.min(1, (1 - k) * 2.6) * 0.96; c.beginPath(); c.arc(x, y, r, 0, 7); c.clip(); c.drawImage(glass, x - S / 2, y - S / 2); c.restore();
    if (t < 0.12) { c.globalAlpha = (1 - t / 0.12) * 0.7; const g = c.createRadialGradient(x, y, 0, x, y, S * 0.2); g.addColorStop(0, '#ffffff'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(x - S * 0.2, y - S * 0.2, S * 0.4, S * 0.4); }
    for (const q of chips) { const u = t - q.d; if (u < 0 || u > 1.3) continue; const X = x + q.vx * u, Y = y + q.vy * u + 620 * u * u, a = q.r + q.w * u, glint = Math.abs(Math.sin(a * 1.7)); c.globalAlpha = Math.min(1, (1.3 - u) * 2) * (0.35 + glint * 0.65); c.fillStyle = glint > 0.75 ? '#ffffff' : '#bcd3dc'; c.beginPath(); q.p.forEach((l, i) => { const b = a + i * 2.1; c.lineTo(X + Math.cos(b) * q.s * l, Y + Math.sin(b) * q.s * l * (0.35 + glint * 0.65)); }); c.fill(); }
  } });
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
  crash: () => { wash('crash', 1100); jolt('jolt', 560); crack(1); navigator.vibrate?.(280); }, wall: () => { wash('scrape', 620); jolt('jolt2', 320); sparks(Math.random() < 0.5 ? -1 : 1); navigator.vibrate?.(110); },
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
/** 매 프레임. boost 0~1: 부스터, speed 0~1: 달리는 빠르기. 가장자리의 줄기와 어두워지는 둘레로 속도를 전한다 */
let speedK = 0;
export function paint(dt, boost, speed = 0) {
  if (!cv) { if (!boost && !speed) return; setup(); } speedK += ((calm() || $('game').classList.contains('cine') ? 0 : speed) - speedK) * Math.min(1, dt * 4); boostK += ((calm() ? boost * 0.35 : boost) - boostK) * Math.min(1, dt * 7); if (boostK < 0.01 && speedK < 0.03 && !marks.length) { if (paint.on) { c.clearRect(0, 0, W, H); paint.on = false; } return; }
  paint.on = true; c.clearRect(0, 0, W, H);
  if (speedK > 0.03) { // 시야 가장자리가 좁아지고 줄기가 스친다
    const D = Math.hypot(W, H) / 2, g = c.createRadialGradient(W / 2, H * 0.48, D * (0.72 - speedK * 0.16), W / 2, H * 0.48, D * 1.04); g.addColorStop(0, 'rgba(4,7,11,0)'); g.addColorStop(1, `rgba(4,7,11,${0.5 * speedK})`); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.fillStyle = '#ffffff'; for (let i = 0, n = Math.round(26 * speedK); i < n; i++) { const a = R(6.283), r0 = D * R(0.98, 0.7), L = D * R(0.3, 0.08) * (0.5 + speedK), w = R(0.0022, 0.0006), ca = Math.cos(a), sa = Math.sin(a), X = W / 2, Y = H * 0.47, e = r0 + L; c.globalAlpha = speedK * R(0.28, 0.05); c.beginPath(); c.moveTo(X + ca * r0, Y + sa * r0); c.lineTo(X + Math.cos(a + w) * e, Y + Math.sin(a + w) * e); c.lineTo(X + Math.cos(a - w) * e, Y + Math.sin(a - w) * e); c.fill(); }
  }
  if (boostK > 0.01) { c.lineCap = 'butt'; const X = W / 2, Y = H * 0.46, D = Math.hypot(X, Y); for (let i = 0; i < 46; i++) { const a = R(6.283), r0 = D * R(0.95, 0.52), L = D * R(0.5, 0.12); c.globalAlpha = boostK * R(0.5, 0.08); c.strokeStyle = i % 3 ? '#d6feff' : '#00f5ff'; c.lineWidth = R(2.4, 0.5); c.beginPath(); c.moveTo(X + Math.cos(a) * r0, Y + Math.sin(a) * r0); c.lineTo(X + Math.cos(a) * (r0 + L), Y + Math.sin(a) * (r0 + L)); c.stroke(); } }
  marks = marks.filter(m => (m.t += dt) < m.life); for (const m of marks) { c.save(); m.draw(m.t / m.life, m.t); c.restore(); } c.globalAlpha = 1;
}
export function clear() { marks = []; boostK = speedK = 0; last = ''; if (c) c.clearRect(0, 0, W, H); const w = $('wash'); if (w) w.className = ''; }
