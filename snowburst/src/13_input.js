/* ===================================================================
   input (keyboard / mouse / touch / gyro) and camera
   =================================================================== */
const INPUT = {
  keys: Object.create(null), mouseL: false, mouseR: false, locked: false, noLock: false, lockWanted: false,
  cx: -1, cy: -1, dx: 0, dy: 0, wheel: 0, aimToggle: false, crouchToggle: false, emoteOpen: false, buildOpen: false,
  joy: null, look: null, lookActive: false, touchFire: false, touchAim: false, touchCrouch: false, held: Object.create(null),
  lockT: 0, gyroOn: false, gyroYaw: 0, gyroPitch: 0, lastTap: 0, blockUntil: 0,
};
const CAM = {
  yaw: 0, pitch: 0, kick: 0, kickYaw: 0, ads: 0, fov: 78, shakeX: 0, shakeY: 0, colDist: 9, hitActor: null, assist: null,
  pos: new THREE.Vector3(), fwd: new THREE.Vector3(), spec: null, specT: 0, orbit: 0, smoothY: 0,
};
function inMatchControl() { return G.running && !G.paused && !UI.modal && G.me; }

/* ---------------- keyboard ---------------- */
const KEYMAP = {
  fire: 'Mouse0', aim: 'Mouse2', jump: 'Space', crouch: 'KeyC', crouch2: 'ControlLeft', sprint: 'ShiftLeft', reload: 'KeyR', interact: 'KeyE', scoop: 'KeyF', giant: 'KeyG',
  skill: 'KeyQ', ult: 'KeyZ', wall: 'KeyV', kamakura: 'KeyB', pad: 'KeyN', heal: 'KeyH', board: 'KeyX', emote: 'KeyT', map: 'KeyM', view: 'KeyY',
};
function onKeyDown(e) {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  const c = e.code;
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c)) e.preventDefault();
  if (c === 'Escape') { if (askOpen()) { askCancel(); return; } if (G.running && !UI.modal) { e.preventDefault(); togglePause(); } else if (UI.modal) UI.back(); return; }
  if (e.repeat) return;
  INPUT.keys[c] = true;
  if (!inMatchControl()) return;
  const me = G.me, inp = me.in;
  if (INPUT.emoteOpen && /^Digit[1-4]$/.test(c)) { inp.emote = +c.slice(5) - 1; HUD.emoteWheel(false); return; }
  switch (c) {
    case 'Space': inp.jump = true; break;
    case 'KeyR': inp.reload = true; break;
    case 'KeyE': inp.interact = true; break;
    case 'KeyQ': inp.skill = true; break;
    case 'KeyZ': inp.ult = true; break;
    case 'KeyV': inp.build = 'wall'; break;
    case 'KeyB': inp.build = 'kamakura'; break;
    case 'KeyN': inp.build = 'pad'; break;
    case 'KeyH': inp.heal = true; break;
    case 'KeyX': inp.board = true; break;
    case 'KeyT': HUD.emoteWheel(!INPUT.emoteOpen); break;
    case 'KeyM': case 'Tab': HUD.toggleMap(); break;
    case 'KeyY': G.view = G.view === 'fps' ? 'tps' : 'fps'; save.settings.view = G.view; HUD.msg(G.view === 'fps' ? '一人称視点' : '三人称視点', ''); break;
    default:
      if (/^Digit[1-6]$/.test(c)) inp.slot = +c.slice(5) - 1;
  }
}
function onKeyUp(e) { INPUT.keys[e.code] = false; if ((e.code === 'KeyM' || e.code === 'Tab') && HUD.mapHold) HUD.toggleMap(false); }

/* ---------------- mouse / pointer lock ---------------- */
function canvasEl() { return $('game'); }
function requestLock() {
  if (IS_TOUCH || INPUT.noLock || INPUT.locked) return;
  const c = canvasEl();
  try {
    const p = c.requestPointerLock && c.requestPointerLock({ unadjustedMovement: false });
    if (p && p.catch) p.catch(() => lockFailed());
  } catch (e) { lockFailed(); }
}
function lockFailed() {
  if (INPUT.noLock) return;
  INPUT.noLock = true; document.body.classList.add('nolock');
  HUD.msg('この環境ではマウスロックが使えません。画面のはしにカーソルを寄せると振り向けます', '');
}
function onPointerLockChange() {
  const was = INPUT.locked;
  INPUT.locked = document.pointerLockElement === canvasEl(); INPUT.lockT = performance.now();
  if (was && !INPUT.locked && G.running && !G.paused && !UI.modal && !G.over) togglePause(true);
}
function onMouseDown(e) {
  if (IS_TOUCH && e.pointerType !== 'mouse' && e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return;
  if (!inMatchControl()) return;
  if (!INPUT.locked && !INPUT.noLock) { requestLock(); if (!INPUT.noLock) return; }
  const inp = G.me.in;
  if (e.button === 0) { INPUT.mouseL = true; inp.fire = true; inp.fireHeld = true; if (INPUT.emoteOpen) HUD.emoteWheel(false); }
  if (e.button === 2) { INPUT.mouseR = true; if (save.settings.toggleAim) INPUT.aimToggle = !INPUT.aimToggle; }
  if (e.button === 1) { inp.interact = true; }
  e.preventDefault();
}
function onMouseUp(e) {
  if (e.button === 0) { INPUT.mouseL = false; if (G.me) G.me.in.fireHeld = false; }
  if (e.button === 2) INPUT.mouseR = false;
}
function onMouseMove(e) {
  INPUT.cx = e.clientX; INPUT.cy = e.clientY;
  if (!inMatchControl()) return;
  if (INPUT.locked || INPUT.noLock) {
    // browsers sometimes report a huge jump right after the lock engages
    const mx = e.movementX || 0, my = e.movementY || 0;
    if (performance.now() - INPUT.lockT < 120 || Math.abs(mx) > 260 || Math.abs(my) > 260) return;
    INPUT.dx += mx; INPUT.dy += my;
  }
}
function onWheel(e) {
  if (!inMatchControl()) return;
  G.me.in.slotDelta = e.deltaY > 0 ? 1 : -1;
}

/* ---------------- touch ---------------- */
/* right thumb: everything sits in a ring around the big throw button, skills above it.
   left thumb: the stick appears wherever the left side is touched; heal / board sit beside the HP bar. */
const TOUCH_BTNS = [
  { id: 'fire', label: '', icon: 'snow', x: 0.86, y: 0.70, s: 1.5, look: true },
  { id: 'jump', label: 'ジャンプ', x: 0.955, y: 0.628, s: 1.05 },
  { id: 'crouch', label: 'しゃがみ', x: 0.94, y: 0.79, s: 0.85 },
  { id: 'aim', label: 'エイム', x: 0.875, y: 0.548, s: 0.88 },
  { id: 'reload', label: 'リロード', x: 0.791, y: 0.591, s: 0.8 },
  { id: 'scoop', label: '雪すくい', x: 0.755, y: 0.696, s: 0.86 },
  { id: 'giant', label: '巨大雪玉', x: 0.786, y: 0.806, s: 0.82 },
  { id: 'build', label: '建築', x: 0.857, y: 0.856, s: 0.8 },
  { id: 'skill', label: 'スキル', x: 0.79, y: 0.40, s: 0.9 },
  { id: 'ult', label: 'ULT', x: 0.905, y: 0.33, s: 1.0 },
  { id: 'interact', label: '拾う', x: 0.665, y: 0.56, s: 0.95, ctx: true },
  { id: 'heal', label: '回復', x: 0.335, y: 0.9, s: 0.75 },
  { id: 'board', label: 'ボード', x: 0.335, y: 0.775, s: 0.72 },
  { id: 'fireL', label: '', icon: 'snow', x: 0.075, y: 0.42, s: 0.85 },
];
const TOUCH_LAYOUT_V = 2;
const TOUCH = { els: {}, root: null, built: false, editing: false, sel: null };
function touchLayout() {
  // layouts saved for the old default arrangement are dropped once
  if (save.settings.layoutV !== TOUCH_LAYOUT_V) { save.settings.layout = null; save.settings.layoutV = TOUCH_LAYOUT_V; }
  const L = save.settings.layout || {};
  return TOUCH_BTNS.map(b => Object.assign({}, b, L[b.id] || {}));
}
function buildTouchUI() {
  const root = $('touchUI'); TOUCH.root = root; root.innerHTML = '';
  for (const b of touchLayout()) {
    const el = document.createElement('div');
    el.className = 'tbtn tb-' + b.id; el.dataset.id = b.id;
    el.innerHTML = b.icon ? iconSVG(b.icon, '#1b2340', 'tico') : '<span>' + b.label + '</span>';
    if (b.id === 'skill' || b.id === 'ult') el.innerHTML += '<i class="cd"></i>';
    root.appendChild(el); TOUCH.els[b.id] = el;
  }
  const joy = document.createElement('div'); joy.className = 'joy'; joy.innerHTML = '<div class="joyk"></div>'; root.appendChild(joy); TOUCH.joy = joy;
  const bm = document.createElement('div'); bm.className = 'buildmenu'; bm.innerHTML = '<div data-b="wall">雪の壁</div><div data-b="kamakura">かまくら</div><div data-b="pad">ジャンプ台</div>'; root.appendChild(bm); TOUCH.buildMenu = bm;
  bm.addEventListener('touchstart', onBuildMenuTap, { passive: false });
  bm.addEventListener('click', onBuildMenuTap);
  placeTouchButtons();
  TOUCH.built = true;
}
function placeTouchButtons() {
  const sc = save.settings.btnScale || 1;
  for (const b of touchLayout()) {
    const el = TOUCH.els[b.id]; if (!el) continue;
    const size = Math.round(74 * b.s * sc);
    el.style.width = el.style.height = size + 'px';
    el.style.left = (b.x * 100) + '%'; el.style.top = (b.y * 100) + '%';
    el.style.fontSize = Math.round(12 * Math.max(0.8, b.s) * sc) + 'px';
  }
}
function touchHit(x, y) {
  for (const id in TOUCH.els) {
    const el = TOUCH.els[id]; if (el.offsetParent === null || el.classList.contains('hide')) continue;
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (Math.hypot(x - cx, y - cy) < r.width * 0.56) return id;
  }
  return null;
}
/* the touch buttons are drawn on a layer that lets every tap through; the game reads touches from the
   whole page and leaves anything you can press (HUD buttons, slots, windows, panels) to its normal tap */
const UI_TAP = 'button, a, input, select, textarea, label, .modal, #ask, #emwheel, #deathPanel, #bigmap, .slot, .buildmenu, #touchEdit';
function isGameTouch(t) {
  const el = t.target;
  return !(el && el.closest && el.closest(UI_TAP));
}
function onTouchStart(e) {
  if (TOUCH.editing) return editTouchStart(e);
  if (!G.running || G.paused || UI.modal) return;
  const me = G.me; if (!me) return;
  const inp = me.in;
  let game = false;
  for (const t of e.changedTouches) {
    if (!isGameTouch(t)) continue;
    game = true;
    const id = touchHit(t.clientX, t.clientY);
    if (id) {
      INPUT.held[t.identifier] = id;
      TOUCH.els[id].classList.add('on');
      touchPress(id, true, inp);
      if (id === 'fire') { INPUT.look = { id: t.identifier, x: t.clientX, y: t.clientY }; }
      continue;
    }
    // a tap outside the build menu / emote wheel closes it
    if (INPUT.buildOpen) { INPUT.buildOpen = false; TOUCH.buildMenu.classList.remove('on'); }
    if (INPUT.emoteOpen) HUD.emoteWheel(false);
    if (t.clientX < innerWidth * 0.42 && !INPUT.joy) {
      INPUT.joy = { id: t.identifier, ox: t.clientX, oy: t.clientY, x: 0, y: 0 };
      TOUCH.joy.style.left = t.clientX + 'px'; TOUCH.joy.style.top = t.clientY + 'px'; TOUCH.joy.classList.add('on');
    } else if (!INPUT.look) {
      INPUT.look = { id: t.identifier, x: t.clientX, y: t.clientY };
      // quick double tap on the look side toggles aim
      const now = performance.now(); if (now - INPUT.lastTap < 260) { INPUT.touchAim = !INPUT.touchAim; } INPUT.lastTap = now;
    }
  }
  if (game) { if (e.cancelable) e.preventDefault(); initAudio(); }
}
function onTouchMove(e) {
  if (TOUCH.editing) return editTouchMove(e);
  if (!G.running) return;
  let mine = false;
  for (const t of e.changedTouches) {
    if ((INPUT.joy && t.identifier === INPUT.joy.id) || (INPUT.look && t.identifier === INPUT.look.id) || INPUT.held[t.identifier]) mine = true;
    if (INPUT.joy && t.identifier === INPUT.joy.id) {
      const R0 = 62 * (save.settings.btnScale || 1);
      let dx = t.clientX - INPUT.joy.ox, dy = t.clientY - INPUT.joy.oy; const d = Math.hypot(dx, dy);
      if (d > R0 * 1.6) { INPUT.joy.ox += dx / d * (d - R0 * 1.6); INPUT.joy.oy += dy / d * (d - R0 * 1.6); TOUCH.joy.style.left = INPUT.joy.ox + 'px'; TOUCH.joy.style.top = INPUT.joy.oy + 'px'; dx = t.clientX - INPUT.joy.ox; dy = t.clientY - INPUT.joy.oy; }
      const k = Math.min(1, Math.hypot(dx, dy) / R0);
      const ang = Math.atan2(dy, dx);
      INPUT.joy.x = Math.cos(ang) * k; INPUT.joy.y = Math.sin(ang) * k;
      TOUCH.joy.firstChild.style.transform = `translate(${Math.cos(ang) * k * R0}px, ${Math.sin(ang) * k * R0}px)`;
    } else if (INPUT.look && t.identifier === INPUT.look.id) {
      INPUT.dx += (t.clientX - INPUT.look.x) * 2.1; INPUT.dy += (t.clientY - INPUT.look.y) * 2.1;
      INPUT.look.x = t.clientX; INPUT.look.y = t.clientY; INPUT.lookActive = true;
    }
  }
  if (mine && e.cancelable) e.preventDefault();
}
function onTouchEnd(e) {
  if (TOUCH.editing) return editTouchEnd(e);
  if (!G.running) return;
  const me = G.me; const inp = me ? me.in : newInput();
  for (const t of e.changedTouches) {
    const id = INPUT.held[t.identifier];
    if (id) { delete INPUT.held[t.identifier]; TOUCH.els[id] && TOUCH.els[id].classList.remove('on'); touchPress(id, false, inp); }
    if (INPUT.joy && t.identifier === INPUT.joy.id) { INPUT.joy = null; TOUCH.joy.classList.remove('on'); TOUCH.joy.firstChild.style.transform = ''; }
    if (INPUT.look && t.identifier === INPUT.look.id) { INPUT.look = null; INPUT.lookActive = false; }
  }
}
function touchPress(id, down, inp) {
  switch (id) {
    case 'fire': case 'fireL': INPUT.touchFire = down; if (down) inp.fire = true; inp.fireHeld = down; break;
    case 'aim': if (down) INPUT.touchAim = !INPUT.touchAim; break;
    case 'jump': if (down) inp.jump = true; break;
    case 'crouch': if (down) { INPUT.touchCrouch = !INPUT.touchCrouch; } break;
    case 'reload': if (down) inp.reload = true; break;
    case 'scoop': INPUT.touchScoop = down; break;
    case 'giant': INPUT.touchGiant = down; break;
    case 'build': if (down) { INPUT.buildOpen = !INPUT.buildOpen; TOUCH.buildMenu.classList.toggle('on', INPUT.buildOpen); const r = TOUCH.els.build.getBoundingClientRect(); TOUCH.buildMenu.style.left = (r.left + r.width / 2) + 'px'; TOUCH.buildMenu.style.top = r.top + 'px'; } break;
    case 'skill': if (down) inp.skill = true; break;
    case 'ult': if (down) inp.ult = true; break;
    case 'interact': if (down) inp.interact = true; INPUT.touchInteract = down; break;
    case 'heal': if (down) inp.heal = true; break;
    case 'board': if (down) inp.board = true; break;
  }
}
function onBuildMenuTap(e) {
  const b = e.target.closest('[data-b]'); if (!b || !G.me) return;
  if (e.cancelable) e.preventDefault();
  G.me.in.build = b.dataset.b; INPUT.buildOpen = false; TOUCH.buildMenu.classList.remove('on');
}
/* contextual labels and visibility per frame */
function updateTouchUI() {
  if (!IS_TOUCH || !TOUCH.built) return;
  const me = G.me, show = G.running && !G.paused && me;
  TOUCH.root.classList.toggle('hide', !show);
  if (!show) return;
  const st = me.state;
  const E = TOUCH.els;
  const sky = st === 'sky' || st === 'fall' || st === 'glide';
  const vis = (id, on) => E[id] && E[id].classList.toggle('hide', !on);
  const alive = st === 'alive';
  vis('fire', alive || st === 'chibi'); vis('fireL', alive && !me.sled && !!save.settings.fireL); vis('aim', alive && !me.sled); vis('reload', alive && !me.sled); vis('scoop', alive && !me.sled); vis('giant', alive && !me.sled);
  vis('build', alive && !me.sled); vis('skill', alive); vis('ult', alive); vis('heal', alive && hasHealItem(me)); vis('board', alive && hasBoard(me));
  if (INPUT.buildOpen && E.build.classList.contains('hide')) { INPUT.buildOpen = false; TOUCH.buildMenu.classList.remove('on'); }
  vis('crouch', alive || sky); vis('jump', alive || sky || st === 'chibi');
  E.jump.querySelector('span').textContent = st === 'sky' ? '降下' : st === 'fall' ? 'パラソル' : 'ジャンプ';
  E.crouch.querySelector('span').textContent = me.sled ? '降りる' : 'しゃがみ';
  E.crouch.classList.toggle('lit', INPUT.touchCrouch);
  E.aim.classList.toggle('lit', INPUT.touchAim);
  // interact context
  const it = me._it;
  let lab = null;
  if (st === 'chibi') { const d = G.actors.find(b => b.state === 'down' && b.team === me.team && Math.hypot(b.x - me.x, b.z - me.z) < 2.5); if (d) lab = '蘇生支援'; }
  else if (alive && it) lab = it.type === 'revive' ? '蘇生' : it.type === 'chest' || it.type === 'supply' ? '開ける' : it.type === 'sled' ? '乗る' : '拾う';
  else if (me.sled) lab = '降りる';
  vis('interact', !!lab); if (lab) E.interact.querySelector('span').textContent = lab;
  // skill / ult cooldown rings
  const c = CLASSES[me.cls];
  const sk = me.skillCd > 0 ? me.skillCd / c.skill.cd : 0, ul = 1 - me.ult / c.ult.charge;
  E.skill.lastChild.style.setProperty('--p', (sk * 100).toFixed(0)); E.skill.classList.toggle('ready', sk <= 0);
  E.ult.lastChild.style.setProperty('--p', (ul * 100).toFixed(0)); E.ult.classList.toggle('ready', ul <= 0);
}

/* ---------------- touch layout editor ---------------- */
function openTouchEditor() {
  if (!TOUCH.built) buildTouchUI();
  TOUCH.editing = true; TOUCH.root.classList.remove('hide'); TOUCH.root.classList.add('editing');
  for (const id in TOUCH.els) TOUCH.els[id].classList.remove('hide');
  $('touchEdit').classList.add('on');
  TOUCH.sel = null; updateEditPanel();
}
function closeTouchEditor(saveIt) {
  TOUCH.editing = false; TOUCH.root.classList.remove('editing'); $('touchEdit').classList.remove('on');
  if (!saveIt) { save.settings.layout = TOUCH.backup || null; placeTouchButtons(); }
  else markDirty();
  if (!G.running) TOUCH.root.classList.add('hide');
}
function updateEditPanel() {
  const L = touchLayout().find(b => b.id === TOUCH.sel);
  $('teName').textContent = L ? (L.label || (L.id === 'fire' ? '発射（右）' : '発射（左）')) : 'ボタンをドラッグして動かす';
  $('teSize').disabled = !L; if (L) $('teSize').value = L.s;
  for (const id in TOUCH.els) TOUCH.els[id].classList.toggle('sel', id === TOUCH.sel);
}
function setLayout(id, patch) {
  const L = save.settings.layout = save.settings.layout || {};
  L[id] = Object.assign({}, L[id] || {}, patch); placeTouchButtons();
}
function editTouchStart(e) {
  if (e.target.closest('#touchEdit')) return;
  e.preventDefault();
  const t = e.changedTouches[0], id = touchHit(t.clientX, t.clientY);
  TOUCH.sel = id; TOUCH.drag = id ? { id, tid: t.identifier } : null; updateEditPanel();
}
function editTouchMove(e) {
  if (!TOUCH.drag) return; e.preventDefault();
  for (const t of e.changedTouches) if (t.identifier === TOUCH.drag.tid) setLayout(TOUCH.drag.id, { x: clamp(t.clientX / innerWidth, 0.03, 0.97), y: clamp(t.clientY / innerHeight, 0.06, 0.97) });
}
function editTouchEnd() { TOUCH.drag = null; }
/* mouse-driven editing too (for testing on PC) */
function editMouse(e) {
  if (!TOUCH.editing || e.target.closest('#touchEdit')) return;
  const fake = { changedTouches: [{ identifier: 99, clientX: e.clientX, clientY: e.clientY }], preventDefault() { }, target: e.target };
  if (e.type === 'mousedown') editTouchStart(fake); else if (e.type === 'mousemove' && e.buttons) editTouchMove(fake); else if (e.type === 'mouseup') editTouchEnd();
}

/* ---------------- gyro ---------------- */
async function enableGyro(on) {
  if (!on) { INPUT.gyroOn = false; return true; }
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      const r = await DeviceMotionEvent.requestPermission(); if (r !== 'granted') return false;
    }
    INPUT.gyroOn = true; return true;
  } catch (e) { return false; }
}
function onDeviceMotion(e) {
  if (!INPUT.gyroOn || !save.settings.gyro || !inMatchControl()) return;
  const rr = e.rotationRate; if (!rr) return;
  const ang = (screen.orientation && screen.orientation.angle != null) ? screen.orientation.angle : (window.orientation || 0);
  const k = save.settings.gyroSens * 0.9 * (CAM.ads > 0.5 ? 0.65 : 1);
  const beta = rr.beta || 0, gamma = rr.gamma || 0, alpha = rr.alpha || 0;
  let yaw, pitch;
  if (ang === 90) { yaw = beta; pitch = -gamma; }
  else if (ang === 270 || ang === -90) { yaw = -beta; pitch = gamma; }
  else { yaw = gamma; pitch = beta; void alpha; }
  const dt = (e.interval || 16) / 1000 * (e.interval > 1 ? 1 : 1000);
  INPUT.gyroYaw += yaw * DEG * k * Math.min(0.05, dt);
  INPUT.gyroPitch += pitch * DEG * k * Math.min(0.05, dt) * (save.settings.invertY ? -1 : 1);
}

/* ---------------- per-frame: feed local actor ---------------- */
function pollInput(dt) {
  const me = G.me;
  if (!me || !G.running) { INPUT.dx = INPUT.dy = 0; return; }
  const inp = me.in;
  const active = inMatchControl();
  const K = INPUT.keys;
  // look
  let dx = INPUT.dx, dy = INPUT.dy; INPUT.dx = INPUT.dy = 0;
  if (!active) { dx = dy = 0; }
  if (INPUT.noLock && active && !IS_TOUCH && INPUT.cx >= 0 && document.hasFocus()) {
    // edge turning when pointer lock is unavailable
    const ex = INPUT.cx / innerWidth, ey = INPUT.cy / innerHeight;
    if (ex < 0.06) dx -= (0.06 - ex) / 0.06 * 900 * dt; else if (ex > 0.94) dx += (ex - 0.94) / 0.06 * 900 * dt;
    if (ey < 0.06) dy -= (0.06 - ey) / 0.06 * 500 * dt; else if (ey > 0.94) dy += (ey - 0.94) / 0.06 * 500 * dt;
  }
  const wd = curWeaponDef(me);
  const zoom = wd ? lerp(1, wd.zoom, CAM.ads) : 1;
  let sens = (IS_TOUCH ? save.settings.touchSens * 0.0019 : save.settings.sens * 0.0022) / zoom;
  if (CAM.assist && save.settings.aimAssist) sens *= 0.6;
  CAM.yaw -= dx * sens;
  CAM.pitch -= dy * sens * (save.settings.invertY ? -1 : 1);
  if (INPUT.gyroOn && save.settings.gyro) { CAM.yaw += INPUT.gyroYaw; CAM.pitch += INPUT.gyroPitch; }
  INPUT.gyroYaw = INPUT.gyroPitch = 0;
  CAM.pitch = clamp(CAM.pitch, -1.45, 1.45);
  CAM.yaw = wrapAng(CAM.yaw);
  // recoil recovery
  CAM.kick = damp(CAM.kick, 0, 9, dt); CAM.kickYaw = damp(CAM.kickYaw, 0, 9, dt);
  // movement
  let mx = 0, mz = 0;
  if (active) {
    if (K.KeyW || K.ArrowUp) mz += 1; if (K.KeyS || K.ArrowDown) mz -= 1; if (K.KeyD || K.ArrowRight) mx += 1; if (K.KeyA || K.ArrowLeft) mx -= 1;
    if (INPUT.joy) { mx += INPUT.joy.x; mz -= INPUT.joy.y; }
  }
  inp.mx = clamp(mx, -1, 1); inp.mz = clamp(mz, -1, 1);
  const joyFull = INPUT.joy && Math.hypot(INPUT.joy.x, INPUT.joy.y) > 0.93 && -INPUT.joy.y > 0.6;
  inp.sprint = active && (!!K.ShiftLeft || !!K.ShiftRight || joyFull);
  inp.crouch = active && (!!K.KeyC || !!K.ControlLeft || INPUT.touchCrouch);
  if (me.state !== 'alive' && INPUT.touchCrouch && me.state !== 'glide' && me.state !== 'fall') INPUT.touchCrouch = false;
  inp.jumpHeld = active && !!K.Space;
  inp.aim = active && (IS_TOUCH ? INPUT.touchAim : (save.settings.toggleAim ? INPUT.aimToggle : INPUT.mouseR));
  inp.fireHeld = active && (INPUT.mouseL || INPUT.touchFire);
  inp.interactHeld = active && (!!K.KeyE || !!INPUT.touchInteract);
  inp.scoop = active && (!!K.KeyF || !!INPUT.touchScoop);
  inp.giant = active && (!!K.KeyG || !!INPUT.touchGiant);
  inp.sledExit = false;
  if (me.sled && INPUT.touchCrouch) { inp.sledExit = true; INPUT.touchCrouch = false; }
  // auto fire (touch) when the crosshair is on an enemy
  if (active && save.settings.autoFire && IS_TOUCH && CAM.hitActor && me.state === 'alive' && wd && !inp.fireHeld) {
    const s = curWeapon(me);
    if (s && (s.mag > 0 || wd.heat) && me.reloadT <= 0) { inp.fireHeld = true; if (me.fireCd <= 0) inp.fire = true; INPUT.autoFiring = true; }
  } else INPUT.autoFiring = false;
  if (!INPUT.touchAim && !IS_TOUCH && !save.settings.toggleAim) INPUT.aimToggle = false;
  // the actor faces the camera
  me.yaw = CAM.yaw; me.pitch = CAM.pitch;
}

/* ---------------- camera ---------------- */
const _cr = new THREE.Vector3(), _cd = new THREE.Vector3();
function updateCamera(dt) {
  const cam = R.camera, me = G.me;
  if (!me) return;
  let T = me;
  // spectate the killer for a moment while waiting to respawn
  if (me.state === 'out') { if (CAM.spec && CAM.spec.state === 'alive' && CAM.specT > 0) { T = CAM.spec; CAM.specT -= dt; } }
  const st = T.state;
  const wd = T === me ? curWeaponDef(me) : null;
  const aimOn = T === me && me.aiming && st === 'alive';
  CAM.ads = damp(CAM.ads, aimOn ? 1 : 0, 14, dt);
  let yaw = CAM.yaw + CAM.kickYaw, pitch = clamp(CAM.pitch + CAM.kick, -1.45, 1.45);
  if (T !== me) { CAM.orbit += dt * 0.25; yaw = T.yaw + Math.sin(CAM.orbit) * 0.4; pitch = -0.25; }
  G.scoped = aimOn && !!wd && !!wd.scope && CAM.ads > 0.55;
  const fps = T === me && (G.view === 'fps' || G.scoped) && st === 'alive' && !me.sled && !G.over;
  let back, side, up;
  if (st === 'sky') { back = 26; side = 0; up = 9; pitch = Math.min(pitch, -0.12); }
  else if (st === 'fall' || st === 'glide') { back = 9.5; side = 0; up = 2.6; }
  else if (T.sled) { back = 7; side = 0; up = 2.4; }
  else if (st === 'chibi') { back = 3.3; side = 0.35; up = 1.15; }
  else if (st === 'down') { back = 3.8; side = 0.5; up = 1.1; }
  else if (st === 'out') { back = 6; side = 0; up = 2; }
  else if (G.over && T.emoteT > 0) { back = 4.2; side = 0; up = 1.4; yaw += Math.PI; pitch = -0.12; }
  else { back = lerp(3.5, 1.55, CAM.ads); side = lerp(0.95, 0.6, CAM.ads); up = (T.crouch || T.sliding) ? 1.2 : 1.7; if (T.board) up = 1.5; }
  // smooth vertical follow (stairs / landing)
  CAM.smoothY = Math.abs(CAM.smoothY - T.y) > 4 ? T.y : damp(CAM.smoothY, T.y, 22, dt);
  const py = CAM.smoothY + up;
  const cp = Math.cos(pitch);
  _cd.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);
  let x, y, z;
  if (fps) {
    const eye = me.crouch || me.sliding ? 1.18 : 1.62;
    x = me.x; y = CAM.smoothY + eye; z = me.z;
  } else {
    const pvx = T.x + rx * side, pvz = T.z + rz * side;
    const wantX = pvx - _cd.x * back, wantY = py - _cd.y * back + 0.2, wantZ = pvz - _cd.z * back;
    // collide camera with world
    const h = rayWorld(T.x, py, T.z, wantX - T.x, wantY - py, wantZ - T.z, { noTerrain: false });
    let k = 1; if (h) k = Math.max(0.05, h.t - 0.12);
    CAM.colDist = k < CAM.colDist ? k : damp(CAM.colDist, k, 6, dt);
    x = lerp(T.x, wantX, CAM.colDist); y = lerp(py, wantY, CAM.colDist); z = lerp(T.z, wantZ, CAM.colDist);
    const g = H(x, z) + 0.4; if (y < g) y = g;
  }
  // shake
  if (FX.shake > 0) { FX.shake = Math.max(0, FX.shake - dt * 2.2); const s = FX.shake * FX.shake * 0.35; x += (Math.random() - 0.5) * s; y += (Math.random() - 0.5) * s; z += (Math.random() - 0.5) * s; }
  cam.position.set(x, y, z);
  cam.rotation.set(pitch, yaw, Math.sin(G.t * 1.7) * (me.sliding ? 0.03 : 0) + (me.board ? -0.06 : 0));
  // field of view
  let fov = save.settings.fov;
  if (wd) fov = fov / lerp(1, wd.zoom, CAM.ads);
  if (me.sprinting && !aimOn) fov += 5;
  if (me.sled && me.sled.v > 15) fov += (me.sled.v - 15) * 0.6;
  if (me.board) fov += clamp(Math.hypot(me.vx, me.vz) - 10, 0, 15) * 0.5;
  if (me.buffs.stampede > 0) fov += 10;
  CAM.fov = damp(CAM.fov, fov, 12, dt);
  if (Math.abs(cam.fov - CAM.fov) > 0.01) { cam.fov = CAM.fov; cam.updateProjectionMatrix(); }
  CAM.pos.copy(cam.position); CAM.fwd.copy(_cd);
  setListener(x, y, z, yaw);
  // aim point + target under crosshair
  if (T === me) computeAim(me, wd);
}
function computeAim(me, wd) {
  const o = CAM.pos, d = CAM.fwd;
  // skip the part of the ray between camera and player
  const skip = G.view === 'fps' ? 0.3 : Math.max(0, (o.x - me.x) * -d.x + (o.z - me.z) * -d.z) + 0.6;
  const sx = o.x + d.x * skip, sy = o.y + d.y * skip, sz = o.z + d.z * skip;
  const L = 420;
  const h = rayWorld(sx, sy, sz, d.x * L, d.y * L, d.z * L);
  let dist = h ? h.t * L : L;
  // actors under crosshair
  let hit = null, best = dist;
  for (const b of G.actors) {
    if (b === me || (b.state !== 'alive' && b.state !== 'down' && b.state !== 'chibi') || sameTeam(me, b)) continue;
    if (b.state === 'chibi' && b.popT > 0) continue;
    const cy = b.state === 'chibi' ? 0.6 : b.state === 'down' ? 0.5 : (b.crouch ? 1.0 : 1.2);
    const t = segSphere(sx, sy, sz, d.x * L, d.y * L, d.z * L, b.x, b.y + cy, b.z, b.state === 'chibi' ? 0.6 : 0.85);
    if (t >= 0 && t * L < best) { best = t * L; hit = b; }
  }
  if (G.boss && !G.boss.dead) { const B = G.boss; const t = segSphere(sx, sy, sz, d.x * L, d.y * L, d.z * L, B.x, B.y + 6, B.z, 4.2); if (t >= 0 && t * L < best) { best = t * L; hit = B; } }
  for (const m of G.minions) if (m.hp > 0) { const t = segSphere(sx, sy, sz, d.x * L, d.y * L, d.z * L, m.x, m.y + 0.9, m.z, 0.9); if (t >= 0 && t * L < best) { best = t * L; hit = m; } }
  const range = wd ? (wd.fall ? wd.fall[1] * 1.1 : 100) : 0;
  CAM.hitActor = hit && best < Math.max(range, 30) ? hit : null;
  dist = best;
  me.aimPoint = { x: sx + d.x * dist, y: sy + d.y * dist, z: sz + d.z * dist };
  // aim assist: gentle pull toward an enemy near the crosshair (touch / controller friendly)
  CAM.assist = null;
  if (save.settings.aimAssist && wd && me.state === 'alive') {
    let bt = null, ba = 0.11;
    for (const b of G.actors) {
      if (b === me || b.state !== 'alive' || sameTeam(me, b)) continue;
      const dx = b.x - o.x, dy = b.y + 1.2 - o.y, dz = b.z - o.z, dl = Math.hypot(dx, dy, dz);
      if (dl > Math.max(range, 30) || dl < 1.5) continue;
      const a = Math.acos(clamp((dx * d.x + dy * d.y + dz * d.z) / dl, -1, 1));
      const lim = Math.max(0.04, 1.6 / dl);
      if (a < Math.min(ba, lim * 2.2) && losClear(o.x, o.y, o.z, b.x, b.y + 1.2, b.z)) { ba = a; bt = b; }
    }
    if (bt) {
      CAM.assist = bt;
      if (INPUT.lookActive || me.in.fireHeld || Math.hypot(me.in.mx, me.in.mz) > 0.2 || CAM.ads > 0.5) {
        const dx = bt.x - o.x, dz = bt.z - o.z, dy = bt.y + 1.15 - o.y;
        const ty = Math.atan2(-dx, -dz), tp = Math.atan2(dy, Math.hypot(dx, dz));
        const k = IS_TOUCH ? 0.09 : 0.035;
        CAM.yaw += wrapAng(ty - CAM.yaw) * k; CAM.pitch += (tp - CAM.pitch) * k * 0.7;
      }
    }
  }
}
/* first-person weapon view model */
const VM = { root: null, mesh: null, key: '', sway: 0 };
function updateViewModel(dt) {
  const me = G.me;
  const on = !!(me && G.running && G.view === 'fps' && !G.scoped && me.state === 'alive' && !me.sled && !G.over);
  if (!VM.root) { VM.root = new THREE.Group(); R.camera.add(VM.root); if (!R.camera.parent) R.scene.add(R.camera); }
  VM.root.visible = on; if (!on) return;
  const s = curSlot(me);
  const key = s ? (WEAPONS[s.k] ? s.k + ':' + s.r + ':' + me.wskin : 'i:' + s.k) : '';
  if (key !== VM.key) {
    if (VM.mesh) VM.root.remove(VM.mesh); VM.mesh = null; VM.key = key;
    if (s) { const geo = WEAPONS[s.k] ? weaponGeo(s.k, s.r, me.wskin) : itemGeo(s.k); VM.mesh = meshWithOutline(geo, R.matChar, R.matOutlineThin, false); VM.mesh.rotation.y = Math.PI; if (!WEAPONS[s.k]) VM.mesh.scale.setScalar(1.2); VM.root.add(VM.mesh); me.anim.swap = 1; }
  }
  const sp = Math.min(1, Math.hypot(me.vx, me.vz) / 7) * (me.onGround ? 1 : 0.3);
  const bx = Math.cos(me.anim.run * 0.5) * 0.018 * sp, by = Math.abs(Math.sin(me.anim.run * 0.5)) * 0.016 * sp;
  const a = CAM.ads;
  VM.root.position.set(lerp(0.24, 0.0, a) + bx, lerp(-0.25, -0.155, a) - by - me.anim.swap * 0.25 + (me.reloadT > 0 ? -0.08 : 0), lerp(-0.5, -0.36, a) + me.anim.recoil * 0.07);
  VM.root.rotation.set(me.anim.recoil * 0.12 + (me.reloadT > 0 ? -0.5 : 0) + (me.sprinting ? -0.35 : 0), (me.sprinting ? 0.5 : 0) * (1 - a), me.reloadT > 0 ? 0.4 : 0);
}
/* lobby / menu camera: slow orbit around the plaza tree */
function updateMenuCamera(dt) {
  const cam = R.camera;
  CAM.orbit += dt * 0.05;
  const r = 34, a = CAM.orbit;
  cam.position.set(Math.sin(a) * r, 9 + Math.sin(a * 0.7) * 2, Math.cos(a) * r + 6);
  cam.lookAt(0, 12, 0);
  if (cam.fov !== 60) { cam.fov = 60; cam.updateProjectionMatrix(); }
  setListener(cam.position.x, cam.position.y, cam.position.z, a);
}

function initInput() {
  addEventListener('keydown', onKeyDown);
  addEventListener('keyup', onKeyUp);
  const c = canvasEl();
  c.addEventListener('mousedown', onMouseDown);
  addEventListener('mouseup', onMouseUp);
  addEventListener('mousemove', onMouseMove);
  c.addEventListener('wheel', onWheel, { passive: true });
  c.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('pointerlockchange', onPointerLockChange);
  document.addEventListener('pointerlockerror', lockFailed);
  addEventListener('blur', () => { for (const k in INPUT.keys) INPUT.keys[k] = false; INPUT.mouseL = INPUT.mouseR = false; INPUT.cx = INPUT.cy = -1; });
  document.addEventListener('mouseout', e => { if (!e.relatedTarget) INPUT.cx = INPUT.cy = -1; });
  const opts = { passive: false };
  document.addEventListener('touchstart', onTouchStart, opts); document.addEventListener('touchmove', onTouchMove, opts);
  document.addEventListener('touchend', onTouchEnd, opts); document.addEventListener('touchcancel', onTouchEnd, opts);
  addEventListener('mousedown', editMouse); addEventListener('mousemove', editMouse); addEventListener('mouseup', editMouse);
  addEventListener('devicemotion', onDeviceMotion);
  if (IS_TOUCH) { buildTouchUI(); document.body.classList.add('touch'); }
  // prevent iOS gestures / zoom
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('dblclick', e => e.preventDefault());
}
