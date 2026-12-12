import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Sculpted zebu cattle and Braj villagers for the sides and the reverse, in the
 * folio's own colours: cream and fawn cattle with humps, dewlaps and lyre horns;
 * villagers in saffron, white, madder and indigo, turbans and veils, seated in
 * huddles under the rock as in the two side studies.
 */

type V3 = [number, number, number];

/** local frame: x forward (head), y up, z left; placed at (x, ground, z) with heading `yaw` (radians, 0 = facing +X) */
class Frame {
  readonly g: THREE.Group;
  constructor(
    readonly a: AtelierContext,
    name: string,
    x: number,
    z: number,
    yaw: number,
    readonly s = 1,
    parent?: THREE.Object3D,
  ) {
    this.g = new THREE.Group();
    this.g.name = name;
    this.g.position.set(x, a.ground(x, z), z);
    this.g.rotation.y = yaw;
    this.g.scale.setScalar(s);
    (parent ?? a.scene).add(this.g);
  }
  e(n: string, c: V3, r: V3, color: string, rot?: V3): THREE.Mesh {
    const m = this.a.ellipsoid(n, c, r, color, this.g);
    if (rot) m.rotation.set(...rot);
    return m;
  }
  l(n: string, p: V3, q: V3, r0: number, r1: number, color: string): THREE.Mesh {
    return this.a.limb(n, p, q, r0, r1, color, this.g);
  }
  /** a soft contact shadow on the ground under the figure (the key's shadow map stops short of the field) */
  shadow(rx: number, rz: number, cx = 0): void {
    const m = new THREE.Mesh(CONTACT, SHADOW);
    m.name = `${this.g.name}:contact`;
    m.rotation.x = -Math.PI / 2;
    m.position.set(cx, 0.025, 0);
    m.scale.set(rx, rz, 1);
    m.renderOrder = 1;
    this.g.add(m);
  }
}

const CONTACT = (() => {
  const g = new THREE.CircleGeometry(1, 28);
  const n = g.getAttribute('position').count;
  const c = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const r = Math.hypot(g.getAttribute('position').getX(i), g.getAttribute('position').getY(i));
    c[i * 4] = c[i * 4 + 1] = c[i * 4 + 2] = 0.12;
    c[i * 4 + 3] = 0.42 * (1 - r * r);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 4));
  return g;
})();
const SHADOW = new THREE.MeshBasicMaterial({
  vertexColors: true,
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
});

export interface ZebuOptions {
  at: [number, number];
  /** heading in radians: 0 faces +X, PI/2 faces -Z */
  yaw: number;
  pose: 'stand' | 'graze' | 'lie';
  coat: string;
  /** darker points: muzzle, hooves, tail switch */
  dark?: string;
  /** patches of a second colour (spotted calves) */
  patches?: string;
  scale?: number;
  /** head turned to the side (radians) when lying */
  turn?: number;
}

/** A humped zebu (or calf with scale < 1). */
export function zebu(a: AtelierContext, name: string, o: ZebuOptions, parent?: THREE.Object3D): THREE.Group {
  const f = new Frame(a, name, o.at[0], o.at[1], o.yaw, o.scale ?? 1, parent);
  f.shadow(o.pose === 'lie' ? 1.05 : 1.0, o.pose === 'lie' ? 0.62 : 0.5, o.pose === 'graze' ? 0.2 : 0);
  const coat = o.coat;
  const dark = o.dark ?? '#4a4038';
  const shade = new THREE.Color(coat).multiplyScalar(0.82).getStyle();
  const horn = '#cfc6b4';
  const lie = o.pose === 'lie';
  const by = lie ? 0.42 : 0.98; // barrel centre height
  // barrel, chest and haunch
  f.e('barrel', [0, by, 0], [0.72, 0.36, 0.3], coat);
  f.e('chest', [0.46, by + 0.02, 0], [0.34, 0.37, 0.27], coat);
  f.e('haunch', [-0.5, by + 0.05, 0], [0.32, 0.34, 0.27], coat);
  f.e('hump', [0.48, by + 0.34, 0], [0.2, 0.17, 0.14], shade);
  f.e('dewlap', [0.66, by - 0.22, 0], [0.18, 0.26, 0.07], shade);
  if (o.patches) {
    f.e('patch1', [-0.15, by + 0.12, 0.22], [0.25, 0.18, 0.1], o.patches);
    f.e('patch2', [0.3, by - 0.05, -0.23], [0.18, 0.15, 0.08], o.patches);
    f.e('patch3', [-0.45, by + 0.15, -0.2], [0.16, 0.16, 0.09], o.patches);
  }
  // neck and head
  const graze = o.pose === 'graze';
  const turn = lie ? (o.turn ?? 0.5) : 0;
  const nb: V3 = [0.72, by + 0.12, 0];
  const hp: V3 = graze ? [1.18, 0.32, 0] : lie ? [1.0, by + 0.32, Math.sin(turn) * 0.35] : [1.12, by + 0.3, 0];
  f.l('neck', nb, hp, 0.2, 0.15, coat);
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(...hp);
  head.rotation.set(0, -turn, graze ? -1.05 : -0.35);
  f.g.add(head);
  a.ellipsoid('skull', [0.08, 0, 0], [0.2, 0.12, 0.11], coat, head);
  a.ellipsoid('muzzle', [0.3, -0.02, 0], [0.1, 0.085, 0.085], dark, head);
  a.ellipsoid('ear-l', [-0.02, 0.02, 0.16], [0.11, 0.035, 0.05], shade, head).rotation.set(0.4, 0, 0);
  a.ellipsoid('ear-r', [-0.02, 0.02, -0.16], [0.11, 0.035, 0.05], shade, head).rotation.set(-0.4, 0, 0);
  for (const sz of [1, -1]) {
    const h0: V3 = [-0.04, 0.1, sz * 0.07];
    const h1: V3 = [-0.1, 0.27, sz * 0.15];
    const h2: V3 = [-0.02, 0.38, sz * 0.12];
    a.limb(`horn-${sz}`, h0, h1, 0.035, 0.022, horn, head);
    a.limb(`horn-tip-${sz}`, h1, h2, 0.022, 0.006, horn, head);
  }
  // legs
  const leg = (n: string, x: number, z: number, fore: boolean) => {
    if (lie) {
      // folded under: forearm tucked forward, hind leg along the flank
      f.e(`${n}-fold`, [x + (fore ? 0.12 : 0.05), 0.12, z * 1.05], [fore ? 0.28 : 0.34, 0.1, 0.1], shade);
      f.e(`${n}-hoof`, [x + (fore ? 0.4 : 0.38), 0.07, z * 0.9], [0.07, 0.05, 0.06], dark);
      return;
    }
    const knee: V3 = [x + (fore ? 0.02 : -0.06), 0.46, z];
    f.l(`${n}-upper`, [x, by - 0.15, z], knee, 0.09, 0.06, coat);
    f.l(`${n}-lower`, knee, [x + (fore ? 0.02 : 0.04), 0.05, z], 0.05, 0.04, coat);
    f.e(`${n}-hoof`, [x + 0.04, 0.04, z], [0.06, 0.04, 0.05], dark);
  };
  leg('fore-l', 0.48, 0.15, true);
  leg('fore-r', 0.48, -0.15, true);
  leg('hind-l', -0.52, 0.15, false);
  leg('hind-r', -0.52, -0.15, false);
  // tail
  const tailEnd: V3 = lie ? [-1.05, 0.12, 0.22] : [-0.82, 0.38, 0.03];
  f.l('tail', [-0.78, by + 0.18, 0], tailEnd, 0.035, 0.02, coat);
  f.e('switch', tailEnd, [0.05, 0.1, 0.05], dark);
  // the face as the folio draws it: a dark almond eye in a pale rim, nostrils, the mouth's line
  for (const sz of [1, -1]) {
    a.ellipsoid(`eye-rim-${sz}`, [0.13, 0.045, sz * 0.092], [0.034, 0.024, 0.02], '#eee6d6', head).rotation.set(0, 0, -0.25);
    a.ellipsoid(`eye-${sz}`, [0.142, 0.045, sz * 0.102], [0.022, 0.016, 0.014], '#1a1410', head).rotation.set(0, 0, -0.25);
    a.ellipsoid(`ear-in-${sz}`, [0.0, 0.025, sz * 0.19], [0.075, 0.02, 0.03], '#c98d78', head).rotation.set(sz * 0.4, 0, 0);
    a.ellipsoid(`nostril-${sz}`, [0.392, 0.0, sz * 0.035], [0.014, 0.02, 0.016], '#1a1410', head);
  }
  a.limb('mouth', [0.33, -0.065, 0.07], [0.33, -0.065, -0.07], 0.008, 0.008, '#2a1f18', head);
  // painted horn bands and the poll between the horns
  for (const sz of [1, -1]) a.limb(`horn-band-${sz}`, [-0.07, 0.2, sz * 0.12], [-0.085, 0.235, sz * 0.14], 0.03, 0.028, '#b0412e', head);
  // the dark line of the spine and a paler belly, so the coat is painted round the whole body
  f.l('spine', [-0.72, by + 0.33, 0], [0.32, by + 0.36, 0], 0.035, 0.05, shade);
  f.e('belly', [-0.02, by - 0.24, 0], [0.55, 0.12, 0.24], new THREE.Color(coat).lerp(new THREE.Color('#f3eee2'), 0.35).getStyle());
  if (!lie) {
    // a collar of red cord with a brass bell at the dewlap
    f.l('collar', [0.78, by + 0.33, 0.16], [0.84, by - 0.08, 0.12], 0.025, 0.025, '#a8322a');
    f.l('collar-r', [0.78, by + 0.33, -0.16], [0.84, by - 0.08, -0.12], 0.025, 0.025, '#a8322a');
    f.e('bell', [0.86, by - 0.17, 0], [0.055, 0.07, 0.055], '#c8a040');
    // knees forward, hocks back, fetlocks above the hooves
    for (const [x, z, fore] of [[0.48, 0.15, true], [0.48, -0.15, true], [-0.52, 0.15, false], [-0.52, -0.15, false]] as Array<[number, number, boolean]>) {
      f.e(`joint-${x}-${z}`, [x + (fore ? 0.02 : -0.06), 0.46, z], [0.07, 0.075, 0.065], coat);
      f.e(`fetlock-${x}-${z}`, [x + (fore ? 0.025 : 0.035), 0.13, z], [0.05, 0.05, 0.048], coat);
    }
  }
  inkOutline(f.g);
  // walking clearance
  const c = Math.cos(o.yaw);
  const s = Math.sin(o.yaw);
  const sc = o.scale ?? 1;
  for (const t of [-0.5, 0.15, 0.75]) a.block(o.at[0] + c * t * sc, o.at[1] - s * t * sc, 0.38 * sc);
  return f.g;
}

export interface PersonOptions {
  at: [number, number];
  yaw: number;
  /**
   * seated: cross-legged, the jama spread round the lap; knees: sitting with the knees
   * drawn up under the skirt (the women of the studies); kneel; stand
   */
  pose: 'seated' | 'knees' | 'kneel' | 'stand';
  robe: string;
  /** shawl (men: over one shoulder), odhni veil (women, with `veil`) */
  shawl?: string;
  veil?: boolean;
  turban?: string;
  skin?: string;
  beard?: string;
  /** hands raised in the folio's gesture of wonder */
  praying?: boolean;
  /** arms: on the knees, joined in wonder, one hand at the chin, clasping the knees, one hand raised */
  arms?: 'rest' | 'pray' | 'chin' | 'hug' | 'raise';
  /** waist sash (patka) colour */
  sash?: string;
  /** trousers / skirt under the jama */
  under?: string;
  /** bare-chested herdsman in a dhoti (robe = dhoti) */
  bare?: boolean;
  /** head turned (radians, + to the figure's left) */
  look?: number;
  staff?: boolean;
  scale?: number;
}

const HAIR = '#2a2420';
const shade = (c: string, k: number) => new THREE.Color(c).multiplyScalar(k).getStyle();

/**
 * A villager of Braj, facing +X in the local frame: a real head on a neck, shoulders and
 * shoulder blades, a back that tapers to the waist, bent arms with elbows and hands, and
 * Mughal dress — jama with patka sash and turban for the men, odhni veil over the head and
 * down the back for the women — so the figure reads from behind as well as in front.
 */
export function villager(a: AtelierContext, name: string, o: PersonOptions, parent?: THREE.Object3D): THREE.Group {
  const f = new Frame(a, name, o.at[0], o.at[1], o.yaw, o.scale ?? 1, parent);
  const pose = o.pose;
  f.shadow(pose === 'stand' ? 0.36 : 0.5, pose === 'stand' ? 0.32 : 0.44, pose === 'stand' ? 0 : 0.06);
  const skin = o.skin ?? '#9a6b4b';
  const skinD = shade(skin, 0.86);
  const robe = o.robe;
  const fold = shade(robe, 0.8);
  const under = o.under ?? (o.veil ? shade(robe, 0.9) : '#e9e2d4');
  const top = o.bare ? skin : robe;
  const arms = o.arms ?? (o.praying ? 'pray' : pose === 'knees' ? 'hug' : 'rest');
  const joint = (n: string, c: V3, r: number, color: string) => f.e(n, c, [r, r, r], color);

  /* ----- legs and the lower garment ----- */
  let hip = 0.17;
  if (pose === 'seated') {
    // cross-legged: thighs out to the knees, shins crossing in front, the jama spread over them
    for (const s of [1, -1]) {
      f.l(`thigh-${s}`, [0.0, 0.14, s * 0.1], [0.27, 0.1, s * 0.27], 0.1, 0.075, fold);
      joint(`knee-${s}`, [0.27, 0.1, s * 0.27], 0.078, fold);
      f.l(`shin-${s}`, [0.27, 0.08, s * 0.27], [0.32, 0.06, -s * 0.06], 0.065, 0.045, under);
      f.e(`foot-${s}`, [0.3, 0.05, -s * 0.1], [0.09, 0.035, 0.045], skinD);
    }
    f.e('seat', [0.02, 0.12, 0], [0.2, 0.12, 0.22], robe);
    // the jama's skirt fanned on the ground: a low rounded hem with folds
    f.e('hem', [0.08, 0.05, 0], [0.38, 0.06, 0.4], robe);
    for (let k = 0; k < 5; k++) {
      const t = -1.2 + k * 0.6;
      f.e(`fold-${k}`, [0.08 + Math.cos(t) * 0.3, 0.05, Math.sin(t) * 0.32], [0.09, 0.055, 0.06], fold).rotation.set(0, -t, 0);
    }
  } else if (pose === 'knees') {
    // knees drawn up, the skirt falling from them to the ground in a rounded tent
    for (const s of [1, -1]) {
      f.l(`thigh-${s}`, [0.0, 0.13, s * 0.1], [0.27, 0.36, s * 0.11], 0.095, 0.075, robe);
      joint(`knee-${s}`, [0.27, 0.36, s * 0.11], 0.08, robe);
      f.l(`shin-${s}`, [0.28, 0.34, s * 0.11], [0.33, 0.06, s * 0.12], 0.07, 0.055, robe);
      f.e(`foot-${s}`, [0.38, 0.035, s * 0.12], [0.08, 0.035, 0.045], skinD);
    }
    f.e('seat', [0.0, 0.12, 0], [0.2, 0.12, 0.22], robe);
    f.e('skirt-fall', [0.22, 0.17, 0], [0.17, 0.17, 0.22], fold);
    f.e('hem', [0.12, 0.04, 0], [0.34, 0.05, 0.32], fold);
  } else if (pose === 'kneel') {
    hip = 0.4;
    for (const s of [1, -1]) {
      f.l(`shin-${s}`, [-0.22, 0.06, s * 0.11], [0.16, 0.08, s * 0.12], 0.07, 0.06, fold);
      f.l(`thigh-${s}`, [0.16, 0.1, s * 0.12], [0.02, 0.42, s * 0.1], 0.09, 0.1, robe);
      joint(`knee-${s}`, [0.16, 0.09, s * 0.12], 0.075, fold);
      f.e(`foot-${s}`, [-0.28, 0.04, s * 0.11], [0.07, 0.04, 0.045], skinD);
    }
    f.e('lap', [0.04, 0.33, 0], [0.18, 0.12, 0.2], robe);
  } else {
    hip = 0.92;
    // the jama's flared skirt to mid-calf, trousers and slippers below
    const prof = [new THREE.Vector2(0.0, 0), new THREE.Vector2(0.27, 0.0), new THREE.Vector2(0.29, 0.06), new THREE.Vector2(0.24, 0.3), new THREE.Vector2(0.17, 0.6), new THREE.Vector2(0.15, 0.68), new THREE.Vector2(0.0, 0.7)];
    const skirt = new THREE.Mesh(new THREE.LatheGeometry(prof, 18), a.material(robe));
    skirt.position.set(0, 0.32, 0);
    skirt.scale.set(1, 1, 1.12);
    skirt.castShadow = skirt.receiveShadow = true;
    skirt.name = 'jama';
    f.g.add(skirt);
    for (const s of [1, -1]) {
      f.l(`leg-${s}`, [0, 0.36, s * 0.08], [0.02, 0.05, s * 0.1], 0.06, 0.045, under);
      f.e(`foot-${s}`, [0.07, 0.03, s * 0.1], [0.1, 0.035, 0.045], '#5a3a28');
    }
  }

  /* ----- torso: hips, waist, back and chest, shoulders and blades ----- */
  const lean = pose === 'stand' ? 0.02 : pose === 'knees' ? 0.07 : 0.05;
  const sw = o.veil ? 0.16 : 0.18; // half shoulder width
  f.e('pelvis', [0, hip + 0.08, 0], [0.16, 0.12, 0.19], pose === 'stand' ? robe : robe);
  f.e('waist', [lean * 0.4, hip + 0.24, 0], [0.13, 0.13, 0.155], top);
  f.e('chest', [lean + 0.015, hip + 0.42, 0], [0.12, 0.15, sw * 0.95], top);
  f.e('back', [lean - 0.045, hip + 0.42, 0], [0.1, 0.17, sw * 0.88], top);
  for (const s of [1, -1]) {
    f.e(`blade-${s}`, [lean - 0.075, hip + 0.47, s * 0.08], [0.05, 0.09, 0.07], top);
    f.e(`shoulder-${s}`, [lean - 0.01, hip + 0.55, s * sw], [0.065, 0.06, 0.07], top);
    f.l(`trapezius-${s}`, [lean - 0.02, hip + 0.6, 0], [lean - 0.01, hip + 0.555, s * sw], 0.05, 0.045, top);
  }
  if (o.bare) {
    // dhoti at the hips, a thin cord shawl across the chest
    f.e('dhoti', [0.02, hip + 0.1, 0], [0.18, 0.12, 0.21], robe);
    if (o.shawl) f.l('cord', [lean + 0.08, hip + 0.55, 0.12], [lean + 0.1, hip + 0.22, -0.12], 0.018, 0.018, o.shawl);
  } else if (!o.veil) {
    // the jama's crossed front and the patka sash knotted at the waist, its ends hanging
    f.l('jama-cross', [lean + 0.1, hip + 0.56, 0.08], [lean + 0.12, hip + 0.3, -0.08], 0.022, 0.02, fold);
    const sash = o.sash ?? '#e8dcc0';
    f.e('patka', [lean * 0.4 + 0.005, hip + 0.24, 0], [0.138, 0.04, 0.163], sash);
    f.l('patka-end', [lean * 0.4 + 0.12, hip + 0.23, -0.04], [lean * 0.4 + 0.15, hip + (pose === 'stand' ? -0.2 : 0.06), -0.05], 0.028, 0.022, sash);
    if (o.shawl) {
      // a shawl over the left shoulder, falling down the back
      f.e('shawl-shoulder', [lean - 0.02, hip + 0.53, 0.12], [0.11, 0.07, 0.11], o.shawl);
      f.l('shawl-back', [lean - 0.07, hip + 0.55, 0.1], [lean - 0.12, hip + 0.12, 0.04], 0.07, 0.09, o.shawl);
    }
  }

  /* ----- neck and head ----- */
  const ny = hip + 0.62;
  const hx = lean + 0.035;
  const hy = ny + 0.17;
  f.l('neck', [lean, ny - 0.04, 0], [lean + 0.025, ny + 0.08, 0], 0.048, 0.044, skin);
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(hx, hy, 0);
  head.rotation.set(0, o.look ?? 0, 0);
  f.g.add(head);
  const h = (n: string, c: V3, r: V3, color: string) => a.ellipsoid(n, c, r, color, head);
  h('skull', [-0.012, 0.01, 0], [0.098, 0.112, 0.088], skin);
  h('face', [0.045, -0.02, 0], [0.065, 0.09, 0.072], skin);
  h('chin', [0.06, -0.085, 0], [0.04, 0.035, 0.045], skin);
  h('nose', [0.105, -0.01, 0], [0.022, 0.03, 0.016], skinD);
  for (const s of [1, -1]) {
    h(`ear-${s}`, [-0.005, -0.005, s * 0.088], [0.018, 0.03, 0.012], skinD);
    h(`eye-${s}`, [0.098, 0.018, s * 0.033], [0.008, 0.009, 0.014], '#1e1916');
    h(`brow-${s}`, [0.1, 0.038, s * 0.034], [0.006, 0.006, 0.022], HAIR);
  }
  if (o.beard) {
    h('beard', [0.055, -0.08, 0], [0.055, 0.075, 0.072], o.beard);
    h('moustache', [0.098, -0.045, 0], [0.012, 0.01, 0.042], o.beard);
  } else if (!o.veil) {
    h('moustache', [0.1, -0.045, 0], [0.008, 0.008, 0.036], HAIR);
  }
  if (o.veil && o.shawl) {
    // the odhni: over the crown (face left open), down both shoulders and the whole back
    const v = o.shawl;
    const vd = shade(v, 0.82);
    h('hair', [-0.03, 0.0, 0], [0.095, 0.105, 0.09], HAIR);
    // one continuous drape: over the crown, in at the neck, out over the shoulders, down the
    // back with the taper of the waist, spreading over the hips onto the ground. It is open
    // at the front (face, hands and knees show), so the outline from behind is the body's.
    const yTop = hy + 0.118;
    const prof: Array<[number, number]> = [
      [0.0, yTop], [0.06, yTop - 0.012], [0.098, hy + 0.06], [0.108, hy], [0.098, hy - 0.06],
      [0.098, hip + 0.665], [0.16, hip + 0.63], [sw + 0.07, hip + 0.56], [sw + 0.065, hip + 0.47],
      [sw + 0.035, hip + 0.37], [sw + 0.02, hip + 0.27], [sw + 0.04, hip + 0.16], [sw + 0.08, hip + 0.06],
      [sw + 0.1, 0.025], [sw + 0.11, 0.0],
    ];
    const gap = 1.5; // the open front, radians
    const drape = new THREE.Mesh(
      new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 28, Math.PI / 2 + gap / 2, Math.PI * 2 - gap),
      a.material(v),
    );
    drape.material.side = THREE.DoubleSide;
    drape.position.set(lean - 0.035, 0, 0);
    drape.scale.set(0.8, 1, 1);
    drape.castShadow = drape.receiveShadow = true;
    drape.name = 'odhni';
    f.g.add(drape);
    // its hemmed border framing the face and running down the front edges
    for (const s of [1, -1]) {
      const edge = Math.PI / 2 + (s * gap) / 2;
      const at = (r: number, y: number): V3 => [lean - 0.035 + Math.sin(edge) * r * 0.8, y, Math.cos(edge) * r];
      f.l(`odhni-border-${s}`, at(0.1, hy + 0.06), at(0.11, hy - 0.05), 0.012, 0.012, vd);
      f.l(`odhni-front-${s}`, at(0.1, hip + 0.66), at(sw + 0.02, hip + 0.3), 0.014, 0.016, vd);
    }
    // a few long folds down the back
    for (const k of [-1, 0, 1]) f.l(`odhni-fold-${k}`, [lean - 0.035 - (sw - 0.01) * 0.8, hip + 0.5, k * 0.08], [lean - 0.035 - (sw + 0.07) * 0.8, hip + 0.08, k * 0.12], 0.014, 0.02, vd);
  } else if (o.turban) {
    // Mughal turban: a wound band, a fuller crown tilted back, and the folded end at the front
    const t = o.turban;
    const td = shade(t, 0.86);
    h('turban-band', [-0.005, 0.07, 0], [0.112, 0.055, 0.103], td);
    h('turban-crown', [-0.025, 0.11, 0], [0.118, 0.07, 0.106], t).rotation.set(0, 0, 0.22);
    h('turban-wrap', [0.01, 0.085, 0], [0.11, 0.035, 0.104], t).rotation.set(0.25, 0, -0.1);
    h('turban-knot', [0.07, 0.135, 0.01], [0.035, 0.03, 0.035], td);
  } else {
    h('hair', [-0.02, 0.04, 0], [0.1, 0.085, 0.094], HAIR);
    h('topknot', [-0.06, 0.1, 0], [0.04, 0.035, 0.04], HAIR);
  }

  /* ----- arms: upper arm from the shoulder, an elbow, the forearm and hand ----- */
  const sleeve = o.bare ? skin : o.veil ? robe : robe;
  for (const s of [1, -1]) {
    const sh: V3 = [lean - 0.01, hip + 0.54, s * (sw + 0.015)];
    let el: V3;
    let ha: V3;
    if (arms === 'pray') {
      el = [lean + 0.07, hip + 0.3, s * 0.2];
      ha = [lean + 0.2, hip + 0.46, s * 0.025];
    } else if (arms === 'chin' && s === 1) {
      el = [lean + 0.17, hip + 0.3, s * 0.12];
      ha = [hx + 0.1, hy - 0.12, s * 0.03];
    } else if (arms === 'raise' && s === -1) {
      el = [lean + 0.08, hip + 0.72, s * 0.3];
      ha = [lean + 0.14, hip + 0.98, s * 0.26];
    } else if (arms === 'hug' || pose === 'knees') {
      // (under a veil the elbows come forward, inside its open front)
      el = o.veil ? [lean + 0.15, hip + 0.3, s * (sw - 0.03)] : [lean + 0.1, hip + 0.28, s * (sw + 0.05)];
      ha = [0.3, 0.3, s * 0.03];
    } else if (pose === 'stand') {
      el = [lean - 0.02, hip + 0.28, s * (sw + 0.04)];
      ha = [lean + 0.1, hip + 0.08, s * (sw - 0.02)];
    } else {
      // resting on the knees
      el = [lean + 0.04, hip + 0.27, s * (sw + 0.05)];
      ha = [0.25, 0.18, s * 0.24];
    }
    f.l(`arm-${s}`, sh, el, 0.052, 0.042, sleeve);
    joint(`elbow-${s}`, el, 0.043, sleeve);
    f.l(`forearm-${s}`, el, ha, 0.04, 0.03, o.bare ? skin : sleeve);
    if (!o.bare) f.e(`cuff-${s}`, [el[0] + (ha[0] - el[0]) * 0.8, el[1] + (ha[1] - el[1]) * 0.8, el[2] + (ha[2] - el[2]) * 0.8], [0.034, 0.034, 0.034], skin);
    f.e(`hand-${s}`, ha, [0.045, 0.03, 0.028], skin);
  }
  if (o.staff) f.l('staff', [0.25, 0.0, -0.3], [0.2, 1.95, -0.28], 0.022, 0.018, '#6a4a2e');
  inkOutline(f.g);
  a.block(o.at[0], o.at[1], 0.32 * (o.scale ?? 1));
  return f.g;
}

/**
 * The folio's dark contour round a whole figure: every part merged into one hull, pushed out
 * along its view-space normals by a fixed hair of ink and drawn back-faced, so each silhouette
 * and overlapping limb carries a thin brown-black line from any side (one draw per figure).
 */
const INK = new THREE.ShaderMaterial({
  name: 'govardhan-ink-hull',
  uniforms: { color: { value: new THREE.Color('#24170f') }, w: { value: 0.0075 } },
  side: THREE.BackSide,
  vertexShader: /* glsl */ `
    uniform float w;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vec3 n = normalize(normalMatrix * normal);
      // a constant hair near to, never thinner than about a pixel and a half far off
      float px = 1.5 * (-mv.z) * 2.0 / (projectionMatrix[1][1] * 600.0);
      mv.xyz += n * max(w, min(px, 0.03));
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    void main() {
      gl_FragColor = vec4(color, 1.0);
      #include <colorspace_fragment>
    }`,
});

const LOW_SPHERE = new THREE.SphereGeometry(1, 12, 8);

export function inkOutline(g: THREE.Group): void {
  g.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
  const parts: THREE.BufferGeometry[] = [];
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.name.endsWith(':contact') || m.material === SHADOW) return;
    // the kit's fine unit sphere gives way to a coarse one: a contour needs no more
    const src = (m.geometry as THREE.SphereGeometry).parameters?.widthSegments >= 20 ? LOW_SPHERE : m.geometry;
    if (!src.getAttribute('normal')) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', src.getAttribute('position').clone());
    geo.setAttribute('normal', src.getAttribute('normal').clone());
    if (src.index) geo.setIndex(src.index.clone());
    else geo.setIndex([...Array(src.getAttribute('position').count).keys()]);
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    parts.push(geo);
  });
  if (!parts.length) return;
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) return;
  const hull = new THREE.Mesh(merged, INK);
  hull.name = `${g.name}:ink`;
  hull.castShadow = false;
  hull.receiveShadow = false;
  g.add(hull);
}
