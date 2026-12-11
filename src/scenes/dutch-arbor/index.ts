import * as THREE from 'three';
import { makeAtelier, type AtelierContext } from '../../atelier';
import { ARCH_SPRAYS, COMPANION, JUG, MAN_BODY, MAN_FAR_LEG, MAN_NEAR_LEG, ROSES, VINE_LEAVES, WOMAN } from './traces';

/**
 * Pieter de Hooch, A Woman and Two Men in an Arbor.
 *
 * Camera: a seated painter, eye 1.30 m, 38 degree lens pitched -3.15 degrees so
 * the eye line lies on row 0.42 (the seated man's brow). On level ground the
 * woman's shoe row puts her 3.8 m away and 1.63 m tall; the bench end and the
 * left post foot put the arch plane at 4.05 m; the table top (0.74 m) runs from
 * 4.29 m to 4.98 m. The bower is 1.83 m wide, 1.95 m deep, and stands in the
 * cross fence of a walled town garden with a vine tunnel behind it.
 */

type V3 = [number, number, number];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const arr = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];

/* bower */
const Z0 = -4.05;
const Z1 = -6.0;
const XL = -0.735;
const XR = 1.09;
const CX = (XL + XR) / 2;
const HW = (XR - XL) / 2;
const SPRING = 1.98;
const RISE = 0.75;
const RAIL = 0.98;
const ZM = -4.75;
const WIN = { x0: CX - 0.5, x1: CX + 0.5, y0: 1.02, y1: 1.82 };
/* green walk behind it */
const TX0 = -3.4;
const TX1 = 4.0;
const TZ0 = -6.08;
const TZ1 = -7.5;
const TCZ = (TZ0 + TZ1) / 2;
const THW = (TZ0 - TZ1) / 2;
const TSPRING = 1.75;
const TRISE = 0.6;
const TRIBS = [-3.4, -2.15, -1.25, -0.42, 0.78, 1.85, 2.9, 4.0];
/* garden */
const GXL = -6.5;
const GXR = 6.5;
const GZB = -10.8;
const GZF = 7.5;
const GATE_L: [number, number] = [-3.25, -2.15];
const GATE_R: [number, number] = [2.9, 4.0];

const WOOD = '#3c3b29';
const WOOD_D = '#2f2e21';
const WOOD_L = '#4a4832';
const LATH = '#2b2a1e';

function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const fx = f(x - xi);
  const fy = f(y - yi);
  const fz = f(z - zi);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const h = (i: number, j: number, k: number) => hash(xi + i, yi + j, zi + k);
  return l(
    l(l(h(0, 0, 0), h(1, 0, 0), fx), l(h(0, 1, 0), h(1, 1, 0), fx), fy),
    l(l(h(0, 0, 1), h(1, 0, 1), fx), l(h(0, 1, 1), h(1, 1, 1), fx), fy),
    fz,
  );
}

const pal = (...c: string[]) => c.map((s) => new THREE.Color(s));
const GREEN = pal('#1c2610', '#283418', '#3a4520');
const GREEN_SUN = pal('#232e14', '#33401c', '#4a542a');
const DARK = pal('#0b0e08', '#12170c', '#1a2111');
const HEDGE = pal('#141d0d', '#1d2812', '#2a3619');
const HEDGE_OUT = pal('#223018', '#31421f', '#465629');
function pick(p: THREE.Color[], t: number): THREE.Color {
  const k = Math.min(0.9999, Math.max(0, t)) * (p.length - 1);
  const i = Math.floor(k);
  return p[i].clone().lerp(p[i + 1], k - i);
}

interface Leaf {
  p: THREE.Vector3;
  n: THREE.Vector3;
  s: number;
  c: THREE.Color;
}

/** Vertex-coloured triangle soup (double sided when meshed). */
class Soup {
  pos: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  v(p: THREE.Vector3, c: THREE.Color): number {
    this.pos.push(p.x, p.y, p.z);
    this.col.push(c.r, c.g, c.b);
    return this.pos.length / 3 - 1;
  }
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, color: THREE.Color): void {
    const i = this.v(a, color);
    this.v(b, color);
    this.v(c, color);
    this.v(d, color);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  grid(
    nu: number,
    nv: number,
    f: (u: number, v: number) => THREE.Vector3,
    c: (u: number, v: number, p: THREE.Vector3) => THREE.Color,
    skip?: (i: number, j: number) => boolean,
  ): void {
    const base = this.pos.length / 3;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const p = f(i / nu, j / nv);
        this.v(p, c(i / nu, j / nv, p));
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        if (skip && skip(i, j)) continue;
        const a = base + j * (nu + 1) + i;
        const d = a + nu + 1;
        this.idx.push(a, a + 1, d + 1, a, d + 1, d);
      }
    }
  }
  mesh(a: AtelierContext, name: string, parent: THREE.Object3D, cast = true): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    const m = a.material('#ffffff');
    m.vertexColors = true;
    m.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(g, m);
    mesh.name = name;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
}

interface BlanketOptions {
  amp: number;
  hole: number;
  pal: THREE.Color[];
  seed: number;
  leaf?: number;
  leafPal?: THREE.Color[];
  leafSize?: number;
  skip?: (u: number, v: number, p: THREE.Vector3) => boolean;
}

function build(a: AtelierContext): void {
  const R = rng(1657);
  const leaves: Leaf[] = [];
  const mats = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (color: string): THREE.MeshStandardMaterial => {
    let m = mats.get(color);
    if (!m) {
      m = a.material(color);
      m.side = THREE.DoubleSide;
      mats.set(color, m);
    }
    return m;
  };
  const limb = (name: string, p0: THREE.Vector3, p1: THREE.Vector3, r0: number, r1: number, color: string, parent: THREE.Object3D) =>
    a.limb(name, arr(p0), arr(p1), r0, r1, color, parent);
  const own = (name: string, geo: THREE.BufferGeometry, color: string, parent: THREE.Object3D): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat(color));
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  /** painter's ray through (u, v) met with the horizontal plane at height y */
  const onY = (u: number, v: number, y: number): THREE.Vector3 => {
    const d = a.pixel(u, v, 1).sub(a.eye);
    return a.eye.clone().addScaledVector(d, (y - a.eye.y) / d.y);
  };
  const arc = (name: string, f: (t: number) => THREE.Vector3, n: number, r: number, color: string, parent: THREE.Object3D): void => {
    let p = f(0);
    for (let i = 1; i <= n; i++) {
      const q = f(i / n);
      limb(`${name}:${i}`, p, q, r, r, color, parent);
      p = q;
    }
  };
  const tube = (name: string, pts: THREE.Vector3[], r: number, color: string, parent: THREE.Object3D): void => {
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    own(name, new THREE.TubeGeometry(curve, pts.length * 7, r, 6, false), color, parent);
  };
  /** leafy surface: displaced, mottled, with ragged gaps; scatters loose leaves over itself */
  const blanket = (
    s: Soup,
    f: (u: number, v: number) => THREE.Vector3,
    nrm: (u: number, v: number) => THREE.Vector3,
    nu: number,
    nv: number,
    o: BlanketOptions,
  ): void => {
    const holeAt = (i: number, j: number) => noise(i * 0.9 + o.seed * 3.1, j * 0.9 + 1.7, o.seed) < o.hole + 0.2;
    s.grid(
      nu,
      nv,
      (u, v) => {
        const p = f(u, v);
        const k = noise(u * nu * 0.7 + o.seed, v * nv * 0.7, o.seed * 1.3) * 2 - 1;
        return p.addScaledVector(nrm(u, v), o.amp * k);
      },
      (u, v, p) => pick(o.pal, 0.2 + 0.75 * noise(p.x * 2.3 + o.seed, p.y * 2.3, p.z * 2.3) + (R() - 0.5) * 0.12),
      (i, j) => {
        const u = (i + 0.5) / nu;
        const v = (j + 0.5) / nv;
        const hole = holeAt(i, j) || (o.skip ? o.skip(u, v, f(u, v)) : false);
        for (let k = 0; !hole && o.leaf && k < 2; k++) {
          if (R() > o.leaf) continue;
          const n = nrm(u, v);
          leaves.push({
            p: f(u + (R() - 0.5) / nu, v + (R() - 0.5) / nv).addScaledVector(n, o.amp * 0.6 + 0.02 + R() * 0.05),
            n: n.add(V(R() - 0.5, R() - 0.7, R() - 0.5).multiplyScalar(0.9)).normalize(),
            s: (o.leafSize ?? 0.1) * (0.45 + 0.4 * R()),
            c: pick(o.leafPal ?? o.pal, 0.35 + 0.65 * R()),
          });
        }
        return hole;
      },
    );
  };
  /** diamond lattice of laths over a w x h panel; P maps panel (s, t) to the world */
  const lattice = (name: string, P: (s: number, t: number) => THREE.Vector3, w: number, h: number, sp: number, parent: THREE.Object3D): void => {
    let n = 0;
    for (let c = -h + sp / 2; c < w; c += sp) {
      const t0 = Math.max(0, -c);
      const t1 = Math.min(h, w - c);
      if (t1 - t0 > 0.05) limb(`${name}:a${n++}`, P(t0 + c, t0), P(t1 + c, t1), 0.009, 0.009, LATH, parent);
    }
    for (let c = sp / 2; c < w + h; c += sp) {
      const t0 = Math.max(0, c - w);
      const t1 = Math.min(h, c);
      if (t1 - t0 > 0.05) limb(`${name}:b${n++}`, P(c - t0, t0), P(c - t1, t1), 0.009, 0.009, LATH, parent);
    }
  };
  const vault = (th: number, z: number, extra = 0) => V(CX - (HW + extra) * Math.cos(th), SPRING + (RISE + extra) * Math.sin(th), z);
  const vaultY = (x: number) => SPRING + RISE * Math.sqrt(Math.max(0, 1 - ((x - CX) / HW) ** 2));
  const tv = (th: number, x: number, extra = 0) => V(x, TSPRING + (TRISE + extra) * Math.sin(th), TCZ + (THW + extra) * Math.cos(th));

  /* ================================================================ the company */
  const WD = 3.8;
  const woman = a.relief({ name: 'woman', outline: WOMAN, depth: WD, thickness: 0.36, color: '#8c6a55', shape: 'cloth' });
  a.mark('bonnet', woman, a.pixel(0.425442, 0.306061, WD - 0.03));
  {
    // Her far side, sculpted behind the painted plane as one joined shell: linen hood, hair and
    // nape, collar, jacket back, fur hem, folded skirt. Sections follow the traced body widths
    // row by row (v, left u, right u, depth behind the plane, pigment, fold strength).
    type Row = [number, number, number, number, string, number];
    const LINEN = '#bdb6a0';
    const HAIR = '#4a3626';
    const SKIN = '#a8845f';
    const RED = '#62231c';
    const FUR = '#c2b99f';
    const SKIRT = '#7d7055';
    const rows: Row[] = [
      [0.298, 0.412, 0.44, 0.05, LINEN, 0.3],
      [0.31, 0.388, 0.458, 0.13, LINEN, 0.5],
      [0.33, 0.373, 0.467, 0.18, LINEN, 0.6],
      [0.355, 0.37, 0.469, 0.19, LINEN, 0.7],
      [0.376, 0.378, 0.466, 0.165, LINEN, 0.9],
      [0.386, 0.39, 0.46, 0.14, LINEN, 1],
      [0.3875, 0.395, 0.457, 0.128, HAIR, 0.4],
      [0.394, 0.402, 0.453, 0.115, HAIR, 0.4],
      [0.3955, 0.404, 0.452, 0.108, SKIN, 0],
      [0.403, 0.4, 0.455, 0.105, SKIN, 0],
      [0.4045, 0.385, 0.462, 0.125, LINEN, 0.2],
      [0.413, 0.36, 0.47, 0.16, LINEN, 0.2],
      [0.4145, 0.352, 0.474, 0.175, RED, 0.15],
      [0.432, 0.332, 0.486, 0.2, RED, 0.2],
      [0.46, 0.322, 0.494, 0.215, RED, 0.25],
      [0.5, 0.316, 0.5, 0.215, RED, 0.3],
      [0.55, 0.312, 0.505, 0.205, RED, 0.45],
      [0.6, 0.307, 0.512, 0.225, RED, 0.6],
      [0.628, 0.302, 0.518, 0.24, RED, 0.7],
      [0.6295, 0.3, 0.52, 0.25, FUR, 0.9],
      [0.648, 0.299, 0.522, 0.255, FUR, 1],
      [0.662, 0.303, 0.518, 0.24, FUR, 0.9],
      [0.6635, 0.326, 0.502, 0.21, SKIRT, 0.5],
      [0.7, 0.327, 0.505, 0.225, SKIRT, 0.8],
      [0.76, 0.321, 0.513, 0.245, SKIRT, 1],
      [0.83, 0.316, 0.524, 0.262, SKIRT, 1.15],
      [0.88, 0.317, 0.53, 0.272, SKIRT, 1.25],
      [0.898, 0.322, 0.528, 0.268, SKIRT, 1.25],
    ];
    const shell = new Soup();
    const NT = 22;
    const section = rows.map(([v, uL, uR, D, hex, fold]) => {
      const xl = a.pixel(uL, v, WD).x;
      const xr = a.pixel(uR, v, WD).x;
      return { y: a.pixel(0.42, v, WD).y, xc: (xl + xr) / 2, hw: ((xr - xl) / 2) * 0.985, D: D * 1.2 + 0.09, c: new THREE.Color(hex), fold, cloth: hex === SKIRT ? 11 : hex === FUR ? 23 : hex === LINEN ? 6 : 8 };
    });
    shell.grid(
      NT,
      section.length - 1,
      (u, v) => {
        const r = section[Math.round(v * (section.length - 1))];
        const t = u * 2 - 1;
        const round = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 3)), 0.3);
        const pleat = 1 + 0.07 * r.fold * Math.cos(t * r.cloth + r.y * 1.5) * (1 - t * t);
        return V(r.xc + r.hw * t, r.y, -WD - r.D * round * pleat);
      },
      (u, v, p) => {
        const r = section[Math.round(v * (section.length - 1))];
        const t = u * 2 - 1;
        const valley = 0.5 + 0.5 * Math.cos(t * r.cloth + r.y * 1.5);
        const seam = r.c.r > r.c.g * 1.8 && Math.abs(t) < 0.05 ? 0.82 : 1;
        const brush = 0.9 + 0.2 * noise(p.x * 23, p.y * 9, p.z * 23);
        return r.c.clone().multiplyScalar((0.82 + 0.24 * valley * Math.min(1, r.fold + 0.3)) * seam * brush);
      },
    );
    shell.mesh(a, 'woman:back', woman);
    // lowered arm on her far side: full sleeve, bent at the elbow, fur cuff
    const sh = V(-0.33, 1.3, -4.07);
    const el = V(-0.385, 1.0, -4.1);
    const cu = V(-0.365, 0.82, -4.08);
    limb('woman:sleeve-upper', sh, el, 0.062, 0.058, RED, woman);
    a.ellipsoid('woman:elbow', arr(el), [0.058, 0.06, 0.058], RED, woman);
    limb('woman:sleeve-lower', el, cu, 0.058, 0.062, '#6a251e', woman);
    a.ellipsoid('woman:fur-cuff', arr(cu), [0.066, 0.028, 0.066], FUR, woman);
    // raised arm with the glass: short sleeve to the elbow, bare forearm
    const s2 = a.pixel(0.486, 0.445, WD + 0.2);
    const e2 = a.pixel(0.519, 0.522, WD + 0.16);
    const h2 = a.pixel(0.534, 0.468, WD + 0.1);
    limb('woman:raised-sleeve', s2, e2, 0.046, 0.04, RED, woman);
    a.ellipsoid('woman:raised-elbow', arr(e2), [0.04, 0.04, 0.04], '#8a4a2a', woman);
    limb('woman:forearm', e2, h2, 0.026, 0.022, SKIN, woman);
    // heel of the standing shoe under the hem
    a.ellipsoid('woman:heel', [-0.15, 0.035, -4.0], [0.04, 0.035, 0.07], '#4a3a26', woman);
  }
  const JD = 3.62;
  const jug = a.relief({ name: 'jug', outline: JUG, depth: JD, thickness: 0.12, color: '#b9b3a2', shape: 'rounded', base: false });
  woman.add(jug);
  {
    const h = own('jug:handle', new THREE.TorusGeometry(0.028, 0.006, 6, 14, Math.PI), '#a9a392', jug);
    h.position.copy(a.pixel(0.438, 0.692, JD + 0.02));
    h.rotation.set(0, Math.PI / 2, -Math.PI / 2);
  }
  a.mark('jug', jug, a.pixel(0.403534, 0.708485, JD - 0.04));

  const MD = 3.85;
  const man = a.relief({ name: 'man', outline: MAN_BODY, depth: MD, thickness: 0.42, color: '#5d4a33', shape: 'rounded', base: false });
  a.mark('near-head', man, a.pixel(0.759717, 0.444242, MD - 0.07));
  {
    // his far side: hat, hair, collar, doublet and breeches
    a.ellipsoid('man:hat-brim', [0.67, 1.3, -3.98], [0.14, 0.02, 0.13], '#1c1814', man);
    a.ellipsoid('man:hat-crown', [0.68, 1.34, -3.98], [0.085, 0.05, 0.085], '#1c1814', man);
    a.ellipsoid('man:hair', [0.7, 1.2, -3.99], [0.08, 0.1, 0.08], '#4a3420', man);
    a.ellipsoid('man:collar', [0.7, 1.09, -4.0], [0.1, 0.022, 0.09], '#b8b2a0', man);
    a.ellipsoid('man:doublet-back', [0.69, 0.88, -4.01], [0.13, 0.22, 0.1], '#6a5234', man);
    a.ellipsoid('man:breeches-far', [0.5, 0.6, -4.0], [0.24, 0.11, 0.1], '#5d4a33', man);
  }
  const nearLeg = a.relief({ name: 'man:near-leg', outline: MAN_NEAR_LEG, depth: 3.6, thickness: 0.13, color: '#a8451f', shape: 'rounded' });
  const farLeg = a.relief({ name: 'man:far-leg', outline: MAN_FAR_LEG, depth: 3.9, thickness: 0.12, color: '#6b5238', shape: 'rounded' });
  man.add(nearLeg, farLeg);
  a.mark('shoe', farLeg, a.pixel(0.566784, 0.893333, 3.9 - 0.03));
  {
    // clay pipe from his lips, bowl toward the companion; sword hanging from the hip
    const p0 = a.pixel(0.733, 0.478, MD - 0.02);
    const p1 = a.pixel(0.66, 0.512, MD + 0.03);
    limb('man:pipe', p0, p1, 0.0035, 0.0035, '#d8d2c0', man);
    a.ellipsoid('man:pipe-bowl', arr(p1.clone().add(V(-0.004, 0.012, 0))), [0.008, 0.014, 0.008], '#d8d2c0', man);
    limb('man:sword', a.pixel(0.775, 0.725, 3.67), a.pixel(0.655, 0.905, 3.62), 0.009, 0.006, '#3a2f22', man);
    a.erase([[0.73, 0.474], [0.736, 0.482], [0.662, 0.517], [0.656, 0.508]], 3);
  }
  const companion = a.relief({ name: 'companion', outline: COMPANION, depth: 5.15, thickness: 0.3, color: '#2a2620', shape: 'rounded', base: false });
  {
    // seated on the back bench: hips, thighs under the table, shins and shoes
    a.ellipsoid('companion:hair', [0.56, 1.12, -5.25], [0.085, 0.1, 0.09], '#3a2c1c', companion);
    a.ellipsoid('companion:collar', [0.56, 0.99, -5.26], [0.09, 0.02, 0.08], '#b8b2a0', companion);
    a.ellipsoid('companion:coat', [0.56, 0.82, -5.27], [0.17, 0.2, 0.11], '#1e1b17', companion);
    a.ellipsoid('companion:hips', [0.56, 0.6, -5.3], [0.2, 0.17, 0.2], '#25221c', companion);
    for (const dx of [-0.1, 0.1]) {
      limb('companion:thigh', V(0.56 + dx, 0.56, -5.28), V(0.56 + dx * 1.2, 0.5, -4.92), 0.075, 0.06, '#25221c', companion);
      limb('companion:shin', V(0.56 + dx * 1.2, 0.5, -4.92), V(0.56 + dx * 1.3, 0.06, -4.86), 0.055, 0.04, '#3a3227', companion);
      a.ellipsoid('companion:shoe', [0.56 + dx * 1.3, 0.04, -4.8], [0.045, 0.04, 0.11], '#4a3a26', companion);
    }
  }

  /* ---- ladder-back chair with rush seat (he sits in profile, facing left) ---- */
  const chair = a.group('chair');
  {
    const xf = 0.41;
    const xb = 0.715;
    const CH = '#3a2d15';
    for (const z of [-3.64, -4.04]) {
      limb('chair:front-leg', V(xf, 0, z), V(xf, 0.5, z), 0.02, 0.018, CH, chair);
      limb('chair:back-post', V(xb, 0, z), V(xb + 0.012, 1.0, z), 0.022, 0.018, CH, chair);
      a.ellipsoid('chair:finial', [xb + 0.012, 1.025, z], [0.026, 0.034, 0.026], '#44351a', chair);
      a.ellipsoid('chair:finial-neck', [xb + 0.012, 0.99, z], [0.022, 0.01, 0.022], CH, chair);
      for (const y of [0.19, 0.35]) limb('chair:side-stretcher', V(xf, y, z), V(xb, y, z), 0.011, 0.011, '#57431f', chair);
    }
    for (const y of [0.25, 0.4]) {
      limb('chair:front-stretcher', V(xf, y, -3.64), V(xf, y, -4.04), 0.011, 0.011, '#57431f', chair);
    }
    limb('chair:rear-stretcher', V(xb, 0.25, -3.64), V(xb, 0.25, -4.04), 0.011, 0.011, '#57431f', chair);
    for (const y of [0.62, 0.78, 0.93]) a.box('chair:slat', [xb + 0.008, y, -3.84], [0.014, 0.07, 0.38], '#44351a', chair);
    a.box('chair:rush-seat', [(xf + xb) / 2, 0.475, -3.84], [0.34, 0.045, 0.43], '#4a3f22', chair);
    a.erase([[0.676, 0.87], [0.701, 0.87], [0.701, 0.946], [0.676, 0.946]], 3);
    a.erase([[0.808, 0.86], [0.84, 0.86], [0.84, 0.936], [0.808, 0.936]], 3);
    a.block(0.56, -3.84, 0.22);
  }

  /* ---- table with turned legs, bowl, papers and cloth ---- */
  const table = a.group('table');
  const TOP = 0.74;
  {
    const x0 = -0.08;
    const x1 = 0.87;
    const z0 = -4.29;
    const z1 = -4.98;
    const OAK = '#2a2014';
    a.box('table:top', [(x0 + x1) / 2, TOP - 0.02, (z0 + z1) / 2], [x1 - x0, 0.04, z0 - z1], '#3a2c1c', table);
    a.box('table:apron-front', [(x0 + x1) / 2, TOP - 0.1, z0 - 0.07], [x1 - x0 - 0.14, 0.12, 0.025], OAK, table);
    a.box('table:apron-back', [(x0 + x1) / 2, TOP - 0.1, z1 + 0.07], [x1 - x0 - 0.14, 0.12, 0.025], OAK, table);
    for (const x of [x0 + 0.07, x1 - 0.07]) {
      a.box('table:apron-side', [x, TOP - 0.1, (z0 + z1) / 2], [0.025, 0.12, z0 - z1 - 0.14], OAK, table);
      limb('table:stretcher', V(x, 0.11, z0 - 0.07), V(x, 0.11, z1 + 0.07), 0.02, 0.02, OAK, table);
      for (const z of [z0 - 0.07, z1 + 0.07]) {
        a.box('table:leg-block', [x, TOP - 0.1, z], [0.075, 0.13, 0.075], OAK, table);
        limb('table:leg', V(x, 0.06, z), V(x, TOP - 0.16, z), 0.026, 0.026, OAK, table);
        a.ellipsoid('table:leg-vase', [x, 0.42, z], [0.048, 0.1, 0.048], '#30241a', table);
        a.ellipsoid('table:leg-ring', [x, 0.56, z], [0.04, 0.018, 0.04], OAK, table);
        a.ellipsoid('table:leg-bun', [x, 0.2, z], [0.042, 0.05, 0.042], '#30241a', table);
        a.box('table:foot', [x, 0.035, z], [0.08, 0.07, 0.08], OAK, table);
      }
    }
    limb('table:long-stretcher', V(x0 + 0.07, 0.11, (z0 + z1) / 2), V(x1 - 0.07, 0.11, (z0 + z1) / 2), 0.02, 0.02, OAK, table);
    const bowl = own(
      'table:bowl',
      new THREE.LatheGeometry(
        [[0.02, 0], [0.045, 0.004], [0.072, 0.045], [0.08, 0.062], [0.073, 0.06], [0.04, 0.014], [0, 0.012]].map(([r, y]) => new THREE.Vector2(r, y)),
        20,
      ),
      '#5a2e18',
      table,
    );
    bowl.position.copy(onY(0.562, 0.59, TOP));
    const paper = a.box('table:papers', arr(onY(0.645, 0.572, TOP + 0.004)), [0.17, 0.006, 0.12], '#b9b7a6', table);
    paper.rotation.y = 0.35;
    const cloth = a.box('table:blue-cloth', arr(onY(0.64, 0.6, TOP + 0.006)), [0.14, 0.012, 0.07], '#8f9aa0', table);
    cloth.rotation.y = -0.2;
    const napkin = a.box('table:napkin', arr(onY(0.548, 0.604, TOP + 0.005)), [0.1, 0.01, 0.07], '#cfcabb', table);
    napkin.rotation.y = 0.5;
    a.mark('table', table, onY(0.624028, 0.596364, TOP));
  }

  /* ================================================================ the bower */
  const arbor = a.group('arbor');
  const post = (name: string, x: number, z: number, h: number, parent: THREE.Object3D, w = 0.09): void => {
    a.box(`${name}:shaft`, [x, h / 2, z], [w, h, w], WOOD, parent);
    a.box(`${name}:plinth`, [x, 0.06, z], [w + 0.04, 0.12, w + 0.04], WOOD_D, parent);
    a.box(`${name}:plinth-cap`, [x, 0.13, z], [w + 0.02, 0.025, w + 0.02], WOOD_L, parent);
    a.box(`${name}:collar`, [x, 1.45, z], [w + 0.05, 0.05, w + 0.05], WOOD_L, parent);
    a.box(`${name}:collar-bead`, [x, 1.41, z], [w + 0.025, 0.025, w + 0.025], WOOD_D, parent);
    a.box(`${name}:neck`, [x, h - 0.05, z], [w + 0.03, 0.04, w + 0.03], WOOD_D, parent);
    a.box(`${name}:capital`, [x, h - 0.005, z], [w + 0.07, 0.05, w + 0.07], WOOD_L, parent);
  };
  for (const z of [Z0, ZM, Z1]) {
    post(`arbor:post-L${z}`, XL, z, SPRING, arbor);
    post(`arbor:post-R${z}`, XR, z, SPRING, arbor);
  }
  // front arch: double elliptical rib joined by struts, keystone block
  arc('arbor:arch-outer', (t) => vault(t * Math.PI, Z0), 26, 0.028, WOOD, arbor);
  arc('arbor:arch-inner', (t) => vault(t * Math.PI, Z0, -0.11), 24, 0.022, WOOD_D, arbor);
  for (let i = 1; i < 14; i++) limb('arbor:arch-strut', vault((i / 14) * Math.PI, Z0), vault((i / 14) * Math.PI, Z0, -0.11), 0.012, 0.012, LATH, arbor);
  a.box('arbor:keystone', [CX, SPRING + RISE - 0.04, Z0], [0.1, 0.17, 0.09], WOOD_L, arbor);
  // vault: ribs, long laths, crossing diagonals
  const ribs = [Z0, -4.7, -5.35, Z1];
  for (const z of ribs.slice(1)) arc(`arbor:rib${z}`, (t) => vault(t * Math.PI, z), 20, 0.02, WOOD_D, arbor);
  for (const d of [15, 40, 65, 90, 115, 140, 165]) limb('arbor:lath', vault((d * Math.PI) / 180, Z0), vault((d * Math.PI) / 180, Z1), 0.012, 0.012, LATH, arbor);
  for (let b = 0; b + 1 < ribs.length; b++) {
    for (let k = 0; k < 8; k++) {
      const t0 = (k / 8) * Math.PI;
      const t1 = ((k + 1) / 8) * Math.PI;
      limb('arbor:cross', vault(t0, ribs[b]), vault(t1, ribs[b + 1]), 0.008, 0.008, LATH, arbor);
      limb('arbor:cross', vault(t1, ribs[b]), vault(t0, ribs[b + 1]), 0.008, 0.008, LATH, arbor);
    }
  }
  // side walls: boarded dado, rails, diamond lattice
  for (const [x, tag] of [[XL, 'L'], [XR, 'R']] as const) {
    a.box(`arbor:rail-${tag}`, [x, RAIL, (Z0 + Z1) / 2], [0.075, 0.05, Z0 - Z1], WOOD_L, arbor);
    a.box(`arbor:midrail-${tag}`, [x, 0.45, (Z0 + Z1) / 2], [0.05, 0.045, Z0 - Z1], WOOD_D, arbor);
    a.box(`arbor:plate-${tag}`, [x, SPRING + 0.03, (Z0 + Z1) / 2], [0.07, 0.06, Z0 - Z1], WOOD, arbor);
    let i = 0;
    for (let z = Z0 - 0.12; z > Z1 + 0.06; z -= 0.15) a.box(`arbor:board-${tag}`, [x, 0.5, z], [0.02, 0.92, 0.135], i++ % 2 ? '#232318' : '#29281c', arbor);
    lattice(`arbor:lattice-${tag}`, (s, t) => V(x, RAIL + t, Z0 - s), Z0 - Z1, SPRING - RAIL, 0.2, arbor);
  }
  // back wall: dado, rail, window with arched head, side lattice, fan of laths in the tympanum
  {
    a.box('arbor:rail-back', [CX, RAIL, Z1], [XR - XL, 0.05, 0.075], WOOD_L, arbor);
    a.box('arbor:midrail-back', [CX, 0.45, Z1], [XR - XL, 0.045, 0.05], WOOD_D, arbor);
    a.box('arbor:tie-back', [CX, SPRING, Z1], [XR - XL, 0.05, 0.06], WOOD, arbor);
    let i = 0;
    for (let x = XL + 0.12; x < XR - 0.06; x += 0.15) a.box('arbor:board-back', [x, 0.5, Z1], [0.135, 0.92, 0.02], i++ % 2 ? '#232318' : '#29281c', arbor);
    const wl = WIN.x0 - XL;
    lattice('arbor:lattice-back-L', (s, t) => V(XL + s, RAIL + t, Z1), wl, SPRING - RAIL, 0.2, arbor);
    lattice('arbor:lattice-back-R', (s, t) => V(WIN.x1 + s, RAIL + t, Z1), XR - WIN.x1, SPRING - RAIL, 0.2, arbor);
    for (const x of [WIN.x0, WIN.x1]) a.box('arbor:window-jamb', [x, (RAIL + SPRING) / 2, Z1], [0.05, SPRING - RAIL, 0.06], WOOD, arbor);
    a.box('arbor:window-sill', [CX, WIN.y0 - 0.01, Z1], [WIN.x1 - WIN.x0 + 0.12, 0.03, 0.12], WOOD_L, arbor);
    arc('arbor:window-head', (t) => V(WIN.x0 + t * (WIN.x1 - WIN.x0), WIN.y1 - 0.14 + 0.14 * Math.sin(t * Math.PI), Z1), 12, 0.02, WOOD, arbor);
    for (let k = 1; k < 8; k++) limb('arbor:fan', V(CX, SPRING + 0.02, Z1), vault((k / 8) * Math.PI, Z1), 0.01, 0.01, LATH, arbor);
    a.ellipsoid('arbor:fan-boss', [CX, SPRING + 0.03, Z1], [0.06, 0.06, 0.03], WOOD_L, arbor);
  }
  // benches: a U of planks on slab supports
  {
    const seat = '#4e4d38';
    const bench = (name: string, c: V3, size: V3, legs: V3[], legSize: V3): void => {
      a.box(`${name}:seat`, c, size, seat, arbor);
      for (const l of legs) a.box(`${name}:support`, l, legSize, '#34332a', arbor);
    };
    const zm = (Z0 + Z1) / 2;
    bench('arbor:bench-L', [XL + 0.19, 0.445, zm], [0.3, 0.05, Z0 - Z1 - 0.1], [[XL + 0.19, 0.21, Z0 - 0.12], [XL + 0.19, 0.21, ZM - 0.2], [XL + 0.19, 0.21, Z1 + 0.4]], [0.26, 0.42, 0.05]);
    a.box('arbor:bench-L:apron', [XL + 0.19, 0.36, Z0 - 0.09], [0.27, 0.12, 0.03], '#2f2e21', arbor);
    bench('arbor:bench-R', [XR - 0.19, 0.445, zm], [0.3, 0.05, Z0 - Z1 - 0.1], [[XR - 0.19, 0.21, Z0 - 0.12], [XR - 0.19, 0.21, ZM - 0.2], [XR - 0.19, 0.21, Z1 + 0.4]], [0.26, 0.42, 0.05]);
    a.box('arbor:bench-R:apron', [XR - 0.19, 0.36, Z0 - 0.09], [0.27, 0.12, 0.03], '#2f2e21', arbor);
    bench('arbor:bench-back', [CX, 0.445, Z1 + 0.2], [XR - XL - 0.7, 0.05, 0.3], [[CX - 0.35, 0.21, Z1 + 0.2], [CX + 0.35, 0.21, Z1 + 0.2]], [0.05, 0.42, 0.26]);
  }
  // foliage of the bower: green outside, near-black within, same gaps in both skins
  {
    const out = new Soup();
    const inn = new Soup();
    const roofF = (e: number) => (u: number, v: number) => vault(u * Math.PI, Z0 - 0.02 + v * (Z1 - Z0 + 0.04), e);
    const roofN = (u: number) => V(-Math.cos(u * Math.PI), Math.sin(u * Math.PI), 0);
    blanket(out, roofF(0.08), roofN, 24, 12, { amp: 0.06, hole: 0.1, pal: GREEN_SUN, seed: 3, leaf: 0.7, leafSize: 0.11 });
    blanket(inn, roofF(0.035), roofN, 24, 12, { amp: 0.025, hole: 0.1, pal: DARK, seed: 3 });
    for (const [x, sgn, seed] of [[XL, -1, 5], [XR, 1, 7]] as const) {
      const f = (off: number) => (u: number, v: number) => V(x + sgn * off, RAIL + 0.04 + v * (SPRING - RAIL), Z0 + 0.04 + u * (Z1 - Z0 - 0.08));
      blanket(out, f(0.06), () => V(sgn, 0, 0), 14, 8, { amp: 0.085, hole: 0.06, pal: sgn < 0 ? GREEN_SUN : GREEN, seed, leaf: 0.8 });
      blanket(inn, f(-0.035), () => V(-sgn, 0, 0), 14, 8, { amp: 0.02, hole: 0.06, pal: DARK, seed });
    }
    const backF = (off: number) => (u: number, v: number) => {
      const x = XL + u * (XR - XL);
      return V(x, RAIL + 0.04 + v * (vaultY(x) * 0.99 - RAIL - 0.04), Z1 + off);
    };
    const inWindow = (_u: number, _v: number, p: THREE.Vector3) => p.x > WIN.x0 - 0.06 && p.x < WIN.x1 + 0.06 && p.y < WIN.y1 + 0.02;
    blanket(inn, backF(0.035), () => V(0, 0, 1), 16, 12, { amp: 0.02, hole: 0, pal: DARK, seed: 9, skip: inWindow });
    blanket(inn, backF(-0.045), () => V(0, 0, -1), 16, 12, { amp: 0.04, hole: 0, pal: DARK, seed: 9, skip: inWindow, leaf: 0.3, leafPal: HEDGE });
    // leafy ring over the front of the arch, outside the double rib
    blanket(out, (u, v) => vault(u * Math.PI, Z0 - 0.03, 0.045 + v * 0.3), () => V(0, 0, 1), 30, 4, { amp: 0.05, hole: 0.02, pal: GREEN, seed: 11, leaf: 0.9, leafSize: 0.1 });
    out.mesh(a, 'arbor:foliage', arbor);
    inn.mesh(a, 'arbor:foliage-shade', arbor);
    // pale sprays on the arch front and big vine leaves on the right, where the panel has them
    const PALE = pal('#8d9470', '#a9ad84', '#c4c5a0');
    for (const [u, v] of ARCH_SPRAYS) {
      for (let k = 0; k < 3; k++) {
        leaves.push({ p: a.pixel(u + (R() - 0.5) * 0.012, v + (R() - 0.5) * 0.012, 3.93 + R() * 0.05), n: V(R() - 0.5, R() - 0.2, 1).normalize(), s: 0.03 + R() * 0.022, c: pick(PALE, R()) });
      }
    }
    const SAGE = pal('#38432c', '#4c583c', '#606b4c');
    for (const [u, v, d] of VINE_LEAVES) {
      for (let k = 0; k < 2; k++) leaves.push({ p: a.pixel(u + (R() - 0.5) * 0.02, v + (R() - 0.5) * 0.02, d), n: V(-0.6 + R() * 0.4, R() - 0.3, 1).normalize(), s: 0.075 + R() * 0.035, c: pick(SAGE, R()) });
    }
    // woody vine stems: up both front posts and over the arch; one hanging tendril
    const stem = (x: number, side: number, seed: number): THREE.Vector3[] => {
      const pts: THREE.Vector3[] = [];
      for (let y = 0; y <= SPRING; y += 0.22) pts.push(V(x + 0.075 * Math.cos(y * 3 + seed) * side, y, Z0 + 0.065 + 0.03 * Math.sin(y * 3 + seed)));
      for (let k = 1; k <= 6; k++) {
        const th = side > 0 ? (k / 6) * 1.25 : Math.PI - (k / 6) * 1.1;
        pts.push(vault(th, Z0 + 0.05 + 0.02 * Math.sin(k * 2.1), 0.05 + 0.03 * Math.cos(k * 1.7)));
      }
      return pts;
    };
    tube('arbor:vine-L', stem(XL, 1, 0.4), 0.017, '#3a2e1e', arbor);
    tube('arbor:vine-R', stem(XR, -1, 2.2), 0.015, '#3a2e1e', arbor);
    tube('arbor:tendril', [a.pixel(0.478, 0.015, 4.0), a.pixel(0.47, 0.07, 3.97), a.pixel(0.474, 0.12, 3.95), a.pixel(0.468, 0.172, 3.96)], 0.005, '#4a4a2c', arbor);
    for (let i = 0; i < 70; i++) {
      const left = R() < 0.6;
      const y = 0.3 + R() * (SPRING - 0.3);
      leaves.push({ p: V((left ? XL : XR) + (R() - 0.5) * 0.2, y, Z0 + 0.05 + R() * 0.06), n: V(R() - 0.5, R() - 0.4, 1).normalize(), s: 0.045 + R() * 0.03, c: pick(GREEN_SUN, R()) });
    }
  }
  a.rectBlock(XL - 0.05, Z1 - 0.05, XR + 0.05, Z0);

  /* ================================================================ garden fence and rose bed */
  const fence = a.group('fence');
  const fenceRun = (name: string, x0: number, x1: number): void => {
    const len = x1 - x0;
    const cx = (x0 + x1) / 2;
    const n = Math.max(1, Math.round(len / 1.45));
    for (let i = 0; i <= n; i++) {
      const x = x0 + (len * i) / n;
      a.box(`${name}:post`, [x, 0.54, Z0], [0.08, 1.08, 0.08], WOOD, fence);
      a.box(`${name}:post-cap`, [x, 1.095, Z0], [0.115, 0.03, 0.115], WOOD_L, fence);
    }
    a.box(`${name}:top-rail`, [cx, RAIL, Z0], [len, 0.04, 0.1], WOOD_L, fence);
    a.box(`${name}:under-rail`, [cx, RAIL - 0.05, Z0], [len, 0.06, 0.04], WOOD_D, fence);
    a.box(`${name}:mid-rail`, [cx, 0.45, Z0], [len, 0.05, 0.045], WOOD, fence);
    a.box(`${name}:bottom-board`, [cx, 0.07, Z0], [len, 0.14, 0.025], WOOD_D, fence);
    for (let x = x0 + 0.1; x < x1 - 0.05; x += 0.17) a.box(`${name}:pale`, [x, 0.29, Z0 - 0.012], [0.035, 0.3, 0.015], '#4f4d38', fence);
    a.rectBlock(x0, Z0 - 0.05, x1, Z0 + 0.05);
  };
  fenceRun('fence:far-left', GXL + 0.1, GATE_L[0]);
  fenceRun('fence:left', GATE_L[1], XL - 0.045);
  fenceRun('fence:right', XR + 0.045, GATE_R[0]);
  fenceRun('fence:far-right', GATE_R[1], GXR - 0.1);
  for (const [hx, swing, tag] of [[GATE_L[0], -1.75, 'L'], [GATE_R[1], Math.PI + 1.75, 'R']] as const) {
    // gate leaf standing open into the garden
    const g = new THREE.Group();
    g.name = `fence:gate-${tag}`;
    g.position.set(hx, 0, Z0 - 0.05);
    g.rotation.y = swing;
    fence.add(g);
    a.box('gate:top', [0.5, 0.95, 0], [1.0, 0.05, 0.04], WOOD_L, g);
    a.box('gate:bottom', [0.5, 0.18, 0], [1.0, 0.06, 0.04], WOOD, g);
    a.box('gate:stile-a', [0.03, 0.56, 0], [0.06, 0.9, 0.045], WOOD, g);
    a.box('gate:stile-b', [0.97, 0.56, 0], [0.06, 0.9, 0.045], WOOD, g);
    limb('gate:brace', V(0.05, 0.2, 0), V(0.95, 0.93, 0), 0.016, 0.016, WOOD_D, g);
    for (let x = 0.14; x < 0.92; x += 0.13) a.box('gate:pale', [x, 0.56, 0.012], [0.04, 0.78, 0.014], '#34332a', g);
  }

  const flora = a.group('flora');
  const bush = (s: Soup, cx: number, cz: number, r: number, h: number, palette: THREE.Color[], seed: number, blooms: string[], nBloom: number): void => {
    const cy = h * 0.52;
    const f = (u: number, v: number) => {
      const th = u * Math.PI * 2;
      const ph = v * Math.PI * 0.96 + 0.02;
      return V(cx + r * Math.sin(ph) * Math.cos(th), cy - h * 0.5 * Math.cos(ph), cz + r * Math.sin(ph) * Math.sin(th));
    };
    const n = (u: number, v: number) => {
      const th = u * Math.PI * 2;
      const ph = v * Math.PI * 0.96 + 0.02;
      return V(Math.sin(ph) * Math.cos(th), -Math.cos(ph), Math.sin(ph) * Math.sin(th));
    };
    blanket(s, f, n, 20, 13, { amp: r * 0.22, hole: -1, pal: palette, seed, leaf: 0.7, leafSize: 0.08 });
    for (let k = 0; k < 3; k++) {
      const ox = (R() - 0.5) * r * 0.8;
      const oz = (R() - 0.5) * r * 0.8;
      const rr = r * (0.5 + R() * 0.2);
      const cy2 = h * (0.3 + R() * 0.45);
      const g = (u: number, v: number) => {
        const th = u * Math.PI * 2;
        const ph = v * Math.PI;
        return V(cx + ox + rr * Math.sin(ph) * Math.cos(th), cy2 - rr * 0.9 * Math.cos(ph), cz + oz + rr * Math.sin(ph) * Math.sin(th));
      };
      blanket(s, g, n, 16, 10, { amp: rr * 0.22, hole: -1, pal: palette, seed: seed + k * 7 + 1, leaf: 0.6, leafSize: 0.08 });
    }
    for (let i = 0; i < nBloom; i++) {
      const u = R();
      const v = 0.25 + R() * 0.55;
      const p = f(u, v).addScaledVector(n(u, v), r * 0.2);
      a.ellipsoid('bloom', arr(p), [0.027, 0.023, 0.027], blooms[Math.floor(R() * blooms.length)], flora);
    }
    for (let k = 0; k < 3; k++) limb('bush:cane', V(cx + (R() - 0.5) * 0.1, 0, cz + (R() - 0.5) * 0.1), V(cx + (R() - 0.5) * r, h * 0.6, cz + (R() - 0.5) * r), 0.012, 0.006, '#2e2a18', flora);
  };
  {
    const s = new Soup();
    const RED = ['#a3241c', '#b02a20', '#8a1c18', '#c9b9a0'];
    bush(s, -1.15, -4.55, 0.4, 1.55, HEDGE, 21, RED, 5);
    bush(s, -1.55, -5.2, 0.42, 1.7, HEDGE, 22, RED, 6);
    bush(s, -1.2, -5.72, 0.36, 1.4, HEDGE, 23, RED, 4);
    bush(s, -1.72, -4.52, 0.3, 1.2, GREEN, 24, RED, 5);
    s.mesh(a, 'rose-bed:bushes', flora);
    // the panel's own roses, each on a cane from the bed
    for (const [u, v, d] of ROSES) {
      const p = a.pixel(u, v, d);
      a.ellipsoid('rose', arr(p), [0.034, 0.03, 0.034], '#9c241c', flora);
      a.ellipsoid('rose:heart', arr(p.clone().add(V(0, 0.004, 0.02))), [0.018, 0.016, 0.018], '#b83a2e', flora);
      limb('rose:cane', V(p.x - 0.05, 0.05, p.z - 0.25), p, 0.006, 0.004, '#2c3318', flora);
      for (let k = 0; k < 4; k++) leaves.push({ p: p.clone().add(V((R() - 0.5) * 0.14, -0.03 - R() * 0.1, (R() - 0.5) * 0.08)), n: V(R() - 0.5, R(), 1).normalize(), s: 0.06, c: pick(GREEN, R()) });
    }
    for (let x = -2.05; x < XL - 0.1; x += 0.22) a.box('rose-bed:edging', [x + 0.1, 0.05, -4.2], [0.2, 0.1, 0.03], '#5b5544', flora);
    for (let z = -4.3; z > -5.95; z -= 0.22) a.box('rose-bed:edging', [-2.1, 0.05, z - 0.1], [0.03, 0.1, 0.2], '#5b5544', flora);
    a.rectBlock(-2.1, -5.95, XL, -4.2);
  }

  /* ================================================================ the green walk behind the bower */
  const walk = a.group('green-walk');
  {
    for (const x of TRIBS) {
      arc(`walk:rib${x}`, (t) => tv(t * Math.PI, x), 16, 0.02, WOOD_D, walk);
      for (const z of [TZ0, TZ1]) {
        a.box('walk:post', [x, TSPRING / 2, z], [0.07, TSPRING, 0.07], WOOD, walk);
        a.box('walk:post-cap', [x, TSPRING, z], [0.11, 0.04, 0.11], WOOD_L, walk);
      }
    }
    for (const d of [20, 55, 90, 125, 160]) limb('walk:lath', tv((d * Math.PI) / 180, TX0), tv((d * Math.PI) / 180, TX1), 0.012, 0.012, LATH, walk);
    for (let b = 0; b + 1 < TRIBS.length; b++) {
      for (let k = 0; k < 4; k++) {
        const t0 = (k / 4) * Math.PI;
        const t1 = ((k + 1) / 4) * Math.PI;
        limb('walk:cross', tv(t0, TRIBS[b]), tv(t1, TRIBS[b + 1]), 0.008, 0.008, LATH, walk);
        limb('walk:cross', tv(t1, TRIBS[b]), tv(t0, TRIBS[b + 1]), 0.008, 0.008, LATH, walk);
      }
    }
    const out = new Soup();
    const inn = new Soup();
    const L = TX1 - TX0;
    const roofN = (_u: number, v: number) => V(0, Math.sin(v * Math.PI), Math.cos(v * Math.PI));
    blanket(out, (u, v) => tv(v * Math.PI, TX0 + u * L, 0.07), roofN, 56, 12, { amp: 0.06, hole: 0.08, pal: GREEN_SUN, seed: 31, leaf: 0.5 });
    blanket(inn, (u, v) => tv(v * Math.PI, TX0 + u * L, 0.03), roofN, 56, 12, { amp: 0.025, hole: 0.08, pal: DARK, seed: 31 });
    // north wall: leafy to the ground
    a.box('walk:rail-N', [(TX0 + TX1) / 2, RAIL, TZ1], [L, 0.045, 0.06], WOOD, walk);
    lattice('walk:lattice-N', (s, t) => V(TX0 + s, t, TZ1), L, TSPRING, 0.24, walk);
    blanket(out, (u, v) => V(TX0 + u * L, 0.03 + v * TSPRING, TZ1 - 0.06), () => V(0, 0, -1), 50, 9, { amp: 0.06, hole: 0.0, pal: HEDGE, seed: 33, leaf: 0.4 });
    blanket(inn, (u, v) => V(TX0 + u * L, 0.03 + v * TSPRING, TZ1 + 0.035), () => V(0, 0, 1), 50, 9, { amp: 0.02, hole: 0.0, pal: DARK, seed: 33 });
    // south wall in two runs, either side of the bower; dado below the rail
    for (const [x0, x1, seed] of [[GATE_L[1], XL - 0.05, 35], [XR + 0.05, GATE_R[0], 37]] as const) {
      const w = x1 - x0;
      a.box('walk:rail-S', [(x0 + x1) / 2, RAIL, TZ0], [w, 0.045, 0.06], WOOD_L, walk);
      let i = 0;
      for (let x = x0 + 0.08; x < x1; x += 0.15) a.box('walk:board-S', [x, 0.49, TZ0], [0.135, 0.94, 0.02], i++ % 2 ? '#232318' : '#29281c', walk);
      lattice('walk:lattice-S', (s, t) => V(x0 + s, RAIL + t, TZ0), w, TSPRING - RAIL, 0.22, walk);
      const nu = Math.round(w / 0.14);
      blanket(out, (u, v) => V(x0 + u * w, RAIL + 0.03 + v * (TSPRING - RAIL), TZ0 + 0.055), () => V(0, 0, 1), nu, 6, { amp: 0.085, hole: 0.05, pal: GREEN_SUN, seed, leaf: 0.8 });
      blanket(inn, (u, v) => V(x0 + u * w, RAIL + 0.03 + v * (TSPRING - RAIL), TZ0 - 0.035), () => V(0, 0, -1), nu, 6, { amp: 0.02, hole: 0.05, pal: DARK, seed });
      a.rectBlock(x0, TZ0 - 0.05, x1, TZ0 + 0.05);
    }
    out.mesh(a, 'walk:foliage', walk);
    inn.mesh(a, 'walk:foliage-shade', walk);
    a.rectBlock(TX0, TZ1 - 0.06, TX1, TZ1 + 0.06);
    a.block(TX0, TZ0, 0.05);
    a.block(TX1, TZ0, 0.05);
    // plank bench against the north wall
    a.box('walk:bench:seat', [2.1, 0.445, -7.28], [1.8, 0.05, 0.28], '#6b6950', walk);
    for (const x of [1.3, 2.1, 2.9]) a.box('walk:bench:support', [x, 0.21, -7.28], [0.05, 0.42, 0.24], '#4f4d38', walk);
    a.rectBlock(1.2, -7.42, 3.0, -7.14);
    tube('walk:vine', [V(-2.15, 0, TZ0 + 0.06), V(-2.1, 0.6, TZ0 + 0.09), V(-2.2, 1.2, TZ0 + 0.06), V(-2.12, 1.75, TZ0 + 0.05), tv(0.5, -2.3, 0.05), tv(1.1, -2.6, 0.05)], 0.016, '#3a2e1e', walk);
  }

  /* ================================================================ garden ground behind the fence line */
  {
    const s = new Soup();
    const C = {
      shade: new THREE.Color('#33291b'),
      walk: new THREE.Color('#3b3020'),
      sand: new THREE.Color('#84693f'),
      bed: new THREE.Color('#2b2217'),
      lawnA: new THREE.Color('#3a4322'),
      lawnB: new THREE.Color('#4c542b'),
    };
    const colour = (x: number, z: number): THREE.Color => {
      const n = noise(x * 1.7, 3.3, z * 1.7);
      let c: THREE.Color;
      if (x > XL - 0.1 && x < XR + 0.1 && z > Z1 - 0.1) c = C.shade.clone();
      else if (x >= TX0 && x <= TX1 && z <= TZ0 + 0.1 && z >= TZ1 - 0.1) c = C.walk.clone();
      else if (z > TZ0 && ((x > -3.2 && x < -2.2) || (x > 2.95 && x < 3.95))) c = C.sand.clone();
      else if (x > -2.15 && x < XL && z > -6.0 && z < -4.15) c = C.bed.clone();
      else c = C.lawnA.clone().lerp(C.lawnB, n);
      return c.multiplyScalar(0.86 + 0.28 * noise(x * 4.1, 0.5, z * 4.1));
    };
    const nx = Math.round((GXR - GXL) / 0.25);
    const nz = Math.round((Z0 - GZB) / 0.25);
    s.grid(nx, nz, (u, v) => V(GXL + u * (GXR - GXL), 0.014, Z0 - v * (Z0 - GZB)), (_u, _v, p) => colour(p.x, p.z));
    // threshold tab: the shadow edge at the mouth of the bower
    s.quad(V(-1.25, 0.014, -3.92), V(1.2, 0.014, -3.92), V(1.2, 0.014, Z0), V(-1.25, 0.014, Z0), C.shade.clone().multiplyScalar(1.05));
    const m = s.mesh(a, 'garden:floor', a.scene, false);
    const fm = m.material as THREE.MeshStandardMaterial;
    fm.polygonOffset = true;
    fm.polygonOffsetFactor = -1;
    fm.polygonOffsetUnits = -1;
  }

  /* ================================================================ boundaries of the garden */
  const garden = a.group('garden');
  {
    // clipped hedges on the left and across the back
    const hs = new Soup();
    const hedge = (x0: number, x1: number, z0: number, z1: number, h: number, seed: number): void => {
      const w = x1 - x0;
      const d = z1 - z0;
      const per = 2 * (w + d);
      const P = (u: number): [THREE.Vector3, THREE.Vector3] => {
        let t = u * per;
        if (t < w) return [V(x0 + t, 0, z1), V(0, 0, 1)];
        t -= w;
        if (t < d) return [V(x1, 0, z1 - t), V(1, 0, 0)];
        t -= d;
        if (t < w) return [V(x1 - t, 0, z0), V(0, 0, -1)];
        t -= w;
        return [V(x0, 0, z0 + t), V(-1, 0, 0)];
      };
      blanket(hs, (u, v) => P(u)[0].setY(v * h), (u) => P(u)[1], Math.round(per / 0.3), 8, { amp: 0.1, hole: -1, pal: HEDGE_OUT, seed, leaf: 0.35, leafPal: GREEN_SUN });
      blanket(hs, (u, v) => V(x0 + u * w, h, z0 + v * d), () => V(0, 1, 0), Math.max(2, Math.round(w / 0.3)), Math.max(2, Math.round(d / 0.3)), { amp: 0.06, hole: -1, pal: HEDGE_OUT, seed: seed + 1 });
    };
    hedge(GXL - 0.45, GXL + 0.1, GZB, GZF, 2.0, 41);
    hedge(GXL - 0.45, GXR + 0.3, GZB - 0.45, GZB + 0.05, 2.4, 43);
    hs.mesh(a, 'garden:hedges', garden);
    a.rectBlock(GXL - 0.45, GZB - 0.45, GXL + 0.1, GZF);
    a.rectBlock(GXL, GZB - 0.45, GXR, GZB + 0.05);

    // brick wall on the right with coping and buttress piers
    const bs = new Soup();
    const BRICK = pal('#5e3a2b', '#7a4a34', '#8a5a3e', '#6d4a3a');
    const brickFace = (o: THREE.Vector3, du: THREE.Vector3, len: number, h: number, out: THREE.Vector3, palette: THREE.Color[]): void => {
      const rows = Math.floor(h / 0.075);
      for (let r = 0; r < rows; r++) {
        const y0 = r * 0.075 + 0.008;
        for (let x = r % 2 ? -0.11 : 0; x < len; x += 0.222) {
          const xa = Math.max(0, x + 0.006);
          const xb = Math.min(len, x + 0.216);
          if (xb - xa < 0.03) continue;
          const c = pick(palette, R()).multiplyScalar(0.82 + 0.3 * R() - (y0 < 0.3 ? 0.18 : 0));
          if (y0 < 0.45 && R() < 0.25) c.lerp(new THREE.Color('#3f4a2a'), 0.5);
          const p = (xx: number, yy: number) => o.clone().addScaledVector(du, xx).add(V(0, yy, 0)).addScaledVector(out, 0.005);
          bs.quad(p(xa, y0), p(xb, y0), p(xb, y0 + 0.062), p(xa, y0 + 0.062), c);
        }
      }
    };
    const wl = GZF - GZB;
    a.box('wall:core', [GXR + 0.16, 1.05, (GZB + GZF) / 2], [0.32, 2.1, wl], '#8a8272', garden);
    brickFace(V(GXR, 0, GZF), V(0, 0, -1), wl, 2.1, V(-1, 0, 0), BRICK);
    a.box('wall:coping', [GXR + 0.16, 2.13, (GZB + GZF) / 2], [0.44, 0.07, wl], '#8d8778', garden);
    a.box('wall:coping-ridge', [GXR + 0.16, 2.19, (GZB + GZF) / 2], [0.26, 0.06, wl], '#7f7a6c', garden);
    for (const z of [-8.5, -4.05, 0.5, 5]) {
      a.box('wall:pier', [GXR - 0.06, 1.1, z], [0.24, 2.2, 0.46], '#8a8272', garden);
      brickFace(V(GXR - 0.18, 0, z + 0.23), V(0, 0, -1), 0.46, 2.2, V(-1, 0, 0), BRICK);
      a.box('wall:pier-cap', [GXR - 0.04, 2.24, z], [0.36, 0.08, 0.56], '#8d8778', garden);
    }
    // low rear wall with two ball piers and an opening
    const GREY = pal('#6b5a4a', '#7c6a56', '#8a7a66', '#75604c');
    for (const [x0, x1] of [[GXL + 0.1, -1.05], [1.05, GXR]] as const) {
      a.box('rear-wall:core', [(x0 + x1) / 2, 0.5, GZF + 0.15], [x1 - x0, 1.0, 0.3], '#8a8272', garden);
      brickFace(V(x0, 0, GZF), V(1, 0, 0), x1 - x0, 1.0, V(0, 0, -1), GREY);
      brickFace(V(x0, 0, GZF + 0.3), V(1, 0, 0), x1 - x0, 1.0, V(0, 0, 1), GREY);
      a.box('rear-wall:coping', [(x0 + x1) / 2, 1.035, GZF + 0.15], [x1 - x0, 0.07, 0.4], '#8d8778', garden);
    }
    for (const x of [-0.85, 0.85]) {
      a.box('rear-wall:pier', [x, 0.75, GZF + 0.15], [0.42, 1.5, 0.42], '#8a8272', garden);
      brickFace(V(x - 0.21, 0, GZF - 0.06), V(1, 0, 0), 0.42, 1.5, V(0, 0, -1), BRICK);
      brickFace(V(x - 0.21, 0, GZF + 0.36), V(1, 0, 0), 0.42, 1.5, V(0, 0, 1), BRICK);
      brickFace(V(x - 0.21, 0, GZF - 0.06), V(0, 0, 1), 0.42, 1.5, V(-1, 0, 0), BRICK);
      brickFace(V(x + 0.21, 0, GZF - 0.06), V(0, 0, 1), 0.42, 1.5, V(1, 0, 0), BRICK);
      a.box('rear-wall:pier-cap', [x, 1.54, GZF + 0.15], [0.54, 0.08, 0.54], '#8d8778', garden);
      a.box('rear-wall:pier-neck', [x, 1.62, GZF + 0.15], [0.2, 0.08, 0.2], '#857f70', garden);
      a.ellipsoid('rear-wall:ball', [x, 1.82, GZF + 0.15], [0.17, 0.17, 0.17], '#948e7e', garden);
    }
    bs.mesh(a, 'garden:brickwork', garden);
    a.rectBlock(GXL, GZF - 0.06, -0.64, GZF + 0.36);
    a.rectBlock(0.64, GZF - 0.06, GXR, GZF + 0.36);

    // flower border under the brick wall: shrubs, foxgloves
    const fs = new Soup();
    const PINK = ['#c58a9a', '#d9b7b0', '#b46a7a', '#e2d8c0'];
    let k = 0;
    for (const z of [-9.4, -6.6, -2.4, 1.8, 6.0]) bush(fs, 5.95 + (k % 2) * 0.12, z, 0.42 + (k % 3) * 0.06, 1.1 + (k++ % 2) * 0.35, k % 2 ? HEDGE : GREEN, 50 + k, PINK, 7);
    fs.mesh(a, 'border:shrubs', flora);
    for (let i = 0; i < 14; i++) {
      const z = -8 + i * 1.05 + (R() - 0.5) * 0.5;
      const x = 5.75 + R() * 0.35;
      const h = 1.0 + R() * 0.55;
      limb('foxglove:stalk', V(x, 0, z), V(x + (R() - 0.5) * 0.08, h, z + (R() - 0.5) * 0.08), 0.009, 0.004, '#3c4a24', flora);
      const tint = PINK[Math.floor(R() * PINK.length)];
      for (let b = 0; b < 8; b++) {
        const y = h * (0.5 + 0.06 * b);
        a.ellipsoid('foxglove:bell', [x + Math.cos(b * 2.4) * 0.03, y, z + Math.sin(b * 2.4) * 0.03], [0.022, 0.032, 0.022], tint, flora);
      }
      for (let b = 0; b < 4; b++) leaves.push({ p: V(x + (R() - 0.5) * 0.2, 0.08 + R() * 0.25, z + (R() - 0.5) * 0.2), n: V(R() - 0.5, 1, R() - 0.5).normalize(), s: 0.16, c: pick(GREEN_SUN, R()) });
    }
    a.rectBlock(5.55, GZB, GXR + 0.3, GZF);

    // sundial on a turned stone pedestal
    const sd = a.group('sundial');
    sd.position.set(3.4, 0, -1.4);
    a.box('sundial:plinth', [0, 0.05, 0], [0.44, 0.1, 0.44], '#857f70', sd);
    const prof: [number, number][] = [[0.19, 0.1], [0.19, 0.15], [0.15, 0.18], [0.14, 0.24], [0.095, 0.28], [0.075, 0.4], [0.115, 0.58], [0.12, 0.66], [0.085, 0.78], [0.07, 0.88], [0.1, 0.93], [0.16, 0.97], [0.17, 1.02], [0, 1.02]];
    own('sundial:baluster', new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 24), '#8f8a78', sd);
    own('sundial:dial', new THREE.CylinderGeometry(0.165, 0.165, 0.02, 24), '#5d5a3a', sd).position.set(0, 1.035, 0);
    const gn = a.box('sundial:gnomon', [0, 1.09, 0.02], [0.006, 0.1, 0.14], '#4a4830', sd);
    gn.rotation.x = 0.6;
    a.block(3.4, -1.4, 0.2);

    // long backless bench against the hedge
    a.box('long-bench:seat', [-5.95, 0.445, -0.2], [0.38, 0.06, 3.2], '#77755a', garden);
    for (const z of [-1.6, -0.65, 0.25, 1.2]) a.box('long-bench:support', [-5.95, 0.21, z], [0.32, 0.42, 0.06], '#34332a', garden);
    a.rectBlock(-6.2, -1.8, -5.76, 1.4);
  }

  /* ================================================================ trees, paths, leaves */
  a.tree('tree-a', -5.2, -9.6, 5.5, '#2f3d1c', 'broadleaf');
  a.tree('tree-b', -2.4, -10.2, 3.7, '#27331a', 'broadleaf');
  a.tree('tree-c', 4.6, -9.3, 5.5, '#33401e', 'broadleaf');
  a.tree('tree-right', 9.2, 2.5, 7.5, '#33421f', 'broadleaf');
  a.tree('tree-left', -9.2, -1.5, 8, '#2c3a1b', 'broadleaf');
  a.tree('tree-rear-a', 3.6, 11.8, 7, '#34431f', 'broadleaf');
  a.tree('tree-rear-b', -4.4, 12.2, 6.5, '#2e3c1c', 'broadleaf');
  a.path('path:rear', [[0, 9.5], [0, 5], [0.1, 1.2]], 1.3, '#8b6d3d');
  a.path('path:left-gate', [[-0.3, -0.6], [-1.7, -2.5], [-2.7, -3.98]], 0.9, '#8b6d3d');
  a.path('path:right-gate', [[0.5, -0.6], [2.3, -2.6], [3.45, -3.98]], 0.9, '#8b6d3d');

  {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.36, 0.45, 0.1, 0, 1, 0, 0.36, 0.45, 0.1], 3));
    g.setIndex([0, 3, 1, 1, 3, 2]);
    g.computeVertexNormals();
    const m = a.material('#ffffff');
    m.side = THREE.DoubleSide;
    const mesh = new THREE.InstancedMesh(g, m, leaves.length);
    mesh.name = 'leaves';
    const q = new THREE.Quaternion();
    const mtx = new THREE.Matrix4();
    const zAxis = V(0, 0, 1);
    const spin = new THREE.Quaternion();
    leaves.forEach((l, i) => {
      q.setFromUnitVectors(zAxis, l.n);
      spin.setFromAxisAngle(zAxis, R() * Math.PI * 2);
      q.multiply(spin);
      mtx.compose(l.p, q, V(l.s, l.s, l.s));
      mesh.setMatrixAt(i, mtx);
      mesh.setColorAt(i, l.c);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    a.scene.add(mesh);
  }
}

export const createWorld = makeAtelier({
  id: 'dutch-arbor',
  eye: 1.3,
  fov: 38,
  pitch: -3.15,
  kind: 'outdoor',
  sky: ['#6d8192', '#c2c4b6', '#5e5a40'],
  floor: ['#8a6a3c', '#5a4628'],
  horizon: 0.42,
  range: 12.5,
  depth: 40,
  cast: [-0.75, 0.9, 0.12],
  bounded: (x, z) => x > -6.3 && x < 5.5 && z > -10.6 && (z < 7.3 || (Math.abs(x) < 0.4 && z < 9)),
  build,
});
