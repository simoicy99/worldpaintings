import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { materialOf, paintOf, relief } from './paint';
import { PANS, type Pan, hullInside, occupied } from './plan';
import * as T from './traces';
import { fbm, lerp, paintToward, paintedMesh, polyCentre, polyDist, resampleRing, seeded, smooth, type P2 } from './util';

/**
 * The river ice. Every pan you can stand on is a floating slab with a real side down through the
 * waterline (the water stays at y = 0 between them); the pans the canvas shows wear their own
 * traced patch of it, the ones beyond the frame carry their own ice colours. The pile against the
 * hull and the bright floe beyond the bow rise into crests from their traced reliefs; the
 * pressure ridge at the stern hides the shelf behind it; loose floes, rubble, a mooring stake and
 * a lost oar fill the river around and behind the painter.
 */

const ICE_TOP = new THREE.Color('#8f8b73');
const ICE_SNOW = new THREE.Color('#b4ad93');
const ICE_BLUE = new THREE.Color('#6f7b72');
const ICE_SIDE = new THREE.Color('#7f8a80');
const ICE_WET = new THREE.Color('#34342a');
// warm dawn band caught on up-facing ice, and the blue-green prism banding through a floe's strata
const ICE_WARM = new THREE.Color('#c7ba93');
const ICE_PRISM = new THREE.Color('#71857f');

interface SlabOptions {
  seed: number;
  /** outward jaggedness of the edge, metres */
  jag: number;
  /** how far the slab reaches past its plan polygon */
  over: number;
  /** depth of the submerged part */
  under: number;
  /** vertex colours for kit-made ice */
  colour: boolean;
  /** top unevenness, metres */
  rough: number;
}

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpN = new THREE.Vector3();

/**
 * A floating slab: a fan-gridded top (the plan polygon, a little past it, rounded down at the
 * edge), a jagged side that flares out below the waterline. Faces are oriented per triangle.
 */
export function slabGeometry(poly: P2[], top: number, o: SlabOptions): THREE.BufferGeometry {
  // orient the plan counter-clockwise in (x, z)
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i];
    const [x1, z1] = poly[(i + 1) % poly.length];
    area += x0 * z1 - x1 * z0;
  }
  const base = area < 0 ? [...poly].reverse() : poly;
  const ring = resampleRing(base, 0.16);
  const n = ring.length;
  const [cx, cz] = polyCentre(ring);
  const edge: P2[] = [];
  const nrm: P2[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = ring[(i - 1 + n) % n];
    const p1 = ring[(i + 1) % n];
    let tx = p1[0] - p0[0];
    let tz = p1[1] - p0[1];
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    // outward for a counter-clockwise ring in (x, z)
    const nx = tz;
    const nz = -tx;
    const [px, pz] = ring[i];
    const off = o.over + o.jag * (0.5 + 0.5 * fbm(px * 1.9 + o.seed, pz * 1.9, 0.3, 3));
    edge.push([px + nx * off, pz + nz * off]);
    nrm.push([nx, nz]);
  }
  const pos: number[] = [];
  const col: number[] = [];
  const tris: Array<[number, number, number, 'up' | 'side']> = [];
  const c = new THREE.Color();
  const push = (x: number, y: number, z: number, cc: THREE.Color): number => {
    pos.push(x, y, z);
    col.push(cc.r, cc.g, cc.b);
    return pos.length / 3 - 1;
  };
  const topColour = (x: number, z: number, s: number): THREE.Color => {
    const snow = smooth(0.1, 0.55, fbm(x * 0.9 + o.seed, z * 0.9, 1.7, 3) + 0.15);
    const blue = smooth(0.0, 0.6, fbm(x * 2.3, z * 2.3 + o.seed, 4.2, 3));
    c.copy(ICE_TOP).lerp(ICE_BLUE, blue * 0.6).lerp(ICE_SNOW, snow * 0.7);
    // wet, darker rim
    return c.lerp(ICE_WET, smooth(0.86, 1.0, s) * 0.35);
  };
  const LEVELS = [0, 0.18, 0.36, 0.54, 0.7, 0.84, 0.94, 1];
  const bevel = Math.min(0.035, top * 0.3);
  // the slab stands a little proud of the walking height, so the terrain under it (which carries
  // the cleaned plate) never shows through its top
  const lift = 0.02;
  const centre = push(cx, top + lift + o.rough * Math.abs(fbm(cx, cz, o.seed, 2)), cz, topColour(cx, cz, 0));
  const rows: number[][] = [];
  for (const s of LEVELS.slice(1)) {
    const row: number[] = [];
    for (let i = 0; i < n; i++) {
      const x = lerp(cx, edge[i][0], s);
      const z = lerp(cz, edge[i][1], s);
      const y = s >= 1 ? top + lift - bevel : top + lift + o.rough * Math.abs(fbm(x * 1.3, z * 1.3, o.seed, 3)) * (1 - smooth(0.85, 1, s)) - bevel * smooth(0.9, 1, s);
      row.push(push(x, y, z, topColour(x, z, s)));
    }
    rows.push(row);
  }
  for (let i = 0; i < n; i++) tris.push([centre, rows[0][i], rows[0][(i + 1) % n], 'up']);
  for (let r = 0; r < rows.length - 1; r++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      tris.push([rows[r][i], rows[r + 1][i], rows[r + 1][j], 'up']);
      tris.push([rows[r][i], rows[r + 1][j], rows[r][j], 'up']);
    }
  }
  // the side: top edge, waterline, flared foot
  const sideRows: number[][] = [[], [], []];
  for (let i = 0; i < n; i++) {
    const [ex, ez] = edge[i];
    const [nx, nz] = nrm[i];
    const flare = 0.05 + 0.05 * (0.5 + 0.5 * fbm(ex * 3.1, ez * 3.1, o.seed + 7, 2));
    sideRows[0].push(push(ex, top + lift - bevel, ez, c.copy(ICE_SIDE).lerp(ICE_SNOW, 0.2)));
    const wl = top > 0.02 ? 0.0 : top - 0.02;
    sideRows[1].push(push(ex + nx * flare * 0.4, wl, ez + nz * flare * 0.4, c.copy(ICE_WET).lerp(ICE_SIDE, 0.25)));
    sideRows[2].push(push(ex + nx * flare, -o.under, ez + nz * flare, c.copy(ICE_WET).multiplyScalar(0.7)));
  }
  for (let r = 0; r < 2; r++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      tris.push([sideRows[r][i], sideRows[r + 1][i], sideRows[r + 1][j], 'side']);
      tris.push([sideRows[r][i], sideRows[r + 1][j], sideRows[r][j], 'side']);
    }
  }
  // orient every triangle: tops up, sides away from the centre
  const idx: number[] = [];
  const P = (k: number, v: THREE.Vector3) => v.set(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
  const p0 = new THREE.Vector3();
  for (const [a, b, d, kind] of tris) {
    P(a, p0);
    P(b, tmpA).sub(p0);
    P(d, tmpB).sub(p0);
    tmpN.crossVectors(tmpA, tmpB);
    const want = kind === 'up' ? tmpN.y : tmpN.x * (p0.x - cx) + tmpN.z * (p0.z - cz);
    if (want >= 0) idx.push(a, b, d);
    else idx.push(a, d, b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (o.colour) geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * A broken floe of ice: not a box but an irregular, beveled, stratified chunk. An uneven polygon
 * footprint flares out at the waterline and tapers to a submerged foot; above it the sides climb
 * through a shoulder to a beveled top that crowns off, so no face is a clean rectangle. Flat-shaded
 * (per-triangle normals) for faceted, prismatic planes; coloured in strata — dirty wet foot,
 * blue-green prism bands, snow and a little warm dawn light on the up-faces.
 */
function shardGeometry(rnd: () => number, at: THREE.Vector3, size: [number, number, number], tilt: number, yaw: number, colour?: THREE.Color): THREE.BufferGeometry {
  const [sx, sy, sz] = size;
  const sides = 6 + Math.floor(rnd() * 3); // 6..8 uneven faces
  const baseYaw = rnd() * Math.PI * 2;
  const rad: number[] = [];
  for (let i = 0; i < sides; i++) rad.push(0.5 + rnd() * 0.5); // uneven radii, 0.5..1.0
  // rings up the chunk: [height fraction, horizontal scale, up-ness for shading]
  const levels: Array<[number, number, number]> = [
    [-0.45, 0.52, 0.0], // submerged foot, tapered in
    [-0.1, 1.0, 0.2], // waterline flare (widest)
    [0.24, 0.9, 0.55], // shoulder
    [0.4, 0.64, 0.85], // top bevel
  ];
  const pos: number[] = [];
  const col: number[] = [];
  const cc = new THREE.Color();
  const seed = rnd() * 6.283;
  const vcol = (yf: number, up: number): [number, number, number] => {
    cc.copy(colour ?? ICE_TOP);
    const band = 0.5 + 0.5 * Math.sin(yf * 8 + seed);
    cc.lerp(ICE_PRISM, band * 0.1); // faint prism banding through the strata
    cc.lerp(ICE_SNOW, Math.max(0, up) * 0.5); // snow on the up-faces
    cc.lerp(ICE_WARM, Math.max(0, up) * 0.22); // warm dawn light caught on top
    cc.lerp(ICE_WET, smooth(-0.18, -0.5, yf) * 0.5); // dirty, wet only toward the submerged foot
    return [cc.r, cc.g, cc.b];
  };
  const rings = levels.map(([yf, sc], r) => {
    const wob = (rnd() - 0.5) * 0.14;
    return { yf, up: levels[r][2], v: Array.from({ length: sides }, (_, i) => {
      const a = baseYaw + wob + (i / sides) * Math.PI * 2;
      const rr = rad[i] * sc;
      return new THREE.Vector3(Math.cos(a) * rr * sx * 0.5, yf * sy, Math.sin(a) * rr * sz * 0.5);
    }) };
  });
  const crown = { p: new THREE.Vector3((rnd() - 0.5) * 0.14 * sx, 0.46 * sy, (rnd() - 0.5) * 0.14 * sz), yf: 0.46, up: 1 };
  const foot = { p: new THREE.Vector3((rnd() - 0.5) * 0.1 * sx, -0.52 * sy, (rnd() - 0.5) * 0.1 * sz), yf: -0.52, up: -0.2 };
  const emit = (P: THREE.Vector3, yf: number, up: number) => {
    pos.push(P.x, P.y, P.z);
    if (colour) col.push(...vcol(yf, up));
  };
  const quad = (A: { p: THREE.Vector3; yf: number; up: number }, B: typeof A, C: typeof A, D: typeof A) => {
    emit(A.p, A.yf, A.up); emit(B.p, B.yf, B.up); emit(C.p, C.yf, C.up);
    emit(A.p, A.yf, A.up); emit(C.p, C.yf, C.up); emit(D.p, D.yf, D.up);
  };
  const tri = (A: { p: THREE.Vector3; yf: number; up: number }, B: typeof A, C: typeof A) => {
    emit(A.p, A.yf, A.up); emit(B.p, B.yf, B.up); emit(C.p, C.yf, C.up);
  };
  const node = (r: number, i: number) => ({ p: rings[r].v[i], yf: rings[r].yf, up: rings[r].up });
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      quad(node(r, i), node(r, j), node(r + 1, j), node(r + 1, i));
    }
  }
  const topR = rings.length - 1;
  for (let i = 0; i < sides; i++) tri(node(topR, i), node(topR, (i + 1) % sides), crown);
  for (let i = 0; i < sides; i++) tri(node(0, (i + 1) % sides), node(0, i), foot);
  // orient every triangle outward (normal away from the chunk's vertical axis / caps away from centre),
  // so lit faces are the outside; the manual winding above is not relied on
  for (let t = 0; t < pos.length; t += 9) {
    const ax = pos[t], ay = pos[t + 1], az = pos[t + 2];
    const ux = pos[t + 3] - ax, uy = pos[t + 4] - ay, uz = pos[t + 5] - az;
    const vx = pos[t + 6] - ax, vy = pos[t + 7] - ay, vz = pos[t + 8] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const gx = (ax + pos[t + 3] + pos[t + 6]) / 3, gy = (ay + pos[t + 4] + pos[t + 7]) / 3, gz = (az + pos[t + 5] + pos[t + 8]) / 3;
    if (nx * gx + ny * gy + nz * gz < 0) {
      for (let k = 0; k < 3; k++) {
        const tp = pos[t + 3 + k]; pos[t + 3 + k] = pos[t + 6 + k]; pos[t + 6 + k] = tp;
        if (colour) { const tcl = col[t + 3 + k]; col[t + 3 + k] = col[t + 6 + k]; col[t + 6 + k] = tcl; }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (colour) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.rotateZ(tilt * (rnd() - 0.5) * 2);
  g.rotateX(tilt * (rnd() - 0.5) * 2);
  g.rotateY(yaw);
  g.translate(at.x, at.y, at.z);
  g.computeVertexNormals();
  return g;
}

/** Concatenates non-indexed geometries that share attributes (position, normal, optional color). */
function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const names = ['position', 'normal', 'color'].filter((k) => parts.every((p) => p.getAttribute(k)));
  const out = new THREE.BufferGeometry();
  for (const k of names) {
    const size = (parts[0].getAttribute(k) as THREE.BufferAttribute).itemSize;
    const total = parts.reduce((s, p) => s + (p.index ? p.index.count : p.getAttribute('position').count), 0);
    const arr = new Float32Array(total * size);
    let o = 0;
    for (const p0 of parts) {
      const p = p0.index ? p0.toNonIndexed() : p0;
      const a = p.getAttribute(k) as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i++) for (let c = 0; c < size; c++) arr[o++] = a.array[i * size + c] as number;
    }
    out.setAttribute(k, new THREE.BufferAttribute(arr, size));
  }
  return out;
}

export interface Ice {
  group: THREE.Group;
  /** the pile against the hull (anchor ice) */
  pile: THREE.Group;
  pileMeshes: THREE.Mesh[];
}

export function buildIce(a: AtelierContext): Ice {
  const g = a.group('ice');
  const eye = a.eye;
  const rnd = seeded(1226);
  const kitIce = a.material('#ffffff');
  kitIce.vertexColors = true;
  const kitParts: THREE.BufferGeometry[] = [];
  const pan = (id: string): Pan => {
    const p = PANS.find((q) => q.id === id);
    if (!p) throw new Error(`no pan ${id}`);
    return p;
  };
  const slabOpts = (seed: number, painted: boolean): SlabOptions => ({
    seed,
    jag: painted ? 0.05 : 0.16,
    over: painted ? 0.04 : 0.06,
    under: 0.34,
    colour: !painted,
    rough: painted ? 0.008 : 0.018,
  });
  const paintedSlab = (name: string, p: Pan, mat: THREE.Material, parent: THREE.Object3D, seed: number): THREE.Mesh => {
    const m = paintedMesh(name, slabGeometry(p.poly, p.top, slabOpts(seed, true)), mat, parent);
    paintToward(m, eye);
    return m;
  };

  /* ---------------- the pile against the hull below Washington (anchor ice) */
  // the traced pile stands as a crest along the hull; its slab and the bridge wear the same paint
  const pile = relief(a, 'ice: pile against the hull', T.ICE_PILE, 9.45, 0.5, '#7d7d68', 'hard', 0.45);
  const pileMat = materialOf(pile) ?? a.material('#7d7d68');
  const pileMeshes: THREE.Mesh[] = [];
  pile.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) pileMeshes.push(o as THREE.Mesh);
  });
  pileMeshes.push(paintedSlab('ice: pile slab', pan('hull-pile'), pileMat, pile, 11));
  {
    // broken blocks heaved up against the hull along the pile's far edge
    const parts: THREE.BufferGeometry[] = [];
    const r = seeded(77);
    // (kept below the traced crest, and only where the pile reaches the hull)
    for (let x = -1.4; x <= -0.1; x += 0.28 + r() * 0.12) {
      const at = new THREE.Vector3(x, 0.12 + r() * 0.03, -9.5 + r() * 0.1);
      parts.push(shardGeometry(r, at, [0.36 + r() * 0.25, 0.12 + r() * 0.08, 0.26 + r() * 0.12], 0.3, r() * Math.PI));
    }
    const m = paintedMesh('ice: heaved blocks at the hull', merge(parts), pileMat, pile);
    paintToward(m, eye);
    pileMeshes.push(m);
  }
  g.add(pile);

  /* ---------------- the broken pan at the bottom left of the canvas */
  {
    const mat = paintOf(a, 'ice: near pan', T.NEAR_PAN, 7.3, '#7c7a64');
    const grp = a.group('ice: near pan');
    paintedSlab('ice: near pan slab', pan('near-pan'), mat, grp, 21);
    // the slabs on to the pile lie under the near pan's paint (it ranks before the pile)
    paintedSlab('ice: slabs to the pile', pan('ice-bridge'), mat, grp, 12);
    // its broken far lip, where the painted edge rises
    const parts: THREE.BufferGeometry[] = [];
    const r = seeded(31);
    for (const [x, z] of [[-3.9, -7.0], [-3.35, -7.2], [-2.75, -7.35], [-2.1, -7.38], [-1.55, -7.3]] as P2[]) {
      parts.push(shardGeometry(r, new THREE.Vector3(x, 0.1, z), [0.42, 0.12, 0.3], 0.3, r() * Math.PI));
    }
    paintToward(paintedMesh('ice: near pan lip', merge(parts), mat, grp), eye);
    g.add(grp);
  }

  /* ---------------- the bright floe beyond the bow, and the slush behind the bow */
  {
    const floe = relief(a, 'ice: floe beyond the bow', T.BOW_FLOE, 14.6, 0.9, '#8c8a72', 'hard', 0.4);
    const mat = materialOf(floe) ?? a.material('#8c8a72');
    paintedSlab('ice: bow floe slab', pan('bow-floe'), mat, floe, 41);
    const parts: THREE.BufferGeometry[] = [];
    const r = seeded(43);
    // along the floe's far edge, kept under its painted crest
    for (const [x, z] of [[5.0, -15.4], [5.6, -15.7], [6.2, -15.6], [6.9, -15.2], [4.4, -15.3]] as P2[]) {
      parts.push(shardGeometry(r, new THREE.Vector3(x, 0.16, z), [0.55, 0.22, 0.45], 0.35, r() * Math.PI));
    }
    paintToward(paintedMesh('ice: bow floe crest', merge(parts), mat, floe), eye);
    // the slush is hidden from the painter behind the bow; it wears the floe's paint where seen
    paintedSlab('ice: slush behind the bow', pan('bow-slush'), mat, floe, 44);
    g.add(floe);
    for (const [x, z] of [[5.0, -15.4], [5.6, -15.7], [6.2, -15.6], [6.9, -15.2]]) a.block(x, z, 0.25);
  }

  /* ---------------- the stern pressure ridge (hides the shelf behind it) */
  {
    const ridge = relief(a, 'ice: pressure ridge at the stern', T.STERN_RIDGE, 10.25, 0.9, '#7a7964', 'hard', 0.5);
    const mat = materialOf(ridge) ?? a.material('#7a7964');
    const parts: THREE.BufferGeometry[] = [];
    const r = seeded(51);
    // the ridge runs on past the frame's left edge before it breaks up
    for (let x = -4.45; x <= -2.75; x += 0.32) {
      const inFrame = x > -3.9;
      const h = inFrame ? 0.28 : 0.42 + r() * 0.2;
      parts.push(shardGeometry(r, new THREE.Vector3(x, h * 0.5, -10.3 + (r() - 0.5) * 0.25), [0.5, h + 0.3, 0.4], 0.55, r() * Math.PI));
    }
    paintToward(paintedMesh('ice: ridge blocks', merge(parts), mat, ridge), eye);
    g.add(ridge);
    for (let x = -4.4; x <= -2.8; x += 0.4) a.block(x, -10.3, 0.22);
  }

  /* ---------------- heap of blocks at the bottom right of the canvas */
  {
    const heap = relief(a, 'ice: heap at the bottom right', T.RIGHT_HEAP, 7.55, 0.9, '#7f7d68', 'hard', 0.5);
    const mat = materialOf(heap) ?? a.material('#7f7d68');
    // its base: broken slabs around the heap, painted where seen
    const parts: THREE.BufferGeometry[] = [];
    const r = seeded(61);
    for (const [x, z] of [[1.9, -7.4], [2.3, -7.8], [2.7, -7.5], [2.2, -7.15], [2.95, -7.95]] as P2[]) {
      parts.push(shardGeometry(r, new THREE.Vector3(x, 0.05, z), [0.5, 0.22, 0.42], 0.35, r() * Math.PI));
    }
    paintToward(paintedMesh('ice: heap base', merge(parts), mat, heap), eye);
    g.add(heap);
    for (const [x, z] of [[1.95, -7.5], [2.45, -7.6], [2.9, -7.8]] as P2[]) a.block(x, z, 0.3);
  }

  /* ---------------- pans in the middle distance and the dead branch frozen in them */
  {
    const mid = a.group('ice: middle distance');
    const onPlane = (u: number, v: number, y: number): THREE.Vector3 => {
      const p1 = a.pixel(u, v, 1);
      const t = (y - eye.y) / (p1.y - eye.y);
      return eye.clone().addScaledVector(p1.sub(eye), t);
    };
    for (const [k, ring, depth] of [[0, T.MID_PAN_A, 24.5], [1, T.MID_PAN_B, 31]] as Array<[number, T.Ring, number]>) {
      const mat = paintOf(a, `ice: middle pan ${k}`, ring, depth, '#858066');
      const poly: P2[] = ring.map(([u, v]) => {
        const p = onPlane(u, v, 0.12);
        return [p.x, p.z];
      });
      const m = paintedMesh(`ice: middle pan ${k}`, slabGeometry(poly, 0.12, { seed: 70 + k, jag: 0.12, over: 0.0, under: 0.3, colour: false, rough: 0.02 }), mat, mid);
      paintToward(m, eye);
    }
    relief(a, 'ice: dead branch in the ice', T.BRANCH, 41, 0.6, '#4a4235', 'hard', 0.5);
    g.add(mid);
  }

  // anything kit-made stays out of the painter's frame, where the canvas already paints the river
  const seen = (pts: P2[], top: number): boolean =>
    pts.some(([px, pz]) => {
      for (const y of [top + 0.05, -0.02]) {
        const q = a.project(new THREE.Vector3(px, y, pz));
        if (q && q.u > -0.04 && q.u < 1.04 && q.v > -0.04 && q.v < 1.04) return true;
      }
      return false;
    });

  /* ---------------- the pans beyond the frame: kit ice you walk on */
  for (const [k, id] of ['painter-pan', 'left-pan', 'stern-shelf', 'right-pan', 'right-floe', 'wake-pan', 'stake-pan', 'ridge-pan', 'far-ice'].entries()) {
    const p = pan(id);
    kitParts.push(slabGeometry(p.poly, p.top, slabOpts(100 + k * 13, false)));
    // rubble along the outer edge, clear of the walking surface
    const ring = resampleRing(p.poly, 0.9);
    for (const [x, z] of ring) {
      if (rnd() < 0.45) continue;
      const q = new THREE.Vector3(x, p.top * 0.6, z);
      if (hullInside(x, z) > -0.6 || seen([[x, z]], 0.4)) continue;
      kitParts.push(shardGeometry(rnd, q, [0.25 + rnd() * 0.35, 0.14 + rnd() * 0.16, 0.2 + rnd() * 0.3], 0.6, rnd() * Math.PI, ICE_TOP.clone().lerp(ICE_BLUE, rnd() * 0.6)));
    }
  }

  /* ---------------- loose floes on the open water all round (out of the painter's frame) */
  {
    const placed: Array<[number, number, number]> = [];
    let tries = 0;
    while (placed.length < 70 && tries++ < 4000) {
      const r = 3.5 + Math.pow(rnd(), 0.7) * 38;
      const th = rnd() * Math.PI * 2;
      const x = Math.sin(th) * r;
      const z = -Math.cos(th) * r;
      const rad = 0.4 + rnd() * (r < 12 ? 1.1 : 2.4);
      if (occupied(x, z, rad + 0.35)) continue;
      if (placed.some(([px, pz, pr]) => Math.hypot(px - x, pz - z) < pr + rad + 0.4)) continue;
      const poly: P2[] = [];
      const sides = 7 + Math.floor(rnd() * 4);
      const yaw = rnd() * Math.PI;
      const stretch = 0.6 + rnd() * 0.5;
      for (let i = 0; i < sides; i++) {
        const t = yaw + (i / sides) * Math.PI * 2;
        const rr = rad * (0.7 + rnd() * 0.4);
        poly.push([x + Math.cos(t) * rr, z + Math.sin(t) * rr * stretch]);
      }
      const top = 0.04 + rnd() * 0.1;
      if (seen(poly, top)) continue;
      placed.push([x, z, rad]);
      kitParts.push(slabGeometry(poly, top, { seed: 300 + placed.length, jag: 0.12, over: 0, under: 0.28, colour: true, rough: 0.012 }));
    }
  }

  /* ---------------- behind the painter: the mooring stake, the lost oar, the ridge */
  {
    const behind = a.group('ice: behind the painter');
    const wood = '#4e3b29';
    const stakeTop = new THREE.Vector3(1.66, 1.05, 10.42);
    a.limb('ice: mooring stake', [1.6, -0.3, 10.4], [stakeTop.x, stakeTop.y, stakeTop.z], 0.085, 0.07, wood, behind);
    a.ellipsoid('ice: stake head', [stakeTop.x, stakeTop.y + 0.02, stakeTop.z], [0.075, 0.04, 0.075], '#3d2f22', behind);
    // the frozen mooring line: from a turn round the stake out over the pan and into the water
    {
      const pts = [
        new THREE.Vector3(1.64, 0.82, 10.42),
        new THREE.Vector3(1.3, 0.5, 9.9),
        new THREE.Vector3(0.7, 0.22, 9.1),
        new THREE.Vector3(-0.2, 0.19, 8.3),
        new THREE.Vector3(-0.9, 0.05, 7.6),
        new THREE.Vector3(-1.3, -0.15, 7.3),
      ];
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.018, 6, false);
      const m = new THREE.Mesh(tube, a.material('#6b5a40'));
      m.name = 'ice: mooring line';
      m.castShadow = true;
      behind.add(m);
      const turn = new THREE.TorusGeometry(0.1, 0.02, 6, 16);
      turn.rotateX(Math.PI / 2);
      turn.translate(1.64, 0.82, 10.42);
      const t2 = new THREE.Mesh(turn, a.material('#6b5a40'));
      t2.name = 'ice: line round the stake';
      behind.add(t2);
    }
    a.block(1.6, 10.4, 0.12);
    // the lost oar, frozen into the ridged pan
    a.limb('ice: lost oar loom', [-5.2, 0.17, 2.2], [-3.75, 0.19, 4.3], 0.032, 0.03, '#6a4c2e', behind);
    {
      const blade = new THREE.BoxGeometry(0.16, 0.025, 0.7);
      const dir = new THREE.Vector3(-3.75 + 5.2, 0.02, 4.3 - 2.2).normalize();
      blade.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir));
      blade.translate(-3.6, 0.19, 4.52);
      const m = new THREE.Mesh(blade, a.material('#6a4c2e'));
      m.name = 'ice: lost oar blade';
      m.castShadow = true;
      behind.add(m);
    }
    // pressure ridge along the ridged pan's outer edge
    const p = pan('ridge-pan');
    const r = seeded(91);
    for (const [x, z] of resampleRing(p.poly, 0.5)) {
      if (x > -4.2 || polyDist(x, z, p.poly) > 0.4) continue;
      const h = 0.35 + r() * 0.45;
      kitParts.push(shardGeometry(r, new THREE.Vector3(x + 0.15, p.top + h * 0.35, z), [0.55 + r() * 0.3, h, 0.4 + r() * 0.2], 0.7, r() * Math.PI, ICE_TOP.clone().lerp(ICE_SNOW, r() * 0.5)));
      a.block(x + 0.15, z, 0.2);
    }
    g.add(behind);
  }

  const kitMesh = new THREE.Mesh(merge(kitParts), kitIce);
  kitMesh.name = 'ice: pans, floes and rubble beyond the frame';
  kitMesh.castShadow = true;
  kitMesh.receiveShadow = true;
  g.add(kitMesh);

  return { group: g, pile, pileMeshes };
}
