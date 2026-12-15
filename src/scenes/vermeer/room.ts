import * as THREE from 'three';
import type { Textures } from './assets';
import { EYE, ROOM, ray } from './calib';
import { Builder, kitMaterial, paintMaterial, sheet, type Skin } from './geo';
import { buildJoinery, leadedGlass, lightSpill, sstep, stainedWood, windowLight } from './roomkit';

export const X0 = ROOM.x0, X1 = ROOM.x1, ZP = ROOM.z0, Z1 = ROOM.z1, CEIL = ROOM.ceil;
/** Rear wall after the extension. ZP is the painted back plane; both are metres with -Z away from the painter. */
export const ZB = -4.4;
const K = ZB / ZP;
/** Homothety about the painter's eye: every point moves along its own sight line, so the picture it makes is unchanged. */
export const PUSH = new THREE.Matrix4()
  .makeTranslation(0, EYE.y, 0)
  .multiply(new THREE.Matrix4().makeScale(K, K, K))
  .multiply(new THREE.Matrix4().makeTranslation(0, -EYE.y, 0));
/** x of a side wall at depth z: the wall runs on along the sight line through its corner. */
const wallX = (x: number, z: number): number => x * (z / ZP);
export const LEDGE_X = ROOM.ledgeX, LEDGE_Y = ROOM.ledgeY;
/** Entrance door opening on the wall behind the painter (x range) and bench footprint. */
export const DOOR: [number, number] = [-0.45, 0.35];
export const BENCH = { x0: 0.62, x1: 1.52, z0: 2.93, z1: 3.22 };

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

export function buildRoom(tex: Textures): { group: THREE.Group; materials: THREE.Material[]; casementCorner: THREE.Vector3; casement: THREE.Group } {
  const group = new THREE.Group();
  group.name = 'room';
  const baked = (t: THREE.Texture, c?: THREE.ColorRepresentation, side: THREE.Side = THREE.FrontSide): THREE.MeshBasicMaterial =>
    new THREE.MeshBasicMaterial({ map: t, color: c ?? 0xffffff, side });
  const mFloor = baked(tex.floor), mBack = baked(tex.wall_back), mRight = baked(tex.wall_right), mEntry = baked(tex.wall_entry);
  const mOutside = baked(tex.outside);
  const mGlassLeaf = baked(tex.glass, 0xffffff, THREE.DoubleSide);
  const mPlaster = kitMaterial(tex.plaster);
  const mWood = kitMaterial(tex.wood);
  const mTiles = kitMaterial(tex.tiles);

  // ---- baked shell: one painted texture per plane -------------------------------------
  group.add(sheet(V(X0, 0, Z1), V(X1, 0, Z1), V(X0, 0, ZP), mFloor, 'floor'));
  // the painted back wall, pushed along its sight lines to ZB: the same picture at a greater depth
  group.add(sheet(
    V(X0, 0, ZP).applyMatrix4(PUSH), V(X1, 0, ZP).applyMatrix4(PUSH), V(X0, CEIL, ZP).applyMatrix4(PUSH), mBack, 'wall-back',
  ));
  group.add(sheet(V(X1, 0, ZP), V(X1, 0, Z1), V(X1, CEIL, ZP), mRight, 'wall-right'));
  group.add(sheet(V(X1, 0, Z1), V(X0, 0, Z1), V(X1, CEIL, Z1), mEntry, 'wall-entry', [1, 0, 0, 1]));

  // ---- rear extension from ZP to ZB: floor band, side walls and ceiling run on; the baked pieces above keep their mapping
  // The floor band lies where the painter saw the back wall, so it takes the canvas paint projected from the eye.
  const paintRoom = paintMaterial(tex.paint);
  const rearFloor = new Builder();
  rearFloor.surface(6, 6, (u, v) => {
    const z = ZP + (ZB - ZP) * v, xl = wallX(X0, z), xr = wallX(X1, z);
    return V(xl + (xr - xl) * u, 0, z);
  }, { swatch: [760, 1330, 1400, 1590], proj: 1, face: [0, 0.1] }, { normal: V(0, 1, 0) });
  group.add(rearFloor.build(paintRoom, 'floor-rear'));
  // the window side and the far side continue along the corner sight lines, so they are edge-on from the painter's eye
  const rearWalls = new Builder();
  const rw: Skin = { world: [0.9, 0.9], tint: [0.9, 0.86, 0.76] };
  rearWalls.surface(2, 2, (u, v) => { const z = ZP + (ZB - ZP) * u; return V(wallX(X0, z), CEIL * v, z); }, rw, { normal: V(1, 0, 0) });
  rearWalls.surface(2, 2, (u, v) => { const z = ZP + (ZB - ZP) * u; return V(wallX(X1, z), CEIL * v, z); }, rw, { normal: V(-1, 0, 0) });
  group.add(rearWalls.build(mPlaster, 'walls-rear'));
  const rearCeil = new Builder();
  rearCeil.surface(1, 1, (u, v) => {
    const z = ZP + (ZB - ZP) * v, xl = wallX(X0 - 0.3, z), xr = wallX(X1, z);
    return V(xl + (xr - xl) * u, CEIL, z);
  }, { world: [0.5, 2.2], tint: [0.34, 0.3, 0.25], flat: true }, { normal: V(0, -1, 0) });
  group.add(rearCeil.build(mWood, 'ceiling-rear'));
  // the street beyond runs the whole length of the window: the same view mirrored on, closed by sky and end returns
  tex.outside.wrapS = THREE.MirroredRepeatWrapping;
  tex.outside.needsUpdate = true;
  group.add(sheet(V(-2.5, -0.6, 3.8), V(-2.5, -0.6, -4.2), V(-2.5, 3.4, 3.8), mOutside, 'outside', [-1, 0, 1, 1]));
  group.add(sheet(V(-2.5, 3.4, 3.8), V(-2.5, 3.4, -4.2), V(-0.95, 3.4, 3.8), mOutside, 'outside-sky', [-1, 0.985, 1, 0.995]));
  group.add(sheet(V(-2.5, -0.6, -4.2), V(-0.95, -0.6, -4.2), V(-2.5, 3.4, -4.2), mOutside, 'outside-end-a', [0.99, 0, 0.995, 1]));
  group.add(sheet(V(-0.95, -0.6, 3.8), V(-2.5, -0.6, 3.8), V(-0.95, 3.4, 3.8), mOutside, 'outside-end-b', [0.99, 0, 0.995, 1]));

  // ---- window wall: thick plaster with a real opening, ledge and reveal ----------------------
  const plaster = new Builder();
  const pl: Skin = { world: [0.9, 0.9], tint: [0.9, 0.86, 0.76] };
  const plLit: Skin = { world: [0.9, 0.9], tint: [1.3, 1.24, 1.1] };
  const bays = ROOM.bays as number[][];
  const [lo0, lo1] = ROOM.low as number[];
  const [up0, up1] = ROOM.upp as number[];
  const wz0 = bays[0][0] - 0.06, wz1 = bays[bays.length - 1][1] + 0.06; // window opening in the wall
  const OUT = X0 - 0.30;
  plaster.box(OUT, 0, ZP, LEDGE_X, LEDGE_Y, Z1, { world: [0.9, 0.9], tint: [0.8, 0.75, 0.63] }, 6); // ledge / thicker lower wall
  plaster.box(OUT, LEDGE_Y, ZP, X0, CEIL, wz0, pl, 2); // pier by the corner, ending on the painted back plane
  plaster.box(OUT, LEDGE_Y, wz1, X0, CEIL, Z1 + 0.3, pl, 6);
  plaster.box(OUT, up1 + 0.06, wz0, X0, CEIL, wz1, pl, 2); // head
  plaster.box(OUT, LEDGE_Y, wz0, X0 - 0.12, LEDGE_Y + 0.035, wz1, plLit, 2); // lit sill inside the reveal
  // daylight lying on the ledge under the closed lights (soft edge, then core) and on the far jamb of the reveal
  for (let i = 2; i < bays.length; i += 1) {
    const [a, b] = bays[i];
    plaster.box(X0 - 0.04, LEDGE_Y, a + 0.005, LEDGE_X - 0.004, LEDGE_Y + 0.002, b + 0.075, { world: [0.9, 0.9], tint: [0.9, 0.84, 0.69], flat: true });
    plaster.box(X0 - 0.04, LEDGE_Y, a + 0.035, LEDGE_X - 0.03, LEDGE_Y + 0.003, b + 0.045, { world: [0.9, 0.9], tint: [1.02, 0.94, 0.76], flat: true });
  }
  plaster.box(X0 - 0.04, lo0, wz1 - 0.002, X0, up1, wz1, { world: [0.9, 0.9], tint: [1.2, 1.1, 0.9], flat: true });
  group.add(plaster.build(mPlaster, 'window-wall'));

  // ---- oak: window frame, casement, ceiling, door, bench ----------------------------------------
  const wood = new Builder();
  const W: [number, number] = [1.6, 0.5];
  const frame: Skin = { world: W, tint: [0.46, 0.43, 0.36] };
  const fx0 = X0 - 0.10, fx1 = X0 - 0.04;
  wood.box(fx0, LEDGE_Y + 0.035, wz0, fx1, lo0, wz1, frame); // sill rail
  wood.box(fx0, up1, wz0, fx1, up1 + 0.06, wz1, frame); // head
  wood.box(fx0, lo1, wz0, fx1, up0, wz1, frame); // transom
  wood.box(fx0, lo0, wz0, fx1, up1, bays[0][0], frame);
  for (let i = 0; i < bays.length; i += 1) wood.box(fx0, lo0, bays[i][1], fx1, up1, i + 1 < bays.length ? bays[i + 1][0] : wz1, frame);
  // fixed and closed lights: leaded glass lit from outside
  const gx = X0 - 0.07;
  const bayW = bays[0][1] - bays[0][0];
  const mGlassUp = leadedGlass(bayW, up1 - up0, 11);
  const mGlassLow = leadedGlass(bayW, lo1 - lo0, 12);
  const sash: Skin = { world: W, tint: [0.4, 0.36, 0.29] };
  const sx0 = fx0 + 0.012, sx1 = fx1 + 0.008;
  bays.forEach(([a, b], i) => {
    const uv: [number, number, number, number] = i % 2 ? [1, 0, 0, 1] : [0, 0, 1, 1];
    group.add(sheet(V(gx, up0, b), V(gx, up0, a), V(gx, up1, b), mGlassUp, 'glass-upper-' + i, uv));
    if (i === 0) return; // the hero casement stands open in the first bay
    group.add(sheet(V(gx, lo0, b), V(gx, lo0, a), V(gx, lo1, b), mGlassLow, 'glass-lower-' + i, uv));
    // closed casement: its own stiles and rails inside the frame
    wood.box(sx0, lo0, a, sx1, lo1, a + 0.034, sash);
    wood.box(sx0, lo0, b - 0.034, sx1, lo1, b, sash);
    wood.box(sx0, lo0, a + 0.034, sx1, lo0 + 0.055, b - 0.034, sash);
    wood.box(sx0, lo1 - 0.04, a + 0.034, sx1, lo1, b - 0.034, sash);
  });

  // hero casement: hinged on the first mullion, its free top corner is the measured anchor
  const corner = ray(191, 152, 2.55);
  const [hx, hz] = ROOM.hinge as number[];
  const leafW = Math.hypot(corner.x - hx, corner.z - hz);
  const yb = ROOM.leafBottom, yt = corner.y;
  const theta = Math.atan2(-(corner.z - hz), corner.x - hx);
  const casement = new THREE.Group();
  casement.name = 'casement';
  const leaf = new Builder();
  leaf.matrix.makeRotationY(theta).setPosition(hx, 0, hz);
  const leafWood: Skin = { world: W, tint: [0.42, 0.38, 0.29] };
  const st = 0.046, th = 0.017;
  leaf.box(0, yb, -th, st, yt, th, leafWood);
  leaf.box(leafW - st, yb, -th, leafW, yt, th, leafWood);
  leaf.box(st, yb, -th, leafW - st, yb + 0.062, th, leafWood);
  leaf.box(st, yt - 0.075, -th, leafW - st, yt, th, leafWood);
  casement.add(leaf.build(mWood, 'casement-frame'));
  const lp = (x: number, y: number): THREE.Vector3 => V(x, y, 0).applyMatrix4(leaf.matrix);
  const gu = (x: number): number => x / leafW;
  const gv = (y: number): number => (y - yb) / (yt - yb);
  casement.add(sheet(lp(st, yb + 0.062), lp(leafW - st, yb + 0.062), lp(st, yt - 0.075), mGlassLeaf, 'casement-glass', [gu(st), gv(yb + 0.062), gu(leafW - st), gv(yt - 0.075)]));
  group.add(casement);
  // iron stay on the hinge side
  wood.box(fx1, yb + 0.2, hz - 0.012, fx1 + 0.012, yb + 0.26, hz + 0.012, { world: W, tint: [0.12, 0.12, 0.13] });
  wood.box(fx1, yt - 0.26, hz - 0.012, fx1 + 0.012, yt - 0.2, hz + 0.012, { world: W, tint: [0.12, 0.12, 0.13] });

  // ceiling: dark planks over five oak beams
  const plank: Skin = { world: [0.5, 2.2], tint: [0.34, 0.3, 0.25], flat: true };
  wood.surface(1, 1, (u, v) => V(X0 - 0.3 + u * (X1 - X0 + 0.3), CEIL, ZP + v * (Z1 - ZP)), plank, { normal: V(0, -1, 0) });
  const beam: Skin = { world: W, tint: [0.5, 0.42, 0.31] };
  for (const bz of [-2.35, -1.15, 0.05, 1.25, 2.45]) wood.box(X0 - 0.3, CEIL - 0.2, bz - 0.085, X1, CEIL, bz + 0.085, beam);
  for (let jx = X0 + 0.35; jx < X1; jx += 0.7) wood.box(jx - 0.035, CEIL - 0.07, ZP, jx + 0.035, CEIL, Z1, { world: [0.5, 1.6], tint: [0.4, 0.34, 0.26] });

  // entrance: stained, panelled door set back in its casing, and the bench beside it
  const [dx0, dx1] = DOOR;
  const mStain = stainedWood();
  group.add(buildJoinery(DOOR, BENCH, Z1, mStain));
  group.add(wood.build(mWood, 'oak'));

  // ---- Delft tile skirting -----------------------------------------------------------------------
  const tiles = new Builder();
  const tk: Skin = { world: [1 / 0.44, 1 / 0.11], tint: [0.84, 0.84, 0.82] };
  const T = 0.11, D = 0.012;
  // the corner under the window lies in the ledge's shade, as on the canvas
  const dim = (k: number): Skin => ({ world: tk.world, tint: [0.84 * k, 0.84 * k, 0.8 * k] });
  tiles.box(LEDGE_X, 0, ZP, -0.33, T, ZP + D, dim(0.3));
  tiles.box(-0.33, 0, ZP, 1.32, T, ZP + D, dim(0.55));
  tiles.box(1.32, 0, ZP, X1, T, ZP + D, tk);
  tiles.box(X1 - D, 0, ZP, X1, T, Z1, tk);
  tiles.box(LEDGE_X, 0, ZP, LEDGE_X + D, T, -2.35, dim(0.3));
  tiles.box(LEDGE_X, 0, -2.35, LEDGE_X + D, T, -1.8, dim(0.5));
  tiles.box(LEDGE_X, 0, -1.8, LEDGE_X + D, T, -1.25, dim(0.74));
  tiles.box(LEDGE_X, 0, -1.25, LEDGE_X + D, T, Z1, tk);
  tiles.box(LEDGE_X, 0, Z1 - D, dx0 - 0.09, T, Z1, tk);
  tiles.box(dx1 + 0.09, 0, Z1 - D, X1, T, Z1, tk);
  group.add(tiles.build(mTiles, 'delft-skirting'));

  // ---- window light lying on the far plaster: thin additive washes just off each wall --------------
  // right wall: the same mapping as its baked glow, strongest toward the map wall, raked off by the ledge
  const sz0 = ZP, sz1 = 1.5, sy0 = 0.15, sy1 = 2.75;
  const mSpillRight = lightSpill(448, 264, [78, 61, 34], (u, v) => {
    const z = sz0 + u * (sz1 - sz0), y = sy0 + v * (sy1 - sy0);
    const rake = sstep(-0.12, 0.12, y - (1.0 - 0.8 * Math.max(z + 1.1, -0.25)));
    const reach = 0.1 + 0.9 * (1 - sstep(-0.9, -0.2, z));
    return windowLight(y + 0.15, z * 0.9 - 0.3, 0.085) * rake * reach;
  });
  group.add(sheet(V(X1 - 0.004, sy0, sz0), V(X1 - 0.004, sy0, sz1), V(X1 - 0.004, sy1, sz0), mSpillRight, 'spill-right'));
  // entrance wall: light skimming along the window wall lands as a narrow slanted band beside the door casing
  const ex0 = dx0 - 0.1, ex1 = X0, ey0 = LEDGE_Y, ey1 = 2.75;
  const mSpillEntry = lightSpill(96, 512, [92, 72, 40], (u, v) => {
    const x = ex0 + u * (ex1 - ex0), y = ey0 + v * (ey1 - ey0);
    return windowLight(y + 1.2 * (x - X0), Z1 - (x - X0) / 0.04, 0.12, 0);
  });
  group.add(sheet(V(ex0, ey0, Z1 - 0.004), V(ex1, ey0, Z1 - 0.004), V(ex0, ey1, Z1 - 0.004), mSpillEntry, 'spill-entry'));

  return {
    group,
    materials: [mFloor, mBack, mRight, mEntry, mOutside, mGlassUp, mGlassLow, mGlassLeaf, mPlaster, mWood, mTiles, mStain, mSpillRight, mSpillEntry, paintRoom],
    casementCorner: corner,
    casement,
  };
}
