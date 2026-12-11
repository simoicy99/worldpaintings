"""relief, grading, cap and export of the baked portrait heads"""
import json, numpy as np
from PIL import Image
from core import vertex_normals
from sculpt import laplace, adjacency, smoothstep, sample
from classify import srgb2lab, lab2srgb, blur
def vertex_uv(tris, cuv, n):
    uv = np.zeros((n, 2)); uv[tris.ravel()] = cuv.reshape(-1, 2); return uv
def curl_relief(P, tris, cuv, tex, h, amount=0.03, boost=None, roll=24):
    """lift the painted curls a little off the hair mass (bright locks out, dark hollows in): an irregular silhouette"""
    n = len(P); E = adjacency(tris, n); N = vertex_normals(P, tris)
    uv = vertex_uv(tris, cuv, n); th, tw = tex.shape[:2]
    c = sample(tex, np.stack([uv[:, 0] * tw - 0.5, (1 - uv[:, 1]) * th - 0.5], -1))
    lum = c @ np.array([0.3, 0.59, 0.11])
    hp = lum - laplace(lum, E, n, it=6)
    w = smoothstep(0.55, 0.85, h)
    out = P + N * (amount * np.tanh(hp / 18.0) * w)[:, None]
    if boost is not None:
        # rolled layers (a knot's coil, hanging locks): the same painted light/dark at the scale of a roll, so the
        # relief follows the brushwork - lit rolls stand out, the dark grooves between them sink
        lb = laplace(lum, E, n, it=8) - laplace(lum, E, n, it=roll)
        out = out + N * (boost * np.tanh(lb / 14.0) * w)[:, None]
    return out
# region grades toward David's own cast (sampled from public/art/socrates/original.jpg): Lab targets for the mean
# of a region (None = keep), with strength. Regions: 'beard' (hair below the cheekbones), 'scalp' hair, 'skin'.
GRADES = {
 'socrates': {'beard': dict(a=14, b=30, Lk=0.8, k=0.8), 'scalp': dict(a=2, b=17, Lk=1.06, k=0.6), 'skin': dict(a=15, b=30, Lk=0.97, k=0.3)},
 'youth': {'skin': dict(a=17, b=27, Lk=0.98, k=0.45), 'scalp': dict(a=12, b=26, Lk=0.92, k=0.4)},
 'crito': {'skin': dict(a=12, b=30, Lk=0.9, k=0.45), 'scalp': dict(a=2, b=5, Lk=0.85, k=0.5), 'beard': dict(a=3, b=7, Lk=0.85, k=0.5)},
 'plato': {'skin': dict(a=11, b=27, Lk=0.97, k=0.3), 'scalp': dict(a=0, b=7, Lk=1.05, k=0.5), 'beard': dict(a=0, b=6, Lk=1.05, k=0.5)},
 # Cezanne, The Card Players (public/art/card-players/original.jpg): warm orange flesh planes, near-neutral dark hair
 'left-player': {'skin': dict(a=20, b=28, Lk=1.0, k=0.35), 'beard': dict(a=7, b=11, Lk=0.9, k=0.4), 'scalp': dict(a=2, b=5, Lk=0.9, k=0.4)},
 'center-player': {'skin': dict(a=15, b=20, Lk=0.97, k=0.3), 'scalp': dict(a=2, b=4, Lk=0.9, k=0.4)},
 'right-player': {'skin': dict(a=15, b=23, Lk=0.97, k=0.35), 'beard': dict(a=1, b=2, Lk=0.8, k=0.4), 'scalp': dict(a=1, b=3, Lk=0.85, k=0.4)},
 'observer': {'skin': dict(a=16, b=24, Lk=1.0, k=0.35), 'beard': dict(a=5, b=8, Lk=0.95, k=0.4), 'scalp': dict(a=2, b=7, Lk=0.95, k=0.4)},
 # Sargent, Madame X (public/art/madame-x/original.jpg): lavender-white porcelain skin, dark auburn hair
 'gautreau': {'skin': dict(a=6, b=7, Lk=1.0, k=0.5), 'scalp': dict(a=11, b=14, Lk=0.85, k=0.35)},
}
def grade(tex, hair, pos, m, v):
    lab = srgb2lab(np.clip(tex, 0, 255).astype(np.float32))
    y = pos[..., 1]; z = pos[..., 2]
    beard = (1 - smoothstep(6.85, 7.05, y)) * smoothstep(0.2, 0.45, z)
    hw = smoothstep(0.4, 0.75, hair) * m
    regs = {'beard': hw * beard, 'scalp': hw * (1 - beard), 'skin': (1 - smoothstep(0.25, 0.5, hair)) * m}
    out = lab.copy()
    for r, g in GRADES[v].items():
        w = regs[r]; w = blur(w.astype(np.float32), 1.5)
        if w.sum() < 50: continue
        mean = (lab * w[..., None]).sum((0, 1)) / w.sum()
        tgt = np.array([mean[0] * g['Lk'], g['a'], g['b']])
        out += (w * g['k'])[..., None] * (tgt - mean)
    return lab2srgb(out)
def cap(P, tris, cuv, rim_loop):
    """close the neck: a fan from the rim's centre (faces down)"""
    c = P[rim_loop].mean(0); ci = len(P); P2 = np.vstack([P, c])
    # orient: fan normal must point down
    new = []; newuv = []
    uvc = vertex_uv(tris, cuv, len(P))
    for a, b in zip(rim_loop, np.roll(rim_loop, -1)):
        t = [a, b, ci]
        nrm = np.cross(P2[t[1]] - P2[t[0]], P2[t[2]] - P2[t[0]])
        if nrm[1] > 0: t = [b, a, ci]
        new.append(t); newuv.append([uvc[t[0]], uvc[t[1]], uvc[a]])
    return P2, np.vstack([tris, new]), np.concatenate([cuv, np.array(newuv)])
