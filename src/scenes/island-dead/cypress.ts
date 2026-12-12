import * as THREE from 'three';
import { fbm, limbGeometry, Merger, paint, seeded, smooth, vnoise } from './util';

/**
 * An Italian cypress as it grows: a trunk, limbs held close and upright, and hundreds of pointed
 * sprays of foliage round a dense heart, so the spire is ragged against the sky and has depth
 * from every side. The profile says how broad it stands at each height.
 */
export interface CypressSpec {
  /** centre x and half width of the crown at height y, or null above and below it */
  profile: (y: number) => [number, number] | null;
  z: number;
  base: number;
  top: number;
  seed: number;
  /** below 1 for trees seen close: sprays that much smaller, and correspondingly more of them */
  grain?: number;
}

const DARK = new THREE.Color('#0c0e08');
const MID = new THREE.Color('#191d10');
const WARM = new THREE.Color('#38301a');
const BARK = new THREE.Color('#20170f');

/** A pointed spray: a thin six-faced spindle from `a` to `b`. */
function spray(a: THREE.Vector3, b: THREE.Vector3, r: number): THREE.BufferGeometry {
  const dir = b.clone().sub(a);
  const u = new THREE.Vector3(dir.z, 0, -dir.x);
  if (u.lengthSq() < 1e-6) u.set(1, 0, 0);
  u.normalize();
  const v = dir.clone().cross(u).normalize();
  const m = a.clone().addScaledVector(dir, 0.36);
  const ring = [0, 1, 2].map((k) => {
    const t = (k / 3) * Math.PI * 2;
    return m.clone().addScaledVector(u, Math.cos(t) * r).addScaledVector(v, Math.sin(t) * r);
  });
  const pos: number[] = [];
  const tri = (...p: THREE.Vector3[]) => p.forEach((q) => pos.push(q.x, q.y, q.z));
  for (let k = 0; k < 3; k++) {
    const p = ring[k];
    const q = ring[(k + 1) % 3];
    tri(a, q, p);
    tri(p, q, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

export function cypress(s: CypressSpec, m: Merger, light: THREE.Vector3): void {
  const rnd = seeded(s.seed);
  const at = (y: number): [number, number] => s.profile(y) ?? [s.profile(s.top - 0.3)?.[0] ?? 0, 0.05];
  const foot = s.base + 1.1;
  const H = s.top - foot;
  if (H <= 0.5) return;
  const tone = (y: number, ca: number, sa: number) => {
    const c = DARK.clone().lerp(MID, vnoise(ca * 2.5 + s.seed, y * 1.3, sa * 2.5));
    return c.lerp(WARM, Math.max(0, ca * light.x + sa * light.z) ** 2 * 0.7 * smooth(0.0, 0.3, (y - foot) / H) * rnd());
  };

  // trunk, then a few close upright limbs that show where the foliage parts
  const [x0] = at(foot + 0.6);
  m.add(limbGeometry(new THREE.Vector3(x0, s.base - 0.4, s.z), new THREE.Vector3(x0, foot + H * 0.55, s.z), 0.24, 0.07, 7), BARK);
  for (let k = 0; k < 7; k++) {
    const y = foot - 0.5 + rnd() * H * 0.35;
    const t = rnd() * Math.PI * 2;
    const [cx, w] = at(y + 2);
    m.add(limbGeometry(new THREE.Vector3(x0, y, s.z), new THREE.Vector3(cx + Math.cos(t) * w * 0.7, y + 1.6 + rnd(), s.z + Math.sin(t) * w * 0.7), 0.08, 0.02, 5), BARK);
  }

  // the dense heart: a lumpy spindle well inside the crown
  const rings = Math.max(8, Math.round(H / 0.55));
  const segs = 11;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const y = foot + t * H * 0.96;
    const [cx, w] = at(y);
    const shut = Math.min(1, t / 0.12 + 0.12) * Math.min(1, (1 - t) / 0.08 + 0.1);
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const r = w * shut * (0.5 + 0.32 * vnoise(ca * 2 + s.seed, y * 0.8, sa * 2));
      pos.push(cx + ca * r, y, s.z + sa * r * 0.9);
      const c = tone(y, ca, sa).multiplyScalar(0.8);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * segs + j;
      const b = i * segs + ((j + 1) % segs);
      idx.push(a, a + segs, b, b, a + segs, b + segs);
    }
  }
  const heart = new THREE.BufferGeometry();
  heart.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  heart.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  heart.setIndex(idx);
  heart.computeVertexNormals();
  m.add(heart);

  // sprays, rising and leaning a little out; denser where the crown is broad
  let area = 0;
  for (let y = foot; y < s.top; y += 0.5) area += at(y)[1] * 0.5;
  const grain = s.grain ?? 1;
  const n = Math.min(2600, Math.round((area * 38) / grain ** 1.6));
  for (let i = 0; i < n; i++) {
    const y = foot + rnd() * H * 0.97 - 0.35;
    const [cx, w] = at(Math.max(foot, y));
    const t = rnd() * Math.PI * 2;
    const ca = Math.cos(t);
    const sa = Math.sin(t);
    const clump = 0.8 + 0.4 * fbm(ca * 1.4 + s.seed, y * 0.55, sa * 1.4, 2);
    const r = w * (0.55 + 0.3 * rnd()) * clump;
    const root = new THREE.Vector3(cx + ca * r, y, s.z + sa * r * 0.9);
    const len = (0.55 + rnd() * 0.75) * Math.min(1, 0.35 + w * 0.7) * grain;
    const tipY = Math.min(s.top, y + len);
    const [tx, tw] = at(tipY);
    const reach = Math.min(r + w * 0.22, tw * 1.08 + 0.04);
    const tip = new THREE.Vector3(tx + ca * reach, tipY, s.z + sa * reach * 0.9);
    // a short spray keeps to its own length
    if (grain < 1) tip.sub(root).setLength(len).add(root);
    const g = spray(root, tip, Math.min(0.24, 0.08 + w * 0.09) * grain);
    paint(g, tone(y, ca, sa));
    m.add(g);
  }
  // the leading shoot
  const [tx] = at(s.top - 0.4);
  m.add(spray(new THREE.Vector3(tx, s.top - 1.5, s.z), new THREE.Vector3(tx, s.top + 0.1, s.z), 0.2), MID);
}
