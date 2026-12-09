#!/usr/bin/env python3
"""GAS に貼りつける2つのファイルを「コピー」ボタンでコピーできるページを作る。
使い方: python3 tools/copy_page.py   （先に build.py を実行しておく）
出力: copy/index.html
"""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
code_gs = open(os.path.join(ROOT, 'gas', 'Code.gs'), encoding='utf-8').read()
index = open(os.path.join(ROOT, 'gas', 'index.html'), encoding='utf-8').read()

def blob(s):
    return json.dumps(s, ensure_ascii=False).replace('<', '\\u003c').replace('>', '\\u003e').replace('&', '\\u0026')

def kb(s):
    return f"{len(s.encode('utf-8')) / 1024:,.0f} KB"

html = r"""<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>びよもち GAS貼りつけ用</title>
<meta name="claude:search" content="ブラウザゲーム「びよもち！ お正月もちもち大乱闘」を Google Apps Script に載せるための貼りつけ用ページ。Code.gs と index.html の中身を、それぞれのコピーボタンでクリップボードに写せる。和紙と朱色の手順カード。">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Dela+Gothic+One&family=Zen+Maru+Gothic:wght@500;700;900&display=swap" rel="stylesheet">
<style>
/* VOICE: 正月の道具箱。明るく、迷わせない
   IDEA: のし紙をかけた2つの箱。中身をそのまま渡す
   PICTURE: 朱の帯に番号、ファイル名、大きなコピーボタン
   COLOUR and TYPE: 和紙・朱・墨・金。Dela Gothic One + Zen Maru Gothic
   LAYOUT: 手順 → 2枚のカード（横並び、狭いと縦） */
:root{color-scheme:light dark;--bg:light-dark(#fbf3e2,#1b2440);--card:light-dark(#fffaf0,#24305a);--ink:light-dark(#2a1f1d,#fbf3e2);--sub:light-dark(#7a665c,#c3b8d8);--shu:#e2412f;--kin:#f2b443;--line:light-dark(#2a1f1d,#0d1228);--ok:#3f9a52}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 "Zen Maru Gothic",system-ui,sans-serif;font-weight:700;overflow-x:clip}
.band{padding:clamp(24px,4vw,56px) max(5vw,16px);max-width:1180px;margin:0 auto}
h1{font-family:"Dela Gothic One",sans-serif;font-weight:400;font-size:clamp(30px,5vw,48px);line-height:1.05;margin:0 0 8px;text-wrap:balance}
h1 .bang{color:var(--shu)}
.lead{color:var(--sub);margin:0 0 24px;max-width:62ch}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:20px}
.card{background:var(--card);border:3px solid var(--line);border-radius:18px;box-shadow:0 7px 0 var(--line);overflow:hidden;display:flex;flex-direction:column}
.obi{background:var(--shu);color:#fff;display:flex;align-items:center;gap:14px;padding:14px 18px;border-bottom:3px solid var(--line)}
.no{font-family:"Dela Gothic One",sans-serif;font-size:34px;line-height:1;width:52px;height:52px;border-radius:50%;background:#fff;color:var(--shu);display:grid;place-items:center;border:3px solid var(--line);flex:none}
.fn{font-family:"Dela Gothic One",sans-serif;font-weight:400;font-size:26px;line-height:1.1;overflow-wrap:anywhere}
.meta{font-size:13px;opacity:.9;font-weight:500}
.body{padding:16px 18px 18px;display:flex;flex-direction:column;gap:12px;flex:1}
.body p{margin:0;font-weight:500}
.where{font-size:14px;color:var(--sub);font-weight:500}
.where b{color:var(--ink)}
button{font:inherit;cursor:pointer}
.copy{min-height:60px;border:3px solid var(--line);border-radius:14px;background:var(--kin);color:#2a1f1d;font-family:"Dela Gothic One",sans-serif;font-size:22px;box-shadow:0 5px 0 var(--line);transition:transform .08s,box-shadow .08s,background .2s;margin-top:auto}
.copy:active{transform:translateY(4px);box-shadow:0 1px 0 var(--line)}
.copy:focus-visible,.peek:focus-visible{outline:3px solid var(--shu);outline-offset:3px}
.copy.done{background:var(--ok);color:#fff}
.peek{background:none;border:0;color:var(--sub);text-decoration:underline;padding:6px 0;font-size:14px;align-self:flex-start;min-height:44px}
textarea{width:100%;height:200px;font:12px/1.45 ui-monospace,Menlo,Consolas,monospace;border:2px solid var(--line);border-radius:10px;padding:10px;background:light-dark(#fff,#141a33);color:var(--ink);resize:vertical}
.msg{min-height:1.4em;font-size:14px;font-weight:700}
.msg.ok{color:var(--ok)}.msg.ng{color:var(--shu)}
.steps{margin:28px 0 0;padding:18px 20px;border:3px dashed color-mix(in srgb,var(--ink) 35%,transparent);border-radius:16px}
.steps h2{font-family:"Dela Gothic One",sans-serif;font-weight:400;font-size:22px;margin:0 0 8px}
.steps ol{margin:0;padding-left:1.4em;font-weight:500}
.steps li{margin:4px 0}
.credit{margin-top:28px;font-size:13px;color:var(--sub);font-weight:500}
.credit b{color:var(--shu)}
@media (prefers-reduced-motion:reduce){.copy{transition:none}}
</style>
</head>
<body>
<main class="band">
  <h1>びよもち<span class="bang">！</span> GASに貼りつける2つのファイル</h1>
  <p class="lead">ボタンを押すと、そのファイルの中身がまるごとコピーされます。Apps Script のエディタで、同じ名前のファイルの中身を全部消してから貼りつけてください。</p>
  <div class="cards" id="cards"></div>
  <section class="steps">
    <h2>手順</h2>
    <ol>
      <li>script.google.com で新しいプロジェクトを作る</li>
      <li>①をコピーして「コード.gs」に貼りつける（もとの中身は全部消す）</li>
      <li>左の「ファイル ＋」→「HTML」で <b>index</b> という名前のファイルを作る</li>
      <li>②をコピーして index.html に貼りつけ、保存する</li>
      <li>「デプロイ」→「新しいデプロイ」→ ウェブアプリ。実行するユーザーは「自分」、アクセスできるユーザーは「全員」</li>
      <li>初回だけ出る権限の確認を許可して、出てきた URL を開く</li>
    </ol>
  </section>
  <p class="credit"><b>TOTAM.GAMES</b>　企画・制作 tortam</p>
</main>
<script type="application/json" id="f1">__CODE__</script>
<script type="application/json" id="f2">__INDEX__</script>
<script>
{
  const files = [
    { no: '1', name: 'Code.gs', where: '貼る場所：<b>コード.gs</b>', note: 'サーバー側。セーブコードとオンラインの部屋を管理します。', size: '__S1__', id: 'f1' },
    { no: '2', name: 'index.html', where: '貼る場所：<b>index</b>（HTML ファイル）', note: 'ゲーム本体。3D の部品も入っているので大きめです。', size: '__S2__', id: 'f2' },
  ];
  const text = {};
  for (const f of files) text[f.id] = JSON.parse(document.getElementById(f.id).textContent);
  const lines = (s) => s.split('\n').length.toLocaleString();
  document.getElementById('cards').innerHTML = files.map(f => `
    <article class="card">
      <div class="obi"><span class="no">${f.no}</span><div><div class="fn">${f.name}</div><div class="meta">${f.size}・${lines(text[f.id])} 行</div></div></div>
      <div class="body">
        <p>${f.note}</p>
        <div class="where">${f.where}</div>
        <button class="copy" data-id="${f.id}">コピーする</button>
        <div class="msg" id="m_${f.id}" role="status"></div>
        <button class="peek" data-id="${f.id}">うまくコピーできないときは、ここを押して手動で</button>
        <div id="p_${f.id}"></div>
      </div>
    </article>`).join('');
  const fallback = (s) => {
    const t = document.createElement('textarea'); t.value = s; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select(); t.setSelectionRange(0, s.length);
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    t.remove(); return ok;
  };
  document.querySelectorAll('.copy').forEach(b => b.addEventListener('click', async () => {
    const id = b.dataset.id, s = text[id], m = document.getElementById('m_' + id);
    let ok = false;
    try { await navigator.clipboard.writeText(s); ok = true; } catch (e) { ok = fallback(s); }
    if (ok) { b.classList.add('done'); b.textContent = 'コピーしました'; m.className = 'msg ok'; m.textContent = 'そのまま貼りつけてください'; setTimeout(() => { b.classList.remove('done'); b.textContent = 'コピーする'; }, 2400); }
    else { m.className = 'msg ng'; m.textContent = 'この画面ではコピーできませんでした。下の「手動で」を使ってください'; }
  }));
  document.querySelectorAll('.peek').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.id, box = document.getElementById('p_' + id);
    if (box.firstChild) { box.innerHTML = ''; return; }
    const t = document.createElement('textarea'); t.readOnly = true; t.value = text[id];
    box.appendChild(t);
    const hint = document.createElement('div'); hint.className = 'where'; hint.textContent = '枠の中をタップして、全選択してからコピーしてください';
    box.appendChild(hint);
    t.focus(); t.select();
  }));
}
</script>
</body>
</html>
"""
out = (html.replace('__CODE__', blob(code_gs)).replace('__INDEX__', blob(index))
       .replace('__S1__', kb(code_gs)).replace('__S2__', kb(index)))
os.makedirs(os.path.join(ROOT, 'copy'), exist_ok=True)
open(os.path.join(ROOT, 'copy', 'index.html'), 'w', encoding='utf-8').write(out)
print('copy/index.html', kb(out))
