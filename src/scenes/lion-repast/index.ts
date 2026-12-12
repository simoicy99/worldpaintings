import * as THREE from 'three';
import { makeAtelier, type AtelierContext } from '../../atelier';
import {
  arcPoints,
  bananaLeaf,
  bell,
  C,
  featherPalm,
  grassClump,
  lotus,
  PAL,
  plume,
  rock,
  rosette,
  Sculpt,
  sequence,
  smoothLine,
  starLily,
  stemTree,
  V,
  type Keep,
  type V3,
} from './flora';
import { leafMaterial, paintLeafRelief } from './leaf';
import { buildLion, paintSeen } from './lion';
import * as T from './traces';

/**
 * Henri Rousseau, The Repast of the Lion (ca. 1907).
 *
 * The painter stands in a small clearing, eye 1.6 m, looking 4° upward at a
 * low sun over the hills. With that camera the bottom edge of the canvas
 * meets level ground 5.6 m ahead, so everything lower in the picture is a
 * plant standing in front: the sword rosette and its white plume at the left
 * (3.2–3.6 m), grass at the right (4 m), black stems with banana leaves and
 * hanging flowers on both sides (4.4–5.4 m). The lion lies 6.8 m ahead behind
 * a last rank of grass; a round-leaf shrub (9.5 m) and a feather-palm thicket
 * (11.5 m) close the view, and the sun sits on the far wall.
 *
 * Every painted object is traced on the museum image (traces.ts) and stands
 * at its own distance. The black stems and arching branches are modelled and
 * erased from the paint. What the canvas cannot show is modelled: the lion's
 * body and tail, the back of the plume, the rest of the rosette, stalks to
 * the ground, and the jungle to the sides and behind. Modelled parts are
 * tested against the painter's frame one by one and dropped unless they are
 * outside it or behind a nearer painted object, so the opening is the canvas.
 */

const EYE = 1.6;
const FOV = 40;
const PITCH = 4;
const FAR = 46;
const RANGE = 13;

/** mossy rise right of the lion: the second destination */
const RISE: [number, number] = [2.2, -7.4];
const height = (x: number, z: number): number => {
  const dx = x - RISE[0];
  const dz = z - RISE[1];
  return 0.8 * Math.exp(-(dx * dx + dz * dz) / 2.2);
};

/** forward distances of the painted planes, metres */
const D = {
  yucca: 3.2,
  plume: 3.6,
  grassRight: 4.0,
  grassCentre: 4.2,
  yellowLeft: [4.9, 4.6, 4.4],
  leavesLeft: [5.3, 5.0, 4.9, 4.7, 4.6],
  stemsLeft: [5.3, 5.1, 5.25, 5.0],
  blueCentre: 5.4,
  stemsRight: [5.0, 5.3],
  leavesRight: [5.2, 5.4, 5.1, 5.3, 5.0, 4.9, 5.1, 5.0, 5.1, 4.75],
  yellowRight: [4.8, 4.9, 4.6, 4.3, 4.4],
  blueRight: 4.55,
  pink: 4.85,
  grassLion: 5.5,
  prey: 6.55,
  lion: 6.8,
  shrub: 9.5,
  thicket: 11.5,
  sun: 44,
};

/** trodden lines on the plan (x, z); plants keep clear of them */
const TRAIL_REAR: [number, number][] = [[0.5, 11.5], [1.2, 7.6], [-0.6, 4.6], [0.3, 2.1], [0, 0], [0, -1.7]];
const TRAIL_LION: [number, number][] = [[0, -1.7], [0, -3.2], [-0.3, -4.4], [-1.3, -5.3], [-1.35, -6.5]];
/** round the flowering stems to the lion's open flank; a spur climbs the rise */
const TRAIL_RISE: [number, number][] = [[0, 0], [1.4, -0.9], [3.1, -2.6], [3.5, -4.8], [2.7, -6.0], [1.4, -5.85]];
const TRAIL_SPUR: [number, number][] = [[2.7, -6.0], [3.2, -6.9], [2.2, -7.4]];

function nearTrail(x: number, z: number, clear: number): boolean {
  for (const line of [TRAIL_REAR, TRAIL_LION, TRAIL_RISE, TRAIL_SPUR]) {
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, az] = line[i];
      const [bx, bz] = line[i + 1];
      const ex = bx - ax;
      const ez = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
      if (Math.hypot(ax + ex * t - x, az + ez * t - z) < clear) return true;
    }
  }
  return false;
}

function inside(poly: T.Outline, u: number, v: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ui, vi] = poly[i];
    const [uj, vj] = poly[j];
    if (vi > v !== vj > v && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) hit = !hit;
  }
  return hit;
}

function build(a: AtelierContext): void {
  // the modelled jungle: vertex colours, banana leaves with painted ribs and undersides (leaf.ts)
  const paint = leafMaterial(a);

  const px = (u: number, v: number, depth: number): V3 => a.pixel(u, v, depth);
  const onGround = (x: number, z: number, lift = 0): V3 => V(x, a.ground(x, z) + lift, z);
  const aspect = a.size.aspect;

  /* ---------------------------------------------------------------- frame guard */

  interface Cover {
    outline: T.Outline;
    depth: number;
    box: [number, number, number, number];
  }
  const covers: Cover[] = [];
  const cover = (outline: T.Outline, depth: number): void => {
    let u0 = 1;
    let v0 = 1;
    let u1 = 0;
    let v1 = 0;
    for (const [u, v] of outline) {
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    covers.push({ outline, depth, box: [u0, v0, u1, v1] });
  };
  const tmp = V(0, 0, 0);
  /** true when the point cannot be seen in the opening view: out of frame or behind a nearer painted object */
  const unseen = (p: V3): boolean => {
    const q = a.project(p);
    if (!q) return true;
    const pad = 0.012;
    if (q.u < -pad || q.u > 1 + pad || q.v < -pad || q.v > 1 + pad) return true;
    const d = -p.z;
    const covered = (u: number, v: number): boolean => {
      for (const c of covers) {
        if (c.depth >= d || u < c.box[0] || u > c.box[2] || v < c.box[1] || v > c.box[3]) continue;
        if (inside(c.outline, u, v)) return true;
      }
      return false;
    };
    // well inside the painted contours: a relief's own rim is a little softer than its trace
    const m = 0.01;
    return covered(q.u, q.v) && covered(q.u - m, q.v) && covered(q.u + m, q.v) && covered(q.u, q.v - m * 1.4) && covered(q.u, q.v + m * 1.4);
  };
  /** keeps a newly sculpted piece only if every vertex of it is unseen from the easel */
  const guard = (s: Sculpt): Keep => (make) => {
    const n = s.count;
    make();
    for (let i = n; i < s.count; i++) {
      if (!unseen(s.vertex(i, tmp))) {
        s.rollback(n);
        return false;
      }
    }
    return true;
  };

  const finish = (s: Sculpt, name: string, parent: THREE.Object3D = a.scene): THREE.Mesh | null => {
    if (s.count === 0) return null;
    const m = new THREE.Mesh(s.geometry(), paint);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  /** closed strip round a painted line, for erasing it from the paint */
  const ribbon = (line: T.Outline, half: number): T.Outline => {
    const left: T.Outline = [];
    const right: T.Outline = [];
    for (let i = 0; i < line.length; i++) {
      const p = line[Math.max(0, i - 1)];
      const q = line[Math.min(line.length - 1, i + 1)];
      const tx = (q[0] - p[0]) * aspect;
      const ty = q[1] - p[1];
      const l = Math.hypot(tx, ty) || 1;
      const nx = (-ty / l) * half;
      const ny = (tx / l) * half * aspect;
      left.push([line[i][0] + nx, line[i][1] + ny]);
      right.push([line[i][0] - nx, line[i][1] - ny]);
    }
    return [...left, ...right.reverse()];
  };
  /** metres spanned by `du` of image width at depth */
  const span = (du: number, depth: number): number => px(0.5 + du, 0.5, depth).x - px(0.5, 0.5, depth).x;

  interface ReliefSpec {
    name: string;
    outline: T.Outline;
    depth: number;
    thickness: number;
    color: string;
    shape?: 'rounded' | 'hard' | 'cloth' | 'foliage';
    relief?: number;
    base?: boolean;
    /** own dim colour for the parts the low sun behind never reaches (unpainted faces would otherwise go black) */
    glow?: string;
  }
  const relief = (o: ReliefSpec): THREE.Group => {
    const { glow, ...rest } = o;
    const g = a.relief(rest);
    cover(o.outline, o.depth);
    if (glow) {
      g.traverse((m) => {
        const mat = (m as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (mat && mat.emissive) mat.emissive.set(glow);
      });
    }
    return g;
  };

  /* ================================================================ the painted jungle */

  /* ---------------------------------------------------------------- sun */
  {
    const sun = relief({ name: 'sun', outline: T.sun, depth: D.sun, thickness: 0.5, color: '#e7edf0', shape: 'hard', base: false });
    a.mark('sun', sun, px(0.469643, 0.287892, D.sun - 0.05));
  }

  /* ---------------------------------------------------------------- far foliage */
  const thicket = relief({ name: 'palm-thicket', outline: T.palmThicket, depth: D.thicket, thickness: 1.6, color: '#162a26', shape: 'foliage', glow: '#1d3a3a' });
  const shrub = relief({ name: 'leaf-shrub', outline: T.leafShrub, depth: D.shrub, thickness: 1.5, color: '#0f2224', shape: 'foliage', glow: '#0e2f35' });

  /* ---------------------------------------------------------------- lion and prey */
  const grassLion = relief({ name: 'grass-lion', outline: T.grassLion, depth: D.grassLion, thickness: 0.07, color: '#11302a', shape: 'hard', relief: 0.5, base: false, glow: '#123a34' });
  const prey = relief({ name: 'prey', outline: T.prey, depth: D.prey, thickness: 0.15, color: '#7a5a27', shape: 'rounded', base: false });
  // The painted contour is registered with the kit (so nothing behind keeps a ghost of it) but not shown:
  // the animal is sculpted, and carries the canvas on every surface the painter saw.
  const lionGroup = relief({ name: 'lion', outline: T.lion, depth: D.lion, thickness: 0.03, color: '#3d2510', shape: 'hard', relief: 0.5, base: false });
  lionGroup.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) m.visible = false;
  });
  const lion = buildLion(a, T.lion, lionGroup);
  a.mark('lion', lion.group, px(0.482143, 0.748518, (lion.depthAt(0.482143, 0.748518) ?? D.lion) - 0.02));
  a.erase(T.tailTuft, 5);
  // the animal and its meal are solid: body, forelegs and prey
  a.block(-0.12, -7.05, 0.5);
  a.block(-0.3, -7.75, 0.5);
  a.block(-0.42, -8.4, 0.45);
  a.rectBlock(-0.55, -6.9, 0.45, -6.3);
  void prey;

  /* ---------------------------------------------------------------- the lion's lair: ground, litter, grass at its flanks */
  {
    // Everything here is real and stands round the animal. A piece is kept if the painter cannot see it,
    // or if what he sees of it lies in the grass he painted at the lion's flanks; there it takes the canvas.
    const s = new Sculpt();
    const inGrass = (u: number, v: number): boolean => inside(T.denLeft, u, v) || inside(T.denRight, u, v);
    const keep: Keep = (make) => {
      const n = s.count;
      make();
      for (let i = n; i < s.count; i++) {
        const p = s.vertex(i, tmp);
        const q = a.project(p);
        if (q && inside(T.lion, q.u, q.v)) {
          // on the animal's own patch of canvas only what the sculpture itself hides may stand
          const front = lion.depthAt(q.u, q.v);
          if (front !== null && -p.z > front + 0.04) continue;
          s.rollback(n);
          return false;
        }
        if (unseen(p)) continue;
        if (!q || !inGrass(q.u, q.v)) {
          s.rollback(n);
          return false;
        }
      }
      return true;
    };
    const r = sequence(77);
    const noise = (x: number, z: number): number => 0.5 + 0.25 * Math.sin(x * 3.1 + 1.3 * Math.sin(z * 2.3)) + 0.25 * Math.sin(z * 4.7 + 1.7 * Math.sin(x * 3.9));
    const EARTH = [C('#12302f'), C('#1b4038'), C('#24493a'), C('#33402a'), C('#163540')];
    const soil = (x: number, z: number): THREE.Color => {
      const n = noise(x, z);
      const c = EARTH[0].clone().lerp(EARTH[1], Math.min(1, n * 1.6)).lerp(EARTH[2], Math.max(0, n - 0.55) * 1.6);
      c.lerp(EARTH[3], 0.7 * Math.max(0, noise(x * 0.6 + 4, z * 0.6) - 0.55) * 2).lerp(EARTH[4], 0.5 * Math.max(0, noise(z * 0.8, x * 0.8 + 2) - 0.6) * 2);
      // darker where the body lies on it
      const d = lion.distance(x, z);
      return c.multiplyScalar(0.35 + 0.65 * Math.min(1, Math.max(0, (d - 0.15) / 0.55)));
    };
    // layered ground: a mottled, slightly uneven floor of shade lying over the bare plane round the animal.
    // Where the painter sees the ground, and at its outer edge, it carries the canvas and so joins the plane.
    {
      const fl = new Sculpt();
      const cell = 0.22;
      const x0 = -2.7;
      const z0 = -9.6;
      const nx = 26;
      const nz = 19;
      const lift = (x: number, z: number): number => 0.02 + 0.03 * noise(x * 2.2, z * 2.2);
      const open: boolean[][] = [];
      for (let i = 0; i <= nx; i++) {
        open.push([]);
        for (let j = 0; j <= nz; j++) open[i].push(!unseen(onGround(x0 + i * cell, z0 + j * cell, 0.03)));
      }
      const canvasAt = (i: number, j: number): number => {
        if (i <= 0 || j <= 0 || i >= nx || j >= nz) return 1;
        for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) if (open[i + di][j + dj]) return 1;
        return lion.distance(x0 + i * cell, z0 + j * cell) > 1.7 ? 1 : 0;
      };
      const corner = (i: number, j: number): V3 => onGround(x0 + i * cell, z0 + j * cell, lift(x0 + i * cell, z0 + j * cell));
      const tone = (i: number, j: number): THREE.Color => soil(x0 + i * cell, z0 + j * cell);
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++) {
          if (canvasAt(i, j) + canvasAt(i + 1, j) + canvasAt(i + 1, j + 1) + canvasAt(i, j + 1) === 4) continue;
          fl.quad(corner(i, j + 1), corner(i + 1, j + 1), corner(i + 1, j), corner(i, j), tone(i, j + 1), tone(i + 1, j + 1), tone(i + 1, j), tone(i, j));
        }
      }
      if (fl.count > 0) {
        const g = fl.geometry();
        paintSeen(a, g, (p) => canvasAt(Math.round((p.x - x0) / cell), Math.round((p.z - z0) / cell)));
        const m = new THREE.Mesh(g, lion.skin);
        m.name = 'lion:lair-floor';
        m.receiveShadow = true;
        lionGroup.add(m);
      }
    }
    // fallen leaves, thickest against the animal and under its paws
    const LITTER = [C('#2c2c16'), C('#2e2814'), C('#173328'), C('#3d3418'), C('#11292a'), C('#262414'), C('#1f3d30')];
    for (let i = 0; i < 520; i++) {
      const ang = r() * 6.28;
      const rad = 0.25 + 1.9 * r() * r();
      const cx = -0.25 + Math.cos(ang) * rad * 1.1;
      const cz = -7.5 + Math.sin(ang) * rad * 1.5;
      const d = lion.distance(cx, cz);
      if (d < 0.3 && r() < 0.8) continue;
      const az = r() * 6.28;
      const len = 0.07 + 0.09 * r();
      const base = onGround(cx, cz, 0.06 + 0.03 * r());
      const c0 = LITTER[Math.floor(r() * LITTER.length)].clone().multiplyScalar(0.7 + 0.5 * r());
      keep(() => s.blade(arcPoints(base, az, 0.12 + 0.3 * r(), len, 0.5 + r(), 3), len * (0.35 + 0.25 * r()), { profile: 'leaf', c0, c1: c0.clone().multiplyScalar(1.25), fold: 0.25 }));
    }
    // grass standing at both flanks where the painter put it, and low growth about the paws and tail
    const flank = (u0: number, u1: number, d0: number, d1: number, count: number, tall: number): void => {
      for (let i = 0; i < count; i++) {
        const d = d0 + (d1 - d0) * r();
        const base = px(u0 + (u1 - u0) * r(), 0.9, d);
        if (lion.distance(base.x, base.z) < 0.34) continue;
        grassClump(s, V(base.x, 0, base.z), 7, tall * (0.6 + 0.5 * r()), 0.1, 7000 + i + Math.round(u0 * 1000), keep, a.ground);
      }
    };
    flank(0.34, 0.44, 6.75, 7.5, 34, 1.25);
    flank(0.524, 0.6, 6.95, 7.6, 30, 1.25);
    flank(0.36, 0.62, 7.4, 9.2, 60, 0.7);
    flank(0.4, 0.62, 6.0, 6.7, 26, 0.28);
    const low: [number, number, number, number][] = [
      [-1.05, -6.75, 0.34, 1], [0.78, -6.6, 0.3, 2], [0.62, -7.55, 0.42, 3], [-1.15, -7.9, 0.4, 4], [0.5, -8.6, 0.38, 5],
      [-0.2, -9.1, 0.45, 6], [-1.2, -8.9, 0.36, 7], [1.15, -7.9, 0.4, 8], [0.25, -6.05, 0.22, 9], [-0.7, -6.15, 0.24, 10],
    ];
    for (const [x, z, size, seed] of low) {
      rosette(s, onGround(x, z, 0.02), { count: 11, length: size, width: size * 0.26, seed: 300 + seed, lift: [0.1, 1.2], droop: 1.2, profile: seed % 2 ? 'leaf' : 'sword' }, keep);
    }
    if (s.count > 0) {
      const g = s.geometry();
      paintSeen(a, g, (p) => !unseen(p));
      const m = new THREE.Mesh(g, lion.skin);
      m.name = 'lion:lair';
      m.castShadow = true;
      m.receiveShadow = true;
      lionGroup.add(m);
    }
  }

  /* ---------------------------------------------------------------- left: stems, leaves, yellow flowers */
  const leftTree = a.group('left-stems');
  {
    const s = new Sculpt();
    T.stemsLeft.forEach(([u0, v0, u1, w], i) => {
      const d = D.stemsLeft[i];
      const top = px(u0, v0, d);
      const low = px(u1, 0.8, d);
      const k = (top.y - a.ground(low.x, low.z) + 0.05) / (top.y - low.y);
      const foot = top.clone().lerp(low, k);
      const r = span(w, d) / 2;
      s.tube([foot, foot.clone().lerp(top, 0.5), top], r * 1.08, r, PAL.stem, PAL.stem.clone().lerp(PAL.stemLit, 0.4), 9);
      a.erase(ribbon([[u0, v0 - 0.004], [u1, 0.8]], w / 2 + 0.003), 3);
      a.block(foot.x, foot.z, r);
    });
    // arching branches run forward from the stems to the flowers they carry
    const ends = [5.0, D.yellowLeft[0] + 0.05, D.yellowLeft[2] + 0.05, D.yellowLeft[1] + 0.05];
    const starts = [D.stemsLeft[0], D.stemsLeft[0], D.stemsLeft[0], D.stemsLeft[3]];
    T.arcsLeft.forEach((line, i) => {
      const pts = line.map(([u, v], k) => px(u, v, starts[i] + (ends[i] - starts[i]) * (k / (line.length - 1))));
      s.tube(smoothLine(pts, 18), 0.024, 0.014, PAL.stem, PAL.stemLit, 6, false);
      a.erase(ribbon(line, 0.0045), 2);
    });
    finish(s, 'left-stems:wood', leftTree);
  }
  T.leavesLeft.forEach((outline, i) => {
    const g = relief({ name: `left-leaf:${i + 1}`, outline, depth: D.leavesLeft[i], thickness: 0.1, color: i === 3 ? '#3d4728' : '#12332a', shape: 'rounded', base: false });
    leftTree.add(g);
    paintLeafRelief(a, g, outline, D.leavesLeft[i], T.stemsLeft.map((t) => t[0]));
  });
  const yellowLeft = T.yellowLeft.map((outline, i) =>
    relief({ name: `yellow-left:${i + 1}`, outline, depth: D.yellowLeft[i], thickness: 0.4, color: '#946614', shape: 'rounded', base: false }),
  );
  a.mark('yellow-left', yellowLeft[0], px(0.252976, 0.2337, D.yellowLeft[0] - 0.1));

  /* ---------------------------------------------------------------- left: white plume over the sword rosette */
  const plumeGroup = relief({ name: 'white-flower', outline: T.whitePlume, depth: D.plume, thickness: 0.8, color: '#9aa6a8', shape: 'foliage', base: false });
  a.mark('white-flower', plumeGroup, px(0.133929, 0.348857, D.plume - 0.08));
  const yucca = relief({ name: 'sword-rosette', outline: T.yucca, depth: D.yucca, thickness: 0.7, color: '#0e2c28', shape: 'foliage', base: false });
  {
    const s = new Sculpt();
    const keep = guard(s);
    // back of the plume: petal tiers round the far half, and its stalk
    const footP = px(0.128, 0.745, D.plume + 0.12);
    const topP = px(0.134, 0.312, D.plume + 0.12);
    plume(s, footP, topP.y - footP.y, 0.4, 11, [0.3, Math.PI - 0.3], keep);
    const heart = px(0.155, 0.78, D.yucca + 0.25);
    keep(() => s.tube([onGround(heart.x, heart.z, -0.05), heart, footP], 0.07, 0.05, PAL.swordDark, PAL.sword, 7, false));
    finish(s, 'white-flower:back', plumeGroup);

    // the rosette all round: trunk to the ground, blades to the sides, back and down
    const y = new Sculpt();
    const keepY = guard(y);
    keepY(() => y.tube([onGround(heart.x, heart.z, -0.05), heart.clone().add(V(0, -0.5, 0)), heart], 0.2, 0.13, PAL.swordDark, PAL.sword, 9, false));
    rosette(y, heart, { count: 44, length: 1.45, width: 0.24, seed: 7, lift: [-0.45, 1.25], droop: 1.0 }, keepY);
    rosette(y, heart.clone().add(V(0, -0.35, 0)), { count: 26, length: 1.5, width: 0.3, seed: 8, lift: [-0.9, 0.1], droop: 0.7 }, keepY);
    finish(y, 'sword-rosette:blades', yucca);
    a.block(heart.x, heart.z, 0.5);
    a.block(footP.x, footP.z, 0.42);
  }

  /* ---------------------------------------------------------------- centre: blue flower on its stalk */
  {
    const blue = relief({ name: 'blue-centre', outline: T.blueCentre, depth: D.blueCentre, thickness: 0.32, color: '#0e2a52', shape: 'rounded', base: false });
    const s = new Sculpt();
    const d = D.blueCentre + 0.04;
    const line: T.Outline = [...T.blueStalk, [0.59, 0.8], [0.6, 0.9]];
    const pts = line.map(([u, v]) => px(u, v, d));
    const foot = pts[pts.length - 1].clone();
    foot.y = a.ground(foot.x, foot.z) - 0.03;
    s.tube(smoothLine([...pts, foot], 14), 0.016, 0.022, C('#2c6a55'), C('#1d4a40'), 5, false);
    // the far side of the flower: sepals behind the painted petals
    const back = px(0.53, 0.56, D.blueCentre + 0.1);
    const keep = guard(s);
    for (let i = 0; i < 5; i++) keep(() => s.blade(arcPoints(back, 0.5 + i * 0.55, 0.5, 0.22, -0.4, 4), 0.14, { profile: 'petal', c0: PAL.blueDeep, c1: PAL.blue, fold: 0.3 }));
    finish(s, 'blue-centre:stalk', blue);
    a.erase(ribbon(T.blueStalk, 0.005), 2);
    a.block(foot.x, foot.z, 0.05);
  }

  /* ---------------------------------------------------------------- right: stems, leaves, flowers */
  const rightTree = a.group('right-stems');
  {
    const s = new Sculpt();
    T.stemsRight.forEach(([u0, v0, u1, w], i) => {
      const d = D.stemsRight[i];
      const top = px(u0, v0, d);
      const low = px(u1, 0.8, d);
      const k = (top.y - a.ground(low.x, low.z) + 0.05) / (top.y - low.y);
      const foot = top.clone().lerp(low, k);
      const r = span(w, d) / 2;
      s.tube([foot, foot.clone().lerp(top, 0.5), top], r * 1.08, r, PAL.stem, PAL.stem.clone().lerp(PAL.stemLit, 0.4), 9);
      // the short stem shows only above the leaves; the tall one down to the flowers
      a.erase(ribbon([[u0, v0 - 0.004], [u0 + (u1 - u0) * 0.5, i === 0 ? 0.52 : 0.27]], w / 2 + 0.003), 3);
    });
    const depths = [[4.85, 5.0], [4.95, 5.0], [5.0, 5.0], [5.0, 5.0]];
    T.arcsRight.forEach((line, i) => {
      const [d0, d1] = depths[i];
      const pts = line.map(([u, v], k) => px(u, v, d0 + (d1 - d0) * Math.min(1, (k / (line.length - 1)) * 1.6)));
      s.tube(smoothLine(pts, 18), 0.024, 0.016, PAL.stem, PAL.stemLit, 6, false);
      a.erase(ribbon(line, 0.0045), 2);
    });
    finish(s, 'right-stems:wood', rightTree);
  }
  T.leavesRight.forEach((outline, i) => {
    const olive = i === 1 || i === 3;
    const g = relief({ name: `right-leaf:${i + 1}`, outline, depth: D.leavesRight[i], thickness: 0.1, color: olive ? '#474a2a' : '#12332a', shape: 'rounded', base: false });
    rightTree.add(g);
    paintLeafRelief(a, g, outline, D.leavesRight[i], T.stemsRight.map((t) => t[0]));
  });
  const yellowRight = T.yellowRight.map((outline, i) =>
    relief({ name: `yellow-right:${i + 1}`, outline, depth: D.yellowRight[i], thickness: 0.4, color: '#946614', shape: 'rounded', base: false }),
  );
  a.mark('yellow-right', yellowRight[0], px(0.729762, 0.298052, D.yellowRight[0] - 0.1));
  const blueRight = relief({ name: 'blue-right', outline: T.blueRight, depth: D.blueRight, thickness: 0.3, color: '#0e2a52', shape: 'rounded', base: false });
  const pink = relief({ name: 'pink-flower', outline: T.pink, depth: D.pink, thickness: 0.3, color: '#8f5a43', shape: 'rounded', base: false });
  {
    // stalks: the two upper bells hang from the arches, the others stand on stalks from the ground
    const s = new Sculpt();
    const GREEN = C('#2c6a55');
    const DEEP = C('#0e2c28');
    s.tube(smoothLine([px(0.722, 0.372, D.yellowRight[2] + 0.06), px(0.735, 0.34, 4.9), px(0.745, 0.312, 4.88)], 6), 0.012, 0.012, PAL.stem, PAL.stem, 5, false);
    const standing: [number, number, number, number][] = [
      [0.752, 0.56, D.yellowRight[3] + 0.08, 0.745],
      [0.905, 0.53, D.yellowRight[4] + 0.08, 0.9],
      [0.795, 0.5, D.blueRight + 0.06, 0.805],
      [0.905, 0.49, D.pink + 0.06, 0.915],
    ];
    for (const [u, v, d, uFoot] of standing) {
      const top = px(u, v, d);
      const mid = px((u + uFoot) / 2, v + 0.14, d);
      const foot = px(uFoot, 0.8, d);
      foot.y = a.ground(foot.x, foot.z) - 0.03;
      s.tube(smoothLine([top, mid, foot], 10), 0.012, 0.02, GREEN, DEEP, 5, false);
    }
    finish(s, 'right-flowers:stalks', rightTree);
    void blueRight;
    void pink;
  }
  a.rectBlock(0.75, -5.2, 2.3, -4.4);
  a.block(1.73, -5.3, 0.12);

  /* ---------------------------------------------------------------- foreground grass */
  const grassCentre = relief({ name: 'grass-centre', outline: T.grassCentre, depth: D.grassCentre, thickness: 0.07, color: '#11302a', shape: 'hard', relief: 0.5, base: false, glow: '#123a34' });
  const grassRight = relief({ name: 'grass-right', outline: T.grassRight, depth: D.grassRight, thickness: 0.07, color: '#102c27', shape: 'hard', relief: 0.5, base: false, glow: '#123a34' });
  a.rectBlock(0.42, -4.4, 2.2, -3.9);
  {
    // real blades from the ground up under and round each painted clump
    const clumps: [THREE.Group, T.Outline, number, string][] = [
      [grassLion, T.grassLion, D.grassLion, 'grass-lion'],
      [grassCentre, T.grassCentre, D.grassCentre, 'grass-centre'],
      [grassRight, T.grassRight, D.grassRight, 'grass-right'],
    ];
    clumps.forEach(([group, outline, d, name], i) => {
      const s = new Sculpt();
      const keep = guard(s);
      const u0 = Math.min(...outline.map((p) => p[0]));
      const u1 = Math.max(...outline.map((p) => p[0]));
      const x0 = px(u0, 0.9, d).x;
      const x1 = px(u1, 0.9, d).x + (i === 2 ? 0.8 : 0);
      const n = Math.round((x1 - x0) / 0.14);
      for (let k = 0; k <= n; k++) {
        const x = x0 + ((x1 - x0) * k) / n;
        // most stand just behind the painted plane, as tall as the paint allows; a few low ones in front
        grassClump(s, V(x, 0, -d - 0.3 + 0.12 * Math.sin(k * 1.7)), 12, 1.5, 0.2, 100 * (i + 1) + k, keep, a.ground);
        grassClump(s, V(x, 0, -d - 0.14), 8, 0.9, 0.08, 150 * (i + 1) + k, keep, a.ground);
        grassClump(s, V(x, 0, -d + 0.1), 5, 0.6, 0.12, 170 * (i + 1) + k, keep, a.ground);
      }
      finish(s, `${name}:blades`, group);
    });
  }

  /* ---------------------------------------------------------------- hidden depth behind the far foliage */
  {
    const s = new Sculpt();
    const keep = guard(s);
    const r = sequence(41);
    for (let i = 0; i < 70; i++) {
      const d = 10.2 + 11 * r();
      const x = (r() - 0.5) * 1.3 * d;
      const z = -d;
      if (r() < 0.6) featherPalm(s, onGround(x, z), 2.2 + 3.2 * r(), 500 + i, keep);
      else stemTree(s, onGround(x, z), { height: 2.4 + 2.6 * r(), seed: 600 + i, branches: 2, leaf: 0.9 }, keep);
    }
    finish(s, 'jungle:behind-foliage');
    void thicket;
    void shrub;
  }

  /* ================================================================ beyond the frame */

  /* ---------------------------------------------------------------- the rise (route 2) */
  {
    const s = new Sculpt();
    const stones: [number, number, number, number, number][] = [
      [3.15, -8.15, 0.55, 0.42, 1],
      [1.25, -8.3, 0.42, 0.3, 2],
      [4.25, -6.2, 0.34, 0.24, 3],
      [2.75, -8.75, 0.3, 0.22, 4],
    ];
    const keep = guard(s);
    for (const [x, z, rad, h, seed] of stones) {
      // a boulder that would show from the easel is tried a little farther back, then left out
      for (const [dx, dz] of [[0, 0], [0.35, -0.6], [0.7, -1.0]]) {
        if (!keep(() => rock(s, onGround(x + dx, z + dz, h * 0.35), [rad, h, rad * 0.85], seed))) continue;
        a.block(x + dx, z + dz, rad * 0.85);
        break;
      }
    }
    // a fallen black stem across the back of the rise
    keep(() => s.tube([onGround(1.3, -8.45, 0.08), onGround(2.4, -8.5, 0.1), onGround(3.9, -8.9, 0.08)], 0.09, 0.07, PAL.stem, PAL.stemLit, 8));
    rosette(s, onGround(3.7, -7.6, 0.05), { count: 14, length: 0.8, width: 0.13, seed: 21, lift: [0.2, 1.2] }, keep);
    finish(s, 'rise:stones');
    a.block(3.7, -7.6, 0.3);
  }

  /* ---------------------------------------------------------------- authored neighbours: left, right, behind */
  const blocked: [number, number, number][] = [];
  const claim = (x: number, z: number, r: number): void => {
    blocked.push([x, z, r]);
    a.block(x, z, r);
  };
  const zone = (name: string, fill: (s: Sculpt, keep: Keep) => void): void => {
    const s = new Sculpt();
    fill(s, guard(s));
    finish(s, name);
  };

  /** a standing flower on a bent stalk; `kind` picks the head */
  const flower = (s: Sculpt, keep: Keep, x: number, z: number, h: number, kind: 'lily' | 'lotus' | 'pink' | 'bell', seed: number): void => {
    const r = sequence(seed);
    const base = onGround(x, z, -0.03);
    const az = r() * 6.28;
    const head = base.clone().add(V(Math.cos(az) * 0.25 * h, h, -Math.sin(az) * 0.25 * h));
    const mid = base.clone().add(V(Math.cos(az) * 0.05 * h, h * 0.6, -Math.sin(az) * 0.05 * h));
    const ok = keep(() => s.tube(smoothLine([base, mid, head], 8), 0.022, 0.012, C('#0e2c28'), C('#2c6a55'), 5, false));
    if (!ok) return;
    if (kind === 'lily') keep(() => starLily(s, head, 0.55 + 0.25 * r(), az + 0.4, seed));
    else if (kind === 'lotus') keep(() => lotus(s, head, 0.42 + 0.12 * r(), seed));
    else if (kind === 'pink') keep(() => lotus(s, head, 0.42, seed, PAL.pink, PAL.pinkDeep));
    else {
      const tip = head.clone().add(V(Math.cos(az) * 0.2, -0.12, -Math.sin(az) * 0.2));
      keep(() => s.tube([head, tip], 0.012, 0.01, C('#2c6a55'), C('#2c6a55'), 4, false));
      keep(() => bell(s, tip, 0.4 + 0.12 * r(), seed));
    }
    // two leaves on the stalk
    for (let i = 0; i < 2; i++) keep(() => bananaLeaf(s, mid.clone().add(V(0, -0.2 * i * h, 0)), az + 2 + i * 2.4, 0.5 * h, 0.16 * h, 0.5, 0.9, r()));
    claim(x, z, 0.06);
  };
  const tree = (s: Sculpt, keep: Keep, x: number, z: number, h: number, seed: number, flowers = 1): void => {
    if (stemTree(s, onGround(x, z, -0.05), { height: h, seed, branches: 3 + (seed % 3), leaf: 0.9 + h * 0.09, flowers }, keep)) claim(x, z, 0.1);
  };
  const tuftedPlume = (s: Sculpt, keep: Keep, x: number, z: number, h: number, seed: number): void => {
    const base = onGround(x, z, -0.05);
    const heart = base.clone().add(V(0, 0.75, 0));
    keep(() => s.tube([base, heart], 0.16, 0.1, PAL.swordDark, PAL.sword, 8, false));
    rosette(s, heart, { count: 30, length: 1.2, width: 0.2, seed, lift: [-0.6, 1.2] }, keep);
    plume(s, heart.clone().add(V(0, 0.25, 0)), h, 0.36 + 0.05 * h, seed + 1, undefined, keep);
    claim(x, z, 0.45);
  };
  const bush = (s: Sculpt, keep: Keep, x: number, z: number, size: number, seed: number, banded: boolean): void => {
    rosette(
      s,
      onGround(x, z, 0.02),
      { count: 20, length: size, width: size * (banded ? 0.3 : 0.17), seed, lift: [0.15, 1.3], droop: 1.3, bands: banded ? C('#7fa35a') : undefined, profile: banded ? 'leaf' : 'sword' },
      keep,
    );
    claim(x, z, 0.32);
  };

  zone('jungle:left', (s, keep) => {
    const trees: [number, number, number][] = [
      [-3.3, -2.2, 4.2], [-4.4, -0.6, 5.0], [-3.6, 1.4, 3.8], [-5.6, -3.4, 6.0], [-4.9, -6.0, 5.2],
      [-6.5, -1.5, 7.0], [-6.8, -8.2, 6.5], [-7.5, 3.5, 7.5], [-5.2, 4.6, 5.5], [-8.6, -4.8, 8.0],
      [-2.0, 1.9, 6.6],
    ];
    trees.forEach(([x, z, h], i) => tree(s, keep, x, z, h, 30 + i, i % 2 ? 2 : 1));
    tuftedPlume(s, keep, -2.7, -0.9, 1.3, 51);
    tuftedPlume(s, keep, -4.3, -3.9, 1.6, 53);
    bush(s, keep, -2.2, 0.7, 0.9, 55, false);
    bush(s, keep, -5.7, -2.0, 1.1, 56, true);
    bush(s, keep, -3.6, -7.4, 1.0, 57, false);
    flower(s, keep, -3.9, -1.8, 1.7, 'bell', 58);
    flower(s, keep, -3.0, -5.6, 1.5, 'lotus', 59);
    flower(s, keep, -5.0, 1.2, 1.9, 'bell', 60);
    flower(s, keep, -2.6, -7.9, 1.3, 'pink', 61);
  });

  zone('jungle:right', (s, keep) => {
    const trees: [number, number, number][] = [
      [4.9, -2.0, 4.6], [5.7, -4.4, 5.4], [4.5, 0.5, 4.0], [6.6, -0.9, 6.5], [5.0, -7.7, 5.0],
      [6.9, -6.3, 7.0], [4.3, -10.2, 5.5], [8.3, -3.2, 8.0], [7.2, 2.6, 6.8], [2.3, 2.5, 7.0],
    ];
    trees.forEach(([x, z, h], i) => tree(s, keep, x, z, h, 70 + i, i % 3 === 0 ? 2 : 0));
    // rust star lilies of the right-hand study, along the path to the rise
    const lilies: [number, number, number][] = [
      [4.4, -3.3, 1.5], [4.7, -5.7, 1.9], [4.1, -0.8, 1.2], [5.4, -1.1, 2.1], [2.9, -0.5, 1.0], [4.5, -8.7, 1.6], [2.1, -1.0 + 2.4, 1.4],
    ];
    lilies.forEach(([x, z, h], i) => flower(s, keep, x, z, h, 'lily', 90 + i));
    flower(s, keep, 5.9, -2.9, 1.6, 'lotus', 97);
    flower(s, keep, 4.3, -6.9, 1.2, 'bell', 98);
    bush(s, keep, 2.7, 0.9, 0.9, 99, false);
    bush(s, keep, 5.0, -4.0, 1.0, 100, true);
    bush(s, keep, 4.9, -9.4, 1.1, 101, false);
  });

  zone('jungle:rear', (s, keep) => {
    const trees: [number, number, number][] = [
      [-3.6, 5.6, 6.0], [3.9, 4.7, 5.5], [-2.9, 9.0, 7.5], [3.2, 9.8, 7.0], [-5.4, 8.2, 8.5], [5.6, 7.6, 8.0],
      [-1.2, 12.4, 9.0], [2.4, 13.4, 8.0], [-1.9, 6.0, 4.2], [2.6, 6.2, 4.6],
    ];
    trees.forEach(([x, z, h], i) => tree(s, keep, x, z, h, 110 + i, i % 2));
    // banded bushes and orange lilies of the rear study flank the passage; plumes stand to its right
    bush(s, keep, -1.9, 3.2, 1.0, 121, true);
    bush(s, keep, 1.9, 4.2, 1.1, 122, true);
    bush(s, keep, -1.3, 7.9, 1.2, 123, true);
    bush(s, keep, 2.7, 8.4, 1.0, 124, false);
    flower(s, keep, -2.5, 4.4, 1.6, 'lily', 125);
    flower(s, keep, -3.1, 2.6, 2.1, 'lily', 126);
    flower(s, keep, -1.0, 6.3, 1.2, 'lily', 127);
    flower(s, keep, -2.4, 10.4, 1.8, 'lily', 128);
    flower(s, keep, 1.2, 10.0, 1.4, 'lotus', 129);
    flower(s, keep, 0.9, 5.6, 1.1, 'pink', 130);
    tuftedPlume(s, keep, 3.0, 2.9, 1.5, 131);
    tuftedPlume(s, keep, 3.4, 6.9, 1.8, 133);
  });

  /* ---------------------------------------------------------------- scattered understorey and the outer wall of jungle */
  const clearOf = (x: number, z: number, r: number): boolean => {
    if (nearTrail(x, z, r + 0.75)) return false;
    for (const [bx, bz, br] of blocked) if (Math.hypot(x - bx, z - bz) < r + br + 0.25) return false;
    return true;
  };
  zone('jungle:understorey', (s, keep) => {
    const r = sequence(5);
    for (let i = 0; i < 46; i++) {
      const ang = r() * 6.28;
      const rad = 2.2 + 11.5 * Math.sqrt(r());
      const x = Math.sin(ang) * rad;
      const z = -Math.cos(ang) * rad;
      const size = 0.55 + 0.55 * r();
      // keep the painter's own clearing and the walks open
      if (!clearOf(x, z, 0.4) || (z < 0 && Math.abs(x) < 0.6 * -z + 0.6)) continue;
      bush(s, keep, x, z, size, 200 + i, r() < 0.25);
    }
  });
  zone('jungle:grass', (s, keep) => {
    const r = sequence(9);
    for (let i = 0; i < 420; i++) {
      const ang = r() * 6.28;
      const rad = 0.9 + 14 * Math.sqrt(r());
      const x = Math.sin(ang) * rad;
      const z = -Math.cos(ang) * rad;
      if (nearTrail(x, z, 0.55)) continue;
      grassClump(s, onGround(x, z), 6, 0.5 + 0.7 * r(), 0.2, 1000 + i, keep, a.ground);
    }
  });
  zone('jungle:wall', (s, keep) => {
    const r = sequence(17);
    for (let i = 0; i < 120; i++) {
      const ang = r() * 6.28;
      const rad = 13.6 + 11 * r();
      const x = Math.sin(ang) * rad;
      const z = -Math.cos(ang) * rad;
      if (r() < 0.45) featherPalm(s, onGround(x, z), 3 + 4.5 * r(), 3000 + i, keep);
      else stemTree(s, onGround(x, z), { height: 4.5 + 6 * r(), seed: 3000 + i, branches: 3, leaf: 1.5, flowers: r() < 0.3 ? 1 : 0 }, keep);
    }
    // feather palms inside the walk, off the frame
    const palms: [number, number, number][] = [
      [-6.0, -4.9, 4.2], [-7.6, -0.2, 5.0], [-4.4, 2.9, 3.4], [6.3, -3.0, 4.4], [7.6, -5.0, 5.2], [5.9, 1.6, 3.6],
      [-4.6, 7.0, 4.6], [4.7, 6.2, 4.0], [-0.9, 9.5, 5.4], [-6.6, 5.6, 5.8], [6.9, 5.0, 5.0], [-8.9, -7.6, 5.6], [8.6, -8.6, 5.4],
    ];
    palms.forEach(([x, z, h], i) => {
      if (featherPalm(s, onGround(x, z), h, 400 + i, keep)) claim(x, z, 0.08);
    });
  });

  /* ---------------------------------------------------------------- trodden earth */
  a.path('trail:rear', TRAIL_REAR, 0.9, '#6e5a3c');
  a.path('trail:rise', TRAIL_RISE.slice(0, 5), 0.7, '#4a4a36');
  a.path('trail:spur', TRAIL_SPUR.slice(0, 2), 0.5, '#3d4a38');
  a.path('trail:lion', TRAIL_LION.slice(0, 3), 0.55, '#3d4a38');
}

export const createWorld = makeAtelier({
  id: 'lion-repast',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'canopy',
  sky: ['#7d99b3', '#a9bcc6', '#35554c'],
  floor: ['#1a3a33', '#0f2427'],
  horizon: 0.645,
  range: RANGE,
  depth: FAR,
  height,
  // low sun ahead of the painter, a little to the left
  cast: [-0.1, 0.45, -1],
  build,
});
