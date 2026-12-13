import * as THREE from 'three';
import { makeAtelier, type AtelierContext, type AtelierSpec } from '../../atelier';
import { BANK, bounded, dustSkin, hayCart, height, litter, PADDOCK, planeTree, rail, tufts, VERGE } from './grounds';
import { buildHorse, type HorseOptions } from './horse';
import { buildPerson } from './people';
import { buildProcession } from './figures';
import { exposed, fitBehind, onGround, seeded, type V3 } from './sculpt';
import * as T from './traces';
import type { Ring } from './traces';
import { leafCrown } from '../../atelier/flora';

/** A physical leaf crown (shared flora kit) with the same name, seat and radii an ellipsoid mass had. */
function leafMass(name: string, c: V3, radii: V3, color: string, parent: THREE.Object3D, crownMaterial: THREE.Material): THREE.Mesh {
  const masses = [
    { center: [0, 0, 0] as V3, radius: radii },
    { center: [radii[0] * 0.5, -radii[1] * 0.2, radii[2] * 0.3] as V3, radius: [radii[0] * 0.6, radii[1] * 0.6, radii[2] * 0.6] as V3 },
    { center: [-radii[0] * 0.45, radii[1] * 0.25, -radii[2] * 0.3] as V3, radius: [radii[0] * 0.55, radii[1] * 0.5, radii[2] * 0.55] as V3 },
  ];
  const m = new THREE.Mesh(leafCrown(masses, color, `horse-fair:${name}:${c.map((v) => v.toFixed(2)).join(',')}`), crownMaterial);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  m.position.set(...c);
  parent.add(m);
  return m;
}

/**
 * Rosa Bonheur, The Horse Fair (1852–55). The Metropolitan Museum of Art, 87.25.
 *
 * The horse market on the boulevard de l'Hôpital: the procession crosses the
 * frame 8–14 m ahead (−Z) moving left to right along the dusty avenue (±X),
 * under the plane trees, with the dome of the Salpêtrière in the haze at the
 * left. Camera solved from the canvas: ground horizon at v = 0.515, 30°
 * vertical field, a standing painter's eye at 1.60 m (the lead Percheron then
 * stands 1.75 m at the withers, the handler in the open shirt 1.75 m). Depth
 * of a ground contact is 2.985 / (v − 0.515) m; each relief's depth is read
 * from where its hooves or feet meet the dust.
 *
 * Off the canvas, after the three direction studies: the avenue opens left
 * with horses leaving and onlookers on the grass verge on our side; the
 * spectators' bank, reached by timber steps, rises on the right under plane
 * trees; behind, the rutted carriage lane runs away between the tie rail with
 * tethered horses and the hay cart.
 */

const DEG = Math.PI / 180;
const FOV = 30;
const HORIZON = 0.515;
const EYE = 1.6;
const PITCH = Math.atan((2 * HORIZON - 1) * Math.tan((FOV * DEG) / 2)) / DEG;

/* ------------------------------------------------------------------ the procession in paint */

interface Painted {
  name: string;
  ring: Ring;
  depth: number;
  thickness: number;
  color: string;
  shape?: 'rounded' | 'cloth' | 'hard' | 'foliage';
  base?: boolean;
}

const PROCESSION: Painted[] = [
  { name: 'far-left-grey-and-grooms', ring: T.FAR_LEFT_GROUP, depth: 13.8, thickness: 0.85, color: '#a39d90' },
  { name: 'second-file', ring: T.SECOND_FILE, depth: 12.6, thickness: 0.9, color: '#544d44' },
  { name: 'dark-bay', ring: T.BAY, depth: 8.45, thickness: 0.72, color: '#2c221b' },
  { name: 'shirt-handler', ring: T.SHIRT_HANDLER, depth: 8.0, thickness: 0.3, color: '#958b78', shape: 'cloth' },
  { name: 'chestnut', ring: T.CHESTNUT, depth: 8.6, thickness: 0.7, color: '#6a3820' },
  { name: 'black-rearing', ring: T.BLACK, depth: 10.7, thickness: 0.72, color: '#1c1816' },
  { name: 'blue-rider', ring: T.BLUE_RIDER, depth: 10.3, thickness: 0.34, color: '#3f6a78', shape: 'cloth', base: false },
  { name: 'white-rearing', ring: T.WHITE_REARING, depth: 10.1, thickness: 0.72, color: '#d3cec3' },
  { name: 'cap-rider', ring: T.CAP_RIDER, depth: 11.0, thickness: 0.32, color: '#466e72', shape: 'cloth', base: false },
  { name: 'bearded-handler', ring: T.FOOT_HANDLER, depth: 10.35, thickness: 0.32, color: '#b4ab98', shape: 'cloth' },
  { name: 'brown', ring: T.BROWN, depth: 11.6, thickness: 0.7, color: '#5a3622' },
  { name: 'white-percheron', ring: T.WHITE_PERCHERON, depth: 9.5, thickness: 0.72, color: '#d2cdc2' },
  { name: 'shirt-rider', ring: T.SHIRT_RIDER, depth: 9.1, thickness: 0.34, color: '#c9c3b4', shape: 'cloth', base: false },
  { name: 'white-rumps', ring: T.WHITE_RUMPS, depth: 12.8, thickness: 0.8, color: '#c3bdb1' },
  { name: 'dark-horse', ring: T.DARK_HORSE, depth: 8.95, thickness: 0.72, color: '#221c18' },
  { name: 'dark-rider', ring: T.DARK_RIDER, depth: 8.5, thickness: 0.4, color: '#2f4440', shape: 'cloth', base: false },
];

/** the lead Percheron, body and four legs at their own depths (head turned away, hind end nearest) */
const LEAD: Painted[] = [
  { name: 'lead-grey', ring: T.LEAD_GREY_BODY, depth: 8.95, thickness: 0.8, color: '#bdb8ae' },
  { name: 'lead-grey:near-hind', ring: T.LEAD_NEAR_HIND, depth: 8.8, thickness: 0.2, color: '#3b3733' },
  { name: 'lead-grey:far-hind', ring: T.LEAD_FAR_HIND, depth: 8.9, thickness: 0.2, color: '#9d988e' },
  { name: 'lead-grey:far-fore', ring: T.LEAD_FAR_FORE, depth: 9.25, thickness: 0.2, color: '#8d8880' },
  { name: 'lead-grey:near-fore', ring: T.LEAD_NEAR_FORE, depth: 9.1, thickness: 0.2, color: '#4a4540' },
];

const SCENERY: Painted[] = [
  { name: 'salpetriere-dome', ring: T.DOME, depth: 125, thickness: 10, color: '#8f8a86', shape: 'hard', base: false },
  { name: 'avenue-crown-middle', ring: T.CROWN_MIDDLE, depth: 42, thickness: 9, color: '#4f5338', shape: 'foliage', base: false },
  { name: 'avenue-crown-right', ring: T.CROWN_RIGHT, depth: 23, thickness: 6, color: '#55593e', shape: 'foliage', base: false },
  { name: 'plane-trunk-a', ring: T.TRUNK_A, depth: 26, thickness: 0.75, color: '#4a4638' },
  { name: 'plane-trunk-c', ring: T.TRUNK_C, depth: 24, thickness: 0.8, color: '#4f4a3b' },
];

/**
 * Hidden body masses behind each painted horse: [u, v, extra depth, rx, ry, rz].
 * They give the painted animals their barrel and quarters in depth; each is
 * shrunk until the painter sees it only inside its own outline.
 */
const MASSES: Record<string, [number, number, number, number, number, number]> = {
  'dark-bay': [0.15, 0.56, 0.5, 0.42, 0.4, 0.6],
  chestnut: [0.3, 0.6, 0.3, 0.62, 0.36, 0.4],
  'black-rearing': [0.415, 0.5, 0.45, 0.3, 0.55, 0.55],
  'white-rearing': [0.46, 0.56, 0.45, 0.34, 0.45, 0.6],
  brown: [0.58, 0.5, 0.45, 0.28, 0.35, 0.5],
  'white-percheron': [0.62, 0.6, 0.35, 0.5, 0.38, 0.45],
  'lead-grey': [0.72, 0.6, 0.6, 0.5, 0.42, 0.85],
  'far-left-grey-and-grooms': [0.035, 0.56, 0.5, 0.3, 0.35, 0.6],
  'second-file': [0.27, 0.52, 0.5, 0.5, 0.3, 0.6],
  'white-rumps': [0.83, 0.6, 0.4, 0.35, 0.4, 0.5],
};

/* ------------------------------------------------------------------ helpers */

const arr = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];

/** Blocks the walk along a sculpted horse's body. */
function blockHorse(a: AtelierContext, x: number, z: number, heading: number, s = 1): void {
  const dx = Math.cos(heading);
  const dz = -Math.sin(heading);
  for (const t of [-0.85, -0.2, 0.45, 1.05]) a.block(x + dx * t * s, z + dz * t * s, 0.42 * s);
}

function horse(a: AtelierContext, o: HorseOptions, block = true) {
  const h = buildHorse(a, o);
  if (block) blockHorse(a, o.at[0], o.at[1], o.heading, o.scale ?? 1);
  return h;
}

/** Development aid: names the modelled parts the painter would see outside the painted outlines. */
function reportExposed(a: AtelierContext, obj: THREE.Object3D, cover: Ring[]): void {
  const names: string[] = [];
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && exposed(a, m, cover) > 0) names.push(m.name);
  });
  console.debug(`horse-fair: ${obj.name} shows outside its paint: ${[...new Set(names)].join(', ')}`);
}

/** heading of a world direction (dx, dz) in the builders' convention */
const headingOf = (dx: number, dz: number) => Math.atan2(-dz, dx);

/* ------------------------------------------------------------------ build */

function build(a: AtelierContext): void {
  // one crown material for this build only, shared by its crowns and released with it
  const crownMat = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  const groups: Record<string, THREE.Group> = {};
  const relief = (p: Painted) => {
    const g = a.relief({ name: p.name, outline: p.ring, depth: p.depth, thickness: p.thickness, color: p.color, shape: p.shape ?? 'rounded', base: p.base });
    groups[p.name] = g;
    return g;
  };
  for (const p of SCENERY) relief(p);
  // the procession: sculpted horses and men wearing the canvas (figures.ts)
  const procession = buildProcession(a, []);
  Object.assign(groups, procession.groups);

  const ringOf: Record<string, Ring> = {};
  for (const p of [...PROCESSION, ...LEAD, ...SCENERY]) ringOf[p.name] = p.ring;
  const horseRings = [...PROCESSION, ...LEAD].map((p) => p.ring);

  /* ----- the horses that walk away from us carry on in depth, sculpted ----- */
  // dark horse at the right: rump, hind legs and rider painted; barrel, forehand and head modelled
  // along the painter's ray through u 0.93, fore hooves placed where the painted forelegs stand
  // (between the hind legs, v 0.80, so 10.5 m deep)
  {
    const fore = a.pixel(0.93, 0.8, 10.5);
    const len = Math.hypot(fore.x, fore.z);
    const dx = fore.x / len;
    const dz = fore.z / len;
    const s = 0.9;
    const at: [number, number] = [fore.x - dx * 0.6 * s, fore.z - dz * 0.6 * s];
    const heading = headingOf(dx, dz);
    const h = horse(a, { name: 'dark-horse:forehand', at, heading, scale: s, coat: '#2a221d', points: '#171310', mane: '#120f0c', neck: 0.62, turn: 0.12, tail: 'none', hind: false, feather: false, halter: '#5a2a1c', stride: [0.02, -0.02, 0, 0] }, false);
    const cover = [ringOf['dark-horse'], ringOf['dark-rider'], ringOf['white-rumps'], T.LEAD_GREY_BODY, T.TRUNK_C];
    const pivot = new THREE.Vector3(at[0], a.ground(at[0], at[1]), at[1]);
    const e = fitBehind(a, h.group, pivot, cover, 0.88);
    if (e > 0.01) reportExposed(a, h.group, cover);
    blockHorse(a, at[0], at[1], heading, s);
    // red lead rope hanging from the rider's hand along the near flank (painted at u 0.93, v 0.6)
    const hand = a.pixel(0.928, 0.6, 8.45);
    a.limb('dark-horse:lead-rope', arr(hand), arr(hand.clone().add(new THREE.Vector3(0.05, -0.35, -0.2))), 0.012, 0.01, '#8a2f1f', groups['dark-rider']);
  }
  // two white horses beyond the lead horse, quarters to us: their forehands go on in depth,
  // set back along the ray until their hooves stand inside the painted rumps
  for (const [k, u] of [
    [0, 0.827],
    [1, 0.852],
  ] as const) {
    const cover = [ringOf['white-rumps'], T.LEAD_GREY_BODY, ringOf['dark-rider'], ringOf['dark-horse'], ringOf['avenue-crown-middle'], T.TRUNK_A];
    const r = a.pixel(u, 0.62, 13.0);
    const len = Math.hypot(r.x, r.z);
    const dx = r.x / len;
    const dz = r.z / len;
    const heading = headingOf(dx, dz) + (k ? -0.06 : 0.05);
    let at: [number, number] = [r.x + dx * 1.0, r.z + dz * 1.0];
    let h = horse(a, { name: `white-rumps:forehand-${k}`, at, heading, scale: 0.95, coat: '#d4d0c6', dapple: '#a29d94', points: '#8b867e', mane: '#e4e0d4', neck: 0.3, tail: 'none', hind: false, feather: false, seed: 7 + k, stride: [0.05, -0.05, 0.05, -0.05] }, false);
    for (let push = 0.4; push <= 4 && exposed(a, h.group, cover) > 0.005; push += 0.4) {
      h.group.removeFromParent();
      at = [r.x + dx * (1.0 + push), r.z + dz * (1.0 + push)];
      h = horse(a, { name: `white-rumps:forehand-${k}`, at, heading, scale: 0.95, coat: '#d4d0c6', dapple: '#a29d94', points: '#8b867e', mane: '#e4e0d4', neck: 0.3, tail: 'none', hind: false, feather: false, seed: 7 + k, stride: [0.05, -0.05, 0.05, -0.05] }, false);
    }
    const e = exposed(a, h.group, cover);
    if (e > 0.005) reportExposed(a, h.group, cover);
    blockHorse(a, at[0], at[1], heading, 0.95);
  }

  /* ----- the avenue trees: trunks under the painted crowns, boughs above the frame ----- */
  const treeCover = [...horseRings, ringOf['avenue-crown-middle']];
  for (const [i, u] of [0.415, 0.47, 0.6].entries()) {
    const base = onGround(a, u, 0.6, 44);
    const top = a.pixel(u, 0.2, 44);
    const t = a.limb(`avenue-trunk-${i}`, [base.x, base.y - 0.2, base.z], arr(top), 0.38, 0.28, '#4b4838', groups['avenue-crown-middle']);
    const e = exposed(a, t, treeCover);
    if (e > 0.02) console.debug(`horse-fair: avenue trunk ${i} ${(e * 100).toFixed(0)}% visible past the procession`);
  }
  {
    const crown = groups['avenue-crown-right'];
    const rr = seeded(311);
    for (const [u, d] of [
      [0.831, 26],
      [0.968, 24],
    ] as const) {
      const p0 = a.pixel(u, 0, d);
      // base sunk 1.7 m into the crown; the top stays where it was
      p0.y -= 1.2;
      const p1 = p0.clone().add(new THREE.Vector3(0.2, 5.9, -0.3));
      a.limb('avenue-trunk-upper', arr(p0), arr(p1), 0.36, 0.26, '#4a4638', crown);
      for (let b = 0; b < 4; b++) {
        const ang = rr() * Math.PI * 2;
        const q = p1.clone().add(new THREE.Vector3(Math.cos(ang) * 3.2, 2 + rr() * 2, Math.sin(ang) * 3.2));
        a.limb('avenue-bough', arr(p0.clone().lerp(p1, 0.5 + rr() * 0.5)), arr(q), 0.2, 0.07, '#4f4a3a', crown);
        for (let f = 0; f < 3; f++) {
          const c = q.clone().add(new THREE.Vector3((rr() - 0.5) * 2.4, (rr() - 0.2) * 1.6, (rr() - 0.5) * 2.4));
          const m = leafMass('avenue-leaf-mass', arr(c), [1.4 + rr(), 1.0 + rr() * 0.6, 1.4 + rr()], rr() > 0.5 ? '#4f5537' : '#5d6240', crown, crownMat);
          fitBehind(a, m, c, [], 0.2);
        }
      }
    }
    // the crown carries on above the top of the canvas: leaf masses seated just over the frame line
    for (let i = 0; i < 34; i++) {
      // the first nineteen are seated on the top edge of the 6 m relief at D 18-19 (about -0.45..0.40 m from its line), smaller and unfitted; the rest rise into the branches as before
      const seat = i < 19;
      const u = seat ? 0.7 + rr() * 0.315 : 0.66 + rr() * 0.36;
      const d = seat ? 18 + rr() * 1.0 : 19 + rr() * 9;
      const ry = seat ? 0.55 + rr() * 0.35 : 0.9 + rr() * 0.8;
      const c = a.pixel(u, 0, d);
      c.y += seat ? -0.45 + rr() * 0.85 : ry + 0.35 + rr() * 4.5;
      const size: [number, number, number] = seat ? [0.8 + rr() * 0.5, ry, 0.8 + rr() * 0.5] : [1.3 + rr() * 1.1, ry, 1.3 + rr() * 1.1];
      const m = leafMass('avenue-leaf-mass', arr(c), size, rr() > 0.5 ? '#4f5537' : rr() > 0.5 ? '#5d6240' : '#464b31', crown, crownMat);
      m.rotation.y = rr() * Math.PI;
      if (!seat) fitBehind(a, m, c, [], 0.3);
    }
    // fourteen overlapping clumps seated over the top of the crown-right relief, so no sky shows between it and the leaves
    for (let i = 0; i < 14; i++) {
      const u = 0.705 + ((1.03 - 0.705) * i) / 13 + (rr() - 0.5) * 0.02;
      const c = a.pixel(u, 0.01 + (rr() - 0.5) * 0.036, 16.9);
      const r = 0.8 + rr() * 0.3;
      leafMass('avenue-leaf-clump', arr(c), [r, r * 0.8, r], rr() > 0.5 ? '#4f5537' : '#5d6240', crown, crownMat);
    }
  }

  /* ----- five anchors on their objects' visible paint ----- */
  a.mark('rearing', groups['black-rearing'], a.pixel(0.395833, 0.378412, 10.7 - 0.22));
  a.mark('white-head', groups['white-rearing'], a.pixel(0.477976, 0.437965, 10.1 - 0.22));
  a.mark('lead-horse', groups['lead-grey'], a.pixel(0.756548, 0.501241, 8.95 - 0.25));
  a.mark('dome', groups['salpetriere-dome'], a.pixel(0.097024, 0.397022, 125 - 0.8));
  a.mark('handler', groups['dark-rider'], a.pixel(0.932738, 0.548387, 8.5 - 0.1));

  buildMarket(a);
  procession.canvas.finish();
}

/* ------------------------------------------------------------------ the market off the canvas */

function buildMarket(a: AtelierContext): void {
  const left = a.group('left:avenue-end');
  const right = a.group('right:bank');
  const back = a.group('back:lane');

  // the worn ground, grass and litter lie only outside the painter's frame (the plate carries the painted dust)
  dustSkin(a);
  // beyond the walk the same worn skin carries on, coarser, so the shared ground's grain never shows as streaks
  dustSkin(a, 84, 1.5, 62, 78, 24);
  const probe = new THREE.Vector3();
  const offFrame = (x: number, z: number): boolean => {
    probe.set(x, a.ground(x, z), z);
    const q = a.project(probe);
    return !q || q.u < -0.04 || q.u > 1.04 || q.v > 1.04;
  };
  const S0 = BANK.steps;
  const offSteps = (x: number, z: number): boolean => !(x > S0.x0 - 0.5 && x < S0.x1 + 0.5 && Math.abs(z - S0.z) < S0.half + 0.3);
  // straw and fallen leaves on the trodden avenue, in the lane and under the planes
  litter(a, 'straw', [[-22, -19, 22, -4], [-4, 4, 4, 20], [-22, 5, -3, 20]], 520, 31, offFrame);
  litter(a, 'straw', [[-5, -14, 4, -2]], 80, 32, offFrame);
  litter(a, 'leaf', [[8, -14, 14, 14], [-20, -16, -12, -8], [-16, 6, -8, 14], [4, 18, 10, 24]], 360, 33, offFrame);

  /* ----- left: the avenue opens toward the city, horses leaving ----- */
  {
    const h1 = horse(a, { name: 'left:bay-with-rider', at: [-12.6, -7.6], heading: Math.PI + 0.06, coat: '#4a3020', points: '#231811', mane: '#1d140e', neck: 0.55, stride: [0.2, -0.15, -0.15, 0.18], lift: 1, tail: 'swish', halter: '#3d2a1c' });
    left.add(h1.group);
    buildPerson(a, { name: 'left:rider', at: [0.1, 0], heading: 0, pose: 'ride', seat: 1.55, top: '#4d6c82', legs: '#3c3328', hat: 'cap', rolled: false }, h1.group);
    const h2 = horse(a, { name: 'left:grey-led', at: [-15.2, -10.2], heading: Math.PI - 0.1, coat: '#c9c4b8', dapple: '#8f8a80', points: '#6f6a62', mane: '#ddd8cc', neck: 0.45, tail: 'knot', halter: '#4a3b2b', seed: 3 });
    left.add(h2.group);
    buildPerson(a, { name: 'left:groom', at: [-15.6, -9.1], heading: Math.PI - 0.1, pose: 'lead', top: '#d8d0bd', legs: '#4a3d2e', hat: 'none', rolled: true, reach: new THREE.Vector3(-16.4, 1.3, -9.9) }, undefined);
    a.block(-15.6, -9.1, 0.3);
    const h3 = horse(a, { name: 'left:far-bay', at: [-18.2, -6.8], heading: Math.PI + 0.1, coat: '#5b3a24', points: '#2b1d14', mane: '#22170f', neck: 0.6, stride: [0.15, -0.12, -0.1, 0.12] });
    left.add(h3.group);

    // grass verge on our side of the avenue, its fence and seated onlookers
    rail(a, 'left:verge-fence', [VERGE.edgeX - 0.2, VERGE.fence], [-19.4, VERGE.fence], 2.4, [0.55], 51, left);
    const sitters: Array<[number, number, string, string, 'top' | 'wide' | 'cap']> = [
      [-4.6, 2.9, '#2d2a26', '#3b342b', 'top'],
      [-6.4, 3.1, '#d6cfbd', '#4b3f30', 'wide'],
      [-8.6, 2.85, '#55708a', '#3e3328', 'cap'],
      [-11.2, 3.2, '#3a342c', '#2f2a24', 'top'],
    ];
    for (const [x, z, top, legs, hat] of sitters) {
      buildPerson(a, { name: 'left:onlooker', at: [x, z], heading: Math.PI / 2 + (x % 2) * 0.1, pose: 'sit', seat: 0.02, top, legs, hat, coat: hat === 'top' ? top : undefined });
      a.block(x, z - 0.15, 0.4);
    }
    buildPerson(a, { name: 'left:dealer', at: [-9.8, 3.9], heading: Math.PI / 2 - 0.4, pose: 'stand', top: '#2b2824', legs: '#2b2824', coat: '#2b2824', hat: 'top', height: 1.78, beard: true });
    a.block(-9.8, 3.9, 0.3);
    tufts(a, [[-19.4, 2.3, -3, 4.5]], 640, 4242, (x, z) => offFrame(x, z) && !(Math.abs(z - 4.7) < 0.1));
    // weed tufts along the far edge of the avenue and behind the fence
    tufts(a, [[-24, -21, 4, -15.5], [-19, 4.9, -3, 7.5]], 260, 4243, offFrame);
    // trees on the far side of the avenue, receding left beyond the canvas
    planeTree(a, 'left:plane-1', -15.5, -10.6, 14, '#565c3c');
    planeTree(a, 'left:plane-2', -19, -14, 15, '#535a3a');
    planeTree(a, 'left:plane-3', -24, -15.5, 16, '#4e5537');
  }

  /* ----- right: tie rail, the spectators' bank and its steps ----- */
  {
    // the bank's timber steps: log risers and treads on the ramp, a handrail
    const S = BANK.steps;
    const nSteps = 7;
    for (let i = 0; i <= nSteps; i++) {
      const x = S.x0 + ((S.x1 - S.x0) * (i + 0.5)) / (nSteps + 1);
      const y = a.ground(x, S.z);
      a.limb('right:step-riser', [x + 0.12, y - 0.06, S.z - S.half - 0.05], [x + 0.12, y - 0.06, S.z + S.half + 0.05], 0.1, 0.1, i % 2 ? '#5a4836' : '#4e3f30', right);
      a.box('right:step-tread', [x, y + 0.01, S.z], [0.3, 0.06, S.half * 2], '#6b5a44', right);
    }
    for (const sgn of [-1, 1]) {
      const z = S.z + sgn * (S.half + 0.08);
      a.limb('right:step-stringer', [S.x0 - 0.1, -0.05, z], [S.x1 + 0.2, BANK.top - 0.05, z], 0.06, 0.06, '#4a3b2b', right);
    }
    for (const x of [S.x0, (S.x0 + S.x1) / 2, S.x1]) {
      const y = a.ground(x, S.z + S.half + 0.15);
      a.limb('right:handrail-post', [x, y - 0.1, S.z + S.half + 0.15], [x, a.ground(x, S.z) + 0.95, S.z + S.half + 0.15], 0.045, 0.04, '#4a3b2b', right);
    }
    a.limb('right:handrail', [S.x0, a.ground(S.x0, S.z) + 0.95, S.z + S.half + 0.15], [S.x1, a.ground(S.x1, S.z) + 0.95, S.z + S.half + 0.15], 0.035, 0.035, '#5a4836', right);
    // railing along the crest, onlookers behind it
    rail(a, 'right:bank-rail', [BANK.rail, BANK.z0 - 0.4], [BANK.rail, BANK.z1 + 0.4], 2.2, [0.5, 1.0], 61, right);
    const onlookers: Array<[number, number, string, string, 'top' | 'wide' | 'cap' | 'none', number]> = [
      [10.0, -7.2, '#2b2824', '#2b2824', 'top', 1.8],
      [10.2, -5.6, '#cfc8b5', '#4a3d2e', 'wide', 1.72],
      [9.9, -1.5, '#4f6f86', '#3c3328', 'cap', 1.7],
      [10.3, 0.4, '#38332c', '#38332c', 'top', 1.76],
      [10.1, 4.2, '#d8d0bd', '#5a4a38', 'none', 1.68],
      [10.4, 6.6, '#2f3a40', '#2f2a24', 'top', 1.8],
    ];
    for (const [x, z, top, legs, hat, hgt] of onlookers) {
      buildPerson(a, { name: 'right:onlooker', at: [x, z], heading: Math.PI - 0.5 + (z % 3) * 0.12, pose: 'stand', top, legs, hat, height: hgt, coat: hat === 'top' ? top : undefined });
    }
    buildPerson(a, { name: 'right:boy-on-the-slope', at: [7.3, 1.8], heading: Math.PI - 0.6, pose: 'sit', seat: 0.0, top: '#d3cbb7', legs: '#4f4333', hat: 'cap', height: 1.45 });
    tufts(a, [[6.7, -8.6, 9.4, -3.8], [6.7, -2.2, 9.4, 8.6]], 720, 4244, (x, z) => offSteps(x, z) && x < BANK.rail - 0.15);
    tufts(a, [[1.6, 4, 4.6, 19], [-3.6, 4, -1.6, 19], [10, -17, 20, -8]], 280, 4245, (x, z) => offFrame(x, z) && x < 20);
    planeTree(a, 'right:plane-1', 11.3, -8.0, 14, '#59603f');
    planeTree(a, 'right:plane-2', 11.0, -1.0, 15, '#555c3c');
    planeTree(a, 'right:plane-3', 11.4, 6.0, 14.5, '#59603f');
    planeTree(a, 'right:plane-4', 10.6, 12.8, 15, '#535a3a');
    planeTree(a, 'right:plane-5', 14.2, -12.2, 14, '#565c3c');
    planeTree(a, 'right:plane-6', 17.2, -17.2, 15, '#535a3a');

    // the procession carries on to the right along the avenue
    const h1 = horse(a, { name: 'right:grey-going-on', at: [10.6, -13.2], heading: 0.08, coat: '#d0ccc2', dapple: '#9e998f', points: '#7c776f', mane: '#e2ded2', neck: 0.6, stride: [0.18, -0.16, -0.12, 0.16], lift: 2, tail: 'knot', seed: 11 });
    right.add(h1.group);
    const h2 = horse(a, { name: 'right:bay-with-rider', at: [12.8, -11.4], heading: -0.05, coat: '#3c281b', points: '#1c140e', mane: '#16100b', neck: 0.55, stride: [0.1, -0.12, -0.1, 0.12] });
    right.add(h2.group);
    buildPerson(a, { name: 'right:rider', at: [0.1, 0], heading: 0, pose: 'ride', seat: 1.55, top: '#3d5a5c', legs: '#2f2a24', hat: 'wide' }, h2.group);
    buildPerson(a, { name: 'right:handler-with-ropes', at: [9.4, -12.1], heading: 0.2, pose: 'lead', top: '#d8d0bd', legs: '#4a3d2e', hat: 'none', rolled: true, reach: new THREE.Vector3(11.4, 1.35, -12.9) });
    a.block(9.4, -12.1, 0.3);
    a.limb('right:lead-rope', [9.85, 1.25, -12.3], [11.6, 1.3, -13.0], 0.012, 0.012, '#6b5638', right);
  }

  /* ----- behind: the rutted carriage lane between the tie rail and the hay cart ----- */
  {
    a.path('back:rut-east', [[0.75, 1.8], [0.8, 6], [0.7, 11], [0.85, 16], [0.8, 20]], 0.34, '#5a4630');
    a.path('back:rut-west', [[-0.75, 1.8], [-0.7, 6], [-0.8, 11], [-0.65, 16], [-0.75, 20]], 0.34, '#5a4630');
    a.path('back:puddle', [[0.78, 7.2], [0.74, 8.3]], 0.26, '#8e8f86');
    a.path('back:puddle', [[-0.72, 12.6], [-0.78, 13.4]], 0.24, '#8a8b82');
    // tie rail and paddock rail along the lane, three posts per bay
    rail(a, 'back:paddock-rail', [PADDOCK.x, PADDOCK.z0], [PADDOCK.x, PADDOCK.z1], 2.3, [0.55, 1.05], 71, back);
    a.rectBlock(PADDOCK.x - 0.08, PADDOCK.z0, PADDOCK.x + 0.08, PADDOCK.z1);
    // tethered horses, heads to the rail, quarters to the lane
    const t1 = horse(a, { name: 'back:tethered-grey', at: [3.75, 6.6], heading: 0.05, coat: '#c4beb2', dapple: '#8a857b', points: '#6a655d', mane: '#d6d1c4', neck: 0.35, turn: 0.2, tail: 'hang', halter: '#4a3b2b', seed: 21 });
    back.add(t1.group);
    const t2 = horse(a, { name: 'back:tethered-chestnut', at: [3.8, 9.3], heading: -0.06, coat: '#7a4426', points: '#3a2114', mane: '#3a2114', neck: 0.4, turn: -0.25, tail: 'swish', halter: '#4a3b2b', seed: 22 });
    back.add(t2.group);
    for (const [hz, h] of [
      [6.6, t1],
      [9.3, t2],
    ] as const) {
      const m = h.group.localToWorld(h.muzzle.clone());
      a.limb('back:tether', arr(m), [PADDOCK.x, a.ground(PADDOCK.x, hz) + 1.05, hz + 0.1], 0.012, 0.012, '#6b5638', back);
    }
    buildPerson(a, { name: 'back:groom-at-the-rail', at: [2.6, 5.0], heading: 0.4, pose: 'stand', top: '#4f6f86', legs: '#3c3328', hat: 'cap', rolled: true });
    a.block(2.6, 5.0, 0.3);

    // a dealer leads a grey away up the lane; a rider beyond
    const lane1 = horse(a, { name: 'back:grey-led-away', at: [0.9, 12.4], heading: -Math.PI / 2 + 0.05, coat: '#cdc8bd', dapple: '#959086', points: '#77726a', mane: '#e0dccf', neck: 0.5, stride: [0.15, -0.15, -0.12, 0.15], lift: 3, tail: 'knot', halter: '#3a2d22', seed: 31 });
    back.add(lane1.group);
    buildPerson(a, { name: 'back:dealer-leading', at: [-0.15, 13.4], heading: -Math.PI / 2, pose: 'lead', top: '#d8d0bd', legs: '#4a3d2e', hat: 'wide', rolled: true, beard: true, reach: lane1.group.localToWorld(lane1.muzzle.clone()) });
    a.block(-0.15, 13.4, 0.3);
    const lane2 = horse(a, { name: 'back:bay-ridden-away', at: [-0.6, 17.2], heading: -Math.PI / 2 - 0.08, coat: '#4a3020', points: '#21160f', mane: '#1a120c', neck: 0.55, stride: [0.12, -0.12, -0.1, 0.12], tail: 'hang' });
    back.add(lane2.group);
    buildPerson(a, { name: 'back:rider', at: [0.1, 0], heading: 0, pose: 'ride', seat: 1.55, top: '#38332c', legs: '#2f2a24', hat: 'top', coat: '#38332c' }, lane2.group);

    // hay cart beyond the verge fence, its fallen hay
    hayCart(a, -5.6, 8.2, -Math.PI / 2 + 0.35);
    a.block(-5.6, 8.2, 1.6);
    // spectators beyond the plane trees behind the rail
    for (const [x, z, c, hat] of [
      [7.6, 15.5, '#2b2824', 'top'],
      [8.4, 17.1, '#cfc8b5', 'wide'],
      [6.8, 18.2, '#4f6f86', 'cap'],
    ] as const) {
      buildPerson(a, { name: 'back:onlooker', at: [x, z], heading: Math.PI + 0.3, pose: 'stand', top: c, legs: '#2f2a24', hat, coat: hat === 'top' ? c : undefined });
    }
    planeTree(a, 'back:plane-1', -9.2, 12.4, 15, '#565c3c');
    planeTree(a, 'back:plane-2', -14.5, 7.6, 14, '#535a3a');
    planeTree(a, 'back:plane-3', 6.8, 21.5, 15, '#59603f');
  }
}

/* ------------------------------------------------------------------ spec */

const spec: AtelierSpec = {
  id: 'horse-fair',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  canopyEdge: true,
  // storm-grey zenith, the pale band over the dome, warm dust light low down
  sky: ['#575a5c', '#b6b2a5', '#cdc5ae'],
  floor: ['#8e7752', '#5a4a34'],
  horizon: HORIZON,
  range: 20,
  depth: 160,
  height,
  bounded,
  // high sun from the right and beyond the horses: shadows fall left and toward us
  cast: [0.55, 0.8, -0.3],
  build,
};

export const createWorld = makeAtelier(spec);
