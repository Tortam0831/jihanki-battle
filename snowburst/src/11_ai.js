/* ===================================================================
   AI bots
   =================================================================== */
const BOT_DIFF = {
  easy: { react: 0.62, err: 7.5, turn: 4.5, spread: 2.2, view: 70, fov: 0.45, build: 0.15, jump: 0.05 },
  normal: { react: 0.36, err: 4.2, turn: 7.5, spread: 1.0, view: 95, fov: 0.25, build: 0.45, jump: 0.15 },
  hard: { react: 0.2, err: 2.2, turn: 12, spread: 0.3, view: 125, fov: 0.0, build: 0.8, jump: 0.3 },
};
const BOT_NAMES = ['ゆきんこ', 'しろくま隊', 'こたつ番長', 'みかん王', 'ふぶきちゃん', 'つらら丸', 'もちもち', 'あられ', 'かまくら職人', 'ゆきだるマン', 'ペンギン先輩', 'スノウ', 'ほっかいろ', 'とうふ', '雪原の狼', 'ポーラー', 'ブリザ', 'しろっぷ', 'ゆずレモン', 'こおり鬼', 'ふゆやすみ', 'ちくわ', 'てぶくろ', 'Frostbyte', 'MittenKing', 'cocoa_77', 'PineCone', 'JingleJin', 'Glacier_K', 'flurry', 'Icicle99', 'SleighRide', 'Tundra', 'Blizzrd', 'HollyJolly', 'Comet_x', 'Aurora', 'yuki_0213', 'kuma', 'mochi_mochi', 'Shiro', 'hiyori', 'tsurara', 'snowpea', 'Kotatsu', 'Northpole', 'Marsh', 'GingerSnap', 'polarbear', 'Hailstone'];
const PREF_DIST = { pistol: 16, ar: 26, smg: 11, shotgun: 6, dmr: 42, sniper: 70, minigun: 20, launcher: 26, torch: 5 };

function newBrain(a) {
  const d = BOT_DIFF[a.diff] || BOT_DIFF.normal;
  return { d, state: 'loot', think: Math.random() * 0.2, target: null, seenT: 0, lostT: 9, goal: null, goalT: 0, strafe: 1, strafeT: 0, err: { x: 0, y: 0, z: 0 }, errT: 0, stuckT: 0, lastPos: { x: 0, z: 0 }, detour: 0, detourYaw: 0, buildCd: 2, nadeCd: 4, healCd: 0, skillT: rand(3, 8), lootCd: 0, claim: null, reactT: 0, hurtT: -9, hurtBy: null, drop: null, heard: null, crouchT: 0, wander: null, fooled: null };
}
function botName(rng, used) { for (let i = 0; i < 40; i++) { const n = rng.p(BOT_NAMES); if (!used.has(n)) { used.add(n); return n; } } return 'BOT' + rng.i(100, 999); }
function aiOnHurt(a, src) { const b = a.ai; if (!b) return; b.hurtT = G.t; if (src && src !== a && !sameTeam(a, src)) { b.hurtBy = src; if (!b.target || b.target.state !== 'alive') { b.target = src; b.reactT = b.d.react * 0.6; } } }
function noteGunshot(a) { for (const b of G.actors) if (b.ai && b !== a && !sameTeam(a, b) && sq(b.x - a.x) + sq(b.z - a.z) < 3600) b.ai.heard = { x: a.x, z: a.z, t: G.t, who: a }; }

function canSee(a, b, maxD) {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
  if (d > maxD) return false;
  if (b.revealT > 0 && b.revealBy === a.team) return true;
  if (d > 14) { const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw); if ((dx * fx + dz * fz) / d < a.ai.d.fov - 0.2) return false; }
  const ey = a.y + 1.5, ty = b.y + (b.crouch ? 1.0 : 1.4);
  if (smokeBlocks(a.x, ey, a.z, b.x, ty, b.z)) return false;
  return losClear(a.x, ey, a.z, b.x, ty, b.z);
}

function botUpdate(a, dt) {
  const B = a.ai, inp = a.in;
  inp.mx = 0; inp.mz = 0; inp.fire = false; inp.fireHeld = false; inp.aim = false; inp.sprint = false; inp.crouch = false; inp.interactHeld = false; inp.scoop = false; inp.giant = false;
  if (a.state === 'sky' || a.state === 'out') return;
  B.think -= dt; B.strafeT -= dt; B.buildCd -= dt; B.nadeCd -= dt; B.lootCd -= dt; B.skillT -= dt; B.reactT -= dt; B.crouchT -= dt;
  if (a.state === 'fall' || a.state === 'glide') return botDrop(a, dt);
  if (a.state === 'chibi') return botChibi(a, dt);
  if (a.state === 'down') return botDowned(a, dt);
  if (a.frozenT > 0) { if (Math.random() < dt * 6) inp.jump = true; return; }
  if (B.think <= 0) { B.think = 0.16 + Math.random() * 0.08; botThink(a); }
  // ---- act ----
  const T = B.target;
  if (T && (T.state === 'alive' || T.isDecoy) && B.seenT > 0) botFight(a, T, dt);
  else {
    if (a.sled) { botDriveTo(a, B.goal, dt); return; }
    botNavigate(a, B.goal, dt, B.state === 'rotate' || B.state === 'hunt');
    // look where going (with slight scan)
    if (B.goal) { const yawT = Math.atan2(-(B.goal.x - a.x), -(B.goal.z - a.z)); a.yaw = dampAng(a.yaw, yawT + Math.sin(G.t * 0.7 + a.id) * 0.25, 4, dt); a.pitch = damp(a.pitch, 0, 3, dt); }
    if (B.state === 'heal' && a.useT <= 0) { if (!quickHeal(a)) B.state = 'loot'; }
    if (B.state === 'scoop') inp.scoop = true;
    if (B.state === 'revive') inp.interactHeld = true;
    // reload when calm
    const s = curWeapon(a); if (s && WEAPONS[s.k].mag && s.mag < WEAPONS[s.k].mag * 0.5 && a.reloadT <= 0 && Math.random() < dt * 2) inp.reload = true;
  }
  a.aimPoint = aimPointFromView(a);
}
function aimPointFromView(a) {
  const cp = Math.cos(a.pitch), ey = a.y + 1.4;
  return { x: a.x - Math.sin(a.yaw) * cp * 60, y: ey + Math.sin(a.pitch) * 60, z: a.z - Math.cos(a.yaw) * cp * 60 };
}
/* decision making (low frequency) */
function botThink(a) {
  const B = a.ai, d = B.d;
  // targets
  let best = null, bs = Infinity;
  for (const b of G.actors) {
    if (b === a || b.state !== 'alive' || sameTeam(a, b)) continue;
    const dd = Math.hypot(b.x - a.x, b.z - a.z); if (dd > d.view + 20) continue;
    let score = dd - (b === B.hurtBy && G.t - B.hurtT < 4 ? 40 : 0) - (b.wanted ? 25 : 0) - (b === B.target ? 15 : 0) - (b.frozenT > 0 ? 20 : 0);
    if (score >= bs) continue;
    if (!canSee(a, b, d.view)) continue;
    bs = score; best = b;
  }
  // decoys fool bots
  if (!best) for (const o of G.objs) if (o.kind === 'decoy' && o.team !== a.team && Math.hypot(o.x - a.x, o.z - a.z) < 45 && Math.random() < 0.6) { best = { x: o.x, y: o.y, z: o.z, vx: 0, vz: 0, state: 'alive', isDecoy: true, crouch: false, obj: o }; break; }
  if (best) { if (B.target !== best) { B.reactT = d.react * (a.blindT > 0 ? 2 : 1); } B.target = best; B.seenT = 1.2; B.lastSeen = { x: best.x, y: best.y, z: best.z }; }
  else { B.seenT -= 0.2; if (B.seenT <= 0 && B.target) { B.lost = B.lastSeen; B.target = null; } }
  // boss mode
  if (G.boss && G.boss.hp > 0) {
    const bo = G.boss, dd = Math.hypot(bo.x - a.x, bo.z - a.z);
    let mn = null, md = 30; for (const m of G.minions) if (m.hp > 0) { const q = Math.hypot(m.x - a.x, m.z - a.z); if (q < md) { md = q; mn = m; } }
    const tgt = mn || bo;
    B.target = { x: tgt.x, y: tgt.y + (tgt === bo ? 4 : 0.3), z: tgt.z, vx: 0, vz: 0, state: 'alive', isDecoy: true, crouch: false, boss: tgt === bo };
    B.seenT = 1; B.goal = { x: bo.x + Math.sin(a.id * 1.7) * 22, z: bo.z + Math.cos(a.id * 1.7) * 22 };
    if (dd < 14) B.goal = { x: a.x + (a.x - bo.x), z: a.z + (a.z - bo.z) };
    B.state = 'fight';
  }
  // -------- non-combat priorities --------
  const st = G.storm;
  const sx = st ? st.x : 0, sz = st ? st.z : 0, sr = st ? st.r : 999;
  const outside = st && Math.hypot(a.x - sx, a.z - sz) > sr - 8;
  const nextOut = st && Math.hypot(a.x - st.nx, a.z - st.nz) > st.nr - 6;
  const urgent = outside || (nextOut && st.phaseT < 30 && st.shrinking === false) || (nextOut && st.shrinking);
  const hasWeapon = a.inv.slots.some(s => s && WEAPONS[s.k] && (ammoOf(a, s) > 0 || s.mag > 0));
  // teammates down: revive
  if (!B.target || B.seenT <= 0) {
    const down = G.actors.find(b => b !== a && b.team === a.team && b.state === 'down' && Math.hypot(b.x - a.x, b.z - a.z) < 60);
    if (down && G.mode.team > 1) { B.goal = { x: down.x, z: down.z }; B.state = Math.hypot(down.x - a.x, down.z - a.z) < 2 ? 'revive' : 'move'; return; }
  }
  if (B.seenT > 0 && B.target) { B.state = 'fight'; return; }
  // heal when hurt and calm
  if ((a.hp < a.maxHp * 0.6 || (a.sh < 40 && invFindItem(a, 'scarf') >= 0) || a.temp < 30) && G.t - B.hurtT > 2 && a.inv.slots.some(s => s && ITEMS[s.k] && ITEMS[s.k].kind !== 'throw' && ITEMS[s.k].kind !== 'board')) { B.state = 'heal'; return; }
  if (G.mode.br && urgent) { B.state = 'rotate'; const tx = st.nx, tz = st.nz; const ang = Math.atan2(a.z - tz, a.x - tx); const rr = Math.max(0, st.nr * 0.5); B.goal = { x: tx + Math.cos(ang) * rr, z: tz + Math.sin(ang) * rr }; botMaybeSled(a); return; }
  // snow ammo low: scoop
  const s = curWeapon(a);
  if (s && WEAPONS[s.k].ammo === 'snow' && a.inv.ammo.snow < 25 && (a.gtype === GT.SNOW || a.gtype === GT.ICE) && !a.gcol) { B.state = 'scoop'; B.goal = null; return; }
  if (a.inv.ammo.mat < 30 && Math.random() < 0.15 && (a.gtype === GT.SNOW) && !a.gcol) { B.state = 'scoop'; B.goal = null; return; }
  // wanted player hunting
  if (G.wanted && G.wanted !== a && !sameTeam(a, G.wanted) && G.wanted.state === 'alive' && Math.hypot(G.wanted.x - a.x, G.wanted.z - a.z) < 150 && hasWeapon) { B.state = 'hunt'; B.goal = { x: G.wanted.x, z: G.wanted.z }; return; }
  // heard shots
  if (B.heard && G.t - B.heard.t < 4 && hasWeapon && a.hp > 50 && Math.random() < 0.7) { B.state = 'hunt'; B.goal = { x: B.heard.x, z: B.heard.z }; return; }
  if (B.lost && hasWeapon && Math.random() < 0.5) { B.state = 'hunt'; B.goal = { x: B.lost.x, z: B.lost.z }; B.lost = null; return; }
  // supply drop
  const sup = G.supply.find(q => q.landed && !q.open && Math.hypot(q.x - a.x, q.z - a.z) < 120);
  if (sup && hasWeapon) { B.state = 'loot'; B.goal = { x: sup.x, z: sup.z }; B.claim = sup; return; }
  // follow team leader in team modes when idle and nothing to loot
  // loot
  const lg = findLootGoal(a);
  if (lg) { B.state = 'loot'; B.goal = lg; return; }
  // objectives
  if (G.mode.key === 'zone') { const cp = pickCapGoal(a); if (cp) { B.state = 'move'; B.goal = cp; return; } }
  if (!G.mode.br && !G.mode.pve) { let nb = null, nd = 1e9; for (const b of G.actors) if (b.state === 'alive' && !sameTeam(a, b)) { const q = Math.hypot(b.x - a.x, b.z - a.z); if (q < nd) { nd = q; nb = b; } } if (nb) { B.state = 'hunt'; B.goal = { x: nb.x, z: nb.z }; return; } }
  // wander toward next circle center
  if (!B.wander || Math.hypot(B.wander.x - a.x, B.wander.z - a.z) < 6 || Math.random() < 0.02) {
    const cx = st ? st.nx : 0, cz = st ? st.nz : 0, rr = st ? st.nr * 0.8 : 120;
    const an = Math.random() * TAU, q = Math.random() * rr; B.wander = { x: cx + Math.cos(an) * q, z: cz + Math.sin(an) * q };
  }
  B.state = 'move'; B.goal = B.wander;
}
function findLootGoal(a) {
  const B = a.ai;
  if (B.claim && !B.claim.dead && !B.claim.open && Math.hypot(B.claim.x - a.x, B.claim.z - a.z) < 50) return B.claim;
  B.claim = null;
  const need = botNeeds(a);
  let best = null, bd = 42;
  for (const c of G.chests) { if (c.open) continue; const d = Math.hypot(c.x - a.x, c.z - a.z) * 0.8; if (d < bd) { bd = d; best = c; } }
  for (const l of G.loot) {
    if (l.dead) continue;
    let w = 1;
    if (l.kind === 'weapon') { if (!need.weapon && !(l.r > need.bestR)) continue; w = 0.7; }
    else if (l.kind === 'ammo') { if (!need.ammo[l.k]) continue; }
    else if (l.kind === 'item') { if (!need.items) continue; w = 1.1; }
    const d = Math.hypot(l.x - a.x, l.z - a.z) * w; if (d < bd) { bd = d; best = l; }
  }
  B.claim = best;
  return best;
}
function botNeeds(a) {
  const ws = a.inv.slots.filter(s => s && WEAPONS[s.k]);
  const ammo = {}; for (const s of ws) { const am = WEAPONS[s.k].ammo; if (am && a.inv.ammo[am] < AMMO[am].pick * 2) ammo[am] = true; }
  if (a.inv.ammo.mat < 80) ammo.mat = true;
  return { weapon: ws.length < 2, bestR: Math.min(...ws.map(s => s.r), 9), ammo, items: invFree(a) >= 0 };
}
function pickCapGoal(a) {
  let best = null, bd = 1e9;
  for (const c of G.caps) { const mine = c.owner === a.team; const d = Math.hypot(c.x - a.x, c.z - a.z) + (mine ? 120 : 0) + (a.id % 3) * 20; if (d < bd) { bd = d; best = c; } }
  if (!best) return null;
  const an = (a.id * 2.3) % TAU; return { x: best.x + Math.cos(an) * 4, z: best.z + Math.sin(an) * 4 };
}
function botMaybeSled(a) {
  if (a.sled) return;
  for (const s of G.sleds) if (!s.rider && !s.dead && Math.hypot(s.x - a.x, s.z - a.z) < 12) { a.ai.goal = { x: s.x, z: s.z }; if (Math.hypot(s.x - a.x, s.z - a.z) < 2.5) enterSled(a, s); return; }
}

/* steering toward a goal with obstacle avoidance */
function botNavigate(a, goal, dt, hurry) {
  const B = a.ai, inp = a.in;
  if (!goal) { B.stuckT = 0; return; }
  const dx = goal.x - a.x, dz = goal.z - a.z, dist = Math.hypot(dx, dz);
  // reached
  if (dist < 1.4) {
    if (goal.open === false && goal.mesh) inp.interactHeld = true; // chest
    else if (goal.kind && goal.id && !goal.dead) inp.interact = true;
    if (goal.landed && !goal.open) inp.interactHeld = true;
    return;
  }
  if (dist < 2.2 && (goal.mesh || goal.landed)) inp.interactHeld = true;
  let yawT = Math.atan2(-dx, -dz);
  // detour when stuck
  if (B.detour > 0) { B.detour -= dt; yawT = B.detourYaw; }
  else {
    // feelers
    const ok = ang => { const fx = -Math.sin(ang), fz = -Math.cos(ang); const h = rayWorld(a.x, a.y + 0.9, a.z, fx * 3, 0, fz * 3, { noTerrain: true }); return !h; };
    if (!ok(yawT)) { for (const off of [0.5, -0.5, 1.0, -1.0, 1.5, -1.5, 2.2, -2.2]) { if (ok(yawT + off * (B.strafe || 1))) { yawT += off * (B.strafe || 1); break; } } }
  }
  // movement: convert world dir into local input relative to current yaw
  const rel = wrapAng(yawT - a.yaw);
  inp.mz = Math.cos(rel); inp.mx = -Math.sin(rel);
  if (!B.target) a.yaw = dampAng(a.yaw, yawT, 5, dt);
  inp.sprint = true;
  // stuck detection
  B.stuckT += dt;
  if (B.stuckT > 0.9) {
    const moved = Math.hypot(a.x - B.lastPos.x, a.z - B.lastPos.z);
    if (moved < 1.2) { inp.jump = true; B.stuckN = (B.stuckN || 0) + 1; if (B.stuckN >= 2) { B.detour = rand(0.8, 1.8); B.detourYaw = yawT + (Math.random() < 0.5 ? 1 : -1) * rand(1.2, 2.4); B.stuckN = 0; } }
    else B.stuckN = 0;
    B.lastPos.x = a.x; B.lastPos.z = a.z; B.stuckT = 0;
  }
  // slope sliding for fun / speed
  if (hurry && a.onGround && Math.hypot(a.vx, a.vz) > 7 && Math.random() < dt * 0.4) inp.crouch = true;
  // use board when available and travelling far
  if (hasBoard(a) && !a.board && dist > 60 && Math.random() < dt * 0.5) inp.board = true;
  if (a.board && dist < 25) inp.board = true;
}
function botDriveTo(a, goal, dt) {
  const inp = a.in, s = a.sled;
  if (!goal || Math.hypot(goal.x - a.x, goal.z - a.z) < 15) { inp.sledExit = true; return; }
  const yawT = Math.atan2(-(goal.x - a.x), -(goal.z - a.z));
  const rel = wrapAng(yawT - s.h);
  inp.mx = clamp(-rel * 2, -1, 1); inp.mz = Math.abs(rel) < 1.6 ? 1 : 0.3; inp.sprint = true;
  a.yaw = dampAng(a.yaw, s.h, 6, dt);
}
/* fighting */
function botFight(a, T, dt) {
  const B = a.ai, inp = a.in, d = B.d;
  const dx = T.x - a.x, dz = T.z - a.z, dist = Math.hypot(dx, dz);
  // choose weapon for range
  botChooseWeapon(a, dist);
  const s = curSlot(a), wd = s && WEAPONS[s.k];
  // aim with lead and drop compensation
  const sp = wd ? wd.speed : 60, tt = dist / sp;
  let tx = T.x + (T.vx || 0) * tt, tz = T.z + (T.vz || 0) * tt;
  let ty = T.y + (T.crouch ? 0.95 : 1.25) + (wd ? 0.5 * wd.grav * tt * tt : 0);
  if (T.boss) ty = T.y + 3;
  B.errT -= dt;
  if (B.errT <= 0) { B.errT = rand(0.3, 0.7); const e = (d.err + (a.blindT > 0 ? 10 : 0)) * DEG * dist * (a.aiming ? 0.7 : 1); B.errTo = { x: rand(-e, e), y: rand(-e, e) * 0.6, z: rand(-e, e) }; }
  if (B.errTo) { B.err.x = damp(B.err.x, B.errTo.x, 3, dt); B.err.y = damp(B.err.y, B.errTo.y, 3, dt); B.err.z = damp(B.err.z, B.errTo.z, 3, dt); }
  tx += B.err.x; ty += B.err.y; tz += B.err.z;
  const ex = a.x, ey = a.y + 1.4, ez = a.z;
  const yawT = Math.atan2(-(tx - ex), -(tz - ez)), pitT = Math.atan2(ty - ey, Math.hypot(tx - ex, tz - ez));
  a.yaw = dampAng(a.yaw, yawT, d.turn, dt); a.pitch = damp(a.pitch, pitT, d.turn, dt);
  const aimErr = Math.abs(wrapAng(yawT - a.yaw)) + Math.abs(pitT - a.pitch);
  // movement: keep preferred range and strafe
  const pref = wd ? PREF_DIST[s.k] || 20 : 12;
  if (B.strafeT <= 0) { B.strafeT = rand(0.5, 1.4); B.strafe = Math.random() < 0.5 ? -1 : 1; if (Math.random() < d.jump && dist < 30) inp.jump = true; }
  let mz = dist > pref * 1.3 ? 1 : dist < pref * 0.6 ? -0.8 : 0;
  inp.mz = mz; inp.mx = B.strafe * (a.hp < 50 ? 1 : 0.8);
  if (G.boss && T.boss) { const g = B.goal; if (g) { const rel = wrapAng(Math.atan2(-(g.x - a.x), -(g.z - a.z)) - a.yaw); inp.mz = Math.cos(rel); inp.mx = -Math.sin(rel) * 0.6 + B.strafe * 0.5; } if (G.boss.slamWarn && dist < 18) inp.jump = true; }
  // aiming / firing
  if (wd) {
    inp.aim = dist > 18 && !wd.pellets;
    const thr = clamp(1.6 / Math.max(dist, 1), 0.03, 0.35) + (wd.pellets ? 0.1 : 0);
    if (B.reactT <= 0 && aimErr < thr && (dist < (wd.fall ? wd.fall[1] * 1.3 : 90) || s.k === 'sniper' || s.k === 'dmr')) { inp.fire = true; inp.fireHeld = true; }
    if (wd.mag && s.mag === 0 && a.inv.ammo[wd.ammo] <= 0) { // no ammo: scoop or switch
      if (!botChooseWeapon(a, dist, true)) { a.ai.state = 'scoop'; inp.scoop = true; }
    }
  } else if (s && ITEMS[s.k] && ITEMS[s.k].kind === 'throw') { if (B.reactT <= 0 && aimErr < 0.2) inp.fire = true; }
  // crouch while sniping
  if ((s && (s.k === 'sniper' || s.k === 'dmr')) && dist > 40 && B.crouchT <= 0) { inp.crouch = Math.random() < 0.5; B.crouchT = 1.2; }
  // defensive build when hurt
  if (G.t - B.hurtT < 0.6 && B.buildCd <= 0 && a.inv.ammo.mat >= 20 && dist > 10 && Math.random() < d.build) {
    const keep = a.yaw; a.yaw = yawT; tryBuild(a, Math.random() < 0.25 ? 'kamakura' : 'wall'); a.yaw = keep; B.buildCd = rand(4, 8);
  }
  // grenade at target behind cover
  if (B.nadeCd <= 0 && dist < 28 && dist > 8) {
    const gi = ['grenade', 'freeze', 'firework'].map(k => invFindItem(a, k)).find(i => i >= 0);
    const behindCover = T.isDecoy ? false : !losClear(a.x, a.y + 1.5, a.z, T.x, T.y + 1.2, T.z, true);
    const nearBuild = G.builds.some(b => b.team !== a.team && Math.hypot(b.x - T.x, b.z - T.z) < 5);
    if (gi != null && gi >= 0 && (behindCover || nearBuild || Math.random() < 0.15)) { const cur = a.inv.cur; a.inv.cur = gi; a.pitch = Math.min(0.6, pitT + 0.18 + dist * 0.008); useItemInHand(a, a.inv.slots[gi]); a.inv.cur = cur; B.nadeCd = rand(6, 12); }
    else B.nadeCd = 2;
  }
  // giant snowball occasionally at close-mid range
  if (dist > 6 && dist < 18 && !(a.buffs.giantCd > 0) && Math.random() < dt * 0.15 && a.gtype === GT.SNOW && !a.gcol) { B.giantHold = rand(0.6, 1.6); }
  if (B.giantHold > 0) { B.giantHold -= dt; inp.giant = true; inp.fire = false; inp.fireHeld = false; }
  // skills
  if (B.skillT <= 0 && a.skillCd <= 0) { B.skillT = rand(4, 10); if (a.cls !== 'reindeer' || dist > 25) inp.skill = true; }
  if (a.ult >= CLASSES[a.cls].ult.charge && dist < 50 && Math.random() < dt * 0.6) { a.aimPoint = { x: T.x, y: T.y, z: T.z }; inp.ult = true; }
  // heal mid fight if low and target far
  if (a.hp < 35 && dist > 25 && a.useT <= 0 && Math.random() < dt * 2) inp.heal = true;
  // keep aim point consistent
  void ex; void ez;
}
function botChooseWeapon(a, dist, exclCur) {
  let best = -1, bs = -1e9;
  a.inv.slots.forEach((s, i) => {
    if (!s || !WEAPONS[s.k]) return;
    if (exclCur && i === a.inv.cur) return;
    const d = WEAPONS[s.k]; if (d.mag && s.mag <= 0 && a.inv.ammo[d.ammo] <= 0) return;
    if (d.heat && d.ammo && a.inv.ammo[d.ammo] <= 0) return;
    const pref = PREF_DIST[s.k] || 20;
    let sc = 100 - Math.abs(dist - pref) * 1.5 + s.r * 8 + (d.dmg * d.rate) * 0.2;
    if (s.k === 'launcher' && dist < 7) sc -= 200;
    if (s.k === 'sniper' && dist < 15) sc -= 80;
    if (s.k === 'torch' && dist > 10) sc -= 200;
    if (sc > bs) { bs = sc; best = i; }
  });
  if (best >= 0 && best !== a.inv.cur && a.switchT <= 0 && a.reloadT <= 0) { a.in.slot = best; return true; }
  return best >= 0;
}
/* sky drop steering */
function botDrop(a, dt) {
  const B = a.ai, inp = a.in, g = B.drop;
  if (!g) { inp.mz = 0; return; }
  const dx = g.x - a.x, dz = g.z - a.z, d = Math.hypot(dx, dz);
  a.yaw = dampAng(a.yaw, Math.atan2(-dx, -dz), 4, dt);
  inp.mz = d > 4 ? 1 : 0;
  a.pitch = d > 120 && a.state === 'fall' ? -0.8 : 0;
}
function botDowned(a, dt) {
  const inp = a.in;
  const mate = G.actors.find(b => b !== a && b.team === a.team && b.state === 'alive');
  if (mate) { const yawT = Math.atan2(-(mate.x - a.x), -(mate.z - a.z)); a.yaw = dampAng(a.yaw, yawT, 4, dt); inp.mz = Math.hypot(mate.x - a.x, mate.z - a.z) > 2 ? 1 : 0; }
}
function botChibi(a, dt) {
  const B = a.ai, inp = a.in;
  if (a.popT > 0) return;
  B.think -= 0;
  // help downed teammates first
  const down = G.actors.find(b => b.state === 'down' && b.team === a.team);
  let goal = null;
  if (down) { goal = down; if (Math.hypot(down.x - a.x, down.z - a.z) < 2) { inp.interactHeld = true; return; } }
  if (!goal) {
    if (!B.chibiT || B.chibiT.state !== 'alive' || Math.random() < dt * 0.1) {
      let nb = null, nd = 70; for (const b of G.actors) if (b.state === 'alive' && !sameTeam(a, b)) { const q = Math.hypot(b.x - a.x, b.z - a.z); if (q < nd) { nd = q; nb = b; } }
      B.chibiT = nb;
    }
    if (B.chibiT) { const T = B.chibiT, d = Math.hypot(T.x - a.x, T.z - a.z); goal = d > 14 ? T : null;
      if (d < 24) { const yawT = Math.atan2(-(T.x - a.x), -(T.z - a.z)), pitT = Math.atan2(T.y + 1.6 - a.y - 0.9 + d * 0.06, d); a.yaw = dampAng(a.yaw, yawT, 6, dt); a.pitch = damp(a.pitch, pitT, 6, dt); if (a.chibiCd <= 0 && Math.abs(wrapAng(yawT - a.yaw)) < 0.12 && Math.random() < dt * 0.6) inp.fire = true; inp.mx = Math.sin(G.t + a.id); }
    }
  }
  if (goal) { const yawT = Math.atan2(-(goal.x - a.x), -(goal.z - a.z)); const rel = wrapAng(yawT - a.yaw); inp.mz = Math.cos(rel); inp.mx = -Math.sin(rel); if (!B.chibiT) a.yaw = dampAng(a.yaw, yawT, 5, dt); }
  a.aimPoint = aimPointFromView(a);
  if (Math.random() < dt * 0.3) inp.jump = true;
}
