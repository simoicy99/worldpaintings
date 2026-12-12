import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { KEY, SITTER, SRC } from './plan';

/**
 * Madame Gautreau's neck, from her clavicles and nape into the shared portrait head.
 *
 * The torso is carved along the painter's rays with its own long neck; the portrait head is real
 * sculpted geometry with a short neck of its own. Left as they were, the torso's neck stood as a
 * second pale column behind the head, and the head (lit by the studio lights rather than Sargent's
 * powder) sat darker on top of it. Here:
 *
 * - the head is fitted so its own nose tip lies on the painter's ray through Sargent's nose;
 * - the torso is clipped at the base of the neck, keeping her shoulders, shrug and low back;
 * - one neck is lofted from that cut to the ring where the head's neck ends (the pack's `neckRing`,
 *   its real vertices in place, or, for an older pack, the head's surface sliced just under the jaw,
 *   the stump below it cut away), tangent to the torso below and the head above;
 * - the head is painted with the torso's own skin light (the wrap, the mauve half-tone and the warm
 *   terminator of paint.ts) on its baked face, lifted to the chest's powder white while keeping the
 *   bake's modelling, its lips, eyes and hair, and graded into the torso's skin toward the ring.
 *
 * Every head-local quantity is in head units (crown to chin = 1), axes +x her left, +z her nose.
 */

/** Sargent's nose tip (source pixels): the canonical profile ray */
const NOSE: [number, number] = [503, 331];
/**
 * The base of her neck on the canvas: the nape just above her right shoulder's line (411) and the
 * throat where it turns into her left shoulder (the line 433,413 to 450,423); the torso is cut on
 * the plane through these, square to her facing.
 */
const NAPE_PX: [number, number] = [362, 408];
const THROAT_PX: [number, number] = [441, 417];
/**
 * An older pack without `neckRing`: its stump is cut away along the head's own neck-to-head line,
 * just under the chin in front (z 0.15, y -0.565) rising to the hairline at the nape (z -0.26,
 * y -0.42), so the new neck runs the whole length of hers. Head-local plane n.p = d.
 */
const CUT_N = new THREE.Vector3(0, 0.41, 0.145).normalize();
const CUT_D = CUT_N.dot(new THREE.Vector3(0, -0.565, 0.15));
/** columns round the neck and rows up it */
const K = 64;
const ROWS = 12;
/** how far the torso and the head lap over the new neck's ends, metres */
const LAP = 0.0025;

/** linear skin mean of the chest window, if the torso's paint does not carry one */
const SKIN_FALLBACK = new THREE.Vector3(0.396, 0.346, 0.284);

interface Pt { p: THREE.Vector3; n: THREE.Vector3 }
type Seg = [Pt, Pt];

interface HeadInfo {
  neck: THREE.Vector3;
  neckRing?: THREE.Vector3[];
  underlapRing?: THREE.Vector3[];
  skin?: THREE.Color;
}

export interface Throat {
  mesh: THREE.Mesh;
  dispose(): void;
}

/**
 * Joins the placed portrait head to the torso. `body` is the torso mesh (its material is Sargent's
 * paint for the torso, reused on the neck so the two are one surface); `skin` its skin fill index.
 * Returns null, changing nothing, when the head carries no usable geometry.
 */
export function joinThroat(a: AtelierContext, head: THREE.Object3D, body: THREE.Mesh, skin: number, parent: THREE.Object3D): Throat | null {
  const headMesh = findHeadMesh(head);
  const info = head.userData.portrait as HeadInfo | undefined;
  if (!headMesh || !info) return null;
  const fit = fitNose(a, head, headMesh);

  /* ----- the top ring: where the head's own neck ends ----- */
  head.updateWorldMatrix(true, true);
  const hm = headMesh.matrixWorld;
  const hn = new THREE.Matrix3().getNormalMatrix(hm);
  const toWorld = (q: Pt): Pt => ({ p: q.p.clone().applyMatrix4(hm), n: q.n.clone().applyMatrix3(hn).normalize() });
  const up = new THREE.Vector3(0, 1, 0).transformDirection(hm);
  const nose = new THREE.Vector3(0, 0, 1).transformDirection(hm);
  const left = new THREE.Vector3(1, 0, 0).transformDirection(hm);

  const plane = basePlane(a, left, up);
  let top: Pt[] | null = null;
  // the ring's own plane, head-local (the head's paint grades into the torso's toward it)
  let ringN = CUT_N.clone();
  let ringD = CUT_D;
  let discard = false;
  let source = 'neckRing';
  if (info.neckRing && info.neckRing.length >= 8) {
    const ring = info.neckRing.map((p) => toWorld({ p: p.clone(), n: nearestNormal(headMesh.geometry, p) }));
    // usable only if it stands clear above the torso's cut
    const clear = Math.min(...ring.map((q) => plane.distanceToPoint(q.p)));
    if (clear > 0.006) {
      top = ring;
      ringN = ringNormal(info.neckRing, new THREE.Vector3(0, 1, 0));
      ringD = ringN.dot(centroid(info.neckRing));
    } else source = `neckRing too low (${(clear * 1000).toFixed(0)} mm), cut`;
  } else source = 'cut';
  if (!top) {
    const segs = sliceLocal(headMesh.geometry, CUT_N, CUT_D);
    const c = centroid(segs.flatMap((s) => [s[0].p, s[1].p]));
    const e0 = new THREE.Vector3(0, 0, 1).addScaledVector(CUT_N, -CUT_N.z).normalize();
    const local = polarSample(segs, c, e0, new THREE.Vector3(1, 0, 0), angles(K), 0.4);
    if (!local) return null;
    top = local.map(toWorld);
    discard = true;
  }

  /* ----- the torso: clipped at the base of the neck, its cut traced as a ring ----- */
  // the ring is traced on the cut; the torso itself keeps a few millimetres more, so its true surface
  // laps over the neck's chords there and no crack opens between them
  const traced = clipBelow(body.geometry, plane).segs;
  const lap = plane.clone();
  lap.constant -= LAP;
  const clipped = clipBelow(body.geometry, lap);
  const cB = centroid(traced.flatMap((s) => [s[0].p, s[1].p]));
  const cT = centroid(top.map((q) => q.p));
  // the ring frames: both measured from the throat toward her left, square to each ring's own axis
  const nT = ringNormal(top.map((q) => q.p), up);
  const frame = (n: THREE.Vector3): [THREE.Vector3, THREE.Vector3] => {
    const e0 = nose.clone().addScaledVector(n, -nose.dot(n)).normalize();
    const e1 = new THREE.Vector3().crossVectors(n, e0).normalize();
    if (e1.dot(left) < 0) e1.negate();
    return [e0, e1];
  };
  const [t0, t1] = frame(nT);
  const theta = top.map((q) => {
    const d = q.p.clone().sub(cT);
    return Math.atan2(d.dot(t1), d.dot(t0));
  });
  const [b0, b1] = frame(plane.normal);
  const bottom = polarSample(traced, cB, b0, b1, theta, 0.2);
  if (!bottom) return null;
  const whole = body.geometry;
  body.geometry = clipped.geometry;
  whole.dispose();

  /* ----- one neck between them ----- */
  const neck = loft(bottom, top, plane.normal, up, skin);
  const mesh = new THREE.Mesh(neck, body.material);
  mesh.name = 'madame-x:throat';
  mesh.castShadow = true;
  parent.add(mesh);

  /* ----- the head in the torso's light ----- */
  const old = headMesh.material as THREE.MeshStandardMaterial;
  const skinMean = ((body.material as THREE.ShaderMaterial).uniforms?.uMeans?.value as THREE.Vector3[] | undefined)?.[skin] ?? SKIN_FALLBACK;
  const ref = info.skin ? new THREE.Vector3(info.skin.r, info.skin.g, info.skin.b) : neckAlbedo(headMesh, ringN, ringD);
  const powder = powderMaterial(old.map ?? null, skinMean, ref, ringN, ringD, discard ? -LAP / Math.max(1e-6, head.getWorldScale(new THREE.Vector3()).x) : null);
  headMesh.material = powder;

  const len = cT.distanceTo(cB);
  const radius = (r: Pt[], c: THREE.Vector3): string => (r.reduce((s, q) => s + q.p.distanceTo(c), 0) / r.length * 1000).toFixed(0);
  console.info(
    `madame-x: neck joined (${source}): head moved ${(fit * 1000).toFixed(0)} mm onto the nose ray, ` +
      `${(len * 1000).toFixed(0)} mm from the clavicles to the head (radius ${radius(bottom, cB)} -> ${radius(top, cT)} mm, ${top.length} columns), ` +
      `head skin ${fmt(ref)} lifted to ${fmt(skinMean)}`,
  );
  let released = false;
  return {
    mesh,
    dispose: () => {
      if (released) return;
      released = true;
      headMesh.material = old;
      powder.dispose();
      neck.dispose();
      clipped.geometry.dispose();
      mesh.removeFromParent();
    },
  };
}

const fmt = (v: THREE.Vector3): string => {
  const c = new THREE.Color(v.x, v.y, v.z);
  return `#${c.getHexString()}`;
};

function findHeadMesh(head: THREE.Object3D): THREE.Mesh | null {
  let found: THREE.Mesh | null = null;
  head.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!found && m.isMesh && /:head$/.test(o.name) && m.geometry?.getAttribute('position')) found = m;
  });
  return found;
}

/**
 * Moves the head (not turning it) so the tip of its own nose lies on the painter's ray through
 * Sargent's nose, at the depth it already had. Returns the distance moved, metres.
 */
function fitNose(a: AtelierContext, head: THREE.Object3D, mesh: THREE.Mesh): number {
  const P = mesh.geometry.getAttribute('position');
  let best = -Infinity;
  const tip = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    if (Math.abs(x) < 0.06 && y > -0.3 && y < 0.15 && z > best) {
      best = z;
      tip.set(x, y, z);
    }
  }
  if (!Number.isFinite(best)) return 0;
  mesh.updateWorldMatrix(true, false);
  const w = tip.applyMatrix4(mesh.matrixWorld);
  const ray = a.pixel(NOSE[0] / SRC.w, NOSE[1] / SRC.h, 1).sub(a.eye);
  const target = a.eye.clone().addScaledVector(ray, w.clone().sub(a.eye).dot(ray) / ray.lengthSq());
  const move = target.sub(w);
  const at = head.getWorldPosition(new THREE.Vector3()).add(move);
  if (head.parent) head.parent.worldToLocal(at);
  head.position.copy(at);
  head.updateMatrixWorld(true);
  return move.length();
}

/** the plane through her nape and throat at the base of the neck (on her mid-plane), along `side` */
function basePlane(a: AtelierContext, side: THREE.Vector3, up: THREE.Vector3): THREE.Plane {
  const nape = a.pixel(NAPE_PX[0] / SRC.w, NAPE_PX[1] / SRC.h, SITTER.depth);
  const throat = a.pixel(THROAT_PX[0] / SRC.w, THROAT_PX[1] / SRC.h, SITTER.depth);
  const n = new THREE.Vector3().crossVectors(side, throat.clone().sub(nape)).normalize();
  if (n.dot(up) < 0) n.negate();
  return new THREE.Plane().setFromNormalAndCoplanarPoint(n, nape);
}

function centroid(ps: THREE.Vector3[]): THREE.Vector3 {
  const c = new THREE.Vector3();
  for (const p of ps) c.add(p);
  return c.multiplyScalar(1 / Math.max(1, ps.length));
}

/** Newell normal of a closed ring, turned toward `up` */
function ringNormal(ps: THREE.Vector3[], up: THREE.Vector3): THREE.Vector3 {
  const n = new THREE.Vector3();
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i], q = ps[(i + 1) % ps.length];
    n.x += (p.y - q.y) * (p.z + q.z);
    n.y += (p.z - q.z) * (p.x + q.x);
    n.z += (p.x - q.x) * (p.y + q.y);
  }
  if (n.lengthSq() < 1e-12) return up.clone();
  n.normalize();
  return n.dot(up) < 0 ? n.negate() : n;
}

const angles = (k: number): number[] => Array.from({ length: k }, (_, i) => (i / k) * Math.PI * 2);

/**
 * Where rays from `c` in the plane (e0, e1) at each angle leave a section's outline (its farthest
 * crossing within `maxR` metres or head units): points on the actual cut, normals interpolated.
 */
function polarSample(segs: Seg[], c: THREE.Vector3, e0: THREE.Vector3, e1: THREE.Vector3, theta: number[], maxR: number): Pt[] | null {
  if (segs.length < 3) return null;
  const flat = segs.map(([p, q]) => {
    const a = p.p.clone().sub(c), b = q.p.clone().sub(c);
    return [a.dot(e0), a.dot(e1), b.dot(e0), b.dot(e1)] as const;
  });
  const out: Pt[] = [];
  for (const t of theta) {
    const dx = Math.cos(t), dy = Math.sin(t);
    let best = -1;
    let hit: Pt | null = null;
    flat.forEach(([ax, ay, bx, by], i) => {
      const ex = bx - ax, ey = by - ay;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) return;
      const r = (ax * ey - ay * ex) / den;
      const s = (ax * dy - ay * dx) / den;
      if (s < -1e-6 || s > 1 + 1e-6 || r <= 0 || r > maxR || r <= best) return;
      best = r;
      const [p, q] = segs[i];
      hit = { p: p.p.clone().lerp(q.p, s), n: p.n.clone().lerp(q.n, s).normalize() };
    });
    if (!hit) return null;
    out.push(hit);
  }
  return out;
}

/** the head's surface sliced by the head-local plane n.p = h */
function sliceLocal(g: THREE.BufferGeometry, n3: THREE.Vector3, h: number): Seg[] {
  const P = g.getAttribute('position');
  const N = g.getAttribute('normal');
  const idx = g.getIndex();
  const n = idx ? idx.count : P.count;
  const at = (i: number): Pt => ({ p: new THREE.Vector3().fromBufferAttribute(P, i), n: new THREE.Vector3().fromBufferAttribute(N, i) });
  const segs: Seg[] = [];
  for (let t = 0; t < n; t += 3) {
    const v = [0, 1, 2].map((k) => at(idx ? idx.getX(t + k) : t + k));
    const s = v.map((q) => q.p.dot(n3) - h);
    const cross: Pt[] = [];
    for (let k = 0; k < 3; k++) {
      const a = v[k], b = v[(k + 1) % 3], sa = s[k], sb = s[(k + 1) % 3];
      if ((sa < 0) !== (sb < 0)) {
        const f = sa / (sa - sb);
        cross.push({ p: a.p.clone().lerp(b.p, f), n: a.n.clone().lerp(b.n, f).normalize() });
      }
    }
    if (cross.length === 2) segs.push([cross[0], cross[1]]);
  }
  return segs;
}

/**
 * The torso below `plane` (its own vertices and normals kept, so the neck's base keeps the shading
 * it had), and the segments of the cut.
 */
function clipBelow(g: THREE.BufferGeometry, plane: THREE.Plane): { geometry: THREE.BufferGeometry; segs: Seg[] } {
  const P = g.getAttribute('position');
  const N = g.getAttribute('normal');
  const F = g.getAttribute('aFill');
  const idx = g.getIndex();
  const pos: number[] = Array.from(P.array as Float32Array);
  const nor: number[] = Array.from(N.array as Float32Array);
  const fill: number[] = F ? Array.from(F.array as Float32Array) : [];
  const out: number[] = [];
  const segs: Seg[] = [];
  const v = new THREE.Vector3();
  const d = new Float32Array(P.count);
  for (let i = 0; i < P.count; i++) d[i] = plane.distanceToPoint(v.fromBufferAttribute(P, i));
  const made = new Map<string, number>();
  const pt = (i: number): Pt => ({ p: new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]), n: new THREE.Vector3(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]) });
  const split = (i: number, j: number): number => {
    const key = i < j ? `${i}_${j}` : `${j}_${i}`;
    const had = made.get(key);
    if (had !== undefined) return had;
    const f = d[i] / (d[i] - d[j]);
    const k = pos.length / 3;
    for (let c = 0; c < 3; c++) pos.push(pos[i * 3 + c] + (pos[j * 3 + c] - pos[i * 3 + c]) * f);
    const nn = new THREE.Vector3(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]).lerp(new THREE.Vector3(nor[j * 3], nor[j * 3 + 1], nor[j * 3 + 2]), f).normalize();
    nor.push(nn.x, nn.y, nn.z);
    if (F) fill.push(fill[i]);
    made.set(key, k);
    return k;
  };
  const n = idx ? idx.count : P.count;
  for (let t = 0; t < n; t += 3) {
    const tri = [0, 1, 2].map((k) => (idx ? idx.getX(t + k) : t + k));
    const above = tri.map((i) => d[i] > 0);
    const na = above.filter(Boolean).length;
    if (na === 0) {
      out.push(...tri);
      continue;
    }
    if (na === 3) continue;
    // rotate so the odd vertex out is first, keeping the winding
    let r = 0;
    while ((above[r] ? 1 : 0) !== (na === 1 ? 1 : 0)) r++;
    const [i0, i1, i2] = [tri[r], tri[(r + 1) % 3], tri[(r + 2) % 3]];
    const a01 = split(i0, i1);
    const a02 = split(i0, i2);
    if (na === 1) {
      // i0 above: keep the quad i1 i2 a02 a01
      out.push(a01, i1, i2, a01, i2, a02);
    } else {
      // i0 below: keep the triangle i0 a01 a02
      out.push(i0, a01, a02);
    }
    segs.push([pt(a01), pt(a02)]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (F) geometry.setAttribute('aFill', new THREE.Float32BufferAttribute(fill, 1));
  geometry.setIndex(out);
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  geometry.name = g.name;
  return { geometry, segs };
}

/** the head geometry's normal at its vertex nearest `p` (head-local) */
function nearestNormal(g: THREE.BufferGeometry, p: THREE.Vector3): THREE.Vector3 {
  const P = g.getAttribute('position');
  const N = g.getAttribute('normal');
  let best = Infinity;
  let k = 0;
  for (let i = 0; i < P.count; i++) {
    const d = (P.getX(i) - p.x) ** 2 + (P.getY(i) - p.y) ** 2 + (P.getZ(i) - p.z) ** 2;
    if (d < best) {
      best = d;
      k = i;
    }
  }
  return new THREE.Vector3().fromBufferAttribute(N, k);
}

/**
 * A tube from the torso's ring to the head's, each column a cubic leaving the torso along its neck
 * and entering the head along its own: one continuous surface, its end rows on both cuts exactly
 * and carrying their surfaces' normals.
 */
function loft(bottom: Pt[], top: Pt[], axisB: THREE.Vector3, axisT: THREE.Vector3, fill: number): THREE.BufferGeometry {
  const k = top.length;
  const cB = centroid(bottom.map((q) => q.p));
  const cT = centroid(top.map((q) => q.p));
  const pos = new Float32Array((ROWS + 1) * k * 3);
  const p = new THREE.Vector3();
  for (let j = 0; j <= ROWS; j++) {
    const s = j / ROWS;
    const h00 = 2 * s ** 3 - 3 * s ** 2 + 1, h10 = s ** 3 - 2 * s ** 2 + s, h01 = -2 * s ** 3 + 3 * s ** 2, h11 = s ** 3 - s ** 2;
    for (let i = 0; i < k; i++) {
      // each column's own run sets its tangents, so a short one in front does not overshoot
      const L = bottom[i].p.distanceTo(top[i].p);
      p.copy(bottom[i].p).multiplyScalar(h00)
        .addScaledVector(axisB, h10 * L)
        .addScaledVector(top[i].p, h01)
        .addScaledVector(axisT, h11 * L);
      p.toArray(pos, (j * k + i) * 3);
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < k; i++) {
      const a = j * k + i, b = j * k + ((i + 1) % k), c = a + k, d = b + k;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // outward: flip the winding if the first column's normal points into the neck
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute;
  const mid = Math.floor(ROWS / 2) * k;
  const out = new THREE.Vector3().fromBufferAttribute(g.getAttribute('position'), mid).sub(cB.clone().lerp(cT, 0.5));
  if (new THREE.Vector3().fromBufferAttribute(nrm, mid).dot(out) < 0) {
    for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  // the end rows take the torso's and the head's own normals, easing into the tube's between
  const n = new THREE.Vector3();
  for (let j = 0; j <= ROWS; j++) {
    const s = j / ROWS;
    const wB = Math.max(0, 1 - 2 * s) ** 2, wT = Math.max(0, 2 * s - 1) ** 2;
    for (let i = 0; i < k; i++) {
      const v = j * k + i;
      n.fromBufferAttribute(nrm, v).multiplyScalar(1 - wB - wT).addScaledVector(bottom[i].n, wB).addScaledVector(top[i].n, wT).normalize();
      nrm.setXYZ(v, n.x, n.y, n.z);
    }
  }
  g.setAttribute('aFill', new THREE.BufferAttribute(new Float32Array((ROWS + 1) * k).fill(fill), 1));
  g.computeBoundingSphere();
  g.name = 'madame-x:throat';
  return g;
}

/** linear mean of the head's own paint on its bare neck just above its ring's plane */
function neckAlbedo(mesh: THREE.Mesh, ringN: THREE.Vector3, ringD: number): THREE.Vector3 {
  const g = mesh.geometry;
  const P = g.getAttribute('position');
  const UV = g.getAttribute('uv');
  const C = g.getAttribute('color');
  const map = (mesh.material as THREE.MeshStandardMaterial).map;
  const img = map?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  let data: Uint8ClampedArray | null = null;
  if (img && img.width && UV) {
    try {
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const x = c.getContext('2d', { willReadFrequently: true });
      if (x) {
        x.drawImage(img, 0, 0);
        data = x.getImageData(0, 0, c.width, c.height).data;
      }
    } catch {
      data = null;
    }
  }
  const sum = new THREE.Vector3();
  const col = new THREE.Color();
  let n = 0;
  for (let i = 0; i < P.count; i++) {
    const h = P.getX(i) * ringN.x + P.getY(i) * ringN.y + P.getZ(i) * ringN.z - ringD;
    if (h < 0 || h > 0.06) continue;
    if (data && img) {
      const px = Math.min(img.width - 1, Math.round(UV.getX(i) * (img.width - 1)));
      const v = map!.flipY ? 1 - UV.getY(i) : UV.getY(i);
      const py = Math.min(img.height - 1, Math.round(v * (img.height - 1)));
      const o = (py * img.width + px) * 4;
      col.setRGB(data[o] / 255, data[o + 1] / 255, data[o + 2] / 255, THREE.SRGBColorSpace);
    } else if (C) col.setRGB(C.getX(i), C.getY(i), C.getZ(i));
    else continue;
    sum.add(new THREE.Vector3(col.r, col.g, col.b));
    n++;
  }
  return n ? sum.multiplyScalar(1 / n) : new THREE.Vector3(0.31, 0.25, 0.2);
}

/**
 * The head's paint in the torso's light. Skin (pale, unsaturated texels) is lifted to the chest's
 * powder: the head's neck colour maps onto the torso's skin mean, the rest follows with its contrast
 * softened (Sargent's face reads as one powdered plane; the bake's lighting is darker round the
 * cheek), so half-tones, the cool cheek and the jaw's shadow keep their order. Lips, eyes, brows
 * and hair keep their own paint. Toward the ring it becomes the torso's skin and the torso's light.
 */
/** `below`: cut the head away below its ring's plane less this (head units), or keep it whole (null) */
function powderMaterial(map: THREE.Texture | null, skinMean: THREE.Vector3, ref: THREE.Vector3, ringN: THREE.Vector3, ringD: number, below: number | null): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uHasMap: { value: map ? 1 : 0 },
      uKey: { value: new THREE.Vector3(...KEY).normalize() },
      uSkin: { value: skinMean.clone() },
      uRef: { value: ref.clone() },
      uRingN: { value: ringN.clone() },
      uRingD: { value: ringD },
      uDiscard: { value: below === null ? 0 : 1 },
      uBelow: { value: below ?? 0 },
      // powder: luminance exponent round the neck's value, and the face's lift over the chest
      uGamma: { value: 0.42 },
      uFace: { value: 1.2 },
    },
    vertexColors: !map,
    vertexShader: /* glsl */ `
      varying vec3 vL;
      varying vec3 vW;
      varying vec3 vN;
      varying vec2 vUv;
      varying vec3 vC;
      void main() {
        vL = position;
        vUv = uv;
        #ifdef USE_COLOR
        vC = color;
        #else
        vC = vec3(0.5);
        #endif
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uHasMap;
      uniform vec3 uKey;
      uniform vec3 uSkin;
      uniform vec3 uRef;
      uniform vec3 uRingN;
      uniform float uRingD;
      uniform float uDiscard;
      uniform float uBelow;
      uniform float uGamma;
      uniform float uFace;
      varying vec3 vL;
      varying vec3 vW;
      varying vec3 vN;
      varying vec2 vUv;
      varying vec3 vC;
      float lum(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
      void main() {
        // head units above the ring's plane (below it: the stump the new neck replaces)
        float h = dot(uRingN, vL) - uRingD;
        if (uDiscard > 0.5 && h < uBelow) discard;
        vec3 t = uHasMap > 0.5 ? texture2D(uMap, vUv).rgb : vC;
        float L = max(lum(t), 1e-4);
        float Lr = max(lum(uRef), 1e-4);
        float hi = max(t.r, max(t.g, t.b));
        float sat = (hi - min(t.r, min(t.g, t.b))) / max(hi, 1e-4);
        // skin: pale and unsaturated (hair, brows, lashes, pupils are dark; lips saturated)
        float skinW = smoothstep(0.03, 0.075, L) * (1.0 - smoothstep(0.56, 0.72, sat));
        // 1 at the ring, 0 from the jaw up
        float neckW = 1.0 - smoothstep(0.02, 0.16, h);
        vec3 powder = t * (uSkin / max(uRef, vec3(1e-4))) * pow(L / Lr, uGamma - 1.0) * mix(uFace, 1.0, neckW);
        vec3 alb = mix(t * 1.18, powder, skinW);
        alb = mix(alb, uSkin, neckW * neckW);

        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        vec3 V = normalize(cameraPosition - vW);
        float wrap = clamp((dot(n, uKey) + 0.4) / 1.4, 0.0, 1.0);
        // the torso's skin light (paint.ts) at the ring; on the face its half-tone is softer, as
        // Sargent kept the powdered profile one light plane
        vec3 lo = mix(vec3(0.84, 0.81, 0.88), vec3(0.58, 0.54, 0.64), neckW);
        vec3 c = mix(alb * lo, alb * 1.1, smoothstep(0.08, 0.86, wrap));
        c += alb * vec3(0.14, 0.05, 0.02) * exp(-pow((wrap - 0.34) / 0.15, 2.0)) * mix(0.4, 1.0, neckW);
        c += vec3(0.035, 0.032, 0.034) * pow(max(dot(n, normalize(uKey + V)), 0.0), 24.0) * skinW;
        c += alb * vec3(0.1, 0.09, 0.11) * pow(1.0 - max(dot(n, V), 0.0), 3.0);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  m.name = 'madame-x:portrait-powder';
  return m;
}
