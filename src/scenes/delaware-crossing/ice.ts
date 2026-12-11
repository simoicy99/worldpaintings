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

/** A broken block of ice: a jittered box, tilted, flat-shaded. */
function shardGeometry(rnd: () => number, at: THREE.Vector3, size: [number, number, number], tilt: number, yaw: number, colour?: THREE.Color): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(size[0], size[1], size[2]).toNonIndexed();
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  // jitter each corner consistently (corners repeat across faces)
  const jit = new Map<string, [number, number, number]>();
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.sign(p.getX(i))}${Math.sign(p.getY(i))}${Math.sign(p.getZ(i))}`;
    let j = jit.get(key);
    if (!j) {
      j = [(rnd() - 0.5) * 0.35, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.35];
      if (p.getY(i) > 0 && rnd() < 0.5) j[1] += 0.25;
      jit.set(key, j);
    }
    p.setXYZ(i, p.getX(i) * (1 + j[0]), p.getY(i) * (1 + j[1]), p.getZ(i) * (1 + j[2]));
  }
  g.rotateZ(tilt * (rnd() - 0.5) * 2);
  g.rotateX(tilt * (rnd() - 0.5) * 2);
  g.rotateY(yaw);
  g.translate(at.x, at.y, at.z);
  g.computeVertexNormals();
  if (colour) {
    const col = new Float32Array(p.count * 3);
    const nor = g.getAttribute('normal') as THREE.BufferAttribute;
    const cc = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const up = nor.getY(i);
      cc.copy(colour).lerp(ICE_SNOW, Math.max(0, up) * 0.45).lerp(ICE_WET, smooth(0.1, -0.15, p.getY(i)) * 0.6);
      col.set([cc.r, cc.g, cc.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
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
  for (const [k, id] of ['painter-pan', 'left-pan', 'stern-shelf', 'right-pan', 'right-floe', 'wake-pan', 'stake-pan', 'ridge-pan'].entries()) {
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
