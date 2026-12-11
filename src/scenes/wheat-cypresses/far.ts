import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import * as T from './traces';

/**
 * The world beyond the walk, authored for this painting.
 *
 * Everything here is built from the museum image and this scene's own
 * geometry: a cleaned copy of the canvas (cypresses, their bushes and the olive
 * painted out with neighbouring paint), a sky continued past both edges of the
 * frame, the blue range carried on to the left and right as three staggered
 * ridges, rolling grain and far fields outside the frame, and low hedges.
 * Nothing lies inside the painter's frame except a sky backing directly behind
 * the cypress group, which shows the same paint as the museum image wherever
 * the easel can see it.
 */

const DEG = Math.PI / 180;

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** 0..1..0 triangle wave */
const tri = (x: number) => {
  const f = x - Math.floor(x / 2) * 2;
  return f < 1 ? f : 2 - f;
};
const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function vnoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi) + (hash(xi + 1, yi) - hash(xi, yi)) * sx;
  const b = hash(xi, yi + 1) + (hash(xi + 1, yi + 1) - hash(xi, yi + 1)) * sx;
  return a + (b - a) * sy;
}

/** Leaf-mass builder of the scene (structural type, to avoid a circular import). */
export interface LeafMasses {
  blob(centre: [number, number, number], radii: [number, number, number], palette: THREE.Color[], seed: number, sprays?: number): void;
  mesh(a: AtelierContext, name: string, parent: THREE.Object3D): void;
}

/**
 * The museum image with the modelled trees painted out, so that it can stand
 * behind and beside them: every masked pixel takes paint from elsewhere in the
 * same canvas (sky from the left of the cypresses, far fields from the middle,
 * sky from above the olive), feathered at the mask edge.
 */
function cleanedCanvas(a: AtelierContext): THREE.Texture | null {
  const img = a.original.image as HTMLImageElement;
  const W = a.size.width;
  const H = a.size.height;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(img, 0, 0, W, H);
  const image = g.getImageData(0, 0, W, H);
  const src = new Uint8ClampedArray(image.data);

  const maskOf = (rings: T.Ring[], grow: number): Uint8ClampedArray | null => {
    const m = document.createElement('canvas');
    m.width = W;
    m.height = H;
    const mg = m.getContext('2d', { willReadFrequently: true });
    if (!mg) return null;
    mg.fillStyle = '#fff';
    mg.strokeStyle = '#fff';
    mg.lineJoin = 'round';
    mg.lineWidth = grow * 2;
    mg.shadowColor = '#fff';
    mg.shadowBlur = grow * 1.5;
    for (const ring of rings) {
      mg.beginPath();
      ring.forEach(([u, v], i) => (i ? mg.lineTo(u * W, v * H) : mg.moveTo(u * W, v * H)));
      mg.closePath();
      mg.fill();
      mg.stroke();
    }
    return mg.getImageData(0, 0, W, H).data;
  };
  const at = (u: number, v: number, k: number) => {
    const x = Math.min(W - 1, Math.max(0, Math.round(u * (W - 1))));
    const y = Math.min(H - 1, Math.max(0, Math.round(v * (H - 1))));
    return src[(y * W + x) * 4 + k];
  };
  const paintOut = (mask: Uint8ClampedArray | null, box: [number, number, number, number], from: (u: number, v: number) => [number, number][]) => {
    if (!mask) return;
    const x0 = Math.max(0, Math.floor(box[0] * W));
    const x1 = Math.min(W, Math.ceil(box[2] * W));
    const y0 = Math.max(0, Math.floor(box[1] * H));
    const y1 = Math.min(H, Math.ceil(box[3] * H));
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * W + x) * 4;
        const w = mask[i + 3] / 255;
        if (w <= 0.004) continue;
        const taps = from(x / (W - 1), y / (H - 1));
        for (let k = 0; k < 3; k++) {
          let s = 0;
          let n = 0;
          for (const [su, sv] of taps) {
            s += at(su, sv, k);
            n++;
          }
          image.data[i + k] = image.data[i + k] * (1 - w) + (s / n) * w;
        }
      }
    }
  };
  const grow = Math.round(W * 0.008);
  // cypress group and the bushes at its foot
  paintOut(
    maskOf([T.CYPRESS_TALL, T.CYPRESS_SHORT, T.CYPRESS_LOW, T.BUSH_GREEN, T.BUSH_YELLOW, T.MOUND_RIGHT, T.SCRUB], grow),
    [0.68, 0, 1, 0.76],
    (u, v) => {
      const sky: [number, number] = [u - 0.135, v];
      const range: [number, number] = [u - 0.3, v];
      const fields: [number, number] = [0.4 + 0.11 * tri((u - 0.7) / 0.11), v];
      if (v < 0.33) return [sky];
      if (v < 0.35) return [sky, range];
      if (v < 0.575) return [range];
      if (v < 0.595) return [range, fields];
      return [fields];
    },
  );
  // olive: the sky above it
  paintOut(maskOf([T.OLIVE_CROWN, T.OLIVE_FLANK, T.OLIVE_SILVER, T.OLIVE_RIGHT], grow), [0.07, 0.5, 0.45, 0.72], (u, v) => [[u, v - 0.17]]);
  g.putImageData(image, 0, 0);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Accumulates textured, vertex-alpha sheets. */
class Sheet {
  readonly pos: number[] = [];
  readonly uv: number[] = [];
  readonly col: number[] = [];
  readonly idx: number[] = [];

  /** grid of cols × rows vertices produced by `at(i, j)` → [x, y, z, u, v (top-left), tint, alpha] */
  grid(cols: number, rows: number, at: (i: number, j: number) => [number, number, number, number, number, number, number]): void {
    const base = this.pos.length / 3;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const p = at(i, j);
        this.pos.push(p[0], p[1], p[2]);
        this.uv.push(p[3], 1 - p[4]);
        this.col.push(p[5], p[5], p[5], p[6]);
      }
    }
    for (let j = 0; j + 1 < rows; j++) {
      for (let i = 0; i + 1 < cols; i++) {
        const q = base + j * cols + i;
        this.idx.push(q, q + cols, q + 1, q + 1, q + cols, q + cols + 1);
      }
    }
  }

  mesh(name: string, map: THREE.Texture, order: number, transparent: boolean): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 4));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    const m = new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent, depthWrite: !transparent, side: THREE.DoubleSide, fog: false, toneMapped: false });
    const mesh = new THREE.Mesh(g, m);
    mesh.name = name;
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    return mesh;
  }
}

export function buildFar(a: AtelierContext, makeLeaves: () => LeafMasses, darkLeaves: THREE.Color[], silverLeaves: THREE.Color[]): void {
  const map = cleanedCanvas(a);
  if (!map) return;
  const group = a.group('far-country');
  const eye = a.eye;

  /** azimuth (0 = ahead, + right) and elevation of the painter's ray through (u, v) */
  const polar = (u: number, v: number): [number, number] => {
    const p = a.pixel(u, v, 100);
    const dx = p.x - eye.x;
    const dz = p.z - eye.z;
    return [Math.atan2(dx, -dz), Math.atan2(p.y - eye.y, Math.hypot(dx, dz))];
  };
  const along = (az: number, el: number, r: number): [number, number, number] => [eye.x + r * Math.sin(az), eye.y + r * Math.tan(el), eye.z - r * Math.cos(az)];
  /** u advanced per radian of azimuth at the frame edge, so the paint keeps its scale past it */
  const [azEdgeR] = polar(1, 0.69);
  const [azEdgeL] = polar(0, 0.69);
  const K = 1 / (2 * Math.tan(azEdgeR) * Math.cos(azEdgeR) ** 2);

  /* ---------------- sky behind the cypress group (inside the frame) ---------------- */
  {
    const s = new Sheet();
    const cols = 40;
    const rows = 60;
    s.grid(cols, rows, (i, j) => {
      const u = 0.62 + (0.38 * i) / (cols - 1);
      const v = (0.74 * j) / (rows - 1);
      const [az, el] = polar(u, v);
      const p = along(az, el, 298);
      return [p[0], p[1], p[2], u, v, 1, smooth(0.62, 0.68, u)];
    });
    group.add(s.mesh('far-country:sky-behind-cypresses', map, -3, true));
  }

  /* ---------------- sky behind the near olive (inside the frame) ---------------- */
  {
    const s = new Sheet();
    const cols = 40;
    const rows = 30;
    s.grid(cols, rows, (i, j) => {
      const u = 0.04 + (0.46 * i) / (cols - 1);
      const v = 0.44 + (0.3 * j) / (rows - 1);
      const [az, el] = polar(u, v);
      const p = along(az, el, 298);
      return [p[0], p[1], p[2], u, v, 1, smooth(0.04, 0.08, u) * (1 - smooth(0.45, 0.5, u)) * smooth(0.44, 0.49, v)];
    });
    group.add(s.mesh('far-country:sky-behind-olive', map, -3, true));
  }

  /* ---------------- sky carried past both edges of the frame ---------------- */
  const SPAN = 54 * DEG;
  const LAP = 0.5 * DEG;
  // Two layers each side. Underneath, the canvas simply goes on: what leaves the frame on the right is
  // the sky from the left of the painting and the reverse. On top, for the first three and a half degrees only, the
  // paint at the edge is folded back so the join with the frame is seamless, and then thins away.
  for (const side of [-1, 1]) {
    for (const fold of [false, true]) {
      const s = new Sheet();
      const cols = fold ? 24 : 56;
      const rows = 44;
      const span = fold ? 4 * DEG : SPAN;
      s.grid(cols, rows, (i, j) => {
        // starts half a degree inside the frame, over the bare canvas edge of the photograph
        const d = -LAP + ((span + LAP) * i) / (cols - 1);
        const v = -0.3 + (1.02 * j) / (rows - 1);
        const [az0, el] = polar(side > 0 ? 1 : 0, v);
        const p = along(az0 + side * d, el, fold ? 296.5 : 297);
        // (the outermost 1.4 % of the photograph is bare canvas edge and is never sampled)
        const m = 0.014 + 0.972 * tri(fold ? d * K : 1 - d * K);
        const u = side > 0 ? 1 - m : m;
        const fade = fold ? 1 - smooth(0.2 * DEG, 3.6 * DEG, d) : (1 - smooth(SPAN - 10 * DEG, SPAN, d)) * smooth(-0.3, -0.08, v);
        return [p[0], p[1], p[2], u, Math.abs(v), 1, fade * smooth(-LAP, -0.15 * DEG, d)];
      });
      // drawn after the far wall so that these sheets, not the wall's own edge smear, show beside the frame
      group.add(s.mesh(`far-country:sky-${side > 0 ? 'right' : 'left'}${fold ? '-fold' : ''}`, map, fold ? 5 : 4, true));
    }
  }

  /* ---------------- the range continued: three staggered ridges each side ---------------- */
  // crest of each ridge as an image row (smaller = higher), `d` radians beyond the frame edge
  interface Ridge {
    name: string;
    side: number;
    radius: number;
    crest: (d: number) => number;
    /** window of the canvas the ridge is painted from: [u0, v0, u1, v1] */
    window: [number, number, number, number];
    period: number;
    tint: number;
    from: number;
    to: number;
  }
  const bump = (d: number, k: number, s: number) => (vnoise(d * k + s, s * 1.7) - 0.5) * 2;
  const ridges: Ridge[] = [
    // right: the tall blue mountain cut by the frame goes on, falling away to the east
    { name: 'east-massif', side: 1, radius: 270, crest: (d) => 0.37 + 0.2 * smooth(0, 0.5, d) + 0.05 * smooth(0.5, 1.1, d) + 0.016 * bump(d, 9, 3), window: [0.945, 0.41, 0.984, 0.585], period: 9 * DEG, tint: 1, from: -1.2 * DEG, to: 70 * DEG },
    { name: 'east-far-ridge', side: 1, radius: 284, crest: (d) => 0.5 + 0.1 * smooth(0.1, 0.9, d) + 0.02 * bump(d, 6, 8), window: [0.47, 0.52, 0.57, 0.6], period: 12 * DEG, tint: 1.12, from: 8 * DEG, to: 74 * DEG },
    { name: 'east-foothills', side: 1, radius: 232, crest: (d) => 0.615 + 0.03 * smooth(0, 0.6, d) + 0.012 * bump(d, 14, 5), window: [0.39, 0.605, 0.51, 0.69], period: 10 * DEG, tint: 1, from: -1.2 * DEG, to: 72 * DEG },
    // left: the low blue hill at the left edge grows into a gentle range
    { name: 'west-range', side: -1, radius: 272, crest: (d) => 0.675 - 0.075 * smooth(0, 0.35, d) + 0.04 * smooth(0.5, 1.1, d) + 0.014 * bump(d, 8, 11), window: [0.47, 0.52, 0.57, 0.6], period: 12 * DEG, tint: 1.06, from: -1.2 * DEG, to: 72 * DEG },
    { name: 'west-far-ridge', side: -1, radius: 285, crest: (d) => 0.66 - 0.1 * smooth(0.15, 0.6, d) + 0.05 * smooth(0.6, 1.2, d) + 0.02 * bump(d, 5, 17), window: [0.6, 0.5, 0.69, 0.56], period: 11 * DEG, tint: 1.16, from: 10 * DEG, to: 74 * DEG },
    { name: 'west-foothills', side: -1, radius: 236, crest: (d) => 0.672 - 0.012 * smooth(0, 0.4, d) + 0.008 * bump(d, 15, 23), window: [0.39, 0.605, 0.51, 0.69], period: 10 * DEG, tint: 1, from: -1.2 * DEG, to: 72 * DEG },
  ];
  for (const r of ridges) {
    const s = new Sheet();
    const cols = Math.round((r.to - r.from) / (0.45 * DEG)) + 1;
    const rows = 9;
    s.grid(cols, rows, (i, j) => {
      const d = r.from + ((r.to - r.from) * i) / (cols - 1);
      const end = smooth(r.to - 12 * DEG, r.to, d);
      const start = r.from > 0 ? 1 - smooth(r.from, r.from + 10 * DEG, d) : 0;
      // ridges that start or end outside the frame sink to the horizon there
      const vc = Math.min(0.705, r.crest(d) + (0.71 - r.crest(d)) * Math.max(end, start));
      const t = j / (rows - 1);
      const v = vc + (0.735 - vc) * t;
      const [az0, el] = polar(r.side > 0 ? 1 : 0, v);
      // the crest leans back, so each ridge has a slope and stands clear of the one behind
      const p = along(az0 + r.side * d, el, r.radius + 10 * (1 - t));
      const u = r.window[0] + (r.window[2] - r.window[0]) * tri(d / r.period + 0.3);
      const tv = r.window[1] + (r.window[3] - r.window[1]) * Math.min(1, t * 1.15);
      return [p[0], p[1], p[2], u, tv, r.tint * (0.94 + 0.12 * vnoise(d * 30, t * 4)), 1];
    });
    group.add(s.mesh(`far-country:${r.name}`, map, -2, false));
  }

  /* ---------------- rolling grain and far fields outside the frame ---------------- */
  const swell = (x: number, z: number) => {
    const s = Math.sin(x * 0.043 + 1.3) * Math.sin(z * 0.037 + 0.4) + 0.6 * Math.sin(x * 0.021 - z * 0.017);
    return 1.1 + s;
  };
  const rise = (x: number, z: number) => {
    const r = Math.hypot(x, z);
    return a.ground(x, z) + 0.07 + swell(x, z) * 1.5 * smooth(34, 80, r) * (1 - smooth(170, 236, r));
  };
  for (const side of [-1, 1]) {
    const azEdge = side > 0 ? azEdgeR : azEdgeL;
    const SPREAD = 78 * DEG;
    const grain = new Sheet();
    const cols = 80;
    const rowsG = 46;
    const radii: number[] = [];
    for (let j = 0; j < rowsG; j++) radii.push(29 * Math.pow(150 / 29, j / (rowsG - 1)));
    grain.grid(cols, rowsG, (i, j) => {
      const d = (SPREAD * i) / (cols - 1);
      const az = azEdge + side * d;
      const r = radii[j];
      const x = r * Math.sin(az);
      const z = -r * Math.cos(az);
      // wheat paint laid in furrows that keep their width into the distance
      const u = 0.45 + 0.29 * tri((az / DEG) / 7 + 0.2 * Math.sin(r * 0.05));
      const v = 0.775 + 0.115 * tri(Math.log(r) * 2.6 + 0.15 * Math.sin(az * 9));
      const fade = smooth(0, 4 * DEG, d) * (1 - smooth(SPREAD - 8 * DEG, SPREAD, d)) * smooth(29, 34, r) * (1 - smooth(120, 150, r));
      return [x, rise(x, z), z, u, v, 0.96 + 0.1 * vnoise(x * 0.08, z * 0.08), fade];
    });
    group.add(grain.mesh(side > 0 ? 'far-country:grain-right' : 'far-country:grain-left', map, 0, true));

    const fields = new Sheet();
    const rowsF = 26;
    fields.grid(cols, rowsF, (i, j) => {
      const d = (SPREAD * i) / (cols - 1);
      const az = azEdge + side * d;
      const r = 112 * Math.pow(236 / 112, j / (rowsF - 1));
      const x = r * Math.sin(az);
      const z = -r * Math.cos(az);
      // the painted strips of far field: green, straw and blue-green bands
      const u = 0.39 + 0.12 * tri((az / DEG) / 8 + 0.4);
      const v = 0.605 + 0.085 * tri(Math.log(r) * 4.1 + 0.3 * Math.sin(az * 6));
      const fade = smooth(0, 4 * DEG, d) * (1 - smooth(SPREAD - 8 * DEG, SPREAD, d)) * smooth(112, 140, r);
      return [x, rise(x, z) + 0.05, z, u, v, 1, fade];
    });
    group.add(fields.mesh(side > 0 ? 'far-country:fields-right' : 'far-country:fields-left', map, 0, true));
  }

  /* ---------------- low hedges: the green line behind the wheat carried on, and field boundaries ---------------- */
  const hedges = makeLeaves();
  const greens = [...darkLeaves, new THREE.Color('#4f8a3c'), new THREE.Color('#6f9a4a')];
  let n = 0;
  const bush = (x: number, z: number, size: number, silver: boolean) => {
    const y = rise(x, z);
    const w = size * (0.8 + 0.5 * hash(x, z));
    const h = size * (0.55 + 0.5 * hash(z, x));
    hedges.blob([x, y + h * 0.75, z], [w, h, w * 0.9], silver ? silverLeaves : greens, 700 + n++, 4);
  };
  for (const side of [-1, 1]) {
    // behind the wheat, on from the painted scrub
    for (let x = 14.6; x < 44; x += 1.7 + hash(x, side)) bush(side * x, -20.8 - 0.6 * Math.sin(x * 0.6) - (x - 14) * 0.12, 1.0 + 0.5 * hash(x, 3), hash(x, 9) < 0.3);
    // two field boundaries further out
    for (const [r, size, step] of [[58, 1.7, 3.6], [96, 2.4, 5.2]] as [number, number, number][]) {
      for (let az = 36 * DEG; az < 104 * DEG; az += step / r) {
        const rr = r + 5 * Math.sin(az * 5 + r);
        if (hash(az * 50, r) < 0.16) continue; // gaps and gateways
        bush(side * rr * Math.sin(az), -rr * Math.cos(az), size, hash(az * 31, r) < 0.25);
      }
    }
  }
  hedges.mesh(a, 'far-country:hedges', group);
}
