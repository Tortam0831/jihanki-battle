/**
 * SNOWBURST（スノーバースト）雪合戦バトルロイヤル — Google Apps Script サーバー
 * a TOTAM.GAMES production / game design & programming : tortam
 *
 * ・doGet で「index」という名前の HTML ファイルを表示します。
 * ・save_ … 5けたのセーブコード（スプレッドシートに保存。最初に1回だけ発行し、その後は同じコードを使い続けます）
 * ・net_  … オンライン対戦の部屋（CacheService）と、WebRTC の接続準備・中継
 *
 * デプロイ:「ウェブアプリ」/ 次のユーザーとして実行: 自分 / アクセスできるユーザー: 全員
 */

function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('SNOWBURST 雪合戦バトルロイヤル')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* =========================================================
   セーブ（5けたコード）
   ========================================================= */
var SAVE_SHEET = 'saves';
var CHUNK = 40000, MAX_CHUNKS = 10;

function sheet_() {
  var props = PropertiesService.getScriptProperties();
  var ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { ss = null; }
  if (!ss) {
    var id = props.getProperty('SB_SHEET_ID');
    if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
    if (!ss) { ss = SpreadsheetApp.create('SNOWBURST セーブデータ'); props.setProperty('SB_SHEET_ID', ss.getId()); }
  }
  var sh = ss.getSheetByName(SAVE_SHEET);
  if (!sh) {
    sh = ss.insertSheet(SAVE_SHEET);
    var head = ['code', 'device', 'created', 'updated', 'size'];
    for (var i = 0; i < MAX_CHUNKS; i++) head.push('data' + i);
    sh.getRange(1, 1, 1, head.length).setValues([head]);
    sh.getRange('A:B').setNumberFormat('@');
    sh.setFrozenRows(1);
  }
  return sh;
}
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function findRow_(sh, col, value) {
  if (!value) return 0;
  var ck = 'sbrow_' + col + '_' + value, cache = CacheService.getScriptCache();
  var hit = cache.get(ck);
  if (hit) {
    var r = Number(hit);
    if (r > 1 && r <= sh.getLastRow() && String(sh.getRange(r, col).getValue()) === String(value)) return r;
  }
  var last = sh.getLastRow(); if (last < 2) return 0;
  var f = sh.getRange(2, col, last - 1, 1).createTextFinder(String(value)).matchEntireCell(true).findNext();
  if (!f) return 0;
  cache.put(ck, String(f.getRow()), 21600);
  return f.getRow();
}
function writeData_(sh, row, payload) {
  var s = String(payload || '');
  if (s.length > CHUNK * MAX_CHUNKS) return false;
  var cells = [];
  for (var i = 0; i < MAX_CHUNKS; i++) cells.push(s.slice(i * CHUNK, (i + 1) * CHUNK));
  sh.getRange(row, 4, 1, 2 + MAX_CHUNKS).setValues([[new Date(), s.length].concat(cells)]);
  return true;
}
function readData_(sh, row) {
  var v = sh.getRange(row, 6, 1, MAX_CHUNKS).getValues()[0];
  return v.join('');
}
function validPayload_(p) {
  if (typeof p !== 'string' || p.length < 2 || p.length > CHUNK * MAX_CHUNKS) return false;
  try { var o = JSON.parse(p); return o && typeof o === 'object'; } catch (e) { return false; }
}

/* 新しいコードを発行（同じ端末が2回押しても、同じコードを返す） */
function save_new(payload, device) {
  if (!validPayload_(payload)) return { err: 'データが不正です' };
  device = String(device || '').slice(0, 40);
  return withLock_(function () {
    var sh = sheet_();
    var row = findRow_(sh, 2, device);
    if (row) {
      writeData_(sh, row, payload);
      return { code: String(sh.getRange(row, 1).getValue()), existed: true };
    }
    var code = '';
    for (var i = 0; i < 60; i++) {
      var c = String(10000 + Math.floor(Math.random() * 90000));
      if (!findRow_(sh, 1, c)) { code = c; break; }
    }
    if (!code) return { err: 'コードを発行できませんでした。もう一度ためしてください' };
    var last = sh.getLastRow() + 1;
    sh.getRange(last, 1, 1, 3).setValues([[code, device, new Date()]]);
    writeData_(sh, last, payload);
    CacheService.getScriptCache().put('sbrow_1_' + code, String(last), 21600);
    return { code: code };
  });
}
function save_get(code) {
  code = String(code || '').replace(/\D/g, '');
  if (code.length !== 5) return { err: '5けたの数字を入れてください' };
  var sh = sheet_();
  var row = findRow_(sh, 1, code);
  if (!row) return { err: 'そのコードのセーブは見つかりません' };
  var data = readData_(sh, row);
  if (!data) return { err: 'セーブデータが空です' };
  return { data: data };
}
function save_put(code, payload) {
  code = String(code || '').replace(/\D/g, '');
  if (code.length !== 5) return { err: 'コードが不正です' };
  if (!validPayload_(payload)) return { err: 'データが不正です' };
  return withLock_(function () {
    var sh = sheet_();
    var row = findRow_(sh, 1, code);
    if (!row) return { err: 'そのコードのセーブは見つかりません' };
    if (!writeData_(sh, row, payload)) return { err: 'データが大きすぎます' };
    return { ok: true };
  });
}

/* =========================================================
   オンライン対戦（部屋・WebRTC 接続準備・中継）
   CacheService だけを使うので追加の設定はいりません
   ========================================================= */
var ROOM_TTL = 21600;      // 6時間
var MAX_MEMBERS = 8;
var STALE_LOBBY = 25000;   // ロビーで応答がない人を外すまで(ms)
var STALE_MATCH = 60000;   // 試合中
var LANE_MAX_BYTES = 90000;

function cache_() { return CacheService.getScriptCache(); }
function roomKey_(code) { return 'sbr_' + code; }
function memKey_(code, pid) { return 'sbm_' + code + '_' + pid; }
function laneKey_(code, from, to) { return 'sbl_' + code + '_' + from + '_' + to; }
function getRoom_(code) { var s = cache_().get(roomKey_(code)); return s ? JSON.parse(s) : null; }
function putRoom_(r) { cache_().put(roomKey_(r.code), JSON.stringify(r), ROOM_TTL); }
function newId_(n) { return Utilities.getUuid().replace(/-/g, '').slice(0, n); }
function parseProf_(s) {
  var p = {};
  try { p = JSON.parse(s) || {}; } catch (e) { p = {}; }
  return { name: String(p.name || 'プレイヤー').slice(0, 12), cls: String(p.cls || 'elf').slice(0, 12), outfit: String(p.outfit || '').slice(0, 16), wskin: String(p.wskin || 'ws0').slice(0, 8), trail: String(p.trail || 'tr0').slice(0, 8), title: String(p.title || 'ti0').slice(0, 8), lv: Math.max(1, Math.min(999, Number(p.lv) || 1)) };
}
function cleanCid_(c) { return String(c || '').replace(/[^\w-]/g, '').slice(0, 40); }
function roomResult_(r, m) { return { ok: true, code: r.code, pid: m.pid, sess: m.sess, hostPid: r.host, mode: r.mode, status: r.status }; }
/* 同じリクエスト（nonce）を2回受けたら、1回目と同じ答えを返す */
function onceGet_(nonce) { if (!nonce) return null; var s = cache_().get('sbn_' + nonce); return s ? JSON.parse(s) : null; }
function onceSet_(nonce, res) { if (nonce) cache_().put('sbn_' + nonce, JSON.stringify(res), 300); }
/* この人（cid）がいま入っている部屋から抜ける */
function leaveOther_(cid, keep) {
  var c = cache_(), code = c.get('sbw_' + cid);
  if (!code || code === keep) return;
  var r = getRoom_(code); if (!r) return;
  var m = null;
  for (var i = 0; i < r.members.length; i++) if (r.members[i].cid === cid) m = r.members[i];
  if (!m) return;
  removeMember_(r, m.pid);
  putRoom_(r);
}
function removeMember_(r, pid) {
  r.members = r.members.filter(function (m) { return m.pid !== pid; });
  if (pid === r.host) r.status = 'closed';
}

function net_create(cid, nonce, profJson, mode) {
  cid = cleanCid_(cid); nonce = cleanCid_(nonce);
  if (!cid) return { err: '識別子がありません' };
  return withLock_(function () {
    var prev = onceGet_(nonce); if (prev) return prev;
    var c = cache_();
    // すでに自分がホストの部屋が開いていれば、それを返す（部屋が2つできない）
    var mine = c.get('sbw_' + cid);
    if (mine) {
      var r0 = getRoom_(mine);
      if (r0 && r0.status !== 'closed') {
        for (var i = 0; i < r0.members.length; i++) {
          var m0 = r0.members[i];
          if (m0.cid === cid && m0.pid === r0.host) {
            m0.sess = newId_(16); putRoom_(r0);
            c.put(memKey_(r0.code, m0.pid), JSON.stringify({ t: Date.now(), p: parseProf_(profJson), a: {} }), ROOM_TTL);
            var res0 = roomResult_(r0, m0); res0.reused = true; onceSet_(nonce, res0); return res0;
          }
        }
      }
      leaveOther_(cid, null);
    }
    var code = '';
    for (var k = 0; k < 50; k++) { var cc = String(1000 + Math.floor(Math.random() * 9000)); if (!c.get(roomKey_(cc))) { code = cc; break; } }
    if (!code) return { err: '部屋がいっぱいです。少し待ってからためしてください' };
    var pid = 'p' + newId_(9);
    var m = { pid: pid, cid: cid, sess: newId_(16), joined: Date.now() };
    var okModes = ['solo', 'duo', 'squad', 'tdm', 'zone', 'yeti'];
    var r = { code: code, host: pid, mode: okModes.indexOf(mode) >= 0 ? mode : 'squad', status: 'lobby', created: Date.now(), members: [m], start: null };
    putRoom_(r);
    c.put('sbw_' + cid, code, ROOM_TTL);
    c.put(memKey_(code, pid), JSON.stringify({ t: Date.now(), p: parseProf_(profJson), a: {} }), ROOM_TTL);
    var res = roomResult_(r, m); onceSet_(nonce, res);
    return res;
  });
}

function net_join(code, cid, nonce, profJson) {
  code = String(code || '').replace(/\D/g, '').slice(0, 4); cid = cleanCid_(cid); nonce = cleanCid_(nonce);
  if (code.length !== 4) return { err: '4けたの部屋番号を入れてください' };
  if (!cid) return { err: '識別子がありません' };
  return withLock_(function () {
    var prev = onceGet_(nonce); if (prev) return prev;
    var c = cache_();
    var r = getRoom_(code);
    if (!r || r.status === 'closed') return { err: 'その番号の部屋は見つかりません' };
    // 同じ人がすでに入っていれば、新しい画面に引きつぐ（二重参加にならない）
    for (var i = 0; i < r.members.length; i++) {
      var m0 = r.members[i];
      if (m0.cid === cid) {
        m0.sess = newId_(16); putRoom_(r);
        c.put(memKey_(code, m0.pid), JSON.stringify({ t: Date.now(), p: parseProf_(profJson), a: {} }), ROOM_TTL);
        var res0 = roomResult_(r, m0); res0.reused = true; onceSet_(nonce, res0); return res0;
      }
    }
    if (r.members.length >= MAX_MEMBERS) return { err: '部屋が満員です（最大' + MAX_MEMBERS + '人）' };
    leaveOther_(cid, code);
    var m = { pid: 'p' + newId_(9), cid: cid, sess: newId_(16), joined: Date.now() };
    r.members.push(m);
    putRoom_(r);
    c.put('sbw_' + cid, code, ROOM_TTL);
    c.put(memKey_(code, m.pid), JSON.stringify({ t: Date.now(), p: parseProf_(profJson), a: {} }), ROOM_TTL);
    var res = roomResult_(r, m); onceSet_(nonce, res);
    return res;
  });
}

/* 定期通信: 生存報告 + 中継メッセージの送受信 + 部屋の状態 */
function net_poll(code, pid, sess, outsJson, acksJson, profJson) {
  code = String(code || ''); pid = String(pid || '');
  var c = cache_();
  var r = getRoom_(code);
  if (!r) return { err: 'NOROOM' };
  if (r.status === 'closed') return { err: 'CLOSED' };
  var me = null;
  for (var i = 0; i < r.members.length; i++) if (r.members[i].pid === pid) me = r.members[i];
  if (!me) return { err: 'GONE' };
  if (me.sess !== sess) return { err: 'KICKED' };
  var now = Date.now();
  var acks = {}; try { acks = JSON.parse(acksJson) || {}; } catch (e) { acks = {}; }
  // 生存報告（自分だけが書くキーなのでロック不要）
  c.put(memKey_(code, pid), JSON.stringify({ t: now, p: parseProf_(profJson), a: acks }), ROOM_TTL);
  // 全員の状態
  var mkeys = r.members.map(function (m) { return memKey_(code, m.pid); });
  var mvals = c.getAll(mkeys);
  var infos = {};
  r.members.forEach(function (m) { var s = mvals[memKey_(code, m.pid)]; infos[m.pid] = s ? JSON.parse(s) : null; });
  // 送信（自分→相手のレーン。書くのは自分だけ）
  var outs = {}; try { outs = JSON.parse(outsJson) || {}; } catch (e) { outs = {}; }
  var outPids = Object.keys(outs).filter(function (to) { return r.members.some(function (m) { return m.pid === to; }); });
  if (outPids.length) {
    var okeys = outPids.map(function (to) { return laneKey_(code, pid, to); });
    var ovals = c.getAll(okeys), put = {};
    outPids.forEach(function (to) {
      var k = laneKey_(code, pid, to);
      var lane = ovals[k] ? JSON.parse(ovals[k]) : { s: 0, b: [] };
      var theirAck = infos[to] && infos[to].a ? Number(infos[to].a[pid] || 0) : 0;
      lane.b = lane.b.filter(function (b) { return b.s > theirAck && now - b.t < 90000; });
      var msgs = outs[to];
      if (Array.isArray(msgs) && msgs.length) {
        // 古い位置情報は新しいもので置きかえる
        var coalesce = { snap: 1, state: 1, inv: 1 };
        var kinds = {}; msgs.forEach(function (m) { if (m && coalesce[m[0]]) kinds[m[0]] = 1; });
        if (Object.keys(kinds).length) lane.b.forEach(function (b) { b.m = b.m.filter(function (m) { return !(m && kinds[m[0]]); }); });
        lane.b = lane.b.filter(function (b) { return b.m.length; });
        lane.s++; lane.b.push({ s: lane.s, t: now, m: msgs });
      }
      var str = JSON.stringify(lane);
      while (str.length > LANE_MAX_BYTES && lane.b.length > 1) { lane.b.shift(); str = JSON.stringify(lane); }
      put[k] = str;
    });
    c.putAll(put, 600);
  }
  // 受信（相手→自分のレーン）
  var ikeys = r.members.filter(function (m) { return m.pid !== pid; }).map(function (m) { return laneKey_(code, m.pid, pid); });
  var ivals = ikeys.length ? c.getAll(ikeys) : {};
  var msgsOut = [];
  r.members.forEach(function (m) {
    if (m.pid === pid) return;
    var s = ivals[laneKey_(code, m.pid, pid)]; if (!s) return;
    var lane = JSON.parse(s), ack = Number(acks[m.pid] || 0);
    lane.b.forEach(function (b) { if (b.s > ack) msgsOut.push({ f: m.pid, s: b.s, m: b.m }); });
  });
  // 応答がない人を外す（必要なときだけロック）
  var limit = r.status === 'started' ? STALE_MATCH : STALE_LOBBY;
  var stale = r.members.filter(function (m) { var inf = infos[m.pid]; return m.pid !== pid && (!inf || now - inf.t > limit) && now - m.joined > limit; });
  if (stale.length) {
    withLock_(function () {
      var r2 = getRoom_(code); if (!r2) return;
      stale.forEach(function (m) { removeMember_(r2, m.pid); });
      putRoom_(r2); r = r2;
    });
    if (r.status === 'closed') return { err: 'CLOSED' };
  }
  return {
    ok: true,
    room: {
      code: r.code, host: r.host, mode: r.mode, status: r.status, start: r.status === 'started' ? r.start : null,
      members: r.members.map(function (m) { var inf = infos[m.pid]; return { pid: m.pid, p: inf ? inf.p : null, on: !!(inf && now - inf.t < limit) }; })
    },
    msgs: msgsOut,
  };
}
function hostOnly_(code, pid, sess, fn) {
  return withLock_(function () {
    var r = getRoom_(String(code || ''));
    if (!r || r.status === 'closed') return { err: '部屋がありません' };
    var me = null;
    for (var i = 0; i < r.members.length; i++) if (r.members[i].pid === pid) me = r.members[i];
    if (!me || me.sess !== sess) return { err: 'この部屋のメンバーではありません' };
    if (r.host !== pid) return { err: 'ホストだけができる操作です' };
    var res = fn(r);
    putRoom_(r);
    return res || { ok: true };
  });
}
function net_mode(code, pid, sess, mode) {
  return hostOnly_(code, pid, sess, function (r) {
    if (['solo', 'duo', 'squad', 'tdm', 'zone', 'yeti'].indexOf(mode) < 0) return { err: 'モードが不正です' };
    r.mode = mode; return { ok: true };
  });
}
function net_start(code, pid, sess, payloadJson) {
  return hostOnly_(code, pid, sess, function (r) {
    var p; try { p = JSON.parse(payloadJson); } catch (e) { return { err: 'データが不正です' }; }
    if (!p || !p.roster || !p.mid) return { err: 'データが不正です' };
    if (r.status === 'started' && r.start && r.start.mid === p.mid) return { ok: true };
    r.status = 'started'; r.start = p; r.mode = p.mode || r.mode;
    return { ok: true };
  });
}
function net_end(code, pid, sess) {
  return hostOnly_(code, pid, sess, function (r) { r.status = 'lobby'; r.start = null; return { ok: true }; });
}
function net_leave(code, pid, sess) {
  code = String(code || '');
  return withLock_(function () {
    var r = getRoom_(code); if (!r) return { ok: true };
    var me = null;
    for (var i = 0; i < r.members.length; i++) if (r.members[i].pid === pid) me = r.members[i];
    if (!me || me.sess !== sess) return { ok: true };
    removeMember_(r, pid);
    putRoom_(r);
    var c = cache_();
    if (c.get('sbw_' + me.cid) === code) c.remove('sbw_' + me.cid);
    return { ok: true };
  });
}
