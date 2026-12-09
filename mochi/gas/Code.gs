/**
 * びよもち！ お正月もちもち大乱闘 — Google Apps Script 用
 * 制作: tortam (TOTAM.GAMES)
 *
 * ・doGet で「index」という名前の HTML ファイルを表示します。
 * ・save_ で始まる関数は 5けたのセーブコード（スプレッドシートに保存。初回に自動で作ります）。
 * ・net_ で始まる関数はオンライン対戦の部屋と中継（CacheService。設定不要）。
 */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('びよもち！ お正月もちもち大乱闘')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function cleanDev_(d) { return String(d || '').replace(/[^0-9a-z]/gi, '').slice(0, 40); }

/* =========================================================
   セーブコード（5けた）
   ・コードは1回だけ発行。あとは同じコードに上書きしつづける
   ・同じ端末が2回発行しようとしても、前のコードを返す
   ========================================================= */
var SAVE_MAX = 45000;
function props_() { return PropertiesService.getScriptProperties(); }
function sheet_() {
  var p = props_(), id = p.getProperty('SAVE_SHEET_ID'), ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('びよもち セーブデータ（消さないでください）');
    p.setProperty('SAVE_SHEET_ID', ss.getId());
    ss.getSheets()[0].getRange(1, 1, 1, 4).setValues([['code', 'data', 'updated', 'device']]);
  }
  return ss.getSheets()[0];
}
function rowOf_(code) { return Number(code) - 9998; } // 10000 → 2行目
function ensureRows_(sh, row) { var max = sh.getMaxRows(); if (max < row) sh.insertRowsAfter(max, row - max + 200); }
function validCode_(c) { c = String(c || '').replace(/\D/g, ''); return /^\d{5}$/.test(c) && Number(c) >= 10000 ? c : null; }
function validData_(d) {
  d = String(d || '');
  if (d.length > SAVE_MAX) return null;
  try { var o = JSON.parse(d); if (!o || typeof o !== 'object') return null; } catch (e) { return null; }
  return d;
}
// 保存先：スプレッドシート（だめならスクリプトのプロパティ）
function store_() {
  try {
    var sh = sheet_();
    return {
      used: function (code) { var r = rowOf_(code); if (sh.getMaxRows() < r) return false; return sh.getRange(r, 1).getValue() !== ''; },
      get: function (code) { var r = rowOf_(code); if (sh.getMaxRows() < r) return null; var v = sh.getRange(r, 1, 1, 2).getValues()[0]; return v[0] === '' ? null : String(v[1]); },
      put: function (code, data, dev) { var r = rowOf_(code); ensureRows_(sh, r); sh.getRange(r, 1, 1, 4).setValues([["'" + code, data, new Date(), dev || '']]); }
    };
  } catch (e) {
    var p = props_();
    return {
      used: function (code) { return p.getProperty('sv_' + code) !== null; },
      get: function (code) { return p.getProperty('sv_' + code); },
      put: function (code, data) { p.setProperty('sv_' + code, data); }
    };
  }
}
function save_issue(data, dev) {
  data = validData_(data); if (!data) return { err: 'データがおかしいです' };
  dev = cleanDev_(dev);
  return withLock_(function () {
    var st = store_(), p = props_();
    if (dev) { var had = p.getProperty('dc_' + dev); if (had && st.used(had)) { st.put(had, data, dev); return { code: had, again: true }; } }
    for (var i = 0; i < 60; i++) {
      var code = String(10000 + Math.floor(Math.random() * 90000));
      if (st.used(code)) continue;
      st.put(code, data, dev);
      if (dev) p.setProperty('dc_' + dev, code);
      return { code: code };
    }
    return { err: 'コードがいっぱいです。時間をおいてためしてください' };
  });
}
function save_put(code, data) {
  code = validCode_(code); if (!code) return { err: 'コードがちがいます' };
  data = validData_(data); if (!data) return { err: 'データが大きすぎます' };
  return withLock_(function () {
    var st = store_();
    if (!st.used(code)) return { err: 'このコードは見つかりません' };
    st.put(code, data);
    return { ok: true };
  });
}
function save_get(code) {
  code = validCode_(code); if (!code) return { err: '5けたのコードを入れてください' };
  var d = store_().get(code);
  if (!d) return { err: 'このコードのデータはありません' };
  return { data: d };
}

/* =========================================================
   オンライン対戦（部屋は CacheService）
   二重対策：
   ・1つの端末（device）は同時に1つの部屋にしか入れない
   ・部屋を作るボタンを2回押しても、同じ部屋が返る
   ・同じ端末がもう一度入ろうとしたら、前の席をそのまま返す
   ========================================================= */
var ROOM_TTL = 21600;
var MAX_PLAYERS = 8;
var STALE_MS = 12000;
function cache_() { return CacheService.getScriptCache(); }
function getMeta_(code) { var s = cache_().get('m:' + code); return s ? JSON.parse(s) : null; }
function putMeta_(m) { cache_().put('m:' + m.code, JSON.stringify(m), ROOM_TTL); }
function cleanName_(s) { return String(s || 'ななし').replace(/[<>&"'`\\]/g, '').slice(0, 8) || 'ななし'; }
function cleanSkin_(s) { s = s || {}; return { skin: String(s.skin || 'shiro').slice(0, 20), kine: String(s.kine || 'wood').slice(0, 20), emotes: (s.emotes || []).slice(0, 4).map(function (e) { return String(e).slice(0, 12); }) }; }
function beat_(code, pid) { cache_().put('hb:' + code + ':' + pid, String(Date.now()), ROOM_TTL); }
function findDev_(m, dev) { for (var i = 0; i < m.players.length; i++) if (m.players[i].dev === dev) return m.players[i]; return null; }
function publicMeta_(m) {
  var o = JSON.parse(JSON.stringify(m));
  o.players.forEach(function (p) { delete p.dev; });
  return o;
}
// 前にいた部屋から出す（ホストなら部屋を閉じる）
function leaveOld_(dev, exceptCode) {
  var prev = cache_().get('dev:' + dev);
  if (!prev || prev === exceptCode) return;
  var pm = getMeta_(prev);
  if (pm && !pm.closed) {
    var me = findDev_(pm, dev);
    if (me) {
      if (pm.host === me.pid) pm.closed = true;
      else pm.players = pm.players.filter(function (p) { return p.dev !== dev; });
      putMeta_(pm);
    }
  }
  cache_().remove('dev:' + dev);
}
function net_create(dev, name, skin, settings) {
  dev = cleanDev_(dev); if (!dev) return { err: '端末IDがありません' };
  return withLock_(function () {
    var prev = cache_().get('dev:' + dev);
    if (prev) {
      var pm = getMeta_(prev);
      if (pm && !pm.closed && !pm.started) {
        var me = findDev_(pm, dev);
        if (me && me.pid === pm.host) {
          me.name = cleanName_(name); me.skin = cleanSkin_(skin); if (settings) pm.settings = settings;
          putMeta_(pm); beat_(pm.code, me.pid);
          return { code: pm.code, pid: me.pid, meta: publicMeta_(pm), reused: true };
        }
      }
      leaveOld_(dev, null);
    }
    var code = null;
    for (var i = 0; i < 50; i++) {
      var c = String(1000 + Math.floor(Math.random() * 9000));
      var ex = getMeta_(c);
      if (!ex || ex.closed) { code = c; break; }
    }
    if (!code) return { err: '部屋を作れませんでした。もう一度ためしてね' };
    var pid = Utilities.getUuid().replace(/-/g, '').slice(0, 10);
    var m = { code: code, host: pid, players: [{ pid: pid, dev: dev, name: cleanName_(name), skin: cleanSkin_(skin) }], settings: settings || {}, started: false, closed: false, gameId: 0 };
    putMeta_(m); beat_(code, pid);
    cache_().put('dev:' + dev, code, ROOM_TTL);
    ['s:', 'sig:'].forEach(function (k) { cache_().remove(k + code); });
    return { code: code, pid: pid, meta: publicMeta_(m) };
  });
}
function net_join(code, dev, name, skin) {
  code = String(code || '').replace(/\D/g, '').slice(0, 4);
  dev = cleanDev_(dev); if (!dev) return { err: '端末IDがありません' };
  return withLock_(function () {
    var m = getMeta_(code);
    if (!m || m.closed) return { err: '部屋が見つかりません（番号を確認してね）' };
    var me = findDev_(m, dev);
    if (me) {
      if (me.pid === m.host) return { err: 'これは自分の部屋です' };
      me.name = cleanName_(name); me.skin = cleanSkin_(skin);
      putMeta_(m); beat_(code, me.pid); cache_().put('dev:' + dev, code, ROOM_TTL);
      return { code: code, pid: me.pid, meta: publicMeta_(m), rejoin: true };
    }
    if (m.started) return { err: 'もう試合が始まっています。終わるまで待ってね' };
    var limit = Math.min(MAX_PLAYERS, Number(m.settings && m.settings.max) || MAX_PLAYERS);
    if (m.players.length >= limit) return { err: '満員です' };
    leaveOld_(dev, code);
    var pid = Utilities.getUuid().replace(/-/g, '').slice(0, 10);
    m.players.push({ pid: pid, dev: dev, name: cleanName_(name), skin: cleanSkin_(skin) });
    putMeta_(m); beat_(code, pid); cache_().put('dev:' + dev, code, ROOM_TTL);
    return { code: code, pid: pid, meta: publicMeta_(m) };
  });
}
function net_lobby(code, pid, settings) {
  var m = getMeta_(code);
  if (!m || m.closed) return { err: '部屋がなくなりました' };
  if (!m.players.some(function (p) { return p.pid === pid; })) return { err: '部屋から外れました' };
  beat_(code, pid);
  if (pid === m.host) {
    var keys = m.players.map(function (p) { return 'hb:' + code + ':' + p.pid; });
    var hb = cache_().getAll(keys), t = Date.now();
    var gone = m.players.filter(function (p) { return p.pid !== m.host && !m.started && t - Number(hb['hb:' + code + ':' + p.pid] || 0) > STALE_MS; });
    if (gone.length || settings) {
      m = withLock_(function () {
        var mm = getMeta_(code); if (!mm) return m;
        var ids = gone.map(function (p) { return p.pid; });
        if (!mm.started) mm.players = mm.players.filter(function (p) { return ids.indexOf(p.pid) < 0; });
        gone.forEach(function (p) { if (cache_().get('dev:' + p.dev) === code) cache_().remove('dev:' + p.dev); });
        if (settings && !mm.started) mm.settings = settings;
        putMeta_(mm); return mm;
      });
    }
  }
  var out = publicMeta_(m);
  if (pid === m.host) {
    var ak = m.players.map(function (p) { return 'sig:' + code + ':a:' + p.pid; });
    var got = cache_().getAll(ak); out.answers = {};
    m.players.forEach(function (p) { var v = got['sig:' + code + ':a:' + p.pid]; if (v) out.answers[p.pid] = v; });
  } else {
    out.offer = cache_().get('sig:' + code + ':o:' + pid) || null;
  }
  return out;
}
function net_sig(code, kind, pid, sdp) {
  if (kind !== 'o' && kind !== 'a') return { err: 'bad kind' };
  if (String(sdp).length > 60000) return { err: 'too big' };
  var c = cache_();
  c.put('sig:' + code + ':' + kind + ':' + pid, String(sdp), ROOM_TTL);
  if (kind === 'o') c.remove('sig:' + code + ':a:' + pid);
  return { ok: true };
}
function net_start(code, pid, settings) {
  return withLock_(function () {
    var m = getMeta_(code);
    if (!m || m.closed) return { err: '部屋がなくなりました' };
    if (m.host !== pid) return { err: 'ホストだけがスタートできます' };
    if (m.started) return publicMeta_(m);   // 2回押しても1回だけ
    m.settings = settings; m.started = true; m.gameId = (m.gameId || 0) + 1;
    cache_().remove('s:' + code);
    putMeta_(m); return publicMeta_(m);
  });
}
function net_relobby(code, pid) {
  return withLock_(function () {
    var m = getMeta_(code);
    if (!m || m.host !== pid) return { err: 'ホストではありません' };
    m.started = false; putMeta_(m); return publicMeta_(m);
  });
}
function net_leave(code, pid) {
  return withLock_(function () {
    var m = getMeta_(code);
    if (!m) return { ok: true };
    var me = null; m.players.forEach(function (p) { if (p.pid === pid) me = p; });
    if (!me) return { ok: true };
    if (m.host === pid) m.closed = true;
    else m.players = m.players.filter(function (p) { return p.pid !== pid; });
    if (cache_().get('dev:' + me.dev) === code) cache_().remove('dev:' + me.dev);
    putMeta_(m); return { ok: true };
  });
}
// 直接つながらなかった人のための中継
function net_host(code, snap, pids) {
  var c = cache_();
  if (snap) c.put('s:' + code, String(snap).slice(0, 90000), 600);
  var keys = (pids || []).map(function (p) { return 'i:' + code + ':' + p; });
  var got = keys.length ? c.getAll(keys) : {};
  var out = {};
  (pids || []).forEach(function (p) { var v = got['i:' + code + ':' + p]; if (v) out[p] = v; });
  return out;
}
function net_guest(code, pid, input) {
  var c = cache_();
  if (input) c.put('i:' + code + ':' + pid, String(input).slice(0, 20000), 600);
  return c.get('s:' + code) || '';
}
