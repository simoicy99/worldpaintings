import * as THREE from 'three';
import type { PainterView } from './canvas';

/*
 * Small physical details for the white rearing horse: the eye, the nostrils and mouth, the bridle
 * and reins, the forelock and the mane locks. Each point is found by a Raycaster from the painter's
 * eye through its picture point onto the sculpted head itself, then lifted a few millimetres along
 * the real surface normal, so the details follow the head round, from the painter's place and when
 * walking. They are one static mesh with its own vertex-coloured material.
 */

type UV = [number, number];
/** metres about a feature centre: x to the right, y up */
type Pt = [number, number];
interface Surf { p: THREE.Vector3; n: THREE.Vector3 }

const DEPTH = 10;
const HEAD_NEAR = 9;
const HEAD_FAR = 10.2;

/** every detail goes into one buffer: a single draw call */
class Bake {
  private readonly p: number[] = [];
  private readonly c: number[] = [];
  private readonly ix: number[] = [];

  private vert(v: THREE.Vector3, col: THREE.Color): number {
    this.p.push(v.x, v.y, v.z);
    this.c.push(col.r, col.g, col.b);
    return this.p.length / 3 - 1;
  }

  /** a filled patch: a fan from its centre round an ordered outline */
  fan(centre: Surf, ring: Surf[], col: THREE.Color): void {
    const c = this.vert(centre.p, col);
    const idx = ring.map((s) => this.vert(s.p, col));
    for (let i = 0; i < idx.length; i++) this.ix.push(c, idx[i], idx[(i + 1) % idx.length]);
  }

  /** a tapered ribbon that lies on the surface: its section is flat along the normal, widths in metres */
  ribbon(s: Surf[], w: number[], col: THREE.Color, closed = false): void {
    const K = s.length;
    const M = 6;
    const rings: number[][] = [];
    for (let k = 0; k < K; k++) {
      const a = s[closed ? (k - 1 + K) % K : Math.max(0, k - 1)].p;
      const b = s[closed ? (k + 1) % K : Math.min(K - 1, k + 1)].p;
      const T = b.clone().sub(a).normalize();
      const N = s[k].n;
      const side = new THREE.Vector3().crossVectors(T, N).normalize();
      const r = w[k];
      const ring: number[] = [];
      for (let j = 0; j < M; j++) {
        const th = (j / M) * Math.PI * 2;
        // the bottom of the section sits on the surface, the top rises 0.9 r above it
        const q = s[k].p.clone().addScaledVector(side, Math.cos(th) * r).addScaledVector(N, (Math.sin(th) + 1) * r * 0.45);
        ring.push(this.vert(q, col));
      }
      rings.push(ring);
    }
    const segs = closed ? K : K - 1;
    for (let k = 0; k < segs; k++) {
      const A = rings[k];
      const B = rings[(k + 1) % K];
      for (let j = 0; j < M; j++) {
        const j1 = (j + 1) % M;
        this.ix.push(A[j], B[j], A[j1], A[j1], B[j], B[j1]);
      }
    }
  }

  geometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    geo.setIndex(this.ix);
    geo.computeVertexNormals();
    return geo;
  }
}

/* outline generators, in metres about a centre */

/** almond: pointed corners, the inner corner a little higher */
const almond = (rx: number, ry: number, n: number): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2;
    return [rx * Math.cos(t), ry * Math.sin(t) * (1 - 0.3 * Math.cos(t))] as Pt;
  });

/** an arc of the almond between two angles, for the lids */
const arc = (rx: number, ry: number, t0: number, t1: number, n: number): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const t = t0 + ((t1 - t0) * i) / (n - 1);
    return [rx * Math.cos(t), ry * Math.sin(t) * (1 - 0.3 * Math.cos(t))] as Pt;
  });

/** split teardrop: round end low, narrower point high, turned by rot */
const drop = (L: number, W: number, n: number, rot: number): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2;
    const c = Math.cos(t);
    const x = W * Math.sin(t) * (0.55 + (0.45 * (1 - c)) / 2);
    const y = (L * c) / 2;
    return [x * Math.cos(rot) - y * Math.sin(rot), x * Math.sin(rot) + y * Math.cos(rot)] as Pt;
  });

/** width profile that swells in the middle and tapers to both ends */
const swell = (n: number, lo: number, hi: number): number[] =>
  Array.from({ length: n }, (_, i) => lo + (hi - lo) * Math.sin((Math.PI * i) / (n - 1)));

/**
 * Adds the small physical details of the white rearing horse to group g. `horse` is the sculpted
 * mesh; every picture point is resolved against its actual surface.
 */
export function addWhiteHorseDetails(g: THREE.Group, horse: THREE.Mesh, view: PainterView): void {
  horse.updateMatrixWorld(true);
  const geo = horse.geometry as THREE.BufferGeometry;
  const eye = view.eye;
  // metres across the whole picture at the head's depth
  const mU = view.W * view.mpp(DEPTH);
  const mV = view.H * view.mpp(DEPTH);
  const ray = new THREE.Raycaster();
  const cache = new Map<string, Surf | null>();
  const bake = new Bake();
  const tA = new THREE.Vector3();
  const tB = new THREE.Vector3();
  const tC = new THREE.Vector3();
  const tN = new THREE.Vector3();

  /** the outward normal at a hit, interpolated from the mesh's vertex normals when it has them */
  const normalAt = (h: THREE.Intersection): THREE.Vector3 => {
    const f = h.face as THREE.Face;
    const nrm = geo.getAttribute('normal') as THREE.BufferAttribute | undefined;
    if (!nrm) return f.normal.clone();
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    THREE.Triangle.getBarycoord(h.point, tA.fromBufferAttribute(pos, f.a), tB.fromBufferAttribute(pos, f.b), tC.fromBufferAttribute(pos, f.c), tN);
    const n = new THREE.Vector3()
      .addScaledVector(tA.fromBufferAttribute(nrm, f.a), tN.x)
      .addScaledVector(tB.fromBufferAttribute(nrm, f.b), tN.y)
      .addScaledVector(tC.fromBufferAttribute(nrm, f.c), tN.z);
    return n.lengthSq() > 1e-12 ? n.normalize() : f.normal.clone();
  };

  /*
   * view.uvz reads a ray against right, up and axis. view.up is world up, which is not perpendicular to
   * the optical axis, so view.at (the pixel route) lands a little off where uvz reads it; that is why
   * the eyes and nostrils split vertically. The exact inverse of uvz uses the dual basis of (right, up,
   * axis). It is built from clones so the shared view is never mutated.
   */
  const dR = new THREE.Vector3().crossVectors(view.up, view.axis);
  const det = view.right.dot(dR);
  const dualR = dR.clone().multiplyScalar(1 / det);
  const dualU = new THREE.Vector3().crossVectors(view.axis, view.right).multiplyScalar(1 / det);
  const dualA = new THREE.Vector3().crossVectors(view.right, view.up).multiplyScalar(1 / det);
  /** unnormalised ray through picture point (u, v) with unit depth along the axis */
  const rayDir = (u: number, v: number): THREE.Vector3 =>
    dualA.clone().addScaledVector(dualR, (u - 0.5) * 2 * view.tanH).addScaledVector(dualU, (0.5 - v) * 2 * view.tanV);

  /** the head surface seen from the painter's eye through picture point (u, v), restricted to the head's depth */
  const hitAt = (u: number, v: number): Surf | null => {
    const key = `${u.toFixed(5)},${v.toFixed(5)}`;
    const known = cache.get(key);
    if (known !== undefined) return known;
    const dir = rayDir(u, v).normalize();
    ray.set(eye, dir);
    let out: Surf | null = null;
    for (const h of ray.intersectObject(horse, false)) {
      const depth = h.point.clone().sub(eye).dot(view.axis);
      if (depth < HEAD_NEAR || depth > HEAD_FAR) continue;
      // the muzzle is 9.45-9.55m deep and the neck 9.7m+, so the chest behind the muzzle is never hit here
      if (v > 0.441 && u > 0.48 && depth > 9.6) continue;
      const n = normalAt(h);
      if (n.dot(dir) > 0) n.negate();
      out = { p: h.point.clone(), n };
      break;
    }
    cache.set(key, out);
    return out;
  };

  /** the surface at (u, v), lifted off by `off` metres along its normal */
  const at = (u: number, v: number, off: number): Surf | null => {
    const s = hitAt(u, v);
    return s && { p: s.p.clone().addScaledVector(s.n, off), n: s.n };
  };

  const C = (hex: string) => new THREE.Color(hex);
  const uvOf = (cu: number, cv: number, pts: Pt[]): UV[] => pts.map(([x, y]) => [cu + x / mU, cv - y / mV]);
  const lift = (uvs: UV[], off: number): Surf[] => uvs.flatMap(([u, v]) => {
    const s = at(u, v, off);
    return s ? [s] : [];
  });

  /** a filled shape in metres about (cu, cv) */
  const patch = (cu: number, cv: number, pts: Pt[], off: number, hex: string) => {
    const c = at(cu, cv, off);
    const ring = lift(uvOf(cu, cv, pts), off);
    // no bridging: a missed vertex, or one over 6cm from the centre, leaves the patch unfilled
    if (c && ring.length === pts.length && ring.length >= 3 && ring.every((q) => q.p.distanceTo(c.p) <= 0.06)) {
      bake.fan(c, ring, C(hex));
    }
  };

  /**
   * a strap or lip line along a Catmull-Rom curve through picture points, projected back onto the head.
   * Runs of hits are kept apart so a missed sample never bridges a gap. Radius r is in metres; a sheen
   * sits along the top of the strap, and bronze is never drawn across a miss.
   */
  const strap = (ctl: UV[], off: number, hex: string, r: number, sheen: boolean): boolean => {
    const runs: { s: Surf[]; w: number[] }[] = [];
    let cur: { s: Surf[]; w: number[] } | null = null;
    for (const [u, v, t] of catmull(ctl, mU, mV)) {
      const q = at(u, v, off);
      if (!q) {
        cur = null;
        continue;
      }
      // a gap of more than 7cm between consecutive hits breaks the ribbon rather than bridging it
      if (cur && cur.s[cur.s.length - 1].p.distanceTo(q.p) > 0.07) cur = null;
      if (!cur) {
        cur = { s: [], w: [] };
        runs.push(cur);
      }
      cur.s.push(q);
      cur.w.push(r * (0.78 + 0.22 * Math.sin(Math.PI * t)));
    }
    for (const run of runs) {
      if (run.s.length < 2) continue;
      bake.ribbon(run.s, run.w, C(hex));
      if (sheen) {
        const hi = run.s.map((q) => ({ p: q.p.clone().addScaledVector(q.n, 0.0062), n: q.n }));
        bake.ribbon(hi, run.w.map(() => 0.0011), C('#d9a95e'));
      }
    }
    return runs.some((run) => run.s.length >= 2);
  };

  /** a tapered stroke through picture points, widths in metres */
  const stroke = (uvs: UV[], w: number[], off: number, hex: string, closed = false) => {
    const s: Surf[] = [];
    const ws: number[] = [];
    uvs.forEach(([u, v], i) => {
      const q = at(u, v, off);
      if (q) {
        s.push(q);
        ws.push(w[i]);
      }
    });
    if (s.length >= 2) bake.ribbon(s, ws, C(hex), closed && s.length === uvs.length);
  };

  /* eye: a dark glossy almond in its socket, the lids framing it, a warm ivory catchlight */
  const EU = 0.4949;
  const EV = 0.407;
  patch(EU, EV, almond(0.021, 0.0115, 18).map(([x, y]) => [x, y + 0.0045] as Pt), 0.0009, '#4b3123'); // lid shadow
  patch(EU, EV, almond(0.0175, 0.0088, 22), 0.0016, '#0c0806'); // layer 1: dark socket
  patch(EU, EV + 0.0008, almond(0.0105, 0.0066, 16), 0.0026, '#160e09'); // layer 2: raised iris, reads on oblique angles
  stroke(uvOf(EU, EV, arc(0.0185, 0.0096, Math.PI, 0, 10)), swell(10, 0.0007, 0.0021), 0.0021, '#22160f'); // upper lid
  stroke(uvOf(EU, EV, arc(0.0172, 0.0084, 0, -Math.PI, 10)), swell(10, 0.0004, 0.0010), 0.0016, '#3a2619'); // lower lid
  patch(EU, EV, almond(0.001, 0.0009, 8).map(([x, y]) => [x - 0.0052, y + 0.0028] as Pt), 0.0036, '#fff6e0'); // ivory pinpoint

  /* nostrils: recessed dark umber, dusty rose rims, touching the surface */
  /* nostrils: teardrops, deep warm almost-black, with a soft earthen rim, turned slightly opposite ways */
  const nostrils: [number, number, number, number][] = [[0.4986, 0.453, -0.18, 1], [0.4903, 0.454, 0.18, 0.85]];
  for (const [nu, nv, rot, wd] of nostrils) {
    patch(nu, nv, drop(0.043, 0.0175 * wd, 18, rot), 0.0008, '#1d120b');
    stroke(uvOf(nu, nv, drop(0.0448, 0.0192 * wd, 18, rot)), new Array(18).fill(0.0011), 0.0012, '#8c6a52', true);
  }

  /* mouth: a thin dark natural curve, lifted off the muzzle; a soft highlight sits below it only where it attaches */
  const mouth: UV[] = [[0.4897, 0.459], [0.4918, 0.4633], [0.495, 0.4652], [0.4997, 0.4646]];
  if (strap(mouth, 0.002, '#3b261c', 0.0026, false)) {
    stroke(mouth.map(([u, v]) => [u, v + 0.0007] as UV), [0.0008, 0.0008, 0.0008, 0.0008], 0.0032, '#dcb9a4');
  }

  /* tack: russet browband with a brass buckle, cheek strap tucked behind the mouth, bit at the corner */
  strap([[0.487, 0.381], [0.4925, 0.3855], [0.497, 0.389], [0.5035, 0.4005], [0.509, 0.415]], 0.002, '#7a3f23', 0.007, true);
  patch(0.497, 0.389, ell(0.0028, 0.0018, 10), 0.003, '#c4983f');
  strap([[0.487, 0.381], [0.4845, 0.4065], [0.482, 0.432], [0.4845, 0.4475], [0.4886, 0.4578]], 0.002, '#7a3f23', 0.007, true);
  patch(0.482, 0.432, ell(0.0016, 0.0013, 8), 0.0030, '#a77c3c'); // small bronze fitting on the cheek strap
  patch(0.4886, 0.4578, ell(0.0024, 0.0017, 10), 0.0026, '#c4983f');

  /* two thin warm reins from the bit corners, sagging to the handler's hand */
  const hand = eye.clone().addScaledVector(rayDir(0.512, 0.48), 10.3);
  const across = view.right.clone().multiplyScalar(0.006);
  const toward = view.axis.clone().negate();
  const rein = (su: number, sv: number, sgn: number) => {
    const s0 = at(su, sv, 0.002);
    if (!s0) return;
    const H = hand.clone().addScaledVector(across, sgn);
    const mid = s0.p.clone().lerp(H, 0.5).add(new THREE.Vector3(0, -0.07, 0));
    const path: Surf[] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const p = s0.p.clone().multiplyScalar((1 - t) * (1 - t)).addScaledVector(mid, 2 * (1 - t) * t).addScaledVector(H, t * t);
      path.push({ p, n: toward });
    }
    bake.ribbon(path, path.map(() => 0.0011), C('#8a5a33'));
  };
  rein(0.4886, 0.4578, -1);
  rein(0.4886, 0.4578, 1);

  /* forelock: a swept cream lock from the top of the head */
  stroke([[0.489, 0.383], [0.4935, 0.3865], [0.4985, 0.3915], [0.5005, 0.3965]], [0.0068, 0.006, 0.0042, 0.0018], 0.003, '#efe4c6');

  /* mane: twelve tapered locks from the crest down to the neck; each has a seeded organic bow, a pointed tip
   * and an offwhite, ochre or ash tone, so no two sit as identical parallel rods */
  const seed = (i: number, k: number): number => {
    const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const locktones = ['#efe6cc', '#dccb92', '#b9914f', '#8d8b86'];
  for (let i = 0; i < 12; i++) {
    const k = i / 11;
    const r1 = seed(i, 1);
    const r2 = seed(i, 2);
    const r3 = seed(i, 3);
    const s0: UV = [0.4885 - 0.0012 * (i % 3), 0.3825 + 0.0009 * (i % 4)];
    const e: UV = [0.45 + 0.002 * ((i * 7) % 3 - 1), 0.4 + 0.033 * k];
    const bow = (r1 - 0.5) * 0.0045;
    const pts: UV[] = [];
    const ws: number[] = [];
    for (let j = 0; j < 6; j++) {
      const t = j / 5;
      pts.push([
        s0[0] + (e[0] - s0[0]) * t + bow * Math.sin(Math.PI * t),
        s0[1] + (e[1] - s0[1]) * t + 0.0018 * Math.sin(Math.PI * t) * (0.6 + r2),
      ]);
      ws.push(0.0046 * Math.pow(1 - t, 1.1) + 0.0002); // tapers to a fine point
    }
    stroke(pts, ws, 0.002 + 0.0008 * (i % 3), locktones[Math.floor(r3 * locktones.length)]);
  }

  const mesh = new THREE.Mesh(
    bake.geometry(),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, side: THREE.DoubleSide, fog: false }),
  );
  mesh.name = 'white-rearing:details';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
}

/**
 * uniform Catmull-Rom through picture points; each segment gets 8-13 samples, about 1.6 cm apart in
 * metres (mU, mV metres per picture). Returns [u, v, t] with t the fraction along the whole curve.
 */
function catmull(ctl: UV[], mU: number, mV: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  const last = ctl.length - 1;
  const f = (a: number, b: number, c: number, d: number, s: number) =>
    0.5 * (2 * b + (-a + c) * s + (2 * a - 5 * b + 4 * c - d) * s * s + (-a + 3 * b - 3 * c + d) * s * s * s);
  for (let i = 0; i < last; i++) {
    const p0 = ctl[Math.max(0, i - 1)];
    const p1 = ctl[i];
    const p2 = ctl[i + 1];
    const p3 = ctl[Math.min(last, i + 2)];
    const len = Math.hypot((p2[0] - p1[0]) * mU, (p2[1] - p1[1]) * mV);
    const n = Math.min(13, Math.max(8, Math.round(len / 0.016)));
    for (let k = 0; k < n; k++) {
      const s = k / n;
      out.push([f(p0[0], p1[0], p2[0], p3[0], s), f(p0[1], p1[1], p2[1], p3[1], s), (i + s) / last]);
    }
  }
  out.push([ctl[last][0], ctl[last][1], 1]);
  return out;
}

/** an ellipse in metres about the origin */
function ell(rx: number, ry: number, n: number): Pt[] {
  return Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2;
    return [rx * Math.cos(t), ry * Math.sin(t)] as Pt;
  });
}
