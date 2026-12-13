import { Builder, rectTex, type Rect } from './geo';
import { add, mix, mul, type V3 } from './layout';

/** Clean canvas texels for the hung cloth and straw. Nothing is painted new. */
export const CLOTH = {
  teal: [750, 347, 793, 429] as Rect,
  navy: [854, 308, 886, 339] as Rect,
  ink: [905, 292, 917, 335] as Rect,
  straw: [1018, 525, 1040, 715] as Rect,
};

/** A hanging point in metres: `at` on the wall, `ax` across it, `up` up it, `n` out from it. */
export interface Frame { at: V3; ax: V3; up: V3; n: V3 }

export interface Garment {
  len: number; wTop: number; wFull: number; wHem: number;
  z: number; fold: number; sleeve: number; collar: number; hem: number;
}

/** Work shirt: gathered at the hook, loose sleeves, a ragged hem. */
export const SHIRT: Garment = { len: 0.68, wTop: 0.11, wFull: 0.26, wHem: 0.22, z: 0.035, fold: 0.012, sleeve: 0.035, collar: 0, hem: 0.05 };
/** Dark jacket: folded collar stands forward at the top, skirt short and irregular. */
export const JACKET: Garment = { len: 0.5, wTop: 0.2, wFull: 0.3, wHem: 0.27, z: 0.02, fold: 0.012, sleeve: 0.02, collar: 0.025, hem: 0.08 };

export const frame = (at: V3, along: V3, up: V3, n: V3): Frame => ({ at, ax: unit(along), up: unit(up), n: unit(n) });

const unit = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};

const place = (f: Frame, x: number, y: number, z: number): V3 => [
  f.at[0] + f.ax[0] * x + f.up[0] * y + f.n[0] * z,
  f.at[1] + f.ax[1] * x + f.up[1] * y + f.n[1] * z,
  f.at[2] + f.ax[2] * x + f.up[2] * y + f.n[2] * z,
];

/** A cloth hanging from its hook: the top edge at `f.at`, falling down the wall's up axis. */
export function garment(b: Builder, f: Frame, rect: Rect, g: Garment): void {
  const width = (t: number): number =>
    g.wTop + (g.wFull - g.wTop) * Math.min(1, t / 0.3) - (g.wFull - g.wHem) * Math.max(0, (t - 0.3) / 0.7);
  // k runs -1..1 across the cloth, t from the hook (0) down to the hem (1)
  const pt = (k: number, t: number): V3 => {
    const lenK = g.len * (1 - g.hem * (0.5 + 0.5 * Math.sin(9 * k + 2)));
    const sleeve = t < 0.6 ? Math.sin((Math.PI * t) / 0.6) : 0;
    const x = k * (width(t) / 2 + g.sleeve * sleeve);
    const z = g.z + g.fold * Math.sin(6.5 * k + 4 * t) * (0.4 + 0.6 * t) + g.collar * Math.max(0, 1 - t / 0.18);
    return place(f, x, -t * lenK, z);
  };
  const c = place(f, 0, 0, 0);
  b.patch(c, c, c, c, 10, 18, (p, u, v) => rectTex(rect)(p, u, 1 - v), (_p, u, v) => pt(2 * u - 1, v));
  b.line(Array.from({ length: 11 }, (_, i) => pt(i / 5 - 1, 1)), Array.from({ length: 11 }, () => 0.006), CLOTH.ink, f.n);
}

/** A straw hat hung by its crown: domed, pinched crown, a dark band, and a thin wide wavy brim. */
export function hat(b: Builder, f: Frame): void {
  const R = 0.135;
  const H = 0.15;
  const RC = 0.07;
  const TILT = 0.06;
  // hat space: x across, y up from the crown's apex (0), z out from the wall; tilted a little in the wall plane
  const at = (x: number, y: number, z: number): V3 =>
    place(f, x * Math.cos(TILT) - y * Math.sin(TILT), x * Math.sin(TILT) + y * Math.cos(TILT), z);
  const crown = (th: number, v: number): V3 => {
    const phi = (v * Math.PI) / 2;
    const r = RC * (0.25 + 0.75 * Math.sin(phi)) * (1 - 0.1 * Math.abs(Math.cos(2 * th)) * (1 - Math.sin(phi)));
    return at(r * Math.cos(th), -H * (1 - Math.cos(phi)), 0.5 * r * Math.sin(th));
  };
  const rim = (th: number): V3 =>
    at(
      R * Math.cos(th),
      -H + 0.03 * Math.sin(th) + 0.02 * Math.sin(3 * th + 1),
      0.01 + 0.035 * Math.sin(th) + 0.005 * Math.sin(5 * th),
    );
  const c = at(0, 0, 0);
  b.patch(c, c, c, c, 24, 8, rectTex(CLOTH.straw, true), (_p, u, v) => crown(2 * Math.PI * u, v));
  b.patch(c, c, c, c, 24, 3, rectTex(CLOTH.straw), (_p, u, v) => mix(crown(2 * Math.PI * u, 1), rim(2 * Math.PI * u), v));
  b.patch(c, c, c, c, 24, 1, rectTex(CLOTH.ink), (_p, u, v) => add(crown(2 * Math.PI * u, 0.42 + 0.1 * v), mul(f.n, 0.004)));
}
