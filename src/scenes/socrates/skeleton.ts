import * as THREE from 'three';
import { artUrl } from '../../atelier';

/**
 * The posable body: the CC0 MakeHuman hm08 base mesh with its skeleton and weights
 * (public/art/socrates/figure-body.*, baked by tools/socrates_figure_asset.py), posed once
 * per figure from points read off the painting and skinned on the CPU into a static mesh.
 *
 * A pose is built top-down: the pelvis frame, the spine bent toward the chest frame, the
 * neck toward the head, then arms and legs by two-bone IK onto painted wrists and ankles
 * (elbows and knees toward a pole, hinged in their own rest plane so the crease folds the
 * right way), hands and feet aimed, fingers curled. Every bone keeps its anatomical length.
 */

export type Side = 'L' | 'R';

interface Bone {
  name: string;
  parent: number;
  head: THREE.Vector3;
  tail: THREE.Vector3;
}

export interface BodyAsset {
  n: number;
  rest: Float32Array;
  index: Uint16Array;
  headStart: number;
  bi: Uint8Array;
  bw: Uint8Array;
  bones: Bone[];
  id: Record<string, number>;
  /** rest head: crown-chin height and its centre (between crown and chin) */
  headHeight: number;
  headCentre: THREE.Vector3;
}

interface Meta {
  vertexCount: number;
  triangleCount: number;
  headTriangleStart: number;
  position: { offset: number; min: number[]; step: number[] };
  index: { offset: number };
  boneIndex: { offset: number };
  boneWeight: { offset: number };
  bones: Array<{ name: string; parent: string | null; head: number[]; tail: number[] }>;
}

export async function loadBody(): Promise<BodyAsset> {
  const [meta, buf] = await Promise.all([
    fetch(artUrl('socrates', 'figure-body.json')).then((r) => {
      if (!r.ok) throw new Error(`figure-body.json ${r.status}`);
      return r.json() as Promise<Meta>;
    }),
    fetch(artUrl('socrates', 'figure-body.bin')).then((r) => {
      if (!r.ok) throw new Error(`figure-body.bin ${r.status}`);
      return r.arrayBuffer();
    }),
  ]);
  const n = meta.vertexCount;
  const q = new Int16Array(buf, meta.position.offset, n * 3);
  const rest = new Float32Array(n * 3);
  const { min, step } = meta.position;
  for (let i = 0; i < n * 3; i++) {
    const k = i % 3;
    rest[i] = min[k] + (q[i] + 32767) * step[k];
  }
  const index = new Uint16Array(buf, meta.index.offset, meta.triangleCount * 3);
  const bi = new Uint8Array(buf, meta.boneIndex.offset, n * 4);
  const bw = new Uint8Array(buf, meta.boneWeight.offset, n * 4);
  const id: Record<string, number> = {};
  meta.bones.forEach((b, i) => (id[b.name] = i));
  const bones: Bone[] = meta.bones.map((b) => ({
    name: b.name,
    parent: b.parent === null ? -1 : id[b.parent],
    head: new THREE.Vector3(...b.head),
    tail: new THREE.Vector3(...b.tail),
  }));
  // the rest head's extent: crown = top of the mesh, chin = lowest head-dominated vertex in front
  let crown = -Infinity;
  let chin = Infinity;
  let cz = 0;
  for (let t = meta.headTriangleStart * 3; t < index.length; t++) {
    const v = index[t];
    const y = rest[v * 3 + 1];
    const z = rest[v * 3 + 2];
    if (y > crown) crown = y;
    if (z > 0.05 && y < chin) chin = y;
  }
  const hj = bones[id.head].head;
  cz = hj.z + 0.012;
  return {
    n,
    rest,
    index,
    headStart: meta.headTriangleStart,
    bi,
    bw,
    bones,
    id,
    headHeight: crown - chin,
    headCentre: new THREE.Vector3(0, (crown + chin) / 2, cz),
  };
}

/* ---------------- maths ---------------- */

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** rotation taking the frame (a, b) onto (c, d): a -> c exactly, b -> d as far as orthogonality allows */
export function frameQuat(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): THREE.Quaternion {
  const basis = (p: THREE.Vector3, q: THREE.Vector3) => {
    const e1 = p.clone().normalize();
    let e2 = q.clone().addScaledVector(e1, -q.dot(e1));
    if (e2.lengthSq() < 1e-10) e2 = Math.abs(e1.y) < 0.9 ? Y.clone().addScaledVector(e1, -e1.y) : X.clone().addScaledVector(e1, -e1.x);
    e2.normalize();
    const e3 = new THREE.Vector3().crossVectors(e1, e2);
    return new THREE.Matrix4().makeBasis(e1, e2, e3);
  };
  const m = basis(c, d).multiply(basis(a, b).transpose());
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

/** shortest rotation of a onto b */
function swing(a: THREE.Vector3, b: THREE.Vector3): THREE.Quaternion {
  return new THREE.Quaternion().setFromUnitVectors(a.clone().normalize(), b.clone().normalize());
}

function ortho(v: THREE.Vector3, axis: THREE.Vector3): THREE.Vector3 {
  const a = axis.clone().normalize();
  return v.clone().addScaledVector(a, -v.dot(a)).normalize();
}

/* ---------------- build (rest-space proportions) ---------------- */

export interface Build {
  /** uniform size (1 = the 1.67 m base body) */
  scale: number;
  /** outward shift of each shoulder joint, metres at scale 1 */
  shoulders?: number;
  /** girth of arms and legs about their bones (1 = base) */
  limbs?: number;
  /** girth of the trunk about the spine (x, z) */
  torso?: [number, number];
  /** 0..1 flattening of the neutral base's breast into a male chest */
  male?: number;
  /** forward belly / slack of age, metres */
  belly?: number;
}

/* ---------------- rig ---------------- */

const SPINE = ['spine05', 'spine04', 'spine03', 'spine02', 'spine01'];
const NECK = ['neck01', 'neck02', 'neck03'];
const FINGERS = [1, 2, 3, 4, 5];

export class Rig {
  readonly s: number;
  /** rest positions after the build edits, scaled */
  readonly rest: Float32Array;
  /** rest joints after the build edits, scaled */
  private readonly rh: THREE.Vector3[];
  private readonly rt: THREE.Vector3[];
  /** global delta rotation per bone (rest -> posed) */
  readonly D: Array<THREE.Quaternion | null>;
  private readonly P: Array<THREE.Vector3 | null>;
  private rootPos = new THREE.Vector3();

  /**
   * Added to every fitHead() target: lets a second posing carry the body's neck under a
   * separately placed head (whose own neck sits a little off the body's) without moving that head.
   */
  readonly headBias = new THREE.Vector3();

  constructor(readonly body: BodyAsset, readonly build: Build) {
    const s = (this.s = build.scale);
    const B = body.bones;
    this.rh = B.map((b) => b.head.clone());
    this.rt = B.map((b) => b.tail.clone());
    this.rest = new Float32Array(body.rest);
    this.shape(build);
    for (const v of this.rh) v.multiplyScalar(s);
    for (const v of this.rt) v.multiplyScalar(s);
    for (let i = 0; i < this.rest.length; i++) this.rest[i] *= s;
    this.D = B.map(() => null);
    this.P = B.map(() => null);
  }

  /** weight of bone-name predicate at vertex i */
  weight(i: number, pred: (name: string) => boolean): number {
    let w = 0;
    for (let k = 0; k < 4; k++) {
      const wt = this.body.bw[i * 4 + k];
      if (wt && pred(this.body.bones[this.body.bi[i * 4 + k]].name)) w += wt / 255;
    }
    return w;
  }

  private shape(b: Build): void {
    const R = this.rest;
    const body = this.body;
    const n = body.n;
    const id = body.id;
    const sh = b.shoulders ?? 0;
    const limbs = b.limbs ?? 1;
    const [tx, tz] = b.torso ?? [1, 1];
    const male = b.male ?? 0;
    const belly = b.belly ?? 0;
    const arm = (nm: string) => /^(shoulder01|upperarm|lowerarm|wrist|metacarpal|finger)/.test(nm);
    const limb = (nm: string) => /^(upperarm|lowerarm|upperleg|lowerleg)/.test(nm);
    const trunk = (nm: string) => /^(spine|root|pelvis|clavicle)/.test(nm);
    const p = new THREE.Vector3();
    const a = new THREE.Vector3();
    const ab = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      p.fromArray(R, i * 3);
      // limb girth about the dominant limb bone's axis
      if (limbs !== 1) {
        let best = -1;
        let bw = 0;
        for (let k = 0; k < 4; k++) {
          const bn = body.bi[i * 4 + k];
          const w = body.bw[i * 4 + k] / 255;
          if (w > bw && limb(body.bones[bn].name)) {
            bw = w;
            best = bn;
          }
        }
        if (best >= 0) {
          const bo = body.bones[best];
          ab.subVectors(bo.tail, bo.head);
          const t = THREE.MathUtils.clamp(p.clone().sub(bo.head).dot(ab) / ab.lengthSq(), 0, 1);
          a.copy(bo.head).addScaledVector(ab, t);
          const k = 1 + (limbs - 1) * this.weight(i, limb);
          p.sub(a).multiplyScalar(k).add(a);
        }
      }
      // trunk girth about the spine line (x about 0, z about the spine's own z at this height)
      const wt = this.weight(i, trunk);
      if (wt > 0 && (tx !== 1 || tz !== 1)) {
        const zc = 0.02 + 0.06 * THREE.MathUtils.smoothstep(p.y, 0.9, 1.3);
        p.x *= 1 + (tx - 1) * wt;
        p.z = zc + (p.z - zc) * (1 + (tz - 1) * wt);
      }
      // male chest: flatten the breast mounds toward the pectoral plane
      if (male > 0) {
        for (const sx of [-1, 1]) {
          const dx = (p.x - sx * 0.1) / 0.085;
          const dy = (p.y - 1.215) / 0.075;
          const g = Math.exp(-(dx * dx + dy * dy));
          if (g > 0.01 && p.z > 0.06) p.z -= male * g * Math.max(0, p.z - 0.07) * 0.75;
        }
      }
      if (belly) {
        const dy = (p.y - 1.0) / 0.12;
        const g = Math.exp(-dy * dy) * Math.exp(-(p.x * p.x) / 0.02);
        if (p.z > 0) p.z += belly * g;
      }
      // shoulders: the arm chain (and half the clavicle) moves outward
      if (sh) {
        const w = this.weight(i, arm) + 0.5 * this.weight(i, (nm) => nm.startsWith('clavicle'));
        p.x += Math.sign(p.x) * sh * w;
      }
      p.toArray(R, i * 3);
    }
    if (sh) {
      for (let k = 0; k < body.bones.length; k++) {
        const nm = body.bones[k].name;
        const w = arm(nm) ? 1 : 0;
        if (w) {
          this.rh[k].x += Math.sign(this.rh[k].x) * sh;
          this.rt[k].x += Math.sign(this.rt[k].x) * sh;
        } else if (nm.startsWith('clavicle')) {
          this.rt[k].x += Math.sign(this.rt[k].x) * sh;
        }
      }
    }
    void id;
  }

  idx(name: string): number {
    const i = this.body.id[name];
    if (i === undefined) throw new Error(`rig: no bone ${name}`);
    return i;
  }

  /** rest direction of a bone (head -> tail) */
  restDir(name: string): THREE.Vector3 {
    const i = this.idx(name);
    return this.rt[i].clone().sub(this.rh[i]).normalize();
  }

  restHead(name: string): THREE.Vector3 {
    return this.rh[this.idx(name)].clone();
  }

  /** delta of bone i, filled from its parent when not set */
  delta(i: number): THREE.Quaternion {
    let d = this.D[i];
    if (!d) {
      const p = this.body.bones[i].parent;
      d = p < 0 ? new THREE.Quaternion() : this.delta(p).clone();
      this.D[i] = d;
    }
    return d;
  }

  /** posed head of bone i */
  head(nameOrIdx: string | number): THREE.Vector3 {
    const i = typeof nameOrIdx === 'number' ? nameOrIdx : this.idx(nameOrIdx);
    let p = this.P[i];
    if (!p) {
      const par = this.body.bones[i].parent;
      if (par < 0) p = this.rootPos.clone();
      else p = this.head(par).clone().add(this.rh[i].clone().sub(this.rh[par]).applyQuaternion(this.delta(par)));
      this.P[i] = p;
    }
    return p.clone();
  }

  /** posed tail of bone i */
  tail(name: string): THREE.Vector3 {
    const i = this.idx(name);
    return this.head(i).add(this.rt[i].clone().sub(this.rh[i]).applyQuaternion(this.delta(i)));
  }

  /** maps a rest-space direction through bone `name` */
  dir(name: string, restDir: THREE.Vector3): THREE.Vector3 {
    return restDir.clone().applyQuaternion(this.delta(this.idx(name)));
  }

  /** sets a bone's delta (clears dependants' cached positions) */
  set(name: string, q: THREE.Quaternion): void {
    this.D[this.idx(name)] = q.clone();
    this.P.fill(null);
  }

  /**
   * Pelvis at `at` (the root joint), the body facing `front` (horizontal part used), its
   * up axis `up` (default vertical: lean the pelvis by tilting it).
   */
  root(at: THREE.Vector3, front: THREE.Vector3, up = Y): void {
    const q = frameQuat(Y, Z, up, front);
    this.rootPos.copy(at);
    this.D.fill(null);
    this.P.fill(null);
    this.D[this.idx('root')] = q;
    this.P[this.idx('root')] = at.clone();
  }

  /** frame rotation for a trunk segment with axis `up` and front `front` */
  private trunk(up: THREE.Vector3, front: THREE.Vector3): THREE.Quaternion {
    return frameQuat(Y, Z, up, front);
  }

  /**
   * Bends the spine from the pelvis frame to the chest frame (chest axis `up`, chest front
   * `front`), and the neck from there toward `headAt` with the head turned to `face` and
   * bowed by `bow` radians.
   */
  spine(chestUp: THREE.Vector3, chestFront: THREE.Vector3, headAt?: THREE.Vector3, face?: THREE.Vector3, bow = 0, roll = 0): void {
    this.lastSpine = [chestUp.clone(), chestFront.clone(), headAt?.clone(), face?.clone(), bow, roll];
    const q0 = this.delta(this.idx('root')).clone();
    // the spine bones are not straight in rest; each turns by the trunk rotation, blended
    const qc = this.trunk(chestUp, chestFront);
    SPINE.forEach((nm, k) => {
      const t = (k + 1) / SPINE.length;
      this.set(nm, q0.clone().slerp(qc, t));
    });
    if (!headAt) {
      for (const nm of [...NECK, 'head']) this.set(nm, qc);
      return;
    }
    const base = this.head('neck01');
    // the neck aims from its base toward the point under the head's centre
    const restNeck = this.rh[this.idx('head')].clone().sub(this.rh[this.idx('neck01')]);
    const neckUp = headAt.clone().sub(base).normalize();
    const f = face ? face.clone() : chestFront.clone();
    f.y = 0;
    f.normalize();
    const qn = frameQuat(restNeck, Z, neckUp, f);
    NECK.forEach((nm, k) => this.set(nm, qc.clone().slerp(qn, (k + 1) / NECK.length)));
    // the head itself: facing `face`, bowed, rolled
    const right = new THREE.Vector3().crossVectors(Y, f).normalize(); // body's left when facing f
    const hb = new THREE.Quaternion().setFromAxisAngle(right, bow);
    const fwd = f.clone().applyQuaternion(hb);
    const upv = Y.clone().applyQuaternion(hb).applyAxisAngle(fwd, roll);
    this.set('head', frameQuat(Y, Z, upv, fwd));
  }

  private lastSpine: [THREE.Vector3, THREE.Vector3, THREE.Vector3 | undefined, THREE.Vector3 | undefined, number, number] | null = null;

  /**
   * Bends the trunk (as last set by spine()) so the head's centre comes to `target`: the chest
   * swings about the pelvis toward it, and what a swing cannot reach is taken up by moving the
   * pelvis (`give` of the remainder: sitting forward, a bent knee). Call before arms and legs.
   */
  fitHead(target: THREE.Vector3, give = 1): THREE.Vector3 {
    if (!this.lastSpine) throw new Error('rig: spine() before fitHead()');
    target = target.clone().add(this.headBias);
    let [up, front, , face, bow, roll] = this.lastSpine;
    const rootI = this.idx('root');
    for (let k = 0; k < 6; k++) {
      const root = this.head(rootI);
      const c = this.portrait().center;
      const q = new THREE.Quaternion().setFromUnitVectors(c.clone().sub(root).normalize(), target.clone().sub(root).normalize());
      up = up.clone().applyQuaternion(q);
      front = front.clone().applyQuaternion(q);
      const neckAim = target.clone().addScaledVector(up, -0.09 * this.s);
      this.spine(up, front, neckAim, face, bow, roll);
    }
    const miss = target.clone().sub(this.portrait().center);
    if (give > 0) {
      this.rootPos.addScaledVector(miss, give);
      this.P.fill(null);
    }
    return target.clone().sub(this.portrait().center);
  }

  /** aims the clavicle (shoulder raise/forward) by rotating its rest direction toward `dir` */
  clavicle(side: Side, raise: number, forward = 0): void {
    const nm = `clavicle.${side}`;
    const q = this.delta(this.idx('spine01'));
    const d = this.restDir(nm).applyQuaternion(q);
    const fr = Z.clone().applyQuaternion(q);
    const up = Y.clone().applyQuaternion(q);
    const target = d.clone().addScaledVector(up, raise).addScaledVector(fr, forward).normalize();
    this.set(nm, swing(d, target).multiply(q));
  }

  /**
   * Two-bone IK for an arm onto the wrist point `wrist`, the elbow pointing toward `pole`;
   * the hand's fingers along `hand`, its palm facing `palm`.
   */
  arm(side: Side, wrist: THREE.Vector3, pole: THREE.Vector3, hand: THREE.Vector3, palm: THREE.Vector3): void {
    const ua = `upperarm01.${side}`;
    const S = this.head(ua);
    const u = this.rh[this.idx(`lowerarm01.${side}`)].clone().sub(this.rh[this.idx(ua)]);
    const f = this.rh[this.idx(`wrist.${side}`)].clone().sub(this.rh[this.idx(`lowerarm01.${side}`)]);
    const nRest = new THREE.Vector3().crossVectors(u, f).normalize();
    const { E, n } = this.ik(S, wrist, u.length(), f.length(), pole);
    const qU = frameQuat(u, nRest, E.clone().sub(S), n);
    const qF = frameQuat(f, nRest, wrist.clone().sub(E), n);
    this.set(ua, qU);
    this.set(`upperarm02.${side}`, qU);
    this.set(`lowerarm01.${side}`, qF);
    // the hand frame from its rest finger direction and palm normal
    const { dir: hd, palm: hp } = this.restHand(side);
    const qH = frameQuat(hd, hp, hand, palm);
    // pronation shared over the forearm's two bones
    const axis = wrist.clone().sub(E).normalize();
    const a1 = ortho(hp.clone().applyQuaternion(qF), axis);
    const a2 = ortho(hp.clone().applyQuaternion(qH), axis);
    const ang = Math.atan2(new THREE.Vector3().crossVectors(a1, a2).dot(axis), a1.dot(a2));
    this.set(`lowerarm02.${side}`, new THREE.Quaternion().setFromAxisAngle(axis, ang * 0.6).multiply(qF));
    this.set(`wrist.${side}`, qH);
    for (let m = 1; m <= 4; m++) this.set(`metacarpal${m}.${side}`, qH);
  }

  /** rest finger direction and palm normal of a hand */
  restHand(side: Side): { dir: THREE.Vector3; palm: THREE.Vector3; across: THREE.Vector3 } {
    const w = this.restHead(`wrist.${side}`);
    const mid = this.restHead(`finger3-1.${side}`);
    const dir = mid.clone().sub(w).normalize();
    const across = this.restHead(`finger2-1.${side}`).sub(this.restHead(`finger5-1.${side}`)).normalize();
    // palm: thumb side x fingers, mirrored per side
    const palm = new THREE.Vector3().crossVectors(dir, across).multiplyScalar(side === 'L' ? 1 : -1).normalize();
    return { dir, palm: ortho(palm, dir), across };
  }

  /**
   * Curls the fingers (index..little) by `curl` radians per joint and the thumb by `thumb`,
   * spreading them by `spread` radians.
   */
  fingers(side: Side, curl: [number, number, number, number], thumb = 0.3, spread = 0): void {
    const qH = this.delta(this.idx(`wrist.${side}`));
    const { palm } = this.restHand(side);
    for (const f of FINGERS) {
      let q = qH.clone();
      for (let j = 1; j <= 3; j++) {
        const nm = `finger${f}-${j}.${side}`;
        const d = this.restDir(nm);
        if (f === 1) {
          // thumb: folds across the palm about an axis between its own and the palm normal
          const ax = new THREE.Vector3().crossVectors(palm, d).normalize().applyQuaternion(q);
          q = new THREE.Quaternion().setFromAxisAngle(ax, thumb * (j === 1 ? 0.5 : 0.8)).multiply(q);
        } else {
          const c = curl[f - 2] * (j === 1 ? 0.85 : j === 2 ? 1.1 : 0.8);
          const ax = new THREE.Vector3().crossVectors(d, palm).normalize().applyQuaternion(q);
          let qq = new THREE.Quaternion().setFromAxisAngle(ax, c);
          if (j === 1 && spread) {
            const sp = new THREE.Quaternion().setFromAxisAngle(palm.clone().applyQuaternion(q), spread * (f - 3.2) * (side === 'L' ? 1 : -1));
            qq = sp.multiply(qq);
          }
          q = qq.multiply(q);
        }
        this.set(nm, q);
      }
    }
  }

  /** two-bone IK: elbow/knee E toward the pole, and the hinge axis n */
  private ik(S: THREE.Vector3, T: THREE.Vector3, a: number, b: number, pole: THREE.Vector3): { E: THREE.Vector3; n: THREE.Vector3 } {
    const st = T.clone().sub(S);
    const d = THREE.MathUtils.clamp(st.length(), Math.abs(a - b) + 1e-3, a + b - 1e-3);
    const x = st.normalize();
    let y = pole.clone().addScaledVector(x, -pole.dot(x));
    if (y.lengthSq() < 1e-8) y = Math.abs(x.y) < 0.9 ? Y.clone().addScaledVector(x, -x.y) : Z.clone();
    y.normalize();
    const ca = (a * a + d * d - b * b) / (2 * a * d);
    const sa = Math.sqrt(Math.max(0, 1 - ca * ca));
    const E = S.clone().addScaledVector(x, a * ca).addScaledVector(y, a * sa);
    const n = new THREE.Vector3().crossVectors(y, x).normalize();
    return { E, n };
  }

  /**
   * Two-bone IK for a leg onto the ankle point `ankle`, the knee toward `pole`, the foot
   * pointing `toe` (its sole on the plane through the ankle when `toe` is horizontal).
   */
  leg(side: Side, ankle: THREE.Vector3, pole: THREE.Vector3, toe: THREE.Vector3): void {
    const ul = `upperleg01.${side}`;
    const H = this.head(ul);
    const t = this.rh[this.idx(`lowerleg01.${side}`)].clone().sub(this.rh[this.idx(ul)]);
    const s = this.rh[this.idx(`foot.${side}`)].clone().sub(this.rh[this.idx(`lowerleg01.${side}`)]);
    const nRest = ortho(X, t);
    const { E: K, n } = this.ik(H, ankle, t.length(), s.length(), pole);
    // knees bend backward: the hinge for a forward pole is the body's +X; the IK hinge is y x x
    const qT = frameQuat(t, nRest, K.clone().sub(H), n);
    const qS = frameQuat(s, nRest, ankle.clone().sub(K), n);
    this.set(ul, qT);
    this.set(`upperleg02.${side}`, qT);
    this.set(`lowerleg01.${side}`, qS);
    this.set(`lowerleg02.${side}`, qS);
    // the foot: rest ankle->ball direction onto toe, the sole level
    const fd = this.restDir(`foot.${side}`);
    const fdH = fd.clone().setY(0).normalize();
    const side3 = new THREE.Vector3().crossVectors(Y, fdH).normalize();
    const tH = toe.clone().normalize();
    const side4 = new THREE.Vector3().crossVectors(Y, tH.clone().setY(0).normalize()).normalize();
    // keep the rest foot's own pitch relative to the requested toe direction
    const qF = frameQuat(fdH, side3, tH, side4);
    this.set(`foot.${side}`, qF);
  }

  /** posed position of a rest-space point carried rigidly by bone `name` */
  carry(name: string, restPoint: THREE.Vector3): THREE.Vector3 {
    const i = this.idx(name);
    return this.head(i).add(restPoint.clone().multiplyScalar(this.s).sub(this.rh[i]).applyQuaternion(this.delta(i)));
  }

  /** the portrait's placement: head centre, crown-chin height, horizontal facing and bow */
  portrait(): { center: THREE.Vector3; height: number; facing: THREE.Vector3; bow: number } {
    const center = this.carry('head', this.body.headCentre);
    const fwd = Z.clone().applyQuaternion(this.delta(this.idx('head')));
    const facing = fwd.clone().setY(0).normalize();
    const bow = Math.atan2(-fwd.y, Math.hypot(fwd.x, fwd.z));
    return { center, height: this.body.headHeight * this.s, facing, bow };
  }

  /** skins every vertex once: posed positions (head included) */
  skin(): Float32Array {
    const n = this.body.n;
    const out = new Float32Array(n * 3);
    const B = this.body.bones.length;
    const qs = Array.from({ length: B }, (_, i) => this.delta(i));
    const hs = Array.from({ length: B }, (_, i) => this.head(i));
    const p = new THREE.Vector3();
    const v = new THREE.Vector3();
    const acc = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      p.fromArray(this.rest, i * 3);
      acc.set(0, 0, 0);
      let wsum = 0;
      for (let k = 0; k < 4; k++) {
        const w = this.body.bw[i * 4 + k] / 255;
        if (!w) continue;
        const b = this.body.bi[i * 4 + k];
        v.copy(p).sub(this.rh[b]).applyQuaternion(qs[b]).add(hs[b]);
        acc.addScaledVector(v, w);
        wsum += w;
      }
      acc.multiplyScalar(1 / Math.max(1e-6, wsum));
      acc.toArray(out, i * 3);
    }
    return out;
  }
}
