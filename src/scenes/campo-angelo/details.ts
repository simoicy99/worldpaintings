import { CP, EYE, SP, TANH, rowY } from './cam';
import { Mason, Wall, archLine, type ArchKind, type P3 } from './mason';

type XZ = [number, number];

/** Wall coordinates (s along, y up) of picture point (u, v) on the wall's face. */
export function pick(w: Wall, u: number, v: number): [number, number] {
  const K = (2 * u - 1) * TANH;
  const da = -w.a[1];
  const dd = -(w.b[1] - w.a[1]);
  const dx = w.b[0] - w.a[0];
  const t = (K * (da * CP - EYE * SP) - w.a[0]) / (dx - K * dd * CP);
  return [t * w.len, rowY(v, da + dd * t)];
}

export interface WindowStyle {
  kind: ArchKind;
  /** stone surround colour */
  frame: string;
  /** dark glazing panel; omit on painted walls, where the paint is the glass */
  pane?: string;
  shutters?: string;
  sill?: boolean;
  /** lintel hood over the head */
  hood?: boolean;
  /** surround width and projection */
  fw?: number;
  proud?: number;
  /** arch rise; defaults from the width */
  rise?: number;
  grille?: string;
  paint?: boolean;
}

/** Opening from s0..s1, sill y0, head ya, dressed with a real projecting surround. */
export function windowOn(m: Mason, key: string, w: Wall, s0: number, s1: number, y0: number, ya: number, st: WindowStyle): void {
  const fw = st.fw ?? 0.14;
  const proud = st.proud ?? 0.1;
  const paint = st.paint ?? true;
  const width = s1 - s0;
  const rise = st.kind === 'flat' ? 0 : Math.min(ya - y0 - 0.2, st.rise ?? (st.kind === 'round' ? width / 2 : width * 0.9));
  const line = archLine(s0, s1, y0, ya - rise, ya, st.kind);
  if (st.pane) w.panel(m, key, line, 0.025, st.pane, paint);
  w.band(m, key, line, fw, 0, proud, st.frame, paint);
  if (st.sill !== false) w.slab(m, key, s0 - fw * 1.4, s1 + fw * 1.4, y0 - 0.14, y0, 0, proud + 0.1, st.frame, paint);
  if (st.hood) w.slab(m, key, s0 - fw * 1.6, s1 + fw * 1.6, ya + fw * 0.6, ya + fw * 0.6 + 0.13, 0, proud + 0.14, st.frame, paint);
  if (st.grille) {
    const n = Math.max(2, Math.round(width / 0.22));
    for (let i = 1; i < n; i++) {
      const s = s0 + (width * i) / n;
      w.slab(m, key, s - 0.015, s + 0.015, y0, ya - rise, 0.03, 0.06, st.grille, paint);
    }
    const rows = Math.max(2, Math.round((ya - rise - y0) / 0.3));
    for (let j = 1; j < rows; j++) {
      const y = y0 + ((ya - rise - y0) * j) / rows;
      w.slab(m, key, s0, s1, y - 0.015, y + 0.015, 0.03, 0.06, st.grille, paint);
    }
  }
  if (st.shutters) {
    const sw = width / 2;
    const top = ya - rise * 0.5;
    // folded back against the wall, each leaf with three ledges
    for (const [a, b] of [
      [s0 - fw - sw, s0 - fw],
      [s1 + fw, s1 + fw + sw],
    ]) {
      w.slab(m, key, a, b, y0, top, 0.02, 0.07, st.shutters, paint);
      for (const f of [0.12, 0.5, 0.88]) w.slab(m, key, a + 0.03, b - 0.03, y0 + (top - y0) * f - 0.04, y0 + (top - y0) * f + 0.04, 0.07, 0.095, st.shutters, paint);
    }
  }
}

/** Stone balcony on brackets with a railing of turned balusters on its three free sides. */
export function balcony(m: Mason, key: string, w: Wall, s0: number, s1: number, y: number, reach: number, color: string, paint = true, h = 0.95): void {
  w.slab(m, key, s0, s1, y - 0.16, y, 0, reach, color, paint);
  const nb = Math.max(2, Math.round((s1 - s0) / 1.3) + 1);
  for (let i = 0; i < nb; i++) {
    const s = s0 + 0.12 + ((s1 - s0 - 0.24) * i) / (nb - 1);
    // scrolled bracket: two stepped blocks
    w.slab(m, key, s - 0.09, s + 0.09, y - 0.42, y - 0.16, 0, reach * 0.8, color, paint);
    w.slab(m, key, s - 0.07, s + 0.07, y - 0.68, y - 0.42, 0, reach * 0.42, color, paint);
  }
  // rail and plinth
  const rail = (a: number, b: number, o0: number, o1: number) => {
    w.slab(m, key, a, b, y + h - 0.1, y + h, o0, o1, color, paint);
    w.slab(m, key, a, b, y, y + 0.08, o0, o1, color, paint);
  };
  rail(s0, s1, reach - 0.16, reach);
  rail(s0, s0 + 0.16, 0, reach);
  rail(s1 - 0.16, s1, 0, reach);
  const baluster = (s: number, o: number) => {
    w.slab(m, key, s - 0.035, s + 0.035, y + 0.08, y + h - 0.1, o - 0.035, o + 0.035, color, paint);
    w.slab(m, key, s - 0.06, s + 0.06, y + 0.2, y + 0.42, o - 0.06, o + 0.06, color, paint);
  };
  const n = Math.max(3, Math.round((s1 - s0) / 0.24));
  for (let i = 0; i <= n; i++) baluster(s0 + 0.08 + ((s1 - s0 - 0.16) * i) / n, reach - 0.08);
  const ns = Math.max(1, Math.round(reach / 0.26));
  for (let i = 1; i < ns; i++) {
    baluster(s0 + 0.08, (reach * i) / ns);
    baluster(s1 - 0.08, (reach * i) / ns);
  }
  for (const s of [s0 + 0.08, s1 - 0.08]) w.slab(m, key, s - 0.09, s + 0.09, y, y + h + 0.04, reach - 0.17, reach + 0.01, color, paint);
}

/** Eaves cornice with a row of dentil blocks under it. */
export function cornice(m: Mason, key: string, w: Wall, y: number, reach: number, color: string, paint = true, s0 = -reach, s1 = w.len + reach): void {
  w.slab(m, key, s0, s1, y - 0.16, y, 0, reach, color, paint);
  w.slab(m, key, s0 + 0.05, s1 - 0.05, y - 0.3, y - 0.16, 0, reach * 0.55, color, paint);
  const n = Math.max(2, Math.round((s1 - s0) / 0.55));
  for (let i = 0; i < n; i++) {
    const s = s0 + ((s1 - s0) * (i + 0.5)) / n;
    w.slab(m, key, s - 0.09, s + 0.09, y - 0.42, y - 0.16, 0, reach * 0.8, color, paint);
  }
}

/** Alternating corner stones at one end of a wall. */
export function quoins(m: Mason, key: string, w: Wall, s: number, dir: 1 | -1, y0: number, y1: number, color: string, paint = true): void {
  let long = true;
  for (let y = y0; y < y1 - 0.2; y += 0.42) {
    const l = long ? 0.62 : 0.4;
    w.slab(m, key, dir > 0 ? s : s - l, dir > 0 ? s + l : s, y, Math.min(y1, y + 0.38), 0, 0.05, color, paint);
    long = !long;
  }
}

const mid = (a: XZ, b: XZ, t = 0.5): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/**
 * Tiled roof over a four-cornered footprint (in order round the building).
 * The ridge follows the longer axis; `hip` 1 slopes both ends, 0 leaves gables.
 * `ribs` adds raised courses of tile down the slopes.
 */
export function roof(m: Mason, key: string, f: XZ[], yEave: number, rise: number, over: number, color: string, hip = 1, paint = true, ribs = 0, gable = color): void {
  const cx = (f[0][0] + f[1][0] + f[2][0] + f[3][0]) / 4;
  const cz = (f[0][1] + f[1][1] + f[2][1] + f[3][1]) / 4;
  const grow = (p: XZ): XZ => {
    const dx = p[0] - cx;
    const dz = p[1] - cz;
    const l = Math.hypot(dx, dz) || 1;
    return [p[0] + (dx / l) * over * 1.3, p[1] + (dz / l) * over * 1.3];
  };
  let p = f.map(grow);
  const l01 = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]);
  const l12 = Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]);
  if (l12 > l01) p = [p[1], p[2], p[3], p[0]];
  const long = Math.max(l01, l12);
  const short = Math.min(l01, l12);
  const inset = Math.min(0.45, (hip * short * 0.5) / long);
  const e0 = mid(p[0], p[3]);
  const e1 = mid(p[1], p[2]);
  const r0 = mid(e0, e1, inset);
  const r1 = mid(e0, e1, 1 - inset);
  const yR = yEave + rise;
  const up = (q: XZ, y: number): P3 => [q[0], y, q[1]];
  const inside: P3 = [cx, yEave - 1, cz];
  const R0 = up(r0, yR);
  const R1 = up(r1, yR);
  m.quad(key, up(p[0], yEave), up(p[1], yEave), R1, R0, color, inside, paint);
  m.quad(key, up(p[2], yEave), up(p[3], yEave), R0, R1, color, inside, paint);
  m.tri(key, up(p[1], yEave), up(p[2], yEave), R1, hip > 0 ? color : gable, inside, paint);
  m.tri(key, up(p[3], yEave), up(p[0], yEave), R0, hip > 0 ? color : gable, inside, paint);
  // soffit closes the roof from below
  m.quad(key, up(p[0], yEave), up(p[1], yEave), up(p[2], yEave), up(p[3], yEave), color, [cx, yEave + 1, cz], false);
  // ridge roll
  m.beam(key, [R0[0], yR + 0.04, R0[2]], [R1[0], yR + 0.04, R1[2]], 0.22, color, paint);
  if (ribs > 0) {
    const course = (a: P3, b: P3, c: P3, d: P3) => {
      const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / ribs));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const lo: P3 = [a[0] + (b[0] - a[0]) * t, a[1] + 0.03, a[2] + (b[2] - a[2]) * t];
        const hi: P3 = [d[0] + (c[0] - d[0]) * t, d[1] + 0.03, d[2] + (c[2] - d[2]) * t];
        m.beam(key, lo, hi, 0.11, color, paint);
      }
    };
    course(up(p[0], yEave), up(p[1], yEave), R1, R0);
    course(up(p[2], yEave), up(p[3], yEave), R0, R1);
  }
}

/** Venetian chimney: square shaft, flared funnel and cap. */
export function chimney(m: Mason, key: string, x: number, z: number, y0: number, h: number, shaft: string, top: string, paint = true): void {
  m.box(key, [x, y0 + h * 0.3, z], [0.5, h * 0.6, 0.5], shaft, 0, paint);
  m.box(key, [x, y0 + h * 0.6, z], [0.66, 0.1, 0.66], shaft, 0, paint);
  m.drum(key, [x, y0 + h * 0.62, z], 0.24, 0.62, h * 0.3, 10, top, 0, paint);
  m.drum(key, [x, y0 + h * 0.92, z], 0.68, 0.5, h * 0.08, 10, top, 0, paint);
}

export interface HouseSpec {
  /** front wall, left to right as seen from outside */
  a: XZ;
  b: XZ;
  /** how far the body runs back from the front wall */
  depth: number;
  height: number;
  floors: number;
  /** window bay spacing along the front */
  bay: number;
  wall: string;
  stone: string;
  shutter: string;
  tile: string;
  kind?: ArchKind;
  /** ground floor: doors every n-th bay, otherwise grated windows */
  doorEvery?: number;
  balconyAt?: [number, number][];
  chimneys?: number;
  /** leave the ground floor of the front to the caller (shop fronts) */
  openGround?: boolean;
  /** walls (0 front, 1 right, 2 back, 3 left) that are never seen: built without openings */
  blind?: number[];
  /** leave an opening to the caller: (wall index, floor, bay) */
  skip?: (wall: number, floor: number, bay: number) => boolean;
}

/** A complete inferred house: four dressed walls, cornice, tiled hip roof and chimneys. Returns its four walls. */
export function house(m: Mason, key: string, h: HouseSpec): Wall[] {
  const front = new Wall(h.a, h.b);
  const back0: XZ = [h.b[0] - front.nx * h.depth, h.b[1] - front.nz * h.depth];
  const back1: XZ = [h.a[0] - front.nx * h.depth, h.a[1] - front.nz * h.depth];
  const walls = [front, new Wall(h.b, back0), new Wall(back0, back1), new Wall(back1, h.a)];
  const f: XZ[] = [h.a, h.b, back0, back1];
  const y = (q: XZ, yy: number): P3 => [q[0], yy, q[1]];
  m.hexa(key, [y(f[0], 0), y(f[1], 0), y(f[2], 0), y(f[3], 0), y(f[0], h.height), y(f[1], h.height), y(f[2], h.height), y(f[3], h.height)], h.wall, false);
  const fh = (h.height - 0.6) / h.floors;
  walls.forEach((w, wi) => {
    cornice(m, key, w, h.height, 0.45, h.stone, false);
    w.slab(m, key, 0, w.len, 0, 0.45, 0, 0.06, h.stone, false);
    for (let fl = 1; fl < h.floors; fl++) w.slab(m, key, 0, w.len, fl * fh - 0.08, fl * fh + 0.06, 0, 0.07, h.stone, false);
    if (h.blind?.includes(wi)) return;
    const n = Math.max(1, Math.floor((w.len - 1.2) / (wi % 2 === 0 ? h.bay : h.bay * 1.5)));
    const step = w.len / n;
    for (let i = 0; i < n; i++) {
      const s = step * (i + 0.5);
      for (let fl = 0; fl < h.floors; fl++) {
        const y0 = fl * fh;
        if (h.skip?.(wi, fl, i)) continue;
        if (fl === 0) {
          if (wi === 0 && h.openGround) continue;
          if (h.doorEvery && i % h.doorEvery === (wi === 0 ? 1 : 0) % h.doorEvery) {
            windowOn(m, key, w, s - 0.62, s + 0.62, 0.08, Math.min(fh - 0.5, 2.7), { kind: 'round', frame: h.stone, pane: '#2b2118', sill: false, fw: 0.2, paint: false });
            w.slab(m, key, s - 0.75, s + 0.75, 0, 0.14, 0, 0.5, h.stone, false);
          } else {
            windowOn(m, key, w, s - 0.42, s + 0.42, 1.25, Math.min(fh - 0.6, 2.3), { kind: 'flat', frame: h.stone, pane: '#1f1b17', grille: '#2a2622', paint: false });
          }
          continue;
        }
        const top = fl === h.floors - 1 && h.floors > 2;
        const kind = top ? 'flat' : (h.kind ?? 'round');
        const wy0 = y0 + (top ? 0.95 : 0.75);
        const wy1 = y0 + (top ? fh - 0.55 : fh - 0.45);
        const hasBalcony = wi === 0 && h.balconyAt?.some(([bf, bi]) => bf === fl && bi === i);
        windowOn(m, key, w, s - 0.48, s + 0.48, hasBalcony ? y0 + 0.12 : wy0, wy1, {
          kind,
          frame: h.stone,
          pane: '#26221d',
          shutters: (i + fl + wi) % 4 === 3 ? undefined : h.shutter,
          sill: !hasBalcony,
          hood: !top && kind === 'flat',
          paint: false,
        });
        if (hasBalcony) balcony(m, key, w, s - 1.05, s + 1.05, y0 + 0.1, 0.7, h.stone, false);
      }
    }
  });
  roof(m, key, f, h.height, Math.min(2.6, h.depth * 0.22), 0.5, h.tile, 1, false, 0.55);
  const nc = h.chimneys ?? 1;
  for (let i = 0; i < nc; i++) {
    const t = (i + 0.5) / nc;
    const p = mid(mid(f[0], f[1], t), mid(f[3], f[2], t), 0.3 + 0.35 * (i % 2));
    chimney(m, key, p[0], p[1], h.height + 0.5, 2.4, h.wall, h.stone, false);
  }
  return walls;
}
