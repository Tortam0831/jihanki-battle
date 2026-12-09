/* ---------- 入力：キーボード・マウス・タッチ・ゲームパッド ---------- */
const IN = { sx: 0, sy: 0, jump: false, atk: false, str: false, jumpP: 0, atkP: 0, strP: 0, atkR: 0, strR: 0, jumpR: 0, emote: -1, pauseP: 0, device: IS_TOUCH ? 'touch' : 'kb', anyP: 0 };
const KEY = {};
const KB_ATK = ['KeyJ', 'KeyZ'], KB_STR = ['KeyK', 'KeyX', 'ShiftLeft', 'ShiftRight'], KB_JUMP = ['Space', 'KeyL', 'KeyC'];
function setBtn(name, down) {
  if (IN[name] === down) return;
  IN[name] = down;
  if (down) { IN[name + 'P']++; IN.anyP++; } else IN[name + 'R']++;
}
function kbBtnSync() {
  setBtn('atk', KB_ATK.some(k => KEY[k]) || mouseBtn[0] || touchBtn.atk || padBtn.atk);
  setBtn('str', KB_STR.some(k => KEY[k]) || mouseBtn[2] || touchBtn.str || padBtn.str);
  setBtn('jump', KB_JUMP.some(k => KEY[k]) || touchBtn.jump || padBtn.jump);
}
const mouseBtn = {}, touchBtn = {}, padBtn = {};
window.addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT') return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  KEY[e.code] = true; useDevice('kb');
  if (e.code === 'Escape' || e.code === 'KeyP') IN.pauseP++;
  if (e.code >= 'Digit1' && e.code <= 'Digit4') IN.emote = +e.code.slice(5) - 1;
  if (e.code === 'Enter') IN.anyP++;
  kbBtnSync();
});
window.addEventListener('keyup', e => { KEY[e.code] = false; kbBtnSync(); });
window.addEventListener('blur', () => { for (const k in KEY) KEY[k] = false; for (const k in mouseBtn) mouseBtn[k] = false; for (const k in touchBtn) touchBtn[k] = false; kbBtnSync(); stick.id = null; stick.x = stick.y = 0; });
const cv = $('cv');
cv.addEventListener('mousedown', e => { if (!inputGame()) return; mouseBtn[e.button] = true; useDevice('kb'); kbBtnSync(); });
window.addEventListener('mouseup', e => { mouseBtn[e.button] = false; kbBtnSync(); });
cv.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
let inputGame = () => false;

function useDevice(d) {
  if (IN.device === d) return;
  IN.device = d;
  document.body.classList.toggle('no-touch', d !== 'touch');
  updateTouchVisible();
}
function updateTouchVisible() {
  const want = inputGame() && (save.opt.touch === 'on' || (save.opt.touch === 'auto' && IN.device === 'touch'));
  $('touch').classList.toggle('hidden', !want);
  document.body.classList.toggle('no-touch', !want);
}

/* タッチ：左半分どこでもスティック、右に3つのボタン */
const stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
const STICK_R = 62;
const tbMap = { tbAtk: 'atk', tbStr: 'str', tbJump: 'jump' };
const tPointers = {};
function placeStickBase(x, y) { const b = $('stickBase'); b.style.left = x + 'px'; b.style.top = y + 'px'; b.style.bottom = 'auto'; b.style.transform = 'none'; }
function resetStickBase() { const b = $('stickBase'); b.style.left = ''; b.style.top = ''; b.style.bottom = ''; b.style.transform = ''; $('stickKnob').style.transform = ''; b.classList.remove('act'); }
document.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') return;
  useDevice('touch');
  if (!inputGame()) return;
  const tb = e.target.closest && e.target.closest('.tb');
  if (tb) {
    e.preventDefault();
    if (tb.id === 'tbEmote') { IN.emote = (IN.emoteCycle = ((IN.emoteCycle || 0) + 1) % 4); tb.classList.add('on'); setTimeout(() => tb.classList.remove('on'), 120); return; }
    const name = tbMap[tb.id]; if (!name) return;
    tPointers[e.pointerId] = name; touchBtn[name] = true; tb.classList.add('on'); kbBtnSync();
    if (navigator.vibrate) try { navigator.vibrate(8); } catch (er) { }
    return;
  }
  if (e.target.closest && e.target.closest('button,.screen')) return;
  if (stick.id === null && e.clientX < innerWidth * 0.55) {
    stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY; stick.x = stick.y = 0;
    placeStickBase(e.clientX, e.clientY); $('stickBase').classList.add('act');
  }
}, { passive: false });
document.addEventListener('pointermove', e => {
  if (e.pointerId !== stick.id) return;
  let dx = e.clientX - stick.ox, dy = e.clientY - stick.oy;
  const d = Math.hypot(dx, dy);
  if (d > STICK_R) { // 指がはなれすぎたら台もついてくる
    const over = d - STICK_R; stick.ox += dx / d * over; stick.oy += dy / d * over; dx = e.clientX - stick.ox; dy = e.clientY - stick.oy;
    placeStickBase(stick.ox, stick.oy);
  }
  stick.x = dx / STICK_R; stick.y = dy / STICK_R;
  $('stickKnob').style.transform = `translate(${dx}px,${dy}px)`;
}, { passive: true });
function endPointer(e) {
  if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; resetStickBase(); }
  const name = tPointers[e.pointerId];
  if (name) { delete tPointers[e.pointerId]; if (!Object.values(tPointers).includes(name)) { touchBtn[name] = false; const el = $(Object.keys(tbMap).find(k => tbMap[k] === name)); el && el.classList.remove('on'); } kbBtnSync(); }
}
document.addEventListener('pointerup', endPointer);
document.addEventListener('pointercancel', endPointer);

/* ゲームパッド */
let padPrev = {};
function pollPad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const p = pads && Array.from(pads).find(x => x && x.connected);
  if (!p) return null;
  const b = i => !!(p.buttons[i] && p.buttons[i].pressed);
  const cur = { jump: b(0) || b(3), atk: b(2) || b(5) || b(7), str: b(1) || b(4) || b(6), pause: b(9) };
  if (cur.jump || cur.atk || cur.str || Math.abs(p.axes[0]) > 0.3 || Math.abs(p.axes[1]) > 0.3) useDevice('pad');
  padBtn.jump = cur.jump; padBtn.atk = cur.atk; padBtn.str = cur.str;
  if (cur.pause && !padPrev.pause) IN.pauseP++;
  if (b(12)) IN.emote = 0; if (b(15)) IN.emote = 1; if (b(13)) IN.emote = 2; if (b(14)) IN.emote = 3;
  padPrev = cur; kbBtnSync();
  return { x: p.axes[0] || 0, y: p.axes[1] || 0 };
}
// 1フレームぶんの入力をまとめて取り出す
function readInput() {
  const pad = pollPad();
  let x = 0, y = 0;
  if (KEY.KeyA || KEY.ArrowLeft) x -= 1; if (KEY.KeyD || KEY.ArrowRight) x += 1;
  if (KEY.KeyW || KEY.ArrowUp) y -= 1; if (KEY.KeyS || KEY.ArrowDown) y += 1;
  if (stick.id !== null) { x = stick.x; y = stick.y; }
  if (pad && Math.hypot(pad.x, pad.y) > 0.2) { x = pad.x; y = pad.y; }
  let m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; m = 1; }
  if (m < 0.12) { x = 0; y = 0; }
  const o = { sx: x, sy: y, atkD: IN.atk, strD: IN.str, jumpD: IN.jump, atkP: IN.atkP > 0, strP: IN.strP > 0, jumpP: IN.jumpP > 0, atkR: IN.atkR > 0, strR: IN.strR > 0, emote: IN.emote };
  IN.atkP = IN.strP = IN.jumpP = IN.atkR = IN.strR = IN.jumpR = 0; IN.emote = -1;
  return o;
}
function clearPressed() { IN.atkP = IN.strP = IN.jumpP = IN.atkR = IN.strR = IN.jumpR = 0; IN.emote = -1; IN.pauseP = 0; IN.anyP = 0; }
