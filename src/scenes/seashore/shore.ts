import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { EDGE, SEA, pastEdge } from './plan';
import { ball, join, lump, merged, orb, rod, rough, seeded, slab, sweep, type Built, type Fill, type Studio, type UV, type V3 } from './studio';
import * as T from './traces';

const P = T.PAINT;

function insideRing(o: ReadonlyArray<Readonly<UV>>, x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [xi, yi] = o[i];
    const [xj, yj] = o[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Loose leaves standing off a traced mass, so its edge is leaves and not a smooth skin. */
function leafCards(S: Studio, name: string, mass: Built, outline: UV[], box: [number, number, number, number], count: number, size: number, fill: Fill, parent: THREE.Object3D): void {
  const rnd = seeded(name);
  const pos: number[] = [];
  const eye = S.a.eye;
  let made = 0;
  for (let i = 0; i < count * 6 && made < count; i++) {
    const u = box[0] + (box[2] - box[0]) * rnd();
    const v = box[1] + (box[3] - box[1]) * rnd();
    if (!insideRing(outline, u, v)) continue;
    const p = mass.at(u, v);
    if (p.y < 0.05) continue;
    made++;
    const out = new THREE.Vector3().subVectors(eye, p).setY(0).normalize();
    const c = p.clone().addScaledVector(out, size * (0.2 + 1.1 * rnd()));
    c.y += size * (rnd() - 0.3);
    // leaves lie roughly across the painter's line of sight, as the painter's touches do
    const nrm = new THREE.Vector3().subVectors(eye, c).normalize().add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.9)).normalize();
    const ax = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(nrm).normalize();
    const bx = new THREE.Vector3().crossVectors(nrm, ax).normalize();
    const l = size * (0.6 + 0.8 * rnd());
    const w = l * 0.42;
    const tip = c.clone().addScaledVector(ax, l);
    const tail = c.clone().addScaledVector(ax, -l * 0.6);
    const s1 = c.clone().addScaledVector(bx, w);
    const s2 = c.clone().addScaledVector(bx, -w);
    const faces = new THREE.Vector3().subVectors(s1, tail).cross(new THREE.Vector3().subVectors(tip, tail)).dot(nrm) > 0;
    for (const q of faces ? [tail, s1, tip, tail, tip, s2] : [tail, tip, s1, tail, s2, tip]) pos.push(q.x, q.y, q.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  S.mesh(name, g, fill, parent, { shade: 0.66, cast: false });
}

/** Leaves standing out all round an ellipsoid mass. */
function leavesOn(pos: number[], c: V3, r: V3, count: number, size: number, rnd: () => number): void {
  for (let i = 0; i < count; i++) {
    const ang = rnd() * Math.PI * 2;
    const el = Math.asin(rnd() * 1.6 - 0.6 > 1 ? 1 : Math.max(-0.6, rnd() * 1.6 - 0.6));
    const n = new THREE.Vector3(Math.cos(ang) * Math.cos(el), Math.sin(el), Math.sin(ang) * Math.cos(el));
    const k = 0.96 + 0.16 * rnd();
    const p = new THREE.Vector3(c[0] + n.x * r[0] * k, c[1] + n.y * r[1] * k, c[2] + n.z * r[2] * k);
    const nrm = n.clone().add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(1.1)).normalize();
    const ax = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(nrm).normalize();
    const bx = new THREE.Vector3().crossVectors(nrm, ax);
    const l = size * (0.6 + 0.8 * rnd());
    const tip = p.clone().addScaledVector(ax, l);
    const tail = p.clone().addScaledVector(ax, -l * 0.6);
    const s1 = p.clone().addScaledVector(bx, l * 0.42);
    const s2 = p.clone().addScaledVector(bx, -l * 0.42);
    for (const q of [tail, s1, tip, tail, tip, s2]) pos.push(q.x, q.y, q.z);
  }
}

/** Left bank, the red-leaved plant, the cliff and the three boats: everything on the canvas beside the sitter. */
export function buildPainted(a: AtelierContext, S: Studio): { sail: THREE.Object3D; sailAt: THREE.Vector3 } {
  const bank = a.group('left bank of shrubs');
  const near = S.piece({
    name: 'pale shrubs and grasses',
    outline: T.BANK_NEAR,
    solid: rough(join(0.3, ball([-1.95, 0.35, -7.0], [0.9, 0.75, 0.75]), ball([-2.9, 0.45, -6.8], [1.0, 0.8, 0.8]), ball([-1.5, 0.3, -6.95], [0.42, 0.5, 0.45])), 0.16, 0.35),
    z: [5.6, 8.2],
    rest: 6.9,
    fill: P.pale,
    cell: 0.011,
    round: 0.02,
    min: 0.25,
    trim: true,
    parent: bank,
    shade: 0.68,
  });
  const far = S.piece({
    name: 'tall shrubs',
    outline: T.BANK_FAR,
    solid: rough(
      join(
        0.5,
        ball([-2.7, 1.5, -9.6], [2.1, 2.1, 1.6]),
        ball([-1.75, 2.9, -9.4], [1.0, 1.7, 1.2]),
        ball([-3.6, 3.6, -9.9], [2.4, 2.2, 1.9]),
        ball([-1.8, 0.9, -9.1], [0.95, 1.15, 0.9]),
        ball([-1.5, 4.6, -9.8], [1.2, 1.25, 1.2]),
      ),
      0.38,
      0.8,
    ),
    z: [7.6, 12.6],
    rest: 9.3,
    fill: P.foliage,
    cell: 0.014,
    round: 0.03,
    min: 0.5,
    trim: true,
    parent: bank,
    shade: 0.62,
  });
  leafCards(S, 'tall shrubs: leaves', far, T.BANK_FAR, [-0.45, -0.45, 0.32, 0.43], 520, 0.16, P.foliage, bank);
  // loose clusters and little shoots along the rolling top of the shrubs, so the edge breaks up in depth
  leafCards(S, 'tall shrubs: edge shoots', far, T.BANK_FAR, [-0.1, -0.39, 0.3, -0.05], 180, 0.06, P.foliage, bank);
  leafCards(S, 'pale shrubs: leaves', near, T.BANK_NEAR, [-0.3, 0.27, 0.19, 0.46], 200, 0.09, P.pale, bank);
  a.block(-2.3, -6.9, 1.25);
  a.block(-1.45, -6.9, 0.45);
  a.block(-2.4, -9.4, 1.9);

  const plant = a.group('red-leaved plant');
  const red = S.piece({
    name: 'red leaves',
    outline: T.RED_PLANT,
    solid: rough(join(0.1, ball([-0.88, 0.19, -3.12], [0.28, 0.22, 0.24]), ball([-1.3, 0.2, -3.2], [0.34, 0.25, 0.3])), 0.07, 0.14),
    z: [2.6, 3.8],
    rest: 3.12,
    fill: P.redLeaf,
    cell: 0.008,
    round: 0.012,
    min: 0.1,
    trim: true,
    parent: plant,
    shade: 0.7,
  });
  leafCards(S, 'red leaves: loose', red, T.RED_PLANT, [-0.25, 0.56, 0.13, 0.71], 150, 0.05, P.redLeaf, plant);
  a.block(-1.05, -3.15, 0.38);

  const cliff = a.group('blue cliff');
  S.piece({
    name: 'cliff buttress',
    outline: T.CLIFF,
    solid: rough(join(1.5, rod([-4.6, -3, -61], [-4.6, 17, -61.5], 5.2, 3.4), rod([-0.2, -3.5, -59.5], [-2.9, 12.5, -60.5], 2.7, 1.3), ball([-6.5, 3, -61], [5, 9, 5])), 0.9, 2.6),
    z: [50, 72],
    rest: 60,
    fill: P.rock,
    cell: 0.012,
    round: 0.012,
    min: 2,
    trim: true,
    parent: cliff,
    shade: 0.66,
  });

  // three boats on the water: hull, mast, mainsail and jib each
  let sail: THREE.Object3D = a.scene;
  let sailAt = new THREE.Vector3();
  T.SAILS.forEach(([u, vTop, vBase, hw], i) => {
    const boat = a.group(`sailing boat ${i + 1}`);
    const d = a.pixel(u, vBase, 1).sub(a.eye);
    const depth = (SEA - a.eye.y) / d.y;
    const at = (du: number, v: number, dd = 0) => a.pixel(u + du, v, depth + dd);
    const top = at(0, vTop);
    const base = at(0, vBase);
    const span = at(hw, vBase).x - at(-hw, vBase).x;
    const tri = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3): number[] => [p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z];
    const lift = (vBase - vTop) * 0.12;
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [...tri(at(0.0006, vTop), at(0.0006, vBase - lift), at(hw, vBase - lift)), ...tri(at(-0.0004, vTop + lift), at(-hw, vBase - lift), at(-0.0004, vBase - lift))],
        3,
      ),
    );
    g.computeVertexNormals();
    const canvas = S.mesh(`boat ${i + 1}: sails`, g, P.sail, boat, { cast: false, shade: 0.8 });
    S.mesh(
      `boat ${i + 1}: hull and mast`,
      merged([
        orb([base.x, base.y + span * 0.06, base.z], [span * 0.62, span * 0.1, span * 0.2], 0, 10),
        sweep([new THREE.Vector3(base.x, base.y, base.z), new THREE.Vector3(top.x, top.y + span * 0.05, top.z)], span * 0.012, { radial: 5, step: 2 }),
      ]),
      P.hull,
      boat,
      { cast: false },
    );
    a.erase([[u - hw - 0.003, vTop - 0.004], [u + hw + 0.003, vTop - 0.004], [u + hw + 0.003, vBase + 0.005], [u - hw - 0.003, vBase + 0.005]], 2);
    if (i === 2) {
      sail = canvas;
      sailAt = a.pixel(0.840613, 0.208485, depth);
    }
  });
  return { sail, sailAt };
}

/** Coursed stone wall from a to b: individual stones in three tones, coping on top. */
function stoneWall(S: Studio, name: string, a0: [number, number], b0: [number, number], h: number, thick: number, y0: (x: number, z: number) => number, parent: THREE.Object3D, gaps: Array<[number, number]> = []): void {
  const rnd = seeded(name);
  const dx = b0[0] - a0[0];
  const dz = b0[1] - a0[1];
  const len = Math.hypot(dx, dz);
  const ux = dx / len;
  const uz = dz / len;
  const yaw = Math.atan2(uz, ux);
  const tones: THREE.BufferGeometry[][] = [[], [], []];
  const open = (s: number) => gaps.some(([g0, g1]) => s > g0 && s < g1);
  const courses = Math.max(2, Math.round(h / 0.23));
  const ch = h / courses;
  for (let c = 0; c < courses; c++) {
    let s = c % 2 ? -0.2 : 0;
    while (s < len) {
      const l = 0.3 + 0.42 * rnd();
      const s1 = Math.min(len, s + l);
      const mid = (Math.max(0, s) + s1) / 2;
      if (s1 - Math.max(0, s) > 0.08 && !open(mid)) {
        const x = a0[0] + ux * mid;
        const z = a0[1] + uz * mid;
        // dressed blocks with a little wander in face and bed, mortar joints left open between them
        const g = slab([x, y0(x, z) + (c + 0.5) * ch, z], [s1 - Math.max(0, s) - 0.018, ch - 0.016, thick + 0.05 * (rnd() - 0.5)], yaw + 0.03 * (rnd() - 0.5));
        tones[Math.floor(rnd() * 3)].push(g);
      }
      s = s1;
    }
  }
  const tints: V3[] = [[1.05, 1.0, 0.95], [0.9, 0.88, 0.92], [0.98, 0.9, 0.85]];
  tones.forEach((parts, i) => {
    if (parts.length) S.mesh(`${name}: stones ${i + 1}`, merged(parts), { ...P.stone, tint: tints[i] }, parent, { project: false, shade: 0.58 });
  });
  const coping: THREE.BufferGeometry[] = [];
  for (let s = 0; s < len; s += 0.62) {
    const s1 = Math.min(len, s + 0.6);
    const mid = (s + s1) / 2;
    if (open(mid) || s1 - s < 0.15) continue;
    const x = a0[0] + ux * mid;
    const z = a0[1] + uz * mid;
    coping.push(slab([x, y0(x, z) + h + 0.035 + 0.008 * rnd(), z], [s1 - s, 0.07, thick + 0.1], yaw));
  }
  S.mesh(`${name}: coping`, merged(coping), { ...P.stone, tint: [1.1, 1.05, 1.0] }, parent, { project: false, shade: 0.62 });
}

/** Grass blades with flower heads; `heads` 0 leaves plain grass. */
function tufts(S: Studio, name: string, spots: Array<[number, number, number]>, heads: number, parent: THREE.Object3D, project: boolean): void {
  const rnd = seeded(name);
  const blades: number[] = [];
  const pink: THREE.BufferGeometry[] = [];
  const white: THREE.BufferGeometry[] = [];
  const inFrame = (q: { u: number; v: number } | null) => !!q && q.u > -0.03 && q.u < 1.03 && q.v > -0.03 && q.v < 1.03;
  for (const [x, z, h] of spots) {
    const y = S.a.ground(x, z);
    // growth the painter did not paint stays out of the painter's view
    if (!project && (inFrame(S.a.project(new THREE.Vector3(x, y, z))) || inFrame(S.a.project(new THREE.Vector3(x, y + h + 0.1, z))))) continue;
    for (let i = 0; i < 16; i++) {
      const ang = rnd() * Math.PI * 2;
      const lean = 0.15 + 0.5 * rnd();
      const bh = h * (0.55 + 0.6 * rnd());
      const bx = x + 0.09 * (rnd() - 0.5);
      const bz = z + 0.09 * (rnd() - 0.5);
      const wd = 0.012 + 0.012 * rnd();
      const px = Math.cos(ang + 1.57) * wd;
      const pz = Math.sin(ang + 1.57) * wd;
      const mx = bx + Math.cos(ang) * bh * lean * 0.45;
      const mz = bz + Math.sin(ang) * bh * lean * 0.45;
      const tx = bx + Math.cos(ang) * bh * lean;
      const tz = bz + Math.sin(ang) * bh * lean;
      blades.push(bx - px, y, bz - pz, bx + px, y, bz + pz, mx + px * 0.7, y + bh * 0.6, mz + pz * 0.7);
      blades.push(bx - px, y, bz - pz, mx + px * 0.7, y + bh * 0.6, mz + pz * 0.7, mx - px * 0.7, y + bh * 0.6, mz - pz * 0.7);
      blades.push(mx - px * 0.7, y + bh * 0.6, mz - pz * 0.7, mx + px * 0.7, y + bh * 0.6, mz + pz * 0.7, tx, y + bh, tz);
      if (i < heads) {
        const head = lump([tx, y + bh + 0.02, tz], [0.035 + 0.02 * rnd(), 0.028, 0.035 + 0.02 * rnd()], { detail: 1, amp: 0.3, scale: 0.5, seed: i + x });
        (rnd() < 0.55 ? pink : white).push(head);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3));
  g.computeVertexNormals();
  S.mesh(`${name}: blades`, g, P.grass, parent, { project, shade: 0.7, cast: false });
  if (pink.length) S.mesh(`${name}: pink heads`, merged(pink), P.pink, parent, { project: false, shade: 0.78, cast: false });
  if (white.length) S.mesh(`${name}: white heads`, merged(white), P.white, parent, { project: false, shade: 0.8, cast: false });
}

/** What the canvas does not show: the landward wall, shade trees, parapet, flower bank and the way back. */
export function buildAround(a: AtelierContext, S: Studio): void {
  const flat = () => 0;

  // landward bank: the painted shrubs carried on, rising inland in loose masses of leaf and flower, no masonry
  const wall = a.group('landward bank of shrubs');
  const rnd = seeded('wall flowers');
  const masses: THREE.BufferGeometry[][] = [[], [], []];
  const bloom: THREE.BufferGeometry[] = [];
  const leaves: number[][] = [[], [], []];
  const fills: Fill[] = [{ ...P.foliage, tint: [0.92, 0.95, 0.88] }, { ...P.foliage, tint: [0.8, 0.98, 0.8] }, { ...P.leaf, tint: [1.0, 0.92, 0.85] }];
  for (let z = -7.3; z < 12.4; z += 0.7 + 0.45 * rnd()) {
    for (const row of [0, 1, 2]) {
      const r = (0.5 + 0.35 * rnd()) * (1 + 0.25 * row);
      const x = -3.0 - 0.55 * row + 0.25 * (rnd() - 0.5);
      const c: V3 = [x, r * 0.7 + 0.5 * row + 0.15 * rnd(), z + 0.3 * (rnd() - 0.5)];
      const kind = row === 0 && rnd() < 0.2 ? 2 : rnd() < 0.78 ? 0 : 1;
      const rad: V3 = [r * 0.9, r * (0.85 + 0.3 * rnd()), r * 1.1];
      masses[kind].push(lump(c, rad, { detail: 3, amp: 0.24, scale: 0.4, seed: z * 3 + row }));
      leavesOn(leaves[kind], c, rad, 150 + row * 40, 0.09 + 0.03 * row, rnd);
      for (let k = 0; k < 5; k++) {
        if (rnd() < 0.45) continue;
        const ang = rnd() * Math.PI * 2;
        const el = 0.1 + rnd() * 1.1;
        bloom.push(lump([c[0] + Math.cos(ang) * Math.cos(el) * rad[0], c[1] + Math.sin(el) * rad[1], c[2] + Math.sin(ang) * Math.cos(el) * rad[2]], [0.06 + 0.04 * rnd(), 0.05, 0.06 + 0.04 * rnd()], { detail: 1, amp: 0.3, scale: 0.5, seed: k + z }));
      }
    }
  }
  masses.forEach((m, i) => {
    if (m.length) S.mesh(`bank shrubs ${i + 1}`, merged(m), fills[i], wall, { project: false, shade: 0.56 });
  });
  leaves.forEach((l, i) => {
    if (!l.length) return;
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(l, 3));
    lg.computeVertexNormals();
    S.mesh(`bank shrub leaves ${i + 1}`, lg, { ...fills[i], w: fills[i].w * 0.35, h: fills[i].h * 0.35 }, wall, { project: false, shade: 0.68, cast: false });
  });
  S.mesh('bank blossom', merged(bloom), P.pink, wall, { project: false, shade: 0.8, cast: false });
  a.rectBlock(-3.6, -7.6, -2.78, 12.6);

  // shade trees of different heights; their crowns meet over the promenade
  a.tree('shade tree by the bank', -2.25, -4.3, 7.4, '#6d8a3c', 'broadleaf');
  a.tree('shade tree over the painter', -2.2, 1.3, 8.2, '#5f8038', 'broadleaf');
  a.tree('shade tree at the terrace edge', 2.75, -2.7, 5.8, '#7a9442', 'broadleaf');
  a.tree('avenue tree, landward', -2.05, 6.4, 7.6, '#688a3a', 'broadleaf');
  a.tree('avenue tree, seaward', 2.3, 4.2, 6.6, '#73903f', 'broadleaf');
  a.tree('avenue tree, far', 2.2, 9.6, 7.2, '#62843a', 'broadleaf');

  // low parapet on the seaward side behind the painter, with an opening to the beach steps
  const parapet = a.group('seaward parapet');
  const pz0 = 1.4;
  const pz1 = 12.2;
  stoneWall(S, 'parapet', [2.98, pz0], [2.98, pz1], 0.68, 0.36, flat, parapet, [[4.3, 5.6]]);
  const piers: THREE.BufferGeometry[] = [];
  const caps: THREE.BufferGeometry[] = [];
  for (const z of [pz0, pz0 + 2.1, pz0 + 4.3, pz0 + 5.6, pz0 + 8.2, pz1]) {
    piers.push(slab([2.98, 0.46, z], [0.46, 0.92, 0.46]));
    caps.push(slab([2.98, 0.96, z], [0.56, 0.08, 0.56]), lump([2.98, 1.06, z], [0.13, 0.1, 0.13], { detail: 1, amp: 0.08, scale: 1 }));
  }
  S.mesh('parapet piers', merged(piers), { ...P.stone, tint: [0.95, 0.92, 0.92] }, parapet, { project: false, shade: 0.58 });
  S.mesh('parapet pier caps', merged(caps), { ...P.stone, tint: [1.1, 1.05, 1.0] }, parapet, { project: false, shade: 0.62 });
  a.rectBlock(2.72, pz0 - 0.25, 3.3, pz0 + 4.3);
  a.rectBlock(2.72, pz0 + 5.6, 3.3, pz1 + 0.25);
  // steps going down through the opening toward the beach
  const steps: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) steps.push(slab([3.25 + 0.34 * i, a.ground(3.25 + 0.34 * i, pz0 + 4.95) - 0.02, pz0 + 4.95], [0.36, 0.14, 1.15]));
  S.mesh('beach steps', merged(steps), { ...P.stone, tint: [1.0, 0.96, 0.93] }, parapet, { project: false, shade: 0.6 });

  // flowers and grasses along the terrace edge, where the canvas does not look
  const edge: Array<[number, number, number]> = [];
  const er = seeded('edge');
  for (let i = 0; i + 1 < EDGE.length; i++) {
    const [ax, az] = EDGE[i];
    const [bx, bz] = EDGE[i + 1];
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.32);
    for (let k = 0; k < n; k++) {
      const x = ax + ((bx - ax) * k) / n + 0.3 * (er() - 0.5);
      const z = az + ((bz - az) * k) / n + 0.3 * (er() - 0.5);
      if (z > pz0 - 0.4 || z < -8.5 || x < -1.2) continue;
      const d = pastEdge(x, z);
      if (d < -0.3 || d > 0.5) continue;
      edge.push([x, z, 0.3 + 0.25 * er()]);
    }
  }
  const flowers = a.group('seaward flower bank');
  tufts(S, 'flower bank', edge, 5, flowers, false);

  // grass at the foot of the red-leaved plant (on the canvas: it carries the painted grass)
  const gr = seeded('grass');
  const spots: Array<[number, number, number]> = [];
  for (let i = 0; i < 16; i++) spots.push([-0.62 - 0.5 * gr(), -2.95 - 0.5 * gr(), 0.12 + 0.12 * gr()]);
  tufts(S, 'grass by the plant', spots, 0, a.group('grass tufts'), true);
  // and more of it off the canvas, along the foot of the bank and the wall
  const off: Array<[number, number, number]> = [];
  for (let i = 0; i < 70; i++) {
    const z = -6 + 17 * gr();
    off.push([-2.62 + 0.5 * gr() * gr(), z, 0.18 + 0.2 * gr()]);
  }
  for (let i = 0; i < 26; i++) off.push([-1.2 - 1.1 * gr(), -1.6 - 3.6 * gr(), 0.14 + 0.16 * gr()]);
  tufts(S, 'grass along the wall', off, 2, a.group('wall-foot grass'), false);

  // the promenade back from the painter's place
  a.path('promenade', [[0.45, 12.4], [0.3, 8], [0.1, 4.5], [0, 2.2]], 1.7, '#a59c86');
  a.path('way to the beach steps', [[0.6, 6.1], [1.8, 6.3], [2.9, 6.35]], 0.9, '#a59c86');
}
