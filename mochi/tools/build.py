#!/usr/bin/env python3
"""src/ からゲーム本体を組み立てる。
  gas/index.html … GAS 用（three.js を埋め込み。外部読み込みなし）
  index.html     … GitHub Pages など普通のサーバー用（three.js は CDN）
使い方: python3 tools/build.py path/to/three.min.js   （three@0.160.0 の build/three.min.js）
"""
import sys, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
src = root / 'src'
shell = (src / 'shell.html').read_text(encoding='utf-8')
css = (src / 'style.css').read_text(encoding='utf-8')
js = '\n'.join(p.read_text(encoding='utf-8') for p in sorted((src / 'js').glob('*.js')))
assert '</script' not in js.lower()
three = pathlib.Path(sys.argv[1]).read_text(encoding='utf-8')
first = three.index('\n')
assert three[:first].startswith('console.warn(')
three = 'void 0,\n' + three[first + 1:]
assert '</script' not in three.lower()
game = "<script>\n(function(){\n'use strict';\nconst THREE = window.THREE;\n" + js + "\n})();\n</script>"
def build(three_tag):
    s = shell.replace('/*%CSS%*/', css)
    s = s.replace('<!--%THREE%-->', three_tag)
    s = s.replace('<!--%GAME%-->', game)
    return s
gas = build('<script>\n/* three.js r160 (MIT License) */\n' + three + '\n</script>')
web = build('<script src="https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js"></script>')
(root / 'gas' / 'index.html').write_text(gas, encoding='utf-8')
(root / 'index.html').write_text(web, encoding='utf-8')
print('gas/index.html', len(gas.encode()) // 1024, 'KB   index.html', len(web.encode()) // 1024, 'KB')
