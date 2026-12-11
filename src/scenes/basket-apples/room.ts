import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { convexHull, inside } from '../../atelier/relief';
import { appleInto } from './fruit';
import { addMesh, col, DepthPass, Eye, fbm, Geo, hash, paintedMaterial, plainMaterial, smooth, type Sampler, type UV } from './paint';
import { blockCircle, blockPoly, EDGE, LEVEL, ROOM } from './plan';
import { APRON_LEFT, APRON_RIGHT, BASKET, BLOCK, BOTTLE, HEAP } from './trace';

type P2 = [number, number];

const OAK = col('#8a6a42');
const OAK_LIGHT = col('#b28d5c');
const OAK_DARK = col('#5a4129');

function woodAt(x: number, y: number, z: number, along: 'x' | 'z' | 'y', tint = 0): THREE.Color {
  const g = along === 'x' ? fbm(x * 1.2, y * 24 + z * 24) : along === 'z' ? fbm(z * 1.2, y * 24 + x * 24) : fbm(y * 1.2, x * 24 + z * 24);
  return OAK.clone().lerp(OAK_LIGHT, 0.2 + 0.5 * g + tint).lerp(OAK_DARK, 0.15 * (1 - g));
}

/** Upright prism: plan polygon (x, z) between heights y0 and y1, top and sides. */
function prism(geo: Geo, poly: P2[], y0: number, y1: number, colour: (x: number, y: number, z: number, top: boolean) => THREE.Color): void {
  const tris = THREE.ShapeUtils.triangulateShape(poly.map(([x, z]) => new THREE.Vector2(x, z)), []);
  const base = geo.count;
  for (const [x, z] of poly) geo.vert([x, y1, z], colour(x, y1, z, true));
  const ccw = THREE.ShapeUtils.isClockWise(poly.map(([x, z]) => new THREE.Vector2(x, z)));
  for (const [p, q, r] of tris) {
    // up-facing: in (x, z) a clockwise polygon is counter-clockwise seen from above
    if (ccw) geo.tri(base + p, base + q, base + r);
    else geo.tri(base + p, base + r, base + q);
  }
  for (let k = 0; k < poly.length; k++) {
    const [ax, az] = poly[k];
    const [bx, bz] = poly[(k + 1) % poly.length];
    const v0 = geo.vert([ax, y1, az], colour(ax, y1, az, false));
    const v1 = geo.vert([bx, y1, bz], colour(bx, y1, bz, false));
    const v2 = geo.vert([bx, y0, bz], colour(bx, y0, bz, false));
    const v3 = geo.vert([ax, y0, az], colour(ax, y0, az, false));
    if (ccw) geo.quad(v0, v3, v2, v1);
    else geo.quad(v0, v1, v2, v3);
  }
}

/** Sloped board between two plan points with top heights, thickness t. */
function slopedBoard(geo: Geo, x0: number, x1: number, z0: number, z1: number, top0: number, top1: number, t: number, tint: number): void {
  const c = (x: number, y: number, z: number) => woodAt(x, y, z, 'z', tint);
  const v = (x: number, z: number, y: number) => geo.vert([x, y, z], c(x, y, z));
  // top
  const a = v(x0, z0, top0);
  const b = v(x1, z0, top0);
  const d = v(x1, z1, top1);
  const e = v(x0, z1, top1);
  geo.quad(a, e, d, b);
  // sides
  for (const x of [x0, x1]) {
    const p = v(x, z0, top0);
    const q = v(x, z1, top1);
    const r = v(x, z1, top1 - t);
    const s = v(x, z0, top0 - t);
    if (x === x0) geo.quad(p, s, r, q);
    else geo.quad(p, q, r, s);
  }
}

export function buildRoom(a: AtelierContext, eye: Eye, depth: DepthPass, sample: Sampler): void {
  const room = a.group('room');
  const wood = plainMaterial(a, { roughness: 0.85 });

  /* ----- the painter's ledge: its moulded front board, below the canvas ----- */
  const ledge = new Geo();
  prism(ledge, [[-2.4, EDGE.ledgeFace], [2.4, EDGE.ledgeFace], [2.4, -1.1], [-2.4, -1.1]], LEVEL.trough, -0.004, (x, y, z) => woodAt(x, y, z, 'x'));
  addMesh(room, 'ledge:front-board', ledge.build(), wood);
  a.limb('ledge:nosing', [-2.4, -0.035, EDGE.ledgeFace - 0.01], [2.4, -0.035, EDGE.ledgeFace - 0.01], 0.04, 0.04, '#6e5134', room);

  /* ----- the table's broken front: two apron boards and the jog between them (painted) ----- */
  const apronL = paintedMaterial(a, 'apron-left', APRON_LEFT, 6.5, '#b8925a', { roughness: 0.9 });
  const apronR = paintedMaterial(a, 'apron-right', APRON_RIGHT, 6.5, '#b8925a', { roughness: 0.9 });
  const top = LEVEL.table - 0.003;
  const gl = new Geo();
  prism(
    gl,
    [[-2.4, EDGE.leftFace], [EDGE.splitFace, EDGE.leftFace], [EDGE.splitFace, -3.27], [0.0, -3.27], [0.0, -2.9], [-2.4, -2.9]],
    LEVEL.trough,
    top,
    (x, y, z, up) => woodAt(x, y, z, up ? 'z' : 'x', up ? 0.1 : 0.2),
  );
  depth.add(addMesh(room, 'table:apron-left', gl.build(), apronL));
  const gr = new Geo();
  prism(gr, [[EDGE.splitFace, EDGE.rightFace], [2.4, EDGE.rightFace], [2.4, -3.4], [EDGE.splitFace, -3.4]], LEVEL.trough, top, (x, y, z, up) =>
    woodAt(x, y, z, up ? 'z' : 'x', up ? 0.1 : 0.2),
  );
  depth.add(addMesh(room, 'table:apron-right', gr.build(), apronR));

  /* ----- the ramps: boards from the ledge ends down onto the table, with side rails ----- */
  for (const side of [-1, 1] as const) {
    const zEnd = side < 0 ? EDGE.leftRaw : EDGE.rightRaw;
    const rampY = (z: number) => (z >= EDGE.rampTop ? 0 : z <= zEnd ? LEVEL.table : (LEVEL.table * (EDGE.rampTop - z)) / (EDGE.rampTop - zEnd));
    // stringer rail between the ramp and the trough
    const sx0 = side * 2.09;
    const sx1 = side * 2.4;
    const prof: P2[] = [];
    const steps = 16;
    for (let k = 0; k <= steps; k++) {
      const z = EDGE.rampTop + ((zEnd - 0.05 - EDGE.rampTop) * k) / steps;
      prof.push([z, z > EDGE.ledgeRaw ? 0 : rampY(z) + 0.12]);
    }
    const st = new Geo();
    const xa = Math.min(sx0, sx1);
    const xb = Math.max(sx0, sx1);
    for (let k = 0; k + 1 < prof.length; k++) {
      const [za, ya] = prof[k];
      const [zb, yb] = prof[k + 1];
      const c = (x: number, y: number, z: number) => woodAt(x, y, z, 'z', -0.05);
      const v = (x: number, y: number, z: number) => st.vert([x, y, z], c(x, y, z));
      // top
      st.quad(v(xa, ya, za), v(xb, ya, za), v(xb, yb, zb), v(xa, yb, zb));
      // both faces
      st.quad(v(xa, ya, za), v(xa, yb, zb), v(xa, LEVEL.trough, zb), v(xa, LEVEL.trough, za));
      st.quad(v(xb, ya, za), v(xb, LEVEL.trough, za), v(xb, LEVEL.trough, zb), v(xb, yb, zb));
    }
    const [zl, yl] = prof[prof.length - 1];
    const c0 = woodAt(xa, yl, zl, 'y');
    st.quad(st.vert([xa, yl, zl], c0), st.vert([xa, LEVEL.trough, zl], c0), st.vert([xb, LEVEL.trough, zl], c0), st.vert([xb, yl, zl], c0));
    addMesh(room, `ramp:${side < 0 ? 'left' : 'right'}-rail`, st.build(), plainMaterial(a, { roughness: 0.85, side: THREE.DoubleSide }));
    // the boards themselves, laid with small gaps, and two cleats across them
    const boards = new Geo();
    const x0 = side < 0 ? -ROOM.halfWidth : 2.42;
    const x1 = side < 0 ? -2.42 : ROOM.halfWidth;
    const n = 4;
    for (let k = 0; k < n; k++) {
      const bx0 = x0 + ((x1 - x0) * k) / n + 0.008;
      const bx1 = x0 + ((x1 - x0) * (k + 1)) / n - 0.008;
      slopedBoard(boards, bx0, bx1, EDGE.rampTop + 0.25, zEnd - 0.08, 0.014, LEVEL.table + 0.014, 0.05, hash(k, side) * 0.25 - 0.1);
    }
    addMesh(room, `ramp:${side < 0 ? 'left' : 'right'}-boards`, boards.build(), wood);
    for (const f of [0.35, 0.7]) {
      const z = EDGE.rampTop + (zEnd - EDGE.rampTop) * f;
      const y = rampY(z) + 0.035;
      a.box(`ramp:cleat-${side}-${f}`, [(x0 + x1) / 2, y, z], [Math.abs(x1 - x0) - 0.06, 0.045, 0.07], '#6b4f33', room);
    }
  }

  /* ----- wainscot round the room (the studies' painted floor band stays behind it) ----- */
  const dado = new Geo();
  const dTop = DADO_TOP;
  const dBase = -0.6;
  for (const side of [-1, 1] as const) {
    const x = side * (ROOM.halfWidth - 0.02);
    const xi = side * (ROOM.halfWidth - 0.06);
    const z0 = -6.55;
    const z1 = 4.1;
    const c = (xx: number, y: number, z: number) => woodAt(xx, y, z, 'z', -0.2).multiplyScalar(0.85 + 0.15 * smooth(-0.4, 0.4, Math.sin(z * 4.2)));
    const v = (xx: number, y: number, z: number) => dado.vert([xx, y, z], c(xx, y, z));
    if (side > 0) {
      dado.quad(v(xi, dBase, z0), v(xi, dBase, z1), v(xi, dTop, z1), v(xi, dTop, z0));
      dado.quad(v(xi, dTop, z0), v(xi, dTop, z1), v(x, dTop, z1), v(x, dTop, z0));
      dado.quad(v(xi, dBase, z0), v(xi, dTop, z0), v(x, dTop, z0), v(x, dBase, z0));
    } else {
      dado.quad(v(xi, dBase, z0), v(xi, dTop, z0), v(xi, dTop, z1), v(xi, dBase, z1));
      dado.quad(v(xi, dTop, z0), v(x, dTop, z0), v(x, dTop, z1), v(xi, dTop, z1));
      dado.quad(v(xi, dBase, z0), v(x, dBase, z0), v(x, dTop, z0), v(xi, dTop, z0));
    }
    a.limb(`wainscot:rail-${side}`, [xi, dTop + 0.02, z0], [xi, dTop + 0.02, z1], 0.035, 0.035, '#5a4129', room);
    // panel stiles every 1.2 m
    for (let z = z0 + 0.6; z < z1; z += 1.2) a.box(`wainscot:stile-${side}-${z.toFixed(1)}`, [xi - side * 0.015, (dBase + dTop) / 2, z], [0.03, dTop - dBase, 0.08], '#5f4630', room);
  }
  {
    const z = ROOM.back * 0.6 - 0.04;
    const zi = z - 0.04;
    const c = (x: number, y: number, zz: number) => woodAt(x, y, zz, 'x', -0.2);
    const v = (x: number, y: number, zz: number) => dado.vert([x, y, zz], c(x, y, zz));
    const xa = -ROOM.halfWidth + 0.06;
    const xb = ROOM.halfWidth - 0.06;
    dado.quad(v(xa, dBase, zi), v(xa, 0.34, zi), v(xb, 0.34, zi), v(xb, dBase, zi));
    dado.quad(v(xa, 0.34, zi), v(xa, 0.34, z), v(xb, 0.34, z), v(xb, 0.34, zi));
    a.limb('wainscot:rail-back', [xa, 0.36, zi], [xb, 0.36, zi], 0.035, 0.035, '#5a4129', room);
  }
  addMesh(room, 'wainscot', dado.build(), wood);
  blockPoly([[-ROOM.halfWidth, -6.6], [-ROOM.halfWidth + 0.06, -6.6], [-ROOM.halfWidth + 0.06, 4.1], [-ROOM.halfWidth, 4.1]]);

  /* ----- tabletop behind the basket and the bottle, which the painter never saw ----- */
  hiddenSheets(a, eye, sample, room);

  /* ----- behind the painter: the cloth's tail and a spare russet apple on the ledge ----- */
  backProps(a, room);

  /* ----- above the painted studies: picture rail and the painting's own mottled wall ----- */
  upperWalls(a, room, sample);
}

/** height of the picture rail: just above the canvas's top edge where it meets the back wall (y 1.36) */
const RAIL = 1.46;

/** top of the wainscot that runs round the room (the lower brown rail). */
const DADO_TOP = 0.5;

/**
 * The shell wraps the one still life round every wall, so away from the on-axis view
 * the side and rear walls would read as a horizontal collage of Cezanne's fruit, cloth
 * and basket repeated between the wainscot and a picture rail (with a stray apple adrift
 * on the wall behind the painter). Only the back wall, straight ahead, is the true study
 * and is kept. The other three walls are given their own plaster instead: it runs from
 * the wainscot all the way to the ceiling, laid in the painting's own blue-green-grey in
 * short slanted strokes and paling upward, so each middle panel is quiet plaster, not
 * reused paint. A plain studio shelf on the rear wall reads the room as an actual atelier.
 * The back wall keeps the picture rail with the study below it and plaster above.
 */
function upperWalls(a: AtelierContext, parent: THREE.Object3D, sample: Sampler): void {
  const hw = ROOM.halfWidth;
  const back = -ROOM.back;
  const front = ROOM.back * 0.6;
  const top = ROOM.ceiling;
  const swatch: THREE.Color[] = [];
  for (const [u, v] of [[0.62, 0.05], [0.78, 0.08], [0.9, 0.16], [0.7, 0.2], [0.33, 0.04], [0.95, 0.05], [0.55, 0.16], [0.84, 0.24]] as const) {
    swatch.push(sample(u, v, 0.03));
  }
  const pale = swatch.reduce((acc, c) => acc.add(c), new THREE.Color(0, 0, 0)).multiplyScalar(1 / swatch.length);
  pale.lerp(new THREE.Color(1, 1, 1), 0.18);
  const plaster = (s: number, y: number, seed: number): THREE.Color => {
    // slanted strokes: colour chosen per stroke cell in a sheared lattice
    const su = s * 5.5 + y * 2.2;
    const sv = y * 9 - s * 1.3;
    const cell = hash(Math.floor(su), Math.floor(sv), seed);
    const k = Math.min(swatch.length - 1, Math.floor(cell * swatch.length));
    const c = swatch[k].clone().lerp(swatch[(k + 3) % swatch.length], 0.35 * fbm(s * 3, y * 3, seed));
    return c.lerp(pale, smooth(RAIL, top, y) * 0.55);
  };
  const geo = new Geo();
  const wall = (x0: number, z0: number, x1: number, z1: number, seed: number, bottom: number = RAIL) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const nu = Math.ceil(len / 0.09);
    const nv = Math.ceil((top - bottom) / 0.09);
    geo.grid(nu, nv, (s, t) => {
      const y = bottom + (top - bottom) * t;
      return [new THREE.Vector3(x0 + (x1 - x0) * s, y, z0 + (z1 - z0) * s), plaster(s * len, y, seed)];
    });
  };
  const e = 0.006;
  // each wall runs so that (along, up) faces into the room; the side and rear walls are
  // plastered the whole way down to the wainscot so no repeated fruit shows on them, while
  // the back wall keeps the real on-axis study below the picture rail.
  wall(-hw + e, front, -hw + e, back, 1, DADO_TOP); // left
  wall(hw - e, back, hw - e, front, 2, DADO_TOP); // right
  wall(-hw, back + e, hw, back + e, 3); // back (study below the rail)
  wall(hw, front - e, -hw, front - e, 4, DADO_TOP); // behind the painter
  // unlit like the shell's painted walls below the rail, so the two read as one wall
  const m = addMesh(parent, 'wall:plaster', geo.build(), new THREE.MeshBasicMaterial({ vertexColors: true }), false);
  m.receiveShadow = false;
  const r = 0.028;
  const y = RAIL + 0.01;
  const corners: Array<[number, number]> = [[-hw + r, back + r], [hw - r, back + r], [hw - r, front - r], [-hw + r, front - r]];
  for (let k = 0; k < 4; k++) {
    const [ax, az] = corners[k];
    const [bx, bz] = corners[(k + 1) % 4];
    a.limb(`wall:picture-rail-${k}`, [ax, y, az], [bx, y, bz], r, r, '#4e3a28', parent);
  }

  /* a plain wooden shelf on the rear wall, so the room behind the painter reads as an
     actual studio rather than a blank panel. It sits in the plaster band, clear of the
     floor the visitor walks, and carries nothing (no reused paint). */
  const shelfZ = front - 0.006;
  const shelfY = 1.05;
  const shelfW = 1.5;
  const shelfX = -0.95;
  const depthOut = 0.19;
  a.box('wall:shelf-board', [shelfX, shelfY, shelfZ - depthOut / 2], [shelfW, 0.04, depthOut], '#6b4f33', parent);
  a.limb('wall:shelf-ledge', [shelfX - shelfW / 2, shelfY + 0.025, shelfZ - 0.01], [shelfX + shelfW / 2, shelfY + 0.025, shelfZ - 0.01], 0.02, 0.02, '#5a4129', parent);
  for (const bx of [shelfX - shelfW / 2 + 0.12, shelfX + shelfW / 2 - 0.12]) {
    a.box(`wall:shelf-bracket-${bx.toFixed(2)}`, [bx, shelfY - 0.1, shelfZ - depthOut / 2 + 0.03], [0.04, 0.16, depthOut - 0.06], '#5a4129', parent);
  }
}

/**
 * Sheets over the tabletop and the back wall where the painter's view was blocked by
 * the basket, its heap, the block or the bottle. The shell shows only the kit's inpaint
 * there (a smear with ghosts of the handle); walking behind them finds instead a
 * continuation of the painted table and wall, each hidden point coloured from the
 * original just outside the silhouettes on either side (across and up-down where both
 * ends are seen), with a little of Cezanne's mottle. From the painter's eye the sheets
 * lie wholly behind the solids that hid them.
 */
function hiddenSheet(
  a: AtelierContext,
  eye: Eye,
  sample: Sampler,
  parent: THREE.Object3D,
  name: string,
  ni: number,
  nj: number,
  at: (i: number, j: number) => THREE.Vector3,
  occluders: UV[][],
  lit: boolean,
  /** also cover what lies left of the canvas (the shell mirrors the plate's inpaint there) */
  outsideLeft: boolean,
): void {
  const pad = 0.004;
  const cols = ni + 1;
  const uv: Array<[number, number] | null> = [];
  const hid: boolean[] = [];
  for (let j = 0; j <= nj; j++) {
    for (let i = 0; i <= ni; i++) {
      const p = at(i, j);
      const [u, v, cz] = eye.project(p.x, p.y, p.z);
      const inFrame = cz > 0.05 && u > 0.002 && u < 0.998 && v > 0.002 && v < 0.998;
      uv.push(inFrame ? [u, v] : null);
      // the shell feathers the plate into board grain along the canvas edge (about 5% wide);
      // the sheet takes over where that feather is past halfway
      const left = outsideLeft && u <= 0.03;
      if (left) uv[uv.length - 1] = null;
      let h = left;
      if (inFrame) {
        for (const o of occluders) {
          if (inside(o, u, v) || inside(o, u + pad, v) || inside(o, u - pad, v) || inside(o, u, v + pad) || inside(o, u, v - pad)) {
            h = true;
            break;
          }
        }
      }
      hid.push(h);
    }
  }
  const k = (i: number, j: number) => j * cols + i;
  const n = hid.length;
  // unknowns: the hidden points and a margin of two more, so the fill starts clear of the
  // dark contour Cezanne draws round each object
  const unknown = new Uint8Array(n);
  for (let j = 0; j <= nj; j++) {
    for (let i = 0; i <= ni; i++) {
      if (!hid[k(i, j)]) continue;
      for (let dj = -2; dj <= 2; dj++) {
        for (let di = -2; di <= 2; di++) {
          const ii = i + di;
          const jj = j + dj;
          if (ii >= 0 && jj >= 0 && ii <= ni && jj <= nj && (uv[k(ii, jj)] !== null || hid[k(ii, jj)])) unknown[k(ii, jj)] = 1;
        }
      }
    }
  }
  const R = new Float32Array(n);
  const G = new Float32Array(n);
  const B = new Float32Array(n);
  let mr = 0;
  let mg = 0;
  let mb = 0;
  let mc = 0;
  for (let q = 0; q < n; q++) {
    const t = uv[q];
    if (!t || unknown[q]) continue;
    const c = sample(t[0], t[1], 0.005);
    R[q] = c.r;
    G[q] = c.g;
    B[q] = c.b;
    mr += c.r;
    mg += c.g;
    mb += c.b;
    mc++;
  }
  mc = Math.max(1, mc);
  // start from the nearest seen paint along the four grid directions (inverse-distance
  // weighted), so the relaxation below only has to smooth, not carry colour across
  const known = (q: number) => uv[q] !== null && !unknown[q];
  for (let j = 0; j <= nj; j++) {
    for (let i = 0; i <= ni; i++) {
      const q = k(i, j);
      if (!unknown[q]) continue;
      let r = 0;
      let g = 0;
      let b = 0;
      let w = 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        for (let d = 1; ; d++) {
          const ii = i + di * d;
          const jj = j + dj * d;
          if (ii < 0 || jj < 0 || ii > ni || jj > nj) break;
          const o = k(ii, jj);
          if (known(o)) {
            const wt = 1 / (d * d);
            r += R[o] * wt;
            g += G[o] * wt;
            b += B[o] * wt;
            w += wt;
            break;
          }
          if (uv[o] === null && !unknown[o]) break;
        }
      }
      R[q] = w ? r / w : mr / mc;
      G[q] = w ? g / w : mg / mc;
      B[q] = w ? b / w : mb / mc;
    }
  }
  // membrane fill (Gauss-Seidel on the Laplace equation); outside the frame is a free edge
  const free = (q: number) => uv[q] === null && !unknown[q];
  for (let it = 0; it < 160; it++) {
    for (let j = 0; j <= nj; j++) {
      for (let i = 0; i <= ni; i++) {
        const q = k(i, j);
        if (!unknown[q]) continue;
        let r = 0;
        let g = 0;
        let b = 0;
        let w = 0;
        const add = (ii: number, jj: number) => {
          if (ii < 0 || jj < 0 || ii > ni || jj > nj) return;
          const o = k(ii, jj);
          if (free(o)) return;
          r += R[o];
          g += G[o];
          b += B[o];
          w++;
        };
        add(i - 1, j);
        add(i + 1, j);
        add(i, j - 1);
        add(i, j + 1);
        if (!w) continue;
        R[q] = r / w;
        G[q] = g / w;
        B[q] = b / w;
      }
    }
  }
  const colour = new Array<THREE.Color | null>(n).fill(null);
  for (let j = 0; j <= nj; j++) {
    for (let i = 0; i <= ni; i++) {
      const q = k(i, j);
      if (!hid[q]) continue;
      const p = at(i, j);
      // the painting's own touch: short slanted strokes of slightly varied value
      const stroke = hash(Math.floor((p.x + p.z) * 9 + p.y * 4), Math.floor(p.y * 14 - p.x * 3 + p.z * 5), 7.7) - 0.5;
      const f = 0.92 + 0.12 * fbm(p.x * 6 + p.z * 3, p.y * 6 - p.z * 2, 5.1) + 0.12 * stroke;
      colour[q] = new THREE.Color(R[q] * f, G[q] * f, B[q] * f);
    }
  }
  const geo = new Geo();
  const index = new Map<number, number>();
  const vert = (i: number, j: number) => {
    const key = k(i, j);
    let id = index.get(key);
    if (id === undefined) {
      id = geo.vert(at(i, j), colour[key] ?? new THREE.Color(0.4, 0.42, 0.4));
      index.set(key, id);
    }
    return id;
  };
  const ok = (i: number, j: number) => hid[k(i, j)];
  for (let j = 0; j < nj; j++) {
    for (let i = 0; i < ni; i++) {
      // split each cell along a diagonal so the sheet's edge follows the silhouette more closely
      if (ok(i, j) && ok(i + 1, j) && ok(i + 1, j + 1)) geo.tri(vert(i, j), vert(i + 1, j), vert(i + 1, j + 1));
      if (ok(i, j) && ok(i + 1, j + 1) && ok(i, j + 1)) geo.tri(vert(i, j), vert(i + 1, j + 1), vert(i, j + 1));
    }
  }
  if (!geo.count) return;
  const g = geo.build();
  const m = addMesh(parent, name, g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), false);
  m.receiveShadow = false;
  if (lit) {
    // the shell's shadow catcher lies just under this sheet: carry the cast shadows on it instead
    const catcher = new THREE.Mesh(
      g,
      new THREE.ShadowMaterial({ opacity: 0.3, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    );
    catcher.name = `${name}:shadow`;
    catcher.renderOrder = 2;
    catcher.receiveShadow = true;
    parent.add(catcher);
  }
}

function hiddenSheets(a: AtelierContext, eye: Eye, sample: Sampler, parent: THREE.Object3D): void {
  // the basket's hull: the open loop of its handle shows only a strip of wall the painter saw
  // through it, edged with the handle's own paint, which reads as a ghost from anywhere else
  const occluders: UV[][] = [convexHull(BASKET), HEAP, BLOCK, BOTTLE];
  const s = 0.0125;
  // tabletop behind the basket and bottle
  const x0 = -ROOM.halfWidth + 0.01;
  const tx = Math.ceil((1.0 - x0) / s);
  const z0 = -ROOM.back + 0.01;
  // to the ramp's foot: left of the canvas the corridor beside the basket is covered all along
  const tz = Math.ceil((EDGE.leftRaw - 0.02 - z0) / s);
  hiddenSheet(a, eye, sample, parent, 'table:behind', tx, tz, (i, j) => new THREE.Vector3(x0 + i * s, LEVEL.table + 0.004, z0 + j * s), occluders, true, true);
  // back wall behind them, from the table up to the picture rail
  const wy = Math.ceil((RAIL - LEVEL.table) / s);
  const wz = -ROOM.back + 0.004;
  hiddenSheet(a, eye, sample, parent, 'wall:behind', tx, wy, (i, j) => new THREE.Vector3(x0 + i * s, Math.min(RAIL, LEVEL.table + j * s), wz), occluders, false, true);
}

/** The tail of a striped cloth across the ledge and a russet apple beside it (the back study). */
function backProps(a: AtelierContext, parent: THREE.Object3D): void {
  const cloth = plainMaterial(a, { roughness: 0.95, side: THREE.DoubleSide });
  // crumpled tail: a long strip with folds across it, lying from the right toward the centre
  const spine: P2[] = [[3.25, 0.9], [2.6, 1.55], [1.9, 2.15], [1.15, 2.75], [0.55, 3.35]];
  const geo = new Geo();
  const NS = 60;
  const NW = 14;
  const len = (() => {
    let l = 0;
    for (let k = 0; k + 1 < spine.length; k++) l += Math.hypot(spine[k + 1][0] - spine[k][0], spine[k + 1][1] - spine[k][1]);
    return l;
  })();
  const at = (t: number): { p: P2; d: P2 } => {
    let target = t * len;
    for (let k = 0; k + 1 < spine.length; k++) {
      const [ax, az] = spine[k];
      const [bx, bz] = spine[k + 1];
      const l = Math.hypot(bx - ax, bz - az);
      if (target <= l || k + 2 === spine.length) {
        const f = Math.min(1, target / l);
        return { p: [ax + (bx - ax) * f, az + (bz - az) * f], d: [(bx - ax) / l, (bz - az) / l] };
      }
      target -= l;
    }
    return { p: spine[spine.length - 1], d: [0, 1] };
  };
  const white = col('#e1e4de');
  const cool = col('#a9b7c2');
  const madder = col('#c8877d');
  geo.grid(NS, NW, (s, w) => {
    const { p, d } = at(s);
    const width = 0.9 - 0.45 * s + 0.12 * Math.sin(s * 9);
    const off = (w - 0.5) * width;
    const x = p[0] - d[1] * off;
    const z = p[1] + d[0] * off;
    const ridge = 0.09 * Math.max(0, Math.sin(s * 23 + Math.sin(w * 3) * 1.4)) * (1 - Math.abs(w - 0.5) * 1.4) + 0.05 * fbm(x * 3, z * 3);
    const edge = Math.min(w, 1 - w) < 0.06 ? 0.4 : 1;
    const y = 0.012 + Math.max(0, ridge) * edge;
    const stripe = Math.abs(w - 0.32) < 0.05 || Math.abs(w - 0.42) < 0.02 ? 1 : 0;
    const c = white.clone().lerp(cool, 0.25 + 0.5 * (1 - Math.min(1, ridge / 0.08)) * 0.6).lerp(madder, stripe * 0.8);
    return [new THREE.Vector3(x, y, z), c];
  });
  const tail = addMesh(parent, 'ledge:cloth-tail', geo.build(), cloth);
  tail.name = 'ledge:cloth-tail';
  const hull: P2[] = [];
  for (let k = 0; k <= 10; k++) {
    const { p, d } = at(k / 10);
    const width = 0.9 - 0.45 * (k / 10);
    hull.push([p[0] - d[1] * width * 0.5, p[1] + d[0] * width * 0.5]);
  }
  for (let k = 10; k >= 0; k--) {
    const { p, d } = at(k / 10);
    const width = 0.9 - 0.45 * (k / 10);
    hull.push([p[0] + d[1] * width * 0.5, p[1] - d[0] * width * 0.5]);
  }
  blockPoly(hull);

  // the spare russet apple
  const r = 0.19;
  const c = new THREE.Vector3(-0.85, r * 0.86, 3.3);
  const ag = new Geo();
  appleInto(ag, { c, r, axis: new THREE.Vector3(0.25, 1, -0.1), seed: 301 }, { ground: col('#8e7a3e'), blush: col('#9a4a26'), dark: col('#3c2615') });
  addMesh(parent, 'ledge:russet-apple', ag.build(), plainMaterial(a, { roughness: 0.6 }));
  blockCircle(c.x, c.z, r);
}
