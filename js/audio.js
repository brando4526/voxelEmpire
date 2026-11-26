// Tiny procedural sound effects via WebAudio (no external assets).
let ctx = null, master = null;
const last = {};
function ac() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = 0.35; master.connect(ctx.destination); }
    catch (e) { return null; }
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function tone(freq, dur, type = 'sine', vol = 0.3, when = 0, slide = 0) {
  const c = ac(); if (!c) return;
  const t = c.currentTime + when;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, vol = 0.3, freq = 1200, q = 1, when = 0, type = 'bandpass') {
  const c = ac(); if (!c) return;
  const t = c.currentTime + when;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = c.createBufferSource(); s.buffer = buf;
  const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t);
}
const SFX = {
  click: () => tone(900, 0.05, 'square', 0.08),
  select: () => { tone(520, 0.07, 'triangle', 0.15); tone(780, 0.08, 'triangle', 0.12, 0.05); },
  move: () => tone(440, 0.08, 'triangle', 0.12, 0, 1.3),
  hit: () => noise(0.08, 0.25, 2200, 2),
  arrow: () => noise(0.15, 0.12, 3500, 4, 0, 'highpass'),
  catapult: () => { noise(0.25, 0.3, 300, 1); tone(120, 0.2, 'sawtooth', 0.12, 0, 0.5); },
  explode: () => { noise(0.6, 0.5, 180, 0.7, 0, 'lowpass'); tone(70, 0.4, 'sine', 0.3, 0, 0.5); },
  collapse: () => { noise(1.4, 0.55, 140, 0.6, 0, 'lowpass'); noise(0.8, 0.25, 800, 1, 0.1); },
  death: () => { noise(0.18, 0.2, 500, 1); tone(180, 0.15, 'triangle', 0.1, 0, 0.6); },
  trained: () => { tone(660, 0.1, 'triangle', 0.15); tone(880, 0.14, 'triangle', 0.15, 0.09); },
  built: () => { tone(523, 0.25, 'triangle', 0.15); tone(659, 0.25, 'triangle', 0.13, 0.05); tone(784, 0.3, 'triangle', 0.12, 0.1); },
  research: () => { tone(988, 0.12, 'sine', 0.15); tone(1318, 0.2, 'sine', 0.12, 0.1); },
  age: () => { [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.35, 'sawtooth', 0.08, i * 0.12)); },
  alarm: () => { tone(330, 0.4, 'sawtooth', 0.12, 0, 1.2); tone(330, 0.4, 'sawtooth', 0.12, 0.45, 1.2); },
  convert: () => { tone(300, 0.5, 'sine', 0.12, 0, 1.6); tone(450, 0.5, 'sine', 0.1, 0.25, 0.7); },
  treefall: () => { tone(150, 0.9, 'sawtooth', 0.04, 0, 0.55); noise(0.5, 0.35, 220, 0.8, 1.1, 'lowpass'); noise(0.3, 0.15, 2500, 1, 1.1); },
  error: () => tone(160, 0.15, 'square', 0.1),
  victory: () => { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.5, 'triangle', 0.15, i * 0.15)); },
  defeat: () => { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.6, 'sawtooth', 0.08, i * 0.25)); },
};
const MIN_GAP = { hit: 0.07, arrow: 0.08, death: 0.1, explode: 0.12, catapult: 0.15 };
export function play(name) {
  const now = performance.now() / 1000;
  if (last[name] && now - last[name] < (MIN_GAP[name] || 0.05)) return;
  last[name] = now;
  try { SFX[name] && SFX[name](); } catch (e) { /* audio unavailable */ }
}
export function unlockAudio() { ac(); }
