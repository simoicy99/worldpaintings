import * as THREE from 'three';

/** small geometry helpers for the still life */

const Y = new THREE.Vector3(0, 1, 0);

/** solid of revolution about local +y from a (radius, height) profile */
export function lathe(profile: [number, number][], segments = 48): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)),
    segments,
  );
  g.computeVertexNormals();
  return g;
}

/** orient an object so its local +y runs from `from` along `dir` */
export function alignY(o: THREE.Object3D, from: THREE.Vector3, dir: THREE.Vector3): void {
  o.position.copy(from);
  o.quaternion.setFromUnitVectors(Y, dir.clone().normalize());
}

/** a thin sheet over a parametric surface (s, t in 0..1), both faces rendered by the material */
export function sheet(f: (s: number, t: number) => THREE.Vector3, ns: number, nt: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nt; j++)
    for (let i = 0; i <= ns; i++) {
      const p = f(i / ns, j / nt);
      pos.push(p.x, p.y, p.z);
      uv.push(i / ns, j / nt);
    }
  for (let j = 0; j < nt; j++)
    for (let i = 0; i < ns; i++) {
      const a = j * (ns + 1) + i;
      const b = a + 1;
      const c = a + ns + 1;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** tube along a smooth curve through points, radius tapering r0 → r1 */
export function tube(points: THREE.Vector3[], r0: number, r1: number, segments = 64, radial = 10): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const g = new THREE.TubeGeometry(curve, segments, 1, radial, false);
  // taper: rescale each ring about the curve
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const ring = radial + 1;
  for (let i = 0; i <= segments; i++) {
    const c = curve.getPointAt(i / segments);
    const r = r0 + (r1 - r0) * (i / segments);
    for (let k = 0; k < ring; k++) {
      const n = i * ring + k;
      pos.setXYZ(n, c.x + (pos.getX(n) - c.x) * r, c.y + (pos.getY(n) - c.y) * r, c.z + (pos.getZ(n) - c.z) * r);
    }
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/** box geometry with real dimensions (so patterns read in metres) */
export const box = (w: number, h: number, d: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d, 2, 2, 2);

/** convex hull (x, z) of a set of points, counter-clockwise */
export function hull(pts: [number, number][]): [number, number][] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: [number, number][] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/** (x, z) footprint of an object's meshes below a height, as a convex hull */
export function footprint(o: THREE.Object3D, below = 1.7, step = 3): [number, number][] {
  o.updateMatrixWorld(true);
  const pts: [number, number][] = [];
  const v = new THREE.Vector3();
  o.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (!mesh.isMesh || mesh.userData.vanitasNoDepth) return;
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (v.y < below) pts.push([v.x, v.z]);
    }
  });
  return hull(pts);
}

/**
 * A closed slab under a parametric top surface (s, t in 0..1): the top, the same surface lowered by
 * `h` underneath, and four edge strips joining them, so a sheet of card or a block of leaves has a
 * real thickness and no open edge.
 */
export function slab(f: (s: number, t: number) => THREE.Vector3, ns: number, nt: number, h: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const grid = (dy: number, flip: boolean) => {
    const o = pos.length / 3;
    for (let j = 0; j <= nt; j++)
      for (let i = 0; i <= ns; i++) {
        const p = f(i / ns, j / nt);
        pos.push(p.x, p.y - dy, p.z);
      }
    for (let j = 0; j < nt; j++)
      for (let i = 0; i < ns; i++) {
        const a = o + j * (ns + 1) + i;
        const b = a + 1;
        const c = a + ns + 1;
        const d = c + 1;
        if (flip) idx.push(a, b, c, b, d, c);
        else idx.push(a, c, b, b, c, d);
      }
  };
  grid(0, false);
  grid(h, true);
  // edges: walk the boundary of the (s, t) grid and drop a strip from each top edge to the bottom
  const ring: Array<[number, number]> = [];
  for (let i = 0; i < ns; i++) ring.push([i, 0]);
  for (let j = 0; j < nt; j++) ring.push([ns, j]);
  for (let i = ns; i > 0; i--) ring.push([i, nt]);
  for (let j = nt; j > 0; j--) ring.push([0, j]);
  const o = pos.length / 3;
  for (const [i, j] of ring) {
    const p = f(i / ns, j / nt);
    pos.push(p.x, p.y, p.z, p.x, p.y - h, p.z);
  }
  const n = ring.length;
  for (let k = 0; k < n; k++) {
    const a = o + k * 2;
    const b = o + ((k + 1) % n) * 2;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}
