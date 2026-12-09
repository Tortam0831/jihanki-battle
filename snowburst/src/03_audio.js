/* ===================================================================
   audio: procedural sfx + small music sequencer (WebAudio)
   =================================================================== */
const AU = { ctx: null, master: null, sfxBus: null, musBus: null, noise: null, ready: false, lx: 0, ly: 0, lz: 0, lyaw: 0, wind: null, windGain: null, last: {} };

function initAudio() {
  if (AU.ctx) { if (AU.ctx.state === 'suspended') AU.ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  const ctx = new AC(); AU.ctx = ctx;
  AU.master = ctx.createGain(); AU.master.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
  comp.connect(AU.master);
  AU.sfxBus = ctx.createGain(); AU.sfxBus.connect(comp);
  AU.musBus = ctx.createGain(); AU.musBus.connect(comp);
  // noise buffer
  const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  AU.noise = buf;
  // wind loop (storm)
  const wn = ctx.createBufferSource(); wn.buffer = buf; wn.loop = true;
  const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 500; wf.Q.value = 0.6;
  const wg = ctx.createGain(); wg.gain.value = 0;
  wn.connect(wf); wf.connect(wg); wg.connect(AU.sfxBus); wn.start();
  AU.wind = wf; AU.windGain = wg;
  AU.ready = true;
  applyVolumes();
  Music.init();
}
function applyVolumes() {
  if (!AU.ready) return;
  const s = save.settings;
  AU.master.gain.value = s.vol;
  AU.sfxBus.gain.value = s.sfx;
  AU.musBus.gain.value = s.music * 0.55;
}
function setListener(x, y, z, yaw) { AU.lx = x; AU.ly = y; AU.lz = z; AU.lyaw = yaw; }

/* ---------- primitive voices ---------- */
function vNoise(t, dur, { f = 1000, q = 1, type = 'bandpass', g = 0.5, a = 0.002, f2 = null, out, rate = 1 }) {
  const c = AU.ctx, src = c.createBufferSource(); src.buffer = AU.noise; src.playbackRate.value = rate;
  const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
  const gn = c.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(g, t + a); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(fl); fl.connect(gn); gn.connect(out);
  src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
}
function vTone(t, dur, { f = 440, f2 = null, type = 'sine', g = 0.3, a = 0.003, out, curve = 'exp', det = 0 }) {
  const c = AU.ctx, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = det;
  if (f2) { if (curve === 'exp') o.frequency.exponentialRampToValueAtTime(Math.max(10, f2), t + dur); else o.frequency.linearRampToValueAtTime(f2, t + dur); }
  const gn = c.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(g, t + a); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(gn); gn.connect(out); o.start(t); o.stop(t + dur + 0.05);
}
function voiceOut(vol, pan) {
  const c = AU.ctx, g = c.createGain(); g.gain.value = vol;
  if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); p.connect(AU.sfxBus); }
  else g.connect(AU.sfxBus);
  return g;
}

/* ---------- sound bank ---------- */
const SFX = {
  shot_pistol(t, o) { vNoise(t, 0.12, { f: 1800, q: 0.8, g: 0.6, f2: 500, out: o }); vTone(t, 0.09, { f: 320, f2: 90, g: 0.45, out: o }); },
  shot_ar(t, o) { vNoise(t, 0.1, { f: 1400, q: 0.7, g: 0.55, f2: 400, out: o }); vTone(t, 0.08, { f: 240, f2: 70, g: 0.5, out: o }); vNoise(t, 0.05, { f: 5000, type: 'highpass', g: 0.15, out: o }); },
  shot_smg(t, o) { vNoise(t, 0.07, { f: 2000, q: 0.8, g: 0.45, f2: 700, out: o }); vTone(t, 0.06, { f: 300, f2: 110, g: 0.35, out: o }); },
  shot_shotgun(t, o) { vNoise(t, 0.28, { f: 900, q: 0.5, g: 0.9, f2: 160, out: o }); vTone(t, 0.18, { f: 150, f2: 40, g: 0.8, out: o }); vNoise(t + 0.01, 0.12, { f: 4000, type: 'highpass', g: 0.25, out: o }); },
  shot_dmr(t, o) { vNoise(t, 0.2, { f: 2400, q: 1, g: 0.6, f2: 600, out: o }); vTone(t, 0.14, { f: 520, f2: 120, g: 0.4, type: 'triangle', out: o }); },
  shot_sniper(t, o) { vNoise(t, 0.5, { f: 3000, q: 0.7, g: 0.8, f2: 300, out: o }); vTone(t, 0.3, { f: 900, f2: 60, g: 0.5, type: 'triangle', out: o }); vTone(t, 0.6, { f: 2400, f2: 1800, g: 0.08, out: o }); },
  shot_minigun(t, o) { vNoise(t, 0.05, { f: 1600, q: 0.9, g: 0.35, f2: 600, out: o }); vTone(t, 0.04, { f: 200, f2: 90, g: 0.3, out: o }); },
  shot_launcher(t, o) { vNoise(t, 0.35, { f: 600, q: 0.6, g: 0.8, f2: 120, out: o }); vTone(t, 0.25, { f: 110, f2: 45, g: 0.7, out: o }); vNoise(t, 0.4, { f: 2500, q: 2, g: 0.15, f2: 5000, out: o }); },
  turret(t, o) { vNoise(t, 0.06, { f: 2600, q: 1, g: 0.3, f2: 900, out: o }); vTone(t, 0.05, { f: 600, f2: 200, g: 0.2, type: 'square', out: o }); },
  impact(t, o) { vNoise(t, 0.12, { f: 900, q: 0.7, g: 0.35, f2: 250, out: o }); },
  impact_hard(t, o) { vNoise(t, 0.09, { f: 2600, q: 1.5, g: 0.3, f2: 1200, out: o }); vTone(t, 0.05, { f: 1200, f2: 600, g: 0.06, type: 'triangle', out: o }); },
  hit(t, o, p = 1) { vTone(t, 0.06, { f: 1700 * p, f2: 1500 * p, g: 0.22, type: 'triangle', out: o }); vNoise(t, 0.03, { f: 6000, type: 'highpass', g: 0.12, out: o }); },
  head(t, o) { vTone(t, 0.35, { f: 2093, g: 0.25, out: o }); vTone(t, 0.3, { f: 3136, g: 0.12, out: o }); vTone(t, 0.06, { f: 1200, f2: 1000, g: 0.25, type: 'triangle', out: o }); },
  shieldhit(t, o) { vTone(t, 0.08, { f: 2600, f2: 2000, g: 0.12, type: 'triangle', out: o }); vNoise(t, 0.05, { f: 7000, type: 'highpass', g: 0.12, out: o }); },
  shieldbreak(t, o) { for (let i = 0; i < 6; i++) vTone(t + i * 0.018, 0.25, { f: 2000 + Math.random() * 3000, g: 0.08, type: 'triangle', out: o }); vNoise(t, 0.35, { f: 6000, type: 'highpass', g: 0.35, f2: 3000, out: o }); vTone(t, 0.25, { f: 400, f2: 120, g: 0.3, out: o }); },
  kill(t, o) { [784, 988, 1175, 1568].forEach((f, i) => vTone(t + i * 0.035, 0.5 - i * 0.05, { f, g: 0.16, type: 'triangle', out: o })); vTone(t, 0.2, { f: 220, f2: 80, g: 0.4, out: o }); vNoise(t, 0.4, { f: 8000, type: 'highpass', g: 0.08, out: o }); },
  hurt(t, o) { vNoise(t, 0.16, { f: 500, q: 0.8, g: 0.5, f2: 200, out: o }); vTone(t, 0.12, { f: 180, f2: 90, g: 0.35, out: o }); },
  step(t, o, p = 1) { vNoise(t, 0.07, { f: 900 * p, q: 1.6, g: 0.25, f2: 500, out: o }); vNoise(t + 0.02, 0.05, { f: 2400 * p, q: 2, g: 0.08, out: o }); },
  step_ice(t, o) { vNoise(t, 0.05, { f: 3200, q: 3, g: 0.12, out: o }); vTone(t, 0.04, { f: 900, f2: 700, g: 0.04, type: 'triangle', out: o }); },
  jump(t, o) { vNoise(t, 0.1, { f: 700, q: 1, g: 0.2, f2: 1400, out: o }); },
  land(t, o) { vNoise(t, 0.16, { f: 500, q: 0.8, g: 0.35, f2: 180, out: o }); },
  slide(t, o) { vNoise(t, 0.5, { f: 1500, q: 0.6, g: 0.25, f2: 700, out: o }); },
  explode(t, o) { vNoise(t, 0.9, { f: 1200, q: 0.4, g: 1.0, f2: 80, out: o, type: 'lowpass' }); vTone(t, 0.5, { f: 120, f2: 30, g: 0.9, out: o }); vNoise(t, 0.3, { f: 3000, type: 'highpass', g: 0.25, out: o }); },
  freeze(t, o) { for (let i = 0; i < 5; i++) vTone(t + i * 0.03, 0.4, { f: 1800 + i * 400, g: 0.07, type: 'triangle', out: o }); vNoise(t, 0.6, { f: 4000, q: 1, g: 0.3, f2: 1500, out: o }); },
  smoke(t, o) { vNoise(t, 1.2, { f: 700, q: 0.4, g: 0.5, f2: 300, out: o, a: 0.05 }); },
  throw(t, o) { vNoise(t, 0.15, { f: 900, q: 1, g: 0.2, f2: 2200, out: o }); },
  pickup(t, o) { vTone(t, 0.08, { f: 880, g: 0.18, type: 'triangle', out: o }); vTone(t + 0.05, 0.12, { f: 1320, g: 0.15, type: 'triangle', out: o }); },
  pickup_rare(t, o) { [1047, 1319, 1568, 2093].forEach((f, i) => vTone(t + i * 0.05, 0.3, { f, g: 0.13, type: 'triangle', out: o })); },
  chest(t, o) { vNoise(t, 0.25, { f: 1200, q: 0.6, g: 0.3, f2: 3000, out: o }); [659, 880, 1109].forEach((f, i) => vTone(t + 0.1 + i * 0.06, 0.4, { f, g: 0.13, type: 'triangle', out: o })); },
  chest_legend(t, o) { vNoise(t, 0.3, { f: 1200, q: 0.6, g: 0.3, f2: 3000, out: o }); [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => vTone(t + 0.1 + i * 0.07, 0.6, { f, g: 0.14, type: 'triangle', out: o })); vTone(t + 0.5, 1.2, { f: 2093, g: 0.08, out: o }); },
  reload(t, o) { vNoise(t, 0.06, { f: 2200, q: 3, g: 0.2, out: o }); vNoise(t + 0.18, 0.08, { f: 1500, q: 3, g: 0.2, out: o }); },
  reload_done(t, o) { vNoise(t, 0.05, { f: 3000, q: 4, g: 0.25, out: o }); vTone(t, 0.05, { f: 1400, g: 0.08, type: 'square', out: o }); },
  empty(t, o) { vTone(t, 0.04, { f: 900, g: 0.12, type: 'square', out: o }); },
  switch(t, o) { vNoise(t, 0.07, { f: 2600, q: 3, g: 0.18, out: o }); },
  build(t, o) { vNoise(t, 0.25, { f: 500, q: 0.6, g: 0.45, f2: 200, out: o }); vTone(t, 0.15, { f: 220, f2: 330, g: 0.2, type: 'triangle', out: o }); },
  buildbreak(t, o) { vNoise(t, 0.4, { f: 800, q: 0.5, g: 0.5, f2: 150, out: o }); },
  scoop(t, o) { vNoise(t, 0.22, { f: 700, q: 0.9, g: 0.35, f2: 1200, out: o }); },
  heal(t, o) { [523, 659, 784].forEach((f, i) => vTone(t + i * 0.08, 0.35, { f, g: 0.12, out: o })); },
  shield_charge(t, o) { vTone(t, 0.5, { f: 400, f2: 1600, g: 0.12, type: 'triangle', out: o }); },
  drink(t, o) { for (let i = 0; i < 3; i++) vNoise(t + i * 0.25, 0.12, { f: 500, q: 4, g: 0.15, out: o }); },
  ui_click(t, o) { vTone(t, 0.05, { f: 1300, f2: 1100, g: 0.13, type: 'triangle', out: o }); },
  ui_hover(t, o) { vTone(t, 0.03, { f: 2200, g: 0.04, type: 'triangle', out: o }); },
  ui_back(t, o) { vTone(t, 0.07, { f: 800, f2: 500, g: 0.12, type: 'triangle', out: o }); },
  ui_buy(t, o) { [1319, 1760].forEach((f, i) => vTone(t + i * 0.06, 0.25, { f, g: 0.14, type: 'triangle', out: o })); vNoise(t, 0.2, { f: 8000, type: 'highpass', g: 0.08, out: o }); },
  reward(t, o) { [784, 1047, 1319].forEach((f, i) => vTone(t + i * 0.07, 0.4, { f, g: 0.13, type: 'triangle', out: o })); },
  levelup(t, o) { [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach((f, i) => vTone(t + i * 0.075, 0.45, { f, g: 0.13, type: i < 4 ? 'triangle' : 'square', out: o })); vNoise(t, 1, { f: 9000, type: 'highpass', g: 0.06, out: o }); },
  count(t, o) { vTone(t, 0.18, { f: 880, g: 0.2, type: 'square', out: o }); },
  go(t, o) { vTone(t, 0.5, { f: 1760, g: 0.2, type: 'square', out: o }); vTone(t, 0.5, { f: 880, g: 0.15, type: 'triangle', out: o }); },
  win(t, o) { [523, 659, 784, 1047, 988, 1047, 1319, 1568, 2093].forEach((f, i) => vTone(t + i * 0.11, 0.7, { f, g: 0.13, type: 'triangle', out: o })); },
  lose(t, o) { [659, 587, 523, 392].forEach((f, i) => vTone(t + i * 0.18, 0.6, { f, g: 0.13, type: 'triangle', out: o })); },
  storm(t, o) { vTone(t, 1.2, { f: 110, f2: 70, g: 0.35, type: 'sawtooth', out: o }); vNoise(t, 1.5, { f: 400, q: 0.5, g: 0.4, f2: 900, out: o, a: 0.3 }); },
  skill(t, o) { vTone(t, 0.25, { f: 600, f2: 1400, g: 0.15, type: 'triangle', out: o }); vNoise(t, 0.3, { f: 3000, q: 1, g: 0.12, f2: 6000, out: o }); },
  ult(t, o) { [392, 523, 659, 784, 1047].forEach((f, i) => vTone(t + i * 0.05, 0.7, { f, g: 0.12, type: 'sawtooth', out: o })); vTone(t, 0.8, { f: 80, f2: 160, g: 0.4, out: o }); vNoise(t, 0.8, { f: 2000, q: 0.5, g: 0.2, f2: 8000, out: o }); },
  ult_ready(t, o) { [1047, 1568, 2093].forEach((f, i) => vTone(t + i * 0.09, 0.5, { f, g: 0.1, type: 'triangle', out: o })); },
  grapple(t, o) { vNoise(t, 0.3, { f: 3000, q: 2, g: 0.25, f2: 800, out: o }); vTone(t, 0.25, { f: 1500, f2: 300, g: 0.12, type: 'sawtooth', out: o }); },
  revive(t, o) { [523, 784, 1047, 1568].forEach((f, i) => vTone(t + i * 0.1, 0.5, { f, g: 0.12, type: 'triangle', out: o })); },
  down(t, o) { vTone(t, 0.6, { f: 440, f2: 110, g: 0.25, type: 'triangle', out: o }); },
  whoosh(t, o) { vNoise(t, 0.6, { f: 600, q: 0.5, g: 0.25, f2: 1600, out: o, a: 0.1 }); },
  boing(t, o) { vTone(t, 0.35, { f: 180, f2: 700, g: 0.3, type: 'sine', curve: 'lin', out: o }); vNoise(t, 0.2, { f: 1200, q: 1, g: 0.2, f2: 3000, out: o }); },
  yeti_roar(t, o) { vTone(t, 1.6, { f: 90, f2: 60, g: 0.6, type: 'sawtooth', out: o }); vTone(t, 1.6, { f: 135, f2: 85, g: 0.35, type: 'sawtooth', out: o }); vNoise(t, 1.6, { f: 500, q: 0.6, g: 0.6, f2: 200, out: o, a: 0.2 }); },
  yeti_slam(t, o) { vTone(t, 0.8, { f: 70, f2: 25, g: 1.0, out: o }); vNoise(t, 1.0, { f: 600, type: 'lowpass', g: 0.9, f2: 60, out: o }); },
  sled(t, o) { vTone(t, 0.12, { f: 90, g: 0.12, type: 'sawtooth', out: o }); },
  supply(t, o) { [392, 494, 587, 784].forEach((f, i) => vTone(t + i * 0.12, 0.6, { f, g: 0.12, type: 'square', out: o })); },
  ping(t, o) { vTone(t, 0.15, { f: 1568, g: 0.14, type: 'triangle', out: o }); vTone(t + 0.08, 0.2, { f: 2093, g: 0.1, type: 'triangle', out: o }); },
  streak(t, o) { [659, 880, 1109, 1319, 1760].forEach((f, i) => vTone(t + i * 0.045, 0.45, { f, g: 0.12, type: 'square', out: o })); vTone(t, 0.3, { f: 110, f2: 55, g: 0.4, out: o }); },
};

/* play: name, {x,y,z} positional or null, vol, pitch(rate) */
function sfx(name, pos, vol = 1, p = 1) {
  if (!AU.ready || !SFX[name]) return;
  const c = AU.ctx; let pan = 0;
  if (pos) {
    const dx = pos.x - AU.lx, dy = (pos.y || 0) - AU.ly, dz = pos.z - AU.lz;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d > 140) return;
    vol *= 1 / (1 + d * 0.06) * (1 - d / 140);
    if (vol < 0.015) return;
    // right vector from yaw (camera looks -z at yaw 0)
    const rx = Math.cos(AU.lyaw), rz = -Math.sin(AU.lyaw);
    pan = d > 0.5 ? clamp((dx * rx + dz * rz) / d, -1, 1) * 0.8 : 0;
  }
  // throttle identical sounds (prevents clipping in big fights)
  const t0 = c.currentTime, k = name;
  if (AU.last[k] && t0 - AU.last[k] < 0.022) return;
  AU.last[k] = t0;
  try { SFX[name](t0 + 0.005, voiceOut(vol, pan), p); } catch (e) { }
}
function setWind(v) { if (!AU.ready) return; AU.windGain.gain.setTargetAtTime(v * 0.5, AU.ctx.currentTime, 0.3); AU.wind.frequency.setTargetAtTime(380 + v * 600, AU.ctx.currentTime, 0.5); }

/* ===================================================================
   music sequencer
   =================================================================== */
const Music = {
  track: null, want: null, step: 0, nextT: 0, timer: null, intensity: 0, gain: null,
  init() {
    const c = AU.ctx; this.gain = c.createGain(); this.gain.gain.value = 0.0; this.gain.connect(AU.musBus);
    this.timer = setInterval(() => this.tick(), 40);
  },
  play(name) {
    if (this.want === name) return; this.want = name;
    if (!AU.ready) return;
    const c = AU.ctx, g = this.gain.gain;
    g.cancelScheduledValues(c.currentTime); g.setValueAtTime(g.value, c.currentTime); g.linearRampToValueAtTime(0, c.currentTime + 0.6);
    setTimeout(() => { if (this.want !== name) return; this.track = TRACKS[name] || null; this.step = 0; this.nextT = AU.ctx.currentTime + 0.1; if (this.track) { g.cancelScheduledValues(AU.ctx.currentTime); g.linearRampToValueAtTime(1, AU.ctx.currentTime + 1.2); } }, 650);
  },
  tick() {
    const tr = this.track; if (!tr || !AU.ready) return;
    const c = AU.ctx, spb = 60 / tr.bpm / 4;
    if (this.nextT < c.currentTime - 0.3) this.nextT = c.currentTime + 0.05;
    while (this.nextT < c.currentTime + 0.18) {
      tr.play(this.step, this.nextT, spb, this.gain, this.intensity);
      this.step++; this.nextT += spb * (tr.swing && (this.step % 2) ? 1 + tr.swing : tr.swing && !(this.step % 2) ? 1 - tr.swing : 1);
    }
  },
};
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
function mBell(t, m, g, out, len = 0.9) { const f = mtof(m); vTone(t, len, { f, g: g, out }); vTone(t, len * 0.6, { f: f * 2.76, g: g * 0.25, out }); vTone(t, len * 0.35, { f: f * 5.4, g: g * 0.08, out }); }
function mPluck(t, m, g, out, len = 0.3) { vTone(t, len, { f: mtof(m), g, type: 'triangle', out }); }
function mBass(t, m, g, out, len = 0.3) { vTone(t, len, { f: mtof(m), g, type: 'sine', out }); vTone(t, len * 0.6, { f: mtof(m), g: g * 0.25, type: 'square', out }); }
function mPad(t, ms, g, out, len) {
  const c = AU.ctx;
  for (const m of ms) {
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = (Math.random() - 0.5) * 14;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    const gn = c.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(g, t + len * 0.3); gn.gain.linearRampToValueAtTime(0.0001, t + len);
    o.connect(f); f.connect(gn); gn.connect(out); o.start(t); o.stop(t + len + 0.05);
  }
}
function mKick(t, g, out) { vTone(t, 0.25, { f: 150, f2: 45, g, out }); }
function mSnare(t, g, out) { vNoise(t, 0.16, { f: 2200, q: 0.7, g, out }); vTone(t, 0.08, { f: 240, f2: 160, g: g * 0.5, type: 'triangle', out }); }
function mHat(t, g, out) { vNoise(t, 0.04, { f: 9000, type: 'highpass', g, out }); }
function mJingle(t, g, out) { vNoise(t, 0.07, { f: 7500, q: 3, g, out }); vNoise(t + 0.012, 0.05, { f: 9500, q: 4, g: g * 0.7, out }); }

/* chords: [root, third, fifth] */
const CH = { C: [60, 64, 67], Am: [57, 60, 64], F: [53, 57, 60], G: [55, 59, 62], Dm: [50, 53, 57], Em: [52, 55, 59], E: [52, 56, 59], Bb: [58, 62, 65] };
const TRACKS = {
  menu: {
    bpm: 112, swing: 0.12,
    prog: ['C', 'Am', 'F', 'G', 'C', 'E', 'Am', 'G'],
    mel: [ // 16 steps per bar, -1 = rest  (original melody)
      [76, -1, 79, -1, 81, -1, 79, 76, -1, -1, 74, -1, 72, -1, 74, -1],
      [76, -1, -1, 72, -1, -1, 69, -1, 72, -1, 76, -1, 74, -1, -1, -1],
      [77, -1, 76, -1, 74, -1, 72, -1, 69, -1, 72, -1, 74, -1, 72, -1],
      [71, -1, 74, -1, 79, -1, -1, -1, 77, -1, 76, -1, 74, -1, 71, -1],
      [72, -1, 76, -1, 79, -1, 84, -1, 83, -1, 79, -1, 76, -1, 79, -1],
      [80, -1, -1, 76, -1, -1, 71, -1, 74, -1, 76, -1, 80, -1, 83, -1],
      [81, -1, 79, 76, -1, 72, -1, 69, -1, 72, 76, -1, 79, -1, 81, -1],
      [83, -1, 81, -1, 79, -1, 77, -1, 74, -1, 71, -1, 67, -1, -1, -1],
    ],
    play(step, t, spb, out, it) {
      const bar = Math.floor(step / 16) % 8, s = step % 16, ch = CH[this.prog[bar]];
      const n = this.mel[bar][s]; if (n > 0) mBell(t, n, 0.09, out, 0.7);
      if (s === 0) mPad(t, ch.map(m => m), 0.028, out, spb * 16);
      if (s === 0 || s === 8) mBass(t, ch[0] - 24, 0.22, out, spb * 3);
      if (s === 6 || s === 14) mBass(t, ch[0] - 12, 0.12, out, spb * 1.5);
      if (s % 4 === 2) mPluck(t, ch[(s >> 2) % 3] + 12, 0.04, out, 0.2);
      if (s === 0 || s === 8 || s === 10) mKick(t, 0.32, out);
      if (s === 4 || s === 12) mSnare(t, 0.14, out);
      if (s % 2 === 0) mJingle(t, s % 4 === 0 ? 0.05 : 0.03, out);
      else mHat(t, 0.02, out);
    },
  },
  match: {
    bpm: 96,
    prog: ['Am', 'F', 'C', 'G', 'Am', 'F', 'Dm', 'E'],
    play(step, t, spb, out, it) {
      const bar = Math.floor(step / 16) % 8, s = step % 16, ch = CH[this.prog[bar]];
      if (s === 0) mPad(t, [ch[0] - 12, ch[1] - 12, ch[2] - 12, ch[0]], 0.022 + it * 0.01, out, spb * 16);
      if (s === 0 || s === 10) mBass(t, ch[0] - 24, 0.2 + it * 0.08, out, spb * 4);
      const arp = [0, 1, 2, 1]; if (s % 4 === 0 && (it > 0.2 || s % 8 === 0)) mBell(t, ch[arp[(s >> 2) % 4]] + 12, 0.035, out, 0.6);
      if (it > 0.3) { if (s === 0 || s === 8) mKick(t, 0.25 + it * 0.2, out); if (s === 4 || s === 12) mSnare(t, 0.08 + it * 0.1, out); }
      if (it > 0.6) { if (s % 2 === 0) mHat(t, 0.025, out); if (s === 6 || s === 14) mKick(t, 0.2, out); }
      if (s % 4 === 2) mJingle(t, 0.012 + it * 0.02, out);
    },
  },
  result: {
    bpm: 120, swing: 0.1,
    prog: ['F', 'G', 'C', 'Am', 'F', 'G', 'C', 'C'],
    play(step, t, spb, out) {
      const bar = Math.floor(step / 16) % 8, s = step % 16, ch = CH[this.prog[bar]];
      if (s === 0) mPad(t, ch, 0.03, out, spb * 16);
      if (s % 2 === 0) mPluck(t, ch[(s / 2) % 3] + 12 + (s > 7 ? 12 : 0), 0.05, out, 0.25);
      if (s === 0 || s === 8) { mBass(t, ch[0] - 24, 0.2, out, spb * 3); mKick(t, 0.25, out); }
      if (s === 4 || s === 12) mSnare(t, 0.1, out);
      if (s % 2 === 0) mJingle(t, 0.03, out);
    },
  },
};
