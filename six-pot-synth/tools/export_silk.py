#!/usr/bin/env python3
"""Export the board-level B.SilkS artwork (bee and honeycomb lines, no text) of the KiCad board to silk.svg.

Coordinates are KiCad mm with the origin moved to H1 (100, 100), the same frame app.js uses, so the
artwork lines up with the pots. Usage: export_silk.py ../path/six-pot-synth.kicad_pcb silk.svg
"""
import re, sys
from collections import defaultdict

src, dst = sys.argv[1], sys.argv[2]
s = open(src).read()
OX, OY = 100.0, 100.0
NUM = r'(-?[\d.]+)'

def items(tag):
    # top-level board items start on a line with one tab
    for m in re.finditer(r'\n\t\(' + tag + r'\b', s):
        i, depth = m.start() + 2, 0
        for j in range(i, len(s)):
            c = s[j]
            if c == '(': depth += 1
            elif c == ')':
                depth -= 1
                if depth == 0: yield s[i:j + 1]; break

def f(v): return f'{v:.2f}'.rstrip('0').rstrip('.') if '.' in f'{v:.2f}' else f'{v:.2f}'
def pt(x, y): return f'{f(float(x) - OX)} {f(float(y) - OY)}'

strokes = defaultdict(list)   # width bucket -> path pieces
fills = []
for tag in ('gr_line', 'gr_curve', 'gr_poly', 'gr_arc', 'gr_circle', 'gr_rect'):
    for it in items(tag):
        if '"B.SilkS"' not in it: continue
        w = float((re.search(r'\(width ' + NUM, it) or [0, 0])[1])
        wb = round(w / 0.02) * 0.02
        if tag == 'gr_line':
            a = re.search(r'\(start ' + NUM + ' ' + NUM, it); b = re.search(r'\(end ' + NUM + ' ' + NUM, it)
            strokes[wb].append(f'M{pt(*a.groups())}L{pt(*b.groups())}')
        elif tag == 'gr_curve':
            p = re.findall(r'\(xy ' + NUM + ' ' + NUM, it)
            strokes[wb].append(f'M{pt(*p[0])}C{pt(*p[1])} {pt(*p[2])} {pt(*p[3])}')
        elif tag == 'gr_poly':
            p = re.findall(r'\(xy ' + NUM + ' ' + NUM, it)
            d = 'M' + 'L'.join(pt(*q) for q in p) + 'Z'
            if '(fill yes)' in it or '(fill solid)' in it: fills.append(d)
            if w > 0: strokes[wb].append(d)
        else:
            raise SystemExit(f'unhandled {tag} on B.SilkS')

# Join a line that starts where the previous one ended, to keep the file small.
def compact(pieces):
    out, last = [], None
    for p in pieces:
        m = re.match(r'M([^LC]+)([LC].*)', p)
        if m and last == m.group(1) and not p.endswith('Z'):
            out.append(m.group(2))
        else:
            out.append(p)
        tail = re.findall(r'(-?[\d.]+ -?[\d.]+)$', p)
        last = tail[0] if tail and not p.endswith('Z') else None
    return ''.join(out)

parts = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50.2 -43.5 100.4 87">',
         '<g fill="none" stroke="#f4efe4" stroke-linecap="round" stroke-linejoin="round">']
for wb in sorted(strokes):
    parts.append(f'<path stroke-width="{max(wb, 0.05):.2f}" d="{compact(strokes[wb])}"/>')
parts.append('</g>')
if fills: parts.append(f'<path fill="#f4efe4" d="{"".join(fills)}"/>')
parts.append('</svg>\n')
open(dst, 'w').write('\n'.join(parts))
print(dst, sum(map(len, strokes.values())), 'strokes,', len(fills), 'fills')
