import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { BRASS, IRON, type Studio } from './booth';
import { frameMap, gasShade, tube, type V3 } from './paint';
import { dressMaterial, type CrowdVariant } from './crowd';
import { D, STAGE } from './plan';
import { BAND, BOY, CANE, CLOWN, CROWD, RINGMASTER, SLIDE, TROMBONIST, type FigureTrace, type UV } from './traces';

/* ------------------------------------------------------------ a modelled person */

export type Hat = 'bowler' | 'top' | 'flat' | 'cap' | 'bonnet' | 'cone' | 'none';

export interface PersonOpts {
  /** standing height without hat */
  h?: number;
  hat?: Hat;
  coat: string;
  trousers?: string;
  skin?: string;
  hair?: string;
  hatColor?: string;
  /** a long skirt instead of trousers and coat-tails */
  skirt?: boolean;
  /** yaw: 0 faces -Z (toward the booth), PI faces the painter */
  facing?: number;
  /** half width of the shoulders */
  width?: number;
  /** body only below this world height (the rest is a painted relief) */
  below?: number;
  /** arm pose: hands at sides, in pockets/behind back, or one raised (holding a cane) */
  arms?: 'down' | 'back' | 'cane';
  /** scale of head and hat about the neck (to fit a painted silhouette) */
  headScale?: number;
  /** forward bend of the upper body at the hips, radians */
  bow?: number;
}

/** Coat or dress as a lathe of measured radii (fractions of height), flattened front to back. */
function garment(points: [number, number][], h: number, cut: number | undefined, mat: THREE.Material): THREE.Mesh | null {
  let pts = points.map(([r, y]) => new THREE.Vector2(r * h, y * h));
  if (cut !== undefined) {
    const out: THREE.Vector2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p.y <= cut) out.push(p);
      else {
        const q = pts[i - 1];
        if (q && q.y < cut) out.push(new THREE.Vector2(q.x + ((p.x - q.x) * (cut - q.y)) / (p.y - q.y), cut));
        out.push(new THREE.Vector2(0, cut));
        break;
      }
    }
    pts = out;
  }
  if (pts.length < 2) return null;
  const g = new THREE.LatheGeometry(pts, 18);
  const m = new THREE.Mesh(g, mat);
  m.scale.z = 0.68;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** gaslight value: the modelled colours lifted a little toward the warm violet of the lit night air */
const GAS_AIR = new THREE.Color('#7a6680');
function gas(c: string, k = 0.2): string {
  return '#' + new THREE.Color(c).lerp(GAS_AIR, k).getHexString();
}

/* a person's many small parts (joints, features, boots) share one low-poly sphere */
const PART = new THREE.SphereGeometry(1, 10, 7);
function part(s: Studio, name: string, c: V3, r: V3, color: string, parent: THREE.Object3D): THREE.Mesh {
  const m = new THREE.Mesh(PART, s.mat(color));
  m.name = name;
  m.position.set(...c);
  m.scale.set(...r);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function hashName(n: string): number {
  let h = 7;
  for (let i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0;
  return (h % 1000) / 1000;
}

export function person(s: Studio, name: string, x: number, z: number, groundY: number, o: PersonOpts): THREE.Group {
  const a = s.a;
  const E = (n: string, c: V3, r: V3, color: string, parent: THREE.Object3D) => part(s, n, c, r, color, parent);
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, groundY, z);
  g.rotation.y = o.facing ?? 0;
  a.scene.add(g);
  const h = o.h ?? 1.72;
  const w = (o.width ?? 0.21) / 0.21;
  const cut = o.below !== undefined ? o.below - groundY : undefined;
  const coatC = gas(o.coat);
  const trousers = gas(o.trousers ?? '#23223a');
  const skin = o.skin ?? '#a87c68';
  const boot = '#3a2c34';
  const hash = hashName(name);
  // the baked MakeHuman figure, when its asset loaded (bowing and cut-off figures keep the jointed kit)
  const crowd = s.crowd && !o.bow && cut === undefined ? s.crowd : null;
  if (crowd) {
    const variant: CrowdVariant = o.skirt ? 'woman' : o.arms === 'back' ? 'man-back' : 'man';
    const mat = dressMaterial(crowd, {
      coat: coatC,
      legs: o.skirt ? coatC : trousers,
      skin,
      hair: o.hair ?? (o.skirt ? '#3a2420' : '#2e221e'),
      moustache: !o.skirt && hash > 0.45,
    });
    const body = new THREE.Mesh(crowd.body[variant], mat);
    body.name = `${name}:figure`;
    // shoulders sized to the painted silhouette (the baked man is 0.2 h across at the shoulder)
    body.scale.set(h * w * (o.skirt ? 1.05 : 1.0), h, h);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    if (o.arms === 'cane') a.limb(`${name}:cane`, [0.13 * w * h, 0.42 * h, 0.06 * h], [0.2 * w * h, 0.0, 0.1 * h], 0.01, 0.008, '#5a4434', g);
  }
  // legs: thigh, knee, shin and laced boots with heel and toe cap (hidden under a skirt)
  if (!o.skirt && !crowd) {
    for (const sx of [-1, 1]) {
      const hipY = Math.min(0.5 * h, cut ?? 1e9);
      const kneeY = Math.min(0.27 * h, hipY);
      const hip: V3 = [sx * 0.078 * w, hipY, 0];
      const knee: V3 = [sx * 0.082 * w, kneeY, -0.025];
      const ankle: V3 = [sx * 0.078 * w, 0.1, 0.0];
      if (hipY > kneeY + 0.01) {
        a.limb(`${name}:thigh`, hip, knee, 0.072, 0.058, trousers, g);
        E(`${name}:knee`, knee, [0.058, 0.058, 0.058], trousers, g);
      }
      a.limb(`${name}:shin`, knee, ankle, 0.056, 0.046, trousers, g);
      a.limb(`${name}:boot-shaft`, [ankle[0], 0.03, 0.005], [ankle[0], 0.14, 0.0], 0.05, 0.048, boot, g);
      E(`${name}:boot`, [ankle[0], 0.04, -0.055], [0.052, 0.04, 0.12], boot, g);
      E(`${name}:toe`, [ankle[0], 0.035, -0.15], [0.046, 0.032, 0.045], '#4a3a40', g);
      a.box(`${name}:heel`, [ankle[0], 0.02, 0.035], [0.075, 0.04, 0.07], '#241c24', g);
    }
  }
  const coat = o.skirt
    ? [[0.0, 0.0], [0.2, 0.0], [0.17, 0.2], [0.11, 0.55], [0.095, 0.62], [0.115, 0.74], [0.11, 0.8], [0.06, 0.83], [0.0, 0.83]]
    : [[0.0, 0.4], [0.135, 0.4], [0.125, 0.55], [0.112, 0.62], [0.125, 0.74], [0.118, 0.8], [0.06, 0.835], [0.0, 0.835]];
  // the upper body bends at the hips (a bow); its parts live in a group pivoted there
  const pivot = 0.5 * h;
  const up = new THREE.Group();
  up.name = `${name}:upper`;
  up.position.y = pivot;
  up.rotation.x = -(o.bow ?? 0);
  g.add(up);
  const u = new THREE.Group();
  u.position.y = -pivot;
  up.add(u);
  const body = crowd
    ? null
    : garment(
        coat.map(([r, y]) => [r * w, y] as [number, number]),
        h,
        cut,
        s.mat(coatC),
      );
  if (body) {
    body.name = `${name}:coat`;
    (o.skirt ? g : u).add(body);
  }
  if (cut === undefined) {
   if (!crowd) {
    E(`${name}:shoulders`, [0, 0.8 * h, 0], [0.2 * w, 0.07, 0.12], coatC, u);
    // arms: upper arm, elbow, forearm, cuff and hand
    const arm = (side: number, elbow: V3, hand: V3) => {
      const sh: V3 = [side * 0.19 * w, 0.8 * h, 0];
      a.limb(`${name}:upper-arm`, sh, elbow, 0.05, 0.044, coatC, u);
      E(`${name}:elbow`, elbow, [0.044, 0.044, 0.044], coatC, u);
      a.limb(`${name}:forearm`, elbow, hand, 0.044, 0.038, coatC, u);
      E(`${name}:cuff`, hand, [0.04, 0.02, 0.04], gas('#c8bcb0', 0.1), u);
      const hd: V3 = [hand[0], hand[1] - 0.05, hand[2]];
      E(`${name}:hand`, hd, [0.032, 0.048, 0.03], skin, u);
    };
    const pose = o.arms ?? 'down';
    if (pose === 'back') {
      arm(-1, [-0.21 * w, 0.62 * h, 0.07], [-0.12 * w, 0.52 * h, 0.13]);
      arm(1, [0.21 * w, 0.62 * h, 0.07], [0.12 * w, 0.52 * h, 0.13]);
    } else {
      arm(-1, [-0.215 * w, 0.63 * h, 0.03], [-0.2 * w, 0.49 * h, -0.03]);
      if (pose === 'cane') {
        arm(1, [0.23 * w, 0.64 * h, -0.02], [0.26 * w, 0.55 * h, -0.12]);
        a.limb(`${name}:cane`, [0.27 * w, 0.52 * h, -0.13], [0.33 * w, 0.0, -0.22], 0.01, 0.008, '#5a4434', g);
      } else {
        arm(1, [0.215 * w, 0.63 * h, 0.03], [0.2 * w, 0.49 * h, -0.03]);
      }
    }
    a.limb(`${name}:neck`, [0, 0.83 * h, 0], [0, 0.88 * h, 0], 0.05, 0.045, skin, u);
    E(`${name}:collar`, [0, 0.835 * h, 0], [0.075, 0.025, 0.07], gas('#c8bcb0', 0.1), u);
   }
    // head and hat in their own group, scaled about the neck
    const k = o.headScale ?? 1;
    const hg = new THREE.Group();
    hg.name = `${name}:head-group`;
    hg.scale.setScalar(k);
    hg.position.set(0, 0.88 * h * (1 - k), 0);
    u.add(hg);
    const hy = 0.93 * h;
    if (crowd) {
      const head = new THREE.Mesh(crowd.head[o.skirt ? 'woman' : 'man'], (g.getObjectByName(`${name}:figure`) as THREE.Mesh).material);
      head.name = `${name}:head`;
      head.scale.setScalar(h);
      head.castShadow = true;
      head.receiveShadow = true;
      hg.add(head);
    } else {
    E(`${name}:head`, [0, hy, 0], [0.08, 0.1, 0.09], skin, hg);
    // the face (toward -Z): jaw, brow, nose, eyes, ears, and a moustache on some of the men
    E(`${name}:jaw`, [0, hy - 0.045, -0.028], [0.06, 0.05, 0.06], skin, hg);
    E(`${name}:brow`, [0, hy + 0.028, -0.07], [0.058, 0.016, 0.022], skin, hg);
    a.limb(`${name}:nose`, [0, hy + 0.018, -0.084], [0, hy - 0.016, -0.104], 0.011, 0.015, skin, hg);
    for (const sx of [-1, 1]) {
      E(`${name}:eye`, [sx * 0.03, hy + 0.01, -0.079], [0.013, 0.009, 0.008], '#3a2a2c', hg);
      E(`${name}:ear`, [sx * 0.08, hy - 0.003, 0.0], [0.012, 0.028, 0.02], skin, hg);
    }
    if (!o.skirt && hash > 0.45) E(`${name}:moustache`, [0, hy - 0.03, -0.088], [0.035, 0.011, 0.014], o.hair ?? '#2e221e', hg);
    E(`${name}:hair`, [0, hy + 0.02, 0.025], [0.084, 0.09, 0.085], o.hair ?? '#2e221e', hg);
    if (o.skirt) E(`${name}:chignon`, [0, hy + 0.01, 0.09], [0.055, 0.05, 0.045], o.hair ?? '#3a2420', hg);
    }
    const hc = gas(o.hatColor ?? '#1d1a28', 0.18);
    const ht = hy + 0.075;
    switch (o.hat ?? 'none') {
      case 'bowler':
        E(`${name}:bowler`, [0, ht + 0.03, 0], [0.095, 0.085, 0.1], hc, hg);
        a.limb(`${name}:brim`, [0, ht - 0.005, 0], [0, ht + 0.01, 0], 0.15, 0.15, hc, hg);
        break;
      case 'top':
        a.limb(`${name}:top-hat`, [0, ht - 0.01, 0], [0, ht + 0.17, 0], 0.088, 0.095, hc, hg);
        a.limb(`${name}:brim`, [0, ht - 0.01, 0], [0, ht + 0.005, 0], 0.15, 0.15, hc, hg);
        a.limb(`${name}:band`, [0, ht + 0.005, 0], [0, ht + 0.03, 0], 0.09, 0.09, gas('#3a2a3a', 0.1), hg);
        break;
      case 'flat':
        a.limb(`${name}:flat-hat`, [0, ht - 0.01, 0], [0, ht + 0.06, 0], 0.1, 0.095, hc, hg);
        a.limb(`${name}:brim`, [0, ht - 0.01, 0], [0, ht + 0.005, 0], 0.19, 0.19, hc, hg);
        E(`${name}:flower`, [0.08, ht + 0.04, 0.03], [0.04, 0.03, 0.04], '#b0503e', hg);
        break;
      case 'cap':
        E(`${name}:cap`, [0, ht + 0.0, -0.01], [0.1, 0.05, 0.11], hc, hg);
        E(`${name}:peak`, [0, ht - 0.02, -0.1], [0.07, 0.012, 0.05], hc, hg);
        break;
      case 'bonnet':
        E(`${name}:bonnet`, [0, ht - 0.01, 0.02], [0.11, 0.085, 0.11], hc, hg);
        E(`${name}:ribbon`, [0, ht - 0.07, 0.07], [0.1, 0.02, 0.04], '#b0503e', hg);
        break;
      case 'cone':
        a.limb(`${name}:cone-hat`, [0, ht - 0.02, 0], [0, ht + 0.42, 0], 0.085, 0.005, hc, hg);
        break;
      default:
        break;
    }
  }
  return g;
}

/* ------------------------------------------------------------ painted figures */

function relief(a: AtelierContext, t: FigureTrace | { name: string; outline: UV[]; depth: number; thickness: number; color: string }): THREE.Group {
  return a.relief({ name: t.name, outline: t.outline, depth: t.depth, thickness: t.thickness, color: t.color, shape: 'rounded' });
}

/** centre and width (metres) of an outline's lowest painted row at its depth */
function footing(a: AtelierContext, outline: UV[], depth: number): { x: number; y: number; z: number; half: number } {
  const vMax = Math.max(...outline.map((p) => p[1]));
  const low = outline.filter((p) => p[1] > vMax - 0.012);
  const u0 = Math.min(...low.map((p) => p[0]));
  const u1 = Math.max(...low.map((p) => p[0]));
  const l = a.pixel(Math.max(0, u0), Math.min(1, vMax), depth);
  const r = a.pixel(Math.min(1, u1), Math.min(1, vMax), depth);
  return { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2, z: -depth, half: Math.abs(r.x - l.x) / 2 };
}

export function buildFigures(s: Studio): void {
  const a = s.a;

  /* ----- the trombonist on his pedestal, with a real trombone ----- */
  const T = D.trombonist;
  const tromb = relief(a, { name: 'trombonist', outline: TROMBONIST, depth: T, thickness: 0.42, color: '#2b2440' });
  a.mark('cone', tromb, a.pixel(0.50119, 0.180018, T));
  // hat cone continues round the back as a real cone, inside the painted silhouette
  {
    const tip = a.pixel(0.501, 0.17, T + 0.08);
    const brim = a.pixel(0.4995, 0.3, T + 0.1);
    a.limb('trombonist:hat-back', [brim.x, brim.y, brim.z], [tip.x, tip.y, tip.z], 0.085, 0.006, '#1e1a34', tromb);
  }
  const horn = new THREE.Group();
  horn.name = 'trombone';
  tromb.add(horn);
  {
    const dS = T - 0.24; // slide hangs in front of the coat
    const top = (u: number) => a.pixel(u, SLIDE.vTop, dS);
    const bend = (u: number) => a.pixel(u, SLIDE.vBend - 0.01, dS);
    const brass = s.mat('#9c7c42');
    const add = (geo: THREE.BufferGeometry, n: string) => {
      const m = new THREE.Mesh(geo, brass);
      m.name = n;
      m.castShadow = true;
      horn.add(m);
    };
    const L0 = top(SLIDE.uL);
    const L1 = bend(SLIDE.uL);
    const R0 = top(SLIDE.uR);
    const R1 = bend(SLIDE.uR);
    a.limb('trombone:slide-left', L0.toArray() as V3, L1.toArray() as V3, 0.0055, 0.0055, BRASS, horn);
    a.limb('trombone:slide-right', R0.toArray() as V3, R1.toArray() as V3, 0.0055, 0.0055, BRASS, horn);
    const low = a.pixel((SLIDE.uL + SLIDE.uR) / 2, SLIDE.vBend + 0.002, dS);
    add(tube([L1.toArray() as V3, low.toArray() as V3, R1.toArray() as V3], [0.0055, 0.0055, 0.0055], 8, 8), 'trombone:u-bend');
    a.limb('trombone:stay', a.pixel(SLIDE.uL, 0.52, dS).toArray() as V3, a.pixel(SLIDE.uR, 0.52, dS).toArray() as V3, 0.006, 0.006, BRASS, horn);
    // bell section: up from the right tube, bow back, down to the bell held at the chest
    const bellTop = a.pixel(SLIDE.bell[0], SLIDE.bellTop, dS + 0.02);
    const bellMouth = a.pixel(SLIDE.bell[0], SLIDE.bell[1], dS - 0.02);
    add(tube([R0.toArray() as V3, a.pixel(SLIDE.uR + 0.004, SLIDE.vTop - 0.012, dS + 0.04).toArray() as V3, bellTop.toArray() as V3], [0.0055, 0.006, 0.008], 8, 6), 'trombone:bow');
    const bell = new THREE.LatheGeometry(
      [new THREE.Vector2(0.008, 0), new THREE.Vector2(0.011, 0.03), new THREE.Vector2(0.018, 0.07), new THREE.Vector2(0.032, 0.1), new THREE.Vector2(0.048, 0.112)],
      16,
    );
    bell.rotateX(Math.PI); // mouth downward
    const axisLen = bellTop.distanceTo(bellMouth);
    bell.scale(1, axisLen / 0.112, 1);
    bell.translate(bellTop.x, bellTop.y, bellTop.z);
    add(bell, 'trombone:bell');
    a.limb('trombone:mouthpiece', a.pixel(0.502, 0.325, T - 0.18).toArray() as V3, L0.toArray() as V3, 0.006, 0.008, BRASS, horn);
    a.mark('slide', horn, a.pixel(0.505357, 0.612061, dS));
  }

  /* ----- the boy, the ringmaster with his cane, the clown at the edge ----- */
  relief(a, { name: 'boy', outline: BOY, depth: D.boy, thickness: 0.3, color: '#252c50' });
  const ring = relief(a, { name: 'ringmaster', outline: RINGMASTER, depth: D.ringmaster, thickness: 0.4, color: '#8a5a50' });
  {
    const f = footing(a, RINGMASTER, D.ringmaster);
    // legs and boots below the painted figure, painted with the canvas they stand in front of
    // (from the painter they are the painting; walking past they carry its dark, warm stage paint)
    const canvas = frameMap([0.86, 0.92], [0.86, 0.92], [0.8, 0.98]);
    for (const dx of [-0.07, 0.07]) {
      s.obj.geometry(tube([[f.x + dx, f.y + 0.06, f.z - 0.05], [f.x + dx * 1.05, (f.y + STAGE.top) / 2, f.z - 0.07], [f.x + dx * 1.1, STAGE.top + 0.08, f.z - 0.05]], [0.065, 0.058, 0.05], 10, 4), canvas, gasShade);
      const bootGeo = new THREE.SphereGeometry(1, 12, 8);
      bootGeo.scale(0.05, 0.045, 0.13);
      bootGeo.translate(f.x + dx * 1.1, STAGE.top + 0.045, f.z + 0.02);
      s.obj.geometry(bootGeo, canvas, gasShade);
    }
    const c0 = a.pixel(CANE[0][0], CANE[0][1], D.ringmaster - 0.12);
    const c1 = a.pixel(CANE[1][0], CANE[1][1], D.ringmaster + 0.1);
    c1.addScaledVector(c1.clone().sub(c0), 0.35);
    a.limb('ringmaster:cane', c0.toArray() as V3, c1.toArray() as V3, 0.008, 0.007, '#c9b27a', ring);
  }
  const clown = relief(a, { name: 'clown', outline: CLOWN, depth: D.clown, thickness: 0.36, color: '#a8643a' });
  {
    // the whole clown, bowing toward the ringmaster: his painted side is the relief at the canvas edge,
    // the rest of him (past the frame) a jointed body in the same costume, standing on the stage
    // bowed at the hips toward the ringmaster; solved so the modelled head sits behind the painted
    // red-orange head (u 0.982, v 0.468) and the legs stand past the frame on the stage
    const bow = 0.45;
    const facing = Math.PI / 2 + 0.3;
    const headAt = a.pixel(0.982, 0.47, D.clown + 0.16);
    const h = Math.max(1.5, Math.min(1.85, (headAt.y - STAGE.top) / (0.5 + 0.43 * Math.cos(bow))));
    const fwd = new THREE.Vector3(-Math.sin(facing), 0, -Math.cos(facing));
    const c = headAt.clone().addScaledVector(fwd, -0.43 * h * Math.sin(bow));
    const body = person(s, 'clown:body', c.x, c.z, STAGE.top, {
      coat: '#b4683c',
      trousers: '#9a4434',
      skin: '#d0ae96',
      hair: '#8a3a2a',
      hat: 'none',
      facing,
      bow,
      h,
      width: 0.22,
      arms: 'down',
    });
    clown.add(body);
    const upper = body.getObjectByName('clown:body:upper')?.children[0];
    if (upper) {
      // the pleated ruff and the costume's pompoms
      a.ellipsoid('clown:ruff', [0, 0.835 * h, 0], [0.15, 0.035, 0.13], '#cbb898', upper);
      for (const y of [0.74, 0.64, 0.54]) a.ellipsoid('clown:pompom', [0, y * h, -0.135], [0.028, 0.028, 0.02], '#d8c8a8', upper);
      // the clown's red skull cap
      a.ellipsoid('clown:cap', [0, 0.93 * h + 0.045, 0.01], [0.088, 0.06, 0.092], '#a4463a', upper);
    }
    a.block(c.x, c.z, 0.28);
  }

  /* ----- the band: painted upper bodies over modelled legs, instruments ----- */
  for (const t of BAND) {
    const g = relief(a, t);
    if (t.name === 'band-tuba') {
      // cut by the frame's edge: painted to the parapet, modelled below it
      const f = footing(a, t.outline, t.depth);
      const p = person(s, `${t.name}:body`, f.x, f.z - 0.03, STAGE.top, { coat: '#5a4252', trousers: '#3a2c40', h: 1.72, width: Math.min(0.24, f.half * 0.95), below: f.y + 0.03 });
      g.add(p);
      continue;
    }
    // the players face the painter, in bowlers, a thin painted front over a modelled body
    const neck = { 'band-clarinet': 0.476, 'band-cornet': 0.49, 'band-horn': 0.486 }[t.name] ?? 0.48;
    g.add(shellFigure(s, t, STAGE.top, 0.595, { coat: '#5a4252', trousers: '#3a2c40', hat: 'bowler', hatColor: '#2a2030', facing: Math.PI, arms: 'down' }, neck));
  }
  {
    const band = a.group('band:instruments');
    const c0 = a.pixel(0.118, 0.455, D.band - 0.17);
    const c1 = a.pixel(0.115, 0.535, D.band - 0.22);
    // painted with the canvas (a dark stroke on the player's coat), not an ink-black rod
    s.obj.geometry(tube([c0.toArray() as V3, c1.toArray() as V3], [0.0055, 0.008], 8, 2), frameMap([0, 1], [0, 1]), 1);
    void band;
    for (const [n, u, v] of [['cornet', 0.2435, 0.526], ['horn', 0.392, 0.515]] as const) {
      const c = a.pixel(u, v, D.band - 0.2);
      const bell = new THREE.Mesh(
        new THREE.LatheGeometry([new THREE.Vector2(0.008, 0), new THREE.Vector2(0.012, 0.05), new THREE.Vector2(0.022, 0.09), new THREE.Vector2(0.034, 0.105)], 14),
        s.mat(BRASS),
      );
      bell.rotation.x = Math.PI / 2; // mouth toward the painter, slightly down
      bell.rotation.z = 0.0;
      bell.position.set(c.x, c.y, c.z - 0.1);
      bell.name = `${n}:bell`;
      bell.castShadow = true;
      band.add(bell);
    }
    // the band's own seat, music stand and bass drum along the parapet past the frame
    const z = -D.band - 0.45;
    a.box('band:bench', [-5.5, STAGE.top + 0.24, z], [5.6, 0.06, 0.34], '#4a3640', band);
    for (const x of [-8.1, -5.5, -2.9]) a.box('band:bench-leg', [x, STAGE.top + 0.11, z], [0.06, 0.22, 0.3], IRON, band);
    a.limb('band:drum', [-4.2, STAGE.top + 0.42, -D.band + 0.15], [-4.2, STAGE.top + 0.42, -D.band - 0.25], 0.36, 0.36, '#b07a4e', band);
    a.limb('band:drum-hoop', [-4.2, STAGE.top + 0.42, -D.band + 0.17], [-4.2, STAGE.top + 0.42, -D.band + 0.13], 0.375, 0.375, '#7a2e30', band);
    a.limb('band:stand', [-6.6, STAGE.top, -D.band + 0.1], [-6.6, STAGE.top + 1.15, -D.band + 0.1], 0.012, 0.01, IRON, band);
    a.box('band:stand-desk', [-6.6, STAGE.top + 1.18, -D.band + 0.13], [0.36, 0.26, 0.02], '#d9c39a', band).rotation.x = -0.4;
    person(s, 'band:drummer', -4.2, -D.band - 0.25, STAGE.top, { coat: '#5a4252', trousers: '#3a2c40', hat: 'bowler', facing: 0 + Math.PI, h: 1.7 });
    person(s, 'band:trumpeter', -7.4, -D.band - 0.1, STAGE.top, { coat: '#62485a', trousers: '#3a2c40', hat: 'bowler', facing: Math.PI, h: 1.74 });
  }

  /* ----- spectators: painted heads and hats over modelled coats ----- */
  // Each painted back is a thin shell; the whole spectator stands modelled just behind it, sized from
  // the traced silhouette so it hides inside it from the painter's eye, and shows a face and hat
  // to anyone looking back from the stage.
  const hats: Record<string, [Hat, string]> = {
    'spectator-left-woman': ['bonnet', '#3a2c48'],
    'spectator-cap': ['cap', '#1d1a28'],
    'spectator-bare-head': ['none', '#1d1a28'],
    'spectator-round-head': ['none', '#1d1a28'],
    'spectator-bowler': ['bowler', '#1a1826'],
    'spectator-blue-hat': ['top', '#26347a'],
    'spectator-flat-hat': ['flat', '#2a2440'],
    'spectator-peaked-hat': ['cone', '#22243c'],
    'spectator-top-hat': ['top', '#1a1826'],
    'spectator-right-bowler': ['bowler', '#1a1826'],
  };
  CROWD.forEach((t, i) => {
    const g = relief(a, t);
    fadeOffAxis(g);
    if (t.name === 'spectator-bowler') a.mark('hat', g, a.pixel(0.322024, 0.844284, t.depth - 0.02));
    const [hat, hatColor] = hats[t.name] ?? ['none', '#1d1a28'];
    const woman = t.name.includes('woman') || t.name.includes('flat-hat');
    const p = shellFigure(s, t, 0, 0.995, {
      coat: ['#2a2c4c', '#30284a', '#262a48', '#34304e'][i % 4],
      trousers: '#1e1c30',
      skirt: woman,
      hat,
      hatColor,
      hair: woman ? '#3a2420' : '#241a1a',
      arms: i % 3 === 1 ? 'back' : 'down',
    });
    g.add(p);
    a.block(p.position.x, p.position.z, 0.2);
  });
}

/**
 * A painted shell that gives way to the modelled person standing just behind it once the viewer
 * leaves the painter's line of sight: exact from the painter's eye, a stippled hand-over a few
 * degrees off it, and only the jointed, hatted body from well off it (no stretched paint, no flat
 * black cut-out heads near the walker).
 */
function fadeOffAxis(g: THREE.Object3D): void {
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !o.name.endsWith(':volume')) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      prev.call(mat, shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `float csGone = smoothstep(0.0015, 0.012, 1.0 - dot(normalize(cameraPosition - vAtW), normalize(uEye - vAtW)));
        float csDither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        if (csGone > csDither + 0.001) discard;
        #include <opaque_fragment>`,
      );
    };
    mat.customProgramCacheKey = () => 'circus-fading-shell';
    mat.needsUpdate = true;
  });
}

// hat top above the head centre, and half width of the hat/head, for the unscaled model
const HAT_TOP: Record<Hat, [number, number]> = {
  bowler: [0.19, 0.15], top: [0.245, 0.15], flat: [0.135, 0.19], cap: [0.125, 0.11], bonnet: [0.15, 0.11], cone: [0.495, 0.088], none: [0.11, 0.088],
};

/**
 * A whole modelled person standing just behind a thin painted shell, sized from the traced silhouette
 * (height to the hat crown, head and shoulder widths) so that it hides inside the silhouette from the
 * painter's eye while giving the figure a real body, face and hat from every other side.
 */
function shellFigure(s: Studio, t: FigureTrace, groundY: number, footV: number, o: PersonOpts, neckV?: number): THREE.Group {
  const a = s.a;
  const d1 = t.depth + t.thickness + 0.17;
  const vTop = Math.min(...t.outline.map((p) => p[1]));
  let hu0 = 1;
  let hu1 = 0;
  for (let v = vTop + 0.004; v < vTop + 0.05; v += 0.004) {
    const sp = spanAt(t.outline, v);
    if (!sp) continue;
    hu0 = Math.min(hu0, sp[0]);
    hu1 = Math.max(hu1, sp[1]);
  }
  const head = spanAt(t.outline, vTop + 0.03) ?? [hu0, hu1];
  const uc = (head[0] + head[1]) / 2;
  const halfAt = (u0: number, u1: number, v: number) => Math.abs(a.pixel(Math.min(1, u1), v, d1).x - a.pixel(Math.max(0, u0), v, d1).x) / 2;
  const foot = spanAt(t.outline, footV) ?? [hu0, hu1];
  const [e, halfModel] = HAT_TOP[o.hat ?? 'none'];
  const kw = (0.66 * halfAt(hu0, hu1, vTop + 0.03)) / halfModel;
  const top = a.pixel(uc, vTop, d1);
  let k: number;
  let h: number;
  if (neckV !== undefined) {
    // neck (0.88h) on the painted neck row; head and hat scaled to reach just under the painted crown
    h = Math.max(1.4, Math.min(1.95, (a.pixel(uc, neckV + 0.006, d1).y - groundY) / 0.88));
    k = Math.max(0.45, Math.min(1.35, kw, (top.y - groundY - 0.03 - 0.88 * h) / (0.05 * h + e)));
  } else {
    // neck at 0.88h, crown at 0.88h + k (0.05h + e), set just under the painted crown
    k = Math.max(0.45, Math.min(1, kw));
    h = Math.max(1.4, Math.min(1.95, (top.y - groundY - 0.03 - k * e) / (0.88 + 0.05 * k)));
  }
  // shoulders sized from the narrowest painted row between their own height and the foot row
  const sv = a.project(new THREE.Vector3(top.x, groundY + 0.8 * h + 0.07, top.z))?.v ?? footV;
  // (measured from the head's centre line, on the tighter side)
  const sideHalf = (sp: [number, number], v: number) => Math.min(halfAt(2 * uc - sp[1], sp[1], v), halfAt(sp[0], 2 * uc - sp[0], v));
  let half = sideHalf(foot, footV);
  for (let v = Math.max(vTop + 0.01, sv); v <= footV; v += 0.004) {
    const sp = spanAt(t.outline, v);
    if (sp) half = Math.min(half, sideHalf(sp, v));
  }
  return person(s, `${t.name}:body`, top.x, top.z, groundY, {
    ...o,
    width: Math.max(0.12, Math.min(0.26, 0.72 * half)),
    h,
    headScale: k,
  });
}

/** [min u, max u] where a closed outline crosses the row v */
function spanAt(outline: UV[], v: number): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < outline.length; i++) {
    const [u0, v0] = outline[i];
    const [u1, v1] = outline[(i + 1) % outline.length];
    if ((v0 <= v && v1 > v) || (v1 <= v && v0 > v)) {
      const u = u0 + ((v - v0) * (u1 - u0)) / (v1 - v0);
      lo = Math.min(lo, u);
      hi = Math.max(hi, u);
    }
  }
  return lo < hi ? [lo, hi] : null;
}

/** People who complete the crowd outside the frame, and strollers on the promenade. */
export function buildCrowdBeyond(s: Studio): void {
  const a = s.a;
  const toBooth = 0;
  const people: Array<[string, number, number, PersonOpts]> = [
    // at the stage foot, left of the frame
    ['crowd:left-1', -3.3, -6.1, { coat: '#2c2a4a', hat: 'bowler', facing: toBooth + 0.2, h: 1.74 }],
    ['crowd:left-2', -4.5, -5.7, { coat: '#3a2c48', hat: 'bonnet', skirt: true, facing: toBooth + 0.3, h: 1.6, hatColor: '#4a2a3a' }],
    ['crowd:left-3', -5.9, -5.9, { coat: '#262840', hat: 'top', facing: toBooth + 0.1, h: 1.78, arms: 'back' }],
    ['crowd:left-4', -3.9, -4.4, { coat: '#2e2c46', hat: 'cap', facing: toBooth + 0.35, h: 1.66 }],
    ['crowd:left-5', -2.5, -3.6, { coat: '#3a3050', hat: 'flat', skirt: true, facing: toBooth + 0.25, h: 1.58, hatColor: '#2e2238' }],
    // right of the frame, before the stair
    ['crowd:right-1', 2.9, -6.4, { coat: '#2a2a46', hat: 'bowler', facing: toBooth - 0.25, h: 1.72 }],
    ['crowd:right-2', 1.9, -4.3, { coat: '#342a44', hat: 'cap', facing: toBooth - 0.4, h: 1.2, width: 0.15 }],
    // the back of the crowd round the painter
    ['crowd:back-1', -1.6, 1.2, { coat: '#2c2a46', hat: 'bowler', facing: toBooth + 0.05, h: 1.75 }],
    ['crowd:back-2', 1.5, 0.9, { coat: '#30284a', hat: 'flat', skirt: true, facing: toBooth - 0.1, h: 1.6, hatColor: '#3a2a3a' }],
    ['crowd:back-3', 2.8, 2.2, { coat: '#2a2c48', hat: 'top', facing: toBooth - 0.2, h: 1.8, arms: 'back' }],
    ['crowd:back-4', -2.7, 3.7, { coat: '#363050', hat: 'cap', facing: toBooth + 0.25, h: 1.68 }],
    ['crowd:back-5', 1.2, 3.4, { coat: '#2c2840', hat: 'bowler', facing: toBooth - 0.05, h: 1.7, arms: 'back' }],
    // strollers beyond the iron railing
    ['stroller:gentleman', 1.15, 9.5, { coat: '#262238', hat: 'top', facing: Math.PI / 2 + 0.4, h: 1.8, arms: 'cane' }],
    ['stroller:lady', 1.7, 9.75, { coat: '#b89aa0', hat: 'bonnet', skirt: true, facing: Math.PI / 2 + 0.4, h: 1.62, hatColor: '#6a3a48', width: 0.19 }],
    ['stroller:soldier', -1.3, 10.6, { coat: '#2a3050', trousers: '#8a3a36', hat: 'cap', facing: -Math.PI / 2, h: 1.76, hatColor: '#8a3a36' }],
  ];
  // the crowd turns toward the trombonist; strollers keep their own heading
  people.push(
    ['crowd:avenue-1', -4.4, -0.9, { coat: '#2e2a48', hat: 'bowler', facing: 0, h: 1.73 }],
    ['crowd:avenue-2', -5.4, 0.5, { coat: '#3a2c4a', hat: 'bonnet', skirt: true, facing: 0, h: 1.58, hatColor: '#5a3040' }],
    ['crowd:avenue-child', -4.9, 0.9, { coat: '#4a3a5a', hat: 'cap', facing: 0, h: 1.15, width: 0.14 }],
    ['crowd:avenue-3', -8.4, 1.6, { coat: '#262840', hat: 'top', facing: 0, h: 1.8, arms: 'back' }],
    ['crowd:right-3', 5.2, -1.3, { coat: '#2c2a46', hat: 'top', facing: 0, h: 1.78 }],
    ['crowd:right-4', 6.3, 0.7, { coat: '#3a3050', hat: 'flat', skirt: true, facing: 0, h: 1.6, hatColor: '#2e2238' }],
    ['crowd:right-child', 4.6, 0.3, { coat: '#3a3a5a', hat: 'cap', facing: 0, h: 1.2, width: 0.15 }],
    ['gallery:marksman', 8.55, 0.2, { coat: '#3c2c3a', hat: 'cap', facing: -Math.PI / 2, h: 1.72, arms: 'cane' }],
  );
  for (const [n, x, z, o] of people) {
    let facing = o.facing ?? 0;
    if (n.startsWith('crowd:')) {
      const dx = 0.3 - x;
      const dz = -7.4 - z;
      facing = Math.atan2(-dx, -dz) + (facing - Math.round(facing)) * 0.5;
    }
    person(s, n, x, z, a.ground(x, z), { trousers: '#1e1c30', ...o, facing });
    if (Math.hypot(x, z) < 11.8) a.block(x, z, 0.24);
  }
}
