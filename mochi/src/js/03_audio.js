/* ---------- 音（すべてその場で合成） ---------- */
const AU = { ctx: null, master: null, sfx: null, bgm: null, noise: null, ok: false };
function auInit() {
  if (AU.ctx) { if (AU.ctx.state === 'suspended') AU.ctx.resume(); return; }
  const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
  const ctx = new C(); AU.ctx = ctx;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.2;
  AU.master = ctx.createGain(); AU.master.connect(comp); comp.connect(ctx.destination);
  AU.sfx = ctx.createGain(); AU.sfx.connect(AU.master);
  AU.bgm = ctx.createGain(); AU.bgm.connect(AU.master);
  // ひびき（短いリバーブ）
  const len = ctx.sampleRate * 1.6, ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
  AU.verb = ctx.createConvolver(); AU.verb.buffer = ir; AU.verbIn = ctx.createGain(); AU.verbIn.gain.value = 0.22;
  AU.verbIn.connect(AU.verb); AU.verb.connect(AU.master);
  const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  AU.noise = nb; AU.ok = true;
  auVolume();
  if (ctx.state === 'suspended') ctx.resume();
}
function auVolume() { if (!AU.ok) return; AU.master.gain.value = save.opt.vol; AU.bgm.gain.value = save.opt.bgm * 0.5; AU.sfx.gain.value = 0.9; }
const T = () => AU.ctx.currentTime;
function tone(f, dur, o = {}) {
  if (!AU.ok) return;
  const c = AU.ctx, t = (o.at || T()) + (o.delay || 0);
  const os = c.createOscillator(), g = c.createGain();
  os.type = o.type || 'sine'; os.frequency.setValueAtTime(f, t);
  if (o.to) os.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + (o.slide || dur));
  if (o.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = o.vib; lg.gain.value = o.vibAmt || f * 0.03; l.connect(lg); lg.connect(os.frequency); l.start(t); l.stop(t + dur + 0.05); }
  const v = o.vol == null ? 0.2 : o.vol, a = o.a || 0.004;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = os;
  if (o.lp) { const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(o.lp, t); if (o.lpTo) fl.frequency.exponentialRampToValueAtTime(o.lpTo, t + dur); fl.Q.value = o.q || 1; os.connect(fl); node = fl; }
  node.connect(g); g.connect(o.dest || AU.sfx); if (o.verb) g.connect(AU.verbIn);
  os.start(t); os.stop(t + dur + 0.05);
}
function noise(dur, o = {}) {
  if (!AU.ok) return;
  const c = AU.ctx, t = (o.at || T()) + (o.delay || 0);
  const s = c.createBufferSource(); s.buffer = AU.noise; s.loop = true;
  const f = c.createBiquadFilter(); f.type = o.ft || 'bandpass'; f.frequency.setValueAtTime(o.f || 1200, t); f.Q.value = o.q || 1;
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  const g = c.createGain(), v = o.vol == null ? 0.2 : o.vol;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + (o.a || 0.003)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(o.dest || AU.sfx); if (o.verb) g.connect(AU.verbIn);
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
let lastSfx = {};
function limit(k, ms) { const n = now(); if (lastSfx[k] && n - lastSfx[k] < ms) return true; lastSfx[k] = n; return false; }
const SFX = {
  ui() { tone(1150, 0.05, { type: 'square', vol: 0.05, lp: 3000 }); tone(1720, 0.06, { vol: 0.06, delay: 0.015 }); },
  ok() { tone(784, 0.18, { type: 'triangle', vol: 0.14 }); tone(1175, 0.3, { type: 'triangle', vol: 0.12, delay: 0.07, verb: 1 }); },
  back() { tone(660, 0.12, { type: 'triangle', vol: 0.12 }); tone(440, 0.16, { type: 'triangle', vol: 0.1, delay: 0.05 }); },
  bad() { tone(200, 0.2, { type: 'square', vol: 0.06, lp: 800 }); },
  jump() { if (limit('j', 40)) return; tone(260, 0.16, { to: 620, slide: 0.1, vol: 0.13, type: 'sine' }); tone(520, 0.08, { to: 900, vol: 0.04, type: 'triangle' }); },
  djump() { tone(380, 0.16, { to: 900, slide: 0.12, vol: 0.12 }); noise(0.1, { f: 2400, q: 0.8, vol: 0.05 }); },
  land(p = 0.5) { if (limit('l', 50)) return; tone(150, 0.12 + p * 0.1, { to: 55, vol: 0.12 + p * 0.15 }); noise(0.06, { f: 600, vol: 0.05 + p * 0.08, ft: 'lowpass' }); },
  swing(p = 0.5) { noise(0.12 + p * 0.1, { f: 900 + p * 800, to: 3000, q: 1.6, vol: 0.06 + p * 0.06 }); },
  hit(p = 0.5) {
    if (limit('h', 25)) return;
    tone(170 - p * 60, 0.16 + p * 0.3, { to: 38, vol: 0.28 + p * 0.25, type: 'sine' });
    noise(0.07 + p * 0.12, { f: 1600 + p * 1800, q: 0.7, vol: 0.18 + p * 0.2, verb: p > 0.6 });
    tone(680 + p * 200, 0.05, { type: 'square', vol: 0.06, lp: 2400 });
    if (p > 0.6) noise(0.4, { f: 300, ft: 'lowpass', vol: 0.18, delay: 0.02 });
  },
  pettan(q = 1) {
    tone(120, 0.3, { to: 48, vol: 0.4 }); noise(0.12, { f: 900, to: 250, q: 1.2, vol: 0.28 });
    noise(0.05, { f: 4000, q: 2, vol: 0.08 * q, delay: 0.01 });
  },
  biyon() { tone(220, 0.38, { to: 560, slide: 0.3, vol: 0.12, vib: 18, vibAmt: 30 }); tone(110, 0.3, { to: 280, vol: 0.06, type: 'triangle' }); },
  snap() { noise(0.08, { f: 3000, q: 0.6, vol: 0.18 }); tone(900, 0.18, { to: 180, vol: 0.14, type: 'triangle' }); },
  launch() { tone(160, 0.35, { to: 900, slide: 0.18, vol: 0.18, type: 'triangle' }); noise(0.3, { f: 600, to: 3500, q: 1, vol: 0.12 }); },
  grab() { tone(300, 0.1, { to: 140, vol: 0.12 }); noise(0.06, { f: 1300, vol: 0.08 }); },
  stick() { if (limit('st', 80)) return; noise(0.16, { f: 2200, to: 400, q: 3, vol: 0.14 }); tone(260, 0.12, { to: 120, vol: 0.1 }); },
  bounce() { if (limit('bo', 60)) return; tone(210, 0.3, { to: 90, vol: 0.2, vib: 22, vibAmt: 40 }); },
  boing() { tone(140, 0.5, { to: 520, slide: 0.18, vol: 0.2, vib: 14, vibAmt: 30 }); },
  ko() {
    tone(90, 1.3, { to: 26, vol: 0.5 }); noise(0.9, { f: 500, to: 80, ft: 'lowpass', vol: 0.4, verb: 1 });
    tone(1600, 0.7, { to: 3000, vol: 0.05, delay: 0.1, vib: 6, vibAmt: 50 });
    for (let i = 0; i < 9; i++) noise(0.05, { f: 2000 + Math.random() * 4000, q: 3, vol: 0.08, delay: 0.25 + Math.random() * 0.7 });
  },
  star() { for (let i = 0; i < 4; i++) tone(2093 * (1 + i * 0.25), 0.25, { vol: 0.06, delay: i * 0.06, verb: 1 }); },
  coin() { if (limit('c', 40)) return; tone(1568, 0.08, { type: 'square', vol: 0.05, lp: 5000 }); tone(2093, 0.2, { type: 'triangle', vol: 0.08, delay: 0.06 }); },
  pickup() { const n = [880, 1047, 1319, 1568]; n.forEach((f, i) => tone(f, 0.25, { type: 'triangle', vol: 0.1, delay: i * 0.05, verb: 1 })); },
  grow() { [392, 494, 587, 784, 988].forEach((f, i) => tone(f, 0.3, { type: 'square', vol: 0.05, lp: 2400, delay: i * 0.07 })); tone(98, 0.8, { to: 196, vol: 0.2 }); },
  shrink() { [784, 587, 494, 392].forEach((f, i) => tone(f, 0.18, { type: 'triangle', vol: 0.08, delay: i * 0.06 })); },
  freeze() { for (let i = 0; i < 5; i++) tone(2600 + i * 300, 0.3, { vol: 0.04, delay: i * 0.03, verb: 1 }); noise(0.3, { f: 6000, q: 2, vol: 0.06 }); },
  fire() { if (limit('fi', 100)) return; noise(0.4, { f: 700, q: 0.5, vol: 0.12 }); tone(90, 0.3, { to: 60, vol: 0.1 }); },
  sticky() { noise(0.3, { f: 500, to: 200, q: 4, vol: 0.12 }); },
  boom() { tone(70, 0.9, { to: 25, vol: 0.5 }); noise(0.7, { f: 800, to: 90, ft: 'lowpass', vol: 0.45, verb: 1 }); },
  kineFall() { noise(1.2, { f: 300, to: 1600, q: 0.7, vol: 0.12 }); },
  kineHit() { tone(60, 1, { to: 22, vol: 0.6 }); noise(0.5, { f: 400, ft: 'lowpass', vol: 0.5, verb: 1 }); tone(140, 0.2, { to: 70, vol: 0.3, type: 'square', lp: 600 }); },
  bell() {
    const f = 98;[[1, 0.3, 6], [2.76, 0.14, 4], [5.4, 0.08, 2.5], [8.9, 0.05, 1.6], [1.01, 0.2, 6]].forEach(([m, v, d]) => tone(f * m, d, { vol: v, a: 0.01, verb: 1 }));
    noise(0.15, { f: 200, ft: 'lowpass', vol: 0.3 });
  },
  rattle() { for (let i = 0; i < 10; i++) noise(0.04, { f: 1500 + Math.random() * 1500, q: 4, vol: 0.07, delay: i * 0.07 }); },
  thunder() { noise(1.6, { f: 300, to: 60, ft: 'lowpass', vol: 0.55, verb: 1 }); noise(0.2, { f: 3000, vol: 0.2 }); },
  wind() { noise(2.5, { f: 400, to: 900, q: 0.6, vol: 0.12, a: 0.6 }); },
  count() { tone(523, 0.22, { type: 'square', vol: 0.07, lp: 2000 }); taikoHit(0.7); },
  go() { tone(1047, 0.5, { type: 'square', vol: 0.08, lp: 3000 }); tone(1568, 0.6, { type: 'triangle', vol: 0.1, delay: 0.05, verb: 1 }); taikoHit(1); },
  whistle() { tone(2400, 0.6, { to: 2000, vol: 0.08, vib: 9, vibAmt: 60 }); },
  fanfare() {
    const m = [[587, 0], [784, 0.12], [880, 0.24], [1175, 0.36], [988, 0.6], [1175, 0.72]];
    m.forEach(([f, d]) => { tone(f, 0.45, { type: 'square', vol: 0.06, lp: 3000, delay: d }); tone(f / 2, 0.45, { type: 'triangle', vol: 0.08, delay: d }); });
    [0, 0.36, 0.72].forEach(d => taikoHit(1, d));
  },
  lose() { [[440, 0], [392, 0.2], [330, 0.4], [294, 0.7]].forEach(([f, d]) => tone(f, 0.5, { type: 'triangle', vol: 0.1, delay: d })); },
  emote() { tone(880, 0.1, { type: 'triangle', vol: 0.08 }); tone(1320, 0.15, { type: 'triangle', vol: 0.07, delay: 0.06 }); },
  gachaOpen(r) {
    const base = [523, 659, 784, 1047, 1319, 1568];
    base.slice(0, 2 + r).forEach((f, i) => tone(f, 0.4, { type: 'triangle', vol: 0.1, delay: i * 0.08, verb: 1 }));
    if (r >= 3) { taikoHit(1, 0.1); tone(2093, 1, { vol: 0.06, delay: 0.4, verb: 1 }); }
  },
  hurry() { tone(1320, 0.1, { type: 'square', vol: 0.05 }); tone(1320, 0.1, { type: 'square', vol: 0.05, delay: 0.15 }); },
};
function taikoHit(v = 1, delay = 0, at) {
  if (!AU.ok) return;
  tone(110, 0.45, { to: 48, vol: 0.4 * v, delay, at, dest: at ? (AU.bgmBus || AU.bgm) : AU.sfx });
  noise(0.08, { f: 400, ft: 'lowpass', vol: 0.18 * v, delay, at, dest: at ? (AU.bgmBus || AU.bgm) : AU.sfx });
}
// 引っぱり中の「ぎゅーん」（ローカルの自分だけ）
const tensionSnd = { os: null, g: null };
function tensionSet(level) {
  if (!AU.ok) return;
  if (level <= 0) { if (tensionSnd.os) { tensionSnd.g.gain.setTargetAtTime(0, T(), 0.03); const o = tensionSnd.os; setTimeout(() => { try { o.stop(); } catch (e) { } }, 200); tensionSnd.os = null; } return; }
  if (!tensionSnd.os) {
    const c = AU.ctx, os = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
    os.type = 'triangle'; lfo.frequency.value = 9; lg.gain.value = 14; lfo.connect(lg); lg.connect(os.frequency);
    g.gain.value = 0; os.connect(g); g.connect(AU.sfx); os.start(); lfo.start();
    tensionSnd.os = os; tensionSnd.g = g; tensionSnd.lfo = lfo;
  }
  tensionSnd.os.frequency.setTargetAtTime(160 + level * 420, T(), 0.05);
  tensionSnd.g.gain.setTargetAtTime(0.05 + level * 0.06, T(), 0.05);
}

/* ---------- BGM：和の五音音階で組んだ曲を、その場で演奏 ---------- */
// 音名：a〜t が音階の段（ヨナ抜き/陽音階）。'.' 休み、'-' のばす
const SCALES = { yo: [0, 2, 5, 7, 9], in: [0, 1, 5, 7, 8], ryu: [0, 2, 4, 7, 9] };
const TRACKS = {
  title: {
    bpm: 88, scale: 'yo', root: 50, bars: 8,
    koto: 'f.h.i.k...i.h...' + 'g.h.i.h.f.......' + 'f.h.i.k...m.l...' + 'k.i.h.i.k.......' + 'h.i.k.m...k.i...' + 'h.i.h.f.d.......' + 'f.h.i.k...i.h.f.' + 'h...............',
    fue: '................' + '................' + 'p-------o---n---' + 'm-------n-------' + 'o---p---r---p---' + 'o-------m-------' + 'n---m---k---m---' + 'k---------------',
    bass: 'a.......a.......' + 'c.......c.......' + 'a.......a.......' + 'd.......d.......' + 'c.......c.......' + 'b.......b.......' + 'a.......c.......' + 'a.......a.......',
    taiko: 'X...............' + '........x.......' + 'X...............' + '........x...x...',
    kane: '',
  },
  menu: {
    bpm: 112, scale: 'yo', root: 50, bars: 4,
    shami: 'f.i.k.i.h.i.f...' + 'g.h.i.h.g.f.d...' + 'f.i.k.i.m.k.i...' + 'h.g.f.d.f.......',
    koto: 'k...m...n.m.k...' + 'i...h...i.......' + 'k...m...p.n.m...' + 'k...i...k.......',
    bass: 'a...a...c...c...' + 'b...b...a...a...' + 'a...a...d...d...' + 'c...b...a.......',
    taiko: 'x.......k...x...' + 'x...k...x.k.k...',
    kane: '..k...k...k...k.',
  },
  battle1: {
    bpm: 150, scale: 'yo', root: 50, bars: 8,
    fue: 'k---j-i-k---m---' + 'l---k-j-i-------' + 'i-j-k-i-j---h---' + 'i-------f---h-i-' + 'm---n-m-l-k-l---' + 'm---k---i---k---' + 'n-m-l-k-l---m-k-' + 'k-----------i-k-',
    shami: 'f.f.i.f.h.f.d.f.' + 'f.f.i.f.k.i.h.f.' + 'f.f.i.f.h.f.d.f.' + 'd.d.f.d.h.f.d.c.' + 'h.h.k.h.i.h.f.h.' + 'f.f.i.f.k.i.h.i.' + 'h.h.k.h.i.h.k.m.' + 'k.i.h.f.d.f.h.i.',
    bass: 'a.a...a.c...c.a.' + 'a.a...a.d...d.c.' + 'a.a...a.c...c.a.' + 'b.b...b.d...a...' + 'c.c...c.d...d.c.' + 'a.a...a.d...d.c.' + 'c.c...c.d...e.d.' + 'a...a...c...d...',
    taiko: 'X...x.k.X.x.x.k.' + 'X...x.k.X.k.xxxk',
    kane: 'k.k.k.k.k.k.k.k.',
  },
  battle2: {
    bpm: 140, scale: 'yo', root: 52, bars: 8,
    fue: 'i---k---m---k-i-' + 'h---i-------f---' + 'i---k---m---n-m-' + 'k-----------....' + 'n---m---n---p---' + 'm---k---i---k---' + 'm-k-i-h-i---f-h-' + 'i---------------',
    shami: 'd.f.h.f.i.h.f.h.' + 'c.f.h.f.i.h.f.d.' + 'd.f.h.f.i.h.k.i.' + 'f.h.i.k.i.h.f.d.' + 'f.i.k.i.m.k.i.k.' + 'f.h.i.h.f.h.i.k.' + 'h.i.k.i.h.f.d.f.' + 'd.f.h.i.k.i.h.f.',
    bass: 'a...a.a.c...c.c.' + 'b...b.b.a...a.a.' + 'a...a.a.c...d.d.' + 'c...c.c.b...a...' + 'c...c.c.d...d.d.' + 'a...a.a.b...b.b.' + 'c...c.c.b...b.b.' + 'a...a...a...a...',
    taiko: 'X.k.x.k.X.k.x.kk' + 'X.k.x.k.X.x.X.x.',
    kane: '..k...k...k...k.',
  },
  battle3: {
    bpm: 132, scale: 'ryu', root: 50, bars: 8,
    fue: 'k---------m-n-m-' + 'k---i---h-------' + 'i---k---m---n---' + 'm-------k-------' + 'p---n---m---k---' + 'm---n---p-------' + 'n---m---k---i---' + 'k---------------',
    koto: 'f.i.k.f.i.k.f.i.' + 'e.h.i.e.h.i.e.h.' + 'f.i.k.f.i.k.m.k.' + 'f.h.i.f.h.i.k.i.' + 'h.k.m.h.k.m.h.k.' + 'f.i.k.f.i.k.m.n.' + 'h.k.m.k.i.h.f.h.' + 'f.i.k.i.f.......',
    bass: 'a.......a...c...' + 'b.......b...a...' + 'a.......c...d...' + 'c.......b.......' + 'c.......c...d...' + 'a.......a...b...' + 'c.......b.......' + 'a.......a.......',
    taiko: 'X.....x.X...x...' + 'X.....x.X.x.x.x.',
    kane: 'k...k...k...k...',
  },
  boss: {
    bpm: 164, scale: 'in', root: 50, bars: 8,
    fue: 'k---l---k-i-h---' + 'f---h---i-------' + 'k---l---n---m---' + 'l---k-----------' + 'p---n---m---l---' + 'k---l---k---i---' + 'h-i-k-l-n---l-k-' + 'k---------------',
    shami: 'f.f.g.f.f.f.i.h.' + 'f.f.g.f.k.i.h.g.' + 'f.f.g.f.f.f.i.h.' + 'd.d.f.g.f.d.c.d.' + 'h.h.i.h.k.i.h.g.' + 'f.f.g.f.k.l.k.i.' + 'h.h.i.k.l.k.i.h.' + 'f.g.f.d.f.......',
    bass: 'a.a.a.a.a.a.b.b.' + 'a.a.a.a.c.c.b.b.' + 'a.a.a.a.a.a.d.d.' + 'c.c.c.c.b.b.a.a.' + 'c.c.c.c.d.d.c.c.' + 'a.a.a.a.d.d.c.c.' + 'c.c.d.d.e.e.d.d.' + 'a.a.a.a.a.a.a.a.',
    taiko: 'X.x.X.x.X.xxX.x.' + 'X.x.X.x.XxXxXxxx',
    kane: 'kkk.kkk.kkk.k.k.',
  },
  tower: {
    bpm: 126, scale: 'yo', root: 55, bars: 8,
    fue: 'f---h---i---k---' + 'm-------k-------' + 'n---m---k---i---' + 'k---------------' + 'i---k---m---n---' + 'p-------n---m---' + 'n---m---k---m---' + 'k-------f-------',
    shami: 'a.f.c.f.d.f.c.f.' + 'a.f.c.f.d.f.e.f.' + 'c.h.d.h.e.h.d.h.' + 'a.f.c.f.d.f.c.f.' + 'a.f.c.f.d.f.c.f.' + 'c.h.d.h.e.h.f.h.' + 'c.h.d.h.e.h.d.h.' + 'a.f.c.f.d.f.c.f.',
    bass: 'a.......c.......' + 'a.......d.......' + 'c.......c.......' + 'a.......a.......' + 'a.......c.......' + 'c.......d.......' + 'c.......d.......' + 'a.......a.......',
    taiko: 'X...k...x...k...' + 'X...k...x.k.k.k.',
    kane: 'k...k...k...k...',
  },
};
const BGM = { name: null, step: 0, nextT: 0, timer: 0, speed: 1, gen: 0 };
function noteFreq(tr, ch) {
  const i = ch.charCodeAt(0) - 97; const sc = SCALES[tr.scale];
  const midi = tr.root + 12 * Math.floor(i / 5) + sc[i % 5];
  return 440 * Math.pow(2, (midi - 69) / 12);
}
function noteLen(str, i) { let n = 1; while (str[i + n] === '-') n++; return n; }
function bgmPlay(name) {
  if (BGM.name === name) return;
  BGM.name = name; BGM.step = 0; BGM.gen++; BGM.speed = 1;
  if (!AU.ok) return;
  if (AU.bgmBus) { const old = AU.bgmBus; old.gain.setTargetAtTime(0, T(), 0.25); setTimeout(() => old.disconnect(), 1500); }
  AU.bgmBus = AU.ctx.createGain(); AU.bgmBus.connect(AU.bgm); AU.bgmBus.gain.value = 0; AU.bgmBus.gain.setTargetAtTime(1, T() + 0.05, 0.3);
  BGM.nextT = T() + 0.08;
  if (!BGM.timer) BGM.timer = setInterval(bgmTick, 25);
}
function bgmStop() { BGM.name = null; if (AU.bgmBus) AU.bgmBus.gain.setTargetAtTime(0, T(), 0.2); }
function bgmTick() {
  if (!AU.ok || !BGM.name) return;
  const tr = TRACKS[BGM.name]; const spb = 60 / (tr.bpm * BGM.speed) / 4;
  const total = tr.bars * 16;
  while (BGM.nextT < T() + 0.12) {
    const s = BGM.step % total, t = BGM.nextT, dest = AU.bgmBus;
    const at = { at: t, dest };
    const part = (str, fn) => { if (!str) return; const i = s % str.length, ch = str[i]; if (ch >= 'a' && ch <= 't') fn(noteFreq(tr, ch), noteLen(str, i) * spb); };
    part(tr.fue, (f, d) => { tone(f, d * 0.98 + 0.05, { ...at, vol: 0.06, a: 0.03, vib: 5.5, vibAmt: f * 0.012, type: 'sine', verb: 1 }); noise(Math.min(0.2, d), { ...at, f: f * 2, q: 6, vol: 0.012 }); });
    part(tr.shami, (f, d) => { tone(f, 0.22, { ...at, type: 'sawtooth', vol: 0.05, lp: 2600, lpTo: 500, q: 2 }); tone(f * 2, 0.06, { ...at, type: 'square', vol: 0.012, lp: 4000 }); });
    part(tr.koto, (f, d) => { tone(f, 0.9, { ...at, type: 'triangle', vol: 0.07, verb: 1 }); tone(f * 2.005, 0.4, { ...at, vol: 0.02 }); });
    part(tr.bass, (f, d) => { tone(f / 2, Math.min(0.5, d), { ...at, type: 'triangle', vol: 0.13, lp: 900 }); });
    if (tr.taiko) { const ch = tr.taiko[s % tr.taiko.length]; if (ch === 'X') taikoHit(1, 0, t); else if (ch === 'x') taikoHit(0.6, 0, t); else if (ch === 'k') noise(0.04, { ...at, f: 2500, q: 3, vol: 0.06 }); }
    if (tr.kane) { const ch = tr.kane[s % tr.kane.length]; if (ch === 'k') { tone(2350, 0.09, { ...at, vol: 0.025, type: 'square', lp: 5000 }); noise(0.05, { ...at, f: 6500, q: 5, vol: 0.03 }); } }
    BGM.nextT += spb; BGM.step++;
  }
}
