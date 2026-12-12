import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { noise3, SUN, tube } from './parts';
import * as T from './traces';

type Ring = Array<[number, number]>;

export interface TripodTools {
  /** erases and ranks a traced outline; returns its painter-projecting material for modelled geometry */
  paintOf(name: string, outline: Ring, depth: number, color: string): THREE.MeshStandardMaterial;
  /** joins parts; faces toward the painter carry the canvas */
  painted(name: string, parts: THREE.BufferGeometry[], parent: THREE.Object3D, material: THREE.Material): THREE.Mesh;
  /** joins lit, vertex-coloured parts */
  add(name: string, parts: THREE.BufferGeometry[], parent: THREE.Object3D): THREE.Mesh;
  /** the kit's vertex-coloured material made two-sided */
  twoSided(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial;
}

const C = (h: string) => new THREE.Color(h);
const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** u-extent of a traced ring along the row v (outermost crossings), or null */
function rowSpan(ring: Ring, v: number): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [u0, v0] = ring[i];
    const [u1, v1] = ring[(i + 1) % ring.length];
    if ((v0 - v) * (v1 - v) > 0 || v0 === v1) continue;
    const u = u0 + ((v - v0) / (v1 - v0)) * (u1 - u0);
    lo = Math.min(lo, u);
    hi = Math.max(hi, u);
  }
  return hi > lo ? [lo, hi] : null;
}

/**
 * The drying tripod in the canvas's lower left: three poles planted in the turf, crossed and lashed
 * at the top, and a hide thrown over the crossing so it tents on the poles, sags between them and
 * hangs in a ragged hem with loose thongs, a red-dyed tie round its neck. From the painter's eye
 * the hide's front carries the canvas's own paint; its sides and back, the poles and the lashing
 * are modelled in Bierstadt's warm hide and weathered wood, so it is a solid object from anywhere.
 */
export function buildTripod(a: AtelierContext, tools: TripodTools): void {
  const feet = T.TRIPOD_FEET.map(([u, v]) => a.fromGround(u, v));
  const d = (-feet[0].z - feet[1].z - feet[2].z) / 3;
  const g = a.group('tripod');
  const hidePaint = tools.twoSided(tools.paintOf('tripod:hide', T.TRIPOD_BUNDLE, d - 0.05, '#7a5a34'));
  // the painted poles come off the canvas and stand as three real ones
  a.erase([[0.29, 0.895], [0.296, 0.9], [0.2725, 0.96], [0.2655, 0.957]], 5);
  a.erase([[0.299, 0.9], [0.304, 0.896], [0.326, 0.966], [0.32, 0.969]], 5);
  a.erase([[0.2945, 0.905], [0.2985, 0.905], [0.3, 0.957], [0.295, 0.957]], 5);

  // the crossing, just under the hide's peak, and the axis the hide hangs on
  const apex = a.pixel(0.2945, 0.858, d);
  const top = a.pixel(0.2945, 0.849, d);

  /* ----- poles: planted, bowed a little, crossing at the apex and running on past it ----- */
  const poles: THREE.BufferGeometry[] = [];
  const dirs: THREE.Vector3[] = [];
  feet.forEach((f, i) => {
    const foot = new THREE.Vector3(f.x, a.ground(f.x, f.z) - 0.22, f.z);
    const dir = apex.clone().sub(foot).normalize();
    dirs.push(dir);
    const len = apex.distanceTo(foot);
    const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
    const mid = foot.clone().lerp(apex, 0.5).addScaledVector(side, 0.025 * (i - 1)).add(new THREE.Vector3(0, 0.012, 0));
    const tip = apex.clone().addScaledVector(dir, 0.2 + 0.05 * i).addScaledVector(side, 0.02 * (i - 1));
    poles.push(
      tube([foot, foot.clone().lerp(mid, 0.5), mid, apex.clone().addScaledVector(dir, -len * 0.12), apex, tip], 0.042, 0.022, {
        bark: C('#46331f'),
        light: C('#8a7048'),
        gnarl: 0.12,
        seed: 7 + i,
      }),
    );
  });
  // rawhide lashing wound round the crossing
  const wrap: THREE.Vector3[] = [];
  for (let k = 0; k <= 28; k++) {
    const t = k / 28;
    const ang = t * Math.PI * 2 * 2.6;
    wrap.push(new THREE.Vector3(apex.x + 0.05 * Math.cos(ang), apex.y + 0.04 - 0.1 * t, apex.z + 0.05 * Math.sin(ang)));
  }
  poles.push(tube(wrap, 0.011, 0.011, { bark: C('#8f7048'), light: C('#c09a62'), gnarl: 0.05, seed: 3 }));
  tools.add('tripod:poles', poles, g);

  /* ----- the hide: a loft from the traced outline, tented over the poles ----- */
  const vTop = 0.851;
  const vHem = 0.9;
  const rows = 16;
  const seg = 28;
  const hide = { lit: C('#c39552'), base: C('#8e6838'), shade: C('#4c3420'), red: C('#a33f26'), orange: C('#cf7a30') };
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  const n = new THREE.Vector3();
  const hemLen: number[] = [];
  for (let j = 0; j < seg; j++) hemLen.push(0.04 + 0.24 * noise3(j * 0.9, 2.3, 7.1) + (Math.abs(Math.sin((j / seg) * Math.PI * 3)) < 0.25 ? 0.12 : 0));
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const v = vTop + (vHem - vTop) * Math.pow(t, 0.85);
    const span = rowSpan(T.TRIPOD_BUNDLE, v) ?? [0.2935, 0.2955];
    const L = a.pixel(span[0], v, d);
    const R = a.pixel(span[1], v, d);
    const cx = (L.x + R.x) / 2;
    const y = (L.y + R.y) / 2;
    const rx = Math.max(0.025, (R.x - L.x) / 2) * (t < 0.08 ? 0.4 + 7.5 * t : 1);
    const cz = apex.z;
    // the poles at this height, relative to the hide's axis
    const below = Math.max(0, apex.y - y);
    for (let j = 0; j < seg; j++) {
      const th = (j / seg) * Math.PI * 2;
      let r = Math.hypot(rx * Math.cos(th), rx * 0.82 * Math.sin(th));
      for (const dir of dirs) {
        const k = below / Math.max(0.2, dir.y);
        const px = -dir.x * k;
        const pz = -dir.z * k;
        const rho = Math.hypot(px, pz);
        const phi = Math.atan2(pz, px);
        let dt = Math.abs(th - phi) % (Math.PI * 2);
        if (dt > Math.PI) dt = Math.PI * 2 - dt;
        r = Math.max(r, (rho + 0.04) * Math.max(0, 1 - (dt / 1.35) ** 2));
      }
      // folds and sag between the poles
      r *= 1 + (0.13 * Math.sin(th * 6 + 1.7 * noise3(th, 0.5, 2.2)) + 0.07 * Math.sin(th * 11 + 0.8)) * ss(0.25, 1, t) + 0.06 * (noise3(th * 1.3, t * 4, 1.1) - 0.5) + 0.12 * t * t * t;
      const drop = i === rows ? hemLen[j] : 0;
      const x = cx + r * Math.cos(th);
      const z = cz + r * Math.sin(th);
      pos.push(x, y - drop, z);
      // paint: lit to the sun (left), worn darker low and in the folds, a dyed band at the neck
      n.set(Math.cos(th), 0.35 * (1 - t), Math.sin(th)).normalize();
      const lit = Math.max(0, n.dot(SUN));
      const f = noise3(x * 9, y * 7, z * 9);
      c.copy(hide.shade).lerp(hide.base, ss(0.0, 0.5, lit + 0.25 * (f - 0.5) + 0.15)).lerp(hide.lit, ss(0.45, 0.9, lit) * 0.8);
      const band = ss(0.06, 0.12, t) * (1 - ss(0.2, 0.28, t)) * ss(0.35, 0.6, noise3(th * 1.7, 4.4, 0.3));
      c.lerp(lit > 0.3 ? hide.orange : hide.red, band * 0.85);
      c.multiplyScalar(0.9 - 0.18 * t + 0.16 * (f - 0.5));
      col.push(c.r, c.g, c.b);
    }
  }
  // the cap closes over the crossing
  const capI = pos.length / 3;
  pos.push(top.x, top.y + 0.03, apex.z);
  c.copy(hide.lit).multiplyScalar(0.92);
  col.push(c.r, c.g, c.b);
  for (let j = 0; j < seg; j++) idx.push(capI, j, (j + 1) % seg);
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < seg; j++) {
      const p = i * seg + j;
      const q = i * seg + ((j + 1) % seg);
      idx.push(p, p + seg, q, q, p + seg, q + seg);
    }
  }
  const hideGeo = new THREE.BufferGeometry();
  hideGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  hideGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  hideGeo.setIndex(idx);

  // loose thongs and strips hanging from the hem
  const strips: THREE.BufferGeometry[] = [];
  const hemRow = rows * seg;
  for (let j = 2; j < seg; j += 5) {
    const k = hemRow + j;
    const p0 = new THREE.Vector3(pos[k * 3], pos[k * 3 + 1] + 0.03, pos[k * 3 + 2]);
    const out = new THREE.Vector3(p0.x - apex.x, 0, p0.z - apex.z).normalize();
    const len = 0.1 + 0.14 * noise3(j, 5.5, 2.2);
    const w = 0.016 + 0.012 * noise3(j, 1.5, 9.2);
    const side = new THREE.Vector3(-out.z, 0, out.x).multiplyScalar(w);
    const p1 = p0.clone().add(new THREE.Vector3(0, -len, 0)).addScaledVector(out, 0.03);
    const g2 = new THREE.BufferGeometry();
    const sc = C('#5a4630').multiplyScalar(0.85 + 0.3 * noise3(j, 3.3, 3.3));
    const sp = [p0.clone().sub(side), p0.clone().add(side), p1.clone().add(side.clone().multiplyScalar(0.5)), p1.clone().sub(side.clone().multiplyScalar(0.7))];
    g2.setAttribute('position', new THREE.Float32BufferAttribute(sp.flatMap((p) => [p.x, p.y, p.z]), 3));
    g2.setAttribute('color', new THREE.Float32BufferAttribute(sp.flatMap(() => [sc.r, sc.g, sc.b]), 3));
    g2.setIndex([0, 1, 2, 0, 2, 3]);
    strips.push(g2);
  }
  tools.painted('tripod:hide', [hideGeo, ...strips], g, hidePaint);

  // keep walkers out of the poles
  a.block(apex.x, apex.z, 0.55);
}
