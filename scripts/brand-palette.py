"""Normalize hard-coded V2 colors onto the Hidden Alpha logo palette.

Each 6-digit hex in V2 components is mapped by the CSS role it plays
(bg-, border-, text-, etc.) and by its hue/lightness onto one token of the
logo palette. Borders stay quiet hairlines, text stays readable, accents use
the logo cyan, and bull/bear use the logo's green and red candles.
Run from the repo root: python3 scripts/brand-palette.py
"""
import colorsys, glob, re

BG = ['#020a10', '#05111a', '#071723', '#0a1e2d', '#0d2638']
LINE = ['#0f2a3d', '#14364d', '#1d4a66']
INK, MUTED, FAINT = '#e9f7ff', '#8eb2c5', '#5d8094'
CYAN, CYAN_LIGHT, NAVY = '#22c8f5', '#8fe3fb', '#0a2647'
BULL, BULL_LIGHT = '#1fc47f', '#8fe6bd'
BEAR, BEAR_LIGHT = '#f0505c', '#ff9fa7'
WARN = '#f5b942'

def hls(hexv):
    r, g, b = (int(hexv[i:i+2], 16) / 255 for i in (1, 3, 5))
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    return h * 360, l, s

def accent(h, l, s):
    if s < 0.45 or l < 0.3: return None
    if 95 <= h < 175: return BULL_LIGHT if l > 0.75 else BULL
    if h >= 330 or h < 15: return BEAR_LIGHT if l > 0.75 else BEAR
    if 25 <= h < 60: return WARN
    if 175 <= h < 250: return CYAN_LIGHT if l > 0.75 else CYAN
    return None

def bg(h, l, s):
    a = accent(h, l, s)
    if a and l > 0.38: return a
    if 200 <= h < 240 and s > 0.6 and 0.12 < l < 0.38: return NAVY
    ladder = [(0.045, BG[0]), (0.07, BG[1]), (0.1, BG[2]), (0.13, BG[3])]
    for lim, tok in ladder:
        if l < lim: return tok
    return BG[4] if l < 0.3 else (a or MUTED)

def border(h, l, s):
    a = accent(h, l, s)
    if a and l > 0.5 and s > 0.6: return a
    if l < 0.2: return LINE[0]
    return LINE[1] if l < 0.3 else LINE[2]

def text(h, l, s):
    a = accent(h, l, s)
    if a and l > 0.42: return a
    if l > 0.8: return INK
    return MUTED if l > 0.5 else FAINT

def generic(h, l, s):
    a = accent(h, l, s)
    if a: return a
    if l < 0.16: return bg(h, l, s)
    if l < 0.45: return LINE[1]
    return text(h, l, s)

ROLE = {'bg': bg, 'from': bg, 'to': bg, 'via': bg, 'border': border, 'ring': border, 'divide': border,
        'outline': border, 'text': text, 'placeholder': text, 'fill': generic, 'stroke': generic,
        'shadow': generic, 'decoration': text}
pat = re.compile(r'(?:([a-z]+)-\[)?#([0-9a-fA-F]{6})\b')

def repl(m):
    prefix = m.group(1)
    h, l, s = hls('#' + m.group(2).lower())
    fn = ROLE.get(prefix, generic)
    out = fn(h, l, s)
    return (prefix + '-[' if prefix else '') + out

files = sorted(set(glob.glob('components/v2/*.tsx') + glob.glob('app/v2/**/*.tsx', recursive=True)))
files = [f for f in files if not f.endswith(('logo-mark.tsx', 'signal-card.tsx'))]
changed = 0
for f in files:
    s = open(f).read()
    n = pat.sub(repl, s)
    if n != s:
        open(f, 'w').write(n); changed += 1
print('files changed', changed, 'of', len(files))
