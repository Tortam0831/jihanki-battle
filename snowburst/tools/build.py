#!/usr/bin/env python3
"""SNOWBURST build.

src/*.js を1つにまとめて shell.html に差し込み、2種類の HTML を作ります。
  index.html      … ブラウザ用（three.js を CDN から読み込み）
  gas/index.html  … Google Apps Script 用（three.js を埋め込み、外部読み込みなし）

使い方:  python3 tools/build.py [path/to/three.min.js]
  three.min.js は three@0.160.0 の build/three.min.js。省略時は GAS 版を作り直しません。
"""
import pathlib, sys

root = pathlib.Path(__file__).resolve().parent.parent
shell = (root / 'shell.html').read_text(encoding='utf-8')
parts = []
for f in sorted((root / 'src').glob('*.js')):
    code = f.read_text(encoding='utf-8')
    assert '</script' not in code.lower(), f
    parts.append(f'/* ---- {f.name} ---- */\n' + code)
game = "(function () {\n'use strict';\nconst THREE = window.THREE;\n" + '\n'.join(parts) + '\n})();'

assert shell.count('<!--THREE-->') == 1 and shell.count('<!--GAME-->') == 1
cdn = '<script src="https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js"></script>'
web = shell.replace('<!--THREE-->', cdn).replace('<!--GAME-->', game)
(root / 'index.html').write_text(web, encoding='utf-8')
print('index.html', len(web.encode()) // 1024, 'KB')

if len(sys.argv) > 1:
    three = pathlib.Path(sys.argv[1]).read_text(encoding='utf-8')
    first = three.index('\n')
    if three[:first].startswith('console.warn('):
        three = 'void 0,\n' + three[first + 1:]   # 非推奨の警告だけ消す
    assert '</script' not in three.lower()
    emb = '<script>\n/* three.js r160 (MIT License) https://threejs.org */\n' + three + '\n</script>'
    gas = shell.replace('<!--THREE-->', emb).replace('<!--GAME-->', game)
    assert 'jsdelivr' not in gas
    (root / 'gas').mkdir(exist_ok=True)
    (root / 'gas' / 'index.html').write_text(gas, encoding='utf-8')
    print('gas/index.html', len(gas.encode()) // 1024, 'KB')
