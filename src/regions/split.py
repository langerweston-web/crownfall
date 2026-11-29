#!/usr/bin/env python3
"""Crownfall region split. Usage: .venv/bin/python split.py [SCALE=18]
Reads world_data_original.json, writes world_data_regions.json (same dir)."""
import json, math, sys, os, collections
import numpy as np
import shapely
from shapely.geometry import Polygon, MultiPolygon, MultiPoint, Point, box, GeometryCollection
from shapely.ops import unary_union
from shapely.validation import make_valid
from shapely.strtree import STRtree
from sklearn.cluster import KMeans
from scipy.optimize import linear_sum_assignment

HERE = os.path.dirname(os.path.abspath(__file__))
SCALE = float(sys.argv[1]) if len(sys.argv) > 1 else 18.0
NPTS = 1500
SEED = 7

D = json.load(open(os.path.join(HERE, 'world_data_original.json')))
P = D['provinces']; N = D['nations']
issues = []

def polyonly(g):
    """Return a (Multi)Polygon or None from any geometry."""
    if g is None or g.is_empty: return None
    if not g.is_valid: g = make_valid(g)
    if g.is_empty: return None
    if g.geom_type == 'Polygon': return g
    if g.geom_type == 'MultiPolygon': return g
    if hasattr(g, 'geoms'):
        parts = []
        for x in g.geoms:
            x = polyonly(x)
            if x is None: continue
            parts.extend(x.geoms if x.geom_type == 'MultiPolygon' else [x])
        parts = [x for x in parts if not x.is_empty and x.area > 0]
        if not parts: return None
        return parts[0] if len(parts) == 1 else MultiPolygon(parts)
    return None

def parts(g):
    if g is None or g.is_empty: return []
    return list(g.geoms) if g.geom_type == 'MultiPolygon' else [g]

def ring_pts(flat):
    return [(flat[i], flat[i+1]) for i in range(0, len(flat) - 1, 2)]

def mk_poly(flat):
    pts = ring_pts(flat)
    if len(pts) < 3: return None
    return polyonly(make_valid(Polygon(pts)))

def boundary_of(g):
    if g is None or g.is_empty: return None
    try: b = g.boundary
    except Exception: return None
    if b is None or b.is_empty: return None
    return b

# ---------- 1. province geometry ----------
G = []
for p in P:
    rings = [x for x in (mk_poly(r) for r in (p['r'] or [])) if x is not None]
    holes = [x for x in (mk_poly(h) for h in (p['h'] or [])) if x is not None]
    g = unary_union(rings) if rings else None
    if g is not None and holes:
        g = g.difference(unary_union(holes))
    g = polyonly(g)
    if g is None: issues.append(f'province {p["id"]} {p["name"]}: empty geometry')
    G.append(g)

bigA = [max((x.area for x in parts(g)), default=0.0) for g in G]

# ---------- 2. region counts ----------
byNation = collections.defaultdict(list)
for p in P: byNation[p['nid']].append(p['id'])
K = [1] * len(P)
for nid, ids in byNation.items():
    tot = sum(bigA[i] for i in ids)
    if tot <= 0: continue
    kn = int(min(16, max(1, round(math.sqrt(tot) / SCALE))))
    for i in ids:
        K[i] = int(min(10, max(1, round(kn * bigA[i] / tot))))
    for i in ids:
        if G[i] is None: K[i] = 1

# ---------- 3. split ----------
SLOTS = [('Central', 0.0, None)] + \
        [(t, 1.0, a) for t, a in [('East', 0), ('Northeast', 45), ('North', 90), ('Northwest', 135),
                                    ('West', 180), ('Southwest', 225), ('South', 270), ('Southeast', 315)]] + \
        [(t, 0.5, a) for t, a in [('East Central', 0), ('North Central', 90), ('West Central', 180), ('South Central', 270)]]

def sample_inside(g, n, rng):
    x0, y0, x1, y1 = g.bounds
    out = np.empty((0, 2)); tries = 0
    prep = shapely.prepare(g)
    while len(out) < n and tries < 60:
        m = max(n * 4, 2000)
        xs = rng.uniform(x0, x1, m); ys = rng.uniform(y0, y1, m)
        ok = shapely.contains_xy(g, xs, ys)
        out = np.vstack([out, np.column_stack([xs[ok], ys[ok]])]); tries += 1
    return out[:n]

def split_province(i, k):
    g = G[i]; rng = np.random.default_rng(SEED + i)
    pts = sample_inside(g, NPTS, rng)
    if len(pts) < k * 3:
        issues.append(f'province {i} {P[i]["name"]}: too few sample points ({len(pts)}), not split'); return [g]
    km = KMeans(n_clusters=k, n_init=10, random_state=SEED).fit(pts)
    C = km.cluster_centers_
    env = box(*g.buffer(50).bounds)
    vor = shapely.voronoi_polygons(MultiPoint([tuple(c) for c in C]), extend_to=env)
    cells = list(vor.geoms)
    out = []
    for c in C:
        pt = Point(c)
        cell = next((v for v in cells if v.contains(pt) or v.touches(pt)), None)
        if cell is None:
            cell = min(cells, key=lambda v: v.distance(pt))
        piece = polyonly(g.intersection(cell))
        if piece is not None and piece.area > 0.5: out.append(piece)
    # anything left over (numerical gaps) goes to the nearest piece
    rest = polyonly(g.difference(unary_union(out))) if out else None
    if rest is not None and rest.area > 0.01:
        for r in parts(rest):
            j = min(range(len(out)), key=lambda t: out[t].distance(r))
            out[j] = polyonly(unary_union([out[j], r])) or out[j]
    return out if out else [g]

def name_cells(parent, pieces):
    if len(pieces) == 1: return [parent]
    pc = G_parent_center
    cc = [q.representative_point() if q.centroid.is_empty else q.centroid for q in pieces]
    vec = [(c.x - pc[0], -(c.y - pc[1])) for c in cc]  # screen y down -> flip
    rad = [math.hypot(*v) for v in vec]; mr = max(rad) or 1.0
    cost = np.zeros((len(pieces), len(SLOTS)))
    for a, (v, r) in enumerate(zip(vec, rad)):
        rn = r / mr; ang = math.degrees(math.atan2(v[1], v[0])) % 360
        for b, (tag, sr, sa) in enumerate(SLOTS):
            if sa is None: d = 0.0
            else:
                d = abs(ang - sa) % 360; d = min(d, 360 - d)
            cost[a, b] = d / 45.0 * rn + abs(rn - sr) * 1.5
    ri, ci = linear_sum_assignment(cost)
    names = [None] * len(pieces)
    for a, b in zip(ri, ci):
        tag = SLOTS[b][0]
        names[a] = f'{tag} {parent}' if ' ' not in parent else f'{parent} ({tag})'
    return names

R = []  # regions: dict(geom, par, name)
for i, p in enumerate(P):
    if G[i] is None:
        R.append(dict(geom=None, par=i, name=p['name'])); continue
    pieces = split_province(i, K[i]) if K[i] > 1 else [G[i]]
    G_parent_center = (G[i].centroid.x, G[i].centroid.y)
    for g, nm in zip(pieces, name_cells(p['name'], pieces)):
        R.append(dict(geom=g, par=i, name=nm))

# ---------- 4. names: global dedupe ----------
cnt = collections.Counter(r['name'] for r in R)
for r in R:
    if cnt[r['name']] > 1:
        r['name'] = f"{r['name']} ({N[P[r['par']]['nid']]['name']})"
RENAME = {'Guadeloupe (Netherlands)': 'Caribbean Netherlands', 'Guadeloupe (France)': 'French Guiana'}
for r in R:
    r['parName'] = P[r['par']]['name']
    if r['name'] in RENAME:
        r['name'] = RENAME[r['name']]; r['parName'] = r['name']

# ---------- 5. adjacency ----------
nR = len(R)
B = [r['geom'].buffer(1.5) if r['geom'] is not None else None for r in R]
origN = [set(p['n'] or []) for p in P]
origS = [set(p['s'] or []) for p in P]
nbr = [set() for _ in range(nR)]
idx = [k for k in range(nR) if B[k] is not None]
tree = STRtree([B[k] for k in idx])
for a in idx:
    for t in tree.query(B[a]):
        b = idx[int(t)]
        if b <= a: continue
        pa, pb = R[a]['par'], R[b]['par']
        if pa != pb and pb not in origN[pa]: continue
        try: ar = B[a].intersection(B[b]).area
        except Exception: ar = 0
        if ar > 3: nbr[a].add(b); nbr[b].add(a)

regs_of = collections.defaultdict(list)
for k, r in enumerate(R): regs_of[r['par']].append(k)

def gdist(a, b):
    ga, gb = R[a]['geom'], R[b]['geom']
    if ga is None or gb is None: return 1e18
    return ga.distance(gb)

# every original land link must survive at region level
fix_n = 0
for pa in range(len(P)):
    for pb in origN[pa]:
        if pb <= pa: continue
        if any(b in nbr[a] for a in regs_of[pa] for b in regs_of[pb]): continue
        a, b = min(((a, b) for a in regs_of[pa] for b in regs_of[pb]), key=lambda t: gdist(*t))
        nbr[a].add(b); nbr[b].add(a); fix_n += 1
if fix_n: issues.append(f'{fix_n} original land links had no buffered overlap; joined closest region pair')

# coastal
coast = [False] * nR
for i, p in enumerate(P):
    ks = regs_of[i]
    if not p['co'] or G[i] is None: continue
    bnd = boundary_of(G[i])
    if bnd is None: continue
    land = [G[j].buffer(1.5) for j in origN[i] if G[j] is not None]
    cl = bnd.difference(unary_union(land)) if land else bnd
    if cl is None or cl.is_empty:
        cl = bnd  # parent is flagged coastal but every edge is shared; keep whole boundary
    if len(ks) == 1: coast[ks[0]] = True; continue
    for k in ks:
        if B[k] is None: continue
        try: L = B[k].intersection(cl).length
        except Exception: L = 0
        if L > 1.0: coast[k] = True
    if not any(coast[k] for k in ks):
        coast[max(ks, key=lambda k: B[k].intersection(cl).length if B[k] is not None else 0)] = True

# sea links
sea = [set() for _ in range(nR)]
for pa in range(len(P)):
    for pb in origS[pa]:
        if pb <= pa: continue
        A = [k for k in regs_of[pa] if coast[k]] or regs_of[pa]
        Bs = [k for k in regs_of[pb] if coast[k]] or regs_of[pb]
        ds = [(gdist(a, b), a, b) for a in A for b in Bs]
        best = min(d for d, _, _ in ds)
        for d, a, b in ds:
            if d <= best * 1.6 + 40: sea[a].add(b); sea[b].add(a)

# isolated regions (e.g. island cells) whose parent had links: link to nearest sibling by sea
fix_iso = 0
for k in range(nR):
    if R[k]['geom'] is None or nbr[k] or sea[k]: continue
    pa = R[k]['par']
    if not origN[pa] and not origS[pa]: continue
    sib = [j for j in regs_of[pa] if j != k]
    if sib:
        j = min(sib, key=lambda j: gdist(k, j)); sea[k].add(j); sea[j].add(k); fix_iso += 1
if fix_iso: issues.append(f'{fix_iso} isolated region cells linked by sea to nearest sibling')

# ---------- 5b. shared borders (v2: graphics' exact-edge outlines need identical vertices) ----------
# Regions are cut from Natural Earth provinces whose borders don't line up exactly, and the old per-region
# simplify moved each side of a shared border independently. Clean the whole map as one polygon coverage
# (no overlaps, gaps narrower than GAP filled, vertices within SNAP merged, shared edges identical), then
# simplify it as a coverage so both sides of every border keep the same points. Only the drawn rings change;
# ids, names, nids, links, pop and capitals are computed from the original pieces as before.
GAP = float(os.environ.get('CF_GAP', 6.0)); SNAP = float(os.environ.get('CF_SNAP', 1.5))
cov_idx = [k for k in range(nR) if R[k]['geom'] is not None]
cov_in = [R[k]['geom'] for k in cov_idx]
cov_c = shapely.coverage_clean(cov_in, gap_width=GAP, snapping_distance=SNAP, merge_strategy='min_area')  # overlaps go to the smaller piece (Lesotho, Vatican stay)
cov_s = shapely.coverage_simplify(cov_c, 0.4, simplify_boundary=True)
DRAW = [None] * nR
ok_shape = lambda g, g0: g is not None and not g.is_empty and g.area >= 0.25 * g0.area
unsimp, lost = [], []
for k, g0, gc, gs in zip(cov_idx, cov_in, cov_c, cov_s):
    gc = polyonly(gc) if gc is not None and not gc.is_empty else None
    gs = polyonly(gs) if gs is not None and not gs.is_empty else None
    if ok_shape(gs, g0): DRAW[k] = gs
    elif ok_shape(gc, g0): DRAW[k] = gc; unsimp.append(R[k]['name'])   # tiny: cleaned but not simplified
    else: lost.append(R[k]['name'])                                     # keep its own outline
if unsimp: issues.append(f'{len(unsimp)} tiny regions kept unsimplified (cleaned) borders: {", ".join(unsimp)}')
if lost: issues.append(f'{len(lost)} regions vanished in the coverage clean; kept their own outline: {", ".join(lost)}')
print(f'coverage: {len(cov_idx)} regions cleaned (gap {GAP}, snap {SNAP}), valid={bool(shapely.coverage_is_valid(cov_s))}')

# ---------- 6. output ----------
def flat_ring(coords):
    pts = []
    for x, y in coords:
        q = (int(round(x)), int(round(y)))
        if not pts or pts[-1] != q: pts.append(q)
    if len(pts) >= 2 and pts[0] == pts[-1]: core = pts[:-1]
    else: core = pts
    if len(set(core)) < 3: return None
    core.append(core[0])
    return [v for q in core for v in q]

out = []
for k, r in enumerate(R):
    p = P[r['par']]; g = r['geom']
    if g is None:
        # no usable geometry (tiny atoll): keep original outline, remap links to region ids
        e = dict(p); e.update(id=k, par=r['par'], parName=r['parName'], name=r['name'], n=sorted(nbr[k]),
                              s=(sorted(sea[k]) if sea[k] or p['s'] is not None else None), co=1 if p['co'] else 0)
        out.append(e); continue
    if DRAW[k] is not None: sg = DRAW[k]
    else:
        sg = g.simplify(0.4, preserve_topology=True)
        sg = polyonly(sg) or g
    rings, holes = [], []
    for part in parts(sg):
        fr = flat_ring(part.exterior.coords)
        if fr: rings.append(fr)
        for it in part.interiors:
            fh = flat_ring(it.coords)
            if fh: holes.append(fh)
    if not rings:
        issues.append(f'region {k} {r["name"]}: no rings after simplify, using unsimplified')
        for part in parts(g):
            fr = flat_ring(part.exterior.coords)
            if fr: rings.append(fr)
    x0, y0, x1, y1 = sg.bounds
    rp = g.representative_point()
    if not sg.buffer(0.5).contains(Point(round(rp.x), round(rp.y))): rp = sg.representative_point()
    share = g.area / G[r['par']].area if G[r['par']].area > 0 else 1.0
    out.append(dict(id=k, name=r['name'], nid=p['nid'], r=rings, h=holes or None,
                    bb=[int(math.floor(x0)), int(math.floor(y0)), int(math.ceil(x1)), int(math.ceil(y1))],
                    cx=int(round(rp.x)), cy=int(round(rp.y)), pop=int(round(p['pop'] * share)),
                    w=p['w'], cap=0, n=sorted(nbr[k]),
                    s=(sorted(sea[k]) if sea[k] or p['s'] is not None else None),
                    co=1 if coast[k] else 0, par=r['par'], parName=r['parName']))

# capitals
for i, p in enumerate(P):
    if not p['cap']: continue
    ks = regs_of[i]
    pt = Point(p['cx'], p['cy'])
    hit = [k for k in ks if R[k]['geom'] is not None and R[k]['geom'].buffer(0.01).contains(pt)]
    k = hit[0] if hit else min(ks, key=lambda k: R[k]['geom'].distance(pt) if R[k]['geom'] is not None else 1e18)
    out[k]['cap'] = 1

D2 = {key: (out if key == 'provinces' else val) for key, val in D.items()}
json.dump(D2, open(os.path.join(HERE, 'world_data_regions.json'), 'w'), separators=(',', ':'))

# ---------- 7. report + validation ----------
fails = []
names = collections.Counter(e['name'] for e in out)
d = [n for n, c in names.items() if c > 1]
if d: fails.append(f'duplicate names: {d[:10]}')
import re
dig = [e['name'] for e in out if re.search(r' \d+$', e['name'])]
if dig: fails.append(f'names ending in digits: {dig[:10]}')
if any(e['id'] != k for k, e in enumerate(out)): fails.append('id != index')
asym = [(k, j) for k, e in enumerate(out) for j in e['n'] if k not in out[j]['n']]
if asym: fails.append(f'asymmetric n: {asym[:10]}')
asyms = [(k, j) for k, e in enumerate(out) for j in (e['s'] or []) if k not in (out[j]['s'] or [])]
if asyms: fails.append(f'asymmetric s: {asyms[:10]}')
iso = [(k, e['name']) for k, e in enumerate(out) if e['nid'] is not None and not e['n'] and not e['s']
       and (P[e['par']]['n'] or P[e['par']]['s'])]
if iso: fails.append(f'isolated regions: {iso[:10]}')
caps = collections.Counter(e['nid'] for e in out if e['cap'])
ocaps = collections.Counter(p['nid'] for p in P if p['cap'])
if caps != ocaps: fails.append('capital count per nation changed')
if any(not e['r'] for e in out): fails.append('region with no rings')
popdiff = abs(sum(e['pop'] for e in out) - sum(p['pop'] for p in P))
if popdiff > len(out): fails.append(f'pop total off by {popdiff}')
if D2['nations'] != D['nations']: fails.append('nations changed')

nid_of = {n['name']: k for k, n in enumerate(N)}
print(f'SCALE={SCALE}  total regions: {len(out)}  (from {len(P)} provinces)')
for nm in ['Germany', 'France', 'Poland', 'Italy', 'Belgium', 'Luxembourg', 'Russia', 'China', 'United Kingdom', 'Spain']:
    if nm not in nid_of: print(f'  {nm}: not found'); continue
    rs = [e for e in out if e['nid'] == nid_of[nm]]
    byp = collections.defaultdict(list)
    for e in rs: byp[e['parName']].append(e['name'])
    print(f'  {nm}: {len(rs)}')
    for pn, ns in byp.items(): print(f'      [{pn}] {len(ns)}: ' + ', '.join(ns))
single = sum(1 for nid, ids in byNation.items() if sum(1 for e in out if e['nid'] == nid) == 1)
print(f'  single-region nations: {single} of {len(N)}')
print('notes:', *issues, sep='\n  - ') if issues else print('notes: none')
print('VALIDATION FAILURES:', *fails, sep='\n  - ') if fails else print('validation: all checks passed')
