/* ===================================================================
   boot + main loop
   =================================================================== */
let _lastT = 0, _lodT = 0, _loopErr = 0;

function nextFrame() { return new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); }
async function boot() {
  const bar = $('loadBar'), msg = $('loadMsg');
  const step = async (p, t) => { bar.style.width = p + '%'; if (t != null) msg.textContent = t; await nextFrame(); };
  try {
    loadLocal();
    await step(6, 'レンダラーを準備しています…');
    if (!window.THREE || !initRenderer()) {
      msg.innerHTML = 'この端末・ブラウザでは 3D 表示（WebGL）が使えないため遊べません。<br>Safari / Chrome の最新版でお試しください。';
      return;
    }
    await step(14, '雪の島をつくっています…');
    buildWorld();
    await step(64, '空に雪を降らせています…');
    buildSky('day'); buildSnowfall(); initFX(); initFlames();
    await step(80, '準備しています…');
    HUD.init(); initInput(); initMenus();
    startAutoSave();
    await step(90, 'シェーダーをあたためています…');
    updateMenuCamera(0);
    try { R.renderer.compile(R.scene, R.camera); } catch (e) { }
    R.renderer.render(R.scene, R.camera);
    await step(100, '');
    const ld = $('loading'); ld.classList.add('done'); setTimeout(() => ld.remove(), 700);
    uiSaveChanged();
    showTitle();
    requestAnimationFrame(t => { _lastT = t; requestAnimationFrame(frame); });
  } catch (e) {
    console.error(e);
    msg.textContent = '読み込みに失敗しました：' + (e && e.message);
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - _lastT) / 1000; _lastT = now;
  if (!(dt > 0)) dt = 1 / 60;
  dt = Math.min(dt, 0.05);
  try { tick(dt); }
  catch (e) { if (_loopErr++ < 5) console.error(e); }
}
function tick(dt) {
  R.clock += dt;
  dynResolution(dt);
  const running = G.running, cam = R.camera;
  const sim = running && !G.paused ? dt : 0;
  if (running) {
    if (!G.paused) { pollInput(dt); stepMatch(dt); }
    updateCamera(dt);
  } else if (UI.scr === 'scrLobby' && UI.lobbyChar) lobbyFrame(dt);
  else updateMenuCamera(dt);
  netTick(dt);
  // world + actors
  if (running) for (const a of G.actors) animateActor(a, sim, Math.abs(a.x - cam.position.x) + Math.abs(a.z - cam.position.z));
  updateLoot(sim, cam);
  FX.solid.update(dt); FX.glow.update(dt); FX.soft.update(dt); updateSmokes(sim);
  drawProjectiles(G.proj, 1);
  updateDmgNumbers(dt, cam);
  updateFlames(dt, cam);
  const me = G.me;
  updateSky(R.clock, cam, running && me ? (me.inStorm ? 1 : G.storm && G.storm.shrinking ? 0.35 : 0.1) : 0.05);
  _lodT += dt; if (_lodT > 0.3) { _lodT = 0; worldLOD(cam); }
  HUD.update(dt);
  updateTouchUI();
  updateViewModel(dt);
  R.renderer.render(R.scene, cam);
}

addEventListener('error', e => { if (_loopErr++ < 8) console.error('[snowburst]', e.message); });
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

/* test hook (only with ?debug in the URL) */
if (/[?&]debug\b/.test(location.search)) window.__sb = { G, NET, W, R, UI, HUD, CAM, INPUT, MODES, get save() { return save; }, startMatch, stepMatch, closeMatch, showLobby, showResults, finishMatch, applyDamage, eliminate, buildSnapshot, handleMsg, beginOnlineMatch, packShot, unpackShot, giveStart, openOnline, renderOnline, togglePause };
