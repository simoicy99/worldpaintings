import numpy as np
def _g(P0, c, s):
    c = np.array(c, float); s = np.array(s, float) if np.ndim(s) else np.array([s, s, s], float)
    return np.exp(-0.5 * (((P0 - c) / s) ** 2).sum(1))
def _sym(P0, c, s):
    c = np.array(c, float); m = c * np.array([-1, 1, 1])
    return _g(P0, c, s) + (_g(P0, m, s) if abs(c[0]) > 1e-6 else 0)
# role sculpt: (kind, centre (dm, MakeHuman space, +x one side, mirrored), sigma, amount dm)
# 'n' = along the surface normal, 'x' = lateral (outward), 'z' = forward, 'y' = up, 'sx' = lateral scale about the midline
ROLES = {
 'socrates': [  # Silenus-like: low broad snub nose, heavy brow, broad cheekbones, thick neck
  ('z', (0.18, 7.47, 1.45), (0.16, 0.06, 0.1), 0.05), ('z', (0, 7.45, 1.5), (0.12, 0.06, 0.1), 0.03),
  ('sx', (0, 6.9, 1.55), (0.2, 0.1, 0.12), 0.28), ('z', (0, 7.15, 1.55), (0.08, 0.1, 0.1), -0.05),
  ('y', (0, 6.95, 1.66), (0.1, 0.06, 0.06), 0.03),
  ('x', (0.62, 7.05, 0.95), (0.12, 0.12, 0.15), 0.04), ('x', (0.6, 6.45, 0.55), (0.15, 0.15, 0.2), 0.04),
  ('x', (0.55, 6.0, 0.2), (0.2, 0.2, 0.4), 0.06),
 ],
 'youth': [  # smooth, slimmer jaw, fuller lips, straight nose
  ('x', (0.6, 6.45, 0.6), (0.15, 0.15, 0.2), -0.03), ('z', (0, 6.62, 1.58), (0.18, 0.06, 0.06), 0.015),
 ],
 'crito': [  # robust mature: strong brow and jaw, broad nose bridge
  ('z', (0.2, 7.47, 1.45), (0.16, 0.06, 0.1), 0.04), ('x', (0.62, 6.45, 0.55), (0.15, 0.15, 0.2), 0.05),
  ('sx', (0, 6.95, 1.55), (0.2, 0.1, 0.12), 0.15), ('x', (0.6, 7.05, 0.95), (0.12, 0.12, 0.15), 0.03),
  ('x', (0.55, 6.0, 0.2), (0.2, 0.2, 0.4), 0.04),
 ],
 'plato': [  # aged and gaunt: hollow temples and cheeks, prominent cheekbones and brow, longer nose
  ('n', (0.66, 7.55, 0.85), (0.1, 0.14, 0.15), -0.04), ('n', (0.5, 6.72, 1.12), (0.12, 0.12, 0.12), -0.05),
  ('x', (0.62, 7.05, 1.0), (0.1, 0.08, 0.12), 0.025), ('z', (0.2, 7.47, 1.45), (0.16, 0.05, 0.1), 0.035),
  ('y', (0, 6.92, 1.62), (0.08, 0.08, 0.08), -0.03), ('z', (0, 6.94, 1.66), (0.06, 0.08, 0.06), 0.02),
  ('n', (0.3, 6.4, 1.3), (0.15, 0.1, 0.1), -0.02),
 ],
 # Cezanne's card players: the landmark warp carries most of each man; these only settle what it cannot see
 'left-player': [  # weathered, strong brow and cheekbones
  ('z', (0.2, 7.47, 1.45), (0.16, 0.06, 0.1), 0.03), ('x', (0.62, 7.05, 0.95), (0.12, 0.12, 0.15), 0.025),
 ],
 'center-player': [  # young and smooth: a blunt short nose, full soft cheeks
  ('z', (0, 6.95, 1.66), (0.08, 0.07, 0.06), -0.025), ('sx', (0, 6.9, 1.55), (0.2, 0.1, 0.12), 0.1),
  ('x', (0.5, 6.72, 1.05), (0.14, 0.12, 0.14), 0.02),
 ],
 'right-player': [  # heavy: long fleshy nose, heavy brow, full jowl and thick neck
  ('z', (0, 6.95, 1.66), (0.08, 0.08, 0.07), 0.04), ('y', (0, 6.92, 1.66), (0.08, 0.06, 0.06), -0.015),
  ('z', (0.2, 7.47, 1.45), (0.16, 0.06, 0.1), 0.035), ('x', (0.6, 6.4, 0.6), (0.18, 0.15, 0.25), 0.05),
  ('x', (0.55, 6.0, 0.2), (0.2, 0.2, 0.4), 0.05),
 ],
 'observer': [  # lean: hollow cheeks under prominent cheekbones, a long straight nose
  ('n', (0.5, 6.72, 1.12), (0.12, 0.12, 0.12), -0.035), ('x', (0.62, 7.05, 1.0), (0.1, 0.08, 0.12), 0.02),
  ('z', (0, 6.94, 1.66), (0.06, 0.08, 0.06), 0.02),
 ],
 # Sargent's Virginie Gautreau: a slim jaw and narrow chin, no brow ridge, a fine nose with its tip lifted,
 # a slender neck
 'gautreau': [
  ('x', (0.6, 6.45, 0.6), (0.16, 0.15, 0.22), -0.055), ('x', (0.35, 6.3, 1.1), (0.14, 0.1, 0.14), -0.03),
  ('z', (0.2, 7.47, 1.45), (0.18, 0.07, 0.1), -0.035), ('sx', (0, 6.9, 1.55), (0.2, 0.1, 0.12), -0.12),
  ('y', (0, 6.95, 1.66), (0.06, 0.05, 0.05), 0.02), ('z', (0, 6.93, 1.68), (0.05, 0.05, 0.05), 0.01),
  ('x', (0.55, 6.0, 0.2), (0.2, 0.2, 0.4), -0.06), ('x', (0.6, 7.05, 0.95), (0.1, 0.1, 0.14), 0.015),
 ],
}
def role_shape(P0, P, N, v):
    D = np.zeros_like(P)
    for kind, c, s, a in ROLES[v]:
        w = _sym(P0, c, s)[:, None]
        if kind == 'n': D += a * w * N
        elif kind == 'x': D += a * w * np.stack([np.sign(P0[:, 0]), 0 * P0[:, 0], 0 * P0[:, 0]], -1)
        elif kind == 'z': D += a * w * np.array([0, 0, 1.0])
        elif kind == 'y': D += a * w * np.array([0, 1.0, 0])
        elif kind == 'sx': D += a * w * np.stack([P[:, 0], 0 * P[:, 0], 0 * P[:, 0]], -1)
    return P + D
