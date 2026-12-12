import * as THREE from 'three';
import { Batch, PAL, mix, rng } from './kit';

/**
 * Printed walkers for the Shin-Ōhashi deck: a jointed body (two-bone legs and arms solved to planted
 * and lifted feet and to the hands' grips), cloth lofted through rings with flat bokashi colour, and
 * the rain gear of the print — ribbed wagasa, straw kasa, straw mat, straw mino.
 *
 * Every person is built facing +x with +z on their right and y up. Closed volumes go into one batch
 * that also carries an inverted-hull key line; open sheets (canopies, mats, sleeves) into another,
 * inked only along their cut edges, as a key block would.
 */

type V3 = THREE.Vector3;
const V = (x = 0, y = 0, z = 0): V3 => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const LIGHT = V(-0.35, 0.82, 0.45).normalize();

export const TABI = 0xe9e1d0;
export const GETA = 0x6b5a48;
export const HAIR = 0x2c2826;
export const LOIN = 0xe8e0cc;

export interface Ink {
  b: Batch; // closed volumes, outlined
  o: Batch; // open sheets
  drips: number[]; // rain shed off rims and mats, as line pairs
}
export const newInk = (): Ink => ({ b: new Batch(), o: new Batch(), drips: [] });

// ------------------------------------------------------------------ materials and assembly
/** Inverted-hull key line: back faces pushed out about 1.3 px, held thin on distant figures. */
export function hullMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'figure-key-hull',
    uniforms: {
      color: { value: new THREE.Color(PAL.key) },
      px: { value: 1.35 },
      viewH: { value: 600 },
      maxW: { value: 0.011 },
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float px;
      uniform float viewH;
      uniform float maxW;
      varying float vFace;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        vFace = dot(n, normalize(-mv.xyz));
        float w = min(maxW, px * (-mv.z) * 2.0 / (projectionMatrix[1][1] * viewH));
        mv.xyz += n * w;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      varying float vFace;
      void main() {
        if (vFace > 0.0) discard;
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
const viewSize = new THREE.Vector2();

export interface InkMats {
  solid: THREE.Material;
  key: THREE.Material;
  hull: THREE.ShaderMaterial;
  drip: THREE.Material;
}

/** Turns an ink set into meshes under one group. */
export function inkGroup(ink: Ink, m: InkMats, name: string): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  if (!ink.b.empty) {
    const body = ink.b.mesh(m.solid, name + ':colour');
    const hull = new THREE.Mesh(body.geometry, m.hull);
    hull.name = name + ':outline';
    hull.onBeforeRender = (renderer) => {
      renderer.getDrawingBufferSize(viewSize);
      m.hull.uniforms.viewH.value = viewSize.y;
    };
    g.add(body, hull);
  }
  if (!ink.o.empty) g.add(ink.o.mesh(m.solid, name + ':sheets'));
  if (ink.b.hasLines) g.add(ink.b.lines(m.key, name));
  if (ink.o.hasLines) g.add(ink.o.lines(m.key, name + ':sheets'));
  if (ink.drips.length) {
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.Float32BufferAttribute(ink.drips, 3));
    const d = new THREE.LineSegments(dg, m.drip);
    d.name = name + ':drips';
    g.add(d);
  }
  return g;
}

// ------------------------------------------------------------------ geometry helpers
interface Ring {
  c: V3;
  f: V3; // a = 0 direction
  s: V3; // a = pi/2 direction
  rx: number;
  rz: number;
  col: number;
  jag?: (a: number) => number; // radius multiplier round the ring
  lift?: (a: number) => number; // raises (+) or lowers (-) the ring's points
}

/** Smooth cloth tube through the rings, colour per ring (the bokashi), a faint form shade only. */
function loft(b: Batch, rings: Ring[], n: number, arc: [number, number] = [0, Math.PI * 2]): V3[][] {
  const full = arc[1] - arc[0] >= Math.PI * 2 - 1e-6;
  const cols = full ? n : n + 1;
  const pts: V3[] = [];
  const cs: THREE.Color[] = [];
  const ns: V3[] = [];
  const rows: V3[][] = [];
  for (const r of rings) {
    const row: V3[] = [];
    for (let i = 0; i < cols; i += 1) {
      const a = arc[0] + (i / n) * (arc[1] - arc[0]);
      const m = r.jag ? r.jag(a) : 1;
      const dir = r.f.clone().multiplyScalar(Math.cos(a) * r.rx).addScaledVector(r.s, Math.sin(a) * r.rz);
      const p = r.c.clone().addScaledVector(dir, m);
      if (r.lift) p.y += r.lift(a);
      const nn = r.f.clone().multiplyScalar(Math.cos(a) / Math.max(r.rx, 1e-3)).addScaledVector(r.s, Math.sin(a) / Math.max(r.rz, 1e-3)).normalize();
      row.push(p);
      pts.push(p);
      ns.push(nn);
      const shade = 1 - 0.08 * (1 - Math.max(0, nn.dot(LIGHT)));
      cs.push(new THREE.Color(r.col).multiplyScalar(shade));
    }
    rows.push(row);
  }
  const idx: number[] = [];
  for (let j = 0; j + 1 < rings.length; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const i1 = full ? (i + 1) % n : i + 1;
      const a = j * cols + i;
      const b2 = j * cols + i1;
      const c = (j + 1) * cols + i1;
      const d = (j + 1) * cols + i;
      idx.push(a, b2, c, a, c, d);
    }
  }
  b.raw(pts, cs, ns, idx);
  return rows;
}
const closed = (row: V3[]): V3[] => [...row, row[0]];

/** A ring frame square to the segment a -> b. */
function frameAlong(a: V3, b: V3, hint = UP): { d: V3; f: V3; s: V3 } {
  const d = b.clone().sub(a).normalize();
  let s = new THREE.Vector3().crossVectors(d, hint);
  if (s.lengthSq() < 1e-6) s = new THREE.Vector3().crossVectors(d, V(1, 0, 0));
  s.normalize();
  const f = new THREE.Vector3().crossVectors(s, d).normalize();
  return { d, f, s };
}

/** Tapered sleeve or limb tube from a to b with smooth colour. */
function tube(b: Batch, a: V3, c: V3, ra: number, rc: number, col: number, colEnd = col, n = 9): V3[][] {
  const { f, s } = frameAlong(a, c);
  return loft(b, [
    { c: a, f, s, rx: ra, rz: ra, col },
    { c: a.clone().lerp(c, 0.5), f, s, rx: (ra + rc) / 2, rz: (ra + rc) / 2, col: mix(col, colEnd, 0.5) },
    { c, f, s, rx: rc, rz: rc, col: colEnd },
  ], n);
}

/** Two-bone solve: the joint between a and c, bending toward `pole`. */
function ik(a: V3, c: V3, l1: number, l2: number, pole: V3): V3 {
  const d = c.clone().sub(a);
  const len = Math.min(d.length(), (l1 + l2) * 0.999);
  const dir = d.normalize();
  const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const perp = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  return a.clone().addScaledVector(dir, x).addScaledVector(perp, h);
}

function ellipsoid(b: Batch, c: V3, rx: number, ry: number, rz: number, col: number, q?: THREE.Quaternion, detail = 2): void {
  const m = new THREE.Matrix4().compose(c, q ?? new THREE.Quaternion(), V(rx, ry, rz));
  b.add(GEO.sphere(detail), m, col, 0.45);
}
const GEO = {
  spheres: new Map<number, THREE.BufferGeometry>(),
  sphere(detail: number): THREE.BufferGeometry {
    let g = this.spheres.get(detail);
    if (!g) this.spheres.set(detail, (g = new THREE.IcosahedronGeometry(1, detail)));
    return g;
  },
};
export function disposeFigureGeo(): void {
  for (const g of GEO.spheres.values()) g.dispose();
  GEO.spheres.clear();
}

// ------------------------------------------------------------------ specs
export interface Dress {
  kind: 'kimono' | 'coat';
  top: number;
  topFold: number; // tone the top grades into toward its hem
  sleeve?: number;
  under?: number; // under-robe showing below a hitched kimono
  sash: number;
  hem: number; // outer garment hem below the pelvis
  underHem?: number;
  legs: number; // shins (bare skin or white leggings)
  loin?: boolean;
  longSleeve?: boolean;
  hood?: { col: number; towel: number }; // robe pulled up over the head, towel showing at the brow
}
export interface UmbrellaSpec {
  apex: [number, number, number]; // ferrule, body coordinates
  tilt: number; // axis pitched toward the walking direction
  roll: number; // and toward the walker's right
  R: number;
  depth: number;
  ribs: number;
  paper: number;
  length: number; // apex to the end of the handle
  grips: { r?: number; l?: number }; // distance of each gripping hand below the apex
}
export interface PersonSpec {
  x?: number;
  z?: number;
  yaw?: number;
  k?: number;
  lean: number; // trunk pitched forward from vertical
  hunch: number; // upper back curled further
  head: number; // head bowed further (negative lifts the face)
  turn?: number; // face turned toward the walker's right
  crouch: number;
  plant: 1 | -1; // planted foot: +1 right
  reach: number; // planted ankle ahead of the pelvis
  back: number; // other ankle behind the pelvis
  lift: number; // and its height above the deck
  feet: 'bare' | 'geta' | 'waraji';
  dress: Dress;
  hair: 'woman' | 'man' | 'none';
  hands?: { r?: [number, number, number]; l?: [number, number, number] }; // free hands, body coordinates
  umbrella?: UmbrellaSpec;
  kasa?: { R: number; rise: number; col: number; tip?: number };
  mat?: { W: number; col: number };
  mino?: { col: number };
  sword?: boolean;
  pouch?: number;
}
export interface Person {
  apex: V3; // highest point of the gear
  feet: V3[];
  hands: { r: V3; l: V3 };
}

// ------------------------------------------------------------------ the body
export function buildPerson(ink: Ink, p: PersonSpec, gy: (x: number, z: number) => number): Person {
  const b = ink.b;
  const k = p.k ?? 1;
  const yaw = p.yaw ?? 0;
  const fwd = V(Math.cos(yaw), 0, -Math.sin(yaw));
  const right = V(Math.sin(yaw), 0, Math.cos(yaw));
  const org = V(p.x ?? 0, 0, p.z ?? 0);
  const flat = (x: number, z: number): V3 => org.clone().addScaledVector(fwd, x * k).addScaledVector(right, z * k);
  const g0 = gy(org.x, org.z);
  /** body coordinates (metres before scaling, y from the deck under the pelvis) to group coordinates */
  const P = (v: V3): V3 => flat(v.x, v.z).add(V(0, g0 + v.y * k, 0));
  const D = (v: V3): V3 => fwd.clone().multiplyScalar(v.x).addScaledVector(right, v.z).add(V(0, v.y, 0)).normalize();
  const gl = (x: number, z: number): number => {
    const q = flat(x, z);
    return (gy(q.x, q.z) - g0) / k;
  };
  const d = p.dress;
  const skin = PAL.skin;
  const lift = p.feet === 'geta' ? 0.075 : p.feet === 'waraji' ? 0.015 : 0;
  const TH = 0.39;
  const SH = 0.38;
  const AH = 0.072 + lift;
  const hipZ = 0.088;

  // ---- feet first; the pelvis drops until both legs reach
  const plantA = V(p.reach, 0, p.plant * (hipZ + 0.012));
  plantA.y = gl(plantA.x, plantA.z) + AH;
  const swingA = V(-p.back, 0, -p.plant * (hipZ + 0.012));
  swingA.y = gl(swingA.x, swingA.z) + AH + p.lift;
  let hipY = TH + SH + AH - 0.02 - p.crouch;
  for (const a of [plantA, swingA]) {
    const dz = a.z - Math.sign(a.z) * hipZ;
    const L = (TH + SH) * 0.975;
    hipY = Math.min(hipY, a.y + Math.sqrt(Math.max(0, L * L - a.x * a.x - dz * dz)));
  }
  const tdir = (a: number): V3 => V(Math.sin(a), Math.cos(a), 0);
  const tfront = (a: number): V3 => V(Math.cos(a), -Math.sin(a), 0);
  const pel = V(0, hipY + 0.03, 0);
  const lum = pel.clone().addScaledVector(tdir(p.lean), 0.2);
  const chest = lum.clone().addScaledVector(tdir(p.lean + p.hunch * 0.5), 0.17);
  const neck = chest.clone().addScaledVector(tdir(p.lean + p.hunch), 0.15);
  const ha = p.lean + p.hunch + p.head;
  const headL = neck.clone().addScaledVector(tdir(p.lean + p.hunch + p.head * 0.5), 0.105).addScaledVector(tfront(ha), 0.025);

  const feet: V3[] = [];
  const legCol = d.legs;
  for (const [a, planted] of [[plantA, true], [swingA, false]] as Array<[V3, boolean]>) {
    const side = Math.sign(a.z);
    const hip = V(0, hipY, side * hipZ);
    const knee = ik(hip, a, TH, SH, V(1, 0.15, side * 0.08));
    let pitch = 0;
    const ground = gl(a.x, a.z);
    if (!planted) pitch = Math.asin(Math.min(0.92, Math.max(0, (a.y - ground - lift - 0.03) / 0.2)));
    const splay = 0.12 * side;
    const fdir = V(Math.cos(pitch) * Math.cos(splay), -Math.sin(pitch), Math.cos(pitch) * Math.sin(splay));
    const fup = new THREE.Vector3().crossVectors(V(-fdir.z, 0, fdir.x).normalize(), fdir).normalize();
    // foot frame: origin under the ankle on the sole of the foot
    const sole = a.clone().addScaledVector(fup, -(0.072));
    const F = (x: number, y: number, z: number): V3 => {
      const sideV = new THREE.Vector3().crossVectors(fdir, fup).normalize();
      return P(sole.clone().addScaledVector(fdir, x).addScaledVector(fup, y).addScaledVector(sideV, z));
    };
    const qf = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(D(fdir), D(fup), new THREE.Vector3().crossVectors(D(fdir), D(fup)).normalize()));
    const footCol = p.feet === 'geta' ? TABI : skin;
    tube(b, P(hip), P(knee), 0.068 * k, 0.05 * k, skin, skin, 9);
    ellipsoid(b, P(knee), 0.05 * k, 0.052 * k, 0.05 * k, skin);
    const calf = P(knee.clone().lerp(a, 0.3).addScaledVector(V(-1, 0, 0), 0.012));
    tube(b, P(knee), calf, 0.05 * k, 0.052 * k, legCol, legCol, 8);
    tube(b, calf, P(a), 0.052 * k, 0.034 * k, legCol, legCol, 8);
    // foot: heel, instep and toes as one long rounded body
    ellipsoid(b, F(0.045, 0.034, 0), 0.115 * k, 0.034 * k, 0.046 * k, footCol, qf);
    ellipsoid(b, F(-0.03, 0.04, 0), 0.042 * k, 0.04 * k, 0.04 * k, footCol);
    if (p.feet === 'geta') {
      // two-toothed clog under the split-toe sock
      const gm = (x: number, y: number, sx: number, sy: number, sz: number): void => {
        b.add(BOXG, new THREE.Matrix4().compose(F(x, y, 0), qf, V(sx * k, sy * k, sz * k)), GETA);
      };
      gm(0.05, -0.012, 0.235, 0.022, 0.095);
      gm(0.12, -0.045, 0.024, 0.046, 0.086);
      gm(-0.02, -0.045, 0.024, 0.046, 0.086);
      b.poly([F(0.12, 0.004, -0.03), F(0.09, 0.05, 0), F(0.12, 0.004, 0.03)]);
    } else if (p.feet === 'waraji') {
      b.add(BOXG, new THREE.Matrix4().compose(F(0.05, -0.006, 0), qf, V(0.24 * k, 0.012 * k, 0.09 * k)), PAL.straw);
      b.poly([F(0.14, 0.01, -0.045), F(0.06, 0.06, 0), F(0.14, 0.01, 0.045)]);
      b.poly([F(-0.03, 0.01, -0.045), F(0, 0.085, 0), F(-0.03, 0.01, 0.045)]);
    } else {
      b.poly([F(0.16, 0.035, -0.03), F(0.17, 0.02, 0.0)]);
    }
    feet.push(F(0.05, -lift, 0));
  }

  // ---- loin cloth and lower garment
  const trunkFrame = (a: number): { f: V3; s: V3 } => ({ f: D(tfront(a)), s: right.clone() });
  const kneesL = [ik(V(0, hipY, hipZ), plantA, TH, SH, V(1, 0.15, 0)), ik(V(0, hipY, -hipZ), swingA, TH, SH, V(1, 0.15, 0))];
  const hemRing = (drop: number, col: number, extra: number, lift?: (a: number) => number): Ring => {
    // a hem that wraps both thighs at `drop` below the hip joint
    const t = Math.min(0.95, drop / TH);
    const a1 = V(0, hipY, hipZ).lerp(kneesL[0], t);
    const a2 = V(0, hipY, -hipZ).lerp(kneesL[1], t);
    const c = a1.clone().add(a2).multiplyScalar(0.5);
    return { c: P(c), f: fwd.clone(), s: right.clone(), rx: (Math.abs(a1.x - a2.x) / 2 + 0.13 + extra) * k, rz: (0.2 + extra) * k, col, lift };
  };
  if (d.loin) {
    ellipsoid(b, P(V(-0.01, hipY - 0.02, 0)), 0.12 * k, 0.07 * k, 0.12 * k, LOIN);
    b.add(BOXG, new THREE.Matrix4().compose(P(V(-0.02, hipY - 0.09, 0)), new THREE.Quaternion(), V(0.2 * k, 0.1 * k, 0.07 * k)), LOIN, 0.5);
  }
  const lead = p.plant;
  if (d.kind === 'kimono' && d.under !== undefined) {
    const uh = d.underHem ?? 0.24;
    const rows = loft(b, [
      { c: P(pel.clone().add(V(0, 0.08, 0))), ...trunkFrame(p.lean * 0.6), rx: 0.15 * k, rz: 0.165 * k, col: d.under },
      hemRing(0.06, d.under, 0.02),
      hemRing(uh * 0.6, mix(d.under, PAL.key, 0.06), 0.04),
      hemRing(uh, mix(d.under, PAL.key, 0.14), 0.07, (a) => 0.05 * k * Math.max(0, Math.cos(a - lead * 0.6)) - 0.03 * k * Math.max(0, -Math.cos(a))),
    ], 16);
    b.poly(closed(rows[3]));
    // the overlap of the wrap, opening over the leading knee
    const oi = lead > 0 ? 2 : 14;
    b.poly([rows[1][oi], rows[2][oi], rows[3][oi]]);
    for (const i of [6, 9, 11]) b.poly([rows[2][i], rows[3][i]]);
  }

  // ---- upper garment: hitched kimono or short coat, lofted along the bent spine
  const topCol = d.top;
  const fold = d.topFold;
  const hem = d.hem;
  const tr = (pt: V3, a: number, rx: number, rz: number, col: number, jag?: (a: number) => number): Ring => ({ c: P(pt), ...trunkFrame(a), rx: rx * k, rz: rz * k, col, jag });
  const shoulderL = neck.clone().addScaledVector(tdir(p.lean + p.hunch), -0.035);
  const rings: Ring[] = [];
  if (d.kind === 'coat') {
    rings.push(hemRing(hem, fold, 0.05, (a) => 0.02 * k * Math.cos(a * 2)));
    rings.push(hemRing(hem * 0.45, mix(topCol, fold, 0.6), 0.035));
  } else {
    // the kimono tucked up through the sash: a full, bunched flare over the hips
    rings.push(hemRing(hem, fold, 0.06, (a) => 0.04 * k * Math.max(0, Math.cos(a - lead * 0.5)) + 0.015 * k * Math.sin(a * 5)));
    rings.push(hemRing(hem * 0.4, mix(topCol, fold, 0.6), 0.05));
  }
  rings.push(tr(pel.clone().add(V(0, 0.03, 0)), p.lean, 0.155, 0.175, mix(topCol, fold, 0.35)));
  rings.push(tr(lum, p.lean + p.hunch * 0.25, 0.14, 0.17, topCol));
  rings.push(tr(chest, p.lean + p.hunch * 0.5, 0.135, 0.18, topCol));
  rings.push(tr(shoulderL, p.lean + p.hunch, 0.105, 0.19, mix(topCol, 0xffffff, 0.04)));
  rings.push(tr(neck.clone().addScaledVector(tdir(p.lean + p.hunch), 0.02), p.lean + p.hunch, 0.06, 0.065, topCol));
  const body = loft(b, rings, 16);
  b.poly(closed(body[0]));
  // collar: two lapels crossing left over right down to the sash, and a fold or two at the hem
  const collarTop = body[6];
  const front = (row: V3[], i: number): V3 => row[(i + 16) % 16];
  b.poly([front(collarTop, 2), front(body[5], 1), front(body[4], 0), front(body[3], -1), front(body[2], -1)]);
  b.poly([front(collarTop, -2), front(body[5], -1), front(body[4], 0)]);
  for (const i of [5, 8, 11]) b.poly([body[0][i], body[1][i].clone().lerp(body[2][i], 0.4)]);
  // sash
  const sashLo = pel.clone().addScaledVector(tdir(p.lean), 0.05);
  const sashHi = pel.clone().addScaledVector(tdir(p.lean), d.kind === 'kimono' ? 0.2 : 0.1);
  const sash = loft(b, [
    tr(sashLo, p.lean, 0.16, 0.181, d.sash),
    tr(sashHi, p.lean + p.hunch * 0.15, 0.148, 0.177, d.sash),
  ], 16);
  b.poly(closed(sash[0]));
  b.poly(closed(sash[1]));
  if (d.kind === 'kimono') {
    // knot at the back
    const kn = P(sashLo.clone().lerp(sashHi, 0.5).addScaledVector(tfront(p.lean), -0.17));
    ellipsoid(b, kn, 0.05 * k, 0.07 * k, 0.11 * k, d.sash, new THREE.Quaternion().setFromAxisAngle(right, -p.lean), 1);
  }

  // ---- head
  const face = D(tfront(ha).applyAxisAngle(UP, -(p.turn ?? 0)));
  const hup = D(tdir(ha));
  const hs = new THREE.Vector3().crossVectors(face, hup).normalize();
  const H = P(headL);
  tube(b, P(neck), H.clone().addScaledVector(hup, -0.04 * k), 0.047 * k, 0.044 * k, skin, skin, 8);
  const qh = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(face, hup, hs));
  ellipsoid(b, H, 0.093 * k, 0.106 * k, 0.088 * k, skin, qh);
  const at = (f: number, u: number, s: number): V3 => H.clone().addScaledVector(face, f * k).addScaledVector(hup, u * k).addScaledVector(hs, s * k);
  if (p.hair === 'woman') {
    ellipsoid(b, at(-0.025, 0.03, 0), 0.096 * k, 0.098 * k, 0.098 * k, HAIR, qh);
    ellipsoid(b, at(-0.05, 0.12, 0), 0.075 * k, 0.05 * k, 0.065 * k, HAIR, qh); // shimada bun
    ellipsoid(b, at(-0.1, -0.03, 0), 0.05 * k, 0.05 * k, 0.09 * k, HAIR, qh); // tabo at the nape
    b.poly([at(-0.02, 0.17, -0.06), at(-0.06, 0.15, 0.07)]); // comb
  } else if (p.hair === 'man') {
    ellipsoid(b, at(-0.035, 0.0, 0), 0.085 * k, 0.09 * k, 0.096 * k, HAIR, qh);
    ellipsoid(b, at(0.0, 0.05, 0), 0.08 * k, 0.065 * k, 0.078 * k, mix(skin, 0x9aa0a0, 0.25), qh); // shaven pate
    tube(b, at(-0.06, 0.1, 0), at(0.04, 0.125, 0), 0.016 * k, 0.012 * k, HAIR, HAIR, 5); // topknot
  }
  // a few cut lines for the face
  for (const s of [-1, 1]) {
    b.poly([at(0.087, 0.02, s * 0.018), at(0.08, 0.024, s * 0.048)]);
    b.poly([at(0.09, 0.0, s * 0.02), at(0.085, -0.002, s * 0.042)]);
  }
  b.poly([at(0.094, -0.012, 0), at(0.098, -0.03, 0.004)]);
  b.poly([at(0.085, -0.055, -0.014), at(0.085, -0.056, 0.014)]);

  if (d.hood) {
    // robe drawn up over the head, open round the face; a towel shows at the brow
    const hc = (f: number, u: number): V3 => H.clone().addScaledVector(face, f * k).addScaledVector(hup, u * k);
    const hood = loft(ink.o, [
      { c: hc(-0.02, 0.13), f: face, s: hs, rx: 0.05 * k, rz: 0.06 * k, col: d.hood.col },
      { c: hc(-0.02, 0.05), f: face, s: hs, rx: 0.13 * k, rz: 0.135 * k, col: d.hood.col },
      { c: hc(-0.05, -0.08), f: face, s: hs, rx: 0.15 * k, rz: 0.17 * k, col: mix(d.hood.col, d.topFold, 0.2) },
      { c: P(shoulderL).addScaledVector(face, -0.03 * k), f: D(tfront(p.lean + p.hunch)), s: right.clone(), rx: 0.15 * k, rz: 0.24 * k, col: mix(d.hood.col, d.topFold, 0.4) },
    ], 14, [0.85, Math.PI * 2 - 0.85]);
    b.poly(hood.map((r) => r[0]));
    b.poly(hood.map((r) => r[r.length - 1]));
    b.poly(hood[2]);
    const towel = loft(b, [
      { c: hc(0.0, 0.04), f: face, s: hs, rx: 0.102 * k, rz: 0.1 * k, col: d.hood.towel },
      { c: hc(0.0, 0.075), f: face, s: hs, rx: 0.097 * k, rz: 0.096 * k, col: d.hood.towel },
    ], 12, [-1.3, 1.3]);
    b.poly(towel[0]);
    b.poly(towel[1]);
    // its end hanging at the cheek
    const te = hc(0.05, 0.02).addScaledVector(hs, -0.1 * k);
    ink.o.quad(te, te.clone().addScaledVector(hs, -0.012 * k).add(V(0, -0.16 * k, 0)).addScaledVector(face, -0.02 * k), te.clone().addScaledVector(hs, -0.012 * k).add(V(0, -0.16 * k, 0)).addScaledVector(face, 0.05 * k), te.clone().addScaledVector(face, 0.06 * k), d.hood.towel, true);
  }

  // ---- gear, which decides where the hands go
  let apex = P(headL).addScaledVector(hup, 0.11 * k);
  const handAt: { r?: V3; l?: V3 } = {};
  if (p.hands?.r) handAt.r = P(V(...p.hands.r));
  if (p.hands?.l) handAt.l = P(V(...p.hands.l));
  let gripAxis: V3 | null = null;
  if (p.umbrella) {
    const u = p.umbrella;
    const axisL = V(Math.sin(u.tilt), Math.cos(u.tilt) * Math.cos(u.roll), Math.sin(u.roll)).normalize();
    const axis = D(axisL);
    const top = P(V(...u.apex));
    gripAxis = axis;
    apex = wagasa(ink, top, axis, u.R * k, u.depth * k, u.ribs, u.paper, u.length * k, k);
    if (u.grips.r !== undefined) handAt.r = top.clone().addScaledVector(axis, -u.grips.r * k);
    if (u.grips.l !== undefined) handAt.l = top.clone().addScaledVector(axis, -u.grips.l * k);
  }
  if (p.kasa) apex = kasa(ink, H.clone().addScaledVector(hup, 0.085 * k), hup, face, p.kasa.R * k, p.kasa.rise * k, p.kasa.col, k, p.kasa.tip ?? 0);
  if (p.mat) {
    const m = strawMat(ink, [
      H.clone().addScaledVector(face, 0.17 * k).addScaledVector(hup, 0.03 * k),
      H.clone().addScaledVector(hup, 0.15 * k).addScaledVector(face, 0.02 * k),
      P(neck.clone().addScaledVector(tfront(p.lean + p.hunch), -0.17)),
      P(chest.clone().addScaledVector(tfront(p.lean + p.hunch * 0.5), -0.21)),
      P(lum.clone().addScaledVector(tfront(p.lean), -0.21)),
      P(pel.clone().addScaledVector(tfront(p.lean), -0.19).addScaledVector(tdir(p.lean), -0.16)),
    ], right, p.mat.W * k, p.mat.col, k);
    apex = m.apex;
    handAt.l ??= m.front.clone().addScaledVector(right, -0.13 * k).add(V(0, -0.05 * k, 0));
    handAt.r ??= m.side;
  }
  if (p.mino) mino(ink, P(neck), P(pel.clone().add(V(0, -0.34, 0))), D(tfront(p.lean)), right, p.mino.col, k);

  // ---- arms
  const hands: { r: V3; l: V3 } = { r: V(), l: V() };
  for (const side of [1, -1] as const) {
    const key = side > 0 ? 'r' : 'l';
    const sh = P(chest.clone().addScaledVector(tdir(p.lean + p.hunch * 0.8), 0.115).add(V(0, 0, side * 0.165)));
    let hand = handAt[key] ?? P(pel.clone().add(V(0.12, 0.06, side * 0.2)));
    const UA = 0.27 * k;
    const FA = 0.25 * k;
    const reach = hand.clone().sub(sh);
    if (reach.length() > (UA + FA) * 0.985) hand = sh.clone().addScaledVector(reach.normalize(), (UA + FA) * 0.985);
    const elbow = ik(sh, hand, UA, FA, D(V(-0.35, -1, side * 0.75)));
    const wrist = elbow.clone().lerp(hand, 0.86);
    const sleeve = d.sleeve ?? d.top;
    const sf = mix(sleeve, d.topFold, 0.45);
    tube(b, sh, elbow, 0.075 * k, 0.08 * k, sleeve, sleeve, 9);
    ellipsoid(b, elbow, 0.078 * k, 0.078 * k, 0.078 * k, sleeve, undefined, 1);
    if (d.kind === 'kimono') {
      const cuff = elbow.clone().lerp(wrist, 0.92);
      tube(b, elbow, cuff, 0.08 * k, 0.07 * k, sleeve, sleeve, 9);
      tube(b, cuff, hand, 0.03 * k, 0.028 * k, skin, skin, 6);
      if (d.longSleeve) {
        // hanging tamoto: a deep pocket of cloth under the forearm, open along its front edge
        const e0 = elbow.clone().lerp(sh, 0.1);
        const down = V(0, -1, 0).addScaledVector(fwd, -0.25).normalize();
        const dE = e0.clone().addScaledVector(down, 0.27 * k);
        const dW = cuff.clone().addScaledVector(down, 0.22 * k);
        const out = right.clone().multiplyScalar(side * 0.03 * k);
        ink.o.quad(e0.clone().add(out), cuff.clone().add(out), dW.clone().add(out), dE.clone().add(out), sleeve);
        ink.o.quad(e0.clone().sub(out), cuff.clone().sub(out), dW.clone().sub(out), dE.clone().sub(out), sf);
        ink.o.quad(dE.clone().add(out), dW.clone().add(out), dW.clone().sub(out), dE.clone().sub(out), sf);
        ink.o.poly([e0.clone().add(out), dE.clone().add(out), dW.clone().add(out), cuff.clone().add(out)]);
      }
    } else {
      const cuff = elbow.clone().lerp(wrist, 0.55);
      tube(b, elbow, cuff, 0.08 * k, 0.085 * k, sleeve, sf, 9);
      tube(b, elbow.clone().lerp(cuff, 0.5), hand, 0.038 * k, 0.03 * k, skin, skin, 7);
    }
    // the fist, closed round whatever it holds, thumb on top
    const along = gripAxis && (handAt[key] && p.umbrella?.grips[key] !== undefined) ? gripAxis : hand.clone().sub(wrist).normalize();
    ellipsoid(b, hand, 0.044 * k, 0.05 * k, 0.042 * k, skin, new THREE.Quaternion().setFromUnitVectors(UP, along), 1);
    ellipsoid(b, hand.clone().addScaledVector(along, 0.04 * k).addScaledVector(wrist.clone().sub(hand).normalize(), -0.012 * k), 0.022 * k, 0.026 * k, 0.022 * k, skin, undefined, 1);
    b.poly([hand.clone().addScaledVector(along, 0.03 * k).add(V(0, 0.01 * k, 0)), hand.clone().addScaledVector(along, -0.03 * k).add(V(0, 0.01 * k, 0))]);
    hands[key] = hand;
  }

  if (p.sword) {
    // short sword thrust through the sash, scabbard trailing down behind the near hip
    const s0 = P(sashLo.clone().add(V(0.05, 0.02, -0.19)));
    const s1 = P(sashLo.clone().add(V(-0.5, -0.24, -0.21)));
    tube(b, s0, s1, 0.02 * k, 0.017 * k, HAIR, HAIR, 6);
    tube(b, s0, s0.clone().addScaledVector(s0.clone().sub(s1).normalize(), 0.16 * k), 0.017 * k, 0.017 * k, 0x5a4a3a, 0x5a4a3a, 6);
  }
  if (p.pouch !== undefined) ellipsoid(b, P(sashLo.clone().add(V(-0.02, 0.0, -0.2))), 0.035 * k, 0.045 * k, 0.025 * k, p.pouch, undefined, 1);
  return { apex, feet, hands };
}

const BOXG = new THREE.BoxGeometry(1, 1, 1);

// ------------------------------------------------------------------ wagasa
/**
 * Oiled-paper umbrella: shallow, slightly domed cone of `ribs` bamboo ribs, the paper sagging between
 * them so the rim is scalloped; head paper and cap at the top, runner and stretchers beneath, a bamboo
 * shaft with a bound handle. Rib lines are cut on the outside, ribs and stretchers drawn underneath.
 */
function wagasa(ink: Ink, apex: V3, axis: V3, R: number, depth: number, ribs: number, paper: number, length: number, k: number): V3 {
  const o = ink.o;
  const b = ink.b;
  const e1 = new THREE.Vector3().crossVectors(axis, Math.abs(axis.y) > 0.9 ? V(1, 0, 0) : UP).normalize();
  const e2 = new THREE.Vector3().crossVectors(axis, e1).normalize();
  const T = [0, 0.12, 0.3, 0.55, 0.8, 1];
  const n = ribs * 2;
  const pt = (i: number, t: number): V3 => {
    const a = (i / n) * Math.PI * 2;
    const rib = i % 2 === 0;
    const sag = rib ? 0 : 1;
    const r = R * t * (1 - 0.035 * sag * Math.sin(Math.PI * Math.min(1, t * 1.15)) - (t > 0.97 ? 0.03 * sag : 0));
    const dd = depth * Math.pow(t, 1.18) + sag * depth * 0.035 * Math.sin(Math.PI * t);
    return apex.clone().addScaledVector(axis, -dd).addScaledVector(e1, Math.cos(a) * r).addScaledVector(e2, Math.sin(a) * r);
  };
  const pts: V3[] = [];
  const cs: THREE.Color[] = [];
  const ns: V3[] = [];
  const dark = paper < 0x808080 ? 1 : 0;
  const ribTone = mix(paper, dark ? 0x9b948c : PAL.key, dark ? 0.16 : 0.12);
  for (let j = 0; j < T.length; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const p = pt(i, T[j]);
      pts.push(p);
      ns.push(p.clone().sub(apex).addScaledVector(axis, depth * 2.2).normalize());
      // head paper darker, then a wiped bokashi that lightens toward the rim, rib folds catching the light
      let c = j === 0 || j === 1 ? mix(paper, PAL.key, dark ? 0.25 : 0.35) : mix(paper, dark ? 0x403c3a : 0xb8873e, (1 - T[j]) * 0.25);
      if (i % 2 === 0 && j > 1) c = mix(c, ribTone, 0.6);
      cs.push(new THREE.Color(c));
    }
  }
  const idx: number[] = [];
  for (let j = 0; j + 1 < T.length; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const i1 = (i + 1) % n;
      idx.push(j * n + i, j * n + i1, (j + 1) * n + i1, j * n + i, (j + 1) * n + i1, (j + 1) * n + i);
    }
  }
  o.raw(pts, cs, ns, idx);
  // rim and rib lines on the outside
  const rim: V3[] = [];
  for (let i = 0; i < n; i += 1) rim.push(pt(i, 1));
  o.poly(closed(rim));
  const lift = axis.clone().multiplyScalar(0.006 * k);
  for (let i = 0; i < n; i += 2) o.poly([pt(i, 0.12).add(lift), pt(i, 0.55).add(lift), pt(i, 1).add(lift)]);
  const head: V3[] = [];
  for (let i = 0; i < n; i += 1) head.push(pt(i, 0.3).add(lift));
  o.poly(closed(head));
  // underneath: ribs, a runner on the shaft and its stretchers
  const under = axis.clone().multiplyScalar(-0.008 * k);
  const runner = apex.clone().addScaledVector(axis, -(depth + R * 0.32));
  for (let i = 0; i < n; i += 2) {
    o.poly([pt(i, 0.1).add(under), pt(i, 0.97).add(under)]);
    if (i % 4 === 0) o.poly([runner, pt(i, 0.46).add(under)]);
  }
  // cap, shaft, runner and bound handle
  b.add(CONE, new THREE.Matrix4().compose(apex.clone().addScaledVector(axis, 0.015 * k), new THREE.Quaternion().setFromUnitVectors(UP, axis), V(0.04 * k, 0.05 * k, 0.04 * k)), PAL.key, 0.3);
  const end = apex.clone().addScaledVector(axis, -length);
  tube(b, apex, end, 0.011 * k, 0.012 * k, 0xb59a6c, 0xa88d60, 6);
  tube(b, runner.clone().addScaledVector(axis, 0.05 * k), runner.clone().addScaledVector(axis, -0.06 * k), 0.026 * k, 0.022 * k, PAL.timberDark, PAL.timberDark, 7);
  tube(b, end, end.clone().addScaledVector(axis, 0.2 * k), 0.017 * k, 0.017 * k, 0x4a3e36, 0x4a3e36, 6);
  for (let t = 0.03; t < 0.2; t += 0.035) {
    const c = end.clone().addScaledVector(axis, t * k);
    const ring: V3[] = [];
    for (let i = 0; i <= 6; i += 1) ring.push(c.clone().addScaledVector(e1, Math.cos(i) * 0.018 * k).addScaledVector(e2, Math.sin(i) * 0.018 * k));
    b.poly(ring);
  }
  // rain running off the rib tips
  const r = rng(Math.floor((apex.x * 131 + apex.z * 71) * 1000) & 0xffff);
  for (let i = 0; i < n; i += 2) {
    if (r() < 0.45) continue;
    const t0 = pt(i, 1);
    const len = (0.18 + r() * 0.5) * k;
    const g = 0.03 + r() * 0.06;
    ink.drips.push(t0.x, t0.y - 0.02, t0.z, t0.x - len * 0.09, t0.y - 0.02 - len, t0.z - len * 0.02);
    if (r() < 0.3) ink.drips.push(t0.x - 0.01, t0.y - 0.06 - len - g, t0.z, t0.x - 0.02, t0.y - 0.12 - len - g * 2, t0.z);
  }
  return apex.clone().addScaledVector(axis, 0.06 * k);
}
const CONE = new THREE.ConeGeometry(1, 1, 8);

// ------------------------------------------------------------------ kasa
/** Wide, low straw hat: woven rings and spokes cut as fine lines, cords to the chin. */
function kasa(ink: Ink, crown: V3, up: V3, face: V3, R: number, rise: number, col: number, k: number, tip: number): V3 {
  const axis = up.clone().applyAxisAngle(new THREE.Vector3().crossVectors(face, up).normalize(), tip).normalize();
  const e1 = new THREE.Vector3().crossVectors(axis, face).normalize();
  const e2 = new THREE.Vector3().crossVectors(e1, axis).normalize();
  const apex = crown.clone().addScaledVector(axis, rise);
  const n = 28;
  const T = [0, 0.18, 0.45, 0.75, 1];
  const pts: V3[] = [];
  const cs: THREE.Color[] = [];
  const ns: V3[] = [];
  const at = (i: number, t: number): V3 => {
    const a = (i / n) * Math.PI * 2;
    const dd = rise * (1 - Math.pow(1 - t, 1.6)) + (t > 0.9 ? (t - 0.9) * rise * 0.6 : 0);
    return apex.clone().addScaledVector(axis, -dd).addScaledVector(e1, Math.cos(a) * R * t).addScaledVector(e2, Math.sin(a) * R * t);
  };
  for (const t of T) {
    for (let i = 0; i < n; i += 1) {
      pts.push(at(i, t));
      ns.push(at(i, t).sub(apex).addScaledVector(axis, R).normalize());
      cs.push(new THREE.Color(mix(col, i % 2 ? PAL.strawDark : 0xf0c878, 0.16 + (t > 0.8 ? 0.1 : 0))));
    }
  }
  const idx: number[] = [];
  for (let j = 0; j + 1 < T.length; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const i1 = (i + 1) % n;
      idx.push(j * n + i, j * n + i1, (j + 1) * n + i1, j * n + i, (j + 1) * n + i1, (j + 1) * n + i);
    }
  }
  ink.o.raw(pts, cs, ns, idx);
  const lift = axis.clone().multiplyScalar(0.004 * k);
  ink.o.poly(closed(Array.from({ length: n }, (_, i) => at(i, 1))));
  for (const t of [0.4, 0.7]) ink.o.poly(closed(Array.from({ length: n }, (_, i) => at(i, t).add(lift))));
  for (let i = 0; i < n; i += 2) ink.o.poly([at(i, 0.2).add(lift), at(i, 0.97).add(lift)]);
  // cords
  for (const s of [-1, 1]) ink.b.poly([crown.clone().addScaledVector(e1, s * 0.08 * k), crown.clone().addScaledVector(axis, -0.2 * k).addScaledVector(face, 0.05 * k)]);
  const r = rng(Math.floor(apex.x * 977 + apex.z * 313) & 0xffff);
  for (let i = 0; i < n; i += 3) {
    if (r() < 0.5) continue;
    const t0 = at(i, 1);
    const len = (0.12 + r() * 0.35) * k;
    ink.drips.push(t0.x, t0.y - 0.01, t0.z, t0.x - len * 0.09, t0.y - len, t0.z);
  }
  return apex;
}

// ------------------------------------------------------------------ straw mat
/** A rough straw mat (komo) held over the head and laid down the back, fringed where it ends. */
function strawMat(ink: Ink, spine: V3[], right: V3, W: number, col: number, k: number): { apex: V3; front: V3; side: V3 } {
  const curve = new THREE.CatmullRomCurve3(spine, false, 'centripetal');
  const NV = 16;
  const NU = 10;
  const pts: V3[] = [];
  const cs: THREE.Color[] = [];
  const ns: V3[] = [];
  const grid: V3[][] = [];
  const r = rng(909);
  const strand: number[] = [];
  for (let i = 0; i <= NU; i += 1) strand.push(r());
  for (let j = 0; j <= NV; j += 1) {
    const v = j / NV;
    const c = curve.getPoint(v);
    const tan = curve.getTangent(v);
    const out = new THREE.Vector3().crossVectors(right, tan).normalize(); // away from the body
    if (out.y < 0) out.negate();
    const row: V3[] = [];
    for (let i = 0; i <= NU; i += 1) {
      const u = (i / NU) * 2 - 1;
      const sag = u * u;
      const p = c.clone().addScaledVector(right, u * W * (1 - 0.12 * sag)).addScaledVector(out, -sag * W * 0.25).add(V(0, -sag * W * 0.45 * (0.4 + v), 0));
      row.push(p);
      pts.push(p);
      ns.push(out.clone().addScaledVector(right, u * 0.6).normalize());
      cs.push(new THREE.Color(mix(col, strand[i] < 0.5 ? PAL.strawDark : 0xf3cf86, 0.12 + strand[i] * 0.22 + v * 0.06)));
    }
    grid.push(row);
  }
  const idx: number[] = [];
  const W1 = NU + 1;
  for (let j = 0; j < NV; j += 1) {
    for (let i = 0; i < NU; i += 1) idx.push(j * W1 + i, j * W1 + i + 1, (j + 1) * W1 + i + 1, j * W1 + i, (j + 1) * W1 + i + 1, (j + 1) * W1 + i);
  }
  ink.o.raw(pts, cs, ns, idx);
  // cut edges, short straw strokes along the strands, a ragged fringe at the tail and the sides
  ink.o.poly(grid[0]);
  ink.o.poly(grid.map((row) => row[0]));
  ink.o.poly(grid.map((row) => row[NU]));
  for (let i = 1; i < NU; i += 1) {
    for (let j = 0; j < NV; j += 1) {
      if (r() < 0.55) continue;
      const a = grid[j][i].clone().lerp(grid[j + 1][i], r() * 0.4);
      const bb = grid[j][i].clone().lerp(grid[j + 1][i], 0.55 + r() * 0.45);
      const off = new THREE.Vector3().subVectors(a, curve.getPoint(j / NV)).setLength(0.004 * k);
      ink.o.poly([a.add(off), bb.add(off)]);
    }
  }
  const tail = grid[NV];
  const tan = curve.getTangent(1);
  for (let i = 0; i <= NU; i += 1) {
    const len = (0.05 + r() * 0.09) * k;
    ink.o.poly([tail[i], tail[i].clone().addScaledVector(tan, len).add(V(0, -len * 0.6, 0))]);
    if (i < NU) ink.o.poly([tail[i].clone().lerp(tail[i + 1], 0.5), tail[i].clone().lerp(tail[i + 1], 0.5).addScaledVector(tan, len * 0.6).add(V(0, -len, 0))]);
  }
  for (const i of [0, NU]) {
    for (let j = 2; j <= NV; j += 2) {
      const len = (0.03 + r() * 0.06) * k;
      ink.o.poly([grid[j][i], grid[j][i].clone().add(V(0, -len, 0))]);
      if (r() < 0.6) {
        const t0 = grid[j][i];
        const dl = (0.15 + r() * 0.4) * k;
        ink.drips.push(t0.x, t0.y - len - 0.02, t0.z, t0.x - dl * 0.09, t0.y - len - 0.02 - dl, t0.z);
      }
    }
  }
  let apex = pts[0];
  for (const p of pts) if (p.y > apex.y) apex = p;
  return { apex, front: grid[0][Math.round(NU * 0.2)], side: grid[Math.round(NV * 0.55)][NU] };
}

// ------------------------------------------------------------------ straw raincape
function mino(ink: Ink, neck: V3, knee: V3, front: V3, right: V3, col: number, k: number): void {
  const tiers = 3;
  for (let t = 0; t < tiers; t += 1) {
    const top = neck.clone().lerp(knee, t * 0.3);
    const bot = neck.clone().lerp(knee, Math.min(1, t * 0.3 + 0.45));
    const c0 = mix(col, t % 2 ? PAL.strawDark : 0xf0c878, 0.2);
    const rows = loft(ink.o, [
      { c: top, f: front, s: right, rx: (0.12 + t * 0.06) * k, rz: (0.17 + t * 0.05) * k, col: c0 },
      { c: bot, f: front, s: right, rx: (0.2 + t * 0.05) * k, rz: (0.26 + t * 0.05) * k, col: mix(c0, PAL.strawDark, 0.3), jag: (a) => 1 + 0.06 * Math.sin(a * 23 + t), lift: (a) => 0.04 * k * Math.sin(a * 17 + t * 2) },
    ], 22, [0.5, Math.PI * 2 - 0.5]);
    ink.o.poly(rows[1]);
    for (let i = 0; i < rows[1].length; i += 1) ink.o.poly([rows[1][i], rows[1][i].clone().add(V(0, -0.05 * k, 0))]);
  }
}
