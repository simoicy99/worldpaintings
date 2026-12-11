import numpy as np
from core import raster, vertex_normals
from marks import *; from camera import *
from collections_cfg import ACTIVE
VIEWS = ('front', 'side', 'back')  # the study sheet's own views (silhouettes and hair class come only from these)
def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def adjacency(tris, n):
    e = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]])
    e = np.unique(e, axis=0); return e
def laplace(x, E, n, it=10, lam=0.5, fixed=None):
    deg = np.bincount(E[:, 0], minlength=n).astype(float)
    for _ in range(it):
        s = np.zeros_like(x); np.add.at(s, E[:, 0], x[E[:, 1]])
        avg = s / np.maximum(deg, 1)[(...,) + (None,) * (x.ndim - 1)]
        nx = x + lam * (avg - x)
        if fixed is not None: nx[fixed] = x[fixed]
        x = nx
    return x
EAR = None  # per-vertex ear membership (from MakeHuman's ear UV islands), set by the driver
def zones(P0):
    """geometric priors on the base MakeHuman head (dm)"""
    x, y, z = P0.T; ax = np.abs(x)
    ear = EAR.astype(float) if EAR is not None else smoothstep(0.66, 0.74, ax) * smoothstep(6.80, 6.90, y) * (1 - smoothstep(7.45, 7.55, y)) * smoothstep(0.25, 0.33, z) * (1 - smoothstep(0.68, 0.76, z))
    face = smoothstep(0.85, 1.15, z) * smoothstep(6.0, 6.2, y) * (1 - smoothstep(7.5, 7.75, y)) * (1 - smoothstep(0.55, 0.75, ax))
    scalp = np.maximum(smoothstep(7.45, 7.7, y), (1 - smoothstep(0.35, 0.6, z)) * smoothstep(6.35, 6.6, y))
    scalp = np.maximum(scalp, (1 - smoothstep(0.65, 0.85, z)) * smoothstep(7.0, 7.3, y))  # temples above ears
    scalp = scalp * (1 - face) * (1 - ear)
    forehead = smoothstep(7.45, 7.65, y) * smoothstep(0.9, 1.1, z)
    beard = (1 - smoothstep(6.95, 7.15, y)) * smoothstep(0.35, 0.55, z) * (1 - ear)
    lips = (1 - smoothstep(0.24, 0.32, ax)) * smoothstep(6.53, 6.58, y) * (1 - smoothstep(6.74, 6.8, y)) * smoothstep(1.3, 1.4, z)
    nose = (1 - smoothstep(0.2, 0.28, ax)) * smoothstep(6.76, 6.82, y) * smoothstep(1.35, 1.45, z)
    beard = beard * (1 - lips) * (1 - nose)
    return dict(ear=ear, face=face, scalp=scalp, forehead=forehead, beard=beard, lips=lips, nose=nose)
def sample(img, xy):
    H, W = img.shape[:2]; x = np.clip(xy[:, 0], 0, W - 1.001); y = np.clip(xy[:, 1], 0, H - 1.001)
    x0 = x.astype(int); y0 = y.astype(int); fx = x - x0; fy = y - y0
    if img.ndim == 3: fx = fx[:, None]; fy = fy[:, None]
    return (img[y0, x0] * (1 - fx) * (1 - fy) + img[y0, x0 + 1] * fx * (1 - fy) + img[y0 + 1, x0] * (1 - fx) * fy + img[y0 + 1, x0 + 1] * fx * fy)
def visibility(P, tris, cams, v):
    """per view: projected xy, depth, visible flag, cosine to the viewer"""
    N = vertex_normals(P, tris); out = {}
    y0, y1 = CELLS['rows'][v]
    for vw in VIEWS:
        xy, z = project(P, cams[vw], vw, CENTER)
        x0 = int(xy[:, 0].min()) - 4; X1 = int(xy[:, 0].max()) + 4; Y0 = int(xy[:, 1].min()) - 4; Y1 = int(xy[:, 1].max()) + 4
        loc = xy - [x0, Y0]
        dep, tid, bary = raster(loc, z, tris, X1 - x0, Y1 - Y0)
        d = sample(np.where(np.isfinite(dep), dep, -1e9), loc - 0.5)
        dyaw, pitch, roll = cams[vw][:3]; R = rotmat(dyaw, pitch, roll); r, u, f = basis(vw)
        cos = (N @ R.T) @ f
        vis = (z >= d - 0.04) & (cos > 0.05) & (xy[:, 1] > y0) & (xy[:, 1] < y1)
        out[vw] = (xy, z, vis, cos)
    return out
def mirror_view(P):
    return P * np.array([-1, 1, 1.0])
def radial_field(c3, dirs, cams, v, mask, s_exit_class=None, maxr=6.0, bound=False, all_views=None):
    """silhouette radius (dm) along each 3D direction from c3, blended over views (+ hull bound)."""
    est = np.zeros(len(dirs)); wsum = np.zeros(len(dirs)); hull = np.full(len(dirs), 99.0)
    for vw, mirror in (('front', False), ('back', False), ('side', False), ('side', True)):
        cam = cams[vw]; dyaw, pitch, roll, s, tx, ty = cam
        R = rotmat(dyaw, pitch, roll); r, u, f = basis(vw)
        D = dirs * np.array([-1, 1, 1.0]) if mirror else dirs
        if vw == 'side':
            sel = (dirs[:, 0] < 0) if mirror else (dirs[:, 0] >= 0)
        else:
            sel = (dirs[:, 2] >= -0.3) if vw == 'front' else (dirs[:, 2] < 0.3)
        DR = D @ R.T; d2 = np.stack([DR @ r, -(DR @ u)], -1); ell = np.linalg.norm(d2, axis=1)
        d2n = d2 / np.maximum(ell, 1e-6)[:, None]
        cxy, _ = project(c3[None] * np.array([-1, 1, 1.0]) if mirror else c3[None], cam, vw, CENTER)
        y0, y1 = CELLS['rows'][v]; X0, X1 = CELLS['cols'][vw]
        steps = np.arange(0, maxr * s, 0.5 * max(1.0, s / 150))  # half-pixel steps, coarser on large sheets
        pts = cxy[0][None, None] + steps[None, :, None] * d2n[:, None]
        inside = (pts[..., 0] > X0) & (pts[..., 0] < X1 - 1) & (pts[..., 1] > y0) & (pts[..., 1] < y1 - 1)
        m = sample(mask, pts.reshape(-1, 2)).reshape(pts.shape[:2]) > 0.5
        m &= inside
        if s_exit_class is not None:  # must have entered the class, then leave it for good (bridges lips / gaps)
            K = int(0.14 * s / 0.5)
            mm = m.copy()
            for k in range(1, K): mm[:, :-k] |= m[:, k:]
            m = mm
            entered = np.maximum.accumulate(m, axis=1)
            outside = entered & ~m
            first_out = np.where(outside.any(1), outside.argmax(1), len(steps) - 1)
            first_out = np.where(entered.any(1), first_out, 0)
        else:
            outside = ~m
            first_out = np.where(outside.any(1), outside.argmax(1), len(steps) - 1)
        rho = steps[first_out] / s
        w = ell ** 4 * sel
        if vw in ('front', 'back'):
            w = w * (1 / (1 + np.exp(-6 * (dirs[:, 2] if vw == 'front' else -dirs[:, 2]))))
        est += w * rho; wsum += w
        # a painted silhouette bounds every point of the head, near side or far: with ACTIVE['hull_all'] each view
        # clips all directions (a yawed profile otherwise lets the far side of the crown rise past the outline)
        ok = ((sel | ((ACTIVE.get('hull_all', False) if all_views is None else all_views) and s_exit_class is None)) & (ell > 0.25))
        hull[ok] = np.minimum(hull[ok], rho[ok] / ell[ok])
    est = est / np.maximum(wsum, 1e-9)
    if bound: return hull, wsum  # the strict bound only: no view's outline is crossed
    return np.minimum(est, hull), wsum

def triangulate(ells, cams):
    """a 3D point (MakeHuman dm) from its painted pixel position in several views (least squares)"""
    A = []; b = []
    for vw, e in ells.items():
        o, _ = project(CENTER[None], cams[vw], vw, CENTER)
        J = np.stack([project(CENTER[None] + d[None], cams[vw], vw, CENTER)[0][0] - o[0] for d in np.eye(3)], -1)
        A.append(J); b.append(np.array(e[:2], float) - o[0])
    p, *_ = np.linalg.lstsq(np.concatenate(A), np.concatenate(b), rcond=None)
    return CENTER + p
def bun_radius(c3, dirs, bun, cams):
    """far intersection of the rays c3 + t*dir with the chignon ellipsoid (0 where a ray misses it). The bun is
    triangulated from its painted outline in the profile and back views: its centre, its width from the back,
    its depth from the profile, its height from both"""
    bc = triangulate(bun, cams)
    s = cams['back'][3]
    rad = np.array([bun['back'][2], 0.5 * (bun['back'][3] + bun['side'][3]), bun['side'][2]]) / s
    o = (c3 - bc) / rad; d = dirs / rad
    A = (d * d).sum(1); B = 2 * (d @ o); C = o @ o - 1
    disc = B * B - 4 * A * C
    t = np.where(disc > 0, (-B + np.sqrt(np.maximum(disc, 0))) / (2 * A), 0)
    chord = np.sqrt(np.maximum(disc, 0)) / A  # far - near: fades the bun out toward its tangent rays (no step)
    return np.maximum(t, 0), smoothstep(0.0, 0.35, chord), bc, rad
def hairness(P, tris, cams, v, hairp):
    """painted hair probability per vertex, from the views that see it (right side read mirrored from the profile)"""
    vis = visibility(P, tris, cams, v)
    Pm = mirror_view(P); vism = visibility(Pm, tris[:, ::-1], cams, v)
    acc = np.zeros(len(P)); ws = np.zeros(len(P))
    items = [(vis['front'], np.ones(len(P), bool)), (vis['back'], np.ones(len(P), bool)),
             (vis['side'], P[:, 0] >= 0), (vism['side'], P[:, 0] < 0)]
    for (xy, z, vv, cos), use in items:
        w = vv * use * np.clip(cos, 0, 1) ** 2
        acc += w * sample(hairp, xy); ws += w
    return acc / np.maximum(ws, 1e-6), ws
def sculpt(v, P0, P, tris, cams, fg, hairp, bearded):
    Z = zones(P0); n = len(P); E = adjacency(tris, n)
    h, hw = hairness(P, tris, cams, v, hairp)
    known = hw > 0.08
    for _ in range(4): h = laplace(h, E, n, it=40, lam=1.0, fixed=known)  # fill unseen undersides from their neighbours
    h = laplace(h, E, n, it=4)
    ch = CENTER + np.array([0, 0.12, -0.05])
    dv = P - ch; r0 = np.linalg.norm(dv, axis=1); dirs = dv / r0[:, None]
    R, _ = radial_field(ch, dirs, cams, v, fg.astype(np.float32))
    ds = np.clip(R - r0, -0.3, ACTIVE.get('hair_max', 0.65))
    if ACTIVE.get('bun'):
        # under the chignon the hair is a swept shell, not the knot's own outline: inside the knot's footprint the
        # silhouette radius is replaced by a harmonic fill from the hair around it, so the knot can stand on it
        _, fp, _, _ = bun_radius(ch, dirs, ACTIVE['bun'], cams)
        free = fp < 0.02; dsf = ds.copy()
        for _ in range(6): dsf = laplace(dsf, E, n, it=60, lam=1.0, fixed=free)
        ds = ds * (1 - fp) + np.minimum(ds, dsf) * fp
    ws = np.clip(Z['scalp'] + Z['forehead'] * smoothstep(0.35, 0.7, h), 0, 1)
    # bald skin may only tuck in or grow a little; hair may grow
    ds = np.where(h < 0.5, np.minimum(ds, 0.06 + 0.5 * np.maximum(ds, 0) * h), ds)
    D = (ws * ds)[:, None] * dirs
    if bearded:
        cb = np.array([0, 6.62, 0.95])
        db = P - cb; rb = np.linalg.norm(db, axis=1); bd = db / rb[:, None]
        mask = (hairp > 0.5).astype(np.float32) * fg
        Rb, _ = radial_field(cb, bd, cams, v, mask, s_exit_class=True)
        dbm = np.clip(Rb - rb, 0, ACTIVE.get('beard_max', {}).get(v, 0.85))
        wb = Z['beard'] * smoothstep(0.3, 0.65, h)
        if v in ACTIVE.get('moustache_only', ()):  # only the moustache stands off the skin; stubble stays paint
            x, y, z = P0.T
            wb = wb * smoothstep(6.68, 6.74, y) * (1 - smoothstep(6.9, 6.97, y)) * smoothstep(1.0, 1.15, z) * (1 - smoothstep(0.42, 0.55, np.abs(x)))
        wb = np.maximum(wb, Z['lips'] * 0)
        Db = (wb * dbm)[:, None] * bd
        D = np.where((ws * np.abs(ds) > wb * dbm)[:, None], D, Db) if False else D * (1 - wb[:, None]) + Db
    D = laplace(D, E, n, it=12, lam=0.5)
    # ears ride out with the hair at 70%, so they stay proud of it
    ear = Z['ear'] > 0.5
    ring = (Z['ear'] < 0.05) & (np.linalg.norm((P0 - np.array([0.78, 7.17, 0.48])) * np.array([0, 1, 1]), axis=1) < 0.45) & (np.abs(P0[:, 0]) > 0.55)
    for side in (1, -1):
        e = ear & (np.sign(P0[:, 0]) == side); rr = ring & (np.sign(P0[:, 0]) == side)
        if rr.any(): D[e] = 0.45 * D[rr].mean(0)
    D = laplace(D, E, n, it=3, lam=0.3)
    if ACTIVE.get('nape_taper'):
        # hair at the nape thins into the neck (a slope the back view paints), not a ledge with an unseen underside
        a, b = ACTIVE['nape_taper']
        D = D * (1 - (1 - smoothstep(a, b, P0[:, 1])) * (1 - smoothstep(0.35, 0.6, P0[:, 2])))[:, None]
    if ACTIVE.get('bun'):
        # the chignon: a smooth mass of its own (an ellipsoid fitted to its painted outline), joined to the swept hair
        # with a soft maximum - a fillet, never a second skull. Added after the hair's smoothing, which would halve it
        # on the coarse crown; everything it covers is hair.
        Q = P + D; dq = Q - ch; r1 = np.linalg.norm(dq, axis=1); dq = dq / r1[:, None]
        tb, wb_, bc, brad = bun_radius(ch, dq, ACTIVE['bun'], cams)
        k = ACTIVE.get('bun_fillet', 0.16)
        Rb = r1 + wb_ * np.maximum(0.5 * (r1 + tb + np.sqrt((r1 - tb) ** 2 + k * k)) - r1, 0) * ws
        if ACTIVE.get('hull_all'):
            # the knot too stays inside every painted outline (an ellipsoid's shoulders overshoot the round of it)
            # (under the pin there is hair: inside the knot's painted outline the cut-out jewel counts as hair)
            fk = fg.copy()
            try: cres = np.load('crescent.npy')
            except FileNotFoundError: cres = None
            if cres is not None:
                yy, xx = np.mgrid[0:fg.shape[0], 0:fg.shape[1]]
                for vw, (cx, cy, rx, ry) in ACTIVE['bun'].items():
                    fk = np.maximum(fk, (cres & ((((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2) < 1)).astype(fk.dtype))
            # the knot is drawn by the profile and the back; from the front it only peeks over the swept hair
            x0, x1 = CELLS['cols']['front']; fk[:, x0:x1] = 1
            Rk, _ = radial_field(ch, dq, cams, v, fk, bound=True, all_views=False)
            lim = np.maximum(Rk, r1); kk = 0.08  # a soft minimum: where an outline trims the knot it rounds, no facet
            Rb = np.where(Rb > r1, 0.5 * (Rb + lim - np.sqrt((Rb - lim) ** 2 + kk * kk)), Rb)
            Rb = np.maximum(Rb, r1)
        add = laplace((Rb - r1)[:, None] * dq, E, n, it=2, lam=0.3)
        D = D + add
        Z['knot'] = smoothstep(0.02, 0.12, np.linalg.norm(add, axis=1))
        h = np.maximum(h, smoothstep(0.0, 0.08, np.linalg.norm(add, axis=1)))
    if ACTIVE.get('nape_locks'):
        # the curls hanging at the nape: hair grown out of the neck along rays from a point inside the nape, to
        # where the painted hair mask ends (like a beard), only below the swept mass and only where hair is painted
        nl = ACTIVE['nape_locks']; cn = np.array(nl['center'], float)
        Q = P + D; dn = Q - cn; rn = np.linalg.norm(dn, axis=1); bn = dn / rn[:, None]
        mask = (hairp > 0.5).astype(np.float32) * fg
        Rn, _ = radial_field(cn, bn, cams, v, mask, s_exit_class=True)
        x, y, z = P0.T
        band = (1 - smoothstep(nl['top'] - 0.15, nl['top'], y)) * smoothstep(nl['bottom'], nl['bottom'] + nl.get('slope', 0.12), y) \
            * (1 - smoothstep(0.2, 0.45, z)) * smoothstep(0.35, 0.6, h)
        dl = np.clip(Rn - rn, 0, nl['max']) * band
        dl = laplace(dl, E, n, it=10, lam=0.5)  # rounded locks, no sawtooth fringe
        D = D + dl[:, None] * bn
        Z['locks'] = smoothstep(0.01, 0.05, dl)
    return P + D, h, Z
