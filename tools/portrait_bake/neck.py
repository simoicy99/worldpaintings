"""The neck's lower end: an even planar cut through the MakeHuman neck, continued by a short tapered tube.

The tube (RINGS rings below the cut, same vertex count as the cut loop) carries the neck down into the
scene's own neck or collar: an underlap. It leaves the cut along the neck's own surface direction (no
crease), curves gently inward and ends in a flat, even ring capped by a disc. Its positions are rebuilt for
every variant from that variant's sculpted cut ring, so the jaw, beard and hair above are never touched.
"""
import numpy as np

CUT_Y = 5.98       # dm: the plane through the neck's column, above the trapezius flare
RINGS = 4          # rings below the cut
LENGTH = 0.45      # dm (MakeHuman units): how far the underlap reaches below the cut
TAPER = 0.92       # the bottom ring's size relative to the cut (tucks inside a body's neck)


def smooth_loop(x, passes=3):
    """circular [1 2 1]/4 smoothing along a closed loop"""
    for _ in range(passes):
        x = 0.25 * np.roll(x, 1, 0) + 0.5 * x + 0.25 * np.roll(x, -1, 0)
    return x


def tube(P, loop, up):
    """positions (RINGS, M, 3) of the underlap rings for the cut ring P[loop]; up[i] is a vertex above loop[i]
    on the neck surface (sets the direction the tube leaves the cut in)"""
    A = P[loop]
    c = A.mean(0)
    d = A - P[up]
    d = d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    d = 0.85 * d + 0.15 * np.array([0, -1.0, 0])  # leaves tangent to the neck (no crease at the cut)
    # ...but never flaring outward (the MakeHuman neck widens into the trapezius just above the cut; carried on,
    # that reads as a swelling at the base of the neck): the outward part of the direction is dropped
    rad = (A - c) * np.array([1, 0, 1.0]); rad /= np.maximum(np.linalg.norm(rad, axis=1, keepdims=True), 1e-9)
    d = d - np.maximum((d * rad).sum(1, keepdims=True), 0) * rad
    d = smooth_loop(d / np.linalg.norm(d, axis=1, keepdims=True))
    yb = A[:, 1].mean() - LENGTH
    off = smooth_loop((A - c) * np.array([1, 0, 1.0]), passes=6)  # an even, rounded bottom ring
    C = np.stack([c[0] + TAPER * off[:, 0], np.full(len(A), yb), c[2] + TAPER * off[:, 2]], -1)
    B = A + d * (0.35 * LENGTH)  # short handle: the tangent start turns straight down within the first ring
    out = []
    for k in range(1, RINGS + 1):
        t = k / RINGS
        out.append((1 - t) ** 2 * A + 2 * t * (1 - t) * B + t * t * C)
    return np.array(out)


SLIM_BAND = 0.22   # dm above the cut over which the trapezius flare is taken back to the neck's column


def slim(P, cut, head, keep, base=None):
    """take the base mesh's trapezius flare out of the last SLIM_BAND above the cut: horizontal offsets from the
    neck's axis are scaled so the cut ring is only a little (4%) wider than the column above it. `head` indexes
    the head's own vertices (not the tube), `keep` (0..1 per vertex) protects hair and beard from the change;
    `base` (the same head before hair was sculpted) is where the column is measured, so hanging locks don't count."""
    P = P.copy(); y0 = P[cut, 1].mean(); c = P[cut].mean(0)
    hr = lambda ids: np.linalg.norm((P[ids] - c) * np.array([1, 0, 1.0]), axis=1)
    ang = lambda ids: np.arctan2(P[ids, 0] - c[0], P[ids, 2] - c[2])
    # the column's radius per bearing: the innermost surface there (the jaw and hanging hair lie further out)
    ca, cr = ang(cut), hr(cut)
    Pm = P if base is None else base
    ref = head[np.abs(Pm[head, 1] - (y0 + SLIM_BAND)) < 0.04]
    ra = np.arctan2(Pm[ref, 0] - c[0], Pm[ref, 2] - c[2]); rr = np.linalg.norm((Pm[ref] - c) * np.array([1, 0, 1.0]), axis=1)
    dif = lambda a, b: np.abs((a[:, None] - b[None] + np.pi) % (2 * np.pi) - np.pi)
    near = dif(ca, ra) < np.radians(12)
    col = np.where(near, rr[None], np.inf).min(1); col = np.where(np.isfinite(col), col, cr)
    f = smooth_loop(np.minimum(1.0, 1.04 * col / cr), passes=4)
    # the whole cut ring (warped, it is not quite level) and the head just above it
    band = np.union1d(cut, head[(P[head, 1] >= P[cut, 1].min()) & (P[head, 1] < y0 + SLIM_BAND)])
    fb = f[np.argmin(dif(ang(band), ca), axis=1)]
    t = np.clip((P[band, 1] - y0) / SLIM_BAND, 0, 1); t = t * t * (3 - 2 * t)
    s = 1 - (1 - (fb + (1 - fb) * t)) * (1 - keep[band])
    P[band, 0] = c[0] + (P[band, 0] - c[0]) * s
    P[band, 2] = c[2] + (P[band, 2] - c[2]) * s
    return P


def ordered_loop(loop, P):
    """the cut loop starting at the throat (largest z) and proceeding toward the sitter's left (+x), round the
    back and the right side to the throat again"""
    loop = np.asarray(loop)
    loop = np.roll(loop, -int(np.argmax(P[loop][:, 2])))
    k = max(1, len(loop) // 8)
    if P[loop[k], 0] < P[loop[-k], 0]:
        loop = np.concatenate([loop[:1], loop[1:][::-1]])
    return loop
