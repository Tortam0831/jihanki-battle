/* ---------- 起動とメインループ ---------- */
const STEP = 1 / 120;
const LOOP = { last: 0, acc: 0, fpsT: 0, fpsN: 0, lowT: 0, highT: 0 };
MATCH_TRACK_OFF = () => !MATCH || MATCH.demo || MATCH.dress;

// 勝ちポーズ（結果画面・おめかし）
function stepPose(f, dt) {
  const id = f.resultPose; if (!id) return;
  if (!f.poseT) { f.poseBase = f.p.y; f.poseT = 0; }
  f.poseT += dt; const t = f.poseT;
  f.onGround = true; f.hitstun = 0; f.tumble = false;
  const emo = { spin: 'spin', big: 'puff', bow: 'bow', sleep: 'nap', dance: 'dance' }[id];
  if (emo) { if (f.emote !== emo || f.emoteT > 1.5) { f.emote = emo; f.emoteT = 0; } else f.emoteT += dt; }
  else f.emote = null;
  let y = 0;
  if (id === 'jump') { const ph = (t * 1.9) % 1; y = Math.sin(ph * Math.PI) * 1.25; if (ph < f.posePh) { f.sqv -= 3.5; if (APP.scene === 'result' && Math.random() < 0.5) FX.dust(f.p.x, f.poseBase, f.p.z); } f.posePh = ph; }
  else if (id === 'kineup') { y = Math.abs(Math.sin(t * 3)) * 0.15; }
  else if (id === 'flip') { const ph = (t * 0.9) % 1; y = Math.sin(ph * Math.PI) * 2.2; f.spin = ph * TAU; if (ph < f.posePh) f.sqv -= 4; f.posePh = ph; }
  f.p.y = f.poseBase + y; f.v.set(0, 0, 0);
}
function stepDress(dt) {
  const f = MATCH.fighters[0]; if (!f) return;
  f.dressT = (f.dressT || 0) + dt;
  if (!f.resultPose) { f.face = Math.sin(f.dressT * 0.6) * 0.45; f.p.y = 0; if (f.emote) { f.emoteT += dt; if (f.emoteT > 1.6) f.emote = null; } }
  else { f.face = damp(f.face, 0, 4, dt); stepPose(f, dt); if (f.poseT > 3.2) { f.resultPose = null; f.poseT = 0; f.spin = 0; f.p.y = 0; } }
  // カメラは近くから。画面右のパネルにかからないよう、もちを左に寄せる
  const wide = innerWidth > innerHeight * 1.1;
  const s = f.size;
  const px = f.p.x + (wide ? 2.2 : 0), pz = f.p.z + 8.2 * s;
  CAM.pos.set(damp(CAM.pos.x, px, 4, dt), damp(CAM.pos.y, 2.3 * s + 0.6, 4, dt), damp(CAM.pos.z, pz, 4, dt));
  CAM.look.set(damp(CAM.look.x, f.p.x + (wide ? 2.2 : 0), 4, dt), damp(CAM.look.y, wide ? 1.0 : 1.6, 4, dt), damp(CAM.look.z, f.p.z, 4, dt));
}
function autoQuality(dt) {
  LOOP.fpsT += dt; LOOP.fpsN++;
  if (LOOP.fpsT < 1) return;
  const fps = LOOP.fpsN / LOOP.fpsT; LOOP.fpsT = 0; LOOP.fpsN = 0;
  R.fpsAvg = lerp(R.fpsAvg, fps, 0.5);
  if (save.opt.quality !== 'auto' || document.hidden) return;
  if (R.fpsAvg < 48) { LOOP.lowT++; LOOP.highT = 0; } else if (R.fpsAvg > 58) { LOOP.highT++; LOOP.lowT = 0; } else { LOOP.lowT = 0; LOOP.highT = 0; }
  if (LOOP.lowT >= 2 && R.quality > 0.55) { R.quality = Math.max(0.55, R.quality - 0.15); applyQuality(); onResize(); LOOP.lowT = 0; }
  if (LOOP.highT >= 6 && R.quality < 1) { R.quality = Math.min(1, R.quality + 0.1); applyQuality(); onResize(); LOOP.highT = 0; }
}
let lastFov = 36;
function frame() {
  requestAnimationFrame(frame);
  const t = now(); let dt = (t - LOOP.last) / 1000; LOOP.last = t;
  if (!(dt > 0)) dt = 1 / 60; dt = Math.min(dt, 0.1);
  R.time += dt;
  autoQuality(dt);
  // 一時停止・タイトルのキー
  if (IN.pauseP) {
    IN.pauseP = 0;
    if (APP.scene === 'match' && MATCH && !MATCH.over) { if (APP.scr === 'Pause') resume(); else if (!APP.scr) { SFX.ui(); pause(); } }
  }
  if (IN.anyP) { IN.anyP = 0; if (APP.scr === 'Title' && APP.titleKey) APP.titleKey(); }
  const M0 = MATCH;
  let sdt = dt;
  if (M0) {
    if (M0.slowT > 0) { M0.slowT -= dt; sdt = dt * M0.slow; }
    const playing = APP.scene === 'match' && !APP.paused;
    const raw = readInput();
    if (M0.dress) stepDress(dt);
    else if (APP.scene === 'result') { if (M0.winnerF) stepPose(M0.winnerF, dt); }
    else if (playing || M0.demo) {
      const inp = playing && inputGame() && M0.local ? camRelative(raw) : null;
      LOOP.acc += sdt; let n = 0;
      while (LOOP.acc >= STEP && n < 14) { M0.update(STEP, inp); LOOP.acc -= STEP; n++; }
      if (n >= 14) LOOP.acc = 0;
      for (const f of M0.fighters) if (f.streakT > 0) f.streakT -= dt;
      if (M0.over && !M0.demo) { M0.endT += dt; if (M0.endT > 2.6 && APP.scene === 'match') { if (APP.scr === 'Pause') show(null); showResult(); } }
      // BGM の盛り上げ
      if (!M0.demo && M0.state === 'play' && !M0.over) {
        const hot = (M0.mode === 'score' && M0.timeLeft < 30) || (M0.mode === 'stock' && M0.fighters.filter(f => f.alive).length === 2 && M0.fighters.some(f => f.alive && f.stocks === 1));
        BGM.speed = hot ? 1.12 : 1;
      }
    }
    if (MATCH === M0) M0.vis(sdt);
    if (M0.dress && MATCH === M0) stepDress(0);
  } else readInput();
  netTick(dt);
  updateParticles(sdt); updateRings(sdt); updateBeams(sdt); updateFloatTexts(dt); updateBubbles(dt);
  hudUpdate(dt);
  // カメラ（ゆれ・ズーム）
  R.shake = Math.max(0, R.shake - dt * 2.4);
  const sh = R.shake * R.shake * 0.55;
  camera.position.set(CAM.pos.x + (Math.random() - 0.5) * sh, CAM.pos.y + (Math.random() - 0.5) * sh, CAM.pos.z + (Math.random() - 0.5) * sh * 0.5);
  camera.lookAt(CAM.look);
  R.fovKick = damp(R.fovKick, 0, 3.2, dt);
  const fov = 36 - R.fovKick * 0.9;
  if (Math.abs(fov - lastFov) > 0.01) { camera.fov = fov; lastFov = fov; camera.updateProjectionMatrix(); }
  renderer.render(scene, camera);
}

function boot() {
  try {
    initRender(); initParticles();
  } catch (e) {
    const L = $('loading'); if (L) L.querySelector('p').textContent = 'この端末では 3D を表示できませんでした（WebGL が使えません）';
    console.error(e); return;
  }
  const pb = $('btnPause'); if (pb) pb.addEventListener('click', (e) => { e.stopPropagation(); auInit(); if (APP.scr === 'Pause') resume(); else pause(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (APP.scene === 'match' && !NET.on && MATCH && !MATCH.over && !APP.scr) pause(); if (save.code && cloud.dirty) cloudSave(false).catch(() => { }); }
    LOOP.last = now();
  });
  ensureDemo();
  show('Title');
  LOOP.last = now();
  requestAnimationFrame(frame);
  // 読みこみ画面を消す
  const L = $('loading');
  setTimeout(() => { if (L) { L.classList.add('fade'); setTimeout(() => L.remove(), 600); } }, 250);
}
if (/[?&]debug/.test(location.search)) window.BM = { AI, FX, APP, EVH, ev, ring, floatText, addShake, startMatch, myEntry, cpuEntry, show, save, NET, get MATCH() { return MATCH; }, get STAGE() { return STAGE; }, CAM, R };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
