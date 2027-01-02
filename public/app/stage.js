// 미니게임 창 안의 기계. 바늘, 파형, 수평기, 압력계를 맵의 물건답게 그린다. 판정은 서버가 하고 여기서는 보여 주기만 한다.
const INK = {
  kaist: { bg: ['#0a1626', '#050b14'], rim: ['#f3f6f8', '#8d98a2', '#d5dce1'], ink: '#dcecff', dim: '#3a5a80', on: '#43b4ff', ok: '#3fe39a', hot: '#ff6b3d', name: 'GATE CONTROL' },
  frozen: { bg: ['#12344a', '#071a28'], rim: ['#ffffff', '#86a9bd', '#e2f2fa'], ink: '#e9f8ff', dim: '#3f6f8a', on: '#7fdcff', ok: '#7dffc9', hot: '#ff8a7a', name: 'PRESSURE' },
  jungle: { bg: ['#26301a', '#0d120a'], rim: ['#f4d488', '#7a5620', '#d9a94c'], ink: '#fbeec6', dim: '#5d6a3a', on: '#ffc94d', ok: '#a9ec6c', hot: '#ff8f5c', name: '' },
  wasteland: { bg: ['#2b1a0e', '#0e0805'], rim: ['#c9a487', '#4a2d1b', '#8e6144'], ink: '#ffe6c2', dim: '#6d4826', on: '#ffae2b', ok: '#e8f05a', hot: '#ff5a36', name: 'PSI' },
};
let press = 0, seen = null, needleX = 0.5; const rnd = (i, k = 0) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5; return v - Math.floor(v); };
export const reset = () => { seen = null; press = 0; };
function rim(c, K, x, y, r, w) { const g = c.createLinearGradient(x - r, y - r, x + r, y + r); g.addColorStop(0, K.rim[0]); g.addColorStop(0.5, K.rim[1]); g.addColorStop(1, K.rim[2]); c.strokeStyle = g; c.lineWidth = w; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); c.strokeStyle = '#0008'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, r - w / 2, 0, 7); c.stroke(); }
/** 유리 너머의 어두운 바탕 */
function well(c, K, W, H) { const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, K.bg[1]); g.addColorStop(0.5, K.bg[0]); g.addColorStop(1, K.bg[1]); c.fillStyle = g; c.fillRect(0, 0, W, H); }
function shine(c, map, W, H, t) { // 겉유리: 비스듬한 반사와 맵의 흔적
  const g = c.createLinearGradient(0, 0, W * 0.5, H); g.addColorStop(0, '#ffffff2b'); g.addColorStop(0.35, '#ffffff0a'); g.addColorStop(0.36, '#ffffff00'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  if (map === 'frozen') for (let i = 0; i < 46; i++) { const e = i % 2, x = rnd(i) * W, d = rnd(i, 2) ** 2 * 46, y = e ? H - d : d, r = 14 + rnd(i, 3) * 26, q = c.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, '#f2fbff66'); q.addColorStop(1, '#f2fbff00'); c.fillStyle = q; c.fillRect(x - r, y - r, r * 2, r * 2); }
  if (map === 'wasteland') { c.strokeStyle = '#ffe6c21c'; c.lineWidth = 1.4; for (let i = 0; i < 16; i++) { const x = rnd(i) * W, y = rnd(i, 1) * H; c.beginPath(); c.moveTo(x, y); c.lineTo(x + rnd(i, 2) * 90 - 45, y + rnd(i, 3) * 26 - 13); c.stroke(); } }
  if (map === 'kaist') { c.fillStyle = '#ffffff07'; for (let y = 0; y < H; y += 4) c.fillRect(0, y, W, 1.5); } void t;
}
const arcText = (c, s, x, y, size, color, font = '700') => { c.fillStyle = color; c.font = `${font} ${size}px "Barlow Condensed",Pretendard,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, x, y); };

const DRAW = {
  /** 부채꼴 계기판. 값 0~1이 왼쪽 끝에서 오른쪽 끝까지다 */
  timing(c, K, W, H, m, t, v) {
    const x = W / 2, y = H * 1.72, R = H * 1.5, A = 0.62, at = u => -Math.PI / 2 + (u * 2 - 1) * A, ring = (r, a, b, w, s) => { c.strokeStyle = s; c.lineWidth = w; c.beginPath(); c.arc(x, y, r, at(a), at(b)); c.stroke(); };
    ring(R - 26, 0, 1, 44, '#00000066'); ring(R - 26, 0, 1, 40, K.dim + '66'); const a = m.zone - m.width / 2, b = m.zone + m.width / 2, hit = v > a && v < b; c.shadowColor = K.ok; c.shadowBlur = hit ? 34 : 14; ring(R - 26, a, b, 40, K.ok); c.shadowBlur = 0; c.save(); c.beginPath(); c.arc(x, y, R - 6, at(a), at(b)); c.arc(x, y, R - 46, at(b), at(a), true); c.clip(); c.strokeStyle = '#0003'; c.lineWidth = 6; for (let i = -40; i < 40; i++) { c.beginPath(); c.moveTo(x + i * 18, 0); c.lineTo(x + i * 18 - 70, H); c.stroke(); } c.restore();
    for (let i = 0; i <= 40; i++) { const q = at(i / 40), big = i % 5 === 0, r0 = R - 54, r1 = r0 - (big ? 20 : 10); c.strokeStyle = K.ink + (big ? '' : '88'); c.lineWidth = big ? 3.5 : 2; c.beginPath(); c.moveTo(x + Math.cos(q) * r0, y + Math.sin(q) * r0); c.lineTo(x + Math.cos(q) * r1, y + Math.sin(q) * r1); c.stroke(); if (i % 10 === 0) arcText(c, i * 5 / 2, x + Math.cos(q) * (r1 - 18), y + Math.sin(q) * (r1 - 18), 24, K.ink); }
    const q = at(v), px = -Math.sin(q), py = Math.cos(q), nx = x + Math.cos(q) * (R - 4), ny = y + Math.sin(q) * (R - 4), bx = x + Math.cos(q) * (R * 0.5), by = y + Math.sin(q) * (R * 0.5); for (const [o, s] of [[6, '#0007'], [0, hit ? '#ffffff' : K.hot]]) { c.fillStyle = s; c.beginPath(); c.moveTo(nx + o, ny + o); c.lineTo(bx + px * 9 + o, by + py * 9 + o); c.lineTo(bx - px * 9 + o, by - py * 9 + o); c.fill(); }
  },
  /** 경적의 공기압. 누를 때마다 바늘이 튀고 소리 고리가 번진다 */
  horn(c, K, W, H, m, t) {
    const k = m.n / m.goal, x = H * 0.62, y = H * 0.5; needleX += (k - needleX) * 0.25; for (let i = 0; i < 7; i++) { const u = (t * 1.6 + i / 7) % 1, r = 50 + u * W * 0.72; c.strokeStyle = K.on; c.globalAlpha = (1 - u) * (0.1 + press * 0.9); c.lineWidth = 7 * (1 - u) + 1; c.beginPath(); c.arc(x + 90, y, r, -0.5, 0.5); c.stroke(); } c.globalAlpha = 1;
    // 나팔: 통, 벌어진 입, 고정 띠
    c.save(); c.translate(x, y); c.rotate((Math.random() - 0.5) * press * 0.06); c.scale(1 + press * 0.05, 1 + press * 0.05); const g = c.createLinearGradient(0, -60, 0, 60); g.addColorStop(0, K.rim[2]); g.addColorStop(0.3, K.rim[0]); g.addColorStop(0.55, K.rim[1]); g.addColorStop(1, K.rim[2]); c.fillStyle = g; c.strokeStyle = '#000a'; c.lineWidth = 3; c.beginPath(); c.moveTo(-96, -15); c.lineTo(-20, -17); c.bezierCurveTo(30, -20, 62, -44, 84, -66); c.lineTo(84, 66); c.bezierCurveTo(62, 44, 30, 20, -20, 17); c.lineTo(-96, 15); c.closePath(); c.fill(); c.stroke(); c.beginPath(); c.ellipse(84, 0, 15, 66, 0, 0, 7); c.fillStyle = '#0a0a0c'; c.fill(); c.stroke(); c.fillStyle = K.rim[1]; c.fillRect(-64, -23, 13, 46); c.fillRect(-30, -24, 13, 48); c.restore();
    const X = W - H * 0.62; c.fillStyle = '#0006'; c.beginPath(); c.arc(X, y, H * 0.42, 0, 7); c.fill(); for (let i = 0; i <= 20; i++) { const a = Math.PI * (0.78 + i / 20 * 1.44), on = i / 20 <= needleX; c.strokeStyle = i > 15 ? K.ok : on ? K.on : K.dim; c.lineWidth = 7; c.beginPath(); c.moveTo(X + Math.cos(a) * H * 0.37, y + Math.sin(a) * H * 0.37); c.lineTo(X + Math.cos(a) * H * 0.28, y + Math.sin(a) * H * 0.28); c.stroke(); } const a = Math.PI * (0.78 + Math.min(1, needleX + press * 0.03) * 1.44); c.strokeStyle = K.hot; c.lineWidth = 6; c.lineCap = 'round'; c.beginPath(); c.moveTo(X, y); c.lineTo(X + Math.cos(a) * H * 0.33, y + Math.sin(a) * H * 0.33); c.stroke(); c.lineCap = 'butt'; c.fillStyle = K.rim[0]; c.beginPath(); c.arc(X, y, 11, 0, 7); c.fill(); rim(c, K, X, y, H * 0.43, 9); arcText(c, `${m.n}/${m.goal}`, X, y + H * 0.24, 27, K.ink, '800');
  },
  /** 오실로스코프. 잡음에 묻힌 파형이 맞춰 갈수록 또렷해진다 */
  tune(c, K, W, H, m, t) {
    c.strokeStyle = K.dim + '55'; c.lineWidth = 1.5; c.beginPath(); for (let x = 0; x <= W; x += W / 16) { c.moveTo(x, 0); c.lineTo(x, H); } for (let y = 0; y <= H; y += H / 6) { c.moveTo(0, y); c.lineTo(W, y); } c.stroke(); const k = m.sig, line = (w, s, j) => { c.strokeStyle = s; c.lineWidth = w; c.beginPath(); for (let x = 0; x <= W; x += 5) c.lineTo(x, H * 0.46 + Math.sin(x * 0.034 + t * 9) * Math.sin(x / W * Math.PI) * H * 0.33 * k * k + (rnd(x + j, Math.floor(t * 30)) - 0.5) * H * 0.62 * (1 - k)); c.stroke(); }, s = m.ok ? K.ok : K.on; c.shadowColor = s; c.shadowBlur = 20; line(10, s + '44', 1); line(4, s, 0); c.shadowBlur = 0;
    for (let i = 0; i < 24; i++) { c.fillStyle = i / 24 < k ? (i > 19 ? K.ok : s) : K.dim + '66'; c.fillRect(W * 0.5 - 252 + i * 21, H - 26, 15, 14); } // 세기
    if (m.ok) arcText(c, 'LOCK', W - 70, 30, 34, K.ok, '800');
  },
  /** 밧줄에 매달린 거목. 가운데 표시 안에 붙잡아 둔다 */
  balance(c, K, W, H, m) {
    const x = W / 2 + m.x * W * 0.42, z = m.zone * W * 0.42, ok = Math.abs(m.x) < m.zone; c.fillStyle = (ok ? K.ok : K.on) + '22'; c.fillRect(W / 2 - z, 0, z * 2, H); c.strokeStyle = ok ? K.ok : K.on; c.lineWidth = 4; c.setLineDash([14, 10]); for (const s of [-1, 1]) { c.beginPath(); c.moveTo(W / 2 + s * z, 0); c.lineTo(W / 2 + s * z, H); c.stroke(); } c.setLineDash([]);
    c.strokeStyle = '#c9a566'; c.lineWidth = 9; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(W / 2 + s * 120, -6); c.lineTo(x + s * 104, H * 0.44 + s * m.x * 26); c.stroke(); } c.strokeStyle = '#7c5d2e'; c.lineWidth = 2; for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const u = i / 9, X = W / 2 + s * 120 + (x + s * 104 - W / 2 - s * 120) * u, Y = (H * 0.44 + s * m.x * 26) * u; c.beginPath(); c.moveTo(X - 5, Y + 4); c.lineTo(X + 5, Y - 4); c.stroke(); }
    c.save(); c.translate(x, H * 0.6); c.rotate(m.x * 0.25); const g = c.createLinearGradient(0, -38, 0, 38); g.addColorStop(0, '#b58d5f'); g.addColorStop(0.45, '#7a5735'); g.addColorStop(1, '#2e1d10'); c.fillStyle = g; c.beginPath(); c.roundRect(-170, -38, 340, 76, 16); c.fill(); c.strokeStyle = '#2a1a0d99'; c.lineWidth = 3; for (let i = 0; i < 16; i++) { const y = -32 + rnd(i) * 64, a = -160 + rnd(i, 1) * 240; c.beginPath(); c.moveTo(a, y); c.bezierCurveTo(a + 30, y + 5, a + 50, y - 5, a + 60 + rnd(i, 2) * 40, y); c.stroke(); } for (let i = 0; i < 26; i++) { c.fillStyle = ['#6d8f35cc', '#8cab48cc', '#4d6b27cc'][i % 3]; c.beginPath(); c.ellipse(-160 + rnd(i, 4) * 300, -37 + rnd(i, 5) * 10, 15, 7, rnd(i, 6), 0, 7); c.fill(); } for (const s of [-1, 1]) { c.fillStyle = '#c9a566'; c.fillRect(s * 104 - 12, -42, 24, 84); c.fillStyle = '#7c5d2e'; for (let i = 0; i < 3; i++) c.fillRect(s * 104 - 12 + i * 8, -42, 2, 84); } c.fillStyle = '#e2bd86'; c.beginPath(); c.ellipse(170, 0, 15, 38, 0, 0, 7); c.fill(); c.strokeStyle = '#9a713f'; for (const r of [0.35, 0.7]) { c.beginPath(); c.ellipse(170, 0, 15 * r, 38 * r, 0, 0, 7); c.stroke(); } c.restore();
  },
};
export const STAGED = Object.keys(DRAW);
/** 매 프레임. v: 바늘의 지금 값 */
export function stage(cv, map, m, v) {
  if (!cv || !m || !DRAW[m.type]) return; const c = cv.getContext('2d'), W = cv.width, H = cv.height, t = performance.now() / 1000, K = INK[map] ?? INK.kaist; if (seen !== null && m.n > seen) press = 1; seen = m.n; press *= 0.9; well(c, K, W, H); DRAW[m.type](c, K, W, H, m, t, v); shine(c, map, W, H, t);
  const g = c.createRadialGradient(W / 2, H / 2, H * 0.5, W / 2, H / 2, W * 0.62); g.addColorStop(0, '#0000'); g.addColorStop(1, '#000a'); c.fillStyle = g; c.fillRect(0, 0, W, H);
}
