/* ===================================================================
   combat: firing, projectiles, damage, death, items, builds, skills
   =================================================================== */
const _aimV = new THREE.Vector3();

/* muzzle position */
function muzzleOf(a) {
  const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw), rx = Math.cos(a.yaw), rz = -Math.sin(a.yaw);
  const ey = a.y + (a.crouch || a.sliding ? 1.0 : 1.38) + (a.state === 'chibi' ? -0.5 : 0);
  if (a.isLocal && G.view === 'fps') return { x: R.camera.position.x + fx * 0.4 + rx * 0.12, y: R.camera.position.y - 0.12, z: R.camera.position.z + fz * 0.4 + rz * 0.12 };
  return { x: a.x + fx * 0.75 + rx * 0.14, y: ey + Math.sin(a.pitch) * 0.6, z: a.z + fz * 0.75 + rz * 0.14 };
}
function aimDir(a, from) {
  let tx, ty, tz;
  if (a.aimPoint) { tx = a.aimPoint.x; ty = a.aimPoint.y; tz = a.aimPoint.z; }
  else { const cp = Math.cos(a.pitch); tx = from.x - Math.sin(a.yaw) * cp * 100; ty = from.y + Math.sin(a.pitch) * 100; tz = from.z - Math.cos(a.yaw) * cp * 100; }
  _aimV.set(tx - from.x, ty - from.y, tz - from.z);
  if (_aimV.lengthSq() < 1) { _aimV.set(-Math.sin(a.yaw), Math.sin(a.pitch), -Math.cos(a.yaw)); }
  return _aimV.normalize();
}
function spreadDir(d, deg) {
  if (deg <= 0) return d;
  const r = Math.tan(deg * DEG) * Math.sqrt(Math.random()), t = Math.random() * TAU;
  // build basis
  const up = Math.abs(d.y) < 0.99 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(d, up).normalize(), v = new THREE.Vector3().crossVectors(u, d);
  return new THREE.Vector3().copy(d).addScaledVector(u, Math.cos(t) * r).addScaledVector(v, Math.sin(t) * r).normalize();
}

/* ---------------- projectiles ---------------- */
function spawnProj(p, broadcast = true) {
  p.age = 0; p.dead = false;
  if (p.auth == null) p.auth = true;
  if (p.mod === 'ice') p.tint = PROJ_COL.ice;
  G.proj.push(p);
  if (broadcast && NET.role) netShot(p);
  return p;
}
function fireWeapon(a, s, d) {
  const from = muzzleOf(a), dir = aimDir(a, from);
  const pellets = d.pellets || 1;
  let spread = a.aiming ? d.ads : d.spread;
  spread += a.bloom;
  if (!a.onGround) spread += 2.5;
  if (a.sprinting || Math.hypot(a.vx, a.vz) > 6) spread += d.pellets ? 0 : 1.2;
  if (a.isBot) spread += a.ai.spreadAdd || 0;
  let mod = 'normal';
  if (d.ammo === 'snow' && a.modN > 0) { mod = a.ammoMod; a.modN--; if (a.modN <= 0) a.ammoMod = 'normal'; }
  for (let i = 0; i < pellets; i++) {
    const dd = spreadDir(dir, spread);
    const p = {
      x: from.x, y: from.y, z: from.z, vx: dd.x * d.speed + (d.fire ? a.vx * 0.5 : 0), vy: dd.y * d.speed, vz: dd.z * d.speed + (d.fire ? a.vz * 0.5 : 0),
      type: d.fire ? 'fire' : d.ammo === 'ice' ? 'ice' : d.explosive ? 'bomb' : 'snow', owner: a.id, team: a.team, w: s.k, r: s.r,
      dmg: weaponDmg(s, d.dmg) * (mod === 'ice' ? 1.15 : 1), head: d.head, size: d.size, grav: d.grav, life: d.life || 3.5, fall: d.fall, mod,
      explosive: d.explosive, splash: d.splash, fire: d.fire, buildMult: d.buildMult || 1, auth: isAuthFor(a), sx: from.x, sz: from.z,
    };
    spawnProj(p);
  }
  a.bloom = Math.min(a.bloom + d.bloom, 4);
  a.anim.recoil = 1;
  sfx('shot_' + (d.fire ? 'smg' : s.k), a.isLocal ? null : a, a.isLocal ? 0.55 : 0.9, d.fire ? 0.5 : rand(0.95, 1.05));
  if (d.fire) { emit('spark', from.x, from.y, from.z, 2, { col: 0xff9a3c }); a.temp = Math.min(100, a.temp + 0.2); }
  if (a.isLocal) {
    const k = d.recoil * (a.aiming ? 0.6 : 1) * (a.crouch ? 0.8 : 1);
    CAM.kick += k * 0.011; CAM.kickYaw += (Math.random() - 0.5) * k * 0.006;
    if (d.explosive || s.k === 'sniper' || s.k === 'shotgun') addShake(0.12);
    HUD.crossKick();
  }
  if (a.isBot) noteGunshot(a);
}
function updateProjectiles(dt) {
  const list = G.proj;
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.age += dt;
    if (p.age > p.life || p.dead) { if (!p.dead && (p.kind === 'throw' || p.kind === 'giant')) projImpact(p, null); list.splice(i, 1); continue; }
    if (p.kind === 'throw' || p.kind === 'giant') { stepBouncer(p, dt); if (p.dead) list.splice(i, 1); continue; }
    if (p.fire) { p.vx *= 1 - 2.2 * dt; p.vz *= 1 - 2.2 * dt; p.vy *= 1 - 2.2 * dt; p.size += dt * 2.0; if (Math.random() < dt * 30) emit('spark', p.x, p.y, p.z, 1, { col: pick([0xff9a3c, 0xffd23f, 0xff5a3c]) }); }
    const steps = Math.max(1, Math.ceil(Math.hypot(p.vx, p.vy, p.vz) * dt / 6));
    const sdt = dt / steps;
    for (let k = 0; k < steps && !p.dead; k++) {
      p.vy -= p.grav * sdt;
      const dx = p.vx * sdt, dy = p.vy * sdt, dz = p.vz * sdt;
      // actors
      const ah = projHitActors(p, dx, dy, dz);
      const wh = rayWorld(p.x, p.y, p.z, dx, dy, dz, null);
      if (ah && (!wh || ah.t <= wh.t)) { p.x += dx * ah.t; p.y += dy * ah.t; p.z += dz * ah.t; projHitTarget(p, ah); p.dead = true; break; }
      if (wh) { p.x = wh.x; p.y = wh.y; p.z = wh.z; projImpact(p, wh); p.dead = true; break; }
      p.x += dx; p.y += dy; p.z += dz;
    }
    if (p.dead) list.splice(i, 1);
  }
}
/* hit test against actors, boss, objects. returns {t, target, head, obj} */
function projHitActors(p, dx, dy, dz) {
  let best = null;
  const len = Math.hypot(dx, dy, dz) + 4;
  const mx = p.x + dx / 2, mz = p.z + dz / 2;
  const owner = G.byId.get(p.owner);
  for (const b of G.actors) {
    if (b.id === p.owner || b.state === 'sky' || b.state === 'out' || b.state === 'fall' || b.state === 'glide') continue;
    if (b.state === 'chibi' && b.popT > 0) continue;
    if (owner && sameTeam(owner, b)) continue;
    if (p.kind === 'chibi' && b.state !== 'alive') continue;
    if (p.owner === 0 && b.yeti) continue;
    if (Math.abs(b.x - mx) > len || Math.abs(b.z - mz) > len) continue;
    const rr = p.size + (p.fire ? 0.2 : 0);
    if (b.state === 'chibi') {
      const t = segSphere(p.x, p.y, p.z, dx, dy, dz, b.x, b.y + 0.6, b.z, 0.55 + rr);
      if (t >= 0 && (!best || t < best.t)) best = { t, target: b, head: false };
      continue;
    }
    const down = b.state === 'down', crouch = b.crouch || b.sliding || b.sled;
    const headY = b.y + (down ? 0.55 : crouch ? 1.3 : 1.74), topY = b.y + (down ? 0.6 : crouch ? 1.05 : 1.42);
    const frozen = b.frozenT > 0;
    // head
    let t = segSphere(p.x, p.y, p.z, dx, dy, dz, b.x, headY, b.z, 0.34 + rr);
    if (t >= 0 && !frozen && (!best || t < best.t)) best = { t, target: b, head: true };
    // body capsule (vertical)
    const d2 = segSegDist2(p.x, p.y, p.z, dx, dy, dz, b.x, b.y + 0.15, b.z, 0, topY - b.y - 0.15, 0);
    const br = (frozen ? 0.9 : A_R) + rr;
    if (d2 < br * br) {
      const tt = segSegDist2.s;
      if (!best || tt < best.t - 0.001 || (best.target === b && !best.head)) { if (!best || tt < best.t) best = { t: tt, target: b, head: false }; }
    }
  }
  // boss & minions
  const bossShot = p.type === 'yeti' || p.type === 'boss';
  if (G.boss && G.boss.hp > 0 && !bossShot) {
    const B = G.boss;
    let t = segSphere(p.x, p.y, p.z, dx, dy, dz, B.x, B.y + 9.3, B.z, 1.9 + p.size);
    if (t >= 0 && (!best || t < best.t)) best = { t, boss: B, head: true };
    t = segSphere(p.x, p.y, p.z, dx, dy, dz, B.x, B.y + 5.2, B.z, 3.6 + p.size);
    if (t >= 0 && (!best || t < best.t)) best = { t, boss: B, head: false };
  }
  if (!bossShot) for (const m of G.minions) {
    if (m.hp <= 0) continue;
    const t = segSphere(p.x, p.y, p.z, dx, dy, dz, m.x, m.y + 0.9, m.z, 0.8 + p.size);
    if (t >= 0 && (!best || t < best.t)) best = { t, minion: m, head: false };
  }
  // placeables (turrets, decoys) of other teams
  for (const o of G.objs) {
    if (!o.hitR || o.dead || (owner && o.team === owner.team && G.mode.team > 1) || (owner && o.owner === owner.id)) continue;
    const t = segSphere(p.x, p.y, p.z, dx, dy, dz, o.x, o.y + (o.hitY || 0.6), o.z, o.hitR + p.size);
    if (t >= 0 && (!best || t < best.t)) best = { t, obj: o, head: false };
  }
  return best;
}
function falloff(p) {
  const d = Math.hypot(p.x - p.sx, p.z - p.sz), f = p.fall; if (!f) return 1;
  if (d <= f[0]) return 1; if (d >= f[1]) return f[2];
  return lerp(1, f[2], (d - f[0]) / (f[1] - f[0]));
}
function projHitTarget(p, h) {
  const owner = G.byId.get(p.owner);
  if (p.explosive || p.kind === 'throw' || p.kind === 'giant') { projImpact(p, { x: p.x, y: p.y, z: p.z, nx: 0, ny: 1, nz: 0, col: null }); if (p.kind !== 'giant' || !h.target) return; }
  const col = p.type === 'ice' || p.mod === 'ice' ? 0x9fe4ff : p.fire ? 0xff9a3c : 0xffffff;
  emit('hit', p.x, p.y, p.z, p.fire ? 3 : 7, { col });
  if (!p.fire) sfx('impact', p, 0.5);
  if (!p.auth) return;
  if (p.kind === 'chibi') { if (h.target) blindActor(h.target, owner); return; }
  if (h.boss) { damageBoss(h.boss, p.dmg * falloff(p) * (h.head ? 1.5 : 1), owner, h.head); return; }
  if (h.minion) { damageMinion(h.minion, p.dmg * falloff(p), owner); return; }
  if (h.obj) { damageObj(h.obj, p.dmg, owner); return; }
  const b = h.target; if (!b) return;
  if (b.state === 'chibi') { popChibi(b, owner); return; }
  let dmg = p.dmg * falloff(p) * (h.head ? p.head : 1);
  const fz = (p.mod === 'ice' ? 1.6 : 1) * (p.type === 'ice' ? 0.6 : 1) * (p.fire ? -0.4 : 1);
  const sp = Math.hypot(p.vx, p.vz) || 1;
  dealDamage(b, dmg, owner, { head: h.head, weapon: p.w, freeze: dmg * 0.55 * fz, kx: p.vx / sp * (p.kind === 'giant' ? 16 : 0), kz: p.vz / sp * (p.kind === 'giant' ? 16 : 0), ky: p.kind === 'giant' ? 6 : 0, slowW: owner && owner.cls === 'witch' });
  if (p.mod === 'powder') addSmokeCloud(p.x, p.y - 0.5, p.z, 2.2, 2.5);
}
function projImpact(p, h) {
  const owner = G.byId.get(p.owner);
  if (p.kind === 'throw') return throwBurst(p, owner);
  if (p.kind === 'giant') return giantBurst(p, owner);
  if (p.explosive) { explode(p.x, p.y, p.z, p.splash, p.dmg, owner, { auth: p.auth, weapon: p.w, mound: true }); return; }
  const col = h && h.col;
  if (p.fire) { emit('spark', p.x, p.y, p.z, 2, { col: 0xff9a3c }); }
  else {
    emit('puff', p.x, p.y, p.z, p.type === 'ice' ? 4 : 7, { size: p.size * 1.2, col: p.type === 'ice' ? 0xbfeaff : 0xffffff });
    if (h) addSplat(p.x, p.y, p.z, h.nx, h.ny, h.nz, p.size * 2.6);
    sfx(col && col.kind === 'box' && col.mat !== 'snow' ? 'impact_hard' : 'impact', p, 0.35, rand(0.9, 1.2));
    if (p.type === 'ice') emit('ice', p.x, p.y, p.z, 3);
    if (p.mod === 'powder') addSmokeCloud(p.x, p.y, p.z, 2.4, 2.8);
  }
  // build interactions
  if (col && col.build && p.auth) {
    const bd = col.build;
    if (owner && owner.team === bd.team && !p.fire && G.mode.team >= 1 && (bd.owner === owner.id || G.mode.team > 1)) reinforceBuild(bd, 3);
    else damageBuild(bd, p.dmg * (p.buildMult || 1) * (p.fire ? 1 : 1.0), owner);
  } else if (col && col.obj && p.auth && owner && col.obj.team !== owner.team) damageObj(col.obj, p.dmg, owner);
}
/* bouncing throwables and giant snowballs */
function stepBouncer(p, dt) {
  p.vy -= p.grav * dt;
  const dx = p.vx * dt, dy = p.vy * dt, dz = p.vz * dt;
  const ah = p.kind === 'giant' || p.impactActors ? projHitActors(p, dx, dy, dz) : null;
  const wh = rayWorld(p.x, p.y, p.z, dx, dy, dz, null);
  if (ah && (!wh || ah.t <= wh.t)) {
    p.x += dx * ah.t; p.y += dy * ah.t; p.z += dz * ah.t;
    if (p.kind === 'giant') { projHitTarget(p, ah); p.hitIds = p.hitIds || []; p.vx *= 0.6; p.vz *= 0.6; p.dead = true; giantBurst(p, G.byId.get(p.owner)); return; }
    p.dead = true; projImpact(p, null); return;
  }
  if (wh) {
    p.x = wh.x + wh.nx * 0.05; p.y = wh.y + wh.ny * 0.05; p.z = wh.z + wh.nz * 0.05;
    const vn = p.vx * wh.nx + p.vy * wh.ny + p.vz * wh.nz;
    const e = p.kind === 'giant' ? 0.15 : 0.35;
    p.vx -= (1 + e) * vn * wh.nx; p.vy -= (1 + e) * vn * wh.ny; p.vz -= (1 + e) * vn * wh.nz;
    const fr = p.kind === 'giant' ? 0.985 : 0.75; p.vx *= fr; p.vz *= fr;
    if (p.kind === 'giant') {
      if (wh.ny < 0.5 || Math.hypot(p.vx, p.vz) < 2.5) { p.dead = true; giantBurst(p, G.byId.get(p.owner)); return; }
      // rolling: grow a little, leave trail
      if (Math.random() < 0.5) emit('drift', p.x, p.y, p.z, 2, { vx: p.vx, vz: p.vz });
      // downhill acceleration
      terrainNormal(p.x, p.z, _tn); p.vx += _tn.x * GRAV * 0.9 * dt; p.vz += _tn.z * GRAV * 0.9 * dt;
    } else if (Math.abs(vn) > 3) sfx('impact_hard', p, 0.25, 1.4);
    if (p.impactBurst) { p.dead = true; projImpact(p, wh); return; }
  } else { p.x += dx; p.y += dy; p.z += dz; }
  if (p.kind === 'throw' && p.age > p.fuse) { p.dead = true; projImpact(p, null); }
}
/* ---------------- explosions ---------------- */
function explode(x, y, z, r, dmg, src, o = {}) {
  emit('boom', x, y, z, Math.round(18 + r * 3), { r, cols: o.cols });
  emit('ring', x, y + 0.3, z, 24, { col: 0xffffff, speed: r * 2.2, size: 0.25 });
  sfx('explode', { x, y, z }, 1.1);
  const me = G.me; if (me) { const d = Math.hypot(me.x - x, me.y - y, me.z - z); if (d < r * 4) addShake(clamp(1 - d / (r * 4), 0, 1) * 0.8); }
  if (o.mound !== false && o.mound) addMound(x, z, r * 0.3);
  if (!o.auth) return;
  for (const b of G.actors) {
    if (b.state !== 'alive' && b.state !== 'down' && b.state !== 'chibi') continue;
    if (src && sameTeam(src, b) && b !== src) continue;
    const d = Math.hypot(b.x - x, b.y + 0.9 - y, b.z - z); if (d > r) continue;
    if (b.state === 'chibi') { if (src && b !== src) popChibi(b, src); continue; }
    let k = 1 - (d / r) * 0.65;
    if (!losClear(x, y + 0.3, z, b.x, b.y + 1, b.z, true)) k *= 0.35;
    const self = b === src;
    const dl = d || 1, kx = (b.x - x) / dl * 12 * (1 - d / r), kz = (b.z - z) / dl * 12 * (1 - d / r);
    dealDamage(b, dmg * k * (self ? 0.35 : 1), src, { weapon: o.weapon || 'boom', freeze: o.freeze != null ? o.freeze * k : dmg * k * 0.4, kx, kz, ky: 7 * (1 - d / r) + 2, thaw: o.thaw });
  }
  if (G.boss && G.boss.hp > 0) { const B = G.boss, d = Math.hypot(B.x - x, B.z - z); if (d < r + 3.5 && y < B.y + 11) damageBoss(B, dmg * 0.8, src, false); }
  for (const m of G.minions) if (m.hp > 0 && Math.hypot(m.x - x, m.z - z) < r + 0.6) damageMinion(m, dmg, src);
  for (const bd of G.builds.slice()) { const d = Math.hypot(bd.x - x, bd.z - z); if (d < r + 2.5) damageBuild(bd, dmg * (o.buildMult || 1.6), src); }
  for (const ob of G.objs.slice()) if (ob.hitR && Math.hypot(ob.x - x, ob.z - z) < r + ob.hitR && (!src || ob.team !== src.team)) damageObj(ob, dmg, src);
}
function throwBurst(p, owner) {
  const k = p.item;
  if (k === 'grenade') explode(p.x, p.y, p.z, 6, 72, owner, { auth: p.auth, weapon: 'grenade', mound: true });
  else if (k === 'freeze') {
    emit('ice', p.x, p.y, p.z, 30); emit('ring', p.x, p.y + 0.2, p.z, 30, { col: 0x9fe4ff, speed: 9 }); sfx('freeze', p, 1);
    addObj({ id: p.nid ? 3000000 + p.nid : 0, kind: 'icefield', x: p.x, y: p.y, z: p.z, r: 6, t: 7, team: p.team, owner: p.owner }, false);
    if (p.auth) for (const b of G.actors) if (b.state === 'alive' && !sameTeam(owner || b, b) && Math.hypot(b.x - p.x, b.z - p.z) < 6) dealDamage(b, 8, owner, { weapon: 'freeze', freeze: 70 });
  } else if (k === 'smoke') { addSmokeCloud(p.x, p.y, p.z, 9, 11); sfx('smoke', p, 1); }
  else if (k === 'decoy') { addObj({ id: p.nid ? 4000000 + p.nid : 0, kind: 'decoy', x: p.x, y: groundAt(p.x, p.z, p.y + 1), z: p.z, t: 12, team: p.team, owner: p.owner, hitR: 0.8, hp: 60, cd: 0 }, false); sfx('build', p, 0.6); }
  else if (k === 'firework') {
    emit('boom', p.x, p.y, p.z, 24, { r: 5, cols: [0xff9a3c, 0xffd23f, 0xff5a3c, 0xffffff] });
    emit('confetti', p.x, p.y + 1, p.z, 40, { cols: [0xff9a3c, 0xffd23f, 0xff4f6a] });
    sfx('explode', p, 0.9, 1.4);
    // melt builds and mounds
    for (const bd of G.builds.slice()) if (Math.hypot(bd.x - p.x, bd.z - p.z) < 7) { if (p.auth) damageBuild(bd, 9999, owner); }
    for (const m of G.mounds.slice()) if (Math.hypot(m.x - p.x, m.z - p.z) < 7) removeMound(m);
    for (const b of G.actors) if (Math.hypot(b.x - p.x, b.z - p.z) < 6) { b.freeze = 0; if (b.frozenT > 0) b.frozenT = 0.01; }
    if (p.auth) for (const b of G.actors) if (b.state === 'alive' && owner && !sameTeam(owner, b) && Math.hypot(b.x - p.x, b.z - p.z) < 5) dealDamage(b, 28, owner, { weapon: 'firework', freeze: -50 });
  }
}
function giantBurst(p, owner) {
  const r = 2 + p.size * 2.2;
  emit('puff', p.x, p.y, p.z, 30, { size: 0.45, speed: 2.5, up: 1.5 });
  emit('ring', p.x, p.y + 0.3, p.z, 20, { col: 0xffffff, speed: 7 });
  sfx('explode', p, 0.7, 0.7); addShake(0.15);
  addMound(p.x, p.z, 0.6 + p.size * 0.7);
  if (!p.auth) return;
  for (const b of G.actors) {
    if (b.state !== 'alive' || (owner && sameTeam(owner, b))) continue;
    const d = Math.hypot(b.x - p.x, b.z - p.z); if (d > r || Math.abs(b.y - p.y) > 3) continue;
    const dl = d || 1;
    dealDamage(b, p.dmg * (1 - d / r * 0.5) * 0.6, owner, { weapon: 'giant', freeze: 40, kx: (b.x - p.x) / dl * 14, kz: (b.z - p.z) / dl * 14, ky: 7 });
  }
}
/* ---------------- damage ---------------- */
function dealDamage(t, dmg, src, o = {}) {
  if (dmg === 0 && !o.freeze) return;
  if (!NET.role || NET.role === 'host') { applyDamage(t, dmg, src, o); return; }
  // guest: claim to host, give instant local feedback
  netSend('hit', { t: t.id, s: src ? src.id : 0, d: r1(dmg), h: o.head ? 1 : 0, w: o.weapon || '', f: r1(o.freeze || 0), kx: r1(o.kx || 0), kz: r1(o.kz || 0), ky: r1(o.ky || 0), sw: o.slowW ? 1 : 0 });
  if (src === G.me) localHitFeedback(t, dmg, o.head, t.sh > 0, false);
}
function localHitFeedback(t, dmg, head, shield, killed) {
  HUD.hit(killed ? 'kill' : head ? 'head' : 'body');
  dmgNumber(t.x, t.y + (head ? 2.0 : 1.4), t.z, dmg, head ? 'head' : shield ? 'shield' : '');
  if (!killed) sfx(head ? 'head' : shield ? 'shieldhit' : 'hit', null, 0.8, 1 + Math.min(0.5, (HUD.combo || 0) * 0.05));
}
function applyDamage(t, dmg, src, o = {}) {
  if (!t || (t.state !== 'alive' && t.state !== 'down') || G.over) return null;
  if (t.state === 'alive' && (t.buffs.spawnProt > 0)) return null;
  if (src && src !== t && sameTeam(src, t)) return null;
  if (t.frozenT > 0) dmg *= 1.35;
  if (t.cls === 'santa' && t.buffs.barrierSelf > 0) dmg *= 0.8;
  dmg = Math.max(0, dmg);
  let shieldHit = false, shieldBroke = false;
  if (t.state === 'alive' && t.sh > 0 && dmg > 0) { shieldHit = true; const a = Math.min(t.sh, dmg); t.sh -= a; dmg -= a; if (t.sh <= 0) shieldBroke = true; dmg += 0; }
  const total = (shieldHit ? 0 : 0) + dmg;
  t.hp -= dmg;
  // freeze gauge
  if (o.freeze && t.state === 'alive' && t.frozenT <= 0 && !(t.buffs.stampede > 0)) {
    t.freeze = clamp(t.freeze + o.freeze * (t.cls === 'witch' ? 0.6 : 1), 0, 100);
    if (t.freeze >= 100) { t.frozenT = 2.6; t.freeze = 100; emit('ice', t.x, t.y + 1, t.z, 16); sfx('freeze', t, 1); t.sliding = false; t.board = false; t.useT = 0; t.reloadT = 0; if (t === G.me) HUD.msg('雪だるまにされた！ ジャンプ連打で早く抜け出せる', 'bad'); if (src === G.me) HUD.big('FROZEN', '雪だるま化！ 大ダメージのチャンス', 'ice'); netBroadcast('fz', { t: t.id }); }
  }
  if (o.thaw) t.freeze = Math.max(0, t.freeze - o.thaw);
  if (o.slowW) { t.buffs.slow = Math.max(t.buffs.slow || 0, 0.8); t.buffs.slowAmt = 0.18; }
  // knockback
  const kres = t.cls === 'santa' ? 0.5 : 1;
  if (o.kx || o.kz || o.ky) { t.vx += (o.kx || 0) * kres; t.vz += (o.kz || 0) * kres; if (o.ky) { t.vy = Math.max(t.vy, o.ky * kres); t.onGround = false; } t.sliding = false; }
  t.lastHitBy = src ? src.id : null; t.lastHitT = G.t;
  if (src && src !== t) { src.dmgDealt += dmg + (shieldHit ? 0 : 0); src.ult = Math.min(CLASSES[src.cls].ult.charge, src.ult + (dmg) * 0.1); }
  const dealt = dmg;
  // feedback
  let killed = false, downed = false;
  if (t.hp <= 0) {
    if (t.state === 'alive' && canBeDowned(t)) { downActor(t, src); downed = true; }
    else { eliminate(t, src, o); killed = true; }
  }
  if (src === G.me && t !== G.me) localHitFeedback(t, Math.max(dealt, 1) + (shieldHit ? 0 : 0), o.head, shieldHit, killed || downed);
  if (shieldBroke) { emit('ice', t.x, t.y + 1.2, t.z, 12); if (src === G.me || t === G.me) sfx('shieldbreak', null, 0.9); }
  if (t === G.me && src !== t) { HUD.hurt(src, dmg); addShake(clamp(dmg / 60, 0.08, 0.5)); sfx('hurt', null, 0.6); }
  if (NET.role === 'host') { const m = { t: t.id, s: src ? src.id : 0, d: Math.round(dealt), h: o.head ? 1 : 0, sh: shieldHit ? 1 : 0, k: killed || downed ? 1 : 0, hp: Math.round(t.hp), sv: Math.round(t.sh) }; if (t.remote && (o.kx || o.kz || o.ky)) { m.kx = r1(o.kx || 0); m.kz = r1(o.kz || 0); m.ky = r1(o.ky || 0); } netBroadcast('dmg', m); }
  if (t.isBot) aiOnHurt(t, src);
  if (o.head && src) src.heads++;
  return { dealt, killed, downed };
}
function canBeDowned(t) {
  if (!G.mode || G.mode.team <= 1 || !G.mode.br) return false;
  return G.actors.some(b => b !== t && b.team === t.team && b.state === 'alive');
}
function downActor(t, src) {
  t.state = 'down'; t.hp = 100; t.downT = 30; t.reviveP = 0; t.sh = 0; t.sliding = false; t.board = false; t.frozenT = 0; t.useT = 0; t.reloadT = 0;
  if (t.sled) exitSled(t);
  sfx('down', t, 0.8);
  pushFeed(src, t, 'down');
  if (NET.role === 'host') netBroadcast('down', { t: t.id, s: src ? src.id : 0 });
  if (t === G.me) HUD.big('DOWN', '味方の蘇生を待とう（ちび雪だるまの仲間も手伝える）', 'bad');
  if (src === G.me) { HUD.big('DOWN', t.name + ' をダウンさせた', 'good'); sfx('kill', null, 0.6, 0.8); }
}
function eliminate(t, src, o = {}) {
  if (t.state === 'chibi' || t.state === 'out') return;
  const wasDown = t.state === 'down';
  t.hp = 0; t.sh = 0;
  if (t.sled) exitSled(t);
  t.board = false; t.frozenT = 0; t.useT = 0; t.reloadT = 0; t.giantT = 0; t.sliding = false;
  emit('confetti', t.x, t.y + 1.2, t.z, 50); emit('puff', t.x, t.y + 1, t.z, 26, { size: 0.35, up: 1.6, speed: 1.6 });
  sfx('explode', t, 0.6, 1.6);
  const killer = src && src !== t ? src : (t.lastHitBy && G.t - t.lastHitT < 12 ? G.byId.get(t.lastHitBy) : null);
  if (killer && killer !== t) {
    killer.kills++; killer.streak++; killer.ult = Math.min(CLASSES[killer.cls].ult.charge, killer.ult + 12);
    if (killer === G.me) onLocalKill(t, o.head);
    if (t.wanted) bountyClaimed(t, killer);
    checkWanted(killer);
  }
  t.streak = 0;
  if (t.wanted) { t.wanted = false; if (G.wanted === t) G.wanted = null; }
  pushFeed(killer, t, o.weapon || (o.head ? 'head' : 'kill'), o.head);
  t.deathT = G.t;
  if (G.mode.br) {
    dropInventory(t);
    t.place = G.actors.filter(b => b.state === 'alive' || b.state === 'down' || b.state === 'sky' || b.state === 'fall' || b.state === 'glide').length;
    // teammates still standing? downed teammates of a wiped team also go
    becomeChibi(t);
    if (G.mode.team > 1) {
      const mates = G.actors.filter(b => b.team === t.team && b !== t);
      if (!mates.some(b => b.state === 'alive')) for (const b of mates) if (b.state === 'down') { b.place = t.place; eliminate(b, killer, { weapon: 'bleed' }); }
    }
  } else if (G.mode.pve) { t.state = 'out'; t.respawnT = 8; }
  else { t.state = 'out'; t.respawnT = 4.5; if (killer && G.mode.key === 'tdm') G.score[killer.team === 1 ? 0 : 1]++; }
  if (t === G.me) onLocalDeath(killer);
  if (NET.role === 'host') netBroadcast('kill', { t: t.id, k: killer ? killer.id : 0, w: o.weapon || '', h: o.head ? 1 : 0, p: t.place || 0 });
  void wasDown;
  matchCheckEnd();
}
function becomeChibi(t) {
  t.state = 'chibi'; t.hp = 1; t.popT = 0; t.chibiCd = 2; t.vx = t.vz = 0; t.crouch = false;
  t.inv = newInventory();
  emit('ring', t.x, t.y + 0.5, t.z, 18, { col: 0xffffff, speed: 4 });
}
function popChibi(b, src) {
  if (b.popT > 0) return;
  if (NET.role === 'guest' && src === G.me) netSend('popc', { t: b.id });
  b.popT = 6; emit('puff', b.x, b.y + 0.6, b.z, 16, { size: 0.25 }); sfx('impact', b, 0.8, 1.4);
  if (src === G.me) { HUD.hit('body'); HUD.msg('ちび雪だるまを追い払った', ''); }
  if (NET.role === 'host') netBroadcast('pop', { t: b.id });
}
function blindActor(t, src) {
  if (!t || t.state !== 'alive') return;
  if (NET.role === 'guest') { netSend('blind', { t: t.id, s: src ? src.id : 0 }); if (src === G.me) { HUD.hit('body'); HUD.xp(15, '視界妨害'); } return; }
  t.blindT = 2.4;
  if (t === G.me) HUD.blind();
  if (src === G.me) { HUD.hit('body'); HUD.xp(15, '視界妨害'); }
  if (NET.role === 'host') netBroadcast('blind', { t: t.id });
}
function reviveActor(t, by) {
  if (t.state !== 'down') return;
  t.state = 'alive'; t.hp = 35; t.sh = 0; t.freeze = 0; t.downT = 0; t.reviveP = 0;
  emit('heal', t.x, t.y, t.z, 20); sfx('revive', t, 1);
  if (by) by.revives = (by.revives || 0) + 1;
  if (t === G.me) HUD.big('REVIVED', '復活！', 'good');
  if (by === G.me) { HUD.xp(75, '蘇生'); }
  if (NET.role === 'host') netBroadcast('rev', { t: t.id, b: by ? by.id : 0 });
}

/* ---------------- streaks / naughty list (bounty) ---------------- */
function checkWanted(k) {
  if (NET.role === 'guest') return;
  if (!G.mode.br || k.wanted || k.state !== 'alive') return;
  if (k.streak >= 3) {
    k.wanted = true; G.wanted = k;
    HUD.big('悪い子 指名手配', k.name + ' に賞金がかけられた！', 'wanted');
    sfx('storm', null, 0.5, 1.6);
    if (k === G.me) HUD.msg('あなたは「悪い子」としてマップに表示されています。逃げきれ！', 'bad');
    if (NET.role === 'host') netBroadcast('want', { t: k.id });
  }
}
function bountyClaimed(t, killer) {
  // gold present drop with top loot
  const lx = t.x, lz = t.z, ly = t.y;
  if (hostSide()) {
    spawnLoot({ kind: 'weapon', k: pick(['ar', 'sniper', 'shotgun', 'smg', 'dmr']), r: 4 }, lx, ly + 0.5, lz, true);
    spawnLoot({ kind: 'item', k: 'jacket', n: 1 }, lx, ly + 0.5, lz, true);
  }
  if (killer === G.me) { HUD.big('賞金ゲット！', '悪い子をつかまえた', 'gold'); HUD.xp(300, '賞金首'); MATCH_REWARD.bounty = (MATCH_REWARD.bounty || 0) + 1; sfx('chest_legend', null, 0.8); }
}
function pushFeed(k, v, w, head) {
  G.feed.push({ k: k ? k.name : null, kt: k ? k.team : 0, v: v.name, vt: v.team, w, head, t: G.t, me: k === G.me || v === G.me });
  if (G.feed.length > 6) G.feed.shift();
  HUD.feedDirty = true;
}

/* ---------------- builds ---------------- */
function rotRect(lx0, lz0, lx1, lz1, q) { // rotate local rect by q quarter turns
  const pts = [[lx0, lz0], [lx1, lz1]].map(([x, z]) => { for (let i = 0; i < q; i++) { const t = x; x = -z; z = t; } return [x, z]; });
  return [Math.min(pts[0][0], pts[1][0]), Math.min(pts[0][1], pts[1][1]), Math.max(pts[0][0], pts[1][0]), Math.max(pts[0][1], pts[1][1])];
}
function canBuild(a, kind) {
  const c = BUILDS[kind].cost * (a.cls === 'mech' ? 0.5 : 1);
  return a.inv.ammo.mat >= c;
}
function tryBuild(a, kind) {
  if (a.state !== 'alive' || a.frozenT > 0 || a.sled || a.useT > 0) return false;
  const cost = Math.ceil(BUILDS[kind].cost * (a.cls === 'mech' ? 0.5 : 1));
  if (a.inv.ammo.mat < cost) { if (a.isLocal) { HUD.msg('雪ブロックが足りない（Fで地面の雪をすくおう）', 'bad'); sfx('empty'); } return false; }
  const q = ((Math.round(-a.yaw / (Math.PI / 2)) % 4) + 4) % 4; // facing quarter
  const yawSnap = -q * Math.PI / 2;
  const fx = -Math.sin(yawSnap), fz = -Math.cos(yawSnap);
  const dist = kind === 'kamakura' ? 0.2 : kind === 'pad' ? 2.4 : 2.6;
  const x = a.x + fx * dist, z = a.z + fz * dist;
  const y = kind === 'kamakura' ? a.y : groundAt(x, z, a.y + 1.2);
  const id = a.id * 10000 + (++a.builds % 10000);
  a.inv.ammo.mat -= cost;
  const bd = createBuild({ id, kind, owner: a.id, team: a.team, x, y, z, q, mech: a.cls === 'mech' });
  if (NET.role) netEvent('build', { id, kind, o: a.id, tm: a.team, x: r2(x), y: r2(y), z: r2(z), q, m: a.cls === 'mech' ? 1 : 0 });
  if (a.isLocal) { missionTick('builds', 1); }
  return bd;
}
function createBuild(d) {
  if (G.builds.some(b => b.id === d.id)) return null;
  const def = BUILDS[d.kind];
  const bd = { id: d.id, kind: d.kind, owner: d.owner, team: d.team, x: d.x, y: d.y, z: d.z, q: d.q, hp: def.hp * (d.mech ? 1.5 : 1), cols: [], mesh: null, grow: 0 };
  bd.maxHp = bd.hp;
  const yaw = -d.q * Math.PI / 2;
  let geo;
  if (d.kind === 'wall') {
    geo = wallGeo();
    const r = rotRect(-2.05, -0.35, 2.05, 0.35, d.q);
    bd.cols.push(addBoxCol(d.x + r[0], d.y, d.z + r[1], d.x + r[2], d.y + 3.1, d.z + r[3], 'snow', { build: bd }));
  } else if (d.kind === 'kamakura') {
    geo = kamakuraGeo();
    const parts = [[-2.6, -2.7, 2.6, -1.9, 0, 2.6], [-2.7, -1.9, -1.9, 2.2, 0, 2.6], [1.9, -1.9, 2.7, 2.2, 0, 2.6], [-2.6, 1.9, -1.05, 2.7, 0, 2.6], [1.05, 1.9, 2.6, 2.7, 0, 2.6], [-2.5, -2.5, 2.5, 2.5, 2.55, 3.0]];
    for (const [x0, z0, x1, z1, y0, y1] of parts) { const r = rotRect(x0, z0, x1, z1, d.q); bd.cols.push(addBoxCol(d.x + r[0], d.y + y0, d.z + r[1], d.x + r[2], d.y + y1, d.z + r[3], 'snow', { build: bd })); }
  } else {
    geo = padGeo();
    bd.cols.push(addBoxCol(d.x - 1.3, d.y, d.z - 1.3, d.x + 1.3, d.y + 0.3, d.z + 1.3, 'ice', { build: bd }));
    bd.pad = { x: d.x, y: d.y + 0.3, z: d.z, power: 18 }; G.pads.push(bd.pad);
  }
  const m = meshWithOutline(geo, R.matToon, R.matOutline);
  m.position.set(d.x, d.y, d.z); m.rotation.y = d.kind === 'kamakura' ? yaw + Math.PI : yaw; m.receiveShadow = true;
  m.scale.set(1, 0.05, 1);
  R.scene.add(m); bd.mesh = m;
  G.builds.push(bd);
  emit('puff', d.x, d.y + 0.5, d.z, 16, { size: 0.3, speed: 2 });
  sfx('build', d, 0.8);
  // push actors out of a newly placed solid build
  return bd;
}
function reinforceBuild(bd, n) {
  if (bd.hp >= bd.maxHp * 1.5) return;
  bd.hp = Math.min(bd.maxHp * 1.5, bd.hp + n);
  if (Math.random() < 0.3) emit('spark', bd.x, bd.y + 1.5, bd.z, 1, { col: 0xffffff });
  if (NET.role) netEvent('bhp', { id: bd.id, hp: Math.round(bd.hp) });
}
function damageBuild(bd, dmg, src) {
  if (bd.dead) return;
  if (NET.role === 'guest') { netSend('bdmg', { id: bd.id, d: Math.round(dmg) }); bd.hp -= dmg; if (bd.hp <= 0) removeBuild(bd); return; }
  bd.hp -= dmg;
  if (src === G.me) HUD.hit('build');
  if (bd.hp <= 0) { removeBuild(bd); if (NET.role === 'host') netBroadcast('bdie', { id: bd.id }); }
  else if (NET.role === 'host') netBroadcast('bhp', { id: bd.id, hp: Math.round(bd.hp) });
}
function removeBuild(bd) {
  if (bd.dead) return; bd.dead = true;
  for (const c of bd.cols) colRemove(c);
  if (bd.pad) bd.pad.dead = true, G.pads.splice(G.pads.indexOf(bd.pad), 1);
  R.scene.remove(bd.mesh);
  G.builds.splice(G.builds.indexOf(bd), 1);
  emit('puff', bd.x, bd.y + 1.2, bd.z, 26, { size: 0.35, speed: 3 });
  sfx('buildbreak', bd, 0.9);
}
function updateBuilds(dt) {
  for (const bd of G.builds) {
    if (bd.grow < 1) { bd.grow = Math.min(1, bd.grow + dt * 5); const k = 1 - Math.pow(1 - bd.grow, 3); bd.mesh.scale.set(1, Math.max(0.05, k * (bd.grow < 1 ? 1.08 : 1)), 1); }
    const k = clamp(bd.hp / bd.maxHp, 0, 1.5);
    bd.mesh.material = R.matToon;
    void k;
  }
}
/* snow mounds (from giant snowballs / launcher) */
let _moundGeo = null;
function addMound(x, z, s) {
  if (G.mounds.length > 40) removeMound(G.mounds[0]);
  if (!_moundGeo) { const g = new GB(); g.addGeo(UG.dome, mtx(0, 0, 0, 2, 1.1, 2), 0xf7fbff, 'sphere'); _moundGeo = g.build(); }
  const y = H(x, z);
  if (y < -1) return;
  const m = meshWithOutline(_moundGeo, R.matToon, R.matOutlineThin); m.position.set(x, y - 0.05, z); m.scale.set(s * 1.4, s, s * 1.4);
  R.scene.add(m);
  const col = addCylCol(x, z, s * 1.1, y - 0.5, y + s * 0.85, 'snow', {});
  G.mounds.push({ x, z, y, s, mesh: m, col, t: 60 });
}
function removeMound(m) { R.scene.remove(m.mesh); colRemove(m.col); G.mounds.splice(G.mounds.indexOf(m), 1); emit('puff', m.x, m.y + 0.4, m.z, 8); }
function updateMounds(dt) { for (const m of G.mounds.slice()) { m.t -= dt; if (m.t < 0) removeMound(m); } }

/* ---------------- placeable objects ---------------- */
function addObj(o, broadcast = true) {
  o.id = o.id || (o.owner || 0) * 10000 + 5000 + Math.floor(Math.random() * 4999);
  if (G.objs.some(x => x.id === o.id)) return null;
  o.age = 0;
  makeObjMesh(o);
  G.objs.push(o);
  if (broadcast && NET.role) netEvent('obj', objPack(o));
  return o;
}
function objPack(o) { return { id: o.id, kind: o.kind, x: r2(o.x), y: r2(o.y), z: r2(o.z), t: o.t, team: o.team, owner: o.owner, r: o.r || 0, big: o.big ? 1 : 0, q: o.q || 0, hp: o.hp || 0, hitR: o.hitR || 0 }; }
function makeObjMesh(o) {
  let m = null;
  if (o.kind === 'turret') {
    const g = turretGeos(o.big); m = new THREE.Group(); const b = meshWithOutline(g.base, R.matToon); const h = meshWithOutline(g.head, R.matToon); h.position.y = (o.big ? 1.4 : 1) * 1.05; m.add(b); m.add(h); o.head = h;
  } else if (o.kind === 'barrier') {
    const g = new GB(); g.box(0, 1.6, 0, 6.2, 3.2, 0.5, 0xbfe8ff); for (let i = 0; i < 6; i++) g.box(-2.6 + i * 1.04, 3.3, 0, 0.9, 0.3, 0.6, 0xffffff);
    m = meshWithOutline(g.build(), new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap: R.gradient, transparent: true, opacity: 0.8 }), R.matOutline);
    m.rotation.y = -o.q * Math.PI / 2;
    const r = rotRect(-3.1, -0.3, 3.1, 0.3, o.q);
    o.col = addBoxCol(o.x + r[0], o.y, o.z + r[1], o.x + r[2], o.y + 3.2, o.z + r[3], 'ice', { obj: o });
  } else if (o.kind === 'trap') {
    const g = new GB(); g.cyl(0, 0.05, 0, 0.7, 0.1, 0x7fe0ff, 10); for (let i = 0; i < 6; i++) g.cone(Math.cos(i) * 0.45, 0.2, Math.sin(i) * 0.45, 0.1, 0.35, 0xd8f4ff, 5);
    m = meshWithOutline(g.build(), R.matToon, R.matOutlineThin);
  } else if (o.kind === 'icefield' || o.kind === 'domain' || o.kind === 'spring') {
    const col = o.kind === 'spring' ? 0x6fe8d8 : o.kind === 'domain' ? 0xb7a6ff : 0xbfeaff;
    const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: o.kind === 'icefield' ? 0.75 : 0.45, depthWrite: false });
    m = new THREE.Mesh(new THREE.CircleGeometry(o.r, 32).rotateX(-Math.PI / 2), mat);
    m.position.y = 0.06;
    if (o.kind === 'domain') { const wall = new THREE.Mesh(new THREE.CylinderGeometry(o.r, o.r, 8, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xd8d0ff, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })); wall.position.y = 4; m.add(wall); }
  } else if (o.kind === 'decoy') {
    const g = new GB(); g.sph(0, 0.55, 0, 0.6, 0xffffff); g.sph(0, 1.35, 0, 0.42, 0xffffff); g.cone(0, 1.85, 0, 0.32, 0.6, 0xe8424e, 8); g.box(0.4, 1.0, 0.3, 0.2, 0.2, 0.6, 0x3b4a6b);
    m = meshWithOutline(g.build(), R.matToon);
  } else if (o.kind === 'strike') {
    m = new THREE.Mesh(new THREE.RingGeometry(9, 10, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff4f6a, transparent: true, opacity: 0.6, depthWrite: false }));
    m.position.y = 0.1;
  }
  if (m) { m.position.x = o.x; m.position.z = o.z; m.position.y = (m.position.y || 0) + o.y; R.scene.add(m); o.mesh = m; }
}
function removeObj(o) { if (o.dead) return; o.dead = true; if (o.mesh) R.scene.remove(o.mesh); if (o.col) colRemove(o.col); G.objs.splice(G.objs.indexOf(o), 1); }
function damageObj(o, dmg, src) {
  if (!o.hp) return;
  if (NET.role === 'guest') { netSend('odmg', { id: o.id, d: Math.round(dmg) }); return; }
  o.hp -= dmg; if (src === G.me) HUD.hit('build');
  if (o.hp <= 0) { emit('puff', o.x, o.y + 0.8, o.z, 18, { size: 0.3 }); sfx('buildbreak', o, 0.8); removeObj(o); if (NET.role === 'host') netBroadcast('odie', { id: o.id }); }
}
function updateObjs(dt) {
  for (const o of G.objs.slice()) {
    o.t -= dt; o.age += dt;
    if (o.t <= 0) { if (o.kind === 'strike') { } removeObj(o); continue; }
    const owner = G.byId.get(o.owner);
    const host = hostSide();
    switch (o.kind) {
      case 'turret': {
        o.cd -= dt;
        let tgt = null, bd = o.range || 35;
        for (const b of G.actors) { if (b.state !== 'alive' || b.team === o.team) continue; const d = Math.hypot(b.x - o.x, b.z - o.z); if (d < bd && losClear(o.x, o.y + 1.3, o.z, b.x, b.y + 1.2, b.z)) { bd = d; tgt = b; } }
        if (!tgt && G.boss && G.boss.hp > 0 && Math.hypot(G.boss.x - o.x, G.boss.z - o.z) < 40) tgt = { x: G.boss.x, y: G.boss.y + 4, z: G.boss.z };
        if (tgt) {
          const yaw = Math.atan2(tgt.x - o.x, tgt.z - o.z); if (o.head) o.head.rotation.y = yaw;
          if (o.cd <= 0 && host) {
            o.cd = o.big ? 0.14 : 0.2;
            const sx = o.x, sy = o.y + (o.big ? 1.5 : 1.1), sz = o.z;
            const d = Math.hypot(tgt.x - sx, tgt.y + 1.1 - sy, tgt.z - sz) || 1, sp = 110;
            const lead = d / sp; const tx = tgt.x + (tgt.vx || 0) * lead, tz = tgt.z + (tgt.vz || 0) * lead;
            const dv = spreadDir(new THREE.Vector3(tx - sx, tgt.y + 1.1 - sy, tz - sz).normalize(), 2.4);
            spawnProj({ x: sx + dv.x, y: sy, z: sz + dv.z, vx: dv.x * sp, vy: dv.y * sp, vz: dv.z * sp, type: 'turret', owner: o.owner, team: o.team, w: 'turret', r: 0, dmg: o.big ? 11 : 9, head: 1.3, size: 0.12, grav: 3, life: 1.5, fall: null, mod: 'normal', auth: true, sx, sz });
            sfx('turret', o, 0.6);
          }
        }
        break;
      }
      case 'trap': {
        if (!host) break;
        for (const b of G.actors) if (b.state === 'alive' && b.team !== o.team && Math.hypot(b.x - o.x, b.z - o.z) < 1.7 && Math.abs(b.y - o.y) < 1.5) {
          dealDamage(b, 15, owner, { weapon: 'trap', freeze: 100 }); b.revealT = 6; b.revealBy = o.team; emit('ice', o.x, o.y + 0.5, o.z, 20); sfx('freeze', o, 1); removeObj(o); if (NET.role === 'host') netBroadcast('odie', { id: o.id }); break;
        }
        break;
      }
      case 'icefield':
        for (const b of G.actors) if (Math.hypot(b.x - o.x, b.z - o.z) < o.r) b.buffs.iced = 0.2;
        break;
      case 'domain':
        if (Math.random() < dt * 20) emit('puff', o.x + rand(-o.r, o.r), o.y + rand(0.5, 5), o.z + rand(-o.r, o.r), 1, { size: 0.15, col: 0xd8d0ff });
        for (const b of G.actors) if (b.state === 'alive' && b.team !== o.team && Math.hypot(b.x - o.x, b.z - o.z) < o.r) {
          b.buffs.slow = 0.3; b.buffs.slowAmt = 0.5;
          if (host) { o.acc = (o.acc || 0) + dt; }
          if (host && o.tick !== Math.floor(o.age * 2)) { dealDamage(b, 3, owner, { weapon: 'domain', freeze: 7 }); }
        }
        o.tick = Math.floor(o.age * 2);
        break;
      case 'spring':
        if (Math.random() < dt * 14) emit('smoke', o.x + rand(-o.r, o.r) * 0.7, o.y + 0.2, o.z + rand(-o.r, o.r) * 0.7, 1, { size: 0.5, col: 0xffffff });
        for (const b of G.actors) if ((b.state === 'alive' || b.state === 'down') && b.team === o.team && Math.hypot(b.x - o.x, b.z - o.z) < o.r) {
          if (b.state === 'alive') { b.hp = Math.min(b.maxHp, b.hp + 15 * dt); b.sh = Math.min(100, b.sh + 10 * dt); }
          b.temp = Math.min(100, b.temp + 20 * dt); b.freeze = Math.max(0, b.freeze - 40 * dt);
          if (Math.random() < dt * 4) emit('heal', b.x, b.y, b.z, 1);
        }
        break;
      case 'decoy':
        o.cd -= dt;
        if (o.cd <= 0) { o.cd = rand(0.25, 0.9); sfx(Math.random() < 0.5 ? 'shot_ar' : 'step', o, 0.8); if (Math.random() < 0.3) emit('puff', o.x, o.y + 1.2, o.z, 3); }
        break;
      case 'strike':
        if (o.age > 1.2 && host) {
          o.drop = (o.drop || 0) + dt;
          while (o.drop > 0.2 && (o.n || 0) < 10) {
            o.drop -= 0.2; o.n = (o.n || 0) + 1;
            const a = Math.random() * TAU, r = Math.random() * 9;
            spawnProj({ x: o.x + Math.cos(a) * r, y: o.y + 40, z: o.z + Math.sin(a) * r, vx: 0, vy: -45, vz: 0, type: 'grenade', owner: o.owner, team: o.team, w: 'strike', r: 0, dmg: 55, head: 1, size: 0.5, grav: 10, life: 4, explosive: true, splash: 4.8, auth: true, sx: o.x, sz: o.z, mod: 'normal' });
          }
        }
        break;
    }
  }
}

/* ---------------- actions (called each frame by input/AI) ---------------- */
function actorActions(a, inp, dt) {
  const st = a.state;
  // timers
  a.fireCd -= dt; a.bloom = Math.max(0, a.bloom - dt * 5);
  if (st === 'chibi') return chibiActions(a, inp, dt);
  if (st === 'down') return downActions(a, inp, dt);
  if (st !== 'alive') return;
  if (a.frozenT > 0) return;
  if (a.sled) { if (inp.interact || inp.sledExit) { inp.interact = false; exitSled(a); } return; }
  // emote
  if (inp.emote >= 0) { const id = save.eq.emotes[inp.emote]; if (a.isLocal && id) { a.emoteId = id; a.emoteT = id === 'em8' ? 6 : 3.2; netEvent('emo', { a: a.id, e: id }); } inp.emote = -1; }
  // slot switching
  if (inp.slot >= 0 || inp.slotDelta) {
    let ns = inp.slot >= 0 ? inp.slot : a.inv.cur;
    if (inp.slotDelta) { for (let k = 0; k < 6; k++) { ns = (ns + inp.slotDelta + 6) % 6; if (a.inv.slots[ns]) break; } }
    inp.slot = -1; inp.slotDelta = 0;
    if (ns !== a.inv.cur) { a.inv.cur = ns; a.switchT = 0.32; a.reloadT = 0; a.useT = 0; a.anim.swap = 1; a.spin = 0; sfxAt('switch', a, 0.5); a.emoteT = 0; }
  }
  if (a.switchT > 0) { a.switchT -= dt; }
  // board toggle
  if (inp.board) { inp.board = false; toggleBoard(a); }
  // quick heal
  if (inp.heal) { inp.heal = false; quickHeal(a); }
  // item use in progress
  if (a.useT > 0) {
    if (inp.fire && !a.isBot) { /* keep using */ }
    a.useT -= dt;
    if (Math.random() < dt * 6) emit('heal', a.x, a.y, a.z, 1, { col: ITEMS[a.useKey].kind === 'shield' ? 0x5fb6ff : 0x6fe38a });
    if (a.useT <= 0) finishUse(a);
    return;
  }
  // reload
  const s = curSlot(a), wd = s && WEAPONS[s.k] ? WEAPONS[s.k] : null;
  if (a.reloadT > 0) {
    a.reloadT -= dt;
    if (a.reloadT <= 0) {
      const need = wd.mag - s.mag, have = a.inv.ammo[wd.ammo], take = Math.min(need, have);
      s.mag += take; a.inv.ammo[wd.ammo] -= take; sfxAt('reload_done', a, 0.6);
    }
  }
  if (inp.reload) { inp.reload = false; startReload(a); }
  // scoop snow (hold)
  if (inp.scoop && a.onGround && !a.board) {
    const gt = a.gcol ? -1 : a.gtype;
    if (gt === GT.SNOW || gt === GT.ICE) {
      a.scoopT += dt; a.crouch = true;
      if (Math.random() < dt * 10) emit('scoop', a.x - Math.sin(a.yaw) * 0.6, a.y, a.z - Math.cos(a.yaw) * 0.6, 2);
      if (a.scoopT >= 0.6) { a.scoopT = 0; doScoop(a, gt); }
    } else if (a.isLocal && !a._scoopWarn) { a._scoopWarn = 1.2; HUD.msg('ここでは雪をすくえない（雪原か氷の上で）', 'bad'); }
  } else a.scoopT = 0;
  if (a._scoopWarn) a._scoopWarn = Math.max(0, a._scoopWarn - dt);
  // giant snowball charge
  if (inp.giant && a.onGround && !(a.buffs.giantCd > 0)) {
    if (a.giantT <= 0) { if ((a.gcol ? -1 : a.gtype) !== GT.SNOW && (a.gcol ? -1 : a.gtype) !== GT.ICE) { if (a.isLocal && !a._scoopWarn) { a._scoopWarn = 1.2; HUD.msg('巨大雪玉は雪の上で作れる', 'bad'); } } else { a.giantT = 0.01; a.reloadT = 0; } }
    else { a.giantT = Math.min(2.2, a.giantT + dt); if (Math.random() < dt * 12) emit('scoop', a.x - Math.sin(a.yaw) * 0.9, a.y, a.z - Math.cos(a.yaw) * 0.9, 1); }
  } else if (a.giantT > 0) { throwGiant(a); }
  if (a.giantT > 0) return;
  // builds
  if (inp.build) { const k = inp.build; inp.build = null; if (tryBuild(a, k)) { a.emoteT = 0; } }
  // skills
  if (inp.skill) { inp.skill = false; useSkill(a); }
  if (inp.ult) { inp.ult = false; useUlt(a); }
  // interact (chest/loot/sled/revive)
  handleInteract(a, inp, dt);
  // fire
  a.aiming = !!inp.aim && !a.sprinting && a.switchT <= 0 && !!wd;
  if (!s) return;
  if (!wd) { // item in hand
    if (inp.fire && !a.semiLock) { a.semiLock = true; useItemInHand(a, s); }
    if (!inp.fireHeld) a.semiLock = false;
    return;
  }
  if (wd.heat) {
    a.heat = Math.max(0, a.heat - dt * (a.overheat > 0 ? 0.45 : 0.32));
    if (a.overheat > 0) { a.overheat -= dt; if (a.overheat <= 0 && a.isLocal) HUD.msg('冷却完了', ''); }
    if (inp.fireHeld && a.overheat <= 0 && a.switchT <= 0) {
      a.spin = Math.min(1, a.spin + dt / (wd.spin || 0.05));
      if (a.spin >= 1 && a.fireCd <= 0) {
        if (wd.ammo && a.inv.ammo[wd.ammo] <= 0) { emptyClick(a); return; }
        a.fireCd = 1 / wd.rate; if (wd.ammo) a.inv.ammo[wd.ammo]--;
        a.heat += wd.heatRate || 0.0125;
        fireWeapon(a, s, wd);
        if (a.heat >= 1) { a.heat = 1; a.overheat = 2.2; sfxAt('freeze', a, 0.5); if (a.isLocal) HUD.msg('オーバーヒート！', 'bad'); }
      }
    } else a.spin = Math.max(0, a.spin - dt * 1.5);
    return;
  }
  const wantFire = wd.auto ? inp.fireHeld : (inp.fire && !a.semiLock);
  if (!inp.fireHeld) a.semiLock = false;
  if (wantFire && a.switchT <= 0 && a.reloadT <= 0 && a.fireCd <= 0) {
    if (s.mag <= 0) { if (a.inv.ammo[wd.ammo] > 0) startReload(a); else emptyClick(a); a.semiLock = true; return; }
    s.mag--; a.fireCd = 1 / wd.rate; a.semiLock = true; a.emoteT = 0;
    fireWeapon(a, s, wd);
    if (s.mag <= 0 && a.inv.ammo[wd.ammo] > 0) startReload(a);
  }
  inp.fire = false;
}
function emptyClick(a) {
  if (a._emptyT && G.t - a._emptyT < 0.6) return; a._emptyT = G.t;
  sfxAt('empty', a, 0.5);
  if (a.isLocal) HUD.msg('弾がない！ F長押しで地面の雪をすくって補充', 'bad');
}
function startReload(a) {
  const s = curWeapon(a); if (!s) return;
  const d = WEAPONS[s.k]; if (!d.mag || s.mag >= d.mag || a.reloadT > 0) return;
  if (a.inv.ammo[d.ammo] <= 0) { emptyClick(a); return; }
  a.reloadT = d.reload * RARITY[s.r].rel; sfxAt('reload', a, 0.6);
}
function doScoop(a, gt) {
  const A = a.inv.ammo;
  const high = a.y > 32;
  const mod = gt === GT.ICE ? 'ice' : high ? 'powder' : 'normal';
  if (A.snow >= AMMO.snow.max && A.mat >= AMMO.mat.max) { if (a.isLocal) HUD.msg('これ以上持てない', ''); return; }
  A.snow = Math.min(AMMO.snow.max, A.snow + 18); A.mat = Math.min(AMMO.mat.max, A.mat + 12);
  if (gt === GT.ICE) A.ice = Math.min(AMMO.ice.max, A.ice + 3);
  if (mod !== 'normal') { if (a.ammoMod !== mod) a.modN = 0; a.ammoMod = mod; a.modN = Math.min(60, a.modN + 18); }
  a.scoops++;
  sfxAt('scoop', a, 0.7);
  emit('scoop', a.x, a.y, a.z, 6);
  if (a.isLocal) { missionTick('scoop', 1); HUD.pickup(mod === 'normal' ? '雪弾 +18  雪ブロック +12' : AMMO_MODS[mod].name + ' +18（' + AMMO_MODS[mod].desc.split('。')[1] + '）', AMMO_MODS[mod].color); }
}
function throwGiant(a) {
  const size = 0.4 + a.giantT / 2.2 * 1.0;
  const from = muzzleOf(a), dir = aimDir(a, from);
  const sp = 16 + a.giantT * 3;
  spawnProj({ x: from.x, y: from.y, z: from.z, vx: dir.x * sp + a.vx * 0.4, vy: dir.y * sp + 3, vz: dir.z * sp + a.vz * 0.4, type: 'snow', kind: 'giant', owner: a.id, team: a.team, w: 'giant', r: 0, dmg: 30 + size * 40, head: 1, size, grav: 16, life: 6, mod: 'normal', auth: isAuthFor(a), sx: from.x, sz: from.z });
  a.giantT = 0; a.buffs.giantCd = 3.5;
  sfxAt('throw', a, 1, 0.6);
}
function useItemInHand(a, s) {
  const def = ITEMS[s.k];
  if (def.kind === 'throw') {
    const from = muzzleOf(a), dir = aimDir(a, from); const sp = 24;
    spawnProj({ x: from.x, y: from.y + 0.2, z: from.z, vx: dir.x * sp + a.vx * 0.3, vy: dir.y * sp + 4, vz: dir.z * sp + a.vz * 0.3, type: s.k === 'grenade' ? 'grenade' : s.k === 'freeze' ? 'freeze' : s.k === 'firework' ? 'bomb' : 'smoke', kind: 'throw', item: s.k, owner: a.id, team: a.team, w: s.k, r: 0, dmg: 0, head: 1, size: 0.22, grav: 20, life: 5, fuse: s.k === 'grenade' ? 2.0 : 1.4, impactBurst: s.k === 'decoy' || s.k === 'firework', mod: 'normal', auth: isAuthFor(a), sx: from.x, sz: from.z });
    sfxAt('throw', a, 0.8);
    consumeSlot(a, a.inv.cur);
  } else if (def.kind === 'board') toggleBoard(a);
  else startUse(a, s.k);
}
function consumeSlot(a, i) { const s = a.inv.slots[i]; if (!s) return; s.n--; if (s.n <= 0) { a.inv.slots[i] = null; } }
function startUse(a, k) {
  const def = ITEMS[k]; if (!def) return false;
  if (def.kind === 'heal' && a.hp >= a.maxHp && a.temp >= 100) { if (a.isLocal) HUD.msg('HPも体温も満タン', ''); return false; }
  if (def.kind === 'shield' && a.sh >= 100) { if (a.isLocal) HUD.msg('シールドは満タン', ''); return false; }
  a.useKey = k; a.useDur = def.time * (a.cls === 'medic' ? 0.7 : 1); a.useT = a.useDur; a.reloadT = 0;
  sfxAt(def.kind === 'shield' ? 'shield_charge' : 'drink', a, 0.6);
  return true;
}
function finishUse(a) {
  const k = a.useKey, def = ITEMS[k]; a.useKey = null;
  const i = invFindItem(a, k); if (i < 0) return;
  if (def.hp) a.hp = Math.min(a.maxHp, a.hp + def.hp);
  if (def.temp) a.temp = Math.min(100, a.temp + def.temp);
  if (def.sh) a.sh = Math.min(100, a.sh + def.sh);
  if (k === 'warmer') { a.buffs.warmer = 30; a.freeze = 0; }
  if (k === 'cocoa' || k === 'cookie') a.freeze = Math.max(0, a.freeze - 40);
  consumeSlot(a, i);
  sfxAt('heal', a, 0.7);
  emit('heal', a.x, a.y, a.z, 12, { col: def.sh ? 0x5fb6ff : 0x6fe38a });
  if (NET.role === 'guest' && a.isLocal) { NET.healT = performance.now(); netSend('heal', { hp: Math.round(a.hp), sh: Math.round(a.sh), tp: Math.round(a.temp) }); }
}
function quickHeal(a) {
  // choose the best consumable for the situation
  const order = a.sh < 50 && a.hp > 70 ? ['jacket', 'scarf', 'cocoa', 'cookie', 'warmer'] : a.temp < 35 ? ['warmer', 'cocoa', 'cookie', 'scarf', 'jacket'] : ['cocoa', 'cookie', 'scarf', 'jacket', 'warmer'];
  for (const k of order) { const i = invFindItem(a, k); if (i >= 0) { if (startUse(a, k)) return true; } }
  if (a.isLocal) HUD.msg('回復アイテムを持っていない', 'bad');
  return false;
}
function toggleBoard(a) {
  if (a.board) { a.board = false; sfxAt('switch', a, 0.6); return; }
  if (!hasBoard(a)) { if (a.isLocal) HUD.msg('スノーボードを持っていない', 'bad'); return; }
  a.board = true; a.sliding = false; sfxAt('whoosh', a, 0.6);
  if (a.isLocal) HUD.msg('スノーボードに乗った（もう一度で降りる・しゃがみでタック）', '');
}

/* ---------------- interact ---------------- */
function nearestInteract(a) {
  let best = null, bd = 2.6;
  // revive
  for (const b of G.actors) if (b !== a && b.state === 'down' && b.team === a.team) { const d = Math.hypot(b.x - a.x, b.z - a.z); if (d < bd && Math.abs(b.y - a.y) < 2) { bd = d; best = { type: 'revive', t: b }; } }
  if (best) return best;
  bd = 2.4;
  for (const c of G.chests) if (!c.open) { const d = Math.hypot(c.x - a.x, c.z - a.z); if (d < bd && Math.abs(c.y - a.y) < 2) { bd = d; best = { type: 'chest', t: c }; } }
  for (const s of G.supply) if (s.landed && !s.open) { const d = Math.hypot(s.x - a.x, s.z - a.z); if (d < 3 && d < bd + 1) { bd = d; best = { type: 'supply', t: s }; } }
  let lb = 2.2;
  for (const l of G.loot) { if (l.dead) continue; const d = Math.hypot(l.x - a.x, l.z - a.z); if (d < lb && Math.abs(l.y - a.y) < 2.2) { const score = d - (l.kind === 'weapon' ? 0.3 : 0); if (!best || best.type === 'loot' || score < bd) { lb = d; if (!best || best.type !== 'chest' || d < bd - 0.6) best = { type: 'loot', t: l }; } } }
  if (!best) for (const s of G.sleds) if (!s.rider && !s.dead) { const d = Math.hypot(s.x - a.x, s.z - a.z); if (d < 2.8) best = { type: 'sled', t: s }; }
  return best;
}
function handleInteract(a, inp, dt) {
  const it = a.isLocal || a.isBot ? (a._it = nearestInteract(a)) : null;
  if (!it) { a.reviveP = 0; a._holdT = 0; inp.interact = false; return; }
  if (it.type === 'revive') {
    if (inp.interactHeld) {
      const speed = (a.cls === 'medic' ? 2 : 1) * (chibiNear(it.t) ? 1.5 : 1);
      it.t.reviveP += dt / 5 * speed; a._reviving = it.t;
      if (Math.random() < dt * 8) emit('heal', it.t.x, it.t.y, it.t.z, 1);
      if (it.t.reviveP >= 1) { if (hostSide()) reviveActor(it.t, a); else netSend('revive', { t: it.t.id }); it.t.reviveP = 0; }
    } else a._reviving = null;
    inp.interact = false; return;
  }
  if (it.type === 'chest' || it.type === 'supply') {
    if (inp.interactHeld) { a._holdT = (a._holdT || 0) + dt; if (a._holdT > (it.type === 'supply' ? 0.9 : 0.35)) { a._holdT = 0; openChest(it.t, a); } }
    else a._holdT = 0;
    inp.interact = false; return;
  }
  if (it.type === 'loot' && inp.interact) { inp.interact = false; tryPickup(a, it.t, true); return; }
  if (it.type === 'sled' && inp.interact) { inp.interact = false; enterSled(a, it.t); return; }
  inp.interact = false;
}
function chibiNear(t) { return G.actors.some(b => b.state === 'chibi' && b.popT <= 0 && b.team === t.team && Math.hypot(b.x - t.x, b.z - t.z) < 3); }
function downActions(a, inp, dt) {
  a.downT -= dt * (chibiNear(a) ? 0.4 : 1);
  if (a.downT <= 0 && hostSide()) eliminate(a, a.lastHitBy ? G.byId.get(a.lastHitBy) : null, { weapon: 'bleed' });
}
function chibiActions(a, inp, dt) {
  if (a.popT > 0) { a.popT -= dt; if (a.popT <= 0) { emit('puff', a.x, a.y + 0.5, a.z, 10); } return; }
  a.chibiCd -= dt;
  if (inp.fire && a.chibiCd <= 0) {
    a.chibiCd = 5;
    const from = { x: a.x, y: a.y + 0.9, z: a.z }, dir = aimDir(a, from), sp = 42;
    spawnProj({ x: from.x, y: from.y, z: from.z, vx: dir.x * sp, vy: dir.y * sp + 1, vz: dir.z * sp, type: 'snow', kind: 'chibi', owner: a.id, team: a.team, w: 'chibi', r: 0, dmg: 0, head: 1, size: 0.16, grav: 9, life: 2, mod: 'normal', auth: isAuthFor(a), sx: a.x, sz: a.z });
    sfxAt('throw', a, 0.6, 1.4);
  }
  inp.fire = false;
  // help revive downed teammates (slow solo revive)
  if (inp.interactHeld) {
    for (const b of G.actors) if (b.state === 'down' && b.team === a.team && Math.hypot(b.x - a.x, b.z - a.z) < 2.5) {
      b.reviveP += dt / 11; if (Math.random() < dt * 6) emit('heal', b.x, b.y, b.z, 1);
      if (b.reviveP >= 1) { if (hostSide()) reviveActor(b, a); else netSend('revive', { t: b.id }); b.reviveP = 0; }
    }
  }
}

/* ---------------- sleds ---------------- */
function spawnSled(x, z, id) {
  const y = H(x, z);
  const m = meshWithOutline(sledGeo(), R.matToon, R.matOutline); m.position.set(x, y, z); R.scene.add(m);
  const s = { id: id || G.sleds.length + 1, x, y, z, h: Math.random() * TAU, v: 0, hp: 300, rider: null, mesh: m, hitT: 0 };
  G.sleds.push(s); return s;
}
function enterSled(a, s) {
  if (s.rider || s.dead) return;
  s.rider = a; a.sled = s; a.board = false; a.sliding = false; a.crouch = false;
  a.x = s.x; a.z = s.z; a.y = s.y; s.v = 0; sfxAt('build', a, 0.5);
  if (a.isLocal) HUD.msg('ジェットソリ：W加速 / A・D旋回 / Shiftブースト / Eで降りる', '');
  netEvent('sled', { s: s.id, a: a.id, on: 1 });
}
function exitSled(a) {
  const s = a.sled; if (!s) return;
  s.rider = null; a.sled = null; s.v = 0;
  a.x += Math.cos(s.h) * 1.8; a.z -= Math.sin(s.h) * 1.8; a.vy = 4;
  netEvent('sled', { s: s.id, a: a.id, on: 0 });
}
function sledDamage(s, d, a) { s.hp -= d; if (s.hp <= 0 && !s.dead) { s.dead = true; if (s.rider) { const r = s.rider; exitSled(r); if (isAuthFor(r)) dealDamage(r, 20, null, { weapon: 'sled' }); } explode(s.x, s.y + 0.5, s.z, 4, 30, null, { auth: hostSide() }); R.scene.remove(s.mesh); } void a; }
function updateSleds(dt) {
  for (const s of G.sleds) {
    if (s.dead) continue;
    if (!s.rider) { const g = H(s.x, s.z); if (s.y > g) s.y = Math.max(g, s.y - 10 * dt); }
    s.mesh.position.set(s.x, s.y, s.z); s.mesh.rotation.y = s.h + Math.PI;
    terrainNormal(s.x, s.z, _tn); s.mesh.rotation.x = damp(s.mesh.rotation.x, -(_tn.x * Math.sin(s.h) + _tn.z * Math.cos(s.h)) * 0.8, 8, dt);
    if (s.rider && Math.abs(s.v) > 3 && Math.random() < dt * 30) emit('spark', s.x + Math.sin(s.h) * 1.7, s.y + 0.75, s.z + Math.cos(s.h) * 1.7, 1, { col: 0xff9a3c });
  }
}

/* ---------------- class skills ---------------- */
function useSkill(a) {
  const c = CLASSES[a.cls];
  if (a.skillCd > 0) { if (a.isLocal) { HUD.msg('スキル準備中 ' + Math.ceil(a.skillCd) + '秒', 'bad'); sfx('empty'); } return; }
  let ok = true;
  const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw);
  switch (a.cls) {
    case 'elf':
      for (const b of G.actors) if (b.team !== a.team && b.state === 'alive' && Math.hypot(b.x - a.x, b.z - a.z) < 60) { b.revealT = 4; b.revealBy = a.team; }
      emit('ring', a.x, a.y + 1, a.z, 40, { col: 0x6fe38a, speed: 30, life: 1.2 });
      if (NET.role) netEvent('scan', { a: a.id, r: 60, t: 4 });
      break;
    case 'santa': {
      const q = ((Math.round(-a.yaw / (Math.PI / 2)) % 4) + 4) % 4;
      const yawS = -q * Math.PI / 2, bx = a.x - Math.sin(yawS) * 2.8, bz = a.z - Math.cos(yawS) * 2.8;
      addObj({ kind: 'barrier', x: bx, y: groundAt(bx, bz, a.y + 1), z: bz, q, t: 10, team: a.team, owner: a.id, hp: 650 });
      break;
    }
    case 'witch':
      if (G.objs.filter(o => o.kind === 'trap' && o.owner === a.id).length >= 3) { const old = G.objs.find(o => o.kind === 'trap' && o.owner === a.id); removeObj(old); }
      addObj({ kind: 'trap', x: a.x + fx * 1.2, y: groundAt(a.x + fx * 1.2, a.z + fz * 1.2, a.y + 1), z: a.z + fz * 1.2, t: 90, team: a.team, owner: a.id });
      break;
    case 'reindeer': {
      const from = { x: a.x, y: a.y + 1.5, z: a.z }; const dir = aimDir(a, from);
      const h = rayWorld(from.x, from.y, from.z, dir.x * 45, dir.y * 45, dir.z * 45);
      if (!h) { ok = false; if (a.isLocal) HUD.msg('フックが届く場所がない', 'bad'); break; }
      a.buffs.grapple = 1.3; a.grap = { x: h.x, y: h.y, z: h.z }; a.onGround = false; a.vy = 4; a.sliding = false;
      sfxAt('grapple', a, 1);
      break;
    }
    case 'mech': {
      const px = a.x + fx * 2, pz = a.z + fz * 2;
      addObj({ kind: 'turret', x: px, y: groundAt(px, pz, a.y + 1.5), z: pz, t: 25, team: a.team, owner: a.id, hp: 160, hitR: 0.7, hitY: 0.8, cd: 0.5, range: 35 });
      break;
    }
    case 'medic': a.buffs.aura = 6; break;
  }
  if (!ok) return;
  a.skillCd = c.skill.cd; a.skillsUsed++;
  sfxAt('skill', a, 0.9);
  if (a.isLocal) { missionTick('skills', 1); HUD.msg(c.skill.name + '！', 'good'); }
}
function useUlt(a) {
  const c = CLASSES[a.cls];
  if (a.ult < c.ult.charge) { if (a.isLocal) { HUD.msg('アルティメット チャージ中 ' + Math.floor(a.ult / c.ult.charge * 100) + '%', 'bad'); sfx('empty'); } return; }
  const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw);
  const ap = a.aimPoint || { x: a.x + fx * 30, y: a.y, z: a.z + fz * 30 };
  let tx = ap.x, tz = ap.z; const dd = Math.hypot(tx - a.x, tz - a.z); if (dd > 80) { tx = a.x + (tx - a.x) / dd * 80; tz = a.z + (tz - a.z) / dd * 80; }
  switch (a.cls) {
    case 'elf':
      for (const b of G.actors) if (b.team !== a.team && b.state === 'alive' && Math.hypot(b.x - a.x, b.z - a.z) < 120) { b.revealT = 8; b.revealBy = a.team; }
      for (const b of G.actors) if (b.team === a.team && Math.hypot(b.x - a.x, b.z - a.z) < 30) b.buffs.speed = 8;
      emit('ring', a.x, a.y + 1, a.z, 60, { col: 0xffd23f, speed: 45, life: 1.5 });
      if (NET.role) netEvent('scan', { a: a.id, r: 120, t: 8 });
      break;
    case 'santa': addObj({ kind: 'strike', x: tx, y: H(tx, tz), z: tz, t: 4, team: a.team, owner: a.id }); break;
    case 'witch': addObj({ kind: 'domain', x: tx, y: H(tx, tz), z: tz, r: 14, t: 8, team: a.team, owner: a.id }); break;
    case 'reindeer': a.buffs.stampede = 6; break;
    case 'mech': {
      for (let q = 0; q < 4; q++) { const ang = q * Math.PI / 2; const x = a.x - Math.sin(ang) * 3.4, z = a.z - Math.cos(ang) * 3.4; const id = a.id * 10000 + (++a.builds % 10000); createBuild({ id, kind: 'wall', owner: a.id, team: a.team, x, y: groundAt(x, z, a.y + 1), z, q, mech: true }); if (NET.role) netEvent('build', { id, kind: 'wall', o: a.id, tm: a.team, x: r2(x), y: r2(a.y), z: r2(z), q, m: 1 }); }
      addObj({ kind: 'turret', big: true, x: a.x + fx * 1.2, y: a.y, z: a.z + fz * 1.2, t: 25, team: a.team, owner: a.id, hp: 320, hitR: 0.9, hitY: 1, cd: 0.6, range: 45 });
      break;
    }
    case 'medic': addObj({ kind: 'spring', x: a.x, y: a.y, z: a.z, r: 7, t: 12, team: a.team, owner: a.id }); break;
  }
  a.ult = 0;
  sfxAt('ult', a, 1);
  if (a.isLocal) { HUD.big(c.ult.name, '', 'ult'); addShake(0.25); }
}
/* per-frame status for every actor (timers, storm cold, warmth) */
function actorStatus(a, dt) {
  for (const k in a.buffs) { if (typeof a.buffs[k] === 'number' && k !== 'slowAmt') { a.buffs[k] -= dt; if (a.buffs[k] <= 0) delete a.buffs[k]; } }
  a.skillCd = Math.max(0, a.skillCd - dt);
  if (a.state === 'alive') {
    const c = CLASSES[a.cls];
    const was = a.ult >= c.ult.charge;
    a.ult = Math.min(c.ult.charge, a.ult + dt * 0.9);
    if (!was && a.ult >= c.ult.charge && a.isLocal) { sfx('ult_ready'); HUD.msg('アルティメット準備完了（Z）', 'good'); }
  }
  if (a.revealT > 0) a.revealT -= dt;
  if (a.blindT > 0) a.blindT -= dt;
  if (a.emoteT > 0) a.emoteT -= dt;
  // frozen (snowman)
  if (a.frozenT > 0) { a.frozenT -= dt; if (a.frozenT <= 0) { a.frozenT = 0; a.freeze = 30; emit('puff', a.x, a.y + 1, a.z, 18, { size: 0.3 }); sfxAt('buildbreak', a, 0.6); } }
  else if (G.t - a.lastHitT > 2) a.freeze = Math.max(0, a.freeze - dt * 7);
  // warmth: bonfires, fireplaces, hot spring
  let warm = 0;
  for (const w of G.warm) if (sq(a.x - w.x) + sq(a.z - w.z) < w.r * w.r && Math.abs(a.y - w.y) < 3) warm = Math.max(warm, w.power || 1);
  if (a.buffs.warmer > 0) warm = Math.max(warm, 0.3);
  if (warm > 0 && a.state === 'alive') { a.temp = Math.min(100, a.temp + 18 * warm * dt); a.freeze = Math.max(0, a.freeze - 45 * warm * dt); if (warm >= 1 && a.hp < a.maxHp && a.hp > 0) a.hp = Math.min(a.maxHp, a.hp + 2 * dt); a.warmNow = true; } else a.warmNow = false;
  // medic aura
  if (a.buffs.aura > 0) { for (const b of G.actors) if (b.team === a.team && b.state === 'alive' && Math.hypot(b.x - a.x, b.z - a.z) < 8) { b.hp = Math.min(b.maxHp, b.hp + 8 * dt); b.temp = Math.min(100, b.temp + 6 * dt); if (Math.random() < dt * 3) emit('heal', b.x, b.y, b.z, 1); } }
  // grapple pull
  if (a.buffs.grapple > 0 && a.grap) {
    const dx = a.grap.x - a.x, dy = a.grap.y - a.y - 0.5, dz = a.grap.z - a.z, d = Math.hypot(dx, dy, dz);
    if (d < 2) { delete a.buffs.grapple; a.vy = 6; }
    else { a.vx = dx / d * 30; a.vy = dy / d * 30 + 2; a.vz = dz / d * 30; }
  } else if (a.grap && !(a.buffs.grapple > 0)) a.grap = null;
  // stampede ram
  if (a.buffs.stampede > 0 && a.state === 'alive') {
    if (Math.random() < dt * 20) emit('drift', a.x, a.y, a.z, 2, { vx: a.vx, vz: a.vz });
    for (const b of G.actors) {
      if (b === a || b.state !== 'alive' || sameTeam(a, b) || b.buffs.rammed > 0) continue;
      if (sq(b.x - a.x) + sq(b.z - a.z) < 2.2 && Math.abs(b.y - a.y) < 1.8) { b.buffs.rammed = 1; const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw); if (isAuthFor(a)) dealDamage(b, 30, a, { weapon: 'stampede', kx: fx * 16, kz: fz * 16, ky: 8 }); sfx('explode', b, 0.5, 1.8); }
    }
  }
}
