import * as THREE from 'three';
import { makeAtelier, type AtelierContext } from '../../atelier';
import * as C from './crowd';
import { Bundle, leafTexture, rain, shrub, twistedTree } from './field';
import { bounded, height, KRISHNA_ROCK } from './ground';
import { villager, zebu } from './life';
import { buildCrowdBank, buildGroundRocks, buildKrishnaTop, buildMountain, roofE } from './mountain';
import { fit, groupHidden, rand, seen, type Cover } from './rock';
import * as T from './traces';
import type { Ring } from './traces';
import { buildKrishnaRear } from './krishna';

/**
 * "Krishna Holds Up Mount Govardhan to Shelter the Villagers of Braj", folio from a
 * Harivamsa, Mughal court workshop, ca. 1590–95. The Metropolitan Museum of Art, 28.63.1.
 *
 * Camera solved from the folio: 44° vertical field, eye 1.60 m, painted horizon at
 * v = 0.84 (Krishna's feet), so the painter looks up 15.4° at Krishna on his rock 9.3 m
 * ahead. Krishna stands 2.0 m to the crown and his raised hand reaches 3.85 m, just
 * under the rim at 4.0 m. The miniature keeps every row of villagers the same size, so
 * the crowd stands on a terraced hillside, each lower row nearer and lower (ground.ts).
 *
 * The mountain is one rigid horseshoe (mountain.ts): the painted face is its front lobe,
 * its two arms pass just outside the frame's edges and close over the painter in a
 * roof whose front edge is kept above the frame's top ray, so the storm sky at the top
 * of the folio is a real gap. Behind the painter the shelter opens onto a rainy field
 * with grazing cattle. A stair climbs to a rock lookout at the rim.
 */

const DEG = Math.PI / 180;
const FOV = 44;
const HORIZON = 0.84;
const EYE = 1.6;
const PITCH = Math.atan((2 * HORIZON - 1) * Math.tan((FOV * DEG) / 2)) / DEG;

type Shape = 'rounded' | 'hard' | 'cloth' | 'foliage';
interface Painted {
  name: string;
  ring: Ring;
  depth: number;
  thickness: number;
  color: string;
  shape: Shape;
  base: boolean;
  relief?: number;
}
const P = (name: string, ring: Ring, depth: number, thickness: number, color: string, shape: Shape, base = false, relief?: number): Painted => ({ name, ring, depth, thickness, color, shape, base, relief });

/** the mountain in paint: two near arms, the rim band, the receding face, the crest */
const MOUNTAIN: Painted[] = [
  P('mountain:left-arm', T.M_LEFT, 6.6, 2.4, '#a5948a', 'rounded', false, 0.3),
  P('mountain:right-arm', T.M_RIGHT, 7.0, 2.4, '#9c8f8c', 'rounded', false, 0.3),
  P('mountain:rim', T.M_RIM, 9.4, 2.6, '#a39585', 'rounded', false, 0.3),
  P('mountain:face', T.M_MID, 12.5, 3.2, '#9d8e84', 'rounded', false, 0.3),
  P('mountain:crest', T.M_TOP, 16, 3.6, '#a58f86', 'rounded', false, 0.3),
];

/** trees and animals on the mountain, each standing a little proud of its tier */
const ON_MOUNTAIN: Painted[] = [
  P('crest-tree:left', T.TREE_T1, 7.4, 1.4, '#3f4636', 'foliage'),
  P('crest-tree:centre', T.TREE_T2, 14.8, 1.8, '#3b4234', 'foliage'),
  P('crest-tree:willow', T.TREE_T3, 17.2, 2.0, '#4a5040', 'foliage'),
  P('crest-tree:right', T.TREE_T4, 7.6, 1.5, '#7c7a46', 'foliage'),
  P('crest-tree:bush', T.TREE_T5, 14.85, 0.6, '#5c6040', 'foliage'),
  P('face-tree:green', T.TREE_A, 11.4, 1.0, '#6d7a4c', 'foliage'),
  P('face-tree:left', T.TREE_B, 11.4, 1.4, '#3c4334', 'foliage'),
  P('face-tree:centre', T.TREE_C, 11.4, 1.4, '#3c4334', 'foliage'),
  P('face-tree:great', T.TREE_D, 11.4, 1.8, '#373e31', 'foliage'),
  P('face-tree:bush', T.TREE_E, 6.2, 0.8, '#3f4a34', 'foliage'),
  P('animals:ibex', T.IBEX, 11.4, 0.5, '#b48d65', 'rounded'),
  P('animals:deer', T.DEER_PAIR, 14.8, 0.45, '#c09a72', 'rounded'),
  P('animals:stag', T.DEER_RIGHT, 11.45, 0.4, '#b89270', 'rounded'),
  P('animals:rams', T.RAMS, 8.55, 0.45, '#c4a684', 'rounded'),
  P('animals:goat', T.GOAT, 6.2, 0.4, '#d2c8bb', 'rounded'),
  P('animals:leopard', T.LEOPARD, 6.2, 0.35, '#d8cfc0', 'rounded'),
  P('animals:white-ox', T.WHITE_OX, 6.2, 0.5, '#e0d8cc', 'rounded'),
];

/** Krishna, the stone lip, the tree and the people and cattle of Braj */
const BRAJ: Painted[] = [
  P('krishna', T.KRISHNA, 9.3, 0.5, '#d6a23a', 'cloth', true, 0.45),
  P('krishna:lip', T.LEDGE, 8.25, 0.6, '#9c928a', 'hard', true),
  P('left-tree', T.LEFT_TREE, 10.6, 2.0, '#5f7440', 'foliage'),
  P('herdsmen', T.HERDSMEN, 7.9, 0.55, '#c4a8b0', 'cloth', true),
  P('left-cattle', T.LEFT_CATTLE, 7.5, 0.6, '#7f6a5e', 'rounded', true),
  P('mothers', T.MOTHERS, 7.0, 0.5, '#d8c7a8', 'cloth', true),
  P('elders', T.ELDERS, 7.3, 0.55, '#8a7d78', 'cloth', true),
  P('sages', T.SAGES, 6.9, 0.55, '#b89276', 'cloth', true),
  P('left-herd', T.LEFT_HERD, 6.5, 0.55, '#8e8a84', 'rounded', true),
  P('front-men', T.FRONT_MEN, 5.9, 0.6, '#a08a76', 'cloth', true),
  P('seated-boy', T.SEATED_BOY, 6.3, 0.5, '#c6aa90', 'cloth', true),
  P('centre-herd', T.CENTRE_HERD, 7.6, 0.6, '#9a8d86', 'rounded', true),
  P('white-cow', T.WHITE_COW, 7.0, 0.7, '#dcd5c8', 'rounded', true),
  // the right crowd, one relief per person (crowd.ts): the union is the old traced group
  ...[...C.NEAR_TRIO, ...C.RIGHT_MEN].map((q) => P(q.name, q.ring, q.depth, 0.62, q.color, 'cloth', true)),
  P('right-cattle', T.RIGHT_CATTLE, 9.0, 0.6, '#8e7a6a', 'rounded', true),
  ...C.RIGHT_SEATED.map((q) => P(q.name, q.ring, q.depth, 0.6, q.color, 'cloth', true)),
  P('bottom-men', T.BOTTOM_MEN, 5.8, 0.5, '#c9b9a8', 'cloth', true),
  P('bottom-cattle', T.BOTTOM_CATTLE, 6.2, 0.6, '#6e665e', 'rounded', true),
];

/**
 * Hidden bodies behind the painted crowd and herds: [u, v, extra depth, rx, ry, rz, colour].
 * Each is shrunk until the painter sees it only through its own figure's outline, so the
 * opening is unchanged while from the side the rows have backs, barrels and shoulders.
 */
const BODIES: Record<string, Array<[number, number, number, number, number, number, string]>> = {
  krishna: [
    [0.535, 0.655, 0.16, 0.2, 0.3, 0.14, '#2f3c6e'],
    [0.54, 0.76, 0.16, 0.26, 0.34, 0.2, '#d89a2a'],
  ],
  'white-cow': [[0.56, 0.985, 0.42, 0.55, 0.3, 0.34, '#ddd6ca']],
  'centre-herd': [
    [0.5, 0.94, 0.5, 0.45, 0.3, 0.55, '#8c8f94'],
    [0.62, 0.948, 0.5, 0.4, 0.3, 0.5, '#8a5a44'],
  ],
  'left-herd': [
    [0.15, 0.91, 0.5, 0.4, 0.3, 0.55, '#cfc8bc'],
    [0.3, 0.9, 0.5, 0.45, 0.32, 0.6, '#3e3c3a'],
  ],
  // (entries at u = 0 carry the figures cut by the frame's left edge on past it, in the round)
  'left-cattle': [
    [0.07, 0.705, 0.5, 0.35, 0.3, 0.6, '#7d6a8a'],
    [0.0, 0.7, 0.4, 0.33, 0.28, 0.5, '#6f6680'],
  ],
  'bottom-cattle': [[0.93, 0.965, 0.4, 0.4, 0.3, 0.5, '#5a544e']],
  'right-cattle': [
    [0.94, 0.67, 0.45, 0.35, 0.28, 0.5, '#9a7a62'],
    [1.0, 0.675, 0.4, 0.33, 0.27, 0.45, '#8e7a6a'],
  ],
  'front-men': [
    [0.05, 0.975, 0.3, 0.2, 0.3, 0.2, '#e6dccd'],
    [0.0, 0.97, 0.22, 0.19, 0.28, 0.19, '#e6dccd'],
    [0.1, 0.97, 0.3, 0.2, 0.3, 0.2, '#3a3e48'],
    [0.17, 0.975, 0.3, 0.2, 0.3, 0.2, '#6d8296'],
    [0.29, 0.965, 0.3, 0.22, 0.3, 0.22, '#c8b49a'],
  ],
  herdsmen: [
    [0.05, 0.635, 0.3, 0.22, 0.34, 0.2, '#d6a3ad'],
    [0.0, 0.625, 0.22, 0.2, 0.32, 0.19, '#d6a3ad'],
    [0.13, 0.63, 0.3, 0.22, 0.34, 0.2, '#efe6da'],
  ],
  mothers: [
    [0.03, 0.8, 0.3, 0.18, 0.34, 0.18, '#e9dfcf'],
    [0.0, 0.79, 0.22, 0.18, 0.32, 0.18, '#d8a03a'],
  ],
  elders: [
    [0.11, 0.78, 0.3, 0.2, 0.34, 0.2, '#2c3550'],
    [0.18, 0.81, 0.3, 0.15, 0.3, 0.15, '#e9e2d6'],
  ],
  sages: [
    [0.25, 0.78, 0.3, 0.22, 0.36, 0.2, '#5a5560'],
    [0.31, 0.8, 0.3, 0.22, 0.36, 0.2, '#d8a088'],
  ],
  // the right crowd, a body (and head) behind each person's own relief
  'near-trio:orange': [[0.665, 0.875, 0.26, 0.2, 0.4, 0.19, '#d4692a']],
  'near-trio:green': [[0.712, 0.885, 0.26, 0.17, 0.38, 0.17, '#e0b13c']],
  'near-trio:brown': [[0.775, 0.895, 0.26, 0.21, 0.4, 0.2, '#6a3a24']],
  'right-men:praying': [
    [0.755, 0.755, 0.26, 0.19, 0.34, 0.19, '#ece4d6'],
    [0.775, 0.69, 0.32, 0.17, 0.26, 0.17, '#4d6fa0'],
  ],
  'right-men:elder': [[0.815, 0.77, 0.26, 0.2, 0.38, 0.2, '#d9762c']],
  'right-men:ascetic': [[0.88, 0.79, 0.26, 0.16, 0.38, 0.16, '#c49a78']],
  'right-men:pink': [[0.927, 0.79, 0.26, 0.15, 0.36, 0.15, '#d7a6a4']],
  'right-men:blue': [
    [0.972, 0.785, 0.26, 0.19, 0.34, 0.19, '#4d6fa0'],
    // past the frame's edge: the rest of the blue-shirted man and the boy below him, in the round
    [1.0, 0.775, 0.22, 0.2, 0.32, 0.19, '#4d6fa0'],
    [1.0, 0.865, 0.2, 0.15, 0.2, 0.15, '#5f7d48'],
  ],
  'right-seated:basket': [
    [0.765, 0.565, 0.26, 0.24, 0.17, 0.22, '#b6402c'],
    [0.715, 0.6, 0.22, 0.13, 0.17, 0.13, '#8a5a40'],
  ],
  'right-seated:green': [[0.835, 0.605, 0.26, 0.24, 0.26, 0.24, '#4f8a55']],
  'right-seated:blue': [
    [0.94, 0.57, 0.26, 0.22, 0.24, 0.22, '#5d87a8'],
    [1.0, 0.55, 0.22, 0.19, 0.22, 0.19, '#5d87a8'],
    [1.0, 0.61, 0.22, 0.19, 0.2, 0.19, '#efe6da'],
  ],
  'seated-boy': [[0.4, 0.95, 0.25, 0.16, 0.22, 0.16, '#c9a07e']],
};

/* ------------------------------------------------------------------ build */

function build(a: AtelierContext): void {
  const groups: Record<string, THREE.Group> = {};
  const relief = (p: Painted) => {
    const g = a.relief({ name: p.name, outline: p.ring, depth: p.depth, thickness: p.thickness, color: p.color, shape: p.shape, base: p.base, relief: p.relief });
    groups[p.name] = g;
    return g;
  };
  for (const p of [...MOUNTAIN, ...ON_MOUNTAIN, ...BRAJ]) {
    const g = relief(p);
    // the folio's own line work behind every relief, so abutting edges never crack open
    C.underlay(a, p.name, p.ring, p.depth + 0.012, 4, g);
  }
  const coverOf = (list: Painted[]): Cover[] => list.map((p) => ({ ring: p.ring, depth: p.depth }));
  const faceCovers = coverOf([...MOUNTAIN, ...ON_MOUNTAIN]);
  const brajCovers = coverOf(BRAJ.filter((p) => p.name !== 'left-tree'));
  const allCovers = coverOf([...MOUNTAIN, ...ON_MOUNTAIN, ...BRAJ]);

  /* ----- hidden bodies: the crowd and herds in the round behind their paint ----- */
  for (const [name, list] of Object.entries(BODIES)) {
    const p = BRAJ.find((q) => q.name === name);
    const g = groups[name];
    // Krishna's back is the sculpted mantle in krishna.ts, not these loose blobs
    if (!p || !g || name === 'krishna') continue;
    const own: Cover[] = [{ ring: p.ring, depth: p.depth }];
    list.forEach(([u, v, dd, rx, ry, rz, color], i) => {
      const c = a.pixel(u, Math.min(v, 0.995), p.depth + dd);
      const l = fit(a, { c: [c.x, c.y, c.z], r: [rx, ry, rz], color }, own, 0.02);
      if (l) a.ellipsoid(`${name}:body-${i}`, l.c, l.r, color, g);
      // a head above each person's body (not for the herds), if the painted figure hides it
      if (l && rx < 0.25 && !name.includes('herd') && !name.includes('cattle') && name !== 'krishna') {
        const h = fit(a, { c: [l.c[0], l.c[1] + l.r[1] + 0.12, l.c[2] - 0.05], r: [0.1, 0.12, 0.1], color: '#9a6b4b' }, own, 0.02);
        if (h) a.ellipsoid(`${name}:head-${i}`, h.c, h.r, '#9a6b4b', g);
      }
    });
  }

  /* ----- Krishna: raised arm in the round, the staff, the knob his fingers hold ----- */
  const kg = groups['krishna'];
  const shoulder = a.pixel(0.577, 0.607, 9.42);
  const elbow = a.pixel(0.588, 0.578, 9.42);
  const wrist = a.pixel(0.59, 0.552, 9.38);
  const skin = '#2e3a6c';
  a.limb('krishna:upper-arm', [shoulder.x, shoulder.y, shoulder.z], [elbow.x, elbow.y, elbow.z], 0.065, 0.055, skin, kg);
  a.limb('krishna:forearm', [elbow.x, elbow.y, elbow.z], [wrist.x, wrist.y, wrist.z], 0.055, 0.045, skin, kg);
  a.ellipsoid('krishna:crown', [a.pixel(0.53, 0.575, 9.45).x, a.pixel(0.53, 0.575, 9.45).y, -9.45], [0.11, 0.06, 0.1], '#c9a23c', kg);
  // the red staff, as painted from his lowered hand to the lower right
  const s0 = a.pixel(0.555, 0.688, 9.2);
  const s1 = a.pixel(0.662, 0.845, 9.05);
  a.limb('krishna:staff', [s0.x, s0.y, s0.z], [s1.x, s1.y, s1.z], 0.016, 0.014, '#b4432c', kg);
  a.erase([[0.553, 0.684], [0.559, 0.684], [0.666, 0.846], [0.658, 0.848]], 3);

  /* ----- Krishna from behind: one sculpted back from nape to hem, with head, hair and arm (krishna.ts) ----- */
  buildKrishnaRear(a, a.group('krishna:rear'));

  const mountain = buildMountain(a, [...faceCovers, { ring: T.KRISHNA, depth: 9.3 }]);
  buildGroundRocks(a, brajCovers);
  buildKrishnaTop(a, allCovers);
  buildCrowdBank(a, allCovers);
  a.block(KRISHNA_ROCK.x, KRISHNA_ROCK.z, KRISHNA_ROCK.r * 0.8);

  /* ----- the right crowd goes on past the frame's edge: modelled people on the same rows ----- */
  // each is slid outward (+x) until the painter cannot see any of it
  const beyond = a.group('crowd:beyond-frame');
  const toKrishna = (x: number, z: number) => Math.atan2(-(KRISHNA_ROCK.z - z), KRISHNA_ROCK.x - x);
  const place = (make: (x: number, z: number) => THREE.Group, x: number, z: number) => {
    for (let k = 0; k < 14; k++) {
      const gx = x + k * 0.08;
      const g = make(gx, z);
      if (groupHidden(a, g, allCovers, 0.05, 2)) return g;
      g.removeFromParent();
    }
    return null;
  };
  // standing men beside the blue-shirted man and the ascetic, hands raised in wonder
  place((x, z) => villager(a, 'beyond:man-blue', { at: [x, z], yaw: toKrishna(x, z), pose: 'stand', robe: '#4d6fa0', turban: '#efe8dc', beard: '#2f2a26', sash: '#e7dcc4', arms: 'pray' }, beyond), 2.75, -8.45);
  place((x, z) => villager(a, 'beyond:man-white', { at: [x, z], yaw: toKrishna(x, z) + 0.15, pose: 'stand', robe: '#ece4d6', turban: '#d98a2a', sash: '#c8623a', arms: 'raise', look: 0.2 }, beyond), 3.05, -8.0);
  place((x, z) => villager(a, 'beyond:boy-pink', { at: [x, z], yaw: toKrishna(x, z) - 0.2, pose: 'stand', robe: '#d7a6a4', bare: true, skin: '#a8714c', scale: 0.78 }, beyond), 2.65, -7.75);
  // a cow of the right herd, head toward Krishna, on the cattle step
  place((x, z) => zebu(a, 'beyond:cow', { at: [x, z], yaw: toKrishna(x, z), pose: 'stand', coat: '#9a7a62', dark: '#4a3a30', scale: 0.85 }, beyond), 3.2, -9.05);
  // the seated people under the rim continue along the ledge
  place((x, z) => villager(a, 'beyond:woman-blue', { at: [x, z], yaw: toKrishna(x, z), pose: 'knees', robe: '#9c3a32', shawl: '#5d87a8', veil: true, skin: '#b07a55' }, beyond), 2.95, -9.85);
  place((x, z) => villager(a, 'beyond:elder', { at: [x, z], yaw: toKrishna(x, z) + 0.2, pose: 'seated', robe: '#efe7d8', turban: '#f2ece0', beard: '#d8d2c8', arms: 'pray' }, beyond), 3.1, -10.55);
  place((x, z) => villager(a, 'beyond:youth-green', { at: [x, z], yaw: toKrishna(x, z) - 0.25, pose: 'seated', robe: '#4f8a55', shawl: '#e9dfcf', arms: 'chin', skin: '#a8714c', scale: 0.88 }, beyond), 2.7, -10.75);

  /* ----- the left tree's crown in the round: leaf clusters behind its painted crown ----- */
  const ltCovers: Cover[] = [...brajCovers, { ring: T.LEFT_TREE, depth: 10.6 }];
  const crown = new Bundle(a, 'left-tree:crown');
  const lr = rand(515);
  // (behind its paint; and below and beside it wherever the people in front hide them)
  for (let i = 0; i < 320; i++) {
    const u = 0.13 + lr() * 0.3;
    const v = 0.53 + lr() * 0.27;
    const c = a.pixel(u, v, (v > 0.72 || u < 0.18 ? 9.7 : 10.85) + lr() * 1.4);
    const l = fit(a, { c: [c.x, c.y, c.z], r: [0.34, 0.28, 0.34], color: '#5f7440' }, ltCovers, 0.04);
    if (!l) continue;
    const [lt, dp] = lr() < 0.5 ? ['#9fb66a', '#56703c'] : ['#afc176', '#5f7a44'];
    crown.cluster(l.c, l.r[0] * 0.86, lt, dp, lr, 0.8);
  }
  crown.build(groups['left-tree'], THREE.FrontSide, leafTexture());

  /* ----- the left tree's twin trunks down to its bank, boughs into the crown ----- */
  const lt = groups['left-tree'];
  for (const [u, du] of [[0.292, -0.01], [0.326, 0.012]] as const) {
    const fork = a.pixel(u, 0.618, 10.6);
    const foot = a.pixel(u + du, 0.8, 10.75);
    const base = [foot.x, a.ground(foot.x, foot.z) - 0.1, foot.z] as [number, number, number];
    // slim, pinkish trunks as painted, flaring at the root, forking into boughs inside the crown
    a.limb('left-tree:trunk', base, [fork.x, fork.y, fork.z], 0.085, 0.05, '#86604c', lt);
    for (let k = 0; k < 3; k++) {
      const t = (k / 3) * Math.PI * 2 + u * 9;
      a.limb('left-tree:root', [base[0], base[1] + 0.35, base[2]], [base[0] + Math.cos(t) * 0.24, base[1] + 0.05, base[2] + Math.sin(t) * 0.24], 0.06, 0.02, '#7a5644', lt);
    }
    for (const [bu, bv] of [[u - 0.04, 0.57], [u + 0.03, 0.56], [u - 0.01, 0.545]] as const) {
      const b = a.pixel(bu, bv, 10.9);
      a.limb('left-tree:bough', [fork.x, fork.y, fork.z], [b.x, b.y, b.z], 0.045, 0.018, '#86604c', lt);
    }
    a.block(foot.x, foot.z, 0.16);
  }
  // trunks of the crest trees, running down into the rock — only as far as the painter
  // cannot see them (the painted trunks are in the tree reliefs; these give them body off-axis)
  const trunkHidden = (p: THREE.Vector3, q: THREE.Vector3, r0: number, r1: number) => {
    const s = new THREE.Vector3();
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const r = r0 + (r1 - r0) * t;
      for (const [dx, dy, dz] of [[r, 0, 0], [-r, 0, 0], [0, 0, r], [0, 0, -r], [0, r, 0], [0, -r, 0]]) {
        s.lerpVectors(p, q, t).add(new THREE.Vector3(dx, dy, dz));
        if (seen(a, s, faceCovers, 0.02)) return false;
      }
    }
    return true;
  };
  for (const [name, u, v0, v1, d] of [
    ['crest-tree:centre', 0.43, 0.06, 0.16, 15.6],
    ['crest-tree:willow', 0.735, 0.05, 0.13, 17.4],
    ['crest-tree:left', 0.15, 0.08, 0.16, 7.6],
    ['crest-tree:right', 0.895, 0.08, 0.17, 7.8],
  ] as const) {
    const top = a.pixel(u, v0, d);
    for (let k = 0; k < 10; k++) {
      // shorten from the foot and thin until the whole limb is behind paint
      const vb = v1 - ((v1 - v0) * k) / 12;
      const foot = a.pixel(u, vb, d);
      const r0 = 0.12 * (1 - k * 0.06);
      if (trunkHidden(foot, top, r0, 0.06)) {
        a.limb(`${name}:trunk`, [foot.x, foot.y, foot.z], [top.x, top.y, top.z], r0, 0.06, '#5a4636', groups[name]);
        break;
      }
    }
  }

  /* ----- anchors on their own objects ----- */
  a.mark('krishna', kg, a.pixel(0.5384, 0.6079, 9.3));
  a.mark('hand', mountain.knob, a.pixel(0.5616, 0.5442, 9.3));
  a.mark('peak', groups['mountain:crest'], a.pixel(0.5973, 0.0897, 16));
  a.mark('cattle', groups['white-cow'], a.pixel(0.6027, 0.9618, 7.0));
  a.mark('villager', groups['near-trio:green'], a.pixel(0.7, 0.8606, 7.8));

  /* ----- behind: the huddled herd under the rim, two cows grazing in the rain ----- */
  const herd = a.group('herd:under-rim');
  zebu(a, 'herd:white-bull', { at: [-1.4, 5.3], yaw: 0.25, pose: 'lie', coat: '#e7e1d5', dark: '#5b524a', turn: 0.6 }, herd);
  zebu(a, 'herd:fawn-calf', { at: [0.1, 5.9], yaw: Math.PI + 0.4, pose: 'lie', coat: '#c79a6c', scale: 0.72, turn: -0.4 }, herd);
  zebu(a, 'herd:fawn-cow', { at: [-2.4, 3.9], yaw: -Math.PI / 2 + 0.15, pose: 'stand', coat: '#c2925e' }, herd);
  zebu(a, 'herd:spotted-calf', { at: [-3.4, 4.9], yaw: -Math.PI / 2 - 0.3, pose: 'stand', coat: '#e4dccd', patches: '#9a6a48', scale: 0.7 }, herd);
  zebu(a, 'herd:buffalo', { at: [-3.9, 6.3], yaw: -Math.PI / 2 + 0.5, pose: 'stand', coat: '#575a5e', dark: '#2e2e2e', scale: 1.05 }, herd);
  villager(a, 'herd:cowherd', { at: [-4.6, 3.6], yaw: -Math.PI / 2, pose: 'stand', robe: '#e8dfcf', shawl: '#c8623a', sash: '#d98a2a', turban: '#d98a2a', beard: '#3a3430', staff: true }, herd);
  const out = a.group('herd:in-the-rain');
  zebu(a, 'rain:white-cow', { at: [2.8, 9.8], yaw: Math.PI - 0.2, pose: 'graze', coat: '#ece6da' }, out);
  zebu(a, 'rain:fawn-cow', { at: [-1.4, 11.2], yaw: 0.3, pose: 'graze', coat: '#c9a070' }, out);

  /* ----- left (after the left study): seated villagers under the rock, cows by the tree ----- */
  const left = a.group('left:villagers');
  villager(a, 'left:woman-saffron', { at: [-5.0, -3.4], yaw: Math.PI - 0.3, pose: 'knees', robe: '#c84b3a', shawl: '#e0a42c', veil: true, skin: '#b07a55' }, left);
  villager(a, 'left:elder', { at: [-5.7, -2.5], yaw: Math.PI - 0.1, pose: 'seated', robe: '#ebe3d4', turban: '#f2ece0', beard: '#d8d2c8', praying: true }, left);
  villager(a, 'left:woman-green', { at: [-4.8, -2.1], yaw: Math.PI + 0.3, pose: 'knees', arms: 'chin', robe: '#d6a0a8', shawl: '#5f8a5a', veil: true, skin: '#b07a55' }, left);
  villager(a, 'left:boy', { at: [-5.5, -4.3], yaw: Math.PI + 0.4, pose: 'seated', robe: '#d87a68', bare: true, arms: 'hug', skin: '#a8714c', scale: 0.78 }, left);
  villager(a, 'left:man-orange', { at: [-6.3, -3.6], yaw: Math.PI - 0.5, pose: 'kneel', robe: '#d9822e', turban: '#e3a547', beard: '#2f2a26' }, left);
  zebu(a, 'left:white-cow', { at: [-8.6, 0.4], yaw: Math.PI * 0.55, pose: 'graze', coat: '#e9e3d7' }, left);
  zebu(a, 'left:fawn-cow', { at: [-9.4, -1.9], yaw: Math.PI * 0.9, pose: 'graze', coat: '#c79868' }, left);

  /* ----- right (after the right study): the rock slope of seated villagers, two women in front ----- */
  const right = a.group('right:villagers');
  villager(a, 'right:elder-white', { at: [4.9, -3.6], yaw: 0.2, pose: 'seated', robe: '#efe7d8', sash: '#c8623a', turban: '#f4efe4', beard: '#e0dbd2' }, right);
  villager(a, 'right:man-saffron', { at: [5.6, -2.6], yaw: 0.05, pose: 'seated', robe: '#e2a63a', turban: '#d77a2a', beard: '#2f2a26', praying: true }, right);
  villager(a, 'right:boy', { at: [4.5, -2.4], yaw: -0.1, pose: 'seated', robe: '#efe7d8', bare: true, arms: 'raise', skin: '#a8714c', scale: 0.75 }, right);
  villager(a, 'right:man-pink', { at: [6.1, -1.5], yaw: -0.2, pose: 'seated', robe: '#c98a8e', sash: '#e9dcc0', shawl: '#5d87a8', turban: '#eee6d8', beard: '#2f2a26' }, right);
  villager(a, 'right:woman-blue', { at: [3.9, -0.5], yaw: 0.1, pose: 'knees', robe: '#9c3a32', shawl: '#2f3d6a', veil: true, skin: '#b07a55' }, right);
  villager(a, 'right:woman-cream', { at: [4.5, 0.55], yaw: -0.15, pose: 'knees', arms: 'chin', look: 0.35, robe: '#5f7d48', shawl: '#ece2c8', veil: true, skin: '#b07a55' }, right);
  zebu(a, 'right:white-cow', { at: [10.0, 1.6], yaw: Math.PI * 0.95, pose: 'graze', coat: '#ebe5d9' }, right);
  zebu(a, 'right:fawn-cow', { at: [10.9, 3.4], yaw: Math.PI * 1.1, pose: 'stand', coat: '#cfa577' }, right);

  /* ----- trees, shrubs and flowers, rain ----- */
  twistedTree(a, 'tree:left-rim', -7.6, 2.7, 7.2, 0.6, 31);
  twistedTree(a, 'tree:back-left', -6.6, 8.6, 6.4, 1.8, 57);
  for (const [x, z, h] of [[-13, 19, 6.5], [7, 22, 7], [15, 15, 6], [-19, 9, 7.5], [17, -6, 6.5], [-17, -9, 7], [12, 26, 8], [-6, 26, 7.5]] as const) {
    a.tree(`tree:field-${x}-${z}`, x, z, h, '#5f7a3e', 'broadleaf');
  }
  const flowers = new Bundle(a, 'flowers');
  const fr = rand(73);
  const beds: Array<[number, number, number, number]> = [
    [5.0, -1.0, 1.6, 9], [6.0, -3.4, 1.0, 5], [5.8, 6.4, 1.2, 6], [3.0, 6.6, 0.8, 4], [-5.4, 6.0, 1.0, 5], [-8.0, 4.0, 1.4, 6],
    [-8.6, -4.6, 1.0, 5], [-6.8, -5.8, 0.9, 4], [7.4, -3.6, 1.0, 4], [1.2, 8.4, 1.4, 6], [-3.8, 8.4, 1.2, 5], [8.6, 7.0, 1.2, 5],
    [-10.8, 0.0, 1.4, 5], [11.6, -0.8, 1.2, 4], [4.6, 3.4, 0.6, 3],
  ];
  for (const [cx, cz, rr, n] of beds) {
    for (let i = 0; i < n; i++) {
      const x = cx + (fr() - 0.5) * rr * 2;
      const z = cz + (fr() - 0.5) * rr * 2;
      shrub(flowers, x, a.ground(x, z), z, 0.4 + fr() * 0.35, fr);
    }
  }
  flowers.build(a.scene);
  rain(a, (x, z) => roofE(x, z) < 1.04 || (Math.abs(x) < 7.5 && z < -2.5 && z > -24));

  /* ----- light: the rain-lit field bounces into the grotto (no shadows), so the underside reads in its colours ----- */
  const bounce = new THREE.DirectionalLight('#dcd3c4', 0.95);
  bounce.name = 'govardhan:bounce';
  bounce.position.set(4, -20, 9);
  bounce.target.position.set(0, 0, -2);
  a.scene.add(bounce, bounce.target);

  /* ----- worn earth of the two walks ----- */
  a.path('walk:to-shelf', [[-0.6, -1.2], [-2.0, -3.4], [-3.05, -5.4], [-3.15, -7.6], [-2.6, -9.1]], 0.8, '#5b5a48');
  a.path('walk:to-lookout', [[0.5, 1.0], [1.4, 2.2], [2.45, 3.0]], 0.8, '#6a6450');
}

export const createWorld = makeAtelier({
  id: 'govardhan',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  sky: ['#4b4d4d', '#70736e', '#5a5f55'],
  floor: ['#4c5240', '#2f3429'],
  horizon: HORIZON,
  range: 14.5,
  depth: 44,
  height,
  bounded,
  cast: [-0.45, 0.82, -0.35],
  build,
});
