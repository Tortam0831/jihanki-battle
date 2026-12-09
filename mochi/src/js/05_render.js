/* ---------- 描画の土台 ---------- */
const R = { shake: 0, shakeX: 0, shakeY: 0, fovKick: 0, quality: 1, fpsAvg: 60, time: 0 };
let renderer, scene, camera, hemi, sun;
function initRender() {
  const dpr = window.devicePixelRatio || 1;
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: dpr < 1.8, powerPreference: 'high-performance', stencil: false });
  renderer.setClearColor(0x1b2440);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.5, 1400);
  hemi = new THREE.HemisphereLight(0xfff4e0, 0x8a7a90, 1.6); scene.add(hemi);
  sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(10, 22, 14); scene.add(sun);
  applyQuality(); onResize();
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 200));
}
function applyQuality() {
  const dpr = window.devicePixelRatio || 1;
  const q = save.opt.quality;
  let pr = q === 'high' ? Math.min(dpr, 2) : q === 'low' ? Math.min(dpr, 1) : q === 'mid' ? Math.min(dpr, 1.5) : Math.min(dpr, IS_TOUCH ? 1.5 : 2) * R.quality;
  renderer.setPixelRatio(Math.max(0.75, pr));
}
function onResize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  if (PART.mats) for (const m of PART.mats) m.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
}

/* トゥーン（アニメ塗り）用の階調 */
const GRAD = (() => { const t = new THREE.DataTexture(new Uint8Array([95, 175, 235, 255]), 4, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; })();
const GRAD2 = (() => { const t = new THREE.DataTexture(new Uint8Array([140, 210, 255]), 3, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; })();
const matCache = new Map();
function M(color, o = {}) {
  const key = color + '|' + JSON.stringify(o);
  if (!o.unique && matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshToonMaterial({ color, gradientMap: o.soft ? GRAD2 : GRAD });
  if (o.em) { m.emissive = new THREE.Color(o.em); m.emissiveIntensity = o.ei || 1; }
  if (o.map) m.map = o.map;
  if (o.op != null) { m.transparent = true; m.opacity = o.op; }
  if (o.side) m.side = o.side;
  if (!o.unique) matCache.set(key, m);
  return m;
}
const INK = 0x2a1f1d;
const OUT_MAT = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
const OUT_MAT_W = new THREE.MeshBasicMaterial({ color: 0x3a2a28, side: THREE.BackSide });
function basic(color, o = {}) { const m = new THREE.MeshBasicMaterial({ color }); if (o.op != null) { m.transparent = true; m.opacity = o.op; } if (o.add) { m.blending = THREE.AdditiveBlending; m.transparent = true; m.depthWrite = false; } if (o.side) m.side = o.side; if (o.map) m.map = o.map; if (o.fog === false) m.fog = false; return m; }

// 物体に墨の輪郭線をつける（厚みは一定）
function outline(mesh, t = 0.05, mat = OUT_MAT) {
  const g = mesh.geometry; if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox, sx = b.max.x - b.min.x, sy = b.max.y - b.min.y, sz = b.max.z - b.min.z;
  const o = new THREE.Mesh(g, mat);
  o.scale.set(1 + 2 * t / Math.max(sx, 0.01), 1 + 2 * t / Math.max(sy, 0.01), 1 + 2 * t / Math.max(sz, 0.01));
  const cx = (b.max.x + b.min.x) / 2, cy = (b.max.y + b.min.y) / 2, cz = (b.max.z + b.min.z) / 2;
  o.position.set(-cx * (o.scale.x - 1), -cy * (o.scale.y - 1), -cz * (o.scale.z - 1));
  o.userData.isOutline = true;
  mesh.add(o); return mesh;
}
// 部品づくり
function mk(geo, mat, x = 0, y = 0, z = 0, parent, ol) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
  if (ol) outline(m, ol === true ? 0.05 : ol);
  if (parent) parent.add(m); return m;
}
const G_BOX = new THREE.BoxGeometry(1, 1, 1);
function boxM(w, h, d, mat, x, y, z, parent, ol) { const m = mk(G_BOX, mat, x, y, z, parent); m.scale.set(w, h, d); if (ol) { const o = new THREE.Mesh(G_BOX, OUT_MAT); const t = ol === true ? 0.06 : ol; o.scale.set(1 + 2 * t / w, 1 + 2 * t / h, 1 + 2 * t / d); m.add(o); } return m; }
function cylM(rt, rb, h, mat, x, y, z, parent, ol, seg = 20) { return mk(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z, parent, ol); }
function sphM(r, mat, x, y, z, parent, ol, seg = 16) { return mk(new THREE.SphereGeometry(r, seg, Math.max(8, seg * 0.7 | 0)), mat, x, y, z, parent, ol); }

// 動かない物をまとめて描画回数を減らす
function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const groups = new Map(), kill = [];
  root.traverse(o => {
    if (!o.isMesh || o.userData.dyn) return;
    let p = o.parent; while (p && p !== root) { if (p.userData.dyn) return; p = p.parent; }
    const k = o.material.uuid;
    if (!groups.has(k)) groups.set(k, { mat: o.material, list: [] });
    groups.get(k).list.push(o); kill.push(o);
  });
  const out = new THREE.Group();
  for (const { mat, list } of groups.values()) {
    const useUV = !!mat.map;
    let total = 0; const geos = [];
    for (const m of list) { let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); g.applyMatrix4(m.matrixWorld); geos.push(g); total += g.attributes.position.count; }
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = useUV ? new Float32Array(total * 2) : null;
    let off = 0;
    for (const g of geos) {
      pos.set(g.attributes.position.array, off * 3);
      if (g.attributes.normal) nor.set(g.attributes.normal.array, off * 3);
      if (useUV && g.attributes.uv) uv.set(g.attributes.uv.array, off * 2);
      off += g.attributes.position.count; g.dispose();
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); bg.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (uv) bg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    bg.computeBoundingSphere();
    out.add(new THREE.Mesh(bg, mat));
  }
  for (const m of kill) { if (m.parent) m.parent.remove(m); }
  root.add(out);
  return out;
}

function canvasTex(w, h, draw, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(o.repeat[0], o.repeat[1]); }
  t.anisotropy = 4; return t;
}

/* ---------- おもちの形 ---------- */
// 球をつぶして「おもちらしい」形にする（下が平らで、すそが少しふくらむ）
function mochiShapeVert(v) {
  let y = v.y;
  const bul = 1 + 0.13 * (1 - Math.abs(y)) * (y < 0.3 ? 1 : 0.6);
  y = y < 0 ? y * 0.6 : y * 0.9;
  if (y < -0.46) y = -0.46 + (y + 0.46) * 0.25;
  v.x *= bul; v.z *= bul; v.y = y;
}
function shapeGeo(g) {
  const p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); mochiShapeVert(v); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}
const MOCHI_BOTTOM = 0.47;
const G_MOCHI = shapeGeo(new THREE.SphereGeometry(1, 36, 26));
const G_MOCHI_LOW = shapeGeo(new THREE.SphereGeometry(1, 22, 16));
// 顔を貼る面（体の前側だけ）
const G_FACE = (() => {
  const g = new THREE.SphereGeometry(1.012, 14, 10, Math.PI / 2 - 0.62, 1.24, Math.PI / 2 - 0.66, 0.96);
  return shapeGeo(g);
})();
// トッピングのかかり（上にとろっと）
function coatGeo(seed, depth, bumpy) {
  const g = new THREE.SphereGeometry(1.035, 32, 20), p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const a = Math.atan2(v.z, v.x);
    const edge = depth + 0.12 * Math.sin(a * 5 + seed) + 0.07 * Math.sin(a * 9 + seed * 2) + (bumpy ? 0.05 * Math.sin(a * 17) : 0);
    if (v.y < edge) { const k = 0.96; v.y = edge; const r = Math.sqrt(Math.max(0, 1 - edge * edge)); const len = Math.hypot(v.x, v.z) || 1; v.x = v.x / len * r * k; v.z = v.z / len * r * k; }
    if (bumpy) { const n = 1 + 0.03 * Math.sin(v.x * 13 + seed) * Math.sin(v.z * 11) * Math.sin(v.y * 9); v.multiplyScalar(n); }
    mochiShapeVert(v); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
}

/* 表情（手描き風） 0ふつう 1まばたき 2にこ 3いたい 4ぐるぐる 5おこ 6ふんばり 7ぺしゃんこ */
const FACE_TEX = canvasTex(512, 256, (g) => {
  const cell = (i, fn) => { g.save(); g.translate((i % 4) * 128 + 64, Math.floor(i / 4) * 128 + 64); fn(); g.restore(); };
  g.lineCap = 'round'; g.lineJoin = 'round';
  const ink = '#2a1f1d';
  const blush = () => { g.fillStyle = 'rgba(255,120,140,.55)'; g.beginPath(); g.ellipse(-38, 14, 12, 7, 0, 0, TAU); g.ellipse(38, 14, 12, 7, 0, 0, TAU); g.fill(); };
  const eye = (x, y) => { g.fillStyle = ink; g.beginPath(); g.ellipse(x, y, 7.5, 10.5, 0, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 2.5, y - 4, 2.6, 0, TAU); g.fill(); };
  const mouth = (w = 8, d = 5, y = 14) => { g.strokeStyle = ink; g.lineWidth = 4; g.beginPath(); g.moveTo(-w, y); g.quadraticCurveTo(0, y + d * 2, w, y); g.stroke(); };
  cell(0, () => { blush(); eye(-22, -4); eye(22, -4); mouth(); });
  cell(1, () => { blush(); g.strokeStyle = ink; g.lineWidth = 5; g.beginPath(); g.moveTo(-30, -3); g.quadraticCurveTo(-22, 2, -14, -3); g.moveTo(14, -3); g.quadraticCurveTo(22, 2, 30, -3); g.stroke(); mouth(); });
  cell(2, () => { blush(); g.strokeStyle = ink; g.lineWidth = 5.5; g.beginPath(); g.moveTo(-31, -1); g.quadraticCurveTo(-22, -14, -13, -1); g.moveTo(13, -1); g.quadraticCurveTo(22, -14, 31, -1); g.stroke();
    g.fillStyle = '#7a2a2a'; g.beginPath(); g.moveTo(-11, 10); g.quadraticCurveTo(0, 30, 11, 10); g.closePath(); g.fill(); g.strokeStyle = ink; g.lineWidth = 3.5; g.stroke(); });
  cell(3, () => { blush(); g.strokeStyle = ink; g.lineWidth = 5.5; g.beginPath(); g.moveTo(-32, -12); g.lineTo(-15, -3); g.lineTo(-32, 6); g.moveTo(32, -12); g.lineTo(15, -3); g.lineTo(32, 6); g.stroke();
    g.lineWidth = 4; g.beginPath(); g.moveTo(-9, 18); g.lineTo(-4, 13); g.lineTo(0, 18); g.lineTo(4, 13); g.lineTo(9, 18); g.stroke(); });
  cell(4, () => { g.strokeStyle = ink; g.lineWidth = 3.5; for (const sx of [-22, 22]) { g.beginPath(); for (let a = 0; a < 12; a += 0.2) { const r = a * 1.1; g.lineTo(sx + Math.cos(a) * r, -4 + Math.sin(a) * r); } g.stroke(); }
    g.lineWidth = 4; g.beginPath(); g.moveTo(-10, 17); g.quadraticCurveTo(-5, 12, 0, 17); g.quadraticCurveTo(5, 22, 10, 17); g.stroke(); });
  cell(5, () => { blush(); eye(-21, 0); eye(21, 0); g.strokeStyle = ink; g.lineWidth = 5; g.beginPath(); g.moveTo(-34, -20); g.lineTo(-12, -11); g.moveTo(34, -20); g.lineTo(12, -11); g.stroke(); mouth(8, -3, 18); });
  cell(6, () => { blush(); g.strokeStyle = ink; g.lineWidth = 5; g.beginPath(); g.moveTo(-31, -10); g.lineTo(-15, -3); g.lineTo(-31, 3); g.moveTo(31, -10); g.lineTo(15, -3); g.lineTo(31, 3); g.stroke();
    g.fillStyle = '#7a2a2a'; g.beginPath(); g.ellipse(0, 16, 9, 6, 0, 0, TAU); g.fill(); g.lineWidth = 3; g.stroke(); });
  cell(7, () => { g.strokeStyle = ink; g.lineWidth = 5; g.beginPath(); g.moveTo(-30, 0); g.lineTo(-14, 0); g.moveTo(14, 0); g.lineTo(30, 0); g.stroke(); g.lineWidth = 4; g.beginPath(); g.ellipse(0, 15, 5, 4, 0, 0, TAU); g.stroke(); });
});
function faceMat() {
  const t = FACE_TEX.clone(); t.needsUpdate = true; t.repeat.set(0.25, 0.5);
  const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  m.userData.tex = t; setFace(m, 0); return m;
}
function setFace(mat, i) { const t = mat.userData.tex; t.offset.set((i % 4) * 0.25, 0.5 - Math.floor(i / 4) * 0.5); }

/* 着せかえの模様（球の展開図に描く） */
const skinTexCache = {};
function skinTex(s) {
  if (!s.pat || s.pat === 'none') return null;
  if (skinTexCache[s.id]) return skinTexCache[s.id];
  const base = hexToCss(s.c), c2 = hexToCss(s.c2 || 0);
  const r = rng(s.id.length * 977 + s.c);
  const t = canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const P = s.pat;
    const blob = (x, y, rx, ry, col, rot = 0) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU); g.fill(); g.beginPath(); g.ellipse(x + w, y, rx, ry, rot, 0, TAU); g.ellipse(x - w, y, rx, ry, rot, 0, TAU); g.fill(); };
    if (P === 'speck') for (let i = 0; i < 260; i++) blob(r() * w, 20 + r() * (h - 40), 2 + r() * 3, 1.5 + r() * 2, c2, r() * 3);
    if (P === 'beans') for (let i = 0; i < 26; i++) { const x = r() * w, y = 30 + r() * (h - 70); blob(x, y, 12, 9, c2, r() * 3); blob(x - 3, y - 3, 3, 2, 'rgba(255,255,255,.35)'); }
    if (P === 'band') { g.fillStyle = c2; g.fillRect(0, h * 0.42, w, h * 0.3); g.fillStyle = 'rgba(255,255,255,.08)'; for (let i = 0; i < 40; i++) g.fillRect(r() * w, h * 0.42 + r() * h * 0.3, 8, 2); }
    if (P === 'half') { g.fillStyle = c2; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w, h * 0.42); for (let x = w; x >= 0; x -= 16) g.lineTo(x, h * 0.42 + Math.sin(x * 0.05) * 6); g.fill(); }
    if (P === 'cap') { g.fillStyle = c2; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); for (let x = w; x >= 0; x -= 8) { const d = h * 0.3 + Math.max(0, Math.sin(x * 0.09) * 26) + Math.sin(x * 0.03) * 8; g.lineTo(x, d); } g.fill(); g.fillStyle = 'rgba(255,255,255,.35)'; for (let i = 0; i < 6; i++) blob(r() * w, h * 0.12, 18, 4, 'rgba(255,255,255,.3)'); }
    if (P === 'tri') { const cs = ['#f6a6bb', base, '#93bb5c']; for (let i = 0; i < 3; i++) { g.fillStyle = cs[i]; g.fillRect(0, h * (0.15 + i * 0.26), w, h * 0.26 + 1); } g.fillStyle = cs[0]; g.fillRect(0, 0, w, h * 0.15); g.fillStyle = cs[2]; g.fillRect(0, h * 0.93, w, h); }
    if (P === 'stripe') { g.strokeStyle = c2; g.lineWidth = 7; for (let i = 0; i < 12; i++) { const x = i * w / 12; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 10, h * 0.3, x - 10, h * 0.7, x, h); g.stroke(); } }
    if (P === 'dots') for (let i = 0; i < 34; i++) blob(r() * w, 24 + r() * (h - 48), 11, 11, c2);
    if (P === 'petal') for (let i = 0; i < 40; i++) { const x = r() * w, y = 20 + r() * (h - 40), a = r() * TAU; g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c2; g.beginPath(); g.moveTo(0, -11); g.quadraticCurveTo(9, -4, 0, 10); g.quadraticCurveTo(-9, -4, 0, -11); g.fill(); g.restore(); }
    if (P === 'zig') { g.strokeStyle = c2; g.lineWidth = 12; g.lineJoin = 'miter'; for (const y0 of [h * 0.33, h * 0.62]) { g.beginPath(); for (let x = -20; x <= w + 20; x += 32) g.lineTo(x, y0 + ((x / 32 | 0) % 2 ? -16 : 16)); g.stroke(); } }
    if (P === 'flame') { for (let i = 0; i < 18; i++) { const x = i * w / 18 + r() * 10; g.fillStyle = c2; g.beginPath(); g.moveTo(x - 16, h); g.quadraticCurveTo(x - 14, h * 0.55, x + r() * 10, h * (0.25 + r() * 0.2)); g.quadraticCurveTo(x + 14, h * 0.6, x + 16, h); g.fill(); } }
    if (P === 'stars') { for (let i = 0; i < 90; i++) blob(r() * w, r() * h, 1.6, 1.6, c2); g.fillStyle = c2; for (let i = 0; i < 14; i++) { const x = r() * w, y = 20 + r() * (h - 40); g.save(); g.translate(x, y); g.beginPath(); for (let k = 0; k < 10; k++) { const rr = k % 2 ? 3 : 8, a = k * Math.PI / 5; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.fill(); g.restore(); } }
    if (P === 'neon') { g.strokeStyle = c2; g.lineWidth = 6; for (const y of [0.3, 0.5, 0.7]) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, h * y + Math.sin(x * 0.05) * 8); g.stroke(); } }
    if (P === 'koi') { for (let i = 0; i < 9; i++) { const x = r() * w, y = 30 + r() * (h - 60); g.fillStyle = c2; g.beginPath(); for (let a = 0; a < TAU; a += 0.5) { const rr = 18 + r() * 14; g.lineTo(x + Math.cos(a) * rr * 1.4, y + Math.sin(a) * rr); } g.fill(); } for (let i = 0; i < 5; i++) blob(r() * w, 40 + r() * (h - 80), 8, 6, '#2a1f1d'); }
    if (P === 'daruma') { g.fillStyle = c2; g.beginPath(); g.ellipse(w * 0.25, h * 0.47, 62, 50, 0, 0, TAU); g.fill(); g.strokeStyle = '#f2c14e'; g.lineWidth = 6; g.beginPath(); g.ellipse(w * 0.75, h * 0.62, 50, 30, 0, 0, TAU); g.stroke(); g.fillStyle = '#f2c14e'; g.font = 'bold 40px serif'; g.textAlign = 'center'; g.fillText('福', w * 0.75, h * 0.69); }
    if (P === 'fuku') { g.fillStyle = c2; g.beginPath(); g.arc(w * 0.75, h * 0.5, 38, 0, TAU); g.fill(); g.fillStyle = '#fff6e8'; g.font = 'bold 48px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('福', w * 0.75, h * 0.52); }
    if (P === 'circle') { g.fillStyle = c2; g.beginPath(); g.arc(w * 0.75, h * 0.48, 46, 0, TAU); g.fill(); }
    if (P === 'burnt') { for (let i = 0; i < 16; i++) { const x = r() * w, y = h * (0.15 + r() * 0.5); const gr = g.createRadialGradient(x, y, 1, x, y, 22); gr.addColorStop(0, c2); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - 24, y - 24, 48, 48); } }
    if (P === 'gold') for (let i = 0; i < 60; i++) { g.save(); g.translate(r() * w, 20 + r() * (h - 40)); g.rotate(r() * 3); g.fillStyle = c2; g.fillRect(-5, -4, 4 + r() * 8, 3 + r() * 7); g.restore(); }
    if (P === 'rainbow') { const cs = ['#ff8a8a', '#ffc07a', '#fff08a', '#9be38a', '#8ad6ff', '#b59bff']; for (let i = 0; i < 6; i++) { g.fillStyle = cs[i]; g.fillRect(0, i * h / 6, w, h / 6 + 1); } }
    if (P === 'kobanMark') { g.strokeStyle = c2; g.lineWidth = 4; for (let i = 0; i < 8; i++) { const x = i * w / 8 + 32; g.beginPath(); g.moveTo(x, h * 0.25); g.lineTo(x, h * 0.75); g.stroke(); } }
  });
  if (s.pat === 'rainbow') { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
  skinTexCache[s.id] = t; return t;
}
function skinMaterial(s) {
  const tex = skinTex(s);
  const m = new THREE.MeshToonMaterial({ color: tex ? 0xffffff : s.c, gradientMap: GRAD, map: tex || null });
  if (s.fx === 'clear') { m.transparent = true; m.opacity = 0.74; }
  if (s.fx === 'slime') { m.transparent = true; m.opacity = 0.82; m.emissive = new THREE.Color(0x1a4a18); }
  if (s.fx === 'glow') { m.emissive = new THREE.Color(s.c2 || s.c); m.emissiveIntensity = 0.28; }
  if (s.fx === 'neon') { m.emissive = new THREE.Color(0xffffff); m.emissiveMap = tex; m.emissiveIntensity = 0.9; }
  if (s.fx === 'gold') { m.emissive = new THREE.Color(0x5a3a00); m.emissiveIntensity = 0.5; }
  if (s.fx === 'sparkle') { m.emissive = new THREE.Color(0x2a2000); }
  m.userData.base = m.color.clone(); m.userData.baseEm = m.emissive.clone();
  return m;
}
// ぷるぷるゆれる仕掛け（頂点シェーダーに追加）
function addWobble(mat, amp = 0.02) {
  mat.userData.wob = { uT: { value: 0 }, uA: { value: amp }, uD: { value: new V3(0, 0, 1) }, uDent: { value: 0 } };
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, mat.userData.wob);
    sh.vertexShader = 'uniform float uT; uniform float uA; uniform vec3 uD; uniform float uDent;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
       float w = sin(position.y*7.0 + uT*11.0) * sin(position.x*5.0 + uT*7.0) + sin(position.z*6.0 - uT*9.0)*0.5;
       transformed += normal * w * uA;
       float dd = max(0.0, dot(normalize(position), uD));
       transformed -= normal * pow(dd, 3.0) * uDent;`);
  };
  mat.customProgramCacheKey = () => 'wob';
  return mat;
}

/* ---------- アクセサリー ---------- */
function buildAcc(id, parent) {
  if (!id) return;
  const g = new THREE.Group(); parent.add(g);
  const leaf = (col, x, y, z, rx, ry, rz, s = 1) => { const m = sphM(0.5, M(col), x, y, z, g, 0.03, 12); m.scale.set(0.9 * s, 0.08 * s, 0.55 * s); m.rotation.set(rx, ry, rz); return m; };
  if (id === 'sakuraLeaf') { const l = leaf(0x6f9c3d, 0.15, 0.25, -0.62, -0.9, 0.2, 0.2, 1.4); l.scale.set(1.25, 0.08, 0.95); }
  if (id === 'kashiwa') { const l = leaf(0x4f7a2f, 0, 0.0, -0.72, -1.35, 0, 0, 1.9); l.scale.set(1.8, 0.07, 1.4); }
  if (id === 'kagami') { const t = mk(G_MOCHI_LOW, M(0xfff6e3), 0, 0.72, 0, g, 0.04); t.scale.setScalar(0.62); sphM(0.24, M(0xf5901e), 0, 1.15, 0, g, 0.03); leaf(0x4f8a2f, 0.1, 1.33, 0, 0, 0, 0.5, 0.5); }
  if (id === 'strawberry') { const s = mk(new THREE.ConeGeometry(0.32, 0.55, 14), M(0xe8344a), 0, 0.98, 0, g, 0.03); s.rotation.x = Math.PI; s.position.y = 1.0; const c = cylM(0.24, 0.05, 0.1, M(0x5a9c3a), 0, 1.3, 0, g); }
  if (id === 'skewer') { cylM(0.04, 0.04, 3.2, M(0xd9b27a), 0, 0.3, 0, g, 0.025, 8); }
  if (id === 'mitsuba') { leaf(0x4f9a3a, 0.2, 0.95, 0, 0, 0.4, 0.3, 0.5); leaf(0x4f9a3a, -0.15, 0.95, 0.1, 0, -0.8, -0.3, 0.5); const n = cylM(0.22, 0.22, 0.06, M(0xffffff), 0.05, 0.9, -0.1, g, 0.02); n.rotation.z = 0.3; }
  if (id === 'hachimaki') { const b = mk(new THREE.TorusGeometry(0.9, 0.08, 6, 26), M(0xffffff), 0, 0.42, 0, g, 0.02); b.rotation.x = Math.PI / 2; b.scale.set(1.04, 1.04, 1); const k = sphM(0.13, M(0xffffff), 0, 0.42, -0.94, g, 0.02, 8); const r = sphM(0.12, M(0xe2412f), 0, 0.62, 0.86, g, 0.02, 8); r.scale.set(1.8, 0.8, 0.4); }
  if (id === 'yuzuLeaf') { leaf(0x4f8a2f, 0.05, 0.93, 0, 0, 0.3, 0.35, 0.6); cylM(0.04, 0.04, 0.2, M(0x6a4a2a), 0, 0.9, 0, g); }
  if (id === 'usagi') { for (const sx of [-1, 1]) { const e = sphM(0.5, M(0xfffdf8), 0.32 * sx, 1.15, -0.1, g, 0.03, 12); e.scale.set(0.3, 1, 0.2); e.rotation.z = -0.25 * sx; const ei = sphM(0.5, M(0xf7b4c8), 0.32 * sx, 1.15, -0.02, g, false, 10); ei.scale.set(0.16, 0.75, 0.12); ei.rotation.z = -0.25 * sx; } }
  if (id === 'oniHorns') { for (const sx of [-1, 1]) { const h = mk(new THREE.ConeGeometry(0.15, 0.45, 10), M(0xf2c14e), 0.38 * sx, 0.95, 0.05, g, 0.03); h.rotation.z = -0.35 * sx; } }
  if (id === 'catEars') { for (const sx of [-1, 1]) { const h = mk(new THREE.ConeGeometry(0.26, 0.38, 4), M(0xfffaf0), 0.48 * sx, 0.86, 0, g, 0.03); h.rotation.z = -0.45 * sx; h.rotation.y = Math.PI / 4; } const b = sphM(0.1, M(0xf2c14e), 0, 0.15, 0.97, g, 0.02, 8); }
  if (id === 'foxMask') { const m = sphM(0.5, M(0xffffff), 0.55, 0.55, 0.45, g, 0.03, 12); m.scale.set(0.6, 0.6, 0.3); m.rotation.set(0, 0.8, 0.4); for (const sx of [-1, 1]) { const e = mk(new THREE.ConeGeometry(0.1, 0.24, 4), M(0xe2412f), 0.55 + 0.14 * sx, 0.86, 0.45, g); } }
  if (id === 'tenguNose') { const n = mk(new THREE.ConeGeometry(0.13, 0.7, 10), M(0xc8322a), 0, 0.05, 1.15, g, 0.03); n.rotation.x = Math.PI / 2; const h = cylM(0.2, 0.25, 0.22, M(0x2a1f1d), 0, 0.9, 0.1, g, 0.02, 6); }
  if (id === 'crown') { const c = cylM(0.4, 0.34, 0.26, M(0xf2c14e, { em: 0x5a3a00 }), 0, 0.92, 0, g, 0.03, 8); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; sphM(0.07, M(0xe2412f), Math.cos(a) * 0.4, 1.08, Math.sin(a) * 0.4, g, false, 6); } }
  return g;
}

/* ---------- 杵 ---------- */
function buildKine(k) {
  const g = new THREE.Group();
  const hm = M(k.c, k.fx === 'gold' ? { em: 0x4a3000 } : {}), em = k.fx === 'neon' ? M(k.c2, { em: k.c2, ei: 1.2 }) : M(k.c2, k.fx === 'gold' ? { em: 0x5a3a00 } : {});
  const sc = k.sc;
  cylM(0.07, 0.075, 1.35, hm, 0, 0.55, 0, g, 0.03, 8); // 柄
  const head = new THREE.Group(); head.position.y = 1.25; g.add(head);
  const S = k.shape;
  if (S === 'barrel') { const h = cylM(0.29 * sc, 0.29 * sc, 0.78 * sc, em, 0, 0, 0, head, 0.04, 16); h.rotation.z = Math.PI / 2; for (const x of [-0.27, 0.27]) { const b = cylM(0.305 * sc, 0.305 * sc, 0.07 * sc, M(0x6a4428), x * sc, 0, 0, head, false, 16); b.rotation.z = Math.PI / 2; } }
  if (S === 'bamboo') { const h = cylM(0.24, 0.24, 0.9, em, 0, 0, 0, head, 0.04, 12); h.rotation.z = Math.PI / 2; for (const x of [-0.2, 0.25]) { const b = cylM(0.26, 0.26, 0.05, M(0x6f9c3d), x, 0, 0, head, false, 12); b.rotation.z = Math.PI / 2; } }
  if (S === 'paddle') { const p = sphM(0.32, em, 0, 0.1, 0, head, 0.03, 14); p.scale.set(1, 1.3, 0.22); }
  if (S === 'radish') { const r = mk(new THREE.ConeGeometry(0.26, 1.1, 12), em, 0, 0, 0, head, 0.03); r.rotation.z = -Math.PI / 2; for (let i = 0; i < 3; i++) { const l = sphM(0.3, M(0x5f9c3a), -0.7, 0.1 * (i - 1), 0, head, 0.02, 8); l.scale.set(0.9, 0.15, 0.3); l.rotation.z = (i - 1) * 0.5; } }
  if (S === 'leek') { const r = cylM(0.13, 0.13, 1.4, em, 0, 0.3, 0, head, 0.03, 10); const w = cylM(0.14, 0.13, 0.5, M(0xf3f4e8), 0, -0.35, 0, head, false, 10); }
  if (S === 'hagoita') { boxM(0.5, 0.9, 0.06, em, 0, 0.2, 0, head, 0.03); sphM(0.12, M(0xe2412f), 0, 0.3, 0.05, head, false, 8); }
  if (S === 'fan') { const f = mk(new THREE.CircleGeometry(0.6, 16, 0, Math.PI), M(k.c2, { side: THREE.DoubleSide }), 0, -0.15, 0, head); outline(f, 0.03); }
  if (S === 'broom') { const b = mk(new THREE.ConeGeometry(0.32, 0.8, 10), em, 0, 0.2, 0, head, 0.03); b.rotation.z = Math.PI; }
  if (S === 'fish') { const f = sphM(0.35, em, 0, 0.05, 0, head, 0.04, 14); f.scale.set(1.5, 0.85, 0.5); const t = mk(new THREE.ConeGeometry(0.25, 0.35, 4), em, -0.6, 0.05, 0, head, 0.03); t.rotation.z = -Math.PI / 2; sphM(0.06, M(0x2a1f1d), 0.36, 0.13, 0.13, head, false, 6); }
  if (S === 'piko') { const h = cylM(0.3 * sc, 0.3 * sc, 0.6 * sc, em, 0, 0, 0, head, 0.04, 16); h.rotation.z = Math.PI / 2; for (const x of [-0.33, 0.33]) { const b = cylM(0.32 * sc, 0.32 * sc, 0.1, M(0xf2c14e), x * sc, 0, 0, head, false, 16); b.rotation.z = Math.PI / 2; } }
  if (S === 'branch') { for (let i = 0; i < 7; i++) sphM(0.12, em, rand(-0.3, 0.3), rand(-0.2, 0.5), rand(-0.2, 0.2), head, 0.02, 8); cylM(0.04, 0.05, 0.8, M(0x5a3b2a), 0.1, 0.1, 0, head); }
  if (S === 'club') { const h = cylM(0.26, 0.18, 1.2, em, 0, 0.2, 0, head, 0.04, 12); for (let i = 0; i < 12; i++) { const a = i / 6 * TAU, y = (i % 2 ? 0.0 : 0.4); const s = mk(new THREE.ConeGeometry(0.06, 0.18, 5), M(0xc8c8d0), Math.cos(a) * 0.24, y, Math.sin(a) * 0.24, head); s.rotation.z = -Math.cos(a) * 1.5; s.rotation.x = Math.sin(a) * 1.5; } }
  g.userData.head = head;
  return g;
}

/* ---------- 影（まるい落ち影） ---------- */
const SHADOW_TEX = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(30,20,30,.55)'); gr.addColorStop(0.6, 'rgba(30,20,30,.32)'); gr.addColorStop(1, 'rgba(30,20,30,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
const SHADOW_MAT = new THREE.MeshBasicMaterial({ map: SHADOW_TEX, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
const G_SHADOW = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/* ---------- 粒子 ---------- */
const PART = { sys: [], mats: [] };
const PART_TEX = canvasTex(128, 128, (g) => {
  // 0:まる 1:星 2:花びら 3:かけら
  let gr = g.createRadialGradient(32, 32, 0, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#fff'; g.save(); g.translate(96, 32); g.beginPath(); for (let k = 0; k < 8; k++) { const rr = k % 2 ? 8 : 28, a = k * Math.PI / 4; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.fill(); g.restore();
  g.save(); g.translate(32, 96); g.beginPath(); g.moveTo(0, -24); g.bezierCurveTo(20, -14, 14, 16, 0, 24); g.bezierCurveTo(-14, 16, -20, -14, 0, -24); g.fill(); g.restore();
  g.save(); g.translate(96, 96); g.rotate(0.3); g.fillRect(-18, -12, 36, 24); g.restore();
});
PART_TEX.colorSpace = THREE.NoColorSpace;
function makePartSys(n, additive) {
  const geo = new THREE.BufferGeometry();
  const P = { n, pos: new Float32Array(n * 3), col: new Float32Array(n * 3), size: new Float32Array(n), alpha: new Float32Array(n), kind: new Float32Array(n), rot: new Float32Array(n),
    vel: new Float32Array(n * 3), life: new Float32Array(n), max: new Float32Array(n), s0: new Float32Array(n), s1: new Float32Array(n), grav: new Float32Array(n), drag: new Float32Array(n), spin: new Float32Array(n), cursor: 0 };
  geo.setAttribute('position', new THREE.BufferAttribute(P.pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(P.col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('size', new THREE.BufferAttribute(P.size, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('alpha', new THREE.BufferAttribute(P.alpha, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('kind', new THREE.BufferAttribute(P.kind, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('rot', new THREE.BufferAttribute(P.rot, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTex: { value: PART_TEX }, uScale: { value: 600 } },
    vertexShader: `attribute float size; attribute float alpha; attribute float kind; attribute float rot; attribute vec3 color;
      varying float vA; varying float vK; varying float vR; varying vec3 vC;
      uniform float uScale;
      void main(){ vA=alpha; vK=kind; vR=rot; vC=color; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize = size*uScale/max(0.1,-mv.z); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform sampler2D uTex; varying float vA; varying float vK; varying float vR; varying vec3 vC;
      void main(){ if(vA<=0.003) discard; vec2 p=gl_PointCoord-0.5; float c=cos(vR), s=sin(vR); p=vec2(c*p.x-s*p.y, s*p.x+c*p.y)+0.5;
        if(p.x<0.0||p.y<0.0||p.x>1.0||p.y>1.0) discard;
        vec2 cell=vec2(mod(vK,2.0), floor(vK/2.0)); vec4 t=texture2D(uTex,(p+cell)*0.5); gl_FragColor=vec4(vC, t.a*vA); }`,
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 5;
  P.geo = geo; P.pts = pts; P.mat = mat;
  PART.mats.push(mat); PART.sys.push(P);
  return P;
}
let PN, PA;
function initParticles() { PN = makePartSys(1400, false); PA = makePartSys(900, true); scene.add(PN.pts); scene.add(PA.pts); onResize(); }
const _c = new THREE.Color();
function spawnP(P, x, y, z, vx, vy, vz, life, s0, s1, color, kind = 0, grav = 0, drag = 0, spin = 0) {
  const i = P.cursor; P.cursor = (P.cursor + 1) % P.n;
  P.pos[i * 3] = x; P.pos[i * 3 + 1] = y; P.pos[i * 3 + 2] = z;
  P.vel[i * 3] = vx; P.vel[i * 3 + 1] = vy; P.vel[i * 3 + 2] = vz;
  P.life[i] = life; P.max[i] = life; P.s0[i] = s0; P.s1[i] = s1; P.grav[i] = grav; P.drag[i] = drag; P.kind[i] = kind; P.spin[i] = spin; P.rot[i] = Math.random() * TAU;
  _c.set(color); P.col[i * 3] = _c.r; P.col[i * 3 + 1] = _c.g; P.col[i * 3 + 2] = _c.b; P.alpha[i] = 1; P.size[i] = s0;
}
function updateParticles(dt) {
  for (const P of PART.sys) {
    for (let i = 0; i < P.n; i++) {
      if (P.life[i] <= 0) { if (P.alpha[i] !== 0) { P.alpha[i] = 0; } continue; }
      P.life[i] -= dt; const t = 1 - P.life[i] / P.max[i];
      const d = Math.exp(-P.drag[i] * dt);
      P.vel[i * 3] *= d; P.vel[i * 3 + 1] = P.vel[i * 3 + 1] * d - P.grav[i] * dt; P.vel[i * 3 + 2] *= d;
      P.pos[i * 3] += P.vel[i * 3] * dt; P.pos[i * 3 + 1] += P.vel[i * 3 + 1] * dt; P.pos[i * 3 + 2] += P.vel[i * 3 + 2] * dt;
      P.size[i] = lerp(P.s0[i], P.s1[i], t); P.alpha[i] = t < 0.1 ? t * 10 : 1 - Math.pow(Math.max(0, (t - 0.45) / 0.55), 1.6);
      P.rot[i] += P.spin[i] * dt;
    }
    for (const k of ['position', 'size', 'alpha', 'rot', 'color', 'kind']) P.geo.attributes[k].needsUpdate = true;
  }
}
function clearParticles() { for (const P of PART.sys) { P.life.fill(0); P.alpha.fill(0); } }
// よく使う演出
const FX = {
  puff(x, y, z, n = 8, col = 0xfffaf0, sp = 3, size = 0.8) { for (let i = 0; i < n; i++) { const a = rand(0, TAU); spawnP(PN, x, y + 0.2, z, Math.cos(a) * sp * rand(0.5, 1), rand(0.5, 2), Math.sin(a) * sp * rand(0.5, 1), rand(0.35, 0.6), size * rand(0.6, 1), size * 1.8, col, 0, -1, 3); } },
  dust(x, y, z, col = 0xd8c8b0) { for (let i = 0; i < 3; i++) spawnP(PN, x + rand(-0.3, 0.3), y + 0.15, z + rand(-0.3, 0.3), rand(-0.6, 0.6), rand(0.3, 1), rand(-0.6, 0.6), 0.45, 0.45, 0.9, col, 0, 0, 2); },
  spark(x, y, z, n = 10, col = 0xffd25a, sp = 9) { for (let i = 0; i < n; i++) { const a = rand(0, TAU), b = rand(-0.5, 1.2); spawnP(PA, x, y, z, Math.cos(a) * Math.cos(b) * sp, Math.sin(b) * sp, Math.sin(a) * Math.cos(b) * sp, rand(0.18, 0.35), rand(0.35, 0.6), 0.05, col, 1, 6, 4, rand(-8, 8)); } },
  hitStar(x, y, z, p) { const n = 6 + Math.round(p * 12); FX.spark(x, y, z, n, p > 0.6 ? 0xffe27a : 0xfff4d0, 7 + p * 9); for (let i = 0; i < 3 + p * 5; i++) spawnP(PN, x, y, z, rand(-4, 4), rand(-2, 5), rand(-4, 4), 0.4, 0.5, 0.1, 0xfffaf0, 3, 14, 1, rand(-10, 10)); },
  petals(x, y, z, n = 10, col = 0xf7b4c8, sp = 4) { for (let i = 0; i < n; i++) spawnP(PN, x, y, z, rand(-sp, sp), rand(1, sp * 1.4), rand(-sp, sp), rand(1, 1.8), 0.45, 0.35, col, 2, 3, 1.2, rand(-5, 5)); },
  confetti(x, y, z, n = 30) { const cs = [0xe2412f, 0xf2b443, 0xffffff, 0x6f9c3d, 0xf4a3b6, 0x2f6fd0]; for (let i = 0; i < n; i++) spawnP(PN, x, y, z, rand(-9, 9), rand(6, 16), rand(-9, 9), rand(1.4, 2.4), 0.4, 0.35, pick(cs), Math.random() < 0.5 ? 3 : 2, 9, 1.2, rand(-12, 12)); },
  fire(x, y, z, n = 2, sc = 1) { for (let i = 0; i < n; i++) spawnP(PA, x + rand(-0.3, 0.3) * sc, y, z + rand(-0.3, 0.3) * sc, rand(-0.5, 0.5), rand(2, 4), rand(-0.5, 0.5), rand(0.3, 0.55), 0.8 * sc, 0.1, pick([0xff7a2a, 0xffb02a, 0xff5020]), 0, -2, 1); },
  steam(x, y, z) { spawnP(PN, x + rand(-0.4, 0.4), y, z + rand(-0.4, 0.4), rand(-0.3, 0.3), rand(1, 2), rand(-0.3, 0.3), rand(0.8, 1.4), 0.6, 1.6, 0xffffff, 0, -0.5, 0.5); },
  ice(x, y, z, n = 12) { for (let i = 0; i < n; i++) spawnP(PA, x, y, z, rand(-5, 5), rand(0, 6), rand(-5, 5), rand(0.4, 0.8), 0.45, 0.1, pick([0xbfefff, 0xffffff, 0x8fd8ff]), 3, 8, 1, rand(-6, 6)); },
  trail(x, y, z, col, s = 0.7) { spawnP(PN, x, y, z, 0, 0, 0, 0.35, s, 0.1, col, 0, 0, 0); },
  starTrail(x, y, z, col = 0xfff0a0) { spawnP(PA, x, y, z, rand(-1, 1), rand(-1, 1), rand(-1, 1), 0.4, 0.6, 0.1, col, 1, 0, 1, rand(-4, 4)); },
  snowfall(x, y, z) { spawnP(PN, x, y, z, rand(-0.5, 0.5), -rand(1, 2), rand(-0.5, 0.5), 6, 0.22, 0.2, 0xffffff, 0, 0, 0); },
};

/* 輪っか（衝撃波など） */
const RINGS = [];
const G_RING = new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2);
function ring(x, y, z, r0, r1, life, color, o = {}) {
  let R0 = RINGS.find(r => !r.on);
  if (!R0) { if (RINGS.length > 30) return; const m = new THREE.Mesh(G_RING, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.renderOrder = 4; scene.add(m); R0 = { m }; RINGS.push(R0); }
  Object.assign(R0, { on: true, t: 0, life, r0, r1, o }); R0.m.visible = true; R0.m.material.color.set(color); R0.m.position.set(x, y, z);
  R0.m.material.blending = o.add ? THREE.AdditiveBlending : THREE.NormalBlending;
  R0.m.rotation.set(o.rx || 0, 0, o.rz || 0);
}
function updateRings(dt) {
  for (const r of RINGS) {
    if (!r.on) continue; r.t += dt; const t = r.t / r.life;
    if (t >= 1) { r.on = false; r.m.visible = false; continue; }
    const e = 1 - Math.pow(1 - t, 3); r.m.scale.setScalar(lerp(r.r0, r.r1, e)); r.m.material.opacity = (1 - t) * (r.o.op || 0.9);
  }
}
/* ふっとび（KO）の光の柱 */
const BEAMS = [];
const G_BEAM = new THREE.CylinderGeometry(0.2, 1.6, 1, 16, 1, true).translate(0, 0.5, 0);
function koBeam(pos, dir, color) {
  let B = BEAMS.find(b => !b.on);
  if (!B) { const m = new THREE.Mesh(G_BEAM, new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); scene.add(m); B = { m }; BEAMS.push(B); }
  B.on = true; B.t = 0; B.m.visible = true; B.m.material.color.set(color); B.m.position.copy(pos);
  B.m.quaternion.setFromUnitVectors(new V3(0, 1, 0), dir.clone().negate().normalize());
}
function updateBeams(dt) {
  for (const b of BEAMS) { if (!b.on) continue; b.t += dt; const t = b.t / 1.1; if (t >= 1) { b.on = false; b.m.visible = false; continue; } b.m.scale.set(1 + t * 3, 40, 1 + t * 3); b.m.material.opacity = (1 - t) * 0.85; }
}

/* ---------- 画面上の文字 ---------- */
const FT = [];
const fxLayer = $('fxLayer');
const _p = new V3();
function worldToScreen(v, out) { _p.copy(v).project(camera); out.x = (_p.x * 0.5 + 0.5) * innerWidth; out.y = (-_p.y * 0.5 + 0.5) * innerHeight; out.z = _p.z; return out; }
function floatText(text, pos, o = {}) {
  let F = FT.find(f => !f.on);
  if (!F) { if (FT.length > 40) return; const el = document.createElement('div'); el.className = 'ft'; fxLayer.appendChild(el); F = { el, pos: new V3(), s: {} }; FT.push(F); }
  F.on = true; F.t = 0; F.life = o.life || 0.9; F.pos.copy(pos); F.rise = o.rise == null ? 1.6 : o.rise; F.size = o.size || 30; F.rot = o.rot == null ? rand(-12, 12) : o.rot;
  F.el.textContent = text; F.el.style.color = o.color || '#fff'; F.el.style.fontSize = F.size + 'px'; F.el.style.display = 'block';
  F.el.style.webkitTextStroke = (o.stroke || Math.max(4, F.size * 0.16)) + 'px #2a1f1d';
}
function updateFloatTexts(dt) {
  for (const F of FT) {
    if (!F.on) continue; F.t += dt; const t = F.t / F.life;
    if (t >= 1) { F.on = false; F.el.style.display = 'none'; continue; }
    F.pos.y += F.rise * dt * (1 - t);
    worldToScreen(F.pos, F.s);
    if (F.s.z > 1) { F.el.style.opacity = 0; continue; }
    const pop = t < 0.15 ? easeOutBack(t / 0.15) : 1;
    const sc = pop * (t > 0.75 ? 1 - (t - 0.75) * 1.5 : 1);
    F.el.style.opacity = t > 0.7 ? (1 - t) / 0.3 : 1;
    F.el.style.transform = `translate(${F.s.x}px,${F.s.y}px) translate(-50%,-50%) rotate(${F.rot}deg) scale(${sc})`;
  }
}
function clearFloatTexts() { for (const F of FT) { F.on = false; F.el.style.display = 'none'; } }
function addShake(a) { R.shake = Math.min(1.6, R.shake + a * (save.opt.shake ?? 1)); }
function flash(a = 0.5, col = '#fff') { const f = $('flash'); f.style.transition = 'none'; f.style.background = col; f.style.opacity = a; requestAnimationFrame(() => { f.style.transition = 'opacity .35s'; f.style.opacity = 0; }); }

/* ---------- 空と遠景 ---------- */
function skyMat(top, mid, bot) {
  return new THREE.ShaderMaterial({
    uniforms: { cT: { value: new THREE.Color(top) }, cM: { value: new THREE.Color(mid) }, cB: { value: new THREE.Color(bot) } },
    vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 cT; uniform vec3 cM; uniform vec3 cB; varying vec3 vP; void main(){ float h=vP.y; vec3 c = h>0.0 ? mix(cM,cT,smoothstep(0.0,0.55,h)) : mix(cM,cB,smoothstep(0.0,0.3,-h)); gl_FragColor=vec4(c,1.0); }',
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
}
// 瑞雲（日本の雲の模様）
function cloudTex(col, line) {
  return canvasTex(512, 200, (g) => {
    g.fillStyle = col; g.strokeStyle = line; g.lineWidth = 7;
    const puffs = [[110, 130, 70], [190, 100, 80], [280, 110, 74], [360, 130, 64], [420, 150, 46], [60, 155, 44]];
    g.beginPath(); for (const [x, y, r] of puffs) { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); } g.fill();
    g.fillRect(40, 150, 420, 40);
    g.beginPath(); for (const [x, y, r] of puffs) { g.moveTo(x + r * 0.55, y); g.arc(x, y, r * 0.55, 0, Math.PI * 1.4); } g.stroke();
    g.beginPath(); g.moveTo(20, 188); g.lineTo(492, 188); g.stroke();
  });
}
function buildSky(theme) {
  const g = new THREE.Group();
  const P = {
    morning: [0x5aa8e8, 0xffe0bc, 0xe8b890, 0xfff2d8, 0x6a7fa8, 0xf4f0f8],
    gold: [0x3a4a8a, 0xffb36a, 0xd98a5a, 0xfff0c8, 0x6a4a6a, 0xffd8a0],
    night: [0x0e1430, 0x3a4a80, 0x2a2a48, 0xdfe8ff, 0x1a1f3a, 0x9fb0e0],
    room: [0x8a6a4a, 0xd8b890, 0x8a6a4a, 0xffe8c8, 0x6a5040, 0xffe0b0],
    sunset: [0x3a3a7a, 0xff8a5a, 0xc85a4a, 0xffd0a8, 0x5a2a3a, 0xffb090],
    sky: [0x2f6fd8, 0xbfe4ff, 0x9fc8f0, 0xffffff, 0x8fb0d8, 0xffffff],
  }[theme];
  const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), skyMat(P[0], P[1], P[2])); sky.renderOrder = -10; g.add(sky);
  scene.fog = new THREE.Fog(P[1], 90, 520);
  hemi.color.set(P[3]); hemi.groundColor.set(P[4]); sun.color.set(P[5]);
  hemi.intensity = theme === 'night' ? 1.25 : 1.6; sun.intensity = theme === 'night' ? 1.4 : 2.4;
  if (theme === 'room') return g;
  // 遠くまで続く地面（空の下側が見えて壁のように見えないように）
  const gc = { morning: 0x8fbf62, gold: 0xc9a45a, night: 0x2c3866, sunset: 0x7a4a5a, sky: 0xd8ecff }[theme];
  const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 48).rotateX(-Math.PI / 2), M(gc)); ground.position.y = theme === 'sky' ? -140 : -46; g.add(ground);
  if (theme === 'morning' || theme === 'gold' || theme === 'sunset') {
    const hc = mixHex(gc, P[1], 0.35);
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + rand(-0.2, 0.2), d = rand(230, 330); const h = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, Math.PI / 2), M(hc)); h.scale.set(rand(50, 90), rand(18, 40), rand(40, 70)); h.position.set(Math.cos(a) * d, -46, Math.sin(a) * d); g.add(h); }
  }
  // 日（月）
  const sunC = canvasTex(256, 256, (c) => { const gr = c.createRadialGradient(128, 128, 30, 128, 128, 128); const col = theme === 'night' ? '255,250,220' : theme === 'sunset' ? '255,210,150' : '255,245,210'; gr.addColorStop(0, `rgba(${col},1)`); gr.addColorStop(0.42, `rgba(${col},1)`); gr.addColorStop(0.46, `rgba(${col},.35)`); gr.addColorStop(1, `rgba(${col},0)`); c.fillStyle = gr; c.fillRect(0, 0, 256, 256); });
  const sunS = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunC, fog: false, depthWrite: false, color: theme === 'sunset' ? 0xff7a50 : 0xffffff })); sunS.scale.set(140, 140, 1);
  sunS.position.set(theme === 'sunset' ? 80 : -150, theme === 'sunset' ? 30 : 140, -520); g.add(sunS);
  // 富士山
  const fuji = new THREE.Group(); fuji.position.set(60, -40, -480); g.add(fuji);
  const fc = theme === 'night' ? 0x2a3560 : theme === 'sunset' ? 0x5a3a6a : theme === 'gold' ? 0x6a5a8a : 0x5f7cb8;
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(18, 190, 150, 28, 1, true), basic(fc, { fog: false })); cone.position.y = 75; fuji.add(cone);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(18, 62, 52, 28, 1), basic(theme === 'night' ? 0xc8d4ff : 0xffffff, { fog: false })); cap.position.y = 124; fuji.add(cap);
  // 雲
  const ct = cloudTex(theme === 'night' ? '#4a5a9a' : theme === 'sunset' ? '#ffc4a0' : theme === 'gold' ? '#ffe2b0' : '#ffffff', theme === 'night' ? '#2a3368' : theme === 'sunset' ? '#c8604a' : theme === 'gold' ? '#d9905a' : '#9fc0e8');
  const cm = new THREE.SpriteMaterial({ map: ct, fog: false, depthWrite: false });
  for (let i = 0; i < 9; i++) { const s = new THREE.Sprite(cm); const sc = rand(60, 120); s.scale.set(sc, sc * 0.39, 1); s.position.set(rand(-420, 420), rand(20, 150), rand(-560, -380)); g.add(s); }
  if (theme === 'night') { // 星
    const n = 300, pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const a = rand(0, TAU), e = rand(0.1, 1.4); pos[i * 3] = Math.cos(a) * Math.cos(e) * 600; pos[i * 3 + 1] = Math.sin(e) * 600; pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * 600; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, fog: false })));
  }
  return g;
}
