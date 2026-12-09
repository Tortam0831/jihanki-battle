/* ===================================================================
   models: characters, weapons, items, props, vehicles, boss
   =================================================================== */
const SKIN = 0xffe2cc, BLUSH = 0xff9fb0, EYE = 0x1d2238;
const HAIR = { elf: 0xffd46a, santa: 0xf4f4f4, witch: 0xc9c2ff, reindeer: 0x7a4a2a, mech: 0xc8692c, medic: 0x2d3350 };

function meshWithOutline(geo, mat = R.matChar, omat = R.matOutline, shadow = true) {
  const m = new THREE.Mesh(geo, mat); m.castShadow = shadow;
  const o = new THREE.Mesh(geo, omat); o.userData.outline = true; m.add(o); m.userData.o = o;
  return m;
}
const _charGeoCache = new Map();

/* face: anime eyes with highlights */
function addFace(g, y, r, eyeCol = EYE, mood = 0) {
  const ez = r * 0.86, ey = y + 0.02;
  for (const s of [-1, 1]) {
    g.sph(s * r * 0.36, ey, ez * 0.98, r * 0.17, eyeCol, 1.35, 1, 0.8, 0.5);
    g.sph(s * r * 0.36 + r * 0.05, ey + r * 0.09, ez * 1.03, r * 0.055, 0xffffff, 1, 0);
    g.sph(s * r * 0.36 - r * 0.04, ey - r * 0.08, ez * 1.02, r * 0.03, 0x9fd8ff, 1, 0);
    g.sph(s * r * 0.55, y - r * 0.2, ez * 0.88, r * 0.12, BLUSH, 0.5, 0, 1, 0.4);
  }
  g.box(0, y - r * 0.32, ez * 0.99, r * 0.16, r * 0.04, r * 0.05, 0x8a3a3a);
  void mood;
}
function buildHeadGeo(cls, col) {
  const g = new GB(), r = 0.34, y = 0; // head centered at origin (pivot)
  g.sph(0, y, 0, r, SKIN, 1, 2);
  addFace(g, y, r);
  const hair = HAIR[cls];
  // back hair / fringe
  g.sph(0, y + r * 0.25, -r * 0.12, r * 1.04, hair, 0.85, 1, 1, 1);
  g.sph(-r * 0.45, y + r * 0.5, r * 0.55, r * 0.32, hair, 0.7, 0); g.sph(r * 0.4, y + r * 0.52, r * 0.6, r * 0.3, hair, 0.7, 0); g.sph(0, y + r * 0.6, r * 0.62, r * 0.3, hair, 0.6, 0);
  const [cb, ca, ch, ct] = col.map(c => new THREE.Color(c).getHex());
  if (cls === 'elf') {
    g.cone(0, y + r * 1.4, -r * 0.1, r * 0.95, r * 2.2, ch, 8, 0, -0.35);
    g.cyl(0, y + r * 0.62, 0, r * 1.02, r * 0.28, ct, 12);
    g.sph(0, y + r * 2.25, -r * 0.75, r * 0.2, 0xffd23f, 1, 0);
    for (const s of [-1, 1]) g.cone(s * r * 1.08, y, 0, r * 0.16, r * 0.7, SKIN, 6, 0, 0, s * -1.25);
  } else if (cls === 'santa') {
    g.cone(0, y + r * 1.25, -r * 0.15, r * 1.0, r * 1.9, ch, 10, 0, -0.55);
    g.cyl(0, y + r * 0.6, 0, r * 1.08, r * 0.34, 0xffffff, 12);
    g.sph(0, y + r * 1.55, -r * 1.15, r * 0.26, 0xffffff, 1, 0);
    g.sph(0, y - r * 0.55, r * 0.55, r * 0.6, 0xffffff, 0.8, 1, 1.15, 0.7); // beard
    g.sph(0, y - r * 0.15, r * 0.9, r * 0.22, 0xffffff, 0.45, 0, 1.6, 0.6);  // mustache
  } else if (cls === 'witch') {
    g.cyl(0, y + r * 0.62, 0, r * 2.0, r * 0.08, ch, 16);
    g.cone(0, y + r * 1.75, -r * 0.1, r * 0.85, r * 2.3, ch, 10, 0, -0.18);
    g.cyl(0, y + r * 0.78, 0, r * 0.88, r * 0.22, ca, 12);
    g.cone(r * 0.55, y + r * 0.95, r * 0.55, r * 0.14, r * 0.5, 0x9fe4ff, 6, 0, 0.3, -0.4);
    g.sph(-r * 0.75, y - r * 0.6, -r * 0.1, r * 0.4, hair, 1.6, 0); g.sph(r * 0.75, y - r * 0.6, -r * 0.1, r * 0.4, hair, 1.6, 0);
  } else if (cls === 'reindeer') {
    g.sph(0, y + r * 0.1, -r * 0.05, r * 1.12, ch, 1.02, 1);
    g.sph(0, y + r * 0.05, r * 0.25, r * 0.98, SKIN, 0.95, 1, 0.9, 0.85);
    addFace(g, y, r);
    g.sph(0, y - r * 0.12, r * 1.0, r * 0.16, 0xff3d55, 1, 0);
    for (const s of [-1, 1]) {
      g.cyl(s * r * 0.55, y + r * 1.25, 0, r * 0.07, r * 1.1, 0x7a4a2a, 6, 0, 0, s * -0.4);
      g.cyl(s * r * 0.95, y + r * 1.75, 0, r * 0.06, r * 0.7, 0x7a4a2a, 6, 0, 0, s * -1.1);
      g.cyl(s * r * 0.6, y + r * 1.85, r * 0.1, r * 0.06, r * 0.5, 0x7a4a2a, 6, 0, 0.3, s * 0.3);
      g.sph(s * r * 1.05, y + r * 0.35, -r * 0.1, r * 0.22, ch, 1.4, 0, 0.6, 1);
    }
  } else if (cls === 'mech') {
    g.sph(0, y + r * 0.35, -r * 0.05, r * 1.08, ch, 0.75, 1);
    g.box(0, y + r * 0.45, r * 0.95, r * 1.6, r * 0.14, r * 0.3, 0x2b2b2b);
    for (const s of [-1, 1]) { g.cyl(s * r * 0.4, y + r * 0.48, r * 1.05, r * 0.26, r * 0.22, 0x5b6b80, 12, 0, Math.PI / 2); g.cyl(s * r * 0.4, y + r * 0.48, r * 1.14, r * 0.19, r * 0.06, 0x7fe0ff, 12, 0, Math.PI / 2); }
    g.box(0, y + r * 0.95, r * 0.6, r * 1.3, r * 0.1, r * 0.6, ca);
  } else if (cls === 'medic') {
    g.box(0, y + r * 0.95, r * 0.2, r * 1.3, r * 0.5, r * 0.9, 0xffffff);
    g.box(0, y + r * 0.98, r * 0.66, r * 0.4, r * 0.12, r * 0.04, ca); g.box(0, y + r * 0.98, r * 0.66, r * 0.12, r * 0.4, r * 0.04, ca);
    g.cyl(0, y + r * 0.55, 0, r * 1.04, r * 0.14, ch, 12);
    g.sph(0, y - r * 0.1, -r * 0.95, r * 0.4, hair, 1, 0);
  }
  return g.build();
}
function buildTorsoGeo(cls, col) {
  const g = new GB(); const [cb, ca, ch, ct] = col.map(c => new THREE.Color(c).getHex());
  const wide = cls === 'santa' ? 1.25 : 1;
  g.cyl(0, 1.12, 0, 0.36 * wide, 0.62, cb, 12, 0, 0, 0, 0.3 * wide);
  g.sph(0, 1.42, 0, 0.36 * wide, cb, 0.5, 1, 1, 0.82);
  g.cyl(0, 0.86, 0, 0.38 * wide, 0.16, ct, 12, 0, 0, 0, 0.32 * wide);  // jacket hem
  g.cyl(0, 1.0, 0, 0.37 * wide, 0.09, 0x3b2b22, 12, 0, 0, 0, 0.31 * wide); // belt
  g.box(0, 1.0, 0.31 * wide, 0.14, 0.12, 0.05, 0xffd23f);
  // scarf
  g.addGeo(UG.torus, mtx(0, 1.5, 0, 0.62 * wide, 0.5, 0.62 * wide, 0, Math.PI / 2), ca, 'sphere');
  g.box(0.14, 1.28, 0.3 * wide, 0.14, 0.34, 0.06, ca, 0, 0.1, 0.1);
  for (let i = 0; i < 3; i++) g.sph(0, 1.3 - i * 0.14, 0.33 * wide, 0.035, ct, 1, 0);
  if (cls === 'santa') { g.box(0, 1.12, 0.33 * wide, 0.12, 0.6, 0.04, 0xffffff); }
  if (cls === 'medic') { g.box(0, 1.25, -0.36, 0.5, 0.6, 0.2, 0xffffff); g.box(0, 1.25, -0.47, 0.22, 0.07, 0.02, ca); g.box(0, 1.25, -0.47, 0.07, 0.22, 0.02, ca); }
  if (cls === 'mech') { g.box(0, 1.1, -0.36, 0.55, 0.55, 0.22, 0x5b6b80); g.cyl(0.18, 1.45, -0.4, 0.05, 0.4, 0x7b8696, 6); }
  if (cls === 'elf') { g.box(0, 1.2, -0.33, 0.42, 0.5, 0.16, 0x9b6b48); }
  if (cls === 'reindeer') { g.sph(0, 0.95, -0.38, 0.12, 0xffffff, 1, 0); }
  if (cls === 'witch') { g.cone(0, 0.92, 0, 0.5, 0.5, cb, 12, 0, Math.PI); g.cone(0, 1.4, -0.25, 0.45, 0.9, ch, 8, 0, 0.35); }
  return g.build();
}
function buildLegGeo(col, cls) {
  const g = new GB(); const pants = cls === 'santa' ? new THREE.Color(col[0]).getHex() : 0x3b4a6b;
  g.cyl(0, -0.3, 0, 0.13, 0.6, pants, 8);
  g.box(0, -0.72, 0.05, 0.24, 0.2, 0.36, 0x3b2b22);
  g.box(0, -0.62, 0.05, 0.26, 0.06, 0.3, 0xffffff);
  return g.build();
}
function buildArmsGeo(col, cls) {
  const g = new GB(); const cb = new THREE.Color(col[0]).getHex(), ct = new THREE.Color(col[3]).getHex();
  const wide = cls === 'santa' ? 1.2 : 1;
  // arms reach forward to hold the weapon. aim pivot at shoulder center (0,0,0)
  g.cyl(-0.3 * wide, -0.06, 0.24, 0.1, 0.5, cb, 8, 0.25, Math.PI / 2.3);
  g.cyl(0.3 * wide, -0.08, 0.2, 0.1, 0.46, cb, 8, -0.15, Math.PI / 2.4);
  g.sph(-0.14, -0.12, 0.5, 0.1, ct, 1, 0); g.sph(0.24, -0.14, 0.38, 0.1, ct, 1, 0);
  g.sph(-0.32 * wide, 0.02, 0.02, 0.14, cb, 1, 0); g.sph(0.32 * wide, 0.02, 0.02, 0.14, cb, 1, 0);
  return g.build();
}
function charGeos(cls, outfitId) {
  const key = cls + ':' + outfitId;
  if (_charGeoCache.has(key)) return _charGeoCache.get(key);
  const of = cosById('outfit', outfitId) || cosById('outfit', cls + '0');
  const col = of.col;
  const geos = { head: buildHeadGeo(cls, col), torso: buildTorsoGeo(cls, col), leg: buildLegGeo(col, cls), arms: buildArmsGeo(col, cls) };
  _charGeoCache.set(key, geos);
  return geos;
}

/* ---------------- weapon models ---------------- */
const _weapGeoCache = new Map();
function weaponGeo(key, rarity = 0, skinId = 'ws0') {
  const ck = key + ':' + rarity + ':' + skinId;
  if (_weapGeoCache.has(ck)) return _weapGeoCache.get(ck);
  const sk = cosById('wskin', skinId) || WSKINS[0];
  const g = new GB(), rc = RARITY[rarity].hex;
  const A = sk.a ? new THREE.Color(sk.a).getHex() : null, B = sk.b ? new THREE.Color(sk.b).getHex() : null;
  const body = A || 0xe9f2ff, dark = B ? shade(B, 0.8) : 0x3b4a6b, mid = B || 0x7fa6d6;
  // z+ is forward (barrel). origin at grip
  switch (key) {
    case 'pistol':
      g.box(0, 0.07, 0.12, 0.1, 0.13, 0.42, body); g.box(0, -0.06, 0.0, 0.09, 0.2, 0.12, dark, 0, -0.25);
      g.cyl(0, 0.08, 0.36, 0.05, 0.12, mid, 8, 0, Math.PI / 2); g.box(0, 0.15, 0.12, 0.06, 0.03, 0.3, rc); break;
    case 'ar':
      g.box(0, 0.06, 0.25, 0.12, 0.16, 0.7, body); g.box(0, -0.08, 0.02, 0.1, 0.22, 0.12, dark, 0, -0.25);
      g.box(0, -0.08, 0.22, 0.09, 0.24, 0.12, mid, 0, 0.15); g.box(0, 0.04, -0.25, 0.1, 0.16, 0.36, dark);
      g.cyl(0, 0.07, 0.68, 0.055, 0.3, mid, 8, 0, Math.PI / 2); g.sph(0, 0.07, 0.85, 0.08, 0xffffff, 1, 0);
      g.box(0, 0.17, 0.25, 0.05, 0.05, 0.55, rc); g.box(0, 0.19, 0.12, 0.06, 0.06, 0.12, dark); break;
    case 'smg':
      g.box(0, 0.06, 0.18, 0.11, 0.15, 0.5, body); g.box(0, -0.08, 0.04, 0.09, 0.2, 0.11, dark, 0, -0.2);
      g.box(0, -0.12, 0.22, 0.07, 0.3, 0.09, mid);
      for (let i = 0; i < 4; i++) g.cyl(0, 0.07, 0.48 + i * 0.07, 0.05, 0.07, i % 2 ? 0xff3d55 : 0xffffff, 8, 0, Math.PI / 2);
      g.box(0, 0.15, 0.18, 0.05, 0.04, 0.4, rc); break;
    case 'shotgun':
      g.box(0, 0.06, 0.25, 0.14, 0.16, 0.7, body); g.box(0, -0.06, -0.2, 0.1, 0.17, 0.4, dark, 0, 0.12);
      g.cyl(-0.035, 0.08, 0.62, 0.06, 0.25, mid, 8, 0, Math.PI / 2); g.cyl(0.035, 0.08, 0.62, 0.06, 0.25, mid, 8, 0, Math.PI / 2);
      g.box(0, -0.04, 0.38, 0.12, 0.08, 0.28, dark); g.sph(0, 0.2, 0.05, 0.09, 0xffffff, 1, 0); g.sph(0, 0.31, 0.05, 0.065, 0xffffff, 1, 0);
      g.box(0, 0.16, 0.35, 0.06, 0.04, 0.4, rc); break;
    case 'dmr':
      g.box(0, 0.06, 0.3, 0.11, 0.15, 0.85, body); g.box(0, -0.08, 0.02, 0.09, 0.2, 0.11, dark, 0, -0.25);
      g.box(0, 0.03, -0.28, 0.1, 0.18, 0.36, dark); g.cyl(0, 0.07, 0.82, 0.04, 0.3, 0x9fe4ff, 6, 0, Math.PI / 2);
      g.cyl(0, 0.22, 0.25, 0.055, 0.34, 0x2b3a55, 10, 0, Math.PI / 2); g.box(0, 0.15, 0.4, 0.05, 0.04, 0.35, rc); break;
    case 'sniper':
      g.box(0, 0.06, 0.35, 0.11, 0.14, 1.05, body); g.box(0, -0.08, 0.02, 0.09, 0.2, 0.11, dark, 0, -0.25);
      g.box(0, 0.02, -0.32, 0.1, 0.2, 0.4, dark); g.cone(0, 0.07, 1.05, 0.06, 0.4, 0x9fe4ff, 6, 0, Math.PI / 2);
      g.cyl(0, 0.24, 0.25, 0.065, 0.5, 0x2b3a55, 10, 0, Math.PI / 2); g.cyl(0, 0.24, 0.52, 0.08, 0.06, 0x7fe0ff, 10, 0, Math.PI / 2);
      g.box(0, 0.14, 0.55, 0.05, 0.04, 0.5, rc); break;
    case 'minigun':
      g.box(0, 0.0, 0.1, 0.32, 0.3, 0.5, dark); g.box(0, -0.2, 0.0, 0.12, 0.2, 0.12, mid);
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; g.cyl(Math.cos(a) * 0.08, 0.02 + Math.sin(a) * 0.08, 0.6, 0.035, 0.7, body, 6, 0, Math.PI / 2); }
      g.cyl(0, 0.02, 0.88, 0.13, 0.06, mid, 10, 0, Math.PI / 2); g.box(0, 0.17, 0.1, 0.1, 0.05, 0.4, rc); break;
    case 'torch':
      g.cyl(0, 0.0, 0.0, 0.16, 0.42, 0xffffff, 12); g.cyl(0, 0.0, 0.0, 0.165, 0.12, 0x7a4524, 12);
      g.box(0, 0.06, 0.25, 0.1, 0.12, 0.5, body); g.cone(0, 0.06, 0.6, 0.09, 0.24, 0xff9a3c, 8, 0, Math.PI / 2);
      g.box(0, -0.12, 0.2, 0.08, 0.2, 0.1, dark); g.box(0, 0.14, 0.3, 0.05, 0.04, 0.34, rc); break;
    case 'launcher':
      g.cyl(0, 0.08, 0.2, 0.16, 1.0, body, 12, 0, Math.PI / 2); g.cyl(0, 0.08, 0.72, 0.19, 0.12, mid, 12, 0, Math.PI / 2);
      g.box(0, -0.12, 0.05, 0.09, 0.22, 0.1, dark); g.box(0, -0.12, 0.3, 0.09, 0.18, 0.1, dark);
      g.box(0, 0.26, 0.1, 0.06, 0.1, 0.2, rc); g.addGeo(UG.torus, mtx(0, 0.08, 0.45, 0.4, 0.4, 0.4), 0xff3d55, 'sphere'); break;
  }
  const geo = g.build();
  _weapGeoCache.set(ck, geo);
  return geo;
}
/* simple item models */
const _itemGeoCache = new Map();
function itemGeo(key) {
  if (_itemGeoCache.has(key)) return _itemGeoCache.get(key);
  const g = new GB();
  switch (key) {
    case 'grenade': g.box(0, 0.18, 0, 0.36, 0.36, 0.36, 0xff4f6a); g.box(0, 0.18, 0, 0.38, 0.38, 0.08, 0xffd23f); g.box(0, 0.18, 0, 0.08, 0.38, 0.38, 0xffd23f); g.sph(0, 0.42, 0, 0.09, 0xffd23f, 1, 0); break;
    case 'freeze': g.sph(0, 0.2, 0, 0.2, 0x7fe0ff); for (let i = 0; i < 4; i++) g.cone(Math.cos(i * 1.57) * 0.2, 0.2, Math.sin(i * 1.57) * 0.2, 0.06, 0.2, 0xd8f4ff, 6, -i * 1.57, 0, Math.PI / 2); break;
    case 'firework': g.cyl(0, 0.22, 0, 0.12, 0.44, 0xff9a3c, 10); g.cyl(0, 0.22, 0, 0.125, 0.08, 0xffffff, 10); g.cone(0, 0.5, 0, 0.12, 0.14, 0xff4f6a, 10); g.cyl(0, 0.62, 0, 0.015, 0.14, 0x222222, 4); break;
    case 'smoke': g.cyl(0, 0.2, 0, 0.14, 0.4, 0xe8f0ff, 10); g.cyl(0, 0.42, 0, 0.08, 0.06, 0x5b6b80, 8); g.box(0, 0.2, 0, 0.3, 0.06, 0.06, 0x3fb0ff); break;
    case 'decoy': g.sph(0, 0.18, 0, 0.18, 0xffffff); g.sph(0, 0.42, 0, 0.13, 0xffffff); g.cyl(0, 0.58, 0, 0.09, 0.1, 0x26232b, 8); break;
    case 'cocoa': g.cyl(0, 0.17, 0, 0.14, 0.34, 0xffffff, 12); g.cyl(0, 0.34, 0, 0.12, 0.02, 0x7a4524, 12); g.addGeo(UG.torus, mtx(0.16, 0.17, 0, 0.18, 0.18, 0.18, Math.PI / 2), 0xffffff, 'sphere'); g.sph(0, 0.38, 0, 0.06, 0xffffff, 0.6, 0); g.box(0, 0.17, 0.14, 0.12, 0.12, 0.02, 0xff4f6a); break;
    case 'cookie': g.sph(0, 0.42, 0, 0.12, 0xd28a4a); g.box(0, 0.22, 0, 0.24, 0.24, 0.08, 0xd28a4a); g.box(0, 0.12, 0, 0.3, 0.08, 0.08, 0xd28a4a); g.sph(-0.04, 0.44, 0.1, 0.02, 0x222222, 1, 0); g.sph(0.04, 0.44, 0.1, 0.02, 0x222222, 1, 0); g.box(0, 0.24, 0.045, 0.16, 0.03, 0.01, 0xffffff); break;
    case 'scarf': g.addGeo(UG.torus, mtx(0, 0.2, 0, 0.6, 0.6, 0.9, 0, Math.PI / 2), 0x4fb6ff, 'sphere'); g.box(0.15, 0.06, 0.1, 0.12, 0.12, 0.3, 0x4fb6ff); break;
    case 'jacket': g.box(0, 0.22, 0, 0.5, 0.44, 0.22, 0x5a7dff); g.box(0, 0.22, 0.12, 0.04, 0.44, 0.02, 0xffffff); g.box(-0.3, 0.26, 0, 0.12, 0.34, 0.16, 0x5a7dff); g.box(0.3, 0.26, 0, 0.12, 0.34, 0.16, 0x5a7dff); break;
    case 'warmer': g.box(0, 0.06, 0, 0.36, 0.1, 0.26, 0xff9a3c); g.box(0, 0.12, 0, 0.2, 0.02, 0.14, 0xffffff); break;
    case 'board': g.box(0, 0.06, 0, 0.36, 0.06, 1.3, 0xffd23f); g.box(0, 0.1, 0, 0.3, 0.02, 1.0, 0xff4f6a); g.box(0, 0.12, 0.25, 0.2, 0.08, 0.12, 0x222222); g.box(0, 0.12, -0.25, 0.2, 0.08, 0.12, 0x222222); break;
    case 'snow': for (let i = 0; i < 5; i++) g.sph(Math.cos(i) * 0.12, 0.1 + (i % 2) * 0.12, Math.sin(i) * 0.12, 0.1, 0xffffff, 1, 0); g.box(0, 0.06, 0, 0.42, 0.12, 0.3, 0x3fb0ff); break;
    case 'ice': for (let i = 0; i < 3; i++) g.cone(-0.1 + i * 0.1, 0.2, 0, 0.06, 0.36, 0x7fe0ff, 6); g.box(0, 0.03, 0, 0.36, 0.06, 0.16, 0x2b3a55); break;
    case 'bomb': g.sph(0, 0.16, 0, 0.16, 0xff8a5c); g.sph(0.15, 0.12, 0.1, 0.12, 0xff8a5c); g.box(0, 0.05, 0, 0.42, 0.1, 0.3, 0x5b6b80); break;
    case 'mat': g.box(0, 0.15, 0, 0.42, 0.3, 0.42, 0xd6ecff); g.box(0, 0.32, 0, 0.36, 0.04, 0.36, 0xffffff); break;
  }
  const geo = g.build(); _itemGeoCache.set(key, geo); return geo;
}
/* chest: present box with lid as separate mesh */
let _chestGeos = null;
function chestGeos() {
  if (_chestGeos) return _chestGeos;
  const b = new GB(); b.box(0, 0.42, 0, 1.0, 0.84, 0.8, 0xe8424e); b.box(0, 0.42, 0, 1.02, 0.86, 0.14, 0xffd23f); b.box(0, 0.42, 0, 0.14, 0.86, 0.82, 0xffd23f);
  const l = new GB(); l.box(0, 0.08, 0, 1.08, 0.16, 0.88, 0xe8424e); l.box(0, 0.08, 0, 1.1, 0.18, 0.14, 0xffd23f); l.box(0, 0.08, 0, 0.14, 0.18, 0.9, 0xffd23f);
  l.addGeo(UG.torus, mtx(-0.14, 0.28, 0, 0.32, 0.32, 0.32, Math.PI / 2), 0xffd23f, 'sphere'); l.addGeo(UG.torus, mtx(0.14, 0.28, 0, 0.32, 0.32, 0.32, Math.PI / 2), 0xffd23f, 'sphere');
  _chestGeos = { base: b.build(), lid: l.build() };
  return _chestGeos;
}
/* jet sled */
let _sledGeo = null;
function sledGeo() {
  if (_sledGeo) return _sledGeo;
  const g = new GB();
  g.box(0, 0.55, 0, 1.4, 0.5, 2.6, 0xe23b47); g.box(0, 0.85, -0.6, 1.3, 0.5, 0.8, 0xe23b47); g.box(0, 0.82, 0.3, 1.2, 0.14, 1.2, 0x3b2b22);
  g.box(-0.75, 0.2, 0, 0.12, 0.12, 3.0, 0xd8a931); g.box(0.75, 0.2, 0, 0.12, 0.12, 3.0, 0xd8a931);
  for (const s of [-1, 1]) { g.cyl(s * 0.75, 0.38, 1.4, 0.06, 0.4, 0xd8a931, 6, 0, 0.6); g.cyl(s * 0.75, 0.38, -1.2, 0.06, 0.4, 0xd8a931, 6); }
  g.cyl(0, 0.75, 1.35, 0.3, 0.6, 0x5b6b80, 10, 0, Math.PI / 2); g.cyl(0, 0.75, 1.68, 0.22, 0.08, 0xff9a3c, 10, 0, Math.PI / 2);
  g.box(0, 1.15, -0.95, 1.0, 0.4, 0.08, 0x9fe4ff);
  _sledGeo = g.build(); return _sledGeo;
}
/* the flying drop sleigh with reindeer */
function buildDropSleigh() {
  const root = new THREE.Group();
  const g = new GB();
  g.box(0, 2, 0, 8, 3.5, 14, 0xe23b47); g.box(0, 4.2, -4, 7.6, 3, 4, 0xe23b47); g.box(0, 3.8, 0, 8.2, 0.5, 14.2, 0xd8a931);
  g.box(-4.4, 0, 0, 0.5, 0.5, 18, 0xd8a931); g.box(4.4, 0, 0, 0.5, 0.5, 18, 0xd8a931);
  for (const s of [-1, 1]) for (const z of [-5, 0, 5]) g.cyl(s * 4.2, 0.8, z, 0.18, 1.6, 0xd8a931, 6);
  for (let i = 0; i < 5; i++) g.box(-2 + i, 4.6 + (i % 2) * 0.4, 2.5, 1.2, 1.2, 1.2, [0x6fe38a, 0x3fb0ff, 0xffd23f, 0xc38bff, 0xff8ad8][i]);
  for (let k = 0; k < 4; k++) { // reindeer pairs
    for (const s of [-1, 1]) {
      const x = s * 2.2, z = 14 + k * 5.5;
      g.box(x, 3, z, 1.4, 1.6, 3.2, 0xb8733b); g.sph(x, 4.6, z + 1.8, 0.9, 0xb8733b); g.sph(x, 4.4, z + 2.6, 0.32, k === 3 ? 0xff3d55 : 0x3b2b22, 1, 0);
      g.cyl(x - 0.4, 5.8, z + 1.6, 0.08, 1.2, 0x7a4a2a, 6, 0, 0, 0.5); g.cyl(x + 0.4, 5.8, z + 1.6, 0.08, 1.2, 0x7a4a2a, 6, 0, 0, -0.5);
      for (const lx of [-0.5, 0.5]) for (const lz of [-1, 1]) g.cyl(x + lx, 1.6, z + lz, 0.15, 1.6, 0x7a4a2a, 6, 0, lz * 0.5);
    }
  }
  g.box(0, 3.5, 22, 0.1, 0.1, 18, 0x3b2b22);
  const geo = g.build();
  const m = meshWithOutline(geo, R.matToon, R.matOutlineThick, false);
  root.add(m);
  return root;
}
/* kamakura dome shelter (open toward +z) */
let _kamaGeo = null;
function kamakuraGeo() {
  if (_kamaGeo) return _kamaGeo;
  const g = new GB();
  g.addGeo(UG.dome, mtx(0, 0, 0, 5.4, 6.0, 5.4), 0xf4f9ff, 'sphere');
  g.addGeo(UG.dome, mtx(0, 0.02, 2.35, 2.1, 4.6, 1.1), 0x6f86a8, 'sphere');
  for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; g.sph(Math.cos(a) * 2.55, 0.15, Math.sin(a) * 2.55, 0.35, 0xffffff, 0.6, 0); }
  _kamaGeo = g.build(); return _kamaGeo;
}
/* bonfire */
function bonfireGeo() {
  const g = new GB();
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; g.sph(Math.cos(a) * 1.1, 0.15, Math.sin(a) * 1.1, 0.32, 0x8f98ad, 0.7, 0); }
  for (let i = 0; i < 4; i++) g.cyl(0, 0.3, 0, 0.12, 1.6, 0x6b4428, 6, i * 0.8, Math.PI / 2 - 0.25);
  return g.build();
}
/* encasing snowman (frozen state) */
let _iceManGeo = null;
function iceManGeo() {
  if (_iceManGeo) return _iceManGeo;
  const g = new GB(); g.sph(0, 0.75, 0, 0.95, 0xffffff, 0.95, 2); g.sph(0, 1.75, 0, 0.62, 0xffffff, 1, 2);
  g.sph(-0.2, 1.85, 0.55, 0.07, 0x222222, 1, 0); g.sph(0.2, 1.85, 0.55, 0.07, 0x222222, 1, 0); g.cone(0, 1.72, 0.7, 0.08, 0.35, 0xff8a2c, 6, 0, Math.PI / 2);
  g.cyl(-0.85, 1.2, 0, 0.05, 0.9, 0x6b4428, 5, 0, 0, 1.0); g.cyl(0.85, 1.2, 0, 0.05, 0.9, 0x6b4428, 5, 0, 0, -1.0);
  _iceManGeo = g.build(); return _iceManGeo;
}
/* chibi snowman (eliminated players) */
function chibiGeo(outfitId) {
  const of = cosById('outfit', outfitId) || OUTFITS[0];
  const g = new GB(); g.sph(0, 0.36, 0, 0.42, 0xffffff, 0.92, 1); g.sph(0, 0.92, 0, 0.3, 0xffffff, 1, 1);
  g.sph(-0.1, 0.98, 0.26, 0.05, 0x222222, 1, 0); g.sph(0.1, 0.98, 0.26, 0.05, 0x222222, 1, 0); g.cone(0, 0.92, 0.34, 0.04, 0.18, 0xff8a2c, 6, 0, Math.PI / 2);
  g.addGeo(UG.torus, mtx(0, 0.7, 0, 0.62, 0.45, 0.62, 0, Math.PI / 2), new THREE.Color(of.col[1]).getHex(), 'sphere');
  g.cone(0, 1.3, 0, 0.26, 0.42, new THREE.Color(of.col[2]).getHex(), 8); g.sph(0, 1.52, 0, 0.07, 0xffffff, 1, 0);
  return g.build();
}
/* candy-cane umbrella glider */
let _gliderGeo = null;
function gliderGeo() {
  if (_gliderGeo) return _gliderGeo;
  const g = new GB();
  g.addGeo(UG.cone8, mtx(0, 2.1, 0, 3.2, 0.9, 3.2), [0xff3d55, 0xff3d55, 0xffffff, 0xffffff], 'radial');
  g.cyl(0, 1.2, 0, 0.04, 1.9, 0xffffff, 5);
  _gliderGeo = g.build(); return _gliderGeo;
}
/* snow wall (build) and ice pad */
let _wallGeo = null, _padGeo = null;
function wallGeo() {
  if (_wallGeo) return _wallGeo;
  const g = new GB();
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) { const off = r % 2 ? 0.5 : 0; const x = -1.5 + c + off - (r % 2 ? 0.5 : 0); g.box(x * 1.0, 0.5 + r * 1.0, 0, 0.98, 0.96, 0.6, r % 2 ? 0xf2f8ff : 0xe4effc); }
  g.box(0, 3.05, 0, 4.1, 0.14, 0.7, 0xffffff);
  _wallGeo = g.build(); return _wallGeo;
}
function padGeo() {
  if (_padGeo) return _padGeo;
  const g = new GB(); g.cyl(0, 0.15, 0, 1.5, 0.3, 0x7fd8ff, 16); g.cyl(0, 0.32, 0, 1.1, 0.06, 0xffffff, 16);
  for (let i = 0; i < 3; i++) g.cone(0, 0.5 + i * 0.12, 0, 0.5 - i * 0.1, 0.3, 0x3fb0ff, 6);
  _padGeo = g.build(); return _padGeo;
}
/* turret */
function turretGeos(big) {
  const s = big ? 1.4 : 1;
  const b = new GB(); b.cyl(0, 0.3 * s, 0, 0.6 * s, 0.6 * s, 0x5b6b80, 10); b.cyl(0, 0.75 * s, 0, 0.18 * s, 0.4 * s, 0x3b4352, 8);
  const h = new GB(); h.box(0, 0, 0, 0.6 * s, 0.45 * s, 0.7 * s, 0xf2b632); h.cyl(0, 0.02, 0.5 * s, 0.09 * s, 0.6 * s, 0x2b2b2b, 8, 0, Math.PI / 2); h.sph(0, 0.1 * s, 0.36 * s, 0.08 * s, 0x7fe0ff, 1, 0);
  if (big) h.cyl(0.25, 0.02, 0.5 * s, 0.09 * s, 0.6 * s, 0x2b2b2b, 8, 0, Math.PI / 2);
  return { base: b.build(), head: h.build() };
}
/* yeti boss */
function buildYetiModel() {
  const root = new THREE.Group();
  const fur = 0xf2f6ff, furD = 0xcfdcf2, face = 0x6fb8ff;
  const body = new GB(); body.sph(0, 5.2, 0, 3.2, fur, 1.2, 2); body.sph(0, 4.2, 1.2, 2.4, furD, 1.0, 1, 1, 0.8);
  for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; body.cone(Math.cos(a) * 2.9, 6.5 + Math.sin(i * 3) * 1, Math.sin(a) * 2.9, 0.6, 1.6, fur, 6, a, 0, 0); }
  const head = new GB(); head.sph(0, 0, 0, 1.8, fur, 1, 2); head.sph(0, -0.2, 1.35, 1.15, face, 0.9, 1, 1, 0.6);
  for (const s of [-1, 1]) { head.sph(s * 0.5, 0.2, 2.0, 0.24, 0xffef7a, 1, 0); head.cone(s * 1.4, 1.3, 0, 0.35, 1.6, 0xe8f0ff, 6, 0, 0, s * -0.6); }
  head.box(0, -0.75, 1.9, 1.0, 0.35, 0.2, 0x223355); for (let i = 0; i < 4; i++) head.cone(-0.36 + i * 0.24, -0.6, 2.0, 0.08, 0.25, 0xffffff, 4, 0, Math.PI);
  const arm = new GB(); arm.cyl(0, -1.5, 0, 0.9, 3.2, fur, 10); arm.sph(0, -3.4, 0.3, 1.3, furD, 1, 1); for (let i = 0; i < 3; i++) arm.cone(-0.5 + i * 0.5, -4.4, 0.9, 0.18, 0.5, 0x223355, 6, 0, 0.8);
  const leg = new GB(); leg.cyl(0, -1.0, 0, 1.0, 2.2, fur, 10); leg.sph(0, -2.1, 0.5, 1.1, furD, 0.6, 1, 1, 1.4);
  const mBody = meshWithOutline(body.build(), R.matChar, R.matOutlineThick); root.add(mBody);
  const mHead = meshWithOutline(head.build(), R.matChar, R.matOutlineThick); mHead.position.set(0, 9.1, 0.6); root.add(mHead);
  const aGeo = arm.build();
  const mArmL = meshWithOutline(aGeo, R.matChar, R.matOutlineThick); mArmL.position.set(-3.6, 7.2, 0.3); root.add(mArmL);
  const mArmR = meshWithOutline(aGeo, R.matChar, R.matOutlineThick); mArmR.position.set(3.6, 7.2, 0.3); root.add(mArmR);
  const lGeo = leg.build();
  const mLegL = meshWithOutline(lGeo, R.matChar, R.matOutlineThick); mLegL.position.set(-1.6, 2.2, 0); root.add(mLegL);
  const mLegR = meshWithOutline(lGeo, R.matChar, R.matOutlineThick); mLegR.position.set(1.6, 2.2, 0); root.add(mLegR);
  root.userData = { body: mBody, head: mHead, armL: mArmL, armR: mArmR, legL: mLegL, legR: mLegR };
  return root;
}
/* snow minion (small snowman enemy) */
let _minionGeo = null;
function minionGeo() {
  if (_minionGeo) return _minionGeo;
  const g = new GB(); g.sph(0, 0.55, 0, 0.6, 0xffffff); g.sph(0, 1.35, 0, 0.42, 0xffffff);
  g.sph(-0.14, 1.42, 0.36, 0.07, 0xff3d55, 1, 0); g.sph(0.14, 1.42, 0.36, 0.07, 0xff3d55, 1, 0);
  g.cone(0, 1.32, 0.48, 0.06, 0.3, 0xff8a2c, 6, 0, Math.PI / 2); g.cone(0, 1.85, 0, 0.3, 0.5, 0x3b78c8, 8);
  g.cyl(-0.55, 0.9, 0, 0.04, 0.7, 0x6b4428, 5, 0, 0, 0.9); g.cyl(0.55, 0.9, 0, 0.04, 0.7, 0x6b4428, 5, 0, 0, -0.9);
  _minionGeo = g.build(); return _minionGeo;
}
/* supply drop: crate with balloon */
function buildSupplyModel() {
  const root = new THREE.Group();
  const g = new GB(); g.box(0, 0.8, 0, 1.8, 1.6, 1.8, 0xffcc33); g.box(0, 0.8, 0, 1.84, 1.64, 0.3, 0xe8424e); g.box(0, 0.8, 0, 0.3, 1.64, 1.84, 0xe8424e); g.box(0, 1.62, 0, 1.9, 0.1, 1.9, 0xffffff);
  const crate = meshWithOutline(g.build(), R.matToon, R.matOutline); root.add(crate);
  const b = new GB(); b.sph(0, 0, 0, 2.2, 0xff4f6a, 1.15, 2); b.cyl(0, -2.5, 0, 0.25, 0.5, 0xd8a931, 8); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + Math.PI / 4; b.cyl(Math.cos(a) * 0.7, -4.0, Math.sin(a) * 0.7, 0.025, 3.2, 0xffffff, 4, 0, Math.sin(a) * -0.25, Math.cos(a) * 0.25); }
  const balloon = meshWithOutline(b.build(), R.matToon, R.matOutline); balloon.position.y = 7; root.add(balloon);
  root.userData = { crate, balloon };
  return root;
}
