import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { ACROSS, ALONG, BEAM_Y, CEIL, DS, XS, g2w, levelAt, px, rand, w2g } from './calib';
import { Builder, type Painter3, vary } from './paint';
import { type Pose, pigeon } from './pigeon';

const UP = new THREE.Vector3(0, 1, 0);

/* ------------------------------------------------------------------ parts */

let cupGeo: THREE.LatheGeometry | null = null;
/** blown-glass mosque lamp, seen from below: foot, swelling body, wide flared rim */
function cup(): THREE.LatheGeometry {
  cupGeo ??= new THREE.LatheGeometry(
    [
      [0.0, 0.0], [0.035, 0.0], [0.04, 0.02], [0.03, 0.045], [0.05, 0.07], [0.085, 0.11], [0.1, 0.15], [0.098, 0.18],
      [0.11, 0.215], [0.135, 0.245], [0.128, 0.25], [0.1, 0.225], [0.085, 0.19],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    16,
  );
  return cupGeo;
}

function chain(b: Builder, p: THREE.Vector3, q: THREE.Vector3, r = 0.008, color = '#2a1d10'): void {
  const d = q.clone().sub(p);
  const len = d.length();
  if (len < 1e-3) return;
  const g = new THREE.CylinderGeometry(r, r, len, 5, 1, true);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  g.translate(p.x, p.y, p.z);
  b.add(g, new THREE.Color(color));
  g.dispose();
}

/* ------------------------------------------------------------------ chandeliers and lamps */

/** where each glass of the great chandelier hangs in the painting (u, v of the cup's middle) */
const CUPS: Array<[number, number, number]> = [
  // u, v, depth offset (m) around the chandelier's plane
  [0.535, 0.15, -0.25], [0.65, 0.155, 0.1], [0.455, 0.185, 0.25], [0.6, 0.15, -0.35], [0.47, 0.22, 0.05],
  [0.515, 0.22, 0.3], [0.585, 0.22, 0.25], [0.63, 0.214, 0.0], [0.675, 0.205, -0.15], [0.6, 0.238, 0.45],
  [0.545, 0.262, 0.35], [0.5, 0.17, -0.45], [0.565, 0.3, 0.5],
];
/** the chandelier's plane depth (over the aisle between the first two ranks, above the man) */
export const CHANDELIER_DEPTH = 7.5;
/** painted outline of the chandelier, for erasing it from the distant paint */
export const CHANDELIER_OUT: Array<[number, number]> = [
  [0.47, 0.085], [0.5, 0.075], [0.53, 0.07], [0.56, 0.075], [0.62, 0.085], [0.66, 0.1], [0.66, 0.14], [0.7, 0.18],
  [0.7, 0.215], [0.66, 0.245], [0.62, 0.25], [0.6, 0.27], [0.585, 0.33], [0.55, 0.335], [0.535, 0.29], [0.52, 0.27],
  [0.49, 0.245], [0.45, 0.235], [0.43, 0.2], [0.44, 0.165], [0.47, 0.13], [0.46, 0.1],
];

export interface Lamps {
  chandelier: THREE.Group;
  pendant: THREE.Mesh;
  pendantPoint: THREE.Vector3;
  erase: Array<Array<[number, number]>>;
}

export function buildLamps(a: AtelierContext, pt: Painter3): Lamps {
  const g = a.group('mosque:great chandelier');
  const D = CHANDELIER_DEPTH;
  const r = rand(901);
  const glass = new Builder();
  const metal = new Builder();
  const crown = px(0.535, 0.075, D);
  const discC = px(0.556, 0.112, D);
  const discR = 0.62;
  // chains: three up to the ceiling joists, the crown, four short ones down to the disc
  for (const [dx, dz] of [[0, 0], [-0.7, 0.4], [0.8, -0.3]] as const) chain(metal, crown, new THREE.Vector3(crown.x + dx, CEIL - 0.1, crown.z + dz), 0.012);
  const crownGeo = new THREE.SphereGeometry(0.09, 10, 8);
  crownGeo.translate(crown.x, crown.y, crown.z);
  metal.add(crownGeo, new THREE.Color('#3a2a14'));
  crownGeo.dispose();
  for (let k = 0; k < 4; k++) {
    const ang = (k / 4) * Math.PI * 2 + 0.4;
    chain(metal, crown, discC.clone().add(new THREE.Vector3(Math.cos(ang) * discR * 0.95, 0, Math.sin(ang) * discR * 0.95)));
  }
  // the polycandelon: a pierced bronze disc with a rolled rim
  const ring = new THREE.TorusGeometry(discR, 0.035, 6, 40);
  ring.rotateX(Math.PI / 2);
  ring.translate(discC.x, discC.y, discC.z);
  metal.add(ring, new THREE.Color('#3b2c16'));
  ring.dispose();
  const inner = new THREE.TorusGeometry(discR * 0.55, 0.025, 6, 28);
  inner.rotateX(Math.PI / 2);
  inner.translate(discC.x, discC.y + 0.02, discC.z);
  metal.add(inner, new THREE.Color('#33250f'));
  inner.dispose();
  for (let k = 0; k < 12; k++) {
    const ang = (k / 12) * Math.PI * 2;
    const p = discC.clone().add(new THREE.Vector3(Math.cos(ang) * discR * 0.55, 0.02, Math.sin(ang) * discR * 0.55));
    const q = discC.clone().add(new THREE.Vector3(Math.cos(ang) * discR, 0, Math.sin(ang) * discR));
    chain(metal, p, q, 0.014, '#3a2a14');
  }
  const boss = new THREE.CylinderGeometry(0.12, 0.18, 0.14, 12);
  boss.translate(discC.x, discC.y - 0.04, discC.z);
  metal.add(boss, new THREE.Color('#2e2210'));
  boss.dispose();
  // the glass lamps, each on three fine chains from the disc
  // gilt lips on the glass cups, and a small bronze bead at the middle of each suspension chain
  const gilt = new Builder();
  const beadGeo = new THREE.SphereGeometry(0.009, 5, 4);
  let pendant: THREE.Vector3 | null = null;
  for (const [u, v, dd] of CUPS) {
    const c = px(u, v, D + dd);
    const top = c.clone().setY(c.y + 0.12);
    const cg = cup().clone();
    cg.translate(0, -0.13, 0);
    cg.rotateY(r() * Math.PI);
    cg.translate(c.x, c.y, c.z);
    glass.add(cg, vary('#4e4d33', r(), 0.15));
    cg.dispose();
    const lip = new THREE.TorusGeometry(0.124, 0.0065, 5, 16);
    lip.rotateX(Math.PI / 2);
    lip.translate(c.x, top.y, c.z);
    gilt.add(lip, '#b48a34');
    lip.dispose();
    for (let k = 0; k < 3; k++) {
      const ang = (k / 3) * Math.PI * 2 + r();
      const rim = top.clone().add(new THREE.Vector3(Math.cos(ang) * 0.12, 0, Math.sin(ang) * 0.12));
      const above = new THREE.Vector3(discC.x + (c.x - discC.x) * 0.85, discC.y - 0.02, discC.z + (c.z - discC.z) * 0.85);
      chain(metal, rim, above, 0.005);
      const mid = rim.clone().lerp(above, 0.5);
      const bead = beadGeo.clone().translate(mid.x, mid.y, mid.z);
      metal.add(bead, '#3a2a14');
      bead.dispose();
    }
  }
  beadGeo.dispose();
  // the low central pendant (the anchor): a tall cylindrical glass with a bronze finial
  const pc = px(0.5507, 0.1727, D);
  pendant = pc;
  const tall = new THREE.CylinderGeometry(0.075, 0.06, 0.36, 14);
  tall.translate(pc.x, pc.y, pc.z);
  glass.add(tall, new THREE.Color('#5c5a3c'));
  tall.dispose();
  const fin = new THREE.SphereGeometry(0.05, 8, 6);
  fin.translate(pc.x, pc.y - 0.22, pc.z);
  metal.add(fin, new THREE.Color('#3b2c16'));
  fin.dispose();
  chain(metal, pc.clone().setY(pc.y + 0.18), discC, 0.008);
  // the long ornament chain hanging on below the lowest glass
  const low = px(0.575, 0.33, D + 0.5);
  chain(metal, px(0.565, 0.3, D + 0.5), low, 0.01);
  pt.mesh('chandelier:bronze', metal.build(), pt.mat('#3a2a14', 'object', { vc: true, face: 0 }), g);
  const glassMesh = pt.mesh('chandelier:glass', glass.build(), pt.mat('#4e4d33', 'object', { vc: true, face: 0, rough: 0.35 }), g);
  pt.mesh('chandelier:gilt lips', gilt.build(), pt.mat('#b48a34', 'object', { vc: true, face: 0, rough: 0.3 }), g);

  // the other painted lamps: a low ring chandelier left of the aisle, a bronze bell, a dark globe
  const erase: Array<Array<[number, number]>> = [CHANDELIER_OUT];
  const others = new Builder();
  const lowD = 10.0;
  const lowC = px(0.36, 0.432, lowD);
  const lr = new THREE.TorusGeometry(0.5, 0.03, 6, 30);
  lr.rotateX(Math.PI / 2);
  lr.translate(lowC.x, lowC.y, lowC.z);
  others.add(lr, new THREE.Color('#33260f'));
  lr.dispose();
  for (let k = 0; k < 9; k++) {
    const ang = (k / 9) * Math.PI * 2;
    const p = lowC.clone().add(new THREE.Vector3(Math.cos(ang) * 0.46, -0.16, Math.sin(ang) * 0.46));
    const cg = cup().clone();
    cg.scale(0.7, 0.7, 0.7);
    cg.translate(p.x, p.y - 0.06, p.z);
    others.add(cg, vary('#4b4930', k / 9, 0.15));
    cg.dispose();
  }
  for (let k = 0; k < 3; k++) {
    const ang = (k / 3) * Math.PI * 2;
    chain(others, lowC.clone().add(new THREE.Vector3(Math.cos(ang) * 0.5, 0, Math.sin(ang) * 0.5)), new THREE.Vector3(lowC.x, lowC.y + 0.7, lowC.z));
  }
  chain(others, new THREE.Vector3(lowC.x, lowC.y + 0.7, lowC.z), new THREE.Vector3(lowC.x, CEIL - 0.1, lowC.z), 0.01);
  erase.push([[0.29, 0.415], [0.43, 0.415], [0.43, 0.445], [0.41, 0.5], [0.3, 0.5], [0.29, 0.445]]);
  // bronze bell lamp far down the aisle, hung from the tie beam
  const bell = px(0.623, 0.528, 16.4);
  const bg = new THREE.LatheGeometry(
    [[0.0, 0.0], [0.17, 0.0], [0.16, 0.05], [0.12, 0.16], [0.09, 0.27], [0.05, 0.33], [0.0, 0.34]].map(([rr, y]) => new THREE.Vector2(rr, y)),
    16,
  );
  bg.translate(bell.x, bell.y - 0.17, bell.z);
  others.add(bg, new THREE.Color('#7c6430'));
  bg.dispose();
  chain(others, bell.clone().setY(bell.y + 0.16), bell.clone().setY(BEAM_Y), 0.01);
  erase.push([[0.608, 0.505], [0.638, 0.505], [0.642, 0.55], [0.604, 0.55]]);
  // a dark globe lamp under the chandelier's line
  const globe = px(0.607, 0.458, 13.0);
  const gg = new THREE.SphereGeometry(0.13, 14, 10);
  gg.scale(1, 1.15, 1);
  gg.translate(globe.x, globe.y, globe.z);
  others.add(gg, new THREE.Color('#3a3122'));
  gg.dispose();
  chain(others, globe.clone().setY(globe.y + 0.15), globe.clone().setY(CEIL - 0.1), 0.008);
  erase.push([[0.596, 0.44], [0.618, 0.44], [0.62, 0.478], [0.594, 0.478]]);
  pt.mesh('lamps:painted', others.build(), pt.mat('#3a2a14', 'object', { vc: true, face: 0 }), g);

  // lamps hung over the bays the painter never saw (behind him and in the side aisles)
  const extra = new Builder();
  const spots: Array<[number, number]> = [];
  for (const gx of [-12.6, -6.9, -1.1, 4.6, 10.4]) for (const gd of [-5.1, 1.1]) spots.push([gx, gd]);
  for (const gd of [7.3, 13.5, 19.7, 25.9]) spots.push([-12.6, gd], [-18, gd], [10.4, gd], [15.5, gd]);
  for (const [gx, gd] of spots) {
    const [x, z] = g2w(gx, gd);
    const y = 4.0 + r() * 1.6;
    const cg = cup().clone();
    cg.scale(1.1, 1.1, 1.1);
    cg.translate(x, y - 0.14, z);
    extra.add(cg, vary('#575337', r(), 0.15));
    cg.dispose();
    const ringG = new THREE.TorusGeometry(0.15, 0.012, 5, 16);
    ringG.rotateX(Math.PI / 2);
    ringG.translate(x, y + 0.14, z);
    extra.add(ringG, new THREE.Color('#3a2a14'));
    ringG.dispose();
    chain(extra, new THREE.Vector3(x, y + 0.14, z), new THREE.Vector3(x, CEIL - 0.1, z), 0.008);
  }
  pt.mesh('lamps:hall', extra.build(), pt.mat('#575337', 'none', { vc: true, rough: 0.4 }), a.scene);

  const pendantMesh = glassMesh;
  return { chandelier: g, pendant: pendantMesh, pendantPoint: pendant, erase };
}

/* ------------------------------------------------------------------ the prayer rug and the carpets */

/** painted corners of the prayer rug: far left, near left, near right, far right */
export const RUG_UV: Array<[number, number]> = [[0.3825, 0.868], [0.322, 0.92], [0.806, 0.927], [0.74, 0.8706]];

function rugTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 288;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c99a2c';
  g.fillRect(0, 0, 512, 288);
  // yellow border with a running cartouche
  g.fillStyle = '#9a6d18';
  for (let x = 10; x < 512; x += 26) g.fillRect(x, 8, 12, 18), g.fillRect(x, 262, 12, 18);
  for (let y = 10; y < 288; y += 26) g.fillRect(8, y, 18, 12), g.fillRect(486, y, 18, 12);
  g.fillStyle = '#1f3b3a';
  g.fillRect(34, 34, 444, 220);
  g.fillStyle = '#a23a1c';
  g.fillRect(48, 48, 416, 192);
  // the niche pointing toward the qibla (left), and a lamp motif hanging in it
  g.fillStyle = '#7a2412';
  g.beginPath();
  g.moveTo(70, 144);
  g.lineTo(140, 70);
  g.lineTo(440, 70);
  g.lineTo(440, 218);
  g.lineTo(140, 218);
  g.closePath();
  g.fill();
  g.strokeStyle = '#e0b552';
  g.lineWidth = 4;
  g.stroke();
  g.fillStyle = '#e8c467';
  g.beginPath();
  g.ellipse(210, 144, 22, 14, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#2e5a57';
  for (let k = 0; k < 7; k++) g.fillRect(260 + k * 24, 100 + (k % 2) * 60, 12, 28);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function saffTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#7e2a1a';
  g.fillRect(0, 0, 256, 256);
  // one row of the saff: prayer niches side by side, pointing to the qibla (-u)
  for (let y = 0; y < 256; y += 64) {
    g.fillStyle = '#5c1d12';
    g.fillRect(0, y, 256, 6);
    g.fillStyle = '#b4782c';
    g.beginPath();
    g.moveTo(20, y + 32);
    g.lineTo(60, y + 10);
    g.lineTo(230, y + 10);
    g.lineTo(230, y + 54);
    g.lineTo(60, y + 54);
    g.closePath();
    g.fill();
    g.fillStyle = '#93301d';
    g.beginPath();
    g.moveTo(32, y + 32);
    g.lineTo(64, y + 16);
    g.lineTo(222, y + 16);
    g.lineTo(222, y + 48);
    g.lineTo(64, y + 48);
    g.closePath();
    g.fill();
    g.fillStyle = '#2c4b4f';
    for (let k = 0; k < 6; k++) g.fillRect(90 + k * 22, y + 28, 10, 8);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** the left bay's carpet: deep madder field, dark border bands and a thin gold line, along its length */
function redCarpetTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#7c2417';
  g.fillRect(0, 0, 512, 256);
  // worn pile: soft streaks along the length
  for (let k = 0; k < 900; k++) {
    const x = (Math.sin(k * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(k * 78.233) * 12345.678) % 1;
    g.fillStyle = k % 3 ? 'rgba(60,12,8,0.10)' : 'rgba(170,70,40,0.08)';
    g.fillRect(Math.abs(x) * 512, Math.abs(y) * 256, 2, 10 + (k % 7) * 3);
  }
  // borders at both long edges
  for (const x0 of [0, 512 - 34]) {
    g.fillStyle = '#4e140d';
    g.fillRect(x0, 0, 34, 256);
    g.fillStyle = '#b07a2c';
    g.fillRect(x0 === 0 ? 34 : 512 - 40, 0, 6, 256);
    g.fillStyle = '#2f4a47';
    for (let y = 8; y < 256; y += 32) g.fillRect(x0 + 10, y, 14, 14);
  }
  // a faint row of niches across, one prayer place to each repeat
  g.strokeStyle = 'rgba(40,8,4,0.35)';
  g.lineWidth = 3;
  for (let x = 70; x < 440; x += 92) {
    g.beginPath();
    g.moveTo(x, 230);
    g.lineTo(x, 70);
    g.lineTo(x + 36, 30);
    g.lineTo(x + 72, 70);
    g.lineTo(x + 72, 230);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export interface Floorings {
  rug: THREE.Mesh;
  textures: THREE.Texture[];
}

export function buildFloorings(a: AtelierContext, pt: Painter3): Floorings {
  const textures: THREE.Texture[] = [];
  const g = a.group('mosque:rugs');
  // the prayer rug: the painted quadrilateral, laid on the paving, with knotted fringes
  const corners = RUG_UV.map(([u, v]) => levelAt(u, v, 0));
  const tex = rugTexture();
  textures.push(tex);
  const geo = new THREE.BufferGeometry();
  const N = 12;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const bil = (s: number, t: number) => {
    // s across (left to right), t from far edge to near edge
    const far = corners[0].clone().lerp(corners[3], s);
    const near = corners[1].clone().lerp(corners[2], s);
    return far.lerp(near, t);
  };
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const p = bil(i / N, j / N);
      pos.push(p.x, 0.014, p.z);
      uv.push(i / N, 1 - j / N);
    }
  }
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = j * (N + 1) + i;
      idx.push(k, k + N + 1, k + 1, k + 1, k + N + 1, k + N + 2);
    }
  }
  // thickness: a skirt round the edge
  const ring = [corners[0], corners[1], corners[2], corners[3]];
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  if (geo.getAttribute('normal').getY(0) < 0) {
    for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
    geo.setIndex(idx);
    geo.computeVertexNormals();
  }
  geo.computeBoundingSphere();
  const rug = pt.mesh('prayer rug', geo, pt.mat('#ffffff', 'object', { face: 0, map: tex }), g);
  rug.castShadow = false;
  const skirt = new Builder();
  for (let k = 0; k < 4; k++) {
    const p = ring[k];
    const q = ring[(k + 1) % 4];
    skirt.color('#8a6420').quad(p.clone().setY(0), q.clone().setY(0), q.clone().setY(0.014), p.clone().setY(0.014));
  }
  // fringes on the two short (left and right) ends
  const fr = rand(31);
  for (const [p, q, out] of [
    [corners[0], corners[1], -1],
    [corners[3], corners[2], 1],
  ] as const) {
    const side = q.clone().sub(p);
    const nrm = new THREE.Vector3(-side.z, 0, side.x).normalize().multiplyScalar(out);
    for (let k = 0; k <= 24; k++) {
      const b0 = p.clone().lerp(q, k / 24).setY(0.008);
      const b1 = b0.clone().addScaledVector(nrm, 0.07 + fr() * 0.03).setY(0.004);
      chain(skirt, b0, b1, 0.006, '#d6c08a');
    }
  }
  // on the pile, just above the rug: a woven header tape where the fringe is knotted on, a row of
  // diamonds along the two long borders, and the walked near edge faded to a pale tan
  const lift = 0.0158;
  const at = (s: number, t: number) => bil(s, t).setY(lift);
  const flat = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, s: THREE.Vector3) => {
    const up = new THREE.Vector3().subVectors(q, p).cross(new THREE.Vector3().subVectors(r, p));
    if (up.y < 0) skirt.quad(p, s, r, q);
    else skirt.quad(p, q, r, s);
  };
  for (const [p, q, out] of [
    [corners[0], corners[1], -1],
    [corners[3], corners[2], 1],
  ] as const) {
    const side = q.clone().sub(p);
    const inward = new THREE.Vector3(-side.z, 0, side.x).normalize().multiplyScalar(-out * 0.024);
    for (let k = 0; k < 24; k++) {
      const a0 = p.clone().lerp(q, k / 24).setY(lift);
      const a1 = p.clone().lerp(q, (k + 1) / 24).setY(lift);
      skirt.color(k % 2 ? '#7a2418' : '#c49a46');
      flat(a0, a1, a1.clone().add(inward), a0.clone().add(inward));
    }
  }
  const Wd = corners[0].distanceTo(corners[3]);
  const Ld = corners[0].distanceTo(corners[1]);
  const da = 0.045 / Wd;
  const db = 0.04 / Ld;
  skirt.color('#e2c46e');
  for (const t of [0.075, 0.9]) {
    for (let i = 0; i < 9; i++) {
      const s = 0.1 + (i / 8) * 0.8;
      flat(at(s, t - db), at(s + da, t), at(s, t + db), at(s - da, t));
    }
  }
  skirt.color('#b59466');
  for (let k = 0; k < 12; k++) flat(at(k / 12, 0.965), at((k + 1) / 12, 0.965), at((k + 1) / 12, 1), at(k / 12, 1));
  pt.mesh('prayer rug:edge', skirt.build(), pt.mat('#8a6420', 'object', { vc: true, face: 0 }), g, false);

  // saff carpets over the prayer floor in the bays left of the aisle, where the painter does not look
  const saff = saffTexture();
  textures.push(saff);
  const carpetMat = a.material('#ffffff');
  carpetMat.map = saff;
  const strips: Array<[number, number, number, number]> = [];
  // rows of carpet run along the qibla wall; each strip one bay deep, columns stand through them
  for (let i = 0; i < 3; i++) strips.push([XS[i] + 0.7, DS[0] + 1.3, XS[i + 1] - 0.3, DS[2] + 2.1]);
  for (const [gx0, gd0, gx1, gd1] of strips) {
    const w = gx1 - gx0;
    const d = gd1 - gd0;
    const pg = new THREE.PlaneGeometry(w, d, 1, 1);
    pg.rotateX(-Math.PI / 2);
    const uvA = pg.getAttribute('uv') as THREE.BufferAttribute;
    for (let k = 0; k < uvA.count; k++) uvA.setXY(k, uvA.getX(k) * (w / 2.2), uvA.getY(k) * (d / 2.2));
    const m = new THREE.Mesh(pg, carpetMat);
    const [cx, cz] = g2w((gx0 + gx1) / 2, (gd0 + gd1) / 2);
    m.position.set(cx, 0.012, cz);
    m.rotation.y = -Math.atan2(ACROSS.z, ACROSS.x);
    m.receiveShadow = true;
    m.name = 'saff carpet';
    g.add(m);
  }
  void ALONG;

  // the long red carpet of the left bay that the near group prays on (painted from the column's
  // foot off the left edge of the canvas): a real slab with its borders, painted from his eye
  const red = redCarpetTexture();
  textures.push(red);
  const [cg0, cg1, cd0, cd1] = [-9.35, -4.7, 6.8, 34.6];
  const cw = cg1 - cg0;
  const cd = cd1 - cd0;
  const box = new THREE.BoxGeometry(cw, 0.016, cd, 1, 1, 1);
  const bp = box.getAttribute('position') as THREE.BufferAttribute;
  const buv = box.getAttribute('uv') as THREE.BufferAttribute;
  for (let k = 0; k < bp.count; k++) buv.setXY(k, bp.getX(k) / cw + 0.5, (bp.getZ(k) + cd / 2) / 1.8);
  const carpet = new THREE.Mesh(box, pt.mat('#ffffff', 'floor', { map: red, rough: 1 }));
  const [ccx, ccz] = g2w((cg0 + cg1) / 2, (cd0 + cd1) / 2);
  carpet.position.set(ccx, 0.008, ccz);
  // box x along +gx (ACROSS), box z along -gd: turn to the grid
  carpet.rotation.y = -Math.atan2(ACROSS.z, ACROSS.x);
  carpet.name = 'left bay carpet';
  carpet.receiveShadow = true;
  carpet.castShadow = false;
  g.add(carpet);
  return { rug, textures };
}

/* ------------------------------------------------------------------ pigeons */

/** the flock pecking on the paving (painted centres) */
const FLOCK: Array<[number, number]> = [
  [0.0996, 0.831], [0.129, 0.8257], [0.143, 0.8243], [0.1507, 0.827], [0.1616, 0.8137], [0.1833, 0.8296], [0.1988, 0.8243],
  [0.2097, 0.831], [0.2112, 0.819], [0.2236, 0.819], [0.2283, 0.827], [0.2422, 0.8243], [0.2546, 0.8283], [0.267, 0.8177],
  [0.2825, 0.8243], [0.2949, 0.8257],
];
/** birds in flight, traced on the painting: u, v, depth (depth from their painted size) */
const FLYERS: Array<[number, number, number]> = [
  [0.2975, 0.164, 6.9], [0.37, 0.22, 8.5], [0.415, 0.239, 8.9], [0.3925, 0.271, 7.5], [0.44, 0.3186, 8.7], [0.545, 0.348, 8.4],
  [0.665, 0.472, 9.9], [0.6925, 0.519, 9.9], [0.655, 0.575, 9.3], [0.58, 0.694, 12.2],
];
/** birds dropping onto the paving by the flock: u, v, height above the floor */
const LANDING: Array<[number, number, number]> = [[0.4325, 0.741, 0.7], [0.344, 0.768, 0.45], [0.362, 0.79, 0.18], [0.306, 0.797, 0.3]];

/** poses of the 16 painted birds (Gérôme's flock is mostly heads down, a few walking or settled) */
const FLOCK_POSE: Pose[] = ['walk', 'peck', 'peck', 'alert', 'walk', 'peck', 'crouch', 'peck', 'peck', 'crouch', 'peck', 'walk', 'peck', 'peck', 'alert', 'peck'];

export interface Birds {
  flock: THREE.Mesh;
  erase: Array<Array<[number, number]>>;
  /** ground contact shades (x, z, radius, strength) under the birds on or near the floor */
  contacts: THREE.Vector4[];
}

export function buildPigeons(a: AtelierContext, pt: Painter3): Birds {
  const g = a.group('mosque:pigeons');
  const painted = new Builder();
  const r = rand(404);
  const contacts: THREE.Vector4[] = [];
  const keep = (o: { contact: THREE.Vector4 | null }) => {
    if (o.contact) contacts.push(o.contact);
  };
  FLOCK.forEach(([u, v], i) => {
    const p = levelAt(u, v, 0);
    // most of the flock feeds turned across the aisle, a few face the painter or away
    const heading = (i % 2 ? Math.PI : 0) + (r() - 0.5) * 2.2;
    keep(pigeon(painted, p, heading, FLOCK_POSE[i], 1000 + i, 0.84));
  });
  FLYERS.forEach(([u, v, d], i) => {
    keep(pigeon(painted, px(u, v, d), 0.6 + r() * 2.2, 'fly', 2000 + i, 0.9, r()));
  });
  LANDING.forEach(([u, v, h], i) => {
    keep(pigeon(painted, levelAt(u, v, h), 0.6 + r() * 2.2, h < 0.35 ? 'takeoff' : 'fly', 2100 + i, 0.86, r()));
  });
  // Gérôme's own paint from his eye, the birds' modelled plumage within a couple of steps
  const flock = pt.mesh('pigeons:painted', painted.build(), pt.mat('#ffffff', 'paint', { vc: true, face: 0, fade: 2.0, rough: 1 }), g);
  const erase: Array<Array<[number, number]>> = [
    [[0.085, 0.81], [0.15, 0.805], [0.17, 0.806], [0.3, 0.807], [0.305, 0.84], [0.25, 0.845], [0.09, 0.845]],
  ];
  for (const [u, v] of [...FLYERS, ...LANDING]) erase.push([[u - 0.026, v - 0.022], [u + 0.026, v - 0.022], [u + 0.026, v + 0.022], [u - 0.026, v + 0.022]]);

  // pigeons the painter never saw: along the entrance benches, in the court door, by the rug
  const more = new Builder();
  const spots: Array<[number, number, number]> = [
    [-3.6, -6.4, 0], [-3.2, -6.1, 0], [-5.0, -5.8, 0], [2.4, -6.8, 0], [0.5, -9.2, 0], [-1.8, -10.6, 0],
    [-6.5, 2.0, 0], [-7.1, 2.6, 0], [4.5, -3.0, 0], [6.3, 1.5, 0], [-12.5, 6.0, 0],
    [-8.0, -7.15, 0.525], [-7.4, -7.15, 0.525], [5.8, -7.15, 0.525],
  ];
  const hallPose: Pose[] = ['peck', 'walk', 'crouch', 'alert', 'peck', 'walk'];
  spots.forEach(([gx, gd, y], i) => {
    const [x, z] = g2w(gx, gd);
    const p = a.project(new THREE.Vector3(x, y, z));
    if (p && p.u > -0.02 && p.u < 1.02 && p.v > -0.02 && p.v < 1.02) return; // never inside the painted view
    const pose = y > 0.1 ? (i % 2 ? 'crouch' : 'alert') : hallPose[i % hallPose.length];
    const o = pigeon(more, new THREE.Vector3(x, y, z), r() * Math.PI * 2, pose, 3000 + i, 0.92);
    if (y < 0.05) keep(o);
  });
  pt.mesh('pigeons:hall', more.build(), pt.mat('#ffffff', 'none', { vc: true, rough: 1 }), g);
  void w2g;
  return { flock, erase, contacts };
}
