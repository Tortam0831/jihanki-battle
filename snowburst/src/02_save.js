/* ===================================================================
   save data  (local + 5 digit cloud code via GAS)
   =================================================================== */
const SAVE_KEY = 'snowburst_save_v1';
const DEVICE_KEY = 'snowburst_device';
const AUTO_SAVE_MS = 5 * 60 * 1000;

function defaultSettings() {
  return {
    sens: 1.0, touchSens: 1.0, gyro: false, gyroSens: 1.0, invertY: false, fov: 78,
    quality: IS_TOUCH ? 'mid' : 'high', fps: false, view: 'tps', autoFire: IS_TOUCH, aimAssist: IS_TOUCH,
    autoSprint: true, toggleAim: IS_TOUCH, vol: 0.8, sfx: 0.9, music: 0.55, showFps: false,
    layout: null, layoutV: 0, fireL: false, btnScale: 1.0, shake: 1.0, dmgNums: true, botDiff: 'normal',
  };
}
function defaultSave() {
  const outfitEq = {}; for (const c of CLASS_KEYS) outfitEq[c] = c + '0';
  return {
    v: 1, code: null, name: '', lv: 1, xp: 0, coins: 600, tickets: 0,
    bp: { xp: 0, premium: false, got: 0, gotP: 0 },
    rp: 0, rpBest: 0,
    own: { outfit: CLASS_KEYS.map(c => c + '0'), wskin: ['ws0'], emote: ['em0', 'em1'], trail: ['tr0'], title: ['ti0'] },
    eq: { cls: 'elf', outfit: outfitEq, wskin: 'ws0', emotes: ['em0', 'em1', null, null], trail: 'tr0', title: 'ti0' },
    stats: { matches: 0, wins: 0, kills: 0, deaths: 0, damage: 0, top10: 0, playTime: 0, heads: 0, chests: 0, builds: 0, yetiKills: 0, bestKills: 0, tdmWins: 0, zoneWins: 0, travel: 0 },
    missions: { day: '', list: [] },
    shop: { day: '', items: [] },
    settings: defaultSettings(),
    tutorial: false,
    updated: 0,
  };
}
let save = defaultSave();
let saveDirty = false, lastCloudSave = 0, cloudBusy = false, cloudMsg = '';

function mergeDeep(base, src) {
  if (!src || typeof src !== 'object') return base;
  for (const k in src) {
    if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) mergeDeep(base[k], src[k]);
    else if (src[k] !== undefined) base[k] = src[k];
  }
  return base;
}
function loadLocal() {
  try {
    const s = localStorage.getItem(SAVE_KEY);
    if (s) save = mergeDeep(defaultSave(), JSON.parse(s));
  } catch (e) { save = defaultSave(); }
  // ensure defaults present
  for (const c of CLASS_KEYS) { if (!save.own.outfit.includes(c + '0')) save.own.outfit.push(c + '0'); if (!save.eq.outfit[c]) save.eq.outfit[c] = c + '0'; }
}
function writeLocal() { try { save.updated = Date.now(); localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { } }
function markDirty() { saveDirty = true; writeLocal(); }
function deviceId() {
  let d = null; try { d = localStorage.getItem(DEVICE_KEY); } catch (e) { }
  if (!d) { d = 'D' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); try { localStorage.setItem(DEVICE_KEY, d); } catch (e) { } }
  return d;
}
/* identity used by the online lobby: the save code (same person on any device) or this device */
function playerCid() { return save.code ? 'S' + save.code : deviceId(); }

function cloudPayload() { const s = JSON.parse(JSON.stringify(save)); return JSON.stringify(s); }

/* issue a code once. never re-issued while one exists */
async function cloudEnsureCode() {
  if (!GAS || save.code || cloudBusy) return;
  cloudBusy = true; cloudMsg = 'セーブコードを発行中…';
  try {
    const r = await gcall('save_new', cloudPayload(), deviceId());
    if (r && r.code) { save.code = r.code; lastCloudSave = Date.now(); saveDirty = false; writeLocal(); cloudMsg = 'セーブコードを発行しました'; uiSaveChanged(); toastMsg('セーブコード ' + r.code + ' を発行しました。メモしておくと別の端末でも続きから遊べます', 7000); }
    else cloudMsg = (r && r.err) || '発行できませんでした';
  } catch (e) { cloudMsg = 'オフライン（' + e.message + '）'; }
  cloudBusy = false;
}
async function cloudSave(force) {
  if (!GAS) return false;
  if (!save.code) { await cloudEnsureCode(); return !!save.code; }
  if (cloudBusy) return false;
  if (!force && !saveDirty) { lastCloudSave = Date.now(); return true; }
  cloudBusy = true; cloudMsg = '保存中…'; uiSaveChanged();
  let ok = false;
  try {
    const r = await gcall('save_put', save.code, cloudPayload());
    if (r && r.ok) { ok = true; saveDirty = false; lastCloudSave = Date.now(); cloudMsg = '保存しました ' + new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }); }
    else cloudMsg = (r && r.err) || '保存できませんでした';
  } catch (e) { cloudMsg = '保存に失敗（通信）'; }
  cloudBusy = false; uiSaveChanged();
  return ok;
}
async function cloudLoad(code) {
  code = String(code || '').replace(/\D/g, '');
  if (code.length !== 5) throw new Error('5けたの数字を入れてください');
  const r = await gcall('save_get', code);
  if (!r || r.err) throw new Error((r && r.err) || '読み込めませんでした');
  const data = JSON.parse(r.data);
  save = mergeDeep(defaultSave(), data);
  save.code = code; saveDirty = false; lastCloudSave = Date.now();
  writeLocal();
  return true;
}
function startAutoSave() {
  setInterval(() => { if (GAS) cloudSave(false); }, AUTO_SAVE_MS);
  // also check every 30s in case a timer was throttled while in background
  setInterval(() => { if (GAS && save.code && Date.now() - lastCloudSave > AUTO_SAVE_MS + 20000) cloudSave(false); }, 30000);
}
function nextAutoSaveIn() { return Math.max(0, AUTO_SAVE_MS - (Date.now() - lastCloudSave)); }

/* ------------- progression helpers ------------- */
function todayKey() { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
function refreshDaily() {
  const day = todayKey();
  if (save.missions.day !== day) {
    const rng = new RNG(hashStr(day + (save.code || deviceId())));
    const pool = MISSION_POOL.slice(); const list = [];
    for (let i = 0; i < 3; i++) { const m = pool.splice(rng.i(0, pool.length - 1), 1)[0]; const lv = rng.i(0, 2); list.push({ k: m.k, t: m.t.replace('{n}', fmtNum(m.n[lv])), n: m.n[lv], prog: 0, done: false, xp: m.xp + lv * 200 }); }
    save.missions = { day, list };
  }
  if (save.shop.day !== day) {
    const rng = new RNG(hashStr('shop' + day));
    const items = [];
    const cands = [];
    for (const k in COSMETIC_SETS) for (const c of COSMETIC_SETS[k]) if (c.price) cands.push({ kind: k, id: c.id, price: c.price });
    for (let i = 0; i < 6 && cands.length; i++) items.push(cands.splice(rng.i(0, cands.length - 1), 1)[0]);
    save.shop = { day, items };
  }
}
function owns(kind, id) { return save.own[kind] && save.own[kind].includes(id); }
function grant(kind, id) { if (!save.own[kind]) save.own[kind] = []; if (!save.own[kind].includes(id)) save.own[kind].push(id); }
function grantReward(rw) {
  if (!rw) return null;
  if (rw.kind === 'coins') { save.coins += rw.n; return 'コイン ' + rw.n; }
  if (rw.kind === 'tickets') { save.tickets += rw.n; return 'チケット ' + rw.n; }
  const c = cosById(rw.kind, rw.id); grant(rw.kind, rw.id);
  return ({ outfit: '衣装', wskin: '武器スキン', emote: 'エモート', trail: '降下エフェクト', title: '称号' }[rw.kind]) + '「' + c.name + '」';
}
/* returns list of reward strings for level ups and bp tiers */
function addXP(xp) {
  const out = [];
  save.xp += xp;
  while (save.xp >= xpForLevel(save.lv)) { save.xp -= xpForLevel(save.lv); save.lv++; save.coins += 100; save.tickets += 10; out.push({ t: 'lv', v: save.lv }); }
  save.bp.xp += xp;
  const tier = Math.min(BP_TIERS, Math.floor(save.bp.xp / BP_XP));
  while (save.bp.got < tier) { save.bp.got++; const s = grantReward(bpReward(save.bp.got, false)); if (s) out.push({ t: 'bp', v: save.bp.got, s }); }
  if (save.bp.premium) while (save.bp.gotP < tier) { save.bp.gotP++; const s = grantReward(bpReward(save.bp.gotP, true)); if (s) out.push({ t: 'bpp', v: save.bp.gotP, s }); }
  return out;
}
function missionProgress(k, n) {
  const res = [];
  for (const m of save.missions.list) {
    if (m.k !== k || m.done) continue;
    m.prog = Math.min(m.n, m.prog + n);
    if (m.prog >= m.n) { m.done = true; res.push(m); }
  }
  return res;
}
function bpTier() { return Math.min(BP_TIERS, Math.floor(save.bp.xp / BP_XP)); }
