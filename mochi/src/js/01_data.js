/* ---------- データ：おもち・杵・エモート・トッピング・ステージ ---------- */
// r: 1=並 2=上 3=特上 4=極
const RARITY = { 1: '並', 2: '上', 3: '特上', 4: '極' };
const SKINS = [
  ['shiro', '白もち', 1, 0xfff8ec, 0, 'none', null, null],
  ['kusa', '草もち', 1, 0x92b65c, 0x5f7f35, 'speck', null, null],
  ['sakura', '桜もち', 1, 0xf7bccb, 0, 'none', 'sakuraLeaf', null],
  ['kashiwa', '柏もち', 1, 0xf4efe2, 0, 'none', 'kashiwa', null],
  ['mame', '豆もち', 1, 0xf6efe0, 0x3a2a2a, 'beans', null, null],
  ['goma', '黒ごまもち', 1, 0x77706b, 0x1f1b1a, 'speck', null, null],
  ['kibi', 'きびもち', 1, 0xf2d98c, 0xd8b24a, 'speck', null, null],
  ['abekawa', '安倍川もち', 1, 0xe9cf98, 0xc29a5e, 'speck', null, null],
  ['mamedaifuku', '豆大福', 1, 0xfbf7f0, 0x3b2b33, 'beans', null, null],
  ['shio', '塩大福', 1, 0xfafafa, 0xc9d6de, 'speck', null, null],
  ['kusadango', '草だんご', 1, 0x7fa64c, 0x5a7d30, 'none', 'skewer', null],
  ['yaki', '焼きもち', 1, 0xf0d9a6, 0x8a5a2b, 'burnt', null, null],
  ['isobe', '磯辺もち', 1, 0xe9c98d, 0x1e2a1c, 'band', null, null],
  ['houji', 'ほうじ茶もち', 1, 0xb98a5e, 0x8e6440, 'speck', null, null],
  ['kagami', '鏡もち', 2, 0xfff6e3, 0, 'none', 'kagami', null],
  ['kohaku', '紅白もち', 2, 0xfff6f0, 0xf06a7a, 'half', null, null],
  ['mitarashi', 'みたらし', 2, 0xf3e4c8, 0xb9772f, 'cap', 'skewer', null],
  ['zundamochi', 'ずんだもち', 2, 0x9fcf62, 0x78a842, 'speck', null, null],
  ['ichigo', 'いちご大福', 2, 0xfff2f2, 0, 'none', 'strawberry', null],
  ['warabi', 'わらびもち', 2, 0xd9c79a, 0xa7865a, 'speck', null, 'clear'],
  ['sanshoku', '三色だんご', 2, 0xfff6ee, 0, 'tri', 'skewer', null],
  ['gomadango', 'ごま団子', 2, 0xe2b46b, 0xfff6e0, 'speck', null, null],
  ['yukimi', '雪見もち', 2, 0xfffdf8, 0xffffff, 'cap', null, null],
  ['age', '揚げもち', 2, 0xe8b04f, 0xb57622, 'speck', null, null],
  ['zoni', '雑煮もち', 2, 0xfffaf0, 0, 'none', 'mitsuba', null],
  ['chikara', 'ちからもち', 2, 0xf6e6c9, 0, 'none', 'hachimaki', null],
  ['shiruko', 'おしるこもち', 2, 0xfff6ec, 0x5a2a2a, 'cap', null, null],
  ['yuzu', '柚子もち', 2, 0xf7e26a, 0xd9b934, 'speck', 'yuzuLeaf', null],
  ['matcha', '抹茶もち', 2, 0x87a85a, 0x5c7a3a, 'cap', null, null],
  ['imo', '紫いももち', 2, 0xa77cc9, 0x7d58a3, 'speck', null, null],
  ['kabocha', 'かぼちゃもち', 2, 0xf3a640, 0xd98720, 'stripe', null, null],
  ['momo', '桃もち', 2, 0xffc6bd, 0xff8f84, 'half', 'kashiwa', null],
  ['fuku', '福もち', 2, 0xfff8ec, 0xe2412f, 'fuku', null, null],
  ['hinomaru', '日の丸もち', 2, 0xfffaf4, 0xe2412f, 'circle', null, null],
  ['ramune', 'ラムネもち', 3, 0x9fd9f5, 0xffffff, 'dots', null, 'clear'],
  ['yozakura', '夜桜もち', 3, 0x3c3766, 0xf7b4c8, 'petal', null, null],
  ['tsukimi', '月見もち', 3, 0xfff5cc, 0, 'none', 'usagi', null],
  ['kaminari', '雷もち', 3, 0xffe14d, 0x2a1f1d, 'zig', 'oniHorns', null],
  ['honoo', '炎もち', 3, 0xff7a3d, 0xffd24d, 'flame', null, 'glow'],
  ['koori', '氷もち', 3, 0xcfefff, 0xffffff, 'speck', null, 'clear'],
  ['hoshizora', '星空もち', 3, 0x1f2a5c, 0xfff3b0, 'stars', null, 'glow'],
  ['neon', 'ネオンもち', 3, 0x2a1f3d, 0xff4fd8, 'neon', null, 'neon'],
  ['koi', '錦鯉もち', 3, 0xfffaf3, 0xf05a2a, 'koi', null, null],
  ['maneki', '招き猫もち', 3, 0xfffaf0, 0xf0a040, 'koi', 'catEars', null],
  ['daruma', 'だるまもち', 3, 0xe2412f, 0xfff4e4, 'daruma', null, null],
  ['kitsune', '狐面もち', 3, 0xfffdf6, 0, 'none', 'foxMask', null],
  ['oni', '鬼もち', 3, 0xe85a4a, 0x2a1f1d, 'zig', 'oniHorns', null],
  ['tengu', '天狗もち', 3, 0xd63c2a, 0, 'none', 'tenguNose', null],
  ['slime', 'スライムもち', 3, 0x7ee07a, 0xb8f5a8, 'dots', null, 'slime'],
  ['sumi', '墨もち', 3, 0x2f2a2a, 0x555050, 'speck', 'hachimaki', null],
  ['hannya', '般若もち', 4, 0xfff0f0, 0xb8322a, 'zig', 'oniHorns', 'glow'],
  ['kinpaku', '金箔もち', 4, 0xfffaf0, 0xf2c14e, 'gold', null, 'sparkle'],
  ['ougon', '黄金もち', 4, 0xf2c14e, 0xfff0a0, 'none', 'crown', 'gold'],
  ['niji', '虹色もち', 4, 0xffffff, 0, 'rainbow', null, 'rainbow'],
  ['toumei', '透明もち', 4, 0xffffff, 0xdff2ff, 'none', null, 'clear'],
  ['koban', '小判もち', 4, 0xf6d36b, 0xb9801a, 'kobanMark', null, 'gold'],
].map(a => ({ id: a[0], name: a[1], r: a[2], c: a[3], c2: a[4], pat: a[5], acc: a[6], fx: a[7] }));
const SKIN = Object.fromEntries(SKINS.map(s => [s.id, s]));

const KINES = [
  ['wood', '木の杵', 1, 0xc98d55, 0xb37a45, 'barrel', 1, null],
  ['take', '竹の杵', 1, 0x8fb35a, 0x9cc46a, 'bamboo', 1, null],
  ['shamoji', 'しゃもじ', 1, 0xf1dfb8, 0xf1dfb8, 'paddle', 1, null],
  ['urushi', '赤漆の杵', 2, 0x2a1f1d, 0xc8322a, 'barrel', 1, null],
  ['kuro', '黒漆の杵', 2, 0xc8322a, 0x2a2220, 'barrel', 1, null],
  ['daikon', '大根杵', 2, 0x7fb34a, 0xf7f3ea, 'radish', 1, null],
  ['negi', 'ねぎ杵', 2, 0xf3f4e8, 0x5f9c3a, 'leek', 1, null],
  ['hagoita', '羽子板', 2, 0xd9b27a, 0xf4f0e8, 'hagoita', 1, null],
  ['sensu', '扇子', 2, 0x2a1f1d, 0xf2d27a, 'fan', 1, null],
  ['houki', '竹ぼうき', 2, 0x9c7a46, 0xd9c27a, 'broom', 1, null],
  ['hammer', '巨大ハンマー杵', 3, 0x8a5a33, 0xb98a5e, 'barrel', 1.6, null],
  ['neonk', 'ネオン杵', 3, 0x262140, 0x4ff2ff, 'barrel', 1, 'neon'],
  ['tai', '鯛の杵', 3, 0xc98d55, 0xf26a5a, 'fish', 1, null],
  ['piko', 'ピコピコ杵', 3, 0xf2c14e, 0xe2412f, 'piko', 1.2, null],
  ['sakurae', '桜の枝', 3, 0x5a3b2a, 0xf7b4c8, 'branch', 1, null],
  ['kanabou', '鬼の金棒', 4, 0x3a3a44, 0x55556a, 'club', 1.1, null],
  ['kink', '金の杵', 4, 0xf2c14e, 0xf2c14e, 'barrel', 1.1, 'gold'],
].map(a => ({ id: a[0], name: a[1], r: a[2], c: a[3], c2: a[4], shape: a[5], sc: a[6], fx: a[7] }));
const KINE = Object.fromEntries(KINES.map(k => [k.id, k]));

const EMOTES = [
  ['bow', 'ぺこり', 1, 'よろしく！'], ['biyon', 'のびーる', 1, 'のびのび〜'], ['spin', 'くるくる', 1, 'くるくる〜'], ['puru', 'ぷるぷる', 1, 'ぷるぷる…'],
  ['puff', 'ぷくー', 2, 'ぷくーっ！'], ['clap', 'ぽよんぽよん', 2, 'やるじゃん！'], ['nap', 'おやすみ', 2, 'すやぁ…'], ['dance', 'おどる', 3, 'ハッ！ホッ！'],
  ['wink', 'ウインク', 3, 'ふふん'], ['angry', 'ぷんすか', 2, 'むきー！'],
].map(a => ({ id: a[0], name: a[1], r: a[2], say: a[3] }));
const EMOTE = Object.fromEntries(EMOTES.map(e => [e.id, e]));
const POSES = [
  ['jump', 'ぴょんぴょん', 1], ['kineup', '杵かかげ', 1], ['spin', '大回転', 2], ['big', 'ふくらむ', 2],
  ['flip', 'ちゅうがえり', 3], ['bow', '礼', 2], ['sleep', 'ふて寝', 3], ['dance', '盆おどり', 4],
].map(a => ({ id: a[0], name: a[1], r: a[2] }));
const POSE = Object.fromEntries(POSES.map(p => [p.id, p]));

// トッピング（ステージに降ってくる）
const TOPS = {
  kinako: { name: 'きな粉', k: 'き', col: 0xe9c98a, css: '#e9c98a', desc: 'すばやさとジャンプ力が大きく上がる。通ったあとに すべるきな粉の煙が残る', t: 13 },
  anko: { name: 'あんこ', k: 'あ', col: 0x5a2a2a, css: '#7a3a3a', desc: 'ずっしり重くなる。着地で衝撃波、3発目の「つく」があんこ弾になる', t: 13 },
  isobe: { name: '磯辺焼き', k: '磯', col: 0x2e3b2a, css: '#55704a', desc: '海苔の鎧でふっとびにくい。「びよーん」が醤油の炎ダッシュになる', t: 13 },
  zunda: { name: 'ずんだ', k: 'ず', col: 0x8fcf55, css: '#8fcf55', desc: '取った瞬間に回復。味方も回復して、しばらく速くなる', t: 10 },
  ichigo: { name: 'いちご大福', k: '苺', col: 0xff6b7f, css: '#ff8a9a', desc: '冷気で まわりを凍らせる。攻撃が当たると相手が凍る', t: 12 },
  mitsu: { name: '黒蜜', k: '蜜', col: 0x3a2016, css: '#6a4030', desc: '歩いたあとに ねばねばの黒蜜わなを置く。ふんだ相手は動けない', t: 13 },
};
const TOP_IDS = Object.keys(TOPS);

const STAGES = {
  usu: { name: '大臼コロシアム', sub: '巨大杵がドスン！と落ちてくる', bgm: 'battle1', kind: 'battle' },
  osechi: { name: 'おせち重箱アリーナ', sub: '伊達巻トランポリンと海老天', bgm: 'battle2', kind: 'battle' },
  jinja: { name: '初詣 雪の神社', sub: '除夜の鐘とおみくじ', bgm: 'battle3', kind: 'battle' },
  kotatsu: { name: 'こたつ七輪テーブル', sub: '熱風に乗って空中戦', bgm: 'battle2', kind: 'battle' },
  dojo: { name: '鏡開きの間', sub: '巨大だるま餅の住む場所', bgm: 'boss', kind: 'boss' },
  tower: { name: 'お餅タワー', sub: '積み上がる鏡餅の頂上へ', bgm: 'tower', kind: 'tower' },
};
const BATTLE_STAGES = ['usu', 'osechi', 'jinja', 'kotatsu'];

const MODES = {
  stock: { name: 'サバイバル', sub: '最後の1もちになるまで', desc: 'ストックが0になったら脱落。最後まで残ったもちの勝ち。' },
  score: { name: 'スコアマッチ', sub: '時間内にふっとばせ', desc: '時間内に相手をふっとばすと +1、自分が落ちると -1。いちばん点が高いもちの勝ち。' },
  boss: { name: '巨大だるま餅', sub: 'ボス討伐（ひとり／CPUと協力）', desc: '鏡開きの間に住む巨大だるま餅をたおせ。スリングショットや巨大化で大ダメージ。' },
  tower: { name: 'お餅タワー登頂', sub: 'パルクール・タイムアタック', desc: '積み上がった鏡餅の頂上まで、できるだけ速く登りきれ。びよーんで飛びうつろう。' },
};
const DIFFS = ['やさしい', 'ふつう', 'つよい', '鬼'];
const BOSS_DIFFS = ['並', '上', '特上'];
const TOWER_LV = [{ id: 0, name: '初級', h: 60, medal: [70, 95, 130] }, { id: 1, name: '中級', h: 110, medal: [120, 160, 220] }, { id: 2, name: '上級', h: 160, medal: [180, 240, 320] }];
const PCOLORS = [0xe2412f, 0x2f6fd0, 0xf2b443, 0x4a9e3f, 0x9a54c9, 0xf07a2a, 0x2fb5c4, 0xe864a0];
const TEAM_COL = [0xe2412f, 0xf4f0e6];
const TEAM_NAME = ['紅組', '白組'];
const CPU_NAMES = ['もっちー', 'ぺったん', 'のびる', 'ふくまる', 'きなこ', 'あずき', 'しらたま', 'おぞう', 'だいふく', 'かがみん', 'つきみ', 'さくら丸', 'ごまっち', 'もちお', 'ぷにすけ', 'よもぎ'];

// ミッション（毎日3つ）
const MISSION_POOL = [
  { k: 'ko', n: 5, t: '相手を {n}回 ふっとばす', c: 80 },
  { k: 'ko', n: 12, t: '相手を {n}回 ふっとばす', c: 160 },
  { k: 'win', n: 1, t: '大乱闘で {n}回 勝つ', c: 100 },
  { k: 'win', n: 3, t: '大乱闘で {n}回 勝つ', c: 220 },
  { k: 'giant', n: 2, t: '餅つきで {n}回 巨大化する', c: 90 },
  { k: 'great', n: 12, t: '餅つきで「大成功」を {n}回 出す', c: 90 },
  { k: 'slingHit', n: 3, t: 'スリングショットで {n}回 当てる', c: 110 },
  { k: 'top', n: 4, t: 'トッピングを {n}個 取る', c: 70 },
  { k: 'wall', n: 6, t: '壁や崖に {n}回 はりつく', c: 70 },
  { k: 'yaki', n: 1, t: '焼きもち状態に {n}回 なる', c: 80 },
  { k: 'match', n: 3, t: '試合を {n}回 遊ぶ', c: 60 },
  { k: 'boss', n: 1, t: '巨大だるま餅を {n}回 たおす', c: 200 },
  { k: 'tower', n: 1, t: 'お餅タワーを {n}回 登りきる', c: 150 },
  { k: 'freeze', n: 3, t: '相手を {n}回 凍らせる', c: 90 },
  { k: 'flatten', n: 1, t: '巨大杵の下じきから {n}回 生還する', c: 70 },
  { k: 'meteor', n: 3, t: 'ぺったん落としを {n}回 当てる', c: 100 },
];
// 実績（ずっと残る）
const ACHS = [
  { id: 'first_win', t: 'はじめての勝利', d: '大乱闘で1回勝つ', k: 'win', n: 1, c: 150 },
  { id: 'win10', t: '餅王', d: '大乱闘で10回勝つ', k: 'win', n: 10, c: 400, skin: 'honoo' },
  { id: 'ko50', t: 'ふっとばし職人', d: '合計50回ふっとばす', k: 'ko', n: 50, c: 300 },
  { id: 'ko200', t: '雷神', d: '合計200回ふっとばす', k: 'ko', n: 200, c: 600, skin: 'kaminari' },
  { id: 'giant20', t: '大きいことはいいことだ', d: '20回巨大化する', k: 'giant', n: 20, c: 300 },
  { id: 'sling30', t: 'パチンコ名人', d: 'スリングショットを30回当てる', k: 'slingHit', n: 30, c: 300, kine: 'piko' },
  { id: 'boss1', t: '鏡開き', d: '巨大だるま餅を「並」でたおす', k: 'boss0', n: 1, c: 300, skin: 'oni' },
  { id: 'boss2', t: '開運', d: '巨大だるま餅を「上」でたおす', k: 'boss1', n: 1, c: 500, kine: 'kanabou' },
  { id: 'boss3', t: '黄金の年', d: '巨大だるま餅を「特上」でたおす', k: 'boss2', n: 1, c: 900, skin: 'ougon' },
  { id: 'tower1', t: '初登頂', d: 'お餅タワー初級を登りきる', k: 'tower0', n: 1, c: 200, skin: 'kusadango' },
  { id: 'tower2', t: '天狗の鼻', d: 'お餅タワー中級を登りきる', k: 'tower1', n: 1, c: 400, skin: 'tengu' },
  { id: 'tower3', t: '雲の上', d: 'お餅タワー上級を登りきる', k: 'tower2', n: 1, c: 800, skin: 'kinpaku' },
  { id: 'gacha30', t: 'お年玉長者', d: 'お年玉袋を30回あける', k: 'gacha', n: 30, c: 300 },
  { id: 'online5', t: 'みんなでぺったん', d: 'オンラインで5試合あそぶ', k: 'online', n: 5, c: 300 },
  { id: 'yaki10', t: 'こんがり職人', d: '焼きもち状態に10回なる', k: 'yaki', n: 10, c: 250, kine: 'tai' },
  { id: 'great100', t: '名人の手つき', d: '餅つきで「大成功」を100回', k: 'great', n: 100, c: 400, kine: 'kink' },
];
// レベルごとのごほうび
const LV_REWARD = { 2: { c: 100 }, 3: { skin: 'mame' }, 4: { c: 150 }, 5: { skin: 'kibi' }, 6: { emote: 'puff' }, 7: { c: 200 }, 8: { skin: 'kohaku' }, 10: { kine: 'urushi' },
  12: { skin: 'chikara' }, 14: { pose: 'spin' }, 15: { skin: 'kagami' }, 18: { kine: 'hammer' }, 20: { skin: 'daruma' }, 25: { pose: 'dance' }, 30: { skin: 'koban' } };
