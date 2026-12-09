/* ===================================================================
   HUD
   =================================================================== */
const HUD = {
  feedDirty: true, combo: 0, comboT: 0, mapOpen: false, mapHold: false, bigQ: [], bigT: 0, el: {}, last: {}, miniT: 0, tags: [], hurtArcs: [], blindT: 0, xhairKick: 0,
  init() {
    const ids = ['hud', 'mini', 'compass', 'aliveN', 'killN', 'stormBox', 'stormT', 'stormL', 'score', 'feed', 'xhair', 'hitm', 'dmgDir', 'prompt', 'prog', 'progL', 'big', 'bigT', 'bigS', 'msgs', 'xpf', 'picks', 'count', 'vitals', 'hpBar', 'hpN', 'shBar', 'shN', 'tpBar', 'tpN', 'fzBar', 'fzN', 'fzBox', 'slots', 'ammo', 'ammoMag', 'ammoRes', 'ammoName', 'heat', 'heatBar', 'modBadge', 'abil', 'team', 'whiteout', 'frost', 'blindFx', 'hurtV', 'scope', 'deathPanel', 'bigmap', 'bigmapC', 'emwheel', 'tags', 'killBan', 'bossBar', 'bossHp', 'bossName', 'skyInfo', 'fpsN', 'specL', 'mats'];
    for (const id of ids) this.el[id] = $(id);
    this.miniCtx = this.el.mini.getContext('2d');
    this.mapCtx = this.el.bigmapC.getContext('2d');
    // slots
    let h = '';
    for (let i = 0; i < 6; i++) h += `<div class="slot" data-i="${i}"><i class="sk">${i + 1}</i><div class="si"></div><b class="sn"></b></div>`;
    this.el.slots.innerHTML = h;
    this.slotEls = [...this.el.slots.children];
    for (const s of this.slotEls) {
      const sel = e => { e.preventDefault(); e.stopPropagation(); if (G.me && G.running) G.me.in.slot = +s.dataset.i; };
      s.addEventListener('touchstart', sel, { passive: false }); s.addEventListener('mousedown', e => { if (!INPUT.locked) sel(e); });
    }
    // emote wheel
    this.el.emwheel.addEventListener('click', e => { const d = e.target.closest('[data-e]'); if (d && G.me) { G.me.in.emote = +d.dataset.e; this.emoteWheel(false); } });
    this.el.emwheel.addEventListener('touchstart', e => { const d = e.target.closest('[data-e]'); if (d && G.me) { e.preventDefault(); G.me.in.emote = +d.dataset.e; this.emoteWheel(false); } }, { passive: false });
    $('btnMap').addEventListener('click', () => this.toggleMap());
    $('btnPause').addEventListener('click', () => togglePause());
    $('btnEmote').addEventListener('click', () => { if (G.me && G.me.state === 'alive') this.emoteWheel(!INPUT.emoteOpen); });
    this.el.bigmap.addEventListener('click', () => this.toggleMap(false));
    // death panel buttons
    $('dpCont').addEventListener('click', () => { this.el.deathPanel.classList.remove('on'); });
    $('dpLeave').addEventListener('click', () => { this.el.deathPanel.classList.remove('on'); leaveMatchEarly(); });
    // tag pool
    for (let i = 0; i < 16; i++) { const d = document.createElement('div'); d.className = 'tag'; d.innerHTML = '<b></b><i></i>'; this.el.tags.appendChild(d); this.tags.push({ el: d, b: d.firstChild, i: d.lastChild, on: false, txt: '', cls: '' }); }
  },
  set(id, v) { if (this.last[id] !== v) { this.last[id] = v; this.el[id].textContent = v; } },
  onMatchStart() {
    this.el.hud.classList.add('on'); document.body.classList.add('inmatch');
    this.bigQ = []; this.bigT = 0; this.el.big.classList.remove('on'); this.el.msgs.innerHTML = ''; this.el.xpf.innerHTML = ''; this.el.picks.innerHTML = '';
    this.feedDirty = true; this.last = {}; this.combo = 0; this.el.deathPanel.classList.remove('on'); this.el.bigmap.classList.remove('on'); this.mapOpen = false;
    this.el.score.className = 'score m-' + G.mode.key + (G.mode.br ? ' br' : '');
    this.el.team.innerHTML = '';
    this.el.bossBar.classList.toggle('on', !!G.mode.pve);
    this.el.killBan.classList.remove('on');
    this.emoteWheel(false);
    // emote wheel labels
    this.el.emwheel.innerHTML = save.eq.emotes.map((id, i) => `<div data-e="${i}" class="${id ? '' : 'empty'}"><i>${i + 1}</i>${id ? esc(cosById('emote', id).name) : '—'}</div>`).join('');
    this.renderAbil();
  },
  onMatchEnd() { this.el.hud.classList.remove('on'); document.body.classList.remove('inmatch'); this.el.deathPanel.classList.remove('on'); this.el.bigmap.classList.remove('on'); for (const t of this.tags) { t.el.style.display = 'none'; t.on = false; } },
  renderAbil() {
    const me = G.me; if (!me) return;
    const c = CLASSES[me.cls], pc = !IS_TOUCH;
    this.el.abil.innerHTML = `<div class="ab sk"><div class="ai">${classIcon(me.cls, '#1b2340')}</div><i class="cdm"></i>${pc ? '<kbd>Q</kbd>' : ''}<span>${esc(c.skill.name)}</span></div>
      <div class="ab ul"><div class="ai">${classIcon(me.cls, '#fff')}</div><i class="cdm"></i>${pc ? '<kbd>Z</kbd>' : ''}<span>${esc(c.ult.name)}</span><em></em></div>`;
    this.abSk = this.el.abil.querySelector('.sk'); this.abUl = this.el.abil.querySelector('.ul');
  },
  /* ------------- feedback ------------- */
  hit(kind) {
    const e = this.el.hitm; e.className = 'hitm ' + kind; void e.offsetWidth; e.classList.add('on');
    if (kind !== 'build') { this.combo++; this.comboT = 1.2; }
  },
  crossKick() { this.xhairKick = Math.min(1, this.xhairKick + 0.35); },
  hurt(src, dmg) {
    const e = this.el.hurtV; e.style.opacity = clamp(0.35 + dmg / 60, 0.35, 0.9); this.hurtFlash = 0.5;
    if (src && src.x != null && G.me) {
      const arc = document.createElement('div'); arc.className = 'harc'; this.el.dmgDir.appendChild(arc);
      this.hurtArcs.push({ el: arc, x: src.x, z: src.z, t: 1.4 });
      if (this.hurtArcs.length > 6) { const o = this.hurtArcs.shift(); o.el.remove(); }
    }
  },
  blind() { this.blindT = 2.4; this.el.blindFx.innerHTML = Array.from({ length: 6 }, () => `<i style="left:${rand(10, 80)}%;top:${rand(10, 75)}%;width:${rand(160, 320)}px;height:${rand(140, 280)}px;transform:rotate(${rand(0, 360)}deg)"></i>`).join(''); this.el.blindFx.classList.add('on'); sfx('impact', null, 0.9, 0.7); },
  msg(text, cls) {
    const d = document.createElement('div'); d.className = 'm ' + (cls || ''); d.textContent = text;
    const box = this.el.msgs; if (box.firstChild && box.firstChild.textContent === text) { box.firstChild.remove(); }
    box.prepend(d); while (box.children.length > 3) box.lastChild.remove();
    setTimeout(() => d.classList.add('out'), 2800); setTimeout(() => d.remove(), 3300);
  },
  big(title, sub, cls) {
    if (this.bigQ.length && this.bigQ[this.bigQ.length - 1].title === title) return;
    this.bigQ.push({ title, sub: sub || '', cls: cls || '' });
    if (this.bigQ.length > 3) this.bigQ.splice(1, 1);
  },
  pickup(label, col) {
    const d = document.createElement('div'); d.className = 'pk'; d.innerHTML = `<i style="background:${col || '#fff'}"></i>${esc(label)}`;
    this.el.picks.prepend(d); while (this.el.picks.children.length > 4) this.el.picks.lastChild.remove();
    setTimeout(() => d.classList.add('out'), 2200); setTimeout(() => d.remove(), 2700);
  },
  xp(n, label) {
    const d = document.createElement('div'); d.className = 'xp'; d.innerHTML = `<b>+${n}</b> ${esc(label)}`;
    this.el.xpf.prepend(d); while (this.el.xpf.children.length > 5) this.el.xpf.lastChild.remove();
    setTimeout(() => d.classList.add('out'), 1800); setTimeout(() => d.remove(), 2300);
  },
  count(v) { const e = this.el.count; e.textContent = v; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); },
  killBanner(name, head, multi, streak) {
    const e = this.el.killBan;
    const multiT = ['', '', 'ダブルキル', 'トリプルキル', 'クアドラキル', 'ブリザードキル'][Math.min(5, multi)] || '';
    e.innerHTML = `<div class="kb1">${multiT ? `<em>${multiT}</em>` : ''}<span>${head ? 'ヘッドショット' : 'ノックアウト'}</span></div><div class="kb2">${esc(name)}</div>${streak >= 2 ? `<div class="kb3">${streak} 連続キル</div>` : ''}`;
    e.classList.remove('on'); void e.offsetWidth; e.classList.add('on');
    clearTimeout(this._kbT); this._kbT = setTimeout(() => e.classList.remove('on'), 2300);
  },
  onDeath(killer, me) {
    const p = this.el.deathPanel;
    const by = killer ? `<b>${esc(killer.name)}</b> にやられた` : 'ブリザードに飲まれた';
    if (G.mode.br) {
      const place = me.place || G.alive + 1;
      p.querySelector('.dpT').innerHTML = `<small>敗退</small>#${place}<small> / ${G.actors.length}</small>`;
      p.querySelector('.dpS').innerHTML = by + '<br>ちび雪だるまになって、まだ戦場に残れる。<br>敵に雪玉を当てて視界をふさいだり、倒れた仲間の蘇生を手伝おう。';
      p.classList.add('on'); p.classList.remove('resp');
      sfx('lose', null, 0.6);
    } else {
      p.querySelector('.dpT').innerHTML = 'やられた';
      p.querySelector('.dpS').innerHTML = by;
      p.classList.add('on', 'resp');
      CAM.spec = killer; CAM.specT = 3;
    }
  },
  onRespawn() { this.el.deathPanel.classList.remove('on'); },
  emoteWheel(on) { INPUT.emoteOpen = !!on; this.el.emwheel.classList.toggle('on', !!on); },
  toggleMap(force) {
    this.mapOpen = force != null ? force : !this.mapOpen;
    this.el.bigmap.classList.toggle('on', this.mapOpen);
    if (this.mapOpen) this.drawBigMap();
  },

  /* ------------- per frame ------------- */
  update(dt) {
    const me = G.me; if (!me || !G.running) return;
    const st = me.state, mode = G.mode;
    // announcements queue
    if (this.bigT > 0) { this.bigT -= dt; if (this.bigT <= 0) this.el.big.classList.remove('on'); }
    if (this.bigT <= -0.15 || (this.bigT <= 0 && !this.el.big.classList.contains('on'))) {
      const b = this.bigQ.shift();
      if (b) { this.el.bigT.textContent = b.title; this.el.bigS.textContent = b.sub; this.el.big.className = 'big ' + b.cls; void this.el.big.offsetWidth; this.el.big.classList.add('on'); this.bigT = b.cls === 'victory' ? 4.5 : 2.3; }
      else this.bigT = Math.max(this.bigT, -1);
    }
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }
    // top-right status
    if (mode.br) { this.set('aliveN', String(G.alive)); }
    this.set('killN', String(me.kills));
    const S = G.storm;
    if (mode.br && S) {
      const lab = S.r <= 0 ? '最終局面' : S.shrinking ? '収縮中' : '収縮まで';
      this.set('stormL', lab); this.set('stormT', S.r <= 0 ? '' : fmtTime(S.phaseT));
      this.el.stormBox.classList.toggle('warn', S.shrinking);
    } else if (G.timeLimit) { this.set('stormL', G.countdown > 0 ? '開始まで' : '残り時間'); this.set('stormT', fmtTime(G.countdown > 0 ? G.countdown : G.timeLimit - Math.max(0, G.t - 3.5))); }
    this.updateScore();
    // vitals
    const hpK = clamp(me.hp / me.maxHp, 0, 1), shK = clamp(me.sh / 100, 0, 1), tpK = clamp(me.temp / 100, 0, 1), fzK = clamp(me.freeze / 100, 0, 1);
    this.el.hpBar.style.transform = `scaleX(${hpK})`; this.set('hpN', String(Math.ceil(Math.max(0, st === 'down' ? me.downT : me.hp))));
    this.el.shBar.style.transform = `scaleX(${shK})`; this.set('shN', String(Math.ceil(me.sh)));
    this.el.tpBar.style.transform = `scaleX(${tpK})`; this.set('tpN', Math.round(me.temp) + '°');
    this.el.fzBar.style.transform = `scaleX(${me.frozenT > 0 ? 1 : fzK})`; this.set('fzN', me.frozenT > 0 ? me.frozenT.toFixed(1) + 's' : Math.round(me.freeze) + '%');
    this.el.vitals.classList.toggle('cold', me.temp < 30); this.el.vitals.classList.toggle('frozen', me.frozenT > 0); this.el.vitals.classList.toggle('warm', !!me.warmNow); this.el.vitals.classList.toggle('down', st === 'down');
    this.el.vitals.classList.toggle('hide', st === 'chibi' || st === 'out' || st === 'sky');
    // slots / ammo
    this.updateSlots(me);
    // abilities
    if (this.abSk) {
      const c = CLASSES[me.cls];
      const sk = me.skillCd > 0 ? me.skillCd / c.skill.cd : 0; this.abSk.style.setProperty('--p', sk); this.abSk.classList.toggle('ready', sk <= 0);
      const ul = me.ult / c.ult.charge; this.abUl.style.setProperty('--p', 1 - ul); this.abUl.classList.toggle('ready', ul >= 1); this.abUl.lastChild.textContent = ul >= 1 ? 'READY' : Math.floor(ul * 100) + '%';
      this.el.abil.classList.toggle('hide', st !== 'alive');
    }
    this.set('mats', String(me.inv.ammo.mat));
    // crosshair
    this.updateCrosshair(dt, me);
    // interact prompt & progress
    this.updatePrompt(me);
    // overlays
    const outK = me.inStorm ? 1 : 0;
    this.whiteK = damp(this.whiteK || 0, outK * (0.5 + (1 - tpK) * 0.4) + (S && S.shrinking && !S.fixed ? 0.03 : 0), 2.5, dt);
    this.el.whiteout.style.opacity = this.whiteK.toFixed(3);
    const frostK = clamp((1 - tpK) * 0.8 + fzK * 0.6 + (me.frozenT > 0 ? 0.6 : 0), 0, 1);
    this.el.frost.style.opacity = (st === 'alive' || st === 'down' ? frostK : 0).toFixed(3);
    if (this.hurtFlash > 0) { this.hurtFlash -= dt; if (this.hurtFlash <= 0) this.el.hurtV.style.opacity = hpK < 0.3 && st === 'alive' ? 0.35 + Math.sin(G.t * 6) * 0.1 : 0; }
    else this.el.hurtV.style.opacity = hpK < 0.3 && st === 'alive' ? (0.3 + Math.sin(G.t * 6) * 0.1).toFixed(2) : 0;
    if (this.blindT > 0) { this.blindT -= dt; this.el.blindFx.style.opacity = clamp(this.blindT / 1.2, 0, 1).toFixed(2); if (this.blindT <= 0) this.el.blindFx.classList.remove('on'); }
    const wd = curWeaponDef(me);
    this.el.scope.classList.toggle('on', !!(G.scoped && wd && wd.scope && st === 'alive'));
    // damage direction arcs
    this.hurtArcs = this.hurtArcs.filter(a => { a.t -= dt; if (a.t <= 0) { a.el.remove(); return false; } const ang = Math.atan2(a.x - me.x, a.z - me.z) - Math.atan2(-Math.sin(CAM.yaw), -Math.cos(CAM.yaw)); a.el.style.transform = `rotate(${(-ang * 180 / Math.PI + 180).toFixed(1)}deg)`; a.el.style.opacity = Math.min(1, a.t).toFixed(2); return true; });
    // sky info
    if (st === 'sky' || st === 'fall' || st === 'glide') { this.el.skyInfo.classList.add('on'); this.set('skyInfo', st === 'sky' ? (IS_TOUCH ? '「降下」で飛び降りる' : 'スペースで飛び降りる') : '高度 ' + Math.max(0, Math.round(me.y - H(me.x, me.z))) + 'm' + (st === 'fall' ? (IS_TOUCH ? '  パラソルで減速' : '  スペースでパラソル') : '')); }
    else this.el.skyInfo.classList.remove('on');
    this.el.specL.classList.toggle('on', st === 'chibi');
    if (st === 'chibi') this.set('specL', me.popT > 0 ? '追い払われた… ' + me.popT.toFixed(1) + '秒' : 'ちび雪だるま  ' + (me.chibiCd > 0 ? '雪玉 ' + me.chibiCd.toFixed(1) + 's' : (IS_TOUCH ? '発射で雪玉' : 'クリックで雪玉')) + ' / ' + (IS_TOUCH ? '仲間の近くで蘇生支援' : 'E長押しで蘇生支援'));
    if (st === 'out' && !mode.br) { const p = this.el.deathPanel; if (p.classList.contains('on')) p.querySelector('.dpR').textContent = 'リスポーンまで ' + Math.max(0, me.respawnT).toFixed(1); }
    // boss bar
    if (G.boss) { this.el.bossHp.style.transform = `scaleX(${clamp(G.boss.hp / G.boss.maxHp, 0, 1)})`; this.el.bossBar.classList.toggle('armor', !!G.boss.armor); this.el.bossBar.classList.toggle('rage', !!G.boss.enraged); }
    // kill feed
    if (this.feedDirty) this.renderFeed();
    // team panel (2Hz)
    this.teamT = (this.teamT || 0) - dt; if (this.teamT <= 0) { this.teamT = 0.25; this.renderTeam(me); }
    // revealed outlines
    for (const a of G.actors) setRevealed(a, a !== me && a.state === 'alive' && a.revealT > 0 && a.revealBy === me.team);
    // minimap (20Hz)
    this.miniT -= dt; if (this.miniT <= 0) { this.miniT = 0.05; this.drawMini(me); this.drawCompass(); if (this.mapOpen) this.drawBigMap(); }
    this.updateTags(me);
    if (save.settings.showFps) this.set('fpsN', Math.round(1000 / R.frameMs) + ' fps');
  },
  updateScore() {
    const m = G.mode, sc = this.el.score;
    let h = '';
    if (m.key === 'tdm') h = `<span class="t1">${G.score[0]}</span><i>/ 40</i><span class="t2">${G.score[1]}</span>`;
    else if (m.key === 'zone') h = `<span class="t1">${G.score[0]}</span>` + G.caps.map(c => `<b class="cp o${c.owner}${c.contested ? ' ct' : ''}">${c.name}</b>`).join('') + `<span class="t2">${G.score[1]}</span>`;
    else if (m.pve && G.boss) h = '';
    if (h !== this.last.score) { this.last.score = h; sc.innerHTML = h; }
  },
  updateSlots(me) {
    const inv = me.inv;
    for (let i = 0; i < 6; i++) {
      const s = inv.slots[i], el = this.slotEls[i];
      let key = 'e';
      if (s) key = WEAPONS[s.k] ? s.k + s.r + ':' + s.mag : 'i' + s.k + ':' + s.n;
      key += i === inv.cur ? '*' : '';
      if (el._k === key) continue; el._k = key;
      el.classList.toggle('cur', i === inv.cur);
      if (!s) { el.className = 'slot' + (i === inv.cur ? ' cur' : ''); el.children[1].innerHTML = ''; el.children[2].textContent = ''; continue; }
      if (WEAPONS[s.k]) { const r = RARITY[s.r]; el.className = 'slot w r' + s.r + (i === inv.cur ? ' cur' : ''); el.children[1].innerHTML = iconSVG(s.k, '#1b2340'); el.children[2].textContent = WEAPONS[s.k].mag ? s.mag : ''; el.style.setProperty('--rc', r.color); }
      else { const it = ITEMS[s.k]; el.className = 'slot it' + (i === inv.cur ? ' cur' : ''); el.children[1].innerHTML = iconSVG(s.k, it.color); el.children[2].textContent = s.n > 1 ? s.n : ''; el.style.setProperty('--rc', it.color); }
    }
    const s = curSlot(me), wd = s && WEAPONS[s.k] ? WEAPONS[s.k] : null;
    const A = this.el.ammo;
    if (wd) {
      A.classList.remove('hide');
      this.set('ammoName', WEAPONS[s.k].short + '  ' + RARITY[s.r].name);
      this.el.ammoName.style.color = RARITY[s.r].color;
      if (wd.mag) { this.set('ammoMag', String(s.mag)); this.set('ammoRes', String(me.inv.ammo[wd.ammo])); }
      else { this.set('ammoMag', wd.ammo ? String(me.inv.ammo[wd.ammo]) : '∞'); this.set('ammoRes', ''); }
      A.classList.toggle('low', wd.mag && s.mag <= Math.ceil(wd.mag * 0.25));
      A.classList.toggle('rel', me.reloadT > 0);
      this.el.heat.classList.toggle('on', !!wd.heat);
      if (wd.heat) { this.el.heatBar.style.transform = `scaleX(${me.heat})`; this.el.heat.classList.toggle('over', me.overheat > 0); }
    } else if (s) { A.classList.remove('hide'); this.set('ammoName', ITEMS[s.k].name); this.el.ammoName.style.color = ITEMS[s.k].color; this.set('ammoMag', String(s.n)); this.set('ammoRes', ''); this.el.heat.classList.remove('on'); }
    else A.classList.add('hide');
    const mod = me.modN > 0 ? me.ammoMod : null;
    const mk = mod ? mod + me.modN : '';
    if (this.last.mod !== mk) { this.last.mod = mk; this.el.modBadge.className = 'modb' + (mod ? ' on ' + mod : ''); this.el.modBadge.textContent = mod ? AMMO_MODS[mod].name + ' ×' + me.modN : ''; }
    this.el.slots.classList.toggle('hide', me.state !== 'alive');
    A.classList.toggle('gone', me.state !== 'alive');
  },
  updateCrosshair(dt, me) {
    const wd = curWeaponDef(me), x = this.el.xhair;
    this.xhairKick = damp(this.xhairKick, 0, 8, dt);
    const show = (me.state === 'alive' && !G.scoped && !me.sled) || me.state === 'chibi';
    x.classList.toggle('hide', !show);
    if (!show) return;
    let spr = wd ? (me.aiming ? wd.ads : wd.spread) + me.bloom + (!me.onGround ? 2.5 : 0) + (Math.hypot(me.vx, me.vz) > 6 && !wd.pellets ? 1.2 : 0) : 1.5;
    const px = Math.tan(spr * DEG) / Math.tan(R.camera.fov * DEG / 2) * innerHeight / 2 + 6 + this.xhairKick * 8;
    x.style.setProperty('--g', Math.min(90, px).toFixed(1) + 'px');
    x.classList.toggle('tgt', !!CAM.hitActor);
    x.classList.toggle('shot', !!(wd && wd.pellets));
    x.classList.toggle('auto', !!INPUT.autoFiring);
  },
  updatePrompt(me) {
    const it = me._it, p = this.el.prompt;
    let t = '';
    const key = IS_TOUCH ? '' : '<kbd>E</kbd>';
    if (me.state === 'alive' && it && !me.sled) {
      if (it.type === 'loot') {
        const l = it.t;
        if (l.kind === 'weapon') t = `${key}<span style="color:${RARITY[l.r].color}">${esc(WEAPONS[l.k].name)}</span><small>${RARITY[l.r].name}</small>`;
        else if (l.kind === 'item') t = `${key}${esc(ITEMS[l.k].name)}${l.n > 1 ? ' ×' + l.n : ''}<small>${esc(ITEMS[l.k].desc)}</small>`;
        else t = `${key}${AMMO[l.k].name} ×${l.n}`;
      } else if (it.type === 'chest') t = `${IS_TOUCH ? '' : '<kbd>E</kbd>長押し '}プレゼントを開ける`;
      else if (it.type === 'supply') t = `${IS_TOUCH ? '' : '<kbd>E</kbd>長押し '}<span style="color:#ffcc33">サンタの補給物資</span>`;
      else if (it.type === 'revive') t = `${IS_TOUCH ? '' : '<kbd>E</kbd>長押し '}${esc(it.t.name)} を蘇生`;
      else if (it.type === 'sled') t = `${key}ジェットソリに乗る`;
    }
    if (t !== this.last.prompt) { this.last.prompt = t; p.innerHTML = t; p.classList.toggle('on', !!t); }
    // progress ring
    let prog = 0, lab = '';
    if (me.useT > 0 && me.useKey) { prog = 1 - me.useT / me.useDur; lab = ITEMS[me.useKey].name; }
    else if (me._reviving && me._reviving.state === 'down') { prog = me._reviving.reviveP; lab = '蘇生中'; }
    else if (me._holdT > 0 && it && (it.type === 'chest' || it.type === 'supply')) { prog = me._holdT / (it.type === 'supply' ? 0.9 : 0.35); lab = '開封中'; }
    else if (me.scoopT > 0) { prog = me.scoopT / 0.6; lab = '雪をすくっている'; }
    else if (me.giantT > 0) { prog = me.giantT / 2.2; lab = '巨大雪玉 ' + (me.giantT >= 2.2 ? 'MAX' : ''); }
    else if (me.reloadT > 0) { const s = curWeapon(me); if (s) { const tot = WEAPONS[s.k].reload * RARITY[s.r].rel; prog = 1 - me.reloadT / tot; lab = 'リロード'; } }
    else if (me.state === 'down') { prog = me.reviveP; lab = me.reviveP > 0 ? '蘇生されている' : 'ダウン中'; }
    else if (me.state === 'chibi' && me.chibiCd > 0) { prog = 1 - me.chibiCd / 5; lab = ''; }
    const pr = this.el.prog;
    if (prog > 0 && lab) { pr.classList.add('on'); pr.style.setProperty('--p', clamp(prog, 0, 1).toFixed(3)); this.set('progL', lab); }
    else pr.classList.remove('on');
  },
  renderFeed() {
    this.feedDirty = false;
    const W2 = { kill: '', head: 'HS', down: 'DOWN', bleed: '出血', storm: '吹雪', sled: 'ソリ', giant: '巨大雪玉', boom: '爆発', grenade: 'プレゼント爆弾', firework: '花火', yeti: 'イエティ', stampede: 'スタンピード', trap: 'トラップ', turret: 'タレット', strike: 'ギフト', domain: 'ドメイン', freeze: '氷結' };
    const tc = t => G.mode.team > 1 && !G.mode.br ? (TEAM_COL[t] || '#fff') : (G.me && t === G.me.team ? '#6fe0ff' : '#fff');
    this.el.feed.innerHTML = G.feed.slice(-5).map(f => {
      const w = WEAPONS[f.w] ? iconSVG(f.w, '#fff', 'fi') : `<em>${W2[f.w] || ''}</em>`;
      return `<div class="f${f.me ? ' me' : ''}">${f.k ? `<span style="color:${tc(f.kt)}">${esc(f.k)}</span>` : ''}${w}${f.head ? '<b class="hs">HS</b>' : ''}<span style="color:${tc(f.vt)}">${esc(f.v)}</span>${f.w === 'down' ? '<b class="dn">DOWN</b>' : ''}</div>`;
    }).join('');
  },
  renderTeam(me) {
    if (G.mode.team <= 1) { if (this.el.team.innerHTML) this.el.team.innerHTML = ''; return; }
    const mates = G.actors.filter(a => a.team === me.team && a !== me).slice(0, G.mode.br ? 3 : 5);
    const h = mates.map(a => {
      const st = a.state === 'down' ? '<b class="st dn">DOWN</b>' : a.state === 'chibi' ? '<b class="st ch">雪だるま</b>' : a.state === 'out' ? '<b class="st ot">復活待ち</b>' : '';
      return `<div class="tm ${a.state}"><div class="tc" style="color:${CLASSES[a.cls].color}">${classIcon(a.cls)}</div><div class="tn">${esc(a.name)}${st}</div><div class="tb"><i style="transform:scaleX(${clamp(a.hp / a.maxHp, 0, 1)})"></i><u style="transform:scaleX(${clamp(a.sh / 100, 0, 1)})"></u></div></div>`;
    }).join('');
    if (h !== this.last.team) { this.last.team = h; this.el.team.innerHTML = h; }
  },
  /* ------------- minimap ------------- */
  w2m(x, z, cx, cz, scale, S) { return [S / 2 + (x - cx) * scale, S / 2 + (z - cz) * scale]; },
  drawMini(me) {
    const ctx = this.miniCtx, S = ctx.canvas.width, sc = S / 150;
    const cx = me.x, cz = me.z;
    ctx.save(); ctx.clearRect(0, 0, S, S);
    ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2 - 2, 0, TAU); ctx.clip();
    // rotate so that camera forward is up
    ctx.translate(S / 2, S / 2); ctx.rotate(CAM.yaw); ctx.translate(-S / 2, -S / 2);
    const mc = W.mapCanvas, k = mc.width / 600;
    const span = S / sc;
    ctx.fillStyle = '#7fb3d6'; ctx.fillRect(-S, -S, S * 3, S * 3);
    ctx.drawImage(mc, (cx + 300 - span) * k, (cz + 300 - span) * k, span * 2 * k, span * 2 * k, S / 2 - span * sc, S / 2 - span * sc, span * 2 * sc, span * 2 * sc);
    this.drawOverlay(ctx, cx, cz, sc, S, me, false);
    ctx.restore();
    // self arrow (always up)
    ctx.save(); ctx.translate(S / 2, S / 2);
    ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#1b2340'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(7, 7); ctx.lineTo(0, 3); ctx.lineTo(-7, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  },
  drawOverlay(ctx, cx, cz, sc, S, me, big) {
    const P = (x, z) => [S / 2 + (x - cx) * sc, S / 2 + (z - cz) * sc];
    const St = G.storm;
    // blizzard
    if (St) {
      const [sx, sy] = P(St.x, St.z);
      ctx.save();
      ctx.beginPath(); ctx.rect(-S * 4, -S * 4, S * 9, S * 9); ctx.arc(sx, sy, Math.max(0, St.r * sc), 0, TAU, true);
      ctx.fillStyle = 'rgba(214,232,255,.55)'; ctx.fill('evenodd');
      ctx.restore();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = big ? 3 : 2; ctx.beginPath(); ctx.arc(sx, sy, Math.max(0, St.r * sc), 0, TAU); ctx.stroke();
      if (!St.fixed && St.nr < St.r) { const [nx, ny] = P(St.nx, St.nz); ctx.setLineDash([6, 5]); ctx.strokeStyle = '#1b2340'; ctx.lineWidth = big ? 2.5 : 1.6; ctx.beginPath(); ctx.arc(nx, ny, St.nr * sc, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
    }
    // sleigh path
    if (G.sleigh && !G.sleigh.done && big) {
      const s = G.sleigh, [ax, ay] = P(s.sx, s.sz), [bx, by] = P(s.sx + s.dx * s.L, s.sz + s.dz * s.L);
      ctx.strokeStyle = 'rgba(232,66,78,.8)'; ctx.lineWidth = 3; ctx.setLineDash([10, 8]); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
      const [px, py] = P(s.x, s.z); dot(px, py, 6, '#e8424e');
    }
    function dot(x, y, r, col, ring) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.strokeStyle = ring || '#1b2340'; ctx.lineWidth = 2; ctx.stroke(); }
    // caps
    for (const c of G.caps) { const [x, y] = P(c.x, c.z); dot(x, y, big ? 11 : 8, c.owner ? TEAM_COL[c.owner] : '#ffffff'); ctx.fillStyle = '#1b2340'; ctx.font = `900 ${big ? 13 : 10}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(c.name, x, y + 0.5); }
    // supply drops
    for (const s of G.supply) if (!s.open) { const [x, y] = P(s.x, s.z); ctx.fillStyle = '#ffcc33'; ctx.strokeStyle = '#1b2340'; ctx.lineWidth = 2; ctx.fillRect(x - 6, y - 6, 12, 12); ctx.strokeRect(x - 6, y - 6, 12, 12); }
    if (G.supplySleigh) { const s = G.supplySleigh, d = s.t * s.speed, [x, y] = P(s.sx + s.dx * d, s.sz + s.dz * d); dot(x, y, 5, '#ffcc33'); }
    // boss
    if (G.boss && !G.boss.dead) { const [x, y] = P(G.boss.x, G.boss.z); dot(x, y, big ? 12 : 9, '#bfe6ff'); }
    for (const m of G.minions) if (m.hp > 0) { const [x, y] = P(m.x, m.z); dot(x, y, 3, '#ffffff'); }
    // actors
    const pulse = 0.5 + 0.5 * Math.sin(G.t * 8);
    for (const a of G.actors) {
      if (a === me || a.state === 'out' || a.state === 'sky') continue;
      const [x, y] = P(a.x, a.z);
      if (a.team === me.team && G.mode.team > 1) { dot(x, y, big ? 6 : 4.5, a.state === 'down' ? '#ff9a3c' : a.state === 'chibi' ? '#ffffff' : (G.mode.br ? '#6fe0ff' : TEAM_COL[a.team])); continue; }
      if (a.wanted && a.state === 'alive') {
        ctx.save(); ctx.translate(x, y); ctx.fillStyle = `rgba(255,61,85,${0.6 + pulse * 0.4})`; ctx.strokeStyle = '#1b2340'; ctx.lineWidth = 2;
        ctx.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 4 : 10, an = i / 10 * TAU - Math.PI / 2; ctx.lineTo(Math.cos(an) * r, Math.sin(an) * r); } ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore(); continue;
      }
      if (a.state === 'alive' && a.revealT > 0 && a.revealBy === me.team) dot(x, y, 4, '#ff4f6a');
    }
    // gunshot pings (unseen enemies firing nearby)
    for (const p of G.proj) { if (p.age > 0.05 || p.owner === me.id || !p.owner) continue; const o = G.byId.get(p.owner); if (!o || sameTeam(o, me)) continue; const [x, y] = P(p.sx, p.sz); ctx.strokeStyle = 'rgba(255,154,60,.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 6, 0, TAU); ctx.stroke(); }
    if (big) { const [x, y] = P(me.x, me.z); ctx.save(); ctx.translate(x, y); ctx.rotate(-CAM.yaw); ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#1b2340'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 8); ctx.lineTo(0, 4); ctx.lineTo(-8, 8); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
  },
  drawBigMap() {
    const ctx = this.mapCtx, S = ctx.canvas.width, sc = S / 600;
    ctx.clearRect(0, 0, S, S);
    ctx.drawImage(W.mapCanvas, 0, 0, S, S);
    // zone names
    ctx.font = '800 15px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const z of W.zones) { const x = (z.x + 300) * sc, y = (z.z + 300) * sc; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.strokeText(z.name, x, y - 2); ctx.fillStyle = '#1b2340'; ctx.fillText(z.name, x, y - 2); }
    if (G.me) this.drawOverlay(ctx, 0, 0, sc, S, G.me, true);
  },
  drawCompass() {
    const yawDeg = ((-CAM.yaw * 180 / Math.PI) % 360 + 360) % 360;
    const key = Math.round(yawDeg);
    if (this.last.comp === key) return; this.last.comp = key;
    const labs = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    let h = '';
    for (let d = -90; d <= 90; d += 15) {
      const a = ((Math.round(yawDeg / 15) * 15 + d) % 360 + 360) % 360;
      const off = (a - yawDeg + 540) % 360 - 180;
      if (Math.abs(off) > 80) continue;
      const x = 50 + off / 80 * 50;
      h += labs[a] != null ? `<b style="left:${x.toFixed(1)}%">${labs[a]}</b>` : `<i style="left:${x.toFixed(1)}%"></i>`;
    }
    h += `<u>${key}</u>`;
    this.el.compass.innerHTML = h;
  },
  /* ------------- world-space tags ------------- */
  updateTags(me) {
    const cam = R.camera, W2 = innerWidth / 2, H2 = innerHeight / 2;
    let n = 0;
    const add = (x, y, z, txt, cls, sub, maxD) => {
      if (n >= this.tags.length) return;
      const d = Math.hypot(x - cam.position.x, z - cam.position.z); if (d > maxD) return;
      _proj.set(x, y, z).project(cam); if (_proj.z > 1 || Math.abs(_proj.x) > 1.1 || Math.abs(_proj.y) > 1.1) return;
      const t = this.tags[n++];
      if (!t.on) { t.on = true; t.el.style.display = ''; }
      if (t.txt !== txt) { t.txt = txt; t.b.textContent = txt; }
      const s2 = sub != null ? sub : Math.round(d) + 'm';
      if (t.sub !== s2) { t.sub = s2; t.i.textContent = s2; }
      if (t.cls !== cls) { t.cls = cls; t.el.className = 'tag ' + cls; }
      t.el.style.transform = `translate(${(_proj.x * W2 + W2).toFixed(0)}px,${(-_proj.y * H2 + H2).toFixed(0)}px)`;
    };
    for (const a of G.actors) {
      if (a === me || a.state === 'out' || a.state === 'sky') continue;
      const hy = a.y + (a.state === 'chibi' ? 1.5 : a.state === 'down' ? 1.2 : 2.25);
      if (a.team === me.team && G.mode.team > 1) add(a.x, hy, a.z, a.name, 'mate' + (a.state === 'down' ? ' dn' : ''), a.state === 'down' ? 'DOWN' : null, 400);
      else if (a.wanted && a.state === 'alive') add(a.x, hy + 0.5, a.z, '悪い子  ' + a.name, 'wanted', null, 220);
      else if (CAM.hitActor === a && a.state === 'alive') add(a.x, hy, a.z, a.name, 'enemy', '', 200);
    }
    for (const s of G.supply) if (!s.open) add(s.x, s.y + 3, s.z, '補給物資', 'supply', null, 600);
    for (const c of G.caps) add(c.x, c.y + 7.5, c.z, c.name, 'cap o' + c.owner, null, 500);
    if (G.boss && !G.boss.dead && Math.hypot(G.boss.x - me.x, G.boss.z - me.z) > 60) add(G.boss.x, G.boss.y + 13, G.boss.z, 'イエティ', 'boss', null, 800);
    for (let i = n; i < this.tags.length; i++) { const t = this.tags[i]; if (t.on) { t.on = false; t.el.style.display = 'none'; } }
  },
};
