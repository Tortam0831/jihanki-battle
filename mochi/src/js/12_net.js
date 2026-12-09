/* ---------- オンライン対戦 ----------
 * 部屋と合図（シグナリング）は GAS。つながったら WebRTC で直接やりとり。
 * 直接つながらない人は、GAS の中継で遊べる。
 * ・動きは各自の端末が決める（ゲストの操作がもたつかないように）
 * ・当たり判定とダメージはホストが決める
 */
const NET = {
  on: false, role: null, guest: false, code: null, pid: null, meta: null, gameId: 0, myId: -1,
  peers: {}, peer: null, busy: false, tok: 0, fails: 0, inMatch: false,
  settings: null, settingsDirty: false, offerSdp: null,
  evAck: 0, myEv: [], myEvSeq: 0, outN: 0, snapN: 0, lastSnapN: 0, lastSnapT: 0, sendT: 0, relayRun: false, rtt: 0,
};
const RTC_OK = typeof RTCPeerConnection === 'function';
const RTC_CFG = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
const ST_LIST = ['idle', 'run', 'air', 'hit', 'charge', 'pound', 'wall', 'meteor', 'respawn'];
const ARM_ST = ['none', 'out', 'attached', 'back'];
const ARM_MODE = ['enemy', 'anchor', 'rim', 'whiff'];
const MS_KEYS = ['kos', 'falls', 'dealt', 'sling', 'greats', 'giant', 'wall', 'top', 'yaki', 'freeze', 'meteor', 'maxKB', 'flatSurvive'];
// ゲスト自身が出す見た目だけのイベント（ホストから戻ってきても二重にしない）
const SELF_EV = new Set(['jump', 'djump', 'land', 'tramp', 'stick', 'swing', 'charge', 'armOut', 'grab', 'climb', 'launch', 'flame', 'emote', 'pettan', 'poundStart', 'meteorLand', 'wallBounce', 'groundBounce', 'bad']);
const stIdx = (s) => Math.max(0, ST_LIST.indexOf(s));
const netSleep = (ms) => new Promise(r => setTimeout(r, ms));

/* --- 同じ端末の別タブで二重に入らないように --- */
const TAB_ID = Math.random().toString(36).slice(2, 10);
const TAB_KEY = 'biyomochi_net_tab';
function tabLockOk() { try { const s = JSON.parse(localStorage.getItem(TAB_KEY) || 'null'); return !s || s.tab === TAB_ID || Date.now() - s.t > 7000; } catch (e) { return true; } }
function tabLockBeat() { try { localStorage.setItem(TAB_KEY, JSON.stringify({ tab: TAB_ID, t: Date.now() })); } catch (e) { } }
function tabLockFree() { try { const s = JSON.parse(localStorage.getItem(TAB_KEY) || 'null'); if (s && s.tab === TAB_ID) localStorage.removeItem(TAB_KEY); } catch (e) { } }
setInterval(() => { if (NET.on) tabLockBeat(); }, 2000);
addEventListener('pagehide', () => { if (NET.on && NET.code) { try { google.script.run.net_leave(NET.code, NET.pid); } catch (e) { } } tabLockFree(); });

function netDefaults() {
  const L = save.last;
  if (!L.net) L.net = { mode: 'stock', stage: 'random', stocks: 3, time: 180, team: false, cpus: 0, diff: 1 };
  return L.net;
}
function mySkinPack() { return { skin: save.skin, kine: save.kine, emotes: save.emotes }; }

/* ========== 画面：オンライン入口 ========== */
SCR.Online = (el) => {
  if (NET.on) { show('Lobby'); return; }
  APP.scene = 'menu'; ensureDemo();
  const ok = HAS_GAS;
  sheet(el, 'オンライン', '最大8人。部屋番号（4けた）を友だちに伝えて、同じ部屋に入ってもらおう', `
    ${ok ? '' : '<div class="conn">オンライン対戦は、Google Apps Script で公開した版で遊べます（README の手順を見てね）。</div>'}
    <div class="online-grid">
      <div class="paper online-card">
        <div class="kanji-s">建</div><h3>部屋をつくる</h3>
        <p class="h-sub">あなたがホスト。ルールを決めてスタートします</p>
        <button class="btn shu wide" id="oCreate" ${ok ? '' : 'disabled'}><span class="k">部屋をつくる</span></button>
      </div>
      <div class="paper online-card">
        <div class="kanji-s">入</div><h3>部屋に入る</h3>
        <p class="h-sub">ホストから聞いた4けたの番号</p>
        <div class="row"><input class="inp code" id="oCode" maxlength="4" inputmode="numeric" placeholder="0000" autocomplete="off" style="flex:1" ${ok ? '' : 'disabled'}><button class="btn ai" id="oJoin" ${ok ? '' : 'disabled'}>入る</button></div>
      </div>
    </div>
    <div class="msg" id="oMsg"></div>
    <p class="h-sub">名前：<b>${esc(save.name || 'ななし')}</b>　見た目は「おめかし」で変えられます。${RTC_OK ? '' : '　この端末は直接通信に対応していないので、中継で遊びます。'}</p>`);
  const msg = $('oMsg');
  const lock = (b) => { ['oCreate', 'oJoin', 'oCode'].forEach(id => { const e = $(id); if (e) e.disabled = b || !ok; }); };
  const guard = async (label, fn) => {
    if (NET.busy || NET.on) return;          // 2回押しても1回だけ
    if (!tabLockOk()) { msg.className = 'msg'; msg.textContent = 'ほかのタブでオンライン中です。そちらを閉じてね'; SFX.bad(); return; }
    NET.busy = true; lock(true); msg.className = 'msg ok'; msg.textContent = label;
    try { await fn(); }
    catch (e) { msg.className = 'msg'; msg.textContent = e.message; SFX.bad(); }
    finally { NET.busy = false; if (APP.scr === 'Online') lock(false); }
  };
  $('oCreate').onclick = () => guard('部屋をつくっています…', async () => {
    const r = await gcall('net_create', DEVICE_ID, save.name, mySkinPack(), netDefaults());
    if (r.err) throw new Error(r.err);
    netEnter('host', r); SFX.ok(); show('Lobby');
    if (r.reused) toast('前に作った部屋にもどりました');
  });
  $('oJoin').onclick = () => guard('部屋をさがしています…', async () => {
    const code = $('oCode').value.replace(/\D/g, '');
    if (code.length !== 4) throw new Error('4けたの番号を入れてね');
    const r = await gcall('net_join', code, DEVICE_ID, save.name, mySkinPack());
    if (r.err) throw new Error(r.err);
    netEnter('guest', r); SFX.ok(); show('Lobby');
    if (r.rejoin) toast('同じ席にもどりました');
  });
  $('oCode').addEventListener('keydown', e => { if (e.key === 'Enter') $('oJoin').click(); });
};

function netEnter(role, r) {
  NET.on = true; NET.role = role; NET.guest = role === 'guest'; NET.code = r.code; NET.pid = r.pid; NET.meta = r.meta;
  NET.gameId = r.meta.gameId || 0; NET.inMatch = false; NET.fails = 0; NET.offerSdp = null; NET.peers = {}; NET.peer = null;
  NET.settings = role === 'host' ? Object.assign({}, netDefaults(), r.meta.settings || {}) : (r.meta.settings || {});
  tabLockBeat();
  const tok = ++NET.tok; lobbyLoop(tok);
}

/* ========== 画面：ロビー ========== */
SCR.Lobby = (el) => {
  if (!NET.on) { show('Online'); return; }
  NET.inMatch = false; APP.scene = 'lobby'; ensureDemo(); inputGame = () => false; updateTouchVisible();
  if (BGM.name !== 'menu') bgmPlay('menu');
  const host = NET.role === 'host';
  sheet(el, 'ロビー', host ? 'あなたがホストです' : 'ホストがスタートするのを待っています', `
    <div class="lobby-top">
      <div><div class="h-sub">部屋番号</div><div class="lobby-code">${NET.code}</div></div>
      <p class="h-sub" style="flex:1;min-width:200px">この番号を友だちに伝えてね。同じ端末からは1人しか入れません。</p>
    </div>
    <div class="sec-h">参加者 <span id="lbN"></span></div>
    <div class="plist" id="lbList"></div>
    <div class="conn" id="lbConn"></div>
    <div class="sec-h">ルール</div><div id="lbRules"></div>`,
    `${host ? '<button class="btn shu" id="lbGo"><span class="k">スタート</span></button>' : ''}<button class="btn" id="lbLeave">部屋から出る</button>`,
    () => { netLeave(); show('Menu'); });
  $('lbLeave').onclick = () => { SFX.back(); netLeave(); show('Menu'); };
  if (host) $('lbGo').onclick = () => hostStart();
  renderRules(); updateLobby();
};
function renderRules() {
  const box = $('lbRules'); if (!box) return;
  const S = NET.settings || {}; const host = NET.role === 'host';
  const nP = (NET.meta && NET.meta.players.length) || 1;
  const stName = (s) => s === 'random' ? 'おまかせ' : STAGES[s] ? STAGES[s].name : s;
  if (!host) {
    box.innerHTML = `<div class="opt-row"><label>モード</label><b>${MODES[S.mode] ? MODES[S.mode].name : ''}</b></div>
      <div class="opt-row"><label>ステージ</label><b>${stName(S.stage)}</b></div>
      <div class="opt-row"><label>${S.mode === 'score' ? '時間' : 'ストック'}</label><b>${S.mode === 'score' ? (S.time / 60) + '分' : S.stocks}</b></div>
      <div class="opt-row"><label>チーム</label><b>${S.team ? '紅白戦' : '個人戦'}</b></div>
      <div class="opt-row"><label>CPU</label><b>${S.cpus ? S.cpus + '人（' + DIFFS[S.diff] + '）' : 'なし'}</b></div>`;
    return;
  }
  const maxCpu = Math.max(0, 8 - nP); if (S.cpus > maxCpu) S.cpus = maxCpu;
  const seg = (k, opts) => `<div class="seg" data-k="${k}">${opts.map(([v, t]) => `<button data-v="${v}" class="${String(S[k]) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  box.innerHTML = `
    <div class="opt-row"><label>モード</label>${seg('mode', [['stock', MODES.stock.name], ['score', MODES.score.name]])}</div>
    <div class="opt-row"><label>ステージ</label>${seg('stage', BATTLE_STAGES.concat(['random']).map(s => [s, stName(s)]))}</div>
    <div class="opt-row"><label>${S.mode === 'score' ? '時間' : 'ストック'}</label>${S.mode === 'score' ? seg('time', [[120, '2分'], [180, '3分'], [300, '5分']]) : seg('stocks', [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]])}</div>
    <div class="opt-row"><label>チーム</label>${seg('team', [[false, '個人戦'], [true, '紅白戦']])}</div>
    <div class="opt-row"><label>CPUを足す</label>${seg('cpus', Array.from({ length: maxCpu + 1 }, (_, i) => [i, i ? i + '人' : 'なし']))}</div>
    ${S.cpus ? `<div class="opt-row"><label>CPUの強さ</label>${seg('diff', DIFFS.map((d, i) => [i, d]))}</div>` : ''}`;
  box.querySelectorAll('.seg button').forEach(b => b.onclick = () => {
    SFX.ui(); const k = b.parentNode.dataset.k; const v = b.dataset.v;
    S[k] = k === 'team' ? v === 'true' : (k === 'mode' || k === 'stage') ? v : +v;
    Object.assign(netDefaults(), S); writeSave(); NET.settingsDirty = true; renderRules();
  });
}
function peerState(pid) {
  if (NET.role === 'host') {
    const P = NET.peers[pid];
    if (!P) return 'つなぎ中…';
    if (P.open) return '直接';
    if (P.failed || now() - P.t0 > 14000 || !RTC_OK) return '中継';
    return 'つなぎ中…';
  }
  return '';
}
function updateLobby() {
  const L = $('lbList'); if (!L || !NET.meta) return;
  const host = NET.role === 'host'; const M0 = NET.meta;
  const S = host ? NET.settings : (M0.settings || {});
  let html = M0.players.map(p => {
    const me = p.pid === NET.pid, isHost = p.pid === M0.host;
    const st = isHost ? 'ホスト' : me ? 'あなた' : host ? peerState(p.pid) : '';
    return `<div class="pl ${me ? 'me' : ''}"><span class="pc" style="${skinSwatch(SKIN[p.skin && p.skin.skin] || SKIN.shiro)}"></span><span>${esc(p.name)}</span><span class="st">${st}</span></div>`;
  }).join('');
  for (let i = 0; i < (S.cpus || 0); i++) html += `<div class="pl cpu"><span class="pc" style="background:#d9d0c2"></span><span>CPU</span><span class="st">${DIFFS[S.diff || 0]}</span></div>`;
  L.innerHTML = html;
  $('lbN').textContent = `${M0.players.length + (S.cpus || 0)} / 8`;
  const c = $('lbConn');
  if (host) {
    const g = M0.players.filter(p => p.pid !== NET.pid);
    const direct = g.filter(p => NET.peers[p.pid] && NET.peers[p.pid].open).length;
    c.className = 'conn' + (g.length && direct === g.length ? ' ok' : '');
    c.innerHTML = g.length ? `直接つながった人 ${direct} / ${g.length}。つながらない人は自動でGASの中継になります（少しおそくなります）。` : 'まだだれも来ていません。CPUを足せば、ひとりでも始められます。';
  } else {
    const open = NET.peer && NET.peer.open;
    c.className = 'conn' + (open ? ' ok' : '');
    c.innerHTML = open ? 'ホストと直接つながりました。' : (NET.peer ? 'ホストとつないでいます…　つながらなければ中継で遊べます。' : 'ホストからの合図を待っています…');
  }
  if (!host) renderRules();
  if (host) {
    const go = $('lbGo'); if (go) go.disabled = NET.busy || M0.players.length + (S.cpus || 0) < 2;
  }
}

/* ========== ロビーの見回り（合図・心拍・開始の検知） ========== */
async function lobbyLoop(tok) {
  while (NET.on && NET.tok === tok) {
    const sendS = NET.role === 'host' && NET.settingsDirty ? NET.settings : null;
    NET.settingsDirty = false;
    try {
      const r = await gcall('net_lobby', NET.code, NET.pid, sendS);
      if (NET.tok !== tok) return;
      if (r && r.err) { netLost(r.err); return; }
      NET.fails = 0; onLobby(r);
    } catch (e) {
      if (sendS) NET.settingsDirty = true;
      if (NET.tok !== tok) return;
      if (++NET.fails >= 6) { netLost('サーバーとつながりません'); return; }
    }
    await netSleep(NET.inMatch ? 3000 : 1300);
  }
}
function onLobby(r) {
  const answers = r.answers || {}, offer = r.offer; delete r.answers; delete r.offer;
  NET.meta = r;
  if (NET.role === 'host') {
    const ids = new Set(r.players.map(p => p.pid));
    for (const pid in NET.peers) if (!ids.has(pid)) { closePeer(NET.peers[pid]); delete NET.peers[pid]; }
    for (const p of r.players) {
      if (p.pid === NET.pid) continue;
      const P = NET.peers[p.pid];
      if (!P && RTC_OK && !NET.inMatch) hostPeer(p.pid);
      else if (P && P.sent && !P.answered && answers[p.pid]) {
        P.answered = true;
        P.pc.setRemoteDescription({ type: 'answer', sdp: answers[p.pid] }).catch(() => { P.failed = true; });
      }
    }
  } else {
    if (offer && offer !== NET.offerSdp && RTC_OK) { NET.offerSdp = offer; guestAnswer(offer); }
    if (r.started && r.gameId > NET.gameId) startNetMatch(r);
    else if (!r.started && NET.inMatch) guestToLobby();
  }
  if (APP.scr === 'Lobby') updateLobby();
}
function iceDone(pc, ms = 3500) {
  return new Promise(res => {
    if (pc.iceGatheringState === 'complete') return res();
    const t = setTimeout(res, ms);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } });
  });
}
function wireDC(P, dc) {
  P.dc = dc;
  dc.onopen = () => { P.open = true; if (APP.scr === 'Lobby') updateLobby(); };
  dc.onclose = () => { P.open = false; if (APP.scr === 'Lobby') updateLobby(); };
  dc.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (er) { return; } netRecv(m, P); };
}
function closePeer(P) { if (!P) return; try { P.dc && P.dc.close(); } catch (e) { } try { P.pc.close(); } catch (e) { } P.open = false; }
async function hostPeer(pid) {
  const P = { pid, pc: new RTCPeerConnection(RTC_CFG), dc: null, open: false, t0: now(), sent: false, answered: false, failed: false };
  NET.peers[pid] = P;
  P.pc.onconnectionstatechange = () => {
    const s = P.pc.connectionState;
    if (s === 'failed' || s === 'closed') { P.failed = true; P.open = false; if (NET.peers[pid] === P && !NET.inMatch) delete NET.peers[pid]; }
  };
  try {
    wireDC(P, P.pc.createDataChannel('g', { ordered: false, maxRetransmits: 0 }));
    await P.pc.setLocalDescription(await P.pc.createOffer());
    await iceDone(P.pc);
    if (NET.peers[pid] !== P) return;
    await gcall('net_sig', NET.code, 'o', pid, P.pc.localDescription.sdp);
    P.sent = true;
  } catch (e) { P.failed = true; }
}
async function guestAnswer(sdp) {
  closePeer(NET.peer);
  const P = { pc: new RTCPeerConnection(RTC_CFG), dc: null, open: false, t0: now() };
  NET.peer = P;
  P.pc.ondatachannel = (e) => wireDC(P, e.channel);
  P.pc.onconnectionstatechange = () => { const s = P.pc.connectionState; if (s === 'failed' || s === 'closed') P.open = false; };
  try {
    await P.pc.setRemoteDescription({ type: 'offer', sdp });
    await P.pc.setLocalDescription(await P.pc.createAnswer());
    await iceDone(P.pc);
    if (NET.peer !== P) return;
    await gcall('net_sig', NET.code, 'a', NET.pid, P.pc.localDescription.sdp);
  } catch (e) { P.failed = true; }
}
function dcSend(P, obj) { if (P && P.open && P.dc && P.dc.readyState === 'open') { try { P.dc.send(typeof obj === 'string' ? obj : JSON.stringify(obj)); return true; } catch (e) { } } return false; }

/* ========== 試合の開始・終了 ========== */
async function hostStart() {
  if (NET.busy || NET.role !== 'host') return;
  const S = NET.settings, players = NET.meta.players;
  if (players.length + (S.cpus || 0) < 2) { toast('CPUを足すか、友だちを待ってね'); SFX.bad(); return; }
  NET.busy = true; const go = $('lbGo'); if (go) go.disabled = true; SFX.ok();
  try {
    const roster = players.slice(0, 8).map(p => ({ name: p.name, skin: (p.skin && p.skin.skin) || 'shiro', kine: (p.skin && p.skin.kine) || 'wood', emotes: p.skin && p.skin.emotes && p.skin.emotes.length ? p.skin.emotes : undefined, pid: p.pid, ctrl: 'net' }));
    const used = new Set(roster.map(r => r.skin));
    for (let i = 0; i < (S.cpus || 0) && roster.length < 8; i++) roster.push(cpuEntry(i, S.diff || 0, used));
    if (S.team) roster.forEach((r, i) => r.team = i % 2);
    const stage = S.stage === 'random' ? pick(BATTLE_STAGES) : S.stage;
    const settings = { mode: S.mode, stage, stocks: S.stocks, time: S.time, team: !!S.team, cpus: S.cpus, diff: S.diff, roster, rndStage: S.stage === 'random' };
    const r = await gcall('net_start', NET.code, NET.pid, settings);
    if (r.err) throw new Error(r.err);
    NET.meta = r;
    for (const pid in NET.peers) dcSend(NET.peers[pid], { t: 'start', meta: r });
    startNetMatch(r);
  } catch (e) { toast('スタートできませんでした：' + e.message); SFX.bad(); }
  finally { NET.busy = false; const g = $('lbGo'); if (g) g.disabled = false; }
}
function startNetMatch(meta) {
  if (!meta || !meta.settings || !meta.settings.roster) return;
  if (NET.inMatch && meta.gameId === NET.gameId) return;
  const S = meta.settings; NET.gameId = meta.gameId;
  const roster = S.roster.map(r => {
    const o = Object.assign({}, r);
    if (r.pid && r.pid === NET.pid) o.ctrl = 'local';
    else if (NET.role === 'host') o.ctrl = r.ctrl === 'cpu' ? 'cpu' : 'remote';
    else o.ctrl = 'puppet';
    return o;
  });
  NET.myId = roster.findIndex(r => r.ctrl === 'local');
  NET.evAck = 0; NET.myEv = []; NET.myEvSeq = 0; NET.outN = 0; NET.lastSnapN = 0; NET.lastSnapT = now(); NET.sendT = 0;
  NETQ.list.length = 0;
  NET.inMatch = true;
  startMatch({ mode: S.mode, stage: S.stage, roster, stocks: S.stocks, time: S.time, team: !!S.team, online: true, rndStage: S.rndStage });
  for (const f of MATCH.fighters) { f.net = null; f.netT = now(); f.gev = 0; }
}
async function netBackToLobby() {
  if (NET.busy || NET.role !== 'host') return;
  NET.busy = true;
  try {
    const r = await gcall('net_relobby', NET.code, NET.pid);
    if (r.err) throw new Error(r.err);
    NET.meta = r; NET.inMatch = false;
    for (const pid in NET.peers) dcSend(NET.peers[pid], { t: 'lobby' });
    show('Lobby');
  } catch (e) { toast('ロビーにもどれませんでした：' + e.message); }
  finally { NET.busy = false; }
}
function guestToLobby() {
  NET.inMatch = false;
  if (APP.scene === 'match' || APP.scene === 'result') { toast('ホストがロビーにもどりました'); show('Lobby'); }
}
function netShutdown() {
  NET.tok++; NET.on = false; NET.inMatch = false; NET.relayRun = false;
  for (const pid in NET.peers) closePeer(NET.peers[pid]); NET.peers = {};
  closePeer(NET.peer); NET.peer = null;
  NETQ.on = false; tabLockFree();
}
function netLeave() {
  const code = NET.code, pid = NET.pid, was = NET.on;
  netShutdown(); NET.code = null;
  if (was && code) gcall('net_leave', code, pid).catch(() => { });
}
function netLost(why) {
  const inGame = APP.scene === 'match' || APP.scene === 'result';
  netShutdown(); NET.code = null;
  toast('オンライン：' + why, 4200); SFX.bad();
  if (inGame) quitToMenu(); else if (APP.scr === 'Lobby') show('Online');
}

/* ========== 通信の中身 ========== */
function netRecv(m, P) {
  if (m.t === 'i' && NET.role === 'host') { const f = MATCH && MATCH.fighters.find(o => o.pid === P.pid); if (f) hostInput(f, m); }
  else if (m.t === 's' && NET.guest) guestSnap(m);
  else if (m.t === 'start' && NET.guest) { if (m.meta && m.meta.gameId > NET.gameId) startNetMatch(m.meta); }
  else if (m.t === 'lobby' && NET.guest) guestToLobby();
}
// ゲスト側で、自分のもちの見た目イベントを集める
NETQ.tap = (type, a) => {
  if (!NET.guest || !NET.inMatch || !MATCH || MATCH.demo) return;
  if (!SELF_EV.has(type) || a[0] !== NET.myId) return;
  NET.myEv.push([++NET.myEvSeq, type, a]); if (NET.myEv.length > 30) NET.myEv.shift();
};
function guestPacket() {
  const f = MATCH && MATCH.local; if (!f) return null;
  const a = f.atk, A = f.arm, P = f.pound;
  return {
    t: 'i', g: NET.gameId, n: ++NET.outN, ct: Math.round(now()),
    p: [r2(f.p.x), r2(f.p.y), r2(f.p.z)], v: [r2(f.v.x), r2(f.v.y), r2(f.v.z)], fc: r2(f.face), st: stIdx(f.st),
    fl: (f.onGround ? 1 : 0) | (f.tumble ? 2 : 0),
    atk: a ? [ATK_IDS.indexOf(a.id), r2(a.t), a.seq, r2(a.ch || 0)] : 0,
    arm: A.st !== 'none' ? [ARM_ST.indexOf(A.st), ARM_MODE.indexOf(A.mode), A.victim ? A.victim.id : -1, r2(A.tip.x), r2(A.tip.y), r2(A.tip.z), A.seq, A.reached ? 1 : 0, r2(A.ten)] : 0,
    sl: r2(f.sling), fm: r2(f.flame), ch: r2(f.charge),
    pd: P ? [r2(P.t), r2(P.per), r2(P.hitT), P.last ?? -1, P.beat] : 0, pe: f.poundEnd || 0,
    em: f.emote || '', emT: r2(f.emoteT), wn: f.st === 'wall' && f.wallN ? [r2(f.wallN.x), r2(f.wallN.z)] : 0,
    kb: f.kbSeq, rs: f.rsSeq, ea: NET.evAck, ev: NET.myEv.slice(-20),
  };
}
// ホスト：ゲストの状態を受け取る
function hostInput(f, pk) {
  if (pk.g !== NET.gameId || !MATCH || MATCH.demo) return;
  if (f.net && pk.n <= f.net.n) return;
  pk.rt = now(); f.net = pk; f.netT = now(); f.newPk = true;
  if (f.ctrl !== 'remote') return;
  for (const e of pk.ev || []) {
    if (e[0] <= f.gev) continue; f.gev = e[0];
    if (f.dead || !f.alive || !SELF_EV.has(e[1]) || e[2][0] !== f.id) continue;
    if (e[1] === 'stick') f.ms.wall++;
    ev(e[1], ...e[2]);
  }
  if (pk.pe && pk.pe[0] !== f.peSeq) {
    f.peSeq = pk.pe[0];
    const gain = clamp(+pk.pe[1] || 0, 0, 0.9), greats = clamp(pk.pe[2] | 0, 0, 8);
    f.ms.greats += greats;
    if (!pk.pe[3] && gain > 0.05 && f.alive && !f.dead) f.grow(gain + (greats >= 8 ? 0.15 : 0), greats >= 8);
  }
}
// ホスト：ゲストのもちを、ゲストの報告どおりに動かして当たり判定をとる
function netStepRemote(f, dt) {
  if (!f.alive || f.dead) return;
  const s = f.net;
  // ふっとび・復活がゲストに届くまでは、ホストが動かす
  if (!s || s.kb < f.kbSeq || s.rs < f.rsSeq) { f.step(dt, NULL_IN); return; }
  f.timers(dt); f.hitlag = 0; f.hitstun = 0;
  const fresh = f.newPk; f.newPk = false;
  const age = Math.min(0.25, (now() - s.rt) / 1000);
  const tx = s.p[0] + s.v[0] * age, ty = s.p[1] + (s.fl & 1 ? 0 : s.v[1] * age), tz = s.p[2] + s.v[2] * age;
  const dx = tx - f.p.x, dy = ty - f.p.y, dz = tz - f.p.z;
  if (dx * dx + dy * dy + dz * dz > 36) f.p.set(tx, ty, tz);
  else { const k = 1 - Math.exp(-dt * 16); f.p.x += dx * k; f.p.y += dy * k; f.p.z += dz * k; }
  f.v.set(s.v[0], s.v[1], s.v[2]); f.face += angDiff(f.face, s.fc) * Math.min(1, dt * 20);
  f.st = ST_LIST[s.st] || 'idle'; f.onGround = !!(s.fl & 1); f.tumble = !!(s.fl & 2);
  // 攻撃
  if (s.atk) {
    const id = ATK_IDS[s.atk[0]];
    if (!f.atk || f.atk.seq !== s.atk[2]) {
      f.atk = { id, def: ATK[id], t: s.atk[1] + age, hit: new Set(), seq: s.atk[2], ch: s.atk[3] };
      if (id === 'jab3' && f.top === 'anko') f.throwAnko();
    } else if (fresh) f.atk.t = Math.max(f.atk.t, s.atk[1] + age); else f.atk.t += dt;
    if (f.atk.def) f.atkHits(f.atk);
  } else if (f.atk) {
    if (f.atk.id === 'meteor' && f.onGround) f.shockwave(3.2 * f.size, 6, 7.5, 0.35);
    f.atk = null;
  }
  // のびる腕
  const A = f.arm;
  if (s.arm) {
    A.st = ARM_ST[s.arm[0]] || 'none'; A.mode = ARM_MODE[s.arm[1]] || 'whiff'; A.tip.set(s.arm[3], s.arm[4], s.arm[5]); A.ten = s.arm[8]; A.seq = s.arm[6];
    if (A.mode === 'enemy' && s.arm[7] && f.armHitSeq !== A.seq) {
      f.armHitSeq = A.seq;
      const o = MATCH.byId(s.arm[2]);
      if (o && (o.isBoss || (f.isFoe(o) && o.inv <= 0)) && o.center.distanceTo(A.tip) < o.r + 3.5) {
        knockF(o, { dmg: 5 * f.powMul, dir: f.p.clone().sub(o.p), base: 8.5, growth: 0.12, angle: 18, src: f, hitlag: 0.05, word: 'びよーん!', grab: true, freeze: f.top === 'ichigo' });
      }
    }
  } else A.st = 'none';
  // スリングショット・磯辺焼きの炎
  if (fresh) {
    if (s.sl > 0 && !(f.sling > 0)) f.slingHit.clear();
    if (s.fm > 0 && !(f.flame > 0)) f.slingHit.clear();
    f.sling = s.sl; f.flame = s.fm;
  } else { if (f.sling > 0) f.sling -= dt; if (f.flame > 0) f.flame -= dt; }
  if (f.sling > 0) f.slingHits();
  if (f.flame > 0) f.flameHits();
  f.charge = s.ch; f.emote = s.em || null; f.emoteT = s.emT;
  f.wallN = s.wn ? { x: s.wn[0], z: s.wn[1], c: null } : null;
  f.pound = s.pd ? { t: s.pd[0], per: s.pd[1], hitT: s.pd[2], last: s.pd[3], beat: s.pd[4], n: 8 } : null;
  f.zones(dt);
}
// ホスト：全員に配る状態
function fighterSnap(f) {
  const a = f.atk, A = f.arm, P = f.pound;
  return [r2(f.p.x), r2(f.p.y), r2(f.p.z), r2(f.v.x), r2(f.v.y), r2(f.v.z), r2(f.face), stIdx(f.st),
    (f.onGround ? 1 : 0) | (f.tumble ? 2 : 0) | (f.hidden ? 4 : 0) | (f.alive ? 8 : 0) | (f.dead ? 16 : 0) | (f.yaki ? 32 : 0),
    r1(f.dmg), f.stocks, f.score, r2(f.sizeT), f.top ? TOP_IDS.indexOf(f.top) : -1, r1(f.heat),
    a ? ATK_IDS.indexOf(a.id) : -1, a ? r2(a.t) : 0,
    ARM_ST.indexOf(A.st), r2(A.tip.x), r2(A.tip.y), r2(A.tip.z), r2(A.ten),
    f.emote || '', r2(f.hitstun), r2(f.frozen), r2(f.flat), r2(f.stuck), f.kbSeq, f.kbD || 0, f.rsSeq,
    r1(f.buff.daikichi || 0), r1(f.buff.zunda || 0), r1(f.giantT), f.st === 'wall' && f.wallN ? [r2(f.wallN.x), r2(f.wallN.z)] : 0,
    r2(f.sling), r2(f.charge), P ? [r2(P.t), r2(P.per), r2(P.hitT), P.last ?? -1, P.beat] : 0, f.place, r1(f.topT), r2(f.size), r2(f.emoteT), r2(f.flame)];
}
function hostSnapBase() {
  const M0 = MATCH;
  const o = {
    t: 's', g: NET.gameId, n: ++NET.snapN,
    m: [r2(M0.time), r2(M0.timeLeft), M0.state === 'play' ? 1 : 0, M0.over ? 1 : 0, r2(M0.countT)],
    f: M0.fighters.map(fighterSnap),
    stg: STAGE.sync(),
    it: M0.items.map(it => [it.id, TOP_IDS.indexOf(it.type), r2(it.x), r2(it.y), r2(it.z), it.landed ? 1 : 0, r1(it.t)]),
    pj: M0.projs.map(p => [p.k === 'mini' ? 1 : 0, r2(p.x), r2(p.y), r2(p.z)]),
    tr: M0.traps.map(t => [r2(t.x), r2(t.y), r2(t.z), t.o]),
    sm: M0.smokes.slice(-40).map(s => [r1(s.x), r1(s.y), r1(s.z)]),
    ga: M0.fighters.map(f => f.gev || 0),
  };
  if (NET.snapN % 10 === 0 || M0.over) o.ms = M0.fighters.map(f => MS_KEYS.map(k => r1(f.ms[k] || 0)));
  return o;
}
function eventsAfter(ack) { const out = []; for (const e of NETQ.list) if (e[0] > ack) out.push(e); return out.slice(-40); }
function hostBroadcast() {
  const base = hostSnapBase();
  for (const f of MATCH.fighters) {
    if (!f.pid || f.ctrl !== 'remote') continue;
    const P = NET.peers[f.pid]; if (!P || !P.open) continue;
    base.e = eventsAfter(f.net ? f.net.ea : 0); base.ec = f.net ? f.net.ct : 0;
    dcSend(P, base);
  }
}
// ゲスト：ホストの状態を反映
function guestSnap(s) {
  if (s.g !== NET.gameId || !MATCH || MATCH.demo || !NET.inMatch) return;
  if (s.n <= NET.lastSnapN) return;
  NET.lastSnapN = s.n; NET.lastSnapT = now();
  if (s.ec) NET.rtt = damp(NET.rtt || 0, now() - s.ec, 4, 0.5);
  const M0 = MATCH, me = NET.myId;
  // 自分のイベントの受け取り確認
  if (s.ga && s.ga[me] != null) NET.myEv = NET.myEv.filter(e => e[0] > s.ga[me]);
  // 先にイベント（音と演出）
  for (const e of s.e || []) {
    if (e[0] <= NET.evAck) continue; NET.evAck = e[0];
    const type = e[1], a = e[2];
    if (SELF_EV.has(type) && a[0] === me) continue;
    const h = EVH[type]; if (h) { try { h(...a); } catch (er) { } }
    guestTrack(type, a);
  }
  const mm = s.m; M0.time = mm[0]; M0.timeLeft = mm[1];
  if (mm[2] && M0.state === 'count') { M0.state = 'play'; }
  if (!mm[2]) M0.countT = mm[4];
  if (mm[3] && !M0.over) { M0.over = true; M0.endT = 0; M0.slow = 0.3; M0.slowT = 1.2; }
  if (APP.scene === 'result') return;
  STAGE.apply(s.stg);
  s.f.forEach((d, i) => { const f = M0.fighters[i]; if (!f) return; if (f.ctrl === 'local') guestApplySelf(f, d); else { applyStats(f, d); f.net = d; f.netRt = now(); f.newPk = true; } });
  if (s.ms) s.ms.forEach((arr, i) => { const f = M0.fighters[i]; if (f) MS_KEYS.forEach((k, j) => f.ms[k] = arr[j]); });
  // トッピング
  const seen = new Set();
  for (const d of s.it) {
    seen.add(d[0]);
    let it = M0.items.find(x => x.id === d[0]);
    if (!it) { it = M0.makeItem(TOP_IDS[d[1]] || 'kinako', d[2], d[3], d[4], !!d[5]); it.id = d[0]; M0.items.push(it); }
    it.x = d[2]; it.y = d[3]; it.z = d[4]; it.landed = !!d[5]; it.t = d[6];
  }
  M0.items = M0.items.filter(it => { if (seen.has(it.id)) return true; STAGE.dyn.remove(it.m); return false; });
  M0.projs = s.pj.map(p => ({ k: p[0] ? 'mini' : 'anko', x: p[1], y: p[2], z: p[3], vx: 0, vy: 0, vz: 0, t: 1 }));
  M0.traps = s.tr.map(t => ({ x: t[0], y: t[1], z: t[2], o: t[3], t: 1 }));
  M0.smokes = s.sm.map(t => ({ x: t[0], y: t[1], z: t[2], t: 1, o: -1 }));
}
function applyStats(f, d) {
  const fl = d[8];
  f.dmg = d[9]; f.stocks = d[10]; f.score = d[11]; f.sizeT = d[12]; f.top = d[13] >= 0 ? TOP_IDS[d[13]] : null; f.heat = d[14];
  f.yaki = !!(fl & 32); f.alive = !!(fl & 8); f.buff.daikichi = d[30]; f.buff.zunda = d[31]; f.giantT = d[32]; f.place = d[37]; f.topT = d[38];
}
function guestApplySelf(f, d) {
  applyStats(f, d);
  if (d[29] !== f.rsSeq) {
    f.rsSeq = d[29]; f.spawnAt(d[0], d[1], d[2]); f.st = ST_LIST[d[7]] || 'air'; f.stT = 0; f.dmg = d[9]; f.sizeT = d[12];
    f.kbSeq = d[27];
  } else {
    f.dead = !!(d[8] & 16);
    if (d[27] !== f.kbSeq) { f.kbSeq = d[27]; if (d[28]) applyKB(f, d[28]); }
  }
}
function applyKB(f, d) {
  f.v.set(d[0], d[1], d[2]); f.hitstun = d[3] || 0; f.hitlag = d[4] || 0; f.tumble = !!d[5]; f.frozen = d[6] || 0; f.flat = d[7] || 0; f.stuck = d[8] || 0;
  if (f.v.y > 0) { f.onGround = false; f.ground = null; }
  f.atk = null; f.charge = 0; f.emote = null; f.sling = 0; f.flame = 0;
  if (f.pound) { f.pound = null; f.poundCD = 2; }
  if (f.arm.st !== 'none') { f.arm.st = 'back'; f.arm.ten = 0; tensionSet(0); }
  f.st = f.hitstun > 0 ? 'hit' : f.onGround ? 'idle' : 'air';
}
function guestTrack(type, a) {
  const me = NET.myId, f = MATCH.local; if (!f) return;
  if (type === 'ko' && a[8] === me && a[0] !== me) track('ko');
  else if (type === 'grow' && a[0] === me) track('giant');
  else if (type === 'top' && a[0] === me) track('top');
  else if (type === 'yaki' && a[0] === me) track('yaki');
  else if (type === 'hit' && a[1] === me && a[0] !== me) {
    f.hitlag = Math.max(f.hitlag, 0.05);
    if (a[7] === 'ずどん!') track('slingHit'); else if (a[7] === 'ぺったん落とし!') track('meteor');
    if (a[8] === 3) track('freeze');
  }
}
// ゲスト：ほかのもち（人形）をなめらかに動かす
function netStepPuppet(f, dt) {
  const d = f.net; if (!d) return;
  const fl = d[8];
  if (f.newPk) {
    f.newPk = false;
    const wasDead = f.dead; f.dead = !!(fl & 16);
    if (wasDead && !f.dead) { f.p.set(d[0], d[1], d[2]); f.vis.reset(); }
    f.st = ST_LIST[d[7]] || 'idle'; f.onGround = !!(fl & 1); f.tumble = !!(fl & 2); f.hidden = !!(fl & 4);
    const ai = d[15];
    if (ai >= 0) { const id = ATK_IDS[ai]; if (!f.atk || f.atk.id !== id || Math.abs(f.atk.t - d[16]) > 0.12) f.atk = { id, def: ATK[id], t: d[16], hit: new Set() }; }
    else f.atk = null;
    f.arm.st = ARM_ST[d[17]] || 'none'; f.arm.ten = d[21];
    f.emote = d[22] || null; f.emoteT = d[40]; f.hitstun = d[23]; f.frozen = d[24]; f.flat = d[25]; f.stuck = d[26];
    f.wallN = d[33] ? { x: d[33][0], z: d[33][1], c: null } : null;
    f.sling = d[34]; f.charge = d[35]; f.flame = d[41];
    f.pound = d[36] ? { t: d[36][0], per: d[36][1], hitT: d[36][2], last: d[36][3], beat: d[36][4], n: 8 } : null;
  } else {
    if (f.atk) f.atk.t += dt; if (f.hitstun > 0) f.hitstun -= dt; if (f.emote) f.emoteT += dt;
    if (f.pound) { f.pound.t += dt; if (f.pound.hitT > 0) f.pound.hitT -= dt; }
    if (f.sling > 0) f.sling -= dt; if (f.flame > 0) f.flame -= dt;
  }
  if (f.dead || !f.alive) return;
  const age = Math.min(0.25, (now() - f.netRt) / 1000);
  const tx = d[0] + d[3] * age, ty = d[1] + (fl & 1 ? 0 : d[4] * age), tz = d[2] + d[5] * age;
  const dx = tx - f.p.x, dy = ty - f.p.y, dz = tz - f.p.z;
  if (dx * dx + dy * dy + dz * dz > 49) f.p.set(tx, ty, tz);
  else { const k = 1 - Math.exp(-dt * 15); f.p.x += dx * k; f.p.y += dy * k; f.p.z += dz * k; }
  f.v.set(d[3], d[4], d[5]); f.face += angDiff(f.face, d[6]) * Math.min(1, dt * 18);
  f.arm.tip.x = damp(f.arm.tip.x, d[18], 25, dt); f.arm.tip.y = damp(f.arm.tip.y, d[19], 25, dt); f.arm.tip.z = damp(f.arm.tip.z, d[20], 25, dt);
  if (f.arm.st === 'out' && f.arm.tip.distanceTo(f.p) > 12) f.arm.tip.set(d[18], d[19], d[20]);
  f.size = damp(f.size, d[39], 6, dt);
  if (f.flame > 0) FX.fire(f.p.x, f.p.y + 0.4, f.p.z, 2, f.size);
  if (f.stT !== undefined) f.stT += dt;
}

/* ========== 毎フレームの送受信 ========== */
function netTick(dt) {
  if (!NET.on || !NET.inMatch || !MATCH || MATCH.demo || !MATCH.cfg.online) return;
  NET.sendT -= dt;
  if (NET.role === 'host') {
    if (NET.sendT <= 0) { NET.sendT = 1 / 20; hostBroadcast(); }
    // 来なくなった人はCPUにかわる
    for (const f of MATCH.fighters) {
      if (f.ctrl !== 'remote') continue;
      if (now() - f.netT > 10000) { f.ctrl = 'cpu'; f.ai = new AI(f); f.diff = 1; toast(`${f.name} の通信が切れたので、CPUが代わりに戦います`); }
    }
    const needRelay = MATCH.fighters.some(f => f.ctrl === 'remote' && !(NET.peers[f.pid] && NET.peers[f.pid].open));
    if (needRelay && !NET.relayRun) relayHost(NET.tok, NET.gameId);
  } else {
    const direct = NET.peer && NET.peer.open;
    if (NET.sendT <= 0) { NET.sendT = 1 / 20; if (direct) { const pk = guestPacket(); if (pk) dcSend(NET.peer, pk); } }
    if (!direct && !NET.relayRun) relayGuest(NET.tok, NET.gameId);
    if (now() - NET.lastSnapT > 12000 && APP.scene === 'match') { netLost('ホストとの通信が切れました'); return; }
    // 臼の杵が上がるときのジャンプ台（自分のもちだけ）
    const f = MATCH.local;
    if (f && f.onGround && f.ground && f.ground.kine) {
      const k = STAGE.gims.find(g => g.c === f.ground);
      if (k && k.st === 'rise' && !f.kineBoing) { f.kineBoing = true; f.v.y = 30; f.onGround = false; f.ground = null; f.jumps = 1; EVH.boing(f.id); }
    }
    if (f && f.kineBoing && !STAGE.gims.some(g => g.c && g.c.kine && g.st === 'rise')) f.kineBoing = false;
    const ni = $('netInfo'); const txt = direct ? `直接 ${Math.round(NET.rtt)}ms` : '中継';
    if (ni && ni.textContent !== txt) ni.textContent = txt;
  }
}
// GAS 中継（直接つながらない人むけ）
async function relayHost(tok, gid) {
  NET.relayRun = true;
  try {
    while (NET.on && NET.tok === tok && NET.inMatch && NET.gameId === gid && MATCH && !MATCH.demo) {
      const relay = MATCH.fighters.filter(f => f.ctrl === 'remote' && !(NET.peers[f.pid] && NET.peers[f.pid].open));
      if (!relay.length) break;
      const base = hostSnapBase();
      const ack = Math.min(...relay.map(f => f.net ? f.net.ea : 0));
      base.e = eventsAfter(ack);
      let got = null;
      try { got = await gcall('net_host', NET.code, JSON.stringify(base), relay.map(f => f.pid)); } catch (e) { await netSleep(500); continue; }
      if (NET.tok !== tok || !MATCH) break;
      for (const pid in got || {}) { const f = MATCH.fighters.find(o => o.pid === pid); if (!f) continue; try { hostInput(f, JSON.parse(got[pid])); } catch (e) { } }
      await netSleep(60);
    }
  } finally { if (NET.tok === tok) NET.relayRun = false; }
}
async function relayGuest(tok, gid) {
  NET.relayRun = true;
  try {
    while (NET.on && NET.tok === tok && NET.inMatch && NET.gameId === gid && !(NET.peer && NET.peer.open)) {
      const pk = guestPacket();
      let s = '';
      try { s = await gcall('net_guest', NET.code, NET.pid, pk ? JSON.stringify(pk) : ''); } catch (e) { await netSleep(500); continue; }
      if (NET.tok !== tok) break;
      if (s) { try { guestSnap(JSON.parse(s)); } catch (e) { } }
      await netSleep(40);
    }
  } finally { if (NET.tok === tok) NET.relayRun = false; }
}
