import numpy as np
from collections import defaultdict
def islands(tuv, tg):
    """connected components of triangles over shared UV indices (eyes: one island per eye)"""
    n = len(tuv); parent = list(range(n))
    def find(a):
        while parent[a] != a: parent[a] = parent[parent[a]]; a = parent[a]
        return a
    by = defaultdict(list)
    for t in range(n):
        for k in tuv[t]: by[(tg[t], k)].append(t)
    for ts in by.values():
        r = find(ts[0])
        for t in ts[1:]:
            rt = find(t)
            if rt != r: parent[rt] = r
    lab = np.array([find(t) for t in range(n)]); _, lab = np.unique(lab, return_inverse=True)
    return lab
def build_atlas(P0, tris, tuv, tg, VT, size=(1024, 768), pad=6):
    """Returns per-corner UV (m,3,2) in [0,1] (v up) and island labels. MakeHuman's own head UV islands, repacked;
    eyeballs get a frontal planar UV."""
    lab = islands(tuv, tg); m = len(tris)
    for g in (1, 2): lab[tg == g] = lab.max() + 1
    _, lab = np.unique(lab, return_inverse=True)
    cuv = VT[tuv].copy()  # (m,3,2)
    for g, eye in ((1, 'L'), (2, 'R')):
        sel = tg == g; pts = P0[tris[sel]]; c = P0[np.unique(tris[sel])].mean(0)
        cuv[sel] = (pts[..., :2] - c[:2]) / 0.3 + 0.5  # front planar projection
    # island scale: MakeHuman texel density for the skin, eyes at matching density
    area3 = lambda t: 0.5 * np.linalg.norm(np.cross(P0[tris[t, 1]] - P0[tris[t, 0]], P0[tris[t, 2]] - P0[tris[t, 0]]))
    det2 = lambda a, b: a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]  # 2D cross, as np.cross computed it
    areauv = lambda t: 0.5 * abs(det2(cuv[t, 1] - cuv[t, 0], cuv[t, 2] - cuv[t, 0]))
    L = lab.max() + 1; info = []
    body_density = None
    for i in range(L):
        ts = np.where(lab == i)[0]
        a3 = sum(area3(t) for t in ts); au = sum(areauv(t) for t in ts)
        info.append((i, ts, a3, au, tg[ts[0]]))
    a3b = sum(x[2] for x in info if x[4] == 0); aub = sum(x[3] for x in info if x[4] == 0)
    dens = np.sqrt(aub / a3b)
    boxes = []
    for i, ts, a3, au, g in info:
        uv = cuv[ts].reshape(-1, 2)
        k = 1.0 if g == 0 else dens / np.sqrt(au / a3) * 1.6  # eyes a little denser
        cz = P0[tris[ts]].reshape(-1, 3).mean(0)
        if g == 0 and cz[2] > 1.0 and cz[1] < 6.9 and np.abs(P0[tris[ts]][..., 0]).max() < 0.4: k = 0.3  # closed mouth's interior
        lo = uv.min(0); hi = uv.max(0)
        boxes.append([i, ts, k, lo, (hi - lo) * k])
    # shelf pack with optional 90 degree turns; W x H atlas; global scale by bisection
    W, H = size
    rot = [bool(b[4][1] > b[4][0] * 1.2) for b in boxes]
    dims = [b[4][::-1] if r else b[4] for b, r in zip(boxes, rot)]
    def pack(scale):
        order = sorted(range(len(boxes)), key=lambda j: -dims[j][1])
        x = y = rowh = 0; pos = {}
        for j in order:
            w, h = dims[j] * scale * W
            w += 2 * pad; h += 2 * pad
            if x + w > W: x = 0; y += rowh; rowh = 0
            if y + h > H or w > W: return None
            pos[j] = (x + pad, y + pad); x += w; rowh = max(rowh, h)
        return pos
    lo_s, hi_s = 0.1, 5.0
    for _ in range(40):
        mid = 0.5 * (lo_s + hi_s)
        if pack(mid) is None: hi_s = mid
        else: lo_s = mid
    pos = pack(lo_s); scale = lo_s
    out = np.zeros_like(cuv)
    for j, (i, ts, k, lo, sz) in enumerate(boxes):
        px, py = pos[j]
        q = (cuv[ts] - lo) * k  # island units, v up
        if rot[j]: q = np.stack([q[..., 1], sz[0] / k * k - q[..., 0]], -1) if False else np.stack([q[..., 1], q[..., 0]], -1)
        else: q = np.stack([q[..., 0], sz[1] - q[..., 1]], -1)  # flip to y-down
        uvp = q * scale * W + np.array([px, py])
        out[ts] = np.stack([uvp[..., 0] / W, 1 - uvp[..., 1] / H], -1)
    return out, lab, scale
if __name__ == '__main__':
    from PIL import Image, ImageDraw
    d = np.load('head.npz')
    cuv, lab, sc = build_atlas(d['P'], d['tris'], d['tuv'], d['tg'], d['VT'])
    print('islands', lab.max() + 1, 'scale', sc)
    im = Image.new('RGB', (1024, 768), 'white'); dr = ImageDraw.Draw(im)
    for t in range(len(cuv)):
        dr.polygon([(u * 1024, (1 - v) * 768) for u, v in cuv[t]], outline=(0, 0, 0))
    im.save('atlas.png')
