/* ===================================================================
   fx: particles, projectile rendering, splats, smoke, storm wall,
       damage numbers, loot beams
   =================================================================== */
const FX = { solid: null, glow: null, proj: null, streak: null, splat: null, smoke: null, beams: [], storm: null, dmg: [], shake: 0, shakeT: 0 };

class ParticleSet {
  constructor(max, geo, mat) {
    this.max = max; this.n = 0;
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    const F = k => new Float32Array(max);
    this.x = F(); this.y = F(); this.z = F(); this.vx = F(); this.vy = F(); this.vz = F();
    this.life = F(); this.ml = F(); this.s0 = F(); this.s1 = F(); this.g = F(); this.dr = F(); this.r = F(); this.gg = F(); this.b = F(); this.rot = F(); this.sp = F();
    R.scene.add(this.mesh);
  }
  add(x, y, z, vx, vy, vz, life, s0, s1, col, grav = 0, drag = 0) {
    let i = this.n < this.max ? this.n++ : Math.floor(Math.random() * this.max);
    this.x[i] = x; this.y[i] = y; this.z[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.life[i] = life; this.ml[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.g[i] = grav; this.dr[i] = drag;
    this.r[i] = col.r; this.gg[i] = col.g; this.b[i] = col.b; this.rot[i] = Math.random() * 6; this.sp[i] = (Math.random() - 0.5) * 8;
  }
  update(dt) {
    const m = _m4, q = _q, p = _v, s = _s; let j = 0;
    const cols = this.mesh.instanceColor.array;
    for (let i = 0; i < this.n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) continue;
      // compact
      if (j !== i) for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'life', 'ml', 's0', 's1', 'g', 'dr', 'r', 'gg', 'b', 'rot', 'sp']) this[k][j] = this[k][i];
      const d = Math.max(0, 1 - this.dr[j] * dt);
      this.vx[j] *= d; this.vz[j] *= d; this.vy[j] = this.vy[j] * d - this.g[j] * dt;
      this.x[j] += this.vx[j] * dt; this.y[j] += this.vy[j] * dt; this.z[j] += this.vz[j] * dt;
      this.rot[j] += this.sp[j] * dt;
      const t = 1 - this.life[j] / this.ml[j];
      const sz = lerp(this.s0[j], this.s1[j], t) * (this.fade ? Math.min(1, (1 - t) * 3.5, 0.25 + t * 6) : 1);
      _e.set(this.rot[j], this.rot[j] * 0.7, 0); q.setFromEuler(_e);
      m.compose(p.set(this.x[j], this.y[j], this.z[j]), q, s.set(sz, sz, sz));
      this.mesh.setMatrixAt(j, m);
      cols[j * 3] = this.r[j]; cols[j * 3 + 1] = this.gg[j]; cols[j * 3 + 2] = this.b[j];
      j++;
    }
    this.n = j; this.mesh.count = j;
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }
  clear() { this.n = 0; this.mesh.count = 0; }
}
const _col = new THREE.Color();
function C(hex) { return _col.set(hex); }

function initFX() {
  const q = save.settings.quality;
  FX.solid = new ParticleSet(q === 'low' ? 900 : 1800, new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }));
  FX.soft = new ParticleSet(q === 'low' ? 160 : 320, new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }));
  FX.soft.fade = true; FX.soft.mesh.renderOrder = 3;
  FX.glow = new ParticleSet(q === 'low' ? 500 : 1000, new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  // projectiles: instanced spheres + motion streaks
  FX.proj = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: R.gradient }), 700);
  FX.proj.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(700 * 3), 3);
  FX.proj.frustumCulled = false; FX.proj.count = 0; R.scene.add(FX.proj);
  FX.streak = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }), 700);
  FX.streak.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(700 * 3), 3);
  FX.streak.frustumCulled = false; FX.streak.count = 0; R.scene.add(FX.streak);
  // splat decals
  FX.splatMax = 220; FX.splatI = 0; FX.splatList = [];
  FX.splat = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 9), new THREE.MeshLambertMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), FX.splatMax);
  FX.splat.frustumCulled = false; FX.splat.count = 0; R.scene.add(FX.splat);
  // smoke
  FX.smokeMax = 260;
  FX.smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xf4f8ff, transparent: true, opacity: 0.92, depthWrite: false }), FX.smokeMax);
  FX.smoke.frustumCulled = false; FX.smoke.count = 0; R.scene.add(FX.smoke);
  FX.smokes = [];
  initStormWall();
}
function fxClear() { FX.solid.clear(); FX.glow.clear(); FX.soft.clear(); FX.splatList = []; FX.splat.count = 0; FX.smokes = []; FX.smoke.count = 0; for (const b of FX.beams) R.scene.remove(b); FX.beams = []; for (const d of FX.dmg) d.el.remove(); FX.dmg = []; }

/* ---------------- emitters ---------------- */
function emit(kind, x, y, z, n = 8, o = {}) {
  const q = save.settings.quality; if (q === 'low') n = Math.ceil(n * 0.5);
  const S = FX.solid, G = FX.glow, SF = FX.soft;
  switch (kind) {
    case 'puff': for (let i = 0; i < n; i++) { const a = Math.random() * TAU, sp = rand(1, 4) * (o.speed || 1); S.add(x, y, z, Math.cos(a) * sp + (o.vx || 0), rand(1, 4) * (o.up || 1), Math.sin(a) * sp + (o.vz || 0), rand(0.3, 0.55), (o.size || 0.16) * rand(0.7, 1.3), 0, C(o.col || 0xffffff), 9, 2); } break;
    case 'hit': for (let i = 0; i < n; i++) { const a = Math.random() * TAU, sp = rand(2, 6); S.add(x, y, z, Math.cos(a) * sp + (o.nx || 0) * 3, rand(1, 5), Math.sin(a) * sp + (o.nz || 0) * 3, rand(0.25, 0.45), rand(0.08, 0.18), 0, C(o.col || 0xffffff), 12, 1); } break;
    case 'ice': for (let i = 0; i < n; i++) { const a = Math.random() * TAU, sp = rand(2, 7); S.add(x, y, z, Math.cos(a) * sp, rand(2, 7), Math.sin(a) * sp, rand(0.4, 0.8), rand(0.08, 0.2), 0, C(pick([0x9fe4ff, 0xd8f4ff, 0x7fd0ff])), 14, 0.5); } break;
    case 'boom': {
      for (let i = 0; i < n; i++) { const a = Math.random() * TAU, e = rand(-0.3, 1), sp = rand(4, 16) * (o.r || 1) / 5; S.add(x, y, z, Math.cos(a) * sp, e * sp + 3, Math.sin(a) * sp, rand(0.5, 1.1), rand(0.25, 0.6) * (o.r || 5) / 5, 0, C(0xffffff), 10, 1.5); }
      for (let i = 0; i < n * 0.8; i++) { const a = Math.random() * TAU, sp = rand(3, 12); G.add(x, y + 0.5, z, Math.cos(a) * sp, rand(3, 12), Math.sin(a) * sp, rand(0.5, 1.2), rand(0.1, 0.2), 0.02, C(pick(o.cols || [0xff4f6a, 0xffd23f, 0x5fd3ff, 0x6fe38a, 0xff8ad8])), 9, 1); }
      for (let i = 0; i < 6; i++) S.add(x + rand(-1, 1), y + rand(0, 1), z + rand(-1, 1), rand(-1, 1), rand(1, 3), rand(-1, 1), rand(0.8, 1.3), rand(1.2, 2.2) * (o.r || 5) / 5, 0.2, C(0xf0f6ff), -1, 2);
      break;
    }
    case 'confetti': for (let i = 0; i < n; i++) { const a = Math.random() * TAU, sp = rand(2, 8); G.add(x, y, z, Math.cos(a) * sp, rand(4, 12), Math.sin(a) * sp, rand(0.9, 1.6), rand(0.08, 0.16), 0.04, C(pick(o.cols || [0xff4f6a, 0xffd23f, 0x5fd3ff, 0x6fe38a, 0xff8ad8, 0xffffff])), 8, 1.2); } break;
    case 'spark': for (let i = 0; i < n; i++) G.add(x + rand(-0.4, 0.4), y + rand(0, 0.5), z + rand(-0.4, 0.4), rand(-0.3, 0.3), rand(1, 3), rand(-0.3, 0.3), rand(0.5, 1.0), rand(0.05, 0.1), 0, C(o.col || 0xffd23f), -0.5, 0.5); break;
    case 'smoke': for (let i = 0; i < n; i++) SF.add(x + rand(-0.3, 0.3), y, z + rand(-0.3, 0.3), rand(-0.3, 0.3) + (o.wind || 0), rand(1.2, 2.2), rand(-0.3, 0.3), rand(2.2, 3.5), rand(0.3, 0.5) * (o.size || 1), rand(1.2, 1.8) * (o.size || 1), C(o.col || 0xe9eef6), -0.2, 0.3); break;
    case 'trail': for (let i = 0; i < n; i++) G.add(x + rand(-0.3, 0.3), y + rand(-0.3, 0.3), z + rand(-0.3, 0.3), rand(-0.5, 0.5), rand(-0.5, 0.5), rand(-0.5, 0.5), rand(0.5, 0.9), rand(0.1, 0.22), 0, C(pick(o.cols || [0xffffff])), 0, 0.5); break;
    case 'heal': for (let i = 0; i < n; i++) G.add(x + rand(-0.6, 0.6), y + rand(0.2, 1.6), z + rand(-0.6, 0.6), 0, rand(1, 2), 0, rand(0.6, 1.0), rand(0.08, 0.14), 0, C(o.col || 0x6fe38a), -0.5, 0); break;
    case 'scoop': for (let i = 0; i < n; i++) { const a = Math.random() * TAU; S.add(x + Math.cos(a) * 0.4, y + 0.1, z + Math.sin(a) * 0.4, Math.cos(a) * 1.5, rand(2, 4), Math.sin(a) * 1.5, rand(0.3, 0.6), rand(0.1, 0.2), 0, C(0xffffff), 10, 1); } break;
    case 'ring': for (let i = 0; i < n; i++) { const a = i / n * TAU, sp = o.speed || 8; G.add(x, y, z, Math.cos(a) * sp, 0.4, Math.sin(a) * sp, o.life || 0.6, o.size || 0.16, 0, C(o.col || 0xffffff), 0, 1.5); } break;
    case 'drift': for (let i = 0; i < n; i++) S.add(x + rand(-0.4, 0.4), y + 0.1, z + rand(-0.4, 0.4), rand(-1, 1) + (o.vx || 0) * 0.3, rand(0.5, 2), rand(-1, 1) + (o.vz || 0) * 0.3, rand(0.3, 0.6), rand(0.1, 0.22), 0, C(0xffffff), 6, 1); break;
  }
}

/* ---------------- splats ---------------- */
function addSplat(x, y, z, nx, ny, nz, size = 0.35, col = 0xffffff) {
  if (save.settings.quality === 'low') return;
  const i = FX.splatI++ % FX.splatMax;
  const n = _v.set(nx, ny, nz); if (n.lengthSq() < 0.1) n.set(0, 1, 0); n.normalize();
  _q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  const s = size * rand(0.8, 1.3);
  _m4.compose(new THREE.Vector3(x + n.x * 0.03, y + n.y * 0.03, z + n.z * 0.03), _q, _s.set(s, s, s));
  FX.splat.setMatrixAt(i, _m4); FX.splat.count = Math.min(FX.splatMax, Math.max(FX.splat.count, i + 1));
  FX.splat.instanceMatrix.needsUpdate = true;
  void col;
}

/* ---------------- smoke grenades (gameplay + visual) ---------------- */
function addSmokeCloud(x, y, z, r = 8, life = 10) {
  const s = { x, y, z, r: 0, maxR: r, life, t: 0, balls: [] };
  for (let i = 0; i < 22; i++) { const a = Math.random() * TAU, d = Math.random(); s.balls.push({ ox: Math.cos(a) * d, oy: rand(0, 0.7), oz: Math.sin(a) * d, s: rand(0.45, 0.75), ph: Math.random() * 6 }); }
  FX.smokes.push(s);
  return s;
}
function updateSmokes(dt) {
  let k = 0;
  FX.smokes = FX.smokes.filter(s => (s.t += dt) < s.life);
  for (const s of FX.smokes) {
    const grow = Math.min(1, s.t / 0.8), fade = Math.min(1, (s.life - s.t) / 1.5);
    s.r = s.maxR * grow * (0.6 + 0.4 * fade);
    for (const b of s.balls) {
      if (k >= FX.smokeMax) break;
      const bs = s.r * b.s * fade + 0.01;
      _m4.compose(_v.set(s.x + b.ox * s.r * 0.85, s.y + b.oy * s.r * 0.7 + Math.sin(s.t + b.ph) * 0.3, s.z + b.oz * s.r * 0.85), _q.identity(), _s.set(bs, bs * 0.85, bs));
      FX.smoke.setMatrixAt(k++, _m4);
    }
  }
  FX.smoke.count = k; FX.smoke.instanceMatrix.needsUpdate = true;
}
/* does segment pass through smoke? */
function smokeBlocks(ax, ay, az, bx, by, bz) {
  for (const s of FX.smokes) {
    if (s.r < 2) continue;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const t = segSphere(ax, ay, az, dx, dy, dz, s.x, s.y + s.r * 0.3, s.z, s.r * 0.8);
    if (t >= 0) return true;
    if (sq(ax - s.x) + sq(az - s.z) < sq(s.r * 0.8) && Math.abs(ay - s.y) < s.r) return true;
  }
  return false;
}

/* ---------------- projectile drawing ---------------- */
const PROJ_COL = { snow: new THREE.Color(0xffffff), ice: new THREE.Color(0x8fe4ff), bomb: new THREE.Color(0xff8a5c), grenade: new THREE.Color(0xff4f6a), freeze: new THREE.Color(0x7fe0ff), smoke: new THREE.Color(0xe8f0ff), decoy: new THREE.Color(0xffffff), turret: new THREE.Color(0xfff2b0), yeti: new THREE.Color(0xeef6ff), boss: new THREE.Color(0xbfe6ff) };
function drawProjectiles(list, alpha) {
  const P = FX.proj, S = FX.streak; let n = 0;
  const pc = P.instanceColor.array, sc = S.instanceColor.array;
  const fwd = new THREE.Vector3(0, 0, 1);
  for (const p of list) {
    if (n >= 700) break;
    const s = p.size;
    _m4.compose(_v.set(p.x, p.y, p.z), _q.identity(), _s.set(s, s, s * (p.type === 'ice' ? 2.4 : 1)));
    if (p.type === 'ice') { _v.set(p.vx, p.vy, p.vz).normalize(); _q.setFromUnitVectors(fwd, _v); _m4.compose(_s.set(p.x, p.y, p.z), _q, new THREE.Vector3(s * 0.8, s * 0.8, s * 2.6)); }
    P.setMatrixAt(n, _m4);
    const col = PROJ_COL[p.type] || PROJ_COL.snow;
    pc[n * 3] = col.r; pc[n * 3 + 1] = col.g; pc[n * 3 + 2] = col.b;
    // streak behind
    const sp = Math.hypot(p.vx, p.vy, p.vz);
    if (sp > 30 && p.age > 0.02) {
      _v.set(p.vx, p.vy, p.vz).multiplyScalar(1 / sp); _q.setFromUnitVectors(fwd, _v);
      const len = Math.min(sp * 0.025, 4) * (p.type === 'ice' ? 1.6 : 1);
      _m4.compose(new THREE.Vector3(p.x - _v.x * len, p.y - _v.y * len, p.z - _v.z * len), _q, _s.set(s * 0.7, s * 0.7, len));
      S.setMatrixAt(n, _m4); const tc = p.tint || col; sc[n * 3] = tc.r; sc[n * 3 + 1] = tc.g; sc[n * 3 + 2] = tc.b;
    } else { _m4.makeScale(0, 0, 0); S.setMatrixAt(n, _m4); }
    n++;
  }
  P.count = n; S.count = n;
  P.instanceMatrix.needsUpdate = true; P.instanceColor.needsUpdate = true; S.instanceMatrix.needsUpdate = true; S.instanceColor.needsUpdate = true;
  void alpha;
}

/* ---------------- storm wall ---------------- */
function initStormWall() {
  const geo = new THREE.CylinderGeometry(1, 1, 1, 96, 1, true);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { t: { value: 0 }, rad: { value: 300 } },
    vertexShader: `varying vec3 wp; varying vec2 vu; void main(){ vec4 w = modelMatrix * vec4(position,1.0); wp = w.xyz; vu = uv; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float t, rad; varying vec3 wp; varying vec2 vu;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){
        float ang = atan(wp.z, wp.x) * rad;
        vec2 p = vec2(ang * 0.05 + t * 1.6, wp.y * 0.06 - t * 0.5);
        float f = n(p) * 0.6 + n(p * 2.3 + t) * 0.4;
        float a = 0.35 + f * 0.35;
        a *= smoothstep(0.0, 0.08, vu.y) * (1.0 - smoothstep(0.7, 1.0, vu.y));
        vec3 c = mix(vec3(0.82, 0.9, 1.0), vec3(1.0), f);
        // illumination band at the base
        float band = smoothstep(4.0, 1.0, abs(wp.y - 2.5));
        float bulb = step(0.55, fract(ang * 0.25)) * band;
        vec3 bc = mix(vec3(1.0, 0.3, 0.4), vec3(1.0, 0.85, 0.3), step(0.5, fract(ang * 0.125)));
        c = mix(c, bc, bulb * 0.9); a = max(a, bulb * 0.9);
        gl_FragColor = vec4(c, a);
      }`,
  });
  FX.storm = new THREE.Mesh(geo, mat); FX.storm.frustumCulled = false; FX.storm.renderOrder = 5;
  FX.storm.visible = false;
  R.scene.add(FX.storm);
}
function setStormWall(x, z, r, t) {
  const s = FX.storm; if (!s) return;
  s.visible = r < 900;
  s.position.set(x, 60, z); s.scale.set(Math.max(1, r), 150, Math.max(1, r));
  s.material.uniforms.t.value = t; s.material.uniforms.rad.value = r;
}

/* ---------------- loot beams ---------------- */
let _beamGeo = null;
function makeBeam(rarity) {
  if (!_beamGeo) { _beamGeo = new THREE.CylinderGeometry(0.18, 0.5, 9, 8, 1, true); _beamGeo.translate(0, 4.5, 0); }
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { col: { value: new THREE.Color(RARITY[rarity].hex) }, t: { value: 0 } },
    vertexShader: 'varying float vy; void main(){ vy = position.y / 9.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 col; uniform float t; varying float vy; void main(){ float a = (1.0 - vy) * (0.45 + 0.15 * sin(t * 3.0 + vy * 8.0)); gl_FragColor = vec4(col * a, a); }',
  });
  const m = new THREE.Mesh(_beamGeo, mat); m.frustumCulled = true;
  return m;
}

/* ---------------- camera shake ---------------- */
function addShake(v) { FX.shake = Math.min(1.2, FX.shake + v * save.settings.shake); }

/* ---------------- damage numbers (DOM) ---------------- */
function dmgNumber(x, y, z, val, kind) {
  if (!save.settings.dmgNums) return;
  const layer = $('dmgLayer'); if (!layer) return;
  // merge with recent number on same target position
  const el = document.createElement('div');
  el.className = 'dn ' + (kind || '');
  el.textContent = Math.round(val);
  const sz = clamp(18 + val * 0.18, 18, 44);
  el.style.fontSize = sz + 'px';
  layer.appendChild(el);
  FX.dmg.push({ el, x: x + rand(-0.4, 0.4), y, z: z + rand(-0.4, 0.4), t: 0, vx: rand(-1, 1) });
  if (FX.dmg.length > 40) { FX.dmg[0].el.remove(); FX.dmg.shift(); }
}
const _proj = new THREE.Vector3();
function updateDmgNumbers(dt, cam) {
  const W2 = innerWidth / 2, H2 = innerHeight / 2;
  FX.dmg = FX.dmg.filter(d => {
    d.t += dt;
    if (d.t > 0.95) { d.el.remove(); return false; }
    _proj.set(d.x + d.vx * d.t, d.y + 0.6 + d.t * 1.6 - d.t * d.t * 1.2, d.z).project(cam);
    if (_proj.z > 1) { d.el.style.opacity = 0; return true; }
    const pop = d.t < 0.12 ? 1 + (0.12 - d.t) * 5 : 1;
    d.el.style.transform = `translate(${(_proj.x * W2 + W2).toFixed(1)}px,${(-_proj.y * H2 + H2).toFixed(1)}px) translate(-50%,-50%) scale(${pop.toFixed(2)})`;
    d.el.style.opacity = d.t > 0.7 ? (1 - (d.t - 0.7) / 0.25).toFixed(2) : 1;
    return true;
  });
}
