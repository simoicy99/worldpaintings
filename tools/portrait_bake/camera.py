import numpy as np
BASE_YAW = {'front': 0.0, 'side': 90.0, 'back': 180.0, 'rside': -90.0}  # rside: the sitter's right profile, nose to the right
def rotmat(yaw, pitch, roll):
    """head pose: yaw about y, pitch (bow, +down) about x, roll about z; degrees"""
    a, b, c = np.radians([yaw, pitch, roll])
    Ry = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
    Rx = np.array([[1, 0, 0], [0, np.cos(b), -np.sin(b)], [0, np.sin(b), np.cos(b)]])
    Rz = np.array([[np.cos(c), -np.sin(c), 0], [np.sin(c), np.cos(c), 0], [0, 0, 1]])
    return Ry @ Rx @ Rz
def basis(view):
    p = np.radians(BASE_YAW[view])
    f = np.array([np.sin(p), 0, np.cos(p)]); r = np.array([np.cos(p), 0, -np.sin(p)]); u = np.array([0, 1.0, 0])
    return r, u, f
def project(P, cam, view, center):
    """P (n,3) head coords -> (n,2) sheet px and depth (bigger = nearer the viewer)."""
    dyaw, pitch, roll, s, tx, ty = cam
    R = rotmat(dyaw, pitch, roll); r, u, f = basis(view)
    Q = (P - center) @ R.T
    return np.stack([tx + s * (Q @ r), ty - s * (Q @ u)], -1), Q @ f
def fit(P3, uv, w, view, center, init, prior):
    """LM on [dyaw,pitch,roll,s,tx,ty]; prior = (mean, sigma) arrays (sigma inf = free)."""
    x = np.array(init, float); pm, ps = prior
    def res(x):
        q, _ = project(P3, x, view, center)
        r = ((q - uv) * np.sqrt(w)[:, None]).ravel()
        reg = np.where(np.isfinite(ps), (x - pm) / ps, 0)
        return np.concatenate([r, reg])
    lam = 1e-2
    for it in range(200):
        r0 = res(x); J = np.zeros((len(r0), len(x)))
        for k in range(len(x)):
            dx = np.zeros_like(x); dx[k] = 1e-4 * max(1, abs(x[k]))
            J[:, k] = (res(x + dx) - r0) / dx[k]
        A = J.T @ J; g = J.T @ r0
        step = np.linalg.solve(A + lam * np.diag(np.diag(A) + 1e-9), -g)
        if (res(x + step) ** 2).sum() < (r0 ** 2).sum(): x = x + step; lam *= 0.3
        else: lam *= 10
        if np.abs(step).max() < 1e-7: break
    return x
