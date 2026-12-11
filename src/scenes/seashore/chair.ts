import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { CHAIR } from './plan';
import { merged, sheet, sweep, type Fill, type MeshOptions, type Studio, type UV } from './studio';
import * as T from './traces';

type P2 = [number, number];

/** Side frame of the cane work in its own plane: [f forward, y up] centre lines, metres. */
export interface CaneProfile {
  hoop: P2[];
  post: P2[];
  archBack: P2[];
  archMid: P2[];
  archFront: P2[];
  midLeg: P2[];
}

const lin = (x: number, k: ReadonlyArray<P2>): number => {
  if (x <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    if (x <= k[i][0]) return k[i - 1][1] + ((k[i][1] - k[i - 1][1]) * (x - k[i - 1][0])) / (k[i][0] - k[i - 1][0]);
  }
  return k[k.length - 1][1];
};

/** Wrapped cane: a round rod with the binding showing as fine ridges. */
const wrapped = (r: number) => (_t: number, s: number) => r * (1 + 0.07 * Math.sin((s / 0.013) * Math.PI * 2));

interface FrameOptions extends MeshOptions {
  /** far hoop traced on its own (the painted chair); otherwise the near one mirrored */
  farHoop?: P2[];
  erase?: boolean;
  seat: number;
  /** looped skirting under the front of the seat */
  loops?: boolean;
}

/**
 * Cane seat built from a side profile: two arm hoops running into the front
 * legs, two reclined back posts, a bowed top rail with a woven back between
 * them, three arches and a middle leg under each arm, seat ring with a woven
 * seat, and a stretcher ring.
 */
function caneFrame(S: Studio, g: THREE.Group, name: string, half: number, prof: CaneProfile, cane: Fill, weave: Fill, o: FrameOptions): Record<string, THREE.Mesh> {
  const v = (p: P2, r: number) => new THREE.Vector3(p[0], p[1], r);
  const line = (pts: P2[], r: number) => pts.map((p) => v(p, r));
  const tubeO = { radial: 10, step: 0.0045, erase: o.erase, project: o.project, within: o.within, shade: 0.64 };
  const out: Record<string, THREE.Mesh> = {};

  out.nearHoop = S.tube(`${name}: near arm hoop`, line(prof.hoop, half), wrapped(0.018), cane, g, tubeO);
  out.farHoop = S.tube(`${name}: far arm hoop`, line(o.farHoop ?? prof.hoop, -half), wrapped(0.018), cane, g, tubeO);
  out.nearPost = S.tube(`${name}: near back post`, line(prof.post, half), wrapped(0.017), cane, g, tubeO);
  S.tube(`${name}: far back post`, line(prof.post, -half), wrapped(0.017), cane, g, tubeO);

  // bowed top rail and the woven back under it
  const top = prof.post[0];
  const bulge = 0.075;
  const bow = (r: number) => bulge * Math.pow(Math.max(0, 1 - (r / half) * (r / half)), 0.8);
  const rail: THREE.Vector3[] = [];
  for (let i = 0; i <= 8; i++) {
    const r = half - (2 * half * i) / 8;
    rail.push(new THREE.Vector3(top[0] - bow(r), top[1] + 0.012 * (1 - Math.abs(r) / half), r));
  }
  out.topRail = S.tube(`${name}: top rail`, rail, wrapped(0.016), cane, g, tubeO);
  const postF = prof.post.map(([f, y]) => [y, f] as P2).sort((p, q) => p[0] - q[0]);
  const y0 = o.seat + 0.01;
  const y1 = top[1] - 0.004;
  out.back = S.mesh(
    `${name}: woven back`,
    sheet(
      (s, t, p) => {
        const r = (half - 0.012) * (1 - 2 * s);
        const y = y0 + (y1 - y0) * t;
        const weaveBump = 0.0032 * Math.sin((y / 0.028) * Math.PI * 2) * Math.sin((r / 0.028) * Math.PI * 2);
        p.set(lin(y, postF) - bow(r) + weaveBump, y, r);
      },
      44,
      44,
      0.012,
    ),
    weave,
    g,
    { project: o.project, within: o.within, shade: 0.6 },
  );
  // upright stakes of the back, standing proud of the weave on the outside
  const stakes: THREE.BufferGeometry[] = [];
  for (let i = 1; i < 8; i++) {
    const r = half - (2 * half * i) / 8;
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 5; k++) {
      const y = y0 + ((y1 - y0) * k) / 5;
      pts.push(new THREE.Vector3(lin(y, postF) - bow(r) - 0.014, y, r));
    }
    stakes.push(sweep(pts, 0.006, { radial: 6, step: 0.03 }));
  }
  S.mesh(`${name}: back stakes`, merged(stakes), cane, g, { project: false, shade: 0.6 });

  // arches and middle leg under each arm
  for (const side of [1, -1]) {
    const tag = side > 0 ? 'near' : 'far';
    const parts = [
      sweep(line(prof.archBack, side * half), 0.012, { radial: 8, step: 0.008 }),
      sweep(line(prof.archMid, side * half), 0.012, { radial: 8, step: 0.008 }),
      sweep(line(prof.archFront, side * half), 0.012, { radial: 8, step: 0.008 }),
      sweep(line(prof.midLeg, side * half), wrapped(0.015), { radial: 8, step: 0.0045 }),
    ];
    const m = S.mesh(`${name}: ${tag} arches and middle leg`, merged(parts), cane, g, { project: o.project, within: o.within, shade: 0.64 });
    if (side > 0) out.nearArches = m;
    if (o.erase !== false && o.project !== false) {
      g.updateWorldMatrix(true, false);
      for (const pl of [prof.archBack, prof.archMid, prof.archFront, prof.midLeg]) {
        const w = line(pl, side * half).map((p) => p.applyMatrix4(g.matrixWorld));
        for (let i = 0; i + 1 < w.length; i++) S.eraseRod(w[i], w[i + 1], 0.014);
      }
    }
  }

  // seat ring, woven seat and stretchers
  const fB = lin(o.seat, postF);
  const fF = prof.hoop[prof.hoop.length - 1][0];
  const ring = (y: number, inset: number): THREE.Vector3[] => [
    new THREE.Vector3(fF - inset, y, half - inset),
    new THREE.Vector3(fF + 0.012 - inset, y, 0),
    new THREE.Vector3(fF - inset, y, -half + inset),
    new THREE.Vector3((fF + fB) / 2, y, -half + inset - 0.004),
    new THREE.Vector3(fB + inset, y, -half + inset),
    new THREE.Vector3(fB - 0.014 + inset, y, 0),
    new THREE.Vector3(fB + inset, y, half - inset),
    new THREE.Vector3((fF + fB) / 2, y, half - inset + 0.004),
  ];
  const under = { project: false, shade: 0.58 } as const;
  S.mesh(`${name}: seat ring`, sweep(ring(o.seat, 0), wrapped(0.016), { radial: 8, step: 0.0045, closed: true }), cane, g, under);
  S.mesh(`${name}: stretcher ring`, sweep(ring(0.13, 0.002), 0.011, { radial: 8, step: 0.012, closed: true }), cane, g, under);
  S.mesh(
    `${name}: woven seat`,
    sheet(
      (s, t, p) => {
        const f = fB + 0.012 + (fF - fB - 0.024) * s;
        const r = (half - 0.012) * (1 - 2 * t);
        const dish = 0.018 * (1 - Math.pow(Math.abs(2 * s - 1), 2.2)) * (1 - Math.pow(Math.abs(2 * t - 1), 2.2));
        p.set(f, o.seat + 0.016 - dish + 0.003 * Math.sin((f / 0.028) * Math.PI * 2) * Math.sin((r / 0.028) * Math.PI * 2), r);
      },
      40,
      40,
      0.014,
    ),
    weave,
    g,
    under,
  );
  // skirting of looped cane under the front of the seat
  const loops: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const r0 = half - 0.03 - (i * (2 * half - 0.06)) / 6;
    const r1 = r0 - (2 * half - 0.06) / 6;
    loops.push(
      sweep([new THREE.Vector3(fF, o.seat, r0), new THREE.Vector3(fF + 0.004, o.seat - 0.085, (r0 + r1) / 2), new THREE.Vector3(fF, o.seat, r1)], 0.0065, { radial: 6, step: 0.012 }),
    );
  }
  if (o.loops) S.mesh(`${name}: front loops`, merged(loops), cane, g, under);
  return out;
}

/** Extends a traced side line down to the ground. */
const toGround = (pts: P2[], f: number): P2[] => [...pts, [f, pts[pts.length - 1][1] * 0.5], [f, 0]];

/**
 * The painted armchair. Its near side is traced on the canvas and set in the
 * vertical plane of the near arm; the far rail is traced where it shows behind
 * the hands; the rest of the far side mirrors the near one.
 */
export function buildChair(a: AtelierContext, S: Studio): { group: THREE.Group; parts: Record<string, THREE.Mesh>; profile: CaneProfile } {
  const g = a.group('wicker armchair');
  g.position.set(CHAIR.x, 0, CHAIR.z);
  g.rotation.y = -CHAIR.yaw;
  g.updateMatrixWorld(true);
  const right = new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld);
  const onSide = (side: number) => {
    const p0 = new THREE.Vector3(0, 0, side * CHAIR.half).applyMatrix4(g.matrixWorld);
    return ([u, v]: UV): P2 => {
      const q = g.worldToLocal(S.onPlane(u, v, p0, right));
      return [q.x, q.y];
    };
  };
  const near = onSide(1);
  const far = onSide(-1);

  const hoopNear = toGround(T.NEAR_HOOP.map(near), 0.289);
  const farTraced = T.FAR_RAIL.map(far);
  const hoopFar = toGround([hoopNear[0], hoopNear[1], ...farTraced], 0.291);
  const post = T.NEAR_POST.map(near);
  const profile: CaneProfile = {
    hoop: hoopNear,
    post: toGround(post, post[post.length - 1][0] + 0.002),
    archBack: [...T.ARCH_BACK.map(near), [post[post.length - 1][0] + 0.004, 0.3]],
    archMid: T.ARCH_MID.map(near),
    archFront: T.ARCH_FRONT.map(near),
    midLeg: (() => {
      const top = near(T.ARCH_FRONT[T.ARCH_FRONT.length - 2]);
      const low = near(T.ARCH_MID[T.ARCH_MID.length - 1]);
      return [top, low, [low[0], 0.2], [low[0] + 0.001, 0]] as P2[];
    })(),
  };
  // the strip of woven back the painter saw between the near post and the sitter's back
  a.erase(T.CHAIR_BACK, 3);
  const parts = caneFrame(S, g, 'armchair', CHAIR.half, profile, T.PAINT.cane, T.PAINT.weave, { farHoop: hoopFar, seat: CHAIR.seat });
  a.block(CHAIR.x, CHAIR.z, 0.36);
  return { group: g, parts, profile };
}

/** A settee of the same cane work, wider and never on the canvas: paint comes from the chair's own. */
export function buildBench(a: AtelierContext, S: Studio, profile: CaneProfile, x: number, z: number, yaw: number): THREE.Group {
  const g = a.group('wicker bench');
  g.position.set(x, a.ground(x, z), z);
  g.rotation.y = -yaw;
  g.updateMatrixWorld(true);
  const half = 0.62;
  caneFrame(S, g, 'bench', half, profile, T.PAINT.cane, T.PAINT.weave, { seat: CHAIR.seat, project: false, erase: false, loops: true });
  // a middle pair of legs and a cushion roll for the longer seat
  const post = profile.post;
  const fF = profile.hoop[profile.hoop.length - 1][0];
  const fB = post[post.length - 1][0];
  S.mesh(
    'bench: middle legs',
    merged([
      sweep([new THREE.Vector3(fF, CHAIR.seat, 0), new THREE.Vector3(fF + 0.004, 0, 0)], 0.015, { radial: 8, step: 0.05 }),
      sweep([new THREE.Vector3(fB, CHAIR.seat, 0), new THREE.Vector3(fB - 0.004, 0, 0)], 0.015, { radial: 8, step: 0.05 }),
    ]),
    T.PAINT.cane,
    g,
    { project: false },
  );
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  for (const r of [-0.4, 0, 0.4]) a.block(x - r * s, z + r * c, 0.33);
  return g;
}
