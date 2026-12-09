/* ---------- おもちファイター ---------- */
const PHYS = { g: 40, maxFall: 30, runAcc: 90, runMax: 9.6, airAcc: 38, airMax: 8.8, fric: 75, jumpV: 15.8, djumpV: 14.4 };
const ATK = {
  jab1: { dur: 0.25, a0: 0.06, a1: 0.13, dmg: 3, base: 4.5, growth: 0.1, ang: 20, reach: 1.45, rad: 1.05, hl: 0.05, next: 'jab2', win: 0.12, sw: 0.3 },
  jab2: { dur: 0.27, a0: 0.06, a1: 0.14, dmg: 3.5, base: 5, growth: 0.12, ang: 25, reach: 1.5, rad: 1.05, hl: 0.05, next: 'jab3', win: 0.13, sw: 0.35 },
  jab3: { dur: 0.46, a0: 0.12, a1: 0.22, dmg: 7, base: 9.5, growth: 0.66, ang: 38, reach: 1.7, rad: 1.4, hl: 0.09, word: 'ぺったん!', sw: 0.6 },
  dash: { dur: 0.5, a0: 0.04, a1: 0.32, dmg: 8, base: 9.5, growth: 0.55, ang: 32, reach: 0.9, rad: 1.35, hl: 0.08, sw: 0.5, word: 'ごろん!' },
  smash: { dur: 0.52, a0: 0.08, a1: 0.19, dmg: 14, base: 12, growth: 1.08, ang: 36, reach: 1.9, rad: 1.6, hl: 0.13, sw: 1, word: 'どーん!!' },
  air: { dur: 0.42, a0: 0.05, a1: 0.28, dmg: 7, base: 7.5, growth: 0.45, ang: 46, reach: 0, rad: 1.95, hl: 0.06, sw: 0.5, spin: true },
  meteor: { dur: 9, a0: 0.0, a1: 9, dmg: 9, base: 8, growth: 0.55, ang: -65, reach: 0, rad: 1.3, hl: 0.1, sw: 0.7, word: 'ぺったん落とし!' },
};
const ATK_IDS = Object.keys(ATK);
let AUTH = true; // オフラインかホストのときだけ、当たり判定を決める
const _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _m3 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v1 = new V3(), _v2 = new V3(), _v3 = new V3(), UP = new V3(0, 1, 0);

class Fighter {
  constructor(o) {
    this.id = o.id; this.slot = o.slot; this.name = o.name; this.team = o.team ?? -1; this.ctrl = o.ctrl; this.diff = o.diff ?? 1; this.pid = o.pid || null;
    this.skin = SKIN[o.skin] || SKIN.shiro; this.kineDef = KINE[o.kine] || KINE.wood; this.emotes = o.emotes || ['bow', 'biyon', 'spin', 'puru'];
    this.col = this.team >= 0 ? TEAM_COL[this.team] : PCOLORS[this.slot % 8];
    this.p = new V3(); this.v = new V3(); this.face = 0;
    this.size = 1; this.sizeT = 1; this.giantT = 0; this.poundCD = 0;
    this.dmg = 0; this.stocks = o.stocks || 3; this.score = 0; this.alive = true; this.dead = false; this.respawnT = 0; this.place = 0;
    this.ms = { kos: 0, falls: 0, dealt: 0, sling: 0, greats: 0, giant: 0, wall: 0, top: 0, yaki: 0, freeze: 0, meteor: 0, maxKB: 0, flatSurvive: 0 };
    this.resetState();
    this.ai = o.ctrl === 'cpu' ? new AI(this) : null;
    this.kbSeq = 0; this.kbD = null; this.rsSeq = 0; this.netAtk = 0; this.netArm = 0; this.poundEv = []; this.poundEvSeq = 0;
    this.vis = new FighterVis(this);
  }
  resetState() {
    this.st = 'air'; this.stT = 0; this.onGround = false; this.ground = null; this.jumps = 1; this.coyote = 0; this.airGrab = 2;
    this.hitstun = 0; this.hitlag = 0; this.inv = 0; this.tumble = false; this.lastHitBy = null; this.lastHitT = -99;
    this.atk = null; this.combo = 0; this.comboT = 0; this.atkHeld = 0; this.charge = 0; this.atkSeq = this.atkSeq || 0;
    this.arm = { st: 'none', t: 0, tip: new V3(), tgt: new V3(), mode: '', victim: null, len: 0, hold: false, ten: 0, rest: 0, cd: 0, seq: this.arm ? this.arm.seq : 0, hitDone: false };
    this.sling = 0; this.slingHit = new Set(); this.flame = 0;
    this.top = null; this.topT = 0; this.heat = 0; this.yaki = false; this.buff = {};
    this.frozen = 0; this.flat = 0; this.stuck = 0; this.slipT = 0; this.hidden = false; this.inUsu = null; this.wallN = null; this.wallT = 0; this.wallCD = 0;
    this.pound = null; this.emote = null; this.emoteT = 0; this.trapT = 0; this.smokeT = 0; this.beanCD = 0;
    this.sq = 1; this.sqv = 0; this.spin = 0; this.spinYaw = 0; this.landImpact = 0;
  }
  get r() { return 0.85 * this.size; }
  get h() { return 1.3 * this.size; }
  get weight() { return this.size * this.size * (this.top === 'anko' ? 1.7 : 1); }
  get powMul() { return Math.pow(this.size, 0.85) * (this.yaki ? 1.6 : 1) * (this.buff.daikichi > 0 ? 1.3 : 1) * (this.top === 'anko' ? 1.15 : 1); }
  get spdMul() { return (this.top === 'kinako' ? 1.42 : 1) * (this.buff.daikichi > 0 ? 1.15 : 1) * (this.buff.zunda > 0 ? 1.2 : 1) * (this.top === 'anko' ? 0.88 : 1) * (1 / Math.pow(this.size, 0.25)); }
  get center() { return new V3(this.p.x, this.p.y + this.r * 0.85, this.p.z); }
  fwd(out = _v1) { return out.set(Math.sin(this.face), 0, Math.cos(this.face)); }
  isFoe(o) { return o !== this && o.alive && !o.dead && (this.team < 0 || o.team !== this.team); }
  spawnAt(x, y, z) {
    this.resetState(); this.p.set(x, y, z); this.v.set(0, 0, 0); this.dead = false; this.inv = 2.2; this.st = 'air';
    this.face = Math.atan2(-x, -z) || 0; this.vis.reset();
  }
  // 1ステップ分の動き（自分・CPU・ゲスト自身）
  step(dt, inp) {
    if (this.dead || !this.alive) return;
    this.timers(dt);
    if (this.hitlag > 0) { this.hitlag -= dt; return; }
    if (inp.emote >= 0 && !this.atk && this.st !== 'hit' && this.arm.st === 'none') this.startEmote(this.emotes[inp.emote % this.emotes.length]);
    // 動けない状態
    if (this.frozen > 0) { this.frozen -= dt; if (inp.atkP || inp.jumpP || inp.strP) this.frozen -= 0.12; this.physics(dt, null); if (this.frozen <= 0) ev('thaw', this.id); return; }
    if (this.flat > 0) { this.flat -= dt; if (inp.atkP || inp.jumpP || inp.strP) this.flat -= 0.1; this.v.x = this.v.z = 0; this.physics(dt, null); if (this.flat <= 0) { this.sqv = 6; ev('unflat', this.id); } return; }
    if (this.stuck > 0) { this.stuck -= dt; if (inp.atkP || inp.jumpP || inp.strP) this.stuck -= 0.15; this.v.x *= 0.5; this.v.z *= 0.5; this.physics(dt, null); return; }
    if (this.st === 'respawn') { this.v.set(0, 0, 0); this.stT += dt; if (this.stT > 3 || Math.abs(inp.mx) + Math.abs(inp.mz) > 0.3 || inp.jumpP || inp.atkP || inp.strP) { this.st = 'air'; this.jumps = 1; } else return; }
    if (this.hitstun > 0) {
      this.hitstun -= dt;
      if (this.hitstun <= 0) { this.st = this.onGround ? 'idle' : 'air'; }
      this.physics(dt, null); return;
    }
    if (this.st === 'pound') { this.stepPound(dt, inp); this.physics(dt, null); return; }
    if (this.st === 'wall') { this.stepWall(dt, inp); return; }
    if (this.emote) { if (Math.hypot(inp.mx, inp.mz) > 0.3 || inp.atkP || inp.jumpP || inp.strP) this.emote = null; else { this.emoteT += dt; if (this.emoteT > 1.6) this.emote = null; this.physics(dt, null); return; } }
    this.stepArm(dt, inp);
    this.stepAttack(dt, inp);
    if (this.sling > 0) { this.sling -= dt; this.slingHits(); }
    if (this.flame > 0) { this.flame -= dt; this.flameHits(); }
    // ジャンプ
    if (inp.jumpP && this.canAct() && this.arm.st !== 'attached') {
      if (this.onGround || this.coyote > 0) this.jump(PHYS.jumpV, inp);
      else if (this.jumps > 0) { this.jumps--; this.jump(PHYS.djumpV, inp, true); }
    }
    if (this.st === 'charge') { this.v.x *= Math.exp(-dt * 12); this.v.z *= Math.exp(-dt * 12); this.physics(dt, null); return; }
    this.physics(dt, this.atk && !this.atk.def.spin && this.onGround ? null : inp);
  }
  canAct() { return !this.atk || this.atk.t > this.atk.def.dur * 0.8; }
  timers(dt) {
    if (this.inv > 0) this.inv -= dt;
    if (this.comboT > 0) this.comboT -= dt;
    if (this.coyote > 0) this.coyote -= dt;
    if (this.beanCD > 0) this.beanCD -= dt;
    if (this.slipT > 0) this.slipT -= dt;
    if (this.wallCD > 0) this.wallCD -= dt;
    if (this.arm.cd > 0) this.arm.cd -= dt;
    if (this.poundCD > 0) this.poundCD -= dt;
    for (const k in this.buff) if (this.buff[k] > 0) this.buff[k] -= dt;
    if (AUTH) {
      if (this.topT > 0) { this.topT -= dt; if (this.topT <= 0) { this.top = null; ev('topEnd', this.id); } }
      if (this.giantT > 0) { this.giantT -= dt; if (this.giantT <= 0) { this.sizeT = 1; ev('shrink', this.id); } }
    }
    this.size = damp(this.size, this.sizeT, 3.5, dt);
    this.stT += dt;
  }
  jump(vy, inp, air) {
    const mul = (this.top === 'kinako' ? 1.28 : 1) * (this.buff.daikichi > 0 ? 1.08 : 1) / Math.pow(this.size, 0.15);
    this.v.y = vy * mul; this.onGround = false; this.ground = null; this.coyote = 0;
    if (air && inp && (inp.mx || inp.mz)) { const s = PHYS.airMax * this.spdMul; this.v.x = lerp(this.v.x, inp.mx * s, 0.7); this.v.z = lerp(this.v.z, inp.mz * s, 0.7); }
    this.sq = 1.32; this.sqv = 0; this.st = 'air';
    if (this.atk && this.atk.def !== ATK.air) this.atk = null;
    ev(air ? 'djump' : 'jump', this.id);
  }
  // 物理（重力・移動・床・かべ）
  physics(dt, inp) {
    const v = this.v, p = this.p;
    const ctl = inp && this.hitstun <= 0;
    if (ctl) {
      const spd = (this.onGround ? PHYS.runMax : PHYS.airMax) * this.spdMul * (this.st === 'charge' ? 0 : 1);
      const acc = (this.onGround ? PHYS.runAcc : PHYS.airAcc) * (this.slipT > 0 ? 0.25 : 1) * (this.onGround && this.ground && this.ground.slide ? 0.4 : 1);
      const tx = inp.mx * spd, tz = inp.mz * spd;
      const dx = tx - v.x, dz = tz - v.z, d = Math.hypot(dx, dz);
      if (d > 0.001) {
        const has = inp.mx || inp.mz;
        const a = has ? acc : (this.onGround ? PHYS.fric * (this.slipT > 0 ? 0.12 : 1) * (this.ground && this.ground.slide ? 0.08 : 1) : 4);
        const s = Math.min(d, a * dt); v.x += dx / d * s; v.z += dz / d * s;
      }
      if ((inp.mx || inp.mz) && !this.atk && this.arm.st !== 'attached') this.face += angDiff(this.face, Math.atan2(inp.mx, inp.mz)) * Math.min(1, dt * 16);
    } else if (this.onGround) {
      const f = this.flat > 0 || this.frozen > 0 ? 40 : this.tumble ? 18 : 26;
      const k = Math.exp(-f * dt * (this.slipT > 0 ? 0.15 : 1)); v.x *= k; v.z *= k;
    } else {
      const k = Math.exp(-dt * (this.tumble ? 0.25 : 0.8)); v.x *= k; v.z *= k;
    }
    // 重力
    let g = PHYS.g * (this.tumble && this.hitstun > 0 ? 0.78 : 1) * (this.sling > 0 ? 0.35 : 1) * (this.st === 'wall' ? 0 : 1);
    if (this.arm.st === 'attached') g *= 0.85;
    if (!this.onGround) v.y = Math.max(-PHYS.maxFall * (this.st === 'meteor' ? 1.6 : 1), v.y - g * dt);
    // 風・傾き・すべり台
    if (STAGE.wind.x || STAGE.wind.z) { const k = (this.onGround ? 0.45 : 1) / Math.sqrt(this.weight); v.x += STAGE.wind.x * k * dt; v.z += STAGE.wind.z * k * dt; }
    if (this.onGround && this.ground) {
      if (this.ground.tilt) { v.x += -STAGE.tilt.tx * PHYS.g * 0.75 * dt; v.z += STAGE.tilt.tz * PHYS.g * 0.75 * dt; }
      if (this.ground.slide) { const c = this.ground; const sl = (c.y1 - c.y0) / (2 * (c.axis === 'x' ? c.hx : c.hz)); const a = -sl * PHYS.g * 1.1; if (c.axis === 'x') v.x += a * dt; else v.z += a * dt; if (Math.random() < 0.3) FX.dust(p.x, p.y, p.z, 0xffe0e8); }
    }
    // 上昇気流（七輪）
    for (const z of STAGE.zones) {
      if (z.t !== 'updraft') continue;
      const dx = p.x - z.x, dz = p.z - z.z;
      if (dx * dx + dz * dz < z.r * z.r && p.y > z.y0 && p.y < z.y1) { const k = 1.25 - (p.y - z.y0) / (z.y1 - z.y0); v.y = Math.min(16, v.y + z.k * k * dt / Math.sqrt(this.weight)); if (this.onGround && v.y > 0) { this.onGround = false; this.ground = null; } }
    }
    // 乗っている床が動く
    if (this.onGround && this.ground) { p.y = colTop(this.ground, p.x, p.z); }
    const prevY = p.y;
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
    // かべ
    const hit = pushOut(p, this.r * 0.92, this.h);
    if (hit) {
      const vn = v.x * hit.x + v.z * hit.z;
      if (vn < 0) {
        const sp = Math.hypot(v.x, v.z);
        if (this.tumble && this.hitstun > 0 && sp > 13) { v.x -= 1.55 * vn * hit.x; v.z -= 1.55 * vn * hit.z; ev('wallBounce', this.id); this.hitstun *= 0.7; }
        else { v.x -= vn * hit.x; v.z -= vn * hit.z; }
      }
      if (!this.onGround && hit.c.sticky && this.wallCD <= 0 && v.y < 7 && this.hitstun <= 0 && this.st !== 'meteor' && this.arm.st !== 'attached' && this.sling <= 0) {
        const into = inp ? -(inp.mx * hit.x + inp.mz * hit.z) : 0;
        if (into > 0.25 || this.tumble || (this.ctrl === 'cpu' && p.y < colTop(hit.c, p.x, p.z) - 0.4)) this.enterWall(hit);
      }
    }
    // 床
    if (v.y <= 0) {
      const wasG = this.onGround;
      const gp = groundProbe(p.x, p.z, wasG ? Math.max(prevY, p.y) + 0.5 : prevY, wasG ? p.y - 0.6 : p.y, this.r * 0.42, false);
      if (gp) this.land(gp, v.y);
      else { if (this.onGround) { this.coyote = 0.1; } this.onGround = false; this.ground = null; if (this.st === 'idle' || this.st === 'run') this.st = 'air'; }
    } else { this.onGround = false; this.ground = null; }
    this.zones(dt);
  }
  land(gp, vy) {
    const impact = -vy;
    const was = this.onGround;
    this.p.y = gp.y; this.ground = gp.c;
    if (gp.c.bounce && (impact > 1 || !was)) {
      this.v.y = gp.c.bounce * (this.top === 'anko' ? 0.8 : 1); this.onGround = false; this.ground = null; this.jumps = 1; this.airGrab = 2; this.sq = 0.6;
      if (this.st === 'meteor') this.endMeteor();
      ev('tramp', this.id); return;
    }
    if (this.tumble && this.hitstun > 0 && impact > 14) { this.v.y = impact * 0.42; this.onGround = false; this.ground = null; this.hitstun *= 0.8; ev('groundBounce', this.id); return; }
    this.v.y = 0; this.onGround = true;
    if (!was) {
      this.jumps = 1; this.airGrab = 2; this.landImpact = impact;
      if (impact > 3) { this.sqv -= impact * 0.11; ev('land', this.id, r1(Math.min(1, impact / 30))); }
      if (this.st === 'meteor') this.endMeteor();
      else if (this.top === 'anko' && impact > 13 && AUTH) this.shockwave(3.4, 6, 8, 0.4);
      if (this.sling > 0) this.sling = Math.min(this.sling, 0.05);
      if (this.hitstun <= 0) { this.tumble = false; if (this.st === 'air' || this.st === 'hit') this.st = 'idle'; }
    }
    if (this.st === 'air') this.st = 'idle';
  }
  zones(dt) {
    this.hidden = false; this.inUsu = null;
    let hot = false;
    for (const z of STAGE.zones) {
      const dx = this.p.x - z.x, dz = this.p.z - z.z, d2 = dx * dx + dz * dz;
      if (z.t === 'usu') { if (d2 < z.r * z.r && Math.abs(this.p.y - z.y) < 0.3 && this.onGround) this.inUsu = z; }
      else if (z.t === 'hide') { if (d2 < z.r * z.r && this.p.y > z.y0 && this.p.y < z.y1) { this.hidden = true; if (AUTH && this.dmg > 0) this.dmg = Math.max(0, this.dmg - dt * 1.5); } }
      else if (z.t === 'heat') { if (d2 < z.r * z.r && this.p.y > z.y0 && this.p.y < z.y1) hot = true; }
    }
    if (!AUTH) return;
    if (hot) this.heat = Math.min(100, this.heat + dt * 34); else this.heat = Math.max(0, this.heat - dt * 6);
    if (!this.yaki && this.heat >= 50) { this.yaki = true; ev('yaki', this.id); if (this.ctrl === 'local') track('yaki'); this.ms.yaki++; }
    if (this.yaki && this.heat < 25) { this.yaki = false; }
    if (this.yaki && this.heat >= 100) { this.heat = 0; this.yaki = false; this.burst(); }
    // トッピングの残すもの
    if (this.top === 'kinako') { this.smokeT -= dt; if (this.smokeT <= 0 && Math.hypot(this.v.x, this.v.z) > 3) { this.smokeT = 0.18; MATCH.smokes.push({ x: this.p.x, y: this.p.y, z: this.p.z, t: 3, o: this.id }); } }
    if (this.top === 'mitsu') { this.trapT -= dt; if (this.trapT <= 0 && this.onGround) { this.trapT = 1.6; const mine = MATCH.traps.filter(t => t.o === this.id); if (mine.length >= 3) MATCH.traps.splice(MATCH.traps.indexOf(mine[0]), 1); MATCH.traps.push({ x: r1(this.p.x - Math.sin(this.face) * 1.2), y: r1(this.p.y), z: r1(this.p.z - Math.cos(this.face) * 1.2), t: 9, o: this.id }); } }
  }
  enterWall(hit) {
    this.st = 'wall'; this.wallN = { x: hit.x, z: hit.z, c: hit.c }; this.wallT = hit.c.stickyPlus ? 4 : 2.6; this.v.set(0, 0, 0);
    this.jumps = 1; this.airGrab = Math.max(this.airGrab, 1); this.tumble = false; this.atk = null; this.face = Math.atan2(-hit.x, -hit.z);
    this.sq = 0.75; ev('stick', this.id); this.ms.wall++; if (this.ctrl === 'local') track('wall');
  }
  stepWall(dt, inp) {
    this.wallT -= dt;
    this.p.y -= dt * (this.wallN.c.stickyPlus ? 0.35 : 1.1);
    const n = this.wallN;
    // かべにくっついたまま
    const r = this.r * 0.92; const c = n.c;
    if (inp.jumpP) {
      this.st = 'air'; this.wallCD = 0.35; const away = Math.max(0, inp.mx * n.x + inp.mz * n.z);
      this.v.set(n.x * (7 + away * 3), 15.5, n.z * (7 + away * 3)); this.face = Math.atan2(n.x, n.z); this.sq = 1.35; ev('jump', this.id); return;
    }
    if (inp.strP) { this.st = 'air'; this.wallCD = 0.3; this.stepArm(dt, inp); this.physics(dt, inp); return; }
    if (this.wallT <= 0 || this.p.y < c.bot - 0.5) { this.st = 'air'; this.wallCD = 0.5; }
    this.v.set(0, 0, 0);
    const hit = pushOut(this.p, r, this.h);
    if (!hit && this.st === 'wall') { this.p.x -= n.x * 0.05; this.p.z -= n.z * 0.05; }
    const gp = groundProbe(this.p.x, this.p.z, this.p.y + 0.6, this.p.y, this.r * 0.42);
    if (gp && gp.c !== c) { this.st = 'idle'; this.land(gp, -1); }
    this.zones(dt);
  }
  /* --- 攻撃 --- */
  startAtk(id) {
    const def = ATK[id]; this.atkSeq = (this.atkSeq + 1) % 1000;
    this.atk = { id, def, t: 0, hit: new Set(), seq: this.atkSeq, ch: this.charge };
    this.emote = null;
    if (id === 'dash') { const f = this.fwd(); this.v.x = f.x * 14 * this.spdMul; this.v.z = f.z * 14 * this.spdMul; }
    if (id === 'air') { this.v.y = Math.max(this.v.y, 3); }
    if (id === 'meteor') { this.v.y = -32; this.v.x *= 0.35; this.v.z *= 0.35; this.st = 'meteor'; }
    ev('swing', this.id, def.sw);
  }
  stepAttack(dt, inp) {
    const a = this.atk;
    // 餅つきの臼の上なら、つくで餅つき開始
    if (inp.atkP && this.inUsu && this.onGround && !a && this.poundCD <= 0 && this.arm.st === 'none' && !(this.ctrl === 'remote')) { this.startPound(); return; }
    if (inp.atkP) this.atkHeld = 0; else if (inp.atkD) this.atkHeld += dt;
    if (this.st === 'charge') {
      this.charge = Math.min(1.25, this.charge + dt);
      if (!inp.atkD || this.charge >= 1.25) { this.st = 'idle'; this.startAtk('smash'); }
      return;
    }
    if (a) {
      a.t += dt;
      if (AUTH) this.atkHits(a);
      if (a.id === 'meteor') { if (this.onGround) this.endMeteor(); return; }
      if (a.t >= a.def.dur) { this.atk = null; if (a.def.next) this.comboT = 0.22; }
      else if (inp.atkP && a.def.next && a.t > a.def.dur - a.def.win - 0.08 && this.onGround) { this.combo++; this.startNext(a.def.next); }
      // 長押しで力ため（地上）
      if (this.atk && this.atk.id === 'jab1' && inp.atkD && this.atkHeld > 0.2 && this.onGround) { this.atk = null; this.st = 'charge'; this.charge = 0; ev('charge', this.id); }
      if (this.atk && this.atk.id === 'air' && inp.atkD && this.atkHeld > 0.22 && !this.onGround) { this.atk = null; this.startAtk('meteor'); }
      return;
    }
    if (inp.atkP && this.arm.st !== 'attached') {
      if (!this.onGround) { this.startAtk('air'); return; }
      const sp = Math.hypot(this.v.x, this.v.z);
      if (this.comboT > 0 && this.combo > 0) { this.startNext(this.combo === 1 ? 'jab2' : 'jab3'); return; }
      this.combo = 0;
      if (sp > 7.4 * Math.max(1, this.spdMul * 0.9)) { this.startAtk('dash'); return; }
      this.startAtk('jab1'); this.combo = 1;
    }
  }
  startNext(id) {
    if (id === 'jab3' && this.top === 'anko' && AUTH) { this.startAtk('jab3'); this.throwAnko(); this.combo = 0; return; }
    this.startAtk(id); if (id === 'jab3') this.combo = 0; else this.combo = 2;
  }
  endMeteor() { if (this.atk && this.atk.id === 'meteor') { this.atk = null; this.st = 'idle'; ev('meteorLand', this.id); if (AUTH) this.shockwave(3.2 * this.size, 6, 7.5, 0.35); } }
  hitboxOf(a) {
    const f = this.fwd(_v2); const s = this.size;
    return { x: this.p.x + f.x * a.def.reach * s, y: this.p.y + this.r * 0.85 + (a.id === 'meteor' ? -0.4 : 0), z: this.p.z + f.z * a.def.reach * s, r: a.def.rad * s };
  }
  atkHits(a) {
    const d = a.def; if (a.t < d.a0 || a.t > d.a1) return;
    const hb = this.hitboxOf(a);
    for (const o of MATCH.targets()) {
      if (o === this || a.hit.has(o.id) || !(o.isBoss ? true : this.isFoe(o))) continue;
      if (o.inv > 0 && !o.isBoss) continue;
      const oc = o.center ? o.center : o.p;
      const dx = oc.x - hb.x, dy = oc.y - hb.y, dz = oc.z - hb.z, rr = hb.r + o.r;
      if (dx * dx + dy * dy + dz * dz > rr * rr) continue;
      a.hit.add(o.id);
      const ch = a.id === 'smash' ? 1 + a.ch * 0.65 : 1;
      const dir = d.spin ? new V3(oc.x - this.p.x, 0, oc.z - this.p.z) : this.fwd(new V3());
      knockF(o, { dmg: d.dmg * this.powMul * ch, dir, base: d.base * ch, growth: d.growth, angle: d.ang, src: this, hitlag: d.hl * (a.id === 'smash' ? 0.8 + a.ch * 0.6 : 1), freeze: this.top === 'ichigo', word: d.word });
      if (a.id === 'meteor' && this.ctrl === 'local') track('meteor');
    }
  }
  shockwave(rad, dmg, base, growth) {
    ev('shock', this.id, r1(rad));
    for (const o of MATCH.targets()) {
      if (o === this || (!o.isBoss && !this.isFoe(o))) continue;
      const dx = o.p.x - this.p.x, dz = o.p.z - this.p.z, d = Math.hypot(dx, dz);
      if (d < rad + o.r && Math.abs(o.p.y - this.p.y) < 2.2 && (o.isBoss || o.onGround)) knockF(o, { dmg: dmg * this.powMul, dir: new V3(dx, 0, dz), base, growth, angle: 62, src: this, hitlag: 0.06 });
    }
  }
  throwAnko() {
    const f = this.fwd(new V3());
    MATCH.projs.push({ k: 'anko', o: this.id, x: this.p.x + f.x, y: this.p.y + this.r * 1.6, z: this.p.z + f.z, vx: f.x * 15 + this.v.x * 0.4, vy: 8, vz: f.z * 15 + this.v.z * 0.4, t: 2.5 });
  }
  burst() {
    ev('burst', this.id);
    for (const o of MATCH.targets()) { if (o === this) continue; const dx = o.p.x - this.p.x, dz = o.p.z - this.p.z, d = Math.hypot(dx, dz); if (d < 4.5) knockF(o, { dmg: 12, dir: new V3(dx, 0, dz), base: 14, growth: 0.7, angle: 50, src: this, hitlag: 0.1 }); }
    knockF(this, { dmg: 16, dir: this.fwd(new V3()).negate(), base: 17, growth: 0.55, angle: 70, src: null, hitlag: 0.1, self: true });
  }
  /* --- びよーん（腕をのばす） --- */
  handPos(out) { const f = this.fwd(_v2); return out.set(this.p.x + f.x * this.r * 0.7, this.p.y + this.r * 0.95, this.p.z + f.z * this.r * 0.7); }
  pickArmTarget(inp) {
    const aim = (inp.mx || inp.mz) ? new V3(inp.mx, 0, inp.mz).normalize() : this.fwd(new V3());
    const c = this.center.clone(), s = this.size;
    // 1) 前にいる相手
    let best = null, bs = 1e9;
    for (const o of MATCH.targets()) {
      if (o === this || (!o.isBoss && !this.isFoe(o)) || o.hidden) continue;
      const oc = o.center ? o.center.clone() : o.p.clone(); const d = oc.clone().sub(c); const dy = d.y; d.y = 0; const dist = d.length();
      if (dist > 8.5 * s + (o.isBoss ? o.r : 0) || Math.abs(dy) > 4 + (o.isBoss ? 3 : 0)) continue;
      const dot = dist > 0.01 ? d.dot(aim) / dist : 1; if (dot < 0.55) continue;
      const sc = dist * (1.6 - dot); if (sc < bs) { bs = sc; best = { mode: 'enemy', victim: o, p: oc }; }
    }
    if (best) return best;
    // 2) つかめる物（門松・海老天・ちょうちん など）
    let ba = null; bs = 1e9;
    for (const an of STAGE.anchors) {
      const d = an.p.clone().sub(c); const dist = d.length(); if (dist > 15.5 || dist < 1.5) continue;
      const h = new V3(d.x, 0, d.z); const hl = h.length(); const dot = hl > 0.5 ? h.dot(aim) / hl : 0.8;
      if (dot < -0.1 && this.onGround) continue;
      const sc = dist * (1.8 - dot) - (this.onGround ? 0 : Math.max(0, d.y) * 0.3); if (sc < bs) { bs = sc; ba = { mode: 'anchor', p: an.p.clone() }; }
    }
    // 3) 空中なら、ステージのふち
    if (!this.onGround) {
      const rim = nearestRim(this.p, 14 * s);
      if (rim) { const dr = rim.distanceTo(c); if (!ba || dr < ba.p.distanceTo(c) * 0.85 || rim.y > c.y) return { mode: 'rim', p: rim }; }
    }
    if (ba) return ba;
    return { mode: 'whiff', p: c.clone().addScaledVector(aim, 6.5 * s).setY(c.y + 0.3) };
  }
  stepArm(dt, inp) {
    const A = this.arm;
    if (inp.strP && A.st === 'none' && A.cd <= 0 && !this.atk && this.st !== 'charge') {
      if (this.top === 'isobe' && this.onGround) { this.startFlame(); return; }
      if (!this.onGround && this.airGrab <= 0) { ev('bad', this.id); return; }
      const t = this.pickArmTarget(inp);
      if (t.mode === 'whiff' && this.top === 'isobe') { this.startFlame(); return; }
      A.st = 'out'; A.t = 0; A.reached = false; A.mode = t.mode; A.victim = t.victim || null; A.tgt.copy(t.p); this.handPos(A.tip); A.hold = true; A.ten = 0; A.hitDone = false; A.seq = (A.seq + 1) % 1000;
      if (!this.onGround) this.airGrab--;
      const d = _v1.copy(A.tgt).sub(this.p); this.face = Math.atan2(d.x, d.z);
      ev('armOut', this.id); this.emote = null;
    }
    if (A.st === 'none') return;
    A.t += dt;
    if (!inp.strD) A.hold = false;
    const hand = this.handPos(new V3());
    if (A.st === 'out') {
      if (A.victim) A.tgt.copy(A.victim.center ? A.victim.center : A.victim.p);
      const d = _v1.copy(A.tgt).sub(A.tip), dist = d.length(), step = 75 * dt;
      if (dist <= step) {
        A.tip.copy(A.tgt);
        if (A.mode === 'enemy') {
          A.reached = true;
          if (AUTH && !A.hitDone) { A.hitDone = true; const o = A.victim; if (o && (o.isBoss || (this.isFoe(o) && o.inv <= 0))) { const pull = this.p.clone().sub(o.p); knockF(o, { dmg: 5 * this.powMul, dir: pull, base: 8.5, growth: 0.12, angle: 18, src: this, hitlag: 0.05, word: 'びよーん!', grab: true, freeze: this.top === 'ichigo' }); } }
          A.st = 'back';
        } else if (A.mode === 'whiff') { A.st = 'back'; }
        else { A.st = 'attached'; A.len = Math.max(2, A.tip.distanceTo(this.center)); A.rest = A.len; ev('grab', this.id); }
      } else A.tip.addScaledVector(d, step / dist);
      if (A.t > 0.45) A.st = 'back';
    } else if (A.st === 'attached') {
      const c = this.center.clone(); const to = A.tip.clone().sub(c); const dist = to.length(); const dir = to.clone().divideScalar(dist || 1);
      const away = (inp.mx || inp.mz) ? -(inp.mx * dir.x + inp.mz * dir.z) / Math.max(0.2, Math.hypot(dir.x, dir.z)) : 0;
      const pulling = (away > 0.35 || (this.onGround && !(inp.mx || inp.mz)));
      if (pulling && A.hold) {
        A.ten = Math.min(1, A.ten + dt * 1.25);
        // ためている間はその場でふんばる
        this.v.multiplyScalar(Math.exp(-dt * 10));
        if (!this.onGround) this.v.y += PHYS.g * 0.6 * dt;
        if (away > 0.35) { this.v.x -= dir.x * 3 * dt * 10; this.v.z -= dir.z * 3 * dt * 10; }
      } else {
        A.ten = Math.max(0, A.ten - dt * 2);
        A.rest = Math.max(1.2, A.rest - dt * 15);
        if (dist > A.rest) { const k = Math.min(70, (dist - A.rest) * 22); this.v.addScaledVector(dir, k * dt); if (this.onGround && dir.y > 0.2) { this.onGround = false; this.ground = null; } }
        this.v.multiplyScalar(Math.exp(-dt * 1.6));
      }
      if (AUTH || this.ctrl === 'local') tensionSet(this.ctrl === 'local' ? A.ten : 0);
      // ふちまで来たら、よじ登る
      if (A.mode === 'rim' && dist < 1.6) { this.p.copy(A.tip); this.p.y += 0.05; this.v.set(dir.x * 4, 9, dir.z * 4); this.endArm(); this.jumps = Math.max(this.jumps, 1); ev('climb', this.id); return; }
      if (!A.hold || A.t > 3.6) {
        if (A.ten >= 0.22) { this.slingshot(dir, A.ten); }
        else if (dist < 3.2) { this.v.y = Math.max(this.v.y, 12); }
        this.endArm();
      }
    } else if (A.st === 'back') {
      const d = _v1.copy(hand).sub(A.tip), dist = d.length(), step = 70 * dt;
      if (dist <= step + 0.1) { A.st = 'none'; A.cd = 0.18; } else A.tip.addScaledVector(d, step / dist);
    }
  }
  endArm() { const A = this.arm; if (A.st === 'attached') { A.st = 'back'; A.cd = 0.15; } if (this.ctrl === 'local') tensionSet(0); A.ten = 0; }
  slingshot(dir, ten) {
    const sp = (22 + 27 * ten) * (this.top === 'kinako' ? 1.12 : 1) / Math.pow(this.size, 0.2);
    const d = dir.clone(); d.y += 0.18; d.normalize();
    this.v.copy(d).multiplyScalar(sp); this.onGround = false; this.ground = null;
    this.sling = 0.45 + ten * 0.35; this.slingHit.clear(); this.st = 'air'; this.jumps = 1;
    this.face = Math.atan2(d.x, d.z); this.sq = 1.6;
    ev('launch', this.id, r1(ten));
  }
  slingHits() {
    if (!AUTH) return;
    const sp = this.v.length(); if (sp < 10) return;
    const c = this.center;
    for (const o of MATCH.targets()) {
      if (o === this || this.slingHit.has(o.id) || (!o.isBoss && (!this.isFoe(o) || o.inv > 0))) continue;
      const oc = o.center ? o.center : o.p; const rr = this.r + o.r + 0.2;
      if (c.distanceToSquared(oc) > rr * rr) continue;
      this.slingHit.add(o.id);
      knockF(o, { dmg: (6 + sp * 0.22) * this.powMul, dir: this.v.clone().setY(0), base: 9 + sp * 0.12, growth: 0.78, angle: 28, src: this, hitlag: 0.1, word: 'ずどん!', sling: true, freeze: this.top === 'ichigo' });
      this.v.multiplyScalar(0.55); this.ms.sling++; if (this.ctrl === 'local') track('slingHit');
    }
  }
  startFlame() { const f = this.fwd(new V3()); this.v.x = f.x * 25; this.v.z = f.z * 25; this.flame = 0.36; this.slingHit.clear(); this.arm.cd = 0.5; ev('flame', this.id); }
  flameHits() {
    FX.fire(this.p.x, this.p.y + 0.4, this.p.z, 2, this.size);
    if (!AUTH) return;
    const c = this.center;
    for (const o of MATCH.targets()) {
      if (o === this || this.slingHit.has(o.id) || (!o.isBoss && (!this.isFoe(o) || o.inv > 0))) continue;
      const oc = o.center ? o.center : o.p; const rr = this.r + o.r + 0.3;
      if (c.distanceToSquared(oc) > rr * rr) continue;
      this.slingHit.add(o.id); knockF(o, { dmg: 9 * this.powMul, dir: this.fwd(new V3()), base: 10, growth: 0.62, angle: 30, src: this, hitlag: 0.07, word: 'じゅわっ!', fire: true });
    }
  }
  /* --- 餅つき --- */
  startPound() {
    this.st = 'pound'; this.v.set(0, 0, 0);
    this.pound = { beat: 0, t: 0, per: 0.62, n: 8, gain: 0, greats: 0, hitT: 0 };
    const z = this.inUsu; this.p.x = z.x; this.p.z = z.z; this.face = 0;
    ev('poundStart', this.id);
  }
  stepPound(dt, inp) {
    const P = this.pound; P.t += dt; if (P.hitT > 0) P.hitT -= dt;
    if (Math.hypot(inp.mx, inp.mz) > 0.6 || inp.jumpP || !this.inUsu && this.stT > 0.2) { this.endPound(true); if (inp.jumpP) this.jump(PHYS.jumpV, inp); return; }
    let q = -1;
    if (inp.atkP) { const d = Math.abs(P.t - P.per); q = d < 0.075 ? 2 : d < 0.15 ? 1 : 0; }
    else if (P.t > P.per + 0.17) q = 0;
    if (q >= 0) {
      P.gain += q === 2 ? 0.11 : q === 1 ? 0.06 : 0; if (q === 2) { P.greats++; this.ms.greats++; }
      P.beat++; P.t = 0; P.per = Math.max(0.42, 0.62 - P.beat * 0.025); P.hitT = 0.15; P.last = q;
      if (this.ctrl === 'remote') { } else if (!AUTH) { this.poundEvSeq++; this.poundEv.push([this.poundEvSeq, q]); if (this.poundEv.length > 12) this.poundEv.shift(); }
      ev('pettan', this.id, q, P.beat);
      if (this.ctrl === 'local' && q === 2) track('great');
      if (P.beat >= P.n) this.endPound(false);
    }
  }
  endPound(cancel) {
    const P = this.pound; this.st = 'idle'; this.pound = null; this.poundCD = cancel ? 1.5 : 5;
    if (!P) return;
    if (!AUTH) { if (this.ctrl === 'local') this.poundEnd = [(this.poundEnd ? this.poundEnd[0] : 0) + 1, r2(P.gain), P.greats, cancel ? 1 : 0]; return; }
    let g = P.gain + (P.greats >= 8 ? 0.15 : 0);
    if (g > 0.05) this.grow(g, P.greats >= 8);
  }
  grow(g, master) {
    this.sizeT = Math.min(2.0, Math.max(this.sizeT, 1) + g); this.giantT = 18;
    ev('grow', this.id, r2(this.sizeT), master ? 1 : 0); this.ms.giant++; if (this.ctrl === 'local') track('giant');
  }
  startEmote(id) { if (!EMOTE[id]) return; this.emote = id; this.emoteT = 0; ev('emote', this.id, id); }
}

/* ---------- 当たったとき ---------- */
function knockF(v, o) {
  if (!AUTH) return false;
  if (v.isBoss) return v.takeHit(o);
  if (!v.alive || v.dead || (v.inv > 0 && !o.self)) return false;
  const src = o.src;
  if (src && !o.self && v.team >= 0 && src.team === v.team) return false;
  const dmg = o.dmg;
  v.dmg = Math.min(999, v.dmg + dmg);
  if (src && src.ms) src.ms.dealt += dmg;
  const resist = (v.top === 'isobe' ? 0.55 : 1) * (v.buff.daikichi > 0 ? 0.85 : 1);
  let kb = (o.base + v.dmg * o.growth * 0.11) * (src ? Math.pow(src.size, 0.6) * (src.yaki ? 1.25 : 1) : 1) / Math.sqrt(v.weight) * resist;
  if (o.grab) kb = Math.min(kb, 11);
  const dir = o.dir.clone(); dir.y = 0; if (dir.lengthSq() < 0.001) dir.set(Math.sin(v.face), 0, Math.cos(v.face)).negate(); dir.normalize();
  let ang = o.angle * Math.PI / 180;
  if (ang < 0 && v.onGround) ang = 0.6;
  v.v.set(dir.x * Math.cos(ang) * kb, Math.sin(ang) * kb, dir.z * Math.cos(ang) * kb);
  if (v.v.y > 0) { v.onGround = false; v.ground = null; }
  v.hitstun = 0.14 + kb * 0.026; v.tumble = kb > 13; v.st = 'hit';
  const hl = clamp((o.hitlag || 0.05) + kb * 0.0025, 0.03, 0.26);
  v.hitlag = hl; if (src && src !== v) src.hitlag = Math.max(src.hitlag, hl * 0.85);
  v.atk = null; v.charge = 0; v.emote = null; if (v.pound) { v.pound = null; v.poundCD = 2; }
  if (v.arm.st !== 'none') { v.arm.st = 'back'; v.arm.ten = 0; if (v.ctrl === 'local') tensionSet(0); }
  v.sling = 0; v.flame = 0; v.frozen = 0; v.flat = 0; v.stuck = 0;
  if (o.freeze && kb < 22) { v.frozen = 0.9 + Math.min(0.6, v.dmg * 0.004); v.hitstun = 0; if (src && src.ms) { src.ms.freeze++; if (src.ctrl === 'local') track('freeze'); } }
  if (!o.self) { v.lastHitBy = src; v.lastHitT = MATCH.time; }
  if (src && src.ms) src.ms.maxKB = Math.max(src.ms.maxKB, kb);
  // ゲストのもちには、ふっとびを伝える
  v.kbSeq++; v.kbD = [r2(v.v.x), r2(v.v.y), r2(v.v.z), r2(v.hitstun), r2(hl), v.tumble ? 1 : 0, r2(v.frozen)];
  const c = v.center;
  ev('hit', v.id, src ? src.id : -1, r2(c.x), r2(c.y), r2(c.z), r2(clamp(kb / 30, 0, 1)), Math.round(dmg), o.word || '', o.fire ? 1 : o.elec ? 2 : o.freeze ? 3 : 0);
  return true;
}
function flattenF(f, x, z) {
  if (!AUTH || f.inv > 0) return;
  f.dmg = Math.min(999, f.dmg + 12); f.flat = 1.8; f.v.set(0, 0, 0); f.atk = null; f.pound = null; f.hitstun = 0; f.st = 'idle'; f.emote = null;
  if (f.arm.st !== 'none') f.arm.st = 'back';
  f.kbSeq++; f.kbD = [0, 0, 0, 0, 0.1, 0, 0, 1.8];
  ev('flat', f.id); f.lastHitT = MATCH.time; f.ms.flatSurvive++;
}
function giveBuff(f, k, t) { f.buff[k] = t; ev('buff', f.id, k); }
function giveTop(f, id) {
  if (!AUTH) return;
  f.top = id; f.topT = TOPS[id].t; f.ms.top++;
  if (id === 'zunda') { f.dmg = Math.max(0, f.dmg - 25); giveBuff(f, 'zunda', 8); for (const o of MATCH.fighters) if (o !== f && o.alive && o.team >= 0 && o.team === f.team) { o.dmg = Math.max(0, o.dmg - 15); giveBuff(o, 'zunda', 8); } }
  if (id === 'ichigo') { for (const o of MATCH.fighters) if (f.isFoe(o) && o.p.distanceTo(f.p) < 4.5 && o.inv <= 0) { o.frozen = 1.1; o.v.set(0, 0, 0); o.atk = null; o.kbSeq++; o.kbD = [0, 0, 0, 0, 0, 0, 1.1]; f.ms.freeze++; } }
  ev('top', f.id, id);
  if (f.ctrl === 'local') track('top');
}

/* ---------- 見た目 ---------- */
const G_ARM = new THREE.CylinderGeometry(1, 1, 1, 10, 8, true).translate(0, 0.5, 0);
const G_HAND = new THREE.SphereGeometry(1, 12, 9);
const G_ICE = new THREE.BoxGeometry(1, 1, 1);
const ICE_MAT = new THREE.MeshToonMaterial({ color: 0xbfefff, gradientMap: GRAD2, transparent: true, opacity: 0.55, emissive: 0x2a5a7a });
const TRAP_MAT = new THREE.MeshToonMaterial({ color: 0x3a2016, gradientMap: GRAD2, transparent: true, opacity: 0.85 });
const COATS = {};
function coatFor(id) {
  if (COATS[id]) return COATS[id];
  const d = { kinako: [0.15, false, 0xe9c98a], anko: [0.05, true, 0x5a2328], isobe: [0.35, false, 0xb9772f], zunda: [0.1, true, 0x8fcf55], ichigo: [0.25, false, 0xffffff], mitsu: [0.0, false, 0x2a160e] }[id];
  COATS[id] = { geo: coatGeo(id.length * 3.1, d[0], d[1]), mat: M(d[2], { soft: true }) };
  return COATS[id];
}
class FighterVis {
  constructor(f) {
    this.f = f;
    const bm = addWobble(skinMaterial(f.skin), f.skin.fx === 'slime' ? 0.045 : 0.018);
    this.bodyMat = bm;
    const body = new THREE.Mesh(G_MOCHI, bm); body.matrixAutoUpdate = false; scene.add(body); this.body = body;
    this.outline = new THREE.Mesh(G_MOCHI, OUT_MAT); this.outline.scale.setScalar(1.055); body.add(this.outline);
    this.faceMat = faceMat(); this.faceM = new THREE.Mesh(G_FACE, this.faceMat); body.add(this.faceM); this.faceM.renderOrder = 2;
    this.acc = buildAcc(f.skin.acc, body);
    this.coat = new THREE.Mesh(G_MOCHI, M(0xffffff)); this.coat.visible = false; body.add(this.coat);
    this.nori = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.08, 0.5, 26, 1, true), M(0x1e2a1c, { side: THREE.DoubleSide })); this.nori.position.y = -0.08; this.nori.scale.set(1.08, 1, 1.08); this.nori.visible = false; body.add(this.nori);
    this.berry = mk(new THREE.ConeGeometry(0.3, 0.5, 12), M(0xe8344a), 0, 1.0, 0, body, 0.03); this.berry.rotation.x = Math.PI; this.berry.visible = false;
    this.bubble = sphM(0.38, M(0xe8c48e), 0.35, 0.65, -0.3, body, 0.03, 12); this.bubble.visible = false;
    // 杵と手
    this.kg = new THREE.Group(); scene.add(this.kg);
    this.piv = new THREE.Group(); this.piv.position.set(0.82, 0.05, 0.15); this.kg.add(this.piv);
    this.handM = new THREE.Mesh(G_HAND, bm); this.handM.scale.setScalar(0.26); this.piv.add(this.handM); outline(this.handM, 0.04);
    this.kine = buildKine(f.kineDef); this.kine.position.y = -0.35; this.piv.add(this.kine);
    // 伸びる腕
    this.armMat = M(f.skin.c, { unique: true }); this.arm = new THREE.Mesh(G_ARM, this.armMat); this.arm.visible = false; scene.add(this.arm);
    this.tip = new THREE.Mesh(G_HAND, bm); this.tip.visible = false; scene.add(this.tip); outline(this.tip, 0.05);
    this.shadow = new THREE.Mesh(G_SHADOW, SHADOW_MAT); scene.add(this.shadow);
    this.ice = new THREE.Mesh(G_ICE, ICE_MAT); this.ice.visible = false; scene.add(this.ice);
    this.faceI = 0; this.blinkT = rand(1, 4); this.hurtT = 0; this.wobT = rand(0, 10); this.lastDmg = 0;
  }
  reset() { this.hurtT = 0; }
  dispose() { for (const o of [this.body, this.kg, this.arm, this.tip, this.shadow, this.ice]) scene.remove(o); this.bodyMat.dispose(); this.armMat.dispose(); this.faceMat.userData.tex.dispose(); this.faceMat.dispose(); }
  update(dt) {
    const f = this.f, s = f.size;
    const show = f.alive && !f.dead;
    this.body.visible = this.kg.visible = this.shadow.visible = show;
    if (!show) { this.arm.visible = this.tip.visible = this.ice.visible = false; return; }
    // ぷにぷにのばね
    let target = 1;
    if (f.st === 'charge') target = 0.78 - f.charge * 0.1;
    else if (f.st === 'wall') target = 0.86;
    else if (f.arm.st === 'attached' && f.arm.ten > 0) target = 1 + f.arm.ten * 0.35;
    const sp = f.v.length();
    if (!f.onGround && (f.tumble || f.sling > 0 || sp > 16)) target = 1 + Math.min(0.5, sp * 0.014);
    if (f.emote === 'biyon') target = 1.55 + Math.sin(f.emoteT * 9) * 0.1;
    if (f.emote === 'nap') target = 0.8;
    if (f.hitlag > 0) target = 0.85;
    if (f.vis.punch > 0) { target = 1.15; this.punch -= dt; }
    f.sqv += (-(f.sq - target) * 260 - f.sqv * 13) * dt; f.sq += f.sqv * dt; f.sq = clamp(f.sq, 0.35, 2.2);
    let sq = f.sq;
    if (f.flat > 0) sq = 0.28;
    // のびる向き
    const ax = _v1.set(0, 1, 0);
    if (!f.onGround && sp > 9 && (f.tumble || f.sling > 0)) ax.copy(f.v).normalize();
    if (f.arm.st === 'attached' && f.arm.ten > 0) { ax.copy(f.center).sub(f.arm.tip).normalize(); }
    if (f.st === 'wall' && f.wallN) ax.set(f.wallN.x, 0.3, f.wallN.z).normalize();
    const w = 1 / Math.sqrt(sq);
    // 行列：足元基準で、つぶれ・のびを軸ごとにかける
    _q.setFromUnitVectors(UP, ax); _m1.makeRotationFromQuaternion(_q);
    _m2.makeScale(w, sq, w); _m3.copy(_m1).multiply(_m2).multiply(_m1.clone().invert());
    const grounded = f.onGround || f.flat > 0;
    const pivY = grounded ? 0 : MOCHI_BOTTOM * s;
    if (f.tumble && f.hitstun > 0 && !f.onGround) f.spin += dt * 14; else f.spin = damp(f.spin, Math.round(f.spin / TAU) * TAU, 10, dt);
    if (f.atk && f.atk.def.spin) f.spinYaw += dt * 26; else if (f.emote === 'spin' || f.emote === 'dance') f.spinYaw += dt * (f.emote === 'spin' ? 14 : Math.sin(f.emoteT * 8) * 10); else f.spinYaw = damp(f.spinYaw, Math.round(f.spinYaw / TAU) * TAU, 10, dt);
    const bow = f.emote === 'bow' ? Math.sin(Math.min(1, f.emoteT * 1.5) * Math.PI) * 0.6 : 0;
    const lean = f.onGround && !f.atk ? clamp(Math.hypot(f.v.x, f.v.z) * 0.012, 0, 0.12) : 0;
    let sc = s * (f.emote === 'puff' ? 1 + Math.sin(Math.min(1, f.emoteT) * Math.PI) * 0.35 : 1) * (f.yaki ? 1.08 : 1);
    const shake = f.hitlag > 0 ? (Math.random() - 0.5) * 0.25 : 0;
    const M0 = this.body.matrix;
    M0.makeTranslation(f.p.x + shake, f.p.y + pivY, f.p.z);
    M0.multiply(_m3);
    M0.multiply(_m2.makeTranslation(0, MOCHI_BOTTOM * s - pivY, 0));
    M0.multiply(_m2.makeRotationY(f.face + f.spinYaw));
    if (f.spin) M0.multiply(_m2.makeRotationX(f.spin));
    if (bow || lean) M0.multiply(_m2.makeRotationX(bow + lean));
    M0.multiply(_m2.makeScale(sc, sc, sc));
    this.body.matrixWorldNeedsUpdate = true;
    // ゆれ
    const wob = this.bodyMat.userData.wob; this.wobT += dt; wob.uT.value = this.wobT;
    wob.uA.value = (f.skin.fx === 'slime' ? 0.045 : 0.016) + Math.min(0.05, Math.abs(f.sqv) * 0.006) + (f.emote === 'puru' ? 0.05 : 0);
    // 表情
    this.blinkT -= dt; if (this.blinkT < -0.12) this.blinkT = rand(2, 5);
    if (f.dmg > this.lastDmg + 0.5) this.hurtT = 0.5; this.lastDmg = f.dmg; if (this.hurtT > 0) this.hurtT -= dt;
    let fi = this.blinkT < 0 ? 1 : 0;
    if (f.st === 'charge' || (f.arm.st === 'attached' && f.arm.ten > 0.2) || f.st === 'pound') fi = 6;
    if (f.atk && f.atk.id === 'smash') fi = 5;
    if (f.emote === 'clap' || f.emote === 'dance' || f.emote === 'wink' || (f.pound && f.pound.last === 2 && f.pound.hitT > 0)) fi = 2;
    if (f.emote === 'angry') fi = 5;
    if (f.emote === 'nap') fi = 7;
    if (this.hurtT > 0 || f.hitstun > 0) fi = f.tumble ? 4 : 3;
    if (f.flat > 0 || f.frozen > 0 || f.stuck > 0) fi = f.flat > 0 ? 7 : 3;
    if (f.resultPose) fi = 2;
    if (fi !== this.faceI) { this.faceI = fi; setFace(this.faceMat, fi); }
    // トッピングの見た目
    const top = f.top;
    this.coat.visible = !!top && top !== 'isobe';
    if (top && top !== 'isobe') { const c = coatFor(top); this.coat.geometry = c.geo; this.coat.material = c.mat; }
    this.nori.visible = top === 'isobe';
    if (top === 'isobe') { this.coat.visible = true; const c = coatFor('isobe'); this.coat.geometry = c.geo; this.coat.material = c.mat; }
    this.berry.visible = top === 'ichigo';
    this.bubble.visible = f.yaki; if (f.yaki) this.bubble.scale.setScalar(0.8 + Math.sin(R.time * 6) * 0.15 + f.heat * 0.006);
    const bmat = this.bodyMat;
    if (f.yaki || f.heat > 10) bmat.color.copy(bmat.userData.base).lerp(_c.set(0xc8742e), clamp(f.heat / 100, 0, 0.6)); else bmat.color.copy(bmat.userData.base);
    const glow = f.buff.daikichi > 0 ? 0.35 + Math.sin(R.time * 10) * 0.15 : 0;
    if (glow) bmat.emissive.setRGB(glow, glow * 0.75, 0); else bmat.emissive.copy(bmat.userData.baseEm);
    const blink = f.inv > 0 && f.st !== 'respawn' && Math.floor(R.time * 14) % 2 === 0;
    const op = f.hidden ? 0.28 : 1;
    if (f.hidden || f.skin.fx === 'clear' || f.skin.fx === 'slime') { bmat.transparent = true; bmat.opacity = (f.skin.fx === 'clear' ? 0.74 : f.skin.fx === 'slime' ? 0.82 : 1) * op; } else { bmat.transparent = false; bmat.opacity = 1; }
    this.outline.visible = !blink && !f.hidden;
    this.faceM.visible = !f.hidden || f.ctrl === 'local';
    // 杵
    const kg = this.kg;
    kg.position.set(f.p.x, f.p.y + MOCHI_BOTTOM * s * (f.flat > 0 ? 0.3 : 1), f.p.z); kg.rotation.set(0, f.face + f.spinYaw, 0); kg.scale.setScalar(s);
    let kr = -0.55, kz = 0.2, kx = 0.82;
    const a = f.atk;
    if (a) {
      const d = a.def, t = a.t;
      if (a.id === 'air') { kr = 1.57; kz = 0; }
      else if (a.id === 'meteor') { kr = 3.0; }
      else if (a.id === 'dash') { kr = 1.4; }
      else { const ph = t < d.a0 ? t / d.a0 : t < d.a1 ? 1 + (t - d.a0) / (d.a1 - d.a0) : 2 + (t - d.a1) / (d.dur - d.a1); kr = ph < 1 ? lerp(-0.6, -1.9, ph) : ph < 2 ? lerp(-1.9, 1.75, smooth(ph - 1)) : lerp(1.75, -0.55, smooth(ph - 2)); }
    } else if (f.st === 'charge') { kr = -2.4 + Math.sin(R.time * 40) * 0.06; }
    else if (f.st === 'pound' && f.pound) { const P = f.pound; kr = P.hitT > 0 ? lerp(-2.2, 1.6, 1 - P.hitT / 0.15) : lerp(1.6, -2.2, clamp(P.t / (P.per * 0.6), 0, 1)); kx = 0.4; }
    else if (f.resultPose === 'kineup') { kr = -3.1; }
    else if (f.st === 'wall') { kr = -1.2; }
    this.piv.rotation.x = damp(this.piv.rotation.x, kr, a || f.st === 'pound' ? 40 : 14, dt);
    this.piv.position.set(kx, 0.05, kz);
    this.kine.visible = f.arm.st === 'none' || f.arm.st === 'back';
    // 腕
    const A = f.arm;
    if (A.st !== 'none') {
      const h = f.handPos(_v2); const d = _v3.copy(A.tip).sub(h); const len = d.length();
      this.arm.visible = this.tip.visible = len > 0.3;
      if (len > 0.3) {
        const thin = clamp(0.32 * s - len * 0.012 - A.ten * 0.08, 0.1 * s, 0.32 * s);
        this.arm.position.copy(h); _q.setFromUnitVectors(UP, d.divideScalar(len)); this.arm.quaternion.copy(_q); this.arm.scale.set(thin, len, thin);
        this.tip.position.copy(A.tip); this.tip.scale.setScalar(0.4 * s);
        this.armMat.color.copy(bmat.color);
      }
    } else { this.arm.visible = this.tip.visible = false; }
    // 影
    const gy = groundBelow(f.p.x, f.p.z, f.p.y + 0.1);
    if (gy > -900) { const hgt = f.p.y - gy; this.shadow.visible = true; this.shadow.position.set(f.p.x, gy + 0.03, f.p.z); const k = clamp(1 - hgt * 0.03, 0.35, 1) * f.r * 2.6; this.shadow.scale.set(k, 1, k); } else this.shadow.visible = false;
    // 氷
    this.ice.visible = f.frozen > 0; if (f.frozen > 0) { this.ice.position.set(f.p.x, f.p.y + f.r, f.p.z); this.ice.scale.setScalar(f.r * 2.5); this.ice.rotation.y = f.face; }
    // 走るほこり・ため・炎上など
    if (f.onGround && Math.hypot(f.v.x, f.v.z) > 6 && Math.random() < 0.25) FX.dust(f.p.x, f.p.y, f.p.z, f.top === 'kinako' ? 0xe9c98a : 0xe8dcc8);
    if (f.st === 'charge' && Math.random() < 0.5) FX.spark(f.p.x + rand(-1, 1) * s, f.p.y + rand(0, 2) * s, f.p.z + rand(-1, 1) * s, 1, f.charge > 0.9 ? 0xff7a3a : 0xffe08a, 2);
    if (!f.onGround && (f.tumble && f.hitstun > 0 && sp > 18)) FX.trail(f.p.x, f.p.y + f.r, f.p.z, f.dmg > 120 ? 0xff9a6a : 0xffffff, f.r * 1.2);
    if (f.sling > 0) FX.starTrail(f.p.x, f.p.y + f.r, f.p.z, 0xffe8a0);
    if (f.yaki && Math.random() < 0.3) FX.steam(f.p.x, f.p.y + f.r * 2, f.p.z);
    if (f.top === 'ichigo' && Math.random() < 0.15) spawnP(PA, f.p.x + rand(-1, 1), f.p.y + rand(0, 2), f.p.z + rand(-1, 1), 0, 0.5, 0, 0.6, 0.3, 0.05, 0xbfefff, 1, 0, 0);
    if (f.buff.daikichi > 0 && Math.random() < 0.3) FX.starTrail(f.p.x + rand(-1, 1), f.p.y + rand(0, 2), f.p.z + rand(-1, 1), 0xfff0a0);
    if (f.skin.fx === 'sparkle' && Math.random() < 0.1) FX.starTrail(f.p.x + rand(-0.8, 0.8) * s, f.p.y + rand(0.2, 1.6) * s, f.p.z + rand(-0.8, 0.8) * s, 0xfff0a0);
    if (f.skin.pat === 'rainbow' && bmat.map) bmat.map.offset.y = (R.time * 0.15) % 1;
    if (f.st === 'respawn') { if (Math.random() < 0.4) spawnP(PN, f.p.x + rand(-1, 1), f.p.y - 0.1, f.p.z + rand(-1, 1), 0, -0.3, 0, 0.6, 0.9, 1.2, 0xffffff, 0, 0, 0); }
  }
}

/* ---------- 演出（ホスト・ゲスト共通） ---------- */
const HIT_WORDS = ['ぺちっ', 'ぽこっ', 'ぺたっ', 'ばいん', 'もちっ'];
EVH.hit = (vid, sid, x, y, z, p, dmg, word, kind) => {
  const v = MATCH && MATCH.byId(vid); const pos = new V3(x, y, z);
  SFX.hit(p); if (p > 0.55) SFX.pettan(p);
  FX.hitStar(x, y, z, p);
  if (kind === 1) FX.fire(x, y, z, 8, 1.4); if (kind === 2) FX.spark(x, y, z, 20, 0xfff27a, 12); if (kind === 3) { FX.ice(x, y, z, 14); SFX.freeze(); }
  ring(x, y, z, 0.5, 2 + p * 4, 0.3, p > 0.6 ? 0xffe27a : 0xffffff, { rx: Math.PI / 2, add: true, op: 0.8 });
  addShake(0.12 + p * 0.7);
  if (p > 0.75) { flash(0.18); R.fovKick = 2.5; }
  const txt = word || (p > 0.6 ? 'ドカッ!' : pick(HIT_WORDS));
  floatText(txt, pos.clone().setY(y + 1.6), { size: 22 + p * 34, color: p > 0.6 ? '#ffd35a' : '#ffffff' });
  if (v) { v.vis.hurtT = 0.5; v.vis.punch = 0; hudHit(v); }
  if (v && v.ctrl === 'local' && navigator.vibrate) try { navigator.vibrate(20 + p * 40); } catch (e) { }
};
EVH.jump = (id) => { const f = MATCH && MATCH.byId(id); if (f) { SFX.jump(); FX.puff(f.p.x, f.p.y, f.p.z, 5, 0xfffaf0, 2.5, 0.6); } };
EVH.djump = (id) => { const f = MATCH && MATCH.byId(id); if (f) { SFX.djump(); ring(f.p.x, f.p.y, f.p.z, 0.4, 1.8, 0.25, 0xffffff, { op: 0.6 }); } };
EVH.land = (id, p) => { const f = MATCH && MATCH.byId(id); if (f) { SFX.land(p); FX.puff(f.p.x, f.p.y, f.p.z, 4 + p * 10, 0xfffaf0, 2 + p * 5, 0.6 * f.size); } };
EVH.tramp = (id) => { const f = MATCH && MATCH.byId(id); if (f) { SFX.boing(); floatText('ぼよーん', f.p.clone().setY(f.p.y + 2), { size: 30, color: '#ffe08a' }); } };
EVH.groundBounce = (id) => { const f = MATCH && MATCH.byId(id); if (f) { SFX.bounce(); FX.puff(f.p.x, f.p.y, f.p.z, 10, 0xfffaf0, 5); } };
EVH.wallBounce = (id) => { const f = MATCH && MATCH.byId(id); if (f) { SFX.bounce(); addShake(0.3); floatText('ぼよん!', f.p.clone().setY(f.p.y + 2), { size: 30 }); } };
EVH.stick = (id) => { const f = MATCH && MATCH.byId(id); if (f) { SFX.stick(); floatText('ペタッ', f.p.clone().setY(f.p.y + 2), { size: 24, color: '#ffe8f0' }); } };
EVH.swing = (id, p) => { SFX.swing(p); };
EVH.charge = (id) => { tone(200, 0.5, { to: 600, vol: 0.06, type: 'sawtooth', lp: 1200 }); };
EVH.armOut = (id) => { SFX.biyon(); };
EVH.grab = (id) => { SFX.grab(); };
EVH.climb = (id) => { SFX.jump(); };
EVH.bad = () => { };
EVH.launch = (id, ten) => { const f = MATCH && MATCH.byId(id); SFX.launch(); SFX.snap(); if (f) { floatText(ten > 0.8 ? 'ビヨーーン!!' : 'ビヨーン!', f.p.clone().setY(f.p.y + 2.4), { size: 28 + ten * 22, color: '#ffc8dc' }); FX.puff(f.p.x, f.p.y + 0.5, f.p.z, 10, 0xfffaf0, 6); if (f.ctrl === 'local') addShake(0.2 + ten * 0.3); } };
EVH.flame = (id) => { SFX.fire(); };
EVH.shock = (id, rad) => { const f = MATCH && MATCH.byId(id); if (f) { SFX.boom(); ring(f.p.x, f.p.y + 0.1, f.p.z, 0.5, rad, 0.4, 0xffe8c0); FX.puff(f.p.x, f.p.y, f.p.z, 16, 0xfffaf0, rad * 2.5, 0.9); addShake(0.5); } };
EVH.meteorLand = (id) => { const f = MATCH && MATCH.byId(id); if (f) floatText('ぺったん!!', f.p.clone().setY(f.p.y + 2.5), { size: 44, color: '#ffe2a0' }); };
EVH.burst = (id) => { const f = MATCH && MATCH.byId(id); if (f) { SFX.boom(); SFX.fire(); flash(0.4, '#ffd0a0'); addShake(1); FX.fire(f.p.x, f.p.y + 1, f.p.z, 30, 2.4); ring(f.p.x, f.p.y + 0.8, f.p.z, 1, 6, 0.5, 0xffa050, { add: true }); floatText('パーン!!', f.p.clone().setY(f.p.y + 3), { size: 60, color: '#ffb070' }); } };
EVH.yaki = (id) => { const f = MATCH && MATCH.byId(id); if (f) { SFX.fire(); floatText('焼きもち!', f.p.clone().setY(f.p.y + 3), { size: 36, color: '#ffbf70' }); } };
EVH.flat = (id) => { const f = MATCH && MATCH.byId(id); if (f) { SFX.pettan(1); floatText('ぺったんこ', f.p.clone().setY(f.p.y + 1.5), { size: 40, color: '#ffffff' }); if (f.ctrl === 'local') { addShake(0.6); if (f.ctrl === 'local') track('flatten'); } } };
EVH.unflat = (id) => { SFX.boing(); };
EVH.thaw = (id) => { const f = MATCH && MATCH.byId(id); if (f) { FX.ice(f.p.x, f.p.y + f.r, f.p.z, 10); SFX.freeze(); } };
EVH.buff = (id, k) => { const f = MATCH && MATCH.byId(id); if (f && k === 'daikichi') { FX.confetti(f.p.x, f.p.y + 1.5, f.p.z, 14); } };
EVH.top = (id, t) => { const f = MATCH && MATCH.byId(id); if (!f) return; SFX.pickup(); FX.spark(f.p.x, f.p.y + 1, f.p.z, 14, TOPS[t].col, 6); floatText(TOPS[t].name + '!', f.p.clone().setY(f.p.y + 3), { size: 34, color: TOPS[t].css }); if (t === 'ichigo') { FX.ice(f.p.x, f.p.y + 1, f.p.z, 26); ring(f.p.x, f.p.y + 0.2, f.p.z, 0.5, 4.5, 0.4, 0xbfefff); SFX.freeze(); } if (t === 'zunda') FX.petals(f.p.x, f.p.y + 1, f.p.z, 14, 0x9fe07a, 3); };
EVH.topEnd = (id) => { };
EVH.emote = (id, e) => { const f = MATCH && MATCH.byId(id); if (f) { SFX.emote(); showBubble(f, EMOTE[e].say); } };
EVH.pettan = (id, q, beat) => {
  const f = MATCH && MATCH.byId(id); if (!f) return;
  SFX.pettan(q === 2 ? 1.2 : 0.7); if (q === 2) tone(1568, 0.25, { type: 'triangle', vol: 0.08, verb: 1 });
  FX.puff(f.p.x, f.p.y + 0.2, f.p.z, q === 2 ? 12 : 5, 0xfffaf0, 4);
  if (q === 2) FX.spark(f.p.x, f.p.y + 1, f.p.z, 10, 0xffe27a, 6);
  floatText(q === 2 ? '大成功!' : q === 1 ? 'ぺったん' : 'すかっ', f.p.clone().setY(f.p.y + 3), { size: q === 2 ? 34 : 24, color: q === 2 ? '#ffe27a' : q === 1 ? '#ffffff' : '#a8a0a0' });
  if (f.ctrl === 'local') { addShake(q === 2 ? 0.25 : 0.1); poundJudge(q); }
};
EVH.poundStart = (id) => { const f = MATCH && MATCH.byId(id); if (f) floatText('餅つき!', f.p.clone().setY(f.p.y + 3), { size: 36, color: '#ffe27a' }); };
EVH.grow = (id, s, master) => { const f = MATCH && MATCH.byId(id); if (!f) return; SFX.grow(); FX.confetti(f.p.x, f.p.y + 2, f.p.z, 24); floatText(master ? '名人! 超巨大化!!' : '巨大化!', f.p.clone().setY(f.p.y + 4 * s), { size: 46, color: '#ffd35a' }); if (f.ctrl === 'local') addShake(0.5); };
EVH.shrink = (id) => { SFX.shrink(); };
function showBubble(f, text) { const el = document.createElement('div'); el.className = 'bubble'; el.textContent = text; fxLayer.appendChild(el); bubbles.push({ el, f, t: 0 }); }
const bubbles = [];
function updateBubbles(dt) {
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i]; b.t += dt;
    if (b.t > 2 || !MATCH) { b.el.remove(); bubbles.splice(i, 1); continue; }
    const s = worldToScreen(_v1.set(b.f.p.x, b.f.p.y + b.f.r * 2.6 + 0.6, b.f.p.z), {});
    b.el.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-100%) scale(${b.t < 0.15 ? easeOutBack(b.t / 0.15) : 1})`;
    b.el.style.opacity = b.t > 1.7 ? (2 - b.t) / 0.3 : 1;
  }
}
