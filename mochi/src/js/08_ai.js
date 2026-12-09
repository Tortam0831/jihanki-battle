/* ---------- CPU ---------- */
const AI_REACT = [0.42, 0.25, 0.13, 0.06];
const AI_AGGR = [0.35, 0.6, 0.8, 0.95];
class AI {
  constructor(f) {
    this.f = f; this.t = rand(0, 0.3); this.mx = 0; this.mz = 0; this.want = { atk: false, str: false, jump: false };
    this.prev = { atk: false, str: false, jump: false }; this.tgt = null; this.mode = 'fight'; this.holdT = 0; this.goal = null; this.idleT = 0; this.chargeFor = 0; this.slingFor = 0; this.jumpCD = 0;
  }
  get d() { return clamp(this.f.diff, 0, 3); }
  input(dt) {
    const f = this.f, d = this.d;
    this.t -= dt; this.jumpCD -= dt;
    // 毎回の判断（反応の速さは強さしだい）
    if (this.t <= 0) { this.t = AI_REACT[d] * rand(0.7, 1.3); this.decide(); }
    this.continuous(dt);
    const o = { mx: this.mx, mz: this.mz, atkD: this.want.atk, strD: this.want.str, jumpD: this.want.jump, emote: -1 };
    o.atkP = o.atkD && !this.prev.atk; o.strP = o.strD && !this.prev.str; o.jumpP = o.jumpD && !this.prev.jump;
    o.atkR = !o.atkD && this.prev.atk; o.strR = !o.strD && this.prev.str;
    this.prev = { atk: o.atkD, str: o.strD, jump: o.jumpD };
    if (this.want.jump) this.want.jump = false;
    if (this.tapAtk) { this.want.atk = false; this.tapAtk = false; }
    if (this.tapStr) { this.want.str = false; this.tapStr = false; }
    return o;
  }
  foes() { return MATCH.aiTargets(this.f); }
  overGround(x, z, y) { return groundBelow(x, z, y) > y - 40; }
  moveTo(x, z, stopAt = 0.4) { const f = this.f; const dx = x - f.p.x, dz = z - f.p.z, dist = Math.hypot(dx, dz); if (dist < stopAt) { this.mx = this.mz = 0; return dist; } this.mx = dx / dist; this.mz = dz / dist; return dist; }
  decide() {
    const f = this.f, d = this.d;
    if (f.st === 'respawn') { this.mx = this.mz = 0; if (Math.random() < 0.3) this.want.jump = true; return; }
    if (f.st === 'pound') return;
    const C = STAGE.cam;
    // 場外なら復帰
    const over = this.overGround(f.p.x, f.p.z, f.p.y);
    if (!f.onGround && !over) { this.mode = 'recover'; return; }
    this.mode = 'fight';
    if (d === 0 && Math.random() < 0.18) { this.mx = this.mz = 0; this.idleT = 0.6; return; }
    // 危険をさける
    for (const g of STAGE.gims) {
      if (g instanceof GiantKine && (g.st === 'warn' || g.st === 'slam')) { const dx = f.p.x - g.x, dz = f.p.z - g.z, dd = Math.hypot(dx, dz); if (dd < 5 && Math.random() < 0.4 + d * 0.2) { this.mx = dx / (dd || 1); this.mz = dz / (dd || 1); this.goal = null; return; } }
      if (g instanceof ShrineEvents) for (const b of g.bolts) { const dx = f.p.x - b.x, dz = f.p.z - b.z, dd = Math.hypot(dx, dz); if (dd < 3.5 && b.t > 0 && Math.random() < 0.3 + d * 0.2) { this.mx = dx / (dd || 1); this.mz = dz / (dd || 1); return; } }
    }
    if (f.heat > 62 && d >= 1) { this.moveTo(C.x, C.z); this.goal = 'center'; return; }
    // トッピング
    if (!f.top && MATCH.items.length) {
      let best = null, bd = 12;
      for (const it of MATCH.items) { if (it.landed === false && it.y > f.p.y + 6) continue; const dd = Math.hypot(it.x - f.p.x, it.z - f.p.z); if (dd < bd) { bd = dd; best = it; } }
      if (best && Math.random() < 0.55 + d * 0.1) { this.goal = { x: best.x, z: best.z, k: 'item', y: best.y }; }
    }
    // 黄金の臼で餅つき
    const usu = STAGE.zones.find(z => z.t === 'usu');
    if (usu && f.sizeT < 1.35 && f.poundCD <= 0 && MATCH.mode !== 'tower' && Math.random() < 0.18 + d * 0.05) {
      const near = this.foes().some(o => Math.hypot(o.p.x - usu.x, o.p.z - usu.z) < 5);
      if (!near) this.goal = { x: usu.x, z: usu.z, k: 'usu', y: usu.y };
    }
    if (f.inUsu && f.onGround && f.poundCD <= 0 && f.sizeT < 1.6 && !this.foes().some(o => o.p.distanceTo(f.p) < 4)) { this.want.atk = true; this.tapAtk = true; this.goal = null; this.mx = this.mz = 0; return; }
    if (this.goal && this.goal.k !== 'center') {
      const dist = this.moveTo(this.goal.x, this.goal.z, 0.3);
      if (this.goal.y > f.p.y + 0.8 && dist < 4 && f.onGround && this.jumpCD <= 0) { this.want.jump = true; this.jumpCD = 0.5; }
      if (dist < 0.6 || Math.random() < 0.08) this.goal = null;
      if (this.goal && this.goal.k === 'item' && !MATCH.items.some(it => Math.abs(it.x - this.goal.x) < 0.5 && Math.abs(it.z - this.goal.z) < 0.5)) this.goal = null;
      this.edgeGuard(); return;
    }
    // ねらう相手
    const foes = this.foes().filter(o => !o.hidden || d >= 3);
    if (!foes.length) { this.moveTo(C.x, C.z, 2); this.edgeGuard(); return; }
    if (!this.tgt || !foes.includes(this.tgt) || Math.random() < 0.08) {
      let best = null, bs = 1e9;
      for (const o of foes) { const dd = o.p.distanceTo(f.p); const sc = dd * (1.2 - Math.min(0.6, (o.dmg || 0) / 250)) + (o.isLocal && MATCH.mode !== 'boss' ? -1 : 0); if (sc < bs) { bs = sc; best = o; } }
      this.tgt = best;
    }
    const t = this.tgt; const tc = t.center ? t.center : t.p;
    const dx = t.p.x - f.p.x, dz = t.p.z - f.p.z, dist = Math.hypot(dx, dz), dy = t.p.y - f.p.y;
    const reach = (t.isBoss ? t.r + 1.6 : 2.1) * f.size;
    if (Math.random() > AI_AGGR[d] && dist < 6) { this.mx = -dx / (dist || 1) * 0.6; this.mz = -dz / (dist || 1) * 0.6; this.edgeGuard(); return; }
    this.moveTo(t.p.x, t.p.z, reach * 0.65);
    if (dy > 2 && dist < 5 && f.onGround && this.jumpCD <= 0) { this.want.jump = true; this.jumpCD = 0.6; }
    if (dist < reach && Math.abs(dy) < 2.5) {
      f.face = Math.atan2(dx, dz) + rand(-0.3, 0.3) * (3 - d) * 0.3;
      const strong = (t.dmg || 0) > 85 - d * 10 || t.isBoss;
      if (strong && f.onGround && Math.random() < 0.25 + d * 0.12) { this.want.atk = true; this.chargeFor = rand(0.25, 0.25 + d * 0.25); }
      else if (!f.onGround && dy < -1 && Math.random() < 0.3 && d >= 2) { this.want.atk = true; this.chargeFor = 0.3; }
      else { this.want.atk = true; this.tapAtk = true; }
    } else if (dist > 3 && dist < 8 * f.size && Math.abs(dy) < 3 && Math.random() < 0.12 + d * 0.06 && f.arm.st === 'none') {
      f.face = Math.atan2(dx, dz); this.mx = dx / dist; this.mz = dz / dist; this.want.str = true; this.tapStr = true;
    } else if (d >= 2 && f.onGround && Math.random() < 0.07 * d && f.arm.st === 'none') {
      // スリングショットで突っこむ
      const an = STAGE.anchors.find(a => { const ax = a.p.x - f.p.x, az = a.p.z - f.p.z, ad = Math.hypot(ax, az); if (ad > 14 || ad < 3) return false; return (ax * dx + az * dz) / (ad * (dist || 1)) > 0.6; });
      if (an) { this.mx = (an.p.x - f.p.x); this.mz = (an.p.z - f.p.z); const l = Math.hypot(this.mx, this.mz); this.mx /= l; this.mz /= l; this.want.str = true; this.slingFor = rand(0.5, 1.0); this.slingAim = true; }
    }
    if (f.onGround && Math.random() < 0.03 + d * 0.01) { this.want.jump = true; }
    this.edgeGuard();
  }
  continuous(dt) {
    const f = this.f, d = this.d;
    if (this.chargeFor > 0) { this.chargeFor -= dt; if (this.chargeFor <= 0) this.want.atk = false; }
    if (this.slingFor > 0) {
      if (this.slingAim && f.arm.st === 'attached') { this.slingAim = false; this.mx = this.mz = 0; }
      this.slingFor -= dt; if (this.slingFor <= 0 || f.arm.st === 'none' && !this.slingAim) { this.want.str = false; this.slingFor = 0; }
    }
    if (f.st === 'pound' && f.pound) {
      const P = f.pound, err = [0.16, 0.09, 0.05, 0.025][d];
      if (!this.pAim) this.pAim = P.per + rand(-err, err);
      if (P.t >= this.pAim) { this.want.atk = true; this.tapAtk = true; this.pAim = 0; }
      this.mx = this.mz = 0; return;
    }
    if (this.mode === 'recover') this.recover(dt);
    if (f.st === 'wall' && f.wallN) { if (Math.random() < dt * (2 + d)) { this.mx = f.wallN.x; this.mz = f.wallN.z; this.want.jump = true; } }
  }
  recover(dt) {
    const f = this.f, d = this.d, C = STAGE.cam;
    if (STAGE.cps) { const cp = MATCH.cpFor ? MATCH.cpFor(f) : null; }
    const dx = C.x - f.p.x, dz = C.z - f.p.z, dist = Math.hypot(dx, dz);
    this.mx = dx / (dist || 1); this.mz = dz / (dist || 1);
    if (f.arm.st === 'attached') { this.want.str = true; return; }
    if (f.arm.st !== 'none') return;
    const rim = nearestRim(f.p, 30);
    const below = rim ? rim.y - f.p.y : 0;
    if (f.v.y < 2 && f.jumps > 0 && (below > -1.5) && this.jumpCD <= 0 && Math.random() < 0.6 + d * 0.15) { this.want.jump = true; this.jumpCD = 0.3; return; }
    if (f.jumps <= 0 && f.airGrab > 0 && f.v.y < 0 && rim && rim.distanceTo(f.p) < 13 * f.size && Math.random() < 0.35 + d * 0.2) { this.want.str = true; }
  }
  edgeGuard() {
    const f = this.f; if (!f.onGround || (!this.mx && !this.mz)) return;
    const ax = f.p.x + this.mx * 1.8, az = f.p.z + this.mz * 1.8;
    if (groundBelow(ax, az, f.p.y + 0.6) < f.p.y - 3) { this.mx *= -0.3; this.mz *= -0.3; }
  }
}
