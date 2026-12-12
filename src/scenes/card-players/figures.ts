import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { hand, handField, NAIL, restOn, type HandPose, type HandSolid } from './hands';
import { HEAD_HAIR, HEAD_SKIN, headFrame, HEADS, portraitVariant, standInHead, type HeadFrame, type HeadSpec, type Portraits } from './heads';
import { cardAtlas, cardGeometry, type CardFace } from './cards';
import { merge, type Paint, type UV } from './paint';
import { TABLE } from './plan';
import { block, bunch, cone, drape, ellipsoid, Field, frame, slabCut, stretch, sumDisp, type Prim } from './sculpt';
import * as T from './traces';

/**
 * The four men, each sculpted once in the round.
 *
 * Every body is one continuous volume (sculpt.ts): seat and hips, a torso leaning to the table,
 * shoulders, bent arms in their sleeves, thighs and shins under the table, boots on the tiles,
 * with the cloth of each man melted over it: the left player's warm brown coat with its collar and
 * lapels over a white shirt, the middle player's pale jacket open on a brown waistcoat with turned
 * cuffs, the right player's great blue coat falling in folds from a dark collar to a hem above his
 * boots, the observer's blue smock, red scarf and folded arms. Hands are sculpted finer, with
 * jointed fingers: on the table, round the cards, holding a small fan of cards with real edges.
 * Nothing crosses the table top: every body is cut by the table's volume.
 *
 * From the painter's eye every part carries the canvas (paint.ts); elsewhere its own colour, taken
 * from the paint Cézanne laid on that cloth and modulated by his cobalt, ochre and umber touch.
 * Heads come from the shared portrait renderer (heads.ts); hats are turned felts fitted to them.
 */

/** owner ids in the painter's owner map: bodies, then hats (+10) and faces (+20) of the same man */
export const OWNER = { left: 1, center: 2, right: 3, observer: 4, table: 5, curtain: 6 } as const;
const HAT = 10;
const FACE = 20;
const HANDS = 30;
const CARDS = 40;

/** regions of a body: which cloth a vertex belongs to */
const COAT = 1;
const LINING = 2;
const SHIRT = 3;
const VEST = 4;
const TROUSERS = 5;
const BOOT = 6;
const SKIN = HEAD_SKIN;
const HAIR = HEAD_HAIR;
const SCARF = 9;
const CUFF = 10;
/** the left player's turned lapels and their dark stitched edges */
const LAPEL = 11;
const EDGE = 12;

/** grid spacing of the bodies and of the hands */
const BODY_H = 0.011;
const HAND_H = 0.0032;

export interface Figures {
  leftHat: THREE.Mesh;
  centerHat: THREE.Mesh;
  pipe: THREE.Mesh;
  groups: THREE.Group[];
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const norm = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize();
const mix = (a: THREE.Vector3, b: THREE.Vector3, t: number) => a.clone().lerp(b, t);
const add = (a: THREE.Vector3, ...terms: Array<[THREE.Vector3, number]>) => {
  const o = a.clone();
  for (const [d, k] of terms) o.addScaledVector(d, k);
  return o;
};

/** the table's own volume (top, apron, legs): nothing of a man may pass into it */
function tableCuts(): Prim[] {
  const t = TABLE;
  const m = 0.004;
  const cuts: Prim[] = [slabCut(t.x0 - m, t.x1 + m, t.top - t.slab - t.apron - m, t.top + 0.003, t.back - m, t.front + m)];
  const w = t.leg;
  const zf = t.front - 0.035 - w;
  const zb = t.back + 0.04;
  for (const [x, z] of [[t.legFront[0], zf], [t.legFront[1], zf], [t.legBack[0], zb], [t.legBack[1], zb]]) cuts.push(slabCut(x - m, x + w + m, -0.1, t.top, z - m, z + w + m));
  return cuts;
}

/** a torso frame: facing f (horizontal), r its right, u its spine leaning forward by `lean` */
function torso(f: THREE.Vector3, lean: number): [THREE.Vector3, THREE.Vector3, THREE.Vector3] {
  const fh = f.clone().setY(0).normalize();
  const up = V(0, 1, 0);
  const r = new THREE.Vector3().crossVectors(fh, up).normalize();
  const u = up.clone().multiplyScalar(Math.cos(lean)).addScaledVector(fh, Math.sin(lean));
  const ff = fh.clone().multiplyScalar(Math.cos(lean)).addScaledVector(up, -Math.sin(lean));
  return [r, u, ff];
}

/** heavy boot: toe along `toe` from the ankle, sole on the floor */
function boot(ankle: THREE.Vector3, toe: THREE.Vector3): Prim[] {
  const d = toe.clone().setY(0).normalize();
  const [s, u, f] = frame(d);
  return [
    ellipsoid(add(ankle, [d, 0.07], [V(0, 1, 0), -ankle.y + 0.048]), [0.055, 0.05, 0.13], { region: BOOT, axes: [s, u, f], k: 0.03 }),
    cone(add(ankle, [V(0, 1, 0), 0.04]), add(ankle, [d, 0.01], [V(0, 1, 0), -ankle.y + 0.05]), 0.052, 0.058, { region: BOOT, k: 0.03 }),
  ];
}

/** a leg in trousers from the hip joint through the knee to the ankle, ending in a boot */
function leg(hip: THREE.Vector3, knee: THREE.Vector3, ankle: THREE.Vector3, toe: THREE.Vector3, r = [0.088, 0.066, 0.052]): Prim[] {
  const out: Prim[] = [];
  out.push(cone(hip, knee, r[0], r[1], { region: TROUSERS, k: 0.04, disp: bunch(hip, knee, 0.95, 0.006, 70, 0.06) }));
  out.push(cone(knee, ankle, r[1], r[2], { region: TROUSERS, k: 0.025, disp: bunch(knee, ankle, 0.9, 0.005, 60, 0.07) }));
  out.push(...boot(ankle, toe));
  return out;
}

/** a sleeve through shoulder, elbow and wrist, cloth bunched at the elbow, ending in a turned cuff */
function sleeve(sh: THREE.Vector3, el: THREE.Vector3, wr: THREE.Vector3, r: [number, number, number], region: number, o: { cuff?: number; cuffRegion?: number; fold?: number } = {}): Prim[] {
  const fold = o.fold ?? 0.008;
  const out = [
    cone(sh, el, r[0], r[1], { region, k: 0.05, disp: bunch(sh, el, 0.9, fold, 48, 0.07) }),
    cone(el, wr, r[1], r[2], { region, k: 0.025, disp: bunch(el, wr, 0.12, fold, 52, 0.07) }),
  ];
  if (o.cuff) {
    const d = wr.clone().sub(el).normalize();
    out.push(cone(add(wr, [d, -0.045]), add(wr, [d, -0.004]), r[2] + o.cuff, r[2] + o.cuff * 0.8, { region: o.cuffRegion ?? region, k: 0.008 }));
  }
  return out;
}

/**
 * The neck: an oval column (as wide as the portrait's neck, shallower front to back) from inside the
 * collar up into the jaw, so the head's neck stump is held inside it from every side and no cut edge
 * shows between collar and chin.
 */
function neck(F: HeadFrame, base: THREE.Vector3, top: THREE.Vector3): Prim[] {
  const out: Prim[] = [];
  // Inside the portrait head's own neck (0.105 m across, 0.075 m deep, its axis 0.04 m behind the
  // head's centre): this only bridges from where that neck is cut down into the collar, and never
  // stands out of it behind the jaw or below the ear.
  for (const s of [1, -1]) out.push(cone(add(base, [F.r, 0.012 * s]), add(top, [F.r, 0.012 * s]), 0.038, 0.033, { region: SKIN, k: 0.025 }));
  return out;
}

/** a shirt cuff showing past the sleeve end, then the hand's wrist */
function shirtCuff(wr: THREE.Vector3, dir: THREE.Vector3, r: number): Prim {
  return cone(add(wr, [dir, -0.02]), add(wr, [dir, 0.018]), r, r * 0.92, { region: CUFF, k: 0.006 });
}

/** a hat turned on a lathe: felt with a pinched crown or a round bowler, the brim curling at the sides */
function hatGeometry(brim: number, crown: number, height: number, style: 'felt' | 'bowler', curl: number, color: string): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  // the inside: a hollow the skull fills, so seen from below the brim the head goes up into the hat
  const cav = Math.min(0.06, height * 0.5);
  pts.push(new THREE.Vector2(0.001, cav));
  pts.push(new THREE.Vector2(crown * 0.9, cav * 0.92));
  pts.push(new THREE.Vector2(crown * 0.95, 0.004));
  pts.push(new THREE.Vector2(crown * 1.02, -0.004));
  pts.push(new THREE.Vector2(brim * 0.7, -0.006));
  pts.push(new THREE.Vector2(brim, -0.004 + curl));
  pts.push(new THREE.Vector2(brim + 0.004, 0.003 + curl));
  pts.push(new THREE.Vector2(brim * 0.96, 0.008 + curl * 0.9));
  pts.push(new THREE.Vector2(brim * 0.7, 0.007));
  pts.push(new THREE.Vector2(crown * 1.06, 0.009));
  pts.push(new THREE.Vector2(crown * 1.02, 0.02));
  if (style === 'felt') {
    pts.push(new THREE.Vector2(crown * 0.99, height * 0.55));
    pts.push(new THREE.Vector2(crown * 0.92, height * 0.92));
    pts.push(new THREE.Vector2(crown * 0.72, height));
    pts.push(new THREE.Vector2(crown * 0.35, height * 0.9)); // pinch
    pts.push(new THREE.Vector2(0.001, height * 0.86));
  } else {
    for (let i = 1; i <= 8; i++) {
      const a = (i / 8) * (Math.PI / 2);
      pts.push(new THREE.Vector2(crown * 1.02 * Math.cos(a) * (1 - 0.06 * Math.sin(a)), 0.02 + (height - 0.02) * Math.sin(a)));
    }
  }
  const g = new THREE.LatheGeometry(pts, 48);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r > crown * 1.05) {
      const a = Math.atan2(z, x);
      const t = (r - crown) / Math.max(1e-3, brim - crown);
      p.setY(i, p.getY(i) + curl * 1.4 * t * t * Math.cos(2 * a));
    }
  }
  // felt colouring: a matte base broken into small tonal facets, a darker band at the crown's foot,
  // the dark of the hollow inside
  const base = new THREE.Color(color);
  const bandHi = Math.min(0.055, 0.02 + height * 0.3);
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const ang = Math.atan2(z, x);
    const r = Math.hypot(x, z);
    const c = base.clone();
    const facet = 0.82 + 0.3 * (0.5 + 0.5 * Math.sin(ang * 5.3 + y * 46)) * (0.6 + 0.4 * Math.sin(ang * 2.1 - 3.0));
    c.multiplyScalar(facet);
    const warm = Math.sin(ang * 3.0 + 1.6);
    c.r *= 1 + 0.06 * warm;
    c.b *= 1 - 0.06 * warm;
    if (r < crown * 1.1 && y > 0.016 && y < bandHi) c.multiplyScalar(0.66);
    if (r < crown * 0.96 && y > 0.002 && y <= cav + 1e-4) c.multiplyScalar(0.45);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * A hat on the man's own skull: its band at the forehead above the brow (so the brim stands clear of
 * the brow and the skull fills the crown), tipped with the head, oval to the head's length, sized to
 * the painted brim and crown.
 */
function hatOn(
  P: Paint,
  name: string,
  parent: THREE.Object3D,
  h: HeadSpec,
  o: { brim: number; crown: number; height: number; style: 'felt' | 'bowler'; color: string; curl: number; owner: number; outline: UV[]; band?: number; back?: number; side?: number; tip?: number; yaw?: number; roll?: number; seat?: HatSeat },
  placed: THREE.Object3D | null = null,
): THREE.Mesh {
  const band = (placed?.userData.portrait as { hatBand?: HatBand } | undefined)?.hatBand;
  if (placed && band && o.seat) return seatedHat(P, name, parent, h, o, placed, band, o.seat);
  const F = headFrame(h);
  const g = hatGeometry(o.brim, o.crown, o.height, o.style, o.curl, o.color);
  // oval: longer front to back than across, as a head is
  g.scale(0.93, 1, 1.08);
  const up = V(0, 1, 0).lerp(F.u, o.tip ?? 0.85).normalize();
  const fwd = F.f.clone().addScaledVector(up, -F.f.dot(up)).normalize();
  if (o.yaw) fwd.applyAxisAngle(up, o.yaw);
  // worn a little crooked, as Cézanne set each one
  if (o.roll) up.applyAxisAngle(fwd, o.roll);
  const side = new THREE.Vector3().crossVectors(up, fwd).normalize();
  const fw = new THREE.Vector3().crossVectors(side, up).normalize();
  const m = new THREE.Matrix4().makeBasis(side, up, fw);
  g.applyMatrix4(m);
  const c = F.at(o.side ?? 0, o.band ?? 0.058, o.back ?? -0.012);
  g.translate(c.x, c.y, c.z);
  P.claim(o.owner, o.outline, -h.center.z - 0.2);
  // only the felt turned well toward the painter carries his paint; nearer his silhouette it is the felt's own
  const mat = P.object(o.color, 0.72, o.owner, { fig: true, stroke: 70, face: [0.45, 0.8] });
  mat.roughness = 1.0;
  const mesh = P.mesh(name, g, mat, parent);
  // where the band sits and which way is up: lets a landmark tell the brim from the crown
  mesh.userData.hatFrame = { center: c.toArray(), up: up.toArray(), crown: o.crown * 1.08, brim: o.brim };
  return mesh;
}

type HatBand = { up: number; halfWidth: number; front: number; back: number };
/**
 * How a hat is seated on the portrait's own band (fitted offline to the painted hat outline with no
 * skull above the band left outside the felt): the band frame tipped about the head's ear-to-ear axis
 * (tilt), rolled about its nose axis, turned about its crown (yaw); the band centre moved along the
 * hat's side / up / forward (metres); the crown's inside `clear` metres off the band's own oval; the
 * brim `brimK` crown radii; the crown `H` metres tall.
 */
type HatSeat = { tilt: number; roll: number; yaw: number; dS: number; dU: number; dF: number; clear: number; brimK: number; H: number };

/**
 * A hat physically seated on the exported head: the crown's inner oval is the head's own band
 * (userData.portrait.hatBand: its half width across and its front and back at the forehead) plus a
 * felt's clearance, so the skull fills the crown and nothing of the scalp or hair stands through it,
 * and its band sits on the forehead and hairline rather than floating above.
 */
function seatedHat(
  P: Paint,
  name: string,
  parent: THREE.Object3D,
  h: HeadSpec,
  o: { style: 'felt' | 'bowler'; color: string; curl: number; owner: number; outline: UV[] },
  placed: THREE.Object3D,
  band: HatBand,
  s: HatSeat,
): THREE.Mesh {
  placed.updateWorldMatrix(true, false);
  const m = placed.matrixWorld;
  const S = new THREE.Vector3().setFromMatrixScale(m).x;
  const ex = new THREE.Vector3().setFromMatrixColumn(m, 0).normalize();
  const ey = new THREE.Vector3().setFromMatrixColumn(m, 1).normalize();
  const ez = new THREE.Vector3().setFromMatrixColumn(m, 2).normalize();
  const c0 = new THREE.Vector3(0, band.up, (band.front + band.back) / 2).applyMatrix4(m);
  const up = ey.clone().applyAxisAngle(ex, s.tilt);
  const fw = ez.clone().applyAxisAngle(ex, s.tilt);
  up.applyAxisAngle(fw, s.roll);
  const side = new THREE.Vector3().crossVectors(up, fw).normalize();
  if (s.yaw) {
    fw.applyAxisAngle(up, s.yaw);
    side.applyAxisAngle(up, s.yaw);
  }
  const c = c0.clone().addScaledVector(side, s.dS).addScaledVector(up, s.dU).addScaledVector(fw, s.dF);
  const R = ((band.front - band.back) / 2) * S + s.clear;
  const kx = (band.halfWidth * S + s.clear) / R;
  const g = hatGeometry(R * s.brimK, R, s.H, o.style, o.curl, o.color);
  g.scale(kx, 1, 1);
  g.applyMatrix4(new THREE.Matrix4().makeBasis(side, up, fw));
  g.translate(c.x, c.y, c.z);
  // built in the world, hung on the man
  parent.updateWorldMatrix(true, false);
  const toLocal = parent.matrixWorld.clone().invert();
  g.applyMatrix4(toLocal);
  c.applyMatrix4(toLocal);
  up.transformDirection(toLocal);
  P.claim(o.owner, o.outline, -h.center.z - 0.2);
  const mat = P.object(o.color, 0.72, o.owner, { fig: true, stroke: 70, face: [0.45, 0.8] });
  mat.roughness = 1.0;
  const mesh = P.mesh(name, g, mat, parent);
  mesh.userData.hatFrame = { center: c.toArray(), up: up.toArray(), crown: R * 1.06, brim: R * s.brimK };
  return mesh;
}

/**
 * The left player's open coat front, laid on his painted one: the narrow light shirt runs from under
 * the beard (u 0.279, v 0.45 of the canvas) down to where the near forearm crosses it (u 0.302,
 * v 0.59), between the turned lapels, a broad near one and a narrow far one, each edged with a dark
 * stitched line, as Cézanne drew them. Everything lies on the painter's rays where they meet the
 * coat's front: a plane through his chest where the painter sees it (normal toward the room and a
 * little down), hanging straight below it over the hollow of the bent body, so the opening faces
 * whoever stands before him, not only the painter, and the shirt is one surface up into the collar.
 */
function coatFront(P: Paint, fld: Field): void {
  // the painted strip's centre (u .279 .. .302), set 0.006 to the right: standing off the receding
  // coat front, the shirt's own face is seen that much to the left of its line
  const line: [number, number][] = [[0.44, 0.282], [0.45, 0.285], [0.5, 0.299], [0.55, 0.306], [0.59, 0.308]];
  const su = (v: number): number => {
    for (let i = 0; i + 1 < line.length; i++) {
      const [v0, u0] = line[i];
      const [v1, u1] = line[i + 1];
      if (v <= v1) return u0 + ((u1 - u0) * (v - v0)) / (v1 - v0);
    }
    return line[line.length - 1][1];
  };
  const n0 = V(0.76, -0.25, 0.6).normalize();
  const P1 = V(-0.4189, 1.0434, -3.3377);
  const eye = P.at(0.5, 0.5, 0);
  // the point of the coat's front plane on the painter's ray through (su(v) + du, v), lifted `off` off it
  const at = (du: number, v: number, off: number): THREE.Vector3 => {
    const d = P.at(su(v) + du, v, 1).sub(eye);
    const t = P1.clone().sub(eye).dot(n0) / d.dot(n0);
    return eye.clone().addScaledVector(d, t).addScaledVector(n0, off);
  };
  // a band of flattened ellipsoids lying in the coat's front from v0 to v1, `across` metres to the
  // near (painter's) side of the shirt's line, `off` metres out of the coat's front
  const strip = (v0: number, v1: number, across0: number, across1: number, off: number, half: number, thick: number, region: number, k: number): void => {
    const n = 5;
    const pt = (i: number): THREE.Vector3 => {
      const v = v0 + ((v1 - v0) * i) / n;
      const c = at(0, v, off);
      const along = at(0, v + 0.005, off).sub(at(0, v - 0.005, off)).normalize();
      const side = new THREE.Vector3().crossVectors(along, n0).normalize();
      return c.addScaledVector(side, across0 + ((across1 - across0) * i) / n);
    };
    for (let i = 0; i < n; i++) {
      const A = pt(i);
      const B = pt(i + 1);
      const along = B.clone().sub(A);
      const len = along.length();
      along.normalize();
      const side = new THREE.Vector3().crossVectors(along, n0).normalize();
      const out = new THREE.Vector3().crossVectors(side, along).normalize();
      fld.add(ellipsoid(A.clone().add(B).multiplyScalar(0.5), [half, len / 2 + 0.012, thick], { region, axes: [side, along, out], k }));
    }
  };
  // the coat's front, hanging from the chest over the hollow below it. The shirt and the stitched
  // edges take no projection (body() marks them blind): they are thinner than the painter's depth
  // map can register, and in his colours they read the same from his eye and from the room
  strip(0.455, 0.595, 0.005, 0.005, -0.024, 0.078, 0.028, COAT, 0.05);
  // the shirt, from inside the collar under the beard down the opening
  strip(0.458, 0.595, 0.006, 0.006, 0.0, 0.022, 0.013, SHIRT, 0.012);
  // the turned lapels lying over the shirt's edges, each a hand wide
  strip(0.445, 0.595, 0.06, 0.05, 0.005, 0.028, 0.014, LAPEL, 0.012);
  strip(0.455, 0.595, -0.05, -0.042, 0.004, 0.03, 0.013, LAPEL, 0.012);
  // dark stitched edges along each lapel's borders, sunk in the cloth so only the line shows
  for (const [a0, a1, off] of [[0.034, 0.026, 0.009], [-0.022, -0.016, 0.008], [0.088, 0.076, 0.002], [-0.08, -0.07, 0.002]] as const) {
    strip(0.45, 0.595, a0, a1, off, 0.0065, 0.009, EDGE, 0.006);
  }
}

/** mesh a body field and hand it to the painter with its cloth colours */
function body(P: Paint, name: string, parent: THREE.Object3D, fld: Field, owner: number, colors: Record<number, string>, h = BODY_H, blind?: number[]): THREE.Mesh {
  fld.add(tableCuts());
  return P.sculpt(name, fld.mesh(h), { owner, colors, blind }, parent);
}

function hands(P: Paint, name: string, parent: THREE.Object3D, hs: HandSolid[], owner: number, skin: string, painted: UV[][], depth: number): void {
  const fld = handField(...hs);
  fld.add(tableCuts());
  // the canvas is never projected onto the fingers (a few pixels' misregistration lays sleeve, glove
  // or card on them): the hand learns only its flesh colour inside its own painted outline and is
  // painted in that skin, with its own creases, knuckle shade and nails
  for (const o of painted) P.claim(owner, o, depth);
  P.sculpt(name, fld.mesh(HAND_H), { owner, colors: { [SKIN]: skin, [NAIL]: '#c99a80' }, project: false, stroke: 90, face: [0.25, 0.55] }, parent);
}

/** the head: the shared portrait where it exists, the stand-in otherwise */
function head(P: Paint, portraits: Portraits | null, name: string, parent: THREE.Object3D, h: HeadSpec, owner: number): THREE.Object3D | null {
  if (portraits) {
    try {
      const o = portraits.add(parent, { name, variant: h.variant, center: h.center.clone(), facing: h.facing.clone().setY(0).normalize(), height: h.height, bow: h.bow });
      // the handle substitutes a stand-in variant for a name it lacks: only this man's own head will do
      if (portraitVariant(o) === h.variant) {
        P.adopt(o, owner);
        return o;
      }
      o.removeFromParent();
      console.warn(`card-players: portrait pack gave '${portraitVariant(o)}' for '${h.variant}'; using the stand-in`);
    } catch (e) {
      console.warn(`card-players: portrait ${h.variant} failed, using the stand-in`, e);
    }
  }
  P.sculpt(`${name}:stand-in`, standInHead(h).mesh(0.0045), { owner, colors: { [SKIN]: h.skin, [HAIR]: h.hair }, stroke: 90, face: [0.25, 0.55] }, parent);
  return null;
}

/** the painter's claims and erasures of a man's traced forms (masks only: no relief is built from them) */
function claims(a: AtelierContext, P: Paint, owner: number, depth: number, body: UV[][], face: UV[], faceDepth: number): void {
  for (const o of body) {
    P.claim(owner, o, depth);
    a.erase(o);
  }
  P.claim(owner + FACE, face, faceDepth);
  a.erase(face);
}

/**
 * The visible hands, posed by fitting each built hand's silhouette from the painter's eye to its
 * painted outline (traces.ts) while it rests on the top (or, for the fists, is held above it) and
 * stays within the reach of its arm, its fingers closing no further than a real fist (first knuckle
 * at most 1.45 rad, see hands.ts): overlap 0.82 (left near), 0.79 / 0.79 (fists), 0.65 (right).
 * The left far hand, mostly hidden, lies relaxed rather than fitted flat and splayed; the fists'
 * thumbs wrap over the folded fingers.
 */
const HAND_POSES: Record<'leftNear' | 'leftFar' | 'centerRight' | 'centerLeft' | 'rightNear', HandPose> = {
  leftNear: { wrist: V(-0.2084, 0.7813, -3.1187), dir: V(0.9927, 0.1179, 0.0241), palm: V(0.0819, -0.5147, -0.8535), side: 'right', curl: [1.130, 1.230, 1.330, 1.430], thumb: { oppose: 0.60, curl: 0.56 }, scale: 1.06 },
  // the far hand: only a knuckle or two shows past the near arm; it lies relaxed on the top
  leftFar: { wrist: V(-0.1649, 0.7861, -3.5131), dir: V(0.7724, -0.0453, 0.6336), palm: V(-0.2166, -0.9565, 0.1956), side: 'left', curl: [0.35, 0.4, 0.45, 0.5], thumb: { oppose: 0.3, curl: 0.4 }, scale: 0.95 },
  centerRight: { wrist: V(-0.0365, 0.7819, -3.4606), dir: V(0.3002, 0.7054, 0.6421), palm: V(-0.1786, -0.6196, 0.7643), side: 'right', curl: [1.384, 1.484, 1.584, 1.684], thumb: { oppose: 0.6, curl: 0.35 }, scale: 1.02 },
  centerLeft: { wrist: V(0.1106, 0.785, -3.4957), dir: V(-0.3971, 0.6525, 0.6454), palm: V(0.1363, -0.6535, 0.7445), side: 'left', curl: [1.393, 1.493, 1.593, 1.693], thumb: { oppose: 0.6, curl: 0.35 }, scale: 1.06 },
  rightNear: { wrist: V(0.2157, 0.7732, -3.3197), dir: V(-0.6149, 0.1461, 0.7749), palm: V(-0.3928, -0.9088, -0.1404), side: 'left', curl: [1.450, 1.530, 1.609, 1.689], thumb: { oppose: 0.14, curl: 0.20 }, scale: 0.95 },
};

export function buildFigures(a: AtelierContext, P: Paint, portraits: Portraits | null): Figures {
  const up = V(0, 1, 0);

  /* ============================================================ left player: brown coat */
  const left = a.group('left-player');
  let leftHat: THREE.Mesh;
  {
    const own = OWNER.left;
    const h = HEADS.left;
    const F = headFrame(h);
    const [r, u, f] = torso(norm(0.9, 0, 0.42), 0.42);
    const ax = (lean: number) => torso(norm(0.9, 0, 0.42), lean);
    const fh = norm(0.9, 0, 0.42);
    // hips fitted to the painted back edge (x -0.85 at the seat from the painter's eye)
    const H = V(-0.72, 0.6, -3.4);
    const Wst = V(-0.72, 0.82, -3.41);
    const Ch = V(-0.62, 0.98, -3.39);
    // the neck's root under the bowed head, where the pack head's own neck ends (not back between the
    // shoulders, which left a slanting stump below the ear seen from the right aisle)
    const N = V(-0.47, 1.07, -3.385);
    const neckTop = F.at(0, -0.1, -0.036);
    const shR = V(-0.66, 1.04, -3.22);
    const shL = V(-0.49, 1.05, -3.6);
    const fld = new Field();
    // seat, hips and the coat's skirt over them
    fld.add(ellipsoid(H, [0.17, 0.11, 0.14], { region: COAT, axes: [r, up, fh], k: 0.04 }));
    fld.add(ellipsoid(Wst, [0.18, 0.16, 0.15], { region: COAT, axes: ax(0.35), k: 0.07 }));
    fld.add(ellipsoid(Ch, [0.19, 0.14, 0.14], { region: COAT, axes: ax(0.6), k: 0.07 }));
    // the rounded back of a man bent over a table: shoulder blades under the stretched coat, kept
    // below the collar so the head still rises clear of them seen from behind
    for (const s of [1, -1]) fld.add(ellipsoid(add(Ch, [fh, -0.05], [up, -0.01], [r, 0.08 * s]), [0.075, 0.095, 0.055], { region: COAT, axes: ax(0.75), k: 0.08 }));
    fld.add(cone(shR, shL, 0.07, 0.07, { region: COAT, k: 0.06 }));
    // the coat's collar turned up round the neck, highest at the back, the neck rising out of it
    fld.add(cone(add(N, [u, -0.04], [f, -0.01]), add(N, [u, 0.05], [f, -0.025]), 0.088, 0.066, { region: LINING, k: 0.03 }));
    fld.add(cone(add(N, [up, -0.06], [fh, -0.06]), N, 0.07, 0.06, { region: COAT, k: 0.04 }));
    fld.add(neck(F, add(N, [u, -0.02]), neckTop));
    coatFront(P, fld);
    // the skirt: falls from the waist over the seat and the tops of the thighs
    fld.add(cone(add(Wst, [up, -0.05]), add(H, [up, -0.16], [fh, 0.04]), 0.15, 0.13, { region: COAT, k: 0.06, disp: drape(H.x, H.z, 0.44, 0.75, 0.01, 11, 1.0) }));
    // legs: thighs forward to knees under the table's left edge, shins down, boots toward the table
    const hipN = add(H, [r, 0.09], [up, -0.03]);
    const hipF = add(H, [r, -0.09], [up, -0.03]);
    fld.add(leg(hipN, V(-0.47, 0.5, -3.29), V(-0.49, 0.1, -3.3), V(1, 0, 0.05)));
    fld.add(leg(hipF, V(-0.37, 0.5, -3.56), V(-0.4, 0.1, -3.6), V(1, 0, -0.1)));
    // the coat's front flaps lying on the thighs
    fld.add(cone(add(hipN, [up, 0.02]), V(-0.5, 0.53, -3.3), 0.1, 0.085, { region: COAT, k: 0.05 }));
    fld.add(cone(add(hipF, [up, 0.02]), V(-0.5, 0.53, -3.56), 0.1, 0.085, { region: COAT, k: 0.05 }));
    // hands first (fitted to the painted hands, see HAND_POSES); the arms end in their cuffs
    const pN = HAND_POSES.leftNear;
    const pF = HAND_POSES.leftFar;
    // near arm: shoulder down to the elbow at his side, forearm along the table to the cuff
    const wrN = add(pN.wrist, [pN.dir, -0.03]);
    const elN = V(-0.501, 0.804, -3.176);
    const dN = wrN.clone().sub(elN).normalize();
    fld.add(sleeve(shR, elN, wrN, [0.075, 0.064, 0.052], COAT, { cuff: 0.008 }));
    fld.add(shirtCuff(add(wrN, [dN, 0.012]), dN, 0.04));
    // far arm: on the table's left edge, the hand by the cards
    const elF = V(-0.42, 0.82, -3.62);
    const wrF = add(pF.wrist, [pF.dir, -0.03]);
    const dF = wrF.clone().sub(elF).normalize();
    fld.add(sleeve(shL, elF, wrF, [0.072, 0.062, 0.05], COAT, { cuff: 0.008 }));
    fld.add(shirtCuff(add(wrF, [dF, 0.012]), dF, 0.04));
    body(P, 'left-player:body', left, fld, own, { [COAT]: '#55443a', [LINING]: '#2e2622', [SHIRT]: '#c9bea2', [LAPEL]: '#6e4634', [EDGE]: '#1c1411', [TROUSERS]: '#3c2c24', [BOOT]: '#241b17', [SKIN]: h.skin, [CUFF]: '#e2ddd0' }, 0.008, [SHIRT, EDGE]);
    // hands: the near one on its edge closed over a card, the far one flat by the cards
    const hn = restOn(pN, TABLE.top);
    const hf = restOn(pF, TABLE.top);
    hands(P, 'left-player:hands', left, [hn, hf], own + HANDS, '#a9654a', [T.LEFT_HAND_NEAR, T.LEFT_HAND_FAR], 3.15);
    claims(a, P, own, 3.42, [T.LEFT_BODY, T.LEFT_ARM, T.LEFT_LEGS, T.LEFT_SHIN], T.LEFT_HEAD, 3.3);
    const placed = head(P, portraits, 'left-player:head', left, h, own + FACE);
    leftHat = hatOn(P, 'left-player:hat', left, h, { brim: 0.162, crown: 0.1013, height: 0.098, style: 'felt', color: '#6a4330', curl: 0.013, owner: own + HAT, outline: T.LEFT_HAT, band: 0.0432, back: -0.0197, side: 0.0146, tip: -0.083, yaw: -0.015, roll: 0.041,
      seat: { tilt: -0.2561, roll: 0.053, yaw: 0.6, dS: -0.0043, dU: -0.017, dF: -0.0132, clear: 0.0022, brimK: 1.7545, H: 0.0965 } }, placed);
  }

  /* ============================================================ middle player: pale jacket */
  const center = a.group('center-player');
  let centerHat: THREE.Mesh;
  {
    const own = OWNER.center;
    const h = HEADS.center;
    const F = headFrame(h);
    const fh = norm(-0.08, 0, 1);
    const [r, u, f] = torso(fh, 0.5);
    const ax = (lean: number) => torso(fh, lean);
    const H = V(0.07, 0.62, -4.1);
    const Wst = V(0.075, 0.77, -4.04);
    const Ch = V(0.085, 0.89, -3.96);
    const N = V(0.095, 0.99, -3.95);
    const neckTop = F.at(0, -0.1, -0.036);
    const shR = V(-0.13, 0.965, -3.95);
    const shL = V(0.29, 0.975, -3.94);
    const fld = new Field();
    fld.add(ellipsoid(H, [0.18, 0.11, 0.15], { region: COAT, axes: [r, up, fh], k: 0.04 }));
    fld.add(ellipsoid(Wst, [0.18, 0.15, 0.15], { region: COAT, axes: ax(0.35), k: 0.08 }));
    fld.add(ellipsoid(Ch, [0.2, 0.15, 0.135], { region: COAT, axes: ax(0.55), k: 0.08 }));
    fld.add(ellipsoid(add(Ch, [fh, -0.06], [up, 0.04]), [0.2, 0.13, 0.11], { region: COAT, axes: ax(0.8), k: 0.07 }));
    fld.add(cone(shR, shL, 0.072, 0.072, { region: COAT, k: 0.08 }));
    // the open jacket: brown waistcoat down the chest, shirt collar and a dark knot at the throat
    fld.add(ellipsoid(add(Ch, [f, 0.105], [u, 0.0]), [0.085, 0.14, 0.035], { region: VEST, axes: ax(0.5), k: 0.02 }));
    fld.add(cone(add(N, [u, -0.02], [f, 0.0]), add(N, [u, 0.03], [f, 0.01]), 0.072, 0.062, { region: SHIRT, k: 0.02 }));
    fld.add(ellipsoid(add(N, [f, 0.07], [u, -0.005]), [0.022, 0.026, 0.014], { region: LINING, axes: ax(0.3), k: 0.01 }));
    fld.add(neck(F, add(N, [u, 0.0]), neckTop));
    // lapels: the jacket's front edges turned back along the waistcoat
    for (const s of [1, -1]) fld.add(cone(add(N, [f, 0.07], [r, 0.075 * s], [u, 0.01]), add(Wst, [f, 0.14], [r, 0.08 * s], [u, -0.02]), 0.024, 0.02, { region: COAT, k: 0.02 }));
    // jacket skirt round the hips on the chair
    fld.add(cone(add(Wst, [up, -0.04]), add(H, [up, -0.11], [fh, 0.02]), 0.19, 0.205, { region: COAT, k: 0.06, disp: drape(H.x, H.z, 0.5, 0.72, 0.008, 9, 0.4) }));
    // arms: shoulders out to elbows planted on the table, forearms in to the hands with the cards
    const pR = HAND_POSES.centerRight;
    const pL = HAND_POSES.centerLeft;
    const elR = V(-0.153, 0.8, -3.721);
    const elL = V(0.23, 0.8, -3.753);
    const wrR = add(pR.wrist, [pR.dir, -0.03]);
    const wrL = add(pL.wrist, [pL.dir, -0.03]);
    for (const [sh, el, wr] of [[shR, elR, wrR], [shL, elL, wrL]] as const) {
      const d = wr.clone().sub(el).normalize();
      fld.add(sleeve(sh, el, wr, [0.078, 0.07, 0.056], COAT, { cuff: 0.01, fold: 0.011 }));
      fld.add(shirtCuff(add(wr, [d, 0.012]), d, 0.042));
    }
    // thighs forward under the table, knees spread wide, shins slanting in to boots close together:
    // the inverted V Cézanne painted between the table's legs (shins measured on the canvas, about
    // 65 px or 8 cm across at 3.55 m; knees just above the apron's lower edge)
    fld.add(leg(add(H, [r, 0.09], [up, -0.02]), V(-0.25, 0.5, -3.57), V(-0.086, 0.1, -3.52), norm(0.2, 0, 1), [0.082, 0.05, 0.04]));
    fld.add(leg(add(H, [r, -0.09], [up, -0.02]), V(0.224, 0.5, -3.57), V(0.102, 0.1, -3.52), norm(-0.15, 0, 1), [0.082, 0.05, 0.04]));
    body(P, 'center-player:body', center, fld, own, { [COAT]: '#aca690', [VEST]: '#5e4a36', [SHIRT]: '#e4e0d2', [LINING]: '#2a2422', [TROUSERS]: '#4a3a2e', [BOOT]: '#241b17', [SKIN]: h.skin, [CUFF]: '#e6e2d6' });
    // two fists closed together round a small fan of cards, backs of the hands to the painter
    const hr = restOn(pR, TABLE.top, true);
    const hl = restOn(pL, TABLE.top, true);
    hands(P, 'center-player:hands', center, [hr, hl], own + HANDS, '#b77d5a', [T.CENTER_FIST_RIGHT, T.CENTER_FIST_LEFT], 3.3);
    cardFan(P, center, hr, hl, h);
    claims(a, P, own, 3.88, [T.CENTER_BODY, T.CENTER_ARMS, T.CENTER_SHIN_R, T.CENTER_SHIN_L], T.CENTER_HEAD, 3.76);
    const placed = head(P, portraits, 'center-player:head', center, h, own + FACE);
    centerHat = hatOn(P, 'center-player:hat', center, h, { brim: 0.1493, crown: 0.115, height: 0.16, style: 'bowler', color: '#231c1c', curl: 0.016, owner: own + HAT, outline: T.CENTER_HAT, band: 0.0616, back: -0.0015, side: -0.01, tip: 0.038, yaw: -0.439, roll: -0.033,
      seat: { tilt: -0.3098, roll: -0.0021, yaw: 0.2413, dS: 0.0007, dU: -0.0083, dF: -0.018, clear: 0.0031, brimK: 1.6453, H: 0.17 } }, placed);
  }

  /* ============================================================ right player: great blue coat */
  const right = a.group('right-player');
  {
    const own = OWNER.right;
    const h = HEADS.right;
    const F = headFrame(h);
    const fh = norm(-1, 0, -0.12);
    const [r, u, f] = torso(fh, 0.4);
    const ax = (lean: number) => torso(fh, lean);
    const H = V(0.83, 0.62, -3.42);
    const Wst = V(0.78, 0.8, -3.42);
    const Ch = V(0.7, 0.94, -3.42);
    const N = V(0.64, 1.04, -3.42);
    const neckTop = F.at(0, -0.1, -0.036);
    const shL = V(0.67, 1.0, -3.21);
    const shR = V(0.62, 1.0, -3.63);
    const fld = new Field(0.08);
    fld.add(ellipsoid(Ch, [0.22, 0.18, 0.16], { region: COAT, axes: ax(0.55), k: 0.08 }));
    // the back: heavy cloth hanging from the shoulder line in long vertical folds
    fld.add(ellipsoid(add(Ch, [fh, -0.08], [up, 0.0]), [0.21, 0.17, 0.13], { region: COAT, axes: ax(0.75), k: 0.08, disp: drape(Ch.x, Ch.z, 0.7, 1.12, 0.012, 9, 1.9) }));
    fld.add(cone(shL, shR, 0.085, 0.085, { region: COAT, k: 0.09 }));
    fld.add(ellipsoid(Wst, [0.2, 0.16, 0.17], { region: COAT, axes: ax(0.3), k: 0.08 }));
    // the great collar turned up dark round the neck
    fld.add(cone(add(N, [up, -0.04], [fh, -0.01]), add(N, [up, 0.045], [fh, -0.025]), 0.1, 0.082, { region: LINING, k: 0.04, disp: drape(N.x, N.z, N.y - 0.05, N.y + 0.06, 0.006, 7) }));
    fld.add(neck(F, add(N, [up, 0.0]), neckTop));
    // the coat's bell: from the shoulders out over the chair to a hem above the boots, an oval in plan
    // (long front to back), heavy cloth falling in folds that deepen toward the hem
    const bellTop = V(0.79, 0.9, -3.42);
    const bellHem = V(0.82, 0.15, -3.42);
    const folds = sumDisp(drape(0.8, -3.42, 0.12, 0.85, 0.03, 13, 0.7), drape(0.8, -3.42, 0.12, 0.6, 0.012, 23, 2.1));
    fld.add(stretch(cone(bellTop, bellHem, 0.2, 0.34, { region: COAT, k: 0.1, disp: folds }), V(0.82, 0.5, -3.42), [1.0, 1, 0.92]));
    // the lap: the coat drawn over both thighs, then falling straight from the knees to the hem
    fld.add(cone(V(0.8, 0.62, -3.42), V(0.47, 0.55, -3.42), 0.2, 0.17, { region: COAT, k: 0.08 }));
    fld.add(block(V(0.49, 0.33, -3.43), [0.1, 0.2, 0.25], 0.09, { region: COAT, k: 0.1, disp: drape(0.62, -3.43, 0.12, 0.5, 0.018, 11, 0.3) }));
    // shins and boots below the hem
    fld.add(leg(add(H, [r, -0.1], [up, -0.03]), V(0.44, 0.5, -3.28), V(0.47, 0.1, -3.27), V(-1, 0, 0.1)));
    // far shin: the dark column Cézanne shows just inside the table's front right leg
    fld.add(leg(add(H, [r, 0.1], [up, -0.03]), V(0.335, 0.5, -3.56), V(0.31, 0.1, -3.57), V(-1, 0, -0.05), [0.088, 0.055, 0.045]));
    // near arm: a voluminous sleeve down to the elbow beside the table, forearm laid on the top
    const pN = HAND_POSES.rightNear;
    const elL = V(0.4925, 0.771, -3.206);
    const wrL = add(pN.wrist, [pN.dir, -0.03]);
    const dL = wrL.clone().sub(elL).normalize();
    fld.add(sleeve(shL, elL, wrL, [0.095, 0.082, 0.064], COAT, { cuff: 0.01, fold: 0.012 }));
    // far arm: elbow by the chair, hand on the table behind the near one
    const elR = V(0.56, 0.78, -3.62);
    const wrR = V(0.34, 0.8, -3.52);
    const dR = wrR.clone().sub(elR).normalize();
    fld.add(sleeve(shR, elR, wrR, [0.09, 0.078, 0.06], COAT, { cuff: 0.01 }));
    body(P, 'right-player:body', right, fld, own, { [COAT]: '#3a4c64', [LINING]: '#1e2430', [TROUSERS]: '#2b2a30', [BOOT]: '#221b18', [SKIN]: h.skin });
    const hn = restOn(pN, TABLE.top);
    // the far hand lies under the near sleeve, unseen from the painter's place
    const hf = restOn({ wrist: add(wrR, [dR, 0.03]), dir: add(dR, [up, -0.06]), palm: norm(0, -1, -0.1), side: 'right', curl: [0.5, 0.62, 0.74, 0.86], spread: 0.1, thumb: { oppose: 0.4, curl: 0.3 }, scale: 1.0 }, TABLE.top);
    hands(P, 'right-player:hands', right, [hn, hf], own + HANDS, '#9c5a3e', [T.RIGHT_HAND], 3.2);
    claims(a, P, own, 3.42, [T.RIGHT_COAT, T.RIGHT_ARM, T.RIGHT_SHIN], T.RIGHT_HEAD, 3.32);
    const placed = head(P, portraits, 'right-player:head', right, h, own + FACE);
    hatOn(P, 'right-player:hat', right, h, { brim: 0.163, crown: 0.1096, height: 0.122, style: 'felt', color: '#1f1a1b', curl: 0.012, owner: own + HAT, outline: T.RIGHT_HAT, band: 0.0493, back: -0.031, side: 0.0091, tip: 0.305, yaw: 0.376, roll: 0.166,
      seat: { tilt: -0.068, roll: -0.0046, yaw: -0.4148, dS: -0.0048, dU: -0.0109, dF: -0.0081, clear: 0.0048, brimK: 1.9455, H: 0.12 } }, placed);
  }

  /* ============================================================ standing observer */
  const obs = a.group('observer');
  let pipe: THREE.Mesh;
  {
    const own = OWNER.observer;
    const h = HEADS.observer;
    const F = headFrame(h);
    const fh = norm(0.128, 0, 0.992);
    const [r, u] = torso(fh, 0.05);
    const ax = (lean: number) => torso(fh, lean);
    const N = V(-0.405, 1.5, -4.4);
    const neckTop = F.at(0, -0.1, -0.036);
    const shR = V(-0.59, 1.44, -4.41);
    const shL = V(-0.225, 1.44, -4.36);
    const fld = new Field();
    fld.add(ellipsoid(V(-0.41, 1.3, -4.38), [0.19, 0.17, 0.125], { region: COAT, axes: ax(0.05), k: 0.07 }));
    // the trapezius sloping from the neck into the shoulders
    for (const s of [1, -1]) fld.add(cone(add(N, [r, 0.04 * s], [up, -0.01]), add(N, [r, 0.15 * s], [up, -0.06]), 0.05, 0.06, { region: COAT, k: 0.05 }));
    fld.add(ellipsoid(V(-0.415, 1.08, -4.38), [0.185, 0.17, 0.135], { region: COAT, axes: ax(0.0), k: 0.08 }));
    fld.add(cone(shR, shL, 0.068, 0.068, { region: COAT, k: 0.08 }));
    // the smock hangs loose from the chest to a hem at mid-thigh, gathered folds
    fld.add(cone(V(-0.415, 1.05, -4.38), V(-0.42, 0.7, -4.38), 0.18, 0.215, { region: COAT, k: 0.07, disp: drape(-0.42, -4.38, 0.68, 1.0, 0.014, 12, 0.5) }));
    // red scarf knotted at the throat, its ends down the chest
    fld.add(cone(add(N, [u, -0.02]), add(N, [u, 0.04]), 0.072, 0.064, { region: SCARF, k: 0.02 }));
    fld.add(ellipsoid(add(N, [fh, 0.09], [up, -0.09], [r, 0.0]), [0.06, 0.085, 0.025], { region: SCARF, axes: ax(0.15), k: 0.025 }));
    fld.add(neck(F, add(N, [u, 0.0]), neckTop));
    // arms folded: the right forearm across over the left, its hand at the left elbow
    const elR = V(-0.635, 1.19, -4.31);
    const wrR = V(-0.34, 1.255, -4.19);
    const elL = V(-0.2, 1.18, -4.3);
    const wrL = V(-0.47, 1.205, -4.22);
    fld.add(sleeve(shR, elR, wrR, [0.07, 0.062, 0.052], COAT, { cuff: 0.008 }));
    fld.add(sleeve(shL, elL, wrL, [0.068, 0.06, 0.05], COAT, { cuff: 0.008 }));
    fld.add(leg(V(-0.505, 0.93, -4.39), V(-0.515, 0.5, -4.35), V(-0.52, 0.1, -4.39), fh, [0.092, 0.068, 0.054]));
    fld.add(leg(V(-0.325, 0.93, -4.37), V(-0.315, 0.5, -4.33), V(-0.31, 0.1, -4.37), norm(0.3, 0, 1), [0.092, 0.068, 0.054]));
    body(P, 'observer:body', obs, fld, own, { [COAT]: '#3e4658', [SCARF]: '#c0402c', [TROUSERS]: '#2c2c33', [BOOT]: '#221b18', [SKIN]: h.skin });
    const dR = wrR.clone().sub(elR).normalize();
    // the right hand's fingers wrap round the left upper arm and mostly vanish behind its sleeve
    const hr = hand({ wrist: add(wrR, [dR, 0.015]), dir: add(dR, [V(0, 0, -1), 0.95], [up, 0.12]), palm: norm(-0.55, 0.05, -0.8), side: 'right', curl: [0.95, 1.05, 1.1, 1.15], spread: 0.04, thumb: { oppose: 0.75, curl: 0.45 }, scale: 0.96 });
    const dL = wrL.clone().sub(elL).normalize();
    const hl = hand({ wrist: add(wrL, [dL, 0.02]), dir: add(dL, [V(0, 0, -1), 0.4]), palm: norm(0.2, 0, -1), side: 'left', curl: [0.9, 1.0, 1.05, 1.1], spread: 0.08, thumb: { oppose: 0.75, curl: 0.45 }, scale: 1.02 });
    hands(P, 'observer:hands', obs, [hr, hl], own + HANDS, '#a0603e', [T.OBS_HAND], 4.2);
    claims(a, P, own, 4.36, [T.OBS_BODY], T.OBS_HEAD, 4.3);
    const placed = head(P, portraits, 'observer:head', obs, h, own + FACE);
    hatOn(P, 'observer:hat', obs, h, { brim: 0.16, crown: 0.1147, height: 0.1454, style: 'felt', color: '#5a3e2c', curl: 0.013, owner: own + HAT, outline: T.OBS_HAT, band: 0.035, back: 0.0011, side: 0.0267, tip: 0.052, yaw: -0.45, roll: 0.036,
      seat: { tilt: -0.0925, roll: -0.0804, yaw: -0.5988, dS: -0.0068, dU: -0.0155, dF: -0.0034, clear: 0.002, brimK: 1.7094, H: 0.17 } }, placed);
    // Short clay pipe held in the corner of his mouth, the stem running down to his left and
    // toward the room, the bowl standing up at its end. Laid on the painted pipe: the stem leaves
    // the mouth corner (598, 141 on the crop), passes the measured stem point (626, 155) and meets
    // the bowl (640-662, 134-162); the lips close on the stem a centimetre inside the mouth.
    const corner = F.at(-0.018, -0.07, 0.072);
    const md = P.cam(corner)[2];
    const lip = P.at(598 / 1680, 141 / 1325, md);
    const bite = add(lip, [F.f, -0.012]);
    const elbow = P.at(641 / 1680, 161 / 1325, md - 0.085);
    P.claim(own + CARDS, T.OBS_PIPE, 4.0);
    const clay = P.object('#e8e1cf', 0.85, own + CARDS);
    pipe = P.chain('observer:pipe-stem', [bite, lip, elbow], [0.0052, 0.0055, 0.0062], clay, obs, 10);
    // the bowl: a short tapered cup standing up from the stem's end, the burnt dark in its mouth
    const bowlUp = V(0, 1, 0).lerp(F.u, 0.25).normalize();
    const bowlBase = add(elbow, [P.at(1, 0, 1).sub(P.at(0, 0, 1)).normalize(), 0.012]);
    const bl = new THREE.LatheGeometry(
      [new THREE.Vector2(0.001, -0.003), new THREE.Vector2(0.0085, 0.0), new THREE.Vector2(0.011, 0.012), new THREE.Vector2(0.0125, 0.03), new THREE.Vector2(0.0095, 0.031), new THREE.Vector2(0.008, 0.018), new THREE.Vector2(0.001, 0.016)],
      16,
    );
    const bp = bl.getAttribute('position') as THREE.BufferAttribute;
    const bc = new Float32Array(bp.count * 3);
    const pale = new THREE.Color('#e8e1cf');
    const ash = new THREE.Color('#2a2420');
    for (let i = 0; i < bp.count; i++) {
      // inside the rim (radius under the lip, near the top) is the dark of the burnt bowl
      const inner = Math.hypot(bp.getX(i), bp.getZ(i)) < 0.0096 && bp.getY(i) > 0.014;
      const c = inner ? ash : pale;
      bc.set([c.r, c.g, c.b], i * 3);
    }
    bl.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
    bl.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), bowlUp));
    bl.translate(bowlBase.x, bowlBase.y - 0.004, bowlBase.z);
    P.mesh('observer:pipe-bowl', bl, clay, obs);
  }

  /* ============================================================ contact shadows on the table */
  // soft pools where hands and forearms rest on the top
  {
    const sg = a.group('hand-shadows');
    const y = TABLE.top + 0.0015;
    const shade = P.object('#8a847a', 0.62, OWNER.table);
    const pool = (x: number, z: number, rx: number, rz: number) => P.ellipsoid('table:contact', [x, y, z], [rx, 0.0012, rz], shade, sg);
    pool(-0.12, -3.13, 0.065, 0.04);
    pool(-0.12, -3.48, 0.055, 0.04);
    pool(0.17, -3.24, 0.055, 0.042);
    pool(0.31, -3.5, 0.055, 0.04);
  }

  return { leftHat, centerHat, pipe, groups: [left, center, right, obs] };
}

/**
 * Five cards fanned upright between the middle player's fists: thin card stock with real
 * thickness, faces (pips, one court card) toward his eyes, plain backs to the room. Their lower
 * ends are gripped where both fists close; the fan stands up out of them to the painted top edge
 * of the cards. The backs carry the canvas inside the painted outline of the cards.
 */
function cardFan(P: Paint, parent: THREE.Object3D, hr: HandSolid, hl: HandSolid, h: HeadSpec): void {
  const owner = OWNER.center + CARDS;
  P.claim(owner, T.CENTER_CARDS, 3.3);
  // pivot: gripped between the two closed hands, at the curl of the fingers
  const pivot = hr.grip.clone().lerp(hl.grip, 0.5);
  const eye = headFrame(h).at(0, 0, 0.06);
  // Held upright in the fists, the top tipped a little away from him so the faces look up at his
  // eyes: the painter (and anyone on the near side of the table) sees the plain backs, as Cézanne
  // painted them.
  const toHim = eye.clone().sub(pivot);
  toHim.y = 0;
  toHim.normalize();
  const upAxis = new THREE.Vector3(0, 1, 0).addScaledVector(toHim, -0.3).normalize();
  const toEye = eye.clone().sub(pivot);
  toEye.addScaledVector(upAxis, -toEye.dot(upAxis)).normalize();
  const across = new THREE.Vector3().crossVectors(upAxis, toEye).normalize();
  // the painted fan rises to row 724 above the fists: its height from the canvas at the pivot's depth
  const topC = P.at(872 / 1680, 724 / 1325, P.cam(pivot)[2]);
  const H = Math.min(0.09, Math.max(0.07, (topC.y - pivot.y) / 0.86));
  const m = new THREE.Matrix4().makeBasis(across, upAxis, toEye).setPosition(pivot);
  const faces: CardFace[] = ['clubs', 'hearts', 'court', 'diamonds', 'clubs'];
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    // a card lying face up (+y) turned upright, face toward him (+z of the fan frame)
    const g = cardGeometry(faces[i], 0.056, H, 0.0008);
    g.rotateX(Math.PI / 2);
    g.rotateZ(Math.PI);
    g.translate(0, H * 0.42, 0.0011 * (i - 2));
    g.rotateZ(-(i - 2) * 0.17);
    g.applyMatrix4(m);
    parts.push(g);
  }
  const mat = P.object('#ffffff', 0.85, owner);
  mat.map = cardAtlas();
  P.mesh('center-player:card-fan', merge(parts), mat, parent);
}
