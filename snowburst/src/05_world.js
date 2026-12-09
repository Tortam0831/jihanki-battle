/* ===================================================================
   world: terrain, collision, map zones, buildings, foliage
   =================================================================== */
const W = {
  half: 300, N: 151, step: 4, heights: null, types: null, noise: null, built: false,
  zones: [], roads: [], chunks: [], lootSpots: [], chestSpots: [], sledSpots: [], padSpots: [], spawnSpots: [],
  terrainMesh: null, group: null, mapCanvas: null, lights: [], smokeSpots: [], capPoints: [], treeMeshes: [],
};
const GT = { SNOW: 0, ICE: 1, PATH: 2, STONE: 3 };

/* ---------------- collision grid ---------------- */
const COL = { cell: 8, n: 80, off: 320, cells: null, stamp: 1, nextId: 1, list: [] };
function colInit() { COL.cells = []; for (let i = 0; i < COL.n * COL.n; i++) COL.cells.push([]); COL.list = []; COL.nextId = 1; }
function cIdx(v) { return clamp(Math.floor((v + COL.off) / COL.cell), 0, COL.n - 1); }
function colRange(c, fn) {
  const x0 = c.kind === 'cyl' ? c.x - c.r : c.x0, x1 = c.kind === 'cyl' ? c.x + c.r : c.x1;
  const z0 = c.kind === 'cyl' ? c.z - c.r : c.z0, z1 = c.kind === 'cyl' ? c.z + c.r : c.z1;
  const i0 = cIdx(x0), i1 = cIdx(x1), j0 = cIdx(z0), j1 = cIdx(z1);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(COL.cells[j * COL.n + i]);
}
function colAdd(c) { c.id = COL.nextId++; c.st = 0; colRange(c, cell => cell.push(c)); COL.list.push(c); return c; }
function colRemove(c) { if (c.dead) return; c.dead = true; colRange(c, cell => { const k = cell.indexOf(c); if (k >= 0) cell.splice(k, 1); }); const k = COL.list.indexOf(c); if (k >= 0) COL.list.splice(k, 1); }
function addBoxCol(x0, y0, z0, x1, y1, z1, mat = 'wood', extra) {
  const c = { kind: 'box', x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0: Math.min(y0, y1), y1: Math.max(y0, y1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), mat };
  if (extra) Object.assign(c, extra);
  return colAdd(c);
}
function addCylCol(x, z, r, y0, y1, mat = 'wood', extra) { const c = { kind: 'cyl', x, z, r, y0, y1, mat, x0: x - r, x1: x + r, z0: z - r, z1: z + r }; if (extra) Object.assign(c, extra); return colAdd(c); }

/* ---------------- terrain sampling ---------------- */
function H(x, z) {
  const s = W.step, N = W.N;
  const fx = (x + W.half) / s, fz = (z + W.half) / s;
  if (fx < 0 || fz < 0 || fx >= N - 1 || fz >= N - 1) return 0;
  const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
  const h = W.heights, a = h[j * N + i], b = h[j * N + i + 1], c = h[(j + 1) * N + i], d = h[(j + 1) * N + i + 1];
  // triangle-consistent interpolation (matches the rendered mesh split)
  if (tx + tz <= 1) return a + (b - a) * tx + (c - a) * tz;
  return d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
}
function terrainNormal(x, z, out) { const e = 1.2; const hx = H(x + e, z) - H(x - e, z), hz = H(x, z + e) - H(x, z - e); out.set(-hx, 2 * e, -hz).normalize(); return out; }
function groundTypeAt(x, z) {
  const s = W.step, N = W.N; const i = clamp(Math.round((x + W.half) / s), 0, N - 1), j = clamp(Math.round((z + W.half) / s), 0, N - 1);
  return W.types[j * N + i];
}
/* highest walkable surface at (x,z) not above ytop. returns height; sets groundAt.col to collider or null */
function groundAt(x, z, ytop) {
  let g = H(x, z), hit = null;
  const cell = COL.cells[cIdx(z) * COL.n + cIdx(x)];
  for (let k = 0; k < cell.length; k++) {
    const c = cell[k];
    if (c.y1 > ytop + 0.001 || c.y1 <= g || c.noStand) continue;
    if (c.kind === 'box') { if (x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1) { g = c.y1; hit = c; } }
    else if (sq(x - c.x) + sq(z - c.z) <= c.r * c.r) { g = c.y1; hit = c; }
  }
  groundAt.col = hit;
  return g;
}
/* push a vertical cylinder out of colliders. returns true if touched */
const _pushOut = { x: 0, z: 0, hit: false, wallN: null };
function collideCircle(x, z, r, yFeet, h, step) {
  let hit = false; const st = ++COL.stamp;
  for (let iter = 0; iter < 2; iter++) {
    const i0 = cIdx(x - r), i1 = cIdx(x + r), j0 = cIdx(z - r), j1 = cIdx(z + r);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const cell = COL.cells[j * COL.n + i];
      for (let k = 0; k < cell.length; k++) {
        const c = cell[k]; if (c.st === st && iter === 0) continue; c.st = st;
        if (c.ghost) continue;
        if (c.y1 <= yFeet + step || c.y0 >= yFeet + h) continue;
        if (c.kind === 'box') {
          const cx = clamp(x, c.x0, c.x1), cz = clamp(z, c.z0, c.z1);
          let dx = x - cx, dz = z - cz; const d2 = dx * dx + dz * dz;
          if (d2 >= r * r) continue;
          if (d2 > 1e-8) { const d = Math.sqrt(d2), p = (r - d) / d; x += dx * p; z += dz * p; }
          else { // center inside box: push along smallest axis
            const l = x - c.x0, rr = c.x1 - x, b = z - c.z0, f = c.z1 - z, m = Math.min(l, rr, b, f);
            if (m === l) x = c.x0 - r; else if (m === rr) x = c.x1 + r; else if (m === b) z = c.z0 - r; else z = c.z1 + r;
          }
          hit = true; _pushOut.col = c;
        } else {
          const dx = x - c.x, dz = z - c.z, d2 = dx * dx + dz * dz, rr = r + c.r;
          if (d2 >= rr * rr) continue;
          const d = Math.sqrt(d2) || 0.001; x = c.x + dx / d * rr; z = c.z + dz / d * rr; hit = true; _pushOut.col = c;
        }
      }
    }
  }
  _pushOut.x = x; _pushOut.z = z; _pushOut.hit = hit;
  return _pushOut;
}
/* ceiling above head */
function ceilingAt(x, z, yFrom, yTo) {
  let best = Infinity; const cell = COL.cells[cIdx(z) * COL.n + cIdx(x)];
  for (const c of cell) {
    if (c.y0 < yFrom - 0.01 || c.y0 > yTo || c.ghost) continue;
    if (c.kind === 'box' ? (x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1) : (sq(x - c.x) + sq(z - c.z) <= c.r * c.r)) best = Math.min(best, c.y0);
  }
  return best;
}
/* ray / segment vs world. returns {t (0..1), x,y,z, nx,ny,nz, col} or null */
const _rayHit = { t: 1, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, col: null, terrain: false };
function rayWorld(x, y, z, dx, dy, dz, opt) {
  let best = 2; let bc = null, bn = 0;
  const st = ++COL.stamp;
  const len = Math.hypot(dx, dz);
  // traverse grid cells along xz
  const visit = cell => {
    for (let k = 0; k < cell.length; k++) {
      const c = cell[k]; if (c.st === st) continue; c.st = st;
      if (c.ghost || (opt && opt.ignore === c) || (opt && opt.noBuild && c.build)) continue;
      let t;
      if (c.kind === 'box') { t = segAABB(x, y, z, dx, dy, dz, c); if (t >= 0 && t < best) { best = t; bc = c; bn = segAABB.n; } }
      else {
        // cylinder: treat as vertical capsule-like infinite cyl clipped
        const fx = x - c.x, fz = z - c.z, a = dx * dx + dz * dz;
        if (a < 1e-9) { if (fx * fx + fz * fz < c.r * c.r && y >= c.y0 && y <= c.y1) { t = 0; } else continue; }
        else {
          const b = fx * dx + fz * dz, cc = fx * fx + fz * fz - c.r * c.r, disc = b * b - a * cc;
          if (disc < 0) continue;
          t = (-b - Math.sqrt(disc)) / a; if (t < 0) t = cc < 0 ? 0 : -1;
          if (t < 0 || t > 1) continue;
          const yy = y + dy * t; if (yy < c.y0 || yy > c.y1) { // check top cap
            if (dy < 0 && y > c.y1) { const tt = (c.y1 - y) / dy; if (tt >= 0 && tt <= 1 && sq(x + dx * tt - c.x) + sq(z + dz * tt - c.z) < c.r * c.r) t = tt; else continue; }
            else continue;
          }
        }
        if (t < best) { best = t; bc = c; bn = 9; }
      }
    }
  };
  // DDA
  let cx = cIdx(x), cz = cIdx(z); const ex = cIdx(x + dx), ez = cIdx(z + dz);
  const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
  const cs = COL.cell;
  let tMaxX = Math.abs(dx) < 1e-9 ? Infinity : (((cx + (sx > 0 ? 1 : 0)) * cs - COL.off) - x) / dx;
  let tMaxZ = Math.abs(dz) < 1e-9 ? Infinity : (((cz + (sz > 0 ? 1 : 0)) * cs - COL.off) - z) / dz;
  const tDX = Math.abs(dx) < 1e-9 ? Infinity : cs / Math.abs(dx), tDZ = Math.abs(dz) < 1e-9 ? Infinity : cs / Math.abs(dz);
  let guard = 0;
  while (guard++ < 400) {
    visit(COL.cells[cz * COL.n + cx]);
    if (cx === ex && cz === ez) break;
    if (Math.min(tMaxX, tMaxZ) > best) break;
    if (tMaxX < tMaxZ) { tMaxX += tDX; cx += sx; if (cx < 0 || cx >= COL.n) break; }
    else { tMaxZ += tDZ; cz += sz; if (cz < 0 || cz >= COL.n) break; }
  }
  void len;
  // terrain march
  if (!(opt && opt.noTerrain)) {
    const total = Math.hypot(dx, dy, dz), n = Math.min(120, Math.max(2, Math.ceil(total / 1.5)));
    let pt = 0, prevAbove = y - H(x, z);
    if (prevAbove < -0.05) { /* starting under terrain: ignore */ }
    else for (let i = 1; i <= n; i++) {
      const t = i / n; if (t > best) break;
      const px = x + dx * t, py = y + dy * t, pz = z + dz * t;
      const above = py - H(px, pz);
      if (above < 0) {
        // refine
        let lo = pt, hi = t;
        for (let r = 0; r < 6; r++) { const m = (lo + hi) / 2; if (y + dy * m - H(x + dx * m, z + dz * m) < 0) hi = m; else lo = m; }
        if (hi < best) { best = hi; bc = null; bn = -99; }
        break;
      }
      pt = t; prevAbove = above;
    }
  }
  if (best > 1) return null;
  const h = _rayHit; h.t = best; h.x = x + dx * best; h.y = y + dy * best; h.z = z + dz * best; h.col = bc; h.terrain = bn === -99;
  h.nx = 0; h.ny = 0; h.nz = 0;
  if (bn === -99) { terrainNormal(h.x, h.z, _v); h.nx = _v.x; h.ny = _v.y; h.nz = _v.z; }
  else if (bn === 9) { const ddx = h.x - bc.x, ddz = h.z - bc.z, l = Math.hypot(ddx, ddz) || 1; h.nx = ddx / l; h.nz = ddz / l; }
  else { const a = Math.abs(bn); if (a === 1) h.nx = Math.sign(bn); else if (a === 2) h.ny = Math.sign(bn); else h.nz = Math.sign(bn); }
  return h;
}
function losClear(ax, ay, az, bx, by, bz, noBuildCheck) { return !rayWorld(ax, ay, az, bx - ax, by - ay, bz - az, noBuildCheck ? { noBuild: true } : null); }

/* ===================================================================
   terrain generation
   =================================================================== */
const ZONE_DEFS = [
  { key: 'plaza', name: '巨大ツリー広場', x: 0, z: 0, r: 46, fall: 24, h: null, loot: 1.2 },
  { key: 'castle', name: '氷の古城', x: 0, z: -192, r: 50, fall: 30, h: 24, loot: 1.3 },
  { key: 'factory', name: 'サンタのおもちゃ工場', x: -178, z: 12, r: 56, fall: 26, h: null, loot: 1.3 },
  { key: 'candy', name: 'お菓子ビレッジ', x: 172, z: 22, r: 54, fall: 26, h: null, loot: 1.2 },
  { key: 'harbor', name: '凍結した港', x: 28, z: 206, r: 48, fall: 24, h: 1.4, loot: 1.2 },
  { key: 'lake', name: 'ミラー湖', x: 168, z: -162, r: 62, fall: 20, h: 1.0, loot: 0.8 },
  { key: 'peak', name: 'スノーピーク', x: -178, z: -172, r: 16, fall: 14, h: null, loot: 1.0 },
  { key: 'ruins', name: 'サンタ工房跡', x: -150, z: 168, r: 40, fall: 22, h: null, loot: 1.0 },
  { key: 'camp', name: 'トナカイ牧場', x: 96, z: -58, r: 26, fall: 16, h: null, loot: 0.9 },
  { key: 'village', name: 'ベルの小道', x: -84, z: 96, r: 24, fall: 16, h: null, loot: 0.9 },
  { key: 'farm', name: 'ジンジャー農園', x: 110, z: 118, r: 24, fall: 16, h: null, loot: 0.9 },
  { key: 'station', name: 'そり駅', x: -92, z: -78, r: 24, fall: 16, h: null, loot: 0.9 },
];
function rawHeight(x, z) {
  const n = W.noise;
  const d = hyp(x, z), ang = Math.atan2(z, x);
  const coast = 248 + n(Math.cos(ang) * 1.4 + 7, Math.sin(ang) * 1.4 + 3) * 20 + n(Math.cos(ang) * 4 + 1, Math.sin(ang) * 4) * 7;
  const land = smooth(clamp((coast - d) / 36, 0, 1));
  let h = 4 + n.fbm(x / 120, z / 120, 3) * 6 + n.fbm(x / 36 + 9, z / 36 - 4, 2) * 1.4;
  // big mountain (north west)
  const md = hyp(x + 178, z + 172);
  h += 66 * Math.exp(-(md * md) / (2 * 58 * 58)) + Math.max(0, n.fbm(x / 28, z / 28, 2)) * 7 * Math.exp(-(md * md) / (2 * 70 * 70));
  // castle hill
  const cd = hyp(x, z + 192); h += 20 * smooth(clamp((90 - cd) / 50, 0, 1));
  // rolling hills
  h += 9 * Math.exp(-sq(hyp(x - 70, z + 110)) / (2 * 34 * 34));
  h += 7 * Math.exp(-sq(hyp(x + 60, z - 160)) / (2 * 30 * 30));
  h += 8 * Math.exp(-sq(hyp(x - 230, z - 100)) / (2 * 30 * 30));
  // lake bowl
  const ld = hyp(x - 168, z + 162); h -= 4 * Math.exp(-(ld * ld) / (2 * 50 * 50));
  return Math.max(0, h * land);
}
function buildRoads() {
  const P = (x, z) => ({ x, z });
  W.roads = [
    [P(0, 0), P(0, -60), P(-6, -120), P(0, -150)],                   // to castle
    [P(0, 0), P(-60, 6), P(-120, 10), P(-140, 12)],                  // to factory
    [P(0, 0), P(60, 10), P(120, 18), P(130, 20)],                    // to candy
    [P(0, 0), P(8, 70), P(20, 130), P(26, 168)],                     // to harbor
    [P(60, 10), P(96, -58), P(130, -110), P(140, -128)],             // candy - camp - lake
    [P(-60, 6), P(-92, -78), P(-130, -120)],                         // factory - station - mountain
    [P(8, 70), P(-84, 96), P(-130, 150)],                            // village - ruins
    [P(20, 130), P(110, 118), P(150, 60)],                           // harbor - farm - candy
  ];
}
function distToRoads(x, z) {
  let best = 1e9;
  for (const r of W.roads) for (let i = 0; i < r.length - 1; i++) {
    const a = r[i], b = r[i + 1], abx = b.x - a.x, abz = b.z - a.z;
    const t = clamp(((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz), 0, 1);
    const d = hyp(x - a.x - abx * t, z - a.z - abz * t); if (d < best) best = d;
  }
  return best;
}
function genTerrain(seed) {
  W.noise = makeNoise(seed);
  buildRoads();
  const N = W.N, s = W.step;
  const h = new Float32Array(N * N), ty = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] = rawHeight(-W.half + i * s, -W.half + j * s);
  // flatten zones
  W.zones = ZONE_DEFS.map(z => ({ ...z }));
  for (const zn of W.zones) {
    const target = zn.h != null ? zn.h : rawHeight(zn.x, zn.z);
    zn.y = target;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = -W.half + i * s, z = -W.half + j * s, d = hyp(x - zn.x, z - zn.z);
      if (d > zn.r + zn.fall) continue;
      const w = d < zn.r ? 1 : smooth(1 - (d - zn.r) / zn.fall);
      h[j * N + i] = lerp(h[j * N + i], target, w);
    }
  }
  // gentle road smoothing (cut steep bumps)
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const x = -W.half + i * s, z = -W.half + j * s; const rd = distToRoads(x, z);
    if (rd < 6) { const k = j * N + i; const avg = (h[k - 1] + h[k + 1] + h[k - N] + h[k + N] + h[k] * 2) / 6; h[k] = lerp(h[k], avg, 0.6); }
    const x2 = x, z2 = z; const type = (() => {
      const lk = W.zones.find(q => q.key === 'lake'); if (hyp(x2 - lk.x, z2 - lk.z) < 56) return GT.ICE;
      if (h[j * N + i] < 0.25) return GT.ICE;
      if (hyp(x2, z2) < 40) return GT.STONE;
      if (rd < 3.6) return GT.PATH;
      return GT.SNOW;
    })();
    ty[j * N + i] = type;
  }
  // edges
  for (let i = 0; i < N; i++) { ty[i] = ty[(N - 1) * N + i] = ty[i * N] = ty[i * N + N - 1] = GT.ICE; }
  W.heights = h; W.types = ty;
}
function buildTerrainMesh() {
  const N = W.N, s = W.step, h = W.heights;
  const pos = new Float32Array(N * N * 3), col = new Float32Array(N * N * 3);
  const n = W.noise, c = new THREE.Color();
  const cSnow = new THREE.Color(0xf7faff), cSnow2 = new THREE.Color(0xe9f1ff), cSlope = new THREE.Color(0xc9d9f4), cIce = new THREE.Color(0x9fd8f4), cIce2 = new THREE.Color(0xc8ecff);
  const cPath = new THREE.Color(0xcdd6e8), cStone = new THREE.Color(0xd8cbb8), cStone2 = new THREE.Color(0xc4b49e), cSea = new THREE.Color(0xa9dcf2);
  const nv = new THREE.Vector3();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = -W.half + i * s, z = -W.half + j * s, y = h[k];
    pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
    const t = W.types[k];
    if (t === GT.ICE) { c.copy(y < 0.3 ? cSea : cIce).lerp(cIce2, clamp(n(x / 14, z / 14) * 0.5 + 0.3, 0, 1) * 0.7); }
    else if (t === GT.STONE) { const ring = Math.floor(hyp(x, z) / 5) % 2; c.copy(ring ? cStone : cStone2); }
    else if (t === GT.PATH) { c.copy(cPath); }
    else {
      c.copy(cSnow).lerp(cSnow2, clamp(n(x / 22 + 3, z / 22) * 0.5 + 0.5, 0, 1));
      terrainNormal(x, z, nv); const sl = 1 - nv.y; c.lerp(cSlope, clamp(sl * 3.5, 0, 0.8));
    }
    col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
  }
  const idx = [];
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const a = j * N + i, b = a + 1, cc = a + N, d = cc + 1;
    idx.push(a, cc, b, b, cc, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, makeToonMat());
  m.receiveShadow = true;
  W.terrainMesh = m; W.group.add(m);
  // outer frozen sea
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600, 1, 1).rotateX(-Math.PI / 2), new THREE.MeshToonMaterial({ color: 0x9fd2ee, gradientMap: R.gradient }));
  sea.position.y = -0.35; sea.receiveShadow = false; W.group.add(sea);
}

/* ===================================================================
   static geometry chunks
   =================================================================== */
const CH_N = 4, CH_SIZE = 600 / CH_N;
function chunkAt(x, z) { const i = clamp(Math.floor((x + 300) / CH_SIZE), 0, CH_N - 1), j = clamp(Math.floor((z + 300) / CH_SIZE), 0, CH_N - 1); return W.chunks[j * CH_N + i]; }
function initChunks() { W.chunks = []; for (let j = 0; j < CH_N; j++) for (let i = 0; i < CH_N; i++) W.chunks.push({ gb: new GB(), glow: new GB(), cx: -300 + (i + 0.5) * CH_SIZE, cz: -300 + (j + 0.5) * CH_SIZE, trees: [], mesh: null, outline: null }); }

/* solid box: visual + collider. ry in quarter turns only for collision */
function sbox(x, y, z, w, h, d, col, o = {}) {
  const ch = o.chunk || chunkAt(x, z);
  if (!o.invisible) ch.gb.box(x, y + h / 2, z, w, h, d, col, o.ry || 0);
  const swap = o.ry && Math.abs(Math.round(o.ry / (Math.PI / 2))) % 2 === 1;
  const ww = swap ? d : w, dd = swap ? w : d;
  if (!o.noCol) return addBoxCol(x - ww / 2, y, z - dd / 2, x + ww / 2, y + h, z + dd / 2, o.mat || 'wood', o.extra);
  return null;
}
function vbox(x, y, z, w, h, d, col, ry = 0, rx = 0, rz = 0) { chunkAt(x, z).gb.box(x, y + h / 2, z, w, h, d, col, ry, rx, rz); }
function gbox(x, y, z, w, h, d, col, ry = 0) { chunkAt(x, z).glow.box(x, y + h / 2, z, w, h, d, col, ry); }
function gsph(x, y, z, r, col) { chunkAt(x, z).glow.sph(x, y, z, r, col, 1, 0); }
function vcyl(x, y, z, r, h, col, seg = 8, collide = false, mat = 'wood') { chunkAt(x, z).gb.cyl(x, y + h / 2, z, r, h, col, seg); if (collide) addCylCol(x, z, r, y, y + h, mat); }
function vcone(x, y, z, r, h, col, seg = 8) { chunkAt(x, z).gb.cone(x, y + h / 2, z, r, h, col, seg); }
function vsph(x, y, z, r, col, sy = 1, det = 1) { chunkAt(x, z).gb.sph(x, y, z, r, col, sy, det); }

/* stairs: from (x,z) going in dir ('+x','-x','+z','-z'), width, from y0 rising 'rise' meters */
function stairs(x, z, dir, width, y0, rise, col = 0x9b6b48, mat = 'wood') {
  const n = Math.max(2, Math.ceil(rise / 0.45)), sr = rise / n, run = 0.62;
  for (let i = 0; i < n; i++) {
    const top = y0 + sr * (i + 1), off = run * (i + 0.5);
    let cx = x, cz = z, w = width, d = run;
    if (dir === '+x') { cx = x + off; w = run; d = width; } else if (dir === '-x') { cx = x - off; w = run; d = width; }
    else if (dir === '+z') cz = z + off; else cz = z - off;
    sbox(cx, y0 - 0.3, cz, w, top - y0 + 0.3, d, i % 2 ? col : shade(col, 0.92), { mat });
  }
  return run * n;
}
function shade(hex, k) { const c = new THREE.Color(hex); c.multiplyScalar(k); return c.getHex(); }

/* wall along x (z fixed) or z (x fixed) with door gaps [{c: center offset from start, w, h}] */
function wallLine(x0, z0, x1, z1, y, h, t, col, gaps = [], mat = 'wood', windows = []) {
  const alongX = Math.abs(z1 - z0) < 0.01;
  const L = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const sgn = alongX ? Math.sign(x1 - x0) || 1 : Math.sign(z1 - z0) || 1;
  const segs = []; let cur = 0;
  const gs = gaps.slice().sort((a, b) => a.c - b.c);
  for (const g of gs) { const a = g.c - g.w / 2, b = g.c + g.w / 2; if (a > cur) segs.push([cur, a, 0, h]); segs.push([a, b, g.h, h]); cur = b; }
  if (cur < L) segs.push([cur, L, 0, h]);
  for (const [a, b, ya, yb] of segs) {
    if (b - a < 0.01 || yb - ya < 0.01) continue;
    const m = (a + b) / 2, len = b - a;
    const cx = alongX ? x0 + sgn * m : x0, cz = alongX ? z0 : z0 + sgn * m;
    sbox(cx, y + ya, cz, alongX ? len : t, yb - ya, alongX ? t : len, col, { mat });
  }
  // windows (visual glass + frame) on both faces
  for (const wdw of windows) {
    const cx = alongX ? x0 + sgn * wdw.c : x0, cz = alongX ? z0 : z0 + sgn * wdw.c;
    const ww = wdw.w || 1.4, wh = wdw.h || 1.2, wy = y + (wdw.y || 1.3);
    const ch = chunkAt(cx, cz);
    ch.gb.box(cx, wy + wh / 2, cz, alongX ? ww + 0.3 : t + 0.12, wh + 0.3, alongX ? t + 0.12 : ww + 0.3, 0xfff6e6);
    ch.glow.box(cx, wy + wh / 2, cz, alongX ? ww : t + 0.16, wh, alongX ? t + 0.16 : ww, W.night ? 0xffd27a : 0x4f78b8);
  }
}

/* a house with door, windows, gable roof (snow capped), optional loft */
function house(x, z, w, d, h, o = {}) {
  const y = o.y != null ? o.y : H(x, z);
  const t = 0.35, wall = o.wall || 0xf1e2c8, trim = o.trim || 0x7a4e32, roofC = o.roof || 0xd8424e, floorC = o.floor || 0x9b6b48;
  const door = o.door || 's';
  // foundation + floor
  sbox(x, y - 1.6, z, w + 0.3, 1.8, d + 0.3, 0xb9a996, { mat: 'stone' });
  sbox(x, y + 0.2, z, w - 0.1, 0.02, d - 0.1, floorC, { noCol: true });
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
  const dg = [{ c: (door === 's' || door === 'n') ? w / 2 : d / 2, w: 1.9, h: 2.6 }];
  const winsX = [{ c: w * 0.22 }, { c: w * 0.78 }], winsZ = [{ c: d * 0.28 }, { c: d * 0.72 }];
  const ws = (side) => o.noWin ? [] : (side === 'x' ? winsX : winsZ);
  wallLine(x0, z1, x1, z1, y + 0.2, h, t, wall, door === 's' ? dg : [], 'wood', door === 's' ? [] : ws('x'));
  wallLine(x0, z0, x1, z0, y + 0.2, h, t, wall, door === 'n' ? dg : [], 'wood', door === 'n' ? [] : ws('x'));
  wallLine(x0, z0, x0, z1, y + 0.2, h, t, wall, door === 'w' ? dg : [], 'wood', door === 'w' ? [] : ws('z'));
  wallLine(x1, z0, x1, z1, y + 0.2, h, t, wall, door === 'e' ? dg : [], 'wood', door === 'e' ? [] : ws('z'));
  // corner trims
  for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) vbox(cx, y + 0.2, cz, 0.5, h, 0.5, trim);
  vbox(x, y + 0.2 + h - 0.25, z, w + 0.2, 0.3, d + 0.2, trim);
  // door frame
  {
    const dc = door === 's' ? [x, z1] : door === 'n' ? [x, z0] : door === 'w' ? [x0, z] : [x1, z];
    const ax = door === 's' || door === 'n';
    vbox(dc[0], y + 0.2 + 2.6, dc[1], ax ? 2.4 : 0.55, 0.3, ax ? 0.55 : 2.4, trim);
    if (o.wreath !== false) { const off = door === 's' ? 0.35 : door === 'n' ? -0.35 : 0, offx = door === 'e' ? 0.35 : door === 'w' ? -0.35 : 0; chunkAt(x, z).gb.addGeo(UG.torus, mtx(dc[0] + offx, y + 3.35, dc[1] + off, 0.9, 0.9, 0.9, ax ? 0 : Math.PI / 2), 0x2f9e5a, 'sphere'); gsph(dc[0] + offx, y + 3.0, dc[1] + off, 0.12, 0xff3d55); }
  }
  // roof
  const along = o.ridge || (w >= d ? 'x' : 'z');
  const rw = (along === 'x' ? w : d) + 1.0, rd = (along === 'x' ? d : w) + 1.2, rh = Math.min(w, d) * 0.42 + 0.6;
  const ry = along === 'x' ? 0 : Math.PI / 2;
  const top = y + 0.2 + h;
  const ch = chunkAt(x, z);
  ch.gb.roof(x, top, z, rw, rh, rd, roofC, ry);
  ch.gb.roof(x, top + 0.16, z, rw + 0.08, rh + 0.02, rd * 0.86, 0xffffff, ry);
  // roof colliders (stepped)
  const hw = (along === 'x' ? d : w) / 2 + 0.6;
  for (let k = 0; k < 4; k++) {
    const half = hw * (1 - (k + 1) / 4) + 0.05, yy = top + rh * (k + 1) / 4;
    if (along === 'x') addBoxCol(x - rw / 2, top, z - half, x + rw / 2, yy, z + half, 'wood');
    else addBoxCol(x - half, top, z - rw / 2, x + half, yy, z + rw / 2, 'wood');
  }
  // ceiling slab (acts as head bump + roof base)
  addBoxCol(x0, top - 0.05, z0, x1, top + 0.01, z1, 'wood', { noStand: true });
  // chimney
  if (o.chimney !== false) {
    const cx = x + (along === 'x' ? w * 0.25 : d * 0.18), cz = z + (along === 'x' ? -d * 0.18 : -w * 0.25);
    sbox(cx, top, cz, 0.9, rh + 1.0, 0.9, 0xa65a48, { mat: 'stone' }); vbox(cx, top + rh + 1.0, cz, 1.05, 0.25, 1.05, 0xffffff);
    W.smokeSpots.push({ x: cx, y: top + rh + 1.3, z: cz });
    // fireplace inside (against the wall opposite the door): the cottage keeps you warm
    if (o.fireplace !== false && w >= 5 && d >= 4.5) {
      const bx = door === 'e' ? x0 + 0.55 : door === 'w' ? x1 - 0.55 : x, bz = door === 's' ? z0 + 0.55 : door === 'n' ? z1 - 0.55 : z;
      const nx = door === 'e' ? 1 : door === 'w' ? -1 : 0, nz = door === 's' ? 1 : door === 'n' ? -1 : 0;
      const alongX = nz !== 0;
      sbox(bx, y + 0.2, bz, alongX ? 1.8 : 0.8, 1.5, alongX ? 0.8 : 1.8, 0x9a8f86, { mat: 'stone' });
      vbox(bx + nx * 0.1, y + 1.7, bz + nz * 0.1, alongX ? 2.1 : 1.0, 0.22, alongX ? 1.0 : 2.1, 0x7a4e32);
      gbox(bx + nx * 0.41, y + 0.35, bz + nz * 0.41, alongX ? 1.0 : 0.06, 0.7, alongX ? 0.06 : 1.0, 0xff9a3c);
      W.warmSpots.push({ x, y: y + 0.2, z, r: Math.max(2.5, Math.min(w, d) * 0.6), power: 1, kind: 'fireplace' });
      W.flames.push({ x: bx + nx * 0.6, y: y + 0.45, z: bz + nz * 0.6, s: 0.45 });
    }
  }
  // eave string lights
  if (o.lights !== false) {
    const cols = [0xff4f6a, 0xffd23f, 0x5fd3ff, 0x6fe38a];
    const sideZ = along === 'x';
    for (let i = 0; i <= 8; i++) {
      const u = -0.5 + i / 8;
      if (sideZ) { gsph(x + u * (w + 0.6), top - 0.1 - Math.sin(i / 8 * Math.PI * 4) * 0.08, z1 + 0.7, 0.09, cols[i % 4]); gsph(x + u * (w + 0.6), top - 0.1, z0 - 0.7, 0.09, cols[(i + 2) % 4]); }
      else { gsph(x1 + 0.7, top - 0.1, z + u * (d + 0.6), 0.09, cols[i % 4]); gsph(x0 - 0.7, top - 0.1, z + u * (d + 0.6), 0.09, cols[(i + 1) % 4]); }
    }
  }
  // loft (second level) + stairs
  if (o.loft) {
    const ly = y + 0.2 + h * 0.5;
    const lw = w - 0.8, ld = d * 0.45;
    sbox(x, ly - 0.25, z0 + 0.35 + ld / 2, lw, 0.25, ld, floorC);
    stairs(x1 - 1.0, z1 - 0.6, '-z', 1.3, y + 0.2, ly - y - 0.2);
    W.lootSpots.push({ x: x - lw * 0.25, y: ly, z: z0 + 0.35 + ld / 2, w: 1 });
  }
  // interior loot
  W.lootSpots.push({ x: x - w * 0.22, y: y + 0.2, z: z + d * 0.15, w: 1 });
  if (w * d > 50) W.lootSpots.push({ x: x + w * 0.2, y: y + 0.2, z: z - d * 0.2, w: 1 });
  if (W.rng.n() < (o.chest != null ? o.chest : 0.75)) W.chestSpots.push({ x: x + (door === 'e' ? -w * 0.32 : w * 0.32), y: y + 0.2, z: z - d * 0.28, ry: 0 });
  return { x, z, y, top: top + rh };
}

/* snow covered pine (geometry built once) */
function pineGeo() {
  const g = new GB();
  g.cyl(0, 1.3, 0, 0.32, 2.6, 0x6b4428, 6);
  const layers = [[2.35, 2.2, 2.8], [3.7, 1.7, 2.4], [4.9, 1.15, 2.0]];
  for (const [yb, r, h] of layers) {
    g.cone(0, yb + h / 2, 0, r * 1.1, h, 0x2e8a57, 8);
    g.cone(0, yb + h / 2 + 0.35, 0, r * 0.82, h * 0.62, 0xffffff, 8);
  }
  return g.build();
}
function snowmanAt(x, z, ry = 0, scale = 1) {
  const y = H(x, z), s = scale; const ch = chunkAt(x, z).gb;
  ch.sph(x, y + 0.8 * s, z, 0.85 * s, 0xffffff, 0.92); ch.sph(x, y + 2.0 * s, z, 0.6 * s, 0xffffff); ch.sph(x, y + 2.95 * s, z, 0.42 * s, 0xffffff);
  const fx = Math.sin(ry), fz = Math.cos(ry);
  ch.cone(x + fx * 0.48 * s, y + 2.95 * s, z + fz * 0.48 * s, 0.07 * s, 0.4 * s, 0xff8a2c, 6, 0, Math.PI / 2 * (fz >= 0 ? 1 : -1));
  ch.cyl(x, y + 3.45 * s, z, 0.34 * s, 0.5 * s, 0x26232b, 8); ch.cyl(x, y + 3.22 * s, z, 0.5 * s, 0.06 * s, 0x26232b, 8);
  ch.cyl(x, y + 2.55 * s, z, 0.5 * s, 0.18 * s, 0xe8424e, 8);
  addCylCol(x, z, 0.8 * s, y, y + 3.4 * s, 'snow');
}
function lampPost(x, z, col = 0x2b3a55) {
  const y = H(x, z);
  vcyl(x, y, z, 0.14, 4.2, col, 6, true, 'metal');
  vbox(x, y + 4.2, z, 0.9, 0.12, 0.25, col);
  gsph(x + 0.35, y + 3.95, z, 0.22, 0xfff0b0);
  W.lights.push({ x: x + 0.35, y: y + 3.9, z });
}
function candyCane(x, z, hgt = 3.2) {
  const y = H(x, z); const ch = chunkAt(x, z).gb;
  const segs = 8;
  for (let i = 0; i < segs; i++) ch.cyl(x, y + hgt * (i + 0.5) / segs, z, 0.16, hgt / segs, i % 2 ? 0xff3d55 : 0xffffff, 8);
  // hook
  for (let i = 0; i < 6; i++) { const a = i / 5 * Math.PI; ch.sph(x + (1 - Math.cos(a)) * 0.45, y + hgt + Math.sin(a) * 0.45, z, 0.17, i % 2 ? 0xff3d55 : 0xffffff, 1, 0); }
  addCylCol(x, z, 0.2, y, y + hgt, 'wood');
}
function crate(x, z, s = 1.4, y = null, col = 0xc08a54) {
  y = y == null ? H(x, z) : y;
  sbox(x, y, z, s, s, s, col);
  const ch = chunkAt(x, z).gb;
  ch.box(x, y + s / 2, z, s + 0.04, s * 0.18, s + 0.04, shade(col, 0.75));
  ch.box(x, y + s + 0.05, z, s * 0.9, 0.1, s * 0.9, 0xffffff);
}
function presentBox(x, z, s, col, ribbon, y = null, collide = true) {
  y = y == null ? H(x, z) : y;
  const ch = chunkAt(x, z).gb;
  ch.box(x, y + s / 2, z, s, s, s, col);
  ch.box(x, y + s / 2, z, s + 0.04, s + 0.04, s * 0.18, ribbon); ch.box(x, y + s / 2, z, s * 0.18, s + 0.04, s + 0.04, ribbon);
  ch.addGeo(UG.torus, mtx(x - s * 0.15, y + s + 0.12, z, s * 0.35, s * 0.35, s * 0.35, Math.PI / 2), ribbon, 'sphere');
  ch.addGeo(UG.torus, mtx(x + s * 0.15, y + s + 0.12, z, s * 0.35, s * 0.35, s * 0.35, Math.PI / 2), ribbon, 'sphere');
  if (collide) addBoxCol(x - s / 2, y, z - s / 2, x + s / 2, y + s, z + s / 2, 'wood');
}

function bonfire(x, z, big = false) {
  const y = H(x, z), sc = big ? 1.4 : 1;
  chunkAt(x, z).gb.addGeo(bonfireGeo(), mtx(x, y, z, sc, sc, sc), [0x8f98ad], 'normal');
  addCylCol(x, z, 0.9 * sc, y, y + 0.6, 'stone');
  // logs to sit on
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; const lx = x + Math.cos(a) * 3.2 * sc, lz = z + Math.sin(a) * 3.2 * sc; chunkAt(lx, lz).gb.cyl(lx, H(lx, lz) + 0.3, lz, 0.3, 2.2, 0x7a4e32, 8, -a, 0, Math.PI / 2); }
  W.warmSpots.push({ x, y, z, r: 5.5 * sc, power: 1.2, kind: 'bonfire' });
  W.flames.push({ x, y: y + 0.3, z, s: sc });
  W.lights.push({ x, y: y + 1.2, z, fire: true });
}
/* ===================================================================
   zones
   =================================================================== */
function Z(key) { return W.zones.find(z => z.key === key); }

function buildPlaza() {
  const z0 = Z('plaza'), y = z0.y, cx = 0, cz = 0;
  // giant tree
  const trunkH = 9;
  vcyl(cx, y, cz, 2.2, trunkH, 0x6b4428, 10);
  const layers = 7; let yy = y + 6;
  for (let i = 0; i < layers; i++) {
    const r = 17 - i * 2.2, h = 12 - i * 0.6;
    chunkAt(cx, cz).gb.cone(cx, yy + h / 2, cz, r, h, i % 2 ? 0x2a8a52 : 0x2f9a5c, 12);
    chunkAt(cx, cz).gb.cone(cx, yy + h / 2 + 1.4, cz, r * 0.76, h * 0.55, 0xffffff, 12);
    addCylCol(cx, cz, r * 0.7, yy, yy + h * 0.55, 'wood', { tree: true });
    // ornaments around layer rim
    const n = Math.round(10 + r * 1.4);
    for (let k = 0; k < n; k++) {
      const a = k / n * TAU + i * 0.4, rr = r * 0.93;
      const oc = [0xff3d55, 0xffd23f, 0x3fb0ff, 0xff8ad8, 0x6fe38a][(k + i) % 5];
      gsph(cx + Math.cos(a) * rr, yy + 0.4, cz + Math.sin(a) * rr, 0.42, oc);
    }
    // garland lights spiral
    for (let k = 0; k < 24; k++) { const a = k / 24 * TAU + i; const t = k / 24; const rr = r * (0.9 - t * 0.35); gsph(cx + Math.cos(a) * rr, yy + h * t * 0.6 + 0.6, cz + Math.sin(a) * rr, 0.16, k % 2 ? 0xfff2a8 : 0xffb8d8); }
    yy += h * 0.62;
  }
  addCylCol(cx, cz, 2.3, y, y + trunkH + 4, 'wood');
  // star
  chunkAt(cx, cz).glow.addGeo(UG.star, mtx(cx, yy + 4.5, cz, 3.2, 3.2, 3.2), 0xffe14d, 'none');
  W.lights.push({ x: cx, y: yy + 4.5, z: cz, big: true });
  W.treeTop = yy + 4.5;
  // fence ring + presents under tree
  for (let k = 0; k < 28; k++) { const a = k / 28 * TAU; vcyl(cx + Math.cos(a) * 20, y, cz + Math.sin(a) * 20, 0.16, 1.1, 0xff3d55, 6); }
  const pc = [[0xff4f6a, 0xffd23f], [0x3fb0ff, 0xffffff], [0x6fe38a, 0xff3d55], [0xffd23f, 0x2f6fd6], [0xc38bff, 0xffffff]];
  for (let k = 0; k < 14; k++) { const a = k / 14 * TAU + 0.2, r = 13 + (k % 3) * 2; const p = pc[k % 5]; presentBox(cx + Math.cos(a) * r, cz + Math.sin(a) * r, 1.2 + (k % 3) * 0.5, p[0], p[1], y); }
  // market stalls
  const stallC = [[0xff4f6a, 0xffffff], [0x2f9e6a, 0xffffff], [0x3f7fd6, 0xffffff], [0xffb52e, 0x7a3d14]];
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * TAU + Math.PI / 8, r = 31; const sx = cx + Math.cos(a) * r, sz = cz + Math.sin(a) * r;
    const sc = stallC[k % 4];
    const ax = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a));
    const w = ax ? 3 : 5, d = ax ? 5 : 3;
    sbox(sx, y, sz, w, 1.2, d, 0x9b6b48);
    for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) vcyl(sx + px * (w / 2 - 0.15), y, sz + pz * (d / 2 - 0.15), 0.1, 2.8, 0x6b4428, 6);
    for (let s = 0; s < 6; s++) vbox(sx + (ax ? 0 : (s - 2.5) * d / 6 * 1.66), y + 2.8, sz + (ax ? (s - 2.5) * d / 6 : 0), ax ? w + 0.5 : w / 6 * 1.66 + 0.02, 0.25, ax ? d / 6 + 0.02 : d + 0.5, s % 2 ? sc[0] : sc[1]);
    addBoxCol(sx - w / 2 - 0.25, y + 2.8, sz - d / 2 - 0.25, sx + w / 2 + 0.25, y + 3.05, sz + d / 2 + 0.25, 'wood');
    W.lootSpots.push({ x: sx + Math.cos(a) * 2.5, y, z: sz + Math.sin(a) * 2.5, w: 1 });
  }
  // watch towers
  for (const a of [Math.PI * 0.25, Math.PI * 1.25, Math.PI * 0.75 + 0.1]) {
    const tx = cx + Math.cos(a) * 38, tz = cz + Math.sin(a) * 38, th = 9;
    for (const [px, pz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) vcyl(tx + px, y, tz + pz, 0.22, th, 0x7a4e32, 6, true);
    sbox(tx, y + th, tz, 4.2, 0.3, 4.2, 0x9b6b48);
    for (const [px, pz, w, d] of [[0, -2, 4.2, 0.2], [0, 2, 4.2, 0.2], [-2, 0, 0.2, 4.2], [2, 0.9, 0.2, 2.4]]) sbox(tx + px, y + th + 0.3, tz + pz, w, 1.1, d, 0x9b6b48);
    chunkAt(tx, tz).gb.roof(tx, y + th + 2.8, tz, 5, 1.8, 5, 0xd8424e); chunkAt(tx, tz).gb.roof(tx, y + th + 2.96, tz, 5.05, 1.8, 4.3, 0xffffff);
    for (const [px, pz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) vcyl(tx + px, y + th + 0.3, tz + pz, 0.1, 2.5, 0x7a4e32, 6);
    // stairs going down along +x side
    const run = stairs(tx + 2.2, tz - 1.4, '+x', 1.4, y, th + 0.3 - 0.0);
    void run;
    W.lootSpots.push({ x: tx, y: y + th + 0.3, z: tz, w: 1.6 });
  }
  // lamps & benches
  for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; lampPost(cx + Math.cos(a) * 25, cz + Math.sin(a) * 25); }
  for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + 0.3; const bx = cx + Math.cos(a) * 23, bz = cz + Math.sin(a) * 23; sbox(bx, y, bz, 2.4, 0.5, 0.8, 0x7a4e32, { ry: -a + Math.PI / 2 }); }
  for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + 0.7; snowmanAt(cx + Math.cos(a) * 44, cz + Math.sin(a) * 44, -a - Math.PI / 2, 1.1); }
  W.chestSpots.push({ x: 8, y, z: -8 }, { x: -9, y, z: 7 }, { x: 22, y, z: 14 }, { x: -20, y, z: -16 });
  W.capPoints.push({ x: 0, z: 26, name: 'B' });
}

function buildCastle() {
  const zn = Z('castle'), y = zn.y, cx = zn.x, cz = zn.z;
  const ice = 0xa9dcff, iceD = 0x86c4ee, iceL = 0xd9f2ff;
  const S = 34, T = 3, Hh = 8;
  // outer walls with south gate
  wallLine(cx - S, cz - S, cx + S, cz - S, y, Hh, T, ice, [], 'ice');
  wallLine(cx - S, cz + S, cx + S, cz + S, y, Hh, T, ice, [{ c: S, w: 9, h: 6 }], 'ice');
  wallLine(cx - S, cz - S, cx - S, cz + S, y, Hh, T, ice, [{ c: S, w: 6, h: 4.5 }], 'ice');
  wallLine(cx + S, cz - S, cx + S, cz + S, y, Hh, T, ice, [{ c: S * 0.5, w: 6, h: 4.5 }], 'ice');
  // crenellations
  for (let i = 0; i < 17; i++) {
    const u = -S + 2 + i * (2 * S - 4) / 16;
    for (const [px, pz, w, d] of [[cx + u, cz - S - 0.9, 1.6, 1.2], [cx + u, cz + S + 0.9, 1.6, 1.2], [cx - S - 0.9, cz + u, 1.2, 1.6], [cx + S + 0.9, cz + u, 1.2, 1.6]])
      if (i % 2 === 0) sbox(px, y + Hh, pz, w, 1.3, d, iceL, { mat: 'ice' });
  }
  // wall walk stairs (inside, north-west and south-east)
  stairs(cx - S + 3.5, cz + S - 4, '-z', 2.6, y, Hh);
  stairs(cx + S - 3.5, cz - S + 4, '+z', 2.6, y, Hh);
  stairs(cx - S + 3.5, cz - S + 12, '-z', 2.6, y, Hh);
  // corner towers
  for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const tx = cx + px * S, tz = cz + pz * S;
    sbox(tx, y, tz, 9, 13, 9, iceD, { mat: 'ice' });
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; sbox(tx + Math.cos(a) * 4, y + 13, tz + Math.sin(a) * 4, k % 2 ? 1.2 : 4, 1.4, k % 2 ? 4 : 1.2, iceL, { mat: 'ice' }); }
    chunkAt(tx, tz).gb.cone(tx, y + 13 + 4.4 + 1.4, tz, 4.5, 8.8, 0x5d7dd6, 8);
    chunkAt(tx, tz).gb.cone(tx, y + 13 + 6.4 + 1.4, tz, 2.6, 4.8, 0xffffff, 8);
    addBoxCol(tx - 4.5, y + 14.4, tz - 4.5, tx + 4.5, y + 15.5, tz + 4.5, 'ice', { ghost: true });
    // stairs from wall walk up onto tower (towards center)
    const sx = tx - px * 6.0, sz = tz - pz * 0.5;
    stairs(sx, tz - pz * 6.2, px > 0 ? '+x' : '-x', 2.4, y + Hh, 13 - Hh);
    void sx; void sz;
    W.lootSpots.push({ x: tx, y: y + 13, z: tz, w: 1.5 });
    gsph(tx, y + 13 + 9.6 + 1.4, tz, 0.5, 0x8fe0ff);
  }
  // keep
  const kx = cx, kz = cz - 6, kw = 22, kd = 18, kh = 11;
  wallLine(kx - kw / 2, kz + kd / 2, kx + kw / 2, kz + kd / 2, y, kh, 1.2, iceD, [{ c: kw / 2, w: 3.6, h: 4.2 }], 'ice', [{ c: 4, y: 6.5 }, { c: kw - 4, y: 6.5 }]);
  wallLine(kx - kw / 2, kz - kd / 2, kx + kw / 2, kz - kd / 2, y, kh, 1.2, iceD, [], 'ice', [{ c: 5, y: 6.5 }, { c: kw - 5, y: 6.5 }]);
  wallLine(kx - kw / 2, kz - kd / 2, kx - kw / 2, kz + kd / 2, y, kh, 1.2, iceD, [{ c: kd / 2, w: 2.4, h: 3.2 }], 'ice');
  wallLine(kx + kw / 2, kz - kd / 2, kx + kw / 2, kz + kd / 2, y, kh, 1.2, iceD, [], 'ice', [{ c: kd / 2, y: 6.5 }]);
  // second floor (north half) + stairs
  sbox(kx, y + 5.2, kz - kd / 4 - 0.3, kw - 1.4, 0.35, kd / 2 - 0.6, 0x7cb8e0, { mat: 'ice' });
  stairs(kx + kw / 2 - 1.8, kz + kd / 2 - 1.2, '-z', 2.2, y, 5.55);
  // roof with hatch
  const rY = y + kh;
  sbox(kx - 2, rY, kz, kw - 4 + 0.2, 0.4, kd + 0.2, iceL, { mat: 'ice' });
  sbox(kx + kw / 2 - 1.2 + 0.1, rY, kz + 2.5, 2.6, 0.4, kd - 5, iceL, { mat: 'ice' });
  stairs(kx + kw / 2 - 2.4, kz - 2.6 + kd / 4 - 1.2, '-z', 2.0, y + 5.55, kh - 5.55 + 0.4);
  for (let i = 0; i < 10; i++) { const u = -kw / 2 + 1 + i * (kw - 2) / 9; if (i % 2 === 0) { sbox(kx + u, rY + 0.4, kz - kd / 2 + 0.5, 1.4, 1.2, 1, iceL, { mat: 'ice' }); sbox(kx + u, rY + 0.4, kz + kd / 2 - 0.5, 1.4, 1.2, 1, iceL, { mat: 'ice' }); } }
  chunkAt(kx, kz).gb.cone(kx - 6, rY + 0.4 + 5, kz - 4, 3, 10, 0x5d7dd6, 8);
  sbox(kx - 6, rY, kz - 4, 4, 0.5, 4, iceD, { mat: 'ice', noCol: false });
  // throne + banners
  vbox(kx, y, kz - kd / 2 + 2, 3, 3.5, 1.5, 0x5d7dd6); vbox(kx, y, kz - kd / 2 + 3, 3, 1.4, 1.5, 0x7cb8e0);
  addBoxCol(kx - 1.5, y, kz - kd / 2 + 1.25, kx + 1.5, y + 1.4, kz - kd / 2 + 3.75, 'ice');
  for (const sx of [-1, 1]) vbox(kx + sx * 6, y + 6, kz + kd / 2 + 0.7, 2, 4, 0.1, 0x3f5fc8);
  // courtyard: ice crystals, statues as cover
  const rng = new RNG(77);
  for (let i = 0; i < 12; i++) {
    const px = cx + rng.r(-S + 6, S - 6), pz = cz + rng.r(6, S - 6);
    if (Math.abs(px - cx) < 5) continue;
    const s = rng.r(1.2, 2.2);
    chunkAt(px, pz).gb.cone(px, y + s * 1.2, pz, s * 0.6, s * 2.4, 0x9fe4ff, 6, rng.r(0, 3), rng.r(-0.2, 0.2));
    chunkAt(px, pz).gb.cone(px + s * 0.5, y + s * 0.8, pz, s * 0.4, s * 1.6, 0xc8f0ff, 6, 0, 0, -0.4);
    addCylCol(px, pz, s * 0.55, y, y + s * 2.2, 'ice');
  }
  for (const sx of [-1, 1]) { const px = cx + sx * 8, pz = cz + S + 4; sbox(px, y, pz, 2, 1.2, 2, iceL, { mat: 'ice' }); vsph(px, y + 2.2, pz, 0.9, 0xd9f2ff); vsph(px, y + 3.4, pz, 0.6, 0xd9f2ff); addCylCol(px, pz, 0.9, y + 1.2, y + 4, 'ice'); }
  // loot
  W.lootSpots.push({ x: kx - 5, y, z: kz + 2, w: 1.5 }, { x: kx + 4, y, z: kz + 4, w: 1.5 }, { x: kx - 6, y: y + 5.55, z: kz - 5, w: 2 }, { x: kx + 3, y: y + 5.55, z: kz - 6, w: 2 }, { x: kx, y: rY + 0.4, z: kz, w: 2 });
  for (let i = 0; i < 6; i++) W.lootSpots.push({ x: cx + rng.r(-S + 6, S - 6), y, z: cz + rng.r(8, S - 5), w: 1 });
  for (let i = 0; i < 4; i++) W.lootSpots.push({ x: cx + (i - 1.5) * 14, y: y + Hh, z: cz - S, w: 1.2 });
  W.chestSpots.push({ x: kx - 7, y, z: kz - 5 }, { x: kx + 6, y: y + 5.55, z: kz - 7 }, { x: cx - S + 6, y, z: cz + S - 6 }, { x: cx + S - 6, y, z: cz + 6 }, { x: kx, y: y + 5.55, z: kz - 7 });
  // approach road decor
  for (let i = 0; i < 6; i++) lampPost(cx + (i % 2 ? 6 : -6), cz + S + 10 + Math.floor(i / 2) * 14, 0x3f5fc8);
}

function buildFactory() {
  const zn = Z('factory'), y = zn.y, cx = zn.x, cz = zn.z;
  const brick = 0xc9574a, brickD = 0x9e3f36, roofC = 0x3d4a5c, yellow = 0xf2b632;
  const hw = 26, hd = 17, hh = 10;
  // main hall
  wallLine(cx - hw, cz - hd, cx + hw, cz - hd, y, hh, 0.7, brick, [{ c: 16, w: 5, h: 5 }], 'stone', [{ c: 8, y: 6 }, { c: 26, y: 6 }, { c: 36, y: 6 }, { c: 44, y: 6 }]);
  wallLine(cx - hw, cz + hd, cx + hw, cz + hd, y, hh, 0.7, brick, [{ c: hw, w: 10, h: 6.5 }, { c: 8, w: 3, h: 3 }], 'stone', [{ c: 16, y: 6 }, { c: 36, y: 6 }, { c: 44, y: 6 }]);
  wallLine(cx - hw, cz - hd, cx - hw, cz + hd, y, hh, 0.7, brick, [{ c: hd, w: 8, h: 6 }], 'stone');
  wallLine(cx + hw, cz - hd, cx + hw, cz + hd, y, hh, 0.7, brick, [{ c: hd, w: 8, h: 6 }], 'stone');
  for (let i = 0; i <= 8; i++) { vbox(cx - hw + i * (2 * hw / 8), y, cz - hd - 0.5, 0.8, hh + 0.4, 0.5, brickD); vbox(cx - hw + i * (2 * hw / 8), y, cz + hd + 0.5, 0.8, hh + 0.4, 0.5, brickD); }
  // floor
  chunkAt(cx, cz).gb.box(cx, y + 0.05, cz, hw * 2 - 0.5, 0.1, hd * 2 - 0.5, 0x8d97a8);
  // partial roof (north half) + saw-tooth skylight frames
  sbox(cx, y + hh, cz - hd / 2, hw * 2 + 0.8, 0.6, hd + 0.4, roofC, { mat: 'metal' });
  vbox(cx, y + hh + 0.6, cz - hd / 2, hw * 2 + 0.6, 0.25, hd + 0.2, 0xffffff);
  for (let i = 0; i < 6; i++) vbox(cx - hw + 4 + i * 8.8, y + hh - 0.6, cz + hd / 2, 0.5, 0.6, hd, 0x5b6b80);
  for (let i = 0; i < 3; i++) vbox(cx, y + hh - 0.6, cz + 2 + i * 5, hw * 2, 0.5, 0.5, 0x5b6b80);
  // catwalk along north wall
  const cwY = y + 5;
  sbox(cx, cwY - 0.3, cz - hd + 2.4, hw * 2 - 2, 0.3, 4, 0x5b6b80, { mat: 'metal' });
  for (let i = 0; i < 12; i++) vbox(cx - hw + 2 + i * 4.4, cwY, cz - hd + 4.3, 0.12, 1.1, 0.12, yellow);
  vbox(cx, cwY + 1.0, cz - hd + 4.3, hw * 2 - 2, 0.12, 0.12, yellow);
  for (let i = 0; i < 6; i++) vcyl(cx - hw + 4 + i * 9, y, cz - hd + 4.2, 0.15, 5, 0x5b6b80, 6);
  stairs(cx + hw - 3, cz - hd + 9.5, '-z', 2.4, y, 5 - 0.3 + 0.3);
  stairs(cx - hw + 3, cz - hd + 9.5, '-z', 2.4, y, 5);
  // conveyors
  for (let k = 0; k < 3; k++) {
    const pz = cz - 2 + k * 7;
    sbox(cx - 2, y, pz, 30, 1.1, 2, 0x3b4352, { mat: 'metal' });
    vbox(cx - 2, y + 1.1, pz, 30, 0.08, 1.7, 0x222831);
    for (let i = 0; i < 6; i++) { const p = [[0xff4f6a, 0xffd23f], [0x3fb0ff, 0xffffff], [0x6fe38a, 0xff3d55]][(i + k) % 3]; presentBox(cx - 14 + i * 5 + k, pz, 0.9, p[0], p[1], y + 1.18, false); }
    vbox(cx - 2, y + 1.0, pz - 1.05, 30, 0.2, 0.1, yellow); vbox(cx - 2, y + 1.0, pz + 1.05, 30, 0.2, 0.1, yellow);
  }
  // machines / crate stacks
  const rng = new RNG(31);
  for (let i = 0; i < 9; i++) {
    const px = cx + rng.r(-hw + 3, hw - 3), pz = cz + rng.r(hd - 8, hd - 2);
    crate(px, pz, 1.6, y); if (rng.n() < 0.5) crate(px + rng.r(-0.2, 0.2), pz, 1.3, y + 1.6, 0xb07a44);
  }
  sbox(cx + hw - 6, y, cz - 6, 5, 4, 4, 0x2f6fd6, { mat: 'metal' }); vbox(cx + hw - 6, y + 4, cz - 6, 2, 1.5, 2, 0x5b6b80); gsph(cx + hw - 6, y + 2.5, cz - 3.9, 0.35, 0x6fe38a);
  sbox(cx - hw + 6, y, cz - 6, 5, 4, 4, 0xf2b632, { mat: 'metal' }); gsph(cx - hw + 6, y + 2.5, cz - 3.9, 0.35, 0xff4f6a);
  // chimneys
  for (const [px, pz] of [[cx - 18, cz - hd - 5], [cx - 9, cz - hd - 5]]) { vcyl(px, y, pz, 1.6, 24, brickD, 10, true, 'stone'); vcyl(px, y + 22, pz, 1.9, 1.2, 0x5b6b80, 10); for (let k = 0; k < 4; k++) vcyl(px, y + 4 + k * 5, pz, 1.65, 0.6, 0xffffff, 10); W.smokeSpots.push({ x: px, y: y + 24.5, z: pz, big: true }); }
  // warehouses
  for (const [px, pz, w, d] of [[cx - 22, cz - hd - 22, 18, 12], [cx + 20, cz + hd + 18, 16, 12]]) {
    house(px, pz, w, d, 5.5, { y, wall: 0xd7dde6, roof: 0x2f6fd6, door: pz < cz ? 's' : 'n', loft: true, chimney: false, wreath: false });
  }
  // giant toy blocks (cover) in the yard
  const tb = [0xff4f6a, 0x3fb0ff, 0xffd23f, 0x6fe38a, 0xc38bff];
  for (let i = 0; i < 10; i++) { const px = cx + rng.r(-hw - 14, hw + 14), pz = cz + hd + rng.r(4, 22); if (Math.abs(px - cx) < 6) continue; const s = rng.r(2, 3.2); sbox(px, y, pz, s, s, s, tb[i % 5], { ry: 0 }); vbox(px, y + s, pz, s * 0.94, 0.14, s * 0.94, 0xffffff); }
  // toy soldier statue
  {
    const px = cx, pz = cz + hd + 16; const g = chunkAt(px, pz).gb;
    sbox(px, y, pz, 3, 1, 3, 0x9e9e9e, { mat: 'stone' });
    g.box(px, y + 3, pz, 1.6, 3, 1.1, 0xe23b47); g.box(px - 0.4, y + 1, pz, 0.6, 2, 0.8, 0x2f6fd6); g.box(px + 0.4, y + 1, pz, 0.6, 2, 0.8, 0x2f6fd6);
    g.sph(px, y + 5.1, pz, 0.75, 0xffd6b0); g.cyl(px, y + 6.4, pz, 0.6, 1.6, 0x222222, 10);
    addCylCol(px, pz, 1.0, y + 1, y + 7, 'wood');
  }
  for (let i = 0; i < 6; i++) W.lootSpots.push({ x: cx + rng.r(-hw + 3, hw - 3), y, z: cz + rng.r(-hd + 7, hd - 3), w: 1.3 });
  for (let i = 0; i < 4; i++) W.lootSpots.push({ x: cx - hw + 6 + i * 12, y: cwY, z: cz - hd + 2.4, w: 1.6 });
  W.chestSpots.push({ x: cx - hw + 2, y, z: cz + hd - 2 }, { x: cx + hw - 2, y, z: cz + 4 }, { x: cx + 6, y: cwY, z: cz - hd + 2 }, { x: cx - 12, y, z: cz + hd + 8 });
  W.capPoints.push({ x: cx + 40, z: cz + 6, name: 'A' });
}

function buildCandy() {
  const zn = Z('candy'), y = zn.y, cx = zn.x, cz = zn.z;
  const ginger = 0xb5713a, roofs = [0xff7aa8, 0x7fe8c4, 0xffd23f, 0xc38bff, 0x6fc0ff];
  const rng = new RNG(51);
  const spots = [[-30, -24], [-6, -30], [22, -26], [-34, 4], [32, 0], [-26, 28], [2, 30], [28, 28], [-8, 6]];
  spots.forEach(([dx, dz], i) => {
    const w = rng.r(8, 11), d = rng.r(7, 9), hh = rng.r(4, 5);
    const door = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'w' : 'e') : (dz > 0 ? 'n' : 's');
    const hz = house(cx + dx, cz + dz, w, d, hh, { y, wall: ginger, trim: 0xffffff, roof: roofs[i % 5], door, loft: i % 3 === 0, floor: 0x7a4e32 });
    // icing drips along eaves
    for (let k = 0; k < 7; k++) vsph(cx + dx - w / 2 + k * w / 6, y + 0.2 + hh, cz + dz + d / 2 + 0.2, 0.3, 0xffffff, 0.6, 0);
    // gumdrops on roof
    chunkAt(cx + dx, cz + dz).gb.addGeo(UG.dome, mtx(cx + dx, hz.top - 0.2, cz + dz, 1.0, 0.8, 1.0), roofs[(i + 2) % 5], 'sphere');
  });
  // candy canes & lollipops & gumdrops
  for (let i = 0; i < 18; i++) { const a = rng.r(0, TAU), r = rng.r(12, 48); const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r; if (nearSolid(px, pz, 2.5)) continue; candyCane(px, pz, rng.r(2.6, 4.2)); }
  for (let i = 0; i < 10; i++) {
    const a = rng.r(0, TAU), r = rng.r(14, 50); const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r; if (nearSolid(px, pz, 3)) continue;
    const yy = H(px, pz); vcyl(px, yy, pz, 0.12, 3.4, 0xffffff, 6, true);
    const g = chunkAt(px, pz).gb; g.cyl(px, yy + 4.3, pz, 1.2, 0.35, roofs[i % 5], 16, 0, Math.PI / 2); g.cyl(px, yy + 4.3, pz, 0.7, 0.38, 0xffffff, 16, 0, Math.PI / 2);
  }
  for (let i = 0; i < 14; i++) {
    const a = rng.r(0, TAU), r = rng.r(10, 52); const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r; if (nearSolid(px, pz, 2.5)) continue;
    const s = rng.r(1.3, 2.2), yy = H(px, pz);
    chunkAt(px, pz).gb.addGeo(UG.dome, mtx(px, yy, pz, s * 2, s * 1.6, s * 2), roofs[i % 5], 'sphere');
    addCylCol(px, pz, s * 0.85, yy, yy + s * 1.2, 'snow');
  }
  // chocolate fountain center
  { const yy = y; vcyl(cx + 6, yy, cz - 8, 3.5, 1.2, 0xffffff, 16, true, 'stone'); vcyl(cx + 6, yy + 1.2, cz - 8, 3.1, 0.15, 0x6b3a1c, 16); vcyl(cx + 6, yy, cz - 8, 0.6, 4.5, 0xffffff, 8, true, 'stone'); vcyl(cx + 6, yy + 4.5, cz - 8, 1.6, 0.6, 0x6b3a1c, 12); }
  for (let i = 0; i < 6; i++) lampPost(cx - 40 + i * 16, cz - 12 + (i % 2) * 24, 0xff7aa8);
  for (let i = 0; i < 6; i++) W.lootSpots.push({ x: cx + rng.r(-40, 40), y, z: cz + rng.r(-40, 40), w: 1 });
  W.chestSpots.push({ x: cx + 6, y, z: cz - 12 });
  W.capPoints.push({ x: cx - 44, z: cz - 4, name: 'C' });
}

function buildHarbor() {
  const zn = Z('harbor'), y = zn.y, cx = zn.x, cz = zn.z;
  const rng = new RNG(91);
  const cc = [0xd6453d, 0x3b78c8, 0x3fae6a, 0xf08a2c, 0x8a5ad6];
  // container yard
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    if (rng.n() < 0.22) continue;
    const px = cx - 34 + c * 9, pz = cz - 22 + r * 7;
    const ry = (r + c) % 3 === 0 ? Math.PI / 2 : 0;
    container(px, pz, y, cc[(r * 4 + c) % 5], ry);
    if (rng.n() < 0.4) container(px, pz, y + 2.7, cc[(r + c + 2) % 5], ry);
  }
  // warehouse
  house(cx + 22, cz - 16, 22, 14, 7, { y, wall: 0x9fb0c4, roof: 0x3b78c8, door: 'w', loft: true, chimney: false, ridge: 'x' });
  // docks out on the frozen sea
  const dockY = Math.max(y, 1.2) + 0.2;
  for (const [dx, len] of [[-24, 40], [0, 48], [26, 36]]) {
    const px = cx + dx, z0 = cz + 22;
    sbox(px, dockY - 0.4, z0 + len / 2, 5, 0.45, len, 0x8a5a3c);
    for (let k = 0; k < len; k += 4) { vcyl(px - 2.6, -0.4, z0 + k, 0.25, dockY + 0.6, 0x5e3b26, 6); vcyl(px + 2.6, -0.4, z0 + k, 0.25, dockY + 0.6, 0x5e3b26, 6); }
    W.lootSpots.push({ x: px, y: dockY + 0.05, z: z0 + len * 0.7, w: 1 });
    crate(px + 1.2, z0 + len * 0.5, 1.3, dockY + 0.05);
  }
  // frozen ship
  {
    const sx = cx + 62, sz = cz + 52, deck = 5;
    sbox(sx, 0, sz, 10, deck, 34, 0x8a3a32, { mat: 'wood' });
    chunkAt(sx, sz).gb.box(sx, deck - 0.6, sz, 10.3, 0.5, 34.3, 0xffffff);
    chunkAt(sx, sz).gb.wedge(sx, 0, sz - 17 - 3, 10, deck, 6, 0x8a3a32, Math.PI); addBoxCol(sx - 5, 0, sz - 20, sx + 5, deck * 0.6, sz - 17, 'wood');
    house(sx, sz + 8, 7, 8, 4, { y: deck, wall: 0xf4f4f4, roof: 0x2f6fd6, door: 'n', chimney: false, lights: true });
    vcyl(sx, deck, sz - 6, 0.35, 16, 0x6b4428, 8, true); vbox(sx, deck + 11, sz - 6, 8, 0.25, 0.25, 0x6b4428);
    for (let k = 0; k < 4; k++) sbox(sx - 4.7, deck, sz - 14 + k * 6, 0.3, 1.0, 5, 0x6b4428);
    stairs(sx - 6.5, sz - 4, '+z', 2, 0, deck);
    W.lootSpots.push({ x: sx, y: deck, z: sz - 10, w: 2 }, { x: sx + 2, y: deck, z: sz }, { x: sx, y: deck, z: sz + 8, w: 1.5 });
    W.chestSpots.push({ x: sx - 2, y: deck, z: sz - 2 });
  }
  // lighthouse
  {
    const lx = cx - 46, lz = cz + 40, ly = 0;
    vcyl(lx, ly, lz, 6, 1.5, 0x8a8f9a, 12, true, 'stone');
    for (let k = 0; k < 6; k++) vcyl(lx, ly + 1.5 + k * 3.5, lz, 3.4 - k * 0.15, 3.5, k % 2 ? 0xe23b47 : 0xffffff, 12);
    addCylCol(lx, lz, 3.4, ly + 1.5, ly + 22.5, 'stone');
    vcyl(lx, ly + 22.5, lz, 3.6, 0.4, 0x2b2b2b, 12); gsph(lx, ly + 24, lz, 1.4, 0xfff0a0); vcone(lx, ly + 25, lz, 2.4, 2.2, 0xe23b47, 12);
    W.lights.push({ x: lx, y: ly + 24, z: lz, big: true });
  }
  // cranes
  for (const px of [cx - 10, cx + 12]) {
    const pz = cz + 18;
    for (const [ox, oz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) vcyl(px + ox, y, pz + oz, 0.3, 14, 0xf2b632, 6, true, 'metal');
    vbox(px, y + 14, pz + 4, 1.2, 1.2, 22, 0xf2b632); vbox(px, y + 13, pz + 14, 0.1, 1, 0.1, 0x222222);
  }
  for (let i = 0; i < 6; i++) W.lootSpots.push({ x: cx + rng.r(-36, 0), y, z: cz + rng.r(-22, 2), w: 1 });
  W.chestSpots.push({ x: cx - 30, y, z: cz - 2 }, { x: cx + 4, y, z: cz - 26 });
}
function container(x, z, y, col, ry = 0) {
  const swap = Math.abs(ry) > 0.1; const w = swap ? 2.5 : 6, d = swap ? 6 : 2.5;
  sbox(x, y, z, w, 2.6, d, col, { mat: 'metal' });
  const g = chunkAt(x, z).gb;
  for (let k = 0; k < 7; k++) { const u = -0.45 + k * 0.15; if (swap) g.box(x - 1.28, y + 1.3, z + u * 6, 0.06, 2.4, 0.18, shade(col, 0.75)); else g.box(x + u * 6, y + 1.3, z + 1.28, 0.18, 2.4, 0.06, shade(col, 0.75)); }
  g.box(x, y + 2.65, z, w * 0.96, 0.12, d * 0.96, 0xffffff);
}

function buildLake() {
  const zn = Z('lake'), y = zn.y, cx = zn.x, cz = zn.z;
  const rng = new RNG(19);
  // fishing huts on the ice
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU + 0.4, r = rng.r(18, 40); const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r;
    house(px, pz, 4.5, 4.5, 3, { y, wall: [0x3fb0ff, 0xe8424e, 0xffd23f, 0x6fe38a, 0xff8ad8][i], roof: 0x5e3b26, door: 's', chimney: i % 2 === 0, noWin: true, chest: 0.4 });
    vcyl(px + 3.4, y + 0.01, pz + 2, 0.6, 0.02, 0x1d3a5c, 12);
  }
  // pier
  sbox(cx - 50, y + 0.6, cz + 20, 20, 0.4, 3.5, 0x8a5a3c);
  // ice skating decorations
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; lampPost(cx + Math.cos(a) * 60, cz + Math.sin(a) * 60, 0x2b3a55); }
  // frozen ice blocks (cover)
  for (let i = 0; i < 12; i++) { const a = rng.r(0, TAU), r = rng.r(8, 50); const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r; if (nearSolid(px, pz, 3)) continue; const s = rng.r(1.5, 2.6); sbox(px, y, pz, s * 1.3, s, s, 0xbfe8ff, { mat: 'ice' }); }
  for (let i = 0; i < 4; i++) W.lootSpots.push({ x: cx + rng.r(-40, 40), y, z: cz + rng.r(-40, 40), w: 1 });
  W.capPoints.push({ x: cx, z: cz, name: 'L' });
}
function buildPeak() {
  const zn = Z('peak'), y = zn.y, cx = zn.x, cz = zn.z;
  house(cx, cz, 10, 8, 4.5, { y, wall: 0x8a5a3c, roof: 0x2f9e6a, door: 's', loft: true, trim: 0x5e3b26 });
  sbox(cx, y, cz + 7, 12, 0.5, 6, 0x9b6b48);
  for (let k = 0; k < 6; k++) vcyl(cx - 5.5 + k * 2.2, y + 0.5, cz + 9.8, 0.08, 1.0, 0x6b4428, 6);
  // flags
  const fc = [0xff4f6a, 0x3fb0ff, 0xffd23f];
  for (let k = 0; k < 3; k++) { const px = cx - 8 + k * 8, pz = cz - 8; vcyl(px, H(px, pz), pz, 0.08, 5, 0xdddddd, 6); vbox(px + 0.7, H(px, pz) + 4, pz, 1.4, 0.9, 0.05, fc[k]); }
  // ski lift towers down the slope towards south east
  for (let k = 1; k <= 6; k++) {
    const px = cx + k * 11, pz = cz + k * 11, py = H(px, pz);
    vcyl(px, py, pz, 0.35, 9, 0x5b6b80, 6, true, 'metal'); vbox(px, py + 9, pz, 4, 0.4, 0.4, 0x5b6b80, -Math.PI / 4);
    if (k % 2) { vbox(px + 1.4, py + 6.5, pz - 1.4, 1.4, 1.0, 1.0, 0xff4f6a, -Math.PI / 4); }
  }
  // ski jump kicker
  { const px = cx + 40, pz = cz + 56, py = H(px, pz); chunkAt(px, pz).gb.wedge(px, py - 0.2, pz, 6, 2.2, 7, 0xe9f1ff, Math.PI * 0.75); W.padSpots.push({ x: px, y: py + 1.4, z: pz, power: 22, dir: Math.PI * 0.75 }); }
  W.lootSpots.push({ x: cx + 2, y: y + 0.2, z: cz + 7, w: 1.5 });
  W.chestSpots.push({ x: cx - 4, y: y + 0.5, z: cz + 8 });
}
function buildRuins() {
  const zn = Z('ruins'), y = zn.y, cx = zn.x, cz = zn.z;
  const stone = 0xa7adbd, stoneD = 0x8a90a0, rng = new RNG(5);
  // broken workshop walls
  const segs = [[-16, -12, 16, -12], [-16, -12, -16, 12], [16, -12, 16, 4], [-16, 12, -2, 12], [6, 12, 16, 12]];
  for (const [ax, az, bx, bz] of segs) {
    const along = Math.abs(az - bz) < 0.1, L = along ? Math.abs(bx - ax) : Math.abs(bz - az), n = Math.ceil(L / 3);
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n, px = lerp(ax, bx, u), pz = lerp(az, bz, u), hh = rng.r(1.2, 6.5);
      sbox(cx + px, y, cz + pz, along ? L / n + 0.02 : 1.2, hh, along ? 1.2 : L / n + 0.02, k % 2 ? stone : stoneD, { mat: 'stone' });
      vbox(cx + px, y + hh, cz + pz, along ? L / n : 1.3, 0.22, along ? 1.3 : L / n, 0xffffff);
    }
  }
  // old sleigh
  {
    const sx = cx - 2, sz = cz - 2; const g = chunkAt(sx, sz).gb;
    sbox(sx, y + 0.6, sz, 3.6, 1.6, 6, 0xb8323c); g.box(sx, y + 2.2, sz - 2.4, 3.6, 1.4, 1.2, 0xb8323c);
    g.box(sx - 1.9, y + 0.25, sz, 0.18, 0.18, 7.2, 0xd8a931); g.box(sx + 1.9, y + 0.25, sz, 0.18, 0.18, 7.2, 0xd8a931);
    g.addGeo(UG.torus, mtx(sx - 1.9, y + 0.9, sz + 3.6, 1.4, 1.4, 1.4, Math.PI / 2, 0, 0), 0xd8a931, 'sphere');
    g.addGeo(UG.torus, mtx(sx + 1.9, y + 0.9, sz + 3.6, 1.4, 1.4, 1.4, Math.PI / 2, 0, 0), 0xd8a931, 'sphere');
    presentBox(sx, sz + 1, 1.2, 0x6fe38a, 0xff3d55, y + 2.2, false);
  }
  // wrapping paper rolls & anvils
  for (let i = 0; i < 8; i++) { const px = cx + rng.r(-14, 14), pz = cz + rng.r(-10, 10); if (nearSolid(px, pz, 2)) continue; const g = chunkAt(px, pz).gb; g.cyl(px, y + 0.45, pz, 0.45, 3, [0xff4f6a, 0x3fb0ff, 0xffd23f, 0x6fe38a][i % 4], 10, rng.r(0, 3), 0, Math.PI / 2); addCylCol(px, pz, 0.8, y, y + 0.9, 'wood'); }
  for (let i = 0; i < 5; i++) W.lootSpots.push({ x: cx + rng.r(-13, 13), y, z: cz + rng.r(-9, 9), w: 1.2 });
  W.chestSpots.push({ x: cx + 12, y, z: cz - 9 }, { x: cx - 12, y, z: cz + 8 });
  for (let i = 0; i < 5; i++) { const a = rng.r(0, TAU), r = rng.r(22, 36); const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r; sbox(px, H(px, pz), pz, rng.r(2, 5), rng.r(1.5, 4), 1.2, stoneD, { mat: 'stone', ry: rng.n() < 0.5 ? 0 : Math.PI / 2 }); }
}
function buildSmallSite(key) {
  const zn = Z(key), y = zn.y, cx = zn.x, cz = zn.z, rng = new RNG(hashStr(key));
  const col = { camp: [0x8a5a3c, 0xd8424e], village: [0xf1e2c8, 0x2f9e6a], farm: [0xe8c89a, 0xb5713a], station: [0xd7dde6, 0x3b78c8] }[key];
  const n = key === 'village' ? 4 : 3;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + rng.r(0, 0.5), r = rng.r(10, 14);
    const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r;
    const door = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) ? (Math.cos(a) > 0 ? 'w' : 'e') : (Math.sin(a) > 0 ? 'n' : 's');
    house(px, pz, rng.r(7, 10), rng.r(6, 8), rng.r(3.6, 4.6), { y, wall: col[0], roof: col[1], door, loft: i === 0 });
  }
  if (key === 'camp') { // fences and hay
    for (let k = 0; k < 20; k++) { const a = k / 20 * TAU; const px = cx + Math.cos(a) * 24, pz = cz + Math.sin(a) * 24; if (k % 5 === 0) continue; sbox(px, H(px, pz), pz, 0.25, 1.2, 0.25, 0x7a4e32); vbox(px, H(px, pz) + 0.8, pz, 0.15, 0.15, 3.9, 0x9b6b48, -a); }
    for (let k = 0; k < 4; k++) { const px = cx + rng.r(-8, 8), pz = cz + rng.r(-8, 8); vcyl(px, y, pz, 1.2, 1.4, 0xe8c25a, 10, true); }
  }
  if (key === 'station') { // rails + sleigh car
    for (let k = -30; k <= 30; k += 1.6) vbox(cx + k, y, cz + 18, 0.6, 0.12, 3, 0x6b4428);
    vbox(cx, y + 0.12, cz + 17, 64, 0.15, 0.15, 0x7b8696); vbox(cx, y + 0.12, cz + 19, 64, 0.15, 0.15, 0x7b8696);
    sbox(cx - 8, y + 0.3, cz + 18, 10, 3, 3.2, 0xe23b47, { mat: 'metal' }); vbox(cx - 8, y + 3.3, cz + 18, 10.2, 0.3, 3.4, 0xffffff);
    sbox(cx + 6, y + 0.3, cz + 18, 8, 2.4, 3.2, 0x2f9e6a, { mat: 'metal' });
    sbox(cx, y, cz + 12, 16, 0.8, 4, 0xbdbdbd, { mat: 'stone' });
  }
  if (key === 'farm') { for (let k = 0; k < 6; k++) for (let m = 0; m < 3; m++) { const px = cx - 14 + k * 5, pz = cz + 16 + m * 3; vsph(px, H(px, pz) + 0.3, pz, 0.6, 0xffffff, 0.6, 0); } }
  for (let i = 0; i < 3; i++) W.lootSpots.push({ x: cx + rng.r(-12, 12), y, z: cz + rng.r(-12, 12), w: 0.8 });
}
/* scattered cabins between zones */
function buildCabins(rng) {
  let made = 0;
  for (let tries = 0; tries < 400 && made < 22; tries++) {
    const x = rng.r(-235, 235), z = rng.r(-235, 235);
    if (hyp(x, z) > 225) continue;
    if (W.zones.some(zn => hyp(x - zn.x, z - zn.z) < zn.r + zn.fall + 12)) continue;
    if (distToRoads(x, z) < 8) continue;
    if (nearSolid(x, z, 14)) continue;
    // need flat-ish ground
    const h0 = H(x - 5, z - 5), h1 = H(x + 5, z - 5), h2 = H(x - 5, z + 5), h3 = H(x + 5, z + 5);
    if (Math.max(h0, h1, h2, h3) - Math.min(h0, h1, h2, h3) > 3.0) continue;
    const y = Math.min(h0, h1, h2, h3) + 0.15;
    const walls = [0xf1e2c8, 0xc0773a, 0xe8eef7, 0xd7c2a8], roofs = [0xd8424e, 0x2f9e6a, 0x3b78c8, 0x5e3b26];
    house(x, z, rng.r(6, 9), rng.r(6, 8), rng.r(3.4, 4.2), { y, wall: rng.p(walls), roof: rng.p(roofs), door: rng.p(['n', 's', 'e', 'w']), loft: rng.n() < 0.25 });
    if (rng.n() < 0.5) snowmanAt(x + 7, z + 5, rng.r(0, TAU), 0.9);
    made++;
  }
}
function nearSolid(x, z, r) {
  const i0 = cIdx(x - r), i1 = cIdx(x + r), j0 = cIdx(z - r), j1 = cIdx(z + r);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const c of COL.cells[j * COL.n + i]) {
    if (c.kind === 'box') { if (x + r > c.x0 && x - r < c.x1 && z + r > c.z0 && z - r < c.z1) return true; }
    else if (hyp(x - c.x, z - c.z) < r + c.r) return true;
  }
  return false;
}

/* forests + rocks (instanced per chunk) */
function buildFoliage(rng) {
  const treeGeo = pineGeo();
  const per = W.chunks.map(() => []);
  let placed = 0;
  const target = save.settings.quality === 'low' ? 900 : 1500;
  for (let tries = 0; tries < target * 5 && placed < target; tries++) {
    const x = rng.r(-280, 280), z = rng.r(-280, 280);
    const h = H(x, z); if (h < 0.8) continue;
    if (groundTypeAt(x, z) !== GT.SNOW) continue;
    // cluster: use noise to make forests
    const f = W.noise(x / 60 + 40, z / 60 - 12); if (f < -0.15 && rng.n() < 0.85) continue;
    if (W.zones.some(zn => hyp(x - zn.x, z - zn.z) < zn.r * (zn.key === 'peak' ? 1 : 0.95))) continue;
    if (distToRoads(x, z) < 6) continue;
    if (nearSolid(x, z, 2.5)) continue;
    const s = rng.r(0.85, 1.7);
    const m = mtx(x, h - 0.2, z, s, s * rng.r(0.9, 1.25), s, rng.r(0, TAU));
    per[W.chunks.indexOf(chunkAt(x, z))].push(m);
    addCylCol(x, z, 0.45 * s, h - 0.2, h + 6.5 * s, 'wood', { tree: true });
    placed++;
  }
  W.treeMeshes = [];
  per.forEach((list, i) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(treeGeo, R.matToon, list.length);
    const io = new THREE.InstancedMesh(treeGeo, R.matOutline, list.length);
    list.forEach((m, k) => { im.setMatrixAt(k, m); io.setMatrixAt(k, m); });
    im.castShadow = save.settings.quality === 'high'; im.receiveShadow = true;
    im.computeBoundingSphere(); io.computeBoundingSphere();
    W.group.add(im); W.group.add(io);
    W.treeMeshes.push({ im, io, cx: W.chunks[i].cx, cz: W.chunks[i].cz });
  });
  // rocks merged in chunk geometry
  for (let i = 0; i < 220; i++) {
    const x = rng.r(-270, 270), z = rng.r(-270, 270), h = H(x, z);
    if (h < 0.5 || groundTypeAt(x, z) !== GT.SNOW || nearSolid(x, z, 3) || distToRoads(x, z) < 5) continue;
    if (W.zones.some(zn => hyp(x - zn.x, z - zn.z) < zn.r * 0.8)) continue;
    const s = rng.r(0.8, 2.6), g = chunkAt(x, z).gb;
    g.sph(x, h + s * 0.2, z, s, 0x8f98ad, rng.r(0.55, 0.85), 0, rng.r(0.8, 1.3), rng.r(0.8, 1.3));
    g.sph(x, h + s * 0.55, z, s * 0.75, 0xffffff, 0.35, 0);
    addCylCol(x, z, s * 0.85, h - 0.5, h + s * 0.7, 'stone');
  }
  // random snowmen
  for (let i = 0; i < 26; i++) { const x = rng.r(-230, 230), z = rng.r(-230, 230); if (H(x, z) < 1 || nearSolid(x, z, 4) || groundTypeAt(x, z) === GT.ICE) continue; snowmanAt(x, z, rng.r(0, TAU), rng.r(0.8, 1.2)); }
}
function buildIcebergs(rng) {
  for (let i = 0; i < 46; i++) {
    const a = i / 46 * TAU + rng.r(-0.05, 0.05), r = rng.r(305, 380);
    const x = Math.cos(a) * r, z = Math.sin(a) * r, s = rng.r(10, 26);
    const g = chunkAt(clamp(x, -290, 290), clamp(z, -290, 290)).gb;
    g.addGeo(UG.sphLow, mtx(x, -2, z, s * 1.6, s * rng.r(0.9, 1.8), s * 1.4, rng.r(0, 3)), 0xcdeeff, 'sphere');
    g.addGeo(UG.sphLow, mtx(x + s * 0.4, -2, z + s * 0.2, s, s * 1.2, s, rng.r(0, 3)), 0xa9dcff, 'sphere');
  }
}

/* ---------------- spots: sleds, jump pads, spawn ---------------- */
function placeSpots(rng) {
  W.sledSpots = [];
  for (const r of W.roads) { const p = r[Math.min(r.length - 1, 1 + Math.floor(rng.n() * (r.length - 1)))]; const ox = rng.r(-5, 5), oz = rng.r(-5, 5); if (!nearSolid(p.x + ox, p.z + oz, 2)) W.sledSpots.push({ x: p.x + ox, z: p.z + oz }); }
  W.sledSpots.push({ x: 150, z: -150 }, { x: -120, z: -120 }, { x: 40, z: 180 });
  // jump pads on hills
  for (const [x, z] of [[-150, -110], [-205, -120], [70, -110], [-60, 160], [230, -100]]) if (!nearSolid(x, z, 2)) W.padSpots.push({ x, y: H(x, z), z, power: 18 });
  // generic spawn spots for respawn modes
  W.spawnSpots = [];
  for (let i = 0; i < 80; i++) { const x = rng.r(-220, 220), z = rng.r(-220, 220); if (H(x, z) > 0.8 && !nearSolid(x, z, 2)) W.spawnSpots.push({ x, z }); }
  // extra open-field loot
  for (let i = 0; i < 70; i++) { const x = rng.r(-240, 240), z = rng.r(-240, 240); if (H(x, z) > 0.6 && !nearSolid(x, z, 1.5)) W.lootSpots.push({ x, y: H(x, z), z, w: 0.6 }); }
  for (let i = 0; i < 14; i++) { const x = rng.r(-230, 230), z = rng.r(-230, 230); if (H(x, z) > 0.6 && !nearSolid(x, z, 2)) W.chestSpots.push({ x, y: H(x, z), z }); }
}

/* ---------------- finalize meshes ---------------- */
function finalizeChunks() {
  for (const ch of W.chunks) {
    if (ch.gb.count) {
      const g = ch.gb.build();
      ch.mesh = new THREE.Mesh(g, R.matToon); ch.mesh.castShadow = true; ch.mesh.receiveShadow = true;
      ch.outline = new THREE.Mesh(g, R.matOutline);
      W.group.add(ch.mesh); W.group.add(ch.outline);
    }
    if (ch.glow.count) { ch.glowMesh = new THREE.Mesh(ch.glow.build(), R.matGlow); W.group.add(ch.glowMesh); }
    ch.gb = null; ch.glow = null;
  }
}
/* outline LOD: hide far chunk outlines */
function worldLOD(cam) {
  for (const ch of W.chunks) if (ch.outline) { const d = hyp(cam.position.x - ch.cx, cam.position.z - ch.cz); ch.outline.visible = d < 260; }
  for (const t of W.treeMeshes) { const d = hyp(cam.position.x - t.cx, cam.position.z - t.cz); t.io.visible = d < 200; }
}

/* minimap image */
function buildMapCanvas() {
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(S, S), d = img.data;
  const nv = new THREE.Vector3();
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = -300 + (i + 0.5) / S * 600, z = -300 + (j + 0.5) / S * 600;
    const h = H(x, z), t = groundTypeAt(x, z);
    let r, g, b;
    if (t === GT.ICE) { r = 150; g = 205; b = 235; if (h < 0.25) { r = 120; g = 180; b = 220; } }
    else if (t === GT.STONE) { r = 215; g = 200; b = 180; }
    else if (t === GT.PATH) { r = 185; g = 195; b = 215; }
    else { r = 238; g = 244; b = 252; }
    terrainNormal(x, z, nv); const sh = clamp(0.75 + (nv.x * -0.6 + nv.z * -0.5) * 1.4 + h * 0.004, 0.55, 1.15);
    const k = (j * S + i) * 4; d[k] = clamp(r * sh, 0, 255); d[k + 1] = clamp(g * sh, 0, 255); d[k + 2] = clamp(b * sh, 0, 255); d[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // buildings
  ctx.fillStyle = 'rgba(70,82,110,.75)';
  for (const c of COL.list) {
    if (c.kind !== 'box' || c.y1 - c.y0 < 1.0 || c.noStand) continue;
    const x = (c.x0 + 300) / 600 * S, z = (c.z0 + 300) / 600 * S, w = (c.x1 - c.x0) / 600 * S, h = (c.z1 - c.z0) / 600 * S;
    if (w * h > 400) continue;
    ctx.fillRect(x, z, Math.max(1, w), Math.max(1, h));
  }
  ctx.fillStyle = 'rgba(40,120,80,.35)';
  for (const c of COL.list) if (c.tree && c.r < 3) { ctx.beginPath(); ctx.arc((c.x + 300) / 600 * S, (c.z + 300) / 600 * S, 1.4, 0, TAU); ctx.fill(); }
  W.mapCanvas = cv;
}

/* ---------------- build all ---------------- */
function buildWorld(seed = 20261224) {
  if (W.built) return;
  W.group = new THREE.Group(); R.scene.add(W.group);
  colInit(); initChunks();
  W.lootSpots = []; W.chestSpots = []; W.padSpots = []; W.lights = []; W.smokeSpots = []; W.capPoints = []; W.warmSpots = []; W.flames = [];
  W.rng = new RNG(seed + 1);
  genTerrain(seed);
  buildTerrainMesh();
  const rng = new RNG(seed);
  buildPlaza(); buildCastle(); buildFactory(); buildCandy(); buildHarbor(); buildLake(); buildPeak(); buildRuins();
  for (const k of ['camp', 'village', 'farm', 'station']) buildSmallSite(k);
  buildCabins(rng);
  // bonfires: one near each area + some in the wild
  for (const [bx, bz, big] of [[14, 36, 1], [-6, -150, 0], [-140, 40, 0], [140, 50, 0], [20, 172, 0], [120, -130, 0], [-160, -150, 0], [-130, 150, 0], [96, -40, 0], [-84, 112, 0], [110, 100, 0], [-92, -60, 0], [60, -200, 0], [-230, 60, 0], [230, -20, 0], [-40, 230, 0], [200, 160, 0], [-200, -40, 0]]) { if (!nearSolid(bx, bz, 3) && H(bx, bz) > 0.4) bonfire(bx, bz, !!big); }
  placeSpots(rng);
  buildFoliage(rng);
  buildIcebergs(rng);
  // world boundary (invisible walls on the frozen sea)
  const B = 296;
  addBoxCol(-B - 4, -10, -B - 4, B + 4, 200, -B, 'ice', { noStand: true, boundary: true });
  addBoxCol(-B - 4, -10, B, B + 4, 200, B + 4, 'ice', { noStand: true, boundary: true });
  addBoxCol(-B - 4, -10, -B, -B, 200, B, 'ice', { noStand: true, boundary: true });
  addBoxCol(B, -10, -B, B + 4, 200, B, 'ice', { noStand: true, boundary: true });
  finalizeChunks();
  buildMapCanvas();
  // static jump pad visuals
  for (const p of W.padSpots) makePadMesh(p);
  W.built = true;
}
function makePadMesh(p) {
  const g = new GB();
  g.cyl(0, 0.15, 0, 1.6, 0.3, 0x7fd8ff, 16); g.cyl(0, 0.32, 0, 1.2, 0.08, 0xffffff, 16);
  g.cone(0, 0.7, 0, 0.5, 0.6, 0x3fb0ff, 6);
  const geo = g.build();
  const m = new THREE.Mesh(geo, R.matToon); m.position.set(p.x, p.y, p.z);
  const o = new THREE.Mesh(geo, R.matOutlineThin); m.add(o);
  W.group.add(m); p.mesh = m;
}
