/**
 * View of Toledo: the lie of the land.
 *
 * Metres, +X right, -Z ahead, Y up. The painter stands at the origin on a track
 * cut into the right bank of the Tagus, 22.5 m above the water. The river comes
 * from under the bridge 290 m ahead, opens into the pool at the mills 75 to 130 m
 * ahead and passes the painter's hill on the left. This file has no imports, so
 * the same functions drive the terrain, the walk and the placement of everything
 * that stands on the ground.
 */

export const RIVER = -22.5;

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
export const sm = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** smooth maximum */
const smax = (a: number, b: number, k: number) => {
  const h = clamp01(0.5 + (a - b) / (2 * k));
  return mix(b, a, h) + k * h * (1 - h);
};
const hash = (x: number, z: number) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** smooth value noise, 0..1 */
export const noise2 = (x: number, z: number) => {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fz = z - zi;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  return mix(mix(hash(xi, zi), hash(xi + 1, zi), ux), mix(hash(xi, zi + 1), hash(xi + 1, zi + 1), ux), uz);
};
const dome = (x: number, z: number, cx: number, cz: number, ax: number, az: number) => {
  const r2 = ((x - cx) / ax) ** 2 + ((z - cz) / az) ** 2;
  return r2 >= 1 ? 0 : (1 - r2) * (1 - r2);
};

/* ------------------------------------------------------------------ the river */

/** centre line downstream from beyond the bridge: x, z, half width */
export const RIVER_LINE: Array<[number, number, number]> = [
  [-90, -640, 10], [-60, -470, 10], [-36, -370, 10], [-29, -300, 12], [-16.5, -210, 8], [-10, -150, 9], [-8, -118, 11],
  [-6.5, -92, 9.5], [-9, -74, 10], [-18, -58, 11], [-34, -38, 12], [-50, -8, 12], [-58, 30, 12], [-60, 90, 13], [-75, 200, 14], [-110, 400, 14],
];

/** distance to the water's edge (negative in the water) and the bank: +1 the painter's (right) bank, -1 the far (left) bank */
export function shore(x: number, z: number): { d: number; side: number } {
  let best = Infinity;
  let side = 1;
  for (let i = 0; i + 1 < RIVER_LINE.length; i++) {
    const [ax, az, aw] = RIVER_LINE[i];
    const [bx, bz, bw] = RIVER_LINE[i + 1];
    const ex = bx - ax;
    const ez = bz - az;
    const t = clamp01(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez));
    const px = ax + ex * t;
    const pz = az + ez * t;
    const d = Math.hypot(x - px, z - pz) - mix(aw, bw, t);
    if (d < best) {
      best = d;
      // flowing toward +z near the painter: the painter's bank lies on the +x side
      side = ex * (z - az) - ez * (x - ax) < 0 ? 1 : -1;
    }
  }
  return { d: best, side };
}

/* ------------------------------------------------------------------ the track, the steps and the lookout */

const TRACK_HALF = 1.3;
export const trackZ = (x: number): number => {
  const a = x > 0 ? 0.0095 : 0.0055;
  const m = Math.abs(x);
  return m < 30 ? a * m * m : a * 900 + 60 * a * (m - 30);
};
export const trackY = (x: number): number => (x > 0 ? 0.1 * x : 0.07 * x);

/**
 * the rear track: leaves the main track at the painter's back and runs away from the city above
 * the river, falling gently and bending left toward the next bend. x as a function of z.
 */
export const REAR: Array<[number, number]> = [[0.6, 0.6], [0.3, 5], [-1.0, 10], [-3.2, 15], [-6.0, 19.5]];
const REAR_HALF = 1.1;
export const rearX = (z: number): number => {
  if (z <= REAR[0][1]) return REAR[0][0];
  for (let i = 0; i + 1 < REAR.length; i++) {
    const [ax, az] = REAR[i];
    const [bx, bz] = REAR[i + 1];
    if (z <= bz) return mix(ax, bx, (z - az) / (bz - az));
  }
  const [ax, az] = REAR[REAR.length - 2];
  const [bx, bz] = REAR[REAR.length - 1];
  return bx + ((bx - ax) / (bz - az)) * (z - bz);
};
export const rearY = (z: number): number => -0.13 * Math.max(0, z - 1);
export const REAR_END = 19.5;

/** stone steps from the rear track up the crag to the lookout: x, z, y */
export const STEPS: Array<[number, number, number]> = [
  [1.2, 5.2, -0.55], [3.4, 7.8, 2.3], [5.0, 10.4, 4.45],
];
/** the walled lookout on the crag, behind the painter's right shoulder */
export const LOOKOUT = { x: 6.4, z: 12.0, y: 4.6, r: 2.6 };

function stepsAt(x: number, z: number): { d: number; y: number } {
  let best = Infinity;
  let y = 0;
  for (let i = 0; i + 1 < STEPS.length; i++) {
    const [ax, az, ay] = STEPS[i];
    const [bx, bz, by] = STEPS[i + 1];
    const ex = bx - ax;
    const ez = bz - az;
    const t = clamp01(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez));
    const d = Math.hypot(x - ax - ex * t, z - az - ez * t);
    if (d < best) {
      best = d;
      y = mix(ay, by, t);
    }
  }
  return { d: best, y };
}

/** the painter's hill: track, slope to the river, spur, crag, rear track, steps and lookout */
function hill(x: number, z: number): number {
  const s = z - trackZ(x);
  const yt = trackY(x);
  let y: number;
  if (s < -TRACK_HALF) {
    const q = -s - TRACK_HALF;
    // the grass spur ahead on the right falls gently, then breaks off; everywhere else the bank runs straight down
    const spur = sm(-3.2, -1.4, x) * (1 - sm(6, 9.5, x));
    const straight = 0.33 * q;
    const gentle = q < 9.5 ? 0.22 * q : 2.09 + 0.6 * (q - 9.5);
    y = yt - mix(straight, Math.min(straight, gentle), spur);
  } else if (s <= TRACK_HALF) {
    y = yt;
  } else {
    const dMain = s - TRACK_HALF;
    const rx = rearX(z);
    const ry = rearY(z);
    const off = x - rx;
    if (off > REAR_HALF) {
      // the crag right of the rear track: a sheer face, then the plateau the lookout stands on
      const dRear = off - REAR_HALF;
      const p = Math.min(dMain, dRear);
      const w = dRear / Math.max(1e-6, dMain + dRear);
      const base = w * yt + (1 - w) * ry;
      // the plateau swells to a rounded brow about 14 m in, then falls away behind the lookout, so
      // from the bastion the crest meets the turned study's low horizon instead of climbing into it
      const face = p < 2.4 ? 1.7 * p : 4.08 + 1.2 * sm(2.4, 14, p) - 0.24 * Math.max(0, p - 16);
      y = base + face + (noise2(x * 0.6, z * 0.6) - 0.5) * 0.6 * sm(0.3, 2, p);
    } else if (off >= -REAR_HALF && z <= REAR_END + 1) {
      y = z < 2.2 ? mix(yt, ry, sm(1.2, 2.2, z)) : ry;
    } else {
      // the shoulder left of the rear track falls away toward the river bend
      const y1 = yt - 0.3 * dMain;
      const y2 = ry - 0.34 * Math.max(0, -off - REAR_HALF) - 0.1 * Math.max(0, z - REAR_END - 1);
      y = Math.max(y1, y2) + (noise2(x * 0.5, z * 0.5) - 0.5) * 0.5 * sm(0.5, 3, dMain);
    }
  }
  const st = stepsAt(x, z);
  y = mix(y, st.y, 1 - sm(0.95, 1.7, st.d));
  const dp = Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z);
  return mix(y, LOOKOUT.y, 1 - sm(LOOKOUT.r, LOOKOUT.r + 1.0, dp));
}

/* ------------------------------------------------------------------ the whole terrain */

const FLATS = -20.5;
const EYE_Y = 1.65;

/** elevation of the painted horizon from the painter's eye: 4 deg pitch plus the 0.425 row of a 50 deg view */
const HORIZON_E = (4 * Math.PI) / 180 + Math.atan(0.15 * Math.tan((25 * Math.PI) / 180));

/**
 * Outside the painter's frame (beyond about 25 degrees either side of his line) and past the walk,
 * the land is laid under a sight line that dips a little below eye level over the near slopes and
 * rises, rolling, to just under the turned studies' painted horizon a few hundred metres out. Above
 * that line modelled grass would stand cut hard against the painted sky; far below it the studies'
 * distant country, which the engine lays on the far ground, would run out of painted rows. Inside
 * the frame (the gorge, bridge, city and castle hills) nothing changes.
 */
function offFrame(x: number, z: number, land: number): number {
  const r = Math.hypot(x, z);
  const w = sm(0.44, 0.66, Math.abs(Math.atan2(x, -z))) * sm(38, 70, r);
  if (w <= 0) return land;
  const roll = 0.025 * (noise2(x * 0.007 + 1.7, z * 0.007) - 0.5) + 0.01 * (noise2(x * 0.03, z * 0.03 + 4.1) - 0.5);
  const e = mix(-0.035, HORIZON_E - 0.025, sm(60, 420, r)) + roll * sm(80, 200, r);
  const line = EYE_Y + r * Math.tan(e);
  // keep a little of the land's own roll above the line so the near slopes are not planed flat
  const under = land <= line ? land : line + (land - line) * 0.18;
  // and far out, lift low ground (the painter's bank, the flats) onto the line as well
  return mix(land, mix(under, line, sm(170, 360, r)), w);
}

export function height(x: number, z: number): number {
  const f = -z;
  const { d, side } = shore(x, z);
  let land: number;
  if (side > 0) {
    // the painter's bank: his hill, the river flats, the green hill, the city hill and the spur of the wall
    land = smax(hill(x, z), FLATS, 1.5);
    const green = FLATS + 34 * dome(x, z, 40, -236, 96, 92);
    const city = FLATS + 90 * dome(x, z, 108, -470, 150, 160);
    // spur carrying the wall and its towers from the bridge up to the city
    const ex = 36;
    const ez = -113;
    const t = clamp01(((x + 12) * ex + (z + 292) * ez) / (ex * ex + ez * ez));
    const off = Math.hypot(x + 12 - ex * t, z + 292 - ez * t);
    const wall = mix(-3, 46, t) - 0.035 * off * off - 0.25 * off;
    if (f > 60) land = Math.max(land, smax(smax(green, city, 6), wall, 5));
  } else {
    // the far bank: low opposite the painter, rising along the gorge to the bridge road and the valley beyond
    const rim = f < 110 ? -19 : f < 290 ? mix(-19, -3, (f - 110) / 180) : -3 + 0.12 * (f - 290);
    const back = 0.16 * Math.min(180, Math.max(0, d - 20));
    const castle = -12 + 47 * dome(x, z, -121, -428, 92, 80);
    land = smax(rim + back * (f < 290 ? 1 : 0.4), castle, 5);
    // outside the painter's frame on the left and behind: rolling hills over the river (the turned studies)
    const az = Math.atan2(x, -z);
    const wide = sm(0.5, 0.85, -az);
    if (wide > 0) land += wide * sm(25, 150, d) * (7 + 14 * noise2(x * 0.011 + 3.1, z * 0.011)) * (0.6 + 0.4 * noise2(x * 0.03, z * 0.03));
  }
  land = offFrame(x, z, land);
  // the countryside past the right edge: one continuous rounded hill, only for f in 178..445 m and
  // x/f in .34..73. Its crest runs from the right edge, peaks near f = 300 and sinks quadratically
  // either side; it is smax-ed into the existing height, so the walk and the central anchors are untouched.
  if (f > 178 && f < 445) {
    const k = x / f;
    const w = sm(0.34, 0.4, k) * (1 - sm(0.59, 0.73, k));
    if (w > 0) {
      const roll = 0.007 * (2 * noise2(x * 0.01 + 2.3, f * 0.01) - 1);
      const crest = 1.65 + f * (0.073 - 0.26 * (k - 0.4) + roll) - 0.0028 * (f - 300) * (f - 300);
      land = mix(land, smax(land, crest, 4), w);
    }
  }
  if (d <= 0) return RIVER - Math.min(1.6, 0.3 - d * 0.35);
  // the bank: level at the water's edge, steepening to the land above
  const rise = Math.max(0, land - RIVER);
  // the gorge is cut sheer at the bridge and under the wall
  const run = Math.max(6, mix(1.25, 0.4, sm(230, 280, f) * (1 - sm(350, 400, f))) * rise);
  return RIVER + rise * sm(0, run, d) - 0.3 * (1 - sm(0, 2, d));
}

/* ------------------------------------------------------------------ the walk */

export const RANGE = 34;

/** on the steps or the lookout */
export const onSteps = (x: number, z: number): boolean => stepsAt(x, z).d < 0.9 || Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) < LOOKOUT.r - 0.35;

export function bounded(x: number, z: number): boolean {
  const s = z - trackZ(x);
  if (Math.abs(x) > 27) return false;
  // the track
  if (Math.abs(s) <= TRACK_HALF - 0.05) return true;
  // the rear track
  if (s > 0 && z <= REAR_END && Math.abs(x - rearX(z)) <= REAR_HALF - 0.1) return true;
  // steps and lookout
  if (onSteps(x, z)) return true;
  if (s > 0) return false;
  // the bank below the track, down to where it steepens toward the river
  const q = -s - TRACK_HALF;
  return q < 19 && x > -14 && x < 12;
}
