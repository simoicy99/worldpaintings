import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import * as T from './traces';
import { Masses, addMesh, paintOf, paintToward, polyGeometry, seeded } from './util';

const STONE = '#cfc3a4';

/** Extruded masonry wall with round-headed openings cut through it; local x along the wall, y up. */
function arcade(
  top: [number, number][],
  bottom: number,
  holes: { x: number; half: number; spring: number; foot: number }[],
  thickness: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(top[0][0], bottom);
  for (const [x, y] of top) shape.lineTo(x, y);
  shape.lineTo(top[top.length - 1][0], bottom);
  shape.closePath();
  for (const h of holes) {
    const p = new THREE.Path();
    p.moveTo(h.x - h.half, h.foot);
    p.lineTo(h.x - h.half, h.spring);
    p.absarc(h.x, h.spring, h.half, Math.PI, 0, true);
    p.lineTo(h.x + h.half, h.foot);
    p.closePath();
    shape.holes.push(p);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 10 });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

/**
 * The railway viaduct: a tall arcade of ten round arches and, joined to it at
 * an abutment, the longer lower run that turns toward the painter and leaves
 * the frame on the right. Every arch is open to the hills behind.
 */
export function buildViaduct(a: AtelierContext): void {
  const g = a.group('viaduct');
  const VT = T.VIADUCT_TALL;
  const VL = T.VIADUCT_LOW;
  const foot = a.fromGround((VT.u0 + VT.u1) / 2, VT.foot);
  const d0 = -foot.z;
  const mat = paintOf(a, 'viaduct', T.VIADUCT_OUTLINE, d0, STONE);
  const X = (u: number, d: number) => a.pixel(u, 0.5, d).x;
  const Y = (v: number, d: number) => a.pixel(0.5, v, d).y;
  const thick = 3.4;
  const base = foot.y - 1.2;

  // tall arcade, square to the painter
  const x0 = X(VT.u0, d0);
  const x1 = X(VT.u1, d0);
  const yTop = Y(VT.top, d0);
  const tall = arcade(
    [[x0, yTop], [x1, yTop]],
    base,
    VT.arches.map((u, i) => {
      const half = (X(u + (i === VT.arches.length - 1 ? 0.004 : VT.half), d0) - X(u, d0));
      return { x: X(u, d0), half, spring: Y(VT.spring, d0) , foot: foot.y - 0.2 };
    }),
    thick,
  );
  tall.translate(0, 0, -d0);
  tall.computeVertexNormals();
  paintToward(tall, a.eye);
  addMesh('viaduct:tall-arcade', tall, mat, g);
  // deck string course and parapet along the top
  a.box('viaduct:tall-deck', [(x0 + x1) / 2, yTop + 0.25, -d0], [x1 - x0 + 0.8, 0.5, thick + 0.9], '#d8cdb0', g);

  // lower run: from the abutment toward the painter, deck falling with the painted line
  const d1 = d0 - 85;
  const S = new THREE.Vector3(x1, 0, -d0);
  const E = new THREE.Vector3(X(VL.u1, d1), 0, -d1);
  const dir = new THREE.Vector3().subVectors(E, S);
  const L = dir.length();
  dir.divideScalar(L);
  // parameter along the run of the painter's column u
  const sOf = (u: number) => {
    const k = (2 * u - 1) * (a.pixel(1, 0.5, 1).x - a.eye.x);
    // S.x + s*dir.x = k * (-(S.z + s*dir.z))
    return (k * -S.z - S.x) / (dir.x + k * dir.z);
  };
  const depthAt = (s: number) => -(S.z + dir.z * s);
  const topAt = (u: number) => {
    const t = (u - VL.u0) / (VL.u1 - VL.u0);
    return Y(VL.top0 + (VL.top1 - VL.top0) * t, depthAt(sOf(u)));
  };
  const topLine: [number, number][] = [];
  for (let i = 0; i <= 16; i++) {
    const u = VL.u0 + ((VL.u1 - VL.u0) * i) / 16;
    topLine.push([i === 0 ? 0 : i === 16 ? L : sOf(u), topAt(u)]);
  }
  const holes = [];
  for (let i = 0; i < VL.count; i++) {
    const u = VL.first + VL.pitch * i;
    const s = sOf(u);
    const half = (sOf(u + VL.half) - sOf(u - VL.half)) / 2;
    const crown = topAt(u) - 1.25;
    holes.push({ x: s, half, spring: crown - half, foot: foot.y - 0.2 });
  }
  const low = arcade(topLine, base, holes, thick);
  const basis = new THREE.Matrix4().makeBasis(dir, new THREE.Vector3(0, 1, 0), new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)));
  basis.setPosition(S);
  low.applyMatrix4(basis);
  low.computeVertexNormals();
  paintToward(low, a.eye);
  addMesh('viaduct:low-run', low, mat, g);

  // abutment tower where the two runs meet, and the far-left end pier
  const tower = new THREE.BoxGeometry(4.2, yTop + 0.6 - base, thick + 1.6).toNonIndexed();
  tower.translate(x1 - 1.2, (yTop + 0.6 + base) / 2, -d0);
  tower.computeVertexNormals();
  paintToward(tower, a.eye);
  addMesh('viaduct:abutment', tower, mat, g);
  a.box('viaduct:end-pier', [x0 + 0.6, (yTop + base) / 2, -d0], [2.2, yTop - base, thick + 1.2], STONE, g);
  a.mark('viaduct', g, a.pixel(0.629762, 0.500743, d0 - thick / 2));
}

/** The light house in the valley: lit front, shaded side, tiled roof. */
function buildValleyHouse(a: AtelierContext): void {
  const g = a.group('valley-house');
  const G = a.fromGround(0.4405, 0.6235);
  const d = -G.z;
  const mat = paintOf(a, 'valley-house', T.VALLEY_HOUSE, d, '#e6dcc0');
  const yTop = a.pixel(0.5, 0.597, d).y;
  const FL = a.pixel(0.435, 0.6235, d);
  const FR = a.pixel(0.4455, 0.6235, d);
  const w = FR.x - FL.x;
  // shaded side wall recedes to the left: its far edge lies on the column of the measured anchor
  const far = d + w * 1.15;
  const BL = a.pixel(0.4288, 0.62, far);
  BL.y = FL.y;
  const side = new THREE.Vector3().subVectors(BL, FL);
  const BR = FR.clone().add(side);
  const yb = G.y - 0.4;
  const at = (p: THREE.Vector3, y: number) => new THREE.Vector3(p.x, y, p.z);
  const ridgeF = at(FL.clone().lerp(FR, 0.5), yTop + w * 0.28);
  const ridgeB = at(BL.clone().lerp(BR, 0.5), yTop + w * 0.28);
  const polys = [
    [at(FL, yb), at(FR, yb), at(FR, yTop), ridgeF, at(FL, yTop)], // lit front with its gable
    [at(BL, yb), at(FL, yb), at(FL, yTop), at(BL, yTop)], // shaded side
    [at(FR, yb), at(BR, yb), at(BR, yTop), at(FR, yTop)],
    [at(BR, yb), at(BL, yb), at(BL, yTop), ridgeB, at(BR, yTop)],
    [at(FL, yTop), ridgeF, ridgeB, at(BL, yTop)], // roof planes
    [ridgeF, at(FR, yTop), at(BR, yTop), ridgeB],
  ];
  addMesh('valley-house:shell', polyGeometry(polys, [true, true, false, false, true, true]), mat, g);
  a.mark('house', g, a.pixel(0.429167, 0.600297, far - 0.2));
}

/** Track, houses, tree clumps and the mountain beyond the bank. */
export function buildValley(a: AtelierContext): void {
  // winding track: pale stretch below the pine, darker continuation to the left
  const ground = T.TRACK.map(([u, v]) => a.fromGround(u, v));
  const pale = ground.slice(0, 11).map((p) => [p.x, p.z] as [number, number]);
  const west = ground.slice(10).map((p) => [p.x, p.z] as [number, number]);
  const track = a.group('track');
  a.path('track:pale', pale, 2.3, '#c9b98e');
  a.path('track:west', west, 1.6, '#6f7a62');
  for (const n of ['track:pale', 'track:west']) {
    const m = a.scene.getObjectByName(n) as THREE.Mesh | undefined;
    if (!m) continue;
    // the painted track already lies on the valley floor: the ribbon only firms it up
    (m.material as THREE.Material).opacity = n === 'track:pale' ? 0.34 : 0.22;
    track.add(m);
  }
  a.mark('track', track, a.fromGround(0.663095, 0.76523));

  buildValleyHouse(a);

  for (const b of T.VALLEY_BLOCKS) {
    let u0 = 1;
    let u1 = 0;
    let v1 = 0;
    for (const [u, v] of b.ring) {
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v1 = Math.max(v1, v);
    }
    const depth = -a.fromGround((u0 + u1) / 2, v1).z;
    const width = a.pixel(u1, v1, depth).x - a.pixel(u0, v1, depth).x;
    a.relief({ name: `valley:${b.name}`, outline: b.ring, depth, thickness: Math.max(2, width * 0.9), color: b.color, shape: 'hard', relief: 0.06, base: false });
  }

  // round clump in the mid valley, where the hanging bough seems to end
  const clumpD = -a.fromGround(0.675, 0.668).z;
  a.relief({ name: 'valley:clump', outline: T.VALLEY_CLUMP, depth: clumpD, thickness: 9, color: '#55803f', shape: 'foliage', relief: 0.3, base: false });

  // round dark tree left of the viaduct, on its trunk
  const treeD = -a.fromGround(0.42, 0.519).z - 12;
  const tree = a.relief({ name: 'valley:round-tree', outline: T.ROUND_TREE, depth: treeD, thickness: 16, color: '#2f5a3a', shape: 'foliage', relief: 0.35, base: false });
  const tp = a.pixel(0.42, 0.5, treeD + 3);
  a.limb('valley:round-tree:trunk', [tp.x, tp.y, tp.z], [tp.x, a.ground(tp.x, tp.z) - 0.5, tp.z], 0.9, 1.3, '#51483c', tree);

  // the part of the valley the left pines hide from the painter: tree clumps and a farm, so the
  // walker who steps out from behind the pines finds the plain continued
  const hidden = a.group('valley:west-plain');
  const m = new Masses();
  const R = seeded(404);
  const clumps: [number, number, number][] = [[0.06, 0.6, 8], [0.11, 0.56, 7], [0.08, 0.68, 7], [0.125, 0.655, 6], [0.05, 0.525, 6], [0.115, 0.505, 5]];
  for (const [u, v, r] of clumps) {
    const p = a.fromGround(u, v);
    m.pad(R, [p.x, p.y + r * 0.45, p.z], [r, r * 0.7, r * 0.9], new THREE.Color(R() > 0.5 ? '#3f6b3c' : '#567f42'), 0.3);
    m.pad(R, [p.x + r * 0.8, p.y + r * 0.3, p.z - r * 0.4], [r * 0.6, r * 0.45, r * 0.6], new THREE.Color('#4b7440'), 0.3);
  }
  m.flush(a, 'valley:west-plain', hidden);
  const farm = a.fromGround(0.09, 0.63);
  a.box('valley:west-farm:walls', [farm.x, farm.y + 2.2, farm.z], [8, 4.6, 5], '#cfae72', hidden);
  a.box('valley:west-farm:roof', [farm.x, farm.y + 4.8, farm.z], [8.6, 0.6, 5.6], '#b8744a', hidden);
  a.box('valley:west-farm:barn', [farm.x + 6.5, farm.y + 1.5, farm.z + 1], [5, 3.2, 4], '#c4a878', hidden);

  // Mont Sainte-Victoire
  const mountain = a.relief({ name: 'mont-sainte-victoire', outline: T.MOUNTAIN, depth: 540, thickness: 70, color: '#bdb8c6', shape: 'rounded', base: false });
  // its left flank, which the pines hide from the painter, continues as plain modelled rock
  const flank = polyGeometry(T.MOUNTAIN_FLANK.map((ring) => ring.map(([u, v]) => a.pixel(u, v, 548))));
  flank.deleteAttribute('aPaint');
  const rockMat = a.material('#a9a2b6');
  rockMat.side = THREE.DoubleSide;
  addMesh('mont-sainte-victoire:west-flank', flank, rockMat, mountain);
  a.mark('mountain', mountain, a.pixel(0.34881, 0.226597, 540));
}
