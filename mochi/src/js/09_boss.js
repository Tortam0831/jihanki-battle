/* ---------- ボス：巨大だるま餅 ---------- */
class Boss {
  constructor(diff, nPlayers) {
    this.isBoss = true; this.id = 99; this.name = '巨大だるま餅'; this.diff = diff;
    this.p = new V3(0, 0, -6); this.v = new V3(); this.face = 0; this.r = 4.3; this.size = 5; this.onGround = true; this.inv = 0; this.hidden = false; this.alive = true; this.dmg = 0;
    this.maxHp = Math.round(900 * (1 + 0.45 * (nPlayers - 1)) * [1, 1.45, 2][diff]); this.hp = this.maxHp; this.shownHp = this.hp;
    this.st = 'intro'; this.t = 2.2; this.phase = 1; this.hitT = 0; this.drops = []; this.roll = null; this.ring = null; this.combo = 0;
    this.spd = [1, 1.15, 1.35][diff];
    // 見た目
    const g = new THREE.Group(); scene.add(g); this.g = g;
    const mat = addWobble(skinMaterial(SKIN.daruma), 0.012); this.mat = mat;
    const body = new THREE.Mesh(G_MOCHI, mat); body.scale.set(4.4, 5.4, 4.2); body.position.y = MOCHI_BOTTOM * 5.4; g.add(body); this.body = body;
    const ol = new THREE.Mesh(G_MOCHI, OUT_MAT); ol.scale.setScalar(1.025); body.add(ol);
    this.faceMat = faceMat(); const fm = new THREE.Mesh(G_FACE, this.faceMat); body.add(fm); setFace(this.faceMat, 5);
    // まゆげとひげ（金）
    for (const sx of [-1, 1]) { const b = sphM(0.5, M(0x2a1f1d), 0.33 * sx, 0.42, 0.86, body, false, 8); b.scale.set(0.5, 0.12, 0.2); b.rotation.z = -0.4 * sx; const h = sphM(0.5, M(0x2a1f1d), 0.28 * sx, -0.08, 0.95, body, false, 8); h.scale.set(0.35, 0.1, 0.1); h.rotation.z = 0.5 * sx; }
    this.kine = buildKine(KINE.hammer); this.kine.scale.setScalar(3); this.kine.position.set(4.6, 3.4, 0); g.add(this.kine);
    this.shadow = new THREE.Mesh(G_SHADOW, SHADOW_MAT); scene.add(this.shadow);
    this.dropMeshes = [];
  }
  get center() { return new V3(this.p.x, this.p.y + 3, this.p.z); }
  dispose() { scene.remove(this.g); scene.remove(this.shadow); for (const d of this.dropMeshes) scene.remove(d.g); }
  takeHit(o) {
    if (this.st === 'intro' || this.st === 'down') return false;
    let dmg = o.dmg * (this.st === 'dizzy' ? 2 : 1) * (o.sling ? 1.6 : 1) * (o.src && o.src.size > 1.2 ? 1.2 : 1) * 1.6;
    this.hp = Math.max(0, this.hp - dmg); this.hitT = 0.15;
    if (o.src) { o.src.hitlag = Math.max(o.src.hitlag, 0.06); o.src.ms.dealt += dmg; if (o.sling) { o.src.v.multiplyScalar(-0.4); o.src.v.y = 10; } }
    const c = this.center; ev('bossHit', r1(c.x + rand(-1, 1)), r1(c.y + rand(-1, 2)), r1(c.z + 3), Math.round(dmg), this.st === 'dizzy' ? 1 : 0, o.word || '');
    if (this.phase === 1 && this.hp < this.maxHp * 0.5) { this.phase = 2; this.st = 'rage'; this.t = 1.8; this.spd *= 1.2; setFace(this.faceMat, 5); ev('bossRage'); }
    if (this.hp <= 0) { this.st = 'down'; this.t = 3; ev('bossDown'); }
    return true;
  }
  target() { const L = MATCH.fighters.filter(f => f.alive && !f.dead && f.st !== 'respawn'); if (!L.length) return null; L.sort((a, b) => a.p.distanceTo(this.p) - b.p.distanceTo(this.p)); return Math.random() < 0.7 ? L[0] : pick(L); }
  update(dt) {
    this.t -= dt; if (this.hitT > 0) this.hitT -= dt;
    const T = this.target();
    const arenaR = 12.5;
    const bodyHit = (base, ang, dmg, rad = this.r + 0.4) => {
      for (const f of MATCH.fighters) { if (!f.alive || f.dead || f.inv > 0) continue; const dx = f.p.x - this.p.x, dz = f.p.z - this.p.z, d = Math.hypot(dx, dz); if (d < rad + f.r && f.p.y < this.p.y + 6) { if (knockF(f, { dmg, dir: new V3(dx, 0, dz), base, growth: 0.5, angle: ang, src: null, hitlag: 0.1 })) f.inv = Math.max(f.inv, 0.3); } }
    };
    switch (this.st) {
      case 'intro': if (this.t <= 0) { this.st = 'idle'; this.t = 1; } break;
      case 'idle': {
        if (T) { const dx = T.p.x - this.p.x, dz = T.p.z - this.p.z, d = Math.hypot(dx, dz); this.face += angDiff(this.face, Math.atan2(dx, dz)) * dt * 3; if (d > 6) { this.p.x += dx / d * 3.2 * this.spd * dt; this.p.z += dz / d * 3.2 * this.spd * dt; } }
        bodyHit(10, 30, 6);
        if (this.t <= 0) {
          const opts = ['roll', 'jump', 'spit', 'rain']; if (this.phase === 2) opts.push('spin', 'roll', 'jump');
          this.st = pick(opts); this.t = { roll: 0.9, jump: 0.7, spit: 0.6, rain: 0.8, spin: 0.8 }[this.st] / this.spd; this.windup = true;
          ev('bossTell', this.st);
        }
      } break;
      case 'roll':
        if (this.windup) { this.p.x += Math.sin(R.time * 50) * 0.04; if (T) this.face += angDiff(this.face, Math.atan2(T.p.x - this.p.x, T.p.z - this.p.z)) * dt * 6; if (this.t <= 0) { this.windup = false; this.t = 1.5; this.rv = new V3(Math.sin(this.face), 0, Math.cos(this.face)).multiplyScalar(21 * this.spd); } }
        else {
          this.p.addScaledVector(this.rv, dt); bodyHit(17, 32, 14);
          const d = Math.hypot(this.p.x, this.p.z);
          if (d > arenaR) { this.p.multiplyScalar(arenaR / d); this.st = 'dizzy'; this.t = 2.6 / this.spd + 0.4; ev('bossDizzy'); }
          else if (this.t <= 0) { this.st = 'idle'; this.t = 1.4 / this.spd; }
        }
        break;
      case 'jump':
        if (this.windup) { if (this.t <= 0) { this.windup = false; this.jumpFrom = this.p.clone(); this.jumpTo = T ? new V3(clamp(T.p.x, -10, 10), 0, clamp(T.p.z, -10, 10)) : new V3(); this.t = 1.0; this.p.y = 0; ev('bossJump', r1(this.jumpTo.x), r1(this.jumpTo.z)); } }
        else {
          const k = 1 - Math.max(0, this.t) / 1.0;
          this.p.x = lerp(this.jumpFrom.x, this.jumpTo.x, k); this.p.z = lerp(this.jumpFrom.z, this.jumpTo.z, k); this.p.y = Math.sin(k * Math.PI) * 13;
          if (this.t <= 0) { this.p.y = 0; this.st = 'land'; this.t = 1.2; this.ring = { r: 1, w: 1.4 }; ev('bossLand', r1(this.p.x), r1(this.p.z)); bodyHit(16, 60, 12, this.r + 1.5); }
        }
        break;
      case 'land':
        if (this.ring) {
          this.ring.r += dt * 15;
          for (const f of MATCH.fighters) { if (!f.alive || f.dead || f.inv > 0 || !f.onGround) continue; const d = Math.hypot(f.p.x - this.p.x, f.p.z - this.p.z); if (Math.abs(d - this.ring.r) < this.ring.w) knockF(f, { dmg: 9, dir: new V3(f.p.x - this.p.x, 0, f.p.z - this.p.z), base: 13, growth: 0.45, angle: 65, src: null, hitlag: 0.06 }); }
          if (this.ring.r > 18) this.ring = null;
        }
        if (this.t <= 0) { this.st = this.phase === 2 || Math.random() < 0.4 ? 'dizzy' : 'idle'; this.t = this.st === 'dizzy' ? 2.2 : 1.0; if (this.st === 'dizzy') ev('bossDizzy'); }
        break;
      case 'spit':
        if (this.t <= 0) {
          const n = this.phase === 2 ? 6 : 4;
          for (let i = 0; i < n; i++) { const a = this.face + (i - (n - 1) / 2) * 0.35; MATCH.projs.push({ k: 'mini', o: 99, x: this.p.x + Math.sin(a) * 4, y: 4, z: this.p.z + Math.cos(a) * 4, vx: Math.sin(a) * 11, vy: 9, vz: Math.cos(a) * 11, t: 4.5 }); }
          ev('bossSpit'); this.st = 'idle'; this.t = 1.6 / this.spd;
        }
        break;
      case 'rain':
        if (this.t <= 0) {
          const L = MATCH.fighters.filter(f => f.alive && !f.dead);
          const n = this.phase === 2 ? 7 : 5;
          for (let i = 0; i < n; i++) { const f = L.length ? pick(L) : null; this.drops.push({ x: f ? f.p.x + rand(-2, 2) : rand(-10, 10), z: f ? f.p.z + rand(-2, 2) : rand(-10, 10), t: 1.1 + i * 0.35, y: 30 }); }
          ev('bossRain'); this.st = 'idle'; this.t = 2.2 / this.spd;
        }
        break;
      case 'spin':
        if (this.windup) { if (this.t <= 0) { this.windup = false; this.t = 2.2; } }
        else { this.face += dt * 14; if (T) { const dx = T.p.x - this.p.x, dz = T.p.z - this.p.z, d = Math.hypot(dx, dz) || 1; this.p.x += dx / d * 5 * dt; this.p.z += dz / d * 5 * dt; } bodyHit(15, 35, 10, this.r + 3.2); if (this.t <= 0) { this.st = 'dizzy'; this.t = 2.4; ev('bossDizzy'); } }
        break;
      case 'rage': if (this.t <= 0) { this.st = 'rain'; this.t = 0.3; } break;
      case 'dizzy': if (this.t <= 0) { this.st = 'idle'; this.t = 1.0; } break;
      case 'down': break;
    }
    const d = Math.hypot(this.p.x, this.p.z); if (d > arenaR) this.p.multiplyScalar(arenaR / d);
    // 落ちてくる杵
    for (const dr of this.drops) {
      dr.t -= dt;
      if (dr.t <= 0 && !dr.done) {
        dr.done = true; ev('dropHit', r1(dr.x), r1(dr.z));
        for (const f of MATCH.fighters) { if (!f.alive || f.dead || f.inv > 0) continue; const dd = Math.hypot(f.p.x - dr.x, f.p.z - dr.z); if (dd < 2.2 + f.r * 0.3 && f.p.y < 4) flattenF(f, dr.x, dr.z); }
      }
    }
    this.drops = this.drops.filter(dr => dr.t > -0.8);
    // ボスとぶつかったら押し出す
    for (const f of MATCH.fighters) { if (!f.alive || f.dead) continue; const dx = f.p.x - this.p.x, dz = f.p.z - this.p.z, dd = Math.hypot(dx, dz), rr = this.r + f.r * 0.8; if (dd < rr && f.p.y < this.p.y + 7.5) { if (f.p.y > this.p.y + 6 && f.v.y <= 0) { f.v.y = 14; ev('boing', f.id); } else { f.p.x = this.p.x + dx / (dd || 1) * rr; f.p.z = this.p.z + dz / (dd || 1) * rr; } } }
  }
  vis(dt) {
    const g = this.g; g.position.copy(this.p); g.rotation.y = this.face;
    const wob = this.mat.userData.wob; wob.uT.value += dt; wob.uA.value = this.hitT > 0 ? 0.05 : 0.012;
    let sx = 1, sy = 1;
    if (this.st === 'dizzy') { g.rotation.z = Math.sin(R.time * 5) * 0.15; setFace(this.faceMat, 4); } else { g.rotation.z = 0; setFace(this.faceMat, this.st === 'down' ? 7 : 5); }
    if (this.windup) { sy = 0.86 + Math.sin(R.time * 30) * 0.03; sx = 1.08; }
    if (this.st === 'land' && this.t > 0.9) { sy = 0.7; sx = 1.2; }
    if (this.st === 'roll' && !this.windup) { this.body.rotation.x += dt * 8; } else this.body.rotation.x = damp(this.body.rotation.x, 0, 8, dt);
    if (this.st === 'down') { sy = Math.max(0.2, this.t / 3); sx = 1 + (1 - sy) * 0.4; }
    if (this.hitT > 0) { sx *= 1.05; sy *= 0.95; }
    g.scale.set(sx, sy, sx);
    this.mat.emissive.setRGB(this.hitT > 0 ? 0.5 : 0, this.hitT > 0 ? 0.4 : 0, this.hitT > 0 ? 0.3 : 0);
    this.kine.rotation.z = this.st === 'spin' && !this.windup ? -1.4 : -0.3;
    this.shadow.position.set(this.p.x, 0.04, this.p.z); const k = this.r * 2.6 * clamp(1 - this.p.y * 0.03, 0.4, 1); this.shadow.scale.set(k, 1, k);
    if (this.st === 'dizzy' && Math.random() < 0.2) FX.starTrail(this.p.x + Math.cos(R.time * 6) * 3, this.p.y + 9, this.p.z + Math.sin(R.time * 6) * 3, 0xffe27a);
    while (this.dropMeshes.length < this.drops.length) {
      const dg = new THREE.Group(); scene.add(dg);
      const k = new THREE.Group(); dg.add(k); cylM(2, 2, 3, M(0xc98d55), 0, 1.5, 0, k, 0.08, 18); cylM(0.4, 0.4, 20, M(0xa8744a), 0, 13, 0, k, false, 8);
      const w = new THREE.Mesh(new THREE.RingGeometry(1.8, 2.2, 32).rotateX(-Math.PI / 2), basic(0xe2412f, { op: 0.85 })); w.material.depthWrite = false; dg.add(w);
      this.dropMeshes.push({ g: dg, k, w });
    }
    this.dropMeshes.forEach((m, i) => { const dr = this.drops[i]; m.g.visible = !!dr; if (!dr) return; m.g.position.set(dr.x, 0.06, dr.z); m.w.visible = dr.t > 0; m.w.material.opacity = 0.5 + Math.sin(R.time * 25) * 0.35; m.k.position.y = dr.t > 0 ? Math.min(30, dr.t * 30) : 0; });
    if (this.ring) {
      if (!this.ringM) { this.ringM = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 64).rotateX(-Math.PI / 2), basic(0xfff0c8, { op: 0.8 })); this.ringM.material.depthWrite = false; scene.add(this.ringM); }
      this.ringM.visible = true; this.ringM.position.set(this.p.x, 0.1, this.p.z); this.ringM.scale.setScalar(this.ring.r + 0.7);
    } else if (this.ringM) this.ringM.visible = false;
  }
}
EVH.bossHit = (x, y, z, dmg, crit, word) => { SFX.hit(crit ? 0.8 : 0.5); FX.hitStar(x, y, z, crit ? 0.9 : 0.5); floatText(String(dmg), new V3(x, y + 1, z), { size: crit ? 44 : 30, color: crit ? '#ffd35a' : '#ffffff' }); if (word) floatText(word, new V3(x, y + 3, z), { size: 26 }); addShake(crit ? 0.3 : 0.12); };
EVH.bossRage = () => { SFX.boom(); flash(0.4, '#ff8a6a'); showEvent('だるま餅が本気になった！', true); BGM.speed = 1.08; };
EVH.bossDown = () => { SFX.ko(); flash(0.7); addShake(1.4); };
EVH.bossTell = (k) => { tone(160, 0.4, { to: 90, vol: 0.2, type: 'square', lp: 700 }); };
EVH.bossDizzy = () => { SFX.star(); showEvent('ふらふら！　いまがチャンス'); };
EVH.bossJump = () => { SFX.boing(); };
EVH.bossLand = (x, z) => { SFX.kineHit(); addShake(1.2); FX.puff(x, 0.3, z, 30, 0xfffaf0, 12, 1.4); };
EVH.bossSpit = () => { SFX.biyon(); };
EVH.bossRain = () => { SFX.kineFall(); showEvent('杵の雨！　赤い輪から逃げろ'); };
EVH.dropHit = (x, z) => { SFX.kineHit(); addShake(0.6); FX.puff(x, 0.3, z, 14, 0xfffaf0, 6, 1); };
