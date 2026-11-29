#!/usr/bin/env python3
"""Ring sanity for a world data JSON: invalid / self-intersecting rings, degenerate rings, area change vs another file."""
import json, sys
from shapely.geometry import Polygon
from shapely.validation import explain_validity
def load(f): return json.load(open(f))['provinces']
pts = lambda r: [(r[i], r[i+1]) for i in range(0, len(r) - 1, 2)]
def stats(P):
    bad = []; deg = 0; A = []
    for p in P:
        a = 0
        for r in (p['r'] or []) + (p.get('h') or []):
            q = pts(r)
            if len(set(q)) < 3: deg += 1; continue
            pg = Polygon(q)
            if not pg.is_valid: bad.append((p['id'], p['name'], explain_validity(pg)[:40]))
        for r in p['r'] or []:
            if len(set(pts(r))) >= 3: a += abs(Polygon(pts(r)).area)
        for r in p.get('h') or []:
            if len(set(pts(r))) >= 3: a -= abs(Polygon(pts(r)).area)
        A.append(a)
    return bad, deg, A
for f in sys.argv[1:]:
    bad, deg, A = stats(load(f))
    print(f, 'invalid rings:', len(bad), 'degenerate rings:', deg, 'total area:', round(sum(A)))
    for b in bad[:12]: print('   ', b)
if len(sys.argv) == 3:
    _, _, A0 = stats(load(sys.argv[1])); _, _, A1 = stats(load(sys.argv[2]))
    ch = sorted(((abs(b - a) / max(a, 1), i, round(a), round(b)) for i, (a, b) in enumerate(zip(A0, A1))), reverse=True)
    print('biggest relative area changes:', ch[:6])
