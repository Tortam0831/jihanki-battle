/* ===================================================================
   actors: state, inventory, model, animation, movement physics
   =================================================================== */
const G = {
  running: false, paused: false, mk: '', mode: null, t: 0, actors: [], byId: new Map(), me: null, view: null,
  proj: [], loot: [], chests: [], builds: [], objs: [], sleds: [], warm: [], pads: [], mounds: [],
  feed: [], storm: null, alive: 0, over: false, result: null, nextId: 1, nextLoot: 1, seed: 1, rng: null,
  wanted: null, events: [], sleigh: null, supply: [], score: [0, 0], caps: [], boss: null, minions: [],
  timeLimit: 0, countdown: 0, phaseMsg: '',
};
const A_R = 0.42, A_H = 1.8, A_HC = 1.25, STEP = 0.62, GRAV = 22;

function newInput() {
  return { mx: 0, mz: 0, jump: false, jumpHeld: false, crouch: false, sprint: false, fire: false, fireHeld: false, aim: false, yaw: 0, pitch: 0, reload: false, interact: false, interactHeld: false, scoop: false, giant: false, giantRel: false, skill: false, ult: false, build: null, slot: -1, slotDelta: 0, heal: false, emote: -1, board: false, sledExit: false };
}
function newInventory() { return { slots: [null, null, null, null, null, null], cur: 0, ammo: { snow: 0, ice: 0, bomb: 0, mat: 0 } }; }

function createActor(o) {
  const cls = CLASSES[o.cls] || CLASSES.elf;
  const a = {
    id: o.id != null ? o.id : G.nextId++, name: o.name || 'BOT', team: o.team || 0, cls: o.cls, outfit: o.outfit || o.cls + '0', wskin: o.wskin || 'ws0', trail: o.trail || 'tr0', title: o.title || 'ti0',
    isBot: !!o.bot, isLocal: !!o.local, remote: !!o.remote, pid: o.pid || null, diff: o.diff || 'normal', level: o.level || 1,
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, onGround: false, gtype: GT.SNOW, gcol: null, wasGround: true,
    hp: cls.hp, maxHp: cls.hp, sh: 0, temp: 100, freeze: 0, frozenT: 0, state: 'alive', downT: 0, reviveP: 0, chibiCd: 0, popT: 0,
    crouch: false, slideT: 0, sliding: false, sprinting: false, aiming: false, jumps: 0, board: false, sled: null,
    inv: newInventory(), ammoMod: 'normal', modN: 0,
    fireCd: 0, reloadT: 0, switchT: 0, heat: 0, overheat: 0, spin: 0, bloom: 0, semiLock: false,
    useT: 0, useKey: null, useDur: 0, scoopT: 0, giantT: 0,
    skillCd: 4, ult: 0, buffs: {}, traps: 0,
    kills: 0, dmgDealt: 0, heads: 0, place: 0, streak: 0, wanted: false, chests: 0, builds: 0, scoops: 0, skillsUsed: 0, travel: 0, revives: 0,
    lastHitBy: null, lastHitT: -9, emoteT: 0, emoteId: null, blindT: 0, stepT: 0, revealT: 0, deathT: 0, respawnT: 0,
    model: null, anim: { run: 0, land: 0, recoil: 0, swap: 0, sit: 0 },
    ai: null, in: newInput(), net: { seq: 0 },
  };
  if (o.bot) a.ai = newBrain(a);
  G.actors.push(a); G.byId.set(a.id, a);
  buildActorModel(a);
  return a;
}
function removeActor(a) {
  if (a.model) { R.scene.remove(a.model.root); }
  G.actors.splice(G.actors.indexOf(a), 1); G.byId.delete(a.id);
}

/* ---------------- inventory helpers ---------------- */
function curSlot(a) { return a.inv.slots[a.inv.cur]; }
function curWeapon(a) { const s = curSlot(a); return s && WEAPONS[s.k] ? s : null; }
function curWeaponDef(a) { const s = curWeapon(a); return s ? WEAPONS[s.k] : null; }
function makeWeapon(k, r) { const d = WEAPONS[k]; return { k, r, mag: d.mag }; }
function invFree(a) { return a.inv.slots.findIndex(s => !s); }
function invFindItem(a, k) { return a.inv.slots.findIndex(s => s && s.k === k && !WEAPONS[s.k]); }
function weaponDmg(s, base) { return base * RARITY[s.r].dmg; }
function ammoOf(a, s) { const d = WEAPONS[s.k]; return d.ammo ? a.inv.ammo[d.ammo] : Infinity; }
/* add item stack; returns leftover count */
function invAddItem(a, k, n) {
  const def = ITEMS[k];
  let i = invFindItem(a, k);
  if (i >= 0) { const can = def.stack - a.inv.slots[i].n; const put = Math.min(can, n); a.inv.slots[i].n += put; n -= put; if (n <= 0) return 0; }
  const f = invFree(a); if (f < 0) return n;
  a.inv.slots[f] = { k, n: Math.min(n, def.stack) }; return n - Math.min(n, def.stack);
}
function hasBoard(a) { return invFindItem(a, 'board') >= 0; }
function hasHealItem(a) { return a.inv.slots.some(s => s && ITEMS[s.k] && (ITEMS[s.k].kind === 'heal' || ITEMS[s.k].kind === 'shield' || ITEMS[s.k].kind === 'temp')); }

/* ---------------- model ---------------- */
function buildActorModel(a) {
  const geos = charGeos(a.cls, a.outfit);
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const torso = meshWithOutline(geos.torso); body.add(torso);
  const legL = meshWithOutline(geos.leg); legL.position.set(-0.17, 0.82, 0); body.add(legL);
  const legR = meshWithOutline(geos.leg); legR.position.set(0.17, 0.82, 0); body.add(legR);
  const head = meshWithOutline(geos.head); head.position.set(0, 1.74, 0); body.add(head);
  const aim = new THREE.Group(); aim.position.set(0, 1.36, 0); body.add(aim);
  const arms = meshWithOutline(geos.arms); aim.add(arms);
  const gun = new THREE.Group(); gun.position.set(0.1, -0.13, 0.42); aim.add(gun);
  const glider = meshWithOutline(gliderGeo(), R.matToon, R.matOutlineThin, false); glider.visible = false; root.add(glider);
  const iceman = meshWithOutline(iceManGeo(), R.matToon, R.matOutline); iceman.visible = false; iceman.scale.setScalar(1.15); root.add(iceman);
  const boardM = meshWithOutline(itemGeo('board'), R.matToon, R.matOutlineThin); boardM.visible = false; boardM.scale.setScalar(1.35); root.add(boardM);
  const chibi = meshWithOutline(chibiGeo(a.outfit), R.matChar, R.matOutline); chibi.visible = false; root.add(chibi);
  R.scene.add(root);
  a.model = { root, body, torso, legL, legR, head, aim, arms, gun, gunMesh: null, gunKey: '', glider, iceman, boardM, chibi, outlined: true, revealed: false };
}
const _matReveal = makeOutlineMat(0.09, 0xff2e4f);
const _matTeam = makeOutlineMat(0.06, 0x1d4fb8);
function setRevealed(a, on) {
  const m = a.model; if (!m || m.revealed === on) return; m.revealed = on;
  m.root.traverse(o => { if (o.userData.outline) { o.material = on ? _matReveal : (o.userData.thin ? R.matOutlineThin : R.matOutline); o.renderOrder = on ? 20 : 0; o.material.depthTest = !on; } });
  _matReveal.depthTest = false;
}
function setHeldModel(a) {
  const m = a.model, s = curSlot(a);
  let key = '';
  if (s) key = WEAPONS[s.k] ? s.k + ':' + s.r + ':' + a.wskin : 'i:' + s.k;
  if (a.giantT > 0) key = 'giant';
  if (key === m.gunKey) return;
  m.gunKey = key;
  if (m.gunMesh) { m.gun.remove(m.gunMesh); m.gunMesh = null; }
  if (!s && a.giantT <= 0) return;
  let geo;
  if (key === 'giant') geo = null;
  else if (WEAPONS[s.k]) geo = weaponGeo(s.k, s.r, a.wskin);
  else geo = itemGeo(s.k);
  if (!geo) return;
  const mesh = meshWithOutline(geo, R.matChar, R.matOutlineThin);
  mesh.userData.o.userData.thin = true;
  if (!WEAPONS[s.k]) mesh.scale.setScalar(1.3);
  m.gun.add(mesh); m.gunMesh = mesh;
}

/* ---------------- animation ---------------- */
function animateActor(a, dt, camDist) {
  const m = a.model; if (!m) return;
  const st = a.state;
  const visible = st !== 'sky' && st !== 'out' && !(a.isLocal && (G.view === 'fps' || G.scoped) && st === 'alive' && !a.sled && !G.over);
  m.root.visible = visible;
  if (!visible) return;
  m.root.position.set(a.x, a.y, a.z);
  m.root.rotation.set(0, a.yaw + Math.PI, 0);
  const isChibi = st === 'chibi';
  m.chibi.visible = isChibi && a.popT <= 0;
  m.body.visible = !isChibi;
  m.iceman.visible = a.frozenT > 0 && !isChibi;
  m.glider.visible = st === 'glide';
  m.boardM.visible = a.board && st === 'alive';
  // far LOD: drop outlines
  const far = camDist > 70;
  if (m.outlined === far) { m.outlined = !far; m.root.traverse(o => { if (o.userData.outline && !m.revealed) o.visible = !far; }); }
  if (isChibi) { const b = Math.abs(Math.sin(G.t * 9)) * (Math.hypot(a.vx, a.vz) > 1 ? 0.2 : 0.04); m.chibi.position.y = b; m.chibi.rotation.z = Math.sin(G.t * 9) * 0.12; return; }
  const sp = Math.hypot(a.vx, a.vz);
  const an = a.anim;
  an.run += dt * clamp(sp, 0, 12) * 1.55;
  an.recoil = damp(an.recoil, 0, 18, dt);
  an.land = damp(an.land, 0, 10, dt);
  let legA = 0, bodyY = 0, bodyX = 0, bodyZ = 0, crouchK = 0, legBend = 0;
  const moving = sp > 0.6 && a.onGround;
  if (st === 'fall') { bodyX = 1.25; legA = 0.3; }
  else if (st === 'glide') { legA = Math.sin(G.t * 3) * 0.3; bodyX = 0.1; }
  else if (st === 'down') { bodyX = 1.45; bodyY = -0.62; legA = Math.sin(an.run) * 0.3; }
  else if (a.sled) { bodyY = -0.35; legBend = 1.3; }
  else if (a.board) { bodyY = -0.18 + (a.crouch ? -0.2 : 0); legBend = 0.4; bodyZ = 0; }
  else if (a.sliding) { bodyX = -0.5; bodyY = -0.5; legBend = 1.2; }
  else {
    if (moving) { legA = Math.sin(an.run) * clamp(sp / 8, 0.25, 0.9); bodyY = Math.abs(Math.cos(an.run)) * 0.06; bodyX = a.sprinting ? 0.18 : 0.06; }
    if (!a.onGround) { legA = 0.5; legBend = 0.3; }
    if (a.crouch) { crouchK = 1; }
  }
  if (a.emoteT > 0 && st === 'alive') { const e = emoteAnim(a, dt); bodyY += e.y; bodyX += e.x; bodyZ += e.z; legA = e.leg != null ? e.leg : legA; m.body.rotation.y = e.ry || 0; m.aim.rotation.z = e.arm || 0; }
  else { m.body.rotation.y = a.board ? -Math.PI / 2 + 0.25 : 0; m.aim.rotation.z = 0; }
  bodyY += -crouchK * 0.45 - an.land * 0.15;
  m.body.position.y = damp(m.body.position.y, bodyY, 16, dt);
  m.body.rotation.x = damp(m.body.rotation.x, bodyX, 12, dt);
  m.body.rotation.z = bodyZ;
  m.legL.rotation.x = legA - legBend - crouchK * 0.9; m.legR.rotation.x = -legA - legBend * 0.8 - crouchK * 0.9;
  m.legL.position.y = 0.82 + crouchK * 0.1; m.legR.position.y = 0.82 + crouchK * 0.1;
  // aim pitch + reload/swap/recoil poses
  let ap = -a.pitch;
  if (st === 'down' || st === 'fall') ap = 0.6;
  if (a.reloadT > 0) ap += 0.55 + Math.sin(G.t * 14) * 0.08;
  if (a.useT > 0) ap = -0.9;
  if (a.sprinting && a.reloadT <= 0 && !a.board) ap = 0.55;
  ap += an.swap * 0.9;
  an.swap = damp(an.swap, 0, 10, dt);
  m.aim.rotation.x = damp(m.aim.rotation.x, ap, 20, dt);
  m.gun.position.z = 0.42 - an.recoil * 0.12;
  m.head.rotation.x = clamp(-a.pitch * 0.35, -0.3, 0.4);
  if (st === 'glide') m.glider.rotation.z = Math.sin(G.t * 2) * 0.08;
  setHeldModel(a);
}
function emoteAnim(a, dt) {
  const t = G.t * 6, id = a.emoteId;
  switch (id) {
    case 'em0': return { y: 0, x: 0, z: 0, arm: Math.sin(t * 1.5) * 0.6 };
    case 'em1': return { y: Math.abs(Math.sin(t)) * 0.25, x: -0.15, z: 0, arm: -0.4 };
    case 'em2': return { y: 0.05, x: 0, z: 0, ry: G.t * 12 % TAU };
    case 'em3': return { y: Math.abs(Math.sin(t)) * 0.2, x: 0, z: Math.sin(t) * 0.3, leg: Math.sin(t) * 0.6 };
    case 'em4': return { y: Math.abs(Math.sin(t * 0.8)) * 0.6, x: 0, z: 0, leg: Math.sin(t * 0.8) * 0.5, arm: Math.sin(t * 0.8) * 1.2 };
    case 'em5': return { y: 0, x: Math.min(0.9, (3 - a.emoteT) * 2) * (a.emoteT > 0.6 ? 1 : a.emoteT), z: 0 };
    case 'em6': return { y: 0, x: 0, z: 0, arm: Math.sin(t * 2) * 0.3 };
    case 'em7': return { y: Math.abs(Math.sin(t)) * 0.3, x: 0, z: Math.sin(t * 0.5) * 0.2, ry: Math.sin(t * 0.5) * 0.8, leg: Math.sin(t) * 0.7 };
    case 'em8': return { y: -0.7, x: -0.2, z: 0, leg: -1.4 };
  }
  return { y: 0, x: 0, z: 0 };
}

/* ---------------- movement ---------------- */
const _tn = new THREE.Vector3();
function actorHeight(a) { return a.state === 'chibi' ? 1.0 : a.state === 'down' ? 0.8 : (a.crouch || a.sliding || a.sled) ? A_HC : A_H; }
function actorRadius(a) { return a.state === 'chibi' ? 0.36 : A_R; }

function moveActor(a, inp, dt) {
  if (a.state === 'sky' || a.state === 'out') return;
  if (a.state === 'fall' || a.state === 'glide') return dropStep(a, inp, dt);
  if (a.sled) return sledStep(a, inp, dt);
  const cls = CLASSES[a.cls];
  const frozen = a.frozenT > 0, down = a.state === 'down', chibi = a.state === 'chibi';
  const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw), rx = Math.cos(a.yaw), rz = -Math.sin(a.yaw);
  let mx = frozen || a.emoteT > 0 ? 0 : inp.mx, mz = frozen || a.emoteT > 0 ? 0 : inp.mz;
  const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
  if (ml > 0.1 && a.emoteT > 0) a.emoteT = 0;
  const wx = fx * mz + rx * mx, wz = fz * mz + rz * mx;
  const wpn = curWeaponDef(a);
  // crouch / slide
  const wantCrouch = inp.crouch && !down && !chibi && !frozen;
  const hsp = Math.hypot(a.vx, a.vz);
  if (wantCrouch && !a.crouch && a.onGround && hsp > 6.2 && !a.board) { a.sliding = true; const k = Math.max(hsp, 10.5) / hsp; a.vx *= k; a.vz *= k; sfxAt('slide', a, 0.8); }
  if (a.board) a.crouch = wantCrouch;
  else if (wantCrouch) a.crouch = true;
  else if (a.crouch) { if (ceilingAt(a.x, a.z, a.y + 0.2, a.y + A_H + 0.05) > a.y + A_H) a.crouch = false; }
  if (a.sliding && (!wantCrouch || hsp < 3.2 || !a.onGround && a.vy < -14)) a.sliding = false;
  // speed
  let sp = 5.4 * cls.speed;
  a.sprinting = false;
  if (chibi) sp = 7.6;
  else if (down) sp = 1.5;
  else {
    const autoSpr = a.isLocal ? save.settings.autoSprint : false;
    a.sprinting = (inp.sprint || autoSpr) && mz > 0.45 && !a.aiming && !a.crouch && a.useT <= 0 && a.giantT <= 0 && !(inp.fireHeld && wpn);
    if (a.sprinting) sp = 8.2 * cls.speed;
    if (a.crouch && !a.sliding) sp = 3.0;
    if (a.aiming) sp *= 0.62;
    if (wpn) sp *= wpn.move;
    if (a.useT > 0) sp *= 0.55;
    if (a.giantT > 0) sp *= 0.72;
    if (a.buffs.slow > 0) sp *= 1 - (a.buffs.slowAmt || 0.4);
    if (a.buffs.speed > 0) sp *= 1.28;
    if (a.buffs.stampede > 0) { sp = 13.5; a.sprinting = true; }
    sp *= 1 - clamp((a.freeze - 45) / 55, 0, 1) * 0.32;
  }
  const onIce = a.onGround && a.gtype === GT.ICE && a.cls !== 'witch' && !(a.buffs.iceImmune > 0);
  const iceFloor = a.buffs.iced > 0 && a.cls !== 'witch';
  // terrain slope (only meaningful when standing on terrain)
  let snx = 0, snz = 0;
  if (a.onGround && !a.gcol) { terrainNormal(a.x, a.z, _tn); snx = _tn.x; snz = _tn.z; }
  if (a.board && a.onGround) {
    // snowboard: carve toward look direction, accelerate downhill
    const v = Math.hypot(a.vx, a.vz);
    const want = Math.atan2(-fx, -fz);
    let head = v > 0.5 ? Math.atan2(-a.vx, -a.vz) : want;
    head = dampAng(head, want + (mx * 0.6), 3.2, dt);
    let nv = v + (snx * fx + snz * fz) * GRAV * 1.3 * dt - v * (a.crouch ? 0.08 : 0.22) * dt;
    nv += Math.max(0, (snx * -Math.sin(head) + snz * -Math.cos(head))) * GRAV * 0.9 * dt;
    if (mz > 0 && nv < 10) nv += 7 * dt;
    if (mz < 0) nv -= 12 * dt;
    nv = clamp(nv, 0, 32);
    a.vx = -Math.sin(head) * nv; a.vz = -Math.cos(head) * nv;
    if (nv > 9 && Math.random() < dt * 25) emit('drift', a.x, a.y, a.z, 2, { vx: a.vx, vz: a.vz });
  } else if (a.sliding && a.onGround) {
    const fr = onIce ? 0.25 : 1.35;
    const d = Math.max(0, 1 - fr * dt); a.vx *= d; a.vz *= d;
    a.vx += snx * GRAV * 1.15 * dt; a.vz += snz * GRAV * 1.15 * dt;
    a.vx += wx * 2.5 * dt; a.vz += wz * 2.5 * dt;
    if (Math.random() < dt * 20) emit('drift', a.x, a.y, a.z, 1, { vx: a.vx, vz: a.vz });
  } else if (a.onGround) {
    const acc = onIce || iceFloor ? 2.4 : a.gtype === GT.PATH ? 16 : 13;
    const tx = wx * sp, tz = wz * sp, k = 1 - Math.exp(-acc * dt);
    a.vx += (tx - a.vx) * k; a.vz += (tz - a.vz) * k;
    if ((onIce || iceFloor) && hsp > 4 && Math.random() < dt * 12) emit('drift', a.x, a.y, a.z, 1, { vx: a.vx, vz: a.vz });
  } else {
    // air control
    const tx = wx * Math.max(sp, hsp), tz = wz * Math.max(sp, hsp), k = 1 - Math.exp(-2.2 * dt);
    if (ml > 0.1) { a.vx += (tx - a.vx) * k; a.vz += (tz - a.vz) * k; }
  }
  // jump
  if (inp.jump && !frozen && !down) {
    inp.jump = false;
    if (a.onGround) { a.vy = chibi ? 8.5 : 8.2; a.onGround = false; a.jumps = 1; if (a.sliding) { a.vx *= 1.06; a.vz *= 1.06; } sfxAt('jump', a, 0.6); a.emoteT = 0; }
    else if ((a.cls === 'reindeer' && a.jumps < 2 && !chibi) || (chibi && a.jumps < 2)) { a.vy = 7.6; a.jumps = 2; emit('puff', a.x, a.y, a.z, 8, { size: 0.2 }); sfxAt('jump', a, 0.8); }
  }
  if (frozen && inp.jump) { a.frozenT = Math.max(0, a.frozenT - 0.22); inp.jump = false; emit('puff', a.x, a.y + 1.2, a.z, 3); }
  integrate(a, dt);
}
function integrate(a, dt) {
  const h = actorHeight(a), r = actorRadius(a);
  const px = a.x, pz = a.z;
  a.vy -= GRAV * dt;
  if (a.vy < -60) a.vy = -60;
  let nx = a.x + a.vx * dt, nz = a.z + a.vz * dt;
  const res = collideCircle(nx, nz, r, a.y, h, a.onGround ? STEP : 0.12);
  if (res.hit) {
    // remove velocity into the wall
    const dx = res.x - nx, dz = res.z - nz, dl = Math.hypot(dx, dz);
    if (dl > 1e-5) { const ux = dx / dl, uz = dz / dl, vn = a.vx * ux + a.vz * uz; if (vn < 0) { a.vx -= vn * ux; a.vz -= vn * uz; if (a.sled) { a.sled.hitT = 0.2; } } }
    nx = res.x; nz = res.z;
  }
  a.x = nx; a.z = nz;
  let ny = a.y + a.vy * dt;
  if (a.vy <= 0) {
    const top = a.y + (a.onGround ? STEP : 0.1);
    const g = groundAt(a.x, a.z, Math.max(top, ny));
    const gc = groundAt.col;
    if (ny <= g) {
      if (!a.onGround && a.vy < -9) { a.anim.land = clamp(-a.vy / 20, 0.3, 1); sfxAt('land', a, 0.6); if (a.vy < -16) emit('puff', a.x, g, a.z, 10, { size: 0.22 }); }
      ny = g; a.vy = 0; a.onGround = true; a.jumps = 0; a.gcol = gc;
    } else if (a.onGround && ny - g < 0.55 && !a.board) { ny = g; a.vy = 0; a.gcol = gc; }
    else if (a.board && a.onGround && ny - g < 0.25) { ny = g; a.vy = 0; a.gcol = gc; }
    else { a.onGround = false; }
  } else {
    const c = ceilingAt(a.x, a.z, a.y + h - 0.01, ny + h);
    if (ny + h > c) { ny = c - h; a.vy = 0; }
    a.onGround = false;
  }
  a.y = ny;
  a.gtype = a.gcol ? (a.gcol.mat === 'ice' ? GT.ICE : GT.STONE) : groundTypeAt(a.x, a.z);
  if (a.y < -20) { a.y = H(a.x, a.z) + 2; a.vy = 0; }
  // jump pads
  for (const p of G.pads) {
    if (p.dead) continue;
    if (sq(a.x - p.x) + sq(a.z - p.z) < 2.6 && Math.abs(a.y - p.y) < 0.8 && a.vy <= 0.1) {
      a.vy = p.power || 17; a.onGround = false; a.jumps = 1; a.sliding = false;
      const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw); a.vx += fx * 6; a.vz += fz * 6;
      emit('ring', p.x, p.y + 0.4, p.z, 16, { col: 0x7fe0ff, speed: 6 }); sfxAt('boing', a, 1);
    }
  }
  const moved = Math.hypot(a.x - px, a.z - pz); a.travel += moved;
  // footsteps
  if (a.onGround && moved > 0.01 && !a.sled && !a.board) {
    a.stepT -= moved;
    if (a.stepT <= 0) {
      a.stepT = a.sprinting ? 2.1 : 1.7;
      if (a.state === 'alive' && !(a.cls === 'elf' && !a.isLocal)) sfxAt(a.gtype === GT.ICE ? 'step_ice' : 'step', a, a.isLocal ? 0.35 : (a.crouch ? 0.25 : 0.7), rand(0.85, 1.15));
    }
  }
}
/* sky drop */
function dropStep(a, inp, dt) {
  const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw), rx = Math.cos(a.yaw), rz = -Math.sin(a.yaw);
  let mx = inp.mx, mz = inp.mz; const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
  const wx = fx * mz + rx * mx, wz = fz * mz + rz * mx;
  const gh = a.y - H(a.x, a.z);
  if (a.state === 'fall') {
    const dive = a.pitch < -0.5 && mz > 0;
    const tvy = dive ? -58 : -34, hs = dive ? 26 : 19;
    a.vy = damp(a.vy, tvy, 1.6, dt);
    a.vx = damp(a.vx, wx * hs, 1.8, dt); a.vz = damp(a.vz, wz * hs, 1.8, dt);
    if (gh < 55 || (inp.jump && gh < 160)) { a.state = 'glide'; inp.jump = false; sfxAt('whoosh', a, 1); }
  } else {
    a.vy = damp(a.vy, inp.crouch ? -14 : -7.5, 2.5, dt);
    a.vx = damp(a.vx, wx * 15, 1.5, dt); a.vz = damp(a.vz, wz * 15, 1.5, dt);
  }
  const tr = cosById('trail', a.trail) || TRAILS[0];
  if (Math.random() < dt * 30) emit('trail', a.x, a.y + 0.8, a.z, 1, { cols: tr.col.map(c => new THREE.Color(c).getHex()) });
  a.x += a.vx * dt; a.z += a.vz * dt; a.y += a.vy * dt;
  a.x = clamp(a.x, -290, 290); a.z = clamp(a.z, -290, 290);
  const g = groundAt(a.x, a.z, a.y + 0.5);
  if (a.y <= g) { a.y = g; a.vy = 0; a.state = 'alive'; a.onGround = true; a.anim.land = 1; emit('puff', a.x, a.y, a.z, 14, { size: 0.25 }); sfxAt('land', a, 1); if (a.isLocal) onLocalLanded(); }
}
/* jet sled vehicle */
function sledStep(a, inp, dt) {
  const s = a.sled;
  let v = s.v;
  const turn = -inp.mx * (1.9 + Math.min(v, 20) * 0.04) * (v >= 0 ? 1 : -1);
  s.h += turn * dt * clamp(Math.abs(v) / 6, 0.3, 1);
  const boost = inp.sprint ? 1.3 : 1;
  if (inp.mz > 0) v += 15 * boost * dt; else if (inp.mz < 0) v -= (v > 0 ? 22 : 8) * dt;
  v -= v * 0.25 * dt;
  terrainNormal(s.x, s.z, _tn);
  const fx = -Math.sin(s.h), fz = -Math.cos(s.h);
  v += (_tn.x * fx + _tn.z * fz) * GRAV * 0.6 * dt;
  v = clamp(v, -8, 26 * boost);
  s.v = v;
  a.vx = fx * v; a.vz = fz * v;
  a.yaw = a.isLocal ? a.yaw : s.h;
  const ox = a.x, oz = a.z;
  integrate(a, dt);
  if (s.hitT > 0) { s.hitT -= dt; if (Math.abs(v) > 12) { sledDamage(s, Math.abs(v) * 2, a); addShake(0.3); } s.v *= 0.4; }
  s.x = a.x; s.y = a.y; s.z = a.z;
  if (inp.jump && a.onGround) { a.vy = 7; a.onGround = false; inp.jump = false; }
  // run over enemies
  if (Math.abs(v) > 11) for (const b of G.actors) {
    if (b === a || b.state !== 'alive' || sameTeam(a, b)) continue;
    if (sq(b.x - a.x) + sq(b.z - a.z) < 3.2 && Math.abs(b.y - a.y) < 1.6 && !(b.buffs.rammed > 0)) {
      b.buffs.rammed = 0.8;
      if (isAuthFor(a)) dealDamage(b, 35, a, { weapon: 'sled', kx: fx * 14, kz: fz * 14, ky: 6 });
    }
  }
  if (Math.random() < dt * 18 && Math.abs(v) > 4) emit('drift', a.x, a.y, a.z, 2, { vx: a.vx, vz: a.vz });
  if (Math.random() < dt * 8) sfxAt('sled', a, 0.6, 0.7 + Math.abs(v) / 30);
  void ox; void oz;
}

/* ---------------- teams / auth helpers ---------------- */
function sameTeam(a, b) { return a === b || (a.team === b.team && a.team !== 0 && G.mode && G.mode.team > 1) || (G.mode && G.mode.pve && !a.yeti && !b.yeti); }
function isAuthFor(a) {
  if (!NET.role) return true;
  if (NET.role === 'host') return !a.remote;
  return a.isLocal;
}
function hostSide() { return !NET.role || NET.role === 'host'; }
function sfxAt(name, a, vol = 1, p = 1) { sfx(name, a.isLocal ? null : a, vol, p); }
