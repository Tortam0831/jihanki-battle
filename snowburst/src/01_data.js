/* ===================================================================
   data: weapons / items / classes / cosmetics / progression
   =================================================================== */
const GAME_TITLE = 'SNOWBURST';
const GAME_SUB = 'スノーバースト  雪合戦バトルロイヤル';
const GAME_VER = '1.0.0';
const STUDIO = 'TOTAM.GAMES';
const AUTHOR = 'tortam';

const RARITY = [
  { key: 'common', name: 'コモン', color: '#c9d3dc', hex: 0xc9d3dc, dmg: 1.00, rel: 1.00 },
  { key: 'uncommon', name: 'アンコモン', color: '#5fdc78', hex: 0x5fdc78, dmg: 1.07, rel: 0.96 },
  { key: 'rare', name: 'レア', color: '#3fb0ff', hex: 0x3fb0ff, dmg: 1.14, rel: 0.92 },
  { key: 'epic', name: 'エピック', color: '#bb72ff', hex: 0xbb72ff, dmg: 1.22, rel: 0.88 },
  { key: 'legendary', name: 'レジェンダリー', color: '#ffb52e', hex: 0xffb52e, dmg: 1.31, rel: 0.83 },
  { key: 'mythic', name: 'ミシック', color: '#ff4f86', hex: 0xff4f86, dmg: 1.42, rel: 0.76 },
];

/* ammo types */
const AMMO = {
  snow: { name: '雪弾', color: '#e9f6ff', pick: 30, max: 360 },
  ice: { name: '氷弾', color: '#7fd8ff', pick: 10, max: 60 },
  bomb: { name: '雪爆弾', color: '#ff8a5c', pick: 3, max: 18 },
  mat: { name: '雪ブロック', color: '#cfe6ff', pick: 30, max: 500 },
};

/* weapons. dmg = base (common), rate = shots/sec, spread = degrees (hip), ads = degrees when aiming */
const WEAPONS = {
  pistol: { name: 'フロスト・ピストル', short: 'ピストル', ammo: 'snow', dmg: 23, head: 1.75, rate: 4.6, auto: false, mag: 12, reload: 1.2, speed: 125, grav: 5, spread: 1.6, ads: 0.55, bloom: 0.7, recoil: 1.2, fall: [35, 80, 0.6], zoom: 1.25, move: 1.0, size: 0.13, rar: [0, 2], w: 7 },
  ar: { name: 'スノーボール・アサルトライフル', short: 'アサルト', ammo: 'snow', dmg: 24, head: 1.6, rate: 8.5, auto: true, mag: 30, reload: 2.0, speed: 140, grav: 4, spread: 2.2, ads: 0.45, bloom: 0.32, recoil: 0.75, fall: [60, 140, 0.65], zoom: 1.5, move: 0.96, size: 0.15, rar: [0, 5], w: 10 },
  smg: { name: 'キャンディケイン・SMG', short: 'SMG', ammo: 'snow', dmg: 16, head: 1.5, rate: 14, auto: true, mag: 32, reload: 1.7, speed: 120, grav: 6, spread: 3.1, ads: 1.5, bloom: 0.22, recoil: 0.45, fall: [22, 55, 0.55], zoom: 1.3, move: 1.05, size: 0.13, rar: [0, 4], w: 8 },
  shotgun: { name: 'スノーマン・ショットガン', short: 'ショットガン', ammo: 'snow', ammoCost: 1, dmg: 10.5, pellets: 10, head: 1.6, rate: 1.15, auto: false, mag: 5, reload: 3.4, speed: 100, grav: 9, spread: 7.2, ads: 5.4, bloom: 0, recoil: 3.6, fall: [9, 28, 0.25], zoom: 1.2, move: 1.0, size: 0.12, rar: [1, 4], w: 8 },
  dmr: { name: 'つらら・マークスマン', short: 'マークスマン', ammo: 'ice', dmg: 45, head: 1.8, rate: 3.0, auto: false, mag: 10, reload: 2.3, speed: 240, grav: 3, spread: 1.4, ads: 0.08, bloom: 0.8, recoil: 2.4, fall: [120, 260, 0.8], zoom: 2.4, move: 0.95, size: 0.16, rar: [1, 5], w: 5 },
  sniper: { name: 'アイスシャード・スナイパー', short: 'スナイパー', ammo: 'ice', dmg: 110, head: 2.0, rate: 0.62, auto: false, mag: 4, reload: 2.9, speed: 360, grav: 3.5, spread: 5, ads: 0, bloom: 0, recoil: 6.5, fall: [400, 600, 1], zoom: 4.8, scope: true, move: 0.9, size: 0.2, rar: [2, 5], w: 3 },
  minigun: { name: 'ブリザード・ミニガン', short: 'ミニガン', ammo: 'snow', dmg: 13, head: 1.4, rate: 20, auto: true, mag: 0, heat: true, spin: 0.42, reload: 0, speed: 130, grav: 5, spread: 3.8, ads: 2.6, bloom: 0, recoil: 0.3, fall: [40, 90, 0.6], zoom: 1.2, move: 0.74, size: 0.14, rar: [3, 5], w: 2 },
  torch: { name: 'ホットココア・トーチ', short: 'トーチ', ammo: null, dmg: 7, head: 1.0, rate: 16, auto: true, mag: 0, heat: true, heatRate: 0.016, reload: 0, speed: 26, grav: -2, spread: 9, ads: 7, bloom: 0, recoil: 0.1, fall: [9, 12, 0.3], zoom: 1.1, move: 1.0, size: 0.3, fire: true, life: 0.42, buildMult: 6, rar: [2, 4], w: 3 },
  launcher: { name: 'スノーランチャー', short: 'ランチャー', ammo: 'bomb', dmg: 88, splash: 5.8, rate: 0.95, auto: false, mag: 2, reload: 3.0, speed: 55, grav: 15, spread: 0.8, ads: 0.3, bloom: 0, recoil: 5, fall: [999, 999, 1], zoom: 1.3, move: 0.88, size: 0.42, explosive: true, rar: [3, 5], w: 2 },
};
const WEAPON_KEYS = Object.keys(WEAPONS);

/* items (non weapon) */
const ITEMS = {
  grenade: { name: 'プレゼント爆弾', kind: 'throw', stack: 6, color: '#ff5d6c', desc: '爆発で周囲にダメージ＋ふっとばし', w: 8 },
  freeze: { name: '氷結グレネード', kind: 'throw', stack: 4, color: '#7fe0ff', desc: '地面を凍らせ、中の敵を一時凍結', w: 5 },
  smoke: { name: 'スモーク吹雪ボム', kind: 'throw', stack: 4, color: '#e8f0ff', desc: '濃い雪煙で視界をふさぐ', w: 4 },
  firework: { name: '花火ボム', kind: 'throw', stack: 4, color: '#ffb03a', desc: '炎の花火。雪の壁やかまくらを一瞬で溶かし、凍結も解かす', w: 4 },
  decoy: { name: 'デコイ雪だるま', kind: 'throw', stack: 3, color: '#ffffff', desc: '偽の足音と射撃音で敵を惑わす', w: 3 },
  cocoa: { name: 'ホットココア', kind: 'heal', stack: 3, hp: 50, temp: 45, time: 2.6, color: '#a0683c', desc: 'HP+50 体温+45', w: 6 },
  cookie: { name: 'ジンジャークッキー', kind: 'heal', stack: 10, hp: 15, temp: 20, time: 1.0, color: '#d28a4a', desc: 'HP+15 体温+20（すぐ食べられる）', w: 9 },
  scarf: { name: '防寒マフラー', kind: 'shield', stack: 3, sh: 50, time: 2.6, color: '#4fb6ff', desc: 'シールド+50', w: 6 },
  jacket: { name: 'ダウンジャケット', kind: 'shield', stack: 1, sh: 100, time: 4.2, color: '#5a7dff', desc: 'シールド+100', w: 2 },
  warmer: { name: 'カイロ', kind: 'temp', stack: 4, temp: 100, time: 0.8, color: '#ff9a3c', desc: '体温を全回復＋30秒冷えにくい', w: 4 },
  board: { name: 'スノーボード', kind: 'board', stack: 1, color: '#ffd23f', desc: '斜面を高速で滑走。もう一度使うと降りる', w: 3 },
};
const ITEM_KEYS = Object.keys(ITEMS);

/* snow picked up from the ground changes the next shots depending on where it was scooped */
const AMMO_MODS = {
  normal: { name: 'ふつうの雪', color: '#ffffff', desc: '' },
  ice: { name: '氷弾', color: '#7fe0ff', desc: '氷の上ですくった雪。ダメージ+15%、凍結ゲージを大きく上げる' },
  powder: { name: '雪煙弾', color: '#d9e6ff', desc: '山の粉雪。着弾点に小さな雪煙が広がり、相手の視界をふさぐ' },
};
/* build pieces */
const BUILDS = {
  wall: { name: '雪の壁', cost: 20, hp: 220 },
  kamakura: { name: 'かまくら', cost: 45, hp: 420 },
  pad: { name: '氷のジャンプ台', cost: 25, hp: 120 },
};

/* classes */
const CLASSES = {
  elf: {
    name: '偵察エルフ', en: 'SCOUT ELF', color: '#45c46a', hp: 100, speed: 1.08, role: '索敵・機動',
    passive: '足音が小さく、移動速度+8%',
    skill: { name: 'ソナー・スキャン', cd: 22, desc: '周囲60mの敵を4秒間かべ越しに表示' },
    ult: { name: 'ホーリーナイト・サーチ', charge: 110, desc: '120mの敵を8秒表示＋自分とチームが加速' },
  },
  santa: {
    name: '重装サンタ', en: 'HEAVY SANTA', color: '#e8424e', hp: 125, speed: 0.95, role: '防御・耐久',
    passive: '最大HP125、ふっとばしに強い',
    skill: { name: 'スノーバリア', cd: 28, desc: '雪玉を防ぐ大きな雪のバリアを前方に展開' },
    ult: { name: 'ギフト・ストライク', charge: 130, desc: '狙った場所にプレゼント爆弾の雨を降らせる' },
  },
  witch: {
    name: '氷の魔女', en: 'ICE WITCH', color: '#7a6cff', hp: 100, speed: 1.0, role: '妨害・制圧',
    passive: '凍結とすべりが効かない。命中した敵を少し遅くする',
    skill: { name: '凍結トラップ', cd: 14, desc: '踏んだ敵を凍らせて位置をさらすトラップを設置（最大3）' },
    ult: { name: 'ブリザード・ドメイン', charge: 120, desc: '広い範囲を吹雪で包み、敵を大きく減速＋継続ダメージ' },
  },
  reindeer: {
    name: 'トナカイランナー', en: 'REINDEER RUNNER', color: '#c0773a', hp: 100, speed: 1.04, role: '突撃・移動',
    passive: '二段ジャンプができる',
    skill: { name: 'グラップルフック', cd: 9, desc: 'フックを撃ちこんで一気に移動' },
    ult: { name: 'スタンピード', charge: 100, desc: '6秒間超高速。ぶつかった敵をはね飛ばす' },
  },
  mech: {
    name: 'メカニック', en: 'MECHANIC', color: '#f2a72c', hp: 100, speed: 1.0, role: '建築・設置',
    passive: '建築コスト半分、建築物のHP+50%',
    skill: { name: '雪玉タレット', cd: 32, desc: '近づく敵を自動で撃つタレットを設置' },
    ult: { name: 'スノーフォートレス', charge: 120, desc: '周囲に雪の要塞と強化タレットを一瞬で建てる' },
  },
  medic: {
    name: 'メディック', en: 'MEDIC', color: '#3fd6c8', hp: 100, speed: 1.0, role: '回復・支援',
    passive: '蘇生が2倍速、回復アイテムの使用が30%速い',
    skill: { name: '回復オーラ', cd: 24, desc: '周囲の味方と自分を6秒間回復' },
    ult: { name: 'ホットスプリング', charge: 115, desc: '温泉を湧かせ、中にいる味方を大回復＋シールド回復' },
  },
};
const CLASS_KEYS = Object.keys(CLASSES);

/* modes */
const MODES = {
  solo: { name: 'バトルロイヤル ソロ', short: 'ソロ', team: 1, players: 24, br: true, desc: '24人で最後の1人になるまで戦う' },
  duo: { name: 'バトルロイヤル デュオ', short: 'デュオ', team: 2, players: 24, br: true, desc: '2人1組 × 12チーム' },
  squad: { name: 'バトルロイヤル スクワッド', short: 'スクワッド', team: 4, players: 24, br: true, desc: '4人1組 × 6チーム' },
  ranked: { name: 'ランクマッチ（ソロ）', short: 'ランク', team: 1, players: 24, br: true, ranked: true, desc: '順位とキルでランクポイントを競う' },
  tdm: { name: 'チームデスマッチ 5vs5', short: 'TDM', team: 5, players: 10, br: false, desc: 'リスポーンあり。先に40キルしたチームの勝ち' },
  zone: { name: '陣取りバトル 5vs5', short: '陣取り', team: 5, players: 10, br: false, desc: '3つの拠点を奪い合い、先に1000ポイント' },
  yeti: { name: '巨大イエティ討伐レイド', short: 'レイド', team: 6, players: 6, br: false, pve: true, desc: '6人で協力して雪山の主を倒す' },
};

/* ---------- cosmetics ---------- */
const OUTFITS = [
  // id, class, name, colors: body/accent/hat/trim, rarity, price(coins) / 'bp' / 'rank'
  { id: 'elf0', c: 'elf', name: 'もみの木グリーン', col: ['#3fae5a', '#e8424e', '#2f8f47', '#fff4d6'], r: 0 },
  { id: 'elf1', c: 'elf', name: 'スノーホワイト', col: ['#f4f8ff', '#7fc6ff', '#dfe9f7', '#b7dcff'], r: 2, price: 900 },
  { id: 'elf2', c: 'elf', name: 'ミッドナイト', col: ['#283a6b', '#ffd23f', '#1d2a50', '#ffe89a'], r: 3, bp: 12 },
  { id: 'elf3', c: 'elf', name: 'ゴールドリーフ', col: ['#e0b13a', '#7a3d14', '#c99520', '#fff1b8'], r: 4, rank: 3 },
  { id: 'santa0', c: 'santa', name: 'クラシックレッド', col: ['#e23b47', '#ffffff', '#d12e3a', '#2b2b2b'], r: 0 },
  { id: 'santa1', c: 'santa', name: 'ブリザードブルー', col: ['#2f7de0', '#e8f6ff', '#2466bd', '#c9e9ff'], r: 2, price: 900 },
  { id: 'santa2', c: 'santa', name: 'ブラックサンタ', col: ['#26232b', '#ff4f6a', '#1c1a20', '#ff9aa8'], r: 4, bp: 30 },
  { id: 'santa3', c: 'santa', name: 'オーロラサンタ', col: ['#41d6b5', '#c38bff', '#2fb898', '#ffffff'], r: 5, bp: 50 },
  { id: 'witch0', c: 'witch', name: 'アイスバイオレット', col: ['#6a5cf0', '#a9e8ff', '#4b3fbf', '#e6f6ff'], r: 0 },
  { id: 'witch1', c: 'witch', name: 'クリスタルローズ', col: ['#f06aa8', '#ffe1f0', '#c74a85', '#ffffff'], r: 2, price: 900 },
  { id: 'witch2', c: 'witch', name: 'ダイヤモンドダスト', col: ['#d9f2ff', '#5fb7ff', '#b3dcf5', '#ffffff'], r: 3, bp: 20 },
  { id: 'witch3', c: 'witch', name: 'ノーザンライト', col: ['#1c3c4f', '#59ffc8', '#12293a', '#b4ffe8'], r: 4, price: 2400 },
  { id: 'reindeer0', c: 'reindeer', name: 'ブラウンラン', col: ['#b8733b', '#e8424e', '#8a5226', '#fff4d6'], r: 0 },
  { id: 'reindeer1', c: 'reindeer', name: 'ルドルフレッド', col: ['#a5402f', '#ffd23f', '#7a2b20', '#ffffff'], r: 2, bp: 6 },
  { id: 'reindeer2', c: 'reindeer', name: 'スノートレイル', col: ['#e9edf4', '#3fa9ff', '#cfd6e2', '#ffffff'], r: 3, price: 1500 },
  { id: 'reindeer3', c: 'reindeer', name: 'スターライト', col: ['#2a2463', '#ffe14d', '#1c1747', '#fff6b0'], r: 4, bp: 40 },
  { id: 'mech0', c: 'mech', name: 'ワークショップ', col: ['#f2a72c', '#3d4a5c', '#2f6fd6', '#ffe2a8'], r: 0 },
  { id: 'mech1', c: 'mech', name: 'アイアンフロスト', col: ['#7d8fa6', '#ff6a3d', '#5b6b80', '#e8eef7'], r: 2, price: 900 },
  { id: 'mech2', c: 'mech', name: 'キャンディギア', col: ['#ff6f9a', '#ffffff', '#e8487a', '#fff0f5'], r: 3, bp: 26 },
  { id: 'mech3', c: 'mech', name: 'ゴールドボルト', col: ['#d8a931', '#222831', '#b88a1a', '#fff0b0'], r: 4, rank: 5 },
  { id: 'medic0', c: 'medic', name: 'ミントケア', col: ['#3fd6c8', '#ffffff', '#2bb3a6', '#e8fffb'], r: 0 },
  { id: 'medic1', c: 'medic', name: 'ストロベリーミルク', col: ['#ff9ab8', '#ffffff', '#ff7aa2', '#fff0f5'], r: 2, price: 900 },
  { id: 'medic2', c: 'medic', name: 'ホワイトエンジェル', col: ['#ffffff', '#ffd23f', '#e8eef7', '#fff6c8'], r: 3, bp: 16 },
  { id: 'medic3', c: 'medic', name: 'ナイトナース', col: ['#2d2f4a', '#5ff0d0', '#1e2036', '#b8fff0'], r: 4, price: 2400 },
];
const WSKINS = [
  { id: 'ws0', name: 'スタンダード', a: null, b: null, r: 0 },
  { id: 'ws1', name: 'キャンディストライプ', a: '#ffffff', b: '#ff3d55', r: 1, price: 500 },
  { id: 'ws2', name: 'ジンジャーブレッド', a: '#b66a35', b: '#fff2e0', r: 2, bp: 4 },
  { id: 'ws3', name: 'ミントアイス', a: '#9ff5dc', b: '#3fb6a0', r: 2, price: 800 },
  { id: 'ws4', name: 'オーロラ', a: '#59ffc8', b: '#b37bff', r: 3, bp: 22 },
  { id: 'ws5', name: 'ナイトスカイ', a: '#1d2450', b: '#ffe14d', r: 3, price: 1600 },
  { id: 'ws6', name: 'ゴールドリボン', a: '#ffcc33', b: '#c0392b', r: 4, bp: 36 },
  { id: 'ws7', name: 'クリスタル', a: '#d8f4ff', b: '#7fd8ff', r: 4, rank: 4 },
  { id: 'ws8', name: 'レジェンドサンタ', a: '#ff2b4a', b: '#ffd700', r: 5, rank: 7 },
];
const EMOTES = [
  { id: 'em0', name: 'てをふる', r: 0 },
  { id: 'em1', name: 'ガッツポーズ', r: 0 },
  { id: 'em2', name: 'くるくるスピン', r: 1, price: 400 },
  { id: 'em3', name: 'ゆきだるまダンス', r: 2, bp: 8 },
  { id: 'em4', name: 'ジャンピングジャック', r: 2, price: 700 },
  { id: 'em5', name: 'おじぎ', r: 1, bp: 2 },
  { id: 'em6', name: '雪玉ジャグリング', r: 3, bp: 28 },
  { id: 'em7', name: 'ウィナーステップ', r: 4, bp: 44 },
  { id: 'em8', name: 'すわりこみ', r: 1, price: 400 },
];
const TRAILS = [
  { id: 'tr0', name: 'スノーフレーク', col: ['#ffffff', '#cfe8ff'], r: 0 },
  { id: 'tr1', name: 'キャンディ', col: ['#ff3d55', '#ffffff'], r: 2, price: 600 },
  { id: 'tr2', name: 'オーロラ', col: ['#59ffc8', '#b37bff'], r: 3, bp: 14 },
  { id: 'tr3', name: 'はなび', col: ['#ffd23f', '#ff5d8a'], r: 3, bp: 34 },
  { id: 'tr4', name: 'ゴールドスター', col: ['#ffcc33', '#fff6b0'], r: 4, bp: 48 },
  { id: 'tr5', name: 'ミッドナイト', col: ['#5a6cff', '#1d2450'], r: 2, price: 900 },
];
const TITLES = [
  { id: 'ti0', name: '新米スノーマン', r: 0 },
  { id: 'ti1', name: '雪原の狙撃手', r: 2, bp: 10 },
  { id: 'ti2', name: 'プレゼント泥棒', r: 1, price: 300 },
  { id: 'ti3', name: 'ブリザードの申し子', r: 3, bp: 24 },
  { id: 'ti4', name: 'イエティハンター', r: 3, ach: 'yeti' },
  { id: 'ti5', name: 'スノーチャンピオン', r: 4, ach: 'win' },
  { id: 'ti6', name: '聖夜の伝説', r: 5, rank: 7 },
  { id: 'ti7', name: 'つららの魔術師', r: 2, price: 600 },
  { id: 'ti8', name: '白銀の流星', r: 4, bp: 42 },
];
const COSMETIC_SETS = { outfit: OUTFITS, wskin: WSKINS, emote: EMOTES, trail: TRAILS, title: TITLES };
function cosById(kind, id) { return COSMETIC_SETS[kind].find(o => o.id === id); }

/* battle pass  (Season 1: WHITE NIGHT) */
const BP_TIERS = 50, BP_XP = 1000, BP_PRICE = 950;
const SEASON = { no: 1, name: 'ホワイトナイト' };
function bpReward(tier, premium) {
  // check cosmetics that unlock at this tier (premium track)
  if (premium) {
    for (const k in COSMETIC_SETS) { const c = COSMETIC_SETS[k].find(o => o.bp === tier); if (c) return { kind: k, id: c.id }; }
    if (tier % 5 === 0) return { kind: 'tickets', n: 100 };
    return { kind: 'coins', n: 150 + tier * 5 };
  }
  if (tier % 10 === 0) return { kind: 'tickets', n: 150 };
  if (tier % 2 === 0) return { kind: 'coins', n: 100 + tier * 4 };
  if (tier % 5 === 3) return { kind: 'tickets', n: 40 };
  return null;
}

/* ranks */
const RANKS = [
  { name: 'ブロンズ', color: '#d08a52', min: 0, fee: 0 },
  { name: 'シルバー', color: '#cfd8e2', min: 1000, fee: 10 },
  { name: 'ゴールド', color: '#ffcc33', min: 2500, fee: 20 },
  { name: 'プラチナ', color: '#6ff0e0', min: 4500, fee: 30 },
  { name: 'ダイヤモンド', color: '#7fb6ff', min: 7000, fee: 40 },
  { name: 'マスター', color: '#c38bff', min: 10000, fee: 50 },
  { name: 'レジェンドサンタ', color: '#ff4f6a', min: 14000, fee: 60 },
];
function rankOf(rp) {
  let i = 0; for (let k = 0; k < RANKS.length; k++) if (rp >= RANKS[k].min) i = k;
  const r = RANKS[i], next = RANKS[i + 1];
  let div = '';
  if (next) { const span = (next.min - r.min) / 3; const d = Math.min(2, Math.floor((rp - r.min) / span)); div = ['III', 'II', 'I'][d]; }
  return { i, name: r.name, color: r.color, div, next: next ? next.min : null, min: r.min, fee: r.fee };
}

/* missions */
const MISSION_POOL = [
  { k: 'kills', t: '敵を{n}人たおす', n: [5, 8, 12], xp: 600 },
  { k: 'damage', t: 'ダメージを{n}与える', n: [1500, 2500, 4000], xp: 600 },
  { k: 'chests', t: 'プレゼントボックスを{n}個開ける', n: [6, 10, 15], xp: 500 },
  { k: 'top10', t: 'バトルロイヤルでトップ10に{n}回入る', n: [1, 2, 3], xp: 700 },
  { k: 'scoop', t: '雪を{n}回すくう', n: [10, 20, 30], xp: 400 },
  { k: 'heads', t: 'ヘッドショットを{n}回決める', n: [8, 15, 25], xp: 600 },
  { k: 'builds', t: '雪の壁やジャンプ台を{n}回建てる', n: [10, 20, 30], xp: 450 },
  { k: 'skills', t: 'クラススキルを{n}回使う', n: [6, 10, 15], xp: 450 },
  { k: 'matches', t: '{n}試合あそぶ', n: [2, 3, 5], xp: 500 },
  { k: 'yeti', t: 'イエティに{n}ダメージ与える', n: [2000, 4000, 7000], xp: 700 },
  { k: 'travel', t: '{n}m移動する', n: [2000, 4000, 7000], xp: 400 },
];

/* level curve */
function xpForLevel(lv) { return 800 + lv * 120; }

/* ------------------------------------------------------------------
   SVG icons (hand drawn silhouettes). viewBox 0 0 64 28
   ------------------------------------------------------------------ */
const ICONS = {
  pistol: '<path d="M8 8h30l3 2v4H24l-2 10h-8l3-10H8z"/><rect x="40" y="9" width="6" height="3" rx="1"/>',
  ar: '<path d="M2 11h10l2-3h26v-2h4v2h12v4H44l-4 3H30l-2 9h-7l2-9h-5l-4 6H6l3-6H2z"/><circle cx="34" cy="7" r="2"/>',
  smg: '<path d="M6 9h36l4-3h3v3h7v4H40l-3 3h-6v8h-6l1-8h-6l-3 5h-7l3-5H6z"/><path d="M50 6l4-4 2 2-4 4z"/>',
  shotgun: '<path d="M2 10h44l4-2h12v5H44l-6 3H22l-6 8H7l5-8H2z"/><rect x="26" y="15" width="14" height="3" rx="1"/>',
  dmr: '<path d="M2 12h12l2-2h28v-1h18v3H44v3H30l-2 8h-6l2-8h-6l-6 5H5l5-5H2z"/><rect x="22" y="5" width="16" height="4" rx="2"/>',
  sniper: '<path d="M1 12h10l2-2h24l1-1h25v3H40v3H28l-2 8h-6l2-8h-5l-7 5H3l6-5H1z"/><rect x="18" y="4" width="18" height="5" rx="2.5"/>',
  minigun: '<path d="M6 8h10v-2h22v2h24v2H38v2h24v2H38v2h24v2H38v2H16v-2H6z"/><rect x="18" y="20" width="8" height="6" rx="1"/>',
  launcher: '<path d="M4 7h46l6 2v8l-6 2H4z"/><rect x="18" y="19" width="6" height="7" rx="1"/><rect x="30" y="19" width="5" height="5" rx="1"/><circle cx="56" cy="13" r="3"/>',
  grenade: '<rect x="20" y="8" width="24" height="18" rx="2"/><path d="M30 8h4v18h-4zM20 15h24v4H20z" fill-opacity=".45"/><path d="M32 8c-6-8-12-4-8 0zM32 8c6-8 12-4 8 0z"/>',
  torch: '<path d="M4 10h26l4-3h10l10 2v10l-10 2H34l-4-3H20l-3 9h-7l3-9H4z"/><path d="M56 8c6 2 7 8 2 12 2-4 0-7-2-8z" fill-opacity=".8"/>',
  firework: '<path d="M26 8h12v18H26z"/><path d="M32 8V2M28 3l4 3 4-3" stroke="currentColor" stroke-width="2" fill="none"/><path d="M26 13h12v3H26z" fill-opacity=".4"/>',
  giant: '<circle cx="32" cy="15" r="12"/><circle cx="27" cy="11" r="3" fill-opacity=".35"/>',
  freeze: '<circle cx="32" cy="15" r="10"/><path d="M32 1v28M18 8l28 14M18 22l28-14" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/>',
  smoke: '<circle cx="24" cy="17" r="8"/><circle cx="36" cy="13" r="9"/><circle cx="43" cy="19" r="6"/><rect x="30" y="2" width="5" height="4" rx="1"/>',
  decoy: '<circle cx="32" cy="20" r="8"/><circle cx="32" cy="8" r="6"/><rect x="27" y="0" width="10" height="3" rx="1"/>',
  cocoa: '<path d="M20 6h22l-2 20H22z"/><path d="M42 10h4a4 4 0 0 1 0 9h-4" stroke="currentColor" stroke-width="3" fill="none"/>',
  cookie: '<circle cx="32" cy="7" r="5"/><path d="M24 13h16l-2 4 4 8h-6l-2-5h-4l-2 5h-6l4-8z"/>',
  scarf: '<path d="M14 8c10-4 26-4 36 0l-2 6c-10-3-22-3-32 0z"/><path d="M38 12h7l-2 15h-6z"/>',
  jacket: '<path d="M22 4l10 4 10-4 10 6-4 8-4-2v12H20V16l-4 2-4-8z"/><path d="M31 8h2v20h-2z" fill-opacity=".4"/>',
  warmer: '<rect x="18" y="5" width="28" height="20" rx="4"/><path d="M28 10c-3 4 3 6 0 10M36 10c-3 4 3 6 0 10" stroke="#000" stroke-opacity=".35" stroke-width="2.2" fill="none"/>',
  board: '<path d="M6 18c0-4 3-6 8-6h36c5 0 8 2 8 6s-3 4-8 4H14c-5 0-8 0-8-4z"/><rect x="20" y="10" width="6" height="3" rx="1"/><rect x="38" y="10" width="6" height="3" rx="1"/>',
  snow: '<circle cx="32" cy="14" r="10"/>',
  ice: '<path d="M32 2l8 12-8 12-8-12z"/>',
  bomb: '<circle cx="30" cy="16" r="10"/><path d="M36 6l6-4 2 3-6 4z"/>',
  mat: '<rect x="18" y="6" width="28" height="18" rx="2"/><path d="M18 15h28M32 6v9M25 15v9M39 15v9" stroke="#000" stroke-opacity=".3" stroke-width="1.6"/>',
};
function iconSVG(key, color = 'currentColor', cls = 'ico') {
  return `<svg class="${cls}" viewBox="0 0 64 28" fill="${color}" style="color:${color}">${ICONS[key] || ''}</svg>`;
}
/* class emblems: 48x48 */
const CLASS_ICONS = {
  elf: '<path d="M24 4l14 26H10z"/><circle cx="24" cy="5" r="3"/><rect x="10" y="31" width="28" height="6" rx="3"/><circle cx="24" cy="42" r="3"/>',
  santa: '<path d="M8 30c4-16 14-24 30-22l-6 8c4 2 6 8 6 14z"/><rect x="6" y="30" width="34" height="8" rx="4"/><circle cx="40" cy="8" r="5"/>',
  witch: '<path d="M24 2l9 26H15z"/><rect x="4" y="28" width="40" height="6" rx="3"/><path d="M24 36l3 6h-6z"/>',
  reindeer: '<path d="M16 22c-6-4-10-10-8-16 2 4 4 6 8 6-2-4 0-8 2-10 0 6 2 10 6 12zM32 22c6-4 10-10 8-16-2 4-4 6-8 6 2-4 0-8-2-10 0 6-2 10-6 12z"/><circle cx="24" cy="32" r="10"/><circle cx="24" cy="38" r="3" fill="#ff4f6a"/>',
  mech: '<path d="M21 4h6l1 5 4 2 4-3 4 4-3 4 2 4 5 1v6l-5 1-2 4 3 4-4 4-4-3-4 2-1 5h-6l-1-5-4-2-4 3-4-4 3-4-2-4-5-1v-6l5-1 2-4-3-4 4-4 4 3 4-2z"/><circle cx="24" cy="24" r="6" fill="#000" fill-opacity=".35"/>',
  medic: '<rect x="18" y="6" width="12" height="36" rx="3"/><rect x="6" y="18" width="36" height="12" rx="3"/>',
};
function classIcon(c, color = 'currentColor') { return `<svg class="cico" viewBox="0 0 48 48" fill="${color}">${CLASS_ICONS[c] || ''}</svg>`; }
