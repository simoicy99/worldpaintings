import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { FENCE, ROW_Z } from './grove';
import { BARK } from './hero';
import { Mesher, freePaint, gnoise, instanced, painted, seeded, vnoise, type Dab, type Source } from './paint';

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The raised earth bank closing the rear lane: top 1.8 m, x −7.5…7.5, a grassy ramp from z 11.8 to 15.2. */
export const BANK = { top: 1.8, half: 7.5, rise: [11.8, 15.2] as [number, number], back: 18.4 };

/** Soil strips between the tree lines on either side (z of their centre lines). */
export const SOIL_Z = [ROW_Z(-1) + 3.1, ROW_Z(0) + 3.1, ROW_Z(1) + 3.1, ROW_Z(2) + 3.1];

/**
 * Ground: flat under the painter's frame (the painted meadow lies on it exactly), shallow furrow
 * ridges on both sides running across the rows, a gentle swell away from the frame, and the earth
 * bank at the back of the lane that lifts the rear viewpoint.
 */
export function terrain(x: number, z: number): number {
  let h = 0;
  const side = smooth(3.8, 6.5, Math.abs(x));
  if (side > 0) {
    // ridges along x, slightly oblique, 1.3 m apart
    const s = z + x * 0.12 * Math.sign(x);
    h += side * 0.05 * Math.sin((s * Math.PI * 2) / 1.3);
  }
  const frame = smooth(-3, 2, z) + smooth(8, 12, Math.abs(x));
  h += 0.28 * (gnoise(x * 0.11, z * 0.11) - 0.5) * Math.min(1, frame) * smooth(4, 10, Math.hypot(x, z));
  const bx = 1 - smooth(BANK.half, BANK.half + 2.5, Math.abs(x));
  const bz = smooth(BANK.rise[0], BANK.rise[1], z) * (1 - smooth(BANK.back + 0.4, BANK.back + 1.6, z));
  h += BANK.top * bx * bz;
  return h;
}

/** Inside the fence, and not through the cane screen on the bank. */
export function walkable(x: number, z: number): boolean {
  if (x < FENCE.left + 0.3 || x > FENCE.right - 0.3 || z < FENCE.front + 0.3 || z > FENCE.back - 0.3) return false;
  return true;
}

/** Meadow strokes, flowers, soil strips and the lane tracks. */
export function buildMeadow(a: AtelierContext, src: Source, free: THREE.Material): void {
  const g = a.group('meadow');
  const rnd = seeded(5313);
  // the painting's own grass colours: green and red-orange vertical strokes
  const grass: THREE.Color[] = [];
  for (let i = 0; i < 260; i++) grass.push(src.color(0.03 + rnd() * 0.94, 0.64 + rnd() * 0.33, new THREE.Color(), 0));

  const inLane = (x: number, z: number) => z > 0.6 && z < BANK.rise[0] + 0.6 && (Math.abs(x + 0.75) < 0.22 || Math.abs(x - 0.35) < 0.22);
  const onSoil = (x: number, z: number) => Math.abs(x) > 4.6 && SOIL_Z.some((s) => Math.abs(z - s - x * 0.02) < 0.5);

  /* ----- blades ----- */
  // a blade arcs over from its root (three rows, front and back to back), so the meadow reads as
  // soft leaning grass rather than a field of upright pickets. Its forward droop scales with height.
  const blade = new THREE.BufferGeometry();
  const bp = [
    -0.5, 0.0, 0.0, 0.5, 0.0, 0.0,
    -0.32, 0.52, 0.2, 0.32, 0.52, 0.2,
    -0.09, 0.96, 0.56, 0.09, 0.96, 0.56,
  ];
  const bn = [
    0, 0.78, 0.6, 0, 0.78, 0.6,
    0, 0.6, 0.8, 0, 0.6, 0.8,
    0, 0.45, 0.9, 0, 0.45, 0.9,
  ];
  blade.setAttribute('position', new THREE.Float32BufferAttribute(bp.concat(bp), 3));
  blade.setAttribute('normal', new THREE.Float32BufferAttribute(bn.concat(bn.map((v, i) => (i % 3 === 2 ? -v : v))), 3));
  blade.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4, 7, 6, 9, 7, 9, 8, 9, 8, 11, 9, 11, 10]);
  painted(blade);
  const bladeMat = freePaint(a);
  bladeMat.side = THREE.FrontSide;
  const base = new THREE.Color('#6d8a42');
  const blades: Dab[] = [];
  const R = 24;
  for (let i = 0; i < 46000; i++) {
    const r = R * Math.sqrt(rnd());
    const t = rnd() * Math.PI * 2;
    const x = r * Math.sin(t);
    const z = r * Math.cos(t);
    if (!walkable(x, z) || inLane(x, z)) continue;
    const y = a.ground(x, z);
    const p = new THREE.Vector3(x, y - 0.01, z);
    const q = a.project(p);
    const framed = !!q && q.u > 0 && q.u < 1 && q.v > 0 && q.v < 1;
    // in the frame the blades stay short (the painted meadow shows through them from the painter)
    let h = framed ? 0.06 + rnd() * 0.11 : 0.09 + rnd() * 0.3;
    if (onSoil(x, z)) h *= 0.35;
    if (z > BANK.rise[0] && Math.abs(x) < BANK.half) h *= 1.15;
    const c = framed && q ? src.color(q.u, q.v, new THREE.Color(), 1) : grass[Math.floor(rnd() * grass.length)].clone();
    // off the canvas, draw the reds and greens together toward a meadow green so the field is not
    // a sharp stripe pattern; in the frame leave the painted colour alone
    if (!framed) c.lerp(base, 0.28);
    c.multiplyScalar(0.84 + rnd() * 0.32);
    // a gentle prevailing lean, plus plenty of random tilt, so no two blades repeat
    const lean = 0.18 + (rnd() - 0.5) * 0.7;
    blades.push({
      p,
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.7)),
      s: new THREE.Vector3(0.013 + rnd() * 0.016, h, h),
      c,
    });
  }
  instanced('meadow:blades', blade, bladeMat, blades, g, false);

  /* ----- flowers: white and yellow, in drifts ----- */
  const flower = new THREE.IcosahedronGeometry(1, 0);
  flower.scale(1, 0.45, 1);
  painted(flower);
  const flowers: Dab[] = [];
  const white = [new THREE.Color('#f2efe0'), new THREE.Color('#ece6c8'), new THREE.Color('#f4ead8')];
  const yellow = [new THREE.Color('#e3c94d'), new THREE.Color('#d9b842'), new THREE.Color('#e8d77a')];
  for (let d = 0; d < 70; d++) {
    const cx = (rnd() - 0.5) * 44;
    const cz = -24 + rnd() * 42;
    const yel = vnoise(cx * 0.3 + cz * 0.2) > 0.55;
    const n = 12 + Math.floor(rnd() * 20);
    for (let i = 0; i < n; i++) {
      const x = cx + (rnd() - 0.5) * 2.6;
      const z = cz + (rnd() - 0.5) * 2.6;
      if (!walkable(x, z) || Math.hypot(x, z) > 23.5) continue;
      const p = new THREE.Vector3(x, a.ground(x, z) + 0.05 + rnd() * 0.1, z);
      const k = 0.025 + rnd() * 0.02;
      flowers.push({
        p,
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.5, rnd() * 6, 0)),
        s: new THREE.Vector3(k, k, k),
        c: (yel ? yellow : white)[Math.floor(rnd() * 3)].clone(),
      });
    }
  }
  instanced('meadow:flowers', flower, free, flowers, g, false);

  /* ----- warm soil: strips across the rows on both sides, the two tracks of the rear lane ----- */
  for (const sz of SOIL_Z) {
    for (const s of [-1, 1]) {
      const x0 = s * 4.8;
      const x1 = s * (Math.abs(FENCE.left) - 0.6);
      const pts: [number, number][] = [];
      for (let i = 0; i <= 8; i++) {
        const x = x0 + ((x1 - x0) * i) / 8;
        pts.push([x, sz + x * 0.02 + Math.sin(i * 1.3 + sz) * 0.15]);
      }
      // keep the strips out of the painter's frame
      if (pts.some(([x, z]) => {
        const q = a.project(new THREE.Vector3(x, 0, z));
        return !!q && q.u > -0.02 && q.u < 1.02 && q.v < 1.02;
      })) continue;
      a.path(`soil-${s < 0 ? 'left' : 'right'}-${sz.toFixed(1)}`, pts, 0.85, s < 0 ? '#9a5634' : '#a15e36');
    }
  }
  a.path('lane-track-west', [[-0.75, 0.8], [-0.8, 4], [-0.72, 8], [-0.78, 11.5], [-0.7, BANK.rise[0] + 0.6]], 0.36, '#a5653b');
  a.path('lane-track-east', [[0.35, 0.8], [0.4, 4], [0.32, 8], [0.38, 11.5], [0.32, BANK.rise[0] + 0.6]], 0.36, '#a5653b');
  a.path('bank-path', [[-0.2, BANK.rise[0] + 0.4], [-0.25, BANK.rise[1]], [-0.2, BANK.rise[1] + 1.4]], 0.9, '#a46a3e');
}

/** Blue paling fence round the orchard; the front run (seen in the painting) is warm red. */
export function buildFence(a: AtelierContext, free: THREE.Material): void {
  const g = a.group('fence');
  const rnd = seeded(99);
  const picket = new THREE.BoxGeometry(1, 1, 1);
  picket.translate(0, 0.5, 0);
  painted(picket);
  const pickets: Dab[] = [];
  const rails: Dab[] = [];
  const blue = [new THREE.Color('#5d7ea8'), new THREE.Color('#6b8fb5'), new THREE.Color('#4f6e98'), new THREE.Color('#7a9cbc')];
  const warm = [new THREE.Color('#b0603d'), new THREE.Color('#c0774a'), new THREE.Color('#9a5a3e'), new THREE.Color('#7f8f5a')];
  const run = (x0: number, z0: number, x1: number, z1: number, tones: THREE.Color[]) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.floor(len / 0.17);
    const yaw = Math.atan2(x1 - x0, z1 - z0);
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      const z = z0 + ((z1 - z0) * i) / n;
      const h = 1.05 + (rnd() - 0.5) * 0.12;
      pickets.push({
        p: new THREE.Vector3(x, a.ground(x, z) - 0.05, z),
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.05, yaw, (rnd() - 0.5) * 0.06)),
        s: new THREE.Vector3(0.075, h, 0.025),
        c: tones[Math.floor(rnd() * tones.length)].clone().multiplyScalar(0.85 + rnd() * 0.3),
      });
    }
    for (let s = 0; s < len; s += 2.5) {
      const e = Math.min(len, s + 2.5);
      const xa = x0 + ((x1 - x0) * s) / len;
      const za = z0 + ((z1 - z0) * s) / len;
      const xb = x0 + ((x1 - x0) * e) / len;
      const zb = z0 + ((z1 - z0) * e) / len;
      for (const hy of [0.3, 0.8]) {
        const mx = (xa + xb) / 2;
        const mz = (za + zb) / 2;
        rails.push({
          p: new THREE.Vector3(mx, a.ground(mx, mz) + hy - 0.03, mz),
          q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
          s: new THREE.Vector3(0.05, 0.06, e - s),
          c: tones[0].clone().multiplyScalar(0.7),
        });
      }
    }
  };
  run(FENCE.left, FENCE.front, FENCE.right, FENCE.front, warm);
  run(FENCE.left, FENCE.back, FENCE.right, FENCE.back, blue);
  run(FENCE.left, FENCE.front, FENCE.left, FENCE.back, blue);
  run(FENCE.right, FENCE.front, FENCE.right, FENCE.back, blue);
  // rails are centred boxes on their own geometry
  const rail = new THREE.BoxGeometry(1, 1, 1);
  painted(rail);
  // rails sit behind the pickets (outside face)
  instanced('fence:pickets', picket, free, pickets, g);
  instanced('fence:rails', rail, free, rails, g);
  a.rectBlock(FENCE.left - 0.1, FENCE.front, FENCE.left + 0.1, FENCE.back);
  a.rectBlock(FENCE.right - 0.1, FENCE.front, FENCE.right + 0.1, FENCE.back);
  a.rectBlock(FENCE.left, FENCE.back - 0.1, FENCE.right, FENCE.back + 0.1);
  a.rectBlock(FENCE.left, FENCE.front - 0.1, FENCE.right, FENCE.front + 0.1);
}

/**
 * The rear destination: on top of the earth bank, a cane screen (canisse) against the wind, a
 * plank bench facing back over the orchard and three straw bee skeps on a stand.
 */
export function buildBank(a: AtelierContext, free: THREE.Material): { bench: THREE.Vector3; skeps: THREE.Vector3 } {
  const g = a.group('bank');
  const rnd = seeded(1214);
  const zs = BANK.back - 0.2;
  // canisse: close-set canes bound by three withies
  const cane = new THREE.CylinderGeometry(0.012, 0.016, 1, 5);
  cane.translate(0, 0.5, 0);
  painted(cane);
  const canes: Dab[] = [];
  const straw = [new THREE.Color('#c9b27a'), new THREE.Color('#b89c62'), new THREE.Color('#d8c48c'), new THREE.Color('#a98f5b')];
  for (let x = -BANK.half + 0.4; x <= BANK.half - 0.4; x += 0.035) {
    const z = zs + Math.sin(x * 0.4) * 0.12;
    const h = 1.75 + (rnd() - 0.5) * 0.25;
    canes.push({
      p: new THREE.Vector3(x, a.ground(x, z) - 0.1, z),
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.06, 0, (rnd() - 0.5) * 0.06)),
      s: new THREE.Vector3(1, h, 1),
      c: straw[Math.floor(rnd() * straw.length)].clone().multiplyScalar(0.85 + rnd() * 0.3),
    });
  }
  instanced('bank:canisse', cane, free, canes, g);
  const m = new Mesher();
  const woodTone = (f: number, k: number) => BARK.wood.clone().multiplyScalar(0.8 + 0.35 * vnoise(k * 1.9 + f * 7));
  for (const hy of [0.35, 0.95, 1.5]) {
    const pts: THREE.Vector3[] = [];
    for (let x = -BANK.half + 0.4; x <= BANK.half - 0.4 + 1e-6; x += 1) {
      const z = zs + Math.sin(x * 0.4) * 0.12 - 0.03;
      pts.push(new THREE.Vector3(x, a.ground(x, z) + hy - 0.1, z));
    }
    m.tube(pts, pts.map(() => 0.018), woodTone, 5, 0.05, hy * 10, false);
  }
  for (let x = -BANK.half + 0.4; x <= BANK.half - 0.3; x += 2.2) {
    const z = zs + Math.sin(x * 0.4) * 0.12 - 0.05;
    const y = a.ground(x, z);
    m.tube([new THREE.Vector3(x, y - 0.2, z), new THREE.Vector3(x, y + 1.85, z)], [0.04, 0.035], woodTone, 6, 0.08, x);
  }
  a.rectBlock(-BANK.half, zs - 0.2, BANK.half, zs + 0.2);

  // bench: two split-log trestles and a plank seat facing the orchard (−z)
  const bench = new THREE.Vector3(-1.9, 0, BANK.rise[1] + 1.5);
  bench.y = a.ground(bench.x, bench.z);
  const benchBoxes: Dab[] = [];
  const plank = new THREE.Color('#8f6a45');
  const box = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, c: THREE.Color) =>
    benchBoxes.push({ p: new THREE.Vector3(cx, cy, cz), q: new THREE.Quaternion(), s: new THREE.Vector3(sx, sy, sz), c });
  box(bench.x, bench.y + 0.45, bench.z, 1.7, 0.06, 0.32, plank);
  for (const dx of [-0.65, 0.65]) box(bench.x + dx, bench.y + 0.21, bench.z, 0.1, 0.44, 0.3, plank.clone().multiplyScalar(0.75));
  // skep stand: plank on two stones
  const skeps = new THREE.Vector3(3.1, 0, BANK.rise[1] + 1.7);
  skeps.y = a.ground(skeps.x, skeps.z);
  box(skeps.x, skeps.y + 0.36, skeps.z, 1.9, 0.05, 0.45, plank.clone().multiplyScalar(0.9));
  for (const dx of [-0.75, 0.75]) box(skeps.x + dx, skeps.y + 0.17, skeps.z, 0.28, 0.36, 0.36, new THREE.Color('#9e9688'));
  // straw skeps: coiled domes, each with a dark entrance
  const skepMesh = new Mesher();
  const strawTone = (f: number, k: number) => straw[k % straw.length].clone().multiplyScalar(0.78 + 0.3 * vnoise(f * 31 + k));
  for (const [i, dx] of [-0.6, 0, 0.6].entries()) {
    const c = new THREE.Vector3(skeps.x + dx, skeps.y + 0.385, skeps.z);
    const ring: THREE.Vector3[] = [];
    const radii: number[] = [];
    // profile up the dome, swept as a tube spiral (the coils)
    for (let t = 0; t <= 1.0001; t += 0.02) {
      const ang = t * Math.PI * 2 * 9;
      const prof = 0.24 * Math.sqrt(Math.max(0, 1 - Math.pow(t, 1.6)));
      ring.push(new THREE.Vector3(c.x + Math.cos(ang) * prof, c.y + t * 0.42, c.z + Math.sin(ang) * prof));
      radii.push(0.028 * (1 - t * 0.5));
    }
    skepMesh.tube(ring, radii, strawTone, 6, 0.1, 400 + i, true);
    box(c.x, c.y + 0.03, c.z - 0.235, 0.08, 0.05, 0.03, new THREE.Color('#2b2320'));
  }
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  painted(boxGeo);
  instanced('bank:bench-and-stand', boxGeo, free, benchBoxes, g);
  const skepGeo = skepMesh.geometry();
  const sm = new THREE.Mesh(skepGeo, free);
  sm.name = 'bank:skeps';
  sm.castShadow = sm.receiveShadow = true;
  g.add(sm);
  const woodMesh = new THREE.Mesh(m.geometry(), free);
  woodMesh.name = 'bank:canisse-frame';
  woodMesh.castShadow = woodMesh.receiveShadow = true;
  g.add(woodMesh);
  // filler for the skep cores so the coils read solid
  for (const dx of [-0.6, 0, 0.6]) a.ellipsoid('bank:skep-core', [skeps.x + dx, skeps.y + 0.5, skeps.z], [0.2, 0.25, 0.2], '#a98f5b', g);
  a.rectBlock(bench.x - 0.9, bench.z - 0.2, bench.x + 0.9, bench.z + 0.2);
  a.rectBlock(skeps.x - 1.0, skeps.z - 0.28, skeps.x + 1.0, skeps.z + 0.28);
  return { bench, skeps };
}
