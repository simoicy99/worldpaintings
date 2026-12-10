"""Silhouette masks for the painting (shared by bake.py)."""
import numpy as np
import cv2
import shapes as S


def poly(pts, shape=(S.H, S.W)):
    m = np.zeros(shape, np.uint8)
    cv2.fillPoly(m, [np.array(pts, np.int32)], 255)
    return m


def polyline(pts, width, shape=(S.H, S.W)):
    m = np.zeros(shape, np.uint8)
    cv2.polylines(m, [np.array(pts, np.int32)], False, 255, width, cv2.LINE_AA)
    return (m > 80).astype(np.uint8) * 255


def kernel(r):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))


def grabcut(img, rough, band=9, iters=4, lock=None):
    """Refine a rough polygon mask inside a +-band px corridor."""
    ys, xs = np.where(rough > 0)
    pad = band + 12
    x0, x1 = max(xs.min() - pad, 0), min(xs.max() + pad, S.W)
    y0, y1 = max(ys.min() - pad, 0), min(ys.max() + pad, S.H)
    sub = np.ascontiguousarray(img[y0:y1, x0:x1])
    r = rough[y0:y1, x0:x1]
    gc = np.full(r.shape, cv2.GC_BGD, np.uint8)
    gc[cv2.dilate(r, kernel(band)) > 0] = cv2.GC_PR_BGD
    gc[r > 0] = cv2.GC_PR_FGD
    gc[cv2.erode(r, kernel(band)) > 0] = cv2.GC_FGD
    if lock is not None:  # pixels that certainly belong to something else
        gc[lock[y0:y1, x0:x1] > 0] = cv2.GC_BGD
    bgd, fgd = np.zeros((1, 65)), np.zeros((1, 65))
    cv2.grabCut(sub, gc, None, bgd, fgd, iters, cv2.GC_INIT_WITH_MASK)
    out = np.zeros_like(rough)
    res = ((gc == cv2.GC_FGD) | (gc == cv2.GC_PR_FGD)).astype(np.uint8) * 255
    res = cv2.morphologyEx(res, cv2.MORPH_OPEN, kernel(2))
    res = cv2.morphologyEx(res, cv2.MORPH_CLOSE, kernel(3))
    # keep the largest blob only
    n, lab, stats, _ = cv2.connectedComponentsWithStats(res)
    if n > 1:
        keep = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        res = (lab == keep).astype(np.uint8) * 255
    out[y0:y1, x0:x1] = res
    return out


def tighten(img, rough, thresh=20.0):
    """Distant walkers are digitised as boxes; keep only what differs from the wet road around them."""
    x, y, w, h = cv2.boundingRect(rough)
    pad = 26
    x0, y0, x1, y1 = max(0, x - pad), max(0, y - pad), min(S.W, x + w + pad), min(S.H, y + h + pad)
    sub = cv2.GaussianBlur(img[y0:y1, x0:x1], (0, 0), 1.0).astype(np.float32)
    r = rough[y0:y1, x0:x1]
    free = (cv2.dilate(r, kernel(3)) == 0).astype(np.float32)
    bw = cv2.GaussianBlur(free, (0, 0), 14)
    bgc = cv2.GaussianBlur(sub * free[..., None], (0, 0), 14) / np.maximum(bw, 1e-3)[..., None]
    diff = np.abs(sub - bgc).max(axis=2)
    m = ((diff > thresh) & (r > 0)).astype(np.uint8) * 255
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, kernel(2))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, kernel(1))
    m = cv2.dilate(m, kernel(1))
    if (m > 0).sum() < 0.12 * (r > 0).sum():
        m = r.copy()
    out = np.zeros_like(rough)
    out[y0:y1, x0:x1] = m & r
    return out


def build(img):
    """Returns dict name -> uint8 mask (0/255)."""
    M = {}
    M['umb1'] = poly(S.UMB1)
    M['umb2_top'] = poly(S.UMB2_TOP)
    M['umb2_under'] = poly(S.UMB2_UNDER)
    M['umb2'] = M['umb2_top'] | M['umb2_under']
    M['shaft1'] = polyline(S.SHAFT1, 9)
    M['shaft2'] = polyline(S.SHAFT2, 11)
    umbs = M['umb1'] | M['umb2']

    M['passerby'] = grabcut(img, poly(S.PASSERBY), 8)
    M['woman'] = grabcut(img, poly(S.WOMAN), 8, lock=M['passerby'])
    M['man'] = grabcut(img, poly(S.MAN), 8)
    # umbrellas sit behind the hats where they overlap
    M['man'] &= ~(M['umb1'] & (np.indices((S.H, S.W))[0] < 440).astype(np.uint8) * 255)
    M['woman'] &= ~M['man'] | poly([(1150, 735), (1205, 735), (1222, 800), (1200, 812), (1150, 800)])
    M['umb1'] = M['umb1'] & ~M['man'] & ~M['woman']
    M['umb2_under'] = M['umb2_under'] & ~M['passerby'] & ~M['shaft2']
    M['umb2'] = M['umb2_top'] | M['umb2_under']
    M['umb1'] = M['umb1'] & ~M['umb2']
    under1 = np.zeros_like(umbs)
    for p in S.UMB1_UNDER:
        under1 |= poly(p)
    M['umb1_under'] = under1 & M['umb1']
    M['umb1_top'] = M['umb1'] & ~under1

    # lamp: polygon core plus dark-green pixels close to it
    core = poly(S.LAMP)
    b, g, r = [img[..., i].astype(np.int32) for i in range(3)]
    green = ((g - r > 6) & (g + r + b < 420)).astype(np.uint8) * 255
    lamp = cv2.erode(core, kernel(2)) | (cv2.dilate(core, kernel(5)) & green)
    lamp = cv2.morphologyEx(lamp, cv2.MORPH_CLOSE, kernel(2))
    # the coat is as dark as the cast iron beside it: iron-green pixels of the post are never the man
    M['man'] &= ~(cv2.erode(core, kernel(1)) & cv2.dilate(green, kernel(1)))
    lamp &= ~M['man'] & ~M['umb1']
    M['lamp'] = lamp

    M['walker'] = grabcut(img, poly(S.WALKER), 6)
    M['walker_umb'] = poly(S.WALKER_UMB) & ~M['walker'] & ~lamp
    M['walker_shaft'] = polyline(S.WALKER_SHAFT, 5)
    M['pair'] = grabcut(img, poly(S.PAIR), 6)
    M['pair_umb'] = poly(S.PAIR_UMB) & ~M['pair']
    M['pair_shaft'] = polyline(S.PAIR_SHAFT, 4)
    M['cwoman'] = grabcut(img, poly(S.CWOMAN), 5)
    M['cwoman_umb'] = poly(S.CWOMAN_UMB)
    M['carriage'] = poly(S.CARRIAGE) & ~M['pair'] & ~M['pair_umb']
    M['driver'] = tighten(img, poly(S.DRIVER))
    M['far_lamp_l'] = poly(S.FAR_LAMP_L)
    M['far_lamp_r'] = poly(S.FAR_LAMP_R)
    for k, (p, _) in S.FAR.items():
        M[k] = tighten(img, poly(p)) & ~M['walker_umb'] & ~M['man'] & ~M['umb1'] & ~M['shaft1'] & ~lamp
    er = np.zeros_like(umbs)
    for p in S.ERASE:
        er |= poly(p)
    M['erase'] = er
    M['ground'] = poly(S.GROUND)
    return M


MOVABLE = ['umb1', 'umb2', 'shaft1', 'shaft2', 'passerby', 'woman', 'man', 'lamp', 'walker',
           'walker_umb', 'walker_shaft', 'pair', 'pair_umb', 'pair_shaft', 'cwoman', 'cwoman_umb',
           'carriage', 'driver', 'far_lamp_l', 'far_lamp_r', 'erase'] + list(S.FAR.keys())

if __name__ == '__main__':
    import sys
    from pathlib import Path
    root = Path(__file__).resolve().parents[4]
    img = cv2.imread(str(root / 'public/art/paris/original.jpg'))
    M = build(img)
    out = img.copy()
    cols = {'man': (0, 0, 255), 'woman': (255, 0, 255), 'passerby': (0, 255, 255), 'umb1_top': (0, 255, 0),
            'umb1_under': (0, 128, 255), 'umb2_top': (255, 255, 0), 'umb2_under': (255, 128, 0),
            'lamp': (255, 0, 0), 'walker': (0, 0, 255), 'walker_umb': (0, 255, 0), 'pair': (0, 0, 255),
            'pair_umb': (0, 255, 0), 'cwoman': (0, 0, 255), 'cwoman_umb': (0, 255, 0), 'carriage': (255, 0, 255)}
    for k in MOVABLE:
        c = cols.get(k, (200, 200, 0))
        edge = cv2.morphologyEx(M[k], cv2.MORPH_GRADIENT, kernel(1))
        out[edge > 0] = c
    cv2.imwrite(sys.argv[1] if len(sys.argv) > 1 else '/tmp/paris/masks.png', out)
