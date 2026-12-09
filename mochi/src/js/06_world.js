/* ---------- 出来事（演出）：ホストで起きたことをゲストにも見せる ---------- */
const EVH = {};
const NETQ = { list: [], seq: 0, on: false };
function ev(type, ...a) {
  const h = EVH[type]; if (h) h(...a);
  if (NETQ.tap) NETQ.tap(type, a);
  if (NETQ.on) { NETQ.seq++; NETQ.list.push([NETQ.seq, type, a]); if (NETQ.list.length > 80) NETQ.list.shift(); }
}

/* ---------- 当たり判定の形 ---------- */
let STAGE = null;
function colTop(c, x, z) {
  let y = c.top;
  if (c.t === 'ramp') { const u = c.axis === 'x' ? (x - (c.x - c.hx)) / (2 * c.hx) : (z - (c.z - c.hz)) / (2 * c.hz); y = lerp(c.y0, c.y1, clamp(u, 0, 1)); }
  if (c.tilt && STAGE) y += (x - STAGE.tilt.px) * STAGE.tilt.tx - (z - STAGE.tilt.pz) * STAGE.tilt.tz;
  return y;
}
function colInside(c, x, z, m) {
  if (c.t === 'cyl') { const dx = x - c.x, dz = z - c.z, rr = c.r + m; return dx * dx + dz * dz <= rr * rr; }
  return Math.abs(x - c.x) <= c.hx + m && Math.abs(z - c.z) <= c.hz + m;
}
// 足もとの床をさがす
function groundProbe(x, z, yPrev, yNew, m, ignorePass) {
  let best = -1e9, bc = null;
  for (const c of STAGE.cols) {
    if (c.off) continue;
    if (c.pass && ignorePass) continue;
    if (!colInside(c, x, z, m)) continue;
    const ty = colTop(c, x, z);
    const tol = c.pass ? 0.12 : 0.5;
    if (yPrev >= ty - tol && yNew <= ty + 0.02 && ty > best) { best = ty; bc = c; }
  }
  return bc ? { y: best, c: bc } : null;
}
// 横のかべから押し出す
const _n = { x: 0, z: 0, c: null };
function pushOut(p, r, h) {
  let hit = null;
  for (const c of STAGE.cols) {
    if (c.pass || c.off) continue;
    const top = colTop(c, p.x, p.z);
    if (p.y >= top - 0.32 || p.y + h <= c.bot) continue;
    if (c.t === 'cyl') {
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), rr = c.r + r;
      if (d < rr) { const nx = d > 1e-5 ? dx / d : 1, nz = d > 1e-5 ? dz / d : 0; p.x = c.x + nx * rr; p.z = c.z + nz * rr; hit = { x: nx, z: nz, c }; }
    } else {
      const px = clamp(p.x, c.x - c.hx, c.x + c.hx), pz = clamp(p.z, c.z - c.hz, c.z + c.hz);
      const dx = p.x - px, dz = p.z - pz, d = Math.hypot(dx, dz);
      if (d < r) {
        if (d > 1e-5) { p.x = px + dx / d * r; p.z = pz + dz / d * r; hit = { x: dx / d, z: dz / d, c }; }
        else {
          const ox = c.hx - Math.abs(p.x - c.x), oz = c.hz - Math.abs(p.z - c.z);
          if (ox < oz) { const s = sign(p.x - c.x); p.x = c.x + s * (c.hx + r); hit = { x: s, z: 0, c }; }
          else { const s = sign(p.z - c.z); p.z = c.z + s * (c.hz + r); hit = { x: 0, z: s, c }; }
        }
      }
    }
  }
  return hit;
}
// いちばん近い「ふち」（落ちたときにびよーんでつかむ場所）
function nearestRim(p, maxD) {
  let best = null, bd = maxD * maxD;
  for (const c of STAGE.cols) {
    if (!c.rim || c.off) continue;
    let x, z;
    if (c.t === 'cyl') { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz) || 1; x = c.x + dx / d * (c.r - 0.3); z = c.z + dz / d * (c.r - 0.3); }
    else {
      x = clamp(p.x, c.x - c.hx + 0.3, c.x + c.hx - 0.3); z = clamp(p.z, c.z - c.hz + 0.3, c.z + c.hz - 0.3);
      if (colInside(c, p.x, p.z, 0)) { const ox = c.hx - Math.abs(p.x - c.x), oz = c.hz - Math.abs(p.z - c.z); if (ox < oz) x = c.x + sign(p.x - c.x) * (c.hx - 0.3); else z = c.z + sign(p.z - c.z) * (c.hz - 0.3); }
    }
    const y = colTop(c, x, z) + 0.4;
    if (y < p.y - 1) continue;
    const d = (x - p.x) ** 2 + (y - p.y) ** 2 + (z - p.z) ** 2;
    if (d < bd) { bd = d; best = new V3(x, y, z); }
  }
  return best;
}
function groundBelow(x, z, y) {
  let best = -1e9;
  for (const c of STAGE.cols) { if (c.off || !colInside(c, x, z, 0)) continue; const t = colTop(c, x, z); if (t <= y + 0.5 && t > best) best = t; }
  return best;
}

/* ---------- ステージ ---------- */
class Stage {
  constructor(id, opt = {}) {
    this.id = id; this.opt = opt;
    this.root = new THREE.Group(); this.dyn = new THREE.Group(); this.dyn.userData.dyn = true; this.root.add(this.dyn);
    this.cols = []; this.anchors = []; this.zones = []; this.spawns = []; this.gims = []; this.itemSpots = [];
    this.tilt = { tx: 0, tz: 0, ax: 0, az: 0, tax: 0, taz: 0, px: 0, pz: 0 };
    this.bounds = { x: 30, zMin: -26, zMax: 24, yMin: -20, yMax: 34 };
    this.cam = { x: 0, y: 2, z: 0, dist: 34, minDist: 20 };
    this.wind = { x: 0, z: 0, t: 0 };
    STAGE = this;
    BUILD[id](this, opt);
    mergeStatic(this.root);
    if (this.tg) mergeStatic(this.tg);
    scene.add(this.root);
  }
  col(o) { if (o.sticky === undefined) o.sticky = true; this.cols.push(o); return o; }
  anchor(x, y, z, kind = 'post') { const a = { p: new V3(x, y, z), kind }; this.anchors.push(a); return a; }
  zone(o) { this.zones.push(o); return o; }
  update(dt) { for (const g of this.gims) g.update && g.update(dt); this.updateTilt(dt); }
  vis(dt) { for (const g of this.gims) g.vis && g.vis(dt); if (this.tg) { this.tg.rotation.x = this.tilt.ax; this.tg.rotation.z = this.tilt.az; } }
  updateTilt(dt) {
    const T = this.tilt;
    T.ax = damp(T.ax, T.tax, 2.2, dt); T.az = damp(T.az, T.taz, 2.2, dt);
    T.tx = Math.tan(T.az); T.tz = Math.tan(T.ax);
  }
  sync() { return [r2(this.tilt.ax), r2(this.tilt.az), r1(this.wind.x), r1(this.wind.z), this.gims.map(g => g.sync ? g.sync() : 0)]; }
  apply(s) {
    if (!s) return; this.tilt.ax = this.tilt.tax = s[0]; this.tilt.az = this.tilt.taz = s[1]; this.tilt.tx = Math.tan(s[1]); this.tilt.tz = Math.tan(s[0]);
    this.wind.x = s[2]; this.wind.z = s[3];
    s[4].forEach((g, i) => { const G = this.gims[i]; if (G && G.apply) G.apply(g); });
  }
  dispose() {
    scene.remove(this.root);
    this.root.traverse(o => { if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose(); });
    if (STAGE === this) STAGE = null;
  }
  randomItemSpot() { const s = pick(this.itemSpots); return new V3(s.x + rand(-s.r, s.r), s.y, s.z + rand(-s.r, s.r)); }
}

/* ---------- 小物 ---------- */
function kadomatsu(parent, x, y, z, s = 1) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); parent.add(g);
  const take = M(0x5f9c3a), takeIn = M(0xc8e08a);
  [[0, 3.3, 0], [-0.45, 2.6, 0.3], [0.45, 2.2, 0.25]].forEach(([bx, h, bz]) => {
    const c = cylM(0.3, 0.3, h, take, bx, h / 2, bz, g, 0.05, 10);
    const cut = cylM(0.3, 0.3, 0.02, takeIn, bx, h + 0.05, bz, g, false, 10); cut.rotation.x = -0.5;
    for (const yy of [h * 0.35, h * 0.7]) cylM(0.32, 0.32, 0.08, M(0x4a7a2a), bx, yy, bz, g, false, 10);
  });
  cylM(0.95, 0.85, 1.2, M(0xd9b878), 0, 0.6, 0.1, g, 0.05, 14);
  for (const yy of [0.3, 0.9]) cylM(0.98, 0.98, 0.12, M(0xc8322a), 0, yy, 0.1, g, false, 14);
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; const l = sphM(0.3, M(0x2f6a2a), Math.cos(a) * 0.85, 1.25, 0.1 + Math.sin(a) * 0.85, g, false, 6); l.scale.set(1, 0.35, 0.6); }
  return g;
}
function lantern(parent, x, y, z, s = 1, col = 0xe2412f) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); parent.add(g);
  const b = sphM(0.8, M(col, { em: col, ei: 0.45 }), 0, 0, 0, g, 0.05, 14); b.scale.set(1, 1.25, 1);
  cylM(0.45, 0.45, 0.22, M(0x2a1f1d), 0, 1.0, 0, g, false, 10); cylM(0.45, 0.45, 0.22, M(0x2a1f1d), 0, -1.0, 0, g, false, 10);
  for (const yy of [-0.5, 0, 0.5]) { const r = mk(new THREE.TorusGeometry(Math.sqrt(1 - (yy / 1.25) ** 2) * 0.81, 0.025, 4, 22), M(0x2a1f1d), 0, yy, 0, g); r.rotation.x = Math.PI / 2; }
  return g;
}
function nobori(parent, x, y, z, text, col = 0xe2412f, rot = 0) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot; parent.add(g);
  cylM(0.09, 0.09, 9, M(0x2a1f1d), 0, 4.5, 0, g, false, 6);
  const tex = canvasTex(64, 256, (c) => { c.fillStyle = hexToCss(col); c.fillRect(0, 0, 64, 256); c.fillStyle = '#fff6e8'; c.fillRect(0, 0, 64, 14); c.font = 'bold 44px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; [...text].forEach((ch, i) => c.fillText(ch, 32, 50 + i * 52)); });
  const f = mk(new THREE.PlaneGeometry(1.4, 5.6), M(0xffffff, { map: tex, side: THREE.DoubleSide }), 0.75, 5.8, 0, g);
  return g;
}
function pine(parent, x, y, z, s = 1, col = 0x2f5a3a) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); parent.add(g);
  cylM(0.35, 0.5, 3, M(0x6a4a33), 0, 1.5, 0, g, false, 6);
  for (let i = 0; i < 3; i++) mk(new THREE.ConeGeometry(2.6 - i * 0.6, 3, 8), M(col), 0, 3.4 + i * 1.7, 0, g, 0.08);
  return g;
}
const G_SNOWCAP = new THREE.SphereGeometry(1, 12, 6, 0, TAU, 0, Math.PI / 2);

/* ---------- 各ステージの組み立て ---------- */
const BUILD = {};
BUILD.usu = (S) => {
  S.theme = 'morning'; S.root.add(buildSky('morning'));
  const R0 = S.root;
  const wood = M(0xb8794a), woodD = M(0x8a5530), mochi = M(0xfffaf0, { soft: true });
  // 巨大な臼（うす）の上が闘技場
  cylM(15.3, 13.2, 32, wood, 0, -16.2, 0, R0, 0.1, 56);
  for (const y of [-3.5, -12, -24]) { const b = mk(new THREE.TorusGeometry(15.0 - (y + 3.5) * -0.06, 0.35, 6, 56), woodD, 0, y, 0, R0); b.rotation.x = Math.PI / 2; }
  const rim = mk(new THREE.TorusGeometry(14.5, 0.7, 10, 64), M(0xc98a55), 0, -0.25, 0, R0); rim.rotation.x = Math.PI / 2; rim.scale.z = 0.5;
  const dome = sphM(1, mochi, 0, -0.32, 0, R0, false, 48); dome.scale.set(13.9, 0.5, 13.9);
  S.col({ t: 'cyl', x: 0, z: 0, r: 15.1, top: 0, bot: -32, rim: true, mat: 'mochi' });
  // 黄金の臼
  const gold = M(0xf2c14e, { em: 0x5a3a00, ei: 0.6 });
  cylM(1.95, 1.7, 1.25, gold, 0, 0.6, 0, R0, 0.06, 24);
  const gi = cylM(1.55, 1.55, 0.06, M(0xfff8e8), 0, 1.24, 0, R0, false, 24);
  S.col({ t: 'cyl', x: 0, z: 0, r: 1.95, top: 1.25, bot: -1, sticky: false });
  S.zone({ t: 'usu', x: 0, z: 0, r: 1.8, y: 1.25 });
  // 升（ます）の浮き足場
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * TAU - Math.PI / 2, x = Math.cos(a) * 8.6, z = Math.sin(a) * 6.8 - 0.5;
    const g = new THREE.Group(); g.position.set(x, 5.2, z); R0.add(g);
    boxM(5, 0.5, 5, M(0xe8c48e), 0, -0.25, 0, g, 0.06);
    for (const [bx, bz, w, d] of [[0, 2.35, 5, 0.3], [0, -2.35, 5, 0.3], [2.35, 0, 0.3, 5], [-2.35, 0, 0.3, 5]]) boxM(w, 0.45, d, M(0xd9ad70), bx, 0.12, bz, g, 0.04);
    S.col({ t: 'box', x, z, hx: 2.5, hz: 2.5, top: 5.2, bot: 4.6, pass: true });
  }
  // 門松：場外からの復帰に使う
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU + Math.PI / 4, x = Math.cos(a) * 19, z = Math.sin(a) * 15;
    cylM(1.25, 1.1, 14, M(0x8a6a48), x, -7.5, z, R0, 0.06, 12);
    kadomatsu(R0, x, -0.5, z, 1.1);
    S.col({ t: 'cyl', x, z, r: 1.25, top: -0.5, bot: -15, rim: true });
    S.anchor(x, 3.6, z, 'kadomatsu');
  }
  // 遠景：紅白幕・のぼり・ちょうちん
  const curtainTex = canvasTex(512, 64, (c) => { for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#fff6ea' : '#e2412f'; c.fillRect(i * 32, 0, 32, 64); } }, { repeat: [10, 1] });
  const curt = mk(new THREE.CylinderGeometry(78, 78, 12, 64, 1, true), M(0xffffff, { map: curtainTex, side: THREE.DoubleSide }), 0, -26, 0, R0);
  mk(new THREE.CircleGeometry(80, 48).rotateX(-Math.PI / 2), M(0x9cc46a), 0, -32, 0, R0);
  mk(new THREE.CircleGeometry(30, 40).rotateX(-Math.PI / 2), M(0xe8dcc0), 0, -31.9, 0, R0);
  for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; nobori(R0, Math.cos(a) * 70, -32, Math.sin(a) * 70, i % 3 ? '餅つき' : '大乱闘', i % 2 ? 0xe2412f : 0x27406b, -a); }
  for (let i = 0; i < 8; i++) { const a = Math.PI + 0.25 + i / 7 * (Math.PI - 0.5); const l = lantern(S.dyn, Math.cos(a) * 30, rand(9, 15), Math.sin(a) * 22 - 6, 1.6, i % 2 ? 0xe2412f : 0xf2e8d8); l.userData.bob = rand(0, TAU); S.lanterns = S.lanterns || []; S.lanterns.push(l); }
  for (let i = 0; i < 10; i++) { const a = rand(0, TAU); pine(R0, Math.cos(a) * rand(45, 66), -32, Math.sin(a) * rand(45, 66), rand(1.4, 2.2)); }
  S.spawns = [[-6, 0, 3], [6, 0, 3], [-3, 0, -5], [3, 0, -5], [-9, 0, -2], [9, 0, -2], [0, 0, 8], [0, 6, -6]];
  S.itemSpots = [{ x: 0, y: 0, z: 0, r: 10 }, { x: 0, y: 0, z: 0, r: 7 }];
  S.bounds = { x: 34, zMin: -30, zMax: 28, yMin: -20, yMax: 36 };
  S.cam = { x: 0, y: 1.5, z: 0, dist: 36, minDist: 21 };
  S.gims.push(new GiantKine(S));
};
BUILD.osechi = (S) => {
  S.theme = 'gold'; S.root.add(buildSky('gold'));
  const R0 = S.root;
  const lac = M(0x221615), red = M(0xa8231c), goldL = M(0xe8b84a, { em: 0x3a2400 });
  // 一の重
  boxM(23, 6, 17, lac, 0, -3, 0, R0, 0.1);
  boxM(22.2, 0.2, 16.2, red, 0, -0.05, 0, R0);
  for (const [x, z, w, d] of [[0, 8.5, 23.2, 0.25], [0, -8.5, 23.2, 0.25], [11.5, 0, 0.25, 17.2], [-11.5, 0, 0.25, 17.2]]) boxM(w, 0.3, d, goldL, x, -0.6, z, R0);
  S.col({ t: 'box', x: 0, z: 0, hx: 11.5, hz: 8.5, top: 0, bot: -6, rim: true, mat: 'lacquer' });
  // 仕切り（低い）
  for (const z of [-2.8, 2.8]) boxM(22, 0.14, 0.18, M(0xd9b07a), 0, 0.07, z, R0);
  // 伊達巻トランポリン
  const dateTex = canvasTex(128, 128, (c) => { c.fillStyle = '#f6c94a'; c.fillRect(0, 0, 128, 128); c.strokeStyle = '#c8862a'; c.lineWidth = 6; c.beginPath(); for (let a = 0; a < 26; a += 0.1) { const r = a * 2.3; c.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } c.stroke(); });
  for (const [x, z] of [[-7.5, 5.2], [6, -0.2]]) {
    cylM(1.7, 1.7, 0.9, M(0xf2b844), x, 0.45, z, R0, 0.06, 24);
    mk(new THREE.CircleGeometry(1.68, 24).rotateX(-Math.PI / 2), M(0xffffff, { map: dateTex }), x, 0.91, z, R0);
    S.col({ t: 'cyl', x, z, r: 1.7, top: 0.9, bot: 0, bounce: 25, sticky: false, mat: 'tramp' });
  }
  // かまぼこの滑り台
  const kama = new THREE.Group(); kama.position.set(-6.5, 0, -5.6); R0.add(kama);
  const kb = boxM(8.8, 0.6, 3, M(0xfff6ee), 0, 1.6, 0, kama, 0.06); kb.rotation.z = -0.36;
  const kt = boxM(8.8, 0.25, 3, M(0xe86a7a), 0, 2.0, 0, kama); kt.rotation.z = -0.36; kt.position.set(-0.14, 2.0, 0);
  boxM(0.8, 3.4, 3, M(0xd9b07a), -4.2, 1.7, 0, kama, 0.05);
  S.col({ t: 'ramp', axis: 'x', x: -6.5, z: -5.6, hx: 4.4, hz: 1.5, y0: 3.4, y1: 0.2, top: 3.4, bot: 0, slide: true, sticky: false, mat: 'kama' });
  // 二の重・三の重（積み重ね）
  boxM(9, 4.6, 7, lac, 6.5, 2.3, -4.8, R0, 0.08); boxM(8.4, 0.12, 6.4, red, 6.5, 4.56, -4.8, R0);
  S.col({ t: 'box', x: 6.5, z: -4.8, hx: 4.5, hz: 3.5, top: 4.6, bot: 0, rim: true });
  boxM(5, 3.6, 4.2, lac, 7.4, 6.4, -5.6, R0, 0.07); boxM(4.6, 0.12, 3.8, red, 7.4, 8.16, -5.6, R0);
  S.col({ t: 'box', x: 7.4, z: -5.6, hx: 2.5, hz: 2.1, top: 8.2, bot: 4.6, rim: true });
  const gold = M(0xf2c14e, { em: 0x5a3a00, ei: 0.6 });
  cylM(1.35, 1.15, 0.9, gold, 7.4, 8.6, -5.6, R0, 0.05, 20); cylM(1.05, 1.05, 0.05, M(0xfff8e8), 7.4, 9.03, -5.6, R0, false, 20);
  S.zone({ t: 'usu', x: 7.4, z: -5.6, r: 1.3, y: 9.05 });
  S.col({ t: 'cyl', x: 7.4, z: -5.6, r: 1.35, top: 9.05, bot: 8, sticky: false });
  // 料理（かざり）
  const kuri = sphM(1, M(0xf4c430), -1.5, 0, 5.4, R0, 0.05, 16); kuri.scale.set(1.6, 0.8, 1.4);
  for (let i = 0; i < 5; i++) sphM(0.5, M(0xe8a820), -1.5 + rand(-1, 1), 0.55, 5.4 + rand(-0.8, 0.8), R0, 0.04, 10);
  for (let i = 0; i < 3; i++) { const k = cylM(0.5, 0.5, 1.6, M(0x3a4a2a), 2.5 + i * 1.1, 0.5, 5.6, R0, 0.04, 10); k.rotation.x = Math.PI / 2; cylM(0.52, 0.52, 0.2, M(0xd9b07a), 2.5 + i * 1.1, 0.5, 5.6, R0).rotation.x = Math.PI / 2; }
  // れんこんの浮き足場
  const renTex = canvasTex(128, 128, (c) => { c.fillStyle = '#f4ead2'; c.beginPath(); c.arc(64, 64, 62, 0, TAU); c.fill(); c.fillStyle = '#c9b48a'; c.beginPath(); c.arc(64, 64, 12, 0, TAU); c.fill(); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; c.beginPath(); c.arc(64 + Math.cos(a) * 38, 64 + Math.sin(a) * 38, 13, 0, TAU); c.fill(); } });
  for (const [x, y, z] of [[-4.5, 5.2, 0.8], [1.5, 5.6, 4]]) {
    cylM(2.3, 2.3, 0.5, M(0xe8dcc0), x, y - 0.25, z, R0, 0.05, 24);
    mk(new THREE.CircleGeometry(2.28, 24).rotateX(-Math.PI / 2), M(0xffffff, { map: renTex }), x, y + 0.01, z, R0);
    S.col({ t: 'cyl', x, z, r: 2.3, top: y, bot: y - 0.5, pass: true });
  }
  // 海老天：びよーんでつかめる
  const ebi = (x, y, z, ry) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; R0.add(g);
    const body = cylM(0.75, 0.55, 7, M(0xe8a83a), 0, 0, 0, g, 0.07, 12); body.rotation.z = 0.25;
    for (let i = 0; i < 9; i++) { const b = sphM(0.32, M(0xf4c04a), rand(-0.6, 0.6), rand(-3, 3), rand(-0.6, 0.6), g, false, 6); }
    const tail = mk(new THREE.ConeGeometry(0.9, 1.4, 4), M(0xe2412f), -0.9, 3.9, 0, g, 0.05); tail.rotation.z = 0.25;
  };
  for (const [x, z, ry] of [[-14.5, 4, 0.4], [14.5, 4, -0.4], [-2, -11.5, 0]]) {
    ebi(x, -2.2, z, ry); S.col({ t: 'cyl', x, z, r: 0.9, top: 1.0, bot: -6, rim: true }); S.anchor(x, 1.6, z, 'ebi');
  }
  // 遠景：金屏風と赤い台
  const byoTex = canvasTex(512, 256, (c) => {
    c.fillStyle = '#e8b84a'; c.fillRect(0, 0, 512, 256); c.fillStyle = 'rgba(255,240,180,.45)';
    for (let i = 0; i < 40; i++) c.fillRect(Math.random() * 512, Math.random() * 256, 40, 40);
    c.fillStyle = '#f6f0e0'; c.strokeStyle = '#c8862a'; c.lineWidth = 4;
    for (const [x, y] of [[90, 90], [300, 60], [420, 170], [160, 200]]) { c.beginPath(); for (let k = 0; k < 4; k++) c.arc(x + k * 34, y + (k % 2) * -10, 26, Math.PI, 0); c.lineTo(x + 120, y + 18); c.lineTo(x - 26, y + 18); c.fill(); c.stroke(); }
    c.strokeStyle = '#2a3a8a'; c.lineWidth = 16; c.beginPath(); c.moveTo(0, 230); c.bezierCurveTo(140, 150, 300, 260, 512, 180); c.stroke();
  });
  for (let i = 0; i < 6; i++) { const p = mk(new THREE.PlaneGeometry(26, 34), M(0xffffff, { map: byoTex, side: THREE.DoubleSide }), -65 + i * 26, 0, -70 + (i % 2) * 6, R0); p.rotation.y = (i % 2 ? -0.22 : 0.22); }
  cylM(70, 72, 3, M(0x9a1f1a), 0, -28, 0, R0, false, 48);
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; lantern(R0, Math.cos(a) * 40, 8, Math.sin(a) * 34 - 10, 1.8, 0xe2412f); }
  S.spawns = [[-6, 0, 2], [3, 0, 2], [-2, 0, -2], [-8, 0, -1], [9, 0, 4], [6.5, 4.6, -4.5], [-4.5, 5.2, 0.8], [0, 0, 6]];
  S.itemSpots = [{ x: 0, y: 0, z: 1, r: 9 }, { x: 6.5, y: 4.6, z: -4.8, r: 3 }];
  S.bounds = { x: 34, zMin: -30, zMax: 26, yMin: -20, yMax: 38 };
  S.cam = { x: 0, y: 2.5, z: 0, dist: 36, minDist: 21 };
  S.gims.push(new Kuromame(S));
};
BUILD.jinja = (S) => {
  S.theme = 'night'; S.root.add(buildSky('night'));
  const R0 = S.root;
  const tg = new THREE.Group(); tg.userData.dyn = true; R0.add(tg); S.tg = tg;
  const stone = M(0x9a948e), snow = M(0xf6f8ff, { soft: true }), shu = M(0xd8402c), black = M(0x2a1f1d);
  boxM(24, 5, 16, stone, 0, -2.5, 0, tg, 0.1);
  boxM(24.2, 0.3, 16.2, snow, 0, -0.1, 0, tg);
  const path = boxM(3.2, 0.05, 15.8, M(0xb8b2aa), 0, 0.07, 0, tg);
  for (let i = 0; i < 9; i++) boxM(3.1, 0.06, 0.08, M(0x8a847e), 0, 0.1, -7 + i * 1.75, tg);
  S.col({ t: 'box', x: 0, z: 0, hx: 12, hz: 8, top: 0, bot: -5, rim: true, tilt: true, mat: 'snow' });
  // 鳥居
  for (const x of [-5, 5]) { cylM(0.42, 0.48, 9.2, shu, x, 4.6, -6.3, tg, 0.06, 14); cylM(0.55, 0.55, 0.6, black, x, 0.3, -6.3, tg, false, 14); S.col({ t: 'cyl', x, z: -6.3, r: 0.5, top: 9.2, bot: 0, tilt: true }); }
  boxM(12.4, 0.55, 0.7, shu, 0, 7.4, -6.3, tg, 0.05);
  const kasa = boxM(14.4, 0.7, 1.2, black, 0, 9.35, -6.3, tg, 0.06); boxM(14.6, 0.25, 1.3, shu, 0, 8.9, -6.3, tg);
  boxM(1, 1.4, 0.5, black, 0, 8.2, -6.0, tg);
  const snowTop = boxM(14.2, 0.25, 1.15, snow, 0, 9.8, -6.3, tg);
  S.col({ t: 'box', x: 0, z: -6.3, hx: 7.2, hz: 0.65, top: 9.75, bot: 8.6, pass: true, tilt: true });
  S.anchor(-7.2, 9.5, -6.3, 'torii'); S.anchor(7.2, 9.5, -6.3, 'torii');
  // さい銭箱
  boxM(2.6, 1.3, 1.5, M(0x7a4a2a), 0, 0.65, -3.6, tg, 0.05);
  for (let i = 0; i < 6; i++) boxM(0.12, 0.08, 1.4, M(0x4a2a1a), -1.1 + i * 0.44, 1.32, -3.6, tg);
  S.col({ t: 'box', x: 0, z: -3.6, hx: 1.3, hz: 0.75, top: 1.3, bot: 0, tilt: true });
  // 鐘つき堂
  const bx = 9.3, bz = -4.8;
  for (const [x, z] of [[-1.9, -1.9], [1.9, -1.9], [-1.9, 1.9], [1.9, 1.9]]) cylM(0.22, 0.22, 6.6, M(0x7a4a2a), bx + x, 3.3, bz + z, tg, 0.04, 8);
  const roof = mk(new THREE.ConeGeometry(3.6, 1.8, 4), black, bx, 7.5, bz, tg, 0.08); roof.rotation.y = Math.PI / 4;
  const rs = mk(new THREE.ConeGeometry(3.5, 1.2, 4), snow, bx, 7.95, bz, tg); rs.rotation.y = Math.PI / 4;
  S.col({ t: 'box', x: bx, z: bz, hx: 2.3, hz: 2.3, top: 7.3, bot: 6.6, pass: true, tilt: true });
  const bellG = new THREE.Group(); bellG.position.set(bx, 6.4, bz); tg.add(bellG); bellG.userData.dyn = true;
  const bell = cylM(0.95, 1.2, 2.6, M(0x5a6a4a, { em: 0x101a10 }), 0, -1.5, 0, bellG, 0.05, 18);
  for (const y of [-0.8, -1.8]) cylM(1.05 + (y + 0.8) * -0.08, 1.05 + (y + 0.8) * -0.08, 0.12, M(0x3a4a2a), 0, y, 0, bellG, false, 18);
  S.bellG = bellG;
  // 石灯籠
  for (const [x, z] of [[-9.5, 5.5], [9.5, 5.5]]) {
    cylM(0.5, 0.7, 1.4, stone, x, 0.7, z, tg, 0.05, 6); boxM(1.4, 1.0, 1.4, M(0xfff2c0, { em: 0xffc860, ei: 0.8 }), x, 1.9, z, tg, 0.05);
    const r = mk(new THREE.ConeGeometry(1.3, 0.8, 4), stone, x, 2.8, z, tg, 0.05); r.rotation.y = Math.PI / 4;
    sphM(0.2, stone, x, 3.25, z, tg, false, 6);
    S.col({ t: 'cyl', x, z, r: 0.8, top: 3.2, bot: 0, tilt: true });
  }
  // 絵馬の足場
  const emaTex = canvasTex(128, 96, (c) => { c.fillStyle = '#e8c890'; c.fillRect(0, 0, 128, 96); c.fillStyle = '#c8322a'; c.font = 'bold 40px serif'; c.textAlign = 'center'; c.fillText('合格', 64, 64); c.strokeStyle = '#8a5a30'; c.lineWidth = 6; c.strokeRect(4, 4, 120, 88); });
  for (const [x, y, z] of [[-7, 4.4, 0.5], [3.5, 4.9, 2.5]]) {
    const e = boxM(3.6, 0.4, 2.6, M(0xffffff, { map: emaTex }), x, y - 0.2, z, R0, 0.05);
    cylM(0.03, 0.03, 30, M(0xe8e0d0), x - 1.4, y + 15, z, R0, false, 4); cylM(0.03, 0.03, 30, M(0xe8e0d0), x + 1.4, y + 15, z, R0, false, 4);
    S.col({ t: 'box', x, z, hx: 1.8, hz: 1.3, top: y, bot: y - 0.4, pass: true });
  }
  // 遠景：杉・階段・ちょうちん
  for (let i = 0; i < 22; i++) { const a = rand(0, TAU), d = rand(32, 70); pine(R0, Math.cos(a) * d, -26, Math.sin(a) * d - 10, rand(2, 3.2), 0x1f3a2a); }
  for (let i = 0; i < 20; i++) boxM(6, 1.3, 1.6, stone, 0, -6 - i * 1.3, 9 + i * 1.6, R0);
  mk(new THREE.CircleGeometry(120, 40).rotateX(-Math.PI / 2), snow, 0, -32, 0, R0);
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; const l = lantern(S.dyn, Math.cos(a) * 26, 9 + Math.sin(i) * 2, Math.sin(a) * 20 - 4, 1.4, i % 2 ? 0xe2412f : 0xfff2d0); S.lanterns = S.lanterns || []; S.lanterns.push(l); l.userData.bob = i; }
  S.spawns = [[-6, 0, 3], [6, 0, 3], [-3, 0, -1], [3, 0, -1], [-9, 0, 1], [9, 0, 1], [0, 0, 5], [-7, 4.4, 0.5]];
  S.itemSpots = [{ x: 0, y: 0, z: 1, r: 9 }];
  S.bounds = { x: 34, zMin: -30, zMax: 26, yMin: -20, yMax: 38 };
  S.cam = { x: 0, y: 2.5, z: 0, dist: 36, minDist: 21 };
  S.snow = true;
  S.gims.push(new ShrineEvents(S));
};
BUILD.kotatsu = (S) => {
  S.theme = 'room'; S.root.add(buildSky('room'));
  const R0 = S.root;
  // 部屋
  const tatami = canvasTex(256, 512, (c) => { c.fillStyle = '#c8c070'; c.fillRect(0, 0, 256, 512); c.strokeStyle = 'rgba(120,110,40,.35)'; c.lineWidth = 2; for (let y = 0; y < 512; y += 6) { c.beginPath(); c.moveTo(0, y); c.lineTo(256, y); c.stroke(); } c.fillStyle = '#3a4a2a'; c.fillRect(0, 0, 14, 512); c.fillRect(242, 0, 14, 512); }, { repeat: [1, 1] });
  for (let i = -3; i < 3; i++) for (let j = -2; j < 2; j++) { const t = mk(new THREE.PlaneGeometry(18, 36).rotateX(-Math.PI / 2), M(0xffffff, { map: tatami }), i * 18 + 9, -34, j * 36 + 18, R0); if ((i + j) % 2) t.rotation.y = Math.PI / 2; }
  const shoji = canvasTex(256, 256, (c) => { c.fillStyle = '#fbf6e8'; c.fillRect(0, 0, 256, 256); c.strokeStyle = '#8a6a48'; c.lineWidth = 6; for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * 64, 0); c.lineTo(i * 64, 256); c.stroke(); c.beginPath(); c.moveTo(0, i * 64); c.lineTo(256, i * 64); c.stroke(); } }, { repeat: [6, 2] });
  const wallM = M(0xffffff, { map: shoji, side: THREE.DoubleSide });
  mk(new THREE.PlaneGeometry(130, 60), wallM, 0, -4, -62, R0);
  const wl = mk(new THREE.PlaneGeometry(130, 60), wallM, -62, -4, 0, R0); wl.rotation.y = Math.PI / 2;
  const wr = mk(new THREE.PlaneGeometry(130, 60), wallM, 62, -4, 0, R0); wr.rotation.y = -Math.PI / 2;
  boxM(130, 3, 2, M(0x6a4a33), 0, 26, -61, R0); boxM(2, 3, 130, M(0x6a4a33), -61, 26, 0, R0); boxM(2, 3, 130, M(0x6a4a33), 61, 26, 0, R0);
  // 床の間のかざり（遠く）
  const kg = new THREE.Group(); kg.position.set(-38, -34, -52); R0.add(kg); kg.scale.setScalar(3);
  boxM(4, 0.6, 3, M(0xd9b07a), 0, 0.3, 0, kg); const k1 = mk(G_MOCHI_LOW, M(0xfffaf0), 0, 1.6, 0, kg, 0.04); k1.scale.set(1.5, 1.4, 1.5); const k2 = mk(G_MOCHI_LOW, M(0xfffaf0), 0, 2.85, 0, kg, 0.04); k2.scale.set(1.1, 1.0, 1.1); sphM(0.6, M(0xf5901e), 0, 3.7, 0, kg, 0.04);
  // こたつ
  const board = M(0xa8743e), boardL = M(0xc89058);
  boxM(19, 0.8, 19, board, 0, -0.4, 0, R0, 0.08); boxM(17, 0.06, 17, boardL, 0, 0.02, 0, R0);
  S.col({ t: 'box', x: 0, z: 0, hx: 9.5, hz: 9.5, top: 0, bot: -0.8, rim: true, mat: 'wood' });
  const futTex = canvasTex(256, 256, (c) => { c.fillStyle = '#d8442e'; c.fillRect(0, 0, 256, 256); c.strokeStyle = 'rgba(255,240,220,.7)'; c.lineWidth = 4; for (let y = 0; y < 256; y += 32) for (let x = 0; x < 256; x += 32) { c.beginPath(); c.moveTo(x, y + 16); c.lineTo(x + 16, y); c.lineTo(x + 32, y + 16); c.lineTo(x + 16, y + 32); c.closePath(); c.stroke(); } c.fillStyle = '#f2b443'; for (let i = 0; i < 18; i++) { c.beginPath(); c.arc(Math.random() * 256, Math.random() * 256, 7, 0, TAU); c.fill(); } }, { repeat: [3, 2] });
  const fut = mk(new THREE.BoxGeometry(21.4, 11, 21.4, 6, 3, 6), M(0xffffff, { map: futTex }), 0, -6.3, 0, R0, 0.1);
  { const p = fut.geometry.attributes.position, v = new V3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + 0.035 * Math.sin(v.y * 0.7 + v.x * 0.3) - (v.y > 5 ? 0.04 : 0); p.setXYZ(i, v.x * k, v.y, v.z * k); } fut.geometry.computeVertexNormals(); }
  S.col({ t: 'box', x: 0, z: 0, hx: 10.7, hz: 10.7, top: -0.8, bot: -12, rim: true, mat: 'futon', stickyPlus: true });
  for (const [x, z] of [[-9, -9], [9, -9], [-9, 9], [9, 9]]) boxM(1.2, 3, 1.2, board, x, -13.3, z, R0);
  // かけぶとんの山（もぐって隠れる）
  const hump = sphM(1, M(0xffffff, { map: futTex }), -6.3, -0.2, 1.5, R0, 0.07, 22); hump.scale.set(3, 1.8, 3.6);
  S.zone({ t: 'hide', x: -6.3, z: 1.5, r: 2.6, y0: -1, y1: 1.7 });
  // みかん（よくはねる）
  for (const [x, z] of [[3.5, 5.5], [-2.5, -6], [6.5, -5]]) {
    const m = sphM(1.05, M(0xf5901e), x, 0.95, z, R0, 0.06, 18); m.scale.y = 0.88; sphM(0.16, M(0x4f7a2f), x, 1.92, z, R0, false, 6);
    S.col({ t: 'cyl', x, z, r: 1.0, top: 1.85, bot: 0, bounce: 19, sticky: false, mat: 'tramp' });
  }
  // 湯のみ
  cylM(0.75, 0.6, 1.4, M(0x4a6a8a), 5.5, 0.7, 2, R0, 0.05, 14); cylM(0.6, 0.6, 0.05, M(0x7a9a3a), 5.5, 1.38, 2, R0, false, 14);
  S.col({ t: 'cyl', x: 5.5, z: 2, r: 0.75, top: 1.4, bot: 0 });
  // 七輪：熱と上昇気流
  S.heaters = [];
  for (const [x, z] of [[-15, -12.5], [15, -12.5], [-15, 12.5], [15, 12.5]]) {
    const y = -4.2;
    cylM(2.0, 1.6, 3.4, M(0xd8b48a), x, y - 1.7, z, R0, 0.07, 18); cylM(2.05, 2.05, 0.3, M(0x2a1f1d), x, y - 2.6, z, R0, false, 18);
    cylM(1.75, 1.75, 0.15, M(0xff6a2a, { em: 0xff4a10, ei: 0.9 }), x, y + 0.02, z, R0, false, 18);
    for (let i = -3; i <= 3; i++) { boxM(3.6, 0.08, 0.08, M(0x3a3a3a), x, y + 0.15, z + i * 0.48, R0); }
    cylM(0.9, 0.9, 7.6, M(0x6a4a33), x, y - 7.6, z, R0, false, 8);
    S.col({ t: 'cyl', x, z, r: 2.0, top: y + 0.1, bot: y - 3.4, rim: true, mat: 'grill' });
    S.zone({ t: 'heat', x, z, r: 2.6, y0: y - 0.5, y1: y + 4.5 });
    S.zone({ t: 'updraft', x, z, r: 2.4, y0: y - 14, y1: y + 21, k: 58 });
    S.heaters.push({ x, y, z });
  }
  // 吊るし灯り
  const lamp = new THREE.Group(); lamp.position.set(0, 24, 0); R0.add(lamp);
  cylM(0.05, 0.05, 20, M(0x2a1f1d), 0, 10, 0, lamp); const sh = cylM(1.2, 4.2, 2.4, M(0xfff2d0, { em: 0xffd890, ei: 0.7 }), 0, 0, 0, lamp, 0.06, 20);
  S.spawns = [[-5, 0, -4], [5, 0, -4], [-5, 0, 5], [5, 0, 5], [0, 0, -7], [0, 0, 7], [-8, 0, -7], [8, 0, 7]];
  S.itemSpots = [{ x: 0, y: 0, z: 0, r: 8 }];
  S.bounds = { x: 36, zMin: -30, zMax: 30, yMin: -22, yMax: 38 };
  S.cam = { x: 0, y: 1.5, z: 0, dist: 38, minDist: 21 };
  S.gims.push(new Shichirin(S));
};
BUILD.dojo = (S) => {
  S.theme = 'sunset'; S.root.add(buildSky('sunset'));
  const R0 = S.root;
  const mochi = M(0xfffaf0, { soft: true });
  const b1 = mk(G_MOCHI, mochi, 0, -13, 0, R0, 0.12); b1.scale.set(21, 13, 21);
  const tat = canvasTex(256, 256, (c) => { c.fillStyle = '#d4c47c'; c.fillRect(0, 0, 256, 256); c.strokeStyle = 'rgba(120,110,40,.3)'; c.lineWidth = 2; for (let y = 0; y < 256; y += 6) { c.beginPath(); c.moveTo(0, y); c.lineTo(256, y); c.stroke(); } }, { repeat: [4, 4] });
  cylM(17.2, 17.2, 1.2, M(0xa8231c), 0, -0.6, 0, R0, 0.08, 56);
  mk(new THREE.CircleGeometry(16.4, 56).rotateX(-Math.PI / 2), M(0xffffff, { map: tat }), 0, 0.02, 0, R0);
  const rr = mk(new THREE.TorusGeometry(16.6, 0.3, 6, 56), M(0xf2c14e, { em: 0x4a3000 }), 0, 0.05, 0, R0); rr.rotation.x = Math.PI / 2;
  S.col({ t: 'cyl', x: 0, z: 0, r: 17.2, top: 0, bot: -14, rim: true });
  const gold = M(0xf2c14e, { em: 0x5a3a00, ei: 0.6 });
  cylM(1.6, 1.4, 1.0, gold, -12, 0.5, -5, R0, 0.05, 20); cylM(1.25, 1.25, 0.05, M(0xfff8e8), -12, 1.0, -5, R0, false, 20);
  S.zone({ t: 'usu', x: -12, z: -5, r: 1.5, y: 1.0 }); S.col({ t: 'cyl', x: -12, z: -5, r: 1.6, top: 1.0, bot: -1, sticky: false });
  for (const [x, y, z] of [[-8, 6, 2], [8, 6.5, -1]]) {
    boxM(5, 0.5, 3.2, M(0xa8231c), x, y - 0.25, z, R0, 0.05); S.col({ t: 'box', x, z, hx: 2.5, hz: 1.6, top: y, bot: y - 0.5, pass: true });
  }
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + Math.PI / 4, x = Math.cos(a) * 21, z = Math.sin(a) * 18; cylM(1.2, 1.1, 14, M(0x8a6a48), x, -7.5, z, R0, 0.06, 12); kadomatsu(R0, x, -0.5, z, 1.1); S.col({ t: 'cyl', x, z, r: 1.2, top: -0.5, bot: -15, rim: true }); S.anchor(x, 3.6, z, 'kadomatsu'); }
  const dai = sphM(14, M(0xf5901e), 40, 40, -150, R0, 0.4, 24);
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; nobori(R0, Math.cos(a) * 40, -14, Math.sin(a) * 40 - 8, '開運', i % 2 ? 0xe2412f : 0xf2b443, -a); }
  S.spawns = [[-5, 0, 6], [5, 0, 6], [-8, 0, 3], [8, 0, 3], [0, 0, 9], [-3, 0, 9], [3, 0, 9], [0, 0, 5]];
  S.itemSpots = [{ x: 0, y: 0, z: 2, r: 11 }];
  S.bounds = { x: 38, zMin: -32, zMax: 30, yMin: -22, yMax: 40 };
  S.cam = { x: 0, y: 2, z: 0, dist: 40, minDist: 26 };
};

/* ---------- お餅タワー（コースを毎回同じ形で作る） ---------- */
BUILD.tower = (S, opt) => {
  S.theme = 'sky'; S.root.add(buildSky('sky'));
  scene.fog.near = 120; scene.fog.far = 600;
  const R0 = S.root, lv = TOWER_LV[opt.lv || 0], H = lv.h;
  const r = rng(1234 + lv.id * 77);
  const mochi = M(0xfffaf0, { soft: true });
  // 中心の鏡餅の塔
  const core = 7.2;
  for (let y = 0; y < H + 6; y += 8) { const m = mk(G_MOCHI_LOW, mochi, 0, y + 3.2, 0, R0, 0.1); m.scale.set(core + 0.8, 6.6, core + 0.8); }
  S.col({ t: 'cyl', x: 0, z: 0, r: core, top: H + 6, bot: -40, mat: 'mochi', stickyPlus: true });
  const topm = mk(G_MOCHI_LOW, mochi, 0, H + 8, 0, R0, 0.1); topm.scale.set(5, 4.5, 5);
  const dai = sphM(2.6, M(0xf5901e), 0, H + 12.2, 0, R0, 0.08, 20); sphM(0.6, M(0x4f7a2f), 0.6, H + 14.6, 0, R0, 0.05, 8);
  S.col({ t: 'cyl', x: 0, z: 0, r: 5.5, top: H + 10.2, bot: H + 6, rim: true });
  S.goal = { x: 0, y: H + 10.2, z: 0, r: 6 };
  // 地面
  mk(new THREE.CircleGeometry(60, 40).rotateX(-Math.PI / 2), M(0x9cc46a), 0, -0.02, 0, R0);
  S.col({ t: 'cyl', x: 0, z: 0, r: 40, top: 0, bot: -10 });
  for (let i = 0; i < 18; i++) { const a = rand(0, TAU); pine(R0, Math.cos(a) * rand(28, 50), 0, Math.sin(a) * rand(28, 50), rand(1.2, 2)); }
  const plat = (a, y, w = 3.2, d = 3.2, kind = 'wood') => {
    const rr = core + 4.2, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    const col = kind === 'cp' ? M(0xe2412f) : kind === 'masu' ? M(0xe8c48e) : M(pick([0xd9ad70, 0xc98d55, 0xe0b880]));
    const m = boxM(w, 0.7, d, col, x, y - 0.35, z, R0, 0.06); m.rotation.y = -a;
    // 回転した箱は、当たり判定は円で近似
    S.col({ t: 'cyl', x, z, r: Math.min(w, d) * 0.62, top: y, bot: y - 0.7, rim: true });
    return { x, y, z, a };
  };
  S.cps = [{ x: core + 6, y: 0, z: 0, a: 0 }]; S.spawns = [[core + 6, 0, 0]];
  let a = 0, y = 0, nextCp = 24;
  const pieces = ['step', 'step', 'gap', 'tramp', 'sling', 'piston', 'wall', 'step', 'item'];
  S.pistons = [];
  while (y < H - 2) {
    const kind = y < 6 ? 'step' : r.pick(pieces);
    if (kind === 'step') { a += r.range(0.42, 0.55); y += r.range(1.6, 2.6); plat(a, y); }
    else if (kind === 'gap') { a += r.range(0.62, 0.78); y += r.range(2.4, 3.2); plat(a, y, 2.6, 2.6); }
    else if (kind === 'tramp') {
      a += 0.45; y += 1.2; const p = plat(a, y, 3.4, 3.4);
      cylM(1.2, 1.2, 0.7, M(0xf2b844), p.x, y + 0.35, p.z, R0, 0.05, 18); S.col({ t: 'cyl', x: p.x, z: p.z, r: 1.2, top: y + 0.7, bot: y, bounce: 27, sticky: false, mat: 'tramp' });
      a += 0.5; y += 7.5; plat(a, y, 3.4, 3.4);
    }
    else if (kind === 'sling') {
      a += 0.5; y += 1.4; plat(a, y);
      const am = a + 0.55, rr = core + 5.4; const ax = Math.cos(am) * rr, az = Math.sin(am) * rr, ay = y + 5.5;
      lantern(R0, ax, ay + 0.6, az, 1.0, 0xe2412f); cylM(0.04, 0.04, 30, M(0x2a1f1d), ax, ay + 16, az, R0, false, 4);
      S.anchor(ax, ay, az, 'lantern');
      a += 1.15; y += 3.5; plat(a, y, 3.6, 3.6);
    }
    else if (kind === 'piston') {
      a += 0.6; const rr = core + 4.2, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      const pc = S.col({ t: 'cyl', x, z, r: 1.7, top: y + 1, bot: y - 3, rim: true, sticky: false });
      const m = new THREE.Group(); S.dyn.add(m);
      cylM(1.7, 1.7, 3, M(0xc98d55), 0, -1.5, 0, m, 0.06, 18); cylM(0.35, 0.35, 40, M(0x8a6a48), 0, -22, 0, m, false, 8);
      S.pistons.push({ c: pc, m, y0: y + 0.6, y1: y + 6.6, ph: r() * TAU });
      y += 6.6; a += 0.6; y += 1.2; plat(a, y, 3.4, 3.4);
    }
    else if (kind === 'wall') {
      a += 0.5; y += 1.2; const p = plat(a, y, 3.6, 3.6);
      a += 0.45; const rr = core + 4.6, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      cylM(1.6, 1.6, 8, M(0xfff6e6), x, y + 4 - 0.5, z, R0, 0.07, 16);
      S.col({ t: 'cyl', x, z, r: 1.6, top: y + 7.5, bot: y - 0.5, rim: true, stickyPlus: true });
      y += 7.5;
      a += 0.45; y += 0.6; plat(a, y, 3.2, 3.2);
    }
    else if (kind === 'item') { a += 0.5; y += 1.8; const p = plat(a, y, 3.6, 3.6); S.towerItems = S.towerItems || []; S.towerItems.push(new V3(p.x, y + 1, p.z)); }
    if (y >= nextCp && y < H - 6) {
      a += 0.5; y += 1.2; const p = plat(a, y, 5.2, 5.2, 'cp');
      const tg = new THREE.Group(); tg.position.set(p.x, y, p.z); tg.rotation.y = -a + Math.PI / 2; R0.add(tg);
      for (const sx of [-2, 2]) cylM(0.18, 0.22, 4, M(0xd8402c), sx, 2, 0, tg, 0.04, 8);
      boxM(5.4, 0.35, 0.5, M(0x2a1f1d), 0, 4.1, 0, tg, 0.04); boxM(4.6, 0.25, 0.4, M(0xd8402c), 0, 3.4, 0, tg);
      S.cps.push({ x: p.x, y, z: p.z, a, h: y });
      nextCp += 24;
    }
  }
  a += 0.5; y += 1.4; plat(a, Math.min(y, H + 4), 4, 4);
  // 最後に頂上へ
  const la = a + 0.5; S.anchor(Math.cos(la) * 6.5, H + 14, Math.sin(la) * 6.5, 'lantern'); lantern(R0, Math.cos(la) * 6.5, H + 14.6, Math.sin(la) * 6.5, 1.1);
  S.H = H;
  S.itemSpots = [{ x: core + 6, y: 0, z: 0, r: 1 }];
  S.bounds = { x: 400, zMin: -400, zMax: 400, yMin: -30, yMax: 999 };
  S.cam = { x: 0, y: 2, z: 0, dist: 18, minDist: 14 };
  S.gims.push(new Pistons(S));
};

/* ---------- 仕掛け ---------- */
class GiantKine {
  constructor(S) {
    this.S = S; this.st = 'idle'; this.t = rand(7, 10); this.x = 0; this.z = 0; this.y = 60;
    const g = new THREE.Group(); S.dyn.add(g); this.g = g;
    const wood = M(0xc98d55), band = M(0x6a4428);
    cylM(3.0, 3.0, 4.4, wood, 0, 2.2, 0, g, 0.1, 28);
    for (const y of [0.5, 3.9]) cylM(3.08, 3.08, 0.35, band, 0, y, 0, g, false, 28);
    cylM(0.7, 0.7, 60, M(0xa8744a), 0, 34, 0, g, 0.08, 12);
    this.warn = new THREE.Mesh(new THREE.RingGeometry(2.7, 3.2, 40).rotateX(-Math.PI / 2), basic(0xe2412f, { op: 0.8 })); this.warn.material.depthWrite = false; S.dyn.add(this.warn); this.warn.visible = false;
    this.wfill = new THREE.Mesh(new THREE.CircleGeometry(3.0, 40).rotateX(-Math.PI / 2), basic(0xe2412f, { op: 0.25 })); this.wfill.material.depthWrite = false; S.dyn.add(this.wfill); this.wfill.visible = false;
    this.c = S.col({ t: 'cyl', x: 0, z: 0, r: 3.0, top: 64, bot: 60, off: true, sticky: false, kine: true });
  }
  update(dt) {
    this.t -= dt;
    const floor = groundBelow(this.x, this.z, 3) > -5 ? groundBelow(this.x, this.z, 3) : 0;
    if (this.st === 'idle' && this.t <= 0) {
      const tgt = MATCH && MATCH.fighters.filter(f => f.alive && f.onGround);
      const p = tgt && tgt.length && Math.random() < 0.75 ? pick(tgt).p : null;
      const a = rand(0, TAU), d = rand(0, 9);
      this.x = p ? clamp(p.x + rand(-1.5, 1.5), -11, 11) : Math.cos(a) * d; this.z = p ? clamp(p.z + rand(-1.5, 1.5), -11, 11) : Math.sin(a) * d;
      this.st = 'warn'; this.t = 1.9; this.y = 24; ev('kineWarn', r1(this.x), r1(this.z));
    } else if (this.st === 'warn') { this.y = lerp(this.y, 11, dt * 2); if (this.t <= 0) { this.st = 'slam'; this.t = 0.16; } }
    else if (this.st === 'slam') {
      this.y = Math.max(floor, this.y - dt * 90);
      if (this.y <= floor + 0.01) {
        this.st = 'stay'; this.t = 1.7; this.y = floor;
        ev('kineHit', r1(this.x), r1(floor), r1(this.z));
        for (const f of MATCH.fighters) {
          if (!f.alive) continue;
          const d = Math.hypot(f.p.x - this.x, f.p.z - this.z);
          if (d < 3.0 + f.r * 0.4 && f.p.y < floor + 4.4) { flattenF(f, this.x, this.z); }
          else if (d < 6.5 && f.onGround) { knockF(f, { dmg: 2, dir: new V3(f.p.x - this.x, 0, f.p.z - this.z), base: 6, growth: 0.2, angle: 50, hitlag: 0.03 }); }
        }
      }
    } else if (this.st === 'stay') { if (this.t <= 0) { this.st = 'rise'; this.t = 1.2; this.launched = false; } }
    else if (this.st === 'rise') {
      this.y += dt * (this.launched ? 30 : 16);
      if (!this.launched && this.y > floor + 0.5) {
        this.launched = true;
        for (const f of MATCH.fighters) if (f.alive && f.ground === this.c) { f.v.y = 30; f.onGround = false; f.ground = null; f.jumps = 1; ev('boing', f.id); }
      }
      if (this.t <= 0) { this.st = 'idle'; this.t = rand(8, 13); this.y = 60; }
    }
    this.c.x = this.x; this.c.z = this.z; this.c.bot = this.y; this.c.top = this.y + 4.4; this.c.off = this.y > 40;
  }
  vis(dt) {
    this.g.position.set(this.x, this.y, this.z); this.g.visible = this.y < 50;
    const show = this.st === 'warn' || this.st === 'slam';
    const fl = groundBelow(this.x, this.z, 3) > -5 ? groundBelow(this.x, this.z, 3) : 0;
    this.warn.visible = this.wfill.visible = show;
    if (show) { const k = 0.75 + Math.sin(R.time * 22) * 0.25; this.warn.position.set(this.x, fl + 0.06, this.z); this.wfill.position.set(this.x, fl + 0.05, this.z); this.warn.material.opacity = k; this.wfill.material.opacity = 0.18 + (1.9 - Math.max(0, this.t)) * 0.12; }
  }
  sync() { return [['idle', 'warn', 'slam', 'stay', 'rise'].indexOf(this.st), r2(this.x), r2(this.y), r2(this.z), r2(this.t)]; }
  apply(a) { this.st = ['idle', 'warn', 'slam', 'stay', 'rise'][a[0]]; this.x = a[1]; this.y = a[2]; this.z = a[3]; this.t = a[4]; this.c.x = this.x; this.c.z = this.z; this.c.bot = this.y; this.c.top = this.y + 4.4; this.c.off = this.y > 40; }
}
EVH.kineWarn = (x, z) => { SFX.kineFall(); };
EVH.kineHit = (x, y, z) => { SFX.kineHit(); addShake(1.1); FX.puff(x, y + 0.3, z, 26, 0xfffaf0, 10, 1.4); ring(x, y + 0.1, z, 2, 9, 0.5, 0xffffff); floatText('ドスン!!', new V3(x, y + 5, z), { size: 64, color: '#ffe2a0', life: 0.9, rot: rand(-8, 8) }); };
EVH.boing = (id) => { const f = MATCH && MATCH.byId(id); if (f) { SFX.boing(); FX.puff(f.p.x, f.p.y, f.p.z, 10); floatText('びよーん!', f.p.clone().setY(f.p.y + 3), { size: 34, color: '#ffd0e0' }); } };

class Kuromame {
  constructor(S) {
    this.S = S; this.beans = []; this.t = 6;
    this.geo = new THREE.SphereGeometry(1, 18, 12); this.mat = M(0x1e1418, { em: 0x0a0508 });
  }
  update(dt) {
    this.t -= dt;
    if (this.t <= 0) {
      this.t = rand(6, 9);
      const n = Math.random() < 0.35 ? 3 : 1;
      const alongX = Math.random() < 0.6;
      for (let i = 0; i < n; i++) {
        const lane = alongX ? rand(-1.5, 7) : rand(-9, 9), dir = Math.random() < 0.5 ? 1 : -1;
        const b = { x: alongX ? -13 * dir : lane, z: alongX ? lane : -10 * dir, vx: alongX ? dir * 9 : 0, vz: alongX ? 0 : dir * 9, y: 0.9, life: 4, spin: 0, delay: i * 0.6 };
        this.beans.push(b);
      }
      ev('beans');
    }
    for (const b of this.beans) {
      if (b.delay > 0) { b.delay -= dt; continue; }
      b.x += b.vx * dt; b.z += b.vz * dt; b.life -= dt;
      const g = groundBelow(b.x, b.z, 3); b.y = g > -5 ? g + 0.9 : b.y - dt * 20;
      for (const f of MATCH.fighters) {
        if (!f.alive || f.inv > 0) continue;
        const dx = f.p.x - b.x, dz = f.p.z - b.z, dy = (f.p.y + f.r) - b.y;
        if (dx * dx + dz * dz + dy * dy < (0.9 + f.r) ** 2 && !(f.beanCD > 0)) {
          f.beanCD = 0.8; knockF(f, { dmg: 7, dir: new V3(b.vx, 0, b.vz).normalize().add(new V3(dx, 0, dz).normalize().multiplyScalar(0.5)), base: 11, growth: 0.55, angle: 40, hitlag: 0.06 });
        }
      }
    }
    this.beans = this.beans.filter(b => b.life > 0 && b.y > -15);
  }
  vis(dt) {
    while ((this.meshes || (this.meshes = [])).length < this.beans.length) { const m = new THREE.Mesh(this.geo, this.mat); outline(m, 0.06); m.scale.setScalar(0.9); this.S.dyn.add(m); this.meshes.push(m); }
    this.meshes.forEach((m, i) => { const b = this.beans[i]; m.visible = !!b && !(b.delay > 0); if (b) { m.position.set(b.x, b.y, b.z); b.spin += dt * 10; m.rotation.set(b.vz ? b.spin * sign(b.vz) : 0, 0, b.vx ? -b.spin * sign(b.vx) : 0); } });
  }
  sync() { return this.beans.map(b => [r1(b.x), r1(b.y), r1(b.z), b.vx, b.vz, b.delay > 0 ? 1 : 0]); }
  apply(a) { this.beans = a.map(x => ({ x: x[0], y: x[1], z: x[2], vx: x[3], vz: x[4], delay: x[5] ? 1 : 0, spin: 0, life: 1 })); }
}
EVH.beans = () => { SFX.rattle(); };

class ShrineEvents {
  constructor(S) {
    this.S = S; this.bellT = 14; this.count = 0; this.tiltT = 0; this.kujiT = 30; this.windT = 0; this.bolts = [];
    this.swing = 0;
  }
  start(matchTime) { this.count = Math.max(80, 108 - Math.floor((matchTime || 180) / 16) - 1); }
  update(dt) {
    const S = this.S;
    if (!this.count) this.start(MATCH && MATCH.timeLimit);
    this.bellT -= dt;
    if (this.bellT <= 0) {
      this.bellT = 16; this.count++;
      const big = this.count >= 108;
      const ang = (big ? 0.2 : 0.12);
      if (Math.random() < 0.5) { S.tilt.tax = pick([-1, 1]) * ang; S.tilt.taz = 0; } else { S.tilt.taz = pick([-1, 1]) * ang; S.tilt.tax = 0; }
      this.tiltT = big ? 7 : 4.5;
      ev('bell', this.count);
      if (big) { this.count = 0; this.bellT = 16; for (const f of MATCH.fighters) if (f.alive) giveBuff(f, 'daikichi', 12); ev('newyear'); }
    }
    if (this.tiltT > 0) { this.tiltT -= dt; if (this.tiltT <= 0) { S.tilt.tax = 0; S.tilt.taz = 0; } }
    this.kujiT -= dt;
    if (this.kujiT <= 0) { this.kujiT = 36; this.draw(); }
    if (this.windT > 0) { this.windT -= dt; if (this.windT <= 0) { S.wind.x = S.wind.z = 0; } }
    for (const b of this.bolts) {
      b.t -= dt;
      if (b.t <= 0 && !b.done) {
        b.done = true; ev('bolt', r1(b.x), r1(b.z));
        for (const f of MATCH.fighters) { if (!f.alive) continue; const d = Math.hypot(f.p.x - b.x, f.p.z - b.z); if (d < 2.6) knockF(f, { dmg: 13, dir: new V3(f.p.x - b.x, 0, f.p.z - b.z), base: 16, growth: 0.75, angle: 72, hitlag: 0.12, elec: true }); }
      }
    }
    this.bolts = this.bolts.filter(b => !b.done || b.t > -0.6);
  }
  draw() {
    const r = Math.random();
    const kind = r < 0.2 ? 0 : r < 0.45 ? 1 : r < 0.65 ? 2 : r < 0.85 ? 3 : 4;
    ev('kuji', kind);
    const S = this.S;
    setTimeout(() => {
      if (!MATCH || MATCH.over || STAGE !== S) return;
      if (kind === 0) { for (const f of MATCH.fighters) if (f.alive) giveBuff(f, 'daikichi', 10); }
      if (kind === 1) { for (let i = 0; i < 4; i++) MATCH.spawnTopping(); }
      if (kind === 2) { for (const f of MATCH.fighters) if (f.alive) { f.dmg = Math.max(0, f.dmg - 15); ev('heal', f.id); } }
      if (kind === 3 || kind === 4) { const a = rand(0, TAU); S.wind.x = Math.cos(a) * 14; S.wind.z = Math.sin(a) * 8; this.windT = 8; ev('wind'); }
      if (kind === 4) { for (let i = 0; i < 7; i++) { const tgt = MATCH.fighters.filter(f => f.alive); const p = tgt.length && Math.random() < 0.6 ? pick(tgt).p : null; this.bolts.push({ x: p ? p.x : rand(-10, 10), z: p ? p.z : rand(-7, 7), t: 1.2 + i * 0.9 }); } }
    }, 1800);
  }
  vis(dt) {
    this.swing *= Math.exp(-dt * 0.8);
    if (this.S.bellG) this.S.bellG.rotation.z = Math.sin(R.time * 3) * this.swing;
    if (!this.boltMeshes) this.boltMeshes = [];
    while (this.boltMeshes.length < this.bolts.length) {
      const g = new THREE.Group(); const wr = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.6, 32).rotateX(-Math.PI / 2), basic(0xffe14d, { op: 0.9 })); wr.material.depthWrite = false; g.add(wr);
      const bl = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.15, 40, 6, 8), basic(0xfff8b0, { add: true })); bl.position.y = 20; g.add(bl);
      this.S.dyn.add(g); this.boltMeshes.push({ g, wr, bl });
    }
    this.boltMeshes.forEach((m, i) => {
      const b = this.bolts[i]; m.g.visible = !!b; if (!b) return;
      m.g.position.set(b.x, groundBelow(b.x, b.z, 20) + 0.08, b.z);
      m.wr.visible = b.t > 0; m.wr.material.opacity = 0.5 + Math.sin(R.time * 30) * 0.4;
      m.bl.visible = b.t <= 0 && b.t > -0.25; m.bl.scale.x = m.bl.scale.z = 1 + Math.random() * 1.5;
    });
  }
  sync() { return [this.count, r1(this.bellT), this.bolts.map(b => [r1(b.x), r1(b.z), r2(b.t)])]; }
  apply(a) { this.count = a[0]; this.bellT = a[1]; this.bolts = a[2].map(b => ({ x: b[0], z: b[1], t: b[2], done: b[2] <= 0 })); }
}
EVH.bell = (n) => {
  SFX.bell(); addShake(0.5);
  const sh = STAGE && STAGE.gims.find(g => g instanceof ShrineEvents); if (sh) { sh.swing = 0.45; sh.count = n; }
  showEvent(n >= 108 ? '百八つ目の鐘' : `除夜の鐘　${n}回目`, n >= 108);
  if (STAGE && STAGE.bellG) { const p = new V3(); STAGE.bellG.getWorldPosition(p); ring(p.x, p.y - 1.5, p.z, 1, 8, 0.8, 0xfff0c0, { rx: Math.PI / 2, op: 0.6 }); }
};
EVH.newyear = () => { SFX.fanfare(); for (let i = 0; i < 6; i++) setTimeout(() => { FX.confetti(rand(-10, 10), 14, rand(-8, 4), 40); SFX.boom(); }, i * 300); showEvent('あけましておめでとう！　全員 大吉', true); };
const KUJI = ['大吉', '中吉', '小吉', '凶', '大凶'];
const KUJI_DESC = ['全員パワーアップ', 'トッピングの雨', '全員ちょっと回復', '強風注意', '落雷と強風'];
EVH.kuji = (k) => {
  SFX.rattle();
  let i = 0; const box = $('eventBox'); box.classList.remove('hidden'); box.classList.add('big');
  const iv = setInterval(() => { box.textContent = 'おみくじ　' + KUJI[i++ % 5]; SFX.ui(); }, 90);
  setTimeout(() => { clearInterval(iv); box.textContent = `おみくじ　${KUJI[k]}　${KUJI_DESC[k]}`; k <= 1 ? SFX.ok() : SFX.bad(); clearTimeout(eventTimer); eventTimer = setTimeout(() => box.classList.add('hidden'), 3000); }, 1700);
};
EVH.bolt = (x, z) => { SFX.thunder(); flash(0.6, '#fff8c0'); addShake(0.9); const y = groundBelow(x, z, 20); FX.spark(x, y + 0.5, z, 30, 0xfff27a, 12); ring(x, y + 0.1, z, 1, 6, 0.4, 0xfff27a, { add: true }); floatText('ゴロゴロ!!', new V3(x, y + 4, z), { size: 48, color: '#fff27a' }); };
EVH.wind = () => { SFX.wind(); showEvent('強風！　ふきとばされるな'); };
EVH.heal = (id) => { const f = MATCH && MATCH.byId(id); if (f) { FX.petals(f.p.x, f.p.y + 1, f.p.z, 8, 0x9fe07a, 2); } };
let eventTimer = 0;
function showEvent(text, big) { const box = $('eventBox'); box.textContent = text; box.classList.remove('hidden'); box.classList.toggle('big', !!big); clearTimeout(eventTimer); eventTimer = setTimeout(() => box.classList.add('hidden'), 2800); }

class Shichirin {
  constructor(S) { this.S = S; this.t = 0; }
  update(dt) { }
  vis(dt) {
    this.t += dt;
    if (this.t > 0.05) { this.t = 0; for (const h of this.S.heaters) { FX.fire(h.x, h.y + 0.3, h.z, 1, 1.2); if (Math.random() < 0.5) spawnP(PN, h.x + rand(-1.8, 1.8), h.y + 1, h.z + rand(-1.8, 1.8), 0, rand(5, 9), 0, 1.6, 0.5, 1.8, 0xfff0e0, 0, -1, 0.2); } }
  }
}
class Pistons {
  constructor(S) { this.S = S; this.t = 0; }
  update(dt) {
    this.t += dt;
    for (const p of this.S.pistons) {
      const k = (Math.sin(this.t * 1.1 + p.ph) + 1) / 2, y = lerp(p.y0, p.y1, smooth(k));
      p.c.vy = (y - (p.c.top)) / dt; p.c.top = y; p.c.bot = y - 3;
    }
  }
  vis() { for (const p of this.S.pistons) p.m.position.set(p.c.x, p.c.top, p.c.z); }
  sync() { return r2(this.t); }
  apply(a) { this.t = a; this.update(0.0001); }
}
