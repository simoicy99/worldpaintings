import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';

/**
 * Modelled anatomy for the figures that are seen from behind and from the side
 * (from inside the prison door): heads with real hair, ears and necks instead of
 * smooth balls, and draped mantles whose folds carry their own light and shade.
 *
 * Every part is placed from the painting (painter's ray through a painted point,
 * pushed back behind the relief plane), so from the painter's eye it lies inside
 * the painted silhouette and behind the painted front.
 */

const UP = new THREE.Vector3(0, 1, 0);

function hash(i: number, s: number): number {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function v3(p: THREE.Vector3): [number, number, number] {
  return [p.x, p.y, p.z];
}

/* small parts (locks, ears, features) are many: a low-poly sphere and one material per colour */
const BLOB = new THREE.SphereGeometry(1, 12, 8);
const mats = new WeakMap<AtelierContext, Map<string, THREE.Material>>();
function blobMat(a: AtelierContext, color: string): THREE.Material {
  let m = mats.get(a);
  if (!m) mats.set(a, (m = new Map()));
  let mat = m.get(color);
  if (!mat) m.set(color, (mat = a.material(color)));
  return mat;
}
/** low-poly ellipsoid, local to `parent` */
export function blob(a: AtelierContext, name: string, c: [number, number, number], r: [number, number, number], color: string, parent: THREE.Object3D): THREE.Mesh {
  const m = new THREE.Mesh(BLOB, blobMat(a, color));
  m.name = name;
  m.position.set(...c);
  m.scale.set(...r);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export interface HeadOptions {
  /** overall size (1 = 0.19 m tall head) */
  size?: number;
  skin: string;
  hair: string;
  /** darker tone at the roots and the hollows between locks */
  hairShade?: string;
  /** tight curls (youths, Socrates) or long combed locks (Plato) */
  hair_style?: 'curls' | 'locks';
  beard?: string;
  /** a pale fillet bound round the head */
  band?: string;
  /** forward tilt of the face, radians (bowed head) */
  bow?: number;
  /** sideways roll, radians */
  roll?: number;
}

/**
 * A head facing `facing` (world, horizontal part used for the yaw) centred at `c`:
 * skull and face in skin, a hair mass with separate locks over the crown and back,
 * ears, nape and neck, optionally a beard and a fillet.
 */
export function head(a: AtelierContext, name: string, c: THREE.Vector3, facing: THREE.Vector3, o: HeadOptions, parent: THREE.Object3D): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  const f = new THREE.Vector3(facing.x, 0, facing.z).normalize();
  const r = new THREE.Vector3().crossVectors(f, UP).normalize();
  // local frame: x right, y up, z face
  const m = new THREE.Matrix4().makeBasis(r.clone().negate(), UP, f);
  g.quaternion.setFromRotationMatrix(m);
  const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(o.bow ?? 0, 0, o.roll ?? 0, 'XYZ'));
  g.quaternion.multiply(tilt);
  g.position.copy(c);
  const s = o.size ?? 1;
  g.scale.setScalar(s);
  parent.add(g);
  const shade = o.hairShade ?? o.hair;

  // skull, jaw and the face's broad planes (brow, cheekbones, nose) so a profile reads
  a.ellipsoid(`${name}:skull`, [0, 0.01, -0.004], [0.074, 0.09, 0.086], o.skin, g);
  blob(a, `${name}:jaw`, [0, -0.045, 0.03], [0.058, 0.05, 0.06], o.skin, g);
  blob(a, `${name}:brow`, [0, 0.03, 0.068], [0.06, 0.018, 0.022], o.skin, g);
  a.limb(`${name}:nose`, [0, 0.022, 0.08], [0, -0.012, 0.098], 0.011, 0.014, o.skin, g);
  for (const sx of [-1, 1]) {
    blob(a, `${name}:cheek`, [sx * 0.04, -0.01, 0.06], [0.024, 0.026, 0.022], o.skin, g);
    // ear: a flattened shell with its rim
    blob(a, `${name}:ear`, [sx * 0.074, -0.004, -0.004], [0.012, 0.03, 0.02], o.skin, g);
    blob(a, `${name}:ear-rim`, [sx * 0.08, 0.006, -0.012], [0.006, 0.02, 0.012], o.skin, g);
  }
  // neck and the nape behind it
  a.limb(`${name}:neck`, [0, -0.05, -0.012], [0, -0.17, -0.03], 0.045, 0.052, o.skin, g);

  // hair: a mass over crown and back, broken into locks so it never reads as a ball
  blob(a, `${name}:hair`, [0, 0.03, -0.022], [0.079, 0.082, 0.084], shade, g);
  const curls = o.hair_style !== 'locks';
  const n = curls ? 14 : 11;
  for (let i = 0; i < n; i++) {
    // spread over the upper back hemisphere, away from the face and below the ears at the nape
    const th = (i / n) * Math.PI * 2 * 2.618 + hash(i, 1) * 0.5;
    const ph = Math.acos(1 - (i + 0.5) / n); // 0 crown .. pi/2 horizon
    const el = Math.PI / 2 - ph * 1.25;
    const dir = new THREE.Vector3(Math.cos(el) * Math.sin(th), Math.sin(el), Math.cos(el) * Math.cos(th));
    if (dir.z > 0.35 && dir.y < 0.75) dir.z = 0.35 - (dir.z - 0.35) * 0.6; // keep the brow and face clear
    if (dir.y < -0.3) dir.y = -0.3;
    dir.normalize();
    const p = new THREE.Vector3(dir.x * 0.078, 0.03 + dir.y * 0.08, -0.022 + dir.z * 0.082);
    const col = i % 3 === 0 ? shade : o.hair;
    if (curls) {
      const rr = 0.022 + 0.008 * hash(i, 2);
      blob(a, `${name}:curl`, [p.x, p.y, p.z], [rr, rr * 0.85, rr], col, g);
    } else {
      // long locks combed back and falling
      const q = p.clone().add(new THREE.Vector3(dir.x * 0.01, -0.035 - 0.02 * hash(i, 3), -0.01 + dir.z * 0.005));
      a.limb(`${name}:lock`, [p.x, p.y, p.z], v3(q), 0.018, 0.008, col, g);
    }
  }
  if (o.beard) {
    blob(a, `${name}:beard`, [0, -0.08, 0.04], [0.056, 0.06, 0.05], o.beard, g);
    blob(a, `${name}:beard-tip`, [0, -0.125, 0.05], [0.034, 0.04, 0.032], o.beard, g);
    for (const sx of [-1, 1]) blob(a, `${name}:whisker`, [sx * 0.05, -0.05, 0.035], [0.022, 0.04, 0.035], o.beard, g);
  }
  if (o.band) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.008, 6, 28), a.material(o.band));
    band.name = `${name}:fillet`;
    band.rotation.x = Math.PI / 2 - 0.25;
    band.position.set(0, 0.045, -0.012);
    band.scale.set(1, 1.08, 1);
    band.castShadow = true;
    g.add(band);
  }
  return g;
}

export interface Ring {
  /** centre of the ring (world) */
  c: THREE.Vector3;
  /** half extent along the figure's facing, and across it */
  rf: number;
  rs: number;
}

export interface DrapeOptions {
  /** the figure's facing (horizontal) */
  facing: THREE.Vector3;
  /** lit and shadowed tones of the cloth */
  lit: string;
  shade: string;
  /** number of vertical folds round the figure */
  folds?: number;
  /** relative depth of the folds at the bottom ring (they fade toward the top) */
  depth?: number;
  seed?: number;
  /** close the top ring to a point (shoulders) */
  capTop?: boolean;
  /**
   * extent toward the painter (world +z) as a fraction of the ring's extent: the painted front
   * covers that side, and the cloth must stay behind it where the relief thins to its rim
   */
  near?: number;
}

/**
 * Cloth hanging through a stack of horizontal rings (top first): a closed tube
 * whose radius is broken into vertical folds that deepen toward the hem, its
 * ridges in the lit tone and its hollows in the shadow tone.
 */
export function drape(a: AtelierContext, name: string, rings: Ring[], o: DrapeOptions, parent: THREE.Object3D): THREE.Mesh {
  const f = new THREE.Vector3(o.facing.x, 0, o.facing.z).normalize();
  const sAx = new THREE.Vector3().crossVectors(f, UP).normalize();
  const folds = o.folds ?? 9;
  const deep = o.depth ?? 0.12;
  const seed = o.seed ?? 1;
  const N = 56;
  const sub = 3;
  // densify the ring stack with Catmull-Rom so the folds run smoothly
  const pts = rings.map((q) => q.c);
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const M = (rings.length - 1) * sub;
  const lit = new THREE.Color(o.lit);
  const shd = new THREE.Color(o.shade);
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const tmp = new THREE.Color();
  for (let k = 0; k <= M; k++) {
    const t = k / M;
    const c = curve.getPoint(t);
    const seg = Math.min(rings.length - 2, Math.floor(t * (rings.length - 1)));
    const lt = t * (rings.length - 1) - seg;
    const e = lt * lt * (3 - 2 * lt);
    const rf = rings[seg].rf + (rings[seg + 1].rf - rings[seg].rf) * e;
    const rs = rings[seg].rs + (rings[seg + 1].rs - rings[seg].rs) * e;
    const amp = deep * (0.25 + 0.75 * t);
    for (let i = 0; i <= N; i++) {
      const th = (i / N) * Math.PI * 2;
      const w = th * folds + 0.9 * Math.sin(th * 2 + seed) + 1.3 * t * Math.sin(th * 3 + seed * 2.1) + seed;
      const fold = Math.sin(w) + 0.35 * Math.sin(2.3 * w + seed);
      const k1 = 1 + amp * fold * 0.5;
      const x = Math.cos(th) * rf * k1;
      const z = Math.sin(th) * rs * k1;
      const p = c.clone().addScaledVector(f, x).addScaledVector(sAx, z);
      if (o.near !== undefined) {
        const d = p.z - c.z;
        if (d > 0) p.z = c.z + d * o.near;
      }
      pos.push(p.x, p.y, p.z);
      const v = THREE.MathUtils.clamp(0.5 + 0.55 * fold, 0, 1);
      tmp.copy(shd).lerp(lit, v * (0.75 + 0.25 * hash(i + k * 61, seed)));
      col.push(tmp.r, tmp.g, tmp.b);
    }
  }
  for (let k = 0; k < M; k++) {
    for (let i = 0; i < N; i++) {
      const p0 = k * (N + 1) + i;
      const p1 = p0 + N + 1;
      idx.push(p0, p1, p0 + 1, p0 + 1, p1, p1 + 1);
    }
  }
  if (o.capTop !== false) {
    const top = pos.length / 3;
    const c0 = rings[0].c;
    pos.push(c0.x, c0.y + Math.min(rings[0].rf, rings[0].rs) * 0.35, c0.z);
    col.push(shd.r, shd.g, shd.b);
    for (let i = 0; i < N; i++) idx.push(top, i + 1, i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mat = a.material('#ffffff');
  mat.vertexColors = true;
  mat.side = THREE.DoubleSide;
  mat.roughness = 0.96;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** sleeve or limb with a rounded joint at its end */
export function limbJ(a: AtelierContext, name: string, p0: THREE.Vector3, p1: THREE.Vector3, r0: number, r1: number, color: string, parent: THREE.Object3D): void {
  a.limb(name, v3(p0), v3(p1), r0, r1, color, parent);
  blob(a, `${name}:joint`, v3(p1), [r1, r1, r1], color, parent);
}

/** a hand: palm, the four fingers together and the thumb, pointing along `dir` */
export function hand(a: AtelierContext, name: string, wrist: THREE.Vector3, dir: THREE.Vector3, side: THREE.Vector3, skin: string, parent: THREE.Object3D, s = 1): void {
  const d = dir.clone().normalize();
  const n = side.clone().normalize();
  const palm = wrist.clone().addScaledVector(d, 0.045 * s);
  a.limb(`${name}:wrist`, v3(wrist), v3(palm), 0.026 * s, 0.03 * s, skin, parent);
  blob(a, `${name}:palm`, v3(palm), [0.03 * s, 0.03 * s, 0.03 * s], skin, parent);
  const tip = palm.clone().addScaledVector(d, 0.075 * s);
  a.limb(`${name}:fingers`, v3(palm), v3(tip), 0.026 * s, 0.016 * s, skin, parent);
  const th = palm.clone().addScaledVector(n, 0.03 * s).addScaledVector(d, 0.04 * s);
  a.limb(`${name}:thumb`, v3(palm.clone().addScaledVector(n, 0.02 * s)), v3(th), 0.012 * s, 0.009 * s, skin, parent);
}
