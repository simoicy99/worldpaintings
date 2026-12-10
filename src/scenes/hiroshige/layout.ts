/**
 * Sudden Shower over Shin-Ōhashi Bridge and Atake — camera calibration, plan and navigation.
 *
 * Pure TypeScript (no three.js) so the plan tool in ./tools can run it under node.
 *
 * Two frames, both in metres with Y up and the river surface at y = 0:
 *  - world: the viewer's frame. The painter's eye is at (0, EYE_Y, 0) looking toward -Z.
 *  - local: the river frame. `s` runs along the bridge from the near (Edo) quay edge toward
 *    Atake, `w` runs downstream along the quay. The lookout stands downstream of the bridge.
 */

export const IMG_W = 1075;
export const IMG_H = 1650;
export const ASPECT = IMG_W / IMG_H;

export const CAM = { fov: 60, pitch: -13 };
export const EYE_H = 1.6;
export const EYE_Y = 12.0;
export const STAGE_Y = EYE_Y - EYE_H; // lookout floor
export const BANK_Y = 4.8; // quay top on both banks
export const CREST_Y = 5.6; // deck crown
export const WATER_Y = 0;
export const FAR_GROUND_Y = 1.8; // low Atake shore; only the far bridgehead is raised to BANK_Y

const DEG = Math.PI / 180;
export const PHI = 33.4 * DEG; // local frame rotation about Y
const C = Math.cos(PHI);
const S = Math.sin(PHI);
export const AX = -4.808; // world position of the local origin: bridge centreline at the near quay edge
export const AZ = -10.289;

export function toLocal(x: number, z: number): [number, number] {
  const dx = x - AX;
  const dz = z - AZ;
  return [dx * C - dz * S, dx * S + dz * C];
}
export function toWorld(s: number, w: number): [number, number] {
  return [AX + s * C + w * S, AZ - s * S + w * C];
}

// ---- painter's camera ---------------------------------------------------------------
const TV = Math.tan((CAM.fov / 2) * DEG);
const TH = TV * ASPECT;
const CP = Math.cos(CAM.pitch * DEG);
const SP = Math.sin(CAM.pitch * DEG);

/** World direction through a pixel of the 1075 x 1650 source crop. */
export function ray(px: number, py: number): [number, number, number] {
  const xc = (px / IMG_W - 0.5) * 2 * TH;
  const yc = (0.5 - py / IMG_H) * 2 * TV;
  return [xc, yc * CP + SP, yc * SP - CP];
}
/** Where the ray through a source pixel meets the horizontal plane at height y. */
export function hitY(px: number, py: number, y: number): [number, number, number] {
  const d = ray(px, py);
  const t = (y - EYE_Y) / d[1];
  return [t * d[0], y, t * d[2]];
}
/** Point on the ray through a pixel at the given horizontal range from the eye. */
export function rayAtRange(px: number, py: number, range: number): [number, number, number] {
  const d = ray(px, py);
  const t = range / Math.hypot(d[0], d[2]);
  return [t * d[0], EYE_Y + t * d[1], t * d[2]];
}

// ---- measured features ----------------------------------------------------------------
/** Far quay edge: taken from the measured far-bank anchor on the water. */
const farHit = hitY(1062, 718, WATER_Y);
export const FAR_S = toLocal(farHit[0], farHit[2])[0];
export const FAR_W = toLocal(farHit[0], farHit[2])[1];
export const BRIDGE_L = FAR_S;
export const DECK_HALF = 1.9;
/** The railed deck starts on the quay, a little before the water. */
export const DECK_START = -1.4;
/** Water contact of the measured pier post; fixes the phase of the trestle bents. */
const pierHit = hitY(547, 1601, WATER_Y);
export const PIER_LOCAL = toLocal(pierHit[0], pierHit[2]);
export const BENT_SPACING = 3.6;
export const BENT_S: number[] = [];
for (let s = PIER_LOCAL[0] - Math.floor((PIER_LOCAL[0] - 1.2) / BENT_SPACING) * BENT_SPACING; s < BRIDGE_L - 1.0; s += BENT_SPACING) BENT_S.push(s);

/** Deck height: quick rise off each quay, long flat crown (as the print draws it). */
export function deckY(s: number): number {
  const x = Math.min(1, Math.max(0, s / BRIDGE_L));
  const m = Math.min(x, 1 - x) * 2;
  return BANK_Y + (CREST_Y - BANK_Y) * (1 - Math.pow(1 - m, 8));
}

/** Foot position on the deck for a figure whose feet are seen at a source pixel. */
export function deckHit(px: number, py: number): { x: number; y: number; z: number; s: number; w: number } {
  let y = CREST_Y;
  let p = hitY(px, py, y);
  let l = toLocal(p[0], p[2]);
  for (let i = 0; i < 12; i += 1) {
    y = deckY(l[0]);
    p = hitY(px, py, y);
    l = toLocal(p[0], p[2]);
  }
  return { x: p[0], y, z: p[2], s: l[0], w: l[1] };
}

// ---- lookout (world-aligned so its front rail sits square below the painter's frame) ---
export const STAGE = { x0: -3, x1: 3, z0: -0.6, z1: 5.4 };
export const STAIR = { x0: -12, x1: -3, z0: -0.6, z1: 1.2 }; // descends toward -X
export const BENCH = { x0: -1.9, x1: 1.9, z0: 4.55, z1: 5.1 };
export function stairY(x: number): number {
  const t = Math.min(1, Math.max(0, (STAIR.x1 - x) / (STAIR.x1 - STAIR.x0)));
  return STAGE_Y + (BANK_Y - STAGE_Y) * t;
}

// ---- boat ramp on the upstream side of the bridge (local frame) -----------------------
export const RAMP = {
  s0: 0, s1: 2.6, // width band outside the quay wall
  wTop0: -8.5, wTop1: -11.1, // level head platform at quay height
  wFoot: -22.3, // ramp reaches the landing here
  wEnd: -26.5, // upstream end of the landing
  landS1: 3.6,
  landY: 0.65,
};
export function rampY(w: number): number {
  const t = Math.min(1, Math.max(0, (RAMP.wTop1 - w) / (RAMP.wTop1 - RAMP.wFoot)));
  return BANK_Y + (RAMP.landY - BANK_Y) * t;
}

// ---- land plan (local frame) ----------------------------------------------------------
export interface House { s0: number; s1: number; w0: number; w1: number; wall: number; ridge: 's' | 'w'; tone: number; kind?: 'kura' | 'machiya' | 'hut' }
export const LAND = { sMin: -26.5, wMin: -27.5, wMax: 20.0, streetHalf: 2.7, streetEnd: -35 };

/** Buildings that bound or stand in the walkable plaza. */
export const HOUSES: House[] = [
  // inland rows either side of the approach street
  { s0: -36, s1: -27, w0: 3, w1: 12, wall: 3.4, ridge: 'w', tone: 0 },
  { s0: -37, s1: -27, w0: 12.4, w1: 22, wall: 3.9, ridge: 'w', tone: 1 },
  { s0: -36, s1: -27, w0: 22.4, w1: 33, wall: 3.3, ridge: 'w', tone: 2 },
  { s0: -36, s1: -27, w0: -12, w1: -3, wall: 3.6, ridge: 'w', tone: 1 },
  { s0: -37.5, s1: -27, w0: -22, w1: -12.4, wall: 3.3, ridge: 'w', tone: 2 },
  { s0: -36, s1: -27, w0: -33, w1: -22.4, wall: 3.8, ridge: 'w', tone: 0 },
  // quay-side storehouses closing the plaza upstream and downstream
  { s0: -26.8, s1: -1.2, w0: 20.5, w1: 31, wall: 4.6, ridge: 's', tone: 3, kind: 'kura' },
  { s0: -26.8, s1: -1.2, w0: -39, w1: -28, wall: 4.4, ridge: 's', tone: 3, kind: 'kura' },
  // open-fronted waiting shelter by the bridgehead
  { s0: -13.2, s1: -8.6, w0: -11.4, w1: -6.2, wall: 2.3, ridge: 's', tone: 1, kind: 'hut' },
];
export const HUT = HOUSES[HOUSES.length - 1];

/** Round obstacles on land or deck: [s, w, radius]. Filled by the scene (figures, willows). */
export const POSTS: Array<[number, number, number]> = [];
export function addPost(s: number, w: number, r: number): void {
  POSTS.push([s, w, r]);
}

// ---- people (positions solved from the print so each apex sits on its measured ray) -----
export interface DeckFigure { id: string; apex: [number, number]; h: number; radius: number; s: number; w: number; y: number }
function onDeck(id: string, px: number, py: number, h: number, radius: number): DeckFigure {
  let y = CREST_Y + h;
  let l: [number, number] = [0, 0];
  for (let i = 0; i < 14; i += 1) {
    const p = hitY(px, py, y);
    l = toLocal(p[0], p[2]);
    y = deckY(l[0]) + h;
  }
  return { id, apex: [px, py], h, radius, s: l[0], w: l[1], y: y - h };
}
/** Walkers on the bridge; `apex` is the source pixel of the top of each parasol, hat or cape. */
export const DECK_FIGURES: DeckFigure[] = [
  onDeck('parasol', 230, 1081, 1.6, 0.5),
  onDeck('parasol-b', 265, 1112, 1.55, 0.5),
  onDeck('kasa', 420, 1018, 1.5, 0.45),
  onDeck('umbrella-trio', 660, 925, 1.85, 0.75),
  onDeck('straw-cape', 822, 906, 1.5, 0.5),
];
for (const f of DECK_FIGURES) addPost(f.s, f.w, f.radius);

/** Townspeople on the near bank: [id, s, w, heading (rad, 0 = toward the river)]. */
export const LAND_FIGURES: Array<{ id: string; s: number; w: number; heading: number; seated?: boolean }> = [
  { id: 'bench-a', s: -11.6, w: -10.75, heading: -Math.PI / 2, seated: true },
  { id: 'bench-b', s: -10.2, w: -10.75, heading: -Math.PI / 2, seated: true },
  { id: 'walker-umbrella', s: -19.5, w: -1.2, heading: 0.1 },
  { id: 'walker-parasol', s: -15.5, w: -7.5, heading: Math.PI + 0.3 },
  { id: 'walker-kasa', s: -9, w: 15.5, heading: Math.PI * 0.6 },
  { id: 'walker-street', s: -31, w: 0.9, heading: Math.PI },
];
for (const f of LAND_FIGURES) if (!f.seated) addPost(f.s, f.w, 0.45);
/** Willows along the quays: [s, w, height]. Near-bank trunks are obstacles. */
export const WILLOWS: Array<[number, number, number]> = [
  [-2.0, -14.5, 7.5], [-2.2, -24.5, 8.5], [-2.0, -44, 8], [-2.1, -63, 9], [-2.2, 36, 8.5], [-2.0, 52, 8], [-2.1, 75, 9],
  [BRIDGE_L + 2.2, -16, 8], [BRIDGE_L + 2.4, 14, 8.5], [BRIDGE_L + 2.2, 33, 8], [BRIDGE_L + 2.3, 58, 9],
];
for (const t of WILLOWS) if (t[0] < 0) addPost(t[0], t[1], 0.55);

const M = 0.3; // body clearance kept from rails and walls

function inRect(a: number, b: number, a0: number, a1: number, b0: number, b1: number): boolean {
  return a >= a0 && a <= a1 && b >= b0 && b <= b1;
}

/** Height of the walkable surface under (x, z), or null where there is none. */
export function surfaceAt(x: number, z: number): number | null {
  // lookout stage and its stair come first: nothing else is walkable under their footprint
  if (inRect(x, z, STAGE.x0 + M, STAGE.x1 - M, STAGE.z0 + M, STAGE.z1 - M)) {
    if (inRect(x, z, BENCH.x0 - M, BENCH.x1 + M, BENCH.z0 - M, BENCH.z1 + M)) return null;
    return STAGE_Y;
  }
  if (inRect(x, z, STAIR.x0, STAIR.x1 + M, STAIR.z0 + M, STAIR.z1 - M)) return stairY(x);
  const [s, w] = toLocal(x, z);
  let y: number | null = null;
  if (s >= 0 && s <= BRIDGE_L) {
    if (Math.abs(w) <= DECK_HALF - M) y = deckY(s);
    else if (s <= RAMP.s1 - M && w <= RAMP.wTop0 - M && w >= RAMP.wTop1) y = BANK_Y; // ramp head
    else if (s >= M && s <= RAMP.s1 - M && w < RAMP.wTop1 && w >= RAMP.wFoot) y = rampY(w);
    else if (s >= M && s <= RAMP.landS1 - M && w < RAMP.wFoot && w >= RAMP.wEnd + M) y = RAMP.landY;
  } else if (s > BRIDGE_L) {
    if (s <= BRIDGE_L + 6.5 && Math.abs(w) <= 4.2) y = BANK_Y; // far bridgehead
  } else {
    // near bank
    const edgeOpen = Math.abs(w) <= DECK_HALF - M || (w <= RAMP.wTop0 - M && w >= RAMP.wTop1 + M);
    if (s > -0.4 && !edgeOpen) return null; // quay kerb
    if (s > DECK_START - M && Math.abs(Math.abs(w) - DECK_HALF) < M) return null; // bridge rails on the quay
    if (inRect(x, z, STAIR.x0, STAGE.x1 + M, STAIR.z0 - M, STAIR.z1 + M)) return null; // under the stair
    if (inRect(x, z, STAGE.x0 - M, STAGE.x1 + M, STAGE.z0 - M, STAGE.z1 + M)) return null; // lookout base
    const plaza = s >= LAND.sMin && w >= LAND.wMin && w <= LAND.wMax;
    const street = s >= LAND.streetEnd && s < LAND.sMin && Math.abs(w) <= LAND.streetHalf;
    if (!plaza && !street) return null;
    for (const h of HOUSES) if (inRect(s, w, h.s0 - M, h.s1 + M, h.w0 - M, h.w1 + M)) return null;
    y = BANK_Y;
  }
  if (y === null) return null;
  for (const p of POSTS) if (Math.hypot(s - p[0], w - p[1]) < p[2]) return null;
  return y;
}

export function canStand(x: number, z: number): boolean {
  return surfaceAt(x, z) !== null;
}
export function groundY(x: number, z: number): number {
  return surfaceAt(x, z) ?? BANK_Y;
}
