"""Flicker / pop check over the rendered frames (episodes/<slug>/frames/*.png).
A flicker is a pixel that jumps at frame n and jumps back at n+1 (n-1 and n+1 agree, n differs).
Prints the worst frames; exits 1 if any frame (away from a shot cut) has more than LIMIT flicker pixels.
Usage: python3 engine/flicker.py <slug>"""
import json, sys, pathlib
import numpy as np
from PIL import Image

root = pathlib.Path(__file__).resolve().parent.parent
slug = sys.argv[1]
ep = root / 'episodes' / slug
spec = json.loads((ep / 'spec.json').read_text())
k = (spec.get('render_fps') or spec['fps']) / spec['fps']
cuts = {round(s['start'] * k) for s in spec['shots']}
files = sorted((ep / 'frames').glob('*.png'))
T, LIMIT = 40, 150          # grey-level jump; pixels per 270x480 frame (≈0.1 %)

def load(p):
    return np.asarray(Image.open(p).convert('L').resize((270, 480), Image.BILINEAR), dtype=np.int16)

a, b = load(files[0]), load(files[1])
bad = []
for i in range(2, len(files)):
    c = load(files[i])
    n = i - 1                                     # middle frame of a, b, c
    if not any(abs(n - x) <= 1 for x in cuts):
        flick = (np.abs(b - a) > T) & (np.abs(b - c) > T) & (np.abs(a - c) < T // 3)
        cnt = int(flick.sum())
        if cnt > LIMIT:
            ys, xs = np.nonzero(flick)
            bad.append((cnt, n, int(xs.mean() * 4), int(ys.mean() * 4)))
    a, b = b, c
bad.sort(reverse=True)
for cnt, n, x, y in bad[:15]:
    shot = max((s for s in spec['shots'] if s['start'] * k <= n), key=lambda s: s['start'])['n']
    print(f'frame {n:4d} (shot {shot}): {cnt} flicker px near x={x}, y={y}')
print(f'{len(bad)} flicker frames of {len(files)}')
sys.exit(1 if bad else 0)
