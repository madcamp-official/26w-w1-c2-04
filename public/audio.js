let ctx, master, osc, osc2, filt, eng, muted = false, volume = 0.5;
export function initAudio() {
  if (ctx) return ctx.resume();
  ctx = new AudioContext();
  master = ctx.createGain(); master.gain.value = muted ? 0 : volume; master.connect(ctx.destination);
  osc = ctx.createOscillator(); osc2 = ctx.createOscillator();
  osc.type = 'sawtooth'; osc2.type = 'square';
  filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 500;
  eng = ctx.createGain(); eng.gain.value = 0;
  osc.connect(filt); osc2.connect(filt); filt.connect(eng); eng.connect(master);
  osc.start(); osc2.start();
}
// 엔진음은 팀 모두에게 들린다. 속도와 자동 변속이 귀로 전해진다. 페달을 밟는 사람에게는 밟은 만큼 더 크고 거칠게 들린다.
export function engine(rpm, on, thr) {
  if (!ctx) return;
  const t = ctx.currentTime, f = 38 + rpm * 120;
  osc.frequency.setTargetAtTime(f, t, 0.04);
  osc2.frequency.setTargetAtTime(f / 2, t, 0.04);
  filt.frequency.setTargetAtTime((250 + rpm * 1100) * (thr === undefined ? 1 : 0.8 + thr * 0.9), t, 0.05);
  eng.gain.setTargetAtTime(on ? (0.1 + rpm * 0.08) * (thr === undefined ? 1 : 0.75 + thr * 0.75) : 0, t, 0.08);
}
export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : volume;
  return muted;
}
export function setVolume(v) { volume = v; if (master && !muted) master.gain.value = v; }
function tone(f, dur, type = 'square', vol = 0.12, to = f) {
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(); o.stop(t + dur);
}
function noise(dur, freq, vol = 0.5) {
  const b = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = b; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(master); s.start();
}
const FX = {
  crash: () => noise(0.6, 900, 0.9), wall: () => noise(0.35, 1400, 0.6), cone: () => noise(0.12, 2500, 0.4),
  oil: () => tone(900, 0.5, 'sine', 0.15, 300), drift: () => noise(0.45, 3200, 0.28),
  shift: () => noise(0.04, 1200, 0.12), empty: () => tone(150, 0.15), charged: () => { tone(988, 0.09, 'triangle', 0.3); setTimeout(() => tone(1319, 0.2, 'triangle', 0.3), 80); }, boost: () => { noise(1.4, 1500, 0.7); tone(160, 1.2, 'sawtooth', 0.12, 620); }, horn: () => { tone(415, 0.14); tone(523, 0.14); },
  tick: () => tone(880, 0.08, 'triangle', 0.25), miss: () => tone(170, 0.3, 'sawtooth', 0.15, 110),
  mission: () => { tone(660, 0.12, 'triangle', 0.3); setTimeout(() => tone(880, 0.2, 'triangle', 0.3), 130); },
  solve: () => [523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 0.18, 'triangle', 0.3), i * 90)),
  checkpoint: () => { tone(784, 0.1, 'triangle', 0.28); setTimeout(() => tone(1175, 0.22, 'triangle', 0.28), 90); },
  shortcut: () => [659, 880, 1175].forEach((f, i) => setTimeout(() => tone(f, 0.12, 'triangle', 0.25), i * 60)),
  open: () => { noise(0.5, 900, 0.3); tone(440, 0.3, 'triangle', 0.25, 880); }, jump: () => noise(0.3, 700, 0.25), land: () => noise(0.25, 500, 0.8), respawn: () => tone(500, 0.35, 'sine', 0.2, 250), reset: () => tone(500, 0.35, 'sine', 0.2, 250),
  call: () => tone(700, 0.07, 'sine', 0.2),
  go: () => tone(1046, 0.5, 'triangle', 0.35), count: () => tone(523, 0.15, 'triangle', 0.3),
  finish: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'triangle', 0.3), i * 130)),
};
export function fx(name) { if (ctx && !muted) FX[name]?.(); }
