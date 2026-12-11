import numpy as np
from marks import *; from camera import *
VIEWS = tuple(CELLS['cols'])  # front, side, back (+ rside: the museum's own profile, Madame X)
OWN_SCALE = ('rside',)  # cells cut from another picture: their own scale, not the sheet's
SIGMA = 0.32
def obs(v):
    for view in VIEWS:
        for k, t in SHEET[v].get(view, {}).items():
            yield view, k, np.array(t[:2], float), (t[2] if len(t) > 2 else 1.0)
def fit_cams(v, M, cams=None, s_shared=None):
    """joint fit: shared scale over the sheet's views (own scale for OWN_SCALE cells); per view dyaw,pitch,roll,tx,ty"""
    vs = [vw for vw in VIEWS if SHEET[v].get(vw)]
    own = [vw for vw in vs if vw in OWN_SCALE]
    # param vector: s, per view (dyaw,pitch,roll,tx,ty), then a log scale factor per own-scale view
    if cams is None:
        x = [90.0]
        for vw in vs:
            uv = np.array([t[:2] for t in SHEET[v][vw].values()], float)
            x += [0, 0, 0, uv[:, 0].mean(), uv[:, 1].mean()]
        x += [0.0] * len(own)
        x = np.array(x)
    else:
        x = [cams['front'][3]] + sum([[cams[vw][0], cams[vw][1], cams[vw][2], cams[vw][4], cams[vw][5]] for vw in vs], [])
        x += [np.log(cams[vw][3] / cams['front'][3]) for vw in own]
        x = np.array(x, float)
    sig = {'front': (6, np.inf, 4), 'side': (4, np.inf, 3), 'back': (4, 6, 3), 'rside': (6, np.inf, 8)}
    nv = len(vs)
    def unpack(x):
        c = {}
        for i, vw in enumerate(vs):
            s = x[0] * (np.exp(x[1 + 5 * nv + own.index(vw)]) if vw in own else 1.0)
            c[vw] = np.array([x[1 + 5 * i], x[2 + 5 * i], x[3 + 5 * i], s, x[4 + 5 * i], x[5 + 5 * i]])
        return c
    def res(x):
        c = unpack(x); r = []
        for vw, k, uv, w in obs(v):
            q, _ = project(np.array([M[k]]), c[vw], vw, CENTER)
            r += list((q[0] - uv) * np.sqrt(w))
        for i, vw in enumerate(vs):
            sy, sp, sr = sig[vw]
            r += [x[1 + 5 * i] / sy * 3, (x[2 + 5 * i] / sp * 3 if np.isfinite(sp) else 0), x[3 + 5 * i] / sr * 3]
        return np.array(r)
    lam = 1e-2
    for it in range(300):
        r0 = res(x); J = np.zeros((len(r0), len(x)))
        for k in range(len(x)):
            dx = np.zeros_like(x); dx[k] = 1e-4 * max(1, abs(x[k])); J[:, k] = (res(x + dx) - r0) / dx[k]
        A = J.T @ J; g = J.T @ r0
        step = np.linalg.solve(A + lam * np.diag(np.diag(A) + 1e-9), -g)
        if (res(x + step) ** 2).sum() < (r0 ** 2).sum(): x = x + step; lam *= 0.3
        else: lam *= 10
        if np.abs(step).max() < 1e-7 or lam > 1e8: break
    c = unpack(x)
    if 'back' not in c:  # no back landmarks: fit.back_cam derives it from the front and the painted neck
        c['back'] = None
    return c
def landmark_deltas(v, M, cams, lam=0.05):
    """3D displacement of each landmark (head coords) that best explains the residuals over views."""
    D = {}
    for k in M:
        A = []; b = []
        for vw, kk, uv, w in obs(v):
            if kk != k or cams.get(vw) is None: continue
            dyaw, pitch, roll, s, tx, ty = cams[vw]
            R = rotmat(dyaw, pitch, roll); r, u, f = basis(vw)
            q, _ = project(np.array([M[k]]), cams[vw], vw, CENTER)
            Av = np.stack([s * (r @ R), -s * (u @ R)])
            A.append(Av * np.sqrt(w)); b.append((uv - q[0]) * np.sqrt(w))
        if not A: continue
        A = np.concatenate(A); b = np.concatenate(b)
        D[k] = np.linalg.solve(A.T @ A + lam * np.eye(3) * (A ** 2).sum() / 3, A.T @ b)
    return D
def rbf_warp(src, disp, sigma, eps=0.15):
    """bounded Shepard blend of landmark displacements (normalised gaussians); never overshoots a landmark's own
    displacement, fades to zero away from all landmarks"""
    src = np.asarray(src); disp = np.asarray(disp)
    def f(P):
        g = np.exp(-((P[:, None] - src[None]) ** 2).sum(-1) / (2 * sigma ** 2))
        return P + (g @ disp) / (g.sum(1, keepdims=True) + eps)
    return f
def solve_variant(v, iters=8, verbose=True):
    keys = sorted(MH); M = {k: np.array(MH[k], float) for k in keys}
    cams = None; warps = []
    for it in range(iters):
        cams = fit_cams(v, M, cams)
        D = landmark_deltas(v, M, cams)
        ks = list(D)
        src = np.array([M[k] for k in ks]); dsp = np.array([D[k] for k in ks]) * 0.7
        # anchors that keep the cranium / neck anatomical
        anchors = np.array([[0, 8.49, 0.7], [0, 7.44, -0.39], [0.75, 7.9, 0.3], [-0.75, 7.9, 0.3], [0, 6.0, 0.2], [0.6, 6.3, 0.2], [-0.6, 6.3, 0.2], [0, 8.2, 1.2]])
        src = np.concatenate([src, anchors]); dsp = np.concatenate([dsp, np.zeros_like(anchors)])
        # symmetry: mirror every lateral delta onto its partner (+ mirrored copies for single-side marks)
        f = rbf_warp(src, dsp, SIGMA)
        warps.append((src, dsp))
        M = {k: f(M[k][None])[0] for k in keys}
        if verbose:
            err = []
            for vw, k, uv, w in obs(v):
                q, _ = project(np.array([M[k]]), cams[vw], vw, CENTER); err.append(np.linalg.norm(q[0] - uv))
            print(v, 'iter', it, 'mean px err', np.mean(err).round(2), 'max', np.max(err).round(1), 's', cams['front'][3].round(1))
    cams = fit_cams(v, M, cams)
    return cams, warps, M
