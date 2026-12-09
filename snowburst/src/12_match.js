/* ===================================================================
   match: setup for every mode, blizzard ring & body temperature,
   sky sleigh drop, bonfires, supply events, yeti raid, results
   =================================================================== */
let MATCH_REWARD = {};
const TEAM_COL = { 1: '#3fb0ff', 2: '#ff4f6a' };
const TEAM_NAME = { 1: 'ブルー', 2: 'レッド' };
const STORM_PHASES = [
  { wait: 80, shrink: 50, r: 235, cold: 5, dmg: 1 },
  { wait: 50, shrink: 40, r: 150, cold: 7, dmg: 2 },
  { wait: 40, shrink: 35, r: 96, cold: 9, dmg: 4 },
  { wait: 35, shrink: 30, r: 58, cold: 12, dmg: 6 },
  { wait: 30, shrink: 25, r: 30, cold: 15, dmg: 8 },
  { wait: 25, shrink: 25, r: 12, cold: 18, dmg: 10 },
  { wait: 20, shrink: 30, r: 0, cold: 22, dmg: 14 },
];
const ARENAS = {
  tdm: { x: 0, z: 6, r: 92, bases: { 1: { x: -64, z: 10 }, 2: { x: 64, z: 2 } } },
  zone: { x: 0, z: 18, r: 178, bases: { 1: { x: 0, z: 118 }, 2: { x: 0, z: -78 } } },
  yeti: { x: 168, z: -162, r: 84, bases: { 1: { x: 168, z: -108 } } },
};

/* ---------------- flames (bonfires / fireplaces) ---------------- */
const FLAMES = { list: [], mat: null, geo: null };
function initFlames() {
  if (FLAMES.geo) return;
  const g = new GB();
  g.cone(0, 0.55, 0, 0.55, 1.1, 0xff7a2a, 7); g.cone(0.12, 0.5, 0.08, 0.34, 0.95, 0xffb030, 6); g.cone(-0.1, 0.42, -0.05, 0.22, 0.7, 0xffe27a, 6);
  FLAMES.geo = g.build();
  FLAMES.mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92, depthWrite: false });
  for (const f of W.flames) {
    const m = new THREE.Mesh(FLAMES.geo, FLAMES.mat); m.position.set(f.x, f.y, f.z); m.scale.setScalar(f.s);
    W.group.add(m); FLAMES.list.push({ m, f, ph: Math.random() * 10 });
  }
}
function updateFlames(dt, cam) {
  const cx = cam.position.x, cz = cam.position.z;
  for (const F of FLAMES.list) {
    const d = Math.abs(F.f.x - cx) + Math.abs(F.f.z - cz);
    F.m.visible = d < 220; if (!F.m.visible) continue;
    const t = R.clock * 9 + F.ph, s = F.f.s;
    F.m.scale.set(s * (1 + Math.sin(t) * 0.08), s * (1 + Math.sin(t * 1.7) * 0.16 + 0.05), s * (1 + Math.cos(t * 1.3) * 0.08));
    F.m.rotation.y += dt * 1.6;
    if (d < 70 && Math.random() < dt * 6 * s) emit('spark', F.f.x, F.f.y + 0.6 * s, F.f.z, 1, { col: pick([0xff9a3c, 0xffd23f]) });
    if (d < 90 && Math.random() < dt * 1.6 * s) emit('smoke', F.f.x, F.f.y + 1.2 * s, F.f.z, 1, { size: 0.6 * s, col: 0xd8dde8 });
  }
  // chimney smoke
  for (const sp of W.smokeSpots) { if (Math.abs(sp.x - cx) + Math.abs(sp.z - cz) < 110 && Math.random() < dt * 1.2) emit('smoke', sp.x, sp.y, sp.z, 1, { size: 0.65, col: 0xe8ecf4, wind: 0.6 }); }
}

/* ---------------- blizzard ring ---------------- */
function planStorm(seed) {
  const rng = new RNG(seed ^ 0x5eed);
  const cs = [{ x: 0, z: 0, r: 440 }];
  for (const ph of STORM_PHASES) {
    const p = cs[cs.length - 1]; let best = null;
    for (let k = 0; k < 16 && !best; k++) {
      const a = rng.r(0, TAU), m = Math.max(0, Math.min(p.r, 260) - ph.r) * 0.72 * Math.sqrt(rng.n());
      const x = clamp(p.x + Math.cos(a) * m, -200, 200), z = clamp(p.z + Math.sin(a) * m, -200, 200);
      if (H(x, z) > 0.8 || k === 15) best = { x, z, r: ph.r };
    }
    cs.push(best);
  }
  let t = 0; const tl = [];
  STORM_PHASES.forEach((ph, i) => { tl.push({ t0: t, t1: t + ph.wait, t2: t + ph.wait + ph.shrink }); t += ph.wait + ph.shrink; });
  return { cs, tl };
}
function stormAt(t) {
  const S = G.storm, P = G.stormPlan; if (!S || !P) return;
  let i = P.tl.findIndex(p => t < p.t2);
  if (i < 0) { const c = P.cs[P.cs.length - 1]; Object.assign(S, { x: c.x, z: c.z, r: 0, nx: c.x, nz: c.z, nr: 0, phase: P.tl.length, shrinking: false, phaseT: 0 }); return; }
  const p = P.tl[i], a = P.cs[i], b = P.cs[i + 1], ph = STORM_PHASES[i];
  if (t < p.t1) { S.x = a.x; S.z = a.z; S.r = a.r; S.shrinking = false; S.phaseT = p.t1 - t; }
  else { const k = smooth(clamp((t - p.t1) / ph.shrink, 0, 1)); S.x = lerp(a.x, b.x, k); S.z = lerp(a.z, b.z, k); S.r = lerp(a.r, b.r, k); S.shrinking = true; S.phaseT = p.t2 - t; }
  S.nx = b.x; S.nz = b.z; S.nr = b.r; S.phase = i; S.cold = ph.cold; S.dmg = ph.dmg;
  const key = i * 2 + (S.shrinking ? 1 : 0);
  if (G.stormAnn !== key && G.t > 3) {
    G.stormAnn = key;
    if (S.shrinking) { HUD.big('ブリザード接近', '安全地帯がちぢみ始めた。体温に注意', 'storm'); sfx('storm', null, 0.9); }
    else if (i > 0) HUD.msg('次の安全地帯がマップに表示された（' + Math.ceil(S.phaseT) + '秒後に収縮）', '');
  }
}
/* temperature: drains in the blizzard, recovers inside the zone and at fires */
function stormEffects(a, dt) {
  const S = G.storm;
  if (!S || (a.state !== 'alive' && a.state !== 'down')) { a.inStorm = false; return; }
  const d = Math.hypot(a.x - S.x, a.z - S.z);
  const out = d > S.r;
  a.inStorm = out;
  if (out) {
    const k = (a.buffs.warmer > 0 ? 0.35 : 1) * (a.warmNow ? 0.15 : 1);
    a.temp = Math.max(0, a.temp - S.cold * k * dt);
    if (a.temp <= 0 && hostSide()) {
      a._stormAcc = (a._stormAcc || 0) + S.dmg * dt;
      if (a._stormAcc >= 1) { const n = Math.floor(a._stormAcc); a._stormAcc -= n; const sh = a.sh; a.sh = 0; applyDamage(a, n, null, { weapon: 'storm' }); if (a.state === 'alive') a.sh = sh; }
    }
    if (a.temp < 30 && a.freeze < 85 && a.frozenT <= 0) a.freeze = Math.min(85, a.freeze + 5 * dt);
  } else if (!a.warmNow && a.state === 'alive') a.temp = Math.min(100, a.temp + (a.temp < 50 ? 2.2 : 0.8) * dt);
  if (a.temp < 25 && a.state === 'alive' && Math.random() < dt * 2) emit('ice', a.x, a.y + 1.4, a.z, 1);
}

/* ---------------- sky sleigh (drop ship) ---------------- */
function startDropSleigh() {
  const rng = new RNG(G.seed ^ 0xd209);
  const ang = rng.r(0, TAU), off = rng.r(-70, 70);
  const dx = Math.cos(ang), dz = Math.sin(ang), px = -dz, pz = dx, L = 660;
  const cx = px * off, cz = pz * off;
  const mesh = buildDropSleigh(); R.scene.add(mesh);
  G.sleigh = { sx: cx - dx * L / 2, sz: cz - dz * L / 2, dx, dz, L, speed: 36, t: 0, y: 150, x: 0, z: 0, mesh, done: false, gone: false };
  for (const a of G.actors) { a.state = 'sky'; a.vx = a.vy = a.vz = 0; a.yaw = Math.atan2(-dx, -dz); }
  // bot drop targets (teams stick together)
  const teamT = {};
  for (const a of G.actors) {
    if (!a.ai) continue;
    let tgt = teamT[a.team];
    if (!tgt || G.mode.team === 1) {
      for (let k = 0; k < 20; k++) {
        let x, z;
        if (rng.n() < 0.7) { const zn = rng.w(W.zones.map(q => [q, (q.loot || 1) * (q.r > 30 ? 1.4 : 1)])); const a2 = rng.r(0, TAU), r2_ = rng.r(0, zn.r * 0.8); x = zn.x + Math.cos(a2) * r2_; z = zn.z + Math.sin(a2) * r2_; }
        else { x = rng.r(-230, 230); z = rng.r(-230, 230); }
        const along = (x - G.sleigh.sx) * dx + (z - G.sleigh.sz) * dz, perp = Math.abs((x - G.sleigh.sx) * px + (z - G.sleigh.sz) * pz);
        if (perp < 165 && along > 40 && along < L - 20 && H(x, z) > 0.5) { tgt = { x, z, along: along - clamp(perp * 0.9, 20, 140) }; break; }
      }
      if (!tgt) tgt = { x: cx, z: cz, along: L / 2 };
      teamT[a.team] = tgt;
    }
    a.ai.drop = { x: tgt.x + rand(-6, 6), z: tgt.z + rand(-6, 6), along: tgt.along + rand(-12, 12) };
  }
  HUD.big('サンタのそりから降下！', IS_TOUCH ? 'ジャンプボタンで飛び降りる' : 'スペースで飛び降りる', 'drop');
}
function updateDropSleigh(dt) {
  const S = G.sleigh; if (!S || S.gone) return;
  S.t += dt;
  const d = S.t * S.speed;
  S.x = S.sx + S.dx * d; S.z = S.sz + S.dz * d;
  S.mesh.position.set(S.x, S.y + Math.sin(S.t * 1.3) * 1.2, S.z);
  S.mesh.rotation.set(Math.sin(S.t * 0.9) * 0.03, Math.atan2(S.dx, S.dz), Math.sin(S.t * 1.1) * 0.05);
  if (Math.random() < dt * 30) emit('trail', S.x - S.dx * 10, S.y + 2, S.z - S.dz * 10, 2, { cols: [0xffd23f, 0xffffff, 0x8fe4ff] });
  let riders = 0;
  for (const a of G.actors) {
    if (a.state !== 'sky') continue;
    riders++;
    a.x = S.x; a.z = S.z; a.y = S.y;
    if (a.ai && !a.remote && a.ai.drop && d >= a.ai.drop.along) jumpFromSleigh(a);
    else if (d >= S.L - 10 && !a.remote) jumpFromSleigh(a);
  }
  if (!S.done && riders === 0) S.done = true;
  if (d > S.L + 120) { R.scene.remove(S.mesh); S.gone = true; }
}
function jumpFromSleigh(a) {
  const S = G.sleigh; if (a.state !== 'sky' || !S) return;
  a.state = 'fall'; a.x = S.x + rand(-3, 3); a.z = S.z + rand(-3, 3); a.y = S.y - 3;
  a.vx = S.dx * S.speed * 0.4; a.vz = S.dz * S.speed * 0.4; a.vy = -6;
  if (a.isLocal) { sfx('whoosh', null, 1); HUD.msg('滑空中：下を向くと急降下 / ' + (IS_TOUCH ? 'ジャンプ' : 'スペース') + 'でパラソルを開く', ''); }
}

/* ---------------- mode setup ---------------- */
function teamCount(mode) { return mode.br ? Math.ceil(mode.players / mode.team) : mode.pve ? 1 : 2; }
/* roster entries: { id, name, cls, outfit, wskin, trail, title, team, bot, pid, diff, level } */
function buildRoster(modeKey, humans, seed) {
  const mode = MODES[modeKey];
  const rng = new RNG(seed ^ 0x77);
  const used = new Set(humans.map(h => h.name));
  const list = [];
  let id = 1;
  const nTeams = teamCount(mode), per = mode.br ? mode.team : mode.pve ? 6 : 5;
  const teams = []; for (let t = 1; t <= nTeams; t++) teams.push({ t, n: 0 });
  // humans first; in team modes keep humans on the same team where possible (party play)
  humans.forEach((h, i) => {
    let team;
    if (mode.br && mode.team === 1) team = id;
    else if (mode.pve) team = 1;
    else if (mode.br) { const tt = teams.find(q => q.n < per); team = tt.t; }
    else team = h.team || (i % 2) + 1;
    const tt = teams.find(q => q.t === team); if (tt) tt.n++;
    list.push(Object.assign({}, h, { id: id++, team, bot: false }));
  });
  const diffFor = () => {
    if (mode.ranked) { const ri = rankOf(save.rp).i; return ri >= 4 ? 'hard' : ri >= 2 ? rng.p(['normal', 'hard']) : rng.p(['easy', 'normal', 'normal']); }
    const d = save.settings.botDiff || 'normal';
    return d === 'mix' ? rng.p(['easy', 'normal', 'hard']) : d;
  };
  while (list.length < mode.players) {
    let team;
    if (mode.br && mode.team === 1) team = id;
    else { const tt = teams.filter(q => q.n < per).sort((a, b) => a.n - b.n)[0] || teams[0]; team = tt.t; tt.n++; }
    const cls = rng.p(CLASS_KEYS);
    const outs = OUTFITS.filter(o => o.c === cls);
    const outfit = rng.n() < 0.55 ? cls + '0' : rng.p(outs).id;
    list.push({ id: id++, name: botName(rng, used), cls, outfit, wskin: rng.n() < 0.6 ? 'ws0' : rng.p(WSKINS).id, trail: rng.p(TRAILS).id, title: 'ti0', team, bot: true, diff: diffFor(), level: rng.i(1, 120) });
  }
  return list;
}
function clearMatch() {
  for (const a of G.actors.slice()) removeActor(a);
  G.actors = []; G.byId.clear();
  for (const l of G.loot) removeLoot(l); G.loot = [];
  for (const c of G.chests) if (c.mesh) R.scene.remove(c.mesh); G.chests = [];
  for (const b of G.builds.slice()) removeBuild(b); G.builds = [];
  for (const m of G.mounds.slice()) removeMound(m); G.mounds = [];
  for (const o of G.objs.slice()) removeObj(o); G.objs = [];
  for (const s of G.sleds) if (s.mesh) R.scene.remove(s.mesh); G.sleds = [];
  for (const s of G.supply) if (s.mesh) R.scene.remove(s.mesh); G.supply = [];
  if (G.supplySleigh) { R.scene.remove(G.supplySleigh.mesh); G.supplySleigh = null; }
  if (G.sleigh) { R.scene.remove(G.sleigh.mesh); G.sleigh = null; }
  if (G.boss) { R.scene.remove(G.boss.mesh); if (G.boss.ring) R.scene.remove(G.boss.ring); G.boss = null; }
  for (const m of G.minions) if (m.mesh) R.scene.remove(m.mesh); G.minions = [];
  for (const c of G.caps) if (c.mesh) R.scene.remove(c.mesh); G.caps = [];
  G.proj = []; G.feed = []; G.pads = W.padSpots.map(p => ({ x: p.x, y: p.y, z: p.z, power: p.power }));
  G.storm = null; G.stormPlan = null; G.wanted = null; G.over = false; G.result = null; G.score = [0, 0];
  G.me = null; G.spec = null; G.events = [];
  if (typeof fxClear === 'function' && FX.solid) fxClear();
  setStormWall(0, 0, 9999, 0);
}
/* start a match. opts: { seed, roster (online), humans (offline), localPid } */
function startMatch(modeKey, opts = {}) {
  clearMatch();
  const mode = Object.assign({ key: modeKey }, MODES[modeKey]);
  G.mk = modeKey; G.mode = mode;
  G.seed = (opts.seed >>> 0) || ((Math.random() * 1e9) >>> 0);
  G.rng = new RNG(G.seed);
  G.t = 0; G.nextId = 1; G.nextLoot = 1; G.over = false; G.running = true; G.paused = false;
  G.view = save.settings.view; G.stormAnn = -1; G.killTimes = []; G.supplyDone = 0; G.endT = 0; G.leftEarly = false;
  G.timeLimit = mode.key === 'tdm' ? 480 : mode.key === 'zone' ? 600 : mode.pve ? 420 : 0;
  G.countdown = mode.br ? 0 : 3.5;
  G.warm = W.warmSpots.slice();
  MATCH_REWARD = { kills: 0, bounty: 0, missionXP: 0, missions: [], yetiDmg: 0, startT: Date.now(), revives: 0 };
  // sky by seed
  const preset = ['day', 'dusk', 'night'][G.seed % 3];
  if (R.skyPreset !== preset) buildSky(preset);
  // roster
  const me = { name: save.name || 'プレイヤー', cls: save.eq.cls, outfit: save.eq.outfit[save.eq.cls], wskin: save.eq.wskin, trail: save.eq.trail, title: save.eq.title, pid: opts.localPid || 'local', level: save.lv };
  const roster = opts.roster || buildRoster(modeKey, opts.humans || [me], G.seed);
  G.roster = roster;
  const host = hostSide();
  G.setup = true;
  for (const r of roster) {
    const isMe = r.pid && r.pid === (opts.localPid || 'local');
    const a = createActor({ id: r.id, name: r.name, team: r.team, cls: r.cls, outfit: r.outfit, wskin: r.wskin, trail: r.trail, title: r.title, bot: r.bot && host, local: isMe, remote: !isMe && !(r.bot && host), pid: r.pid, diff: r.diff, level: r.level });
    a.botFlag = !!r.bot;
    if (isMe) G.me = a;
    G.nextId = Math.max(G.nextId, r.id + 1);
  }
  if (!G.me) G.me = G.actors[0];
  // world contents
  const rng = new RNG(G.seed ^ 0x1007);
  if (mode.br) {
    placeChests(rng, 1); scatterFloorLoot(rng, 1);
    W.sledSpots.forEach((s, i) => spawnSled(s.x, s.z, i + 1));
    G.storm = { x: 0, z: 0, r: 440, nx: 0, nz: 0, nr: 440, phase: 0, phaseT: 0, shrinking: false, cold: 5, dmg: 1 };
    G.stormPlan = planStorm(G.seed); stormAt(0);
    for (const a of G.actors) giveStart(a, 'br');
    startDropSleigh();
  } else {
    const A = ARENAS[mode.key];
    G.arena = A;
    G.storm = { x: A.x, z: A.z, r: A.r, nx: A.x, nz: A.z, nr: A.r, phase: 0, phaseT: 0, shrinking: false, cold: 30, dmg: 12, fixed: true };
    placeChests(rng, 1.4);
    for (const c of G.chests.slice()) if (Math.hypot(c.x - A.x, c.z - A.z) > A.r - 4) { R.scene.remove(c.mesh); G.chests.splice(G.chests.indexOf(c), 1); }
    W.sledSpots.forEach((s, i) => { if (Math.hypot(s.x - A.x, s.z - A.z) < A.r - 10) spawnSled(s.x, s.z, i + 1); });
    for (const a of G.actors) { giveStart(a, mode.key); spawnAt(a, true); a.buffs.spawnProt = 4; }
    if (mode.key === 'zone') setupCaps();
    if (mode.pve) spawnBoss();
  }
  G.setup = false;
  G.alive = G.actors.length;
  G.spec = G.me;
  Music.play('match'); Music.intensity = 0.2;
  HUD.onMatchStart();
  if (!mode.br) HUD.big(mode.name, mode.desc, 'mode');
}
/* starting inventory */
function giveStart(a, kind) {
  a.inv = newInventory();
  const S = a.inv.slots, A = a.inv.ammo;
  if (kind === 'br') { S[0] = makeWeapon('pistol', 0); A.snow = 36; A.mat = 40; }
  else if (kind === 'yeti') {
    S[0] = makeWeapon('ar', 3); S[1] = makeWeapon('dmr', 2); S[2] = { k: 'cocoa', n: 2 }; S[3] = { k: 'cookie', n: 6 }; S[4] = { k: 'scarf', n: 2 }; S[5] = { k: 'firework', n: 2 };
    A.snow = 360; A.ice = 60; A.mat = 200; A.bomb = 6; a.sh = 50;
  } else {
    const r = G.rng;
    S[0] = makeWeapon('ar', 2); S[1] = makeWeapon(r.p(['smg', 'shotgun', 'dmr']), 1); S[2] = { k: 'cookie', n: 4 }; S[3] = { k: r.p(['grenade', 'freeze', 'smoke']), n: 2 }; S[4] = { k: 'scarf', n: 1 };
    A.snow = 240; A.ice = 20; A.mat = 120;
  }
  a.inv.cur = 0;
}
function findSpawn(cx, cz, r, avoidTeam) {
  let best = null, bs = -1e9;
  for (let k = 0; k < 24; k++) {
    const an = Math.random() * TAU, d = Math.sqrt(Math.random()) * r;
    const x = cx + Math.cos(an) * d, z = cz + Math.sin(an) * d;
    if (H(x, z) < 0.3) continue;
    const y = groundAt(x, z, H(x, z) + 1.5);
    const res = collideCircle(x, z, 0.6, y, A_H, 0.3); if (res.hit) continue;
    let sc = 0;
    if (avoidTeam != null) { let nd = 1e9; for (const b of G.actors) if (b.state === 'alive' && b.team !== avoidTeam) nd = Math.min(nd, Math.hypot(b.x - x, b.z - z)); sc = Math.min(nd, 60); }
    sc += Math.random() * 5;
    if (sc > bs) { bs = sc; best = { x, y, z }; }
  }
  return best || { x: cx, y: groundAt(cx, cz, H(cx, cz) + 2), z: cz };
}
function spawnAt(a, first) {
  const A = G.arena; if (!A) return;
  const base = A.bases[a.team] || A.bases[1] || { x: A.x, z: A.z };
  const p = first ? findSpawn(base.x, base.z, 12, null) : findSpawn(base.x, base.z, 22, a.team);
  a.x = p.x; a.y = p.y; a.z = p.z; a.vx = a.vy = a.vz = 0;
  a.yaw = Math.atan2(-(A.x - a.x), -(A.z - a.z));
  a.state = 'alive'; a.onGround = true;
}
function respawnActor(a) {
  a.hp = a.maxHp; a.sh = G.mode.pve ? 50 : 0; a.temp = 100; a.freeze = 0; a.frozenT = 0; a.downT = 0; a.blindT = 0; a.buffs = { spawnProt: 2.5 };
  a.sled = null; a.board = false; a.sliding = false; a.useT = 0; a.reloadT = 0; a.giantT = 0; a.streak = 0;
  giveStart(a, G.mode.key);
  spawnAt(a, false);
  emit('ring', a.x, a.y + 0.5, a.z, 20, { col: 0xffffff, speed: 5 });
  if (a.isLocal) { HUD.msg('リスポーン！', 'good'); sfx('revive', null, 0.7); HUD.onRespawn(); }
  if (NET.role) netEvent('resp', { a: a.id, x: r2(a.x), y: r2(a.y), z: r2(a.z) });
}

/* ---------------- zone control ---------------- */
function setupCaps() {
  G.caps = [];
  for (const c of W.capPoints) {
    if (!'ABC'.includes(c.name)) continue;
    const y = groundAt(c.x, c.z, H(c.x, c.z) + 3);
    const g = new THREE.Group(); g.position.set(c.x, y, c.z);
    const ring = new THREE.Mesh(new THREE.RingGeometry(8.4, 9, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }));
    ring.position.y = 0.12; g.add(ring);
    const fill = new THREE.Mesh(new THREE.CircleGeometry(8.4, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false }));
    fill.position.y = 0.1; g.add(fill);
    const pole = meshWithOutline(new THREE.CylinderGeometry(0.12, 0.12, 7, 8).translate(0, 3.5, 0), R.matToon, R.matOutlineThin); g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5).translate(1.2, 0, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })); flag.position.y = 6.2; g.add(flag);
    R.scene.add(g);
    G.caps.push({ name: c.name, x: c.x, y, z: c.z, r: 9, owner: 0, prog: 0, mesh: g, ring, fill, flag, contested: false });
  }
}
function updateCaps(dt) {
  if (!G.caps.length) return;
  const host = hostSide();
  for (const c of G.caps) {
    let n1 = 0, n2 = 0;
    for (const a of G.actors) if (a.state === 'alive' && Math.hypot(a.x - c.x, a.z - c.z) < c.r && Math.abs(a.y - c.y) < 4) { if (a.team === 1) n1++; else n2++; }
    c.contested = n1 > 0 && n2 > 0; c.n1 = n1; c.n2 = n2;
    if (host && !G.over && G.countdown <= 0) {
      const diff = n1 - n2, rate = 0.22 * Math.min(3, Math.abs(diff));
      const prevOwner = c.owner;
      if (diff > 0) c.prog = Math.min(1, c.prog + rate * dt); else if (diff < 0) c.prog = Math.max(-1, c.prog - rate * dt);
      else if (n1 + n2 === 0 && c.owner === 0) c.prog = damp(c.prog, 0, 0.3, dt);
      if (c.prog >= 1) c.owner = 1; else if (c.prog <= -1) c.owner = 2;
      else if ((c.owner === 1 && c.prog <= 0) || (c.owner === 2 && c.prog >= 0)) c.owner = 0;
      if (c.owner !== prevOwner) capChanged(c, prevOwner);
    }
    const col = c.owner ? TEAM_COL[c.owner] : '#ffffff';
    c.ring.material.color.set(c.contested ? (Math.sin(G.t * 10) > 0 ? '#ffd23f' : col) : col); c.fill.material.color.set(col); c.flag.material.color.set(col);
    c.flag.rotation.y = Math.sin(G.t * 2 + c.x) * 0.4;
    c.flag.position.y = 2 + Math.abs(c.prog) * 4.2;
  }
  if (host && !G.over && G.countdown <= 0) {
    G.capAcc = (G.capAcc || 0) + dt;
    while (G.capAcc >= 1) { G.capAcc -= 1; for (const c of G.caps) if (c.owner) G.score[c.owner - 1] += 3; }
    if (G.score[0] >= 1000 || G.score[1] >= 1000) endMatchHost(G.score[0] >= 1000 ? 1 : 2);
  }
}
function capChanged(c, prev) {
  const me = G.me;
  if (c.owner) {
    const mine = me && me.team === c.owner;
    HUD.big('拠点' + c.name + (mine ? ' 確保！' : ' を奪われた'), '', mine ? 'good' : 'bad'); sfx(mine ? 'reward' : 'storm', null, 0.6, mine ? 1 : 1.5);
    if (mine && me.state === 'alive' && Math.hypot(me.x - c.x, me.z - c.z) < c.r + 1) HUD.xp(150, '拠点確保');
  } else if (prev && me) HUD.msg('拠点' + c.name + ' が中立になった', '');
  if (NET.role === 'host') netBroadcast('cap', { n: c.name, o: c.owner });
}

/* ---------------- yeti raid ---------------- */
function spawnBoss() {
  const A = ARENAS.yeti;
  const m = buildYetiModel(); R.scene.add(m);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff3d55, transparent: true, opacity: 0.0, depthWrite: false }));
  R.scene.add(ring);
  const hp = 40000;
  G.boss = { x: A.x, y: H(A.x, A.z), z: A.z, yaw: Math.PI, hp, maxHp: hp, mesh: m, ring, t: 0, atk: null, atkT: 0, nextAtk: 5, slamWarn: false, armor: false, armorT: 0, armorStage: 0, walk: 0, tgt: null, enraged: false, moving: false, dead: false, deadT: 0, aimX: 0, aimZ: 0, slamR: 13 };
}
const BOSS_ATK = {
  slam: { dur: 2.3, hit: 1.5 },
  throw: { dur: 2.2 },
  breath: { dur: 3.4 },
  charge: { dur: 2.8 },
  summon: { dur: 2.0 },
  roar: { dur: 2.2 },
};
function bossTargets() { return G.actors.filter(a => a.state === 'alive'); }
function updateBoss(dt) {
  const B = G.boss; if (!B) return;
  B.t += dt;
  const host = hostSide();
  if (B.dead) {
    B.deadT += dt;
    B.mesh.rotation.x = Math.min(1.45, B.deadT * 0.9); B.mesh.position.y = B.y - Math.max(0, B.deadT - 1.4) * 2.5;
    if (B.deadT < 3 && Math.random() < dt * 20) emit('puff', B.x + rand(-4, 4), B.y + rand(1, 8), B.z + rand(-4, 4), 4, { size: 0.5 });
    B.ring.material.opacity = 0;
    return;
  }
  if (host && !G.over && G.countdown <= 0) bossBrain(B, dt);
  // visuals / animation (every client)
  const u = B.mesh.userData;
  B.mesh.position.set(B.x, B.y, B.z); B.mesh.rotation.y = B.yaw;
  if (B.moving) B.walk += dt * (B.atk === 'charge' ? 9 : 4.2);
  const sw = B.moving ? Math.sin(B.walk) : 0;
  u.legL.rotation.x = sw * 0.5; u.legR.rotation.x = -sw * 0.5;
  let armL = sw * 0.3, armR = -sw * 0.3, bodyX = 0, headX = 0;
  const k = B.atkT;
  if (B.atk === 'slam') { const def = BOSS_ATK.slam; if (k < def.hit) { const r = k / def.hit; armL = armR = -2.6 * smooth(r); bodyX = -0.25 * r; } else { const r = Math.min(1, (k - def.hit) * 6); armL = armR = lerp(-2.6, 0.6, r); bodyX = 0.3 * (1 - (k - def.hit)); } }
  else if (B.atk === 'throw') { const ph = (k % 0.45) / 0.45; armR = ph < 0.6 ? -2.4 * ph / 0.6 : lerp(-2.4, 0.8, (ph - 0.6) / 0.4); }
  else if (B.atk === 'breath') { headX = -0.2; bodyX = 0.15; armL = armR = -0.5; if (k > 0.6 && Math.random() < dt * 40) { const fx = Math.sin(B.yaw), fz = Math.cos(B.yaw); emit('puff', B.x + fx * 3, B.y + 8.6, B.z + fz * 3, 2, { size: 0.35, col: 0xcfefff, vx: fx * 12, vz: fz * 12, speed: 0.4 }); } }
  else if (B.atk === 'roar' || B.atk === 'summon') { headX = -0.5 + Math.sin(B.t * 30) * 0.05; armL = armR = -1.8; }
  else if (B.atk === 'charge') { bodyX = k > 0.8 ? 0.45 : 0.1; }
  u.armL.rotation.x = damp(u.armL.rotation.x, armL, 14, dt); u.armR.rotation.x = damp(u.armR.rotation.x, armR, 14, dt);
  u.body.rotation.x = damp(u.body.rotation.x, bodyX, 8, dt); u.head.rotation.x = damp(u.head.rotation.x, headX, 10, dt);
  B.mesh.scale.setScalar(B.armor ? 1.04 + Math.sin(B.t * 6) * 0.01 : 1);
  // slam telegraph ring
  if (B.atk === 'slam' && B.atkT < BOSS_ATK.slam.hit) {
    const r = B.slamR * smooth(B.atkT / BOSS_ATK.slam.hit);
    B.ring.visible = true; B.ring.position.set(B.x, groundAt(B.x, B.z, B.y + 2) + 0.15, B.z); B.ring.scale.set(r, 1, r); B.ring.material.opacity = 0.75 + Math.sin(B.t * 20) * 0.2;
  } else { B.ring.material.opacity = damp(B.ring.material.opacity, 0, 8, dt); }
  B.slamWarn = B.atk === 'slam' && B.atkT < BOSS_ATK.slam.hit;
  if (B.armor && Math.random() < dt * 10) emit('ice', B.x + rand(-3, 3), B.y + rand(2, 9), B.z + rand(-3, 3), 1);
}
function bossBrain(B, dt) {
  const ts = bossTargets();
  if (!B.tgt || B.tgt.state !== 'alive' || Math.random() < dt * 0.25) {
    let best = null, bd = 1e9; for (const a of ts) { const d = Math.hypot(a.x - B.x, a.z - B.z) - (a.dmgDealt || 0) * 0.002; if (d < bd) { bd = d; best = a; } } B.tgt = best;
  }
  // armor phases at 66% / 33%
  const frac = B.hp / B.maxHp;
  if ((B.armorStage === 0 && frac < 0.66) || (B.armorStage === 1 && frac < 0.33)) { B.armorStage++; startBossAtk(B, 'roar'); }
  if (B.armor) { B.armorT -= dt; if (B.armorT <= 0 || (G.minions.every(m => m.hp <= 0) && B.atk !== 'roar')) { B.armor = false; bossFx('armorbreak'); } }
  if (!B.enraged && frac < 0.25) { B.enraged = true; bossFx('enrage'); }
  const T = B.tgt;
  if (B.atk) { B.atkT += dt; runBossAtk(B, dt, T); if (B.atkT >= BOSS_ATK[B.atk].dur) { B.atk = null; B.atkT = 0; B.nextAtk = B.enraged ? rand(0.8, 1.6) : rand(1.6, 3); } return; }
  B.moving = false;
  if (!T) return;
  const dx = T.x - B.x, dz = T.z - B.z, d = Math.hypot(dx, dz);
  B.yaw = dampAng(B.yaw, Math.atan2(dx, dz), 2.5, dt);
  if (d > 15) {
    const sp = B.enraged ? 6.5 : 4.6;
    B.x += dx / d * sp * dt; B.z += dz / d * sp * dt; B.moving = true;
    const A = ARENAS.yeti, ad = Math.hypot(B.x - A.x, B.z - A.z); if (ad > A.r - 14) { B.x = A.x + (B.x - A.x) / ad * (A.r - 14); B.z = A.z + (B.z - A.z) / ad * (A.r - 14); }
    B.y = H(B.x, B.z);
  }
  B.nextAtk -= dt;
  if (B.nextAtk <= 0) {
    const near = ts.filter(a => Math.hypot(a.x - B.x, a.z - B.z) < 14).length;
    const opts = [['throw', d > 12 ? 3 : 1], ['breath', d < 30 ? 2 : 0.5], ['charge', d > 18 ? 2 : 0.5], ['slam', near >= 1 ? 3 + near : 0.3], ['summon', G.minions.filter(m => m.hp > 0).length < 3 ? 1.2 : 0]];
    let sum = 0; for (const o of opts) sum += o[1]; let r = Math.random() * sum, pickA = 'throw';
    for (const o of opts) { r -= o[1]; if (r <= 0) { pickA = o[0]; break; } }
    startBossAtk(B, pickA);
  }
}
function startBossAtk(B, k) {
  B.atk = k; B.atkT = 0; B.fired = 0; B.moving = false;
  if (B.tgt) { B.aimX = B.tgt.x; B.aimZ = B.tgt.z; }
  if (k === 'slam') B.slamR = B.enraged ? 15 : 13;
  if (k === 'charge' && B.tgt) { const dx = B.tgt.x - B.x, dz = B.tgt.z - B.z, d = Math.hypot(dx, dz) || 1; B.cdx = dx / d; B.cdz = dz / d; B.hitSet = new Set(); }
  if (NET.role === 'host') netBroadcast('batk', { k, x: r1(B.aimX), z: r1(B.aimZ) });
  bossFx('start_' + k);
}
function runBossAtk(B, dt, T) {
  const k = B.atkT;
  switch (B.atk) {
    case 'slam':
      if (B.fired === 0 && k >= BOSS_ATK.slam.hit) {
        B.fired = 1; bossFx('slam');
        for (const a of G.actors) {
          if (a.state !== 'alive') continue;
          const d = Math.hypot(a.x - B.x, a.z - B.z); if (d > B.slamR) continue;
          if (a.y - groundAt(a.x, a.z, a.y + 0.5) > 0.9) continue; // jumped over the shockwave
          const dl = d || 1;
          applyDamage(a, (B.enraged ? 48 : 38) * (1 - d / B.slamR * 0.4), null, { weapon: 'yeti', freeze: 40, kx: (a.x - B.x) / dl * 16, kz: (a.z - B.z) / dl * 16, ky: 9 });
        }
        for (const bd of G.builds.slice()) if (Math.hypot(bd.x - B.x, bd.z - B.z) < B.slamR) damageBuild(bd, 400, null);
      }
      break;
    case 'throw': {
      const times = B.enraged ? [0.45, 0.8, 1.15, 1.5] : [0.5, 1.0, 1.5];
      while (B.fired < times.length && k >= times[B.fired]) {
        B.fired++;
        const ts = bossTargets(); const tg = B.fired === 1 && T ? T : ts.length ? pick(ts) : null; if (!tg) break;
        B.yaw = Math.atan2(tg.x - B.x, tg.z - B.z);
        const sx = B.x + Math.sin(B.yaw) * 3 + Math.cos(B.yaw) * 3, sy = B.y + 11, sz = B.z + Math.cos(B.yaw) * 3 - Math.sin(B.yaw) * 3;
        const lead = 0.6, tx = tg.x + tg.vx * lead, tz = tg.z + tg.vz * lead, ty = tg.y;
        const dx = tx - sx, dz = tz - sz, dist = Math.hypot(dx, dz), Tt = clamp(dist / 24, 0.8, 2.6), g = 16;
        const vy = (ty - sy + 0.5 * g * Tt * Tt) / Tt;
        spawnProj({ x: sx, y: sy, z: sz, vx: dx / Tt, vy, vz: dz / Tt, type: 'yeti', kind: 'giant', owner: 0, team: -1, w: 'yeti', r: 0, dmg: 42, head: 1, size: 1.1, grav: g, life: 5, mod: 'normal', auth: true, sx, sz });
        sfx('throw', B, 1, 0.5);
      }
      break;
    }
    case 'breath':
      if (k > 0.6 && T) {
        B.yaw = dampAng(B.yaw, Math.atan2(T.x - B.x, T.z - B.z), 1.3, dt);
        B.acc = (B.acc || 0) + dt;
        while (B.acc > 0.07) {
          B.acc -= 0.07;
          const fx = Math.sin(B.yaw), fz = Math.cos(B.yaw), sp = 30;
          const dv = spreadDir(new THREE.Vector3(fx, -0.22, fz).normalize(), 9);
          spawnProj({ x: B.x + fx * 3, y: B.y + 8.6, z: B.z + fz * 3, vx: dv.x * sp, vy: dv.y * sp, vz: dv.z * sp, type: 'boss', owner: 0, team: -1, w: 'yeti', r: 0, dmg: 5, head: 1, size: 0.35, grav: 2, life: 1.6, mod: 'ice', auth: true, sx: B.x, sz: B.z });
        }
      }
      break;
    case 'charge':
      if (k > 0.8 && k < 2.4) {
        const sp = B.enraged ? 24 : 19;
        B.x += B.cdx * sp * dt; B.z += B.cdz * sp * dt; B.moving = true; B.yaw = Math.atan2(B.cdx, B.cdz);
        const A = ARENAS.yeti, ad = Math.hypot(B.x - A.x, B.z - A.z); if (ad > A.r - 10) { B.x = A.x + (B.x - A.x) / ad * (A.r - 10); B.z = A.z + (B.z - A.z) / ad * (A.r - 10); B.atkT = Math.max(B.atkT, 2.4); bossFx('slam_small'); }
        B.y = H(B.x, B.z);
        if (Math.random() < dt * 20) emit('drift', B.x, B.y, B.z, 4, { vx: B.cdx * sp, vz: B.cdz * sp });
        for (const a of G.actors) if (a.state === 'alive' && !B.hitSet.has(a.id) && Math.hypot(a.x - B.x, a.z - B.z) < 4.2) { B.hitSet.add(a.id); applyDamage(a, 36, null, { weapon: 'yeti', freeze: 25, kx: B.cdx * 20 + (a.x - B.x) * 2, kz: B.cdz * 20 + (a.z - B.z) * 2, ky: 8 }); }
        for (const bd of G.builds.slice()) if (Math.hypot(bd.x - B.x, bd.z - B.z) < 5) damageBuild(bd, 600, null);
      } else B.moving = false;
      break;
    case 'summon':
      if (B.fired === 0 && k > 1.0) { B.fired = 1; for (let i = 0; i < (B.enraged ? 4 : 3); i++) { const an = Math.random() * TAU; spawnMinion(B.x + Math.cos(an) * 7, B.z + Math.sin(an) * 7); } }
      break;
    case 'roar':
      if (B.fired === 0 && k > 0.9) {
        B.fired = 1; B.armor = true; B.armorT = 25;
        for (let i = 0; i < 6; i++) { const an = i / 6 * TAU; spawnMinion(B.x + Math.cos(an) * 10, B.z + Math.sin(an) * 10); }
        for (const a of G.actors) if (a.state === 'alive' && Math.hypot(a.x - B.x, a.z - B.z) < 22) applyDamage(a, 8, null, { weapon: 'yeti', freeze: 35 });
        bossFx('armor');
      }
      break;
  }
}
/* visual + audio cues of boss actions (host calls directly; guests via net) */
function bossFx(k) {
  const B = G.boss; if (!B) return;
  if (k === 'slam' || k === 'slam_small') {
    const big = k === 'slam';
    emit('ring', B.x, B.y + 0.4, B.z, 40, { col: 0xffffff, speed: big ? 22 : 12, size: 0.4 }); emit('puff', B.x, B.y + 0.5, B.z, big ? 50 : 20, { size: 0.6, speed: big ? 4 : 2 });
    sfx('yeti_slam', B, 1.2); const me = G.me; if (me) { const d = Math.hypot(me.x - B.x, me.z - B.z); addShake(clamp(1.2 - d / 40, 0.1, 1)); }
  } else if (k === 'start_slam') { sfx('yeti_roar', B, 0.6, 1.3); if (G.me && Math.hypot(G.me.x - B.x, G.me.z - B.z) < 20) HUD.msg('地ならし！ ジャンプでかわせ', 'bad'); }
  else if (k === 'start_roar') { sfx('yeti_roar', B, 1.2); addShake(0.4); }
  else if (k === 'armor') { emit('ice', B.x, B.y + 6, B.z, 60); HUD.big('氷のよろい', '雪だるま兵を全部倒すと、よろいがくだける', 'ice'); }
  else if (k === 'armorbreak') { emit('ice', B.x, B.y + 6, B.z, 50); sfx('shieldbreak', B, 1.2); HUD.big('よろい破壊！', '今がチャンス！ 集中攻撃だ', 'good'); }
  else if (k === 'enrage') { sfx('yeti_roar', B, 1.4, 0.8); addShake(0.6); HUD.big('イエティが怒り狂った！', '攻撃が速く、激しくなる', 'bad'); }
  else if (k === 'start_charge') sfx('yeti_roar', B, 0.7, 1.6);
  else if (k === 'start_summon') sfx('yeti_roar', B, 0.8, 1.1);
  else if (k === 'start_breath') sfx('smoke', B, 1, 0.6);
  if (NET.role === 'host' && !k.startsWith('start_')) netBroadcast('bfx', { k });
}
function damageBoss(B, dmg, src, head) {
  if (!B || B.dead || B.hp <= 0) return;
  const raw = dmg;
  if (B.armor) dmg *= 0.12;
  if (NET.role === 'guest') {
    if (src === G.me) { netSend('yhit', { d: r1(raw), h: head ? 1 : 0 }); src.dmgDealt += dmg; src.ult = Math.min(CLASSES[src.cls].ult.charge, src.ult + dmg * 0.05); HUD.hit(head ? 'head' : B.armor ? 'build' : 'body'); dmgNumber(B.x, B.y + (head ? 10.5 : 6), B.z, dmg, head ? 'head' : B.armor ? 'shield' : ''); MATCH_REWARD.yetiDmg += dmg; }
    return;
  }
  B.hp = Math.max(0, B.hp - dmg);
  if (src) { src.dmgDealt += dmg; src.ult = Math.min(CLASSES[src.cls].ult.charge, src.ult + dmg * 0.05); }
  if (src === G.me) { HUD.hit(head ? 'head' : B.armor ? 'build' : 'body'); dmgNumber(B.x + rand(-1.5, 1.5), B.y + (head ? 10.5 : 6), B.z + rand(-1.5, 1.5), dmg, head ? 'head' : B.armor ? 'shield' : ''); MATCH_REWARD.yetiDmg += dmg; }
  if (Math.random() < 0.3) emit('hit', B.x + rand(-2, 2), B.y + rand(3, 9), B.z + rand(-2, 2), 4);
  if (B.hp <= 0) bossDefeated(src);
}
function bossDefeated(src) {
  const B = G.boss; if (!B || B.dead) return;
  B.dead = true; B.atk = null; B.hp = 0;
  for (const m of G.minions) if (m.hp > 0) killMinion(m, null);
  sfx('yeti_roar', B, 1.4, 0.6); addShake(1);
  emit('confetti', B.x, B.y + 8, B.z, 120); emit('puff', B.x, B.y + 4, B.z, 60, { size: 0.7, speed: 3 });
  HUD.big('イエティ討伐！', (src ? src.name + ' がとどめを刺した' : ''), 'gold');
  if (NET.role === 'host') netBroadcast('bdead', { s: src ? src.id : 0 });
  if (hostSide()) setTimeout(() => endMatchHost(1), 3500);
}
/* minions */
let _minionId = 1;
function spawnMinion(x, z, id) {
  const y = groundAt(x, z, H(x, z) + 3);
  const mesh = meshWithOutline(minionGeo(), R.matToon, R.matOutline); mesh.position.set(x, y, z); R.scene.add(mesh);
  const m = { id: id || _minionId++, x, y, z, vx: 0, vz: 0, yaw: 0, hp: 150, maxHp: 150, cd: rand(1, 2.5), mesh, tgt: null, hop: Math.random() * 6 };
  G.minions.push(m);
  emit('puff', x, y + 0.5, z, 16, { size: 0.3 });
  if (NET.role === 'host') netBroadcast('mspawn', { id: m.id, x: r1(x), z: r1(z) });
  return m;
}
function damageMinion(m, dmg, src) {
  if (m.hp <= 0) return;
  if (NET.role === 'guest') { if (src === G.me) { netSend('mhit', { id: m.id, d: r1(dmg) }); HUD.hit('body'); dmgNumber(m.x, m.y + 1.6, m.z, dmg, ''); } return; }
  m.hp -= dmg;
  if (src === G.me) { HUD.hit(m.hp <= 0 ? 'kill' : 'body'); dmgNumber(m.x, m.y + 1.6, m.z, dmg, ''); MATCH_REWARD.yetiDmg += dmg * 0.5; }
  if (src) src.dmgDealt += dmg;
  if (m.hp <= 0) killMinion(m, src);
}
function killMinion(m, src) {
  m.hp = 0; emit('puff', m.x, m.y + 0.8, m.z, 20, { size: 0.3 }); sfx('buildbreak', m, 0.7, 1.3);
  if (m.mesh) { R.scene.remove(m.mesh); m.mesh = null; }
  if (hostSide() && Math.random() < 0.35) spawnLoot(Math.random() < 0.5 ? { kind: 'item', k: 'cookie', n: 2 } : { kind: 'ammo', k: 'snow', n: 60 }, m.x, m.y + 0.6, m.z, true);
  if (src === G.me) HUD.xp(40, '雪だるま兵');
  if (NET.role === 'host') netBroadcast('mdie', { id: m.id });
}
function updateMinions(dt) {
  const host = hostSide();
  for (let i = G.minions.length - 1; i >= 0; i--) {
    const m = G.minions[i];
    if (m.hp <= 0) { G.minions.splice(i, 1); continue; }
    if (host) {
      if (!m.tgt || m.tgt.state !== 'alive' || Math.random() < dt * 0.3) { let best = null, bd = 80; for (const a of G.actors) if (a.state === 'alive') { const d = Math.hypot(a.x - m.x, a.z - m.z); if (d < bd) { bd = d; best = a; } } m.tgt = best; }
      const T = m.tgt;
      if (T) {
        const dx = T.x - m.x, dz = T.z - m.z, d = Math.hypot(dx, dz) || 1;
        m.yaw = Math.atan2(dx, dz);
        const sp = d > 2 ? 5.2 : 0;
        const res = collideCircle(m.x + dx / d * sp * dt, m.z + dz / d * sp * dt, 0.6, m.y, 1.6, 0.6);
        m.x = res.hit ? res.x : m.x + dx / d * sp * dt; m.z = res.hit ? res.z : m.z + dz / d * sp * dt;
        m.cd -= dt;
        if (m.cd <= 0) {
          if (d < 2.4) { m.cd = 1.1; applyDamage(T, 12, null, { weapon: 'yeti', freeze: 22, kx: dx / d * 5, kz: dz / d * 5 }); sfx('impact', m, 0.8); }
          else if (d < 24) {
            m.cd = rand(2.2, 3.2);
            const sx = m.x, sy = m.y + 1.4, sz = m.z, Tt = clamp(d / 26, 0.4, 1.2), g = 10;
            spawnProj({ x: sx, y: sy, z: sz, vx: (T.x - sx) / Tt, vy: (T.y + 1 - sy + 0.5 * g * Tt * Tt) / Tt, vz: (T.z - sz) / Tt, type: 'yeti', owner: 0, team: -1, w: 'yeti', r: 0, dmg: 9, head: 1.2, size: 0.22, grav: g, life: 2.5, mod: 'normal', auth: true, sx, sz });
          }
        }
      }
    }
    m.y = groundAt(m.x, m.z, m.y + 1);
    m.hop += dt * 10;
    if (m.mesh) { m.mesh.position.set(m.x, m.y + Math.abs(Math.sin(m.hop)) * 0.25, m.z); m.mesh.rotation.y = m.yaw; m.mesh.rotation.z = Math.sin(m.hop) * 0.1; }
  }
}

/* ---------------- in-match events ---------------- */
const SUPPLY_TIMES = { br: [140, 330], tdm: [150], zone: [180, 400], yeti: [100, 260] };
function updateEvents(dt) {
  const key = G.mode.br ? 'br' : G.mode.key;
  const times = SUPPLY_TIMES[key] || [];
  if (G.supplyDone < times.length && G.t >= times[G.supplyDone] && !G.over) {
    startSupplySleigh((G.seed ^ (G.supplyDone * 7777 + 31)) >>> 0);
    G.supplyDone++;
  }
}

/* ---------------- main simulation step ---------------- */
function stepMatch(dt) {
  if (!G.running) return;
  G.t += dt;
  if (G.countdown > 0) {
    const before = Math.ceil(G.countdown);
    G.countdown -= dt;
    const after = Math.ceil(G.countdown);
    if (after !== before) { if (after > 0) { HUD.count(after); sfx('count'); } else { HUD.count('GO!'); sfx('go'); } }
  }
  const frozen = G.countdown > 0;
  if (G.mode.br) { updateDropSleigh(dt); stormAt(G.t); }
  const host = hostSide();
  for (const a of G.actors) {
    if (a.remote) { netInterp(a, dt); }
    else if (!frozen) {
      if (a.isBot) botUpdate(a, dt);
      if (a.state === 'sky') { if (a.in.jump) { a.in.jump = false; jumpFromSleigh(a); } }
      else if (a.state !== 'out') { moveActor(a, a.in, dt); actorActions(a, a.in, dt); if (a.state === 'alive') autoPickup(a); }
    }
    clearEdges(a.in);
    actorStatus(a, dt);
    stormEffects(a, dt);
    if (a.state === 'out' && !G.mode.br && !G.over) {
      a.respawnT -= dt;
      if (a.respawnT <= 0 && isAuthFor(a) && !(G.mode.pve && G.boss && G.boss.dead)) respawnActor(a);
    }
  }
  updateProjectiles(dt);
  updateBuilds(dt); updateMounds(dt); updateObjs(dt); updateSleds(dt); updateChests(dt);
  updateSupplySleigh(dt); updateSupply(dt);
  updateBoss(dt); updateMinions(dt); updateCaps(dt);
  updateEvents(dt);
  // alive count / time limit
  G.alive = G.actors.filter(a => a.state === 'alive' || a.state === 'down' || a.state === 'sky' || a.state === 'fall' || a.state === 'glide').length;
  if (G.timeLimit && !G.over && host && G.t > G.timeLimit + (G.mode.br ? 0 : 3.5)) {
    if (G.mode.pve) endMatchHost(0);
    else endMatchHost(G.score[0] === G.score[1] ? 0 : G.score[0] > G.score[1] ? 1 : 2);
  }
  // intensity for music / wind
  const me = G.me;
  if (me) {
    let fight = 0; for (const p of G.proj) if (p.owner !== me.id && Math.abs(p.x - me.x) + Math.abs(p.z - me.z) < 40) { fight = 1; break; }
    const ph = G.storm && !G.storm.fixed ? G.storm.phase / STORM_PHASES.length : 0.3;
    Music.intensity = damp(Music.intensity, clamp(0.15 + ph * 0.6 + fight * 0.4 + (G.boss && !G.boss.dead ? 0.4 : 0), 0, 1), 0.6, dt);
    setWind(me.inStorm ? 1 : G.storm && G.storm.shrinking ? 0.35 : 0.12);
  }
  // keep the blizzard wall in sync
  if (G.storm) setStormWall(G.storm.x, G.storm.z, G.storm.r, G.t);
  if (G.over) { G.endT += dt; }
}

/* one-frame input flags are dropped after the actor update */
function clearEdges(inp) { inp.jump = false; inp.fire = false; inp.reload = false; inp.interact = false; inp.skill = false; inp.ult = false; inp.build = null; inp.heal = false; inp.board = false; inp.slot = -1; inp.slotDelta = 0; inp.emote = -1; }
/* ---------------- end conditions ---------------- */
function aliveTeams() {
  const s = new Set();
  for (const a of G.actors) if (a.state === 'alive' || a.state === 'down' || a.state === 'sky' || a.state === 'fall' || a.state === 'glide') s.add(a.team);
  return s;
}
function matchCheckEnd() {
  if (G.over || !G.running || !hostSide()) return;
  if (G.mode.br) {
    const teams = aliveTeams();
    if (teams.size <= 1) endMatchHost(teams.size ? [...teams][0] : 0);
  } else if (G.mode.key === 'tdm') {
    if (G.score[0] >= 40 || G.score[1] >= 40) endMatchHost(G.score[0] >= 40 ? 1 : 2);
  } else if (G.mode.pve) {
    // wipe: everyone out at once
    if (G.actors.every(a => a.state === 'out')) endMatchHost(0);
  }
}
function endMatchHost(winTeam) {
  if (G.over) return;
  if (NET.role === 'host') netBroadcast('end', { w: winTeam, sc: G.score });
  finishMatch(winTeam);
}
/* both host and guests */
function finishMatch(winTeam, note) {
  if (G.over) return;
  G.over = true; G.endT = 0; G.winTeam = winTeam;
  const me = G.me;
  const win = !!(me && winTeam && me.team === winTeam);
  if (G.mode.br && me && win && me.state !== 'chibi') me.place = 1;
  if (G.mode.br && win) for (const a of G.actors) if (a.team === winTeam && !a.place) a.place = 1;
  if (note) {
    sfx('lose', null, 0.8);
    HUD.big(note[0], note[1] || '', 'bad');
  } else if (win) {
    sfx('win', null, 1);
    const title = G.mode.br ? 'スノーチャンピオン！' : G.mode.pve ? 'レイド成功！' : 'チームの勝利！';
    HUD.big(title, G.mode.br ? '最後まで生き残った！' : '', 'victory');
    if (me) { emit('confetti', me.x, me.y + 2, me.z, 120); me.emoteId = 'em7'; me.emoteT = 6; }
  } else {
    sfx(G.mode.br && me && me.place && me.place <= 3 ? 'reward' : 'lose', null, 0.8);
    if (!G.mode.br) HUD.big(G.mode.pve ? 'レイド失敗…' : winTeam === 0 ? '引き分け' : 'チームの敗北', '', 'bad');
    else if (me && me.state !== 'chibi' && me.state !== 'out') HUD.big('試合終了', '', 'mode');
  }
  Music.play('result');
  G.result = computeResult(win);
  setTimeout(() => { if (G.result && G.running) showResults(G.result); }, win ? 5200 : 3200);
}
/* the local player quits early (after elimination, or from pause) */
function leaveMatchEarly() {
  if (!G.running) return;
  if (!G.over) { G.leftEarly = true; G.result = computeResult(false); }
  if (NET.role) netLeaveMatch();
  showResults(G.result);
}

/* ---------------- results & rewards ---------------- */
function computeResult(win) {
  const me = G.me, mode = G.mode;
  if (!me) return null;
  const R0 = { mode: mode.key, modeName: mode.name, win, kills: me.kills, dmg: Math.round(me.dmgDealt), heads: me.heads, revives: me.revives, chests: me.chests, builds: me.builds, place: mode.br ? (me.place || (G.over ? 1 : G.alive + 1)) : 0, of: mode.br ? G.actors.length : 0, time: Math.round(G.t), score: G.score.slice(), team: me.team, lines: [], coins: 0, xp: 0, rp: null, ups: [], missions: MATCH_REWARD.missions.slice(), yetiDmg: Math.round(MATCH_REWARD.yetiDmg) };
  if (!mode.br) R0.place = 0;
  const L = (t, v) => { if (v > 0) { R0.lines.push([t, Math.round(v)]); R0.xp += Math.round(v); } };
  L('参加ボーナス', 200);
  L('キル ×' + me.kills, me.kills * 120);
  L('与ダメージ', me.dmgDealt * 0.25);
  L('ヘッドショット', me.heads * 20);
  L('プレゼント開封', me.chests * 25);
  L('蘇生', me.revives * 75);
  L('建築', Math.min(150, me.builds * 6));
  L('雪すくい', Math.min(100, me.scoops * 4));
  if (MATCH_REWARD.bounty) L('賞金首', MATCH_REWARD.bounty * 300);
  if (mode.br) { const pl = R0.place; L('順位 ' + pl + '位', pl === 1 ? 1200 : pl <= 3 ? 600 : pl <= 5 ? 400 : pl <= 10 ? 250 : 80); L('生存時間', Math.min(500, G.t * 1.2)); }
  else if (mode.pve) { L('イエティへのダメージ', MATCH_REWARD.yetiDmg * 0.08); if (win) L('レイド成功', 1500); }
  else if (win) L('勝利', 900);
  else L('健闘', 250);
  if (MATCH_REWARD.missionXP) L('ミッション達成', MATCH_REWARD.missionXP);
  if (G.leftEarly && !mode.br) { R0.xp = Math.round(R0.xp * 0.5); R0.lines.push(['途中退出', -R0.xp]); }
  R0.coins = Math.round(30 + me.kills * 15 + (win ? 220 : 0) + (mode.br && R0.place <= 10 ? 60 : 0) + (mode.pve && win ? 250 : 0));
  // ranked points
  if (mode.ranked) {
    const rk = rankOf(save.rp), pl = R0.place;
    const placePts = pl === 1 ? 160 : pl === 2 ? 120 : pl <= 3 ? 95 : pl <= 5 ? 70 : pl <= 10 ? 40 : pl <= 15 ? 15 : 0;
    const killPts = Math.min(120, me.kills * (12 + rk.i));
    R0.rp = { before: save.rp, place: placePts, kill: killPts, fee: rk.fee, delta: placePts + killPts - rk.fee };
  }
  return R0;
}
/* apply result to the save (called once from the results screen) */
function applyResult(res) {
  if (!res || res.applied) return; res.applied = true;
  const st = save.stats, mode = MODES[res.mode];
  st.matches++; st.kills += res.kills; st.damage += res.dmg; st.heads += res.heads; st.chests += res.chests; st.builds += res.builds; st.playTime += res.time;
  st.bestKills = Math.max(st.bestKills, res.kills);
  if (G.me) st.travel += Math.round(G.me.travel);
  if (mode.br) { if (res.place === 1) st.wins++; if (res.place <= 10) st.top10++; if (res.place !== 1) st.deaths++; if (res.place === 1) grant('title', 'ti5'); }
  else if (res.mode === 'tdm' && res.win) st.tdmWins++;
  else if (res.mode === 'zone' && res.win) st.zoneWins++;
  if (mode.pve && res.win) { st.yetiKills++; grant('title', 'ti4'); }
  // missions finished at the end of the match
  const late = [];
  const add = (k, n) => { for (const m of missionProgress(k, n)) late.push(m); };
  add('damage', res.dmg); add('matches', 1); if (mode.br && res.place <= 10) add('top10', 1); if (mode.pve) add('yeti', res.yetiDmg); if (G.me) add('travel', Math.round(G.me.travel));
  for (const m of late) { res.lines.push(['ミッション「' + m.t + '」', m.xp]); res.xp += m.xp; res.missions.push(m.t); }
  save.coins += res.coins;
  if (res.rp) { save.rp = Math.max(0, save.rp + res.rp.delta); save.rpBest = Math.max(save.rpBest, save.rp); res.rp.after = save.rp; const r7 = rankOf(save.rp); if (r7.i >= 3) grant('outfit', 'elf3'); if (r7.i >= 4) grant('wskin', 'ws7'); if (r7.i >= 5) grant('outfit', 'mech3'); if (r7.i >= 6) { grant('wskin', 'ws8'); grant('title', 'ti6'); } }
  res.ups = addXP(res.xp);
  markDirty();
  if (GAS) cloudSave(true);
}
/* close the match world and go back to the lobby */
function closeMatch() {
  clearMatch();
  G.running = false; G.mode = null; G.arena = null;
  if (NET.role) netLeaveMatch();
}

/* ---------------- local hooks from combat ---------------- */
function onLocalKill(t, head) {
  const now = G.t;
  G.killTimes = G.killTimes.filter(x => now - x < 5); G.killTimes.push(now);
  MATCH_REWARD.kills++;
  const multi = G.killTimes.length, me = G.me;
  HUD.xp(head ? 150 : 100, head ? 'ヘッドショット キル' : 'キル');
  HUD.killBanner(t.name, head, multi, me ? me.streak : 0);
  if (multi >= 2) sfx('streak', null, 0.9); else sfx('kill', null, 0.9);
  missionTick('kills', 1); if (head) missionTick('heads', 1);
}
function onLocalDeath(killer) {
  const me = G.me;
  HUD.onDeath(killer, me);
  if (G.mode.br) { Music.intensity = 0.1; }
}
function onLocalLanded() { HUD.msg('着地！ プレゼントを開けて装備を整えよう（' + (IS_TOUCH ? '長押し' : 'E長押し') + '）', ''); }
function missionTick(k, n) {
  if (!G.me) return;
  const done = missionProgress(k, n);
  for (const m of done) { MATCH_REWARD.missionXP += m.xp; MATCH_REWARD.missions.push(m.t); HUD.big('ミッション達成', m.t + '  +' + m.xp + ' XP', 'gold'); sfx('reward', null, 0.8); }
}
