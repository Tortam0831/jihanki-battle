/* ===================================================================
   renderer, toon materials, outlines, geometry builder, sky, snowfall
   =================================================================== */
const R = {
  renderer: null, scene: null, camera: null, sun: null, hemi: null, clock: 0,
  pixelRatio: 1, dynScale: 1, frameMs: 16, sky: null, snow: null, fog: null,
  matToon: null, matChar: null, matOutline: null, matGlow: null, gradient: null,
};
const OUTLINE_COLOR = 0x1b2340;

function makeGradient(steps) {
  const data = new Uint8Array(steps.length * 4);
  steps.forEach((v, i) => { const c = Math.round(v * 255); data.set([c, c, c, 255], i * 4); });
  const t = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  t.minFilter = THREE.NearestFilter; t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

/* outline material: inverted hull extruded along 'ofs' attribute */
function makeOutlineMat(width, color = OUTLINE_COLOR) {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, fog: true });
  m.userData.width = { value: width };
  m.onBeforeCompile = sh => {
    sh.uniforms.oWidth = m.userData.width;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 ofs;\nuniform float oWidth;')
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position) + ofs * oWidth;');
  };
  m.customProgramCacheKey = () => 'outline';
  return m;
}
/* toon with optional rim light */
function makeToonMat(opts = {}) {
  const rim = opts.rim; delete opts.rim;
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: R.gradient, ...opts });
  if (rim) {
    m.onBeforeCompile = sh => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>',
        `#include <dithering_fragment>
        { vec3 vd = normalize(vViewPosition); float rim = 1.0 - clamp(dot(normalize(vNormal), -vd), 0.0, 1.0);
          rim = smoothstep(0.62, 0.78, rim); gl_FragColor.rgb += rim * 0.22 * vec3(0.85,0.93,1.0); }`);
    };
    m.customProgramCacheKey = () => 'toonrim';
  }
  return m;
}

const _colCache = new Map();
/* ---------------- geometry builder (vertex colors + outline offsets) ---------------- */
class GB {
  constructor() { this.p = []; this.n = []; this.c = []; this.o = []; }
  get count() { return this.p.length / 3; }
  _col(hex) { let c = _colCache.get(hex); if (!c) { const k = new THREE.Color(hex); c = [k.r, k.g, k.b]; _colCache.set(hex, c); } return c; }
  /* push a triangle with flat normal */
  tri(a, b, c, col, oa, ob, oc) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    this.p.push(...a, ...b, ...c); this.n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    this.c.push(...col, ...col, ...col); this.o.push(...oa, ...ob, ...oc);
  }
  /* add an arbitrary THREE geometry with transform matrix, color, and outline mode */
  addGeo(geo, mat4, hex, mode = 'normal', center = null) {
    const pos = geo.attributes.position, nor = geo.attributes.normal;
    const col = Array.isArray(hex) ? null : this._col(hex);
    const v = _gbV, o = _gbO, nv = _gbN;
    const rot = _gbR.extractRotation(mat4), nm = _gbM3.getNormalMatrix(mat4);
    const cx = center ? center.x : 0, cy = center ? center.y : 0, cz = center ? center.z : 0;
    const P = this.p, N = this.n, C = this.c, O = this.o;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const lx = v.x - cx, ly = v.y - cy, lz = v.z - cz;
      if (mode === 'box') { o.set(Math.sign(lx), Math.sign(ly), Math.sign(lz)).applyMatrix4(rot); }
      else {
        if (mode === 'radial') { const l = Math.hypot(lx, lz) || 1, ny = nor.getY(i); o.set(lx / l, Math.abs(ny) > 0.9 ? Math.sign(ny) : 0, lz / l); }
        else if (mode === 'sphere') { const l = Math.hypot(lx, ly, lz) || 1; o.set(lx / l, ly / l, lz / l); }
        else if (mode === 'none') o.set(0, 0, 0);
        else o.set(nor.getX(i), nor.getY(i), nor.getZ(i));
        o.applyMatrix3(nm); const l = o.length(); if (l > 1e-6) o.multiplyScalar(1 / l);
      }
      v.applyMatrix4(mat4);
      P.push(v.x, v.y, v.z);
      nv.set(nor.getX(i), nor.getY(i), nor.getZ(i)).applyMatrix3(nm).normalize();
      N.push(nv.x, nv.y, nv.z);
      O.push(o.x, o.y, o.z);
      if (col) C.push(col[0], col[1], col[2]);
      else { const cc = this._col(hex[Math.floor(i / 3) % hex.length]); C.push(cc[0], cc[1], cc[2]); }
    }
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('ofs', new THREE.Float32BufferAttribute(this.o, 3));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
const _gbV = new THREE.Vector3(), _gbO = new THREE.Vector3(), _gbN = new THREE.Vector3(), _gbR = new THREE.Matrix4(), _gbM3 = new THREE.Matrix3();
function flipTris(a) { const o = a.slice(); for (let i = 0; i < o.length; i += 9) for (let k = 0; k < 3; k++) { const t = o[i + 3 + k]; o[i + 3 + k] = o[i + 6 + k]; o[i + 6 + k] = t; } return o; }
/* shared unit geometries */
const UG = {};
function initUnitGeos() {
  UG.box = new THREE.BoxGeometry(1, 1, 1);
  UG.cyl6 = new THREE.CylinderGeometry(0.5, 0.5, 1, 6);
  UG.cyl8 = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  UG.cyl12 = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
  UG.cyl16 = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
  UG.cone8 = new THREE.ConeGeometry(0.5, 1, 8);
  UG.cone12 = new THREE.ConeGeometry(0.5, 1, 12);
  UG.cone6 = new THREE.ConeGeometry(0.5, 1, 6);
  UG.sph = new THREE.IcosahedronGeometry(0.5, 1);
  UG.sph2 = new THREE.IcosahedronGeometry(0.5, 2);
  UG.sphLow = new THREE.IcosahedronGeometry(0.5, 0);
  UG.dome = new THREE.SphereGeometry(0.5, 12, 6, 0, TAU, 0, Math.PI / 2);
  UG.torus = new THREE.TorusGeometry(0.5, 0.12, 6, 14);
  // gable roof prism: base 1x1 at y=0, ridge along x at y=1
  const pr = new THREE.BufferGeometry();
  const P = [
    -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 1, 0, -0.5, 0, -0.5, 0.5, 1, 0, -0.5, 1, 0,     // slope -z
    -0.5, 0, 0.5, -0.5, 1, 0, 0.5, 1, 0, -0.5, 0, 0.5, 0.5, 1, 0, 0.5, 0, 0.5,        // slope +z
    -0.5, 0, -0.5, -0.5, 1, 0, -0.5, 0, 0.5,                                        // gable -x
    0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 1, 0,                                           // gable +x
    -0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, // bottom
  ];
  pr.setAttribute('position', new THREE.Float32BufferAttribute(flipTris(P), 3)); pr.computeVertexNormals();
  UG.prism = pr;
  // wedge (ramp): rises along +z from y=0 at z=-0.5 to y=1 at z=0.5
  const wd = new THREE.BufferGeometry();
  const W = [
    -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 1, 0.5, -0.5, 0, -0.5, 0.5, 1, 0.5, -0.5, 1, 0.5,
    -0.5, 0, 0.5, -0.5, 1, 0.5, 0.5, 1, 0.5, -0.5, 0, 0.5, 0.5, 1, 0.5, 0.5, 0, 0.5,
    -0.5, 0, -0.5, -0.5, 1, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 1, 0.5,
    -0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0, -0.5,
  ];
  wd.setAttribute('position', new THREE.Float32BufferAttribute(flipTris(W), 3)); wd.computeVertexNormals();
  UG.wedge = wd;
  // 5-point star (extruded)
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.42 : 1, a = i / 10 * TAU + Math.PI / 2; const x = Math.cos(a) * r, y = Math.sin(a) * r; if (!i) sh.moveTo(x, y); else sh.lineTo(x, y); }
  UG.star = new THREE.ExtrudeGeometry(sh, { depth: 0.35, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 1 }); UG.star.translate(0, 0, -0.17);
  for (const k in UG) { if (UG[k].index) UG[k] = UG[k].toNonIndexed(); if (!UG[k].attributes.normal) UG[k].computeVertexNormals(); }
}
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function mtx(x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.clone(), new THREE.Vector3(sx, sy, sz));
}
/* convenience on GB */
GB.prototype.box = function (x, y, z, w, h, d, col, ry = 0, rx = 0, rz = 0) { return this.addGeo(UG.box, mtx(x, y, z, w, h, d, ry, rx, rz), col, 'box'); };
GB.prototype.cyl = function (x, y, z, r, h, col, seg = 8, ry = 0, rx = 0, rz = 0, r2) {
  const g = seg <= 6 ? UG.cyl6 : seg <= 8 ? UG.cyl8 : seg <= 12 ? UG.cyl12 : UG.cyl16;
  return this.addGeo(g, mtx(x, y, z, r * 2, h, (r2 || r) * 2, ry, rx, rz), col, 'radial');
};
GB.prototype.cone = function (x, y, z, r, h, col, seg = 8, ry = 0, rx = 0, rz = 0) { return this.addGeo(seg <= 6 ? UG.cone6 : seg <= 8 ? UG.cone8 : UG.cone12, mtx(x, y, z, r * 2, h, r * 2, ry, rx, rz), col, 'radial'); };
GB.prototype.sph = function (x, y, z, r, col, sy = 1, detail = 1, sx = 1, sz = 1) { return this.addGeo(detail === 0 ? UG.sphLow : detail === 2 ? UG.sph2 : UG.sph, mtx(x, y, z, r * 2 * sx, r * 2 * sy, r * 2 * sz), col, 'sphere'); };
GB.prototype.roof = function (x, y, z, w, h, d, col, ry = 0) { return this.addGeo(UG.prism, mtx(x, y, z, w, h, d, ry), col, 'sphere', new THREE.Vector3(0, 0.3, 0)); };
GB.prototype.wedge = function (x, y, z, w, h, d, col, ry = 0) { return this.addGeo(UG.wedge, mtx(x, y, z, w, h, d, ry), col, 'box', new THREE.Vector3(0, 0.5, 0)); };

/* ---------------- renderer setup ---------------- */
function initRenderer() {
  const canvas = $('game');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !IS_TOUCH, powerPreference: 'high-performance', stencil: false });
  } catch (e) { return false; }
  R.renderer = renderer;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  R.scene = new THREE.Scene();
  R.camera = new THREE.PerspectiveCamera(78, innerWidth / innerHeight, 0.1, 900);
  R.camera.rotation.order = 'YXZ';
  R.gradient = makeGradient([0.42, 0.72, 1.0]);
  R.matToon = makeToonMat();
  R.matChar = makeToonMat({ rim: true });
  R.matOutline = makeOutlineMat(0.06);
  R.matOutlineThin = makeOutlineMat(0.035);
  R.matOutlineThick = makeOutlineMat(0.14);
  R.matGlow = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });
  R.matGlowAdd = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  // lights
  R.hemi = new THREE.HemisphereLight(0xdfeeff, 0x8a8fc8, 1.05);
  R.scene.add(R.hemi);
  R.sun = new THREE.DirectionalLight(0xfff4e2, 1.9);
  R.sun.castShadow = true;
  R.sun.shadow.bias = -0.0006; R.sun.shadow.normalBias = 0.04;
  const sc = R.sun.shadow.camera; sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 1; sc.far = 400;
  R.scene.add(R.sun); R.scene.add(R.sun.target);
  R.amb = new THREE.AmbientLight(0x9fb4e8, 0.25); R.scene.add(R.amb);
  initUnitGeos();
  applyQuality();
  addEventListener('resize', onResize);
  onResize();
  return true;
}
function applyQuality() {
  const q = save.settings.quality;
  const dpr = Math.min(devicePixelRatio || 1, q === 'high' ? 2 : q === 'mid' ? 1.5 : 1);
  R.pixelRatio = dpr; R.dynScale = 1;
  R.renderer.setPixelRatio(dpr);
  const sz = q === 'high' ? 2048 : q === 'mid' ? 1024 : 512;
  R.sun.castShadow = q !== 'low';
  if (R.sun.shadow.mapSize.x !== sz) { R.sun.shadow.mapSize.set(sz, sz); if (R.sun.shadow.map) { R.sun.shadow.map.dispose(); R.sun.shadow.map = null; } }
  R.fogFar = q === 'high' ? 560 : q === 'mid' ? 430 : 300;
  if (R.scene.fog) R.scene.fog.far = R.fogFar;
  R.camera.far = R.fogFar + 120; R.camera.updateProjectionMatrix();
}
function onResize() {
  if (!R.renderer) return;
  R.renderer.setSize(innerWidth, innerHeight, false);
  R.camera.aspect = innerWidth / innerHeight; R.camera.updateProjectionMatrix();
}
/* dynamic resolution to hold 60fps */
let _dynT = 0;
function dynResolution(dt) {
  R.frameMs = R.frameMs * 0.95 + dt * 1000 * 0.05;
  _dynT += dt; if (_dynT < 1.5) return; _dynT = 0;
  let s = R.dynScale;
  if (R.frameMs > 19.5 && s > 0.55) s -= 0.08;
  else if (R.frameMs < 15.5 && s < 1) s += 0.05;
  s = clamp(s, 0.55, 1);
  if (Math.abs(s - R.dynScale) > 0.01) { R.dynScale = s; R.renderer.setPixelRatio(R.pixelRatio * s); onResize(); }
}

/* ---------------- sky ---------------- */
const SKY_PRESETS = {
  day: { top: 0x3f8fe8, mid: 0x9fd4ff, hor: 0xe6f3ff, sun: 0xfff4e2, sunI: 1.9, hemiS: 0xdfeeff, hemiG: 0x8a8fc8, hemiI: 1.05, fog: 0xd8ecff, amb: 0x9fb4e8, star: 0 },
  dusk: { top: 0x3a3f9a, mid: 0xc786c8, hor: 0xffc69a, sun: 0xffc48a, sunI: 1.6, hemiS: 0xffd8c8, hemiG: 0x6a64b8, hemiI: 0.95, fog: 0xf0c8c0, amb: 0xb090d8, star: 0.3 },
  night: { top: 0x0b1240, mid: 0x1d3a7a, hor: 0x5a6fb8, sun: 0xbfd4ff, sunI: 1.0, hemiS: 0x8aa6ff, hemiG: 0x3a3070, hemiI: 0.95, fog: 0x4a5a9a, amb: 0x6a7ad8, star: 1 },
};
function buildSky(preset) {
  if (R.sky) { R.scene.remove(R.sky); R.sky.geometry.dispose(); R.sky.material.dispose(); }
  const P = SKY_PRESETS[preset];
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(P.top) }, mid: { value: new THREE.Color(P.mid) }, hor: { value: new THREE.Color(P.hor) }, star: { value: P.star }, sunDir: { value: new THREE.Vector3(0.4, 0.6, -0.5).normalize() }, t: { value: 0 } },
    vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: `uniform vec3 top, mid, hor, sunDir; uniform float star, t; varying vec3 vp;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      void main(){
        float y = vp.y;
        vec3 c = mix(hor, mid, smoothstep(-0.02, 0.18, y));
        c = mix(c, top, smoothstep(0.18, 0.75, y));
        float s = max(dot(normalize(vp), sunDir), 0.0);
        c += vec3(1.0,0.93,0.8) * (pow(s, 600.0) * 1.5 + pow(s, 12.0) * 0.18);
        if (star > 0.0 && y > 0.05) {
          vec2 g = floor(vp.xz / (y + 0.3) * 160.0);
          float r = h21(g); float tw = 0.6 + 0.4 * sin(t * 2.0 + r * 40.0);
          c += step(0.996, r) * star * tw * smoothstep(0.05, 0.3, y);
          // aurora
          float a = sin(vp.x * 6.0 + t * 0.2) * 0.5 + sin(vp.z * 4.0 - t * 0.15) * 0.5;
          float band = smoothstep(0.35, 0.0, abs(y - 0.35 - a * 0.08));
          c += vec3(0.2, 1.0, 0.65) * band * 0.18 * star;
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  R.sky = new THREE.Mesh(new THREE.SphereGeometry(800, 24, 12), mat);
  R.sky.frustumCulled = false; R.sky.renderOrder = -10;
  R.scene.add(R.sky);
  R.sun.color.setHex(P.sun); R.sun.intensity = P.sunI;
  R.hemi.color.setHex(P.hemiS); R.hemi.groundColor.setHex(P.hemiG); R.hemi.intensity = P.hemiI;
  R.amb.color.setHex(P.amb);
  R.scene.fog = new THREE.Fog(P.fog, 60, R.fogFar);
  R.fogBase = new THREE.Color(P.fog);
  R.skyPreset = preset;
  R.sunDir = mat.uniforms.sunDir.value;
  if (preset === 'dusk') R.sunDir.set(0.8, 0.18, -0.3).normalize();
  if (preset === 'night') R.sunDir.set(-0.3, 0.55, -0.6).normalize();
}

/* ---------------- snowfall (shader points around camera) ---------------- */
function buildSnowfall() {
  const N = save.settings.quality === 'low' ? 1500 : save.settings.quality === 'mid' ? 3000 : 5000;
  const pos = new Float32Array(N * 3), rnd = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos[i * 3] = Math.random() * 90; pos[i * 3 + 1] = Math.random() * 50; pos[i * 3 + 2] = Math.random() * 90; rnd[i] = Math.random(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('rnd', new THREE.BufferAttribute(rnd, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { t: { value: 0 }, cam: { value: new THREE.Vector3() }, storm: { value: 0 }, px: { value: 1 } },
    vertexShader: `attribute float rnd; uniform float t, storm, px; uniform vec3 cam; varying float va;
      void main(){
        vec3 p = position;
        float sp = 2.0 + rnd * 1.6 + storm * 10.0;
        p.y = mod(p.y - t * sp, 50.0);
        p.x += sin(t * 0.7 + rnd * 20.0) * 1.2 + t * storm * 14.0;
        p.z += cos(t * 0.5 + rnd * 13.0) * 1.2 + t * storm * 5.0;
        vec3 w = cam + mod(p - cam + 45.0 - vec3(0.0, 0.0, 0.0), vec3(90.0, 50.0, 90.0)) - vec3(45.0, 22.0, 45.0);
        vec4 mv = modelViewMatrix * vec4(w, 1.0);
        gl_PointSize = min((2.0 + rnd * 3.0 + storm * 2.0) * px * (60.0 / -mv.z), 9.0 * px);
        va = clamp(1.0 - (-mv.z) / 45.0, 0.0, 1.0) * (0.6 + storm * 0.4);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float va; void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard; gl_FragColor = vec4(1.0, 1.0, 1.0, va * smoothstep(0.5, 0.15, d)); }`,
  });
  if (R.snow) { R.scene.remove(R.snow); R.snow.geometry.dispose(); }
  R.snow = new THREE.Points(g, m); R.snow.frustumCulled = false;
  R.scene.add(R.snow);
}
function updateSky(t, cam, storm) {
  if (R.sky) { R.sky.position.copy(cam.position); R.sky.material.uniforms.t.value = t; }
  if (R.snow) { const u = R.snow.material.uniforms; u.t.value = t; u.cam.value.copy(cam.position); u.storm.value = storm; u.px.value = R.renderer.getPixelRatio(); }
}
