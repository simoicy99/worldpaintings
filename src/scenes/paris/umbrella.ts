import * as THREE from 'three';
import { BAKED, PAL, TILES, ray, rgb } from './calib';
import { Geo } from './geo';
import { registered } from './figures';
import { paintMaterial } from './paint';
import type { TexName, Textures } from './assets';

/**
 * Umbrellas: a ribbed, scalloped dome with a separate underside, eight steel ribs
 * and stretchers running to a runner on the stick, a ferrule, and a crook that
 * the hand actually closes on.  Hub, lean, radius and depth of each dome are fitted
 * in tools/bake.py so the dome's outline is the painted one; the painter's cloth
 * is projected on the outside (and, for the passer-by, on the underside he showed).
 */
interface Fit {
  axis: number[];
  hub: number[];
  hand: number[];
  R: number;
  sag: number;
  phase: number;
  n: number;
  alpha: number;
  scallop: number;
}
const FITS = BAKED.umbrellas as unknown as Record<string, Fit>;
const V = (a: number[]): THREE.Vector3 => new THREE.Vector3(a[0], a[1], a[2]);

class Dome {
  readonly A: THREE.Vector3;
  readonly e1: THREE.Vector3;
  readonly e2: THREE.Vector3;
  readonly hub: THREE.Vector3;
  readonly hand: THREE.Vector3;
  readonly shaft: THREE.Vector3;
  constructor(readonly f: Fit) {
    this.A = V(f.axis).normalize();
    this.hub = V(f.hub);
    this.hand = V(f.hand);
    this.shaft = this.hub.clone().sub(this.hand).normalize();
    this.e1 = new THREE.Vector3(1, 0, 0).addScaledVector(this.A, -this.A.x).normalize();
    this.e2 = new THREE.Vector3().crossVectors(this.A, this.e1);
  }
  /** Same surface as umb_point() in tools/bake.py. */
  point(ang: number, t: number, lift = 0): THREE.Vector3 {
    const f = this.f;
    const step = (Math.PI * 2) / f.n;
    const k = Math.floor((ang - f.phase) / step);
    const u = (ang - f.phase) / step - k;
    const flat = Math.cos(Math.PI / f.n) / Math.cos((u - 0.5) * step);
    const q = (1 - t * t + t * t * flat) * (1 - f.scallop * t * t * 4 * u * (1 - u));
    const r = ((f.R * Math.sin(t * f.alpha)) / Math.sin(f.alpha)) * q;
    const h = (f.sag * (1 - Math.cos(t * f.alpha))) / (1 - Math.cos(f.alpha)) - lift;
    return this.hub
      .clone()
      .addScaledVector(this.A, -h)
      .addScaledVector(this.e1, Math.cos(ang) * r)
      .addScaledVector(this.e2, Math.sin(ang) * r);
  }
  rib(k: number): number {
    return this.f.phase + (k * Math.PI * 2) / this.f.n + 1e-5;
  }
}

function canopy(d: Dome, sub: number, rows: number, colTop: THREE.Color, colRim: THREE.Color, inner: boolean): THREE.BufferGeometry {
  const cols = d.f.n * sub;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  for (let j = 0; j <= rows; j++) {
    const t = Math.pow(j / rows, 0.85);
    for (let i = 0; i < cols; i++) {
      const p = d.point(d.f.phase + (i / cols) * Math.PI * 2 + 1e-5, t);
      pos.push(p.x, p.y, p.z);
      // cloth is a little darker along the ribs and toward the hub, as the painter modelled it
      const onRib = Math.abs(((i % sub) / sub) * 2 - 1);
      c.copy(colTop).lerp(colRim, t * t).multiplyScalar(0.93 + 0.07 * (1 - onRib * onRib * onRib));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * cols + i;
      const b = j * cols + ((i + 1) % cols);
      const e = (j + 1) * cols + ((i + 1) % cols);
      const g = (j + 1) * cols + i;
      if (inner) idx.push(a, b, e, a, e, g);
      else idx.push(a, e, b, a, g, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return registered(geo);
}

export interface UmbrellaSet {
  group: THREE.Group;
  materials: THREE.Material[];
  templates: Record<string, THREE.Object3D>;
  /** ferrule tip of the man's umbrella (anchor "umbrella") */
  tip: THREE.Vector3;
}

interface Spec {
  key: string;
  top: TexName;
  under?: TexName;
  hero: boolean;
  tip?: THREE.Vector3;
  fist?: boolean;
}

export function buildUmbrellas(tex: Textures): UmbrellaSet {
  const group = new THREE.Group();
  group.name = 'umbrellas';
  const materials: THREE.Material[] = [];
  const templates: Record<string, THREE.Object3D> = {};
  const steel = rgb([46, 48, 56]);
  const wood = rgb([126, 94, 62]);
  const woodDark = rgb([84, 60, 42]);
  const brass = rgb([150, 120, 70]);
  const hard = paintMaterial({ tex, vertexColors: true, brush: 0.1, brushScale: 6 });
  materials.push(hard);

  const manTip = ray(1127, 270, -FITS.man.hub[2]);
  const specs: Spec[] = [
    { key: 'man', top: 'umb1', hero: true, tip: manTip },
    { key: 'passerby', top: 'umb2_top', under: 'umb2_under', hero: true, fist: true },
    { key: 'walker', top: 'fig_midumb', hero: false },
    { key: 'pair', top: 'fig_midumb', hero: false },
    { key: 'cwoman', top: 'fig_midumb', hero: false },
  ];

  for (const s of specs) {
    const d = new Dome(FITS[s.key]);
    const G = new THREE.Group();
    G.name = 'umbrella:' + s.key;
    group.add(G);
    templates[s.key] = G;
    const sub = s.hero ? 8 : 4;
    const rows = s.hero ? 12 : 6;
    const top = rgb(PAL.umbTop);
    const rim = rgb(PAL.umbTop, 0.9);
    const under = rgb(PAL.umbUnder);

    const outerMat = paintMaterial({ tex, plate: tex[s.top], box: TILES[s.top].box, mode: 'through', attr: true, vertexColors: true, light: 0.5, backDim: 1, brush: 0.06, brushScale: 2.2 });
    const innerMat = s.under
      ? paintMaterial({ tex, plate: tex[s.under], box: TILES[s.under].box, mode: 'through', attr: true, vertexColors: true, light: 0.5, backDim: 0.95, brush: 0.06, brushScale: 2.2 })
      : paintMaterial({ tex, plate: tex[s.top], box: TILES[s.top].box, mode: 'through', attr: true, vertexColors: true, strength: s.hero ? 0.0 : 0.45, light: 0.6, brush: 0.1, brushScale: 2.2 });
    materials.push(outerMat, innerMat);
    const outer = new THREE.Mesh(canopy(d, sub, rows, top, rim, false), outerMat);
    outer.name = s.key + ':canopy';
    outer.castShadow = true;
    const inner = new THREE.Mesh(canopy(d, sub, rows, under.clone().multiplyScalar(0.8), under, true), innerMat);
    inner.name = s.key + ':underside';
    G.add(outer, inner);

    // frame, stick, grip
    const g = new Geo();
    const n = d.f.n;
    const runner = d.hub.clone().addScaledVector(d.shaft, -(d.f.sag * 0.9 + 0.1));
    const ribR = s.hero ? 0.0034 : 0.006;
    for (let k = 0; k < n; k++) {
      const a = d.rib(k);
      const path: THREE.Vector3[] = [];
      const steps = s.hero ? 9 : 4;
      const tuck = s.hero ? -0.006 : -0.03; // coarse far domes: keep the ribs clear of the facets
      for (let i = 0; i <= steps; i++) path.push(d.point(a, 0.03 + (0.985 * i) / steps, tuck));
      g.tube(path, ribR, steel, 4, false, true);
      g.blobby(d.point(a, 1.01, -0.003), ribR * 1.7, ribR * 1.7, ribR * 1.7, steel, 6, 4);
      g.tube([runner, d.point(a, 0.56, s.hero ? -0.008 : -0.035)], ribR * 0.85, steel, 4, false, false);
    }
    const stick = s.hero ? 0.0105 : 0.012;
    g.tube([runner.clone().addScaledVector(d.shaft, -0.022), runner.clone().addScaledVector(d.shaft, 0.022)], stick * 1.7, steel, 8);
    const tip = s.tip ?? d.hub.clone().addScaledVector(d.A, 0.08);
    g.tube([d.hub.clone().addScaledVector(d.shaft, -0.02), d.hub.clone().lerp(tip, 0.3), tip], [0.02, 0.0075, 0.0035], brass.clone().lerp(steel, 0.5), 8);
    // stick with a crook under the hand
    const side = new THREE.Vector3().crossVectors(d.shaft, new THREE.Vector3(0, 0, 1)).normalize();
    const low = d.hand.clone().addScaledVector(d.shaft, -0.1);
    const path: THREE.Vector3[] = [];
    const radii: number[] = [];
    const cr = 0.027;
    const centre = low.clone().addScaledVector(side, cr);
    for (let i = 8; i >= 0; i--) {
      const a = (i / 8) * Math.PI * 0.95;
      path.push(centre.clone().addScaledVector(side, -Math.cos(a) * cr).addScaledVector(d.shaft, -Math.sin(a) * cr));
      radii.push(i === 8 ? 0.009 : 0.0125);
    }
    path.push(d.hand.clone().addScaledVector(d.shaft, -0.03), d.hand.clone().addScaledVector(d.shaft, 0.07), d.hub.clone());
    radii.push(0.012, stick, stick);
    g.tube(path, radii, s.hero ? wood : woodDark, 8);
    if (s.fist) {
      // the passer-by's fist closes on the stick in front of his chest; a sleeve runs back to his elbow
      const skin = rgb([176, 140, 118]);
      const sleeve = rgb(PAL.passerCoat, 1.25);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.shaft);
      g.blobby(d.hand, 0.04, 0.052, 0.046, skin, 10, 6, q);
      for (let i = 0; i < 4; i++) {
        const c = d.hand.clone().addScaledVector(d.shaft, -0.033 + i * 0.022).add(new THREE.Vector3(0, 0, -0.03));
        g.blobby(c, 0.03, 0.0125, 0.022, skin.clone().multiplyScalar(0.93), 8, 4, q);
      }
      g.blobby(d.hand.clone().addScaledVector(side, 0.012).add(new THREE.Vector3(0, 0.02, 0.03)), 0.014, 0.03, 0.016, skin, 8, 4, q);
      const elbow = ray(1486, 872, 2.2);
      const wrist = d.hand.clone().add(new THREE.Vector3(0.02, -0.03, 0.02));
      g.tube([elbow, elbow.clone().lerp(wrist, 0.5), wrist], [0.062, 0.052, 0.043], sleeve, 10);
      g.tube([wrist.clone().lerp(elbow, 0.08), wrist.clone().lerp(d.hand, 0.5)], [0.045, 0.04], rgb([214, 216, 214]), 10);
    }
    const frame = new THREE.Mesh(registered(g.build()), hard);
    frame.name = s.key + ':frame';
    frame.castShadow = s.hero;
    G.add(frame);
    for (const m of [outer, inner, frame]) m.matrixAutoUpdate = false;
  }
  return { group, materials, templates, tip: manTip };
}
