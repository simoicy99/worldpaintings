import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { ball, lathe, place, rng, slab, stipple, tube, type Part, type V3 } from './make';
import { JETTY, WATER_Y, shoreX } from './terrain';
import type { Outline } from './traces';

/* ------------------------------------------------------------------ river */

const WATER = ['#7f8fa3', '#77899f', '#8a9aab', '#9faab2', '#6e8094', '#8590a8', '#8f9da0', '#b0b8bd'];

/**
 * The Seine outside the painter's frame. Inside the frame the painted water
 * lies on the river bed; this sheet starts exactly on the plane through the
 * painter's eye and the left edge of the canvas, so it never enters the opening.
 */
export function buildRiver(a: AtelierContext): void {
  const edge = (v: number): THREE.Vector3 => {
    const d = a.pixel(-0.008, v, 1).sub(a.eye);
    return a.eye.clone().addScaledVector(d, (WATER_Y - a.eye.y) / d.y);
  };
  const p1 = edge(1);
  const p2 = edge(0.4);
  const slope = (p2.x - p1.x) / (p2.z - p1.z);
  const frameX = (z: number) => (z > p1.z ? Infinity : p1.x + (z - p1.z) * slope);
  const inner = (z: number) => Math.min(shoreX(z) + 0.6, frameX(z));

  const zs: number[] = [];
  for (let z = 40; z > -150; z -= 0.5 + Math.abs(z) * 0.06) zs.push(z);
  const offs: number[] = [0];
  for (let s = 0.45; offs[offs.length - 1] < 175; s *= 1.16) offs.push(offs[offs.length - 1] + s);
  const rand = rng('seine');
  const mean = new THREE.Color('#8492a4');
  const cols = WATER.map((c) => new THREE.Color(c));
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  const LIM = 152;
  for (const z of zs) {
    const x0 = inner(z);
    for (const off of offs) {
      let x = x0 - off;
      let zz = z;
      const r = Math.hypot(x, zz);
      if (r > LIM) {
        x *= LIM / r;
        zz *= LIM / r;
      }
      const far = Math.hypot(x, zz) > 24;
      pos.push(x, far ? Math.max(WATER_Y, a.ground(x, zz) + 0.04) : WATER_Y, zz);
      c.copy(cols[Math.floor(rand() * cols.length)]).lerp(mean, Math.min(0.85, Math.hypot(x, zz) / 110));
      col.push(c.r, c.g, c.b);
    }
  }
  const n = offs.length;
  for (let i = 0; i + 1 < zs.length; i++) {
    for (let j = 0; j + 1 < n; j++) {
      const p = i * n + j;
      idx.push(p, p + n, p + 1, p + 1, p + n, p + n + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const m = a.material('#ffffff');
  m.vertexColors = true;
  m.roughness = 0.92;
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'river';
  mesh.receiveShadow = true;
  a.scene.add(mesh);
}

/* ------------------------------------------------------------------ jetty */

const PLANK = ['#a39a86', '#8f8674', '#b1a68e', '#7d7868', '#958b7c'];
const PLANK_SHADE = ['#5f6068', '#6b6a70', '#55585f'];

export function buildJetty(a: AtelierContext): THREE.Group {
  const g = a.group('jetty');
  const parts: Part[] = [];
  const zc = (JETTY.z0 + JETTY.z1) / 2;
  const zw = JETTY.z1 - JETTY.z0 + 0.7;
  const xa = JETTY.x0 - 0.3;
  const xb = JETTY.x1 + 0.25;
  const count = Math.round((xb - xa) / 0.2);
  for (let i = 0; i < count; i++) {
    const x = xa + (i + 0.5) * ((xb - xa) / count);
    parts.push({ geo: place(slab(0.18, 0.05, zw + (i % 3) * 0.03), [x, JETTY.y + 0.012, zc]), palette: PLANK, shade: PLANK_SHADE });
  }
  // stringers and plank skirts down to the water on both sides and the river end
  for (const z of [zc - zw / 2 + 0.03, zc + zw / 2 - 0.03]) {
    parts.push({ geo: place(slab(xb - xa, 0.62, 0.05), [(xa + xb) / 2, JETTY.y - 0.3, z]), palette: PLANK_SHADE.concat(PLANK[3]) });
  }
  parts.push({ geo: place(slab(0.05, 0.62, zw), [xa + 0.03, JETTY.y - 0.3, zc]), palette: PLANK_SHADE.concat(PLANK[3]) });
  // mooring posts
  const posts: [number, number][] = [];
  for (const x of [xa + 0.05, xa + 1.5, xa + 3.0, xa + 4.3]) for (const z of [zc - zw / 2 - 0.04, zc + zw / 2 + 0.04]) posts.push([x, z]);
  for (const [x, z] of posts) {
    parts.push({
      geo: tube(
        [
          [x, -1.0, z],
          [x + 0.01, 0, z],
          [x, x < xa + 1 ? 0.62 : 0.34, z],
        ],
        [0.075, 0.07, 0.062],
        8,
        2,
      ),
      palette: PLANK_SHADE.concat(PLANK),
    });
  }
  stipple(a, 'jetty:timber', parts, g);
  return g;
}

/* ------------------------------------------------------------------ boats */

/** Open hull along z with thickness: lofted U sections, pointed at both ends. */
function hull(len: number, beam: number, depth: number, sections = 14): THREE.BufferGeometry {
  const ring = 7;
  const pos: number[] = [];
  const idx: number[] = [];
  const shell = (scale: number, lift: number) => {
    for (let i = 0; i <= sections; i++) {
      const t = i / sections;
      const w = (beam / 2) * Math.pow(Math.sin(Math.PI * Math.min(0.985, Math.max(0.015, t))), 0.7) * scale;
      const sheer = depth * 0.25 * Math.pow(Math.abs(t - 0.5) * 2, 2);
      for (let j = 0; j < ring; j++) {
        const ph = (j / (ring - 1)) * Math.PI;
        pos.push(-Math.cos(ph) * w, sheer - Math.pow(Math.sin(ph), 0.75) * depth * scale + lift * Math.sin(ph), (t - 0.5) * len);
      }
    }
  };
  shell(1, 0);
  shell(0.9, 0.02);
  const per = (sections + 1) * ring;
  for (let i = 0; i < sections; i++) {
    for (let j = 0; j + 1 < ring; j++) {
      const p = i * ring + j;
      idx.push(p, p + 1, p + ring, p + 1, p + ring + 1, p + ring);
      const q = per + p;
      idx.push(q, q + ring, q + 1, q + 1, q + ring, q + ring + 1);
    }
    // gunwales joining the two shells
    for (const j of [0, ring - 1]) {
      const p = i * ring + j;
      const q = per + p;
      if (j === 0) idx.push(p, p + ring, q, q, p + ring, q + ring);
      else idx.push(p, q, p + ring, q, q + ring, p + ring);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

const SKIN = ['#c59a82', '#b98a78', '#d4ab8c'];
const STRAW = ['#c9b07a', '#b89c68', '#d6c08c'];
const WHITE = ['#cfc8b8', '#c8bfaf', '#b9b3ac', '#d9d2bf'];
const DARK = ['#4c4a53', '#5e5560', '#3f3d48', '#544c58'];

function rower(z: number, parts: Part[]): void {
  parts.push({
    geo: place(
      lathe([
        [0.13, 0.12],
        [0.15, 0.3],
        [0.17, 0.5],
        [0.13, 0.6],
        [0.05, 0.63],
        [0.045, 0.68],
      ]),
      [0, 0, z],
      [-0.25, 0, 0],
      [1, 1, 0.75],
    ),
    palette: WHITE,
    shade: ['#8f96a6', '#9aa0a8'],
  });
  parts.push({ geo: place(ball(0.085, 0.1, 0.09), [0, 0.74, z + 0.17]), palette: SKIN });
  parts.push({
    geo: place(
      lathe([
        [0.0005, 0.07],
        [0.07, 0.065],
        [0.075, 0.01],
        [0.14, 0],
        [0.0005, -0.005],
      ]),
      [0, 0.83, z + 0.17],
    ),
    palette: STRAW,
  });
  for (const s of [-1, 1]) {
    parts.push({
      geo: tube(
        [
          [s * 0.17, 0.55, z + 0.12],
          [s * 0.24, 0.38, z - 0.1],
          [s * 0.3, 0.33, z - 0.32],
        ],
        [0.045, 0.04, 0.035],
        6,
      ),
      palette: SKIN,
    });
    // oar: loom through the rigger out to a blade on the water
    parts.push({
      geo: tube(
        [
          [s * 0.2, 0.34, z - 0.34],
          [s * 0.75, 0.24, z - 0.3],
          [s * 2.3, -0.02, z - 0.1],
        ],
        [0.018, 0.02, 0.02],
        5,
        2,
      ),
      palette: PLANK,
    });
    parts.push({ geo: place(slab(0.5, 0.02, 0.13), [s * 2.5, -0.04, z - 0.08], [0.3, 0, -s * 0.16]), palette: ['#b8785c', '#a8674f'] });
  }
}

export function buildBoats(a: AtelierContext): void {
  const g = a.group('boats');
  // skiff moored on the downstream side of the jetty
  const skiff = new THREE.Group();
  skiff.name = 'skiff';
  skiff.position.set(JETTY.x0 + 1.9, WATER_Y + 0.1, JETTY.z1 + 1.05);
  skiff.rotation.y = Math.PI / 2 + 0.06;
  g.add(skiff);
  const sp: Part[] = [{ geo: hull(4.1, 1.15, 0.4), palette: ['#4f6a52', '#5d7758', '#43584a', '#6a7f5a'], shade: ['#3a4a4c', '#44525a'] }];
  for (const z of [-1.05, 0.1, 1.2]) sp.push({ geo: place(slab(0.86, 0.035, 0.2), [0, -0.1, z]), palette: PLANK });
  for (const s of [-1, 1]) {
    sp.push({
      geo: tube(
        [
          [s * 0.3, -0.08, -1.3],
          [s * 0.36, -0.05, 0.2],
          [s * 0.3, -0.06, 1.5],
        ],
        [0.022, 0.02, 0.03],
        5,
        2,
      ),
      palette: PLANK,
    });
  }
  stipple(a, 'skiff:hull', sp, skiff);
  // painter (rope) to the end post
  a.limb('skiff:rope', [JETTY.x0 - 0.05, WATER_Y + 0.22, JETTY.z1 + 1.0], [JETTY.x0 - 0.25, 0.5, JETTY.z1 + 0.39], 0.012, 0.012, '#b9ae94', g);

  // two-man scull out on the river, left of the frame
  const scull = new THREE.Group();
  scull.name = 'scull';
  scull.position.set(-13.5, WATER_Y + 0.08, -6.5);
  scull.rotation.y = 0.12;
  g.add(scull);
  const cp: Part[] = [{ geo: hull(7.6, 0.56, 0.2, 18), palette: ['#8a6a55', '#9a7a60', '#7a5c4c'], shade: ['#5a4f55'] }];
  rower(-0.7, cp);
  rower(0.9, cp);
  stipple(a, 'scull:crew', cp, scull);

  // small sailing boat far out, well left of the frame
  const sail = new THREE.Group();
  sail.name = 'sailboat';
  sail.position.set(-46, WATER_Y + 0.25, -21);
  sail.rotation.y = 0.5;
  g.add(sail);
  const lp: Part[] = [{ geo: hull(6.2, 1.9, 0.7), palette: ['#6a5a58', '#7a6862', '#5c5058'], shade: ['#4a4650'] }];
  lp.push({ geo: tube([[0, -0.4, 0.6], [0, 7.4, 0.6]], [0.06, 0.035], 6, 3), palette: PLANK });
  const cloth = (pts: V3[]): THREE.BufferGeometry => {
    const s = new THREE.BufferGeometry();
    s.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
    s.setIndex([0, 1, 2, 0, 2, 1]);
    return s;
  };
  // main and jib, each subdivided into bands so the dabs vary
  for (let i = 0; i < 6; i++) {
    const t0 = i / 6;
    const t1 = (i + 1) / 6;
    const y0 = 0.5 + t0 * 6.7;
    const y1 = 0.5 + t1 * 6.7;
    lp.push({ geo: cloth([[0, y0, 0.55], [0.25 * Math.sin(t0 * 3), y0, 0.55 - 2.9 * (1 - t0)], [0, y1, 0.55]]), palette: WHITE, shade: ['#aab0b6'] });
    lp.push({ geo: cloth([[0, y1, 0.55], [0.25 * Math.sin(t0 * 3), y0, 0.55 - 2.9 * (1 - t0)], [0.25 * Math.sin(t1 * 3), y1, 0.55 - 2.9 * (1 - t1)]]), palette: WHITE, shade: ['#aab0b6'] });
    lp.push({ geo: cloth([[0, y0 * 0.85, 0.66], [0.1, y0 * 0.85, 0.66 + 2.2 * (1 - t0)], [0, y1 * 0.85, 0.66]]), palette: WHITE, shade: ['#aab0b6'] });
    lp.push({ geo: cloth([[0, y1 * 0.85, 0.66], [0.1, y0 * 0.85, 0.66 + 2.2 * (1 - t0)], [0.1, y1 * 0.85, 0.66 + 2.2 * (1 - t1)]]), palette: WHITE, shade: ['#aab0b6'] });
  }
  stipple(a, 'sailboat:rig', lp, sail);
}

/* ------------------------------------------------------------------ bench and people */

const IRON = ['#3b3f46', '#4a4852', '#34383f'];
const BENCH_GREEN = ['#4f6a52', '#5d7758', '#43584a', '#587060'];

function benchParts(): Part[] {
  const parts: Part[] = [];
  for (let i = 0; i < 4; i++) parts.push({ geo: place(slab(1.7, 0.03, 0.085), [0, 0.46 - i * 0.004, -0.2 + i * 0.105]), palette: BENCH_GREEN, shade: ['#3a4a4c'] });
  for (let i = 0; i < 3; i++) parts.push({ geo: place(slab(1.7, 0.085, 0.028), [0, 0.6 + i * 0.125, 0.2 + i * 0.03], [-0.22, 0, 0]), palette: BENCH_GREEN, shade: ['#3a4a4c'] });
  for (const x of [-0.76, 0.76]) {
    parts.push({ geo: tube([[x, -0.03, -0.2], [x, 0.25, -0.24], [x, 0.44, -0.21]], [0.028, 0.022, 0.025], 6), palette: IRON });
    parts.push({ geo: tube([[x, -0.03, 0.27], [x, 0.3, 0.2], [x, 0.6, 0.2], [x, 0.94, 0.29]], [0.03, 0.024, 0.022, 0.02], 6), palette: IRON });
    parts.push({ geo: tube([[x, 0.62, 0.2], [x, 0.68, 0.0], [x, 0.62, -0.2], [x, 0.44, -0.22]], [0.02, 0.022, 0.02, 0.02], 6), palette: IRON });
    parts.push({ geo: tube([[x, 0.44, -0.21], [x, 0.43, 0.2]], [0.02, 0.02], 6, 2), palette: IRON });
  }
  return parts;
}

interface Wear {
  coat: string[];
  coatShade?: string[];
  skirt?: string[];
  hat: string[];
}

function headAndNeck(parts: Part[], y: number, z = 0): void {
  parts.push({ geo: place(ball(0.092, 0.112, 0.1), [0, y, z]), palette: SKIN, shade: ['#9a7c78'] });
  // hair worn up at the back, and the nose that gives the head a profile
  parts.push({ geo: place(ball(0.09, 0.1, 0.085), [0, y + 0.025, z + 0.04]), palette: ['#5a4640', '#4c3c3a', '#6a5248'] });
  parts.push({ geo: place(ball(0.018, 0.03, 0.03), [0, y - 0.01, z - 0.1]), palette: SKIN });
}

function topHat(parts: Part[], y: number, z = 0): void {
  parts.push({
    geo: place(
      lathe([
        [0.0005, -0.005],
        [0.14, 0],
        [0.14, 0.015],
        [0.085, 0.02],
        [0.08, 0.19],
        [0.092, 0.205],
        [0.0005, 0.205],
      ]),
      [0, y, z],
    ),
    palette: DARK,
  });
}

function bonnet(parts: Part[], y: number, color: string[], z = 0): void {
  parts.push({
    geo: place(
      lathe([
        [0.0005, -0.01],
        [0.17, -0.005],
        [0.16, 0.01],
        [0.1, 0.03],
        [0.085, 0.09],
        [0.05, 0.115],
        [0.0005, 0.12],
      ]),
      [0, y, z],
      [0.12, 0, 0],
    ),
    palette: color,
  });
  parts.push({ geo: place(ball(0.04, 0.035, 0.04), [0.07, y + 0.07, z - 0.05]), palette: ['#a8473f', '#b85a48'] });
}

/** Gentleman seated on the bench (hips at y 0.5, facing -z), one leg crossed, cane planted. */
function gentSeated(w: Wear): Part[] {
  const p: Part[] = [];
  const leg = ['#736f7a', '#666270', '#7d7884'];
  p.push({ geo: tube([[-0.1, 0.53, 0.04], [-0.11, 0.54, -0.36], [-0.1, 0.06, -0.42]], [0.085, 0.07, 0.05], 7), palette: leg });
  p.push({ geo: tube([[0.1, 0.53, 0.04], [0.06, 0.6, -0.34], [-0.2, 0.5, -0.5]], [0.085, 0.07, 0.05], 7), palette: leg });
  p.push({ geo: place(ball(0.05, 0.04, 0.12), [-0.1, 0.035, -0.5]), palette: DARK });
  p.push({ geo: place(ball(0.05, 0.04, 0.12), [-0.27, 0.48, -0.56], [0.5, 0.4, 0]), palette: DARK });
  p.push({
    geo: place(
      lathe([
        [0.17, 0.46],
        [0.18, 0.62],
        [0.2, 0.82],
        [0.21, 0.97],
        [0.17, 1.05],
        [0.07, 1.09],
        [0.055, 1.14],
      ]),
      [0, 0, 0.04],
      [0.06, 0, 0],
      [1, 1, 0.72],
    ),
    palette: w.coat,
    shade: w.coatShade,
  });
  headAndNeck(p, 1.24, 0.0);
  topHat(p, 1.33, 0.0);
  p.push({ geo: tube([[-0.21, 1.0, 0.04], [-0.26, 0.76, -0.04], [-0.14, 0.64, -0.26]], [0.06, 0.05, 0.04], 6), palette: w.coat, shade: w.coatShade });
  p.push({ geo: tube([[0.21, 1.0, 0.04], [0.3, 0.8, -0.1], [0.3, 0.74, -0.36]], [0.06, 0.05, 0.04], 6), palette: w.coat, shade: w.coatShade });
  p.push({ geo: tube([[0.3, 0.78, -0.38], [0.32, 0.0, -0.5]], [0.012, 0.012], 5, 2), palette: ['#6a4f3c'] });
  return p;
}

/** Lady seated (hips at y `seat`, facing -z); on grass the skirt pools wide. */
function ladySeated(w: Wear, seat: number): Part[] {
  const p: Part[] = [];
  const skirt = w.skirt ?? w.coat;
  if (seat > 0.3) {
    p.push({ geo: place(ball(0.36, 0.34, 0.5, 2), [0, 0.32, -0.18]), palette: skirt, shade: w.coatShade });
    p.push({ geo: place(ball(0.2, 0.18, 0.2), [0, 0.55, 0.16]), palette: skirt, shade: w.coatShade });
  } else {
    p.push({
      geo: place(
        lathe(
          [
            [0.54, -0.03],
            [0.52, 0.06],
            [0.43, 0.2],
            [0.28, 0.33],
            [0.14, 0.4],
          ],
          16,
        ),
        [0.04, 0, -0.16],
        [0, 0, 0],
        [1, 1, 1.15],
      ),
      palette: skirt,
      shade: w.coatShade,
    });
  }
  const y = seat - 0.5;
  p.push({
    geo: place(
      lathe([
        [0.12, 0.48],
        [0.1, 0.62],
        [0.14, 0.8],
        [0.16, 0.93],
        [0.13, 1.0],
        [0.05, 1.04],
        [0.045, 1.09],
      ]),
      [0, y, 0.02],
      [0.05, 0, 0],
      [1, 1, 0.8],
    ),
    palette: w.coat,
    shade: w.coatShade,
  });
  headAndNeck(p, y + 1.18);
  bonnet(p, y + 1.27, w.hat);
  p.push({ geo: tube([[-0.17, y + 0.95, 0.02], [-0.22, y + 0.72, -0.06], [-0.06, y + 0.6, -0.24]], [0.05, 0.04, 0.032], 6), palette: w.coat, shade: w.coatShade });
  p.push({ geo: tube([[0.17, y + 0.95, 0.02], [0.24, y + 0.74, -0.08], [0.2, y + 0.66, -0.26]], [0.05, 0.04, 0.032], 6), palette: w.coat, shade: w.coatShade });
  return p;
}

function parasolParts(hand: V3, hub: V3, radius: number, color: string[]): Part[] {
  const axis = new THREE.Vector3(hub[0] - hand[0], hub[1] - hand[1], hub[2] - hand[2]).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
  const dome = lathe(
    [
      [0.0005, 0.0],
      [radius * 0.4, -radius * 0.07],
      [radius * 0.75, -radius * 0.2],
      [radius, -radius * 0.38],
      [radius * 0.98, -radius * 0.4],
      [radius * 0.7, -radius * 0.24],
      [radius * 0.35, -radius * 0.12],
      [0.0005, -0.05],
    ],
    12,
  );
  dome.applyQuaternion(q);
  dome.translate(hub[0], hub[1], hub[2]);
  const tip: V3 = [hub[0] + axis.x * 0.09, hub[1] + axis.y * 0.09, hub[2] + axis.z * 0.09];
  return [
    { geo: dome, palette: color, shade: color.slice(1).concat('#7a5a55') },
    { geo: tube([hand, tip], [0.011, 0.009], 5, 2), palette: ['#6a4f3c', '#5a4636'] },
  ];
}

/** Standing gentleman in a pale summer coat and boater, weight on one leg, cane behind. */
function gentStanding(w: Wear): Part[] {
  const p: Part[] = [];
  const leg = ['#8c8690', '#7d7884', '#99929a'];
  p.push({ geo: tube([[-0.09, 0.9, 0], [-0.1, 0.48, -0.02], [-0.09, 0.03, 0]], [0.09, 0.07, 0.05], 7), palette: leg });
  p.push({ geo: tube([[0.09, 0.9, 0], [0.13, 0.48, -0.08], [0.15, 0.03, -0.1]], [0.09, 0.07, 0.05], 7), palette: leg });
  for (const [x, z] of [
    [-0.09, -0.05],
    [0.15, -0.15],
  ])
    p.push({ geo: place(ball(0.05, 0.04, 0.12), [x, 0.035, z]), palette: DARK });
  p.push({
    geo: place(
      lathe([
        [0.21, 0.78],
        [0.19, 0.95],
        [0.17, 1.12],
        [0.2, 1.3],
        [0.215, 1.43],
        [0.17, 1.51],
        [0.07, 1.54],
        [0.055, 1.6],
      ]),
      [0, 0, 0],
      [0, 0, 0],
      [1, 1, 0.68],
    ),
    palette: w.coat,
    shade: w.coatShade,
  });
  headAndNeck(p, 1.7);
  p.push({
    geo: place(
      lathe([
        [0.0005, -0.005],
        [0.15, 0],
        [0.15, 0.012],
        [0.09, 0.016],
        [0.09, 0.09],
        [0.0005, 0.095],
      ]),
      [0, 1.79, 0],
    ),
    palette: w.hat,
  });
  p.push({ geo: tube([[-0.22, 1.44, 0], [-0.27, 1.14, 0.03], [-0.2, 0.9, 0.12]], [0.06, 0.05, 0.04], 6), palette: w.coat, shade: w.coatShade });
  p.push({ geo: tube([[0.22, 1.44, 0], [0.28, 1.15, 0.06], [0.16, 0.98, 0.16]], [0.06, 0.05, 0.04], 6), palette: w.coat, shade: w.coatShade });
  p.push({ geo: tube([[-0.24, 0.95, 0.14], [0.36, 0.86, 0.2]], [0.012, 0.012], 5, 2), palette: ['#6a4f3c'] });
  return p;
}

export function buildBenchAndPeople(a: AtelierContext): void {
  // bench behind the painter, turned to the lawn and the river
  const bench = a.group('bench');
  bench.position.set(3.6, a.ground(3.6, 5.8), 5.8);
  bench.rotation.y = 0.42;
  stipple(a, 'bench:frame', benchParts(), bench);
  const gent = new THREE.Group();
  gent.position.set(-0.38, 0, 0);
  bench.add(gent);
  stipple(a, 'bench:gentleman', gentSeated({ coat: DARK, coatShade: ['#34343e'], hat: DARK }), gent);
  const lady = new THREE.Group();
  lady.position.set(0.36, 0, 0);
  lady.rotation.y = -0.2;
  bench.add(lady);
  stipple(
    a,
    'bench:lady',
    ladySeated({ coat: ['#9a6a62', '#8c5a56', '#a77a6c'], coatShade: ['#6a4f58'], skirt: ['#8d8794', '#7a7888', '#9b93a0', '#6d6f82'], hat: STRAW }, 0.5),
    lady,
  );
  a.block(3.6, 5.8, 0.8);

  // seated woman with an orange parasol, right of the frame on the lawn
  const single = a.group('lawn-single');
  single.position.set(5.6, a.ground(5.6, -1.4), -1.4);
  single.rotation.y = 1.9;
  const sp = ladySeated({ coat: ['#5a6680', '#4f5a74', '#66708a'], coatShade: ['#3f4660'], skirt: ['#c8bfaf', '#b9b3ac', '#d4cab6'], hat: ['#a8473f', '#b85a48', '#96403a'] }, 0);
  sp.push(...parasolParts([0.2, 0.66, -0.26], [0.34, 1.62, 0.06], 0.5, ['#b8785c', '#a8674f', '#c48a66', '#9a5c4a']));
  stipple(a, 'lawn-single:figure', sp, single);
  a.block(5.6, -1.4, 0.65);

  // gentleman pausing on the promenade
  const stroller = a.group('stroller');
  stroller.position.set(9.2, a.ground(9.2, 1.6), 1.6);
  stroller.rotation.y = -2.2;
  stipple(a, 'stroller:figure', gentStanding({ coat: ['#b3a48a', '#a39478', '#c0b296'], coatShade: ['#7d7884'], hat: STRAW }), stroller);
  a.block(9.2, 1.6, 0.3);
}

/* ------------------------------------------------------------------ painted figures seen from behind */

/** How a painted figure's back is dressed: fabric, collar, belt, hair and trims, all dabbed. */
export interface BackDress {
  folds: number;
  coat: string[];
  light: string[];
  collar: string[];
  belt: string[];
  hair: string[];
  accent?: string[];
  bustle?: boolean;
  tails?: boolean;
}

export const PARASOL_LADY_BACK: BackDress = {
  folds: 4,
  coat: ['#5e5c70', '#6a6880', '#55536a', '#4a4a5c'],
  light: ['#a9a6bd', '#b8b2c8', '#9b98ae', '#c6bfd0'],
  collar: ['#e4dfd0', '#cfc9bb', '#f0ead8'],
  belt: ['#2a2935', '#3a3848', '#58536a'],
  hair: ['#5a4640', '#4c3c3a', '#6a5248'],
  accent: ['#a8473f', '#b85a48', '#c9776a'],
  bustle: true,
};

export const COMPANION_BACK: BackDress = {
  folds: 2,
  coat: ['#5b5866', '#4f4d5c', '#666475'],
  light: ['#8f8ca0', '#7d7b8e'],
  collar: ['#e4dfd0', '#d8d2c2'],
  belt: ['#2b2a33', '#3a3945'],
  hair: ['#4a3e3e', '#3d3434'],
  tails: true,
};

const hitter = new THREE.Raycaster();
const BOTH_SIDES = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

/** Image-ray direction through (u, v), in world space. */
const rayDir = (a: AtelierContext, u: number, v: number): THREE.Vector3 => a.pixel(u, v, 1).sub(a.eye).normalize();

/** Far sheet of a relief volume along the painter ray through (u, v): the surface seen from behind. */
function backPoint(a: AtelierContext, volume: THREE.Object3D | null | undefined, u: number, v: number): THREE.Vector3 | null {
  if (!volume) return null;
  const proxy = new THREE.Mesh((volume as THREE.Mesh).geometry, BOTH_SIDES);
  hitter.set(a.eye, rayDir(a, u, v));
  const hits = hitter.intersectObject(proxy, false);
  return hits.length ? hits[hits.length - 1].point.clone() : null;
}

/** Forward depth (metres) of the far sheet at (u, v), in the painter's own terms. */
export function backDepth(a: AtelierContext, volume: THREE.Object3D | null | undefined, u: number, v: number): number | null {
  const p = backPoint(a, volume, u, v);
  return p ? a.eye.z - p.z : null;
}

/** The far sheet at (u, v), lifted off the surface toward the viewer behind. */
function skin(a: AtelierContext, volume: THREE.Object3D | null | undefined, u: number, v: number, lift: number): THREE.Vector3 | null {
  const p = backPoint(a, volume, u, v);
  return p ? p.addScaledVector(rayDir(a, u, v), lift) : null;
}

/** Left and right painted edges of an outline on image row v. */
function rowSpan(outline: Outline, v: number): [number, number] | null {
  const xs: number[] = [];
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ua, va] = outline[j];
    const [ub, vb] = outline[i];
    if (va > v !== vb > v) xs.push(ua + ((v - va) * (ub - ua)) / (vb - va));
  }
  return xs.length < 2 ? null : [Math.min(...xs), Math.max(...xs)];
}

/** A tube laid over the far sheet through the given painted points. */
function strand(a: AtelierContext, volume: THREE.Object3D | null | undefined, pts: [number, number][], lift: number, r: number, palette: string[]): Part | null {
  const world: V3[] = [];
  for (const [u, v] of pts) {
    const p = skin(a, volume, u, v, lift);
    if (p) world.push(p.toArray() as V3);
  }
  return world.length < 2 ? null : { geo: tube(world, [r, r * 0.9], 5, 3), palette };
}

/** A small swelling of cloth or hair on the far sheet. */
function swell(a: AtelierContext, volume: THREE.Object3D | null | undefined, u: number, v: number, lift: number, radii: V3, palette: string[]): Part | null {
  const p = skin(a, volume, u, v, lift);
  return p ? { geo: place(ball(radii[0], radii[1], radii[2]), p.toArray() as V3), palette } : null;
}

/**
 * Dresses the back of a painted figure. Every piece is a stipple mesh lifted off
 * the far sheet of its own relief volume, so it cannot drift from the body, and
 * none of it adds to the walkable footprint.
 */
export function dressBack(a: AtelierContext, parent: THREE.Object3D, name: string, outline: Outline, d: BackDress): void {
  const volume = parent.getObjectByName(`${name}:volume`);
  const vs = outline.map(([, v]) => v);
  const top = Math.min(...vs);
  const span = Math.max(...vs) - top;
  const row = (f: number) => top + f * span;
  // points along an image row across fraction t0 to t1 of its painted width
  const across = (v: number, t0: number, t1: number, n: number): [number, number][] => {
    const s = rowSpan(outline, v);
    if (!s) return [];
    const out: [number, number][] = [];
    for (let i = 0; i <= n; i++) out.push([s[0] + (s[1] - s[0]) * (t0 + ((t1 - t0) * i) / n), v]);
    return out;
  };
  // a run down the figure at fraction t of each row's width
  const down = (t: number, v0: number, v1: number, n: number): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const v = v0 + ((v1 - v0) * i) / n;
      const s = rowSpan(outline, v);
      if (s) out.push([s[0] + (s[1] - s[0]) * t, v]);
    }
    return out;
  };
  const centre = (v: number): number => {
    const s = rowSpan(outline, v);
    return s ? (s[0] + s[1]) / 2 : 0;
  };
  const parts: Part[] = [];
  const add = (p: Part | null): void => {
    if (p) parts.push(p);
  };

  // pointillist folds down the skirt, light and shade dabs together
  for (let k = 0; k < d.folds; k++) {
    add(strand(a, volume, down((k + 1) / (d.folds + 1), row(0.24), row(0.92), 14), 0.016, 0.012, d.light.concat(d.coat)));
  }
  // seam up the centre back
  add(strand(a, volume, down(0.5, row(0.3), row(0.9), 12), 0.01, 0.007, ['#2c2b36', '#34323f']));
  // waistband, then a collar in two layers standing off the neck
  add(strand(a, volume, across(row(0.42), 0.03, 0.97, 12), 0.022, 0.018, d.belt));
  add(strand(a, volume, across(row(0.2), 0.1, 0.9, 10), 0.02, 0.018, d.collar));
  add(strand(a, volume, across(row(0.235), 0.06, 0.94, 12), 0.04, 0.014, d.light.concat(d.collar)));
  // shoulders and the sleeves running down either edge
  for (const t of [0.04, 0.96]) {
    const s = rowSpan(outline, row(0.27));
    if (s) add(swell(a, volume, s[0] + (s[1] - s[0]) * t, row(0.27), 0.03, [0.045, 0.04, 0.05], d.coat));
    add(strand(a, volume, down(t, row(0.28), row(0.5), 6), 0.03, 0.024, d.coat));
  }
  if (d.bustle) add(swell(a, volume, centre(row(0.68)), row(0.68), 0.06, [0.12, 0.09, 0.05], d.light));
  if (d.tails) for (const t of [0.12, 0.88]) add(strand(a, volume, down(t, row(0.6), row(0.95), 6), 0.02, 0.02, d.coat));
  // hair up at the back of the head, and a ribbon round it
  add(swell(a, volume, centre(row(0.05)), row(0.05), 0.02, [0.04, 0.035, 0.035], d.hair));
  if (d.accent) add(strand(a, volume, across(row(0.08), 0.08, 0.92, 10), 0.016, 0.014, d.accent));

  if (parts.length) stipple(a, `${name}:back`, parts, parent);
}

/** Ribs and two panel seams on the far sheet of a parasol canopy, running from the shaft's end to the rim. */
export function dressCanopy(a: AtelierContext, parent: THREE.Object3D, name: string, outline: Outline, depth: number, hub: [number, number]): void {
  const volume = parent.getObjectByName(`${name}:volume`);
  const rib = ['#5b5a66', '#6c6a78', '#2e2d36', '#b8a36a'];
  const parts: Part[] = [];
  const lerp = (p: [number, number], q: [number, number], t: number): [number, number] => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  for (let i = 0; i < outline.length; i += 3) {
    const [ru, rv] = outline[i];
    const mid = lerp(hub, [ru, rv], 0.5);
    const h = skin(a, volume, hub[0], hub[1], 0.01);
    const m = skin(a, volume, mid[0], mid[1], 0.02);
    if (!h || !m) continue;
    const r = a.pixel(ru, rv, depth);
    parts.push({ geo: tube([h.toArray(), m.toArray(), r.toArray()] as V3[], [0.007, 0.006, 0.005], 5, 3), palette: rib });
  }
  // two panel seams, each a ring of the canopy scaled in toward the hub
  for (const f of [0.35, 0.6]) {
    const ring: [number, number][] = outline.filter((_, i) => i % 2 === 0).map((q) => lerp(hub, q, f));
    ring.push(ring[0]);
    const seam = strand(a, volume, ring, 0.012, 0.006, ['#2e2d36', '#3a3946']);
    if (seam) parts.push(seam);
  }
  if (parts.length) stipple(a, `${name}:ribs`, parts, parent);
}
