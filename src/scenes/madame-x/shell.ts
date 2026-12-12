import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { delaunay } from '../../atelier/relief';
import type { Painting } from './paint';
import { ROOM, SRC, WINDOW } from './plan';
import { fillIndex } from './traces';

type UV = readonly [number, number];

/**
 * The studio's own plaster. The painter only ever saw the back wall inside his frame; everywhere
 * else the walls and ceiling are the studio's plaster in the painting's own wall paint, so no
 * stretched copy of a study can repeat round the room. The back wall keeps the cleaned original
 * inside the frame and hands over to this plaster in a soft band just outside it.
 */
export function buildShell(a: AtelierContext, paint: Painting): void {
  const g = a.group('madame-x:plaster');
  const wall = paint.material(0, { fill: fillIndex('wall'), shade: [0.7, 0.3, 0.95], tile: 2.2, detail: 0.9 });
  const ceil = paint.material(0, { fill: fillIndex('wall'), shade: [0.62, 0.1, 0.7], tile: 2.6, detail: 0.6, side: THREE.DoubleSide });
  const hw = ROOM.halfWidth - 0.004;
  const H = ROOM.ceiling;
  const back = -ROOM.back + 0.004;
  const front = ROOM.front - 0.004;
  const plane = (name: string, w: number, h: number, mat: THREE.Material, pos: [number, number, number], ry: number, rx = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.name = name;
    m.position.set(...pos);
    m.rotation.set(rx, ry, 0, 'YXZ');
    g.add(m);
    return m;
  };
  const D = front - back;
  const zc = (front + back) / 2;
  plane('plaster-left', D, H, wall, [-hw, H / 2, zc], Math.PI / 2);
  plane('plaster-right', D, H, wall, [hw, H / 2, zc], -Math.PI / 2);
  // wall behind the painter, round the window opening
  const { x0, x1, sill, head } = WINDOW;
  plane('plaster-front-a', x0 + hw, H, wall, [(-hw + x0) / 2, H / 2, front], Math.PI);
  plane('plaster-front-b', hw - x1, H, wall, [(x1 + hw) / 2, H / 2, front], Math.PI);
  plane('plaster-front-sill', x1 - x0, sill, wall, [(x0 + x1) / 2, sill / 2, front], Math.PI);
  plane('plaster-front-head', x1 - x0, H - head, wall, [(x0 + x1) / 2, (head + H) / 2, front], Math.PI);
  // ceiling round the skylight well (x -2.6 .. -0.6, z -3 .. 0)
  const cy = H - 0.002;
  plane('ceiling-a', -2.6 + hw, D, ceil, [(-hw - 2.6) / 2, cy, zc], 0, Math.PI / 2);
  plane('ceiling-b', hw + 0.6, D, ceil, [(hw - 0.6) / 2, cy, zc], 0, Math.PI / 2);
  plane('ceiling-c', 2.0, -3 - back, ceil, [-1.6, cy, (back - 3) / 2], 0, Math.PI / 2);
  plane('ceiling-d', 2.0, front, ceil, [-1.6, cy, front / 2], 0, Math.PI / 2);

  // back wall cover: plaster outside the painter's frame, fading to nothing at its edge
  const dWall = ROOM.back;
  const yTop = (x: number) => {
    void x;
    return a.pixel(0.5, 0, dWall).y;
  };
  const xL = a.pixel(0, ROOM.horizon, dWall).x;
  const xR = a.pixel(1, ROOM.horizon, dWall).x;
  const step = 0.06;
  const nx = Math.ceil((2 * hw) / step);
  const ny = Math.ceil(H / step);
  const geo = new THREE.PlaneGeometry(2 * hw, H, nx, ny);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const alpha = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i) + H / 2;
    const out = Math.max(xL - x, x - xR, y - yTop(x));
    alpha[i] = Math.min(1, Math.max(0, (out - 0.01) / 0.9));
  }
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  const cover = new THREE.Mesh(geo, paint.material(0, { fill: fillIndex('wall'), shade: [0.7, 0.3, 0.95], tile: 2.2, detail: 0.9, alpha: true }));
  cover.name = 'plaster-back';
  cover.position.set(0, H / 2, back + 0.002);
  cover.renderOrder = 3;
  g.add(cover);

  // quiet warm mottling on each wall and the ceiling: damp stains and trowel drift, one unrepeated
  // sheet per surface, kept out of the painter's frame so the opening stays the painting
  const frameRect = { x0: xL, x1: xR, y1: yTop(0) };
  const decal = (name: string, w: number, h: number, pos: [number, number, number], ry: number, rx: number, seed: number, keep?: typeof frameRect) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: mottle(seed, w, h, keep), transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    );
    m.name = name;
    m.position.set(...pos);
    m.rotation.set(rx, ry, 0, 'YXZ');
    m.renderOrder = 2;
    g.add(m);
  };
  decal('mottle-left', D, H, [-hw + 0.003, H / 2, zc], Math.PI / 2, 0, 11);
  decal('mottle-right', D, H, [hw - 0.003, H / 2, zc], -Math.PI / 2, 0, 23);
  decal('mottle-front', 2 * hw, H, [0, H / 2, front - 0.003], Math.PI, 0, 37);
  decal('mottle-back', 2 * hw, H, [0, H / 2, back + 0.008], 0, 0, 41, frameRect);
}

/** soft warm blotches, darker toward the ceiling and the corners; transparent where `keep` (metres on the wall) is */
function mottle(seed: number, w: number, h: number, keep?: { x0: number; x1: number; y1: number }): THREE.CanvasTexture {
  const px = 96; // px per metre
  const c = document.createElement('canvas');
  c.width = Math.round(w * px);
  c.height = Math.round(h * px);
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (!g) return tex;
  let st = seed * 2654435761 + 1;
  const rnd = () => {
    st = (st * 1664525 + 1013904223) >>> 0;
    return st / 4294967296;
  };
  // a high gradient: the studio falls into shadow upward
  const grad = g.createLinearGradient(0, 0, 0, c.height);
  grad.addColorStop(0, 'rgba(24,16,10,0.34)');
  grad.addColorStop(0.45, 'rgba(24,16,10,0.06)');
  grad.addColorStop(1, 'rgba(24,16,10,0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  const n = Math.round(w * h * 1.1);
  for (let i = 0; i < n; i++) {
    const x = rnd() * c.width;
    const y = rnd() * c.height;
    const r = (0.25 + rnd() * rnd() * 1.1) * px;
    const dark = rnd() < 0.55;
    const a = (dark ? 0.03 : 0.018) + rnd() * 0.04;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    const col = dark ? '36,25,16' : '196,170,128';
    rg.addColorStop(0, `rgba(${col},${a})`);
    rg.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = rg;
    g.fillRect(x - r, y - r * (0.5 + rnd()), r * 2, r * 2);
  }
  // a few faint vertical damp runs
  for (let i = 0; i < Math.round(w * 0.6); i++) {
    const x = rnd() * c.width;
    const len = (0.6 + rnd() * 1.6) * px;
    const y0 = rnd() * c.height * 0.5;
    const lg = g.createLinearGradient(0, y0, 0, y0 + len);
    lg.addColorStop(0, 'rgba(30,20,12,0.07)');
    lg.addColorStop(1, 'rgba(30,20,12,0)');
    g.fillStyle = lg;
    g.fillRect(x, y0, (0.05 + rnd() * 0.12) * px, len);
  }
  if (keep) {
    // erase over the painter's frame, feathered outward
    const x0 = ((keep.x0 + w / 2) * px) - 0;
    const x1 = (keep.x1 + w / 2) * px;
    const y1 = (h - keep.y1) * px;
    g.globalCompositeOperation = 'destination-out';
    g.filter = `blur(${Math.round(0.35 * px)}px)`;
    g.fillStyle = '#000';
    g.fillRect(x0 - 0.3 * px, y1 - 0.3 * px, x1 - x0 + 0.6 * px, c.height - y1 + 0.3 * px + 80);
    g.filter = 'none';
    g.globalCompositeOperation = 'source-over';
  }
  return tex;
}

/**
 * Clean ground and wall behind every object taken out of the painting. The painter could not see
 * what was behind her; seen from the side, the floor and wall there are a smooth membrane of the
 * original's own background colours, read just outside each contour, with the wall's and the
 * boards' brushwork over it, so no ghost of the gown or the table is left on the plaster.
 */
export function buildBackdrop(a: AtelierContext, paint: Painting, outlines: ReadonlyArray<ReadonlyArray<UV>>): void {
  const img = a.original.image as CanvasImageSource;
  const c = document.createElement('canvas');
  c.width = SRC.w;
  c.height = SRC.h;
  const g2 = c.getContext('2d', { willReadFrequently: true });
  if (!g2) return;
  g2.drawImage(img, 0, 0, SRC.w, SRC.h);
  const data = g2.getImageData(0, 0, SRC.w, SRC.h).data;
  const px = outlines.map((o) => o.map(([u, v]) => [u * SRC.w, v * SRC.h] as [number, number]));
  const inAny = (x: number, y: number) => px.some((o) => inside(o, x, y));
  const lin = new THREE.Color();
  const sample = (x: number, y: number): [number, number, number] | null => {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi < 2 || yi < 2 || xi >= SRC.w - 2 || yi >= SRC.h - 2) return null;
    let r = 0;
    let gg = 0;
    let b = 0;
    let k = 0;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const i = ((yi + dy) * SRC.w + xi + dx) * 4;
        lin.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, THREE.SRGBColorSpace);
        r += lin.r;
        gg += lin.g;
        b += lin.b;
        k++;
      }
    }
    return [r / k, gg / k, b / k];
  };

  const group = a.group('madame-x:backdrop');
  // inside every traced contour the backdrop is its clean membrane from any standpoint; in the
  // narrow band round each contour it shows the original itself, exactly as painted
  const mat = paint.material(255, { shade: [1, 0, 1], tile: 2.2, detail: 0.7, backdrop: true, alpha: true });
  mat.depthWrite = false;
  mat.uniforms.uUseColor = { value: 1 };
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -1;
  mat.polygonOffsetUnits = -1;
  mat.vertexShader = mat.vertexShader.replace('attribute float aAlpha;', 'attribute float aAlpha;\nattribute vec3 aColor;\nvarying vec3 vColor;').replace('vAlpha = aAlpha;', 'vAlpha = aAlpha;\n  vColor = aColor;');
  mat.fragmentShader = mat.fragmentShader
    .replace('varying float vAlpha;', 'varying float vAlpha;\nvarying vec3 vColor;')
    .replace('vec3 f = uMeans[k] * mix(1.0, b, uDetail);', 'vec3 f = vColor * mix(1.0, b, uDetail);');
  const wallFill = fillIndex('wall');
  const floorFill = fillIndex('floor');

  px.forEach((ring0, oi) => {
    let ring = ring0;
    if (area(ring) < 0) ring = ring.slice().reverse();
    // background samples just outside the contour, never on another removed object
    const samples: Array<[number, number, number, number, number]> = [];
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = ring[i];
      const [bx, by] = ring[(i + 1) % n];
      const len = Math.hypot(bx - ax, by - ay);
      const k = Math.max(1, Math.round(len / 8));
      for (let j = 0; j < k; j++) {
        const t = (j + 0.5) / k;
        const x = ax + (bx - ax) * t;
        const y = ay + (by - ay) * t;
        // outward normal of a counter-clockwise ring in image (y down) coordinates
        const nx = (by - ay) / len;
        const ny = -(bx - ax) / len;
        for (const off of HALO_SAMPLES) {
          const sx = x + nx * off;
          const sy = y + ny * off;
          if (inAny(sx, sy)) continue;
          const s = sample(sx, sy);
          if (s) samples.push([sx, sy, ...s]);
        }
      }
    }
    if (!samples.length) return;
    const cell = 7;
    const { xs, ys, ds, tris } = fillMesh(ring, cell);
    const pos = new Float32Array(xs.length * 3);
    // opaque over the contour and the erase band, feathered out over the painted halo beyond it
    const alpha = new Float32Array(xs.length);
    for (let i = 0; i < xs.length; i++) alpha[i] = 1 - Math.min(1, Math.max(0, (ds[i] - RIM_SOLID) / (RIM_OUT - RIM_SOLID)));
    const col = new Float32Array(xs.length * 3);
    const fill = new Float32Array(xs.length);
    const eye = a.eye;
    for (let i = 0; i < xs.length; i++) {
      // the kit's fromGround drops a back-wall hit to floor height, so wall pixels are placed on
      // the wall plane itself
      let p = a.fromGround(xs[i] / SRC.w, ys[i] / SRC.h);
      const onFloor = p.z > -ROOM.back + 0.01;
      if (!onFloor) p = a.pixel(xs[i] / SRC.w, ys[i] / SRC.h, ROOM.back);
      p.addScaledVector(eye.clone().sub(p).normalize(), 0.006);
      p.toArray(pos, i * 3);
      fill[i] = onFloor ? floorFill : wallFill;
      let wr = 0;
      let r = 0;
      let gg = 0;
      let b = 0;
      for (const s of samples) {
        const d2 = (s[0] - xs[i]) ** 2 + (s[1] - ys[i]) ** 2 + 1;
        const w = 1 / (d2 * d2);
        wr += w;
        r += s[2] * w;
        gg += s[3] * w;
        b += s[4] * w;
      }
      col.set([r / wr, gg / wr, b / wr], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aFill', new THREE.BufferAttribute(fill, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
    // orient toward the painter
    const idx: number[] = [];
    for (const [i0, i1, i2] of tris) {
      const p0 = new THREE.Vector3().fromArray(pos, i0 * 3);
      const e1 = new THREE.Vector3().fromArray(pos, i1 * 3).sub(p0);
      const e2 = new THREE.Vector3().fromArray(pos, i2 * 3).sub(p0);
      if (e1.cross(e2).dot(eye.clone().sub(p0)) >= 0) idx.push(i0, i1, i2);
      else idx.push(i0, i2, i1);
    }
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.name = `backdrop-${oi}`;
    m.receiveShadow = false;
    group.add(m);
  });
}

type P2 = [number, number];

function area(r: ReadonlyArray<P2>): number {
  let s = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return s / 2;
}

function inside(r: ReadonlyArray<P2>, x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i];
    const [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/**
 * The membrane carries his wall wherever his id map says he saw wall (paint.ts: six pixels clear
 * of any traced object), so only the contour and that thin margin are its own paint: coloured from
 * his wall just beyond the margin, so the two meet without a step (no light outline round her).
 */
const RIM_SOLID = 6;
const RIM_OUT = 18;
const HALO_SAMPLES = [14, 22] as const;

function segDist(r: ReadonlyArray<P2>, x: number, y: number): number {
  let best = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, ay] = r[j];
    const [bx, by] = r[i];
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy || 1;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / l2));
    best = Math.min(best, Math.hypot(ax + dx * t - x, ay + dy * t - y));
  }
  return best;
}

/**
 * even Delaunay fill of a ring and a feathered margin round it: a triangular grid over the ring's
 * box grown by the rim, with each point's distance outside the ring (0 inside)
 */
function fillMesh(ring: ReadonlyArray<P2>, cell: number): { xs: number[]; ys: number[]; ds: number[]; tris: Array<[number, number, number]> } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const reach = RIM_OUT + cell;
  const xs: number[] = [];
  const ys: number[] = [];
  const ds: number[] = [];
  let row = 0;
  for (let y = minY - reach; y <= maxY + reach; y += cell * 0.866, row++) {
    for (let x = minX - reach + (row % 2) * cell * 0.5; x <= maxX + reach; x += cell) {
      const d = inside(ring, x, y) ? 0 : segDist(ring, x, y);
      if (d > reach) continue;
      xs.push(x);
      ys.push(y);
      ds.push(d);
    }
  }
  const tris = delaunay(xs, ys).filter(([i, j, k]) => {
    // no long bridges across gaps, and nothing wholly in the transparent fringe
    const e = Math.max(Math.hypot(xs[i] - xs[j], ys[i] - ys[j]), Math.hypot(xs[j] - xs[k], ys[j] - ys[k]), Math.hypot(xs[k] - xs[i], ys[k] - ys[i]));
    return e < cell * 1.6 && Math.min(ds[i], ds[j], ds[k]) < RIM_OUT;
  });
  return { xs, ys, ds, tris };
}
