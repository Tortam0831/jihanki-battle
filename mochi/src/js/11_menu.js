/* ---------- 画面 ---------- */
const APP = { scr: null, scene: 'boot', lastCfg: null, paused: false };
const SCR = {};
function show(id, ...args) {
  const host = $('screens'); host.innerHTML = '';
  APP.scr = id;
  if (!id) { updateTouchVisible(); return; }
  const el = document.createElement('div'); el.className = 'screen enter'; el.id = 'scr' + id;
  host.appendChild(el);
  SCR[id](el, ...args);
  el.querySelectorAll('button').forEach(b => { if (!b.dataset.nosfx) b.addEventListener('pointerdown', () => { auInit(); }); });
  updateTouchVisible();
}
const h = (strings, ...vals) => strings.reduce((s, str, i) => s + str + (i < vals.length ? vals[i] : ''), '');
function onClick(root, sel, fn) { root.querySelectorAll(sel).forEach(b => b.addEventListener('click', e => { fn(e, b); })); }
function skinSwatch(s) {
  const c = hexToCss(s.c), c2 = hexToCss(s.c2 || s.c);
  let bg = c;
  if (s.pat === 'half' || s.pat === 'cap') bg = `linear-gradient(180deg,${c2} 0 42%,${c} 42%)`;
  else if (s.pat === 'tri') bg = 'linear-gradient(180deg,#f6a6bb 0 33%,#fff6ee 33% 66%,#93bb5c 66%)';
  else if (s.pat === 'band') bg = `linear-gradient(180deg,${c} 0 40%,${c2} 40% 70%,${c} 70%)`;
  else if (s.pat === 'rainbow') bg = 'linear-gradient(180deg,#ff8a8a,#ffc07a,#fff08a,#9be38a,#8ad6ff,#b59bff)';
  else if (['speck', 'beans', 'dots', 'stars', 'petal', 'gold', 'koi'].includes(s.pat)) bg = `radial-gradient(circle at 30% 40%,${c2} 0 3px,transparent 4px),radial-gradient(circle at 68% 60%,${c2} 0 3px,transparent 4px),radial-gradient(circle at 50% 25%,${c2} 0 2px,transparent 3px),${c}`;
  else if (s.pat === 'zig' || s.pat === 'stripe' || s.pat === 'neon' || s.pat === 'flame') bg = `repeating-linear-gradient(60deg,${c} 0 6px,${c2} 6px 9px)`;
  const glow = s.fx === 'gold' || s.fx === 'sparkle' ? ';box-shadow:0 0 10px #f2c14e' : s.fx === 'neon' ? ';box-shadow:0 0 10px ' + c2 : '';
  const op = s.fx === 'clear' ? ';opacity:.75' : '';
  return `background:${bg}${glow}${op}`;
}
function kineSwatch(k) { return `background:linear-gradient(90deg,${hexToCss(k.c)} 0 55%,${hexToCss(k.c2)} 55%)`; }
function coinHTML(n) { return `<span class="koban"><i></i>${n}</span>`; }

/* --- タイトル --- */
SCR.Title = (el) => {
  el.innerHTML = h`
  <div class="logo-wrap">
    <div class="logo"><span>び</span><span>よ</span><span>も</span><span>ち</span><span class="bang">！</span></div><br>
    <div class="ribbon">お正月 もちもち大乱闘</div>
    <div class="title-en">BIYOMOCHI NEW YEAR BRAWL</div>
  </div>
  <div class="title-foot">
    <div class="press">${IS_TOUCH ? 'タップしてはじめる' : 'クリックかキーでスタート'}</div>
    <div class="credit-line"><span class="totam"><b>TOTAM</b>.GAMES</span><span>企画・制作　tortam</span><span class="ver">ver ${VERSION}</span></div>
  </div>`;
  const go = () => { auInit(); SFX.ok(); bgmPlay('menu'); if (!save.name) show('Start'); else afterStart(); };
  el.addEventListener('click', go);
  APP.titleKey = () => go();
};
function afterStart() {
  ensureMissions();
  ensureCode();
  if (save.omikuji !== todayKey()) { show('Omikuji'); return; }
  show('Menu');
}
// セーブコードは1回だけ発行（発行中に何度呼ばれても1回）
function ensureCode() {
  if (!HAS_GAS || save.code || !save.name) return;
  cloudIssue().then(c => { if (c) { toast(`セーブコード ${c} を発行しました。このコードでいつでも続きから遊べます`, 5200); if (APP.scr === 'Menu') show('Menu'); } }).catch(e => toast('セーブコードの発行に失敗：' + e.message));
}
/* --- はじめる（名前とセーブコード） --- */
SCR.Start = (el) => {
  el.classList.add('dim');
  el.innerHTML = h`<div class="sheet paper start-box">
    <h2 class="h-title">ようこそ、もち道場へ</h2>
    <p class="h-sub" style="text-align:center">はじめてなら名前を決めてね。セーブコードがあれば続きから遊べます。</p>
    <div class="start-opt">
      <div class="field"><label>もちの名前（8文字まで）</label><input class="inp" id="inName" maxlength="8" placeholder="もちすけ" autocomplete="off"></div>
      <button class="btn shu wide" id="bNew"><span class="k">はじめから</span></button>
      <div class="sec-h">セーブコードで続きから</div>
      <div class="row"><input class="inp code" id="inCode" maxlength="5" inputmode="numeric" placeholder="00000" style="flex:1" autocomplete="off"><button class="btn ai" id="bLoad">読みこむ</button></div>
      <div class="msg" id="sMsg"></div>
      ${HAS_GAS ? '' : '<p class="h-sub" style="text-align:center">セーブコードは Google Apps Script 版で使えます（この版は端末にだけ保存します）</p>'}
    </div></div>`;
  const msg = $('sMsg');
  $('inName').value = save.name || '';
  $('bNew').onclick = () => {
    const n = $('inName').value.trim().replace(/[<>&"'`\\]/g, '').slice(0, 8);
    if (!n) { msg.textContent = '名前を入れてね'; SFX.bad(); return; }
    save.name = n; writeSave(); SFX.ok(); afterStart();
  };
  let busy = false;
  $('bLoad').onclick = async () => {
    if (busy) return;
    const code = $('inCode').value.replace(/\D/g, '');
    if (code.length !== 5) { msg.textContent = '5けたのコードを入れてね'; SFX.bad(); return; }
    busy = true; $('bLoad').disabled = true; msg.className = 'msg ok'; msg.textContent = '読みこみ中…';
    try { await cloudLoad(code); SFX.ok(); toast(`おかえりなさい、${save.name}`); afterStart(); }
    catch (e) { msg.className = 'msg'; msg.textContent = e.message; SFX.bad(); }
    finally { busy = false; const b = $('bLoad'); if (b) b.disabled = false; }
  };
};
/* --- 毎日のおみくじ --- */
SCR.Omikuji = (el) => {
  el.classList.add('dim');
  el.innerHTML = h`<div class="sheet paper start-box" style="align-items:center;text-align:center">
    <h2 class="h-title">今日のおみくじ</h2><p class="h-sub">1日1回、小判がもらえます</p>
    <div style="height:240px;display:flex;align-items:center;justify-content:center" id="mkArea"><div class="mikuji-box" id="mkBox"><span>御神籤</span></div></div>
    <button class="btn shu" id="bDraw"><span class="k">ひく</span></button></div>`;
  let done = false;
  $('bDraw').onclick = () => {
    if (done) { show('Menu'); return; } done = true;
    $('bDraw').disabled = true; $('mkBox').classList.add('shake'); SFX.rattle(); setTimeout(SFX.rattle, 700);
    setTimeout(() => {
      const r = Math.random(); const k = r < 0.12 ? 0 : r < 0.42 ? 1 : r < 0.75 ? 2 : r < 0.93 ? 3 : 4;
      const coin = [300, 160, 100, 60, 40][k];
      const words = ['なにをやってもうまくいく一年。巨大化の運あり。', 'よい流れ。トッピングに恵まれる。', 'こつこつ餅つき、小さな幸せ。', '油断すると場外。足もとに注意。', 'ここから上がるだけ。むしろ縁起がいい。'];
      save.omikuji = todayKey(); addCoins(coin);
      $('mkArea').innerHTML = `<div class="mikuji-paper pop-in"><div class="fortune">${KUJI[k]}</div><p>${words[k]}</p><p>${coinHTML(coin)} 枚</p></div>`;
      k <= 1 ? SFX.fanfare() : SFX.ok();
      const b = $('bDraw'); b.disabled = false; b.innerHTML = '<span class="k">つぎへ</span>';
    }, 1500);
  };
};
/* --- メインメニュー --- */
SCR.Menu = (el) => {
  APP.scene = 'menu'; ensureDemo(); if (!save.code && !cloud.issuing) ensureCode();
  const need = xpNeed(save.lvl);
  el.innerHTML = h`
  <div class="topbar">
    <div class="paper plate"><div class="lv">Lv<b>${save.lvl}</b></div><div><div class="pname">${esc(save.name || 'ななし')}</div><div class="xpbar"><i style="width:${save.xp / need * 100}%"></i></div></div></div>
    <div class="paper plate">${coinHTML(save.coins)}</div>
    <div class="sp"></div>
    <div class="paper plate code-plate">セーブコード<b>${save.code || (HAS_GAS ? '発行中…' : '端末に保存')}</b></div>
  </div>
  <div class="menu-grid">
    <button class="tile t-solo" id="tSolo"><span class="kanji">乱</span><span class="badge stamp" style="border-color:#fff;color:#fff">一人</span><span class="big">ひとりで遊ぶ</span><span class="small">大乱闘・ボス討伐・お餅タワー</span></button>
    <button class="tile t-online" id="tOnline"><span class="kanji">友</span><span class="big">オンライン</span><span class="small">最大8人でもちもち乱闘</span></button>
    <button class="tile t-dress" id="tDress"><span class="kanji">装</span><span class="big">おめかし</span><span class="small">もち・杵・エモート</span></button>
    <button class="tile t-gacha" id="tGacha"><span class="kanji">玉</span><span class="big">お年玉袋</span><span class="small">小判100枚で1回</span></button>
    <button class="tile t-mis" id="tMis">${missionReady() ? '<span class="dot-new"></span>' : ''}<span class="kanji">願</span><span class="big">ミッション</span><span class="small">毎日3つ・実績</span></button>
  </div>
  <div class="menu-foot">
    <button class="btn small" id="bHelp">遊び方</button><button class="btn small" id="bSet">せってい</button><button class="btn small" id="bCred">クレジット</button><button class="btn small" id="bTitle">タイトルへ</button>
  </div>`;
  $('tSolo').onclick = () => { SFX.ui(); show('Solo'); };
  $('tOnline').onclick = () => { SFX.ui(); show('Online'); };
  $('tDress').onclick = () => { SFX.ui(); show('Dress'); };
  $('tGacha').onclick = () => { SFX.ui(); show('Gacha'); };
  $('tMis').onclick = () => { SFX.ui(); show('Mission'); };
  $('bHelp').onclick = () => { SFX.ui(); show('Help'); };
  $('bSet').onclick = () => { SFX.ui(); show('Settings'); };
  $('bCred').onclick = () => { SFX.ui(); show('Credits'); };
  $('bTitle').onclick = () => { SFX.back(); bgmPlay('title'); show('Title'); };
  bgmPlay('menu');
};
function sheet(el, title, sub, body, foot, backTo = 'Menu') {
  el.classList.add('dim');
  el.innerHTML = `<div class="sheet paper"><div class="sheet-head"><button class="back" id="bBack" aria-label="もどる">&lt;</button><div><h2 class="h-title">${title}</h2>${sub ? `<p class="h-sub">${sub}</p>` : ''}</div></div><div class="sheet-body">${body}</div>${foot ? `<div class="sheet-foot">${foot}</div>` : ''}</div>`;
  $('bBack').onclick = () => { SFX.back(); typeof backTo === 'function' ? backTo() : show(backTo); };
}
/* ステージの絵（手描き風） */
const stageArtCache = {};
function stageArt(id) {
  if (stageArtCache[id]) return stageArtCache[id];
  const c = document.createElement('canvas'); c.width = 320; c.height = 200; const g = c.getContext('2d');
  const sky = (a, b) => { const gr = g.createLinearGradient(0, 0, 0, 200); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, 320, 200); };
  const ink = '#2a1f1d'; g.lineWidth = 4; g.strokeStyle = ink; g.lineJoin = 'round';
  const mochi = (x, y, s, col = '#fffaf0') => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, 16 * s, 12 * s, 0, Math.PI, 0); g.lineTo(x + 18 * s, y + 4 * s); g.quadraticCurveTo(x, y + 8 * s, x - 18 * s, y + 4 * s); g.closePath(); g.fill(); g.stroke(); g.fillStyle = ink; g.fillRect(x - 6 * s, y - 2 * s, 3 * s, 4 * s); g.fillRect(x + 3 * s, y - 2 * s, 3 * s, 4 * s); };
  if (id === 'usu') { sky('#6fb4ec', '#ffe6c8'); g.fillStyle = '#5f7cb8'; g.beginPath(); g.moveTo(170, 120); g.lineTo(230, 40); g.lineTo(290, 120); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(213, 63); g.lineTo(230, 40); g.lineTo(247, 63); g.fill(); g.fillStyle = '#b8794a'; g.beginPath(); g.moveTo(40, 120); g.lineTo(280, 120); g.lineTo(255, 200); g.lineTo(65, 200); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#fffaf0'; g.beginPath(); g.ellipse(160, 120, 120, 16, 0, 0, TAU); g.fill(); g.stroke(); g.fillStyle = '#c98d55'; g.fillRect(185, 0, 40, 70); g.strokeRect(185, 0, 40, 70); mochi(110, 108, 1.4); mochi(190, 110, 1.2, '#f7bccb'); }
  if (id === 'osechi') { sky('#3a4a8a', '#ffb36a'); g.fillStyle = '#e8b84a'; g.fillRect(0, 20, 320, 90); g.fillStyle = '#221615'; g.fillRect(40, 100, 240, 100); g.strokeRect(40, 100, 240, 100); g.fillStyle = '#a8231c'; g.fillRect(50, 104, 220, 22); g.fillStyle = '#221615'; g.fillRect(180, 60, 90, 44); g.strokeRect(180, 60, 90, 44); g.fillStyle = '#f2b844'; g.beginPath(); g.ellipse(95, 104, 26, 9, 0, 0, TAU); g.fill(); g.stroke(); g.fillStyle = '#e8a83a'; g.save(); g.translate(30, 120); g.rotate(-0.4); g.fillRect(-8, -60, 16, 70); g.strokeRect(-8, -60, 16, 70); g.restore(); mochi(140, 96, 1.2, '#92b65c'); }
  if (id === 'jinja') { sky('#0e1430', '#3a4a80'); g.fillStyle = '#fff'; for (let i = 0; i < 60; i++) g.fillRect(Math.random() * 320, Math.random() * 200, 2, 2); g.fillStyle = '#f6f8ff'; g.fillRect(20, 140, 280, 60); g.strokeRect(20, 140, 280, 60); g.fillStyle = '#d8402c'; g.fillRect(90, 50, 12, 92); g.fillRect(218, 50, 12, 92); g.fillRect(80, 64, 160, 10); g.fillStyle = ink; g.beginPath(); g.moveTo(66, 40); g.quadraticCurveTo(160, 52, 254, 40); g.lineTo(250, 54); g.quadraticCurveTo(160, 62, 70, 54); g.closePath(); g.fill(); mochi(160, 132, 1.3); g.fillStyle = '#fff2c0'; g.fillRect(36, 110, 18, 22); g.strokeRect(36, 110, 18, 22); }
  if (id === 'kotatsu') { sky('#d8b890', '#a88a60'); g.fillStyle = '#fbf6e8'; g.fillRect(0, 0, 320, 110); g.strokeStyle = '#8a6a48'; for (let x = 0; x < 320; x += 40) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 110); g.stroke(); } g.strokeStyle = ink; g.fillStyle = '#c8c070'; g.fillRect(0, 110, 320, 90); g.fillStyle = '#d8442e'; g.beginPath(); g.moveTo(50, 100); g.lineTo(270, 100); g.lineTo(290, 190); g.lineTo(30, 190); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#a8743e'; g.fillRect(40, 88, 240, 16); g.strokeRect(40, 88, 240, 16); g.fillStyle = '#f5901e'; g.beginPath(); g.arc(230, 76, 13, 0, TAU); g.fill(); g.stroke(); g.fillStyle = '#ff6a2a'; g.beginPath(); g.arc(25, 180, 18, 0, TAU); g.fill(); g.stroke(); mochi(130, 80, 1.3, '#f2d98c'); }
  if (id === 'random') { sky('#2a1f1d', '#4a3a35'); g.fillStyle = '#fbf3e2'; g.font = '110px "Dela Gothic One", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('？', 160, 104); }
  if (id === 'dojo') { sky('#3a3a7a', '#ff8a5a'); g.fillStyle = '#f5901e'; g.beginPath(); g.arc(250, 60, 30, 0, TAU); g.fill(); g.fillStyle = '#fffaf0'; g.beginPath(); g.ellipse(160, 175, 150, 40, 0, Math.PI, 0); g.fill(); g.stroke(); g.fillStyle = '#e2412f'; g.beginPath(); g.ellipse(160, 120, 48, 52, 0, 0, TAU); g.fill(); g.stroke(); g.fillStyle = '#fff4e4'; g.beginPath(); g.ellipse(160, 112, 26, 22, 0, 0, TAU); g.fill(); g.stroke(); g.fillStyle = ink; g.beginPath(); g.arc(150, 110, 4, 0, TAU); g.arc(170, 110, 4, 0, TAU); g.fill(); }
  if (id === 'tower') { sky('#2f6fd8', '#bfe4ff'); for (let i = 0; i < 6; i++) { g.fillStyle = '#fffaf0'; g.beginPath(); g.ellipse(160, 190 - i * 30, 46 - i * 3, 15, 0, 0, TAU); g.fill(); g.stroke(); } g.fillStyle = '#f5901e'; g.beginPath(); g.arc(160, 18, 14, 0, TAU); g.fill(); g.stroke(); g.fillStyle = '#c98d55'; g.fillRect(222, 120, 40, 8); g.strokeRect(222, 120, 40, 8); g.fillRect(60, 80, 40, 8); g.strokeRect(60, 80, 40, 8); mochi(242, 112, 0.9, '#f7bccb'); }
  return (stageArtCache[id] = c.toDataURL());
}
/* --- ひとりで遊ぶ --- */
SCR.Solo = (el) => {
  const L = save.last;
  const tabs = ['stock', 'score', 'boss', 'tower'];
  const render = () => {
    const m = L.mode;
    let body = `<div class="tabs">${tabs.map(t => `<button class="tabbtn ${m === t ? 'on' : ''}" data-m="${t}">${MODES[t].name}</button>`).join('')}</div><p class="mode-desc">${MODES[m].desc}</p>`;
    if (m === 'stock' || m === 'score') {
      body += `<div class="sec-h">ステージ</div><div class="cards">${BATTLE_STAGES.concat(['random']).map(s => `<button class="stcard ${L.stage === s ? 'on' : ''}" data-s="${s}"><img src="${stageArt(s)}" alt=""><span class="nm">${s === 'random' ? 'おまかせ' : STAGES[s].name}<small>${s === 'random' ? '毎回ちがうステージ' : STAGES[s].sub}</small></span></button>`).join('')}</div>
      <div class="sec-h">ルール</div>
      <div class="opt-row"><label>CPUの数</label><div class="seg" data-k="cpus">${[1, 2, 3, 4, 5, 6, 7].map(n => `<button data-v="${n}" class="${L.cpus === n ? 'on' : ''}">${n}</button>`).join('')}</div></div>
      <div class="opt-row"><label>CPUの強さ</label><div class="seg" data-k="diff">${DIFFS.map((d, i) => `<button data-v="${i}" class="${L.diff === i ? 'on' : ''}">${d}</button>`).join('')}</div></div>
      ${m === 'stock' ? `<div class="opt-row"><label>ストック</label><div class="seg" data-k="stocks">${[1, 2, 3, 4, 5].map(n => `<button data-v="${n}" class="${L.stocks === n ? 'on' : ''}">${n}</button>`).join('')}</div></div>`
        : `<div class="opt-row"><label>時間</label><div class="seg" data-k="time">${[120, 180, 300].map(n => `<button data-v="${n}" class="${L.time === n ? 'on' : ''}">${n / 60}分</button>`).join('')}</div></div>`}
      <div class="opt-row"><label>チーム戦</label><div class="seg" data-k="team"><button data-v="0" class="${!L.team ? 'on' : ''}">個人戦</button><button data-v="1" class="${L.team ? 'on' : ''}">紅白戦</button></div></div>`;
    } else if (m === 'boss') {
      const best = save.best.boss || {};
      body += `<div class="cards" style="grid-template-columns:1fr"><div class="stcard" style="aspect-ratio:16/6"><img src="${stageArt('dojo')}" alt=""><span class="nm">鏡開きの間<small>巨大だるま餅が待っている</small></span></div></div>
      <div class="opt-row"><label>強さ</label><div class="seg" data-k="bossDiff">${BOSS_DIFFS.map((d, i) => `<button data-v="${i}" class="${L.bossDiff === i ? 'on' : ''}">${d}${best[i] ? '　' + fmtTime(best[i], false) : ''}</button>`).join('')}</div></div>
      <div class="opt-row"><label>CPUの仲間</label><div class="seg" data-k="allies">${[0, 1, 2, 3].map(n => `<button data-v="${n}" class="${L.allies === n ? 'on' : ''}">${n ? n + '人' : 'ひとり'}</button>`).join('')}</div></div>
      <p class="mode-desc">ストック3。だるま餅が目を回したら大チャンス（ダメージ2倍）。スリングショットは1.6倍。</p>`;
    } else {
      body += `<div class="cards">${TOWER_LV.map(t => { const b = save.best.tower[t.id]; const md = b ? (b <= t.medal[0] ? '金' : b <= t.medal[1] ? '銀' : b <= t.medal[2] ? '銅' : '') : ''; return `<button class="stcard ${L.towerLv === t.id ? 'on' : ''}" data-t="${t.id}"><img src="${stageArt('tower')}" alt=""><span class="nm">${t.name}　${t.h}m<small>${b ? 'ベスト ' + fmtTime(b) + (md ? '　' + md + 'メダル' : '') : 'まだ登っていない'}</small></span></button>`; }).join('')}</div>
      <p class="mode-desc">メダル：金・銀・銅の目安タイムあり。中継地点（赤い鳥居）から再スタートできます。<br>ちょうちんや高い柱は「びよーん」でつかめる。地上で長押しして離すとスリングショット。</p>`;
    }
    sheet(el, 'ひとりで遊ぶ', '', body, `<button class="btn shu" id="bGo"><span class="k">はじめる</span></button>`);
    onClick(el, '.tabbtn', (e, b) => { SFX.ui(); L.mode = b.dataset.m; writeSave(); render(); });
    onClick(el, '.stcard[data-s]', (e, b) => { SFX.ui(); L.stage = b.dataset.s; writeSave(); render(); });
    onClick(el, '.stcard[data-t]', (e, b) => { SFX.ui(); L.towerLv = +b.dataset.t; writeSave(); render(); });
    onClick(el, '.seg button', (e, b) => { SFX.ui(); const k = b.parentNode.dataset.k; L[k] = k === 'team' ? b.dataset.v === '1' : +b.dataset.v; writeSave(); render(); });
    $('bGo').onclick = () => { SFX.ok(); startSolo(); };
  };
  render();
};
function myEntry(extra = {}) { return { name: save.name || 'あなた', skin: save.skin, kine: save.kine, emotes: save.emotes, ctrl: 'local', diff: 1, ...extra }; }
function cpuEntry(i, diff, used) {
  const skins = SKINS.filter(s => !used.has(s.id) && s.r <= 3); const s = pick(skins); used.add(s.id);
  const names = CPU_NAMES.filter(n => !used.has(n)); const nm = pick(names); used.add(nm);
  return { name: nm, skin: s.id, kine: pick(KINES.filter(k => k.r <= 3)).id, ctrl: 'cpu', diff, emotes: ['bow', 'biyon', 'spin', 'puru'] };
}
function startSolo() {
  const L = save.last;
  const used = new Set([save.skin]);
  let cfg;
  if (L.mode === 'boss') {
    const roster = [myEntry()]; for (let i = 0; i < L.allies; i++) roster.push(cpuEntry(i, 2, used));
    cfg = { mode: 'boss', stage: 'dojo', roster, stocks: 3, bossDiff: L.bossDiff };
    roster.forEach(r => r.team = 0);
  } else if (L.mode === 'tower') {
    cfg = { mode: 'tower', stage: 'tower', roster: [myEntry()], towerLv: L.towerLv };
  } else {
    const stage = L.stage === 'random' ? pick(BATTLE_STAGES) : L.stage;
    const roster = [myEntry()]; for (let i = 0; i < L.cpus; i++) roster.push(cpuEntry(i, L.diff, used));
    if (L.team) roster.forEach((r, i) => r.team = i % 2);
    cfg = { mode: L.mode, stage, roster, stocks: L.stocks, time: L.time, team: L.team, rndStage: L.stage === 'random' };
  }
  startMatch(cfg);
}
/* --- おめかし --- */
SCR.Dress = (el) => {
  APP.scene = 'dress'; startDressScene();
  let tab = APP.dressTab || 'skin';
  const render = () => {
    APP.dressTab = tab;
    const list = tab === 'skin' ? SKINS : tab === 'kine' ? KINES : tab === 'emote' ? EMOTES : POSES;
    const cur = tab === 'skin' ? save.skin : tab === 'kine' ? save.kine : tab === 'pose' ? save.pose : null;
    const total = list.length, have = list.filter(x => owns(tab, x.id)).length;
    el.innerHTML = h`<div class="dress-left"><div class="dress-name" id="dName"></div><div id="dSub" style="font-size:14px"></div></div>
    <div class="paper dress-panel"><div class="sheet-head"><button class="back" id="bBack">&lt;</button><div><h2 class="h-title">おめかし</h2><p class="h-sub">あつめた数 ${have} / ${total}${tab === 'emote' ? '　（えらんだ4つが試合で使える）' : ''}</p></div></div>
    <div style="padding:10px 16px 0" class="tabs">${[['skin', 'もち'], ['kine', '杵'], ['emote', 'エモート'], ['pose', '勝ちポーズ']].map(([k, n]) => `<button class="tabbtn ${tab === k ? 'on' : ''}" data-t="${k}">${n}</button>`).join('')}</div>
    <div class="sheet-body"><div class="dress-grid">${list.map(x => {
      const own = owns(tab, x.id), on = tab === 'emote' ? save.emotes.includes(x.id) : cur === x.id;
      const sw = tab === 'skin' ? `<div class="sw" style="${skinSwatch(x)}"></div>` : tab === 'kine' ? `<div class="sw k" style="${kineSwatch(x)}"></div>` : `<div class="sw" style="background:${on ? '#f2b443' : '#fff'};display:flex;align-items:center;justify-content:center;font-family:var(--fd);font-size:16px">${tab === 'emote' ? '顔' : '勝'}</div>`;
      return `<button class="ditem ${on ? 'on' : ''} ${own ? '' : 'lock'}" data-id="${x.id}"><span class="rar r${x.r}">${RARITY[x.r]}</span>${sw}<span>${own ? x.name : '？？？'}</span></button>`;
    }).join('')}</div></div></div>`;
    $('bBack').onclick = () => { SFX.back(); endDressScene(); show('Menu'); };
    onClick(el, '.tabbtn', (e, b) => { SFX.ui(); tab = b.dataset.t; render(); });
    onClick(el, '.ditem', (e, b) => {
      const id = b.dataset.id;
      if (!owns(tab, id)) { SFX.bad(); const rw = Object.entries(LV_REWARD).find(([l, r]) => r[tab] === id); const ac = ACHS.find(a => a[tab] === id); toast(rw ? `レベル${rw[0]}で手に入る` : ac ? `実績「${ac.t}」で手に入る` : 'お年玉袋から出るかも'); return; }
      SFX.ok();
      if (tab === 'skin') save.skin = id; else if (tab === 'kine') save.kine = id; else if (tab === 'pose') save.pose = id;
      else { if (save.emotes.includes(id)) { if (save.emotes.length > 1) save.emotes = save.emotes.filter(e => e !== id); } else { save.emotes.push(id); if (save.emotes.length > 4) save.emotes.shift(); } }
      writeSave(); startDressScene(); if (tab === 'emote') dressPreviewEmote(id); if (tab === 'pose') dressPreviewPose(id); render();
    });
    const sk = SKIN[save.skin]; $('dName').textContent = sk.name; $('dSub').textContent = `${RARITY[sk.r]}　杵：${KINE[save.kine].name}`;
  };
  render();
};
/* --- お年玉袋（ガチャ） --- */
const GACHA_COST = 100;
function gachaPool() {
  const reserved = new Set();
  for (const r of Object.values(LV_REWARD)) for (const k of ['skin', 'kine', 'emote', 'pose']) if (r[k]) reserved.add(k + ':' + r[k]);
  for (const a of ACHS) for (const k of ['skin', 'kine']) if (a[k]) reserved.add(k + ':' + a[k]);
  const pool = [];
  for (const [kind, list] of [['skin', SKINS], ['kine', KINES], ['emote', EMOTES], ['pose', POSES]]) for (const x of list) if (!reserved.has(kind + ':' + x.id)) pool.push({ kind, x });
  return pool;
}
function gachaRoll() {
  const r = Math.random(); const rar = r < 0.03 ? 4 : r < 0.15 ? 3 : r < 0.45 ? 2 : 1;
  let pool = gachaPool().filter(p => p.x.r === rar); if (!pool.length) pool = gachaPool();
  const notOwned = pool.filter(p => !owns(p.kind, p.x.id));
  const p = notOwned.length && Math.random() < 0.7 ? pick(notOwned) : pick(pool);
  const dup = owns(p.kind, p.x.id);
  if (dup) save.coins += 30 + rar * 10; else save.own[p.kind][p.x.id] = 1;
  save.gacha++; track('gacha'); writeSave();
  return { ...p, dup };
}
SCR.Gacha = (el) => {
  const pool = gachaPool(); const left = pool.filter(p => !owns(p.kind, p.x.id)).length;
  sheet(el, 'お年玉袋', `小判 ${GACHA_COST} 枚で1回。もっていない物が出やすい。かぶったら小判がもどる。（のこり ${left} 種類）`,
    `<div class="gacha-stage" id="gArea"><div class="pochi" id="pochi"><span class="knot"></span><span class="noshi">お年玉</span></div><div>${coinHTML(save.coins)} 枚</div></div>`,
    `<button class="btn kin" id="b1"><span class="k">1回あける</span>　${coinHTML(GACHA_COST)}</button><button class="btn shu" id="b10"><span class="k">10回</span>　${coinHTML(GACHA_COST * 9)}</button>`);
  let busy = false;
  const open = (n) => {
    if (busy) return;
    const cost = n === 1 ? GACHA_COST : GACHA_COST * 9;
    if (save.coins < cost) { SFX.bad(); toast('小判がたりません。試合やミッションでためよう'); return; }
    busy = true; save.coins -= cost; writeSave();
    const res = []; for (let i = 0; i < n; i++) res.push(gachaRoll());
    const best = Math.max(...res.map(r => r.x.r));
    const p = $('pochi'); p.classList.add('shake'); SFX.rattle(); if (best >= 3) { p.style.background = best === 4 ? '#f2b443' : '#b83fd0'; }
    setTimeout(() => { p.classList.remove('shake'); p.classList.add('burst'); SFX.gachaOpen(best); flash(best >= 3 ? 0.6 : 0.3, best === 4 ? '#ffe9a0' : '#fff'); }, best >= 3 ? 1500 : 900);
    setTimeout(() => {
      const area = $('gArea'); if (!area) return;
      const card = r => `<div class="reveal pop-in">${r.x.r >= 3 && n === 1 ? '<div class="rays"></div>' : ''}<span class="rrar r${r.x.r}">${RARITY[r.x.r]}</span>
        ${r.kind === 'skin' ? `<div class="sw" style="width:${n === 1 ? 110 : 54}px;height:${n === 1 ? 88 : 44}px;border:3px solid #2a1f1d;border-radius:50% 50% 44% 44%/60% 60% 40% 40%;${skinSwatch(r.x)}"></div>` : r.kind === 'kine' ? `<div style="width:${n === 1 ? 120 : 60}px;height:${n === 1 ? 26 : 14}px;border:3px solid #2a1f1d;border-radius:8px;${kineSwatch(r.x)}"></div>` : `<div class="stamp" style="font-size:${n === 1 ? 26 : 14}px">${r.kind === 'emote' ? '顔' : '勝'}</div>`}
        <span class="rname" style="font-size:${n === 1 ? 30 : 15}px">${r.x.name}</span><span class="rkind">${{ skin: 'もち', kine: '杵', emote: 'エモート', pose: '勝ちポーズ' }[r.kind]}${r.dup ? '　かぶり：小判 ' + (30 + r.x.r * 10) : '　NEW'}</span></div>`;
      area.innerHTML = n === 1 ? card(res[0]) : `<div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px">${res.map(card).join('')}</div>`;
      if (best >= 3) FX.confetti(CAM.look.x, CAM.look.y + 8, CAM.look.z, 60);
      busy = false;
      const b1 = $('b1'); if (b1) b1.parentNode.insertAdjacentHTML('afterbegin', '');
      setTimeout(() => { if (APP.scr === 'Gacha') { const again = document.createElement('button'); again.className = 'btn'; again.textContent = 'もう一度'; again.onclick = () => show('Gacha'); const f = el.querySelector('.sheet-foot'); if (f && !f.querySelector('.again')) { again.classList.add('again'); f.prepend(again); } } }, 200);
    }, best >= 3 ? 2000 : 1350);
  };
  $('b1').onclick = () => open(1); $('b10').onclick = () => open(10);
};
/* --- ミッション --- */
SCR.Mission = (el) => {
  ensureMissions();
  const ms = save.mis.list.map((m, i) => `<div class="mis ${m.p >= m.n ? 'done' : ''} ${m.got ? 'got' : ''}"><div class="mt">${m.t}<div class="mbar"><i style="width:${m.p / m.n * 100}%"></i></div></div><div>${m.p}/${m.n}</div>${m.got ? '<span class="tag">受取済</span>' : m.p >= m.n ? `<button class="btn small kin" data-i="${i}">受け取る ${coinHTML(m.c)}</button>` : `<span class="tag">${coinHTML(m.c)}</span>`}</div>`).join('');
  const ach = ACHS.map(a => `<div class="mis ${save.ach[a.id] ? 'done' : ''}"><div class="mt"><b>${a.t}</b>　<small style="color:var(--sub)">${a.d}</small><div class="mbar"><i style="width:${Math.min(1, (save.stats[a.k] || 0) / a.n) * 100}%"></i></div></div><div>${save.ach[a.id] ? '<span class="stamp">達成</span>' : `${Math.min(save.stats[a.k] || 0, a.n)}/${a.n}`}</div><span class="tag">${coinHTML(a.c)}${a.skin ? '＋' + SKIN[a.skin].name : a.kine ? '＋' + KINE[a.kine].name : ''}</span></div>`).join('');
  sheet(el, 'ミッション', '毎日3つ入れかわる。達成したら受け取ろう', `<div class="sec-h">今日のミッション</div>${ms}<div class="sec-h">実績</div>${ach}`);
  onClick(el, '[data-i]', (e, b) => { const m = save.mis.list[+b.dataset.i]; if (m.got) return; m.got = 1; addCoins(m.c); addXP(40); SFX.coin(); SFX.ok(); show('Mission'); });
};
/* --- せってい --- */
SCR.Settings = (el) => {
  const o = save.opt;
  const seg = (k, opts) => `<div class="seg" data-k="${k}">${opts.map(([v, n]) => `<button data-v="${v}" class="${String(o[k]) === String(v) ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  sheet(el, 'せってい', '', `
    <div class="opt-row"><label>音量</label><input type="range" class="slider" id="sVol" min="0" max="1" step="0.05" value="${o.vol}"></div>
    <div class="opt-row"><label>BGM</label><input type="range" class="slider" id="sBgm" min="0" max="1" step="0.05" value="${o.bgm}"></div>
    <div class="opt-row"><label>画質</label>${seg('quality', [['auto', 'おまかせ'], ['low', '軽い'], ['mid', 'ふつう'], ['high', 'きれい']])}</div>
    <div class="opt-row"><label>画面のゆれ</label>${seg('shake', [[0, 'なし'], [0.5, '弱'], [1, 'ふつう']])}</div>
    <div class="opt-row"><label>タッチ操作</label>${seg('touch', [['auto', 'おまかせ'], ['on', 'いつも表示'], ['off', '表示しない']])}</div>
    <div class="sec-h">セーブ</div>
    <p class="mode-desc">${HAS_GAS ? `あなたのセーブコードは <b style="font-family:var(--fd);font-size:22px;letter-spacing:.15em;color:var(--sumi)">${save.code || '未発行'}</b>　このコードはずっと変わりません。5分ごとに自動で保存されます。${cloud.lastAt ? '<br>最後に保存：' + new Date(cloud.lastAt).toLocaleTimeString() : ''}` : 'この版は端末の中にだけ保存されます。セーブコードはGAS版で使えます。'}</p>
    <div class="row">${HAS_GAS ? '<button class="btn small kin" id="bSave">今すぐセーブ</button><button class="btn small" id="bLoadOther">別のコードを読みこむ</button>' : ''}<button class="btn small" id="bReset">データをはじめから</button></div>
    <div class="msg" id="setMsg"></div>`);
  $('sVol').oninput = e => { o.vol = +e.target.value; auVolume(); writeSave(); };
  $('sBgm').oninput = e => { o.bgm = +e.target.value; auVolume(); writeSave(); };
  onClick(el, '.seg button', (e, b) => { SFX.ui(); const k = b.parentNode.dataset.k; o[k] = k === 'shake' ? +b.dataset.v : b.dataset.v; writeSave(); if (k === 'quality') applyQuality(); show('Settings'); });
  if ($('bSave')) { let busy = false; $('bSave').onclick = async () => { if (busy) return; busy = true; $('bSave').disabled = true; await cloudSave(true); busy = false; if (APP.scr === 'Settings') show('Settings'); }; }
  if ($('bLoadOther')) $('bLoadOther').onclick = () => { if (confirm('いまのデータは、このセーブコードのまま残ります。別のコードのデータに切りかえますか？')) { cloudSave(false); show('Start'); } };
  $('bReset').onclick = () => {
    if (!confirm('レベル・小判・着せかえをすべて最初にもどします。よろしいですか？' + (save.code ? `\n（セーブコード ${save.code} はそのまま使います）` : ''))) return;
    const code = save.code, name = save.name; save = defSave(); save.code = code; save.name = name; writeSave(); if (code) cloudSave(true); show('Menu');
  };
};
SCR.Credits = (el) => {
  sheet(el, 'クレジット', '', `<div class="credits">
    <div class="cr-big"><b>TOTAM</b>.GAMES</div>
    <div>企画・制作・ゲームデザイン</div><div class="cr-big" style="font-size:34px">tortam</div>
    <div class="sec-h" style="justify-content:center">つかったもの</div>
    <div>3D描画：three.js（MIT License）</div><div>フォント：Dela Gothic One・Zen Maru Gothic（SIL Open Font License）</div><div>音楽と効果音：すべてゲーム内で合成</div>
    <div style="margin-top:14px;color:var(--sub)">びよもち！ ver ${VERSION}　© TOTAM.GAMES</div></div>`);
};
SCR.Help = (el) => {
  sheet(el, '遊び方', '相手を場外へふっとばそう。ダメージ％が高いほど よく飛ぶ', `
  <div class="sec-h">そうさ</div>
  <div class="help-keys">
    <span><span class="key">W</span><span class="key">A</span><span class="key">S</span><span class="key">D</span> / スティック</span><span>いどう</span>
    <span><span class="key">J</span> / 左クリック / 「つく」</span><span>杵でつく。れんだで3連撃、長押しで力ため「大つき」。空中で長押しは「ぺったん落とし」</span>
    <span><span class="key">K</span> / 右クリック / 「びよーん」</span><span>腕をのばす。相手に当たると引きよせ、門松や海老天にくっつく。くっついたまま地上で長押し、または引っぱって離すとスリングショット</span>
    <span><span class="key">スペース</span> / 「ジャンプ」</span><span>ジャンプ（空中でもう1回）。壁にはりついている時はかべジャンプ</span>
    <span><span class="key">1</span>〜<span class="key">4</span> / 「顔」</span><span>エモート</span>
    <span><span class="key">P</span> / <span class="key">Esc</span></span><span>一時停止</span>
  </div>
  <div class="sec-h">もちのわざ</div>
  <p class="mode-desc">・黄金の臼の上で「つく」と餅つき。輪がちぢんで白い円に重なった瞬間に「つく」で大成功。8回つくと巨大化して、重くて強くなる。<br>
  ・場外に飛ばされても、壁や崖、門松にふれるとペタッとはりつく。ジャンプか「びよーん」でもどろう。空中の「びよーん」はステージのふちをつかめる。<br>
  ・七輪の近くにいると焼きもちに。攻撃が強くなるけど、焼きすぎると破裂！</p>
  <div class="sec-h">トッピング</div>
  <div>${Object.values(TOPS).map(t => `<div class="opt-row"><span class="tag" style="background:${t.css};color:${['あんこ', '黒蜜', '磯辺焼き'].includes(t.name) ? '#fff' : '#2a1f1d'}">${t.k}</span><b style="min-width:6em">${t.name}</b><span style="font-size:13px">${t.desc}</span></div>`).join('')}</div>`);
};
/* --- 一時停止 --- */
SCR.Pause = (el) => {
  el.classList.add('dim');
  el.innerHTML = `<div class="sheet paper pause-box"><h2 class="h-title" style="text-align:center">ひと休み</h2>
    <button class="btn shu wide" id="pRes"><span class="k">つづける</span></button>
    ${NET.on ? '' : '<button class="btn wide" id="pRe">やりなおす</button>'}
    <button class="btn wide" id="pHelp">遊び方</button>
    <button class="btn wide" id="pQuit">${NET.on ? '部屋から出る' : 'メニューにもどる'}</button></div>`;
  $('pRes').onclick = () => { SFX.ok(); resume(); };
  if ($('pRe')) $('pRe').onclick = () => { SFX.ok(); APP.paused = false; startMatch(APP.lastCfg); };
  $('pHelp').onclick = () => { show('Help'); $('bBack').onclick = () => show('Pause'); };
  $('pQuit').onclick = () => { SFX.back(); APP.paused = false; if (NET.on) netLeave(); quitToMenu(); };
};
function pause() { if (APP.scene !== 'match' || !MATCH || MATCH.over) return; APP.paused = !NET.on; show('Pause'); clearPressed(); }
function resume() { APP.paused = false; show(null); clearPressed(); }
function quitToMenu() { if (MATCH) { MATCH.dispose(); } hudClear(); APP.scene = 'menu'; inputGame = () => false; show('Menu'); }

/* --- 試合を始める --- */
function startMatch(cfg) {
  APP.lastCfg = cfg; APP.paused = false;
  if (MATCH) MATCH.dispose();
  NETQ.on = NET.on && NET.role === 'host';
  const m = new Match(cfg);
  hudBuild(); show(null);
  APP.scene = 'match'; inputGame = () => APP.scene === 'match' && !APP.paused && !APP.scr; updateTouchVisible();
  bgmPlay(STAGES[cfg.stage].bgm); BGM.speed = 1;
  if (!m.demo && cfg.mode !== 'tower') { setTimeout(() => { if (MATCH === m) { announce('3', '', 800); SFX.count(); } }, 300); setTimeout(() => { if (MATCH === m) { announce('2', '', 800); SFX.count(); } }, 1300); setTimeout(() => { if (MATCH === m) { announce('1', '', 800); SFX.count(); } }, 2300); }
  if (cfg.mode === 'tower') { m.countT = 1.2; announce(TOWER_LV[cfg.towerLv].name + '　' + TOWER_LV[cfg.towerLv].h + 'm', 'てっぺんの橙をめざせ', 1400); }
  if (cfg.mode === 'boss') announce('巨大だるま餅', BOSS_DIFFS[cfg.bossDiff] + '　あらわる', 2200);
  clearPressed();
}
function ensureDemo() {
  if (MATCH && (MATCH.demo || APP.scene === 'result')) { if (MATCH.demo) return; }
  if (MATCH && !MATCH.demo) MATCH.dispose();
  hudClear();
  const used = new Set(); const roster = [];
  for (let i = 0; i < 4; i++) roster.push(cpuEntry(i, 2, used));
  const m = new Match({ demo: true, mode: 'stock', stage: pick(BATTLE_STAGES), roster, stocks: 99 });
  m.state = 'play';
  inputGame = () => false; updateTouchVisible();
}
/* おめかし用の部屋 */
function startDressScene() {
  if (MATCH && !MATCH.dress) { MATCH.dispose(); }
  if (MATCH && MATCH.dress) { MATCH.fighters[0].vis.dispose(); MATCH.fighters[0] = new Fighter({ id: 0, slot: 0, name: save.name, skin: save.skin, kine: save.kine, emotes: save.emotes, ctrl: 'idle' }); MATCH.fighters[0].spawnAt(0, 0, 4); MATCH.fighters[0].inv = 0; MATCH.fighters[0].st = 'idle'; MATCH.fighters[0].onGround = true; MATCH.fighters[0].face = 0.4; return; }
  hudClear();
  const m = new Match({ mode: 'stock', stage: 'dojo', roster: [{ name: save.name, skin: save.skin, kine: save.kine, emotes: save.emotes, ctrl: 'idle' }], stocks: 99 });
  hemi.color.set(0xfff8f0); hemi.groundColor.set(0x8a8090); sun.color.set(0xffffff);
  m.dress = true; m.state = 'play'; m.fighters[0].p.set(0, 0, 4); m.fighters[0].face = 0.4; m.fighters[0].onGround = true;
  CAM.mode = 'dress';
}
function endDressScene() { if (MATCH && MATCH.dress) { MATCH.dispose(); } ensureDemo(); }
function dressPreviewEmote(id) { if (MATCH && MATCH.dress) { const f = MATCH.fighters[0]; f.emote = id; f.emoteT = 0; showBubble(f, EMOTE[id].say); SFX.emote(); } }
function dressPreviewPose(id) { if (MATCH && MATCH.dress) { const f = MATCH.fighters[0]; f.resultPose = id; f.poseT = 0; } }

/* --- 結果 --- */
function showResult() {
  const M0 = MATCH; if (!M0) return;
  APP.scene = 'result'; inputGame = () => false; updateTouchVisible();
  hudClear();
  const rank = M0.ranking();
  const me = M0.local;
  let title = '', sub = '', win = false;
  if (M0.mode === 'tower') { title = '登頂！'; sub = fmtTime(M0.towerT); win = true; }
  else if (M0.mode === 'boss') { win = M0.bossWin; title = win ? '討伐成功！' : 'まけちゃった…'; sub = fmtTime(M0.time, false); }
  else if (M0.cfg.team) { const t = rank[0].team; title = TEAM_NAME[t] + 'の勝ち！'; win = me && me.team === t; }
  else { title = rank[0].name + ' の勝ち！'; win = me && rank[0] === me; }
  // 勝者を目立たせる
  M0.winnerF = M0.mode === 'boss' || M0.mode === 'tower' ? me : rank[0];
  if (M0.winnerF) { const w = M0.winnerF; if (M0.mode !== 'tower' || w.dead || !w.alive) { w.alive = true; w.dead = false; const sp = STAGE.spawns[0]; w.spawnAt(sp[0], sp[1] + 0.05, sp[2]); w.inv = 0; w.onGround = true; w.face = 0; w.poseT = 0; } w.resultPose = w === me || !me ? save.pose : pick(POSES).id; if (w.ctrl !== 'local') w.resultPose = pick(['jump', 'kineup', 'spin', 'bow']); w.poseT = 0; w.st = 'idle'; w.atk = null; w.arm.st = 'none'; w.hitstun = 0; w.v.set(0, 0, 0); w.face = 0; }
  for (const f of M0.fighters) if (f !== M0.winnerF) f.vis.body.visible = false;
  CAM.mode = 'result';
  win ? SFX.fanfare() : SFX.lose();
  if (win) for (let i = 0; i < 4; i++) setTimeout(() => FX.confetti(CAM.look.x + rand(-3, 3), CAM.look.y + 6, CAM.look.z, 40), i * 400);
  // ごほうび
  let coins = 0, xp = 0; const lines = [];
  if (me && !M0.demo) {
    track('match');
    if (M0.mode === 'stock' || M0.mode === 'score') {
      const place = rank.indexOf(me) + 1;
      coins = 25 + [0, 90, 45, 25, 10][place] + me.ms.kos * 12 + (M0.cfg.team && win ? 40 : 0); coins = Math.round(coins * (1 + 0.25 * (M0.cfg.roster[1] ? M0.cfg.roster[1].diff : 1)) * (NET.on ? 1.3 : 1));
      xp = 45 + me.ms.kos * 10 + (win ? 50 : 0);
      lines.push(['順位', place + '位'], ['ふっとばし', me.ms.kos + '回']);
      if (win) track('win'); if (NET.on) track('online');
    } else if (M0.mode === 'boss') {
      coins = win ? [220, 360, 560][M0.cfg.bossDiff] : 40; xp = win ? 160 + M0.cfg.bossDiff * 80 : 40;
      lines.push(['与えたダメージ', Math.round(me.ms.dealt)]);
      if (win) { track('boss'); track('boss' + M0.cfg.bossDiff); const b = save.best.boss; if (!b[M0.cfg.bossDiff] || M0.time < b[M0.cfg.bossDiff]) { b[M0.cfg.bossDiff] = M0.time; lines.push(['ベスト更新', fmtTime(M0.time, false)]); } }
    } else if (M0.mode === 'tower') {
      const lv = TOWER_LV[M0.cfg.towerLv], t = M0.towerT; const md = t <= lv.medal[0] ? 3 : t <= lv.medal[1] ? 2 : t <= lv.medal[2] ? 1 : 0;
      coins = 120 + lv.id * 80 + md * 60; xp = 120 + lv.id * 60;
      lines.push(['タイム', fmtTime(t)], ['メダル', ['なし', '銅', '銀', '金'][md]]);
      track('tower'); track('tower' + lv.id);
      const b = save.best.tower; if (!b[lv.id] || t < b[lv.id]) { b[lv.id] = t; lines.push(['ベスト更新', '']); }
    }
    addCoins(coins); addXP(xp);
  }
  const awards = [];
  if (M0.mode === 'stock' || M0.mode === 'score') {
    const by = (k) => M0.fighters.slice().sort((a, b) => b.ms[k] - a.ms[k])[0];
    const a1 = by('kos'); if (a1.ms.kos) awards.push(['ふっとばし王', a1.name]);
    const a2 = by('sling'); if (a2.ms.sling) awards.push(['パチンコ名人', a2.name]);
    const a3 = by('greats'); if (a3.ms.greats) awards.push(['餅つき名人', a3.name]);
    const a4 = by('maxKB'); if (a4.ms.maxKB > 20) awards.push(['ホームラン', a4.name]);
    const a5 = by('wall'); if (a5.ms.wall >= 3) awards.push(['ペタペタ職人', a5.name]);
  }
  show('Result', { title, sub, rank, coins, xp, lines, awards, win });
}
SCR.Result = (el, R0) => {
  const M0 = MATCH;
  const ranks = M0.mode === 'tower' ? '' : R0.rank.map((f, i) => `<div class="rank ${i === 0 ? 'first' : ''}"><span class="no">${M0.mode === 'boss' ? '' : i + 1}</span><span class="pc" style="${skinSwatch(f.skin)}"></span><span class="nm">${esc(f.name)}${f.ctrl === 'local' ? '（あなた）' : ''}</span><span>${M0.mode === 'score' ? (f.score > 0 ? '+' : '') + f.score + '点' : M0.mode === 'boss' ? Math.round(f.ms.dealt) + 'ダメ' : 'KO ' + f.ms.kos}</span></div>`).join('');
  const lvUp = pending.lvups.length ? `<div class="lvup">レベルアップ！　Lv ${save.lvl}</div>` : '';
  const unl = pending.unlocks.map(u => `<div class="reward-line"><span>NEW ${({ skin: 'もち', kine: '杵', emote: 'エモート', pose: 'ポーズ' })[u.kind]}</span><b>${itemName(u.kind, u.id)}</b></div>`).join('');
  pending.lvups = []; pending.unlocks = [];
  el.innerHTML = h`<div class="res-left"><div class="res-win">${esc(R0.title)}${R0.sub ? `<small>${R0.sub}</small>` : ''}</div></div>
  <div class="paper res-panel"><div class="sheet-body">
    ${ranks}
    ${R0.awards.length ? `<div class="sec-h">表彰</div>${R0.awards.map(a => `<span class="award"><b>${a[0]}</b>${esc(a[1])}</span>`).join('')}` : ''}
    ${R0.lines.map(l => `<div class="reward-line"><span>${l[0]}</span><b>${l[1]}</b></div>`).join('')}
    <div class="sec-h">ごほうび</div>
    <div class="reward-line"><span>小判</span><b id="rCoin">${coinHTML(0)}</b></div>
    <div class="reward-line"><span>経験値</span><b>+${R0.xp}</b></div>
    <div class="xpbar" style="width:100%;height:14px"><i style="width:${save.xp / xpNeed(save.lvl) * 100}%;transition:width 1s .3s"></i></div>
    ${lvUp}${unl}
  </div><div class="sheet-foot">${NET.on ? (NET.role === 'host' ? '<button class="btn shu" id="rLobby"><span class="k">ロビーへ</span></button>' : '<span class="h-sub">ホストがロビーに戻るのを待っています…</span>') : '<button class="btn shu" id="rAgain"><span class="k">もう一回</span></button>'}<button class="btn" id="rMenu">${NET.on ? '部屋から出る' : 'メニュー'}</button></div></div>`;
  // 小判のカウントアップ
  let c = 0; const target = R0.coins; const t0 = now();
  const tick = () => { const k = Math.min(1, (now() - t0) / 1100); const v = Math.round(target * k); if (v !== c) { c = v; const e = $('rCoin'); if (!e) return; e.innerHTML = coinHTML(v); if (v % 3 === 0) SFX.coin(); } if (k < 1) requestAnimationFrame(tick); };
  setTimeout(tick, 400);
  if ($('rAgain')) $('rAgain').onclick = () => { SFX.ok(); const cfg = APP.lastCfg; if (cfg.rndStage) cfg.stage = pick(BATTLE_STAGES); startMatch(cfg); };
  if ($('rLobby')) $('rLobby').onclick = () => { SFX.ok(); netBackToLobby(); };
  $('rMenu').onclick = () => { SFX.back(); if (NET.on) netLeave(); quitToMenu(); };
};
