import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { fold, frameMap, Paint, type Mapping, type V3 } from './paint';
import { D, PARAPET, PEDESTAL, STAGE, STAIR, WING, WING_STEP } from './plan';
import { DOOR, FLAMES, flameOutline, GLOBE_R, GLOBES, PILASTERS, POSTER, RAIL_V } from './traces';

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
  a.box('wing:body', [(x0 + x1) / 2, h / 2, (z0 + z1) / 2 - 0.08], [x1 - x0, h, z1 - z0 - 0.16], '#5a3a4c', w);
  a.box('wing:cornice', [(x0 + x1) / 2, h - 0.12, fz - 0.05], [x1 - x0 + 0.24, 0.26, 0.3], '#2d2238', w);
  a.box('wing:cornice-side', [x0 - 0.06, h - 0.12, (z0 + z1) / 2], [0.3, 0.26, z1 - z0], '#2d2238', w);
  a.box('wing:roof', [(x0 + x1) / 2, h + 0.05, (z0 + z1) / 2], [x1 - x0 + 0.3, 0.1, z1 - z0 + 0.3], '#2a2034', w);
  a.box('wing:step', [(WING_STEP.x0 + WING_STEP.x1) / 2, WING_STEP.h / 2, (WING_STEP.z0 + WING_STEP.z1) / 2], [WING_STEP.x1 - WING_STEP.x0, WING_STEP.h, WING_STEP.z1 - WING_STEP.z0], '#4a3e4a', w);
  // green door with panels and a brass knob
  const dx0 = 5.05;
  const dx1 = 5.85;
  const dTop = 2.4;
  a.box('wing:door-frame-l', [dx0 - 0.05, (WING_STEP.h + dTop) / 2, fz - 0.06], [0.1, dTop - WING_STEP.h, 0.12], '#3f5a32', w);
  a.box('wing:door-frame-r', [dx1 + 0.05, (WING_STEP.h + dTop) / 2, fz - 0.06], [0.1, dTop - WING_STEP.h, 0.12], '#3f5a32', w);
  a.box('wing:door-head', [(dx0 + dx1) / 2, dTop + 0.06, fz - 0.05], [dx1 - dx0 + 0.3, 0.14, 0.16], '#3f5a32', w);
  a.box('wing:door-leaf', [(dx0 + dx1) / 2, (WING_STEP.h + dTop) / 2, fz - 0.1], [dx1 - dx0, dTop - WING_STEP.h, 0.05], '#668a46', w);
  for (const [px, py, ph] of [[0.22, 0.75, 0.75], [0.58, 0.75, 0.75], [0.22, 1.72, 0.95], [0.58, 1.72, 0.95]] as const) {
    a.box('wing:door-panel', [dx0 + px, py, fz - 0.065], [0.3, ph, 0.03], '#7a9c56', w);
  }
  a.ellipsoid('wing:door-knob', [dx1 - 0.1, 1.15, fz - 0.03], [0.035, 0.035, 0.035], BRASS, w);
  // ticket window: recessed opening, counter shelf, sign board in colour only, small lamp
  a.box('wing:window-dark', [6.25, 1.42, fz - 0.12], [0.55, 0.78, 0.06], '#1a1222', w);
  a.box('wing:window-frame-t', [6.25, 1.84, fz - 0.05], [0.66, 0.06, 0.1], '#2d2238', w);
  a.box('wing:window-frame-l', [5.95, 1.42, fz - 0.05], [0.06, 0.84, 0.1], '#2d2238', w);
  a.box('wing:window-frame-r', [6.55, 1.42, fz - 0.05], [0.06, 0.84, 0.1], '#2d2238', w);
  a.box('wing:counter', [6.25, 1.0, fz + 0.1], [0.72, 0.05, 0.32], '#4a3640', w);
  // the ticket seller leaning to the window, a roll of tickets and a coin dish on the counter
  a.ellipsoid('wing:seller-body', [6.25, 1.24, fz - 0.06], [0.19, 0.22, 0.07], '#4a3050', w);
  a.ellipsoid('wing:seller-collar', [6.25, 1.42, fz - 0.03], [0.08, 0.03, 0.05], '#d9c8b0', w);
  a.ellipsoid('wing:seller-head', [6.25, 1.55, fz - 0.03], [0.075, 0.095, 0.075], '#b8846c', w);
  a.ellipsoid('wing:seller-hair', [6.25, 1.6, fz - 0.06], [0.08, 0.075, 0.07], '#3a2420', w);
  a.ellipsoid('wing:seller-bun', [6.25, 1.67, fz - 0.1], [0.05, 0.04, 0.04], '#3a2420', w);
  for (const dx of [-0.11, 0.1]) {
    a.limb('wing:seller-arm', [6.25 + dx * 1.6, 1.3, fz - 0.05], [6.25 + dx, 1.05, fz + 0.06], 0.035, 0.03, '#4a3050', w);
    a.ellipsoid('wing:seller-hand', [6.25 + dx, 1.04, fz + 0.1], [0.035, 0.02, 0.045], '#b8846c', w);
  }
  a.limb('wing:ticket-roll', [6.47, 1.065, fz + 0.12], [6.47, 1.065, fz + 0.21], 0.04, 0.04, '#d9c39a', w);
  a.box('wing:ticket-strip', [6.38, 1.028, fz + 0.2], [0.14, 0.004, 0.05], '#c86a60', w);
  a.limb('wing:coin-dish', [6.04, 1.025, fz + 0.16], [6.04, 1.04, fz + 0.16], 0.06, 0.07, BRASS, w);
  a.limb('wing:counter-bracket', [6.0, 0.8, fz], [6.0, 0.98, fz + 0.22], 0.015, 0.015, IRON, w);
  a.limb('wing:counter-bracket', [6.5, 0.8, fz], [6.5, 0.98, fz + 0.22], 0.015, 0.015, IRON, w);
  a.box('wing:sign', [6.25, 2.25, fz - 0.03], [0.8, 0.42, 0.05], '#d9b36a', w);
  a.box('wing:sign-band', [6.25, 2.25, fz - 0.0], [0.62, 0.12, 0.02], '#b0503e', w);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), s.glow);
  lamp.position.set(6.25, 1.95, fz + 0.12);
  w.add(lamp);
  a.limb('wing:lamp-arm', [6.25, 1.98, fz], [6.25, 1.98, fz + 0.1], 0.01, 0.01, IRON, w);
  sprite(s, w, lamp.position, 0.6);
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
