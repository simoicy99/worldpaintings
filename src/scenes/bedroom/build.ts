import * as THREE from 'three';
import { Builder, quadTex, rectTex, seen, v3, type Rect, type UVFn } from './geo';
import * as L from './layout';
import { vessel, type PotSpec } from './ceramics';
import { bedPost, makeBed, panelDoor } from './detail';
import { footboard } from './joinery';
import { buildSplats } from './splats';
import { rushWeave } from './rush';
import { chairFrame } from './chairs';
import { add, atZ, mix, mul, norm, sub, cross, type Px, type V3 } from './layout';
import { applyOil, makeRelief } from './oil';
import { CLOTH, frame, garment, hat, JACKET, SHIRT, type Frame } from './pegs';

export interface BedroomTextures { painting: THREE.Texture; floor: THREE.Texture; wall: THREE.Texture }
export interface Bedroom {
  root: THREE.Group;
  landmarks: Record<string, THREE.Object3D>;
  materials: THREE.Material[];
  textures: THREE.Texture[];
  light: THREE.DirectionalLight;
  /** As-built plan segments (floor points) for the overhead drawing. */
  plan: Record<string, V3[]>;
}

/** Colour masses measured on the canvas by tools/bake.py (sRGB 0-255). */
const PAL = {
  wallBack: [117, 143, 172], wallRight: [131, 153, 179], wallLeft: [120, 145, 174],
  wallLilac: [134, 144, 186], ceiling: [140, 150, 158], tileMean: 200,
};

/** Strips and fields of paint reused on faces the painter could not see (canvas pixels). */
const SW: Record<string, Rect> = {
  chair: [209, 890, 246, 1100], bedPost: [1008, 480, 1044, 1090], bedPlank: [1100, 560, 1460, 840],
  tableLeg: [353, 570, 374, 790], green: [520, 40, 540, 330], ink: [128, 100, 134, 560],
  skirting: [558, 633, 613, 639], pegRail: [702, 296, 728, 314], landFrame: [722, 226, 910, 238],
  mirrorFrame: [263, 160, 270, 290], rush: [80, 760, 250, 860], doorR: [1556, 8, 1680, 860],
  jambL: [134, 20, 160, 500], jambR: [1522, 20, 1548, 400], panes: [418, 40, 512, 330],
  // the near bed post: its ochre face, the olive face it turns to the aisle, the dark line drawn down its edge
  postFace: [1018, 480, 1046, 1090], postShade: [1000, 780, 1016, 1040], postInk: [994, 456, 998, 500],
  chairInk: [15, 674, 19, 712],
};
/** Clean amber wood for the three table planks: each plank a slightly different window, none repeated. */
const PLANKS: Rect[] = [[401, 552, 443, 566], [404, 553, 445, 565], [402, 552, 441, 564]];
/** Clean amber wood for the brush case body and lid. */
const HONEY: Rect = [401, 552, 445, 566];
/** Soft contact shadows under the washstand vessels: [u, v, radius in uv] on the tabletop. */
const CONTACTS: Array<[number, number, number]> = [[0.167, 0.15, 0.145], [0.58, 0.37, 0.19], [0.86, 0.1, 0.096], [0.12, 0.71, 0.08], [0.12, 0.826, 0.08]];
const UP: V3 = [0, 1, 0];

export function buildBedroom(tex: BedroomTextures): Bedroom {
  const root = new THREE.Group();
  root.name = 'bedroom';
  const paint = new THREE.MeshLambertMaterial({ map: tex.painting, side: THREE.DoubleSide });
  const plaster = new THREE.MeshLambertMaterial({ map: tex.wall, vertexColors: true, side: THREE.DoubleSide });
  const boards = new THREE.MeshLambertMaterial({ map: tex.floor, side: THREE.DoubleSide });
  /** Canvas paint with a vertex tone over it: shaded wells of the ceramics, creases and seams of the bedding. */
  const toned = new THREE.MeshLambertMaterial({ map: tex.painting, vertexColors: true, side: THREE.DoubleSide });
  const glow = new THREE.MeshBasicMaterial({ map: tex.painting, color: new THREE.Color(1.12, 1.12, 1.0) });
  // one relief shared by the oiled surfaces; the glazed ceramics are cloned from toned before any oil touches it
  const relief = makeRelief();
  const glaze = toned.clone();
  applyOil(plaster, relief, 'plaster');
  applyOil(boards, relief, 'floor');
  applyOil(paint, relief, 'wood');
  applyOil(toned, relief, 'linen');
  applyOil(glaze, relief, 'glaze');
  const shadowTex = contactTexture();
  const topShade = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.5, color: 0x2b2440, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const landmarks: Record<string, THREE.Object3D> = {};
  const plan: Record<string, V3[]> = {};

  const parts: Array<{ g: THREE.Group; b: Builder }> = [];
  const part = (name: string): { g: THREE.Group; b: Builder } => {
    const g = new THREE.Group();
    g.name = name;
    root.add(g);
    const p = { g, b: new Builder() };
    parts.push(p);
    return p;
  };
  const mark = (id: string, parent: THREE.Group, p: V3): void => {
    const o = new THREE.Object3D();
    o.name = 'landmark:' + id;
    o.position.copy(v3(p));
    parent.add(o);
    landmarks[id] = o;
  };

  // ================================================================ shell
  const shell = new THREE.Group();
  shell.name = 'shell';
  root.add(shell);
  const wb = new Builder();
  const lin = (c: number[], gain = 1): V3 => {
    const k = new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
    const t = new THREE.Color().setRGB(PAL.tileMean / 255, PAL.tileMean / 255, PAL.tileMean / 255, THREE.SRGBColorSpace).r;
    return [(k.r / t) * gain, (k.g / t) * gain, (k.b / t) * gain];
  };
  const wallTint: Record<string, V3> = {
    back: lin(PAL.wallBack, 1.04), right: lin(PAL.wallRight),
    rear: lin(PAL.wallLilac, 0.98), leftNear: lin(PAL.wallLilac, 1.02), left: lin(PAL.wallLeft),
  };
  const wallUV = (w: L.Wall): UVFn => (p) => {
    const r = sub(p, w.a);
    return [L.dot(r, w.along) / 1.4, L.dot(r, w.up) / 2.8];
  };
  const wallCol = (w: L.Wall) => (p: V3): V3 => mul(wallTint[w.name], 0.95 + 0.07 * Math.min(1, p[1] / 2.2));

  const back = L.wall('back');
  const onBack = (p: Px, o = 0): V3 => L.rayPlane(p, L.offsetPlane(back.plane, o));
  // window opening in the back wall, from the painted casing
  const HOLE: Px[] = [[402, 368], [660, 372], [658, -4], [398, -4]]; // BL, BR, TR, TL
  const hole = HOLE.map((p) => onBack(p));
  for (const w of L.WALLS) {
    const uv = wallUV(w);
    const col = wallCol(w);
    if (w.name !== 'back') {
      wb.patch(w.a, w.b, w.top[1], w.top[0], 8, 6, uv, undefined, col);
      continue;
    }
    wb.patch(w.a, hole[0], hole[3], w.top[0], 4, 6, uv, undefined, col);
    wb.patch(w.a, w.b, hole[1], hole[0], 8, 3, uv, undefined, col);
    wb.patch(hole[1], w.b, w.top[1], hole[2], 6, 6, uv, undefined, col);
    wb.patch(hole[3], hole[2], w.top[1], w.top[0], 6, 1, uv, undefined, col);
  }
  // ceiling: one crooked plane meeting every wall top
  {
    const c: V3 = [0, L.ceilingY(0, -1.5), -1.5];
    const tint = lin(PAL.ceiling);
    const cuv = (p: V3): [number, number] => [p[2] / 1.4, p[0] / 2.8];
    const ci = wb.vert(c, cuv(c), tint);
    const ring = L.WALLS.map((w) => wb.vert(w.top[0], cuv(w.top[0]), mul(tint, 0.93)));
    for (let i = 0; i < ring.length; i += 1) wb.tri(ci, ring[i], ring[(i + 1) % ring.length]);
  }
  const walls = wb.mesh(plaster, 'walls-ceiling');
  walls.receiveShadow = true;
  shell.add(walls);

  const fb = new Builder();
  {
    const [x0, z0, x1, z1] = L.FLOOR_BOUNDS;
    const fuv: UVFn = (p) => [(p[0] - x0) / (x1 - x0), 1 - (p[2] - z0) / (z1 - z0)];
    fb.patch([x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0], 1, 1, fuv);
  }
  const floor = fb.mesh(boards, 'floor');
  floor.receiveShadow = true;
  shell.add(floor);

  // dark painted contours where the planes meet, a red-brown line at the floor, three ceiling joists
  const trim = part('contours');
  for (const w of L.WALLS) {
    const lift: V3 = add(mul(w.plane.n, 0.012), [0, 0.03, 0]);
    trim.b.bar(add(w.a, lift), add(w.b, lift), 0.02, 0.06, SW.skirting, UP);
    trim.b.bar(w.a, w.top[0], 0.035, 0.035, SW.ink, w.along);
    trim.b.bar(add(w.top[0], [0, -0.015, 0]), add(w.top[1], [0, -0.015, 0]), 0.03, 0.03, SW.ink, UP);
  }
  for (const z of [-3.1, -1.2, 0.7]) {
    trim.b.bar([-2.7, L.ceilingY(-2.7, z) - 0.05, z], [1.7, L.ceilingY(1.7, z) - 0.05, z], 0.09, 0.1, SW.jambL, UP);
  }

  // ================================================================ window
  const win = part('window');
  const winGlow = new Builder();
  {
    const out = mul(back.plane.n, -0.2);
    const deep = hole.map((p) => add(p, out));
    for (let i = 0; i < 4; i += 1) {
      const j = (i + 1) % 4;
      win.b.patch(hole[i], hole[j], deep[j], deep[i], 1, 1, rectTex(SW.green)); // reveal
      win.b.bar(add(hole[i], mul(back.plane.n, 0.015)), add(hole[j], mul(back.plane.n, 0.015)), 0.06, 0.035, SW.green, back.plane.n); // casing
    }
    // closed outer shutters with the sun on them: the light the panes are painted with
    winGlow.patch(deep[0], deep[1], deep[2], deep[3], 1, 1, rectTex(SW.panes, true));
    for (let k = 1; k < 9; k += 1) {
      const a = mix(deep[0], deep[3], k / 9);
      const b = mix(deep[1], deep[2], k / 9);
      win.b.bar(add(a, mul(back.plane.n, 0.02)), add(b, mul(back.plane.n, 0.02)), 0.022, 0.012, SW.green, back.plane.n);
    }
    // sill
    win.b.bar(add(hole[0], mul(back.plane.n, 0.03)), add(hole[1], mul(back.plane.n, 0.03)), 0.035, 0.09, SW.green, UP);
    // the two glazed leaves swung into the room; free edges nearly meet in front of the opening
    const leaf = (hingeX: [number, number], freeTop: Px, freeBottom: Px, hingeBottomY: number, swing: number, valid: Rect): V3 => {
      const hT = onBack([hingeX[0], -4], 0.03);
      const hB = onBack([hingeX[1], hingeBottomY], 0.03);
      const fT = onBack(freeTop, swing);
      const fB = onBack(freeBottom, swing);
      win.b.patch(hB, fB, fT, hT, 6, 12, seen(valid));
      const edge = (a: V3, b: V3): void => win.b.bar(a, b, 0.03, 0.04, SW.green, back.plane.n);
      edge(hB, fB);
      edge(fB, fT);
      edge(fT, hT);
      edge(hT, hB);
      return fB;
    };
    const junction = leaf([407, 407], [524, -4], [530, 382], 350, 0.25, [408, 3, 527, 380]);
    leaf([653, 656], [538, -4], [534, 384], 354, 0.235, [537, 3, 651, 380]);
    mark('window', win.g, junction);
    plan.window = [hole[0], hole[1], junction];
  }
  win.g.add(winGlow.mesh(glow, 'window:outer-shutters'));

  // ================================================================ things on the back wall
  const framed = (p: { g: THREE.Group; b: Builder }, on: (p: Px, o?: number) => V3, q: Px[], strip: Rect, valid?: Rect, cord?: Px[]): V3[] => {
    // q = TL, TR, BR, BL canvas corners
    const c = q.map((x) => on(x, 0.022));
    p.b.patch(c[3], c[2], c[1], c[0], 4, 4, seen(valid));
    const n = norm(cross(sub(c[1], c[0]), sub(c[3], c[0])));
    for (let i = 0; i < 4; i += 1) {
      const a = c[i];
      const b = c[(i + 1) % 4];
      p.b.bar(a, b, 0.028, 0.034, strip, n);
    }
    if (cord) {
      const apex = on(cord[1], 0.012);
      p.b.bar(on(cord[0], 0.02), apex, 0.007, 0.007, SW.ink);
      p.b.bar(on(cord[2], 0.02), apex, 0.007, 0.007, SW.ink);
      p.b.bar(on(cord[1], 0), on(cord[1], 0.035), 0.012, 0.012, SW.mirrorFrame, UP);
    }
    return c;
  };
  // hung fabrics share one white-tinted builder; it is finished as a single mesh in the toned, oiled linen
  const hanging = new Builder([1, 1, 1]);
  const wallThings = part('mirror-towel-pegs');
  framed(wallThings, onBack, [[262, 138], [370, 138], [372, 298], [260, 298]], SW.mirrorFrame, undefined, [[272, 140], [309, 68], [346, 140]]);
  const TOWEL: Px[] = [[183, 115], [188, 154], [202, 254], [223, 369], [250, 462], [252, 531], [231, 569], [194, 662], [185, 585], [163, 462], [162, 369], [165, 231]];
  const offBack = (p: Px, lift: number): V3 => onBack(p, 0.012 + lift);
  wallThings.b.blob(TOWEL, offBack, 0.05);
  wallThings.b.bar(onBack([183, 113], 0), onBack([183, 113], 0.05), 0.014, 0.014, SW.mirrorFrame, UP); // nail
  {
    const a = onBack([700, 305], 0.022);
    const b = onBack([992, 303], 0.022);
    wallThings.b.bar(a, b, 0.055, 0.03, SW.pegRail, back.plane.n);
    // pegs for the shirt, the jacket (moved from x=832), the straw hat and the spare one
    // tip offsets: shirt contact 0.07+z (0.105) and jacket 0.07+z (0.09), each run 1cm through the top folds
    const pegs: Array<[number, number, number]> = [[774, 299, 0.115], [860, 299, 0.1], [952, 284, 0.11], [968, 299, 0.11]];
    for (const [x, y, t] of pegs) {
      const p0 = onBack([x, y], 0.03);
      const tip = add(onBack([x, y], t), [0, 0.025, 0]);
      wallThings.b.bar(p0, tip, 0.026, 0.026, SW.pegRail);
      wallThings.b.bar(mix(p0, tip, 0.93), tip, 0.02, 0.02, SW.ink); // dark narrow rounded end cap
    }
    // the hat peg stands on the rail at y~300 before it rises to y284
    wallThings.b.bar(onBack([952, 300], 0.02), onBack([952, 284], 0.03), 0.026, 0.026, SW.pegRail);
    const hookOn = (x: number, y: number, o: number): V3 => add(onBack([x, y], o), [0, 0.025, 0]);
    const backFrame = (at: V3): Frame => frame(at, back.along, [0, 1, 0], back.plane.n);
    garment(hanging, backFrame(hookOn(774, 299, 0.07)), CLOTH.teal, SHIRT);
    garment(hanging, backFrame(hookOn(860, 299, 0.07)), CLOTH.navy, JACKET);
    hat(hanging, backFrame(hookOn(952, 284, 0.10)));
  }
  const land = part('landscape');
  const landCorners = framed(land, onBack, [[719, 100], [915, 100], [915, 240], [719, 240]], SW.landFrame, undefined, [[730, 100], [805, 45], [905, 98]]);
  mark('landscape', land.g, landCorners[0]);

  // ================================================================ pictures over the bed
  // The painter drew these four larger and flatter than a wall seen this obliquely allows.  Each keeps its
  // painted centre on the wall the ray reaches first and its painted size at that depth, then lies on the wall.
  const pics = part('pictures');
  const PICS: Array<{ q: Px[]; strip: Rect | null }> = [
    { q: [[1035, 27], [1123, 3], [1181, 119], [1104, 158]], strip: SW.landFrame },
    { q: [[1200, 3], [1310, 3], [1373, 81], [1262, 115]], strip: SW.landFrame },
    { q: [[1135, 231], [1200, 204], [1246, 335], [1181, 358]], strip: null },
    { q: [[1304, 265], [1438, 231], [1469, 338], [1338, 362]], strip: null },
  ];
  for (const pic of PICS) {
    const centre: Px = [(pic.q[0][0] + pic.q[2][0]) / 2, (pic.q[0][1] + pic.q[2][1]) / 2];
    const d = L.dir(centre);
    let w = back;
    let bt = Infinity;
    for (const cand of [back, L.wall('right')]) {
      const den = L.dot(cand.plane.n, d);
      const t = (cand.plane.d - cand.plane.n[1] * L.CAL.EYE) / den;
      if (den < 0 && t > 0 && t < bt) {
        bt = t;
        w = cand;
      }
    }
    const hit: V3 = [bt * d[0], L.CAL.EYE + bt * d[1], bt * d[2]];
    // metres per canvas pixel at the picture; image right runs along the wall, image up along its lean
    const k = Math.hypot(hit[0], hit[1] - L.CAL.EYE, hit[2]) / L.CAL.F;
    let c = pic.q.map((x) => add(add(add(hit, mul(w.along, (x[0] - centre[0]) * k)), mul(w.up, -(x[1] - centre[1]) * k)), mul(w.plane.n, 0.024)));
    const along = c.map((p) => L.dot(sub(p, w.a), w.along));
    const shift = Math.max(0, 0.07 - Math.min(...along)) - Math.max(0, Math.max(...along) - (w.length - 0.07));
    c = c.map((p) => add(p, mul(w.along, shift)));
    pics.b.patch(c[3], c[2], c[1], c[0], 4, 4, quadTex([pic.q[3], pic.q[2], pic.q[1], pic.q[0]]));
    if (pic.strip) for (let i = 0; i < 4; i += 1) pics.b.bar(c[i], c[(i + 1) % 4], 0.028, 0.034, pic.strip, w.plane.n);
    else pics.b.patch(c[3].map((v, i) => v - w.plane.n[i] * 0.012) as V3, c[2].map((v, i) => v - w.plane.n[i] * 0.012) as V3, c[1].map((v, i) => v - w.plane.n[i] * 0.012) as V3, c[0].map((v, i) => v - w.plane.n[i] * 0.012) as V3, 1, 1, rectTex(SW.mirrorFrame));
  }

  // ================================================================ doors
  const doors = part('doors');
  const solveS = (w: L.Wall, t: number, targetX: number, lo: number, hi: number): number => {
    const f = (s: number): number => L.project(L.onWall(w, s, t))[0] - targetX;
    const flo = f(lo);
    for (let i = 0; i < 40; i += 1) {
      const m = (lo + hi) / 2;
      if (f(m) * flo > 0) lo = m;
      else hi = m;
    }
    return (lo + hi) / 2;
  };
  // Panelled leaves in the measured door blues, brushed with the wall tile along each member; the casing and
  // every drawn line are the canvas's own paint.  Positions are unchanged: each painted door keeps its far jamb.
  const doorWood = new Builder();
  const DOOR_LINES: Rect[] = [SW.ink, [234, 40, 240, 320], [74, 60, 80, 290]];
  {
    const left = L.wall('left');
    const far = solveS(left, 1.3, 130, 0, left.length);
    panelDoor(doorWood, doors.b, {
      wall: left, s0: far - 1.0, s1: far, h: 1.98, rows: [{ t0: 0.16, t1: 1.06, cols: 1 }, { t0: 1.24, t1: 1.82, cols: 1 }],
      tint: lin([106, 134, 162], 1.03), knob: 0.08, casing: SW.jambL, lines: DOOR_LINES, knobPaint: SW.ink, seed: 1,
    });
    const right = L.wall('right');
    const farR = solveS(right, 1.1, 1552, 0, 4.2);
    panelDoor(doorWood, doors.b, {
      wall: right, s0: farR, s1: farR + 0.9, h: 1.95, rows: [{ t0: 0.14, t1: 0.74, cols: 1 }, { t0: 1.12, t1: 1.72, cols: 1 }],
      tint: lin([114, 132, 148], 1.05), knob: 0.085, casing: SW.jambR, lines: DOOR_LINES, knobPaint: SW.ink, seed: 2,
    });
    const rear = L.wall('rear');
    panelDoor(doorWood, doors.b, {
      wall: rear, s0: 1.72, s1: 2.57, h: 1.95, rows: [{ t0: 0.16, t1: 0.92, cols: 2 }, { t0: 1.12, t1: 1.78, cols: 1 }],
      tint: lin([106, 134, 162], 1.0), knob: 0.08, casing: SW.jambL, lines: DOOR_LINES, knobPaint: SW.pegRail, seed: 3,
    });
  }
  {
    const m = doorWood.mesh(plaster, 'doors:wood');
    m.receiveShadow = true;
    doors.g.add(m);
  }

  // ================================================================ bed
  const bed = part('bed');
  {
    const b = L.PX.bed;
    const { fl, fr, hl, hr } = L.BED;
    const flT = atZ(b.footLTop, fl[2]);
    const frT = atZ(b.footRTop, fr[2]);
    const hlT = atZ(b.headLTop, hl[2]);
    const hrT = atZ([b.headRTopX, b.headRTopY], hr[2]);
    const lengthways = norm(sub(hl, fl));
    const acrossBed = norm(sub(fr, fl));
    const postPaint = { face: SW.postFace, shaded: SW.postShade, ink: SW.postInk };
    for (const [foot, top, side] of [[fl, flT, -1], [fr, frT, 1], [hl, hlT, -1], [hr, hrT, 1]] as Array<[V3, V3, -1 | 1]>) {
      bedPost(bed.b, foot, top, 0.085, lengthways, acrossBed, side, postPaint);
    }
    mark('bedpost', bed.g, fl);

    const board = (bl: V3, br: V3, tr: V3, tl: V3, arch: number, tex: UVFn, backTex: UVFn, thick: V3): void => {
      const rise = (p: V3, u: number, v: number): V3 => [p[0], p[1] + arch * Math.pow(Math.sin(Math.PI * u), 1.1) * v, p[2]];
      bed.b.patch(bl, br, tr, tl, 14, 8, tex, rise);
      bed.b.patch(add(bl, thick), add(br, thick), add(tr, thick), add(tl, thick), 14, 8, backTex, rise);
      bed.b.patch(tl, tr, add(tr, thick), add(tl, thick), 14, 1, rectTex(SW.bedPost), (p, u) => rise(p, u, 1));
      // the drawn line along the arch, on the edge the canvas does not show
      const crest: V3[] = [];
      for (let i = 0; i <= 10; i += 1) crest.push(add(rise(mix(tl, tr, 0.03 + 0.094 * i), 0.03 + 0.094 * i, 1), add(thick, [0, -0.006, 0])));
      bed.b.line(crest, [0.008, 0.012, 0.007, 0.011, 0.009], SW.postInk, lengthways, 0.004);
    };
    // footboard: the painted panel itself, arch and lower rail included
    const pBL = atZ(b.panelBL, fl[2]);
    const pBR = atZ(b.panelBR, fr[2]);
    const pTR = atZ(b.panelTR, fr[2]);
    const pTL = atZ(b.panelTL, fl[2]);
    const archM = (b.arch * Math.abs(fl[2])) / L.CAL.F / Math.cos(L.PITCH);
    const footTex = quadTex([b.panelBL, b.panelBR, b.panelTR, b.panelTL]);
    footboard(bed.b, {
      bl: pBL, br: add(pBR, [0.055, 0, 0]), tr: add(pTR, [0.019, 0, 0]), tl: pTL, arch: archM,
      thick: mul(lengthways, 0.04), hint: lengthways,
      back: seen([1100, 520, 1400, 900]),
      edge: rectTex(SW.bedPost), crest: SW.postInk,
    });
    // headboard: same joinery, carried by its own posts
    const hBL = mix(hl, hlT, 0.3);
    const hBR = mix(hr, hrT, 0.3);
    const hTL = mix(hl, hlT, 0.9);
    const hTR = mix(hr, hrT, 0.9);
    board(hBL, hBR, hTR, hTL, 0.1, footTex, footTex, mul(lengthways, 0.04));

    // side rails
    const r0b = atZ(b.rail[0], fl[2]);
    const r1b = atZ(b.rail[1], hl[2]);
    const r1t = atZ(b.rail[2], hl[2]);
    const r0t = atZ(b.rail[3], fl[2]);
    const across = norm(sub(fr, fl));
    const inL = mul(across, 0.04);
    const railTex = quadTex(b.rail);
    bed.b.patch(r0b, r1b, r1t, r0t, 10, 2, seen());
    bed.b.patch(add(r0b, inL), add(r1b, inL), add(r1t, inL), add(r0t, inL), 10, 2, railTex);
    bed.b.patch(r0t, r1t, add(r1t, inL), add(r0t, inL), 10, 1, railTex);
    const q0b: V3 = [fr[0] - 0.02, r0b[1], fr[2]];
    const q1b: V3 = [hr[0] - 0.02, r1b[1], hr[2]];
    const q1t: V3 = [hr[0] - 0.04, r1t[1], hr[2]];
    const q0t: V3 = [fr[0] - 0.06, r0t[1], fr[2]];
    bed.b.patch(q0b, q1b, q1t, q0t, 10, 2, railTex);
    bed.b.patch(sub(q0b, inL), sub(q1b, inL), sub(q1t, inL), sub(q0t, inL), 10, 2, railTex);

    // bedding: level mattress lapping over the rails, red cover, turned-down sheet, two pillows against the headboard
    const bedding = new Builder([1, 1, 1]);
    makeBed(bedding, {
      railL: [r0t, r1t], railR: [q0t, q1t], lengthways, across, top: 0.62,
      headTop: mix(mix(hl, hlT, 0.86), mix(hr, hrT, 0.86), 0.5),
    });
    const m = bedding.mesh(toned, 'bed:bedding');
    m.castShadow = true;
    m.receiveShadow = true;
    bed.g.add(m);
  }

  // ================================================================ chairs
  const chair = (p: { g: THREE.Group; b: Builder }, data: { feet: Px[]; seat: Px[]; tops: Px[] }): V3[] => {
    // the same plan feet the collider uses, so model and footprint agree
    const far = data === L.PX.farChair;
    const F = far ? L.FAR_CHAIR : L.NEAR_CHAIR;
    const T = data.tops.map((x, i) => atZ(x, F[i][2]));
    let S: V3[];
    if (far) {
      // the seat's four measured corners, each at its own height: the legs bend into them
      S = data.seat.map((x, i) => atZ(x, F[i][2]));
    } else {
      // gently regularise the seat height: halve the spread about the mean
      const raw = data.seat.map((x, i) => atZ(x, F[i][2]));
      const yMean = (raw[0][1] + raw[1][1] + raw[2][1] + raw[3][1]) / 4;
      S = raw.map((s): V3 => [s[0], yMean + 0.5 * (s[1] - yMean), s[2]]);
    }
    chairFrame(p.b, F, S, T, SW.chair, SW.chairInk);
    // rush seat
    const mid = mul(add(add(S[0], S[1]), add(S[2], S[3])), 0.25);
    const E = S.map((s) => add(mid, mul(sub(s, mid), 1.07)));
    rushWeave(p.b, E, mid, SW.chairInk);
    const low = E.map((e) => add(e, [0, -0.05, 0]));
    p.b.patch(low[0], low[1], low[2], low[3], 1, 1, rectTex(SW.rush));
    for (let i = 0; i < 4; i += 1) {
      const j = (i + 1) % 4;
      // the rush rolls over each seat rail: a rounded edge, and the dark line the painter draws under it
      const outward = norm(cross(sub(E[j], E[i]), UP));
      const roll = (q: V3, u: number, v: number): V3 => add(q, add(mul(outward, 0.012 * Math.sin(Math.PI * v)), [0, -0.004 * Math.sin(Math.PI * u) * (1 - v), 0]));
      p.b.patch(low[i], low[j], E[j], E[i], 4, 3, rectTex(SW.rush), roll);
      const under = (t: number): V3 => add(mix(low[i], low[j], t), add(mul(outward, 0.003), [0, -0.004 * Math.sin(Math.PI * t), 0]));
      p.b.line([under(0.04), under(0.36), under(0.7), under(0.96)], [0.008, 0.012, 0.007], SW.chairInk, outward, 0.004);
    }
    return T;
  };
  // both chairs share one vertex-coloured wood, oiled once; their parts are collected so the finish loop can pick it
  const chairWood = paint.clone();
  chairWood.vertexColors = true;
  applyOil(chairWood, relief, 'wood');
  const chairParts = new Set<{ g: THREE.Group; b: Builder }>();
  const nearChair = part('near-chair');
  nearChair.b = new Builder([1, 1, 1]);
  chairParts.add(nearChair);
  chair(nearChair, L.PX.nearChair);
  const farChair = part('far-chair');
  farChair.b = new Builder([1, 1, 1]);
  chairParts.add(farChair);
  const farTops = chair(farChair, L.PX.farChair);
  mark('chair', farChair.g, farTops[1]);

  // ================================================================ washstand
  const stand = part('washstand');
  const pots = new Builder([1, 1, 1]);
  {
    const t = L.PX.table;
    const F = L.TABLE.feet; // FL, FR, BR, BL
    const top = L.TABLE.top; // left tip, front corner, right tip, far right
    const leanL = sub(atZ(t.legTopFL, F[0][2]), F[0]);
    const leanR = sub(atZ(t.legTopFR, F[1][2]), F[1]);
    const under = [top[1], top[2], top[3], top[0]]; // slab corner above each foot
    const legTop = F.map((f, i) => {
      const lean = i === 0 || i === 3 ? leanL : leanR;
      const h = under[i][1] - 0.035;
      return add(f, mul(lean, h / lean[1]));
    });
    for (let i = 0; i < 4; i += 1) stand.b.bar(F[i], legTop[i], 0.055, 0.055, SW.tableLeg);
    const apron = quadTex(t.apron);
    for (let i = 0; i < 4; i += 1) {
      const j = (i + 1) % 4;
      const drop = (p: V3, f: V3): V3 => mix(p, f, 0.2);
      stand.b.patch(drop(legTop[i], F[i]), drop(legTop[j], F[j]), legTop[j], legTop[i], 2, 1, i === 0 ? seen([352, 534, 553, 602]) : apron);
    }
    const slabLow = top.map((p) => add(p, [0, -0.035, 0]));
    // the top: three hand-painted planks, each its own patch across u over v = i/3..(i+1)/3, sampled from the clean amber wood
    // with a slightly different window per plank (no repeat); the joints are vertex-toned umber on the patch edges only
    const spot = (u: number, v: number): V3 => mix(mix(top[0], top[1], u), mix(top[3], top[2], u), v);
    const woodTop = new Builder([1, 1, 1]);
    for (let i = 0; i < 3; i += 1) {
      woodTop.patch(spot(0, i / 3), spot(1, i / 3), spot(1, (i + 1) / 3), spot(0, (i + 1) / 3), 18, 22, rectTex(PLANKS[i]), undefined, plankInk);
    }
    const topM = woodTop.mesh(toned, 'washstand:top');
    topM.castShadow = true;
    topM.receiveShadow = true;
    stand.g.add(topM);
    stand.b.patch(slabLow[0], slabLow[1], slabLow[2], slabLow[3], 1, 1, apron);
    for (let i = 0; i < 4; i += 1) {
      const j = (i + 1) % 4;
      stand.b.patch(slabLow[i], slabLow[j], top[j], top[i], 1, 1, rectTex(SW.tableLeg));
    }
    mark('washstand', stand.g, top[2]);

    // toilet things, each turned from its own painted patch, standing on the tabletop at its explicit spot(u, v)
    // metres per canvas pixel at a point: its depth along the painter's axis over the focal length
    const scale = (p: V3): number => ((p[1] - L.CAL.EYE) * Math.sin(L.PITCH) - p[2] * Math.cos(L.PITCH)) / L.CAL.F;
    // Profiles, feet, handle and pouring lip are measured on the canvas (pixels from each painted foot).
    // The pitcher stands on the thick floor of the basin, as painted: its belly shows above the near rim.
    const pot = (uv: [number, number], spec: Omit<PotSpec, 'base' | 'k' | 'axis'>, liftPx = 0): void => {
      const o = spot(uv[0], uv[1]);
      const e = L.project(o);
      // one canvas pixel straight up from the foot, at the foot's depth: the vessel's own upright
      const axis = mul(sub(atZ([e[0], e[1] - 100], o[2]), atZ(e, o[2])), 0.01);
      vessel(pots, { ...spec, base: add(o, mul(axis, liftPx)), k: scale(o), axis });
    };
    pot([0.167, 0.15], { // tall pale-green jug: foot, belly, waisted neck, flared mouth
      profile: [[0, 0], [19, 0], [28, 9], [33, 26], [32, 40], [25, 54], [17, 62], [15, 70], [16.5, 82], [20, 92], [21.5, 96]],
      valid: [279, 369, 343, 452], well: { wall: 2.2, floor: 8 }, lip: [0.7, 0.8, 0.96], shade: [0.34, 0.45, 0.5],
    });
    pot([0.58, 0.37], { // basin: a turned foot under a wide shallow bowl
      profile: [[0, 0], [19, 0], [22, 4], [38, 11], [54, 20], [63, 28], [66, 33]],
      valid: [336, 459, 462, 495], well: { wall: 3, floor: 15 }, lip: [0.74, 0.8, 0.96], shade: [0.7, 0.76, 0.9], seg: 32,
    });
    pot([0.58, 0.37], { // blue pitcher standing in the basin, pouring lip to the right, strap handle to the left
      profile: [[0, 0], [15, 0], [25, 6], [32, 16], [35, 28], [32, 40], [26, 51], [23, 60], [24, 70], [27.5, 79]],
      valid: [364, 386, 436, 459], well: { wall: 2.4, floor: 10 }, spout: { reach: 5, lift: 4, spread: 0.22 },
      handle: { path: [[24, 77], [32, 82], [41, 80], [46, 72], [48, 61], [46, 49], [41, 39], [33, 31], [26, 25]], wide: 9, thick: 6, valid: [342, 388, 370, 452] },
      lip: [0.7, 0.78, 0.98], shade: [0.3, 0.38, 0.6],
    }, 15);
    pot([0.86, 0.10], { // glass: a plain tumbler widening to a dark drawn rim
      profile: [[0, 0], [13, 0], [14, 3], [16.5, 20], [19, 37]],
      valid: [301, 453, 337, 497], well: { wall: 1.4, floor: 4 }, lip: [0.5, 0.56, 0.82], shade: [0.48, 0.55, 0.6], seg: 20,
    });
    pot([0.12, 0.71], { // two stoppered bottles: straight body, round shoulder, collared neck
      profile: [[0, 0], [9, 0], [9.5, 3], [9.5, 24], [7.5, 30], [4.2, 35], [3.6, 43], [6.2, 45], [6.2, 49], [3.6, 51], [4.2, 57], [3, 60.5], [0, 61]],
      valid: [469, 405, 486, 465], seg: 16,
    });
    pot([0.12, 0.826], {
      profile: [[0, 0], [13, 0], [14, 4], [14, 26], [10.5, 33], [5.6, 38], [5, 49], [7.4, 51], [7.4, 55], [5, 56.5], [6.4, 58], [6.4, 65], [0, 66.5]],
      valid: [492, 399, 518, 463], seg: 16,
    });
    // the brush case: honey-wood body, cream ochre lid, one dark ink break and six dark marks across the lid.
    // Its ends sit on the slab at their spots, so the bar follows the slope; the body is grounded at the slab.
    const bA = spot(0.8, 0.685);
    const bB = spot(0.7, 0.942);
    const across = norm(cross(norm(sub(bB, bA)), UP));
    const at = (t: number, h: number): V3 => add(mix(bA, bB, t), [0, h, 0]);
    const BODY_Y = 0.025; // half the 0.047 body height, plus the grounding lift
    const LID_Y = 0.0525; // on top of the body, centre of the 0.008 lid
    const body = stand.b;
    body.bar(at(0, BODY_Y), at(1, BODY_Y), 0.1, 0.047, HONEY, UP);
    const lid = new Builder([1.3, 1.17, 1.08]);
    lid.bar(at(0, LID_Y), at(1, LID_Y), 0.104, 0.008, HONEY, UP);
    const marks = stand.b;
    const mid = at(0.5, BODY_Y);
    marks.bar(sub(mid, mul(across, 0.052)), add(mid, mul(across, 0.052)), 0.0025, 0.047, SW.ink, UP);
    for (let k = 0; k < 6; k += 1) {
      const c = at(0.16 + 0.136 * k, LID_Y + 0.0044);
      marks.bar(sub(c, mul(across, 0.04)), add(c, mul(across, 0.04)), 0.0035, 0.001, SW.ink, UP);
    }
    const lidM = lid.mesh(toned, 'washstand:brush-case');
    lidM.castShadow = true;
    lidM.receiveShadow = true;
    stand.g.add(lidM);

    // soft contact shadows: a 6 by 6 gradient patch on each foot's spot, lifted just off the slab and clamped to the table
    const ts = new Builder();
    const flat: UVFn = (_p, u, v) => [u, v];
    const LIFT: V3 = [0, 0.0015, 0];
    for (const [u, v, r] of CONTACTS) {
      const u0 = Math.max(0, u - r);
      const u1 = Math.min(1, u + r);
      const v0 = Math.max(0, v - r);
      const v1 = Math.min(1, v + r);
      ts.patch(add(spot(u0, v0), LIFT), add(spot(u1, v0), LIFT), add(spot(u1, v1), LIFT), add(spot(u0, v1), LIFT), 6, 6, flat);
    }
    const shadows = ts.mesh(topShade, 'washstand:contact');
    shadows.renderOrder = 3;
    stand.g.add(shadows);
  }
  {
    const m = pots.mesh(glaze, 'washstand:ceramics');
    m.castShadow = true;
    m.receiveShadow = true;
    stand.g.add(m);
  }

  // ================================================================ entrance wall (imagined from the rear study)
  const entry = part('entrance-stool-pegs');
  {
    const c = L.STOOL.c;
    const r = L.STOOL.r;
    const h = 0.44;
    const corners: V3[] = [[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1]].map(([x, , z]) => [c[0] + x * r, 0, c[2] + z * r] as V3);
    const tops = corners.map((p) => [c[0] + (p[0] - c[0]) * 0.8, h, c[2] + (p[2] - c[2]) * 0.8] as V3);
    for (let i = 0; i < 4; i += 1) {
      const j = (i + 1) % 4;
      entry.b.bar(corners[i], tops[i], 0.042, 0.042, SW.chair);
      entry.b.bar(mix(corners[i], tops[i], 0.4), mix(corners[j], tops[j], 0.4), 0.022, 0.022, SW.chair, UP);
    }
    const seat = tops.map((p) => [c[0] + (p[0] - c[0]) * 1.25, h + 0.03, c[2] + (p[2] - c[2]) * 1.25] as V3);
    const low = seat.map((p) => add(p, [0, -0.05, 0]));
    entry.b.patch(seat[0], seat[1], seat[2], seat[3], 4, 4, rectTex(SW.rush), (p, u, v) => [p[0], p[1] + 0.02 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v), p[2]]);
    for (let i = 0; i < 4; i += 1) entry.b.patch(low[i], low[(i + 1) % 4], seat[(i + 1) % 4], seat[i], 1, 1, rectTex(SW.rush));
    const rear = L.wall('rear');
    entry.b.bar(L.onWall(rear, 0.35, 1.52, 0.022), L.onWall(rear, 1.25, 1.52, 0.022), 0.055, 0.03, SW.pegRail, rear.plane.n);
    for (const s of [0.5, 0.8, 1.1]) entry.b.bar(L.onWall(rear, s, 1.53, 0.03), L.onWall(rear, s, 1.555, 0.11), 0.026, 0.026, SW.pegRail);
    // a second shirt on the middle peg, cut from the same teal as the one by the bed
    garment(hanging, frame(L.onWall(rear, 0.8, 1.535, 0.07), rear.along, [0, 1, 0], rear.plane.n), CLOTH.teal, SHIRT);
  }

  // ================================================================ near walls beside the easel (imagined from the side studies)
  const beside = part('near-wall-prints-towel');
  {
    const hung = (w: L.Wall, sc: number, tc: number, wide: number, high: number, tilt: number, q: Px[]): void => {
      const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4;
      const cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
      const inset = q.map((p) => [cx + (p[0] - cx) * 0.9, cy + (p[1] - cy) * 0.9] as Px);
      const c = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, y]) => {
        const a = (x * wide) / 2;
        const u = (y * high) / 2;
        return L.onWall(w, sc + a * Math.cos(tilt) - u * Math.sin(tilt), tc + a * Math.sin(tilt) + u * Math.cos(tilt), 0.024);
      }); // TL, TR, BR, BL
      beside.b.patch(c[3], c[2], c[1], c[0], 2, 2, quadTex([inset[3], inset[2], inset[1], inset[0]]));
      for (let i = 0; i < 4; i += 1) beside.b.bar(c[i], c[(i + 1) % 4], 0.026, 0.03, SW.landFrame, w.plane.n);
      const nail = L.onWall(w, sc, tc + high / 2 + 0.16, 0.012);
      beside.b.bar(c[0], nail, 0.006, 0.006, SW.ink);
      beside.b.bar(c[1], nail, 0.006, 0.006, SW.ink);
    };
    // two modest prints on the right wall, between the right door and the entrance
    const right = L.wall('right');
    const zToS = (z: number): number => (z - right.a[2]) / right.along[2];
    hung(right, zToS(-0.45), 1.42, 0.44, 0.33, 0.05, [[1304, 265], [1438, 231], [1469, 338], [1338, 362]]);
    hung(right, zToS(0.55), 1.46, 0.3, 0.42, -0.04, [[1135, 231], [1200, 204], [1246, 335], [1181, 358]]);
    // a short towel on a nail on the left wall, the cloth of the one by the door
    const near = L.wall('leftNear');
    const s0 = (0.1 - near.a[2]) / near.along[2];
    const kt = 0.0021;
    beside.b.blob(TOWEL, (p, lift) => L.onWall(near, s0 + (p[0] - 205) * kt, 1.62 - (p[1] - 115) * kt, 0.012 + lift), 0.045);
    beside.b.bar(L.onWall(near, s0 - 22 * kt, 1.625, 0), L.onWall(near, s0 - 22 * kt, 1.625, 0.05), 0.014, 0.014, SW.mirrorFrame, UP);
    // and the straw hat and a jacket on two pegs further in, as on the rail by the bed
    beside.b.bar(L.onWall(near, s0 + 0.5, 1.56, 0.022), L.onWall(near, s0 + 1.05, 1.56, 0.022), 0.055, 0.03, SW.pegRail, near.plane.n);
    for (const ds of [0.63, 0.92]) {
      beside.b.bar(L.onWall(near, s0 + ds, 1.57, 0.03), L.onWall(near, s0 + ds, 1.595, 0.11), 0.026, 0.026, SW.pegRail);
    }
    const nearFrame = (ds: number, y: number, o: number): Frame => frame(L.onWall(near, s0 + ds, y, o), near.along, [0, 1, 0], near.plane.n);
    hat(hanging, nearFrame(0.63, 1.595, 0.10));
    garment(hanging, nearFrame(0.92, 1.585, 0.07), CLOTH.navy, JACKET);
  }

  // ================================================================ finish
  for (const p of parts) {
    if (p.b.empty) continue;
    const m = p.b.mesh(chairParts.has(p) ? chairWood : paint, p.g.name + ':paint');
    m.castShadow = p.g.name !== 'contours' && p.g.name !== 'doors';
    m.receiveShadow = p.g.name !== 'contours';
    p.g.add(m);
  }
  // all hung garments and hats as one root mesh in the toned oiled linen
  const hangingMesh = hanging.mesh(toned, 'hanging-clothes');
  hangingMesh.castShadow = true;
  hangingMesh.receiveShadow = true;
  root.add(hangingMesh);

  // broad, subdued natural shadows on the boards
  const shade = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.42, color: 0x2b2440, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const broad = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.2, color: 0x2b2440, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const sb = new Builder();
  const plain: UVFn = (_p, u, v) => [u, v];
  const pool = (poly: V3[], grow: number): void => {
    const m = mul(add(add(poly[0], poly[1]), add(poly[2], poly[3])), 0.25);
    const q = poly.map((p) => [m[0] + (p[0] - m[0]) * grow, 0.006, m[2] + (p[2] - m[2]) * grow] as V3);
    sb.patch(q[0], q[1], q[2], q[3], 1, 1, plain);
  };
  const stool = [[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1]].map(([x, , z]) => [L.STOOL.c[0] + x * L.STOOL.r, 0, L.STOOL.c[2] + z * L.STOOL.r] as V3);
  pool([L.BED.fl, L.BED.fr, L.BED.hr, L.BED.hl], 1.22);
  pool(L.NEAR_CHAIR, 2.0);
  pool(L.FAR_CHAIR, 2.0);
  pool(L.TABLE.feet, 1.9);
  pool(stool, 2.1);
  const pools = sb.mesh(broad, 'contact-shadows');
  pools.renderOrder = 2;
  root.add(pools);
  // tight, soft dark ellipses under each foot: one builder, lifted just above the boards with an offset against z-fighting
  const footShadows = new Builder();
  const foot = (f: V3, rx: number, rz: number): void => {
    const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => [f[0] + x * rx, 0.009, f[2] + z * rz] as V3);
    footShadows.patch(q[0], q[1], q[2], q[3], 1, 1, plain);
  };
  for (const f of L.TABLE.feet) foot(f, 0.07, 0.05);
  for (const f of [L.BED.fl, L.BED.fr, L.BED.hr, L.BED.hl]) foot(f, 0.1, 0.08);
  for (const f of L.NEAR_CHAIR) foot(f, 0.05, 0.05);
  for (const f of L.FAR_CHAIR) foot(f, 0.05, 0.05);
  for (const f of stool) foot(f, 0.05, 0.05);
  const feet = footShadows.mesh(shade, 'contact-feet');
  feet.renderOrder = 3;
  root.add(feet);

  // ================================================================ surface splats: depth-tested brush marks on the plaster, over the solid shell
  const splats = buildSplats({ painting: tex.painting, hole });
  root.add(splats.mesh);

  // ================================================================ light: soft, mostly ambient, a little from the window
  const hemi = new THREE.HemisphereLight(new THREE.Color(0.94, 0.97, 1.0), new THREE.Color(0.86, 0.86, 0.9), Math.PI * 0.838);
  root.add(hemi);
  const light = new THREE.DirectionalLight(new THREE.Color(1.0, 0.94, 0.8), Math.PI * 0.31);
  const from = mul(add(hole[2], hole[3]), 0.5);
  light.position.set(from[0], from[1] + 1.2, from[2] + 0.4);
  light.target.position.set(0.1, 0, -1.6);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  const cam = light.shadow.camera;
  cam.left = -3.6;
  cam.right = 3.6;
  cam.top = 3.6;
  cam.bottom = -3.6;
  cam.near = 0.3;
  cam.far = 10;
  light.shadow.bias = -0.0012;
  light.shadow.normalBias = 0.03;
  light.shadow.radius = 5;
  root.add(light, light.target);

  root.updateMatrixWorld(true);
  return { root, landmarks, materials: [paint, toned, glaze, plaster, boards, glow, shade, broad, topShade, splats.material, chairWood], textures: [shadowTex, relief], light, plan };
}

/** Vertex tone for a washstand plank: only its two edge rows (the joints and the front edge) go umber blue-black, some broken or heavier. */
function plankInk(_p: V3, u: number, v: number): V3 {
  if (v > 1e-3 && v < 1 - 1e-3) return [1, 1, 1];
  const j = 0.5 + 0.5 * Math.sin(u * 41.3 + (v < 0.5 ? 0 : 2.7));
  if (j < 0.22) return [1, 1, 1];
  const w = 0.4 + 0.45 * j;
  return [1 - w * 0.84, 1 - w * 0.86, 1 - w * 0.8];
}

function contactTexture(): THREE.DataTexture {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const dx = Math.abs(x + 0.5 - n / 2) / (n / 2);
      const dy = Math.abs(y + 0.5 - n / 2) / (n / 2);
      // elliptical falloff: soft fade from the centre to the edge
      const d = Math.hypot(dx, dy);
      const a = Math.max(0, 1 - d * d);
      const i = (y * n + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(255 * a * a);
    }
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
