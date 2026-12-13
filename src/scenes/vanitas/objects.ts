import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { atDepth, onPlane, toSource } from './camera';
import { MASK_ID, mesh, type Paint } from './paint';
import { alignY, box, lathe, sheet, slab, tube } from './shapes';
import { skullGeometry, SKULL_LOCAL, teethTips } from './skull';
import { CORD, SMOKE } from './traces';

/**
 * The still life, modelled at miniature visitor scale. Every placement comes from where the
 * object meets its support in the painting (camera.ts). Colours are sampled from the painted
 * objects. Each part is a closed or hollow volume with its own material. The front carries
 * Claesz's paint where the painter saw it (paint.ts).
 */

const DEG = Math.PI / 180;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface StillLife {
  skull: THREE.Mesh;
  glass: THREE.Group;
  glassBody: THREE.Mesh;
  quill: THREE.Group;
  vane: THREE.Mesh;
  book: THREE.Group;
  pageBlock: THREE.Mesh;
  papers: THREE.Group;
  lamp: THREE.Group;
  loop: THREE.Mesh;
  inkwell: THREE.Group;
  cap: THREE.Mesh;
  pencase: THREE.Group;
  dish: THREE.Group;
  closedBook: THREE.Group;
  folio: THREE.Group;
  letter: THREE.Mesh;
  candlestick: THREE.Group;
  /** groups whose footprint blocks walking */
  obstacles: THREE.Object3D[];
}

/* ------------------------------------------------------------------ skull */

/** pose chosen against the painting: face turned left and toward the painter, far side raised */
export const SKULL_POSE = { yaw: 234, roll: -22, pitch: 2, tilt: -13, scale: 0.96, at: v3(0.52, 0, -5.0) };

function buildSkull(a: AtelierContext, paint: Paint, parent: THREE.Group): THREE.Mesh {
  const geo = skullGeometry();
  const m = mesh('vanitas:skull', geo, paint.material('#94703f', { pattern: 'bone', roughness: 0.78, gain: 1.4, mask: MASK_ID.skull }), parent);
  // anatomical pose, then a turn about the painter's line of sight (the braincase leans back to the right)
  const q = new THREE.Quaternion()
    .setFromAxisAngle(new THREE.Vector3(0, 0, 1), SKULL_POSE.tilt * DEG)
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(SKULL_POSE.roll * DEG, SKULL_POSE.yaw * DEG, SKULL_POSE.pitch * DEG, 'YZX')));
  m.quaternion.copy(q);
  m.scale.setScalar(SKULL_POSE.scale);
  // rest the lowest tooth on the papers (0.145 m over the boards)
  const tips = teethTips().map((t) => t.clone().multiplyScalar(SKULL_POSE.scale).applyQuaternion(q));
  const low = Math.min(...tips.map((t) => t.y));
  m.position.set(SKULL_POSE.at.x, 0.145 - low, SKULL_POSE.at.z);
  void a;
  return m;
}

/* ------------------------------------------------------------------ glass */

function buildGlass(paint: Paint, parent: THREE.Group): { group: THREE.Group; body: THREE.Mesh } {
  const g = new THREE.Group();
  g.name = 'vanitas:roemer';
  parent.add(g);
  // a roemer of 0.69 m mouth (local +y runs from the mouth to the foot): an ovoid bowl, a hollow
  // cylindrical stem open to it, a spun conical foot. One thin wall of 12 mm, inside and out, closed
  // only by its rounded edges, so the bowl and the stem are truly hollow
  const t = 0.012;
  const outer: [number, number][] = [
    [0.341, 0.0], [0.35, 0.05], [0.362, 0.14], [0.368, 0.24], [0.362, 0.33], [0.342, 0.41], [0.305, 0.48],
    [0.26, 0.54], [0.222, 0.585], [0.204, 0.62], [0.2, 0.66], [0.2, 0.92], [0.212, 0.96], [0.25, 1.02],
    [0.3, 1.09], [0.345, 1.16],
  ];
  const inner = outer
    .slice()
    .reverse()
    .map(([r, y]) => [Math.max(0.02, r - t), y] as [number, number]);
  // the rounded foot edge and the fire-polished mouth: half-rounds joining the two faces of the wall
  const roundEdge = (r: number, y: number, dir: number): [number, number][] =>
    [0.25, 0.5, 0.75].map((k) => [r - t / 2 + (t / 2) * Math.cos(Math.PI * k), y + dir * (t / 2) * Math.sin(Math.PI * k)] as [number, number]);
  const profile: [number, number][] = [
    ...outer,
    ...roundEdge(0.345, 1.16, 1),
    ...inner,
    ...roundEdge(0.341, 0.0, -1).reverse(),
  ];
  const clear = paint.glass('#4f4a2a', 0.07, 0.7);
  const thick = paint.glass('#3e4322', 0.32, 0.55);
  const body = mesh('vanitas:roemer:body', lathe(profile, 96), clear, g, true);
  body.renderOrder = 2;
  // the mouth's rim: a slightly thickened, fire-polished bead
  const lip = mesh('vanitas:roemer:lip', new THREE.TorusGeometry(0.341 - t / 2, 0.0085, 10, 96), clear, g, false);
  lip.rotation.x = Math.PI / 2;
  lip.renderOrder = 2;
  // the plain trailed ring where the bowl meets the stem
  const collar = mesh('vanitas:roemer:collar', new THREE.TorusGeometry(0.206, 0.013, 10, 64), thick, g, false);
  collar.position.y = 0.635;
  collar.rotation.x = Math.PI / 2;
  // raspberry prunts: lenses of glass pressed onto the stem in three staggered rows, each drawn to
  // a small point, laid on the wall (not floating spheres)
  const pruntGeo = new THREE.SphereGeometry(0.045, 16, 10);
  const tipGeo = new THREE.ConeGeometry(0.011, 0.022, 10);
  for (let row = 0; row < 3; row++)
    for (let k = 0; k < 7; k++) {
      const ang = (k / 7) * Math.PI * 2 + (row % 2) * (Math.PI / 7);
      const y = 0.705 + row * 0.08;
      const holder = new THREE.Group();
      holder.position.set(0, y, 0);
      holder.rotation.y = -ang;
      g.add(holder);
      const p = mesh(`vanitas:roemer:prunt-${row}-${k}`, pruntGeo, thick, holder, false);
      // flattened against the stem: 0.45 of its radius stands proud of the wall
      p.position.set(0.2 + 0.004, 0, 0);
      p.scale.set(0.45, 0.82, 0.82);
      const tip = mesh(`vanitas:roemer:prunt-tip-${row}-${k}`, tipGeo, thick, holder, false);
      tip.position.set(0.2 + 0.024, -0.004, 0);
      tip.rotation.z = -Math.PI / 2 - 0.35;
    }
  // the foot: a glass thread coiled round a cone, each turn touching the next
  for (let i = 0; i < 9; i++) {
    const k = i / 8;
    const y = 0.975 + k * 0.175;
    const r = 0.222 + k * 0.118;
    const ring = mesh(`vanitas:roemer:thread-${i}`, new THREE.TorusGeometry(r, 0.0105, 8, 72), thick, g, false);
    ring.position.y = y;
    ring.rotation.x = Math.PI / 2;
  }
  // lying with its mouth toward the painter, rim on the boards, stem against the skull. Fitted to
  // twelve points of the painted rim (least squares over the projected circle): the mouth centre
  // projects to (1451, 900), the lowest rim point touches the boards, the axis rises 16° to the foot
  const dir = v3(-0.201, 0.279, -0.939).normalize();
  const mouth = v3(0.967, 0.345 * Math.sqrt(1 - dir.y * dir.y) + 0.004, -3.371);
  alignY(g, mouth, dir);
  return { group: g, body };
}

/* ------------------------------------------------------------------ lamp */

export const LAMP_AXIS = v3(-1.335, 0, -6.0);

function buildLamp(paint: Paint, parent: THREE.Group): { group: THREE.Group; loop: THREE.Mesh } {
  const g = new THREE.Group();
  g.name = 'vanitas:lamp';
  g.position.copy(LAMP_AXIS);
  parent.add(g);
  const clay = paint.material('#9a4a1f', { pattern: 'glaze', roughness: 0.32, reflect: 0.5, mask: MASK_ID.lamp });
  const raw = paint.material('#7c3d1c', { pattern: 'clay', roughness: 0.9, mask: MASK_ID.lamp });
  // saucer: foot ring, shallow dish, rolled rim (rim top 0.125 m, radius 0.75)
  mesh(
    'vanitas:lamp:saucer',
    lathe([
      [0, 0.004], [0.6, 0.004], [0.62, 0.02], [0.68, 0.07], [0.73, 0.11], [0.77, 0.13], [0.778, 0.142],
      [0.76, 0.146], [0.72, 0.125], [0.58, 0.075], [0.4, 0.056], [0.15, 0.052], [0, 0.052],
    ], 72),
    clay,
    g,
  );
  // stem with a knop
  mesh(
    'vanitas:lamp:stem',
    lathe([
      [0, 0.05], [0.16, 0.05], [0.12, 0.09], [0.1, 0.17], [0.11, 0.23], [0.16, 0.27], [0.18, 0.33], [0.165, 0.4],
      [0.11, 0.45], [0.085, 0.5], [0.1, 0.55], [0.16, 0.585], [0, 0.585],
    ], 40),
    clay,
    g,
  );
  // a bronze ferrule fitted round the neck of the stem, half sunk in the clay below the bowl
  const ferrule = mesh('vanitas:lamp:ferrule', new THREE.TorusGeometry(0.095, 0.016, 10, 48), paint.material('#5b4a2e', { pattern: 'metal', roughness: 0.4, metalness: 0.55, reflect: 0.9, mask: MASK_ID.lamp }), g);
  ferrule.rotation.x = Math.PI / 2;
  ferrule.position.y = 0.52;
  // the bowl, thrown a little crooked: it leans 12° toward the painter as its painted ellipse shows
  const bowl = new THREE.Group();
  bowl.name = 'vanitas:lamp:bowl';
  bowl.position.set(0, 0.56, 0);
  bowl.rotation.x = 12 * DEG;
  g.add(bowl);
  const bowlGeo = lathe(
    ([
      [0, 0.0], [0.16, 0.0], [0.33, 0.05], [0.45, 0.15], [0.495, 0.26], [0.505, 0.3], [0.49, 0.312],
      [0.47, 0.29], [0.43, 0.19], [0.31, 0.09], [0.12, 0.06], [0, 0.058],
    ] as [number, number][]).map(([r, y]) => [r * 1.08, y] as [number, number]),
    72,
  );
  // pinch the spout toward the left (−x): the lip draws out and lifts
  const pos = bowlGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.2 || y < 0.12) continue;
    let dphi = Math.atan2(z, x) - Math.PI;
    dphi = Math.atan2(Math.sin(dphi), Math.cos(dphi));
    const k = Math.exp(-((dphi / 0.32) ** 2)) * Math.min(1, (y - 0.12) / 0.17);
    const nr = r + 0.085 * k;
    const sq = 1 - 0.35 * k * Math.min(1, Math.abs(dphi) / 0.3);
    pos.setXYZ(i, (x / r) * nr, y + 0.03 * k, (z / r) * nr * sq);
  }
  pos.needsUpdate = true;
  bowlGeo.computeVertexNormals();
  mesh('vanitas:lamp:bowl-body', bowlGeo, clay, bowl);
  // inside the bowl: the dark oil
  const oil = mesh('vanitas:lamp:oil', new THREE.CircleGeometry(0.4, 40), paint.material('#2a160b', { roughness: 0.15, mask: MASK_ID.lamp }), bowl, false);
  oil.rotation.x = -Math.PI / 2;
  oil.position.y = 0.135;
  // wick and its ember at the spout
  mesh('vanitas:lamp:wick', tube([v3(-0.34, 0.14, 0), v3(-0.5, 0.25, 0), v3(-0.62, 0.335, 0)], 0.018, 0.014, 12, 6), raw, bowl, false);
  const ember = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.36, 0.12) }));
  ember.name = 'vanitas:lamp:ember';
  ember.position.set(-0.625, 0.34, 0);
  bowl.add(ember);
  // loop handle on the right, standing on the rim
  const loop = mesh('vanitas:lamp:loop', new THREE.TorusGeometry(0.16, 0.048, 12, 44), clay, bowl);
  loop.position.set(0.52, 0.43, -0.16);
  loop.rotation.y = -8 * DEG;
  loop.scale.set(1.05, 0.82, 1);
  // and the smoke rising from the ember (no depth: it hides nothing from the painter)
  const smokePts = SMOKE.map(([x, y], i) => atDepth(x, y, 5.86 + i * 0.02));
  const smokeGeo = tube(smokePts, 0.008, 0.03, 48, 8);
  const smoke = new THREE.Mesh(
    smokeGeo,
    new THREE.MeshBasicMaterial({ color: '#8f8a80', transparent: true, opacity: 0.045, depthWrite: false }),
  );
  smoke.name = 'vanitas:lamp:smoke';
  smoke.userData.vanitasNoDepth = true;
  parent.add(smoke);
  return { group: g, loop };
}

/* ------------------------------------------------------------------ book and papers */

/** the thick book: local x along its front (tail) edge from the front-left corner, z back, y up */
export const BOOK = { corner: v3(-0.801, 0, -4.264), angle: 26.85, length: 1.52, depth: 1.12, height: 0.11 };

function buildBook(paint: Paint, parent: THREE.Group, name: string, at: THREE.Vector3, angle: number, L: number, D: number, H: number): { group: THREE.Group; pages: THREE.Mesh } {
  const g = new THREE.Group();
  g.name = name;
  g.position.copy(at);
  g.rotation.y = -angle * DEG;
  parent.add(g);
  const leather = paint.material('#4a2a17', { pattern: 'leather', roughness: 0.7, mask: MASK_ID.book });
  const pagesMat = paint.material('#b58a3a', { pattern: 'pages', roughness: 0.6, mask: MASK_ID.book });
  const board = 0.018;
  const spineR = H / 2;
  // covers (boards) overhang the page block by 2.5 cm on three sides
  const lower = mesh(`${name}:lower-board`, box(L, board, D), leather, g);
  lower.position.set(L / 2, board / 2, -D / 2);
  const upper = mesh(`${name}:upper-board`, box(L, board, D), leather, g);
  upper.position.set(L / 2, H - board / 2, -D / 2);
  upper.rotation.z = 0.6 * DEG; // the upper board springs a little at the fore-edge
  const pages = mesh(`${name}:pages`, box(L - 0.04, H - 2 * board + 0.002, D - 0.05), pagesMat, g);
  pages.position.set(L / 2 + 0.005, H / 2, -D / 2);
  // the spine on the left end: rounded leather over the back, raised bands across it
  const spine = mesh(`${name}:spine`, new THREE.CylinderGeometry(spineR, spineR, D, 20, 1, false, Math.PI, Math.PI), leather, g);
  spine.rotation.x = Math.PI / 2;
  spine.position.set(0.012, H / 2, -D / 2);
  for (let i = 0; i < 5; i++) {
    const z = -D * (0.14 + i * 0.18);
    const band = mesh(`${name}:band-${i}`, new THREE.TorusGeometry(spineR + 0.002, 0.009, 6, 20, Math.PI), leather, g);
    band.position.set(0.012, H / 2, z);
    band.rotation.set(0, 0, Math.PI / 2);
  }
  // red silk headbands tucked at the head and tail of the spine, bound over the boards
  const headband = paint.material('#7a2a1c', { pattern: 'leather', roughness: 0.6, mask: MASK_ID.book });
  for (const z of [-0.03, -D + 0.03]) {
    const hb = mesh(`${name}:headband-${z > -D / 2 ? 'head' : 'tail'}`, new THREE.TorusGeometry(spineR * 0.92, 0.01, 6, 18, Math.PI), headband, g, false);
    hb.position.set(0.012, H / 2, z);
    hb.rotation.set(0, 0, Math.PI / 2);
  }
  // page striations: thin dark lines where the leaves stack up along the fore-edge
  const leaf = paint.material('#7a5526', { pattern: 'pages', roughness: 0.6, mask: MASK_ID.book });
  for (const y of [0.03, 0.045, 0.06, 0.075]) {
    const s = mesh(`${name}:striation-${y}`, box(0.004, 0.0025, D - 0.06), leaf, g, false);
    s.position.set(L - 0.013, y, -D / 2);
  }
  return { group: g, pages };
}

function buildPapers(paint: Paint, parent: THREE.Group): THREE.Group {
  const g = new THREE.Group();
  g.name = 'vanitas:papers';
  parent.add(g);
  const cover = paint.material('#7f8b86', { pattern: 'paper', roughness: 0.92, side: THREE.DoubleSide, mask: MASK_ID.papers, gain: 1.7 });
  const leaf = paint.material('#d8d2c2', { pattern: 'paper', roughness: 0.9, side: THREE.DoubleSide, mask: MASK_ID.papers, gain: 1.5 });
  // corners measured on the painting (camera.ts): the front edge lies along the book's top, the
  // left part overhangs the book's end and droops, the back edge passes under the skull
  const FL = v3(-1.3, 0.09, -4.74);
  const FR = v3(0.66, 0.128, -4.0);
  const BR = v3(0.3, 0.24, -5.3);
  const BL = v3(-1.24, 0.3, -5.05);
  // how far a point lies outside the book's top (0 on it), in metres
  const c = Math.cos(BOOK.angle * DEG);
  const sn = Math.sin(BOOK.angle * DEG);
  const offBook = (p: THREE.Vector3): number => {
    const dx = p.x - BOOK.corner.x;
    const dz = p.z - BOOK.corner.z;
    const along = dx * c + dz * sn;
    const back = dx * sn - dz * c;
    return Math.hypot(Math.max(0, -along, along - BOOK.length), Math.max(0, -back, back - BOOK.depth));
  };
  const ease = (v: number) => {
    const k = Math.max(0, Math.min(1, v));
    return k * k * (3 - 2 * k);
  };
  // the supporting height under the pamphlet: the book's top, then a continuous droop past its end
  // toward the boards (one smooth surface, no step at the book's edge)
  const surf = (top: number, grow: number, curl: number) => (s: number, t: number) => {
    const ss = -grow + s * (1 + 2 * grow);
    const tt = -grow * 0.5 + t * (1 + grow);
    const p = FL.clone().lerp(FR, ss).lerp(BL.clone().lerp(BR, ss), tt);
    const on = Math.max(p.y - 0.01, BOOK.height + 0.002);
    const off = Math.max(0.004, p.y - 0.06 * (1 - tt) - 0.01);
    let y = on + (off - on) * ease(offBook(p) / 0.18);
    // the leaves at the left end curl up off the boards
    const edge = Math.max(0, 0.08 - ss) / 0.08;
    y += curl * edge * edge * 0.05;
    p.y = y + top;
    return p;
  };
  // the stitched block of leaves (2 cm thick), standing a little out beyond the limp cover
  mesh('vanitas:papers:leaves', slab(surf(0.026, 0.012, 0.6), 48, 18, 0.022), leaf, g);
  // the blue-grey limp card cover lying on them
  mesh('vanitas:papers:cover', slab(surf(0.031, 0, 0.6), 48, 18, 0.005), cover, g);
  return g;
}

/* ------------------------------------------------------------------ quill */

function buildQuill(paint: Paint, parent: THREE.Group): { group: THREE.Group; vane: THREE.Mesh } {
  const g = new THREE.Group();
  g.name = 'vanitas:quill';
  parent.add(g);
  // rachis: nib on the boards, over the back of the inkwell, across the book, tip under the teeth
  const rachis = [
    v3(-1.295, 0.012, -3.886),
    v3(-1.0, 0.07, -3.79),
    onPlane(380, 946, 0.17),
    onPlane(515, 940, 0.2),
    onPlane(700, 890, 0.175),
    onPlane(800, 850, 0.15),
    onPlane(900, 805, 0.165),
    onPlane(1000, 760, 0.2),
    onPlane(1135, 697, 0.3),
  ];
  const curve = new THREE.CatmullRomCurve3(rachis, false, 'centripetal');
  const quillMat = paint.material('#cfc8b6', { pattern: 'plain', roughness: 0.45, mask: MASK_ID.quill });
  mesh('vanitas:quill:shaft', tube(rachis, 0.011, 0.005, 120, 8), quillMat, g);
  // the cut nib: a darker, ink-stained tip
  mesh('vanitas:quill:nib', tube([rachis[0].clone().lerp(rachis[1], -0.12), rachis[0], rachis[0].clone().lerp(rachis[1], 0.25)], 0.004, 0.012, 8, 6), paint.material('#3a3226', { roughness: 0.5, mask: MASK_ID.quill }), g);
  // vane: from 0.36 of the length to the tip, wider on the lower side, gently cupped
  const L = curve.getLength();
  const t0 = 0.36;
  // the painted vane's lower (painter-side) edge, source px by x; the sheet's lower edge is the
  // painter's ray through that edge, at the height of the rachis
  const LOWER: [number, number][] = [[600, 938], [700, 915], [750, 903], [800, 885], [850, 868], [900, 850], [950, 830], [1000, 810], [1050, 788], [1100, 762], [1135, 737]];
  const lowerY = (x: number): number => {
    for (let i = 1; i < LOWER.length; i++)
      if (x <= LOWER[i][0] || i === LOWER.length - 1) {
        const [x0, y0] = LOWER[i - 1];
        const [x1, y1] = LOWER[i];
        return y0 + ((y1 - y0) * (Math.min(Math.max(x, x0), x1) - x0)) / (x1 - x0);
      }
    return LOWER[LOWER.length - 1][1];
  };
  const vaneGeo = sheet(
    (s, w) => {
      const u = t0 + (1 - t0) * s;
      const c = curve.getPointAt(u);
      const tan = curve.getTangentAt(u);
      // the vane rests on its lower edge, its plane tipped 50° up toward the painter
      const flat = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();
      const side = flat.multiplyScalar(Math.cos(50 * DEG)).add(new THREE.Vector3(0, Math.sin(50 * DEG), 0));
      const across = w * 2 - 1;
      const prof = Math.sin(Math.min(1, s * 1.25) * Math.PI * 0.5) * Math.pow(1 - s, 0.35);
      const width = (across < 0 ? 0.085 : 0.06) * prof;
      const p = c.clone().addScaledVector(side, across * width);
      if (across < 0) {
        const px = toSource(c);
        if (px) p.copy(c).lerp(onPlane(px[0], lowerY(px[0]), c.y), -across);
        return p;
      }
      p.y += 0.085 * Math.sin(50 * DEG) * prof + 0.02 * across * across * prof + 0.004;
      return p;
    },
    60,
    8,
  );
  // barb coordinates for the material: along the rachis (m) and across
  const uv = vaneGeo.getAttribute('uv') as THREE.BufferAttribute;
  const barb = new Float32Array(uv.count * 2);
  for (let i = 0; i < uv.count; i++) {
    barb[i * 2] = (t0 + (1 - t0) * uv.getX(i)) * L;
    barb[i * 2 + 1] = (uv.getY(i) * 2 - 1) * 0.1;
  }
  vaneGeo.setAttribute('vbarb', new THREE.BufferAttribute(barb, 2));
  const vane = mesh('vanitas:quill:vane', vaneGeo, paint.material('#e2ddd0', { pattern: 'feather', roughness: 0.8, side: THREE.DoubleSide, mask: MASK_ID.quill }), g);
  return { group: g, vane };
}

/* ------------------------------------------------------------------ inkwell, cap, pen case, cord */

function buildInk(paint: Paint, parent: THREE.Group): { inkwell: THREE.Group; cap: THREE.Mesh; pencase: THREE.Group } {
  const pewterOf = (mask: number) => paint.material('#2b2a27', { pattern: 'metal', roughness: 0.4, metalness: 0.55, reflect: 0.9, mask });
  const pewter = pewterOf(MASK_ID.inkwell);
  // inkwell on its side: its lid face, crenellated, toward the painter and a little right
  const ink = new THREE.Group();
  ink.name = 'vanitas:inkwell';
  parent.add(ink);
  const R = 0.15;
  const axis = v3(0.46, 0, 0.89).normalize();
  const face = v3(-0.585, R, -3.35);
  alignY(ink, face.clone().addScaledVector(axis, -0.3), axis);
  mesh(
    'vanitas:inkwell:body',
    lathe([
      [0, 0], [0.12, 0], [0.142, 0.015], [0.148, 0.06], [0.14, 0.12], [0.146, 0.2], [0.15, 0.26], [0.152, 0.29],
      [0.13, 0.3], [0.06, 0.305], [0.045, 0.32], [0.03, 0.32], [0.028, 0.29], [0, 0.29],
    ], 40),
    pewter,
    ink,
  );
  // the crenellated gallery round the lid face
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    const tooth = mesh(`vanitas:inkwell:crenel-${k}`, box(0.05, 0.045, 0.03), pewter, ink, false);
    tooth.position.set(Math.cos(a) * 0.14, 0.31, Math.sin(a) * 0.14);
    tooth.rotation.y = -a;
  }
  // pen holes round the lid
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.3;
    const hole = mesh(`vanitas:inkwell:hole-${k}`, new THREE.CircleGeometry(0.014, 10), paint.material('#0d0c0a', { mask: MASK_ID.inkwell }), ink, false);
    hole.position.set(Math.cos(a) * 0.085, 0.302, Math.sin(a) * 0.085);
    hole.rotation.x = -Math.PI / 2;
  }
  // the open well in the lid: black ink standing in the cup, with one small wet glint on it
  const inkSurf = mesh('vanitas:inkwell:ink', new THREE.CircleGeometry(0.026, 28), paint.material('#0b0a08', { roughness: 0.12, mask: MASK_ID.inkwell }), ink, false);
  inkSurf.rotation.x = -Math.PI / 2;
  inkSurf.position.y = 0.2915;
  const glint = mesh('vanitas:inkwell:glint', new THREE.CircleGeometry(0.0055, 10), new THREE.MeshBasicMaterial({ color: '#d8d2bd' }), ink, false);
  glint.rotation.x = -Math.PI / 2;
  glint.position.set(0.008, 0.2932, -0.006);
  // its cap, lying on the boards beside it
  const cap = mesh('vanitas:inkwell:cap', lathe([[0, 0], [0.05, 0], [0.056, 0.01], [0.056, 0.07], [0.04, 0.075], [0, 0.075]], 28), pewterOf(MASK_ID.cap), parent);
  alignY(cap, v3(-0.965, 0.056, -3.63), v3(0.5, 0, 0.87));
  // pen case: a long leather case with a metal ferrule, running out of the frame on the left
  const pc = new THREE.Group();
  pc.name = 'vanitas:pencase';
  parent.add(pc);
  const pcEnd = v3(-1.43, 0.068, -4.47);
  alignY(pc, pcEnd, v3(-0.95, 0, -0.31).normalize());
  mesh('vanitas:pencase:body', lathe([[0, 0], [0.05, 0], [0.062, 0.02], [0.068, 0.08], [0.066, 1.25], [0.05, 1.28], [0, 1.28]], 24), paint.material('#191512', { pattern: 'leather', roughness: 0.55, mask: MASK_ID.pencase }), pc);
  const ferrule = mesh('vanitas:pencase:ferrule', lathe([[0.072, 0.07], [0.074, 0.1], [0.072, 0.13]], 24), pewterOf(MASK_ID.pencase), pc, false);
  void ferrule;
  // the cord joining them, lying on the boards in its loops
  const cordPts = CORD.map(([x, y], i) => onPlane(x, y, i === 0 ? 0.06 : i === CORD.length - 1 ? 0.04 : 0.011));
  mesh('vanitas:cord', tube(cordPts, 0.011, 0.011, 90, 6), paint.material('#4c3a22', { roughness: 0.85 }), parent, false);
  return { inkwell: ink, cap, pencase: pc };
}

/* ------------------------------------------------------------------ the left study's dish, the back study's book */

function buildDish(paint: Paint, parent: THREE.Group): THREE.Group {
  const g = new THREE.Group();
  g.name = 'vanitas:dish';
  g.position.set(-3.05, 0, -1.35);
  parent.add(g);
  const geo = lathe([
    [0, 0.004], [0.3, 0.004], [0.36, 0.03], [0.47, 0.13], [0.5, 0.19], [0.505, 0.205], [0.49, 0.21],
    [0.465, 0.18], [0.36, 0.07], [0.2, 0.04], [0, 0.04],
  ], 64);
  // a pouring lip toward the book
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = pos.getY(i);
    const r = Math.hypot(x, z);
    if (r < 0.3 || y < 0.12) continue;
    const ph = Math.atan2(z, x) - 0.35;
    const k = Math.exp(-((Math.atan2(Math.sin(ph), Math.cos(ph)) / 0.3) ** 2));
    pos.setXYZ(i, x * (1 + 0.12 * k), y + 0.012 * k, z * (1 + 0.12 * k));
  }
  // a chip bitten from the rim on the side away from the lip: the glaze and the clay under it are gone
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.4 || y < 0.15) continue;
    let dp = Math.atan2(z, x) + 1.9;
    dp = Math.atan2(Math.sin(dp), Math.cos(dp));
    const kc = Math.exp(-((dp / 0.11) ** 2)) * Math.min(1, (y - 0.15) / 0.04);
    const nr = r - 0.022 * kc;
    pos.setXYZ(i, (x / r) * nr, y - 0.01 * kc, (z / r) * nr);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  mesh('vanitas:dish:body', geo, paint.material('#8e4520', { pattern: 'glaze', roughness: 0.32, reflect: 0.5 }), g);
  return g;
}

/**
 * Right of the painter, out of his frame: a pewter candlestick with a snuffed stub, the usual
 * companion of the skull in Claesz's vanitas pieces (the right study shows only panelling there).
 */
function buildCandlestick(paint: Paint, parent: THREE.Group): THREE.Group {
  const g = new THREE.Group();
  g.name = 'vanitas:candlestick';
  g.position.set(3.15, 0, -1.0);
  parent.add(g);
  const pewter = paint.material('#56544c', { pattern: 'metal', mode: 'none', roughness: 0.35, metalness: 0.6, reflect: 1.0, gain: 1.8 });
  // foot, drip pan halfway up, baluster stem with knops, socket with a rolled lip
  mesh('vanitas:candlestick:body', lathe([
    [0, 0.0], [0.36, 0.0], [0.38, 0.03], [0.36, 0.07], [0.28, 0.1], [0.2, 0.16], [0.13, 0.26], [0.1, 0.4],
    [0.14, 0.46], [0.1, 0.52], [0.075, 0.62], [0.08, 0.78], [0.3, 0.8], [0.34, 0.83], [0.3, 0.86], [0.09, 0.87],
    [0.075, 0.95], [0.11, 1.02], [0.075, 1.09], [0.07, 1.3], [0.085, 1.42], [0.12, 1.46], [0.13, 1.5], [0.1, 1.51],
    [0.085, 1.44], [0, 1.44],
  ], 48), pewter, g);
  // a burnt-down tallow stub with a guttered run and a black wick
  const tallow = paint.material('#d8cba4', { pattern: 'plain', mode: 'none', roughness: 0.6, gain: 1.6 });
  mesh('vanitas:candlestick:candle', lathe([[0, 1.44], [0.08, 1.44], [0.08, 1.72], [0.07, 1.75], [0.03, 1.73], [0, 1.74]], 24), tallow, g);
  mesh('vanitas:candlestick:gutter', tube([v3(0.075, 1.74, 0.02), v3(0.088, 1.62, 0.04), v3(0.1, 1.5, 0.06), v3(0.16, 1.47, 0.1)], 0.016, 0.01, 20, 6), tallow, g, false);
  mesh('vanitas:candlestick:wick', tube([v3(0, 1.73, 0), v3(0.005, 1.79, 0), v3(0.02, 1.82, 0.01)], 0.005, 0.004, 6, 5), paint.material('#0e0c0a', { mode: 'none' }), g, false);
  return g;
}

/** a letter folded in three, lying open a little on the boards behind the painter */
function buildLetter(paint: Paint, parent: THREE.Group): THREE.Mesh {
  const W = 0.95;
  const H = 1.25;
  const geo = sheet(
    (s, t) => {
      const x = (s - 0.5) * W;
      const z = (t - 0.5) * H;
      // two folds across: the outer thirds lift a little, the paper's own sag between
      const f = Math.abs(t - 0.5) * 3;
      const y = 0.006 + (f > 1 ? (f - 1) * 0.06 : 0) + 0.008 * Math.sin(s * Math.PI);
      return v3(x, y, z);
    },
    12,
    24,
  );
  const m = mesh('vanitas:letter', geo, paint.material('#cbbf9f', { pattern: 'paper', mode: 'none', roughness: 0.9, side: THREE.DoubleSide }), parent);
  m.position.set(0.75, 0, 2.55);
  m.rotation.y = 0.5;
  return m;
}

export function buildStillLife(a: AtelierContext, paint: Paint): StillLife {
  const root = a.group('vanitas:still-life');
  const skull = buildSkull(a, paint, root);
  const { group: glass, body: glassBody } = buildGlass(paint, root);
  const { group: lamp, loop } = buildLamp(paint, root);
  const { group: book, pages: pageBlock } = buildBook(paint, root, 'vanitas:book', BOOK.corner, BOOK.angle, BOOK.length, BOOK.depth, BOOK.height);
  const papers = buildPapers(paint, root);
  const { group: quill, vane } = buildQuill(paint, root);
  const { inkwell, cap, pencase } = buildInk(paint, root);
  const dish = buildDish(paint, root);
  // a closed book beyond the dish with its banded spine toward the painter's left turn (left study)
  const { group: closedBook } = buildBook(paint, root, 'vanitas:closed-book', v3(-3.6, 0, 0.75), 96, 1.25, 0.9, 0.17);
  // behind the painter: an old folio stood on its tail and leaning on the panelling (cover to
  // the room, spine to the left), and a folded letter on the boards in front of it
  const folio = new THREE.Group();
  folio.name = 'vanitas:folio';
  folio.position.set(-0.9, 0, 3.32);
  folio.rotation.y = 4 * DEG;
  root.add(folio);
  const { group: folioBook } = buildBook(paint, folio, 'vanitas:folio:book', v3(-0.8, 0.045, 0), 0, 1.6, 1.05, 0.2);
  folioBook.rotation.x = 102 * DEG;
  const letter = buildLetter(paint, root);
  const candlestick = buildCandlestick(paint, root);
  root.updateMatrixWorld(true);
  void SKULL_LOCAL;
  return {
    skull,
    glass,
    glassBody,
    quill,
    vane,
    book,
    pageBlock,
    papers,
    lamp,
    loop,
    inkwell,
    cap,
    pencase,
    dish,
    closedBook,
    folio,
    letter,
    candlestick,
    obstacles: [skull, glass, lamp, book, papers, inkwell, cap, pencase, dish, closedBook, folio, candlestick],
  };
}
