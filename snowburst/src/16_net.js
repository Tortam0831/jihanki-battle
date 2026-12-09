/* ===================================================================
   online play
   - rooms through the GAS backend (create / join / poll / start)
     * double taps never make two rooms: in-flight lock + request nonce
       + the server hands back the room you already host
     * the same person can't be in a room twice: identity = save code
       (or device id); a second join takes over the first session
   - match traffic: WebRTC data channels, star (host <-> each guest)
     reliable channel for events, unreliable channel for movement
   - GAS relay lanes when a direct connection can't be made
   - host is authoritative (HP, loot, chests, boss); guests simulate
     their own movement and claim their own hits
   =================================================================== */
const NET = {
  role: null,            // null | 'host' | 'guest'  (only while an online match runs)
  room: null, pid: null, sess: null, host: false, hostPid: null,
  status: 'idle', mode: 'squad', modeWant: null, members: [], start: null,
  inMatch: false, mid: null, played: new Set(), guests: [], actorOf: new Map(),
  peers: new Map(), relayOut: {}, acks: {},
  busy: false, pumping: false, pumpTimer: 0, fails: 0, msg: '', rtt: 0,
  quiet: false, snapAcc: 0, stateAcc: 0, invAcc: 0, pingAcc: 0, lastHostRx: 0, healT: 0, shotSeq: 0,
};
const NET_MODES = ['squad', 'duo', 'solo', 'tdm', 'zone', 'yeti'];
const NET_MAX = 8;
const RTC_CFG = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
const NET_COALESCE = new Set(['snap', 'state', 'inv']);
const NET_RELAY_KINDS = new Set(['shot', 'build', 'bhp', 'obj', 'emo', 'sled', 'scan', 'resp']);
const ST_LIST = ['alive', 'down', 'chibi', 'out', 'sky', 'fall', 'glide'];
const ST_I = {}; ST_LIST.forEach((s, i) => ST_I[s] = i);
const MOVE_ST = new Set(['alive', 'sky', 'fall', 'glide']);

/* ---------------- public send API used by the game ---------------- */
function netSend(k, d) { if (NET.role !== 'guest' || !NET.hostPid) return; peerSend(NET.hostPid, k, d); }
function netBroadcast(k, d) { if (NET.role !== 'host') return; for (const pid of NET.guests) peerSend(pid, k, d); }
function netEvent(k, d) { if (!NET.role || NET.quiet) return; if (NET.role === 'host') netBroadcast(k, d); else netSend(k, d); }
function netShot(p) {
  if (!NET.role || NET.quiet) return;
  p.nid = (p.owner || 0) * 100000 + (++NET.shotSeq % 100000);
  netEvent('shot', packShot(p));
}
function actorByPid(pid) { const id = NET.actorOf.get(pid); return id != null ? G.byId.get(id) : null; }

/* ---------------- peers / transport ---------------- */
function peerOf(pid) {
  let p = NET.peers.get(pid);
  if (!p) { p = { pid, pc: null, chR: null, chU: null, qR: [], qU: {}, state: 'new', tries: 0, t0: 0, lastRx: performance.now(), sndT: 0 }; NET.peers.set(pid, p); }
  return p;
}
function peerOpen(p) { return !!(p && p.chR && p.chR.readyState === 'open'); }
function peerSend(pid, k, d) {
  if (!pid || pid === NET.pid) return;
  const p = peerOf(pid);
  if (NET_COALESCE.has(k)) p.qU[k] = d; else p.qR.push([k, d]);
}
/* signalling always goes through the GAS lanes */
function relayPush(pid, k, d) { const b = NET.relayOut[pid] || (NET.relayOut[pid] = { r: [], u: {} }); b.r.push([k, d]); }
function chSend(ch, s) { try { ch.send(s); return true; } catch (e) { return false; } }
function flushPeers() {
  for (const p of NET.peers.values()) {
    const uk = Object.keys(p.qU);
    if (!p.qR.length && !uk.length) continue;
    if (peerOpen(p)) {
      while (p.qR.length) { const part = p.qR.splice(0, 160); chSend(p.chR, JSON.stringify(part)); }
      if (uk.length) {
        const ch = p.chU && p.chU.readyState === 'open' ? p.chU : p.chR;
        if (ch.bufferedAmount < 200000) chSend(ch, JSON.stringify(uk.map(k => [k, p.qU[k]])));
        p.qU = {};
      }
    } else {
      const b = NET.relayOut[p.pid] || (NET.relayOut[p.pid] = { r: [], u: {} });
      if (p.qR.length) { for (const m of p.qR) b.r.push(m); p.qR = []; if (b.r.length > 500) b.r.splice(0, b.r.length - 500); }
      Object.assign(b.u, p.qU); p.qU = {};
    }
  }
}
function onPeerData(pid, raw) {
  let list; try { list = JSON.parse(raw); } catch (e) { return; }
  if (!Array.isArray(list)) return;
  for (const m of list) if (Array.isArray(m)) handleMsg(pid, m[0], m[1]);
}
function anyRelayNeeded() {
  if (!NET.inMatch) return false;
  if (NET.role === 'guest') return !peerOpen(NET.peers.get(NET.hostPid));
  return NET.guests.some(pid => !peerOpen(NET.peers.get(pid)));
}

/* ---------------- WebRTC ---------------- */
function iceDone(pc, ms) {
  return new Promise(res => {
    if (pc.iceGatheringState === 'complete') return res();
    const t = setTimeout(res, ms);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } });
  });
}
function wireChannel(p, ch) {
  ch.onopen = () => {
    if (ch.label === 'u') p.chU = ch; else p.chR = ch;
    if (peerOpen(p)) { p.state = 'p2p'; renderRoom(); }
  };
  ch.onmessage = e => onPeerData(p.pid, e.data);
  ch.onclose = () => { if (ch === p.chR) { p.chR = null; p.state = 'relay'; renderRoom(); } if (ch === p.chU) p.chU = null; };
  if (ch.readyState === 'open') ch.onopen();
}
function closePeer(p) {
  try { if (p.pc) p.pc.close(); } catch (e) { }
  p.pc = null; p.chR = null; p.chU = null;
}
function rtcFail(p) {
  if (p.state === 'p2p' && peerOpen(p)) return;
  closePeer(p); p.state = 'relay';
  renderRoom();
}
/* guests open the connection to the host */
async function rtcConnect(pid) {
  const p = peerOf(pid);
  if (!window.RTCPeerConnection) { p.state = 'relay'; return; }
  if (p.pc) return;
  p.tries++; p.state = 'connecting'; p.t0 = performance.now();
  let pc;
  try {
    pc = new RTCPeerConnection(RTC_CFG); p.pc = pc;
    wireChannel(p, pc.createDataChannel('r', { ordered: true }));
    wireChannel(p, pc.createDataChannel('u', { ordered: false, maxRetransmits: 0 }));
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') rtcFail(p); };
    await pc.setLocalDescription(await pc.createOffer());
    await iceDone(pc, 2500);
    if (p.pc !== pc) return;
    relayPush(pid, 'sig', { t: 'offer', sdp: pc.localDescription.sdp, n: p.tries });
  } catch (e) { rtcFail(p); }
}
async function onSignal(from, d) {
  if (!d || !d.sdp) return;
  try {
    if (d.t === 'offer' && NET.host) {
      const p = peerOf(from);
      closePeer(p);
      const pc = new RTCPeerConnection(RTC_CFG); p.pc = pc; p.state = 'connecting'; p.t0 = performance.now();
      pc.ondatachannel = e => wireChannel(p, e.channel);
      pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') rtcFail(p); };
      await pc.setRemoteDescription({ type: 'offer', sdp: d.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await iceDone(pc, 2500);
      if (p.pc !== pc) return;
      relayPush(from, 'sig', { t: 'answer', sdp: pc.localDescription.sdp, n: d.n });
      schedulePump(50);
    } else if (d.t === 'answer' && !NET.host) {
      const p = peerOf(from);
      if (!p.pc || p.pc.signalingState !== 'have-local-offer' || d.n !== p.tries) return;
      await p.pc.setRemoteDescription({ type: 'answer', sdp: d.sdp });
    }
  } catch (e) { rtcFail(peerOf(from)); }
}
/* guest side: keep trying for a direct line (twice), else stay on relay */
function rtcMaintain() {
  if (NET.host || !NET.hostPid || !NET.room) return;
  const p = peerOf(NET.hostPid);
  const host = NET.members.find(m => m.pid === NET.hostPid);
  if (!host || !host.on) return;
  const now = performance.now();
  if (p.state === 'new') rtcConnect(NET.hostPid);
  else if (p.state === 'connecting' && now - p.t0 > 14000) rtcFail(p);
  else if (p.state === 'relay' && p.tries < 2 && now - p.t0 > 20000 && !NET.inMatch) { p.state = 'new'; }
}

/* ---------------- GAS pump (rooms + relay lanes) ---------------- */
function myProfile() {
  const c = save.eq.cls;
  return { name: (save.name || 'プレイヤー').slice(0, 12), cls: c, outfit: save.eq.outfit[c], wskin: save.eq.wskin, trail: save.eq.trail, title: save.eq.title, lv: save.lv };
}
function schedulePump(ms) {
  clearTimeout(NET.pumpTimer);
  if (!NET.room) return;
  NET.pumpTimer = setTimeout(pump, ms);
}
async function pump() {
  if (!NET.room) return;
  if (NET.pumping) { schedulePump(120); return; }
  NET.pumping = true;
  flushPeers();
  const outs = {}, sent = {};
  for (const pid in NET.relayOut) {
    const b = NET.relayOut[pid];
    const m = b.r.concat(Object.keys(b.u).map(k => [k, b.u[k]]));
    if (m.length) { outs[pid] = m; sent[pid] = b.r; }
  }
  NET.relayOut = {};
  const room = NET.room, t0 = performance.now();
  let r = null;
  try { r = await gcall('net_poll', room, NET.pid, NET.sess, JSON.stringify(outs), JSON.stringify(NET.acks), JSON.stringify(myProfile())); NET.fails = 0; }
  catch (e) {
    NET.fails++; NET.msg = '通信が不安定です（' + e.message + '）';
    // put reliable messages back so nothing important is lost
    for (const pid in sent) { const b = NET.relayOut[pid] || (NET.relayOut[pid] = { r: [], u: {} }); b.r = sent[pid].concat(b.r); }
  }
  NET.pumping = false;
  if (room !== NET.room) return;
  if (r) { NET.rtt = damp(NET.rtt || 0, performance.now() - t0, 3, 1); onPoll(r); }
  if (!NET.room) return;
  rtcMaintain();
  const relay = anyRelayNeeded();
  schedulePump(NET.inMatch ? (relay ? 40 : 2500) : NET.fails ? 2500 : 900);
}
function onPoll(r) {
  if (r.err) {
    const why = { NOROOM: '部屋がなくなりました', GONE: '部屋から外れました', KICKED: '別の画面で同じプレイヤーが参加したため、こちらは退出しました', CLOSED: 'ホストが部屋を閉じました' }[r.err] || r.err;
    netDropRoom(why);
    return;
  }
  const rm = r.room;
  if (rm) {
    NET.hostPid = rm.host; NET.host = rm.host === NET.pid; NET.status = rm.status; NET.start = rm.start || null;
    // the host's own pick wins until the server has it (a poll already in flight may still carry the old mode)
    if (NET.host && NET.modeWant) { if (rm.mode === NET.modeWant) NET.modeWant = null; else NET.mode = NET.modeWant; }
    else NET.mode = rm.mode;
    NET.members = rm.members || [];
    // forget peers that left the room
    for (const [pid, p] of NET.peers) if (!NET.members.some(m => m.pid === pid)) { closePeer(p); NET.peers.delete(pid); }
    if (rm.status === 'closed') { netDropRoom('ホストが部屋を閉じました'); return; }
    if (!NET.host && rm.status === 'started' && rm.start && canJoinNew() && !NET.played.has(rm.start.mid) && freshStart(rm.start)) beginOnlineMatch(rm.start);
  }
  for (const b of r.msgs || []) {
    if (b.s <= (NET.acks[b.f] || 0)) continue;
    NET.acks[b.f] = b.s;
    for (const m of b.m || []) if (Array.isArray(m)) handleMsg(b.f, m[0], m[1]);
  }
  renderRoom();
}

/* ---------------- rooms ---------------- */
function newNonce() { return 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
async function netCreateRoom(mode) {
  if (NET.busy || NET.room) return;
  NET.busy = true; NET.msg = '部屋をつくっています…'; renderOnline();
  try {
    if (GAS && !save.code) await cloudEnsureCode();
    const r = await gcall('net_create', playerCid(), newNonce(), JSON.stringify(myProfile()), mode);
    if (!r || r.err) throw new Error((r && r.err) || '部屋をつくれませんでした');
    enterRoom(r);
    NET.msg = r.reused ? 'すでに開いている自分の部屋に戻りました' : '部屋ができました。番号を友だちに伝えよう';
    sfx('reward', null, 0.5);
  } catch (e) { NET.msg = e.message; }
  NET.busy = false; renderOnline();
}
async function netJoinRoom(code) {
  code = String(code || '').replace(/\D/g, '');
  if (NET.busy || NET.room) return;
  if (code.length !== 4) { NET.msg = '4けたの部屋番号を入れてください'; renderOnline(); return; }
  NET.busy = true; NET.msg = '参加しています…'; renderOnline();
  try {
    const r = await gcall('net_join', code, playerCid(), newNonce(), JSON.stringify(myProfile()));
    if (!r || r.err) throw new Error((r && r.err) || '参加できませんでした');
    enterRoom(r);
    NET.msg = r.reused ? 'この部屋にはすでに参加しています（前の画面からは退出しました）' : '参加しました。ホストの開始を待とう';
    sfx('reward', null, 0.5);
  } catch (e) { NET.msg = e.message; }
  NET.busy = false; renderOnline();
}
function enterRoom(r) {
  NET.room = r.code; NET.pid = r.pid; NET.sess = r.sess; NET.hostPid = r.hostPid || null; NET.host = r.pid === r.hostPid;
  NET.acks = {}; NET.relayOut = {}; NET.members = []; NET.status = r.status || 'lobby'; NET.mode = r.mode || NET.mode;
  for (const p of NET.peers.values()) closePeer(p);
  NET.peers.clear();
  schedulePump(30);
}
/* leave the room (button, closing the online window, or going offline) */
function netLeaveRoom() {
  if (!NET.room) return;
  const room = NET.room, pid = NET.pid, sess = NET.sess;
  if (NET.inMatch) netLeaveMatch();
  gcall('net_leave', room, pid, sess).catch(() => { });
  resetRoomState();
}
function netDropRoom(why) {
  const wasMatch = NET.inMatch;
  resetRoomState();
  if (why) { NET.msg = why; toastMsg(why, 5000); }
  if (wasMatch && G.running && !G.over) hostLost();
  renderOnline();
}
function resetRoomState() {
  clearTimeout(NET.pumpTimer);
  for (const p of NET.peers.values()) closePeer(p);
  NET.peers.clear();
  Object.assign(NET, { room: null, pid: null, sess: null, host: false, hostPid: null, modeWant: null, status: 'idle', members: [], start: null, relayOut: {}, acks: {}, inMatch: false, role: null, guests: [] });
  NET.actorOf = new Map();
}
async function netSetMode(mode) {
  if (!NET.host || NET.busy) return;
  NET.mode = NET.modeWant = mode; renderRoom();
  try {
    const r = await gcall('net_mode', NET.room, NET.pid, NET.sess, mode);
    if (r && r.err) throw new Error(r.err);
  } catch (e) { if (NET.modeWant === mode) NET.modeWant = null; NET.msg = e.message; renderRoom(); }
}

/* host presses start */
async function netStartGame() {
  if (!NET.host || NET.busy || NET.inMatch) return;
  const mode = MODES[NET.mode]; if (!mode) return;
  NET.busy = true; renderRoom();
  try {
    const online = NET.members.filter(m => m.on && m.p);
    online.sort((a, b) => (a.pid === NET.pid ? -1 : b.pid === NET.pid ? 1 : 0));
    const humans = online.slice(0, mode.players).map(m => {
      const p = m.p, cls = CLASSES[p.cls] ? p.cls : 'elf';
      return { name: String(p.name || 'プレイヤー').slice(0, 12), cls, outfit: p.outfit || cls + '0', wskin: p.wskin || 'ws0', trail: p.trail || 'tr0', title: p.title || 'ti0', pid: m.pid, level: p.lv | 0 || 1 };
    });
    const seed = (Math.random() * 4294967295) >>> 0, mid = Date.now() % 2000000000;
    const payload = { mid, at: Date.now(), seed, mode: NET.mode, roster: buildRoster(NET.mode, humans, seed) };
    const r = await gcall('net_start', NET.room, NET.pid, NET.sess, JSON.stringify(payload));
    if (!r || r.err) throw new Error((r && r.err) || '開始できませんでした');
    for (const h of humans) if (h.pid !== NET.pid) peerSend(h.pid, 'start', payload);
    flushPeers();
    NET.busy = false;
    beginOnlineMatch(payload);
    schedulePump(30);
  } catch (e) { NET.msg = e.message; NET.busy = false; renderRoom(); }
}
/* a match seen through the room poll is joined only while it is just starting (a late copy would be out of step) */
function freshStart(pl) { return !pl.at || Math.abs(Date.now() - pl.at) < 25000; }
function inRoster(pl) { return !!(pl && pl.roster && pl.roster.some(r => r.pid === NET.pid)); }
/* a new match can begin unless one is still being played */
function canJoinNew() { return !NET.inMatch || (G.running && G.over); }
function beginOnlineMatch(pl) {
  if (!canJoinNew() || !pl || !pl.roster) return;
  if (!inRoster(pl)) { NET.played.add(pl.mid); return; } // not picked for this one (more people than slots)
  if (G.running && !G.over && !NET.role) return; // busy in an offline match
  if (G.running) {
    // the previous match is on its results: bank the rewards, then move on
    if (G.result && !G.result.applied) applyResult(G.result);
    NET.inMatch = false; NET.role = null;
    clearMatch(); G.running = false;
  }
  NET.played.add(pl.mid); NET.mid = pl.mid;
  NET.role = NET.host ? 'host' : 'guest';
  NET.inMatch = true;
  NET.guests = pl.roster.filter(r => !r.bot && r.pid && r.pid !== NET.pid).map(r => r.pid);
  NET.actorOf = new Map(pl.roster.filter(r => r.pid).map(r => [r.pid, r.id]));
  NET.snapAcc = NET.stateAcc = NET.invAcc = 0; NET.lastHostRx = performance.now();
  for (const pid of NET.guests) peerOf(pid).lastRx = performance.now();
  if (UI.modal) { UI.onClose = null; UI.close(); }
  if (UI.lobbyChar) UI.lobbyChar.model.root.visible = false;
  UI.show('none');
  startMatch(pl.mode, { seed: pl.seed, roster: pl.roster, localPid: NET.pid });
  HUD.msg(NET.role === 'host' ? 'オンライン対戦（ホスト）' : 'オンライン対戦（' + (peerOpen(NET.peers.get(NET.hostPid)) ? '直結' : '中継') + '）', '');
  if (!IS_TOUCH) requestLock();
  schedulePump(30);
}
/* this client stops taking part in the current match (results / quit) */
function netLeaveMatch() {
  if (!NET.inMatch) { NET.role = null; return; }
  if (NET.role === 'host') {
    netBroadcast('bye', { over: G.over ? 1 : 0 });
    gcall('net_end', NET.room, NET.pid, NET.sess).catch(() => { });
  } else if (NET.hostPid) peerSend(NET.hostPid, 'bye', {});
  flushPeers();
  NET.inMatch = false; NET.role = null; NET.guests = []; NET.actorOf = new Map();
  schedulePump(60);
}
function hostLost() {
  if (!G.running || G.over) return;
  finishMatch(0, ['ホストとの接続が切れました', '試合を終了します']);
}

/* ---------------- per frame ---------------- */
function netTick(dt) {
  if (!NET.room) return;
  const now = performance.now();
  if (NET.inMatch && G.running) {
    if (NET.role === 'host') {
      NET.snapAcc += dt;
      if (NET.snapAcc >= 1 / 15) { NET.snapAcc = 0; const s = buildSnapshot(); for (const pid of NET.guests) peerSend(pid, 'snap', s); }
      for (const pid of NET.guests.slice()) {
        const p = NET.peers.get(pid);
        if (p && now - p.lastRx > 20000) guestGone(pid, '通信が途切れました');
      }
    } else if (NET.role === 'guest') {
      const me = G.me;
      NET.stateAcc += dt; NET.invAcc += dt;
      if (me && NET.stateAcc >= 1 / 20) { NET.stateAcc = 0; netSend('state', packSelf(me)); }
      if (me && NET.invAcc >= 1) { NET.invAcc = 0; netSend('inv', { s: me.inv.slots, c: me.inv.cur, a: me.inv.ammo }); }
      if (!G.over && now - NET.lastHostRx > 15000) hostLost();
      // boss attack clock (visuals only)
      const B = G.boss;
      if (B && B.atk && BOSS_ATK[B.atk]) { B.atkT += dt; if (B.atkT >= BOSS_ATK[B.atk].dur) { B.atk = null; B.atkT = 0; } }
    }
  }
  NET.pingAcc += dt;
  if (NET.pingAcc > 2) { NET.pingAcc = 0; for (const p of NET.peers.values()) if (peerOpen(p)) peerSend(p.pid, 'ping', now); }
  flushPeers();
}
function guestGone(pid, why) {
  NET.guests = NET.guests.filter(x => x !== pid);
  const a = actorByPid(pid);
  NET.actorOf.delete(pid);
  if (!a || !G.running) return;
  if (a.state === 'chibi' || a.state === 'out' || G.over) { a.remote = false; a.net.buf = []; return; }
  // a bot takes over so the match keeps its shape
  a.remote = false; a.isBot = true; a.botFlag = true; a.pid = null; a.ai = newBrain(a); a.net.buf = [];
  HUD.msg(a.name + ' が退出（' + why + '）。ボットが引きつぎます', '');
  void why;
}

/* ---------------- packing ---------------- */
function flagsOf(a) {
  return (a.crouch ? 1 : 0) | (a.sliding ? 2 : 0) | (a.board ? 4 : 0) | (a.aiming ? 8 : 0) | (a.onGround ? 16 : 0) | (a.wanted ? 32 : 0) | (a.sprinting ? 64 : 0) |
    (a.reloadT > 0 ? 128 : 0) | (a.useT > 0 ? 256 : 0) | (a.popT > 0 ? 1024 : 0) | (a.scoopT > 0 ? 2048 : 0);
}
function packSelf(a) {
  const s = curSlot(a);
  return { x: r2(a.x), y: r2(a.y), z: r2(a.z), yw: r2(a.yaw), pt: r2(a.pitch), vx: r1(a.vx), vy: r1(a.vy), vz: r1(a.vz), st: ST_I[a.state], fl: flagsOf(a), c: a.inv.cur, wk: s ? s.k : '', wr: s ? s.r || 0 : 0, sl: a.sled ? a.sled.id : 0, sh: a.sled ? r2(a.sled.h) : 0 };
}
function buildSnapshot() {
  const al = [];
  for (const a of G.actors) {
    const s = curSlot(a);
    al.push([a.id, r2(a.x), r2(a.y), r2(a.z), r2(a.yaw), r2(a.pitch), r1(a.vx), r1(a.vy), r1(a.vz), ST_I[a.state], flagsOf(a), Math.round(a.hp), Math.round(a.sh), Math.round(a.temp), Math.round(a.freeze), r1(a.frozenT), s ? s.k : '', s ? s.r || 0 : 0, a.sled ? a.sled.id : 0, a.sled ? r2(a.sled.h) : 0, a.kills, a.place || 0]);
  }
  const o = { m: NET.mid, t: r2(G.t), a: al, sc: G.score };
  if (G.caps.length) o.cp = G.caps.map(c => [r2(c.prog), c.owner]);
  const B = G.boss;
  if (B) o.B = [r1(B.x), r1(B.y), r1(B.z), r2(B.yaw), Math.round(B.hp), B.armor ? 1 : 0, B.enraged ? 1 : 0, B.moving ? 1 : 0, B.dead ? 1 : 0];
  if (G.minions.length) o.mn = G.minions.filter(m => m.hp > 0).map(m => [m.id, r1(m.x), r1(m.z), r2(m.yaw), Math.round(m.hp)]);
  return o;
}
function snapRow(r) { return { id: r[0], x: r[1], y: r[2], z: r[3], yw: r[4], pt: r[5], vx: r[6], vy: r[7], vz: r[8], st: r[9], fl: r[10], hp: r[11], sh: r[12], tp: r[13], fz: r[14], ft: r[15], wk: r[16], wr: r[17], sl: r[18], shd: r[19], k: r[20], pl: r[21] }; }
function packShot(p) {
  return [r2(p.x), r2(p.y), r2(p.z), r2(p.vx), r2(p.vy), r2(p.vz), p.type, p.owner, p.team, p.w, p.r || 0, r1(p.dmg || 0), p.head || 1, r2(p.size || 0.15), r1(p.grav || 0), r1(p.life || 3), p.mod || 'normal',
    p.kind || '', p.item || '', p.fuse || 0, p.explosive ? 1 : 0, p.splash || 0, p.fire ? 1 : 0, p.buildMult || 1, p.impactBurst ? 1 : 0, p.fall || 0, p.nid || 0];
}
function unpackShot(q) {
  const p = { x: q[0], y: q[1], z: q[2], vx: q[3], vy: q[4], vz: q[5], type: q[6], owner: q[7], team: q[8], w: q[9], r: q[10], dmg: q[11], head: q[12], size: q[13], grav: q[14], life: q[15], mod: q[16], auth: false, sx: q[0], sz: q[2], nid: q[26] };
  if (q[17]) p.kind = q[17]; if (q[18]) p.item = q[18]; if (q[19]) p.fuse = q[19];
  if (q[20]) p.explosive = true; if (q[21]) p.splash = q[21]; if (q[22]) p.fire = true; p.buildMult = q[23] || 1; if (q[24]) p.impactBurst = true; if (Array.isArray(q[25])) p.fall = q[25];
  return p;
}
function unpackLoot(q) { return { id: q.id, kind: q.kd, k: q.k, r: q.r || 0, n: q.n || 1, mag: q.mg != null && q.mg >= 0 ? q.mg : undefined }; }
function unpackObj(d) {
  const o = { id: d.id, kind: d.kind, x: d.x, y: d.y, z: d.z, t: d.t, team: d.team, owner: d.owner, q: d.q || 0 };
  if (d.r) o.r = d.r; if (d.big) o.big = true; if (d.hp) o.hp = d.hp; if (d.hitR) o.hitR = d.hitR;
  if (o.kind === 'turret') { o.cd = 0.5; o.range = o.big ? 45 : 35; o.hitY = o.big ? 1 : 0.8; }
  if (o.kind === 'decoy') o.cd = 0;
  return o;
}

/* ---------------- remote actors: samples + interpolation ---------------- */
function pushSample(a, s) {
  const n = a.net; if (!n.buf) n.buf = [];
  const now = performance.now();
  if (n.lastT) n.iv = n.iv ? lerp(n.iv, now - n.lastT, 0.15) : now - n.lastT;
  n.lastT = now;
  const last = n.buf[n.buf.length - 1];
  if (last && Math.hypot(s.x - last.x, s.z - last.z) > 30) n.buf = []; // teleport (respawn, sleigh jump)
  n.buf.push({ t: now, x: s.x, y: s.y, z: s.z, yw: s.yw, pt: s.pt, sh: s.shd != null ? s.shd : s.sh });
  if (n.buf.length > 8) n.buf.shift();
  a.vx = s.vx; a.vy = s.vy; a.vz = s.vz;
}
function applyFlags(a, fl) {
  a.crouch = !!(fl & 1); a.sliding = !!(fl & 2); a.board = !!(fl & 4); a.aiming = !!(fl & 8); a.onGround = !!(fl & 16); a.sprinting = !!(fl & 64);
  a.reloadT = fl & 128 ? Math.max(a.reloadT, 0.3) : 0; a.useT = fl & 256 ? Math.max(a.useT, 0.3) : 0;
  if (fl & 1024) a.popT = Math.max(a.popT, 0.3);
  if (!a.useKey && a.useT > 0) a.useKey = 'cocoa';
}
function applyVisualWeapon(a, wk, wr, cur) {
  if (NET.role === 'host') { if (cur != null && cur >= 0 && cur < 6) a.inv.cur = cur; return; }
  // guests only need the held weapon for the model
  if (!wk) { a.inv.slots[0] = null; a.inv.cur = 0; return; }
  const s = a.inv.slots[0];
  if (!s || s.k !== wk || s.r !== wr) a.inv.slots[0] = WEAPONS[wk] ? { k: wk, r: wr, mag: WEAPONS[wk].mag } : { k: wk, n: 1 };
  a.inv.cur = 0;
}
function applyRemoteState(a, st) {
  const ns = ST_LIST[st];
  if (!ns || ns === a.state) { a.net.mis = 0; return; }
  if (MOVE_ST.has(ns) && MOVE_ST.has(a.state)) { a.state = ns; a.net.mis = 0; return; }
  // event driven states (down / chibi / out / revive) – resync only if an event got lost
  a.net.mis = (a.net.mis || 0) + 1;
  if (a.net.mis > 45) { forceState(a, ns); a.net.mis = 0; }
}
function forceState(a, ns) {
  if (ns === 'chibi') { if (a.state !== 'chibi') { a.hp = 0; becomeChibi(a); } }
  else a.state = ns;
}
function slSync(a, sl) {
  if (sl && (!a.sled || a.sled.id !== sl)) { const s = G.sleds.find(q => q.id === sl); if (s && !s.dead) { if (a.sled) a.sled.rider = null; s.rider = a; a.sled = s; } }
  else if (!sl && a.sled) { a.sled.rider = null; a.sled = null; }
}
function netInterp(a, dt) {
  const n = a.net, b = n.buf;
  if (!b || !b.length) return;
  const now = performance.now();
  const delay = clamp((n.iv || 70) * 1.7 + 30, 70, 900);
  const rt = now - delay;
  let s0 = b[0], s1 = b[0], k = 0;
  if (rt >= b[b.length - 1].t) {
    s0 = s1 = b[b.length - 1];
    const ex = Math.min(0.25, (rt - s0.t) / 1000);
    a.x = s0.x + a.vx * ex; a.z = s0.z + a.vz * ex; a.y = s0.y + (a.onGround ? 0 : a.vy * ex);
  } else {
    for (let i = 0; i < b.length - 1; i++) if (b[i].t <= rt && b[i + 1].t > rt) { s0 = b[i]; s1 = b[i + 1]; break; }
    k = s1 === s0 ? 0 : clamp((rt - s0.t) / (s1.t - s0.t), 0, 1);
    a.x = lerp(s0.x, s1.x, k); a.y = lerp(s0.y, s1.y, k); a.z = lerp(s0.z, s1.z, k);
  }
  a.yaw = s0.yw + wrapAng(s1.yw - s0.yw) * k;
  a.pitch = lerp(s0.pt, s1.pt, k);
  if (a.sled) {
    const s = a.sled; s.x = a.x; s.y = a.y; s.z = a.z;
    if (s0.sh != null) s.h = s0.sh + wrapAng((s1.sh || 0) - s0.sh) * k;
  }
  while (b.length > 2 && b[1].t < rt - 200) b.shift();
  if (a.popT > 0) a.popT -= dt;
  if (a.reloadT > 0) a.reloadT -= dt;
  if (a.useT > 0) a.useT -= dt;
}

/* ---------------- incoming ---------------- */
function handleMsg(from, k, d) {
  const p = peerOf(from);
  p.lastRx = performance.now();
  if (from === NET.hostPid) NET.lastHostRx = p.lastRx;
  if (k === 'sig') { onSignal(from, d); return; }
  if (k === 'ping') { peerSend(from, 'pong', d); return; }
  if (k === 'pong') { NET.rtt = performance.now() - d; return; }
  if (k === 'start') { if (!NET.host && canJoinNew() && d && !NET.played.has(d.mid)) beginOnlineMatch(d); return; }
  if (!NET.inMatch || !G.running) return;
  if (NET.role === 'host' && !NET.guests.includes(from)) {
    // a bot took this player's place (or they were never in this match): tell them once in a while, ignore the rest
    if (k !== 'bye' && !G.over && (!p.goneT || p.lastRx - p.goneT > 3000)) { p.goneT = p.lastRx; peerSend(from, 'gone', { m: NET.mid }); }
    return;
  }
  if (NET.role === 'guest' && from !== NET.hostPid) return;
  const fn = (NET.role === 'host' ? NH_HOST[k] : NH_GUEST[k]) || NH_ANY[k];
  if (!fn) return;
  NET.quiet = true;
  try { fn(d, from); } catch (e) { console.warn('net', k, e); }
  NET.quiet = false;
  if (NET.role === 'host' && NET_RELAY_KINDS.has(k)) for (const pid of NET.guests) if (pid !== from) peerSend(pid, k, d);
}
const byId = id => G.byId.get(id);
/* both sides */
const NH_ANY = {
  shot(q) {
    const p = unpackShot(q);
    spawnProj(p, false);
    const o = byId(p.owner);
    if (o && !o.isLocal) {
      o.anim.recoil = 1;
      const now = G.t;
      if (!o._sndT || now - o._sndT > 0.05) {
        o._sndT = now;
        const name = p.kind === 'throw' || p.kind === 'giant' || p.kind === 'chibi' ? 'throw' : p.type === 'turret' ? 'turret' : 'shot_' + (p.fire ? 'smg' : p.w);
        sfx(name, o, 0.9, rand(0.95, 1.05));
      }
    }
  },
  build(d) { createBuild({ id: d.id, kind: d.kind, owner: d.o, team: d.tm, x: d.x, y: d.y, z: d.z, q: d.q, mech: !!d.m }); },
  bhp(d) { const bd = G.builds.find(b => b.id === d.id); if (bd) bd.hp = d.hp; },
  obj(d) { addObj(unpackObj(d), false); },
  emo(d) { const a = byId(d.a); if (a && !a.isLocal) { a.emoteId = d.e; a.emoteT = d.e === 'em8' ? 6 : 3.2; } },
  sled(d) {
    const a = byId(d.a), s = G.sleds.find(q => q.id === d.s); if (!a || !s || a.isLocal) return;
    if (d.on) { if (!s.rider && !a.sled) enterSled(a, s); } else if (a.sled) exitSled(a);
  },
  scan(d) {
    const a = byId(d.a); if (!a) return;
    for (const b of G.actors) if (b.team !== a.team && b.state === 'alive' && Math.hypot(b.x - a.x, b.z - a.z) < d.r) { b.revealT = d.t; b.revealBy = a.team; }
    emit('ring', a.x, a.y + 1, a.z, 40, { col: d.r > 80 ? 0xffd23f : 0x6fe38a, speed: d.r * 0.4, life: 1.2 });
  },
  resp(d) {
    const a = byId(d.a); if (!a || a.isLocal) return;
    a.hp = a.maxHp; a.sh = G.mode.pve ? 50 : 0; a.temp = 100; a.freeze = 0; a.frozenT = 0; a.downT = 0; a.blindT = 0; a.buffs = { spawnProt: 2.5 };
    a.state = 'alive'; a.x = d.x; a.y = d.y; a.z = d.z; a.net.buf = []; a.sled = null; a.board = false;
    if (NET.role === 'host') giveStart(a, G.mode.key);
    emit('ring', a.x, a.y + 0.5, a.z, 20, { col: 0xffffff, speed: 5 });
  },
};
/* messages the host receives from guests */
const NH_HOST = {
  state(d, from) {
    const a = actorByPid(from); if (!a || !a.remote) return;
    pushSample(a, d); applyFlags(a, d.fl); applyRemoteState(a, d.st); applyVisualWeapon(a, d.wk, d.wr, d.c); slSync(a, d.sl);
  },
  inv(d, from) {
    const a = actorByPid(from); if (!a || !a.remote || !d || !Array.isArray(d.s)) return;
    if (a.state !== 'alive' && a.state !== 'down') return;
    a.inv.slots = d.s.slice(0, 6).map(s => s && (WEAPONS[s.k] || ITEMS[s.k]) ? s : null);
    while (a.inv.slots.length < 6) a.inv.slots.push(null);
    if (d.c >= 0 && d.c < 6) a.inv.cur = d.c;
    if (d.a) for (const k of ['snow', 'ice', 'bomb', 'mat']) a.inv.ammo[k] = clamp(d.a[k] | 0, 0, 9999);
  },
  hit(d, from) {
    const a = actorByPid(from), t = byId(d.t); if (!a || !t) return;
    if (d.s && d.s !== a.id) return;
    if (!d.s && t !== a) return;
    applyDamage(t, clamp(+d.d || 0, 0, 400), d.s ? a : null, { head: !!d.h, weapon: d.w, freeze: clamp(+d.f || 0, -100, 100), kx: d.kx, kz: d.kz, ky: d.ky, slowW: !!d.sw });
  },
  blind(d, from) { const a = actorByPid(from), t = byId(d.t); if (t) blindActor(t, a); },
  popc(d, from) { const a = actorByPid(from), t = byId(d.t); if (t && t.state === 'chibi') popChibi(t, a); },
  heal(d, from) {
    const a = actorByPid(from); if (!a || a.state !== 'alive') return;
    a.hp = clamp(+d.hp || 0, 1, a.maxHp); a.sh = clamp(+d.sh || 0, 0, 100); a.temp = clamp(+d.tp || 0, 0, 100);
  },
  revive(d, from) {
    const a = actorByPid(from), t = byId(d.t); if (!a || !t || t.state !== 'down' || t.team !== a.team) return;
    if (Math.hypot(t.x - a.x, t.z - a.z) < 5) reviveActor(t, a);
  },
  pick(d, from) {
    const a = actorByPid(from), l = G.loot.find(x => x.id === d.id && !x.dead); if (!a || !l || a.state !== 'alive') return;
    if (Math.hypot(l.x - a.x, l.z - a.z) > 4.5) return;
    if (d.cur >= 0 && d.cur < 6) a.inv.cur = d.cur;
    tryPickup(a, l, !!d.m);
  },
  open(d, from) {
    const a = actorByPid(from); if (!a) return;
    const ch = d.sup ? G.supply.find(s => s.id === d.id) : G.chests.find(c => c.id === d.id);
    if (!ch || ch.open || Math.hypot(ch.x - a.x, ch.z - a.z) > 5) return;
    doOpenChest(ch, a, null);
  },
  bdmg(d, from) { const bd = G.builds.find(b => b.id === d.id); if (bd) damageBuild(bd, clamp(+d.d || 0, 0, 10000), actorByPid(from)); },
  odmg(d, from) { const o = G.objs.find(x => x.id === d.id); if (o) damageObj(o, clamp(+d.d || 0, 0, 1000), actorByPid(from)); },
  yhit(d, from) { if (G.boss) damageBoss(G.boss, clamp(+d.d || 0, 0, 2000), actorByPid(from), !!d.h); },
  mhit(d, from) { const m = G.minions.find(x => x.id === d.id); if (m) damageMinion(m, clamp(+d.d || 0, 0, 1000), actorByPid(from)); },
  bye(d, from) { guestGone(from, '退出'); },
};
/* messages guests receive from the host */
const NH_GUEST = {
  snap(s) {
    if (!s || s.m !== NET.mid) return;
    // shared clock (storm etc.)
    const target = s.t + Math.min(1, NET.rtt / 2000);
    if (Math.abs(G.t - target) > 2) G.t = target; else G.t += (target - G.t) * 0.1;
    const me = G.me;
    for (const row of s.a) {
      const r = snapRow(row), a = byId(r.id); if (!a) continue;
      if (a === me) {
        if (performance.now() - NET.healT > 700) { a.hp = r.hp; a.sh = r.sh; a.temp = r.tp; }
        a.freeze = r.fz; if (r.ft > 0 && a.frozenT <= 0) a.frozenT = r.ft;
        if (r.fl & 32) a.wanted = true;
        const ns = ST_LIST[r.st];
        if (ns !== a.state && !(MOVE_ST.has(ns) && MOVE_ST.has(a.state)) && !(a.state === 'out' && ns === 'alive') && !(a.state === 'alive' && ns === 'out')) {
          a.net.mis = (a.net.mis || 0) + 1; if (a.net.mis > 45) { forceState(a, ns); a.net.mis = 0; }
        } else a.net.mis = 0;
        continue;
      }
      pushSample(a, r);
      applyFlags(a, r.fl); a.wanted = !!(r.fl & 32);
      a.hp = r.hp; a.sh = r.sh; a.temp = r.tp; a.freeze = r.fz; a.frozenT = r.ft; a.kills = r.k; if (r.pl) a.place = r.pl;
      applyRemoteState(a, r.st); applyVisualWeapon(a, r.wk, r.wr); slSync(a, r.sl);
    }
    if (s.sc) G.score = s.sc;
    if (s.cp) s.cp.forEach((c, i) => { const cap = G.caps[i]; if (cap) { cap.prog = c[0]; if (cap.owner !== c[1]) { const prev = cap.owner; cap.owner = c[1]; capChanged(cap, prev); } } });
    const B = G.boss;
    if (B && s.B) {
      const q = s.B;
      B.x = damp(B.x, q[0], 12, 0.066); B.y = q[1]; B.z = damp(B.z, q[2], 12, 0.066); B.yaw = q[3]; B.hp = q[4]; B.armor = !!q[5]; B.enraged = !!q[6]; B.moving = !!q[7];
      if (q[8] && !B.dead) bossDefeated(null);
    }
    if (s.mn) {
      const seen = new Set();
      for (const [id, x, z, yaw, hp] of s.mn) {
        seen.add(id);
        let m = G.minions.find(q => q.id === id);
        if (!m) m = spawnMinion(x, z, id);
        m.x = lerp(m.x, x, 0.5); m.z = lerp(m.z, z, 0.5); m.yaw = yaw; m.hp = hp;
      }
      for (const m of G.minions) if (m.hp > 0 && !seen.has(m.id)) killMinion(m, null);
    }
  },
  dmg(d) {
    const t = byId(d.t); if (!t) return;
    const s = d.s ? byId(d.s) : null, me = G.me;
    if (d.hp != null) { t.hp = d.hp; t.sh = d.sv; }
    t.lastHitBy = s ? s.id : null; t.lastHitT = G.t;
    if (t === me && s !== me) {
      HUD.hurt(s, d.d); addShake(clamp(d.d / 60, 0.08, 0.5)); sfx('hurt', null, 0.6);
      if (d.kx || d.kz || d.ky) { const kr = me.cls === 'santa' ? 0.5 : 1; me.vx += (d.kx || 0) * kr; me.vz += (d.kz || 0) * kr; if (d.ky) { me.vy = Math.max(me.vy, d.ky * kr); me.onGround = false; } me.sliding = false; }
    }
    if (s === me && t !== me) {
      me.dmgDealt += d.d; if (d.h) me.heads++;
      me.ult = Math.min(CLASSES[me.cls].ult.charge, me.ult + d.d * 0.1);
    }
  },
  fz(d) {
    const t = byId(d.t); if (!t || t.frozenT > 0) return;
    t.frozenT = 2.6; t.freeze = 100; t.sliding = false; t.board = false; t.useT = 0; t.reloadT = 0;
    emit('ice', t.x, t.y + 1, t.z, 16); sfx('freeze', t, 1);
    if (t === G.me) HUD.msg('雪だるまにされた！ ジャンプ連打で早く抜け出せる', 'bad');
  },
  down(d) { const t = byId(d.t); if (t && t.state === 'alive') downActor(t, d.s ? byId(d.s) : null); },
  kill(d) {
    const t = byId(d.t); if (!t) return;
    if (t.state !== 'chibi' && t.state !== 'out') eliminate(t, d.k ? byId(d.k) : null, { weapon: d.w, head: !!d.h });
    if (d.p) t.place = d.p;
  },
  pop(d) { const t = byId(d.t); if (t) popChibi(t, null); },
  blind(d) { const t = byId(d.t); if (!t) return; t.blindT = 2.4; if (t === G.me) HUD.blind(); },
  rev(d) { const t = byId(d.t); if (t) reviveActor(t, d.b ? byId(d.b) : null); },
  want(d) {
    const k = byId(d.t); if (!k || k.wanted) return;
    k.wanted = true; G.wanted = k;
    HUD.big('悪い子 指名手配', k.name + ' に賞金がかけられた！', 'wanted'); sfx('storm', null, 0.5, 1.6);
    if (k === G.me) HUD.msg('あなたは「悪い子」としてマップに表示されています。逃げきれ！', 'bad');
  },
  bdie(d) { const bd = G.builds.find(b => b.id === d.id); if (bd) removeBuild(bd); },
  odie(d) { const o = G.objs.find(x => x.id === d.id); if (o) { emit('puff', o.x, o.y + 0.8, o.z, 18, { size: 0.3 }); removeObj(o); } },
  loot(d) {
    if (G.loot.some(l => l.id === d.id && !l.dead)) return;
    const l = spawnLoot(unpackLoot(d), d.x, d.y, d.z, false, d.id, false);
    if (d.vx || d.vy || d.vz) { l.vx = d.vx; l.vy = d.vy; l.vz = d.vz; l.rest = false; }
  },
  take(d) {
    const l = G.loot.find(x => x.id === d.id && !x.dead); if (!l) return;
    const a = byId(d.a);
    if (a && a === G.me) { if (d.cur >= 0 && d.cur < 6) a.inv.cur = d.cur; grantLoot(a, l, true); }
    removeLoot(l);
  },
  chest(d) {
    const ch = d.sup ? G.supply.find(s => s.id === d.id) : G.chests.find(c => c.id === d.id);
    if (!ch || ch.open) return;
    doOpenChest(ch, d.a ? byId(d.a) : null, (d.list || []).map(unpackLoot));
  },
  sup(d) { if (!G.supply.some(s => s.id === d.id)) spawnSupply(d.x, d.z, d.y, d.id); },
  cap(d) { const c = G.caps.find(q => q.name === d.n); if (c && c.owner !== d.o) { const prev = c.owner; c.owner = d.o; capChanged(c, prev); } },
  batk(d) {
    const B = G.boss; if (!B || B.dead) return;
    B.atk = d.k; B.atkT = 0; B.aimX = d.x; B.aimZ = d.z; B.moving = false;
    if (d.k === 'slam') B.slamR = B.enraged ? 15 : 13;
    bossFx('start_' + d.k);
  },
  bfx(d) {
    const B = G.boss; if (!B) return;
    if (d.k === 'armor') B.armor = true; else if (d.k === 'armorbreak') B.armor = false; else if (d.k === 'enrage') B.enraged = true;
    bossFx(d.k);
  },
  mspawn(d) { if (!G.minions.some(m => m.id === d.id)) spawnMinion(d.x, d.z, d.id); },
  mdie(d) { const m = G.minions.find(x => x.id === d.id); if (m && m.hp > 0) killMinion(m, null); },
  bdead(d) { bossDefeated(d.s ? byId(d.s) : null); },
  end(d) { if (d.sc) G.score = d.sc; finishMatch(d.w); },
  bye(d) { if (!G.over && !(d && d.over)) hostLost(); },
  gone(d) {
    // the host already handed this player to a bot (long silence, or a second screen took over)
    if (G.over || !d || d.m !== NET.mid) return;
    NET.inMatch = false; NET.role = null; NET.guests = [];
    finishMatch(0, ['試合から外れました', '通信が長く途切れたため、ボットが代わりに戦っています']);
  },
};

/* ---------------- online window ---------------- */
let _onlModeSel = 'squad';
function openOnline() {
  click();
  if (!GAS) {
    UI.open('オンライン対戦', `<div style="max-width:620px">
      <p style="font-weight:800;line-height:1.8">オンライン対戦は、このゲームを <b>Google Apps Script（GAS）</b> で公開した版で遊べます。</p>
      <p class="note">GAS 版では部屋番号で友だちと集まり、WebRTC で端末どうしを直接つないで対戦します（直接つながらない回線では Google 経由の中継に自動で切りかわります）。設定のしかたは README を見てください。</p>
      <p class="note">いまはオフラインのボット戦をたっぷり遊べます。</p></div>`);
    return;
  }
  UI.open('オンライン対戦', '<div id="onlBox"></div>', () => { if (NET.room && !NET.inMatch) netLeaveRoom(); }, true);
  renderOnline(true);
}
function renderOnline(force) {
  const box = $('onlBox'); if (!box) return;
  if (NET.room) { if (force || !$('onlRoom')) renderRoomFull(); else renderRoom(); return; }
  const modes = NET_MODES.map(k => `<div class="modec${_onlModeSel === k ? ' on' : ''}" data-m="${k}"><span class="chip tag2">${MODES[k].players}人</span><h4>${MODES[k].name}</h4><p>${MODES[k].desc}</p></div>`).join('');
  box.innerHTML = `<div class="onl2">
    <div><h3 class="sec">部屋をつくる</h3><div class="modes" id="onlModes">${modes}</div>
      <p class="note">足りない人数はボットが入ります。最大 ${NET_MAX} 人まで。</p>
      <div style="text-align:center;margin-top:8px"><button class="btn red" id="onlCreate"${NET.busy ? ' disabled' : ''}>部屋をつくる</button></div></div>
    <div><h3 class="sec">番号で参加する</h3>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><input class="txtin" id="onlCode" inputmode="numeric" maxlength="4" placeholder="0000" autocomplete="off"><button class="btn" id="onlJoin"${NET.busy ? ' disabled' : ''}>参加する</button></div>
      <p class="note" style="margin-top:12px">ホストから4けたの部屋番号を教えてもらおう。<br>同じ端末・同じセーブコードからの二重参加は自動で防がれます（あとから参加した画面が有効になります）。</p></div>
  </div>
  <p class="note onlmsg" id="onlMsg">${esc(NET.msg || '')}</p>
  <p class="note">通信は WebRTC でプレイヤーどうしを直接つなぎます。つながらない場合は Google 経由の中継に自動で切りかわります（少し遅くなります）。</p>`;
  $('onlModes').onclick = e => { const c = e.target.closest('[data-m]'); if (!c) return; _onlModeSel = c.dataset.m; click(); for (const x of $('onlModes').children) x.classList.toggle('on', x === c); };
  $('onlCreate').onclick = () => { if (NET.busy) return; $('onlCreate').disabled = true; click(); netCreateRoom(_onlModeSel); };
  $('onlJoin').onclick = () => { if (NET.busy) return; $('onlJoin').disabled = true; click(); netJoinRoom($('onlCode').value); };
  $('onlCode').onkeydown = e => { if (e.key === 'Enter') $('onlJoin').click(); e.stopPropagation(); };
}
function connLabel(pid) {
  if (pid === NET.pid) return '<span class="cn me">あなた</span>';
  const viewHost = NET.host, p = NET.peers.get(pid);
  if (!viewHost && pid !== NET.hostPid) return '<span class="cn">参加中</span>';
  if (p && peerOpen(p)) return '<span class="cn ok">直結</span>';
  if (p && p.state === 'connecting') return '<span class="cn">接続中…</span>';
  const m = NET.members.find(x => x.pid === pid);
  if (m && !m.on) return '<span class="cn">応答なし</span>';
  // anything not on a direct line travels through the relay, which works too
  return '<span class="cn rl">中継</span>';
}
function renderRoomFull() {
  const box = $('onlBox'); if (!box) return;
  box.innerHTML = `<div id="onlRoom">
    <div class="roomtop"><div style="text-align:center"><div class="note">部屋番号</div><div class="codebig" id="onlCodeBig">${esc(NET.room)}</div></div>
      <div style="flex:1;min-width:260px"><div class="note">モード</div><div id="onlModeName" style="font-weight:900;font-size:18px"></div><div class="note" id="onlModeDesc"></div><div id="onlModeSeg" style="margin-top:6px"></div></div></div>
    <h3 class="sec">メンバー <small id="onlCount"></small></h3><div class="mems" id="onlMems"></div>
    <h3 class="sec">自分のクラス</h3><div class="seg" id="onlCls">${CLASS_KEYS.map(k => `<button data-c="${k}" class="${save.eq.cls === k ? 'on' : ''}">${CLASSES[k].name}</button>`).join('')}</div>
    <div class="roombtns"><button class="btn red" id="onlStart">試合開始</button><button class="btn" id="onlLeave">部屋を出る</button></div>
    <p class="note onlmsg" id="onlMsg"></p>
    <p class="note">この画面を閉じると部屋から出ます。試合のあとは同じ部屋にもどって続けて遊べます。</p></div>`;
  $('onlStart').onclick = () => { if (NET.busy) return; click(); netStartGame(); };
  $('onlLeave').onclick = () => { click(); netLeaveRoom(); NET.msg = '部屋を出ました'; renderOnline(true); };
  $('onlCls').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; save.eq.cls = b.dataset.c; markDirty(); click(); for (const x of $('onlCls').children) x.classList.toggle('on', x === b); renderLobby(); schedulePump(50); };
  $('onlModeSeg').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; click(); netSetMode(b.dataset.m); };
  renderRoom();
}
function renderRoom() {
  if (!$('onlRoom')) { if ($('onlBox')) renderOnline(true); return; }
  const md = MODES[NET.mode] || MODES.squad;
  $('onlModeName').textContent = md.name; $('onlModeDesc').textContent = md.desc;
  const seg = $('onlModeSeg');
  const segHtml = NET.host ? `<div class="seg">${NET_MODES.map(k => `<button data-m="${k}" class="${NET.mode === k ? 'on' : ''}">${MODES[k].short}</button>`).join('')}</div>` : '';
  if (seg.dataset.h !== segHtml) { seg.innerHTML = segHtml; seg.dataset.h = segHtml; }
  const on = NET.members.filter(m => m.on).length;
  $('onlCount').textContent = on + ' / ' + NET_MAX + ' 人' + (on < md.players ? '（残り ' + (md.players - Math.min(on, md.players)) + ' 枠はボット）' : '');
  const rows = NET.members.map(m => {
    const p = m.p || {}, c = CLASSES[p.cls] || CLASSES.elf;
    return `<div class="mem${m.on ? '' : ' off'}"><span class="mc" style="background:${c.color}"></span><b>${esc(p.name || '…')}</b><span class="lv">Lv ${p.lv || 1}</span><span class="chip">${c.name}</span>${m.pid === NET.hostPid ? '<span class="chip host">ホスト</span>' : ''}${connLabel(m.pid)}</div>`;
  }).join('') || '<div class="note">読み込み中…</div>';
  const mems = $('onlMems'); if (mems.dataset.h !== rows) { mems.innerHTML = rows; mems.dataset.h = rows; }
  const st = $('onlStart');
  st.style.display = NET.host ? '' : 'none';
  st.disabled = NET.busy || NET.inMatch || NET.status === 'started';
  let msg = NET.msg || '';
  if (!NET.host) msg = NET.status === 'started' && !NET.inMatch ? 'この部屋は試合中です。終わるまで少し待ってね' : 'ホストが試合を始めるのを待っています…' + (msg ? '　' + msg : '');
  else if (NET.status === 'started' && !NET.inMatch) msg = '前の試合を終了しています…';
  if (NET.rtt) msg += '　（サーバー応答 ' + Math.round(NET.rtt) + 'ms）';
  $('onlMsg').textContent = msg;
}
