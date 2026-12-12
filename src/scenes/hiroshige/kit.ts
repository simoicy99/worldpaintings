import * as THREE from 'three';

/** Printed palette, sampled from the Met impression (brighter 40 % of each patch, away from rain lines). */
export const PAL = {
  skyZenith: 0x333338,
  skyHigh: 0x4a494a,
  skyMid: 0x656668,
  skyLow: 0x798f92,
  bankDark: 0x596368,
  bankMid: 0x626d72,
  bankLight: 0x6f7b7d,
  waterFar: 0xb8c6ad,
  waterMid: 0xa9bca3,
  waterNear: 0x92ab94,
  waterTeal: 0x4f7585,
  waterBlue: 0x273955,
  deck: 0xeccb9a,
  deckShade: 0xd9b684,
  rail: 0xe5a27e,
  railDark: 0xcf8763,
  timber: 0x716860,
  timberDark: 0x5a524c,
  timberWet: 0x4c4744,
  parasol: 0x514c4a,
  straw: 0xe0ae5e,
  strawDark: 0xc3944c,
  red: 0xb2575d,
  green: 0x7f977b,
  purple: 0x8d7189,
  celadon: 0xa6b69e,
  black: 0x4d4845,
  skin: 0xe1a988,
  raft: 0xdcae90,
  key: 0x36302e, // key-block line
  earth: 0xb3ab97,
  stone: 0x7d8686,
  stoneDark: 0x5f696b,
  plaster: 0xc9c4b0,
  roof: 0x5f6b70,
  roofDark: 0x4d575c,
  willow: 0x93b174,
  willowDark: 0x7b9a66,
  shoji: 0xd9cfa6,
} as const;

const LIGHT = new THREE.Vector3(-0.35, 0.82, 0.45).normalize();
const tmpN = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const nm = new THREE.Matrix3();
const col = new THREE.Color();

const BOX = new THREE.BoxGeometry(1, 1, 1);
const BOX_CORNERS: Array<[number, number, number]> = [];
for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) BOX_CORNERS.push([x, y, z]);
const BOX_EDGES = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];

const cache = new Map<string, THREE.BufferGeometry>();
export function cylGeo(rTop: number, rBottom: number, seg = 8, open = false): THREE.BufferGeometry {
  const k = `c${rTop}/${rBottom}/${seg}/${open}`;
  let g = cache.get(k);
  if (!g) cache.set(k, (g = new THREE.CylinderGeometry(rTop, rBottom, 1, seg, 1, open)));
  return g;
}
export function sphereGeo(detail = 1): THREE.BufferGeometry {
  const k = `s${detail}`;
  let g = cache.get(k);
  if (!g) cache.set(k, (g = new THREE.IcosahedronGeometry(1, detail)));
  return g;
}
export function disposeKitCache(): void {
  for (const g of cache.values()) g.dispose();
  cache.clear();
}

/**
 * Accumulates many small flat-coloured parts into one mesh plus one set of key lines.
 * Shade is baked per vertex (quiet form shadow), so the materials stay unlit like printed colour.
 */
export class Batch {
  private pos: number[] = [];
  private colr: number[] = [];
  private nrm: number[] = []; // outward normals, kept so a figure can carry an inverted-hull key line
  private uv: number[] = [];
  private idx: number[] = [];
  private line: number[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();

  get empty(): boolean {
    return this.pos.length === 0;
  }
  get hasLines(): boolean {
    return this.line.length > 0;
  }

  /** Adds any geometry transformed by `matrix`. shade 0 disables form shading. */
  add(geo: THREE.BufferGeometry, matrix: THREE.Matrix4, color: number, shade = 1): void {
    const p = geo.getAttribute('position');
    const n = geo.getAttribute('normal');
    const base = this.pos.length / 3;
    nm.getNormalMatrix(matrix);
    col.setHex(color);
    for (let i = 0; i < p.count; i += 1) {
      tmpP.fromBufferAttribute(p, i).applyMatrix4(matrix);
      this.pos.push(tmpP.x, tmpP.y, tmpP.z);
      let f = 1;
      if (n) {
        tmpN.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
        this.nrm.push(tmpN.x, tmpN.y, tmpN.z);
        if (shade > 0) f = 1 - shade * 0.2 * (1 - Math.max(0, tmpN.dot(LIGHT))) - (tmpN.y < -0.5 ? 0.1 * shade : 0);
      } else this.nrm.push(0, 1, 0);
      this.colr.push(col.r * f, col.g * f, col.b * f);
      this.uv.push((tmpP.x * 0.83 + tmpP.z * 0.56) * 0.22, (tmpP.y * 0.9 + tmpP.z * 0.31 - tmpP.x * 0.2) * 0.22);
    }
    const index = geo.getIndex();
    if (index) for (let i = 0; i < index.count; i += 1) this.idx.push(base + index.getX(i));
    else for (let i = 0; i < p.count; i += 1) this.idx.push(base + i);
  }

  /** Axis-aligned box given by centre and size, optionally turned about Y; edges get key lines. */
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, color: number, rotY = 0, edges = true): void {
    this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rotY);
    this.m.compose(tmpP.set(cx, cy, cz).clone(), this.q, new THREE.Vector3(sx, sy, sz));
    this.boxM(this.m, color, edges);
  }
  boxM(matrix: THREE.Matrix4, color: number, edges = true): void {
    this.add(BOX, matrix, color);
    if (edges) {
      for (const i of BOX_EDGES) {
        const c = BOX_CORNERS[i];
        tmpP.set(c[0], c[1], c[2]).applyMatrix4(matrix);
        this.line.push(tmpP.x, tmpP.y, tmpP.z);
      }
    }
  }
  /** Rectangular timber from a to b; `ty` is its depth measured in the vertical plane, `tx` its width. */
  beam(a: THREE.Vector3, b: THREE.Vector3, tx: number, ty: number, color: number, edges = true): void {
    const d = new THREE.Vector3().subVectors(b, a);
    const len = d.length();
    const z = d.clone().normalize();
    const side = new THREE.Vector3().crossVectors(THREE.Object3D.DEFAULT_UP, z);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const up = new THREE.Vector3().crossVectors(z, side);
    const basis = new THREE.Matrix4().makeBasis(side.multiplyScalar(tx), up.multiplyScalar(ty), z.multiplyScalar(len));
    basis.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    this.boxM(basis, color, edges);
  }
  /** Round member (limb, pole, trunk) from a to b. */
  rod(a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, color: number, seg = 7): void {
    const d = new THREE.Vector3().subVectors(b, a);
    const len = d.length();
    this.q.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, d.normalize());
    this.m.compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), this.q, new THREE.Vector3(1, len, 1));
    this.add(cylGeo(rb, ra, seg), this.m, color);
  }
  ball(c: THREE.Vector3, rx: number, ry: number, rz: number, color: number, detail = 1, shade = 1): void {
    this.m.compose(c, this.q.identity(), new THREE.Vector3(rx, ry, rz));
    this.add(sphereGeo(detail), this.m, color, shade);
  }
  /** Flat quad a-b-c-d (two triangles), coloured flat with one shade from its normal. */
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, color: number, outline = false): void {
    const base = this.pos.length / 3;
    tmpN.subVectors(b, a).cross(tmpP.subVectors(d, a)).normalize();
    const f = 1 - 0.2 * (1 - Math.abs(tmpN.dot(LIGHT)));
    col.setHex(color);
    for (const v of [a, b, c, d]) {
      this.pos.push(v.x, v.y, v.z);
      this.nrm.push(tmpN.x, tmpN.y, tmpN.z);
      this.colr.push(col.r * f, col.g * f, col.b * f);
      this.uv.push((v.x * 0.83 + v.z * 0.56) * 0.22, (v.y * 0.9 + v.z * 0.31 - v.x * 0.2) * 0.22);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    if (outline) this.poly([a, b, c, d, a]);
  }
  /**
   * Indexed triangles with a colour and an outward normal per vertex. Colours are taken as given
   * (the caller bakes its own bokashi), so cloth can grade smoothly instead of breaking into facets.
   */
  raw(points: THREE.Vector3[], colors: THREE.Color[], normals: THREE.Vector3[], index: number[]): void {
    const base = this.pos.length / 3;
    points.forEach((v, i) => {
      this.pos.push(v.x, v.y, v.z);
      this.nrm.push(normals[i].x, normals[i].y, normals[i].z);
      this.colr.push(colors[i].r, colors[i].g, colors[i].b);
      this.uv.push((v.x * 0.83 + v.z * 0.56) * 0.22, (v.y * 0.9 + v.z * 0.31 - v.x * 0.2) * 0.22);
    });
    for (const i of index) this.idx.push(base + i);
  }

  /** Key line through the points. */
  poly(pts: THREE.Vector3[]): void {
    for (let i = 0; i + 1 < pts.length; i += 1) this.line.push(pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z);
  }

  mesh(material: THREE.Material, name: string): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colr, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name;
    return mesh;
  }
  lines(material: THREE.Material, name: string): THREE.LineSegments {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.line, 3));
    const l = new THREE.LineSegments(g, material);
    l.name = name + ':key';
    return l;
  }
  /** Mesh and its key lines together under one named group. */
  group(solid: THREE.Material, key: THREE.Material, name: string): THREE.Group {
    const grp = new THREE.Group();
    grp.name = name;
    grp.add(this.mesh(solid, name + ':colour'));
    if (this.line.length > 0) grp.add(this.lines(key, name));
    return grp;
  }
}

/** Deterministic random numbers so the scene is identical on every load. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hex(c: number): string {
  return '#' + c.toString(16).padStart(6, '0');
}
export function mix(a: number, b: number, t: number): number {
  return new THREE.Color(a).lerp(new THREE.Color(b), Math.min(1, Math.max(0, t))).getHex();
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d') as CanvasRenderingContext2D];
}
function tex(c: HTMLCanvasElement, repeat: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  return t;
}

/** Near-white paper tooth with baren streaks; multiplied over every printed colour. */
export function paperTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  const r = rng(7);
  g.fillStyle = '#f6f4ef';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i += 1) {
    const v = 205 + Math.floor(r() * 50);
    g.fillStyle = `rgba(${v},${v - 2},${v - 8},${0.25 + r() * 0.3})`;
    g.fillRect(r() * 256, r() * 256, 1 + r() * 2.2, 1);
  }
  for (let i = 0; i < 90; i += 1) {
    g.strokeStyle = `rgba(${r() < 0.5 ? '255,255,250' : '150,140,125'},${0.05 + r() * 0.09})`;
    g.lineWidth = 0.6 + r() * 1.6;
    const y = r() * 256;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(80, y + (r() - 0.5) * 9, 170, y + (r() - 0.5) * 9, 256, y);
    g.stroke();
  }
  return tex(c, true);
}

/**
 * Deck boards: seams across the walkway, faint grain along each board. u across, v along the bridge.
 * Boards are of uneven width and tone and their seams are broken brown key strokes of uneven weight,
 * so the deck reads as hand-cut lines on a flat buff block rather than a ruled grid.
 */
export function plankTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 1024);
  const r = rng(11);
  g.fillStyle = hex(PAL.deck);
  g.fillRect(0, 0, 512, 1024);
  // board edges: 28 boards of 24 to 50 px (about 0.24 to 0.5 m), closing exactly on the tile
  const cuts: number[] = [0];
  for (let i = 1; i < 28; i += 1) cuts.push(cuts[i - 1] + 24 + r() * 26);
  const fit = 1024 / (cuts[27] + 24 + r() * 26);
  const edge = cuts.map((y) => y * fit);
  edge.push(1024);
  for (let i = 0; i < 28; i += 1) {
    const y = edge[i];
    const h = edge[i + 1] - y;
    // quiet tone shift per board, now and then a clearly paler or browner one
    const strong = r() < 0.22;
    g.fillStyle = `rgba(${r() < 0.5 ? '214,176,126' : '246,222,176'},${strong ? 0.2 + r() * 0.12 : 0.04 + r() * 0.1})`;
    g.fillRect(0, y, 512, h);
    for (let k = 0; k < 9; k += 1) {
      g.strokeStyle = `rgba(150,112,78,${0.05 + r() * 0.1})`;
      g.lineWidth = 0.8 + r() * 0.5;
      const yy = y + 3 + r() * (h - 6);
      const x0 = r() * 400;
      g.beginPath();
      g.moveTo(x0, yy);
      g.lineTo(x0 + 50 + r() * 200, yy + (r() - 0.5) * 3);
      g.stroke();
    }
    // the seam: two to four strokes with lifts between them, wavering a little, wrapped across the tile edge
    let x = -r() * 60;
    while (x < 512) {
      const len = 90 + r() * 240;
      g.strokeStyle = `rgba(104,78,60,${0.3 + r() * 0.3})`;
      g.lineWidth = 1.2 + r() * 1.2;
      const dy = (r() - 0.5) * 1.6;
      for (const wrap of [0, 512]) {
        g.beginPath();
        g.moveTo(x - wrap, y + 0.8);
        g.lineTo(x + len - wrap, y + 0.8 + dy);
        g.stroke();
      }
      x += len + (r() < 0.3 ? 14 + r() * 50 : 0);
    }
  }
  // wet sheen: long pale rubbed patches lying across several boards, and darker damp ones
  for (let i = 0; i < 46; i += 1) {
    const pale = r() < 0.65;
    g.fillStyle = pale ? `rgba(255,244,214,${0.05 + r() * 0.08})` : `rgba(176,140,104,${0.04 + r() * 0.06})`;
    const w = 60 + r() * 170;
    const h = pale ? 3 + r() * 9 : 14 + r() * 50;
    const x = r() * 512;
    const y = r() * 1024;
    g.beginPath();
    g.ellipse(x, y, w / 2, h / 2, (r() - 0.5) * 0.12, 0, Math.PI * 2);
    g.fill();
    if (x + w / 2 > 512) { g.beginPath(); g.ellipse(x - 512, y, w / 2, h / 2, 0, 0, Math.PI * 2); g.fill(); }
  }
  return tex(c, true);
}

/** Coursed quay stone. */
export function stoneTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  const r = rng(23);
  g.fillStyle = hex(PAL.stoneDark);
  g.fillRect(0, 0, 256, 256);
  const rows = 8;
  for (let j = 0; j < rows; j += 1) {
    let x = -r() * 40;
    while (x < 256) {
      const w = 34 + r() * 38;
      g.fillStyle = hex(mix(PAL.stone, r() < 0.5 ? PAL.stoneDark : 0x8f9a98, r() * 0.55));
      g.beginPath();
      g.roundRect(x + 1.5, j * 32 + 1.5, w - 3, 29, 5);
      g.fill();
      x += w;
    }
  }
  // tide stain toward the water (bottom of the texture)
  const grad = g.createLinearGradient(0, 150, 0, 256);
  grad.addColorStop(0, 'rgba(40,52,62,0)');
  grad.addColorStop(1, 'rgba(34,46,60,0.6)');
  g.fillStyle = grad;
  g.fillRect(0, 150, 256, 106);
  return tex(c, true);
}

/**
 * Storm-sky bokashi as a one-dimensional ramp: the top of the canvas is the zenith, the bottom the nadir
 * (elevation = 90 - 180 v). The dome samples it by view direction, so nothing is ever wrapped round a pole.
 */
export function skyTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(4, 1024);
  const at = (deg: number): number => (90 - deg) / 180;
  const grad = g.createLinearGradient(0, 0, 0, 1024);
  grad.addColorStop(0, hex(mix(PAL.skyZenith, 0x26262b, 0.35)));
  grad.addColorStop(at(55), hex(PAL.skyZenith));
  grad.addColorStop(at(30), hex(mix(PAL.skyZenith, PAL.skyHigh, 0.45)));
  grad.addColorStop(at(17), hex(PAL.skyHigh));
  grad.addColorStop(at(12.3), hex(PAL.skyMid));
  grad.addColorStop(at(7.3), hex(PAL.skyLow));
  grad.addColorStop(at(0), hex(mix(PAL.skyLow, 0x8aa09f, 0.5)));
  grad.addColorStop(1, hex(mix(PAL.skyLow, 0x8aa09f, 0.5)));
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 1024);
  return tex(c, false);
}

/**
 * Dome material for the storm: the ramp is looked up by elevation of the view direction, its edge pushed
 * about by slow pigment noise, then mottled with charcoal blooms and a faint baren grain. All of it is a
 * function of the 3D direction only, so it is the same from every look and has no centre, seam or rings.
 */
export function skyMaterial(ramp: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'storm-sky',
    uniforms: { ramp: { value: ramp } },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D ramp;
      varying vec3 vDir;
      float hash(vec3 p) {
        p = fract(p * vec3(0.1031, 0.1030, 0.0973));
        p += dot(p, p.yxz + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float noise(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
          mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
          f.z);
      }
      float fbm(vec3 p) {
        float a = 0.5;
        float s = 0.0;
        for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + vec3(17.1, 9.2, 5.3); a *= 0.5; }
        return s / 0.9375;
      }
      void main() {
        vec3 d = normalize(vDir);
        float elev = degrees(asin(clamp(d.y, -1.0, 1.0)));
        float high = smoothstep(3.0, 26.0, elev);
        // slow pigment drift: the wiped gradation never ends on a ruled line
        float drift = fbm(d * 2.3 + vec3(3.7, 1.1, 8.4)) - 0.5;
        float lookup = elev + drift * 15.0 * high;
        vec3 c = texture2D(ramp, vec2(0.5, clamp(0.5 + lookup / 180.0, 0.0, 1.0))).rgb;
        // charcoal mottling: broad uneven blooms where the pigment pooled, a finer cloud over them
        float bloom = fbm(d * 4.6 + vec3(11.0, 4.0, 2.0)) - 0.5;
        float cloud = fbm(d * 11.0 + vec3(2.0, 19.0, 7.0)) - 0.5;
        // baren and board grain: long soft streaks lying one way across the whole sky
        float grain = noise(vec3(dot(d, vec3(0.94, 0.0, 0.34)) * 5.0, d.y * 34.0, dot(d, vec3(-0.34, 0.0, 0.94)) * 46.0)) - 0.5;
        float fine = noise(vec3(dot(d, vec3(0.94, 0.0, 0.34)) * 14.0, d.y * 150.0, dot(d, vec3(-0.34, 0.0, 0.94)) * 190.0)) - 0.5;
        float tooth = noise(d * 430.0) - 0.5;
        float k = mix(0.35, 1.0, high);
        c *= 1.0 + k * (bloom * 0.6 + cloud * 0.24 + grain * 0.14 + fine * 0.08) + tooth * 0.05;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/**
 * Paints a ground-plan texture by evaluating `paint` for every texel. `size` metres square,
 * centred on (cs, cw) in the local frame; returns the texture and the mapping.
 */
export function planTexture(px: number, paint: (u: number, v: number, r: () => number) => number, seed: number): THREE.CanvasTexture {
  const [c, g] = canvas(px, px);
  const img = g.createImageData(px, px);
  const r = rng(seed);
  for (let j = 0; j < px; j += 1) {
    for (let i = 0; i < px; i += 1) {
      col.setHex(paint((i + 0.5) / px, (j + 0.5) / px, r));
      const o = (j * px + i) * 4;
      // canvas pixels are sRGB bytes; Color.setHex stored them linear, so convert back
      col.convertLinearToSRGB();
      img.data[o] = col.r * 255;
      img.data[o + 1] = col.g * 255;
      img.data[o + 2] = col.b * 255;
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = tex(c, false);
  t.flipY = false;
  return t;
}
