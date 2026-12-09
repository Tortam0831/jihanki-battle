/* ---------- 試合 ---------- */
let MATCH = null;
const CAM = { pos: new V3(0, 20, 40), look: new V3(), dist: 34, yaw: 0, mode: 'battle', orbit: 0 };
const G_UMB = new THREE.ConeGeometry(1.25, 0.6, 12, 1, true);
const UMB_TEX = canvasTex(128, 32, (c) => { for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? '#fff4e4' : '#e2412f'; c.fillRect(i * 128 / 12, 0, 128 / 12 + 1, 32); } });
function buildItemMesh(type) {
  const g = new THREE.Group();
  const bowl = () => { cylM(0.62, 0.42, 0.42, M(0x8a2a22), 0, 0.21, 0, g, 0.04, 14); cylM(0.6, 0.6, 0.04, M(0x2a1f1d), 0, 0.43, 0, g, false, 14); };
  if (type === 'kinako') { bowl(); const m = sphM(0.52, M(0xe9c98a), 0, 0.45, 0, g, 0.03, 12); m.scale.y = 0.6; }
  if (type === 'anko') { bowl(); const m = sphM(0.52, M(0x5a2328), 0, 0.45, 0, g, 0.03, 12); m.scale.y = 0.65; }
  if (type === 'zunda') { bowl(); const m = sphM(0.52, M(0x8fcf55), 0, 0.45, 0, g, 0.03, 12); m.scale.y = 0.6; }
  if (type === 'isobe') { boxM(0.9, 0.55, 0.65, M(0xe9c98d), 0, 0.3, 0, g, 0.04); boxM(0.95, 0.6, 0.32, M(0x1e2a1c), 0, 0.3, 0, g); }
  if (type === 'ichigo') { const m = mk(G_MOCHI_LOW, M(0xfffaf4), 0, 0.3, 0, g, 0.04); m.scale.setScalar(0.55); const s = mk(new THREE.ConeGeometry(0.22, 0.36, 10), M(0xe8344a), 0, 0.75, 0, g, 0.02); s.rotation.x = Math.PI; }
  if (type === 'mitsu') { cylM(0.3, 0.34, 0.8, M(0x2a160e), 0, 0.4, 0, g, 0.04, 10); cylM(0.12, 0.16, 0.3, M(0x2a160e), 0, 0.95, 0, g, false, 8); boxM(0.5, 0.3, 0.05, M(0xf2e8d0), 0, 0.42, 0.32, g); }
  const umb = new THREE.Group(); umb.position.y = 2.3; g.add(umb);
  const u = mk(G_UMB, M(0xffffff, { map: UMB_TEX, side: THREE.DoubleSide }), 0, 0, 0, umb); outline(u, 0.03);
  cylM(0.03, 0.03, 2.1, M(0x6a4a33), 0, -1.0, 0, umb, false, 4);
  const glow = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.1, 24).rotateX(-Math.PI / 2), basic(TOPS[type].col, { op: 0.6 })); glow.material.depthWrite = false; glow.position.y = 0.04; g.add(glow);
  g.userData.umb = umb; g.userData.glow = glow;
  return g;
}
const PROJ_GEO = new THREE.SphereGeometry(0.5, 12, 9);
class Match {
  constructor(cfg) {
    this.cfg = cfg; this.mode = cfg.mode; this.time = 0; this.state = 'count'; this.countT = cfg.demo ? 0 : 3.4; this.over = false; this.endT = 0;
    this.items = []; this.projs = []; this.traps = []; this.smokes = []; this.itemT = 7; this.koOrder = []; this.place = 0; this.timeLimit = cfg.time || 180;
    this.timeLeft = this.timeLimit; this.slow = 1; this.slowT = 0; this.demo = !!cfg.demo;
    MATCH = this;
    clearParticles(); clearFloatTexts();
    if (STAGE) STAGE.dispose();
    new Stage(cfg.stage, { lv: cfg.towerLv || 0 });
    this.fighters = cfg.roster.map((r, i) => new Fighter({ id: i, slot: i, name: r.name, skin: r.skin, kine: r.kine, emotes: r.emotes, ctrl: r.ctrl, diff: r.diff, team: cfg.team ? r.team : -1, pid: r.pid, stocks: this.mode === 'stock' ? cfg.stocks : this.mode === 'boss' ? (cfg.stocks || 3) : 99 }));
    this.local = this.fighters.find(f => f.ctrl === 'local') || null;
    if (this.local) this.local.isLocal = true;
    const sp = STAGE.spawns;
    this.fighters.forEach((f, i) => { const s = sp[i % sp.length]; f.spawnAt(s[0], s[1] + 0.2, s[2]); f.inv = 0; f.st = 'idle'; });
    if (this.mode === 'boss') { this.boss = new Boss(cfg.bossDiff || 0, this.fighters.length); }
    if (this.mode === 'tower') { this.cp = 0; this.towerT = 0; if (STAGE.towerItems) STAGE.towerItems.forEach((p, i) => this.items.push(this.makeItem(i % 2 ? 'kinako' : 'zunda', p.x, p.y, p.z, true))); }
    this.projMeshes = []; this.trapMeshes = [];
    CAM.mode = this.demo ? 'demo' : this.mode === 'tower' ? 'tower' : 'battle';
    this.snapCam();
  }
  byId(id) { return id === 99 ? this.boss : this.fighters[id]; }
  targets() { const L = this.fighters.filter(f => f.alive && !f.dead); if (this.boss && this.boss.st !== 'down') L.push(this.boss); return L; }
  aiTargets(f) { if (this.boss) return this.boss.st !== 'down' ? [this.boss] : []; return this.fighters.filter(o => f.isFoe(o)); }
  makeItem(type, x, y, z, landed) { const m = buildItemMesh(type); STAGE.dyn.add(m); return { type, x, y, z, vy: -2.6, landed: !!landed, t: landed ? 999 : 14, m, id: (this.itemSeq = (this.itemSeq || 0) + 1) }; }
  spawnTopping(type) {
    if (this.items.length >= 5) return;
    const p = STAGE.randomItemSpot(); type = type || pick(TOP_IDS);
    this.items.push(this.makeItem(type, p.x, p.y + 22, p.z, false));
    ev('itemDrop');
  }
  // 固定ステップ
  update(dt, localInp) {
    if (this.state === 'count') { this.countT -= dt; if (this.countT <= 0) { this.state = 'play'; ev('go'); } }
    const play = this.state === 'play' || this.demo;
    if (play && !this.over) { this.time += dt; if (this.mode === 'score') this.timeLeft = Math.max(0, this.timeLimit - this.time); if (this.mode === 'tower') this.towerT += dt; }
    AUTH = !NET.guest;
    // もちたちを動かす
    for (const f of this.fighters) {
      if (f.ctrl === 'local') { f.step(dt, play && !this.over && localInp ? localInp : NULL_IN); }
      else if (f.ctrl === 'cpu') { f.step(dt, play && !this.over ? f.ai.input(dt) : NULL_IN); }
      else if (f.ctrl === 'remote') netStepRemote(f, dt);
      else if (f.ctrl === 'puppet') netStepPuppet(f, dt);
    }
    if (localInp) { localInp.atkP = localInp.strP = localInp.jumpP = localInp.atkR = localInp.strR = false; localInp.emote = -1; }
    if (!AUTH) return;
    if (play) STAGE.update(dt);
    if (this.boss && play) this.boss.update(dt);
    this.bump();
    this.updItems(dt); this.updProjs(dt); this.updTraps(dt);
    if (play && !this.over) this.rules(dt);
  }
  bump() {
    const L = this.fighters;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j]; if (!a.alive || !b.alive || a.dead || b.dead) continue;
      if (Math.abs(a.p.y - b.p.y) > (a.h + b.h) * 0.5) continue;
      const dx = b.p.x - a.p.x, dz = b.p.z - a.p.z, d = Math.hypot(dx, dz), rr = (a.r + b.r) * 0.85;
      if (d < rr && d > 1e-4) {
        const push = (rr - d), wa = b.weight / (a.weight + b.weight), wb = 1 - wa, nx = dx / d, nz = dz / d;
        if (a.ctrl !== 'remote' && a.ctrl !== 'puppet') { a.p.x -= nx * push * wa; a.p.z -= nz * push * wa; }
        if (b.ctrl !== 'remote' && b.ctrl !== 'puppet') { b.p.x += nx * push * wb; b.p.z += nz * push * wb; }
        if (push > 0.15) { a.sqv -= 0.6; b.sqv -= 0.6; }
      }
    }
  }
  updItems(dt) {
    if (this.mode !== 'tower' && !this.demo || this.demo) {
      this.itemT -= dt;
      if (this.itemT <= 0 && this.state === 'play' || (this.demo && this.itemT <= 0)) { this.itemT = this.mode === 'boss' ? rand(8, 12) : rand(9, 14); if (this.mode !== 'tower') this.spawnTopping(); }
    }
    for (const it of this.items) {
      if (!it.landed) {
        it.y += it.vy * dt; const g = groundBelow(it.x, it.z, it.y);
        if (it.y <= g) { it.y = g; it.landed = true; ev('itemLand', it.id); }
        if (it.y < -30) it.t = 0;
      } else it.t -= dt;
      for (const f of this.fighters) {
        if (!f.alive || f.dead || f.st === 'respawn') continue;
        const c = f.center; const dx = c.x - it.x, dy = c.y - (it.y + 0.6), dz = c.z - it.z;
        if (dx * dx + dy * dy + dz * dz < (f.r + 1.1) ** 2) { giveTop(f, it.type); it.t = 0; it.got = true; break; }
      }
    }
    for (const it of this.items) if (it.t <= 0) { STAGE.dyn.remove(it.m); }
    this.items = this.items.filter(it => it.t > 0);
  }
  updProjs(dt) {
    for (const p of this.projs) {
      p.t -= dt; p.vy -= PHYS.g * 0.7 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const g = groundBelow(p.x, p.z, p.y + 0.5);
      let boom = false;
      if (p.y < g + 0.4) { if (p.k === 'mini' && p.t > 0.5) { p.y = g + 0.4; p.vy = Math.abs(p.vy) * 0.7 + 4; } else boom = true; }
      for (const f of this.targets()) {
        if (f.id === p.o || (p.k === 'mini' && f.isBoss)) continue;
        const o = this.byId(p.o); if (o && !o.isBoss && !f.isBoss && !o.isFoe(f)) continue;
        const c = f.center; if (c.distanceToSquared(new V3(p.x, p.y, p.z)) < (f.r + 0.6) ** 2) boom = true;
      }
      if (boom || p.t <= 0) {
        p.t = -1; const src = this.byId(p.o);
        ev('projBoom', p.k, r1(p.x), r1(p.y), r1(p.z));
        const rad = p.k === 'anko' ? 2.8 : 1.8;
        for (const f of this.targets()) {
          if (f.id === p.o || (p.k === 'mini' && f.isBoss)) continue;
          if (src && !src.isBoss && !f.isBoss && !src.isFoe(f)) continue;
          const c = f.center; const dx = c.x - p.x, dy = c.y - p.y, dz = c.z - p.z;
          if (dx * dx + dy * dy + dz * dz < (rad + f.r) ** 2) knockF(f, p.k === 'anko' ? { dmg: 11 * (src ? src.powMul : 1), dir: new V3(dx, 0, dz), base: 12, growth: 0.72, angle: 55, src: src && !src.isBoss ? src : null, hitlag: 0.08, word: 'あんこ!' } : { dmg: 8, dir: new V3(dx, 0, dz), base: 10, growth: 0.5, angle: 45, src: null, hitlag: 0.06 });
        }
      }
    }
    this.projs = this.projs.filter(p => p.t > 0);
  }
  updTraps(dt) {
    for (const t of this.traps) {
      t.t -= dt;
      for (const f of this.fighters) {
        if (f.id === t.o || !f.alive || f.dead || !f.onGround || f.stuck > 0 || f.inv > 0) continue;
        const o = this.byId(t.o); if (o && !o.isFoe(f)) continue;
        if (Math.hypot(f.p.x - t.x, f.p.z - t.z) < 1.2 && Math.abs(f.p.y - t.y) < 0.6) { f.stuck = 1.5; f.v.set(0, 0, 0); f.atk = null; f.kbSeq++; f.kbD = [0, 0, 0, 0, 0, 0, 0, 0, 1.5]; t.t = 0; ev('stuck', f.id); }
      }
    }
    this.traps = this.traps.filter(t => t.t > 0);
    for (const s of this.smokes) {
      s.t -= dt;
      for (const f of this.fighters) { if (f.id === s.o || !f.alive || f.dead || !f.onGround) continue; if (Math.hypot(f.p.x - s.x, f.p.z - s.z) < 1.3 && Math.abs(f.p.y - s.y) < 0.8) { if (f.slipT <= 0) ev('slip', f.id); f.slipT = 0.8; } }
    }
    this.smokes = this.smokes.filter(s => s.t > 0);
  }
  rules(dt) {
    const B = STAGE.bounds;
    for (const f of this.fighters) {
      if (!f.alive) continue;
      if (f.dead) { f.respawnT -= dt; if (f.respawnT <= 0) this.respawn(f); continue; }
      if (this.mode === 'tower') {
        const cp = STAGE.cps[this.cp];
        if (f.p.y < cp.y - 22) { ev('fall', f.id); this.respawn(f); }
        for (let i = this.cp + 1; i < STAGE.cps.length; i++) { const c = STAGE.cps[i]; if (Math.hypot(f.p.x - c.x, f.p.z - c.z) < 3.2 && Math.abs(f.p.y - c.y) < 1.5) { this.cp = i; ev('checkpoint', i); } }
        const G = STAGE.goal; if (f.onGround && f.p.y > G.y - 0.5 && Math.hypot(f.p.x - G.x, f.p.z - G.z) < G.r) this.finish(f);
        continue;
      }
      const out = f.p.y < B.yMin || Math.abs(f.p.x) > B.x || f.p.z < B.zMin || f.p.z > B.zMax || (f.p.y > B.yMax && f.hitstun > 0);
      if (out) this.ko(f);
    }
    if (this.mode === 'score' && this.timeLeft <= 0) this.finish();
    if (this.mode === 'stock' && !this.demo) {
      const alive = this.fighters.filter(f => f.alive);
      const teams = new Set(alive.map(f => f.team >= 0 ? 't' + f.team : 'f' + f.id));
      if (teams.size <= 1) this.finish();
    }
    if (this.mode === 'boss') {
      if (this.boss.st === 'down' && this.boss.t <= 0) this.finish(true);
      if (this.boss.st === 'down') this.boss.t -= dt;
      if (!this.fighters.some(f => f.alive)) this.finish(false);
    }
    if (this.demo) { const alive = this.fighters.filter(f => f.alive); if (alive.length <= 1) for (const f of this.fighters) if (!f.alive) { f.alive = true; f.stocks = 3; f.dmg = 0; this.respawn(f); } }
  }
  ko(f) {
    const B = STAGE.bounds;
    const dir = f.v.clone(); if (dir.lengthSq() < 1) dir.set(-f.p.x, 0, -f.p.z); dir.normalize();
    const kind = f.p.y > B.yMax - 2 ? 'star' : (f.p.z > B.zMax - 1 && f.v.z > 10 && Math.random() < 0.6) ? 'screen' : f.p.z < B.zMin + 1 && Math.random() < 0.5 ? 'star' : 'normal';
    f.dead = true; f.respawnT = 1.9; f.ms.falls++;
    const killer = f.lastHitBy && this.time - f.lastHitT < 8 && f.lastHitBy !== f ? f.lastHitBy : null;
    if (killer) { killer.ms.kos++; killer.score++; if (killer.ctrl === 'local') track('ko'); }
    if (this.mode === 'score') f.score -= 1;
    if (this.mode === 'stock') { f.stocks--; if (f.stocks <= 0) { f.alive = false; f.place = this.fighters.filter(o => o.alive).length + 1; this.koOrder.push(f); } }
    if (this.mode === 'boss') { f.stocks--; if (f.stocks <= 0) f.alive = false; }
    f.top = null; f.topT = 0; f.sizeT = 1; f.size = 1; f.giantT = 0; f.heat = 0; f.yaki = false;
    if (f.arm.st !== 'none') f.arm.st = 'none'; if (f.ctrl === 'local') tensionSet(0);
    const p = f.p.clone(); p.x = clamp(p.x, -B.x, B.x); p.z = clamp(p.z, B.zMin, B.zMax); p.y = clamp(p.y, B.yMin, B.yMax);
    const last = this.mode === 'stock' && this.fighters.filter(o => o.alive).length <= 1;
    ev('ko', f.id, r1(p.x), r1(p.y), r1(p.z), r2(dir.x), r2(dir.y), r2(dir.z), kind, killer ? killer.id : -1, last ? 1 : 0);
  }
  respawn(f) {
    if (this.mode === 'tower') { const c = STAGE.cps[this.cp]; f.spawnAt(c.x, c.y + 1.5, c.z); f.st = 'idle'; f.inv = 0.5; f.rsSeq++; return; }
    const C = STAGE.cam; const s = pick(STAGE.spawns);
    f.spawnAt(C.x + rand(-3, 3), Math.max(9, s[1] + 8), C.z + rand(-2, 2)); f.st = 'respawn'; f.stT = 0; f.dmg = 0; f.rsSeq++;
    ev('respawn', f.id);
  }
  finish(win) {
    if (this.over) return;
    this.over = true; this.endT = 0; this.slow = 0.3; this.slowT = 1.2;
    if (this.mode === 'tower') { this.towerWin = true; ev('end', 'tower'); }
    else if (this.mode === 'boss') { this.bossWin = !!win; ev('end', win ? 'bossWin' : 'bossLose'); }
    else ev('end', this.mode === 'score' ? 'time' : 'game');
  }
  ranking() {
    const L = this.fighters.slice();
    if (this.mode === 'stock') {
      if (this.cfg.team) { const winT = (L.find(f => f.alive) || {}).team; L.sort((a, b) => (b.team === winT) - (a.team === winT) || b.stocks - a.stocks || a.dmg - b.dmg); }
      else L.sort((a, b) => (b.alive - a.alive) || (a.alive ? b.stocks - a.stocks || a.dmg - b.dmg : a.place - b.place));
    } else if (this.mode === 'score') {
      if (this.cfg.team) { const ts = [0, 1].map(t => L.filter(f => f.team === t).reduce((s, f) => s + f.score, 0)); const w = ts[0] >= ts[1] ? 0 : 1; L.sort((a, b) => (b.team === w) - (a.team === w) || b.score - a.score); }
      else L.sort((a, b) => b.score - a.score || b.ms.kos - a.ms.kos || a.dmg - b.dmg);
    } else L.sort((a, b) => b.ms.dealt - a.ms.dealt);
    return L;
  }
  snapCam() { this.camTarget(1); CAM.pos.copy(this._cp); CAM.look.copy(this._cl); }
  camTarget(dt) {
    const C = STAGE.cam;
    this._cp = this._cp || new V3(); this._cl = this._cl || new V3();
    if (CAM.mode === 'tower' && this.local) {
      const f = this.local; const a = Math.atan2(f.p.z, f.p.x);
      CAM.yaw = damp(CAM.yaw || a, CAM.yaw + angDiff(CAM.yaw, a), 2.5, dt);
      const R0 = 7.2 + 4.2 + 14;
      this._cp.set(Math.cos(CAM.yaw) * R0, f.p.y + 6.5, Math.sin(CAM.yaw) * R0);
      this._cl.set(f.p.x * 0.6, f.p.y + 1.2, f.p.z * 0.6);
      return;
    }
    if (CAM.mode === 'result' && this.winnerF) {
      // 勝者を画面の左に（右側は結果パネル）
      const f = this.winnerF, s = f.size; const fw = f.fwd(new V3());
      const wide = innerWidth > innerHeight * 1.1, side = wide ? 0.6 * s : 0, look = wide ? 1.35 * s : 0;
      const rx = fw.z, rz = -fw.x;
      this._cp.set(f.p.x + fw.x * 9 * s + rx * side, f.p.y + 2.5 * s, f.p.z + fw.z * 9 * s + rz * side);
      this._cl.set(f.p.x + rx * (side + look), f.p.y + (wide ? 1.0 : 1.6) * s, f.p.z + rz * (side + look));
      return;
    }
    const pts = this.fighters.filter(f => f.alive && !f.dead).map(f => f.p);
    if (this.boss) pts.push(this.boss.p, this.boss.p);
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9, minY = 1e9, maxY = -1e9, sx = 0, sz = 0, sy = 0;
    for (const p of pts) { const x = clamp(p.x, -30, 30), z = clamp(p.z, -26, 24), y = clamp(p.y, -12, 26); minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); minY = Math.min(minY, y); maxY = Math.max(maxY, y); sx += x; sz += z; sy += y; }
    if (!pts.length) { minX = maxX = C.x; minZ = maxZ = C.z; minY = maxY = 0; sx = C.x; sz = C.z; sy = 0; }
    const n = Math.max(1, pts.length);
    const cx = lerp(sx / n, (minX + maxX) / 2, 0.6), cz = lerp(sz / n, (minZ + maxZ) / 2, 0.6), cy = lerp(sy / n, (minY + maxY) / 2, 0.5);
    const aspect = Math.max(0.7, camera.aspect);
    const spread = Math.max((maxX - minX) / aspect * 1.2, (maxZ - minZ) * 1.25, (maxY - minY) * 1.5);
    let dist = clamp(C.minDist + spread * 1.05, C.minDist, 64);
    if (this.demo) { CAM.orbit += dt * 0.08; dist = C.dist * 1.05; }
    const fx = lerp(C.x, cx, 0.75), fz = lerp(C.z, cz, 0.7), fy = lerp(C.y, cy, 0.55) + 1;
    const yaw = this.demo ? Math.sin(CAM.orbit) * 0.6 : 0;
    this._cl.set(fx, fy, fz);
    this._cp.set(fx + Math.sin(yaw) * dist * 0.92, fy + dist * 0.44, fz + Math.cos(yaw) * dist * 0.92);
  }
  vis(dt) {
    for (const f of this.fighters) f.vis.update(dt);
    if (this.boss) this.boss.vis(dt);
    STAGE.vis(dt);
    if (STAGE.lanterns) for (const l of STAGE.lanterns) { l.rotation.z = Math.sin(R.time * 1.3 + l.userData.bob) * 0.08; l.visible = l.position.distanceToSquared(CAM.pos) > 150; }
    if (STAGE.snow) for (let i = 0; i < 2; i++) FX.snowfall(CAM.look.x + rand(-26, 26), CAM.look.y + 22, CAM.look.z + rand(-20, 14));
    // トッピング
    for (const it of this.items) {
      it.m.position.set(it.x, it.y, it.z); it.m.rotation.y += dt * 1.6;
      const u = it.m.userData.umb; u.visible = !it.landed; if (!it.landed) { u.rotation.z = Math.sin(R.time * 3 + it.x) * 0.15; it.m.position.x += Math.sin(R.time * 2 + it.z) * 0.15; }
      it.m.userData.glow.material.opacity = 0.35 + Math.sin(R.time * 6) * 0.25;
      it.m.visible = !(it.landed && it.t < 3 && Math.floor(R.time * 10) % 2 === 0);
      if (it.landed && Math.random() < 0.08) FX.starTrail(it.x + rand(-0.6, 0.6), it.y + rand(0.3, 1.4), it.z + rand(-0.6, 0.6), TOPS[it.type].col);
    }
    // 飛び道具・わな
    while (this.projMeshes.length < this.projs.length) { const m = new THREE.Mesh(PROJ_GEO, M(0x5a2328)); outline(m, 0.05); scene.add(m); this.projMeshes.push(m); }
    this.projMeshes.forEach((m, i) => { const p = this.projs[i]; m.visible = !!p; if (p) { m.position.set(p.x, p.y, p.z); m.material = p.k === 'mini' ? M(0xfffaf0) : M(0x5a2328); m.scale.setScalar(p.k === 'mini' ? 1.3 : 1); } });
    while (this.trapMeshes.length < this.traps.length) { const m = new THREE.Mesh(new THREE.CircleGeometry(1.15, 18).rotateX(-Math.PI / 2), TRAP_MAT); m.renderOrder = 1; scene.add(m); this.trapMeshes.push(m); }
    this.trapMeshes.forEach((m, i) => { const t = this.traps[i]; m.visible = !!t; if (t) { m.position.set(t.x, t.y + 0.04, t.z); m.scale.setScalar(1 + Math.sin(R.time * 3 + i) * 0.05); } });
    for (const s of this.smokes) if (Math.random() < 0.15) spawnP(PN, s.x + rand(-0.6, 0.6), s.y + 0.2, s.z + rand(-0.6, 0.6), 0, 0.4, 0, 0.8, 0.7, 1.3, 0xe9c98a, 0, 0, 1);
    // カメラ
    this.camTarget(dt);
    const k = CAM.mode === 'result' ? 3 : CAM.mode === 'tower' ? 6 : 3.2;
    CAM.pos.x = damp(CAM.pos.x, this._cp.x, k, dt); CAM.pos.y = damp(CAM.pos.y, this._cp.y, k, dt); CAM.pos.z = damp(CAM.pos.z, this._cp.z, k, dt);
    CAM.look.x = damp(CAM.look.x, this._cl.x, k * 1.3, dt); CAM.look.y = damp(CAM.look.y, this._cl.y, k * 1.3, dt); CAM.look.z = damp(CAM.look.z, this._cl.z, k * 1.3, dt);
  }
  dispose() {
    for (const f of this.fighters) f.vis.dispose();
    if (this.boss) this.boss.dispose();
    for (const m of this.projMeshes.concat(this.trapMeshes)) scene.remove(m);
    if (STAGE) STAGE.dispose();
    tensionSet(0);
    if (MATCH === this) MATCH = null;
  }
}
const NULL_IN = { mx: 0, mz: 0, atkD: false, strD: false, jumpD: false, atkP: false, strP: false, jumpP: false, atkR: false, strR: false, emote: -1 };
function camRelative(raw) {
  const fx = CAM.look.x - CAM.pos.x, fz = CAM.look.z - CAM.pos.z, l = Math.hypot(fx, fz) || 1;
  const fwx = fx / l, fwz = fz / l, rx = -fwz, rz = fwx;
  return { mx: rx * raw.sx + fwx * -raw.sy, mz: rz * raw.sx + fwz * -raw.sy, atkD: raw.atkD, strD: raw.strD, jumpD: raw.jumpD, atkP: raw.atkP, strP: raw.strP, jumpP: raw.jumpP, atkR: raw.atkR, strR: raw.strR, emote: raw.emote };
}

/* ---------- 試合中の演出 ---------- */
EVH.go = () => { SFX.go(); announce('はじめ!', '', 900); };
EVH.itemDrop = () => { tone(1320, 0.15, { type: 'triangle', vol: 0.06, verb: 1 }); };
EVH.itemLand = () => { SFX.land(0.2); };
EVH.projBoom = (k, x, y, z) => { SFX.boom(); FX.puff(x, y, z, 14, k === 'anko' ? 0x5a2328 : 0xfffaf0, 6, 1); ring(x, y, z, 0.5, 3, 0.3, 0xffe0c0, { rx: Math.PI / 2 }); addShake(0.3); };
EVH.stuck = (id) => { const f = MATCH && MATCH.byId(id); if (f) { SFX.sticky(); floatText('ねばっ', f.p.clone().setY(f.p.y + 2), { size: 28, color: '#d8b890' }); } };
EVH.slip = (id) => { const f = MATCH && MATCH.byId(id); if (f) floatText('つるっ', f.p.clone().setY(f.p.y + 2), { size: 22, color: '#f0dca0' }); };
EVH.fall = (id) => { SFX.whistle(); };
EVH.checkpoint = (i) => { SFX.ok(); announce('中継地点', '', 900, true); };
EVH.respawn = (id) => { const f = MATCH && MATCH.byId(id); if (f) { SFX.pickup(); FX.puff(f.p.x, f.p.y, f.p.z, 12, 0xffffff, 4); } };
EVH.ko = (id, x, y, z, dx, dy, dz, kind, kid, last) => {
  const f = MATCH && MATCH.byId(id); if (!f) return;
  const p = new V3(x, y, z), d = new V3(dx, dy, dz);
  if (f.ctrl === 'puppet' || NET.guest) { f.dead = true; }
  SFX.ko(); addShake(1.2); flash(0.35);
  koBeam(p, d, f.col);
  FX.spark(x, y, z, 40, 0xffe27a, 16); FX.confetti(x, y, z, 18);
  if (kind === 'star') { setTimeout(() => { SFX.star(); }, 500); }
  if (kind === 'screen') screenSplat(f);
  const k = kid >= 0 && MATCH.byId(kid);
  const isMe = f.ctrl === 'local', meKill = k && k.ctrl === 'local';
  if (meKill) { announce('ふっとばし!', '', 700, true); }
  if (last) { MATCH.slow = 0.2; MATCH.slowT = 1.4; R.fovKick = 6; }
  else if (isMe || meKill) { MATCH.slow = 0.45; MATCH.slowT = 0.35; }
  if (k) { k.streak = (k.streakT > 0 ? (k.streak || 0) : 0) + 1; k.streakT = 6; if (k.streak >= 2) floatText(k.streak >= 3 ? 'もちもち無双!!' : 'ダブルふっとばし!', k.p.clone().setY(k.p.y + 4), { size: 40, color: '#ffd35a', life: 1.4 }); }
  hudKO(f);
};
EVH.end = (k) => {
  SFX.whistle();
  const txt = k === 'tower' ? '登頂!!' : k === 'bossWin' ? '討伐成功!!' : k === 'bossLose' ? 'ざんねん…' : k === 'time' ? 'そこまで!' : '勝負あり!';
  announce(txt, '', 2200);
  if (k === 'tower' || k === 'bossWin') { SFX.fanfare(); FX.confetti(CAM.look.x, CAM.look.y + 6, CAM.look.z, 80); }
};
function screenSplat(f) {
  const el = document.createElement('div'); el.className = 'splat';
  const s = Math.min(innerWidth, innerHeight) * 0.55;
  el.style.width = s + 'px'; el.style.height = s * 0.82 + 'px'; el.style.left = rand(0.1, 0.5) * innerWidth + 'px'; el.style.top = rand(0.05, 0.3) * innerHeight + 'px';
  el.style.background = hexToCss(f.skin.c); el.innerHTML = '<div class="eyes"><span>&gt;</span><span>&lt;</span></div>';
  document.body.appendChild(el); SFX.pettan(1); SFX.stick();
  el.animate([{ transform: 'scale(1.6) rotate(-6deg)', opacity: 0 }, { transform: 'scale(1) rotate(-2deg)', opacity: 1, offset: 0.08 }, { transform: 'translateY(0) scale(1,1)', opacity: 1, offset: 0.5 }, { transform: `translateY(${innerHeight * 0.9}px) scale(.9,1.3)`, opacity: 0.8 }], { duration: 2600, easing: 'ease-in' }).onfinish = () => el.remove();
  floatText('ぺたっ', f.p, { size: 30 });
}

/* ---------- HUD ---------- */
const HUD = { cards: [], tags: [], built: false, lastTimer: '' };
function hudBuild() {
  const M0 = MATCH; const box = $('cards'); box.innerHTML = ''; HUD.cards = [];
  for (const t of HUD.tags) t.el.remove(); HUD.tags = [];
  const show = !M0.demo;
  $('hud').classList.toggle('hidden', !show);
  for (const f of M0.fighters) {
    const el = document.createElement('div'); el.className = 'card' + (f.ctrl === 'local' ? ' me' : '');
    el.innerHTML = `<div class="band" style="background:${hexToCss(f.col)}"></div><div class="cn"></div><div class="tp hidden"></div><div class="sc hidden"></div><div class="pct">0<small>%</small></div><div class="stk"></div>`;
    el.querySelector('.cn').textContent = f.name;
    box.appendChild(el);
    HUD.cards.push({ f, el, pct: el.querySelector('.pct'), stk: el.querySelector('.stk'), tp: el.querySelector('.tp'), sc: el.querySelector('.sc'), last: {} });
    const tag = document.createElement('div'); tag.className = 'tagname' + (f.ctrl === 'local' ? ' me' : ''); tag.style.background = hexToCss(f.col);
    if (f.team >= 0 && f.team === 1) { tag.style.color = '#2a1f1d'; tag.style.textShadow = 'none'; }
    tag.textContent = f.ctrl === 'local' ? (NET.on ? f.name : '1P') : f.name; fxLayer.appendChild(tag);
    const off = document.createElement('div'); off.className = 'offind'; off.style.borderColor = hexToCss(f.col); fxLayer.appendChild(off);
    HUD.tags.push({ f, el: tag, off });
  }
  if (M0.mode === 'tower' || M0.mode === 'boss') box.classList.toggle('hidden', M0.mode === 'tower');
  else box.classList.remove('hidden');
  $('timer').classList.toggle('hidden', !(M0.mode === 'score' || M0.mode === 'boss'));
  $('bossBar').classList.toggle('hidden', M0.mode !== 'boss');
  $('towerHud').classList.toggle('hidden', M0.mode !== 'tower');
  $('eventBox').classList.add('hidden');
  $('netInfo').textContent = '';
}
function hudClear() { for (const t of HUD.tags) { t.el.remove(); t.off.remove(); } HUD.tags = []; $('cards').innerHTML = ''; HUD.cards = []; $('hud').classList.add('hidden'); $('poundUI').classList.add('hidden'); for (const b of bubbles) b.el.remove(); bubbles.length = 0; }
function hudHit(f) { const c = HUD.cards.find(c => c.f === f); if (c) { c.el.classList.remove('hitshake'); void c.el.offsetWidth; c.el.classList.add('hitshake'); } }
function hudKO(f) { const c = HUD.cards.find(c => c.f === f); if (c) { c.el.classList.remove('hitshake'); void c.el.offsetWidth; c.el.classList.add('hitshake'); } }
function pctColor(d) { const t = clamp(d / 150, 0, 1); const c = t < 0.5 ? mixHex(0xffffff, 0xffd24a, t * 2) : mixHex(0xffd24a, 0xe2412f, (t - 0.5) * 2); return hexToCss(c); }
let annTimer = 0;
function announce(text, sub, ms = 1200, small) {
  const a = $('announce'); a.innerHTML = `<span class="an${small ? '' : ''}" style="${small ? 'font-size:.5em' : ''}">${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>`;
  clearTimeout(annTimer); annTimer = setTimeout(() => a.innerHTML = '', ms);
}
const _s = {};
function hudUpdate(dt) {
  const M0 = MATCH; if (!M0 || M0.demo) return;
  for (const c of HUD.cards) {
    const f = c.f, L = c.last;
    const d = Math.floor(f.dmg);
    if (L.d !== d) { L.d = d; c.pct.innerHTML = `${d}<small>%</small>`; c.pct.style.color = pctColor(d); }
    const st = M0.mode === 'stock' || M0.mode === 'boss' ? f.stocks : -1;
    if (L.st !== st) { L.st = st; c.stk.innerHTML = st > 0 ? `<i style="background:${hexToCss(f.skin.c)}"></i>`.repeat(Math.min(st, 6)) : ''; }
    const tp = f.yaki ? '焼' : f.top ? TOPS[f.top].k : f.sizeT > 1.1 ? '巨' : '';
    if (L.tp !== tp) { L.tp = tp; c.tp.textContent = tp; c.tp.classList.toggle('hidden', !tp); c.tp.style.background = f.yaki ? '#ffb070' : f.top ? TOPS[f.top].css : '#f2b443'; c.tp.style.color = f.top === 'anko' || f.top === 'mitsu' || f.top === 'isobe' ? '#fff' : '#2a1f1d'; }
    if (M0.mode === 'score' && L.sc !== f.score) { L.sc = f.score; c.sc.textContent = (f.score > 0 ? '+' : '') + f.score; c.sc.classList.remove('hidden'); }
    const out = !f.alive; if (L.out !== out) { L.out = out; c.el.classList.toggle('out', out); }
  }
  if (M0.mode === 'score') { const t = fmtTime(M0.timeLeft, false); if (t !== HUD.lastTimer) { HUD.lastTimer = t; $('timer').textContent = t; $('timer').classList.toggle('hurry', M0.timeLeft < 30); if (M0.timeLeft < 10.5 && M0.timeLeft > 0 && M0.state === 'play') SFX.hurry(); } }
  if (M0.mode === 'boss') { const b = M0.boss; $('timer').textContent = fmtTime(M0.time, false); const w = (b.hp / b.maxHp * 100).toFixed(1) + '%'; $('bossBar').querySelector('i').style.width = w; $('bossBar').querySelector('b').style.width = w; }
  if (M0.mode === 'tower' && M0.local) { $('thH').textContent = Math.max(0, Math.floor(M0.local.p.y)); $('thT').textContent = fmtTime(M0.towerT); $('thBar').style.height = clamp(M0.local.p.y / STAGE.H * 100, 0, 100) + '%'; }
  // 頭の上の名前
  for (const t of HUD.tags) {
    const f = t.f; const vis = f.alive && !f.dead && (!f.hidden || f.ctrl === 'local');
    if (!vis) { t.el.style.display = 'none'; t.off.style.display = 'none'; continue; }
    worldToScreen(_v1.set(f.p.x, f.p.y + f.r * 2.3 + 0.8, f.p.z), _s);
    const onScreen = _s.z < 1 && _s.x > -20 && _s.x < innerWidth + 20 && _s.y > -20 && _s.y < innerHeight + 20;
    t.el.style.display = onScreen ? 'block' : 'none';
    if (onScreen) t.el.style.transform = `translate(${_s.x}px,${_s.y}px) translate(-50%,-100%)`;
    t.off.style.display = onScreen ? 'none' : 'block';
    if (!onScreen) { const x = clamp(_s.z > 1 ? innerWidth - _s.x : _s.x, 30, innerWidth - 30), y = clamp(_s.z > 1 ? innerHeight - _s.y : _s.y, 70, innerHeight - 110); t.off.style.transform = `translate(${x}px,${y}px)`; t.off.style.background = hexToCss(f.skin.c); }
  }
  // 餅つきのリズム表示
  const L0 = M0.local, pu = $('poundUI');
  if (L0 && L0.pound && !L0.dead) {
    pu.classList.remove('hidden'); worldToScreen(_v1.set(L0.p.x, L0.p.y + L0.r * 2 + 1.5, L0.p.z), _s);
    pu.style.left = _s.x + 'px'; pu.style.top = (_s.y - 60) + 'px';
    const P = L0.pound, k = clamp(P.t / P.per, 0, 1.4);
    const sc = lerp(2.6, 1, k); pu.querySelector('.pr-ring').style.transform = `scale(${sc})`;
    pu.querySelector('.pr-ring').style.borderColor = Math.abs(P.t - P.per) < 0.075 ? '#fff' : '#f2b443';
    pu.querySelector('.pr-count').textContent = `${P.beat}/${P.n}`;
  } else pu.classList.add('hidden');
}
let judgeTimer = 0;
function poundJudge(q) { const j = $('poundUI').querySelector('.pr-judge'); j.textContent = q === 2 ? '大成功' : q === 1 ? '成功' : 'ミス'; j.style.color = q === 2 ? '#ffe27a' : q === 1 ? '#fff' : '#aaa'; clearTimeout(judgeTimer); judgeTimer = setTimeout(() => j.textContent = '', 400); }
