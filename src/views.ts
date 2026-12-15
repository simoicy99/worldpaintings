// Named entry views: a few surveyed places a visitor can be sent to by link,
// such as ?world=socrates&view=right-aisle. Runtime code here must stay free of
// three.js, because the gallery entry (main.ts) reads it before any world opens.

import type { WalkableWorld } from './world';
import WALKED from './views-walkaround.json' with { type: 'json' };
import RECORDED_REVERSE from './views-reverse.json' with { type: 'json' };

/** A previously walked public viewing pose. Metres and degrees, as in WalkableWorld.start. */
export interface NamedView {
  position: readonly [number, number, number];
  yaw: number;
  pitch: number;
}

type ViewTable = Readonly<Record<string, Readonly<Record<string, NamedView>>>>;
type ReverseTable = Readonly<Record<string, NamedView>>;

/** Views copied as recorded by the first public survey, for names other than 'reverse'. */
const SURVEYED: ViewTable = {
  socrates: { 'right-aisle': { position: [3.896, 1.55, -5.9184], yaw: 83.732, pitch: 1.005 } },
  'card-players': { 'blue-coat': { position: [1.6999, 1.58, -4.0036], yaw: 103.826, pitch: -13.966 } },
  'madame-x': { profile: { position: [1.2484, 1.6, -4.4387], yaw: 94.899, pitch: 4.491 } },
};

/** The four original 'reverse' poses (the view back toward the opening, for "Behind the figures"), keyed by world id. */
const ORIGINAL_REVERSE: ReverseTable = {
  knitting: { position: [-0.1195, 1.57, -3.9784], yaw: 179.983, pitch: -19.183 },
  moonwatchers: { position: [-1.5604, 2.4946, -7.951], yaw: -176.044, pitch: -12.741 },
  'snap-the-whip': { position: [-0.1106, 1.05, -6.1796], yaw: -179.979, pitch: -1.736 },
  'prayer-mosque': { position: [1.0852, 1.55, -7.7394], yaw: -179.486, pitch: -10.644 },
};

/** Approved measured 'reverse' poses from views-reverse.json. A recorded pose replaces an original one for the same world. */
const REVERSE: ReverseTable = { ...ORIGINAL_REVERSE, ...(RECORDED_REVERSE as unknown as ReverseTable) };

/**
 * Only these (world, name) pairs exist: the surveyed views above and those in
 * views-walkaround.json ('walkaround' for every world, two more at the circus
 * sideshow, and 'steps' at Toledo), each measured at the end of a real keyboard
 * walk. The 'reverse' views come from REVERSE alone. A name is looked up here
 * and nowhere else: nothing from the address is ever turned into a coordinate.
 */
const NAMED_VIEWS: ViewTable = Object.fromEntries(
  Object.entries(WALKED as unknown as ViewTable).map(([world, views]) => [world, { ...views, ...SURVEYED[world] }]),
);

/** The view `name` of world `worldId`, or null for any other pair (including inherited keys such as `constructor`). */
export function namedView(worldId: string, name: string | null): NamedView | null {
  if (name === null) return null;
  if (name === 'reverse') return Object.hasOwn(REVERSE, worldId) ? (REVERSE[worldId] ?? null) : null;
  if (!Object.hasOwn(NAMED_VIEWS, worldId)) return null;
  const views = NAMED_VIEWS[worldId];
  return views && Object.hasOwn(views, name) ? (views[name] ?? null) : null;
}

/** The view named by a link for this world, tidied (trimmed, lower case), or null if there is no such view. */
export function parseViewName(worldId: string, value: string | null): string | null {
  if (value === null) return null;
  const name = value.trim().toLowerCase();
  return namedView(worldId, name) ? name : null;
}

/** How far the recorded eye height may differ from the scene's present one (metres). */
const EYE_TOLERANCE = 0.05;

/**
 * Whether the loaded world still offers this place: the spot can be stood on,
 * the ground there is a number, and the eye sits at the world's own eye height
 * above it. A scene that has changed since the survey fails this and the
 * visitor gets the ordinary opening.
 */
export function viewIsStandable(
  view: NamedView,
  world: Pick<WalkableWorld, 'canStand' | 'groundY'>,
  eyeHeight: number,
): boolean {
  const [x, y, z] = view.position;
  try {
    if (world.canStand(x, z) !== true) return false;
    const ground = world.groundY(x, z);
    return Number.isFinite(ground) && Math.abs(y - (ground + eyeHeight)) <= EYE_TOLERANCE;
  } catch {
    return false;
  }
}
