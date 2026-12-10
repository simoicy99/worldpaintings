import * as THREE from 'three';
import { PAL, ROAD_Y, TILES, rgb } from './calib';
import { Geo, rng } from './geo';
import { type Block, type FaceOpt, type P2, type Seg, BLOCKS, edgeNormal, len, offsetPoly, sub } from './layout';
import { paintMaterial } from './paint';
import type { Textures } from './assets';

/**
 * Haussmann blocks as real volumes: shop storey with recessed glass and doors,
 * string courses, recessed windows, balcony slabs with iron rails, cornice,
 * slate mansard with dormers, party-wall chimney stacks with pots.
 * Colours are the canvas's own (sampled in tools/bake.py and by hand).
 */
const COL = {
  stoneShade: rgb([146, 148, 146]),
  course: rgb([182, 176, 160]),
  courseShade: rgb([128, 140, 150]),
  slate: rgb([124, 144, 164]),
  slateDark: rgb([104, 120, 136]),
  zinc: rgb([150, 158, 162]),
  chimney: rgb([128, 106, 108]),
  chimneyLit: rgb([150, 122, 112]),
  pot: rgb([150, 110, 92]),
  reveal: rgb([120, 122, 120]),
  sill: rgb([186, 180, 166]),
  awning: rgb([196, 186, 164]),
  awningStripe: rgb([168, 150, 132]),
  iron: rgb([44, 50, 54]),
  ledge: rgb([178, 170, 152]),
  base: rgb([112, 122, 116]),
  baseTop: rgb([176, 180, 172]),
};

interface ShopStyle {
  body: THREE.Color;
  plinth: THREE.Color;
  frame: THREE.Color;
  glassTint: THREE.Color;
  /** joinery of the door and window (the hero shop's is near-black green, as in the elevation study) */
  trim: THREE.Color;
}
const style = (body: number[], plinth: number[], frame: number[], tint: number[] = [255, 255, 255], trim: number[] = frame): ShopStyle => ({
  body: rgb(body),
  plinth: rgb(plinth),
  frame: rgb(frame),
  glassTint: rgb(tint),
  trim: rgb(trim),
});
/** 0 is the painter's own shop: oxide red over a deep green dado, measured on the canvas. */
const STYLES: ShopStyle[] = [
  style(PAL.red, PAL.green, [132, 88, 80], [255, 255, 255], [40, 52, 48]),
  style([58, 82, 76], [44, 64, 60], [40, 54, 52]), // bottle green
  style([186, 172, 148], [120, 112, 100], [108, 96, 84]), // cream timber
  style([96, 76, 62], [70, 56, 48], [60, 48, 42]), // brown
  style([70, 82, 92], [52, 62, 70], [44, 52, 60]), // blue-black
  style([96, 109, 116], [78, 92, 100], [70, 84, 94], [128, 142, 158]), // the wedge's blue-grey fronts
  style([87, 106, 122], [70, 88, 104], [62, 78, 92], [122, 138, 156]),
  style([112, 104, 84], [80, 78, 64], [70, 66, 54]), // olive
  style([126, 99, 90], [90, 74, 70], [84, 64, 60]), // the far orange-red front
];

class Face {
  readonly t: THREE.Vector3;
  readonly n: THREE.Vector3;
  readonly up = new THREE.Vector3(0, 1, 0);
  readonly L: number;
  private a: THREE.Vector3;
  constructor(a: P2, b: P2, n: P2) {
    this.a = new THREE.Vector3(a[0], 0, a[1]);
    this.L = len(sub(b, a));
    this.t = new THREE.Vector3(b[0] - a[0], 0, b[1] - a[1]).normalize();
    this.n = new THREE.Vector3(n[0], 0, n[1]);
  }
  p(u: number, y: number, out = 0): THREE.Vector3 {
    return new THREE.Vector3().copy(this.a).addScaledVector(this.t, u).addScaledVector(this.n, out).setY(y);
  }
}

interface Geos {
  wall: Geo;
  pane: Geo;
  glass: Geo;
  door: Geo;
  rail: Geo;
}

function shade(c: THREE.Color, k: number): THREE.Color {
  return c.clone().multiplyScalar(k);
}

/** Flat wall rectangle on the face plane. */
function wallRect(g: Geo, f: Face, u0: number, u1: number, y0: number, y1: number, c: THREE.Color, out = 0, cTop?: THREE.Color): void {
  if (u1 - u0 < 1e-3 || y1 - y0 < 1e-3) return;
  g.quad(f.p(u0, y0, out), f.p(u1, y0, out), f.p(u1, y1, out), f.p(u0, y1, out), c, f.n, undefined, cTop);
}
/** Box standing proud of the face. */
function proud(g: Geo, f: Face, u0: number, u1: number, y0: number, y1: number, depth: number, c: THREE.Color, out0 = 0, cTop?: THREE.Color): void {
  g.box(f.p(u0, y0, out0), f.t, f.up, f.n, u1 - u0, y1 - y0, depth, c, false, cTop);
}
/** Opening recessed into the wall: four reveals; returns nothing, the caller adds the pane. */
function reveals(g: Geo, f: Face, u0: number, u1: number, y0: number, y1: number, d: number, c: THREE.Color): void {
  const inward = f.n.clone().negate();
  g.quad(f.p(u0, y0), f.p(u0, y0, -d), f.p(u0, y1, -d), f.p(u0, y1), c, f.t);
  g.quad(f.p(u1, y0), f.p(u1, y0, -d), f.p(u1, y1, -d), f.p(u1, y1), c, f.t.clone().negate());
  g.quad(f.p(u0, y1), f.p(u1, y1), f.p(u1, y1, -d), f.p(u0, y1, -d), shade(c, 0.8), new THREE.Vector3(0, -1, 0));
  g.quad(f.p(u0, y0), f.p(u1, y0), f.p(u1, y0, -d), f.p(u0, y0, -d), shade(c, 1.15), f.up);
  void inward;
}

function groundRun(b: Block, f: Face, opt: FaceOpt, rand: () => number, groundTop: number): { u0: number; seg: Seg }[] {
  const out: { u0: number; seg: Seg }[] = [];
  const fixed = opt.ground ?? [];
  const fixedLen = fixed.reduce((s, q) => s + q.len, 0);
  // generic shops fill whatever the explicit run leaves
  const generic: Seg[] = [];
  let remain = f.L - fixedLen;
  let si = 0;
  void groundTop;
  while (remain > 1.2) {
    const st = b.shopStyles[si % b.shopStyles.length];
    si++;
    const bays = 2 + Math.floor(rand() * 2.99);
    const run: Seg[] = [{ kind: 'pier', len: 0.45, style: st }];
    const doorAt = Math.floor(rand() * bays);
    for (let i = 0; i < bays; i++) {
      if (i === doorAt) run.push({ kind: 'door', len: 1.25, style: st });
      else run.push({ kind: 'glass', len: 2.1 + rand() * 0.9, style: st });
      if (i < bays - 1) run.push({ kind: 'pier', len: 0.18, style: st });
    }
    run.push({ kind: 'pier', len: 0.45, style: st });
    const runLen = run.reduce((s, q) => s + q.len, 0);
    if (runLen > remain) {
      generic.push({ kind: 'pier', len: remain, style: st });
      remain = 0;
      break;
    }
    generic.push(...run);
    remain -= runLen;
  }
  if (remain > 0) generic.push({ kind: 'pier', len: remain, style: generic.length ? generic[generic.length - 1].style : b.shopStyles[0] });
  const seq = opt.fromEnd ? [...generic, ...[...fixed].reverse()] : [...fixed, ...generic];
  let u = 0;
  for (const seg of seq) {
    out.push({ u0: u, seg });
    u += seg.len;
  }
  return out;
}

function shopStorey(G: Geos, b: Block, f: Face, opt: FaceOpt, rand: () => number, top: number, lite: boolean): void {
  const hero = b.id === 'shop';
  const plinthH = hero ? 0.86 : 0.7; // the green dado's top edge sits on canvas row 803 at the corner
  const headH = hero ? 2.75 : 2.93; // the hero fascia moulding sits on canvas row 135 at the corner (3.2 m)
  const run = groundRun(b, f, opt, rand, top);
  const ledge = 0.32;
  for (const { u0, seg } of run) {
    const st = STYLES[seg.style];
    const u1 = u0 + seg.len;
    const isHero = hero && seg.style === 0;
    if (seg.kind === 'pier') {
      wallRect(G.wall, f, u0, u1, ROAD_Y, plinthH, st.plinth);
      wallRect(G.wall, f, u0, u1, plinthH, top - ledge, st.body);
      if (!lite && seg.len > 0.8) {
        // raised panel mouldings, as on the painter's red pier
        const w = 0.05;
        const y0 = plinthH + 0.12;
        const y1 = headH + 0.3;
        for (const [p0, p1] of seg.panels ?? [[0.14, seg.len - 0.14] as [number, number]]) {
          const a = u0 + p0;
          const b2 = u0 + p1;
          proud(G.wall, f, a, b2, y0, y0 + w, 0.025, st.frame);
          proud(G.wall, f, a, b2, y1 - w, y1, 0.025, st.frame);
          proud(G.wall, f, a, a + w, y0, y1, 0.025, st.frame);
          proud(G.wall, f, b2 - w, b2, y0, y1, 0.025, st.frame);
        }
      }
      if (!lite) proud(G.wall, f, u0, u1, plinthH - 0.03, plinthH + 0.03, 0.03, shade(st.body, 1.08));
    } else if (seg.kind === 'glass') {
      const d = lite ? 0 : 0.14;
      wallRect(G.wall, f, u0, u1, ROAD_Y, plinthH, st.plinth);
      wallRect(G.wall, f, u0, u1, headH, top - ledge, st.body);
      if (!lite) {
        reveals(G.wall, f, u0, u1, plinthH, headH, d, st.trim);
        proud(G.wall, f, u0, u1, plinthH - 0.04, plinthH + 0.03, 0.05, shade(st.plinth, 1.3));
        // glazing bars
        const bars = Math.max(1, Math.round(seg.len / 1.25)) ;
        for (let i = 1; i < bars; i++) {
          const ub = u0 + (seg.len * i) / bars;
          proud(G.wall, f, ub - 0.03, ub + 0.03, plinthH, headH, 0.05, st.trim, -d);
        }
        proud(G.wall, f, u0, u1, headH - 0.5, headH - 0.44, 0.05, st.trim, -d);
      }
      const flipU = rand() > 0.5 && !isHero;
      G.glass.quad(f.p(u0, plinthH, -d), f.p(u1, plinthH, -d), f.p(u1, headH, -d), f.p(u0, headH, -d), st.glassTint, f.n, flipU ? [1, 0, 0, 1] : [0, 0, 1, 1]);
      // some shops carry a cream awning (as in the left and rear studies)
      if (!isHero && !lite && b.paint === 0 && rand() > 0.6 && seg.len > 2.2) {
        const a0 = f.p(u0 - 0.1, headH + 0.25, 0.02);
        const a1 = f.p(u1 + 0.1, headH + 0.25, 0.02);
        const a2 = f.p(u1 + 0.1, headH - 0.55, 1.5);
        const a3 = f.p(u0 - 0.1, headH - 0.55, 1.5);
        G.wall.quad(a0, a1, a2, a3, COL.awning, new THREE.Vector3(0, 1, 0).addScaledVector(f.n, 0.5).normalize(), undefined, COL.awningStripe);
        G.wall.quad(a0, a1, a2, a3, shade(COL.awning, 0.7), new THREE.Vector3(0, -1, 0));
        G.wall.quad(a3, a2, f.p(u1 + 0.1, headH - 0.78, 1.5), f.p(u0 - 0.1, headH - 0.78, 1.5), COL.awningStripe, f.n);
      }
    } else {
      const d = lite ? 0 : 0.26;
      const fw = 0.14;
      wallRect(G.wall, f, u0, u0 + fw, ROAD_Y, headH, st.trim);
      wallRect(G.wall, f, u1 - fw, u1, ROAD_Y, headH, st.trim);
      wallRect(G.wall, f, u0, u1, headH, top - ledge, st.body);
      if (!lite) {
        reveals(G.wall, f, u0 + fw, u1 - fw, 0, headH, d, shade(st.trim, 0.8));
        proud(G.wall, f, u0 + fw, u1 - fw, -0.02, 0.05, 0.12, COL.ledge, -d); // worn stone threshold
      }
      G.door.quad(f.p(u0 + fw, 0.04, -d), f.p(u1 - fw, 0.04, -d), f.p(u1 - fw, headH, -d), f.p(u0 + fw, headH, -d), st.glassTint, f.n);
    }
    // fascia moulding (canvas: a dark line at 3.4 m on the red corner pier)
    if (!lite) proud(G.wall, f, u0, u1, headH + 0.42, headH + 0.52, 0.05, shade(st.body, 0.84));
  }
  if (hero && !lite) {
    // grey stone base course with a pale weathered top (canvas: (1428,1030)-(1552,1128))
    proud(G.wall, f, -0.035, f.L + 0.035, ROAD_Y, 0.196, 0.035, COL.base, 0, COL.baseTop);
  }
  // stone ledge that closes the shop storey
  proud(G.wall, f, -0.06, f.L + 0.06, top - ledge, top, lite ? 0.18 : 0.3, COL.ledge, 0, shade(COL.ledge, 1.08));
  if (!lite) {
    for (let u = 0.6; u < f.L - 0.3; u += 1.35) proud(G.wall, f, u, u + 0.2, top - ledge - 0.3, top - ledge, 0.22, shade(COL.ledge, 0.9));
  }
}

function upperFloors(G: Geos, b: Block, f: Face, opt: FaceOpt, rand: () => number, detail: 'full' | 'lite'): void {
  const stone = rgb(b.stone);
  const stoneLow = shade(stone, 0.95);
  const nb = Math.max(1, Math.floor((f.L - 0.8) / b.bay));
  const margin = (f.L - nb * b.bay) / 2;
  const winW = Math.min(1.18, b.bay * 0.46);
  const mid = f.p(f.L / 2, 0);
  for (let fi = 0; fi < b.floors.length - 1; fi++) {
    const y0 = b.floors[fi];
    const y1 = b.floors[fi + 1];
    const balcony = b.balconies.includes(y0);
    const sill = y0 + (balcony ? 0.12 : 0.42);
    const head = Math.min(y1 - 0.55, sill + 2.25);
    // bands above and below the openings
    wallRect(G.wall, f, 0, f.L, y0, sill, stoneLow, 0, stone);
    wallRect(G.wall, f, 0, f.L, head, y1, stone);
    let prev = 0;
    for (let i = 0; i < nb; i++) {
      const uc = margin + (i + 0.5) * b.bay;
      const u0 = uc - winW / 2;
      const u1 = uc + winW / 2;
      const blank = opt.blankStart !== undefined && uc < opt.blankStart;
      if (blank) continue;
      wallRect(G.wall, f, prev, u0, sill, head, stone);
      prev = u1;
      const here = f.p(uc, 0);
      const far = Math.hypot(here.x, here.z) > 105 || detail === 'lite';
      const variant = Math.floor(rand() * 4);
      const uv: [number, number, number, number] = [variant / 4 + 0.004, 0, (variant + 1) / 4 - 0.004, 1];
      if (far) {
        G.pane.quad(f.p(u0, sill, -0.02), f.p(u1, sill, -0.02), f.p(u1, head, -0.02), f.p(u0, head, -0.02), new THREE.Color(1, 1, 1), f.n, uv);
        wallRect(G.wall, f, u0, u1, sill, head, COL.reveal, -0.03);
      } else {
        const d = 0.24;
        reveals(G.wall, f, u0, u1, sill, head, d, COL.reveal);
        G.pane.quad(f.p(u0, sill, -d), f.p(u1, sill, -d), f.p(u1, head, -d), f.p(u0, head, -d), new THREE.Color(1, 1, 1), f.n, uv);
        // stone surround: lintel and jambs stand a little proud
        proud(G.wall, f, u0 - 0.14, u1 + 0.14, head, head + 0.16, 0.07, COL.sill);
        if (fi % 2 === 1) proud(G.wall, f, u0 - 0.2, u1 + 0.2, head + 0.16, head + 0.26, 0.13, COL.sill);
        if (!balcony) {
          proud(G.wall, f, u0 - 0.1, u1 + 0.1, sill - 0.1, sill, 0.1, COL.sill);
          // guard rail in front of the tall window
          G.rail.quad(f.p(u0, sill, 0.06), f.p(u1, sill, 0.06), f.p(u1, sill + 0.85, 0.06), f.p(u0, sill + 0.85, 0.06), COL.iron, f.n, [0, 0, winW / 1.1, 1]);
        }
      }
    }
    wallRect(G.wall, f, prev, f.L, sill, head, stone);
    // string course / balcony
    if (balcony) {
      const out = 0.62;
      proud(G.wall, f, -0.05, f.L + 0.05, y0 - 0.16, y0, out, COL.course, 0, shade(COL.course, 1.06));
      G.rail.quad(f.p(0, y0, out - 0.04), f.p(f.L, y0, out - 0.04), f.p(f.L, y0 + 0.95, out - 0.04), f.p(0, y0 + 0.95, out - 0.04), COL.iron, f.n, [0, 0, f.L / 1.1, 1]);
      if (detail === 'full') {
        for (let i = 0; i <= nb; i++) {
          const u = margin + i * b.bay;
          const here = f.p(u, 0);
          if (Math.hypot(here.x, here.z) > 80) continue;
          proud(G.wall, f, u - 0.11, u + 0.11, y0 - 0.56, y0 - 0.16, out * 0.72, shade(COL.course, 0.86));
        }
      }
    } else if (fi > 0) {
      proud(G.wall, f, -0.03, f.L + 0.03, y0 - 0.1, y0 + 0.08, 0.1, COL.course, 0, shade(COL.course, 1.05));
    }
  }
  void mid;
}

function roof(G: Geos, b: Block, rand: () => number): void {
  const H = b.floors[b.floors.length - 1];
  const inset = b.mansard * 0.42;
  const top = H + b.mansard;
  const inner = offsetPoly(b.poly, -inset);
  const outer = offsetPoly(b.poly, 0.12);
  const n = b.poly.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const opt = b.faces[i] ?? {};
    const en = edgeNormal(b.poly, i);
    const f = new Face(b.poly[i], b.poly[j], en);
    // cornice
    proud(G.wall, f, -0.3, f.L + 0.3, H - 0.42, H, 0.46, COL.course, 0, shade(COL.course, 1.08));
    proud(G.wall, f, -0.2, f.L + 0.2, H - 0.75, H - 0.42, 0.2, shade(COL.course, 0.84));
    // slate slope
    const a0 = new THREE.Vector3(outer[i][0], H, outer[i][1]);
    const a1 = new THREE.Vector3(outer[j][0], H, outer[j][1]);
    const b1 = new THREE.Vector3(inner[j][0], top, inner[j][1]);
    const b0 = new THREE.Vector3(inner[i][0], top, inner[i][1]);
    const sn = new THREE.Vector3(en[0], 0.45, en[1]).normalize();
    G.wall.quad(a0, a1, b1, b0, COL.slateDark, sn, undefined, COL.slate);
    if (opt.detail === 'flat') continue;
    const lite = opt.detail === 'lite';
    // dormers and party-wall chimney stacks
    const nb = Math.max(1, Math.floor((f.L - 0.8) / b.bay));
    const margin = (f.L - nb * b.bay) / 2;
    const slope = inset / b.mansard;
    for (let k = 0; k < nb; k++) {
      const uc = margin + (k + 0.5) * b.bay;
      const here = f.p(uc, 0);
      const dist = Math.hypot(here.x, here.z);
      if (!lite && dist < 120 && b.mansard > 2.2) {
        const w = 0.95;
        const y0 = H + 0.35;
        const y1 = H + Math.min(1.9, b.mansard - 0.5);
        const front = -(y0 - H) * slope + 0.05;
        const depth = (y1 - y0) * slope + 0.1;
        G.wall.box(f.p(uc - w / 2, y0, front - depth), f.t, f.up, f.n, w, y1 - y0, depth, COL.sill, true, COL.zinc);
        const variant = Math.floor(rand() * 4);
        G.pane.quad(f.p(uc - w / 2 + 0.1, y0 + 0.1, front + 0.012), f.p(uc + w / 2 - 0.1, y0 + 0.1, front + 0.012), f.p(uc + w / 2 - 0.1, y1 - 0.12, front + 0.012), f.p(uc - w / 2 + 0.1, y1 - 0.12, front + 0.012), new THREE.Color(1, 1, 1), f.n, [variant / 4 + 0.004, 0.3, (variant + 1) / 4 - 0.004, 1]);
      }
      // a stack every fifth bay gives the stepped skyline of the canvas
      if (k % 5 === 2) {
        const cw = 0.55;
        const cy0 = H + 0.2;
        const cy1 = top + 1.25 + rand() * 0.35;
        const back = -inset - 2.6;
        G.wall.box(f.p(uc - cw / 2, cy0, back), f.t, f.up, f.n, cw, cy1 - cy0, 2.9, COL.chimney, true, COL.chimneyLit);
        if (dist < 150) {
          for (let q = 0; q < 4; q++) {
            G.wall.box(f.p(uc - 0.11, cy1, back + 0.3 + q * 0.62), f.t, f.up, f.n, 0.22, 0.42, 0.22, COL.pot, true);
          }
        }
      }
    }
  }
  G.wall.polygon(inner, top, COL.zinc);
}

export interface BuiltBlocks {
  group: THREE.Group;
  materials: THREE.Material[];
}

export function buildBlocks(tex: Textures): BuiltBlocks {
  const group = new THREE.Group();
  group.name = 'blocks';
  const materials: THREE.Material[] = [];
  const plate = tex.plate_build;
  const box = TILES.build.box;

  for (const b of BLOCKS) {
    const rand = rng(b.seed * 7919 + 13);
    const G: Geos = { wall: new Geo(), pane: new Geo(), glass: new Geo(), door: new Geo(), rail: new Geo() };
    const n = b.poly.length;
    const top = b.floors[0];
    const H = b.floors[b.floors.length - 1];
    const stone = rgb(b.stone);
    for (let i = 0; i < n; i++) {
      const opt = b.faces[i] ?? {};
      const f = new Face(b.poly[i], b.poly[(i + 1) % n], edgeNormal(b.poly, i));
      if (opt.detail === 'flat') {
        wallRect(G.wall, f, 0, f.L, ROAD_Y, H, shade(stone, 0.9), 0, stone);
        continue;
      }
      const lite = opt.detail === 'lite';
      shopStorey(G, b, f, opt, rand, top, lite);
      upperFloors(G, b, f, opt, rand, lite ? 'lite' : 'full');
    }
    roof(G, b, rand);

    const painted = b.paint > 0;
    const common = { tex, plate: painted ? plate : undefined, box, win: b.win, feather: 4, plateAlpha: true, strength: b.paint, mode: 'front' as const, light: 0.5, norm: 0.95 };
    const add = (geo: Geo, mat: THREE.Material, name: string, shadow: boolean): void => {
      if (geo.vertexCount === 0) return;
      const mesh = new THREE.Mesh(geo.build(), mat);
      mesh.name = b.id + ':' + name;
      mesh.receiveShadow = shadow;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    };
    const wallMat = paintMaterial({ ...common, vertexColors: true, brush: 0.2, brushScale: 0.33 });
    const paneMat = paintMaterial({ ...common, map: tex.windows, vertexColors: true, brush: 0.08 });
    const glassMat = paintMaterial({ ...common, map: tex.shop_glass, vertexColors: true, brush: 0.05 });
    const doorMat = paintMaterial({ ...common, map: tex.shop_door, vertexColors: true, brush: 0.05 });
    const railMat = paintMaterial({ ...common, strength: b.paint * 0.8, vertexColors: true, alphaMap: tex.rail, alphaTest: 0.5, side: THREE.DoubleSide, brush: 0 });
    materials.push(wallMat, paneMat, glassMat, doorMat, railMat);
    add(G.wall, wallMat, 'wall', b.id === 'shop');
    add(G.pane, paneMat, 'panes', false);
    add(G.glass, glassMat, 'glass', false);
    add(G.door, doorMat, 'doors', false);
    add(G.rail, railMat, 'rails', false);
  }
  return { group, materials };
}
