import * as THREE from 'three';
import { makeAtelier, type AtelierContext } from '../../atelier';
import { bounded, height, LOOKOUT, SHORE_X, WATER } from './ground';
import { blob, centroid, edgeDistance, flagToward, insideRing, join, leafSprays, lodgeCover, noise3, panel, rock, sequence, tube, type BlobPaint } from './parts';
import * as T from './traces';

/**
 * Albert Bierstadt, The Rocky Mountains, Lander's Peak (1863).
 *
 * The painter stands on a rocky knoll 3.6 m above a lakeside meadow and looks
 * 11.8° upward at the snow peak. The camp lies 25 to 45 m ahead on the right,
 * a herd crosses the middle of the meadow, a cottonwood grove with three more
 * lodges stands 50 to 70 m ahead on the left, the lake begins 90 m out and the
 * falls drop into it half a kilometre away.
 *
 * Everything painted as a separate object is traced on the museum image
 * (traces.ts) and stands at the distance where its foot meets the ground.
 * Lodges, limbs, crown masses, mounds and stones are modelled solids whose
 * faces toward the painter carry the canvas, so the opening is the painting;
 * their other sides, and everything outside the canvas (the knoll and its
 * crag, the cooking ground, the shore cottonwoods, the grazing horses, the
 * further lodge), are modelled and lit.
 */

type P3 = [number, number, number];
type Ring = T.Ring;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const C = (hex: string) => new THREE.Color(hex);

const EYE = 1.6;
const FOV = 52;
const PITCH = 11.8;
const HORIZON = 0.722;
const FAR = 560;
const RANGE = 58;

// palette taken from the canvas
const BARK = C('#2e241a');
const BARK_LIT = C('#6d5a3c');
const LEAF_DARK = C('#283619');
const LEAF_MID = C('#55682a');
const LEAF_LIT = C('#a3a644');
const HIDE = C('#9a7a48');
const HIDE_DARK = C('#3a2e20');
const SMOKE = C('#1d1712');
const GRANITE = C('#6f6252');
const GRANITE_LIT = C('#c9b594');
const LICHEN = C('#8a8a3e');
const TURF = C('#55632a');
const POLE = '#2b2219';

function build(a: AtelierContext): void {
  const vc = a.material('#ffffff');
  vc.vertexColors = true;
  vc.roughness = 1;
  const vc2 = a.material('#ffffff');
  vc2.vertexColors = true;
  vc2.roughness = 1;
  vc2.side = THREE.DoubleSide;

  const aspect = a.size.aspect;
  const depthAt = (u: number, v: number): number => -a.fromGround(u, v).z;
  const onGround = (x: number, z: number, lift = 0) => V(x, a.ground(x, z) + lift, z);
  const at = (u: number, v: number, depth: number): P3 => {
    const p = a.pixel(u, v, depth);
    return [p.x, p.y, p.z];
  };
  /** metres per unit of u at forward distance d */
  const span = (d: number) => a.pixel(1, 0.5, d).x - a.pixel(0, 0.5, d).x;
  const inFrame = (p: THREE.Vector3, pad = 0): boolean => {
    const q = a.project(p);
    return !!q && q.u > -pad && q.u < 1 + pad && q.v > -pad && q.v < 1 + pad;
  };
  const seen = (p: THREE.Vector3) => inFrame(p, -0.001);
  const lowest = (ring: Ring): [number, number] => ring.reduce((b, p) => (p[1] > b[1] ? p : b), ring[0]);

  const mesh = (name: string, geo: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D): THREE.Mesh => {
    const m = new THREE.Mesh(geo, material);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  /** modelled, lit parts joined into one mesh */
  const add = (name: string, parts: THREE.BufferGeometry[], parent: THREE.Object3D, material: THREE.Material = vc): THREE.Mesh =>
    mesh(name, join(parts), material, parent);
  const matOf = (g: THREE.Object3D): THREE.MeshStandardMaterial => {
    let found: THREE.MeshStandardMaterial | null = null;
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!found && m.isMesh) found = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
    });
    return found ?? vc;
  };
  /** the kit's painter-projecting material of a relief, taking the lit colour of modelled sides from vertex colours */
  const coloured = (m: THREE.MeshStandardMaterial, twoSided = false): THREE.MeshStandardMaterial => {
    const c = m.clone();
    c.onBeforeCompile = m.onBeforeCompile;
    c.customProgramCacheKey = m.customProgramCacheKey;
    c.color.set('#ffffff');
    c.vertexColors = true;
    if (twoSided) c.side = THREE.DoubleSide;
    return c;
  };
  /**
   * Registers a traced outline with the kit (cleaned out of the far paint,
   * ranked for occlusion) and returns its painter-projecting material for
   * modelled geometry. The kit's own thin slab stays hidden.
   */
  const paintOf = (name: string, outline: Ring, depth: number, color: string): THREE.MeshStandardMaterial => {
    const g = a.relief({ name: `${name}:trace`, outline, depth, thickness: 0.02, color, shape: 'hard', base: false });
    const m = matOf(g);
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.visible = false;
    });
    return coloured(m);
  };
  /** modelled parts whose faces toward the painter carry the canvas */
  const painted = (name: string, parts: THREE.BufferGeometry[], parent: THREE.Object3D, material: THREE.Material, all = false): THREE.Mesh => {
    const g = join(parts);
    flagToward(g, a.eye, seen, all);
    return mesh(name, g, material, parent);
  };
  /** the visible point of a built volume on the painter's ray through (u, v) */
  const hit = (g: THREE.Object3D, u: number, v: number, fallbackDepth: number): THREE.Vector3 => {
    g.updateWorldMatrix(true, true);
    const far = a.pixel(u, v, 100);
    const ray = new THREE.Raycaster(a.eye.clone(), far.sub(a.eye).normalize());
    const hits = ray.intersectObject(g, true);
    return hits.length ? hits[0].point.clone() : a.pixel(u, v, fallbackDepth);
  };

  /* ------------------------------------------------------------------ the far field */

  const peak = a.relief({ name: 'peak', outline: T.PEAK, depth: 500, thickness: 9, color: '#c9cfda', shape: 'rounded', base: false });
  // snow and lit rock half a kilometre off keep their painted brightness whatever the key light does
  matOf(peak).emissive.set('#8e9299');
  a.mark('peak', peak, hit(peak, T.ANCHOR.peak[0], T.ANCHOR.peak[1], 500));
  const falls = a.relief({ name: 'falls', outline: T.FALLS, depth: 470, thickness: 8, color: '#b89a62', shape: 'rounded', base: false });
  matOf(falls).emissive.set('#6c5c3c');
  a.mark('falls', falls, hit(falls, T.ANCHOR.falls[0], T.ANCHOR.falls[1], 469));

  /* ------------------------------------------------------------------ the cottonwood grove */

  const grove = a.group('grove');
  const leafPaint: BlobPaint = { dark: LEAF_DARK, light: LEAF_MID, lump: 0.34, freq: 2.1 };
  const litPaint: BlobPaint = { dark: LEAF_MID, light: LEAF_LIT, lump: 0.34, freq: 2.1 };

  interface Mass {
    outline: Ring;
    /** metres behind (+) or in front (-) of the trunk */
    dz: number;
    thickness: number;
  }
  /**
   * One painted tree. Trunks are traced volumes; each mass of the crown is a
   * traced leaf volume at its own distance; behind them stand modelled leaf
   * masses and the limbs that carry them, which the painter cannot see.
   */
  const groveTree = (
    name: string,
    trunks: Ring[],
    masses: Mass[],
    base: [number, number],
    fork: [number, number],
    sideColor: string,
    paint: BlobPaint,
    seed: number,
  ): { depth: number; crowns: THREE.Group[] } => {
    const depth = depthAt(base[0], base[1]);
    const rand = sequence(seed);
    const girth = 0.75 + 0.012 * depth;
    trunks.forEach((outline, i) => {
      grove.add(a.relief({ name: `${name}:trunk-${i + 1}`, outline, depth: depth + i * 0.4, thickness: girth, color: '#1c1610', shape: 'rounded', relief: 0.5 }));
    });
    const crowns: THREE.Group[] = [];
    const wood: THREE.BufferGeometry[] = [];
    const forkAt = a.pixel(fork[0], fork[1], depth + 0.2);
    masses.forEach((m, i) => {
      const d = depth + m.dz;
      const crown = a.relief({ name: `${name}:crown-${i + 1}`, outline: m.outline, depth: d, thickness: m.thickness, color: sideColor, shape: 'foliage', relief: 0.12, base: false });
      grove.add(crown);
      crowns.push(crown);
      const leafMat = coloured(matOf(crown));
      // modelled leaf masses behind the painted one, kept inside its contour
      const back: THREE.BufferGeometry[] = [];
      const us = m.outline.map((p) => p[0]);
      const vs = m.outline.map((p) => p[1]);
      const u0 = Math.min(...us);
      const u1 = Math.max(...us);
      const v0 = Math.min(...vs);
      const v1 = Math.max(...vs);
      const ends: THREE.Vector3[] = [];
      const radii: number[] = [];
      for (let k = 0, tries = 0; k < 9 && tries < 400; tries++) {
        const u = u0 + rand() * (u1 - u0);
        const v = v0 + rand() * (v1 - v0);
        if (!insideRing(m.outline, u, v)) continue;
        const e = edgeDistance(m.outline, u, v, aspect);
        if (e < 0.012) continue;
        const dd = d + m.thickness * (0.3 + 0.75 * rand());
        const r = Math.min(3.4, e * span(dd) * 0.95);
        const c = a.pixel(u, v, dd);
        back.push(blob(c, V(r, r * 0.78, r), seed * 17 + i * 31 + k, paint));
        ends.push(c);
        radii.push(r);
        k++;
      }
      if (back.length) {
        painted(`${name}:leaf-masses-${i + 1}`, back, crown, leafMat);
        const sprays = leafSprays(ends.map((c, k) => ({ c, r: radii[k] })), 46, seed * 3 + i, paint, 0.5);
        flagToward(sprays, a.eye, seen, true);
        mesh(`${name}:leaf-sprays-${i + 1}`, sprays, coloured(matOf(crown), true), crown);
      }
      // limbs from the fork into this mass
      const [cu, cv] = centroid(m.outline);
      const heart = a.pixel(cu, cv, d + m.thickness * 0.45);
      const elbow = forkAt.clone().lerp(heart, 0.5).add(V((rand() - 0.5) * 1.6, 0.9, (rand() - 0.5) * 1.2));
      wood.push(tube([forkAt.clone(), elbow, heart], 0.3, 0.1, { bark: BARK, light: BARK_LIT, gnarl: 0.2, seed: seed + i }));
      ends.slice(0, 4).forEach((e, k) => {
        const mid = heart.clone().lerp(e, 0.55).add(V(0, -0.5, 0));
        wood.push(tube([heart.clone(), mid, e.clone()], 0.11, 0.03, { bark: BARK, light: BARK_LIT, gnarl: 0.2, radial: 6, seed: seed + i * 7 + k }));
      });
    });
    // the limbs take the first crown's paint, so they vanish into the canvas from the painter's eye
    painted(`${name}:limbs`, wood, grove, coloured(matOf(crowns[0])));
    return { depth, crowns };
  };

  groveTree('grove:edge-tree', [T.T1_TRUNK], [{ outline: T.T1_CROWN, dz: 1.7, thickness: 6 }], [0.036, 0.806], [0.02, 0.65], '#5d6b2a', litPaint, 11);
  groveTree(
    'grove:great-tree',
    [T.T2_TRUNK],
    [
      { outline: T.T2_LEFT, dz: -2.4, thickness: 5 },
      { outline: T.T2_TOP, dz: 1.7, thickness: 6 },
      { outline: T.T2_RIGHT, dz: 4.2, thickness: 5 },
    ],
    [0.15, 0.839],
    [0.145, 0.6],
    '#233018',
    leafPaint,
    23,
  );
  const twin = groveTree(
    'grove:twin-tree',
    [T.T3_TRUNK_A, T.T3_TRUNK_B],
    [
      { outline: T.T3_LEFT, dz: 2.6, thickness: 5 },
      { outline: T.T3_RIGHT, dz: -2.4, thickness: 6 },
    ],
    [0.246, 0.819],
    [0.262, 0.7],
    '#223019',
    leafPaint,
    37,
  );
  a.mark('left-pine', twin.crowns[1], hit(twin.crowns[1], T.ANCHOR.leftPine[0], T.ANCHOR.leftPine[1], twin.depth - 2));
  {
    const d = depthAt(0.08, 0.822) + 3;
    const low = a.relief({ name: 'grove:low-tree', outline: T.T4_MASS, depth: d, thickness: 4, color: '#1d2816', shape: 'foliage', relief: 0.15 });
    grove.add(low);
    // its far half
    const p = a.pixel(0.085, 0.75, d + 3);
    painted('grove:low-tree-back', [blob(p, V(3.2, 2.6, 3), 71, leafPaint), blob(p.clone().add(V(-2.5, -0.6, 1.5)), V(2.4, 2, 2.4), 72, leafPaint)], low, coloured(matOf(low)));
  }
  {
    // the edge tree goes on beyond the canvas: the left half of its crown, on its own bough
    const d = depthAt(0.036, 0.806);
    const parts: THREE.BufferGeometry[] = [];
    const masses: Array<{ c: THREE.Vector3; r: number }> = [];
    const side: BlobPaint = { ...litPaint, dark: LEAF_DARK, light: LEAF_MID };
    [[-0.035, 0.56, 3.4], [-0.075, 0.62, 3.0], [-0.05, 0.5, 2.8], [-0.1, 0.55, 2.8], [-0.03, 0.66, 2.6]].forEach(([u, v, r], i) => {
      const c = a.pixel(u, v, d + 2 + i * 0.8);
      parts.push(blob(c, V(r, r * 0.8, r), 80 + i, side));
      masses.push({ c, r });
    });
    const fork = a.pixel(0.018, 0.66, d + 1.2);
    parts.push(tube([fork, a.pixel(-0.02, 0.63, d + 2.2), masses[1].c.clone()], 0.3, 0.08, { bark: BARK, light: BARK_LIT, gnarl: 0.2, seed: 88 }));
    add('grove:edge-tree-beyond', parts, grove);
    mesh('grove:edge-tree-beyond-sprays', leafSprays(masses, 80, 89, { dark: LEAF_MID, light: LEAF_LIT }, 0.4), vc2, grove);
  }
  const brushDepth = depthAt(0.045, 0.856);
  const brush = a.relief({ name: 'knoll:brush', outline: T.KNOLL_BRUSH, depth: brushDepth, thickness: 1.6, color: '#3c4a26', shape: 'foliage' });

  /* ------------------------------------------------------------------ lodges */

  interface Lodge {
    group: THREE.Group;
    apex: THREE.Vector3;
    centre: THREE.Vector3;
    radius: number;
    depth: number;
  }
  /** poles above the crossing, smoke flaps with their outer poles, lacing pins, pegs */
  const lodgeFittings = (
    name: string,
    g: THREE.Group,
    centre: THREE.Vector3,
    radius: number,
    apex: THREE.Vector3,
    poles: number,
    door: number,
    seed: number,
    flapMat: THREE.Material,
    hide: THREE.Color,
    paintedFlaps: boolean,
  ): void => {
    const rand = sequence(seed * 97 + 5);
    for (let i = 0; i < poles; i++) {
      const ang = (i / poles) * Math.PI * 2 + 0.2;
      const foot = V(centre.x + Math.cos(ang) * radius * 0.96, 0, centre.z - Math.sin(ang) * radius * 0.96);
      foot.y = a.ground(foot.x, foot.z);
      const dir = apex.clone().sub(foot).normalize();
      const from = apex.clone().addScaledVector(dir, -0.45);
      const tip = apex.clone().addScaledVector(dir, 0.75 + rand() * 0.95);
      a.limb(`${name}:pole-${i + 1}`, [from.x, from.y, from.z], [tip.x, tip.y, tip.z], 0.034, 0.016, POLE, g);
    }
    // smoke flaps either side of the door seam, each held out by a pole standing behind the lodge
    const up = apex.clone().sub(centre);
    const flaps: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const a0 = door + side * 0.08;
      const a1 = door + side * 0.5;
      const on = (ang: number, t: number, out: number) =>
        V(centre.x + up.x * t + Math.cos(ang) * (radius * (1 - t) + out), centre.y + up.y * t - 0.25 * t, centre.z + up.z * t - Math.sin(ang) * (radius * (1 - t) + out));
      const tipPoint = on(a1 + side * 0.25, 0.97, 0.55);
      flaps.push(panel([on(a0, 0.7, 0.03), on(a1, 0.74, 0.12), tipPoint, on(a0, 0.95, 0.05)], hide.clone().multiplyScalar(0.8)));
      const back = door + Math.PI - side * 0.45;
      const footBack = V(centre.x + Math.cos(back) * radius * 1.25, 0, centre.z - Math.sin(back) * radius * 1.25);
      footBack.y = a.ground(footBack.x, footBack.z);
      if (paintedFlaps) flaps.push(tube([footBack, footBack.clone().lerp(tipPoint, 0.5), tipPoint], 0.03, 0.016, { bark: C(POLE), radial: 5, gnarl: 0.05, seed: seed + side }));
      else a.limb(`${name}:flap-pole`, [footBack.x, footBack.y, footBack.z], [tipPoint.x, tipPoint.y, tipPoint.z], 0.03, 0.014, POLE, g);
    }
    if (paintedFlaps) {
      const fg = join(flaps);
      flagToward(fg, a.eye, seen, true);
      mesh(`${name}:smoke-flaps`, fg, flapMat, g);
    } else add(`${name}:smoke-flaps`, flaps, g, vc2);
    // lacing pins down the seam above the door
    for (let k = 0; k < 6; k++) {
      const t = 0.34 + k * 0.055;
      const r = radius * (1 - t) + 0.16 * t;
      const p = V(centre.x + up.x * t + Math.cos(door) * r, centre.y + up.y * t - 0.25 * t, centre.z + up.z * t - Math.sin(door) * r);
      const tx = -Math.sin(door) * 0.16;
      const tz = -Math.cos(door) * 0.16;
      if (!paintedFlaps || !inFrame(p)) a.limb(`${name}:pin`, [p.x - tx, p.y, p.z - tz], [p.x + tx, p.y, p.z + tz], 0.012, 0.012, '#c9b78a', g);
    }
    a.block(centre.x, centre.z, radius * 0.92);
  };

  /** A painted lodge: the cover is a real cone standing where its hem meets the ground; the painter's side carries the canvas. */
  const lodge = (name: string, t: T.LodgeTrace, o: { hide: THREE.Color; side: string; poles: number; seed: number; door?: number }): Lodge => {
    const uc = (t.left[0] + t.right[0]) / 2;
    const vb = (t.left[1] + t.right[1]) / 2;
    const front = depthAt(uc, vb);
    let radius = ((t.right[0] - t.left[0]) * span(front)) / 2;
    const depth = front + radius * 0.9;
    radius = ((t.right[0] - t.left[0]) * span(depth)) / 2;
    const c = a.pixel(uc, vb, depth);
    const centre = onGround(c.x, -depth);
    const apex = a.pixel(t.apex[0], t.apex[1], depth);
    const g = a.group(name);
    const door = o.door ?? 0;
    const mat = paintOf(name, t.outline, depth, o.side);
    const cover = lodgeCover({ centre, radius, apex, ground: a.ground, hide: o.hide, smoke: SMOKE, seed: o.seed, door }, o.poles);
    painted(`${name}:cover`, [cover], g, mat);
    lodgeFittings(name, g, centre, radius, apex, o.poles, door, o.seed, coloured(mat, true), o.hide, true);
    return { group: g, apex, centre, radius, depth };
  };

  const camp = {
    anchor: lodge('lodge:anchor', T.LODGE_ANCHOR, { hide: C('#5a4630'), side: '#4a3a28', poles: 11, seed: 1 }),
    tall: lodge('lodge:tall-dark', T.LODGE_TALL, { hide: HIDE_DARK, side: '#2a2118', poles: 13, seed: 2 }),
    awningLodge: lodge('lodge:behind-awning', T.LODGE_BEHIND_AWNING, { hide: C('#4a3b28'), side: '#3a2e20', poles: 11, seed: 3 }),
    edge: lodge('lodge:great-hide', T.LODGE_EDGE, { hide: HIDE, side: '#8a6c40', poles: 13, seed: 4 }),
    small: lodge('lodge:small-far', T.LODGE_SMALL, { hide: C('#4b3d2a'), side: '#3f3323', poles: 9, seed: 5 }),
  };
  // the measured point is the crossing of the anchor lodge's poles
  a.mark('tall-tipi', camp.anchor.group, a.pixel(T.ANCHOR.tallTipi[0], T.ANCHOR.tallTipi[1], camp.anchor.depth));
  lodge('lodge:grove-a', T.LODGE_FAR_A, { hide: C('#5b4a30'), side: '#4a3d28', poles: 11, seed: 6 });
  lodge('lodge:grove-b', T.LODGE_FAR_B, { hide: HIDE, side: '#86683c', poles: 11, seed: 7 });
  lodge('lodge:grove-c', T.LODGE_FAR_C, { hide: HIDE, side: '#86683c', poles: 11, seed: 8 });

  {
    // low hide shelter in front of the anchor lodge
    const d = depthAt(0.728, 0.822) + 1.2;
    a.relief({ name: 'camp:shelter', outline: T.SHELTER, depth: d, thickness: 2.6, color: '#1e1812', shape: 'rounded' });
    const p = a.pixel(0.712, 0.768, d - 0.4);
    const q = a.pixel(0.716, 0.8, d - 0.4);
    a.limb('camp:shelter-pole', [q.x, q.y, q.z], [p.x, p.y, p.z], 0.03, 0.015, POLE);
  }
  {
    // hide awning: the painted cloth, its poles, and the windbreak behind
    const d = depthAt(0.9, 0.905) + 1.3;
    const awning = a.relief({ name: 'camp:awning', outline: T.AWNING, depth: d, thickness: 2.4, color: '#2a2018', shape: 'cloth', relief: 0.5 });
    const poles: Array<[number, number, number, number]> = [
      [0.8555, 0.816, 0.857, 0.898], [0.868, 0.806, 0.87, 0.9], [0.951, 0.8, 0.95, 0.905],
    ];
    poles.forEach(([u0, v0, u1, v1], i) => {
      a.limb(`camp:awning-pole-${i + 1}`, at(u1, v1, d - 1.25), at(u0, v0 - 0.006, d - 1.25), 0.035, 0.022, POLE, awning);
    });
    const b0 = a.pixel(0.858, 0.86, d + 1.5);
    const b1 = a.pixel(0.95, 0.86, d + 1.5);
    [0.25, 0.5, 0.75].forEach((t, i) => {
      const x = b0.x + (b1.x - b0.x) * t;
      const y = a.ground(x, b0.z);
      a.limb(`camp:awning-back-pole-${i + 1}`, [x, y, b0.z], [x, y + 2.1, b0.z + 0.2], 0.035, 0.02, POLE, awning);
    });
  }

  /* ------------------------------------------------------------------ horses, people, dogs */

  const camps = a.group('camp-figures');
  const figure = (name: string, outline: Ring, thickness: number, color: string, shape: 'rounded' | 'cloth' = 'rounded', push = 0): { group: THREE.Group; depth: number } => {
    const [u, v] = lowest(outline);
    const depth = depthAt(u, v) + push;
    const group = a.relief({ name, outline, depth, thickness, color, shape });
    camps.add(group);
    return { group, depth };
  };
  figure('horse:pale', T.HORSE_PALE, 0.6, '#8a6a45');
  figure('horse:chestnut', T.HORSE_CHESTNUT, 0.6, '#6e3f26');
  const pack = figure('horse:pack', T.HORSE_PACK, 0.62, '#1c1814');
  a.mark('near-horse', pack.group, hit(pack.group, T.ANCHOR.nearHorse[0], T.ANCHOR.nearHorse[1], pack.depth - 0.2));
  {
    // the elk's antlers stand free of the pack on the far side
    const d = pack.depth + 0.25;
    const beam = (u0: number, v0: number, u1: number, v1: number, i: number) =>
      a.limb(`horse:pack-antler-${i}`, at(u0, v0, d), at(u1, v1, d + 0.12), 0.022, 0.008, '#b9a47c', pack.group);
    beam(0.692, 0.856, 0.686, 0.846, 1);
    beam(0.692, 0.856, 0.694, 0.843, 2);
    beam(0.698, 0.856, 0.703, 0.844, 3);
    beam(0.698, 0.856, 0.698, 0.85, 4);
  }
  figure('horse:grey', T.HORSE_GREY, 0.6, '#8d8f8c');
  figure('horse:beyond-awning', T.HORSES_FAR_RIGHT, 0.6, '#3b332b');
  figure('horse:grove', T.HORSE_GROVE, 0.6, '#9a6a36');
  figure('riders:man', T.RIDERS_MAN, 0.42, '#231d1a', 'cloth');
  figure('riders:pair', T.RIDERS_PAIR, 0.7, '#8d8a80');
  figure('riders:horses', T.RIDERS_HORSES, 0.7, '#3a2a20');
  figure('herd:back', T.HERD_BACK, 0.6, '#5a4030', 'rounded', 3.5);
  figure('herd:rider-a', T.HERD_RIDER_A, 0.75, '#3c2a1e');
  figure('herd:mares-and-foal', T.HERD_MID, 0.7, '#4a3524', 'rounded', 1.2);
  figure('herd:rider-b', T.HERD_RIDER_B, 0.75, '#33251c', 'rounded', 0.6);
  figure('herd:pinto', T.HERD_PINTO, 0.6, '#6a5138', 'rounded', 1.6);
  figure('far-rider', T.FAR_RIDER, 0.6, '#4a3626');
  figure('far-horses', T.FAR_HORSES, 0.6, '#5a4430');

  figure('people:couple', T.COUPLE, 0.45, '#7a3a26', 'cloth');
  figure('people:boy', T.BOY, 0.26, '#8a5a36');
  figure('people:seated-women', T.SEATED_WOMEN, 0.6, '#5a3020', 'cloth');
  figure('people:council-left', T.CROWD_A, 0.8, '#5a3a28', 'cloth');
  figure('people:council-middle', T.CROWD_B, 1.0, '#6a3524', 'cloth', 0.6);
  figure('people:council-right', T.CROWD_C, 0.8, '#6a4028', 'cloth');
  figure('people:reclining-family', T.RECLINING, 0.8, '#7a5a3a', 'cloth');
  figure('people:butcher', T.BUTCHER, 0.5, '#4a3324', 'cloth');
  figure('people:far-figure', T.FAR_FIGURE, 0.4, '#5a3a2a', 'cloth');
  figure('people:by-the-shelter', T.SHELTER_PEOPLE, 0.5, '#6a3526', 'cloth');
  figure('people:grove-1', T.FAR_GROUP_1, 0.6, '#a8843a', 'cloth');
  figure('people:grove-2', T.FAR_STANDING_1, 0.4, '#2e2620', 'cloth');
  figure('people:grove-3', T.FAR_STANDING_2, 0.4, '#2e2620', 'cloth');
  figure('people:grove-4', T.FAR_GROUP_2, 0.6, '#8a5a36', 'cloth');
  figure('people:grove-5', T.FAR_GROUP_3, 0.6, '#b08c3c', 'cloth');
  figure('dog:dark', T.DOG_DARK, 0.24, '#3a2e24');
  figure('dog:white', T.DOG_WHITE, 0.22, '#c9c2b0');
  figure('dog:tan', T.DOG_TAN, 0.22, '#8a6a48');

  {
    // the heap of game lies on the ground: low mounds, not a standing cut-out
    const [pu, pv] = centroid(T.GAME_PILE);
    const d = depthAt(pu, pv);
    const mat = paintOf('camp:game', T.GAME_PILE, d, '#6b4d2c');
    const mounds = T.GAME_MOUNDS.map(([u, v, ru], i) => {
      const p = a.fromGround(u, v);
      const r = ru * span(-p.z);
      return blob(V(p.x, p.y + r * 0.12, p.z), V(r, r * 0.42, r * 0.8), 300 + i, { dark: C('#4a3422'), light: C('#b08a52'), lump: 0.3, freq: 2.4, seat: 0.3, turn: i * 0.9 });
    });
    painted('camp:game-mounds', mounds, a.scene, mat);
    T.GAME_MOUNDS.slice(0, 4).forEach(([u, v, ru]) => {
      const p = a.fromGround(u, v);
      a.block(p.x, p.z, ru * span(-p.z) * 0.5);
    });
  }
  {
    // campfire: crossed logs and flames, painted on the painter's side, glowing from the others
    const p = a.fromGround(0.926, 0.953);
    const mat = paintOf('camp:fire', T.CAMPFIRE, -p.z, '#3a2a1c');
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.3;
      const out = V(p.x + Math.cos(ang) * 0.85, p.y + 0.06, p.z + Math.sin(ang) * 0.85);
      const inn = V(p.x - Math.cos(ang) * 0.12, p.y + 0.22, p.z - Math.sin(ang) * 0.12);
      parts.push(tube([out, out.clone().lerp(inn, 0.5), inn], 0.07, 0.055, { bark: C('#2a1f16'), light: C('#5a4630'), radial: 6, seed: 400 + i }));
    }
    for (let i = 0; i < 4; i++) {
      const c = V(p.x + (i - 1.5) * 0.12, p.y + 0.42 + 0.08 * (i % 2), p.z + (i % 2 ? 0.08 : -0.08));
      parts.push(blob(c, V(0.1, 0.3, 0.1), 410 + i, { dark: C('#d4571c'), light: C('#ffd070'), lump: 0.25, freq: 3, detail: 1, sun: V(0, 1, 0) }));
    }
    painted('camp:fire-logs', parts, a.scene, mat);
    const glow = new THREE.PointLight('#ff9a4a', 6, 9, 2);
    glow.name = 'camp:fire-glow';
    glow.position.set(p.x, p.y + 0.5, p.z);
    a.scene.add(glow);
    a.block(p.x, p.z, 0.6);
  }

  /* ------------------------------------------------------------------ the hide tripod */

  {
    const feet = T.TRIPOD_FEET.map(([u, v]) => a.fromGround(u, v));
    const d = (-feet[0].z - feet[1].z - feet[2].z) / 3;
    const tripod = a.relief({ name: 'tripod', outline: T.TRIPOD_BUNDLE, depth: d - 0.05, thickness: 0.5, color: '#7a4a2a', shape: 'cloth', base: false });
    const hub = a.pixel(T.TRIPOD_HUB[0], T.TRIPOD_HUB[1], d);
    const top = a.pixel(0.2945, 0.851, d);
    // the painted poles come off the canvas and stand as three real ones
    a.erase([[0.29, 0.895], [0.296, 0.9], [0.2725, 0.96], [0.2655, 0.957]], 5);
    a.erase([[0.299, 0.9], [0.304, 0.896], [0.326, 0.966], [0.32, 0.969]], 5);
    a.erase([[0.2945, 0.905], [0.2985, 0.905], [0.3, 0.957], [0.295, 0.957]], 5);
    feet.forEach((f, i) => {
      const dir = hub.clone().sub(f).normalize();
      const tip = top.clone().addScaledVector(dir, 0.12 + i * 0.05);
      a.limb(`tripod:pole-${i + 1}`, [f.x, f.y - 0.03, f.z], [tip.x, tip.y, tip.z], 0.024, 0.014, '#4a3524', tripod);
    });
    // far side of the bundle: the folded hide and a quiver slung behind it
    a.ellipsoid('tripod:hide-back', at(0.2955, 0.878, d + 0.2), [0.34, 0.5, 0.2], '#8a5a34', tripod);
    a.limb('tripod:quiver', at(0.303, 0.866, d + 0.34), at(0.297, 0.905, d + 0.4), 0.06, 0.05, '#5a3a22', tripod);
    a.block(hub.x, hub.z, 0.55);
  }

  /* ------------------------------------------------------------------ the knoll: painted slabs, modelled stones */

  const knoll = a.group('knoll');
  const stonePaint = (seat = 0.45): BlobPaint => ({ dark: GRANITE.clone().multiplyScalar(0.6), light: GRANITE_LIT, lump: 0.22, freq: 1.6, seat, detail: 2 });
  const slab = (name: string, outline: Ring, thickness: number, seed: number) => {
    const [cu, cv] = centroid(outline);
    const depth = depthAt(cu, Math.min(0.995, cv + 0.012));
    const g = a.relief({ name: `knoll:${name}`, outline, depth, thickness, color: '#7d6c58', shape: 'hard', relief: 0.25 });
    knoll.add(g);
    // the rest of the stone, behind its painted face
    const r = (Math.max(...outline.map((p) => p[0])) - Math.min(...outline.map((p) => p[0]))) * span(depth) * 0.42;
    const c = a.pixel(cu, cv, depth + thickness * 0.6 + r * 0.5);
    painted(`knoll:${name}-body`, [blob(c, V(r, r * 0.6, r), seed, stonePaint())], g, coloured(matOf(g)));
  };
  slab('high-slab', T.SLAB_HIGH, 1.4, 501);
  slab('edge-slab', T.SLAB_EDGE, 1.2, 502);
  slab('long-slab', T.SLAB_LONG, 1.2, 503);
  slab('low-slab', T.SLAB_LOW, 0.9, 504);
  slab('scree-a', T.SCREE_A, 0.5, 505);
  slab('scree-b', T.SCREE_B, 0.6, 506);
  knoll.add(brush);
  {
    // marmot at its burrow, as painted
    const p = a.fromGround(T.MARMOT[0], T.MARMOT[1] + 0.008);
    const u = T.MARMOT[0];
    const v = T.MARMOT[1];
    a.erase([[u - 0.004, v - 0.012], [u + 0.004, v - 0.012], [u + 0.005, v + 0.01], [u - 0.005, v + 0.01]], 3);
    const g = a.group('knoll:marmot');
    g.position.set(p.x, p.y, p.z);
    a.ellipsoid('knoll:marmot-body', [0, 0.17, 0], [0.1, 0.19, 0.11], '#8a6c3c', g);
    a.ellipsoid('knoll:marmot-belly', [0.03, 0.15, 0.05], [0.07, 0.14, 0.06], '#a8894e', g);
    a.ellipsoid('knoll:marmot-head', [0.02, 0.38, 0.03], [0.065, 0.06, 0.075], '#8a6c3c', g);
    a.ellipsoid('knoll:marmot-nose', [0.04, 0.37, 0.09], [0.025, 0.022, 0.03], '#3a2c1c', g);
    a.limb('knoll:marmot-arm', [0.07, 0.24, 0.06], [0.05, 0.17, 0.11], 0.022, 0.016, '#8a6c3c', g);
    a.limb('knoll:marmot-arm', [-0.05, 0.24, 0.08], [-0.02, 0.17, 0.12], 0.022, 0.016, '#8a6c3c', g);
    a.ellipsoid('knoll:burrow', [-0.1, 0.0, -0.2], [0.3, 0.05, 0.22], '#2a2118', g);
  }
  {
    // modelled granite, all outside the painter's view of the canvas
    const rocks: Array<[number, number, number, number, number]> = [
      // x, z, rx, ry, rz: the crag
      [-9.9, 6.4, 1.5, 1.5, 1.3], [-9.3, 9.9, 1.6, 1.3, 1.5], [-6.2, 10.9, 1.4, 1.1, 1.2], [-11.2, 8.4, 1.3, 1.0, 1.4],
      [-7.6, 4.2, 1.1, 0.8, 0.9], [-4.4, 10.2, 0.9, 0.6, 0.8], [-8.4, 7.9, 1.0, 0.32, 0.9],
      // round the painter and the cooking ground
      [-3.3, 0.7, 0.8, 0.5, 0.6], [3.7, 0.3, 0.6, 0.42, 0.7], [6.9, 5.6, 0.9, 0.6, 0.8], [1.9, 7.4, 0.7, 0.4, 0.6],
      [-5.2, 4.5, 1.4, 1.2, 1.1], [-2.4, 9.3, 1.2, 0.9, 1.0], [-9.0, 4.6, 1.3, 1.2, 1.2],
      // down the right flank, along the rear trail, on the far slopes
      [8.5, 3.5, 1.2, 0.8, 1.0], [11.5, 9.5, 1.5, 1.0, 1.2], [-1.8, 14.5, 1.0, 0.7, 0.9], [4.2, 19.0, 1.3, 0.8, 1.1],
      [-5.5, 25.5, 1.1, 0.7, 1.0], [-14.5, 2.5, 1.4, 0.9, 1.2], [-17.0, 12.0, 1.2, 0.8, 1.0], [-13.2, -3.6, 1.0, 0.7, 0.9],
      [21.0, 7.0, 1.6, 1.1, 1.4], [24.5, 12.5, 1.3, 0.9, 1.1], [44.0, -22.0, 1.8, 1.2, 1.5], [49.0, -12.0, 1.5, 1.0, 1.3],
      [-34.0, 14.0, 1.2, 0.7, 1.0], [-37.5, -6.0, 0.9, 0.5, 0.8], [-38.5, 3.0, 0.7, 0.4, 0.7],
    ];
    const parts: THREE.BufferGeometry[] = [];
    rocks.forEach(([x, z, rx, ry, rz], i) => {
      parts.push(rock(onGround(x, z, ry * 0.3), V(rx, ry, rz), 600 + i * 3, { base: GRANITE, light: GRANITE_LIT, moss: i % 3 === 0 ? LICHEN : TURF, mossy: 0.75, turn: i * 1.7, seat: i === 6 ? 0.25 : 0.4 }));
      // a smaller broken piece beside each large one
      if (rx > 1.05) parts.push(rock(onGround(x + rx * 0.95, z + rz * 0.5, ry * 0.12), V(rx * 0.42, ry * 0.4, rz * 0.4), 900 + i * 5, { base: GRANITE, light: GRANITE_LIT, moss: TURF, mossy: 0.6 }));
      if (i !== 6) a.block(x, z, Math.min(rx, rz) * 0.72);
    });
    add('knoll:granite', parts, knoll);
  }

  /* ------------------------------------------------------------------ modelled cottonwoods (outside the canvas) */

  const cottonwood = (name: string, x: number, z: number, h: number, seed: number, lean = 0.15, paint: BlobPaint = leafPaint): THREE.Group => {
    const g = a.group(name);
    const rand = sequence(seed * 131 + 9);
    const foot = onGround(x, z, -0.3);
    const dir = rand() * Math.PI * 2;
    const lx = Math.cos(dir) * lean * h;
    const lz = Math.sin(dir) * lean * h;
    const girth = 0.034 * h + 0.08;
    const fork = V(foot.x + lx * 0.55, foot.y + h * 0.42, foot.z + lz * 0.55);
    const wood: THREE.BufferGeometry[] = [];
    const leaves: THREE.BufferGeometry[] = [];
    const bark = { bark: BARK, light: BARK_LIT, gnarl: 0.24 };
    wood.push(tube([foot, V(foot.x + lx * 0.12, foot.y + h * 0.14, foot.z + lz * 0.12), V(foot.x + lx * 0.36, foot.y + h * 0.29, foot.z + lz * 0.3), fork], girth, girth * 0.62, { ...bark, radial: 11, seed }));
    // root flare
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 + rand();
      const len = girth * (2.2 + rand() * 1.6);
      const end = onGround(x + Math.cos(ang) * len, z + Math.sin(ang) * len, -0.05);
      wood.push(tube([V(foot.x, foot.y + 0.3 + girth * 1.6, foot.z), V(foot.x + Math.cos(ang) * girth, foot.y + 0.3 + girth * 0.5, foot.z + Math.sin(ang) * girth), end], girth * 0.42, girth * 0.1, { ...bark, radial: 6, seed: seed + 50 + i }));
    }
    const masses: Array<{ c: THREE.Vector3; r: number }> = [];
    const mass = (c: THREE.Vector3, r: number, k: number) => {
      leaves.push(blob(c, V(r, r * 0.78, r), seed * 7 + k, paint));
      masses.push({ c, r });
      // two smaller lobes riding on it
      for (let j = 0; j < 2; j++) {
        const ang = rand() * Math.PI * 2;
        const rr = r * (0.5 + rand() * 0.2);
        const cc = c.clone().add(V(Math.cos(ang) * r * 0.7, (rand() - 0.25) * r * 0.6, Math.sin(ang) * r * 0.7));
        leaves.push(blob(cc, V(rr, rr * 0.8, rr), seed * 9 + k * 5 + j, paint));
        masses.push({ c: cc, r: rr });
      }
    };
    const limbs = 6;
    for (let i = 0; i < limbs; i++) {
      const ang = (i / limbs) * Math.PI * 2 + rand() * 0.7;
      const reach = h * (0.26 + rand() * 0.16);
      const rise = h * (0.22 + rand() * 0.3) * (i === 0 ? 1.25 : 1);
      const end = V(fork.x + Math.cos(ang) * reach, fork.y + rise, fork.z + Math.sin(ang) * reach);
      const elbow = fork.clone().lerp(end, 0.45).add(V((rand() - 0.5) * h * 0.08, h * 0.07, (rand() - 0.5) * h * 0.08));
      wood.push(tube([fork.clone(), elbow, end], girth * 0.5, girth * 0.12, { ...bark, seed: seed + i }));
      const r = h * (0.115 + rand() * 0.05);
      mass(end.clone().add(V(0, r * 0.25, 0)), r, i);
      // a drooping side branch with a smaller mass
      const side = elbow.clone().add(V(Math.cos(ang + 1.3) * reach * 0.6, rise * 0.1 - h * 0.02, Math.sin(ang + 1.3) * reach * 0.6));
      wood.push(tube([elbow.clone(), elbow.clone().lerp(side, 0.5).add(V(0, 0.5, 0)), side], girth * 0.22, girth * 0.06, { ...bark, radial: 6, seed: seed + 20 + i }));
      mass(side.clone().add(V(0, r * 0.15, 0)), r * (0.6 + rand() * 0.2), 10 + i);
    }
    // crown top
    const topR = h * 0.15;
    mass(V(fork.x + lx * 0.3, foot.y + h - topR * 0.7, fork.z + lz * 0.3), topR, 30);
    mesh(`${name}:leaf-sprays`, leafSprays(masses, 90, seed, { dark: paint.dark.clone().lerp(paint.light, 0.25), light: paint.light.clone().lerp(LEAF_LIT, 0.6) }, 0.36), vc2, g);
    add(`${name}:wood`, wood, g);
    add(`${name}:leaves`, leaves, g);
    a.block(x, z, girth + 0.15);
    return g;
  };
  const cottonwoods: Array<[number, number, number, number, number]> = [
    // x, z, height, seed, lean: left shore
    [-29, -3, 15, 1, 0.12], [-33, 9, 17, 2, 0.16], [-25, 19, 14, 3, 0.1], [-35.5, -17, 13, 4, 0.14], [-21, 31, 16, 5, 0.12],
    // behind the painter
    [10.5, 14.5, 17, 6, 0.14], [-7, 23, 15, 7, 0.18], [19, 30, 14, 8, 0.1],
    // right, on the rising slope
    [39, 6, 13, 9, 0.12], [47, -4, 12, 10, 0.1],
  ];
  cottonwoods.forEach(([x, z, h, seed, lean], i) => cottonwood(`cottonwood:${i + 1}`, x, z, h, seed + 40, lean, i < 2 ? litPaint : leafPaint));
  // dark pines at the rear tree line and on the right-hand slope, as in the studies
  const pines: Array<[number, number, number]> = [
    [32, 38, 13], [38, 30, 15], [27, 46, 12], [-22, 47, 14], [-30, 40, 12], [5, 53, 13], [52, -24, 12], [55, -10, 14], [50, 8, 11],
  ];
  pines.forEach(([x, z, h], i) => a.tree(`pine:${i + 1}`, x, z, h, '#2f3d2a', 'pine'));

  /* ------------------------------------------------------------------ modelled horses (outside the canvas) */

  const horse = (name: string, x: number, z: number, yaw: number, coat: string, dark: string, graze: boolean): void => {
    const g = a.group(name);
    g.position.copy(onGround(x, z));
    g.rotation.y = yaw;
    a.ellipsoid(`${name}:barrel`, [0, 1.12, 0], [0.74, 0.35, 0.31], coat, g);
    a.ellipsoid(`${name}:chest`, [0.52, 1.16, 0], [0.34, 0.38, 0.3], coat, g);
    a.ellipsoid(`${name}:croup`, [-0.55, 1.2, 0], [0.38, 0.36, 0.32], coat, g);
    const poll: P3 = graze ? [1.12, 0.52, 0.04] : [1.02, 1.78, 0];
    const nose: P3 = graze ? [1.3, 0.1, 0.06] : [1.44, 1.52, 0];
    a.limb(`${name}:neck`, [0.66, 1.3, 0], poll, 0.26, 0.15, coat, g);
    a.limb(`${name}:head`, poll, nose, 0.14, 0.085, coat, g);
    a.limb(`${name}:mane`, [0.6, 1.47, 0], [poll[0] - 0.06, poll[1] + (graze ? 0.12 : 0.02), poll[2]], 0.07, 0.05, dark, g);
    for (const s of [-1, 1]) {
      a.ellipsoid(`${name}:ear`, [poll[0] - 0.02, poll[1] + 0.13, poll[2] + s * 0.07], [0.03, 0.07, 0.025], coat, g);
      const fx = 0.56 + (s > 0 ? 0.08 : -0.04);
      const hx = -0.62 + (s > 0 ? -0.06 : 0.1);
      a.limb(`${name}:foreleg`, [fx, 1.0, s * 0.17], [fx + 0.02, 0.52, s * 0.16], 0.1, 0.055, coat, g);
      a.limb(`${name}:forecannon`, [fx + 0.02, 0.52, s * 0.16], [fx, 0.07, s * 0.16], 0.05, 0.042, dark, g);
      a.limb(`${name}:thigh`, [hx, 1.1, s * 0.18], [hx - 0.1, 0.56, s * 0.17], 0.14, 0.065, coat, g);
      a.limb(`${name}:hindcannon`, [hx - 0.1, 0.56, s * 0.17], [hx - 0.03, 0.07, s * 0.17], 0.052, 0.042, dark, g);
      a.ellipsoid(`${name}:hoof`, [fx + 0.02, 0.05, s * 0.16], [0.07, 0.05, 0.06], '#1a1512', g);
      a.ellipsoid(`${name}:hoof`, [hx, 0.05, s * 0.17], [0.07, 0.05, 0.06], '#1a1512', g);
    }
    a.limb(`${name}:tail`, [-0.9, 1.32, 0], [-1.08, 0.5, 0.04], 0.075, 0.03, dark, g);
    a.block(x, z, 0.75);
  };
  horse('horse:shore-grazing', -20, 4.5, 2.4, '#7a4a28', '#2a1c12', true);
  horse('horse:rear-bay', 7.5, 24.5, 0.4, '#6e3f24', '#1e140e', true);
  horse('horse:rear-grey', 13.5, 29.5, 3.5, '#9a9a94', '#55554f', false);
  horse('horse:rear-dun', -11, 33, 1.2, '#a8854e', '#3a2a1a', true);
  horse('horse:right-chestnut', 29, 1.5, 5.2, '#8a4a26', '#2a1a10', true);
  horse('horse:right-pinto', 33.5, -4.5, 1.9, '#c9b89a', '#5a3a22', false);

  /* ------------------------------------------------------------------ the further lodge (right, outside the canvas) */

  {
    const name = 'lodge:meadow';
    const g = a.group(name);
    const centre = onGround(35, -12);
    const radius = 2.5;
    const apex = V(centre.x - 0.25, centre.y + 5.1, centre.z + 0.2);
    add(`${name}:cover`, [lodgeCover({ centre, radius, apex, ground: a.ground, hide: HIDE, smoke: SMOKE, seed: 9, door: 0 }, 13)], g, vc2);
    lodgeFittings(name, g, centre, radius, apex, 13, 0, 9, vc2, HIDE, false);
    // a meat rack beside it: two forked posts, a rail, strips drying
    const p0 = onGround(31, -8.5);
    const p1 = onGround(33.4, -7.6);
    a.limb('rack:post', [p0.x, p0.y - 0.1, p0.z], [p0.x, p0.y + 1.9, p0.z], 0.05, 0.035, POLE, g);
    a.limb('rack:post', [p1.x, p1.y - 0.1, p1.z], [p1.x, p1.y + 1.9, p1.z], 0.05, 0.035, POLE, g);
    a.limb('rack:rail', [p0.x - 0.2, p0.y + 1.82, p0.z - 0.08], [p1.x + 0.2, p1.y + 1.86, p1.z + 0.08], 0.03, 0.025, POLE, g);
    const strips: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 7; i++) {
      const t = 0.08 + i * 0.14;
      const top = V(p0.x + (p1.x - p0.x) * t, p0.y + 1.82, p0.z + (p1.z - p0.z) * t);
      const len = 0.45 + 0.25 * noise3(i * 1.7, 0.3, 0.9);
      strips.push(panel([top, top.clone().add(V(0.16, 0, 0.06)), top.clone().add(V(0.15, -len, 0.07)), top.clone().add(V(0.01, -len * 0.92, 0.0))], C(i % 2 ? '#7a2e20' : '#8e3d26')));
    }
    add('rack:strips', strips, g, vc2);
    a.block(p0.x, p0.z, 0.15);
    a.block(p1.x, p1.z, 0.15);
  }

  /* ------------------------------------------------------------------ the cooking ground behind the painter */

  {
    const g = a.group('cooking-ground');
    const f = onGround(2.6, 3.6);
    const parts: THREE.BufferGeometry[] = [];
    const ring: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 9; i++) {
      const ang = (i / 9) * Math.PI * 2;
      const p = onGround(f.x + Math.cos(ang) * 0.58, f.z + Math.sin(ang) * 0.58, 0.05);
      ring.push(rock(p, V(0.17 + 0.05 * (i % 3), 0.14, 0.15), 700 + i, { base: C('#4f463c'), light: C('#a89a84'), moss: C('#2a2420'), mossy: 0.5 }));
    }
    add('cooking-ground:fire-ring', ring, g);
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 + 0.4;
      const out = V(f.x + Math.cos(ang) * 0.5, f.y + 0.06, f.z + Math.sin(ang) * 0.5);
      const inn = V(f.x - Math.cos(ang) * 0.08, f.y + 0.2, f.z - Math.sin(ang) * 0.08);
      parts.push(tube([out, out.clone().lerp(inn, 0.5), inn], 0.055, 0.045, { bark: C('#241a12'), light: C('#8a8478'), radial: 6, seed: 720 + i }));
    }
    // a log to sit on, a split stump, stacked firewood
    const l0 = onGround(4.1, 5.2, 0.2);
    const l1 = onGround(5.9, 3.9, 0.22);
    parts.push(tube([l0, l0.clone().lerp(l1, 0.5).add(V(0, 0.03, 0)), l1], 0.23, 0.2, { bark: C('#4a3a28'), light: C('#8a7658'), gnarl: 0.2, radial: 10, seed: 730 }));
    const st = onGround(4.6, 1.9, -0.05);
    parts.push(tube([st, st.clone().add(V(0, 0.28, 0)), st.clone().add(V(0.02, 0.52, 0))], 0.3, 0.26, { bark: C('#4a3a28'), light: C('#b59a6a'), gnarl: 0.16, radial: 10, seed: 731 }));
    for (let i = 0; i < 7; i++) {
      const row = i < 4 ? 0 : 1;
      const k = row ? i - 4 : i;
      const s = onGround(-1.3 + k * 0.14 + row * 0.07, 3.0, 0.07 + row * 0.11);
      parts.push(tube([s, s.clone().add(V(0.02, 0.01, 0.42)), s.clone().add(V(0.0, 0, 0.85))], 0.06, 0.055, { bark: C(i % 2 ? '#4a3a28' : '#6a5438'), light: C('#b09a6c'), radial: 5, gnarl: 0.3, seed: 740 + i }));
    }
    add('cooking-ground:fire-and-wood', parts, g);
    // ember glow
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: '#ff7a2a' }));
    ember.name = 'cooking-ground:embers';
    ember.position.set(f.x, f.y + 0.1, f.z);
    ember.scale.set(1.4, 0.5, 1.4);
    g.add(ember);
    // kettle tripod
    const hub = V(f.x, f.y + 1.75, f.z);
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + 0.5;
      const foot = onGround(f.x + Math.cos(ang) * 0.95, f.z + Math.sin(ang) * 0.95);
      const dir = hub.clone().sub(foot).normalize();
      const tip = hub.clone().addScaledVector(dir, 0.22);
      a.limb('cooking-ground:tripod-pole', [foot.x, foot.y - 0.03, foot.z], [tip.x, tip.y, tip.z], 0.028, 0.018, POLE, g);
    }
    a.limb('cooking-ground:chain', [hub.x, hub.y, hub.z], [hub.x, f.y + 0.82, hub.z], 0.008, 0.008, '#1a1714', g);
    a.ellipsoid('cooking-ground:kettle', [f.x, f.y + 0.62, f.z], [0.2, 0.17, 0.2], '#1c1a18', g);
    a.ellipsoid('cooking-ground:kettle-rim', [f.x, f.y + 0.76, f.z], [0.17, 0.025, 0.17], '#2c2926', g);
    a.limb('cooking-ground:bail', [f.x - 0.17, f.y + 0.76, f.z], [f.x, f.y + 0.84, f.z], 0.008, 0.008, '#1a1714', g);
    a.limb('cooking-ground:bail', [f.x + 0.17, f.y + 0.76, f.z], [f.x, f.y + 0.84, f.z], 0.008, 0.008, '#1a1714', g);
    // a folded blanket left on the log
    const b = onGround(5.2, 4.4, 0.47);
    a.box('cooking-ground:blanket', [b.x, b.y, b.z], [0.5, 0.09, 0.36], '#7c5a3a', g).rotation.y = 0.62;
    a.box('cooking-ground:blanket-fold', [b.x, b.y + 0.07, b.z], [0.46, 0.06, 0.3], '#8a3b2a', g).rotation.y = 0.62;
    a.block(f.x, f.z, 0.75);
    a.rectBlock(4.0, 3.8, 6.0, 5.3);
    a.block(4.6, 1.9, 0.3);
  }

  /* ------------------------------------------------------------------ the lake's western arm, reeds and grass */

  {
    const water = a.material('#8fa2a6');
    water.roughness = 0.28;
    const geo = new THREE.PlaneGeometry(150, 170, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, water);
    m.name = 'lake:western-arm';
    m.position.set(SHORE_X - 75 + 6, WATER, 25);
    m.receiveShadow = true;
    a.scene.add(m);
  }
  {
    // one tuft of blades, instanced for reeds on the shore and grass on the knoll and behind
    const pos: number[] = [];
    const col: number[] = [];
    const nor: number[] = [];
    const rb = sequence(77);
    for (let i = 0; i < 11; i++) {
      const ang = rb() * Math.PI * 2;
      const lean = 0.1 + rb() * 0.34;
      const w = 0.012 + rb() * 0.014;
      const hgt = 0.55 + rb() * 0.45;
      const bx = (rb() - 0.5) * 0.34;
      const bz = (rb() - 0.5) * 0.34;
      const px = -Math.sin(ang) * w;
      const pz = Math.cos(ang) * w;
      const tx = bx + Math.cos(ang) * lean;
      const tz = bz + Math.sin(ang) * lean;
      pos.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, tx, hgt, tz);
      col.push(0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 1.35, 1.35, 1.2);
      for (let k = 0; k < 3; k++) nor.push(Math.cos(ang) * 0.2, 0.95, Math.sin(ang) * 0.2);
    }
    const tuft = new THREE.BufferGeometry();
    tuft.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    tuft.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    tuft.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const places: Array<{ p: THREE.Vector3; s: number; sy: number; c: THREE.Color }> = [];
    const rand = sequence(1863);
    const reed = C('#6f7a3a');
    const reedDry = C('#a89a56');
    for (let i = 0; i < 520; i++) {
      const z = -38 + rand() * 82;
      const x = SHORE_X + 1.5 - rand() * 6.5 + 2.2 * Math.sin(z * 0.21);
      const p = onGround(x, z);
      if (p.y < WATER - 0.45 || inFrame(V(p.x, p.y + 1.5, p.z), 0.03)) continue;
      places.push({ p, s: 0.9 + rand() * 0.7, sy: 1.5 + rand() * 1.3, c: reed.clone().lerp(reedDry, rand() * 0.7) });
    }
    const grassA = C('#6d7f33');
    const grassB = C('#b3a352');
    for (let i = 0; i < 9000 && places.length < 3400; i++) {
      const ang = rand() * Math.PI * 2;
      const r = 1.2 + Math.sqrt(rand()) * 44;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      if (!bounded(x, z)) continue;
      // keep the trails clear
      if (Math.abs(x - 1 - 0.02 * z * (z > 20 ? 1 : 0)) < 0.9 && z > 0.5) continue;
      if (Math.abs(x - 0.36 * z) < 1.0 && z < 0 && z > -18) continue;
      if (z > 3 && z < 10 && x < 2 && x > -8.5 && Math.abs(z - (4.6 - 0.44 * x)) < 1.0) continue;
      if (noise3(x * 0.35, 0, z * 0.35) < 0.36) continue;
      const p = onGround(x, z);
      if (inFrame(V(p.x, p.y + 0.5, p.z), 0.03) || inFrame(p, 0.03)) continue;
      places.push({ p, s: 0.7 + rand() * 0.7, sy: 0.3 + rand() * 0.45, c: grassA.clone().lerp(grassB, rand() * rand()).multiplyScalar(0.85 + rand() * 0.4) });
    }
    const grass = new THREE.InstancedMesh(tuft, vc2, places.length);
    grass.name = 'reeds-and-grass';
    grass.receiveShadow = true;
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = V(0, 1, 0);
    places.forEach((gp, i) => {
      q.setFromAxisAngle(up, rand() * Math.PI * 2);
      m4.compose(gp.p, q, V(gp.s, gp.sy, gp.s));
      grass.setMatrixAt(i, m4);
      grass.setColorAt(i, gp.c);
    });
    grass.instanceMatrix.needsUpdate = true;
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
    grass.computeBoundingSphere();
    a.scene.add(grass);
  }

  /* ------------------------------------------------------------------ trails (all below or outside the painter's view) */

  a.path('knoll-trail', [[0.1, -0.4], [-0.9, -5], [-3.2, -10.5], [-5.6, -14.6]], 1.0, '#74623f');
  a.path('rear-trail', [[0.3, 0.8], [1.0, 6.5], [1.4, 13], [0.2, 22], [1.8, 34], [0.6, 48]], 1.3, '#7a6844');
  a.path('lookout-path', [[0.9, 4.6], [-2.6, 6.9], [-5.9, 7.6]], 0.9, '#7c6a48');
  void LOOKOUT;
}

export const createWorld = makeAtelier({
  id: 'landers-peak',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  // clear summer sky: blue overhead, pale haze at the ranges, warm green-grey below
  sky: ['#5c8cc2', '#cfdbe0', '#aab69f'],
  floor: ['#5c6b2e', '#333f1e'],
  horizon: HORIZON,
  range: RANGE,
  depth: FAR,
  height,
  bounded,
  // the sun stands high on the left: lodges and horses are lit on their left sides and throw their shade to the right
  cast: [-0.7, 0.72, 0.12],
  // Off the canvas: one continuous summer sky (the cream cloud of the canvas, thinner overhead) in
  // place of each view's own continuation, the front range running down to the horizon as a long flank, and the right-hand
  // study's second Lander's Peak cleared to that sky, so the only snow summit is the painted one.
  continuity: { cloud: '#efe9d9', shade: '#c6c1b9', clearRange: [0, 0.6] },
  build,
});
