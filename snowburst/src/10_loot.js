/* ===================================================================
   loot: floor loot, presents (chests), supply sleigh drops
   =================================================================== */
const LOOT_VIS_DIST = 70;

function rollRarity(rng, bias = 0) {
  const w = [[0, 40 - bias * 20], [1, 30], [2, 18 + bias * 6], [3, 8 + bias * 6], [4, 3 + bias * 6], [5, 0.4 + bias * 2]];
  return rng.w(w.map(([r, x]) => [r, Math.max(0.1, x)]));
}
function rollWeapon(rng, bias = 0) {
  const k = rng.w(WEAPON_KEYS.map(k => [k, WEAPONS[k].w]));
  const d = WEAPONS[k];
  const r = clamp(rollRarity(rng, bias), d.rar[0], d.rar[1]);
  return { kind: 'weapon', k, r };
}
function rollItem(rng) { const k = rng.w(ITEM_KEYS.map(k => [k, ITEMS[k].w])); return { kind: 'item', k, n: ITEMS[k].kind === 'throw' ? rng.i(1, 2) : ITEMS[k].kind === 'heal' && k === 'cookie' ? rng.i(2, 4) : 1 }; }
function ammoFor(k) { return WEAPONS[k].ammo; }

function lootMesh(l) {
  let geo;
  if (l.kind === 'weapon') geo = weaponGeo(l.k, l.r, 'ws0');
  else if (l.kind === 'item') geo = itemGeo(l.k);
  else geo = itemGeo(l.k);
  const m = meshWithOutline(geo, R.matToon, R.matOutlineThin, false);
  if (l.kind === 'weapon') m.scale.setScalar(1.25);
  // rarity ring
  const ring = new THREE.Mesh(_ringGeo || (_ringGeo = new THREE.RingGeometry(0.45, 0.6, 20).rotateX(-Math.PI / 2)), new THREE.MeshBasicMaterial({ color: l.kind === 'weapon' ? RARITY[l.r].hex : l.kind === 'item' ? new THREE.Color(ITEMS[l.k].color).getHex() : 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }));
  ring.position.y = -0.25;
  const g = new THREE.Group(); g.add(m); g.add(ring); g.userData.inner = m;
  if (l.kind === 'weapon' && l.r >= 2) { const b = makeBeam(l.r); b.scale.set(1, l.r >= 4 ? 1.3 : 0.8, 1); g.add(b); g.userData.beam = b; }
  return g;
}
let _ringGeo = null;
/* spawn a loot entity. pop = launch out from point */
function spawnLoot(d, x, y, z, pop = false, id = null, broadcast = true) {
  const l = { id: id || (NET.role === 'guest' && !G.setup ? -1 : G.nextLoot++), kind: d.kind, k: d.k, r: d.r || 0, n: d.n || 1, mag: d.mag, x, y, z, vx: 0, vy: 0, vz: 0, rest: !pop, t: 0, mesh: null, dead: false };
  if (l.kind === 'ammo' && !l.n) l.n = AMMO[l.k].pick;
  if (pop) { const a = Math.random() * TAU, s = rand(1.5, 3.5); l.vx = Math.cos(a) * s; l.vz = Math.sin(a) * s; l.vy = rand(4, 7); }
  G.loot.push(l);
  if (broadcast && NET.role === 'host') netBroadcast('loot', lootPack(l));
  return l;
}
function lootPack(l) { return { id: l.id, kd: l.kind, k: l.k, r: l.r, n: l.n, mg: l.mag != null ? l.mag : -1, x: r2(l.x), y: r2(l.y), z: r2(l.z), vx: r1(l.vx), vy: r1(l.vy), vz: r1(l.vz) }; }
function removeLoot(l) { l.dead = true; if (l.mesh) { R.scene.remove(l.mesh); l.mesh = null; } }
function updateLoot(dt, cam) {
  const cx = cam.position.x, cz = cam.position.z;
  for (let i = G.loot.length - 1; i >= 0; i--) {
    const l = G.loot[i];
    if (l.dead) { G.loot.splice(i, 1); continue; }
    l.t += dt;
    if (!l.rest) {
      l.vy -= GRAV * dt; l.x += l.vx * dt; l.z += l.vz * dt; l.y += l.vy * dt;
      const g = groundAt(l.x, l.z, l.y + 0.6) + 0.35;
      if (l.y <= g) { l.y = g; if (l.vy < -3) l.vy *= -0.3; else { l.vy = 0; l.rest = true; } l.vx *= 0.6; l.vz *= 0.6; }
    }
    const d = Math.abs(l.x - cx) + Math.abs(l.z - cz);
    const vis = d < LOOT_VIS_DIST;
    if (vis && !l.mesh) { l.mesh = lootMesh(l); R.scene.add(l.mesh); }
    else if (!vis && l.mesh) { R.scene.remove(l.mesh); l.mesh = null; }
    if (l.mesh) {
      l.mesh.position.set(l.x, l.y + Math.sin(l.t * 2 + l.id) * 0.08, l.z);
      l.mesh.userData.inner.rotation.y = l.t * 1.2;
      if (l.mesh.userData.beam) l.mesh.userData.beam.material.uniforms.t.value = l.t;
      if (l.kind === 'weapon' && l.r >= 3 && Math.random() < dt * 3) emit('spark', l.x, l.y, l.z, 1, { col: RARITY[l.r].hex });
    }
  }
}
/* pick up: returns true if taken */
function tryPickup(a, l, manual) {
  if (l.dead) return false;
  if (NET.role === 'guest') {
    if (a.isLocal) { if (l._req && G.t - l._req < 1) return false; l._req = G.t; netSend('pick', { id: l.id, cur: a.inv.cur, m: manual ? 1 : 0 }); }
    return false;
  }
  const ok = grantLoot(a, l, manual);
  if (ok) { removeLoot(l); if (NET.role === 'host') netBroadcast('take', { id: l.id, a: a.id, cur: a.inv.cur }); }
  return ok;
}
/* give loot contents to actor (inventory logic). returns true if fully consumed */
function grantLoot(a, l, manual) {
  const inv = a.inv;
  if (l.kind === 'ammo') {
    const max = AMMO[l.k].max, cur = inv.ammo[l.k];
    if (cur >= max) return false;
    inv.ammo[l.k] = Math.min(max, cur + l.n);
    pickupFx(a, AMMO[l.k].name + ' +' + l.n, AMMO[l.k].color, 0);
    return true;
  }
  if (l.kind === 'item') {
    const left = invAddItem(a, l.k, l.n);
    if (left === l.n) {
      if (!manual) return false;
      // swap with current slot
      swapCurrent(a, { k: l.k, n: l.n }, l);
      return true;
    }
    pickupFx(a, ITEMS[l.k].name + (l.n - left > 1 ? ' ×' + (l.n - left) : ''), ITEMS[l.k].color, 0);
    if (left > 0) { l.n = left; return false; }
    return true;
  }
  // weapon
  const w = { k: l.k, r: l.r, mag: l.mag != null && l.mag >= 0 ? l.mag : WEAPONS[l.k].mag };
  const free = invFree(a);
  if (free >= 0) { inv.slots[free] = w; if (!curSlot(a) || a.isBot) inv.cur = free; }
  else { if (!manual) return false; swapCurrent(a, w, l); }
  // bonus ammo with the weapon
  const am = WEAPONS[l.k].ammo; if (am) inv.ammo[am] = Math.min(AMMO[am].max, inv.ammo[am] + Math.ceil(AMMO[am].pick * 0.6));
  pickupFx(a, RARITY[l.r].name + ' ' + WEAPONS[l.k].name, RARITY[l.r].color, l.r);
  return true;
}
function swapCurrent(a, item, l) {
  const cur = curSlot(a);
  a.inv.slots[a.inv.cur] = item;
  if (cur && hostSide()) {
    const d = WEAPONS[cur.k] ? { kind: 'weapon', k: cur.k, r: cur.r, mag: cur.mag } : { kind: 'item', k: cur.k, n: cur.n };
    spawnLoot(d, a.x, a.y + 0.5, a.z, true);
  }
  void l;
}
function pickupFx(a, label, col, r) {
  if (a.isLocal) { HUD.pickup(label, col); sfx(r >= 3 ? 'pickup_rare' : 'pickup', null, 0.7); }
}
/* auto pickup (ammo / matching items) for local player and bots */
function autoPickup(a) {
  if (a.state !== 'alive' || a.sled) return;
  for (const l of G.loot) {
    if (l.dead || !l.rest || (l.kind !== 'ammo' && !(l.kind === 'item' && invFindItem(a, l.k) >= 0))) continue;
    if (Math.abs(l.x - a.x) < 1.3 && Math.abs(l.z - a.z) < 1.3 && Math.abs(l.y - a.y) < 1.6) tryPickup(a, l, false);
  }
}
function dropInventory(a) {
  if (!hostSide()) return;
  for (const s of a.inv.slots) if (s) spawnLoot(WEAPONS[s.k] ? { kind: 'weapon', k: s.k, r: s.r, mag: s.mag } : { kind: 'item', k: s.k, n: s.n }, a.x, a.y + 0.8, a.z, true);
  for (const k of ['snow', 'ice', 'bomb', 'mat']) if (a.inv.ammo[k] > 5) spawnLoot({ kind: 'ammo', k, n: Math.min(a.inv.ammo[k], AMMO[k].pick * 2) }, a.x, a.y + 0.8, a.z, true);
}

/* ---------------- chests ---------------- */
function placeChests(rng, density = 1) {
  G.chests = [];
  let id = 1;
  for (const c of W.chestSpots) {
    if (rng.n() > 0.82 * density) continue;
    const ch = { id: id++, x: c.x, y: c.y, z: c.z, open: false, t: 0, mesh: null, lid: null, ry: rng.r(0, TAU) };
    const g = chestGeos();
    const root = new THREE.Group(); root.position.set(ch.x, ch.y, ch.z); root.rotation.y = ch.ry;
    const base = meshWithOutline(g.base, R.matToon, R.matOutline, true); root.add(base);
    const lid = meshWithOutline(g.lid, R.matToon, R.matOutline, true); lid.position.y = 0.84; root.add(lid);
    R.scene.add(root); ch.mesh = root; ch.lid = lid;
    G.chests.push(ch);
  }
}
function openChest(ch, a) {
  if (ch.open) return;
  if (NET.role === 'guest') { if (ch._req && G.t - ch._req < 1.2) return; ch._req = G.t; netSend('open', { id: ch.id, sup: ch.supply ? 1 : 0 }); return; }
  doOpenChest(ch, a, null);
}
/* host decides contents and broadcasts; guests replay with given list */
function doOpenChest(ch, a, list) {
  if (ch.open) return;
  ch.open = true; ch.t = 0;
  const legend = ch.supply;
  if (!list) {
    const rng = new RNG((G.seed ^ (ch.id * 7919) ^ Math.floor(G.t * 10)) >>> 0);
    list = [];
    const w = rollWeapon(rng, legend ? 2.2 : 0.6); if (legend) w.r = Math.max(w.r, rng.n() < 0.4 ? 5 : 4); w.r = clamp(w.r, WEAPONS[w.k].rar[0], WEAPONS[w.k].rar[1]); if (legend && rng.n() < 0.5) { w.k = rng.p(['minigun', 'launcher', 'sniper']); w.r = rng.n() < 0.5 ? 5 : 4; }
    list.push(w);
    list.push({ kind: 'ammo', k: WEAPONS[w.k].ammo || 'snow', n: (AMMO[WEAPONS[w.k].ammo || 'snow'].pick) * (legend ? 2 : 1) });
    list.push(rollItem(rng));
    if (rng.n() < 0.5 || legend) list.push(rollItem(rng));
    if (legend) { list.push({ kind: 'item', k: 'jacket', n: 1 }); list.push({ kind: 'item', k: 'firework', n: 2 }); }
    if (rng.n() < 0.4) list.push({ kind: 'ammo', k: 'mat', n: 30 });
  }
  const spawned = [];
  for (const d of list) { const l = spawnLoot(d, ch.x, ch.y + 1.0, ch.z, true, d.id || null, false); spawned.push(l); }
  if (NET.role === 'host') netBroadcast('chest', { id: ch.id, sup: ch.supply ? 1 : 0, a: a ? a.id : 0, list: spawned.map(lootPack) });
  const best = Math.max(...list.filter(d => d.kind === 'weapon').map(d => d.r), 0);
  emit('confetti', ch.x, ch.y + 1.2, ch.z, best >= 4 ? 70 : 34, best >= 4 ? { cols: [0xffd23f, 0xffb52e, 0xffffff] } : {});
  sfx(best >= 4 ? 'chest_legend' : 'chest', ch, 1);
  if (a) { a.chests++; if (a.isLocal) { missionTick('chests', 1); if (best >= 4) HUD.big(RARITY[best].name + '!', '', 'gold'); } }
}
function updateChests(dt) {
  for (const ch of G.chests) {
    if (ch.open && ch.lid) {
      ch.t += dt;
      const k = Math.min(1, ch.t * 4);
      ch.lid.position.y = 0.84 + k * 1.2 + Math.max(0, ch.t - 0.25) * 3; ch.lid.rotation.x = -k * 1.8 - ch.t * 4; ch.lid.rotation.z = ch.t * 3;
      if (ch.t > 1.0) { ch.mesh.remove(ch.lid); ch.lid = null; }
    } else if (!ch.open && ch.mesh && Math.random() < dt * 1.5 && G.me && Math.abs(ch.x - G.me.x) + Math.abs(ch.z - G.me.z) < 40) emit('spark', ch.x, ch.y + 1, ch.z, 1, { col: 0xffd23f });
  }
}
function scatterFloorLoot(rng, density = 1) {
  for (const s of W.lootSpots) {
    if (rng.n() > 0.62 * (s.w || 1) * density) continue;
    const x = s.x + rng.r(-0.6, 0.6), z = s.z + rng.r(-0.6, 0.6), y = groundAt(x, z, s.y + 0.5) + 0.35;
    const roll = rng.n();
    if (roll < 0.42) { const w = rollWeapon(rng, 0); spawnLoot(w, x, y, z, false, null, false); spawnLoot({ kind: 'ammo', k: WEAPONS[w.k].ammo || 'snow' }, x + 0.6, y, z + 0.3, false, null, false); }
    else if (roll < 0.78) spawnLoot(rollItem(rng), x, y, z, false, null, false);
    else spawnLoot({ kind: 'ammo', k: rng.w([['snow', 5], ['ice', 2], ['bomb', 1], ['mat', 3]]) }, x, y, z, false, null, false);
  }
}

/* ---------------- Santa's supply sleigh (in-match event) ---------------- */
function startSupplySleigh(seed) {
  const rng = new RNG(seed);
  const st = G.storm;
  // fly across the current safe zone
  const cx = st ? st.nx : 0, cz = st ? st.nz : 0, r = st ? Math.max(30, st.nr * 0.8) : 120;
  const ang = rng.r(0, TAU);
  const target = { x: cx + Math.cos(ang) * rng.r(0, r * 0.6), z: cz + Math.sin(ang) * rng.r(0, r * 0.6) };
  const dir = rng.r(0, TAU), L = 380;
  const sx = target.x - Math.cos(dir) * L / 2, sz = target.z - Math.sin(dir) * L / 2;
  const mesh = buildDropSleigh(); mesh.scale.setScalar(0.6); R.scene.add(mesh);
  G.supplySleigh = { sx, sz, dx: Math.cos(dir), dz: Math.sin(dir), L, t: 0, speed: 38, dropAt: L / 2, dropped: false, mesh, target };
  HUD.big('サンタの補給ソリ 接近！', '超レア物資が投下される。マップのマークを目指せ', 'gold');
  sfx('supply', null, 0.9);
}
function updateSupplySleigh(dt) {
  const s = G.supplySleigh; if (!s) return;
  s.t += dt; const d = s.t * s.speed;
  const x = s.sx + s.dx * d, z = s.sz + s.dz * d, y = 110;
  s.mesh.position.set(x, y, z); s.mesh.rotation.y = Math.atan2(s.dx, s.dz);
  if (Math.random() < dt * 20) emit('trail', x - s.dx * 6, y, z - s.dz * 6, 2, { cols: [0xffd23f, 0xffffff, 0xff4f6a] });
  if (!s.dropped && d >= s.dropAt) { s.dropped = true; if (hostSide()) spawnSupply(x, z, y - 4); }
  if (d > s.L + 60) { R.scene.remove(s.mesh); G.supplySleigh = null; }
}
function spawnSupply(x, z, y, id) {
  const m = buildSupplyModel(); m.position.set(x, y, z); R.scene.add(m);
  const s = { id: id || 900 + G.supply.length, x, y, z, landed: false, open: false, mesh: m, supply: true, t: 0 };
  G.supply.push(s);
  if (NET.role === 'host') netBroadcast('sup', { id: s.id, x: r2(x), y: r2(y), z: r2(z) });
  return s;
}
function updateSupply(dt) {
  for (const s of G.supply) {
    s.t += dt;
    if (!s.landed) {
      const g = groundAt(s.x, s.z, s.y);
      s.y -= 6 * dt; s.mesh.rotation.y += dt * 0.5;
      if (s.y <= g) { s.y = g; s.landed = true; s.mesh.userData.balloon.visible = false; emit('confetti', s.x, s.y + 1, s.z, 40); emit('puff', s.x, s.y, s.z, 20, { size: 0.3 }); sfx('land', s, 1); }
      s.mesh.position.set(s.x, s.y, s.z);
    } else if (!s.open && Math.random() < dt * 8) emit('spark', s.x, s.y + 1.6, s.z, 1, { col: 0xffd23f });
    if (s.open && s.mesh) { R.scene.remove(s.mesh); s.mesh = null; }
  }
}
