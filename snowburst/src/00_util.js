/* ===================================================================
   SNOWBURST  -  util
   =================================================================== */
const $ = id => document.getElementById(id);
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const invLerp = (a, b, v) => clamp((v - a) / (b - a), 0, 1);
const smooth = t => t * t * (3 - 2 * t);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const sq = x => x * x;
const hyp = (x, z) => Math.sqrt(x * x + z * z);
const wrapAng = a => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
const dampAng = (a, b, k, dt) => a + wrapAng(b - a) * (1 - Math.exp(-k * dt));
const r1 = v => Math.round(v * 10) / 10;
const r2 = v => Math.round(v * 100) / 100;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtNum = n => Math.floor(n).toLocaleString('ja-JP');
const fmtTime = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const now = () => performance.now();

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/* seeded RNG object */
class RNG {
  constructor(seed) { this.f = mulberry32(seed >>> 0); }
  n() { return this.f(); }
  r(a = 0, b = 1) { return a + this.f() * (b - a); }
  i(a, b) { return Math.floor(this.r(a, b + 1)); }
  p(arr) { return arr[Math.floor(this.f() * arr.length)]; }
  w(list) { // weighted pick: [[val,weight],...]
    let t = 0; for (const e of list) t += e[1];
    let x = this.f() * t; for (const e of list) { x -= e[1]; if (x <= 0) return e[0]; }
    return list[list.length - 1][0];
  }
}

/* 2D simplex noise (seeded) */
function makeNoise(seed) {
  const rng = mulberry32(seed);
  const perm = new Uint8Array(512), p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const g = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
  const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
  function n2(x, y) {
    const s = (x + y) * F2, i = Math.floor(x + s), j = Math.floor(y + s);
    const t = (i + j) * G2, x0 = x - (i - t), y0 = y - (j - t);
    const i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255;
    let n = 0, tt;
    tt = 0.5 - x0 * x0 - y0 * y0; if (tt > 0) { const gg = g[perm[ii + perm[jj]] & 7]; tt *= tt; n += tt * tt * (gg[0] * x0 + gg[1] * y0); }
    tt = 0.5 - x1 * x1 - y1 * y1; if (tt > 0) { const gg = g[perm[ii + i1 + perm[jj + j1]] & 7]; tt *= tt; n += tt * tt * (gg[0] * x1 + gg[1] * y1); }
    tt = 0.5 - x2 * x2 - y2 * y2; if (tt > 0) { const gg = g[perm[ii + 1 + perm[jj + 1]] & 7]; tt *= tt; n += tt * tt * (gg[0] * x2 + gg[1] * y2); }
    return 70 * n;
  }
  n2.fbm = (x, y, oct = 4) => { let a = 1, f = 1, s = 0, t = 0; for (let i = 0; i < oct; i++) { s += a * n2(x * f, y * f); t += a; a *= 0.5; f *= 2; } return s / t; };
  return n2;
}

/* closest distance squared between segment P0P1 and segment Q0Q1 (3D) */
function segSegDist2(px, py, pz, ux, uy, uz, qx, qy, qz, vx, vy, vz) {
  // P(s)=P0+s*u, Q(t)=Q0+t*v, s,t in [0,1]
  const wx = px - qx, wy = py - qy, wz = pz - qz;
  const a = ux * ux + uy * uy + uz * uz, b = ux * vx + uy * vy + uz * vz, c = vx * vx + vy * vy + vz * vz;
  const d = ux * wx + uy * wy + uz * wz, e = vx * wx + vy * wy + vz * wz;
  const D = a * c - b * b;
  let sN, sD = D, tN, tD = D;
  if (D < 1e-8) { sN = 0; sD = 1; tN = e; tD = c; }
  else {
    sN = b * e - c * d; tN = a * e - b * d;
    if (sN < 0) { sN = 0; tN = e; tD = c; } else if (sN > sD) { sN = sD; tN = e + b; tD = c; }
  }
  if (tN < 0) { tN = 0; if (-d < 0) sN = 0; else if (-d > a) sN = sD; else { sN = -d; sD = a; } }
  else if (tN > tD) { tN = tD; if (-d + b < 0) sN = 0; else if (-d + b > a) sN = sD; else { sN = -d + b; sD = a; } }
  const sc = Math.abs(sN) < 1e-8 ? 0 : sN / sD, tc = Math.abs(tN) < 1e-8 ? 0 : tN / tD;
  const dx = wx + sc * ux - tc * vx, dy = wy + sc * uy - tc * vy, dz = wz + sc * uz - tc * vz;
  segSegDist2.s = sc;
  return dx * dx + dy * dy + dz * dz;
}
/* segment vs sphere: returns param t in [0,1] of first hit or -1 */
function segSphere(px, py, pz, dx, dy, dz, cx, cy, cz, r) {
  const mx = px - cx, my = py - cy, mz = pz - cz;
  const a = dx * dx + dy * dy + dz * dz; if (a < 1e-9) return -1;
  const b = mx * dx + my * dy + mz * dz, c = mx * mx + my * my + mz * mz - r * r;
  if (c <= 0) return 0;
  const disc = b * b - a * c; if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / a;
  return t >= 0 && t <= 1 ? t : -1;
}
/* segment vs AABB (slab). returns t in [0,1] or -1; sets segAABB.n = normal axis code */
function segAABB(px, py, pz, dx, dy, dz, b) {
  let tmin = 0, tmax = 1, ax = 0;
  const lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1], p = [px, py, pz], d = [dx, dy, dz];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (p[i] < lo[i] || p[i] > hi[i]) return -1; }
    else {
      const inv = 1 / d[i]; let t1 = (lo[i] - p[i]) * inv, t2 = (hi[i] - p[i]) * inv, sgn = -1;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; sgn = 1; }
      if (t1 > tmin) { tmin = t1; ax = (i + 1) * sgn; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
  }
  segAABB.n = ax;
  return tmin;
}

/* tiny object pool */
class Pool {
  constructor(make) { this.make = make; this.free = []; }
  get() { return this.free.pop() || this.make(); }
  put(o) { this.free.push(o); }
}

const IS_TOUCH = ('ontouchstart' in window) || navigator.maxTouchPoints > 1;
const IS_IPAD = /iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const GAS = !!(window.google && google.script && google.script.run);

function gcall(fn, ...args) {
  return new Promise((res, rej) => {
    if (!GAS) { rej(new Error('NO_GAS')); return; }
    try {
      const r = google.script.run.withSuccessHandler(res).withFailureHandler(e => rej(new Error((e && e.message) || String(e))));
      if (typeof r[fn] !== 'function') { rej(new Error('Code.gs が古いままです。新しい Code.gs を貼り付けてデプロイし直してください')); return; }
      r[fn](...args);
    } catch (e) { rej(e); }
  });
}
