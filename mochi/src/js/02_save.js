/* ---------- セーブ（端末＋5けたのセーブコード） ---------- */
const SAVE_KEY = 'biyomochi_save_v1';
const DEV_KEY = 'biyomochi_device';
const HAS_GAS = !!(window.google && google.script && google.script.run);
const AUTOSAVE_MS = 5 * 60 * 1000;

function gcall(fn, ...args) {
  return new Promise((res, rej) => {
    if (!HAS_GAS) { rej(new Error('GAS版でのみ使えます')); return; }
    let done = false;
    const to = setTimeout(() => { if (!done) { done = true; rej(new Error('通信がタイムアウトしました')); } }, 25000);
    try {
      const run = google.script.run
        .withSuccessHandler(v => { if (done) return; done = true; clearTimeout(to); res(v); })
        .withFailureHandler(e => { if (done) return; done = true; clearTimeout(to); rej(new Error((e && e.message) || String(e))); });
      if (typeof run[fn] !== 'function') { done = true; clearTimeout(to); rej(new Error('Code.gs が古いままです。新しい Code.gs に貼り替えて、デプロイし直してください')); return; }
      run[fn](...args);
    } catch (e) { done = true; clearTimeout(to); rej(e); }
  });
}

function defSave() {
  return {
    v: 1, code: null, name: '', coins: 300, xp: 0, lvl: 1, rev: 0, created: Date.now(),
    skin: 'shiro', kine: 'wood', emotes: ['bow', 'biyon', 'spin', 'puru'], pose: 'jump',
    own: { skin: { shiro: 1, kusa: 1, sakura: 1 }, kine: { wood: 1, take: 1 }, emote: { bow: 1, biyon: 1, spin: 1, puru: 1 }, pose: { jump: 1, kineup: 1 } },
    stats: {}, best: { tower: {}, boss: {} }, ach: {}, mis: { day: '', list: [] }, omikuji: '',
    opt: { vol: 0.8, bgm: 0.55, quality: 'auto', shake: 1, touch: 'auto' },
    last: { mode: 'stock', stage: 'usu', cpus: 3, diff: 1, stocks: 3, time: 180, team: false, bossDiff: 0, towerLv: 0, allies: 1 },
    gacha: 0,
  };
}
function fixSave(s) {
  const d = defSave();
  if (!s || typeof s !== 'object') return d;
  for (const k in d) if (s[k] === undefined) s[k] = d[k];
  for (const k of ['own', 'opt', 'last', 'best', 'mis']) for (const kk in d[k]) if (s[k][kk] === undefined) s[k][kk] = d[k][kk];
  for (const k in d.own) for (const kk in d.own[k]) s.own[k][kk] = 1;
  if (!SKIN[s.skin]) s.skin = 'shiro';
  if (!KINE[s.kine]) s.kine = 'wood';
  if (!POSE[s.pose]) s.pose = 'jump';
  s.emotes = (s.emotes || []).filter(e => EMOTE[e]).slice(0, 4);
  while (s.emotes.length < 4) for (const e of ['bow', 'biyon', 'spin', 'puru']) if (s.emotes.length < 4 && !s.emotes.includes(e)) s.emotes.push(e);
  return s;
}
let save;
try { save = fixSave(JSON.parse(localStorage.getItem(SAVE_KEY) || 'null')); } catch (e) { save = defSave(); }
const HAD_LOCAL = !!localStorage.getItem(SAVE_KEY);
const DEVICE_ID = (() => {
  let d = localStorage.getItem(DEV_KEY);
  if (!d || d.length < 12) { d = 'd' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36); localStorage.setItem(DEV_KEY, d); }
  return d;
})();

const cloud = { dirty: false, busy: false, lastAt: 0, issuing: null, lastErr: '' };
function writeSave() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { }
  cloud.dirty = true;
}
function packSave() { save.rev = (save.rev || 0) + 1; save.saved = Date.now(); return JSON.stringify(save); }

// セーブコードを発行（1回だけ。2回押しても同じ処理を待つ）
function cloudIssue() {
  if (save.code) return Promise.resolve(save.code);
  if (!HAS_GAS) return Promise.resolve(null);
  if (cloud.issuing) return cloud.issuing;
  cloud.issuing = (async () => {
    try {
      const r = await gcall('save_issue', packSave(), DEVICE_ID);
      if (!r || r.err) throw new Error(r && r.err || '発行できませんでした');
      save.code = r.code; writeSave(); cloud.dirty = false; cloud.lastAt = Date.now();
      return save.code;
    } finally { cloud.issuing = null; }
  })();
  return cloud.issuing;
}
async function cloudSave(showToast) {
  if (!HAS_GAS) return false;
  if (!save.code) { try { await cloudIssue(); if (showToast) toast(`セーブしました　コード ${save.code}`); return true; } catch (e) { cloud.lastErr = e.message; return false; } }
  if (cloud.busy) return false;
  cloud.busy = true;
  try {
    const r = await gcall('save_put', save.code, packSave());
    if (!r || r.err) throw new Error(r && r.err || 'セーブできませんでした');
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { }
    cloud.dirty = false; cloud.lastAt = Date.now(); cloud.lastErr = '';
    if (showToast) toast(`セーブしました　コード ${save.code}`);
    return true;
  } catch (e) { cloud.lastErr = e.message; if (showToast) toast('セーブできませんでした：' + e.message); return false; }
  finally { cloud.busy = false; }
}
async function cloudLoad(code) {
  code = String(code || '').replace(/\D/g, '');
  if (code.length !== 5) throw new Error('5けたのコードを入れてください');
  const r = await gcall('save_get', code);
  if (!r || r.err) throw new Error(r && r.err || '読みこめませんでした');
  let data; try { data = JSON.parse(r.data); } catch (e) { throw new Error('データがこわれています'); }
  save = fixSave(data); save.code = code;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { }
  cloud.dirty = false; cloud.lastAt = Date.now();
}
setInterval(() => { if (cloud.dirty && save.code) cloudSave(false).then(ok => { if (ok) toast(`自動セーブしました（${save.code}）`, 1600); }); }, AUTOSAVE_MS);

/* ---------- 進みぐあい：小判・経験値・ミッション・実績 ---------- */
const pending = { lvups: [], unlocks: [], achs: [] };
function xpNeed(l) { return 90 + l * 45; }
function addCoins(n) { save.coins = Math.max(0, Math.floor(save.coins + n)); writeSave(); }
function addXP(n) {
  save.xp += Math.floor(n);
  while (save.xp >= xpNeed(save.lvl)) {
    save.xp -= xpNeed(save.lvl); save.lvl++;
    const rw = LV_REWARD[save.lvl];
    pending.lvups.push(save.lvl);
    if (rw) grantReward(rw, `レベル${save.lvl}`);
  }
  writeSave();
}
function owns(kind, id) { return !!(save.own[kind] && save.own[kind][id]); }
function grantReward(rw, why) {
  if (rw.c) save.coins += rw.c;
  for (const kind of ['skin', 'kine', 'emote', 'pose']) {
    if (rw[kind] && !owns(kind, rw[kind])) { save.own[kind][rw[kind]] = 1; pending.unlocks.push({ kind, id: rw[kind], why }); }
  }
  writeSave();
}
function itemName(kind, id) {
  return kind === 'skin' ? SKIN[id].name : kind === 'kine' ? KINE[id].name : kind === 'emote' ? EMOTE[id].name : POSE[id].name;
}
function ensureMissions() {
  const day = todayKey();
  if (save.mis.day === day && save.mis.list.length) return;
  const pool = shuffle(MISSION_POOL.slice());
  const list = [], used = new Set();
  for (const m of pool) { if (used.has(m.k)) continue; used.add(m.k); list.push({ k: m.k, n: m.n, t: m.t.replace('{n}', m.n), c: m.c, p: 0, got: 0 }); if (list.length >= 3) break; }
  save.mis = { day, list }; writeSave();
}
// 何かをしたら記録する（ミッションと実績が進む）
function track(k, n = 1) {
  if (MATCH_TRACK_OFF()) return;
  save.stats[k] = (save.stats[k] || 0) + n;
  ensureMissions();
  for (const m of save.mis.list) if (m.k === k && m.p < m.n) { m.p = Math.min(m.n, m.p + n); if (m.p >= m.n) toast(`ミッション達成！「${m.t}」`); }
  for (const a of ACHS) if (!save.ach[a.id] && a.k === k && save.stats[k] >= a.n) {
    save.ach[a.id] = 1; save.coins += a.c; pending.achs.push(a);
    grantReward({ skin: a.skin, kine: a.kine }, a.t);
    toast(`実績「${a.t}」　小判 ${a.c} 枚`);
  }
  writeSave();
}
let MATCH_TRACK_OFF = () => false;
function missionReady() { ensureMissions(); return save.mis.list.some(m => m.p >= m.n && !m.got); }
