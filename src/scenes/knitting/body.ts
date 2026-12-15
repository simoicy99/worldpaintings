import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { add, blend, buildSolids, ell, limb, lumpy, norm, toFrame, toWorld, wearSeen, type Brush, type Frame, type Part, type Sdf, type Trace, type V3 } from './figure';
import * as T from './traces';

/*
 * Morisot's pigments, sampled from the Met photograph inside each painted part
 * (k-means over the traced region), lifted a little toward her chalky light.
 */
const SKIRT = ['#e3cfca', '#d6bdb7', '#efe3de', '#dcbfbd', '#c9b2ab', '#f4ece6'];
const JACKET = ['#a8946a', '#bba67e', '#c8b591', '#d6c9ad', '#b19a70'];
const LACE = ['#bdb8ab', '#cfcabe', '#dedad0', '#eeebe3', '#c8bfae'];
const SKIN = ['#c99f84', '#d8b398', '#e3c5ad', '#edd6c2', '#d2a78e'];
const HAIR = ['#5a4128', '#6d5030', '#7c5e3a', '#8f7048'];
const STRAW = ['#a97e58', '#b98e63', '#c9a47a', '#d6bb93'];
const WOOL = ['#a8463a', '#b9533e', '#cf6a55', '#d98a74', '#e7cdbf'];
const LEATHER = ['#4f413b', '#584740', '#4a3d38', '#625048', '#6c5a4f'];

const brush = (colors: string[], dir: Brush['dir'], len: number, wid: number, seed: number): Brush => ({ colors, dir, len, wid, seed });

/** Lap and skirt traced below the jacket's hem (the jacket keeps what it overlaps). */
const LAP_BELOW: [number, number][] = [...T.BODY.slice(19, 27).reverse(), ...T.LAP.slice(7)] as [number, number][];
/** Head, jabot, jacket, sleeves and hands as one painted figure. */
const FIGURE: [number, number][] = [...T.BODY.slice(4), T.BODY[0], ...T.HEAD.slice(17), ...T.HEAD.slice(0, 12)] as [number, number][];

/**
 * The seated woman as closed solids in her chair's frame (x along the chair
 * back from her right side, which is toward the painter; z forward out of the
 * seat; y up from the gravel). Seat 0.43 m, knees 0.53 m forward, the skirt
 * falling from the knees over both boots to the ground.
 */
export function buildSitterBody(a: AtelierContext, fr: Frame, hat: { centre: THREE.Vector3; up: THREE.Vector3; group: THREE.Object3D }, chair: THREE.Object3D) {
  const parts: Part[] = [];
  const part = (name: string, mesh: string, sdf: Sdf, b: Brush) => parts.push({ name, mesh, sdf, brush: b });

  /* ----- skirt over the seated legs ----- */
  const drape: Sdf = (x, y, z) => {
    // below the knees the cloth falls and spreads; above them the lap shapes it
    const t = Math.min(1, Math.max(0, (0.56 - y) / 0.56));
    const zb = 0.5 - 0.2 * Math.sqrt(t);
    const zf = 0.535 + 0.035 * t;
    const r = 0.078 + 0.03 * t;
    const qx = Math.min(0.285, Math.max(0.1 - 0.04 * t, x));
    const qz = Math.min(zf, Math.max(zb, z));
    const ang = Math.atan2(z - 0.54, x - 0.2);
    const folds = 0.011 * t * Math.sin(ang * 9 + 1.7 * Math.sin(y * 9)) + 0.006 * t * Math.sin(ang * 23 + y * 14);
    return Math.max(Math.hypot(x - qx, z - qz) - r - folds, y - 0.6);
  };
  const legs = blend(
    0.06,
    ell([0.19, 0.54, 0.16], [0.25, 0.125, 0.165]),
    ell([0.19, 0.64, 0.14], [0.21, 0.1, 0.14]),
    limb([0.11, 0.55, 0.15], [0.115, 0.55, 0.52], 0.092, 0.078),
    limb([0.29, 0.55, 0.15], [0.285, 0.55, 0.52], 0.092, 0.078),
    // the skirt gathered on the lap between the knees and against the jacket
    ell([0.2, 0.6, 0.37], [0.16, 0.07, 0.2]),
    ell([0.2, 0.655, 0.32], [0.15, 0.07, 0.11]),
    ell([0.115, 0.55, 0.53], [0.078, 0.072, 0.072]),
    ell([0.285, 0.55, 0.53], [0.078, 0.072, 0.072]),
    // the near shin reaching forward to the outstretched foot carries the cloth with it
    limb([0.115, 0.5, 0.54], [0.112, 0.16, 0.64], 0.07, 0.062),
    drape,
  );
  // the hem clears the ground by a finger and rides up over the boot toes in front
  const hem = (x: number, z: number) =>
    0.008 + 0.04 * THREE.MathUtils.smoothstep(z, 0.6, 0.7) * (1 - THREE.MathUtils.smoothstep(Math.abs(x - 0.22), 0.08, 0.16)) + 0.1 * Math.exp(-(((x - 0.11) / 0.085) ** 2)) * THREE.MathUtils.smoothstep(z, 0.56, 0.7);
  const skirt: Sdf = (x, y, z) => Math.max(legs(x, y, z), hem(x, z) - y, y - 0.745);
  part('skirt', 'skirt', lumpy(skirt, 0.006, 0.05, 3), brush(SKIRT, (x, y) => (y < 0.5 ? [0.15, 1, 0.1] : [0.3, 0.2, 1]), 0.1, 0.024, 2));

  /* ----- the knitted piece hanging from the needles into her lap, pale with red rows ----- */
  const work = blend(
    0.03,
    ell([0.215, 0.75, 0.39], [0.095, 0.075, 0.035], [1, 0, -0.2], [0, 1, -0.35]),
    ell([0.23, 0.68, 0.42], [0.1, 0.045, 0.06]),
  );
  part('work', 'skirt', lumpy(work, 0.01, 0.025, 12), brush(['#efe6dc', '#e2cfc6', '#d8b6ab', '#c96a58', '#f4ede6'], [1, 0.1, 0.2], 0.03, 0.008, 17));

  /* ----- boots: sole flat on the gravel, heel under the hem, instep and toe in front of it ----- */
  for (const [ax, az, turn, seed] of [
    [0.115, 0.655, -0.38, 7],
    [0.275, 0.565, 0.1, 9],
  ] as Array<[number, number, number, number]>) {
    const d = norm([turn, 0, 1]);
    const at = (along: number, up: number, side = 0): V3 => [ax + d[0] * along + d[2] * side, up, az + d[2] * along - d[0] * side];
    const boot = blend(
      0.028,
      ell(at(-0.012, 0.04), [0.031, 0.042, 0.04], [d[2], 0, -d[0]]),
      ell(at(0.1, 0.034), [0.036, 0.032, 0.08], [d[2], 0, -d[0]]),
      ell(at(0.165, 0.027), [0.027, 0.024, 0.04], [d[2], 0, -d[0]]),
      limb(at(0.07, 0.058), at(0.005, 0.11), 0.031, 0.034),
      limb(at(0.0, 0.1), at(-0.012, 0.17), 0.035, 0.037),
    );
    part(`boot-${seed}`, 'shoes', (x, y, z) => Math.max(boot(x, y, z), -y), brush(LEATHER, d, 0.09, 0.03, seed));
  }

  /* ----- the work basket on her knees and the red knitting spilling from it ----- */
  const bc: V3 = [0.06, 0.655, 0.47];
  const bn = norm([-0.55, 0.62, 0.55]);
  const bx = norm([0.6, 0, 0.6]);
  const bowl = ell(add(bc, bn, -0.015), [0.115, 0.085, 0.13], bx, bn);
  const inner = ell(add(bc, bn, 0.01), [0.1, 0.075, 0.115], bx, bn);
  const rimCut = (x: number, y: number, z: number) => (x - bc[0]) * bn[0] + (y - bc[1]) * bn[1] + (z - bc[2]) * bn[2] - 0.028;
  const basket: Sdf = (x, y, z) => Math.max(bowl(x, y, z), -inner(x, y, z), rimCut(x, y, z));
  const rim: Sdf = (x, y, z) => {
    const e = bowl(x, y, z);
    return Math.hypot(Math.max(e, -inner(x, y, z)) * 0.5 + 0.004, rimCut(x, y, z)) - 0.01;
  };
  part('basket', 'basket', blend(0.01, basket, rim), brush(STRAW, bx, 0.04, 0.01, 4));
  const yarn = blend(
    0.03,
    ell(add(bc, bn, 0.015), [0.09, 0.045, 0.105], bx, bn),
    ell([0.075, 0.53, 0.53], [0.075, 0.07, 0.03], [0.7, 0, 0.7], [0, 1, 0.2]),
    ell([0.1, 0.6, 0.52], [0.05, 0.05, 0.035]),
  );
  part('knitting', 'basket', lumpy(yarn, 0.014, 0.022, 5), brush(WOOL, [1, 0.2, 0.3], 0.03, 0.009, 6));

  /* ----- jacket, jabot and sleeves ----- */
  const lean: V3 = [0, 1, 0.28];
  const torso = blend(
    0.05,
    ell([0.19, 0.67, 0.14], [0.175, 0.09, 0.145]),
    ell([0.19, 0.635, 0.14], [0.2, 0.045, 0.16]),
    ell([0.19, 0.82, 0.145], [0.17, 0.16, 0.15], [1, 0, 0], lean),
    ell([0.2, 0.87, 0.24], [0.13, 0.08, 0.075]),
    ell([0.19, 0.96, 0.09], [0.165, 0.07, 0.1]),
    limb([0.06, 0.985, 0.12], [0.335, 0.985, 0.12], 0.055, 0.055),
  );
  part('jacket', 'torso', (x, y, z) => Math.max(torso(x, y, z), 0.6 - y), brush(JACKET, [0.25, 1, 0.15], 0.09, 0.022, 11));
  const arm = (sh: V3, el: V3, wr: V3): Sdf => blend(0.03, ell(sh, [0.056, 0.058, 0.056]), limb(sh, el, 0.05, 0.043), limb(el, wr, 0.043, 0.032));
  const rS: V3 = [0.045, 0.975, 0.13];
  const rE: V3 = [0.01, 0.84, 0.05];
  const rW: V3 = [0.125, 0.835, 0.3];
  const lS: V3 = [0.355, 0.975, 0.13];
  const lE: V3 = [0.385, 0.79, 0.1];
  const lW: V3 = [0.29, 0.8, 0.31];
  part('right sleeve', 'torso', arm(rS, rE, rW), brush(JACKET, [0.1, -0.6, 1], 0.07, 0.018, 12));
  part('left sleeve', 'torso', arm(lS, lE, lW), brush(JACKET, [-0.1, -0.6, 1], 0.07, 0.018, 13));
  const jabot = blend(0.03, ell([0.2, 0.95, 0.255], [0.075, 0.1, 0.058]), ell([0.205, 1.0, 0.17], [0.072, 0.035, 0.072]));
  part('jabot', 'torso', lumpy(jabot, 0.016, 0.022, 8), brush(LACE, [1, 0.5, 0.2], 0.035, 0.012, 14));
  for (const [w, e, s] of [
    [rW, rE, 15],
    [lW, lE, 16],
  ] as Array<[V3, V3, number]>) {
    const dir = norm([w[0] - e[0], w[1] - e[1], w[2] - e[2]]);
    part(`cuff-${s}`, 'torso', lumpy(limb(add(w, dir, -0.035), add(w, dir, -0.012), 0.037, 0.04), 0.006, 0.012, s), brush(LACE, dir, 0.015, 0.006, s));
  }

  /* ----- hands joined to the cuffs, curled round the needles ----- */
  for (const [w, kn, s] of [
    [rW, [0.172, 0.852, 0.356], 21],
    [lW, [0.232, 0.828, 0.33], 22],
  ] as Array<[V3, V3, number]>) {
    const d = norm([kn[0] - w[0], kn[1] - w[1], kn[2] - w[2]]);
    const across = norm([d[2], 0, -d[0]]);
    const palmN: V3 = [
      across[1] * d[2] - across[2] * d[1],
      across[2] * d[0] - across[0] * d[2],
      across[0] * d[1] - across[1] * d[0],
    ];
    const fingers: Sdf[] = [];
    for (let i = 0; i < 4; i++) {
      const off = (i - 1.5) * 0.017;
      const k0 = add(add(kn, across, off), d, -0.004);
      const k1 = add(add(k0, d, 0.026), palmN, -0.008);
      const k2 = add(add(k1, palmN, -0.018), d, -0.004);
      fingers.push(limb(k0, k1, 0.0085, 0.0078), limb(k1, k2, 0.0078, 0.0068));
    }
    const thumbBase = add(add(w, d, 0.03), across, 0.025);
    const hand = blend(
      0.012,
      limb(add(w, d, -0.02), add(w, d, 0.012), 0.024, 0.025),
      ell(lerp(w, kn, 0.55), [0.042, 0.016, 0.046], across, palmN),
      limb(thumbBase, add(add(thumbBase, d, 0.035), palmN, 0.01), 0.011, 0.0085),
      ...fingers,
    );
    part(`hand-${s}`, 'hands', hand, brush(SKIN, d, 0.025, 0.008, s));
  }

  /* ----- head bowed over the work, under the boater ----- */
  const hc = toFrame(fr, hat.centre);
  const hu = norm([hat.up.x * fr.s.x + hat.up.z * fr.s.z, hat.up.y, hat.up.x * fr.f.x + hat.up.z * fr.f.z]);
  const K = add(add(hc, hu, -0.08), [0, 0, 1], 0.012);
  const fd = norm([-0.08, -0.5, 0.86]);
  const skull = ell(K, [0.074, 0.086, 0.084]);
  const face = blend(
    0.025,
    ell(add(K, fd, 0.04), [0.062, 0.07, 0.058], [1, 0, 0], [0, 0.86, 0.5]),
    ell(add(K, [0, -0.072, 0.07], 1), [0.044, 0.033, 0.044]),
    limb(add(K, fd, 0.078), add(add(K, fd, 0.08), [0, -0.026, 0.014], 1), 0.009, 0.012),
    ell(add(K, [-0.072, -0.012, 0.0], 1), [0.012, 0.024, 0.017]),
    ell(add(K, [0.072, -0.012, 0.0], 1), [0.012, 0.024, 0.017]),
    limb(add(K, [0, -0.06, -0.02], 1), [0.205, 0.97, 0.165], 0.042, 0.045),
  );
  part('face and neck', 'head', blend(0.02, skull, face), brush(SKIN, [0.2, 1, 0.3], 0.025, 0.008, 31));
  // the hair follows the head's own axes (up along the hat's normal, back opposite the face): a cap that
  // rises into the underside of the brim, a nape lobe tapering down into the neck, and a low bun behind
  const back0: V3 = [-fd[0], -fd[1], -fd[2]];
  const bk = norm(add(back0, hu, -(back0[0] * hu[0] + back0[1] * hu[1] + back0[2] * hu[2])));
  const cap = ell(add(add(K, hu, 0.002), bk, -0.006), [0.092, 0.092, 0.095], bk, hu);
  const nape = ell(add(add(K, hu, -0.035), bk, 0.045), [0.062, 0.05, 0.07], bk, hu);
  const bun = ell(add(add(K, hu, -0.02), bk, 0.1), [0.046, 0.04, 0.05], bk, hu);
  part('hair', 'head', lumpy(blend(0.02, cap, nape, bun), 0.006, 0.02, 9), brush(HAIR, [0.3, -1, -0.3], 0.03, 0.006, 32));

  /* ----- mesh, cover the painted silhouettes, wear the canvas where she was seen ----- */
  const traces: Trace[] = [
    { name: 'work-basket', outline: T.BASKET, depth: 1.9, span: [1.65, 2.25], own: '#b98a5e', meshes: ['basket'] },
    { name: 'sitter-skirt', outline: LAP_BELOW, depth: 2.03, span: [1.75, 2.45], own: '#c9b6ad', meshes: ['skirt'] },
    // the head's hair runs up under the brim, so the hat's silhouette is open to the carve
    { name: 'sitter', outline: FIGURE, depth: 2.26, span: [1.95, 2.62], own: '#b9a47c', meshes: ['torso', 'hands', 'head'], open: T.HAT },
  ];
  const built = buildSolids(a, fr, traces, parts, {
    skirt: { lo: [-0.16, 0, -0.05], hi: [0.52, 0.76, 0.86], step: 0.011 },
    shoes: { lo: [-0.06, -0.011, 0.42], hi: [0.4, 0.26, 0.9], step: 0.007 },
    basket: { lo: [-0.14, 0.4, 0.28], hi: [0.3, 0.86, 0.72], step: 0.008 },
    torso: { lo: [-0.1, 0.55, -0.1], hi: [0.48, 1.1, 0.4], step: 0.0095 },
    hands: { lo: [0.07, 0.76, 0.24], hi: [0.31, 0.93, 0.42], step: 0.0042 },
    head: { lo: [0.05, 0.9, 0.0], hi: [0.42, 1.32, 0.42], step: 0.007 },
  });
  const figure = [...built.meshes.values()];
  wearSeen(a, figure, [...figure, hat.group, chair], built.outline);
  if (import.meta.env?.DEV) {
    // review aid: every garment is closed (no edge used by one triangle only) and the boots stand on the gravel
    const check: Record<string, string> = {};
    for (const [name, m] of built.meshes) {
      const idx = m.geometry.index;
      const pos = m.geometry.getAttribute('position');
      if (!idx) continue;
      const edges = new Map<string, number>();
      for (let t = 0; t < idx.count; t += 3)
        for (let k = 0; k < 3; k++) {
          const p0 = idx.getX(t + k);
          const p1 = idx.getX(t + ((k + 1) % 3));
          const key = p0 < p1 ? `${p0},${p1}` : `${p1},${p0}`;
          edges.set(key, (edges.get(key) ?? 0) + 1);
        }
      let open = 0;
      for (const n of edges.values()) if (n === 1) open++;
      let low = Infinity;
      let contact = 0;
      for (let i = 0; i < pos.count; i++) {
        const gap = pos.getY(i) - a.ground(pos.getX(i), pos.getZ(i));
        low = Math.min(low, gap);
        if (gap < 0.004) contact++;
      }
      check[name] = `${idx.count / 3} tris, ${open} open edges, lowest ${low.toFixed(4)} m above ground, ${contact} verts on it`;
    }
    console.info('knitting sitter: ' + JSON.stringify({ ...built.lumps, ...check }));
  }

  // she and her skirt take up the floor in front of the chair
  const skirtFoot = toWorld(fr, [0.2, 0, 0.56]);
  a.block(skirtFoot.x, skirtFoot.z, 0.22);
  const hand = toWorld(fr, [0.2, 0.845, 0.35]);
  return { torso: built.groups.get('sitter') as THREE.Group, hand, built };
}

function lerp(a: V3, b: V3, t: number): V3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
