import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { ringRadii } from '../../atelier/environment';
import { HEDGE, MOUND } from './field';
import { insideUV, smooth } from './sculpt';
import * as T from './traces';

/**
 * Breton's dawn carried past the frame, in world space.
 *
 * The shared shell shows the cleaned canvas inside the painter's frustum and, around it, the
 * registered surround, whose sky is a brighter yellow-orange than the canvas's rose and olive
 * greys; on the ground the canvas plough is a light ochre with green weeds where the world floor
 * outside the frustum is a darker brown. Walking, both read as a rectangle standing in the sky
 * and lying on the field. Two scene-local layers close it:
 *
 *  - a sky dome inside the far wall (305 m, in front of the wall, behind the 285 m hedgerow)
 *    painted from the canvas's own sky by direction: the canvas colours where the canvas is, its
 *    edge columns carried outward round the skyline (the warm glow on the sun's side spreading
 *    wide along the horizon, the cool side already greyer), relaxing to one hazy grey-mauve away
 *    from the dawn and to a grey-green zenith; soft horizontal scumble over it. Over the canvas
 *    it is transparent, so the painted sky stands exactly as painted; only a band along the sky's
 *    side and top edges hands over along a brushy line (the sky is at infinite depth, so this is
 *    the true coverage boundary). The tree line band keeps the canvas whole.
 *  - a ground veil on the terrain's own vertices (same rings, same surface), transparent over the
 *    canvas's ground and painting the floor beyond it with the canvas's ground colour at the same
 *    distance from the painter (plough, then the green crop from 23 m) and the canvas's own
 *    brushwork laid in world space; it hands over to the projected canvas inside a narrow band at
 *    the frame's side and bottom edges, where the projected ground lies on the true plough.
 */

const DEG = Math.PI / 180;
const VT = 0.295; // canvas row just above the tree line: the sky's lowest unbroken row
const SKY_R = 305;

interface Frame {
  fov: number;
  pitch: number;
  horizon: number;
}

/** Low-passed canvas on a coarse grid, with the reaper, ricks and birds filled from their row. */
function canvasGrid(a: AtelierContext, gw: number, gh: number, masks: T.UV[][]): { at: (u: number, v: number) => [number, number, number] } {
  const c = document.createElement('canvas');
  c.width = gw;
  c.height = gh;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(a.original.image as CanvasImageSource, 0, 0, gw, gh);
  const d = g.getImageData(0, 0, gw, gh).data;
  const px = new Float32Array(gw * gh * 3);
  const ok = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const k = y * gw + x;
      const u = (x + 0.5) / gw;
      const v = (y + 0.5) / gh;
      let m = false;
      for (const poly of masks) {
        // test the cell and its neighbourhood so outline halos stay out
        for (const [du, dv] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) {
          if (insideUV(poly, u + (du * 1.2) / gw, v + (dv * 1.2) / gh)) m = true;
        }
        if (m) break;
      }
      ok[k] = m ? 0 : 1;
      for (let ch = 0; ch < 3; ch++) px[k * 3 + ch] = d[k * 4 + ch] / 255;
    }
  }
  // fill masked cells along their row from the nearest kept cells on each side
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const k = y * gw + x;
      if (ok[k]) continue;
      let l = x;
      while (l >= 0 && !ok[y * gw + l]) l--;
      let r = x;
      while (r < gw && !ok[y * gw + r]) r++;
      for (let ch = 0; ch < 3; ch++) {
        const cl = l >= 0 ? px[(y * gw + l) * 3 + ch] : NaN;
        const cr = r < gw ? px[(y * gw + r) * 3 + ch] : NaN;
        const t = (x - l) / Math.max(1, r - l);
        px[k * 3 + ch] = Number.isNaN(cl) ? cr : Number.isNaN(cr) ? cl : cl + (cr - cl) * t;
      }
    }
  }
  // soft box blur (two passes of radius 1)
  const tmp = new Float32Array(px.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        for (let ch = 0; ch < 3; ch++) {
          let s = 0;
          let n = 0;
          for (let j = -1; j <= 1; j++) {
            for (let i = -1; i <= 1; i++) {
              const xx = Math.min(gw - 1, Math.max(0, x + i));
              const yy = Math.min(gh - 1, Math.max(0, y + j));
              s += px[(yy * gw + xx) * 3 + ch];
              n++;
            }
          }
          tmp[(y * gw + x) * 3 + ch] = s / n;
        }
      }
    }
    px.set(tmp);
  }
  const at = (u: number, v: number): [number, number, number] => {
    const fx = Math.min(gw - 1, Math.max(0, u * gw - 0.5));
    const fy = Math.min(gh - 1, Math.max(0, v * gh - 0.5));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(gw - 1, x0 + 1);
    const y1 = Math.min(gh - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;
    const out: [number, number, number] = [0, 0, 0];
    for (let ch = 0; ch < 3; ch++) {
      const a0 = px[(y0 * gw + x0) * 3 + ch] * (1 - tx) + px[(y0 * gw + x1) * 3 + ch] * tx;
      const a1 = px[(y1 * gw + x0) * 3 + ch] * (1 - tx) + px[(y1 * gw + x1) * 3 + ch] * tx;
      out[ch] = a0 * (1 - ty) + a1 * ty;
    }
    return out;
  };
  return { at };
}

const mix3 = (p: number[], q: number[], t: number): [number, number, number] => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
const rgb = (r: number, g: number, b: number): [number, number, number] => [r / 255, g / 255, b / 255];

/** Painter-camera helpers in JS (same pinhole as the atelier's Painter). */
function painterOf(a: AtelierContext, f: Frame) {
  const tanV = Math.tan((f.fov * DEG) / 2);
  const tanH = tanV * a.size.aspect;
  const cp = Math.cos(f.pitch * DEG);
  const sp = Math.sin(f.pitch * DEG);
  const ray = (u: number, v: number) => {
    const X = (2 * u - 1) * tanH;
    const Y = (1 - 2 * v) * tanV;
    return new THREE.Vector3(X, Y * cp + sp, Y * sp - cp).normalize();
  };
  const uv = (d: THREE.Vector3): { u: number; v: number } | null => {
    const cx = d.x;
    const cy = d.y * cp + d.z * sp;
    const cz = d.y * sp - d.z * cp;
    if (cz <= 1e-4) return null;
    return { u: 0.5 + cx / (cz * tanH) / 2, v: 0.5 - cy / (cz * tanV) / 2 };
  };
  return { tanV, tanH, cp, sp, ray, uv };
}

const PAINTER_UNIFORMS = (a: AtelierContext, P: ReturnType<typeof painterOf>) => ({
  uEye: { value: a.eye.clone() },
  uPitch: { value: new THREE.Vector2(P.cp, P.sp) },
  uTan: { value: new THREE.Vector2(P.tanH, P.tanV) },
});

const GLSL_COMMON = /* glsl */ `
uniform vec3 uEye;
uniform vec2 uPitch;
uniform vec2 uTan;
varying vec3 vW;
float slHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float slNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(slHash(i), slHash(i + vec3(1, 0, 0)), f.x), mix(slHash(i + vec3(0, 1, 0)), slHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(slHash(i + vec3(0, 0, 1)), slHash(i + vec3(1, 0, 1)), f.x), mix(slHash(i + vec3(0, 1, 1)), slHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float slFbm(vec3 p) { return 0.55 * slNoise(p) + 0.3 * slNoise(p * 2.03 + 7.1) + 0.15 * slNoise(p * 4.11 + 3.7); }
vec3 slCam(vec3 w) {
  vec3 d = w - uEye;
  return vec3(d.x, d.y * uPitch.x + d.z * uPitch.y, d.y * uPitch.y - d.z * uPitch.x);
}
vec2 slUV(vec3 c) { return vec2(0.5 + c.x / (c.z * uTan.x) * 0.5, 0.5 - c.y / (c.z * uTan.y) * 0.5); }
`;

const VERT = /* glsl */ `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

/* ------------------------------------------------------------------ sky ------------------------------------------------------------------ */

const EL0 = -4 * DEG;
const EL1 = 90 * DEG;

const SKY_FRAG = /* glsl */ `
${GLSL_COMMON}
uniform sampler2D uMap;
uniform float uHz;
uniform float uVT;
void main() {
  vec3 d = normalize(vW - uEye);
  float el = asin(clamp(d.y, -1.0, 1.0));
  float az = atan(d.x, -d.z);
  vec2 m = vec2(az / 6.28318530718 + 0.5, (el - ${EL0.toFixed(6)}) / ${(EL1 - EL0).toFixed(6)});
  vec3 col = textureLod(uMap, m, 0.0).rgb;
  // Breton's sky: a fine, soft scumble laid mostly level, a little diagonal
  vec3 q = vec3(d.x * 7.0 + d.y * 3.0, d.y * 26.0, d.z * 7.0);
  float s1 = slFbm(q + 4.0) - 0.5;
  float s2 = slNoise(vec3(d.x * 55.0, d.y * 170.0, d.z * 55.0)) - 0.5;
  float s3 = slNoise(d * 260.0) - 0.5;
  float warm = smoothstep(0.02, 0.12, col.r - col.b);
  col *= 1.0 + 0.07 * s1 + (0.035 + 0.03 * warm) * s2 + (0.02 + 0.035 * warm) * s3;
  // over the canvas the painted sky stands; it hands over along a brushy line at its side and top edges
  float wc = 0.0;
  vec3 c = slCam(vW);
  if (c.z > 0.0) {
    vec2 uv = slUV(c);
    float j = (slFbm(d * vec3(21.0, 47.0, 21.0) + 1.7) - 0.5) * 0.07 + (slNoise(d * vec3(90.0, 30.0, 90.0)) - 0.5) * 0.02;
    float ex = min(uv.x, 1.0 - uv.x);
    float inside = step(0.0, ex) * step(0.0, uv.y) * step(uv.y, 1.0);
    float ws = smoothstep(0.04, 0.2, ex + j);
    float wt = smoothstep(0.035, 0.15, uv.y + j * 0.8);
    float tree = smoothstep(uVT - 0.025, uVT + 0.005, uv.y) * smoothstep(0.06, 0.075, ex);
    wc = inside * max(min(ws, wt), tree);
  }
  float a = (1.0 - wc) * smoothstep(uHz - 0.004, uHz + 0.004, el);
  if (a <= 0.002) discard;
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`;

export function buildSky(a: AtelierContext, f: Frame): void {
  const P = painterOf(a, f);
  const grid = canvasGrid(a, 72, 93, [T.BODY, T.KNOT, T.WISP, T.LARK, T.HAY_BACK, T.HAY_FRONT, T.SUN]);
  // the sky colours are read only above the tree line; near the sun the glow is kept as painted
  const cl = (u: number, v: number) => grid.at(Math.min(0.97, Math.max(0.03, u)), Math.min(VT, Math.max(0.02, v)));

  // edge columns: elevation -> (azimuth, row) for u = 0.03 and 0.97
  const edge = (u: number) => {
    const rows: Array<{ el: number; az: number; v: number }> = [];
    for (let v = 1; v >= -6; v -= 0.005) {
      const d = P.ray(u, v);
      if (d.z > -0.02) break;
      rows.push({ el: Math.asin(d.y), az: Math.atan2(d.x, -d.z), v });
    }
    return (el: number) => {
      if (el <= rows[0].el) return rows[0];
      for (let i = 0; i + 1 < rows.length; i++) {
        if (el <= rows[i + 1].el) {
          const t = (el - rows[i].el) / (rows[i + 1].el - rows[i].el);
          return { el, az: rows[i].az + (rows[i + 1].az - rows[i].az) * t, v: rows[i].v + (rows[i + 1].v - rows[i].v) * t };
        }
      }
      return rows[rows.length - 1];
    };
  };
  const edgeL = edge(0.03);
  const edgeR = edge(0.97);
  const topEl = (u: number) => Math.asin(P.ray(u, 0.02).y);

  // away from the dawn: a hazy mauve grey low down (a breath of pink above the earth's shadow),
  // the canvas's own olive grey higher, a cooler grey-green zenith
  const far = (el: number): [number, number, number] => {
    const e = el / DEG;
    const low = rgb(150, 136, 128);
    const belt = rgb(160, 142, 134);
    const mid = rgb(146, 145, 126);
    if (e < 4) return mix3(low, belt, smooth(0, 4, e));
    return mix3(belt, mid, smooth(4, 14, e));
  };
  const zen = rgb(128, 134, 122);
  const zenith = (c: [number, number, number], el: number, el0: number) => mix3(c, zen, Math.pow(smooth(el0, 82 * DEG, el), 0.8));

  const MW = 1024;
  const MH = 384;
  const data = new Uint8Array(MW * MH * 4);
  const d = new THREE.Vector3();
  for (let y = 0; y < MH; y++) {
    const el = EL0 + ((y + 0.5) / MH) * (EL1 - EL0);
    const eL = edgeL(el);
    const eR = edgeR(el);
    for (let x = 0; x < MW; x++) {
      const az = ((x + 0.5) / MW - 0.5) * Math.PI * 2;
      d.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
      const p = P.uv(d);
      let c: [number, number, number];
      if (p && p.u >= 0.03 && p.u <= 0.97 && p.v <= 1) {
        const t0 = topEl(p.u);
        c = el > t0 ? zenith(cl(p.u, 0.02), el, t0) : cl(p.u, p.v);
      } else {
        const left = az < 0;
        const e = left ? eL : eR;
        const u = left ? 0.03 : 0.97;
        const dAz = Math.max(0, left ? e.az - az : az - e.az);
        // the glow on the sun's side spreads wide along the horizon, narrower aloft
        const spread = (left ? 62 - 30 * smooth(0, 14 * DEG, el) : 40 - 14 * smooth(0, 14 * DEG, el)) * DEG;
        const t = Math.pow(smooth(0, spread, dAz), 0.85);
        const t0 = topEl(u);
        const base = el > t0 ? cl(u, 0.02) : cl(u, e.v);
        const ff = far(Math.min(el, t0));
        c = zenith(mix3(base, ff, t), el, t0);
      }
      const k = (y * MW + x) * 4;
      data[k] = Math.round(Math.min(1, Math.max(0, c[0])) * 255);
      data[k + 1] = Math.round(Math.min(1, Math.max(0, c[1])) * 255);
      data[k + 2] = Math.round(Math.min(1, Math.max(0, c[2])) * 255);
      data[k + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(data, MW, MH, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;

  // dome from just under the painted horizon to the zenith, its foot on the terrain
  const hzEl = Math.asin(P.ray(0.5, f.horizon).y);
  const SEG = 192;
  const rows: number[] = [];
  for (let i = 0; i <= 40; i++) rows.push(hzEl - 0.6 * DEG + Math.pow(i / 40, 1.7) * (90 * DEG - hzEl + 0.6 * DEG));
  const pos: number[] = [];
  const e = a.eye;
  // the dome keeps SKY_R down to the hedgerow's height, then eases to 185 m by 30 degrees, so the far
  // shell overhead never cuts a disk into the sky; rays (directions) are unchanged by the radius
  const domeR = (el: number): number => SKY_R + (185 - SKY_R) * smooth(10 * DEG, 30 * DEG, el);
  for (const el of rows) {
    const R = domeR(el);
    for (let j = 0; j <= SEG; j++) {
      const az = (j / SEG) * Math.PI * 2;
      const ce = Math.cos(el);
      pos.push(e.x + R * Math.sin(az) * ce, e.y + R * Math.sin(el), e.z - R * Math.cos(az) * ce);
    }
  }
  const idx: number[] = [];
  for (let i = 0; i + 1 < rows.length; i++) {
    for (let j = 0; j < SEG; j++) {
      const a0 = i * (SEG + 1) + j;
      const b0 = a0 + SEG + 1;
      idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...PAINTER_UNIFORMS(a, P), uMap: { value: map }, uHz: { value: hzEl }, uVT: { value: VT } },
    vertexShader: VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    fog: false,
    lights: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sky:dawn-dome';
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  a.scene.add(mesh);
}

/* ---------------------------------------------------------------- ground ---------------------------------------------------------------- */

const GROUND_FRAG = /* glsl */ `
${GLSL_COMMON}
uniform sampler2D uLut;     // canvas ground colour by (azimuth, log distance)
uniform sampler2D uOrig;
uniform vec4 uPatch;        // clean plough window of the canvas (u0, v0, u1, v1, top-left)
uniform vec2 uPeriod;
uniform vec3 uMound;        // x, z, radius
uniform float uHedge;
uniform float uHz;
float tri(float x) { return 1.0 - abs(1.0 - mod(x, 2.0)); }
vec2 tileT(vec2 q) {
  float row = floor(q.y);
  return vec2(tri(q.x + 2.0 * slHash(vec3(row, 4.1, 9.7))), q.y - row);
}
vec3 patchAt(vec2 q, vec2 jx, vec2 jy, float blur) {
  vec2 g = uPatch.zw - uPatch.xy;
  vec2 t = uPatch.xy + g * tileT(q);
  vec2 dx = jx * g * blur;
  vec2 dy = jy * g * blur;
  return textureGrad(uOrig, vec2(t.x, 1.0 - t.y), vec2(dx.x, -dx.y), vec2(dy.x, -dy.y)).rgb;
}
// fine paint over its own broad colour: the canvas's strokes and weed flecks as a colour ratio
vec3 hiAt(vec2 xz, vec2 wx, vec2 wy, float ang, vec2 P, vec2 off) {
  mat2 R = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
  vec2 q = R * xz / P + off;
  vec2 jx = R * wx / P;
  vec2 jy = R * wy / P;
  vec3 fine = patchAt(q, jx, jy, 1.0);
  vec3 broad = patchAt(q, jx, jy, 14.0);
  return clamp(fine / max(broad, vec3(0.02)), vec3(0.35), vec3(2.2));
}
// how far the projected canvas can be trusted from this camera: 1 where the canvas texels per
// screen radian (least resolved direction) and their anisotropy match the painter's own view, so
// at the easel nothing changes; walked close to the reaper the stretched plough gives way
float slTrust(vec2 uv, vec2 texSize, vec3 w) {
  vec2 jx = dFdx(uv) * texSize;
  vec2 jy = dFdy(uv) * texSize;
  float S = dot(jx, jx) + dot(jy, jy);
  float D = abs(jx.x * jy.y - jx.y * jy.x);
  float root = sqrt(max(0.0, S * S - 4.0 * D * D));
  float smin = sqrt(max(0.0, 0.5 * (S - root)));
  float smax = sqrt(max(1e-12, 0.5 * (S + root)));
  vec3 dir = normalize(w - cameraPosition);
  float pix = sqrt(length(dFdx(dir)) * length(dFdy(dir)));
  float q = smin / max(pix, 1e-7) / (texSize.y / (2.0 * uTan.y));
  float an = smax / max(smin, 1e-6);
  float j = (slNoise(vec3(w.xz * 0.9, 6.3)) - 0.5) * 0.18;
  return smoothstep(0.5, 0.85, q + j) * (1.0 - smoothstep(1.6, 2.6, an - 2.0 * j));
}
void main() {
  vec2 xz = vW.xz;
  vec2 rel = xz - uEye.xz;
  float dist = length(rel);
  float az = atan(rel.x, -rel.y);
  float lr = log(max(dist, 0.5) / 0.5) / log(600.0);
  vec3 low = texture(uLut, vec2(az / 6.28318530718 + 0.5, clamp(lr, 0.0, 1.0))).rgb;
  // the canvas's own strokes, laid in world space in two frames dissolved by broad noise
  vec2 wx = dFdx(xz);
  vec2 wy = dFdy(xz);
  float w = smoothstep(0.35, 0.65, slNoise(vec3(xz * 0.13, 1.7)));
  // both frames keep the canvas's own unprojection (short across, long in depth), turned only a little
  vec3 h0 = hiAt(xz, wx, wy, 0.12, uPeriod, vec2(0.0));
  vec3 h1 = hiAt(xz, wx, wy, -0.3, uPeriod * vec2(1.27, 1.13), vec2(0.37, 0.61));
  vec3 hi = mix(h0, h1, w);
  float near = 1.0 - smoothstep(18.0, 70.0, dist);
  vec3 ratio = mix(vec3(1.0), hi, 0.9 * near);
  // broad unevenness of the turned earth
  ratio *= 0.93 + 0.14 * slFbm(vec3(xz * 0.07, 3.3));
  vec3 col = low * ratio;
  // over the canvas's own ground the projection stands (the plough lies where it was painted);
  // it hands over along a brushy world line in a band inside the frame's sides and foot
  float wc = 0.0;
  vec3 c = slCam(vW);
  // (derivatives taken here, outside the branch)
  float trust = slTrust(slUV(vec3(c.xy, max(c.z, 0.05))), vec2(textureSize(uOrig, 0)), vW);
  if (c.z > 0.05) {
    vec2 uv = slUV(c);
    float ex = min(uv.x, 1.0 - uv.x);
    float eb = 1.0 - uv.y;
    float j = (slFbm(vec3(xz * 0.9, 5.1)) - 0.5) * 0.06 + (slNoise(vec3(xz * 4.0, 2.2)) - 0.5) * 0.02;
    float inside = step(0.0, ex) * step(0.0, eb) * step(uHz, uv.y);
    wc = inside * smoothstep(0.03, 0.15, min(ex, eb * 1.6) + j) * trust;
  }
  // the grassy mound and hedge bank keep their own paint
  float keep = 1.0 - smoothstep(uMound.z - 0.4, uMound.z + 0.2, length(xz - uMound.xy));
  float dH = min(abs(xz.x - uHedge) + max(0.0, uHedge - xz.y) * 10.0, abs(xz.y - uHedge) + max(0.0, uHedge - xz.x) * 10.0);
  keep = max(keep, 1.0 - smoothstep(1.6, 2.6, dH));
  keep = max(keep, step(uHedge, xz.x) * step(uHedge, xz.y));
  float a = (1.0 - wc) * (1.0 - keep) * (1.0 - smoothstep(220.0, 268.0, dist));
  if (a <= 0.002) discard;
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`;

export function buildGroundVeil(a: AtelierContext, f: Frame, depth: number, range: number): void {
  const P = painterOf(a, f);
  const grid = canvasGrid(a, 72, 93, [T.BODY, T.LEG_FRONT, T.LEG_BACK, T.SICKLE, T.ARM_L, T.ARM_R, T.SKIRT, T.APRON, T.HAY_BACK, T.HAY_FRONT]);
  const vMin = f.horizon + 0.012;
  // canvas row of flat ground at distance r along azimuth az
  const rowAt = (az: number, r: number): number => {
    const x = r * Math.sin(az);
    const z = -r * Math.cos(az);
    const y = a.ground(x, z) - a.eye.y;
    const d = new THREE.Vector3(x, y, z).normalize();
    const p = P.uv(d);
    return p ? p.v : 1;
  };
  const hH = Math.atan(P.tanH);
  // the side columns are read as broad windows so the track and the odd weed do not draw rings
  const sideCol = (left: boolean, v: number): [number, number, number] => {
    const us = left ? [0.04, 0.09, 0.14, 0.19, 0.24] : [0.76, 0.81, 0.86, 0.91, 0.96];
    const acc: [number, number, number] = [0, 0, 0];
    for (const u of us) {
      const c = grid.at(u, v);
      for (let ch = 0; ch < 3; ch++) acc[ch] += c[ch] / us.length;
    }
    return acc;
  };
  const LW = 128;
  const LH = 96;
  const data = new Uint8Array(LW * LH * 4);
  for (let y = 0; y < LH; y++) {
    const r = 0.5 * Math.pow(600, (y + 0.5) / LH);
    // rows of the canvas at this distance at the frame's two edges (smoothed over a few metres)
    const vAt = (az: number) => {
      let s = 0;
      for (const k of [0.85, 1, 1.18]) s += rowAt(az, r * k);
      return Math.min(0.975, Math.max(vMin, s / 3));
    };
    const cL = sideCol(true, vAt(-hH));
    const cR = sideCol(false, vAt(hH));
    const back = mix3(cL, cR, 0.5);
    for (let x = 0; x < LW; x++) {
      const az = ((x + 0.5) / LW - 0.5) * Math.PI * 2;
      let c: [number, number, number];
      if (Math.abs(az) < hH) {
        const u = 0.5 + Math.tan(az) / P.tanH / 2;
        c = grid.at(Math.min(0.97, Math.max(0.03, u)), vAt(az));
      } else {
        const side = az < 0 ? cL : cR;
        c = mix3(side, back, smooth(hH, Math.PI, Math.abs(az)));
      }
      const k = (y * LW + x) * 4;
      data[k] = Math.round(Math.min(1, c[0]) * 255);
      data[k + 1] = Math.round(Math.min(1, c[1]) * 255);
      data[k + 2] = Math.round(Math.min(1, c[2]) * 255);
      data[k + 3] = 255;
    }
  }
  const lut = new THREE.DataTexture(data, LW, LH, THREE.RGBAFormat);
  lut.colorSpace = THREE.SRGBColorSpace;
  lut.wrapS = THREE.RepeatWrapping;
  lut.wrapT = THREE.ClampToEdgeWrapping;
  lut.magFilter = THREE.LinearFilter;
  lut.minFilter = THREE.LinearFilter;
  lut.needsUpdate = true;

  // a clean window of the plough, low and left of the sickle, as the brushwork source
  const patch = new THREE.Vector4(0.03, 0.64, 0.3, 0.96);
  // the window un-projected onto the plough: its width at its middle distance across, its depth
  // extent (from its top row's ground distance to its bottom row's) along the line of sight
  const groundAt = (v: number) => {
    const d = P.ray(0.165, v);
    return (a.eye.y - a.ground(0, -4)) / Math.max(1e-3, -d.y);
  };
  const dNear = groundAt(patch.w) * Math.cos(Math.atan(P.tanH * 0.67));
  const dFar = groundAt(patch.y) * Math.cos(Math.atan(P.tanH * 0.67));
  const wM = 2 * P.tanH * ((dNear + dFar) / 2) * (patch.z - patch.x);
  const period = new THREE.Vector2(wM, Math.max(wM * 1.5, dFar - dNear));

  // the terrain's own vertices: same rings, same surface, so the veil lies exactly on it
  const R = Math.min(1800, Math.max(range * 2 + 20, depth));
  const radii = ringRadii(R).filter((r) => r <= 272);
  const SEG = 160;
  const pos: number[] = [0, a.ground(0, 0), 0];
  for (let i = 1; i < radii.length; i++) {
    const r = radii[i];
    for (let j = 0; j < SEG; j++) {
      const t = (j / SEG) * Math.PI * 2;
      const x = r * Math.sin(t);
      const z = -r * Math.cos(t);
      pos.push(x, a.ground(x, z), z);
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < SEG; j++) idx.push(0, 1 + j, 1 + ((j + 1) % SEG));
  for (let i = 1; i + 1 < radii.length; i++) {
    const a0 = 1 + (i - 1) * SEG;
    const b0 = a0 + SEG;
    for (let j = 0; j < SEG; j++) {
      const j1 = (j + 1) % SEG;
      idx.push(a0 + j, b0 + j, a0 + j1, a0 + j1, b0 + j, b0 + j1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...PAINTER_UNIFORMS(a, P),
      uLut: { value: lut },
      uOrig: { value: a.original },
      uPatch: { value: patch },
      uPeriod: { value: period },
      uMound: { value: new THREE.Vector3(MOUND.x, MOUND.z, MOUND.foot) },
      uHedge: { value: HEDGE },
      uHz: { value: f.horizon },
    },
    vertexShader: VERT,
    fragmentShader: GROUND_FRAG,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    // the rings wind like the shell's terrain (clockwise from above), which is drawn double-sided
    side: THREE.DoubleSide,
    fog: false,
    lights: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'field:ground-veil';
  mesh.renderOrder = 0.5;
  a.scene.add(mesh);
}
