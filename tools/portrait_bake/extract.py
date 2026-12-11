"""Cut the head (with a short neck and both eyeballs) out of the MakeHuman base mesh.

The neck is cut by a plane (faces crossing it are clipped, so the rim is even), then continued by a short
tapered tube (neck.py) whose positions every variant rebuilds from its own sculpted rim."""
import numpy as np
from collections import defaultdict
from core import load_obj, SRC, NECK_Y
import neck
def subdivide(P, tris, VT, tuv, tg):
    """1 -> 4 midpoint split (positions and UVs, each keyed by its own edge so UV seams stay seams)"""
    P = list(map(tuple, P)); VT = list(map(tuple, VT)); pm = {}; um = {}
    def mid(store, table, a, b):
        k = (min(a, b), max(a, b))
        if k not in store: store[k] = len(table); table.append(tuple((np.array(table[a]) + np.array(table[b])) / 2))
        return store[k]
    nt = []; nu = []; ng = []
    for t, u, g in zip(tris, tuv, tg):
        a, b, c = t; ua, ub, uc = u
        ab = mid(pm, P, a, b); bc = mid(pm, P, b, c); ca = mid(pm, P, c, a)
        uab = mid(um, VT, ua, ub); ubc = mid(um, VT, ub, uc); uca = mid(um, VT, uc, ua)
        nt += [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]
        nu += [[ua, uab, uca], [uab, ub, ubc], [uca, ubc, uc], [uab, ubc, uca]]; ng += [g] * 4
    return np.array(P), np.array(nt), np.array(VT), np.array(nu), np.array(ng)
def refine(P, tris, VT, tuv, tg, target):
    """conforming (red-green) refinement: head triangles whose longest edge exceeds target(centroid) split 1 -> 4,
    a neighbour sharing two or three split edges is promoted to 1 -> 4, one sharing a single split edge is halved
    toward its opposite corner, so the surface stays watertight. Positions and UVs are midpoints keyed by edge."""
    P = list(map(tuple, P)); VT = list(map(tuple, VT)); pm = {}; um = {}
    def mid(store, table, a, b):
        k = (min(a, b), max(a, b))
        if k not in store: store[k] = len(table); table.append(tuple((np.array(table[a]) + np.array(table[b])) / 2))
        return store[k]
    A = np.array(P)
    L = np.stack([np.linalg.norm(A[tris[:, i]] - A[tris[:, (i + 1) % 3]], axis=1) for i in range(3)], 1)
    red = (tg == 0) & (L.max(1) > target(A[tris].mean(1))); n0 = red.sum()
    key = lambda a, b: (min(a, b), max(a, b))
    while True:
        split = {key(t[i], t[(i + 1) % 3]) for t in tris[red] for i in range(3)}
        cnt = np.array([sum(key(t[i], t[(i + 1) % 3]) in split for i in range(3)) for t in tris])
        more = ~red & (cnt >= 2)
        if not more.any(): break
        red |= more
    print(f'refine: {n0} triangles over target, {red.sum()} after closure')
    nt = []; nu = []; ng = []
    for t, u, g, r, c in zip(tris, tuv, tg, red, cnt):
        a, b, cc = t; ua, ub, uc = u
        if r:
            ab = mid(pm, P, a, b); bc = mid(pm, P, b, cc); ca = mid(pm, P, cc, a)
            uab = mid(um, VT, ua, ub); ubc = mid(um, VT, ub, uc); uca = mid(um, VT, uc, ua)
            nt += [[a, ab, ca], [ab, b, bc], [ca, bc, cc], [ab, bc, ca]]
            nu += [[ua, uab, uca], [uab, ub, ubc], [uca, ubc, uc], [uab, ubc, uca]]; ng += [g] * 4
        elif c == 1:
            i = next(i for i in range(3) if key(t[i], t[(i + 1) % 3]) in split)
            p, q, o = t[i], t[(i + 1) % 3], t[(i + 2) % 3]; up, uq, uo = u[i], u[(i + 1) % 3], u[(i + 2) % 3]
            m = mid(pm, P, p, q); um_ = mid(um, VT, up, uq)
            nt += [[p, m, o], [m, q, o]]; nu += [[up, um_, uo], [um_, uq, uo]]; ng += [g] * 2
        else:
            nt.append(list(t)); nu.append(list(u)); ng.append(g)
    return np.array(P), np.array(nt), np.array(VT), np.array(nu), np.array(ng)
def clip_neck(V, VT, F, y0=NECK_Y, snap=0.03):
    """body polygons above the plane y0, those crossing it clipped to it (new vertices keyed by edge, UVs by
    UV edge, so seams stay seams); vertices within `snap` of the plane are first moved onto it (no slivers)"""
    V = V.copy(); near = np.abs(V[:, 1] - y0) < snap; V[near, 1] = y0
    V = list(map(tuple, V)); VT = list(map(tuple, VT)); pm = {}; um = {}
    def cut(a, b, ua, ub):
        if a > b: a, b, ua, ub = b, a, ub, ua
        ya, yb = V[a][1], V[b][1]; t = (y0 - ya) / (yb - ya)
        if (a, b) not in pm:
            pm[(a, b)] = len(V); V.append(tuple(np.array(V[a]) + t * (np.array(V[b]) - np.array(V[a]))))
        if (a, b, ua, ub) not in um:
            um[(a, b, ua, ub)] = len(VT); VT.append(tuple(np.array(VT[ua]) + t * (np.array(VT[ub]) - np.array(VT[ua]))))
        return pm[(a, b)], um[(a, b, ua, ub)]
    polys = []
    for g, ids in F:
        if g != 'body': continue
        ys = [V[i][1] for i, _ in ids]
        if max(ys) <= y0 + 1e-9: continue
        if min(ys) >= y0 - 1e-9: polys.append(list(ids)); continue
        out = []
        for k in range(len(ids)):
            (a, ua), (b, ub) = ids[k], ids[(k + 1) % len(ids)]
            ina, inb = V[a][1] >= y0 - 1e-9, V[b][1] >= y0 - 1e-9
            if ina: out.append((a, ua))
            if ina != inb and abs(V[a][1] - y0) > 1e-9 and abs(V[b][1] - y0) > 1e-9: out.append(cut(a, b, ua, ub))
        if len(out) >= 3: polys.append(out)
    return np.array(V), np.array(VT), polys
def boundary_loop(tris):
    ec = defaultdict(int)
    for t in tris:
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])): ec[(min(a, b), max(a, b))] += 1
    adj = defaultdict(list)
    for (a, b), c in ec.items():
        if c == 1: adj[a].append(b); adj[b].append(a)
    s = next(iter(adj)); loop = [s]; prev = None; cur = s
    while True:
        nx = [n for n in adj[cur] if n != prev and n not in loop[-2:]]
        if not nx or nx[0] == s: break
        prev, cur = cur, nx[0]; loop.append(cur)
    assert len(adj) == len(loop), 'neck rim must be a single loop'
    return loop
def main():
    V, VT, F = load_obj(SRC + 'base.obj')
    V, VT, polys = clip_neck(V, VT, F, neck.CUT_Y)
    sel = [(0, ids) for ids in polys]
    for g, ids in F:
        if g == 'helper-l-eye': sel.append((1, ids))
        elif g == 'helper-r-eye': sel.append((2, ids))
    used = sorted({i for _, ids in sel for i, _ in ids}); remap = {o: k for k, o in enumerate(used)}
    tris = []; tuv = []; tg = []
    for g, ids in sel:
        for k in range(1, len(ids) - 1):
            q = [ids[0], ids[k], ids[k + 1]]
            tris.append([remap[i] for i, _ in q]); tuv.append([t for _, t in q]); tg.append(g)
    tris = np.array(tris); tuv = np.array(tuv); tg = np.array(tg); P = V[used]
    from collections_cfg import ACTIVE
    for _ in range(ACTIVE.get('subdivide', 0)): P, tris, VT, tuv, tg = subdivide(P, tris, VT, tuv, tg)
    if ACTIVE.get('refine'):
        # finer hair where the sculpt builds a knot or locks: the sparse MakeHuman crown is stretched up to twice
        # its size by a chignon, too coarse for its coiled layers (dm edge lengths, judged on the base head)
        rf = ACTIVE['refine']; from marks import CENTER
        ax = np.array(rf['axis'], float); ax /= np.linalg.norm(ax); ch = CENTER + np.array([0, 0.12, -0.05])
        def target(c):
            d = c - ch; d /= np.linalg.norm(d, axis=1, keepdims=True)
            knot = d @ ax > np.cos(np.radians(rf['cone']))
            nape = (c[:, 1] > 6.3) & (c[:, 1] < 7.35) & (c[:, 2] < 0.15)
            scalp = (c[:, 1] > 7.3) | ((c[:, 2] < 0.3) & (c[:, 1] > 6.4))
            if not hasattr(target, 'said'): target.said = 1; print('regions knot/nape/scalp', knot.sum(), (nape & ~knot).sum(), (scalp & ~nape & ~knot).sum())
            return np.where(knot, rf['knot'], np.where(nape, rf['nape'], np.where(scalp, rf['scalp'], np.inf)))
        for _ in range(rf.get('passes', 3)): P, tris, VT, tuv, tg = refine(P, tris, VT, tuv, tg, target)
    # ---- the underlap tube below the even cut ----
    loop = neck.ordered_loop(boundary_loop(tris[tg == 0]), P)
    nbr = defaultdict(set)
    for t in tris[tg == 0]:
        for a in t: nbr[a].update(t)
    up = np.array([max(nbr[i] - {i}, key=lambda j: P[j][1] - abs(P[j][0] - P[i][0]) - abs(P[j][2] - P[i][2])) for i in loop])
    M = len(loop); K = neck.RINGS; n0 = len(P)
    rings = np.vstack([loop[None], n0 + np.arange(K * M).reshape(K, M)])  # (K+1, M): ring 0 is the cut
    P = np.vstack([P, neck.tube(P, loop, up).reshape(-1, 3)])
    # its own UV strip at the body's texel density (u around the neck, v down it); the seam column is doubled
    body = tg == 0
    a3 = 0.5 * np.linalg.norm(np.cross(P[tris[body, 1]] - P[tris[body, 0]], P[tris[body, 2]] - P[tris[body, 0]]), axis=1).sum()
    uvt = VT[tuv[body]]
    e1, e2 = uvt[:, 1] - uvt[:, 0], uvt[:, 2] - uvt[:, 0]  # 2D cross (the determinant), as np.cross computed it
    au = 0.5 * np.abs(e1[..., 0] * e2[..., 1] - e1[..., 1] * e2[..., 0]).sum()
    dens = np.sqrt(au / a3)
    R = P[rings]  # (K+1, M, 3)
    seg = np.linalg.norm(np.roll(R, -1, 1) - R, axis=2).mean(0)
    u = np.concatenate([[0], np.cumsum(seg)]) * dens
    vv = np.concatenate([[0], np.cumsum(np.linalg.norm(R[1:] - R[:-1], axis=2).mean(1))]) * dens
    uv0 = len(VT); VT = np.vstack([VT, np.array([[uu, 10.0 - v_] for v_ in vv for uu in u])])
    uvid = lambda k, i: uv0 + k * (M + 1) + i
    st = []; su = []
    for k in range(K):
        for i in range(M):
            j = (i + 1) % M
            a, b, c, d = rings[k, i], rings[k, j], rings[k + 1, j], rings[k + 1, i]
            ua, ub, uc, ud = uvid(k, i), uvid(k, i + 1), uvid(k + 1, i + 1), uvid(k + 1, i)
            # outward winding: the face normal must point away from the neck axis
            nrm = np.cross(P[b] - P[a], P[d] - P[a]); out = (P[a] - R[k].mean(0)) * np.array([1, 0, 1])
            if nrm @ out < 0: st += [[a, d, c], [a, c, b]]; su += [[ua, ud, uc], [ua, uc, ub]]
            else: st += [[a, b, c], [a, c, d]]; su += [[ua, ub, uc], [ua, uc, ud]]
    first_skirt_tri = len(tris)
    tris = np.vstack([tris, st]); tuv = np.vstack([tuv, su]); tg = np.concatenate([tg, np.zeros(len(st), int)])
    np.savez('head.npz', P=P, tris=tris, tuv=tuv, tg=tg, VT=VT, used=np.array(used))
    np.savez('neck.npz', rings=rings, up=up, first_skirt_tri=first_skirt_tri)
    np.save('rimloop.npy', rings[-1])  # the bottom ring: capped by a disc at export
    print(f'head: {len(P)} vertices, {len(tris)} triangles, neck cut {M} + {K} underlap rings')
