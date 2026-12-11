import numpy as np
from PIL import Image
from core import raster, vertex_normals
from marks import CENTER
from sculpt import sample
def render_tex(P, tris, cuv, tex, yaw_deg, S=150, box=(-1.7, 1.7, 5.0, 9.0), light=(-0.4, 0.5, 0.75), shade=0.45, pitch_deg=0):
    a = np.radians(yaw_deg); b = np.radians(pitch_deg)
    Ry = np.array([[np.cos(a), 0, -np.sin(a)], [0, 1, 0], [np.sin(a), 0, np.cos(a)]])
    Rx = np.array([[1, 0, 0], [0, np.cos(b), -np.sin(b)], [0, np.sin(b), np.cos(b)]])
    Q = (P - CENTER) @ (Rx @ Ry).T + CENTER
    N = vertex_normals(Q, tris)
    x0, x1, y0, y1 = box; W = int((x1 - x0) * S); H = int((y1 - y0) * S)
    xy = np.stack([(Q[:, 0] - x0) * S, (y1 - Q[:, 1]) * S], -1)
    dep, tid, bary = raster(xy, Q[:, 2], tris, W, H)
    m = tid >= 0; T = tid[m]; B = bary[m]
    uv = (cuv[T] * B[..., None]).sum(1)
    th, tw = tex.shape[:2]
    c = sample(tex.astype(np.float32), np.stack([uv[:, 0] * tw - 0.5, (1 - uv[:, 1]) * th - 0.5], -1))
    n = (N[tris[T]] * B[..., None]).sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True)
    L = np.array(light); L = L / np.linalg.norm(L)
    sh = (1 - shade) + shade * np.clip(n @ L, 0, 1) * 1.3
    img = np.full((H, W, 3), 70.0); img[m] = np.clip(c * sh[:, None], 0, 255)
    return Image.fromarray(img.astype(np.uint8))
