/* ===================================================================
   menus: title, lobby, locker, shop, pass, career, settings, save,
   pause, results
   =================================================================== */
const UI = {
  scr: 'loading', modal: null, onClose: null, lobbyMode: 'solo', lobbyChar: null, lobbyKey: '', toastT: null,
  show(id) {
    this.scr = id;
    for (const s of document.querySelectorAll('.scr')) s.classList.toggle('on', s.id === id);
  },
  open(title, html, onClose, wide) {
    $('mdlT').textContent = title; $('mdlB').innerHTML = html; $('mdl').classList.add('on');
    $('mdl').firstChild.style.width = wide ? 'min(1100px,96vw)' : '';
    this.modal = title; this.onClose = onClose || null;
    if (INPUT.locked) document.exitPointerLock();
    $('mdlB').scrollTop = 0;
  },
  close() {
    if (!this.modal) return;
    $('mdl').classList.remove('on'); this.modal = null;
    const f = this.onClose; this.onClose = null; if (f) f();
    sfx('ui_back', null, 0.5);
  },
  back() { this.close(); },
};
/* in-game yes / no box (browser confirm dialogs look out of place and can be blocked inside GAS) */
function ask(title, sub, okLabel) {
  return new Promise(res => {
    const box = $('ask');
    if (box.classList.contains('on') && box._res) box._res(false);
    $('askT').textContent = title; $('askS').textContent = sub || ''; $('askOk').textContent = okLabel || 'OK';
    box.classList.add('on');
    const done = v => { box.classList.remove('on'); box._res = null; $('askOk').onclick = $('askNo').onclick = box.onclick = null; click(); res(v); };
    box._res = done;
    $('askOk').onclick = e => { e.stopPropagation(); done(true); };
    $('askNo').onclick = e => { e.stopPropagation(); done(false); };
    box.onclick = e => { if (e.target === box) done(false); };
  });
}
function askOpen() { return $('ask').classList.contains('on'); }
function askCancel() { const b = $('ask'); if (b._res) b._res(false); }
function toastMsg(msg, ms = 3000) {
  const d = document.createElement('div'); d.textContent = msg; $('toast').appendChild(d);
  setTimeout(() => { d.style.transition = 'opacity .4s'; d.style.opacity = 0; }, ms); setTimeout(() => d.remove(), ms + 450);
}
function click() { sfx('ui_click', null, 0.5); }
function uiSaveChanged() {
  if (!$('codeN')) return;
  $('codeN').textContent = save.code || (GAS ? '-----' : 'LOCAL');
  const chip = $('saveChip');
  chip.classList.toggle('busy', cloudBusy);
  updateSaveLabel();
}
function updateSaveLabel() {
  const el = $('saveL'); if (!el) return;
  if (!GAS) { el.textContent = 'この端末に保存'; return; }
  if (cloudBusy) { el.textContent = '通信中'; return; }
  if (!save.code) { el.textContent = '未発行'; return; }
  const s = Math.ceil(nextAutoSaveIn() / 1000);
  el.textContent = '次の自動保存 ' + fmtTime(s);
}

/* ---------------- title ---------------- */
function showTitle() {
  UI.show('scrTitle');
  $('verL').textContent = 'ver ' + GAME_VER;
  $('pressStart').textContent = IS_TOUCH ? 'タップしてスタート' : 'クリックしてスタート';
  const go = () => {
    initAudio(); Music.play('menu');
    if (!save.name) askName(() => showLobby()); else showLobby();
    $('scrTitle').removeEventListener('pointerdown', go);
  };
  $('scrTitle').addEventListener('pointerdown', go);
}
function askName(done) {
  UI.open('はじめまして', `
    <p class="note" style="font-size:14px">雪の島へようこそ。まずはプレイヤー名を決めよう（あとで設定から変えられます）。</p>
    <p><input class="namein" id="nmIn" maxlength="12" placeholder="なまえ"></p>
    <p><button class="btn red" id="nmOk">決定</button></p>
    <h3 class="sec">ほかの端末のセーブがある場合</h3>
    <p class="note">5けたのセーブコードを持っていれば、ここから続きを読み込めます。</p>
    <p><input class="txtin" id="ldIn" maxlength="5" inputmode="numeric" placeholder="00000"> <button class="btn" id="ldOk">読み込む</button></p>`, () => { if (!save.name) { save.name = 'プレイヤー' + randi(100, 999); markDirty(); } done(); });
  const ok = () => { const v = $('nmIn').value.trim().slice(0, 12); save.name = v || ('プレイヤー' + randi(100, 999)); markDirty(); click(); UI.close(); };
  $('nmOk').onclick = ok; $('nmIn').onkeydown = e => { if (e.key === 'Enter') ok(); };
  $('ldOk').onclick = () => doLoadCode($('ldIn').value, () => { UI.close(); });
  setTimeout(() => $('nmIn') && $('nmIn').focus(), 50);
}

/* ---------------- lobby ---------------- */
function showLobby() {
  UI.show('scrLobby'); HUD.onMatchEnd();
  if (TOUCH.root) TOUCH.root.classList.add('hide');
  Music.play('menu');
  refreshDaily();
  renderLobby();
  if (GAS && !save.code) cloudEnsureCode();
}
function renderLobby() {
  $('lvN').textContent = save.lv; $('pName').textContent = save.name || 'プレイヤー';
  const ti = cosById('title', save.eq.title); $('pTitle').textContent = ti ? ti.name : '';
  $('xpBar').style.transform = `scaleX(${clamp(save.xp / xpForLevel(save.lv), 0, 1)})`;
  $('coinN').textContent = fmtNum(save.coins); $('tixN').textContent = fmtNum(save.tickets);
  const rk = rankOf(save.rp); $('rankChip').innerHTML = `<span style="display:inline-block;width:14px;height:14px;border-radius:4px;border:2px solid #1b2340;background:${rk.color}"></span>${rk.name} ${rk.div}<small style="font-weight:700;color:#6a7392">${save.rp} RP</small>`;
  uiSaveChanged();
  const tier = bpTier();
  $('seasonBox').innerHTML = `<div class="ribbon" style="font-size:11px">SEASON ${SEASON.no}</div><div><b>${SEASON.name}</b></div><div>ティア ${tier} / ${BP_TIERS}${save.bp.premium ? '  プレミアム' : ''}</div><div class="xpbar" style="width:170px"><i style="transform:scaleX(${(save.bp.xp % BP_XP) / BP_XP})"></i></div>`;
  $('missionBox').innerHTML = '<h4>デイリーミッション</h4>' + save.missions.list.map(m => `<div class="ms${m.done ? ' done' : ''}">${esc(m.t)}<span style="float:right">${m.done ? '達成' : fmtNum(m.prog) + '/' + fmtNum(m.n)}</span><div class="mb"><i style="width:${(m.prog / m.n * 100).toFixed(0)}%"></i></div></div>`).join('');
  const md = MODES[UI.lobbyMode];
  $('modeRib').textContent = md.br ? 'BATTLE ROYALE' : md.pve ? 'RAID' : 'TEAM';
  $('modeName').textContent = md.name; $('modeDesc').textContent = md.desc;
  $('clsBar').innerHTML = CLASS_KEYS.map(k => `<div data-c="${k}" class="${save.eq.cls === k ? 'on' : ''}" style="--c:${CLASSES[k].color}" title="${CLASSES[k].name}">${classIcon(k)}</div>`).join('');
  const c = CLASSES[save.eq.cls];
  $('clsInfo').innerHTML = `<b>${c.name}</b>　${c.role}<br>スキル: ${c.skill.name} ／ ULT: ${c.ult.name}`;
  if (md.ranked) { const rk2 = rankOf(save.rp); $('modeDesc').textContent = md.desc + '（参加コスト ' + rk2.fee + ' RP）'; }
  updateLobbyChar(true);
}
function lobbyCharSpot() { const x = 6, z = 40; return { x, y: groundAt(x, z, H(x, z) + 3), z }; }
function updateLobbyChar(rebuild) {
  const cls = save.eq.cls, outfit = save.eq.outfit[cls], key = cls + outfit + save.eq.wskin;
  if (rebuild && UI.lobbyKey !== key) {
    if (UI.lobbyChar && UI.lobbyChar.model) R.scene.remove(UI.lobbyChar.model.root);
    const p = lobbyCharSpot();
    const L = { id: -1, cls, outfit, wskin: save.eq.wskin, state: 'alive', x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, yaw: Math.PI + 0.25, pitch: -0.05, onGround: true, anim: { run: 0, land: 0, recoil: 0, swap: 0, sit: 0 }, emoteT: 0, emoteId: null, crouch: false, board: false, sled: null, sliding: false, sprinting: false, reloadT: 0, useT: 0, inv: { slots: [makeWeapon(cls === 'santa' ? 'minigun' : cls === 'elf' ? 'sniper' : cls === 'medic' ? 'smg' : cls === 'mech' ? 'shotgun' : cls === 'witch' ? 'dmr' : 'ar', 4)], cur: 0, ammo: {} }, giantT: 0, frozenT: 0, popT: 0, isLocal: false, aiming: false, buffs: {} };
    buildActorModel(L);
    UI.lobbyChar = L; UI.lobbyKey = key; L.emoteId = 'em1'; L.emoteT = 1.5;
  }
}
function lobbyFrame(dt) {
  const L = UI.lobbyChar; if (!L) return;
  if (!G.running) {
    L.model.root.visible = true;
    if (L.emoteT <= 0 && Math.random() < dt * 0.15) { const ems = save.eq.emotes.filter(Boolean); L.emoteId = pick(ems.length ? ems : ['em0']); L.emoteT = 3; }
    if (L.emoteT > 0) L.emoteT -= dt;
    animateActor(L, dt, 5);
    L.model.body.position.y += Math.sin(R.clock * 2) * 0.004;
    // camera framing the character with the giant tree behind
    const cam = R.camera, p = lobbyCharSpot();
    const sw = Math.sin(R.clock * 0.25) * 0.25;
    cam.position.set(p.x - 1.0 + sw, p.y + 1.7, p.z + 5.4);
    cam.lookAt(p.x + 0.75, p.y + 1.45, p.z - 2);
    if (cam.fov !== 50) { cam.fov = 50; cam.updateProjectionMatrix(); }
    setListener(cam.position.x, cam.position.y, cam.position.z, 0);
  } else L.model.root.visible = false;
}
function startOffline() {
  click();
  if (NET.room) netLeaveRoom();
  const mk = UI.lobbyMode, md = MODES[mk];
  if (md.ranked && save.rp < 0) save.rp = 0;
  if (UI.lobbyChar) UI.lobbyChar.model.root.visible = false;
  UI.show('none');
  startMatch(mk, {});
  if (!IS_TOUCH) requestLock();
  if (!save.tutorial) { save.tutorial = true; markDirty(); setTimeout(() => { HUD.msg(IS_TOUCH ? '左で移動・右をなぞって視点。雪がないときは「雪すくい」' : 'WASD移動 / マウスで視点 / F長押しで雪をすくって弾を補充', ''); }, 4000); }
}
function openModePick() {
  click();
  const html = '<div class="modes">' + Object.keys(MODES).map(k => { const m = MODES[k]; return `<div class="modec${UI.lobbyMode === k ? ' on' : ''}" data-m="${k}"><span class="chip tag2">${m.players}人</span><h4>${m.name}</h4><p>${m.desc}</p>${m.ranked ? `<p style="margin-top:6px;color:#e8424e">現在 ${rankOf(save.rp).name} ${rankOf(save.rp).div}</p>` : ''}</div>`; }).join('') + '</div>' +
    `<h3 class="sec">ボットの強さ</h3><div class="seg" id="bdSeg">${['easy', 'normal', 'hard', 'mix'].map(d => `<button data-d="${d}" class="${save.settings.botDiff === d ? 'on' : ''}">${{ easy: 'やさしい', normal: 'ふつう', hard: 'つよい', mix: 'まぜる' }[d]}</button>`).join('')}</div><p class="note">人数が足りない分はボットが参加します。ランクマッチは自分のランクに合わせて強さが決まります。</p>`;
  UI.open('モードを選ぶ', html);
  $('mdlB').querySelector('.modes').onclick = e => { const c = e.target.closest('[data-m]'); if (!c) return; UI.lobbyMode = c.dataset.m; click(); UI.close(); renderLobby(); };
  $('bdSeg').onclick = e => { const b = e.target.closest('[data-d]'); if (!b) return; save.settings.botDiff = b.dataset.d; markDirty(); for (const x of $('bdSeg').children) x.classList.toggle('on', x === b); click(); };
}
function openClassInfo() {
  const html = '<div class="clsgrid">' + CLASS_KEYS.map(k => { const c = CLASSES[k]; return `<div class="clsc${save.eq.cls === k ? ' on' : ''}" data-c="${k}" style="--c:${c.color}"><div class="ci">${classIcon(k)}</div><h4>${c.name}</h4><div class="role">${c.en} ／ ${c.role}</div><ul><li>${c.passive}</li><li><b>スキル</b> ${c.skill.name}：${c.skill.desc}（${c.skill.cd}秒）</li><li><b>ULT</b> ${c.ult.name}：${c.ult.desc}</li></ul></div>`; }).join('') + '</div>';
  UI.open('クラス', html);
  $('mdlB').firstChild.onclick = e => { const c = e.target.closest('[data-c]'); if (!c) return; save.eq.cls = c.dataset.c; markDirty(); click(); UI.close(); renderLobby(); };
}

/* ---------------- locker ---------------- */
const LOCKER_TABS = [['outfit', '衣装'], ['wskin', '武器スキン'], ['emote', 'エモート'], ['trail', '降下エフェクト'], ['title', '称号']];
function cosPreview(kind, c) {
  if (kind === 'outfit') return `<div class="sw">${c.col.map(x => `<i style="background:${x}"></i>`).join('')}</div>`;
  if (kind === 'wskin') return c.a ? `<div class="sw"><i style="background:${c.a}"></i><i style="background:${c.b}"></i><i style="background:${c.a}"></i></div>` : iconSVG('ar', '#1b2340');
  if (kind === 'trail') return `<div class="sw"><i style="background:${c.col[0]}"></i><i style="background:${c.col[1]}"></i></div>`;
  if (kind === 'emote') return `<b style="font-size:13px">${esc(c.name)}</b>`;
  return `<b style="font-size:12px">「${esc(c.name)}」</b>`;
}
function unlockText(c) { return c.price ? `<span class="coin"></span> ${fmtNum(c.price)}` : c.bp ? 'パス ティア' + c.bp : c.rank ? RANKS[c.rank].name + 'で解放' : c.ach === 'win' ? 'ビクトリーで解放' : c.ach === 'yeti' ? 'イエティ討伐で解放' : ''; }
function openLocker(tab = 'outfit', emSlot = 0) {
  const list = tab === 'outfit' ? OUTFITS.filter(o => o.c === save.eq.cls) : COSMETIC_SETS[tab];
  const eqd = id => tab === 'outfit' ? save.eq.outfit[save.eq.cls] === id : tab === 'emote' ? save.eq.emotes.includes(id) : save.eq[tab] === id;
  let html = '<div class="tabs">' + LOCKER_TABS.map(([k, n]) => `<button class="btn${k === tab ? ' on' : ''}" data-t="${k}">${n}</button>`).join('') + '</div>';
  if (tab === 'outfit') html += `<p class="note">クラス「${CLASSES[save.eq.cls].name}」の衣装（クラスはロビーで切りかえ）</p>`;
  if (tab === 'emote') html += `<p class="note">エモートは4つまでセット（試合中は左上のエモートボタン${IS_TOUCH ? '' : 'かTキー'}）。セット先: ` + [0, 1, 2, 3].map(i => `<button class="btn sm${i === emSlot ? ' gold' : ''}" data-es="${i}">${i + 1}: ${save.eq.emotes[i] ? esc(cosById('emote', save.eq.emotes[i]).name) : 'なし'}</button>`).join(' ') + '</p>';
  html += '<div class="grid">' + list.map(c => { const own = owns(tab, c.id); return `<div class="item rar${c.r}${own ? '' : ' lock'}${eqd(c.id) ? ' eq' : ''}" data-id="${c.id}"><div class="iv">${cosPreview(tab, c)}</div><div class="in">${esc(c.name)}</div><div class="ir">${RARITY[c.r].name}</div><div class="ip">${own ? (eqd(c.id) ? 'そうび中' : '') : unlockText(c)}</div>${eqd(c.id) ? '<span class="badge">EQUIP</span>' : ''}</div>`; }).join('') + '</div>';
  UI.open('ロッカー', html, () => renderLobby(), true);
  const B = $('mdlB');
  B.onclick = async e => {
    const t = e.target.closest('[data-t]'); if (t) { click(); return openLocker(t.dataset.t); }
    const es = e.target.closest('[data-es]'); if (es) { click(); return openLocker('emote', +es.dataset.es); }
    const it = e.target.closest('[data-id]'); if (!it) return;
    const id = it.dataset.id, c = cosById(tab, id);
    if (!owns(tab, id)) {
      if (c.price) { if (save.coins < c.price) { toastMsg('コインが足りない'); sfx('empty'); return; } if (!(await ask(`「${c.name}」を買いますか？`, `${fmtNum(c.price)} コイン（いま ${fmtNum(save.coins)} コイン）`, '買う'))) return; if (save.coins < c.price || owns(tab, id)) return; save.coins -= c.price; grant(tab, id); sfx('ui_buy'); markDirty(); renderLobby(); }
      else { toastMsg(unlockText(c).replace(/<[^>]+>/g, '') || 'まだ手に入らない'); return; }
    }
    if (tab === 'outfit') save.eq.outfit[save.eq.cls] = id;
    else if (tab === 'emote') { const i = save.eq.emotes.indexOf(id); if (i >= 0 && i !== emSlot) save.eq.emotes[i] = save.eq.emotes[emSlot]; save.eq.emotes[emSlot] = id; }
    else save.eq[tab] = id;
    markDirty(); click(); openLocker(tab, emSlot); updateLobbyChar(true);
    if (tab === 'emote' && UI.lobbyChar) { UI.lobbyChar.emoteId = id; UI.lobbyChar.emoteT = 3; }
  };
}

/* ---------------- shop ---------------- */
function openShop() {
  refreshDaily();
  let html = `<div style="display:flex;gap:10px;align-items:center;margin-bottom:10px"><div class="ribbon">本日のおすすめ</div><span class="note">毎日0時に入れかわります</span></div><div class="grid">`;
  html += save.shop.items.map(s => { const c = cosById(s.kind, s.id), own = owns(s.kind, s.id); return `<div class="item rar${c.r}${own ? ' eq' : ''}" data-k="${s.kind}" data-id="${s.id}"><div class="iv">${cosPreview(s.kind, c)}</div><div class="in">${esc(c.name)}</div><div class="ir">${RARITY[c.r].name}・${{ outfit: '衣装', wskin: '武器スキン', emote: 'エモート', trail: '降下エフェクト', title: '称号' }[s.kind]}</div><div class="ip">${own ? '購入ずみ' : '<span class="coin"></span> ' + fmtNum(c.price)}</div></div>`; }).join('');
  html += `</div><h3 class="sec">シーズン ${SEASON.no}「${SEASON.name}」プレミアムパス</h3>`;
  html += save.bp.premium ? '<p class="note">プレミアムパス購入ずみ。ティアが上がるたびに豪華な報酬がもらえます。</p>' : `<p class="note">チケット ${BP_PRICE} 枚でプレミアム報酬を解放。すでに到達したティアの報酬もすぐにもらえます。</p><button class="btn gold" id="buyBP"><span class="ticket"></span> ${BP_PRICE} で購入</button>`;
  html += `<h3 class="sec">チケット交換所</h3><p class="note">コイン 1200 → チケット 100 枚</p><button class="btn" id="buyTix"><span class="coin"></span> 1,200 で交換</button>`;
  UI.open('ショップ', html, () => renderLobby(), true);
  $('mdlB').onclick = async e => {
    const it = e.target.closest('[data-id]');
    if (it) {
      const k = it.dataset.k, id = it.dataset.id, c = cosById(k, id);
      if (owns(k, id)) return;
      if (save.coins < c.price) { toastMsg('コインが足りない'); sfx('empty'); return; }
      if (!(await ask(`「${c.name}」を買いますか？`, `${fmtNum(c.price)} コイン（いま ${fmtNum(save.coins)} コイン）`, '買う'))) return;
      if (save.coins < c.price || owns(k, id)) return;
      save.coins -= c.price; grant(k, id); markDirty(); sfx('ui_buy'); toastMsg('「' + c.name + '」を手に入れた'); openShop();
    }
    if (e.target.closest('#buyBP')) {
      if (save.tickets < BP_PRICE) { toastMsg('チケットが足りない（レベルアップやパスで入手）'); sfx('empty'); return; }
      save.tickets -= BP_PRICE; save.bp.premium = true; const got = addXP(0); markDirty(); sfx('levelup'); toastMsg('プレミアムパスを解放！' + (got.length ? '  報酬 ' + got.length + '件を受け取った' : '')); openShop();
    }
    if (e.target.closest('#buyTix')) {
      if (save.coins < 1200) { toastMsg('コインが足りない'); sfx('empty'); return; }
      save.coins -= 1200; save.tickets += 100; markDirty(); sfx('ui_buy'); openShop();
    }
  };
}

/* ---------------- battle pass ---------------- */
function rewardLabel(rw) {
  if (!rw) return '<span style="opacity:.4">—</span>';
  if (rw.kind === 'coins') return `<div><span class="coin"></span><br>${rw.n}</div>`;
  if (rw.kind === 'tickets') return `<div><span class="ticket"></span><br>${rw.n}</div>`;
  const c = cosById(rw.kind, rw.id);
  return `<div style="color:${RARITY[c.r].color};-webkit-text-stroke:.3px #1b2340">${{ outfit: '衣装', wskin: '武器スキン', emote: 'エモート', trail: '降下', title: '称号' }[rw.kind]}</div><div>${esc(c.name)}</div>`;
}
function openPass() {
  const tier = bpTier();
  let html = `<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><div class="ribbon">SEASON ${SEASON.no}</div><b style="font-size:20px">${SEASON.name}</b><span class="chip">ティア ${tier} / ${BP_TIERS}</span><span class="chip">次まで ${BP_XP - save.bp.xp % BP_XP} XP</span>${save.bp.premium ? '<span class="chip" style="background:#ffe48a">プレミアム</span>' : '<button class="btn sm gold" id="toShop">プレミアムを解放</button>'}</div>
  <p class="note">上段: 無料報酬 ／ 下段: プレミアム報酬。試合でXPを集めるとティアが上がります。</p><div class="bptrack">`;
  for (let t = 1; t <= BP_TIERS; t++) {
    html += `<div class="bpt${t <= tier ? ' got' : ''}"><div class="tn">${t}</div><div class="rw${t <= save.bp.got ? ' got' : ''}">${rewardLabel(bpReward(t, false))}</div><div class="rw p${t <= save.bp.gotP ? ' got' : ''}">${rewardLabel(bpReward(t, true))}</div></div>`;
  }
  html += '</div>';
  UI.open('バトルパス', html, () => renderLobby(), true);
  const tr = $('mdlB').querySelector('.bptrack'); tr.scrollLeft = Math.max(0, (tier - 3) * 116);
  const ts = $('toShop'); if (ts) ts.onclick = () => { UI.close(); openShop(); };
}

/* ---------------- career ---------------- */
function openCareer() {
  const s = save.stats, rk = rankOf(save.rp);
  const kd = (s.kills / Math.max(1, s.deaths)).toFixed(2);
  const box = (v, l) => `<div class="st"><b>${v}</b><small>${l}</small></div>`;
  let html = `<div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap"><div style="width:84px;height:84px;border:4px solid #1b2340;border-radius:20px;background:${rk.color};display:flex;align-items:center;justify-content:center;font:900 22px var(--num);transform:rotate(-4deg);box-shadow:var(--sh2)">${rk.div || 'MAX'}</div><div><div style="font-weight:900;font-size:22px">${rk.name} ${rk.div}</div><div class="note">${save.rp} RP ${rk.next ? '／ 次のランクまで ' + (rk.next - save.rp) + ' RP' : '／ 最高ランク'}　最高 ${save.rpBest} RP</div><div class="note">ランク: ${RANKS.map(r => r.name).join(' → ')}</div></div></div>`;
  html += '<h3 class="sec">戦績</h3><div class="stats" style="grid-template-columns:repeat(4,1fr)">' + [
    [s.matches, '試合'], [s.wins, 'ビクトリー'], [s.top10, 'トップ10'], [s.kills, 'キル'], [kd, 'K/D'], [fmtNum(s.damage), '与ダメージ'], [s.heads, 'ヘッドショット'], [s.bestKills, '最多キル'],
    [s.chests, 'プレゼント開封'], [s.builds, '建築'], [s.yetiKills, 'イエティ討伐'], [s.tdmWins + s.zoneWins, 'チーム戦勝利'], [Math.round(s.playTime / 60) + '分', 'プレイ時間'], [fmtNum(s.travel / 1000) + 'km', '移動距離'], [save.lv, 'レベル'], [bpTier(), 'パス ティア'],
  ].map(([v, l]) => box(v, l)).join('') + '</div>';
  UI.open('キャリア', html);
}

/* ---------------- settings ---------------- */
function openSettings(tab = 'game') {
  const S = save.settings;
  const tabs = [['game', 'ゲーム'], ['control', '操作'], ['touch', 'タッチ'], ['gfx', '画質'], ['sound', 'サウンド'], ['save', 'セーブ']];
  let html = '<div class="tabs">' + tabs.map(([k, n]) => `<button class="btn${k === tab ? ' on' : ''}" data-t="${k}">${n}</button>`).join('') + '</div><div class="form">';
  const range = (k, lab, min, max, step, sub) => `<div>${lab}${sub ? `<small>${sub}</small>` : ''}</div><div style="display:flex;gap:10px;align-items:center"><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${S[k]}"><b id="v_${k}" style="width:3.5em;font-family:var(--num)">${S[k]}</b></div>`;
  const tog = (k, lab, sub) => `<div>${lab}${sub ? `<small>${sub}</small>` : ''}</div><div><div class="tgl${S[k] ? ' on' : ''}" data-tg="${k}"></div></div>`;
  const seg = (k, lab, opts) => `<div>${lab}</div><div class="seg" data-sg="${k}">${opts.map(([v, n]) => `<button data-v="${v}" class="${S[k] === v ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  if (tab === 'game') {
    html += `<div>プレイヤー名</div><div><input class="namein" id="nmIn" maxlength="12" value="${esc(save.name)}"> <button class="btn sm" id="nmOk">変更</button></div>`;
    html += seg('view', '視点', [['tps', '三人称'], ['fps', '一人称']]);
    html += range('fov', '視野角（FOV）', 60, 100, 1);
    html += tog('autoSprint', '自動ダッシュ', '前進するとき常に走る');
    html += tog('dmgNums', 'ダメージ表示');
    html += range('shake', '画面のゆれ', 0, 1.5, 0.1);
    html += seg('botDiff', 'ボットの強さ', [['easy', 'やさしい'], ['normal', 'ふつう'], ['hard', 'つよい'], ['mix', 'まぜる']]);
  } else if (tab === 'control') {
    html += range('sens', 'マウス感度', 0.2, 3, 0.05);
    html += tog('invertY', '上下反転');
    html += tog('toggleAim', 'エイムを切りかえ式にする', '右クリックで押しっぱなし ↔ 切りかえ');
    html += tog('aimAssist', 'エイムアシスト', '照準の近くの敵へ少しだけ吸いつく');
    html += `<div>キー配置</div><div class="note">WASD 移動 / Space ジャンプ / Shift ダッシュ / C しゃがみ・スライディング<br>左クリック 投げる / 右クリック エイム / R リロード / E 拾う・長押しで開ける・蘇生<br>F 長押し 雪すくい / G 長押し 巨大雪玉 / Q スキル / Z アルティメット<br>V 雪の壁 / B かまくら / N 氷のジャンプ台 / H 回復 / X スノーボード<br>1-6 スロット / T エモート / M マップ / Y 視点切替 / Esc ポーズ</div>`;
  } else if (tab === 'touch') {
    html += range('touchSens', 'スワイプ感度', 0.2, 3, 0.05);
    html += tog('autoFire', 'オートファイア', '照準が敵に重なると自動で投げる');
    html += tog('aimAssist', 'エイムアシスト');
    html += tog('gyro', 'ジャイロ照準', 'iPadを傾けて狙う（許可が必要）');
    html += range('gyroSens', 'ジャイロ感度', 0.2, 3, 0.05);
    html += range('btnScale', 'ボタンの大きさ', 0.7, 1.4, 0.05);
    html += tog('fireL', '左手の発射ボタン', '左側にも発射ボタンを出す（右手で視点を動かしながら投げたい人向け）');
    html += `<div>ボタン配置</div><div><button class="btn" id="editLayout">配置を編集する</button> <button class="btn sm" id="resetLayout">初期配置に戻す</button></div>`;
  } else if (tab === 'gfx') {
    html += seg('quality', '画質', [['low', '軽い'], ['mid', 'ふつう'], ['high', 'きれい']]);
    html += `<div></div><div class="note">動きが重いときは「軽い」に。解像度は60fpsを保つように自動で調整されます。</div>`;
    html += tog('showFps', 'FPSを表示');
  } else if (tab === 'sound') {
    html += range('vol', '全体の音量', 0, 1, 0.05);
    html += range('sfx', '効果音', 0, 1, 0.05);
    html += range('music', 'BGM', 0, 1, 0.05);
  } else if (tab === 'save') {
    html += '</div>' + savePanelHTML() + '<div>';
  }
  html += '</div>';
  UI.open('設定', html, () => { markDirty(); if (UI.scr === 'scrLobby') renderLobby(); });
  const B = $('mdlB');
  B.onclick = async e => {
    const t = e.target.closest('[data-t]'); if (t) { click(); return openSettings(t.dataset.t); }
    const tg = e.target.closest('[data-tg]');
    if (tg) {
      const k = tg.dataset.tg; let v = !S[k];
      if (k === 'gyro' && v) { const ok = await enableGyro(true); if (!ok) { toastMsg('ジャイロを使う許可がありません'); v = false; } }
      if (k === 'gyro' && !v) enableGyro(false);
      S[k] = v; tg.classList.toggle('on', v); click(); markDirty();
    }
    const sg = e.target.closest('[data-sg] [data-v]');
    if (sg) {
      const k = sg.parentNode.dataset.sg; S[k] = sg.dataset.v; for (const b of sg.parentNode.children) b.classList.toggle('on', b === sg); click(); markDirty();
      if (k === 'quality') { applyQuality(); buildSnowfall(); }
      if (k === 'view') G.view = S.view;
    }
    if (e.target.id === 'nmOk') { const v = $('nmIn').value.trim().slice(0, 12); if (v) { save.name = v; markDirty(); toastMsg('名前を変更しました'); } }
    if (e.target.id === 'editLayout') { UI.close(); TOUCH.backup = save.settings.layout ? JSON.parse(JSON.stringify(save.settings.layout)) : null; openTouchEditor(); }
    if (e.target.id === 'resetLayout') { save.settings.layout = null; if (TOUCH.built) placeTouchButtons(); toastMsg('初期配置に戻しました'); markDirty(); }
    handleSaveClicks(e);
  };
  B.oninput = e => {
    const k = e.target.dataset && e.target.dataset.k; if (!k) return;
    S[k] = +e.target.value; const v = $('v_' + k); if (v) v.textContent = S[k];
    if (k === 'vol' || k === 'sfx' || k === 'music') applyVolumes();
    if (k === 'btnScale' && TOUCH.built) placeTouchButtons();
    if (k === 'fov' && !G.running) { }
  };
}
/* ---------------- save code panel ---------------- */
function savePanelHTML() {
  if (!GAS) return `<p class="note">この版はブラウザ（この端末）に自動で保存されます。5けたのセーブコードは Google Apps Script 版で発行されます。</p>`;
  const code = save.code;
  return `<div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap"><div><div class="note">あなたのセーブコード</div><div class="codebig" id="codeBig">${code || '-----'}</div></div>
    <div class="note" style="max-width:420px">このコードは<b>一度だけ発行され、ずっと同じ</b>です。5分ごとに自動で保存されます（今すぐ保存も可能）。<br>別の端末では、このコードを入力すると続きから遊べます。<br><span id="saveSt">${esc(cloudMsg)}</span></div></div>
    <p><button class="btn red" id="saveNow">今すぐ保存</button> <button class="btn" id="copyCode">コードをコピー</button></p>
    <h3 class="sec">別のセーブを読み込む</h3><p class="note">今の端末のデータは、読み込んだセーブで上書きされます。</p>
    <p><input class="txtin" id="ldIn" maxlength="5" inputmode="numeric" placeholder="00000"> <button class="btn" id="ldOk">読み込む</button></p>`;
}
async function handleSaveClicks(e) {
  const id = e.target.id;
  if (id === 'saveNow') {
    const b = e.target; if (b.disabled) return; b.disabled = true;
    const ok = await cloudSave(true); b.disabled = false;
    toastMsg(ok ? 'セーブしました' : 'セーブできませんでした：' + cloudMsg);
    if ($('codeBig')) $('codeBig').textContent = save.code || '-----'; if ($('saveSt')) $('saveSt').textContent = cloudMsg;
  }
  if (id === 'copyCode' && save.code) { try { await navigator.clipboard.writeText(save.code); toastMsg('コピーしました'); } catch (er) { toastMsg('コード: ' + save.code); } }
  if (id === 'ldOk') doLoadCode($('ldIn').value, () => { UI.close(); renderLobby(); });
}
async function doLoadCode(v, done) {
  if (!GAS) { toastMsg('セーブコードはGAS版で使えます'); return; }
  const btn = $('ldOk'); if (btn) { if (btn.disabled) return; btn.disabled = true; }
  try {
    if (save.code && save.code !== String(v).trim() && !(await ask('セーブを読み込みますか？', 'この端末のデータを、コード ' + String(v).trim() + ' のセーブで上書きします。', '上書きして読み込む'))) { if (btn) btn.disabled = false; return; }
    await cloudLoad(v); toastMsg('セーブを読み込みました。おかえりなさい ' + (save.name || '')); sfx('reward');
    updateLobbyChar(true); done && done();
  } catch (er) { toastMsg(er.message || '読み込めませんでした'); }
  if (btn) btn.disabled = false;
}
function openSaveModal() { click(); UI.open('セーブ', savePanelHTML(), null); $('mdlB').onclick = handleSaveClicks; }

/* ---------------- how to play ---------------- */
function openHowto() {
  const pc = `<b>PC</b>：WASD 移動 ／ マウス 視点 ／ 左クリック 投げる ／ 右クリック エイム ／ Space ジャンプ ／ Shift ダッシュ ／ C しゃがみ（走りながらでスライディング）<br>R リロード ／ E 拾う（長押しで開ける・蘇生）／ F長押し 雪すくい ／ G長押し 巨大雪玉 ／ Q スキル ／ Z アルティメット ／ V 壁 ／ B かまくら ／ N ジャンプ台 ／ H 回復 ／ X ボード ／ T エモート ／ M マップ`;
  const tc = `<b>iPad</b>：左側をさわって移動（いっぱいに倒すとダッシュ）／ 右側をなぞって視点 ／ 赤いボタンで投げる（押したまま視点も動かせる）／ 画面を2回タップでエイム切りかえ<br>オートファイア・エイムアシスト・ジャイロ照準は設定の「タッチ」で切りかえ。ボタンの位置と大きさも自由に変えられます。`;
  UI.open('あそびかた', `
    <h3 class="sec">そうさ</h3><p class="note" style="font-size:13px">${IS_TOUCH ? tc + '<br><br>' + pc : pc + '<br><br>' + tc}</p>
    <h3 class="sec">雪合戦バトルロイヤルのルール</h3>
    <p class="note" style="font-size:13px">
    <b>降下</b>：サンタのそりから好きな場所へ飛び降りる。キャンディ傘で滑空して着地。<br>
    <b>雪すくい</b>：弾は地面の雪からいつでも補充できる。<b>氷の上</b>ですくうと「氷弾」（ダメージ＋凍結アップ）、<b>高い山の粉雪</b>だと「雪煙弾」（当たった所に目くらましの雪煙）になる。<br>
    <b>巨大雪玉</b>：長押しで雪玉をどんどん大きくして投げる。坂では転がって加速し、敵をふっとばして雪山を残す。<br>
    <b>凍結ゲージ</b>：HPとは別のゲージ。雪玉を受けるとたまり、MAXになると数秒間<b>雪だるまに閉じこめられる</b>（ジャンプ連打で早く脱出）。その間は大ダメージを受ける。<br>
    <b>体温とブリザード</b>：安全地帯の外は猛吹雪。体温がどんどん下がり、0になるとHPが減る。<b>焚き火</b>や<b>暖炉のあるコテージ</b>で体温と凍結を回復できる。ホットココアやカイロも有効。<br>
    <b>建築</b>：雪ブロックで雪の壁・かまくら・氷のジャンプ台を即席で建てられる。仲間の雪玉が当たると補強され、<b>花火ボムやココアトーチの炎</b>で溶ける。<br>
    <b>サンタの補給ソリ</b>：試合中に空飛ぶソリが超レア物資を投下する。マップの金色マークを目指せ。<br>
    <b>悪い子 指名手配</b>：3連続キルしたプレイヤーは「悪い子」としてマップに表示され、倒すと賞金（レジェンダリー装備）がもらえる。<br>
    <b>ちび雪だるま</b>：やられてもバトルロイヤルなら小さな雪だるまとして戦場に残れる。敵の顔に雪玉を当てて視界をふさいだり、倒れた仲間の蘇生を手伝える。
    </p>
    <h3 class="sec">クレジット</h3><p class="note" style="font-size:13px">${GAME_TITLE}（${GAME_SUB}）<br>制作：<b>${STUDIO}</b>　ゲームデザイン・プログラム：<b>${AUTHOR}</b><br>3D描画：three.js（MIT License）</p>`);
}

/* ---------------- pause ---------------- */
function togglePause(force) {
  if (!G.running) return;
  const open = force != null ? force : UI.modal !== 'ポーズ';
  if (!open) { UI.close(); return; }
  if (INPUT.locked) document.exitPointerLock();
  G.paused = !NET.role; // online matches keep running
  UI.open('ポーズ', `<div style="display:flex;flex-direction:column;gap:10px;align-items:stretch;max-width:420px;margin:0 auto">
    <button class="btn red" id="pzResume" style="font-size:18px">試合に戻る</button>
    <button class="btn" id="pzView">視点を切りかえ（いま: ${G.view === 'fps' ? '一人称' : '三人称'}）</button>
    <button class="btn" id="pzSet">設定</button>
    <button class="btn" id="pzHow">あそびかた</button>
    <button class="btn dark" id="pzLeave">試合をぬける</button>
    <p class="note" style="text-align:center">${NET.role ? 'オンライン対戦中は試合が止まりません' : ''}</p></div>`, () => { G.paused = false; if (!IS_TOUCH && G.running && !G.over) setTimeout(requestLock, 30); });
  $('pzResume').onclick = () => UI.close();
  $('pzView').onclick = () => { G.view = G.view === 'fps' ? 'tps' : 'fps'; save.settings.view = G.view; markDirty(); UI.close(); };
  $('pzSet').onclick = () => { UI.onClose = null; openSettings('control'); UI.onClose = () => { G.paused = false; markDirty(); }; };
  $('pzHow').onclick = () => { UI.onClose = null; openHowto(); UI.onClose = () => { G.paused = false; }; };
  $('pzLeave').onclick = async () => {
    if (!(await ask('試合をぬけますか？', 'ここまでの成績で結果画面に進みます。', 'ぬける'))) return;
    if (!G.running) return;
    UI.onClose = null; UI.close(); G.paused = false; leaveMatchEarly();
  };
}

/* ---------------- results ---------------- */
function showResults(res) {
  if (UI.scr === 'scrResult') return;
  if (INPUT.locked) document.exitPointerLock();
  if (UI.modal) { UI.onClose = null; UI.close(); }
  if (!res) { closeMatch(); showLobby(); return; }
  const lv0 = save.lv, rk0 = rankOf(save.rp);
  applyResult(res);
  UI.show('scrResult');
  const md = MODES[res.mode];
  let head;
  if (md.br) head = `<div class="pl">#${res.place}<small> / ${res.of}</small></div><div><div class="rt">${res.place === 1 ? 'スノーチャンピオン！' : res.place <= 3 ? 'あと少し！' : res.place <= 10 ? 'トップ10入り' : 'ナイスファイト'}</div><div class="rs">${md.name}</div></div>`;
  else if (md.pve) head = `<div class="pl" style="font-size:48px">${res.win ? 'CLEAR' : 'FAILED'}</div><div><div class="rt">${res.win ? 'イエティ討伐成功' : 'イエティに敗れた'}</div><div class="rs">${md.name}　与ダメージ ${fmtNum(res.yetiDmg)}</div></div>`;
  else head = `<div class="pl" style="font-size:48px">${res.win ? 'WIN' : G.winTeam === 0 ? 'DRAW' : 'LOSE'}</div><div><div class="rt">${res.score[0]} - ${res.score[1]}</div><div class="rs">${md.name}</div></div>`;
  const st = (v, l) => `<div class="st"><b>${v}</b><small>${l}</small></div>`;
  let html = `<div class="reshead">${head}<div style="margin-left:auto;text-align:right;font-size:12px;opacity:.8">${STUDIO}<br>${GAME_TITLE}</div></div><div class="resbody"><div>
    <div class="stats">${st(res.kills, 'キル')}${st(fmtNum(res.dmg), 'ダメージ')}${st(res.heads, 'ヘッドショット')}${st(res.chests, 'プレゼント')}${st(res.revives, '蘇生')}${st(fmtTime(res.time), '試合時間')}</div>`;
  if (res.rp) html += `<div class="rpbox">ランクポイント　順位 +${res.rp.place} ／ キル +${res.rp.kill} ／ 参加 -${res.rp.fee}　<b style="font-size:17px;color:${res.rp.delta >= 0 ? '#2f9e5a' : '#e8424e'}">${res.rp.delta >= 0 ? '+' : ''}${res.rp.delta} RP</b><br>${rk0.name} ${rk0.div} → <b>${rankOf(save.rp).name} ${rankOf(save.rp).div}</b>（${save.rp} RP）</div>`;
  html += `<div class="ups" id="upsBox"></div></div><div><div class="xpl" id="xpl">` + res.lines.map(([t, v]) => `<div><span>${esc(t)}</span><b>${v >= 0 ? '+' : ''}${fmtNum(v)}</b></div>`).join('') + `<div class="tot"><span>合計 XP</span><b>+${fmtNum(res.xp)}</b></div><div class="tot"><span><span class="coin"></span> コイン</span><b>+${fmtNum(res.coins)}</b></div></div></div></div>
    <div class="resbtns"><button class="btn" id="resAgain">もう一度</button><button class="btn red" id="resLobby">ロビーへ</button></div>`;
  $('resBox').innerHTML = html;
  // reveal lines one by one
  const rows = [...$('xpl').children];
  rows.forEach((r, i) => setTimeout(() => { r.classList.add('in'); sfx('count', null, 0.25, 1 + i * 0.04); }, 250 + i * 140));
  const ups = [];
  if (save.lv > lv0) ups.push(`レベルアップ！ Lv ${lv0} → ${save.lv}（コイン・チケット獲得）`);
  for (const u of res.ups) if (u.t !== 'lv') ups.push((u.t === 'bpp' ? 'プレミアム ' : 'パス ') + 'ティア ' + u.v + '：' + u.s);
  for (const m of res.missions) ups.push('ミッション達成：' + m);
  setTimeout(() => { $('upsBox').innerHTML = ups.map(u => `<div>${esc(u)}</div>`).join(''); if (ups.length) sfx(save.lv > lv0 ? 'levelup' : 'reward', null, 0.8); }, 300 + rows.length * 140);
  let busy = false;
  $('resLobby').onclick = () => { if (busy) return; busy = true; click(); closeMatch(); if (NET.room) netLeaveRoom(); showLobby(); };
  $('resAgain').onclick = () => {
    if (busy) return; busy = true; click(); const mk = res.mode; closeMatch();
    if (NET.room) { showLobby(); openOnline(); return; }
    UI.lobbyMode = mk; renderLobby(); startOffline();
  };
}

/* ---------------- wiring ---------------- */
function initMenus() {
  $('mdlX').onclick = () => UI.close();
  $('mdl').addEventListener('pointerdown', e => { if (e.target.id === 'mdl') UI.close(); });
  for (const b of document.querySelectorAll('[data-open]')) b.addEventListener('click', () => {
    click(); const k = b.dataset.open;
    ({ locker: () => openLocker(), shop: openShop, pass: openPass, career: openCareer, howto: openHowto, settings: () => openSettings() })[k]();
  });
  $('modePick').onclick = openModePick;
  $('clsBar').onclick = e => { const c = e.target.closest('[data-c]'); if (!c) return; if (save.eq.cls === c.dataset.c) { openClassInfo(); return; } save.eq.cls = c.dataset.c; markDirty(); click(); renderLobby(); };
  let goLock = false;
  $('btnGo').onclick = () => { if (goLock) return; goLock = true; setTimeout(() => goLock = false, 1500); startOffline(); };
  $('btnOnline').onclick = () => { click(); openOnline(); };
  $('saveChip').onclick = openSaveModal;
  $('rankChip').onclick = () => { click(); openCareer(); };
  $('pcard').onclick = () => { click(); openSettings('game'); };
  $('teSave').onclick = () => { closeTouchEditor(true); toastMsg('ボタン配置を保存しました'); };
  $('teCancel').onclick = () => closeTouchEditor(false);
  $('teReset').onclick = () => { save.settings.layout = null; placeTouchButtons(); updateEditPanel(); };
  $('teSize').oninput = e => { if (TOUCH.sel) setLayout(TOUCH.sel, { s: +e.target.value }); };
  setInterval(updateSaveLabel, 1000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { writeLocal(); if (GAS && saveDirty) cloudSave(false); } });
}
