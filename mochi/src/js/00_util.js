/* =========================================================
   びよもち！ お正月もちもち大乱闘
   制作: tortam (TOTAM.GAMES)
   ========================================================= */
const VERSION = '1.0.0';
const $ = id => document.getElementById(id);
const TAU = Math.PI * 2;
const V3 = THREE.Vector3;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const sign = v => v < 0 ? -1 : 1;
const r2 = v => Math.round(v * 100) / 100;
const r1 = v => Math.round(v * 10) / 10;
const smooth = t => t * t * (3 - 2 * t);
const easeOutBack = t => { const c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const now = () => performance.now();
function fmtTime(s, cs = true) {
  s = Math.max(0, s); const m = Math.floor(s / 60), r = s - m * 60;
  return cs ? `${m}:${(r < 10 ? '0' : '') + r.toFixed(2)}` : `${m}:${String(Math.floor(r)).padStart(2, '0')}`;
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
// 決まった順番の乱数（タワーのコース作りなど）
function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + f() * (hi - lo);
  f.pick = arr => arr[Math.floor(f() * arr.length)];
  return f;
}
function todayKey() { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }
function hexToCss(h) { return '#' + h.toString(16).padStart(6, '0'); }
function mixHex(a, b, t) {
  const ar = a >> 16, ag = a >> 8 & 255, ab = a & 255, br = b >> 16, bg = b >> 8 & 255, bb = b & 255;
  return (Math.round(lerp(ar, br, t)) << 16) | (Math.round(lerp(ag, bg, t)) << 8) | Math.round(lerp(ab, bb, t));
}
let toastTimer = 0;
function toast(msg, ms = 2400) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
const IS_TOUCH = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
const IS_IPAD = /iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;

// 和紙の手ざわり（UIの背景に使う）
(function makeWashi() {
  const c = document.createElement('canvas'); c.width = c.height = 220;
  const g = c.getContext('2d');
  g.fillStyle = '#fbf3e2'; g.fillRect(0, 0, 220, 220);
  const r = rng(7);
  for (let i = 0; i < 2600; i++) {
    const x = r() * 220, y = r() * 220, a = r() * 0.06;
    g.fillStyle = r() < 0.5 ? `rgba(120,90,50,${a})` : `rgba(255,255,255,${a * 2})`;
    g.fillRect(x, y, 1 + r() * 2, 1 + r() * 2);
  }
  g.strokeStyle = 'rgba(150,120,80,.08)'; g.lineWidth = 0.8;
  for (let i = 0; i < 70; i++) {
    const x = r() * 220, y = r() * 220, l = 6 + r() * 22, a = r() * TAU;
    g.beginPath(); g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a + 0.6) * l * 0.5, y + Math.sin(a + 0.6) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  document.documentElement.style.setProperty('--washi-img', `url(${c.toDataURL('image/png')})`);
})();
