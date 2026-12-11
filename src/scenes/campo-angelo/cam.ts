/**
 * The painter's camera for Canaletto's Campo Sant'Angelo, solved from the picture.
 *
 * The two long façades vanish at (0.40, 0.66): eye level is row 0.66. Standing
 * figures put the eye 5.6 m above the paving (a first-floor landing). The 42°
 * vertical field makes the seven-bay right palazzo 18 m long.
 */
export const DEG = Math.PI / 180;
export const FOV = 42;
export const EYE_ROW = 0.66;
/** eye above the campo paving */
export const EYE = 5.6;
export const ASPECT = 1680 / 1013;
export const TANV = Math.tan((FOV * DEG) / 2);
export const TANH = TANV * ASPECT;
export const PITCH = Math.atan((2 * EYE_ROW - 1) * TANV);
export const CP = Math.cos(PITCH);
export const SP = Math.sin(PITCH);

export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Ground-level x of picture column u at forward depth d. */
export const colX = (u: number, d: number) => (2 * u - 1) * TANH * (d * CP - EYE * SP);
/** World height of picture row v at forward depth d. */
export const rowY = (v: number, d: number) => {
  const Y = (1 - 2 * v) * TANV;
  return EYE + (d * (Y * CP + SP)) / (CP - Y * SP);
};
/** Forward depth at which picture row v meets height y (default the paving). */
export const rowD = (v: number, y = 0) => {
  const Y = (1 - 2 * v) * TANV;
  return ((y - EYE) * (CP - Y * SP)) / (Y * CP + SP);
};
/** Paving point [x, z] under picture point (u, v). */
export const floorAt = (u: number, v: number): [number, number] => {
  const d = rowD(v);
  return [colX(u, d), -d];
};

/**
 * Canaletto keeps verticals vertical although the horizon sits low in the frame.
 * The painted architecture is authored upright (x measured at paving level) and
 * then leaned outward by this factor so its edges fall on the painted columns.
 * Inferred buildings outside the frame are left upright.
 */
export function lean(x: number, y: number, z: number): number {
  return x * (1 + (y * SP) / Math.max(4, -z * CP - EYE * SP));
}

/** Picture point of a world point (after leaning), or null behind the painter. */
export function project(x: number, y: number, z: number): [number, number] | null {
  const dy = y - EYE;
  const cy = dy * CP + z * SP;
  const cz = dy * SP - z * CP;
  if (cz <= 1e-4) return null;
  return [0.5 + x / (cz * TANH) / 2, 0.5 - cy / (cz * TANV) / 2];
}
