import * as THREE from 'three';
import { ray } from './calib';
import { Builder, type Rect, type Skin } from './geo';
import { PUSH, ZP } from './room';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

// canvas swatches (pixel rects of clean paint) reused on the sides the painter never saw
export const SW: Record<string, Rect> = {
  linen: [470, 715, 610, 850],
  ultramarine: [470, 1150, 650, 1520],
  jacket: [300, 745, 430, 885],
  skin: [200, 735, 290, 800],
  brass: [895, 1040, 985, 1170],
  basin: [705, 1186, 860, 1214],
  carpet: [760, 1330, 1400, 1590],
  leather: [1088, 1035, 1170, 1150],
  finial: [1080, 948, 1120, 1005],
  blue: [1210, 1000, 1300, 1110],
  box: [1190, 1190, 1300, 1290],
  lid: [1340, 1080, 1420, 1160],
  map: [980, 60, 1410, 560],
  roller: [990, 580, 1420, 594],
};

/** Table front edge depth and derived measurements shared with navigation and the overhead plan. */
export const TABLE = (() => {
  const edge = ray(700, 1300, 1.84);
  return { x0: edge.x, x1: 1.15, zf: edge.z, zb: -2.5, top: edge.y };
})();
export const CHAIR = { x: 0.63, z: -2.53 };
export const CHAIR2 = { x: 3.1, z: 0.6 };

/** Spanish chair: leather seat and back, lion-head finials.  Local +Z is the front. */
function chair(b: Builder, proj: number, mask?: (px: number, py: number) => number, hide: Rect = SW.leather): void {
  const wood: Skin = { swatch: hide, tint: [0.55, 0.48, 0.4], proj, mask };
  const leather: Skin = { swatch: hide, proj, mask };
  const gold: Skin = { swatch: SW.finial, proj, mask };
  const hw = 0.21, hd = 0.19, p = 0.022;
  for (const sx of [-1, 1]) {
    b.box(sx * hw - p, 0, -hd - p, sx * hw + p, 0.91, -hd + p, wood, 2); // back post
    b.box(sx * hw - p, 0, hd - p, sx * hw + p, 0.45, hd + p, wood);
    b.ellipsoid(V(sx * hw, 0.955, -hd), 0.03, 0.048, 0.03, gold, 10);
    b.box(sx * hw - 0.012, 0.16, -hd, sx * hw + 0.012, 0.2, hd, wood);
  }
  b.box(-hw, 0.16, hd - 0.012, hw, 0.2, hd + 0.012, wood);
  b.box(-hw - 0.01, 0.42, -hd - 0.01, hw + 0.01, 0.475, hd + 0.02, leather, 2);
  b.box(-hw + p, 0.6, -hd - 0.011, hw - p, 0.885, -hd + 0.011, leather, 3);
}

export interface StillLife {
  group: THREE.Group;
  basin: THREE.Mesh;
  pitcher: THREE.Mesh;
  map: THREE.Mesh;
  basinEdge: THREE.Vector3;
  pitcherRim: THREE.Vector3;
  rollerFinial: THREE.Vector3;
  pitcherHandle: THREE.Vector3;
}

export function buildStill(paint: THREE.Material): StillLife {
  const group = new THREE.Group();
  group.name = 'still-life';
  const { x0, x1, zf, zb, top } = TABLE;

  // ---- table under a heavy carpet -----------------------------------------------------
  const table = new Builder();
  const w = x1 - x0, d = zf - zb, per = 2 * (w + d);
  const perim = (u: number): [number, number, number, number] => {
    let s = ((u % 1) + 1) % 1 * per;
    if (s < w) return [x0 + s, zf, 0, 1];
    s -= w;
    if (s < d) return [x1, zf - s, 1, 0];
    s -= d;
    if (s < w) return [x1 - s, zb, 0, -1];
    s -= w;
    return [x0, zb + s, -1, 0];
  };
  const bottom = 0.06;
  table.surface(96, 8, (u, v) => {
    const [px, pz, nx, nz] = perim(u);
    const du = Math.min(u, 1 - u);
    const hang = Math.pow(1 - v, 1.4);
    const flare = hang * (0.035 * (1 + 0.55 * Math.sin(u * 46)) + 0.1 * Math.exp(-((du / 0.022) ** 2)));
    const cx = du < 0.03 ? -0.7 : nx, cz = du < 0.03 ? 0.7 : nz; // the near-left corner hangs out diagonally
    return V(px + cx * flare, bottom + v * (top - bottom), pz + cz * flare);
  }, { swatch: SW.carpet, proj: 1 }, {
    center: V((x0 + x1) / 2, 0.4, (zf + zb) / 2),
    st: (u, v) => [1 - Math.abs(((u * per) / 0.9) % 2 - 1), v],
  });
  table.surface(8, 4, (u, v) => V(x0 + u * w, top, zb + v * d), { swatch: SW.carpet, tint: [1.25, 1.12, 1.0], flat: true }, { normal: V(0, 1, 0) });
  for (const lx of [x0 + 0.06, x1 - 0.1]) for (const lz of [zb + 0.05, zf - 0.09]) table.box(lx, 0, lz, lx + 0.05, bottom + 0.02, lz + 0.05, { swatch: SW.leather, tint: [0.5, 0.42, 0.34] });
  group.add(table.build(paint, 'table'));

  // ---- brass basin: its leftmost rim point is the measured anchor ---------------------------
  const basinEdge = ray(696, 1187, 2.1);
  const R = 0.219;
  const bc = V(basinEdge.x + R, basinEdge.y, basinEdge.z);
  const ry = basinEdge.y;
  const pitcherMask = (px: number, py: number): number => (px > 866 && px < 1012 && py < 1206 ? 0 : 1);
  const bb = new Builder();
  bb.lathe(
    [[0.085, top], [0.1, top + 0.008], [0.175, ry - 0.016], [R - 0.012, ry - 0.004], [R, ry], [R - 0.028, ry - 0.008], [0.13, ry - 0.03], [0.05, ry - 0.036], [0, ry - 0.036]],
    () => [bc.x, bc.z],
    { swatch: SW.basin, proj: 1, facing: false, mask: pitcherMask },
    { seg: 40, sub: 2 },
  );
  const basin = bb.build(paint, 'basin');
  group.add(basin);

  // ---- pitcher standing in the basin: the rim point on the painter's side is the anchor --------
  const pitcherRim = ray(965, 1009, 2.065);
  const pr = 0.052;
  const pc = V(pitcherRim.x - 0.033, pitcherRim.y, pitcherRim.z - 0.04);
  const py0 = ry - 0.036;
  const ph = pitcherRim.y - py0;
  const brass: Skin = { swatch: SW.brass, proj: 1 };
  const pb = new Builder();
  pb.lathe(
    [[0.04, py0], [0.042, py0 + 0.01], [0.024, py0 + 0.02], [0.03, py0 + 0.032], [0.046, py0 + 0.046], [0.049, py0 + 0.5 * ph], [pr, py0 + ph], [pr - 0.008, py0 + ph - 0.004], [0.04, py0 + 0.6 * ph], [0, py0 + 0.55 * ph]],
    () => [pc.x, pc.z],
    brass,
    { seg: 20, sub: 2 },
  );
  // handle on the woman's side and a small pale lid knob
  const hTop = V(pc.x + pr - 0.006, pitcherRim.y - 0.012, pc.z);
  const hOut = V(pc.x + pr + 0.048, pitcherRim.y - 0.035, pc.z + 0.004);
  const hLow = V(pc.x + 0.04, pitcherRim.y - 0.115, pc.z);
  pb.tube(hTop, hOut, 0.008, 0.008, brass, 8, 2);
  pb.tube(hOut, hLow, 0.008, 0.007, brass, 8, 3);
  pb.ellipsoid(V(pc.x - 0.062, pitcherRim.y - 0.012, pc.z + 0.008), 0.022, 0.014, 0.016, brass, 8); // spout lip
  const pitcher = pb.build(paint, 'pitcher');
  group.add(pitcher);

  // ---- chair behind the table, blue cloth, jewellery box ------------------------------------------
  const cb = new Builder();
  cb.matrix.makeTranslation(CHAIR.x, 0, CHAIR.z);
  chair(cb, 1, (px, py) => (px > 1066 && px < 1184 && py > 932 && py < 1186 && !(px > 1124 && py < 1100) ? 1 : 0));
  cb.matrix.makeRotationY(-Math.PI / 2).setPosition(CHAIR2.x, 0, CHAIR2.z);
  chair(cb, 0, undefined, [1097, 1048, 1124, 1150]); // clean dark leather only: the draped cloth stays with the hero chair
  cb.matrix.identity();
  const cloth = ray(1290, 1095, 2.52);
  cb.ellipsoid(cloth, 0.175, 0.15, 0.14, {
    swatch: SW.blue,
    proj: 1,
    mask: (px, py) => (px > 1126 && py < 1262 && !(px > 1176 && py > 1168) && !(px > 1318 && py > 1058 && py < 1184) ? 1 : 0),
  }, 22, (u, v) => 1 + 0.14 * Math.sin(u * 31 + v * 9) * Math.sin(v * 17) - 0.25 * Math.max(0, 0.35 - v));
  // a fold of the same cloth trailing onto the table
  cb.ellipsoid(V(cloth.x + 0.1, top + 0.035, cloth.z + 0.2), 0.16, 0.05, 0.13, { swatch: SW.blue, tint: [0.8, 0.8, 0.85] }, 12, (u, v) => 1 + 0.12 * Math.sin(u * 23 + v * 7));
  const bx0 = 0.36, bx1 = 0.66, bz0 = -2.08, bz1 = zf - 0.03, bh = 0.097;
  cb.box(bx0, top, bz0, bx1, top + bh, bz1, { swatch: SW.box, proj: 1, mask: (px) => (px > 1172 ? 1 : 0) }, 3);
  cb.quad(V(bx1 - 0.015, top + bh, bz1), V(bx1 - 0.015, top + bh, bz0), V(bx1 + 0.05, top + bh + 0.13, bz1), { swatch: SW.lid, proj: 1, facing: false, mask: (px, py) => (px > 1318 && py < 1184 ? 1 : 0) }, 4, 3);
  group.add(cb.build(paint, 'chairs-cloth-box'));

  // ---- wall map on its blue roller: the left finial is the measured anchor --------------------
  const rollerFinial = ray(904, 586, 2.865);
  const mz = ZP + 0.016;
  const mx0 = ray(968, 578, -mz).x, mx1 = 0.95;
  const my0 = ray(968, 578, -mz).y, my1 = 2.14;
  // the map and roller are pushed along their sight lines with the rear wall, so they keep their place and apparent size
  const mb = new Builder();
  mb.matrix.copy(PUSH);
  mb.quad(V(mx0, my0, mz), V(mx1, my0, mz), V(mx0, my1, mz), { swatch: SW.map, proj: 1, facing: false }, 10, 10, 0.006);
  const rz = rollerFinial.z, ryy = rollerFinial.y;
  const rod: Skin = { swatch: SW.roller, proj: 1 };
  mb.tube(V(rollerFinial.x + 0.02, ryy, rz), V(mx1 + 0.04, ryy, rz), 0.013, 0.013, rod, 8, 6);
  mb.tube(V(mx0 - 0.02, my1, rz), V(mx1 + 0.02, my1, rz), 0.012, 0.012, { swatch: SW.roller }, 8, 2);
  for (const [fx, s] of [[rollerFinial.x, -1], [mx1 + 0.06, 1]] as const) {
    mb.ellipsoid(V(fx, ryy, rz), 0.03, 0.022, 0.022, rod, 10);
    mb.ellipsoid(V(fx + s * 0.034, ryy, rz), 0.014, 0.009, 0.009, rod, 8);
  }
  const map = mb.build(paint, 'map');
  group.add(map);

  return { group, basin, pitcher, map, basinEdge, pitcherRim, rollerFinial: rollerFinial.clone().applyMatrix4(PUSH), pitcherHandle: hOut };
}
