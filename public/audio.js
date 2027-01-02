// 게임 소리. 모두 즉석에서 합성한다. 전체 · 엔진 · 효과음 · 환경음을 따로 조절할 수 있다.
let ctx, master, engineBus, fxBus, ambBus, hall, osc, osc2, sub, filt, eng, roar, road, wind, white, muted = false;
const mix = { volume: 0.6, engine: 0.8, effects: 0.9, ambient: 0.7 };
const level = v => Math.max(0, Math.min(1, v)) ** 1.5; // 귀에는 이쪽이 고르게 들린다

export function initAudio() {
  if (ctx) return ctx.resume();
  ctx = new AudioContext(); const out = ctx.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 5; out.connect(ctx.destination);
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
  master = gain(0, out); engineBus = gain(1, master); fxBus = gain(1, master); ambBus = gain(1, master);
  const ir = ctx.createBuffer(2, ctx.sampleRate * 1.6, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3.2; }
  const conv = ctx.createConvolver(); conv.buffer = ir; conv.connect(fxBus); hall = gain(0.28, conv);
  white = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); { const d = white.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  // 엔진: 두 톱니파 + 낮은 울림 + 배기 소음
  const curve = new Float32Array(257); for (let i = 0; i < 257; i++) curve[i] = Math.tanh((i / 128 - 1) * 2.4);
  const shape = ctx.createWaveShaper(); shape.curve = curve; osc = ctx.createOscillator(); osc2 = ctx.createOscillator(); sub = ctx.createOscillator(); osc.type = osc2.type = 'sawtooth'; sub.type = 'triangle';
  filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.Q.value = 1.1; eng = gain(0, engineBus); filt.connect(eng);
  osc.connect(gain(0.55, shape)); osc2.connect(gain(0.45, shape)); shape.connect(filt); sub.connect(gain(0.7, eng)); for (const o of [osc, osc2, sub]) o.start();
  roar = bed('bandpass', 420, 0.8, engineBus); road = bed('bandpass', 600, 0.5, fxBus); wind = bed('bandpass', 500, 0.7, ambBus);
  applyMix();
}
function bed(type, f, Q, to) { const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = white; s.loop = true; s.loopStart = Math.random(); b.type = type; b.frequency.value = f; b.Q.value = Q; g.gain.value = 0; s.connect(b); b.connect(g); g.connect(to); s.start(0, Math.random()); return { f: b.frequency, q: b.Q, g: g.gain }; }
function applyMix() { if (!ctx) return; const t = ctx.currentTime; master.gain.setTargetAtTime(muted ? 0 : level(mix.volume), t, 0.03); engineBus.gain.setTargetAtTime(level(mix.engine), t, 0.03); fxBus.gain.setTargetAtTime(level(mix.effects), t, 0.03); ambBus.gain.setTargetAtTime(level(mix.ambient), t, 0.03); }
/** 설정값 { volume, engine, effects, ambient } (0~1)을 그대로 넘긴다 */
export function setMix(m) { for (const k in mix) if (typeof m[k] === 'number') mix[k] = m[k]; applyMix(); }
export function toggleMute() { muted = !muted; applyMix(); return muted; }
export const isMuted = () => muted;

/** 엔진음은 팀 모두에게 들린다. 페달을 밟는 사람에게는 밟은 만큼 더 크고 거칠게 들린다 */
export function engine(rpm, on, thr, boost = 0) {
  if (!ctx) return; const t = ctx.currentTime, f = 34 + rpm * 128, w = thr === undefined ? 0.7 : thr;
  osc.frequency.setTargetAtTime(f, t, 0.04); osc2.frequency.setTargetAtTime(f * 1.505, t, 0.04); sub.frequency.setTargetAtTime(f / 2, t, 0.05);
  filt.frequency.setTargetAtTime((260 + rpm * 1500) * (0.65 + w * 0.7) * (boost > 0 ? 1.5 : 1), t, 0.05);
  eng.gain.setTargetAtTime(on ? (0.09 + rpm * 0.1) * (0.65 + w * 0.55) : 0, t, 0.08);
  roar.f.setTargetAtTime(boost > 0 ? 900 : 260 + rpm * 420, t, 0.08); roar.g.setTargetAtTime(on ? rpm * 0.05 * (0.4 + w) + (boost > 0 ? 0.3 : 0) : 0, t, boost > 0 ? 0.05 : 0.15);
}
// 노면: [중심 주파수, 세기, 좁기]
const ROAD = { asphalt: [520, 0.05, 0.5], broken: [330, 0.16, 0.6], dirt: [420, 0.17, 0.5], sand: [1500, 0.16, 0.5], mud: [260, 0.24, 0.9], snow: [2600, 0.17, 0.8], ice: [4200, 0.09, 1.4], water: [1100, 0.42, 0.4], wood: [190, 0.3, 1.2] };
/** 바퀴가 구르는 소리. 눈은 뽀드득, 물은 쏴아 */
export function rolling(surface, kmh, slide, air) {
  if (!ctx) return; const t = ctx.currentTime, [f, g, q] = ROAD[surface] ?? ROAD.asphalt, v = Math.min(1, kmh / 130), crunch = surface === 'snow' || surface === 'broken' || surface === 'wood' ? 0.6 + 0.4 * Math.sin(t * (18 + kmh * 0.35)) : 1;
  const skid = slide && !['snow', 'water', 'mud', 'sand'].includes(surface);
  road.f.setTargetAtTime(skid ? 1750 + Math.sin(t * 23) * 160 : f * (0.75 + v * 0.6), t, 0.05); road.q.setTargetAtTime(skid ? 7 : q, t, 0.05); road.g.setTargetAtTime(air ? 0 : skid ? 0.5 * Math.min(1, v * 2) : g * v * crunch, t, 0.05);
}
let nextBird = 0;
/** 맵의 공기: 폭풍이 오면 바람이 커지고, 정글은 벌레와 새, 설원은 낮은 바람 */
export function ambience(map, gust = 0, kmh = 0) {
  if (!ctx) return; const t = ctx.currentTime, v = Math.min(1, kmh / 170); if (!map) return wind.g.setTargetAtTime(0, t, 0.2);
  const base = { kaist: 0.015, wasteland: 0.05, frozen: 0.075, jungle: 0.02 }[map] ?? 0.02; wind.f.setTargetAtTime((map === 'frozen' ? 700 : 380) + Math.sin(t * 0.6) * 160 + gust * 500 + v * 1250, t, 0.2); wind.g.setTargetAtTime(base * (1 + 0.5 * Math.sin(t * 0.9)) + gust * 0.5 + v * v * 0.4 * (1 + 0.16 * Math.sin(t * 5.3) * Math.sin(t * 3.1)), t, 0.2); // 빠를수록 바람이 귀를 때린다
  if (t > nextBird) { nextBird = t + { jungle: 0.5, kaist: 2.6, frozen: 9, wasteland: 7 }[map] * (0.6 + Math.random()); const to = ambBus;
    if (map === 'jungle') { if (Math.random() < 0.55) for (let i = 0; i < 4; i++) tone(3900 + Math.random() * 500, 0.05, 'sine', 0.03, 4300, i * 0.07, to); else { const f = 900 + Math.random() * 1400; tone(f, 0.22, 'sine', 0.07, f * 1.7, 0, to); tone(f * 1.7, 0.25, 'sine', 0.06, f * 0.9, 0.24, to); } }
    if (map === 'kaist') { const f = 2300 + Math.random() * 1200; for (let i = 0; i < 3; i++) tone(f, 0.08, 'sine', 0.035, f * 1.25, i * 0.13, to); }
    if (map === 'wasteland') tone(1500, 0.9, 'sine', 0.03, 850, 0, to); if (map === 'frozen') tone(420, 1.8, 'sine', 0.02, 300, 0, to); }
}
let pour = null;
/** 폭포. 멀면 낮은 울림만, 가까우면 물이 부서지는 높은 소리까지 들린다. at: { d, pan }이나 없음 */
export function torrent(at) {
  if (!ctx) return; const k = at && !muted ? Math.max(0, 1 - at.d / 150) : 0; if (!pour) { if (k <= 0) return; const pan = ctx.createStereoPanner(); pan.connect(ambBus); pour = { pan: pan.pan, low: bed('lowpass', 210, 0.5, pan), mid: bed('bandpass', 760, 0.45, pan), high: bed('highpass', 3200, 0.3, pan) }; }
  const t = ctx.currentTime, near = k * k, w = 1 + 0.12 * Math.sin(t * 2.3) + 0.08 * Math.sin(t * 5.9); pour.pan.setTargetAtTime(k ? at.pan * 0.7 * Math.min(1, at.d / 20) : 0, t, 0.1);
  pour.low.g.setTargetAtTime(near * 1.5, t, 0.15); pour.mid.g.setTargetAtTime(near * 0.75 * w, t, 0.1); pour.mid.f.setTargetAtTime(520 + near * 620, t, 0.2); pour.high.g.setTargetAtTime(near * near * 0.34 * w, t, 0.1);
}
let went = 0;
/** 길가의 기둥과 나무가 휙휙 스쳐 가는 소리. 달린 거리로 세므로 빠를수록 잦고 짧고 높다 */
export function passing(kmh, dt) {
  if (!ctx || muted || kmh < 70) { went = 0; return; } went += kmh / 3.6 * dt; if (went < 21) return; went = -Math.random() * 9;
  const t = ctx.currentTime, d = 13 / kmh + 0.07, v = Math.min(1, (kmh - 60) / 140), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner(), side = Math.random() < 0.5 ? -1 : 1; s.buffer = white; f.type = 'bandpass'; f.Q.value = 0.9; f.frequency.setValueAtTime(900 + v * 1500, t); f.frequency.exponentialRampToValueAtTime(330, t + d * 2); p.pan.setValueAtTime(side * 0.3, t); p.pan.linearRampToValueAtTime(side, t + d);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05 + v * 0.17, t + d * 0.7); g.gain.exponentialRampToValueAtTime(0.0006, t + d * 2); s.connect(f); f.connect(g); g.connect(p); p.connect(ambBus); s.start(t, Math.random() * 1.5); s.stop(t + d * 2 + 0.02);
}
/** 경기가 끝나면 이어지는 소리를 모두 멈춘다 */
export function hush() { engine(0, false); if (!ctx) return; for (const b of [roar, road, wind, ...(pour ? [pour.low, pour.mid, pour.high] : [])]) b.g.setTargetAtTime(0, ctx.currentTime, 0.1); }

function out(g, to, wet) { g.connect(to ?? fxBus); if (wet) g.connect(hall); }
function tone(f, dur, type = 'square', vol = 0.12, to = f, at = 0, bus, wet) {
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.008, dur / 4)); g.gain.exponentialRampToValueAtTime(0.0006, t + dur); o.connect(g); out(g, bus, wet); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, freq, vol = 0.5, { to = freq, type = 'lowpass', q = 0.7, at = 0, attack = 0.004, wet } = {}) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime + at; s.buffer = white; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0006, t + dur); s.connect(f); f.connect(g); out(g, null, wet); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.02);
}
const bell = (f, at = 0, vol = 0.16, dur = 0.5) => { tone(f, dur, 'sine', vol, f, at, null, true); tone(f * 2.01, dur * 0.5, 'sine', vol * 0.35, f * 2.01, at, null, true); };
const shards = (n, lo = 2400, span = 4200) => { for (let i = 0; i < n; i++) tone(lo + Math.random() * span, 0.08 + Math.random() * 0.16, 'sine', 0.05, lo, 0.02 + Math.random() * 0.35, null, true); };
/** 앞유리가 깨지는 소리: 탁 하고 금이 가고, 짧은 균열음이 잇따르고, 잔조각이 쏟아진다 */
const glass = () => { noise(0.05, 5200, 0.75, { type: 'highpass' }); noise(0.16, 3400, 0.5, { type: 'bandpass', q: 1.6, to: 1900, at: 0.01, wet: true }); for (let i = 0; i < 9; i++) noise(0.022, 3200 + Math.random() * 4200, 0.3, { type: 'bandpass', q: 4, at: 0.05 + Math.random() ** 1.6 * 0.5 }); shards(14, 3200, 4800); };
const FX = {
  // 충돌: 쿵 하는 낮은 소리, 구겨지는 철판, 깨지는 유리
  crash: () => { tone(120, 0.45, 'sine', 0.95, 34); noise(0.5, 2600, 0.9, { to: 240, wet: true }); noise(0.22, 900, 0.7, { type: 'bandpass', q: 2.5, at: 0.05 }); tone(210, 0.3, 'sawtooth', 0.16, 70, 0.03); glass(); },
  wall: () => { noise(0.55, 3200, 0.45, { type: 'bandpass', q: 3, to: 1500 }); noise(0.3, 700, 0.5); tone(150, 0.18, 'sine', 0.5, 60); },
  cone: () => noise(0.14, 2500, 0.45), oil: () => { noise(0.85, 2400, 0.4, { type: 'bandpass', q: 9, to: 900 }); tone(700, 0.6, 'sine', 0.07, 220); },
  ice: () => { noise(0.7, 6200, 0.3, { type: 'bandpass', q: 5, to: 2600 }); shards(6, 3200, 3000); }, mud: () => { noise(0.45, 700, 0.8, { to: 130 }); for (let i = 0; i < 3; i++) tone(190 - i * 30, 0.12, 'sine', 0.35, 70, i * 0.09); },
  splash: () => { noise(0.9, 1500, 0.95, { to: 380, attack: 0.02, wet: true }); noise(0.6, 5200, 0.35, { type: 'bandpass', q: 0.6, at: 0.05 }); for (let i = 0; i < 7; i++) tone(700 + Math.random() * 900, 0.06, 'sine', 0.05, 1500, 0.25 + Math.random() * 0.5); },
  powder: () => { noise(0.5, 5200, 0.42, { type: 'bandpass', q: 0.5, to: 1800, attack: 0.02 }); for (let i = 0; i < 5; i++) noise(0.05, 3000, 0.22, { type: 'bandpass', q: 3, at: i * 0.06 }); },
  drift: () => noise(0.4, 1800, 0.3, { type: 'bandpass', q: 7, to: 1400 }), shift: () => { noise(0.06, 900, 0.22); tone(95, 0.07, 'sine', 0.3, 60); },
  // 빈 부스터: 밸브만 열렸다가 김이 빠지고 엔진이 헛기침한다
  empty: () => { noise(0.05, 4000, 0.5, { type: 'highpass' }); noise(0.55, 3000, 0.4, { type: 'bandpass', q: 1.2, to: 350, at: 0.05 }); for (let i = 0; i < 3; i++) tone(92 - i * 14, 0.1, 'sawtooth', 0.26, 46, 0.14 + i * 0.13); },
  charged: () => { noise(0.35, 700, 0.3, { type: 'bandpass', q: 2, to: 4200, attack: 0.12 }); bell(988, 0.16); bell(1319, 0.25, 0.2); }, boost: () => { tone(70, 0.9, 'sine', 0.8, 32); noise(1.9, 5200, 0.8, { to: 520, attack: 0.03, wet: true }); tone(150, 1.3, 'sawtooth', 0.12, 760); },
  horn: () => { for (const f of [392, 494]) tone(f, 0.24, 'sawtooth', 0.13, f, 0, null, true); }, tick: () => { tone(1250, 0.05, 'triangle', 0.3, 1000); noise(0.03, 3000, 0.25); }, miss: () => { tone(170, 0.32, 'sawtooth', 0.17, 92); tone(178, 0.32, 'square', 0.06, 96); },
  mission: () => { tone(58, 0.9, 'sawtooth', 0.28, 50, 0, null, true); bell(440, 0.05, 0.16); bell(415, 0.28, 0.16); }, solve: () => { noise(0.7, 260, 0.45, { to: 900 }); [523, 659, 784, 1047].forEach((f, i) => bell(f, i * 0.085, 0.15)); },
  checkpoint: () => { noise(0.3, 1200, 0.16, { type: 'bandpass', q: 1, to: 5200, attack: 0.1 }); bell(784, 0.03); bell(1175, 0.13, 0.2); }, shortcut: () => [659, 880, 1175, 1568].forEach((f, i) => bell(f, i * 0.06, 0.14)),
  open: () => { noise(0.7, 500, 0.35, { to: 1600 }); tone(440, 0.4, 'triangle', 0.2, 880, 0, null, true); }, jump: () => noise(0.5, 500, 0.3, { to: 1800, attack: 0.1 }), land: () => { tone(85, 0.3, 'sine', 0.85, 36); noise(0.28, 700, 0.55, { to: 160 }); },
  respawn: () => { noise(0.8, 3000, 0.25, { type: 'bandpass', q: 1.4, to: 300 }); tone(520, 0.6, 'sine', 0.18, 180, 0, null, true); }, reset: () => FX.respawn(), call: () => bell(880, 0, 0.14, 0.16),
  // 맵 이벤트: 짧은 경보 두 번과 낮은 울림. 무엇이 오는지는 네비게이터의 그림이 알려 준다
  warn: () => { for (let i = 0; i < 3; i++) { tone(740, 0.13, 'square', 0.1, 740, i * 0.3, null, true); tone(587, 0.13, 'square', 0.1, 587, i * 0.3 + 0.15, null, true); } tone(48, 1.6, 'sine', 0.6, 40); noise(2.4, 180, 0.35, { to: 420, attack: 1.2 }); },
  avalanche: () => { noise(2.2, 900, 1, { to: 120, attack: 0.05, wet: true }); noise(0.9, 5200, 0.35, { type: 'bandpass', q: 0.5, to: 1400 }); tone(70, 1.4, 'sine', 0.8, 30); }, rock: () => { tone(95, 0.6, 'sine', 1, 28); noise(0.6, 1500, 0.9, { to: 180, wet: true }); for (let i = 0; i < 5; i++) noise(0.08, 900 + i * 200, 0.35, { at: 0.12 + i * 0.07 }); glass(); },
  fruit: () => { noise(0.18, 1100, 0.6, { to: 260 }); tone(320, 0.16, 'sine', 0.3, 90); noise(0.7, 2200, 0.3, { type: 'bandpass', q: 8, to: 1000, at: 0.1 }); }, robot: () => { noise(0.25, 2400, 0.55, { to: 500 }); tone(140, 0.2, 'sine', 0.5, 60); tone(1400, 0.14, 'square', 0.07, 900, 0.1); tone(1000, 0.3, 'square', 0.07, 420, 0.26); },
  broken: () => { noise(1.8, 2600, 0.5, { type: 'bandpass', q: 1, to: 300 }); for (let i = 0; i < 5; i++) tone(96 - i * 11, 0.13, 'sawtooth', 0.26, 44, i * 0.17); }, fixed: () => { for (let i = 0; i < 3; i++) tone(2100, 0.04, 'triangle', 0.25, 1500, i * 0.09); bell(660, 0.3); bell(990, 0.4, 0.2); },
  count: () => { tone(110, 0.16, 'sine', 0.5, 70); bell(523, 0, 0.2, 0.25); }, go: () => { tone(70, 0.6, 'sine', 0.7, 40); for (const f of [523, 784, 1046]) bell(f, 0, 0.18, 0.8); },
  // 완주: 환호가 부풀어 오르고 화음이 쌓인다
  item: () => [660, 880, 1175].forEach((f, i) => tone(f, 0.11, 'triangle', 0.14, f, i * 0.06, null, true)), useshield: () => { tone(320, 0.5, 'sine', 0.2, 960, 0, null, true); noise(0.4, 2400, 0.1, { to: 5200 }); }, guard: () => { tone(1500, 0.35, 'triangle', 0.2, 500, 0, null, true); noise(0.25, 3200, 0.3); },
  useboost: () => tone(220, 0.35, 'sawtooth', 0.12, 880), userepair: () => [0, 0.11, 0.22].forEach(a => noise(0.06, 2600, 0.35, { at: a })), usesweep: () => noise(0.8, 700, 0.35, { to: 3600, attack: 0.15 }), usehint: () => [988, 1319].forEach((f, i) => tone(f, 0.22, 'sine', 0.15, f, i * 0.1, null, true)), useink: () => tone(500, 0.25, 'sine', 0.2, 130), inked: () => { noise(0.35, 420, 0.5, { to: 160 }); tone(190, 0.3, 'sine', 0.22, 70); },
  finish: () => { noise(5.5, 900, 0.34, { type: 'bandpass', q: 0.5, to: 1300, attack: 0.9, wet: true }); noise(1.6, 300, 0.5, { to: 3200, attack: 0.5 }); [[0, 130.8, 196, 261.6], [1.45, 174.6, 261.6, 349.2], [2.9, 196, 293.7, 392], [3.75, 261.6, 392, 523.3]].forEach(([at, ...c], k) => c.forEach((f, i) => { tone(f, k === 3 ? 2.8 : 1.5, 'sawtooth', 0.075, f, at, null, true); tone(f * 2, 0.9, 'triangle', 0.09, f * 2, at + i * 0.13, null, true); })); for (let i = 0; i < 10; i++) noise(0.2, 2600, 0.2, { at: 0.4 + Math.random() * 4, wet: true }); },
};
export function fx(name) { if (ctx && !muted) FX[name]?.(); }
