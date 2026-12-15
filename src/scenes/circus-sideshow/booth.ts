import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { fold, frameMap, Paint, type Mapping, type V3 } from './paint';
import { D, OFFICE_DOOR, PARAPET, PEDESTAL, STAGE, STAIR, WING, WING_STEP } from './plan';
import { DOOR, FLAMES, flameOutline, GLOBE_R, GLOBES, PILASTERS, POSTER, RAIL_V } from './traces';
import { pigment } from './divisionism';
import { sellerMesh, type SellerAsset } from './seller';
import type { CrowdAsset } from './crowd';

/** Shared state of one build: painted meshes collect here and are made once at the end. */
export interface Studio {
  a: AtelierContext;
  /** surfaces painted from the cleaned booth paint */
  wall: Paint;
  /** objects painted from the untouched canvas (trunk, globes) */
  obj: Paint;
  /** the cleaned booth paint and the untouched canvas */
  wallTex: THREE.Texture;
  glow: THREE.MeshBasicMaterial;
  halo: THREE.SpriteMaterial;
  mat(color: string): THREE.MeshStandardMaterial;
  /** additional light sources placed by the world, as [x, y, z, intensity] */
  lights: Array<[number, number, number, number]>;
  /** the baked ticket seller, when her asset loaded */
  seller?: SellerAsset | null;
  /** the baked crowd bodies, when their asset loaded */
  crowd?: CrowdAsset | null;
}

export const IRON = '#262230';
export const BRASS = '#b99a56';
const CANVAS_DARK = '#3b2c48';
const WOOD_DARK = '#2c2438';

/** frame half-width factor: x = (2u - 1) * TH * depth (at mid rows) */
function uToX(a: AtelierContext, u: number, depth: number, v = 0.5): number {
  return a.pixel(u, v, depth).x;
}
function yAt(a: AtelierContext, v: number, depth: number): number {
  return a.pixel(0.5, v, depth).y;
}

/** facade paint: the canvas in the frame, the band side mirrored to the left, the bays to the right */
const FACADE: Mapping = frameMap([0.0, 0.34], [0.72, 1.0], [0.07, 0.94]);

/** u positions beyond the right edge whose mirrored facade paint lands on painted u `uc` */
function mirroredRight(uc: number, uMax: number): number[] {
  const out: number[] = [];
  for (let u = 1.0005; u < uMax; u += 0.0005) {
    const f = fold(u, 0.72, 1.0);
    if (Math.abs(f - uc) < 0.00026) out.push(u);
  }
  // merge neighbours
  return out.filter((u, i) => i === 0 || u - out[i - 1] > 0.002);
}

function sprite(s: Studio, parent: THREE.Object3D, p: THREE.Vector3, size: number): void {
  const sp = new THREE.Sprite(s.halo);
  sp.position.copy(p);
  sp.scale.setScalar(size);
  sp.renderOrder = 3;
  parent.add(sp);
}

/** A stylised crown of gas: three crossed extruded crowns, so it reads as a flame from any side. */
function flameGeometry(halfW: number, h: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const k = flameOutline(0).map(([du, v]) => [(du / 0.036) * halfW, (0.035 - v) * (h / 0.058)] as [number, number]);
  shape.moveTo(k[0][0], k[0][1]);
  for (const [x, y] of k.slice(1)) shape.lineTo(x, y);
  shape.closePath();
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: false });
    g.translate(0, 0, -0.01);
    g.rotateY((i * Math.PI) / 3);
    parts.push(g.index ? g.toNonIndexed() : g);
  }
  const pos: number[] = [];
  for (const g of parts) {
    pos.push(...(g.getAttribute('position').array as Float32Array));
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.computeVertexNormals();
  return out;
}

function burner(s: Studio, parent: THREE.Object3D, x: number, y: number, z: number, backZ: number): void {
  const a = s.a;
  a.limb('burner:stem', [x, y - 0.02, z], [x, y - 0.02, backZ], 0.012, 0.012, BRASS, parent);
  const cup = new THREE.Mesh(
    new THREE.LatheGeometry([new THREE.Vector2(0.0, -0.05), new THREE.Vector2(0.025, -0.045), new THREE.Vector2(0.04, -0.01), new THREE.Vector2(0.032, 0.0)], 12),
    s.mat(BRASS),
  );
  cup.position.set(x, y, z);
  cup.castShadow = true;
  parent.add(cup);
  // brass collar ring where the flame's cup meets the burner
  a.ellipsoid('burner:collar', [x, y + 0.002, z], [0.036, 0.008, 0.036], BRASS, parent);
}

export function buildBooth(s: Studio): THREE.Group {
  const a = s.a;
  const booth = a.group('booth');
  const F = D.facade;
  const top = yAt(a, 0, F); // painted wall top (frame top row on the booth front)
  const uOfX = (x: number, depth: number) => {
    const half = uToX(a, 1, depth) - uToX(a, 0.5, depth);
    return 0.5 + (x - uToX(a, 0.5, depth)) / (2 * half);
  };

  /* ----- booth front with a real recess for the green door ----- */
  const dx0 = uToX(a, DOOR.u0, F, 0.56);
  const dx1 = uToX(a, DOOR.u1, F, 0.56);
  const dy0 = yAt(a, DOOR.v1, F);
  const dy1 = yAt(a, DOOR.v0, F);
  const z = -F;
  const y0 = STAGE.top - 0.02;
  s.wall
    .quad([STAGE.x0, y0, z], [dx0 - STAGE.x0, 0, 0], [0, top - y0, 0], FACADE)
    .quad([dx1, y0, z], [STAGE.x1 - dx1, 0, 0], [0, top - y0, 0], FACADE)
    .quad([dx0, dy1, z], [dx1 - dx0, 0, 0], [0, top - dy1, 0], FACADE)
    .quad([dx0, y0, z], [dx1 - dx0, 0, 0], [0, dy0 - y0, 0], FACADE);
  const recess = 0.14;
  s.wall
    .quad([dx0, dy0, z - recess], [dx1 - dx0, 0, 0], [0, dy1 - dy0, 0], FACADE)
    .quad([dx0, dy0, z - recess], [0, 0, recess], [0, dy1 - dy0, 0], FACADE, 0.55)
    .quad([dx1, dy0, z - recess], [0, 0, recess], [0, dy1 - dy0, 0], FACADE, 0.62)
    .quad([dx0, dy1, z - recess], [dx1 - dx0, 0, 0], [0, 0, recess], FACADE, 0.45)
    .quad([dx0, dy0, z - recess], [dx1 - dx0, 0, 0], [0, 0, recess], FACADE, 0.75);
  // shallow step on the stage before the green door
  a.box('green-door:step', [(dx0 + dx1) / 2, STAGE.top + 0.06, z + 0.16], [dx1 - dx0 + 0.08, 0.12, 0.3], WOOD_DARK, booth);

  /* ----- cream poster board beside the trombonist ----- */
  s.wall.box(
    [uToX(a, POSTER.u0, F, 0.45), yAt(a, POSTER.v1, F), z],
    [uToX(a, POSTER.u1, F, 0.45), yAt(a, POSTER.v0, F), z + 0.045],
    FACADE,
    { side: 0.7 },
  );

  /* ----- cornice carrying the frieze of gas jets, and the attic board above it ----- */
  const C = D.cornice;
  const cb = yAt(a, 0.066, C);
  const ct = 4.88;
  const corniceMap = frameMap([0, 1], [0, 1], [0.004, 0.062]);
  s.wall.box([STAGE.x0, cb, -F], [STAGE.x1 + 0.1, ct, -C], corniceMap, { top: 0.4, bottom: 0.35, side: 0.55 });
  a.box('attic', [(STAGE.x0 + WING.x0) / 2, 5.62, -F + 0.05], [WING.x0 - STAGE.x0, 1.48, 0.18], CANVAS_DARK, booth);
  a.box('attic:moulding', [(STAGE.x0 + WING.x0) / 2, 6.39, -F + 0.12], [WING.x0 - STAGE.x0 + 0.1, 0.08, 0.28], '#5b3f5c', booth);
  for (let i = 0; i < 9; i++) {
    const x = STAGE.x0 + 1.2 + i * ((WING.x0 - STAGE.x0 - 2.4) / 8);
    a.ellipsoid(`attic:medallion-${i}`, [x, 5.6, -F + 0.16], [0.42, 0.42, 0.05], i % 2 ? '#7d9a5c' : '#c98a52', booth);
    a.ellipsoid(`attic:medallion-${i}:boss`, [x, 5.6, -F + 0.2], [0.18, 0.18, 0.04], '#d9b070', booth);
  }
  for (const [i, x] of [-10.5, -5.2, 0.2, 3.8].entries()) {
    a.limb(`pennant-pole-${i}`, [x, 6.4, -F + 0.05], [x, 8.1, -F + 0.05], 0.03, 0.02, IRON, booth);
    const tri = new THREE.Shape();
    tri.moveTo(0, 0);
    tri.lineTo(0.9, -0.22);
    tri.lineTo(0, -0.45);
    tri.closePath();
    const flagMat = a.material(i % 2 ? '#d9a24a' : '#c8503c');
    flagMat.side = THREE.DoubleSide;
    const flag = new THREE.Mesh(new THREE.ShapeGeometry(tri), flagMat);
    flag.position.set(x, 8.05, -F + 0.05);
    flag.rotation.y = -0.5;
    flag.castShadow = true;
    booth.add(flag);
  }

  /* ----- the nine painted flames, each its own small volume over a brass burner ----- */
  const fy = yAt(a, 0.035, D.flames);
  const flamesX: number[] = [];
  // Each is a painted tongue cut on its traced outline and carrying the original's paint unlit (gas
  // gives light, it is not lit), with a glowing crossed crown of gas behind it, kept inside the painted
  // silhouette from the eye, so from the stage or below each jet reads as a body of flame, not a disc.
  const coreGeo = flameGeometry(0.13, 0.17);
  FLAMES.forEach((uc, i) => {
    const g = new THREE.Group();
    g.name = `gas-jet-${i + 1}`;
    booth.add(g);
    const shape = new THREE.Shape(flameOutline(uc).map(([u, v]) => {
      const q = a.pixel(u, v, D.flames);
      return new THREE.Vector2(q.x, q.y);
    }));
    const tongue = new THREE.ShapeGeometry(shape, 4);
    tongue.translate(0, 0, -D.flames);
    s.obj.geometry(tongue, (uu, vv) => [uu, vv]);
    const p = a.pixel(uc, 0.05, D.flames + 0.06);
    burner(s, g, p.x, p.y, p.z, -C);
    const c = a.pixel(uc, 0.036, D.flames + 0.15);
    const core = new THREE.Mesh(coreGeo, s.glow);
    core.position.set(c.x, c.y, c.z);
    core.name = `gas-jet-${i + 1}:core`;
    g.add(core);
    flamesX.push(a.pixel(uc, 0.035, D.flames).x);
    if (i === 6) a.mark('lamp', g, a.pixel(0.71369, 0.035104, D.flames));
  });
  // the frieze continues past the frame with modelled flames at the painted spacing
  const step = (flamesX[flamesX.length - 1] - flamesX[0]) / (flamesX.length - 1);
  const flameGeo = flameGeometry(0.17, 0.19);
  const extra: number[] = [];
  for (let x = flamesX[0] - step; x > STAGE.x0 + 0.2; x -= step) extra.push(x);
  for (let x = flamesX[flamesX.length - 1] + step; x < WING.x0 - 0.1; x += step) extra.push(x);
  for (const x of extra) {
    const f = new THREE.Mesh(flameGeo, s.glow);
    f.position.set(x, fy, -D.flames);
    f.name = 'gas-jet:extra';
    booth.add(f);
    burner(s, booth, x, fy - 0.1, -D.flames - 0.06, -C);
    sprite(s, booth, new THREE.Vector3(x, fy, -D.flames + 0.05), 1.1);
  }
  s.lights.push([-8.5, 4.2, -7.4, 7], [-3.2, 4.2, -7.0, 6], [3.7, 4.2, -7.2, 6]);

  /* ----- green pilasters between the right-hand bays, and the globes on brackets ----- */
  const pilBottom = STAGE.top;
  const pilTop = cb;
  const uMax = uOfX(STAGE.x1, F);
  const pilRuns: [number, number][] = [...PILASTERS];
  for (const [u0, u1] of PILASTERS) {
    const m0 = mirroredRight(u0, uMax);
    const m1 = mirroredRight(u1, uMax);
    for (let i = 0; i < Math.min(m0.length, m1.length); i++) pilRuns.push([Math.min(m0[i], m1[i]), Math.max(m0[i], m1[i])]);
  }
  for (const [u0, u1] of pilRuns) {
    const x0 = uToX(a, u0, F);
    const x1 = uToX(a, u1, F);
    if (x1 > STAGE.x1 - 0.05) continue;
    s.wall.box([x0, pilBottom, z], [x1, pilTop, z + 0.07], FACADE, { side: 0.6, top: 0.7 });
  }
  const globeDepth = D.globes;
  const gr = GLOBE_R * (uToX(a, 1, globeDepth) - uToX(a, 0, globeDepth));
  for (const [i, [u, v]] of GLOBES.entries()) {
    const c = a.pixel(u, v, globeDepth);
    const g = new THREE.SphereGeometry(gr, 20, 14);
    g.translate(c.x, c.y, c.z);
    s.obj.geometry(g, (uu, vv) => [uu, vv]);
    // iron arm straight back from the globe to the wall, hidden behind it from the painter
    const back = a.pixel(u, v, F - 0.01);
    a.limb(`globe-${i + 1}:bracket`, [c.x, c.y, c.z - gr * 0.6], back.toArray() as V3, 0.009, 0.012, IRON, booth);
    a.ellipsoid(`globe-${i + 1}:rose`, back.toArray() as V3, [0.03, 0.03, 0.012], BRASS, booth);
    for (const um of mirroredRight(u, uMax)) {
      const m = a.pixel(um, v, globeDepth);
      if (m.x > STAGE.x1 - 0.15) continue;
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(gr, 16, 12), s.glow);
      sphere.position.copy(m);
      booth.add(sphere);
      a.limb('globe:bracket', [m.x, m.y, m.z - gr * 0.6], [m.x, m.y, -F], 0.009, 0.012, IRON, booth);
      a.limb('globe:collar', [m.x, m.y - gr * 0.95, m.z], [m.x, m.y - gr * 0.6, m.z], 0.02, 0.03, BRASS, booth);
      sprite(s, booth, m, 0.55);
    }
  }

  /* ----- the stage, its plinth, and the pedestal under the trombonist ----- */
  s.wall.box([STAGE.x0, 0, STAGE.back], [STAGE.x1, STAGE.top, STAGE.front], frameMap([0, 1], [0, 1], [0.95, 0.995]), { front: 0.78, top: 1, side: 0.6 });
  a.box('stage:plinth', [(STAGE.x0 + STAGE.x1) / 2, 0.16, STAGE.front + 0.07], [STAGE.x1 - STAGE.x0, 0.32, 0.14], WOOD_DARK, booth);
  for (let x = STAGE.x0 + 0.6; x < STAGE.x1; x += 1.9) {
    if (Math.abs(x - 0.05) < 2.4) continue; // keep the painted front clear
    a.box('stage:post', [x, 0.66, STAGE.front + 0.03], [0.1, 1.32, 0.06], '#3a2e48', booth);
    // aged ochre trim riding on the post's side, touching it along its length
    a.box('stage:post-trim', [x + 0.055, 0.66, STAGE.front + 0.03], [0.02, 1.2, 0.07], '#7d6240', booth);
  }
  s.wall.box([PEDESTAL.x0, STAGE.top - 0.02, PEDESTAL.z0], [PEDESTAL.x1, PEDESTAL.top, PEDESTAL.z1], frameMap([0, 1], [0, 1], [0.86, 0.99]), { top: 0.9, side: 0.62 });
  a.rectBlock(PEDESTAL.x0, PEDESTAL.z0, PEDESTAL.x1, PEDESTAL.z1);

  /* ----- band parapet: panelled face and the dark rail on top ----- */
  const P = D.parapet;
  const yRt = yAt(a, RAIL_V[0], D.rail);
  const yRb = yAt(a, RAIL_V[1], D.rail);
  const parMap = frameMap([0.0, 0.44], [0, 1], [0.63, 0.95]);
  s.wall.box([PARAPET.x0, STAGE.top - 0.02, -P - 0.06], [PARAPET.x1, yRb, -P], parMap, { side: 0.55, back: 0.45 });
  const railMap = frameMap([0.0, 0.44], [0, 1], [RAIL_V[0] + 0.004, RAIL_V[1] - 0.003]);
  const rail = new Paint(a)
    .box([PARAPET.x0 - 0.05, yRb, -D.rail - 0.17], [PARAPET.x1 + 0.03, yRt, -D.rail], railMap, { top: 0.9, side: 0.6 })
    .mesh('band-rail', booth, s.wallTex);
  a.mark('rail', rail, a.pixel(0.246429, 0.60486, D.rail));
  // turned posts and a foot moulding where the parapet runs on past the frame
  const frameLeft = uToX(a, 0, P, 0.8);
  for (let x = frameLeft - 0.35; x > PARAPET.x0 + 0.1; x -= 1.18) {
    a.box('parapet:post', [x, (STAGE.top + yRb) / 2, -P + 0.025], [0.09, yRb - STAGE.top, 0.05], '#2d2440', booth);
    a.ellipsoid('parapet:finial', [x, yRt + 0.05, -D.rail - 0.08], [0.06, 0.05, 0.06], '#3a2f50', booth);
  }
  a.box('parapet:foot', [(PARAPET.x0 + frameLeft) / 2, STAGE.top + 0.06, -P + 0.03], [frameLeft - PARAPET.x0, 0.12, 0.07], '#2d2440', booth);
  a.rectBlock(PARAPET.x0, -P - 0.1, PARAPET.x1, -D.rail);

  /* ----- booth body: returns, back, roof, and the circus tent rising behind it ----- */
  a.box('booth:left-return', [STAGE.x0 - 0.05, 2.45, -11.2], [0.1, 4.9, 4.6], CANVAS_DARK, booth);
  a.box('booth:back', [(STAGE.x0 + WING.x0) / 2, 2.45, -13.5], [WING.x0 - STAGE.x0, 4.9, 0.1], CANVAS_DARK, booth);
  a.box('booth:right-return', [WING.x0 + 0.05, 2.45, -11.2], [0.1, 4.9, 4.6], CANVAS_DARK, booth);
  a.box('booth:roof', [(STAGE.x0 + WING.x0) / 2, 4.92, -11.1], [WING.x0 - STAGE.x0 + 0.2, 0.1, 5.0], '#2a2034', booth);
  a.box('stage:left-end', [STAGE.x0 + 0.05, 2.9, -8.0], [0.1, 3.2, 1.8], CANVAS_DARK, booth);
  buildTent(s, booth);

  buildWing(s, booth, extra.length ? step : 0.6);
  buildStair(s, booth);
  return booth;
}

/** Striped round tent behind the booth: cylinder wall, conical roof, scalloped valance, flag. */
function buildTent(s: Studio, parent: THREE.Object3D): void {
  const a = s.a;
  const cx = -2.5;
  const cz = -20.5;
  const R = 7.4;
  const wallH = 4.6;
  const peak = 11.2;
  const seg = 32;
  const stripes = ['#c9b48a', '#a8483e'].map((c) => new THREE.Color(c));
  const mk = (geo: THREE.BufferGeometry, name: string) => {
    const g = geo.toNonIndexed();
    geo.dispose();
    const pos = g.getAttribute('position');
    const col: number[] = [];
    for (let i = 0; i < pos.count; i += 3) {
      const mx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
      const mz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      const k = Math.floor(((Math.atan2(mz, mx) + Math.PI) / (Math.PI * 2)) * 16) % 2;
      const c = stripes[k];
      for (let j = 0; j < 3; j++) col.push(c.r * 0.55, c.g * 0.5, c.b * 0.6);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = a.material('#ffffff');
    m.vertexColors = true;
    m.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(g, m);
    mesh.name = name;
    mesh.position.set(cx, 0, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
  };
  const wall = new THREE.CylinderGeometry(R, R, wallH, seg, 1, true);
  wall.translate(0, wallH / 2, 0);
  mk(wall, 'tent:wall');
  const roof = new THREE.ConeGeometry(R + 0.4, peak - wallH, seg, 1, true);
  roof.translate(0, wallH + (peak - wallH) / 2, 0);
  mk(roof, 'tent:roof');
  for (let i = 0; i < seg; i++) {
    const t = (i / seg) * Math.PI * 2;
    a.ellipsoid('tent:scallop', [cx + Math.cos(t) * (R + 0.42), wallH - 0.05, cz + Math.sin(t) * (R + 0.42)], [0.62, 0.22, 0.08], i % 2 ? '#7a3a40' : '#a58a66', parent).rotation.y = -t + Math.PI / 2;
  }
  a.limb('tent:mast', [cx, peak - 0.2, cz], [cx, peak + 1.6, cz], 0.06, 0.04, IRON, parent);
  const tri = new THREE.Shape();
  tri.moveTo(0, 0);
  tri.lineTo(1.3, -0.3);
  tri.lineTo(0, -0.6);
  tri.closePath();
  const flagMat = a.material('#c8503c');
  flagMat.side = THREE.DoubleSide;
  const flag = new THREE.Mesh(new THREE.ShapeGeometry(tri), flagMat);
  flag.position.set(cx, peak + 1.55, cz);
  parent.add(flag);
}

/** Ticket wing on the right: green door, ticket window, curtained entrance, posters in colour. */
function buildWing(s: Studio, parent: THREE.Object3D, flameStep: number): void {
  const a = s.a;
  const w = a.group('ticket-wing');
  parent.add(w);
  const { x0, x1, z0, z1, h } = WING;
  const fz = z1; // front face
  // The wing is hollow where the ticket office is: a lit room 2.7 m deep behind an open window, so the
  // seller sits in real space (her face is 0.2 m inside the opening, her hands pass out over the sill).
  const fw = -4.66; // outer face of the front wall
  const wt = 0.1; // wall thickness
  const K = { x0: 5.5, x1: 6.95, z0: -7.44, top: 2.78 }; // the room
  const O = { x0: 5.92, x1: 6.66, y0: 1.02, y1: 1.96 }; // the window opening
  const wallC = '#5a3a4c';
  a.box('wing:body-left', [(x0 + K.x0) / 2, h / 2, (z0 + fw - wt) / 2 - 0.0], [K.x0 - x0, h, fw - wt - z0], wallC, w);
  // right wall cut for the staff door: wall behind and in front of the opening, and the head over it
  const OD = OFFICE_DOOR;
  const rx = (K.x1 + x1) / 2;
  const rw = x1 - K.x1;
  a.box('wing:body-right', [rx, h / 2, (z0 + OD.z0) / 2], [rw, h, OD.z0 - z0], wallC, w);
  a.box('wing:body-right-front', [rx, h / 2, (OD.z1 + fw - wt) / 2], [rw, h, fw - wt - OD.z1], wallC, w);
  a.box('wing:body-right-head', [rx, (OD.top + h) / 2, (OD.z0 + OD.z1) / 2], [rw, h - OD.top, OD.z1 - OD.z0], wallC, w);
  // dark painted jambs at the opening's edges, a header board over the opening, and a flush threshold
  for (const jz of [OD.z0 + OD.jamb / 2, OD.z1 - OD.jamb / 2]) a.box('wing:door-jamb', [rx, OD.top / 2, jz], [rw, OD.top, OD.jamb], '#2d2238', w);
  a.box('wing:door-header', [rx + 0.02, OD.top + 0.05, (OD.z0 + OD.z1) / 2], [rw + 0.04, 0.1, OD.z1 - OD.z0], '#2d2238', w);
  a.box('wing:door-threshold', [rx, 0.01, (OD.z0 + OD.z1) / 2], [rw, 0.02, OD.z1 - OD.z0], '#1e1622', w);
  a.box('wing:body-back', [(K.x0 + K.x1) / 2, h / 2, (z0 + K.z0) / 2], [K.x1 - K.x0, h, K.z0 - z0], wallC, w);
  a.box('wing:body-over', [(K.x0 + K.x1) / 2, (K.top + h) / 2, (K.z0 + fw) / 2], [K.x1 - K.x0, h - K.top, fw - K.z0], wallC, w);
  // front wall round the opening
  const fz0 = fw - wt / 2;
  a.box('wing:front-left', [(x0 + 0.02 + O.x0) / 2, h / 2, fz0], [O.x0 - x0 - 0.02, h, wt], wallC, w);
  a.box('wing:front-right', [(O.x1 + x1) / 2, h / 2, fz0], [x1 - O.x1, h, wt], wallC, w);
  a.box('wing:front-over', [(O.x0 + O.x1) / 2, (O.y1 + h) / 2, fz0], [O.x1 - O.x0, h - O.y1, wt], wallC, w);
  a.box('wing:front-under', [(O.x0 + O.x1) / 2, O.y0 / 2, fz0], [O.x1 - O.x0, O.y0, wt], wallC, w);
  a.box('wing:cornice', [(x0 + x1) / 2, h - 0.12, fz - 0.05], [x1 - x0 + 0.24, 0.26, 0.3], '#2d2238', w);
  a.box('wing:cornice-side', [x0 - 0.06, h - 0.12, (z0 + z1) / 2], [0.3, 0.26, z1 - z0], '#2d2238', w);
  a.box('wing:roof', [(x0 + x1) / 2, h + 0.05, (z0 + z1) / 2], [x1 - x0 + 0.3, 0.1, z1 - z0 + 0.3], '#2a2034', w);
  a.box('wing:step', [(WING_STEP.x0 + WING_STEP.x1) / 2, WING_STEP.h / 2, (WING_STEP.z0 + WING_STEP.z1) / 2], [WING_STEP.x1 - WING_STEP.x0, WING_STEP.h, WING_STEP.z1 - WING_STEP.z0], '#4a3e4a', w);
  // green door with panels and a brass knob (the office's own door)
  const dx0 = 5.02;
  const dx1 = 5.74;
  const dTop = 2.4;
  a.box('wing:door-frame-l', [dx0 - 0.05, (WING_STEP.h + dTop) / 2, fz - 0.06], [0.1, dTop - WING_STEP.h, 0.12], '#3f5a32', w);
  a.box('wing:door-frame-r', [dx1 + 0.05, (WING_STEP.h + dTop) / 2, fz - 0.06], [0.1, dTop - WING_STEP.h, 0.12], '#3f5a32', w);
  a.box('wing:door-head', [(dx0 + dx1) / 2, dTop + 0.06, fz - 0.05], [dx1 - dx0 + 0.3, 0.14, 0.16], '#3f5a32', w);
  a.box('wing:door-leaf', [(dx0 + dx1) / 2, (WING_STEP.h + dTop) / 2, fz - 0.1], [dx1 - dx0, dTop - WING_STEP.h, 0.05], '#668a46', w);
  for (const [px, py, ph] of [[0.2, 0.75, 0.75], [0.52, 0.75, 0.75], [0.2, 1.72, 0.95], [0.52, 1.72, 0.95]] as const) {
    a.box('wing:door-panel', [dx0 + px, py, fz - 0.065], [0.26, ph, 0.03], '#7a9c56', w);
  }
  a.ellipsoid('wing:door-knob', [dx1 - 0.09, 1.15, fz - 0.03], [0.035, 0.035, 0.035], BRASS, w);
  buildOffice(s, w, K, O, fw, wt);
  // dim side curtain: hanging folds under a valance with tassels
  for (let i = 0; i < 9; i++) {
    const x = 6.68 + i * 0.075;
    const sway = Math.sin(i * 1.7) * 0.03;
    a.limb('wing:curtain-fold', [x + sway, WING_STEP.h + 0.02, fz - 0.06 + (i % 2) * 0.03], [x, 2.5, fz - 0.06], 0.048, 0.042, i % 2 ? '#5a2438' : '#6e3048', w);
  }
  a.box('wing:curtain-dark', [7.0, 1.35, fz - 0.16], [0.72, 2.4, 0.05], '#140d18', w);
  a.box('wing:valance', [7.0, 2.58, fz - 0.02], [0.82, 0.2, 0.08], '#7a3a50', w);
  for (let i = 0; i < 5; i++) a.ellipsoid('wing:tassel', [6.68 + i * 0.16, 2.45, fz + 0.03], [0.025, 0.05, 0.025], BRASS, w);
  // posters on the side toward the stair (colour only, framed)
  for (const [zc, y, hgt, col] of [[-8.05, 2.35, 1.2, '#d08a4a'], [-6.35, 1.65, 1.4, '#86a05c'], [-5.35, 1.65, 1.2, '#c86a60']] as const) {
    a.box('wing:poster', [x0 - 0.02, y, zc], [0.03, hgt, 0.78], col, w);
    a.box('wing:poster-frame', [x0 - 0.01, y, zc], [0.02, hgt + 0.08, 0.86], '#2d2238', w);
    a.ellipsoid('wing:poster-figure', [x0 - 0.045, y + 0.1, zc], [0.02, hgt * 0.28, 0.16], '#3a2c48', w);
  }
  // the frieze turns onto the wing front
  const flameGeo = flameGeometry(0.17, 0.19);
  for (let x = x0 + 0.35; x < x1 - 0.2; x += flameStep) {
    const f = new THREE.Mesh(flameGeo, s.glow);
    f.position.set(x, h - 0.38, fz + 0.18);
    w.add(f);
    burner(s, w, x, h - 0.48, fz + 0.12, fz);
    sprite(s, w, new THREE.Vector3(x, h - 0.38, fz + 0.24), 1.0);
  }
  s.lights.push([6.2, 2.6, fz + 1.3, 6]);
}

/** Six steps from the crowd up to the stage, with handrails. */
function buildStair(s: Studio, parent: THREE.Object3D): void {
  const a = s.a;
  const g = a.group('stage-stair');
  parent.add(g);
  const run = (STAIR.foot - STAIR.top) / STAIR.risers;
  const rise = STAGE.top / STAIR.risers;
  for (let i = 1; i <= STAIR.risers; i++) {
    const zFront = STAIR.foot - (i - 1) * run;
    const depth = zFront - STAIR.top;
    a.box(`stair:step-${i}`, [(STAIR.x0 + STAIR.x1) / 2, (i * rise) / 2, zFront - depth / 2], [STAIR.x1 - STAIR.x0, i * rise, depth], i % 2 ? '#4a3a44' : '#44364a', g);
    a.box(`stair:nosing-${i}`, [(STAIR.x0 + STAIR.x1) / 2, i * rise - 0.015, zFront - 0.02], [STAIR.x1 - STAIR.x0 + 0.04, 0.035, 0.06], '#5c4a52', g);
  }
  for (const x of [STAIR.x0 + 0.04, STAIR.x1 - 0.04]) {
    const foot: V3 = [x, 0, STAIR.foot + 0.05];
    const head: V3 = [x, STAGE.top, STAIR.top];
    a.limb('stair:newel', foot, [x, 1.0, STAIR.foot + 0.05], 0.035, 0.03, IRON, g);
    a.ellipsoid('stair:newel-cap', [x, 1.02, STAIR.foot + 0.05], [0.05, 0.04, 0.05], BRASS, g);
    a.limb('stair:post', head, [x, STAGE.top + 0.95, STAIR.top], 0.03, 0.025, IRON, g);
    a.limb('stair:handrail', [x, 0.98, STAIR.foot + 0.05], [x, STAGE.top + 0.95, STAIR.top], 0.022, 0.022, '#5a4048', g);
    for (let k = 1; k < 6; k++) {
      const t = k / 6;
      const zz = STAIR.foot + 0.05 + (STAIR.top - STAIR.foot - 0.05) * t;
      const yb = STAGE.top * t + 0.02;
      a.limb('stair:baluster', [x, yb, zz], [x, yb + 0.92, zz], 0.012, 0.012, IRON, g);
    }
  }
  // stage-edge rail from the stair head toward the boy, so the deck edge reads as an edge
  a.limb('stage:edge-rail', [4.4, STAGE.top + 0.9, -7.2], [4.85, STAGE.top + 0.9, -7.2], 0.02, 0.02, IRON, g);
  a.limb('stage:edge-post', [4.85, STAGE.top, -7.2], [4.85, STAGE.top + 0.92, -7.2], 0.025, 0.025, IRON, g);
}

/**
 * The ticket office behind the wing's window: a shallow lit room with its back shelves, a gas bracket,
 * the counter running through the opening (inner desk and outer sill), the window's joinery, a little
 * striped awning, and the seller herself, placed from her baked landmarks so her resting forearm lies
 * on the counter and her offered ticket passes out over the sill.
 */
function buildOffice(
  s: Studio,
  w: THREE.Group,
  K: { x0: number; x1: number; z0: number; top: number },
  O: { x0: number; x1: number; y0: number; y1: number },
  fw: number,
  wt: number,
): void {
  const a = s.a;
  const mats = new Map<string, THREE.MeshStandardMaterial>();
  const pg = (c: string, cell = 0.011, amt = 0.55) => {
    const k = `${c}/${cell}/${amt}`;
    let m = mats.get(k);
    if (!m) mats.set(k, (m = pigment(c, cell, amt)));
    return m;
  };
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const box = (name: string, c: V3, size: V3, color: string, cell?: number) => {
    const m = new THREE.Mesh(unit, pg(color, cell));
    m.name = name;
    m.position.set(...c);
    m.scale.set(...size);
    m.castShadow = true;
    m.receiveShadow = true;
    w.add(m);
    return m;
  };
  const cyl = (name: string, p0: V3, p1: V3, r0: number, r1: number, color: string, seg = 14) => {
    const A = new THREE.Vector3(...p0);
    const B = new THREE.Vector3(...p1);
    const d = B.clone().sub(A);
    const g = new THREE.CylinderGeometry(r1, r0, d.length(), seg);
    g.translate(0, d.length() / 2, 0);
    const m = new THREE.Mesh(g, pg(color, 0.008));
    m.name = name;
    m.position.copy(A);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    m.castShadow = true;
    m.receiveShadow = true;
    w.add(m);
    return m;
  };
  const inner = fw - wt;
  const cx = (O.x0 + O.x1) / 2;
  const ow = O.x1 - O.x0;

  /* ----- the room: back and side walls in worn distemper, floor, ceiling ----- */
  box('office:back-wall', [(K.x0 + K.x1) / 2, K.top / 2, K.z0 + 0.03], [K.x1 - K.x0, K.top, 0.06], '#6a4a5c', 0.012);
  box('office:side-left', [K.x0 + 0.03, K.top / 2, (K.z0 + inner) / 2], [0.06, K.top, inner - K.z0], '#5e4256', 0.012);
  // the right wall, open between the staff door's jambs, with the head of the opening over it
  box('office:side-right', [K.x1 - 0.03, K.top / 2, (K.z0 + OFFICE_DOOR.z0) / 2], [0.06, K.top, OFFICE_DOOR.z0 - K.z0], '#5e4256', 0.012);
  box('office:side-right-front', [K.x1 - 0.03, K.top / 2, (OFFICE_DOOR.z1 + inner) / 2], [0.06, K.top, inner - OFFICE_DOOR.z1], '#5e4256', 0.012);
  box('office:side-right-head', [K.x1 - 0.03, (OFFICE_DOOR.top + K.top) / 2, (OFFICE_DOOR.z0 + OFFICE_DOOR.z1) / 2], [0.06, K.top - OFFICE_DOOR.top, OFFICE_DOOR.z1 - OFFICE_DOOR.z0], '#5e4256', 0.012);
  box('office:ceiling', [(K.x0 + K.x1) / 2, K.top - 0.03, (K.z0 + inner) / 2], [K.x1 - K.x0, 0.06, inner - K.z0], '#3e2c40', 0.012);
  box('office:floor', [(K.x0 + K.x1) / 2, 0.02, (K.z0 + inner) / 2], [K.x1 - K.x0, 0.04, inner - K.z0], '#3a2c30', 0.012);
  // a dado rail and a striped paper above it on the back wall
  box('office:dado', [(K.x0 + K.x1) / 2, 0.95, K.z0 + 0.07], [K.x1 - K.x0 - 0.12, 0.04, 0.03], '#3a2a30');
  for (let x = K.x0 + 0.12; x < K.x1 - 0.08; x += 0.16) box('office:paper-stripe', [x, 1.62, K.z0 + 0.065], [0.05, 1.3, 0.008], '#7c5a5a', 0.01);
  // shelves of ticket rolls and a price card on the back wall
  for (const y of [1.55, 1.9]) {
    box('office:shelf', [(K.x0 + K.x1) / 2, y, K.z0 + 0.16], [K.x1 - K.x0 - 0.14, 0.03, 0.22], '#4a3430');
    for (let i = 0; i < 6; i++) {
      const x = K.x0 + 0.22 + i * 0.2;
      const col = ['#c8584a', '#d9c39a', '#7c9a5c', '#c8584a', '#d8a050', '#d9c39a'][(i + (y > 1.6 ? 2 : 0)) % 6];
      cyl('office:roll', [x, y + 0.016, K.z0 + 0.18], [x, y + 0.09, K.z0 + 0.18], 0.045, 0.045, col);
    }
  }
  box('office:price-card', [K.x0 + 0.42, 1.25, K.z0 + 0.075], [0.34, 0.42, 0.01], '#e4d4a8', 0.01);
  box('office:price-band', [K.x0 + 0.42, 1.36, K.z0 + 0.082], [0.28, 0.06, 0.004], '#b0443a', 0.008);
  for (let i = 0; i < 4; i++) box('office:price-line', [K.x0 + 0.42, 1.24 - i * 0.055, K.z0 + 0.082], [0.22 - (i % 2) * 0.06, 0.018, 0.004], '#4a3440', 0.006);
  // the stool she sits on
  const st: V3 = [cx + 0.02, 0, -5.2];
  for (const [dx, dz] of [[-0.14, -0.12], [0.14, -0.12], [-0.14, 0.12], [0.14, 0.12]]) cyl('office:stool-leg', [st[0] + dx * 1.2, 0, st[2] + dz * 1.2], [st[0] + dx * 0.8, 0.7, st[2] + dz * 0.8], 0.018, 0.016, '#3a2a26', 8);
  cyl('office:stool-seat', [st[0], 0.7, st[2]], [st[0], 0.74, st[2]], 0.19, 0.19, '#4a3028');

  /* ----- the counter: one board through the opening, inner desk and outer sill ----- */
  const cTop = O.y0;
  box('office:counter', [cx, cTop - 0.025, (inner - 0.5 + fw + 0.32) / 2], [ow + 0.2, 0.05, fw + 0.32 - (inner - 0.5)], '#5a3e36', 0.01);
  box('office:counter-nosing', [cx, cTop - 0.035, fw + 0.32], [ow + 0.24, 0.07, 0.04], '#4a322c', 0.012);
  // shadow under the lip, and an amber line along its front edge where the gas catches it
  box('office:counter-lip-shadow', [cx, cTop - 0.075, fw + 0.3], [ow + 0.2, 0.012, 0.09], '#1e1622', 0.01);
  box('office:counter-amber', [cx, cTop - 0.03, fw + 0.343], [ow + 0.22, 0.012, 0.006], '#d89a40', 0.008);
  box('office:desk-apron', [cx, (cTop - 0.05) / 2, inner - 0.48], [ow + 0.2, cTop - 0.05, 0.03], '#3e2c2e', 0.012);
  for (const dx of [-0.32, 0.32]) {
    // turned console brackets under the outer sill
    cyl('office:bracket', [cx + dx, 0.72, fw], [cx + dx, cTop - 0.06, fw + 0.27], 0.022, 0.016, '#3a2a30', 8);
    a.ellipsoid('office:bracket-boss', [cx + dx, 0.72, fw + 0.01], [0.03, 0.03, 0.02], BRASS, w);
  }
  // on the sill: the ticket roll on its spindle, the coin dish with coins, a tray of loose tickets
  const sillZ = fw + 0.17;
  cyl('office:roll-spindle', [O.x1 - 0.12, cTop, sillZ - 0.05], [O.x1 - 0.12, cTop + 0.12, sillZ - 0.05], 0.006, 0.006, BRASS, 6);
  cyl('office:ticket-roll', [O.x1 - 0.12, cTop + 0.005, sillZ - 0.05], [O.x1 - 0.12, cTop + 0.055, sillZ - 0.05], 0.05, 0.05, '#c8584a', 18);
  cyl('office:roll-core', [O.x1 - 0.12, cTop + 0.055, sillZ - 0.05], [O.x1 - 0.12, cTop + 0.057, sillZ - 0.05], 0.02, 0.02, '#e0c8a0', 10);
  const dish = new THREE.Mesh(
    new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.05, 0.0), new THREE.Vector2(0.075, 0.012), new THREE.Vector2(0.085, 0.022), new THREE.Vector2(0.08, 0.024)], 20),
    new THREE.MeshStandardMaterial({ color: '#a8884a', metalness: 0.5, roughness: 0.45, side: THREE.DoubleSide }),
  );
  dish.position.set(O.x0 + 0.13, cTop + 0.001, sillZ - 0.02);
  dish.name = 'office:coin-dish';
  w.add(dish);
  for (let i = 0; i < 5; i++) {
    const coin = cyl('office:coin', [0, 0, 0], [0, 0.004, 0], 0.013, 0.013, i % 2 ? '#c8b070' : '#a8a8a0', 12);
    coin.position.set(O.x0 + 0.11 + 0.035 * Math.cos(i * 2.4), cTop + 0.006 + i * 0.0015, sillZ - 0.02 + 0.03 * Math.sin(i * 2.4));
  }
  // a cash box and a few loose tickets on the inner desk
  box('office:cash-box', [O.x0 + 0.12, cTop + 0.05, inner - 0.32], [0.2, 0.1, 0.16], '#3c3a52', 0.01);
  for (let i = 0; i < 3; i++) {
    const t = box('office:loose-ticket', [O.x1 - 0.2 + i * 0.03, cTop + 0.002 + i * 0.001, inner - 0.25 + i * 0.02], [0.06, 0.002, 0.035], i === 1 ? '#d9c39a' : '#c8584a', 0.006);
    t.rotation.y = 0.3 * i - 0.2;
  }
  // ticket stock on the sill: stepped pads whose layered edges show each ticket's cut
  for (let i = 0; i < 4; i++) {
    const pad = box('office:ticket-stock', [O.x1 - 0.28 + (i % 2) * 0.006, cTop + 0.003 + i * 0.0045, sillZ + 0.02 + (i % 3) * 0.004], [0.1 - i * 0.004, 0.004, 0.06 - i * 0.003], i % 2 ? '#e0d0a8' : '#c8584a', 0.006);
    pad.rotation.y = 0.08 * i;
  }
  // a short torn strip of ochre ticket, its far end ragged where it was torn from the roll
  const tear = new THREE.Shape();
  tear.moveTo(0, 0);
  tear.lineTo(0.09, 0);
  tear.lineTo(0.09, 0.022);
  tear.lineTo(0.078, 0.014);
  tear.lineTo(0.066, 0.024);
  tear.lineTo(0.054, 0.012);
  tear.lineTo(0.04, 0.02);
  tear.lineTo(0.028, 0.01);
  tear.lineTo(0, 0.018);
  tear.closePath();
  const strip = new THREE.Mesh(new THREE.ShapeGeometry(tear), pg('#c8963e', 0.008));
  strip.rotation.set(-Math.PI / 2, 0, 0.2);
  strip.position.set(O.x0 + 0.2, cTop + 0.004, sillZ + 0.06);
  strip.name = 'office:ticket-torn';
  w.add(strip);

  /* ----- window joinery: architrave, head moulding with keystone, colonnettes ----- */
  const fr = '#2e2236';
  box('window:stile-l', [O.x0 - 0.035, (O.y0 + O.y1) / 2, fw + 0.025], [0.07, O.y1 - O.y0 + 0.08, 0.05], fr);
  box('window:stile-r', [O.x1 + 0.035, (O.y0 + O.y1) / 2, fw + 0.025], [0.07, O.y1 - O.y0 + 0.08, 0.05], fr);
  box('window:head', [cx, O.y1 + 0.05, fw + 0.03], [ow + 0.22, 0.1, 0.06], fr);
  box('window:head-cap', [cx, O.y1 + 0.11, fw + 0.05], [ow + 0.3, 0.03, 0.1], '#3e2e44');
  box('window:keystone', [cx, O.y1 + 0.05, fw + 0.065], [0.08, 0.12, 0.02], '#b08850', 0.01);
  for (const x of [O.x0 - 0.035, O.x1 + 0.035]) cyl('window:colonnette', [x, O.y0 + 0.02, fw + 0.06], [x, O.y1 - 0.02, fw + 0.06], 0.018, 0.016, '#4a3a52', 10);
  // reveals (the opening's own sides) in a lighter, lamp-warmed tone
  box('window:reveal-l', [O.x0 + 0.004, (O.y0 + O.y1) / 2, fw - wt / 2], [0.008, O.y1 - O.y0, wt], '#7a5a5e', 0.01);
  box('window:reveal-r', [O.x1 - 0.004, (O.y0 + O.y1) / 2, fw - wt / 2], [0.008, O.y1 - O.y0, wt], '#7a5a5e', 0.01);
  box('window:reveal-top', [cx, O.y1 - 0.004, fw - wt / 2], [ow, 0.008, wt], '#6a4a52', 0.01);

  /* ----- striped awning with a scalloped valance over the window ----- */
  const aw = { y: O.y1 + 0.34, out: 0.42, x0: O.x0 - 0.14, x1: O.x1 + 0.14 };
  const stripes = 8;
  for (let i = 0; i < stripes; i++) {
    const x0 = aw.x0 + ((aw.x1 - aw.x0) * i) / stripes;
    const x1 = aw.x0 + ((aw.x1 - aw.x0) * (i + 1)) / stripes;
    const m = box('awning:stripe', [(x0 + x1) / 2, aw.y - 0.11, fw + aw.out / 2], [x1 - x0, 0.012, Math.hypot(aw.out, 0.22)], i % 2 ? '#d9c8a0' : '#a8443a', 0.012);
    m.rotation.x = Math.atan2(0.22, aw.out);
  }
  const scal = new THREE.CircleGeometry(0.05, 10, Math.PI, Math.PI);
  for (let i = 0; i < 9; i++) {
    const x = aw.x0 + 0.05 + (i * (aw.x1 - aw.x0 - 0.1)) / 8;
    const m = new THREE.Mesh(scal, pg(i % 2 ? '#a8443a' : '#d9c8a0', 0.01));
    m.material.side = THREE.DoubleSide;
    m.position.set(x, aw.y - 0.225, fw + aw.out + 0.002);
    m.name = 'awning:scallop';
    w.add(m);
  }
  box('awning:valance-rod', [(aw.x0 + aw.x1) / 2, aw.y - 0.222, fw + aw.out], [aw.x1 - aw.x0 + 0.04, 0.012, 0.012], '#2a2030');
  for (const x of [aw.x0, aw.x1]) cyl('awning:stay', [x, aw.y + 0.05, fw], [x, aw.y - 0.22, fw + aw.out], 0.008, 0.008, IRON, 6);
  // the painted sign board above (colour only)
  box('wing:sign', [cx, aw.y + 0.34, fw + 0.03], [0.86, 0.4, 0.05], '#d9b36a', 0.012);
  box('wing:sign-band', [cx, aw.y + 0.34, fw + 0.06], [0.66, 0.12, 0.02], '#b0503e', 0.015);

  /* ----- light: a gas bracket inside (warm on her face), a lantern outside the left jamb ----- */
  const inLamp = new THREE.Vector3(K.x0 + 0.16, 1.82, inner - 0.28);
  cyl('office:gas-bracket', [K.x0 + 0.06, 1.74, inner - 0.28], [inLamp.x, inLamp.y - 0.06, inLamp.z], 0.01, 0.008, BRASS, 6);
  const shade = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 10), s.glow);
  shade.position.copy(inLamp);
  shade.name = 'office:lamp-globe';
  w.add(shade);
  sprite(s, w, inLamp, 0.45);
  const pl = new THREE.PointLight('#ffb070', 2.2, 0, 2);
  pl.position.copy(inLamp).add(new THREE.Vector3(0.08, 0, 0.12));
  pl.name = 'office:gaslight';
  w.add(pl);
  const outLamp = new THREE.Vector3(O.x0 - 0.2, O.y1 + 0.12, fw + 0.24);
  cyl('wing:lamp-arm', [O.x0 - 0.2, O.y1 + 0.12, fw], [outLamp.x, outLamp.y, outLamp.z - 0.06], 0.009, 0.009, IRON, 6);
  const glob = new THREE.Mesh(new THREE.SphereGeometry(0.065, 14, 10), s.glow);
  glob.position.copy(outLamp);
  glob.name = 'wing:lamp';
  w.add(glob);
  cyl('wing:lamp-cap', [outLamp.x, outLamp.y + 0.05, outLamp.z], [outLamp.x, outLamp.y + 0.1, outLamp.z], 0.05, 0.01, '#2a2030', 10);
  sprite(s, w, outLamp, 0.55);
  const pl2 = new THREE.PointLight('#ffb469', 3.5, 0, 2);
  pl2.position.copy(outLamp).add(new THREE.Vector3(0.1, -0.1, 0.2));
  w.add(pl2);

  /* ----- the seller ----- */
  const asset = s.seller;
  if (asset) {
    const L = asset.landmarks as Record<string, number[] & number>;
    const fingersLow = L.fingersLow as unknown as number;
    const eye = [(L.eyeL[0] + L.eyeR[0]) / 2, (L.eyeL[1] + L.eyeR[1]) / 2, (L.eyeL[2] + L.eyeR[2]) / 2];
    const mesh = sellerMesh(asset);
    // fingertips of her resting hand on the counter; her eyes 0.2 m inside the window, centred in it
    mesh.position.set(cx + 0.02 - eye[0], cTop + 0.003 - fingersLow, fw - wt - 0.1 - eye[2]);
    w.add(mesh);
    a.mark('seller', mesh, mesh.localToWorld(new THREE.Vector3(eye[0], eye[1], eye[2])));
  } else {
    // stand-in when the asset is missing: a dim figure at the counter
    a.ellipsoid('wing:seller-body', [cx, 1.24, fw - 0.25], [0.19, 0.24, 0.12], '#4a2840', w);
    a.ellipsoid('wing:seller-head', [cx, 1.55, fw - 0.25], [0.075, 0.095, 0.085], '#b8846c', w);
  }
}
