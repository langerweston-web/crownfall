#!/usr/bin/env python3
"""Border check for the region map (matches gfx_perf_ops.js GFX28 exact-edge matching).
Usage: .venv/bin/python border_check.py [world_data.json]
 - zero-edge pairs: neighbour pairs (p.n) with no identical edge (graphics' 56), split by real shared length
 - stray edges: unmatched edges whose midpoint lies within 0.5px of a neighbour's border (these draw dark)"""
import json, sys, os, collections
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
f = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'world_data_regions.json')
P = json.load(open(f))['provinces']
rings = lambda p: (p['r'] or []) + (p.get('h') or [])
pts = lambda r: [(r[i], r[i+1]) for i in range(0, len(r) - 1, 2)]
m = {}
for pi, p in enumerate(P):
    for r in rings(p):
        q = pts(r)
        for i in range(len(q)):
            a, b = q[i], q[(i+1) % len(q)]
            if a == b: continue
            m.setdefault((a, b) if a < b else (b, a), set()).add(pi)
share = collections.Counter(tuple(sorted(s)) for s in m.values() if len(s) == 2)
BND = {}
def bnd(i):
    if i not in BND: BND[i] = unary_union([LineString(pts(r)) for r in rings(P[i])])
    return BND[i]
out = {'same': [0, 0, 0], 'cross': [0, 0, 0]}  # zero-edge pairs, of which touch only (<1px), stray edges
for a, p in enumerate(P):
    for b in p['n'] or []:
        if b <= a or share[(a, b)]: continue
        lab = 'same' if p['nid'] == P[b]['nid'] else 'cross'
        out[lab][0] += 1
        if bnd(a).intersection(bnd(b).buffer(0.5)).length < 1.0: out[lab][1] += 1
        elif lab == 'same': print('   real border, no shared edge:', a, p['name'], '|', b, P[b]['name'])
for k, s in m.items():
    if len(s) != 1: continue
    pi = next(iter(s)); mid = Point((k[0][0] + k[1][0]) / 2, (k[0][1] + k[1][1]) / 2)
    for j in P[pi]['n'] or []:
        if bnd(j).distance(mid) <= 0.5:
            out['same' if P[pi]['nid'] == P[j]['nid'] else 'cross'][2] += 1; break
print(f'{os.path.basename(f)}: {len(P)} regions')
for lab in ('same', 'cross'):
    z, t, s = out[lab]
    print(f'  {lab}-country: {z} neighbour pairs with no identical edge ({t} of them only touch at a point), {s} stray edges on a border')
