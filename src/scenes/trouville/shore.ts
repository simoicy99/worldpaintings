import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { fbm } from './sculpt';

/**
 * The whole beach and sea as one surface laid out in the world.
 *
 * Boudin's strand is seen from 1.08 m up, so his paint, projected back onto
 * flat ground, is stretched ten times or more in depth: from anywhere else it
 * runs in long rays. The surface here takes only the painting's order and
 * colours — dry brown sand, the damp band, the mirror-wet film at the tide
 * line, surf, grey-green sea, running diagonally as he set them down — and
 * makes the grain, ripples, tide lanes, wheel ruts, hoof and foot prints and
 * standing water at their own size in metres. Wet sand mirrors the sky and,
 * by a true ray from the viewer, the bathing machine, horse and waders, so
 * the reflections stay under their owners from every side.
 */
export function shoreZ(x: number): number {
  if (x <= -4.5) return -20.95 + 1.6 * (x + 4.5); // the coast swings out toward the pier
  if (x <= 6) return -17.8 + 0.7 * x;
  return -13.6 + 3.1 * (1 - Math.exp((-(x - 6) * 0.7) / 3.1)); // and settles parallel to the strand
}

/** A thing the wet sand mirrors, as a world ellipsoid. */
export interface Mirrored {
  centre: THREE.Vector3;
  radii: [number, number, number];
  color: string;
}

export interface BeachFeatures {
  /** the bathing machine group (its x runs along the body), and its size */
  cart: THREE.Object3D;
  cabin: { L: number; W: number; FLOOR: number; WALL: number; ROOF: number };
  mirrored: Mirrored[];
  /** hoof and foot contacts on the sand */
  contacts: THREE.Vector3[];
}

/* ------------------------------------------------------------------ tracks: ruts, prints, pools */

const MAP = { x0: -20, z0: -34, size: 42, px: 2048 };

type P2 = [number, number];

/**
 * A world-space sheet of marks seen from above: red = pressed sand (ruts and
 * prints), green = the little ridge thrown up beside them, blue = standing water.
 */
function trackMap(f: BeachFeatures): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = MAP.px;
  const g = c.getContext('2d')!;
  const k = MAP.px / MAP.size;
  g.fillStyle = '#000';
  g.fillRect(0, 0, MAP.px, MAP.px);
  g.setTransform(k, 0, 0, k, -MAP.x0 * k, -MAP.z0 * k); // draw in metres (x, z)
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  g.lineJoin = 'round';

  let seed = 1863;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

  const stroke = (pts: THREE.Vector2[], width: number, color: string) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.stroke();
  };
  const spline = (pts: P2[]) => new THREE.SplineCurve(pts.map(([x, z]) => new THREE.Vector2(x, z))).getPoints(90);
  const offset = (pts: THREE.Vector2[], d: number) =>
    pts.map((p, i) => {
      const t = pts[Math.min(pts.length - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize();
      return new THREE.Vector2(p.x - t.y * d + 0.035 * Math.sin(i * 0.7), p.y + t.x * d + 0.035 * Math.sin(i * 0.53));
    });
  /** a pair of iron-tyred wheel ruts, with water lying in stretches of them */
  const ruts = (pts: P2[], gauge: number, strength: number) => {
    const line = spline(pts);
    for (const side of [-1, 1]) {
      const l = offset(line, (side * gauge) / 2);
      stroke(l, 0.11, `rgb(${Math.round(225 * strength)},0,0)`);
      stroke(offset(l, 0.1), 0.06, `rgb(0,${Math.round(190 * strength)},0)`);
      stroke(offset(l, -0.1), 0.05, `rgb(0,${Math.round(130 * strength)},0)`);
      for (let i = 3; i < l.length - 6; i += 5 + Math.floor(rnd() * 8)) {
        if (rnd() < 0.55) stroke(l.slice(i, i + 3 + Math.floor(rnd() * 5)), 0.13, `rgb(0,0,${Math.round(235 * strength)})`);
      }
    }
  };
  const print = (x: number, z: number, heading: number, rx: number, rz: number, strength: number) => {
    g.save();
    g.translate(x, z);
    g.rotate(heading);
    g.fillStyle = `rgb(${Math.round(210 * strength)},0,0)`;
    g.beginPath();
    g.ellipse(0, 0, rx, rz, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = `rgb(0,${Math.round(150 * strength)},0)`;
    g.beginPath();
    g.ellipse(-rx * 1.05, 0, rx * 0.45, rz * 0.9, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };
  /** alternating prints along a walk */
  const trail = (pts: P2[], stride: number, spread: number, rx: number, rz: number, strength: number) => {
    const curve = new THREE.SplineCurve(pts.map(([x, z]) => new THREE.Vector2(x, z)));
    const n = Math.floor(curve.getLength() / stride);
    for (let i = 0; i <= n; i++) {
      const p = curve.getPointAt(i / Math.max(1, n));
      const t = curve.getTangentAt(i / Math.max(1, n));
      const s = (i % 2 ? 1 : -1) * spread;
      const h = Math.atan2(t.y, t.x);
      print(p.x - t.y * s + (rnd() - 0.5) * 0.06, p.y + t.x * s + (rnd() - 0.5) * 0.06, h + (rnd() - 0.5) * 0.3, rx, rz, strength * (0.7 + 0.3 * rnd()));
    }
  };

  // the machine's own ruts: behind it into the water, and the way it has just been drawn
  f.cart.updateWorldMatrix(true, false);
  const local = (x: number, z: number): P2 => {
    const p = f.cart.localToWorld(new THREE.Vector3(x, 0, z));
    return [p.x, p.z];
  };
  const mid = -f.cabin.W / 2;
  const gauge = f.cabin.W + 0.2;
  ruts([local(-3.4, mid + 0.35), local(-1.2, mid), local(1.1, mid), local(3.6, mid - 0.25), local(6.5, mid - 1.0)], gauge, 1);
  // older passages between the dry sand and the sea
  ruts([[15.6, -3.0], [11, -5.2], [7.6, -9.6], [6.4, -14.5], [6.9, -19.5], [8.2, -24]], gauge, 0.8);
  ruts([[18, -5], [13, -9.5], [11.5, -15], [12.5, -22]], gauge, 0.5);
  ruts([[-12, -12], [-8, -16.5], [-4.5, -19], [-2.5, -24]], gauge, 0.55);

  // the horse's way down, the couple's, the dog's, the fisherman's and loose traffic
  trail([[-5.5, -10], [-3.2, -13.5], [-1.4, -16.6], [0.4, -17.4]], 0.42, 0.17, 0.085, 0.07, 1);
  trail([[0.2, -0.7], [0.9, -2.8], [0.2, -6], [-1.7, -10.2]], 0.36, 0.11, 0.12, 0.05, 0.9);
  trail([[-1.4, -10.6], [-1.1, -10.4], [-0.9, -11.2], [2.6, -12.5], [5, -15.6]], 0.34, 0.1, 0.11, 0.048, 0.75);
  trail([[-0.9, -10.6], [0.4, -8.4], [3.5, -7.8], [9, -9]], 0.2, 0.09, 0.04, 0.035, 0.7);
  trail([[-7, -12], [-4, -8], [-2, -4], [-1.5, 1], [0, 4]], 0.37, 0.11, 0.11, 0.05, 0.55);
  trail([[4, 4.5], [6, -1], [9, -6], [16, -8]], 0.37, 0.11, 0.11, 0.05, 0.5);
  for (let i = 0; i < 320; i++) {
    // trampled sand about the seated company and the mast
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * 4.6;
    print(-6.4 + Math.cos(a) * r, -13 + Math.sin(a) * r * 0.62, rnd() * 6.28, 0.1, 0.05, 0.3 + 0.45 * rnd());
  }
  // hoof and boot hollows right under their owners, brimming where the sand is wet
  for (const p of f.contacts) {
    g.fillStyle = 'rgb(150,0,170)';
    g.beginPath();
    g.ellipse(p.x, p.z, 0.17, 0.12, 0.4, 0, Math.PI * 2);
    g.fill();
  }

  // one soft pass over the finished sheet (a filter on every mark would stall the GPU)
  const soft = document.createElement('canvas');
  soft.width = soft.height = MAP.px;
  const sg = soft.getContext('2d')!;
  sg.filter = 'blur(1.3px)';
  sg.drawImage(c, 0, 0);

  const t = new THREE.CanvasTexture(soft);
  t.flipY = false;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

/* ------------------------------------------------------------------ shaders */

const MAX_MIRRORED = 14;

const VERT = /* glsl */ `
attribute float aDepth;
varying vec3 vW;
varying float vD;
void main() {
  vD = aDepth;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uTracks;
uniform vec4 uMap;           // x0, z0, size, texel
uniform mat4 uCartInv;
uniform vec3 uCartMin;
uniform vec3 uCartMax;
uniform vec3 uC[${MAX_MIRRORED}];
uniform vec3 uR[${MAX_MIRRORED}];
uniform vec3 uK[${MAX_MIRRORED}];
uniform int uN;
uniform vec3 uDry, uLoose, uDamp, uFilm, uSky, uSkyHigh, uShallow, uSea, uFar, uFoam, uDeep, uCartColor, uShell;
varying vec3 vW;
varying float vD;

float h2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + 1.0), f.x), f.y);
}
float gPx; // metres of ground under one pixel
float band(vec2 p, vec2 scale) { // noise in -0.5..0.5 that fades before it can sparkle
  float keep = 1.0 - smoothstep(0.35, 1.1, gPx * max(scale.x, scale.y));
  return keep <= 0.0 ? 0.0 : (noise(p * scale) - 0.5) * keep;
}

float ellipsoid(vec3 o, vec3 d, vec3 c, vec3 r, out float soft) {
  vec3 oo = (o - c) / r;
  vec3 dd = d / r;
  float a = dot(dd, dd);
  float b = dot(oo, dd);
  float disc = b * b - a * (dot(oo, oo) - 1.0);
  soft = smoothstep(-0.25, 0.3, disc / a);
  return (-b) / a;
}

// the mirrored ray from a point of wet sand: sky, or whatever stands over it
vec3 mirror(vec3 o, vec3 d) {
  vec3 col = mix(uSky, uSkyHigh, smoothstep(0.02, 0.45, d.y));
  float near = 1e6;
  for (int i = 0; i < ${MAX_MIRRORED}; i++) {
    if (i >= uN) break;
    float s;
    float t = ellipsoid(o, d, uC[i], uR[i], s);
    if (s > 0.0 && t > 0.0 && t < near) {
      col = mix(col, uK[i], s * 0.92);
      if (s > 0.6) near = t;
    }
  }
  vec3 lo = (uCartInv * vec4(o, 1.0)).xyz;
  vec3 ld = mat3(uCartInv) * d;
  vec3 t0 = (uCartMin - lo) / ld;
  vec3 t1 = (uCartMax - lo) / ld;
  vec3 tn = min(t0, t1);
  vec3 tf = max(t0, t1);
  float a = max(max(tn.x, tn.y), tn.z);
  float b = min(min(tf.x, tf.y), tf.z);
  if (b > max(a, 0.0) && a < near) col = uCartColor;
  return col;
}

vec4 tracks(vec2 xz) {
  vec2 uv = (xz - uMap.xy) / uMap.z;
  if (uv.x <= 0.0 || uv.y <= 0.0 || uv.x >= 1.0 || uv.y >= 1.0) return vec4(0.0);
  return texture(uTracks, uv);
}

void main() {
  vec2 xz = vW.xz;
  vec2 dx = dFdx(xz);
  vec2 dy = dFdy(xz);
  gPx = sqrt(max(1e-8, length(dx) * length(dy)));
  // s runs along the shore, d metres to seaward of the tide line
  float s = xz.x + 0.25 * xz.y;
  float wander = (noise(vec2(s * 0.23, 3.1)) - 0.5) * 2.2 + (noise(vec2(s * 0.9, 8.4)) - 0.5) * 0.7 + (noise(xz * 2.3) - 0.5) * 0.3;
  float d = vD + wander;
  vec2 sd = vec2(s, vD);

  float sea = smoothstep(-0.1, 0.7, d);
  float wet = smoothstep(-4.6, -2.2, d);
  float damp = smoothstep(-8.6, -5.0, d + 2.0 * band(sd + 20.0, vec2(0.18, 0.5)));

  /* ---- sand: broad patches, horizontal brush dabs, ripples and grain ---- */
  vec3 sand = mix(uDry, uDamp, damp);
  float loose = smoothstep(2.0, 7.0, xz.y + 3.0 * band(xz, vec2(0.15)));
  sand = mix(sand, uLoose, loose);
  float tone = 1.0
    + 0.46 * band(sd, vec2(0.11, 0.34))
    + 0.42 * band(sd + 5.0, vec2(0.55, 1.8))
    + 0.34 * band(xz + 9.0, vec2(2.4, 4.5))
    + 0.36 * band(xz, vec2(11.0, 13.0))
    + 0.4 * band(xz + 2.0, vec2(38.0));
  sand *= tone;
  // loaded strokes of darker, wetter and paler sand dragged level across his foreground
  float dab = noise(sd * vec2(0.9, 3.2) + vec2(noise(xz * 2.0) * 1.4, 0.0));
  sand = mix(sand, sand * vec3(0.66, 0.68, 0.7), smoothstep(0.6, 0.72, dab) * 0.75);
  sand = mix(sand, sand * 1.22, smoothstep(0.62, 0.74, noise(sd * vec2(1.4, 4.1) + 27.0)) * 0.6);
  sand = mix(sand, sand * vec3(1.1, 0.97, 0.82), smoothstep(0.0, 0.3, band(xz - 7.0, vec2(0.45, 0.9))));
  // ripple marks, aligned with the shore where the water made them
  float warp = noise(sd * vec2(1.3, 0.8)) * 5.0;
  float rp = sin(vD * 27.0 + warp * 2.0) * smoothstep(0.35, 0.65, noise(xz * 0.7 + 4.0));
  float rk = 1.0 - smoothstep(0.03, 0.11, gPx);
  sand *= 1.0 + rp * rk * mix(0.05, 0.11, wet);
  // shell grit and pebbles strewn thickest along the old tide lanes
  float lanes = 0.0;
  float grit = 0.0;
  for (int i = 0; i < 3; i++) {
    float at = i == 0 ? -3.4 : i == 1 ? -6.3 : -9.6;
    float w = d - at + (noise(vec2(s * 0.55, float(i) * 7.3)) - 0.5) * 1.5;
    float here = smoothstep(0.35, 0.65, noise(vec2(s * 0.3 + float(i) * 11.0, 1.7)));
    float wfw = max(0.05, gPx * 1.5);
    lanes = max(lanes, (1.0 - smoothstep(0.02, 0.09 + wfw, abs(w))) * here);
    grit = max(grit, (1.0 - smoothstep(0.1, 0.65, abs(w - 0.2))) * here);
    sand *= 1.0 - 0.17 * smoothstep(-0.1, 0.1, w) * (1.0 - smoothstep(0.1, 0.9, w)) * here; // damp seaward of each
  }
  float speck = smoothstep(0.3, 0.42, band(xz + 13.0, vec2(17.0, 21.0)));
  sand = mix(sand, uShell, speck * (0.15 + 0.85 * grit) * 0.75);
  lanes *= smoothstep(0.38, 0.68, noise(sd * vec2(2.6, 6.0))) + 0.2 * noise(xz * 14.0);
  sand = mix(sand, uShell * 0.9, lanes * 0.6);

  /* ---- ruts and prints, lit from the upper left ---- */
  vec4 m = tracks(xz);
  float e = max(uMap.w, gPx * 0.7);
  float hx = tracks(xz + vec2(e, 0.0)).g - tracks(xz + vec2(e, 0.0)).r - (tracks(xz - vec2(e, 0.0)).g - tracks(xz - vec2(e, 0.0)).r);
  float hz = tracks(xz + vec2(0.0, e)).g - tracks(xz + vec2(0.0, e)).r - (tracks(xz - vec2(0.0, e)).g - tracks(xz - vec2(0.0, e)).r);
  float lit = clamp((hx * 0.8 - hz * 0.45) * 0.5, -0.45, 0.45);
  sand *= (1.0 - 0.34 * m.r) * (1.0 + 0.16 * m.g) * (1.0 + lit);

  /* ---- water lying on the sand: a thin film, pools and the filled hollows ---- */
  vec3 view = normalize(vW - cameraPosition);
  vec2 wob = vec2(noise(sd * vec2(1.6, 4.0)) - 0.5, noise(sd * vec2(1.9, 5.0) + 31.0) - 0.5)
           + 0.5 * vec2(noise(xz * 9.0) - 0.5, noise(xz * 9.0 + 17.0) - 0.5);
  float pn = noise(sd * vec2(0.42, 1.25)) * 0.65 + noise(sd * vec2(1.4, 3.6) + 9.0) * 0.35;
  float pool = smoothstep(0.55, 0.62, pn) * smoothstep(-5.2, -2.6, d);
  pool = max(pool, smoothstep(0.66, 0.72, noise(sd * vec2(0.3, 1.1) + 40.0)) * smoothstep(-8.0, -5.5, d) * (1.0 - wet));
  pool = max(pool, smoothstep(0.3, 0.6, m.b) * mix(0.35, 1.0, smoothstep(-8.0, -3.0, d)));
  float film = wet * smoothstep(0.2, 0.75, noise(sd * vec2(0.5, 1.9) + 3.0) + 0.35 * wet);
  float shine = max(max(film * 0.72, pool), sea);

  /* ---- sea ---- */
  float dist = length(xz - cameraPosition.xz);
  vec3 water = mix(uShallow, uSea, smoothstep(0.8, 7.0, d));
  water = mix(water, uFar, smoothstep(14.0, 55.0, d));
  water *= 1.0 + 0.26 * band(sd, vec2(0.12, 0.6)) + 0.22 * band(sd + 61.0, vec2(0.5, 2.6)) + 0.12 * band(xz, vec2(3.0, 5.0));
  // broken lines of surf that run with the shore
  float foam = 0.0;
  for (int i = 0; i < 5; i++) {
    float at = i == 0 ? 0.1 : i == 1 ? 2.1 : i == 2 ? 5.0 : i == 3 ? 9.2 : 15.5;
    float w = d - at + (noise(vec2(s * 0.42, float(i) * 5.1 + 2.0)) - 0.5) * 1.7 + (noise(vec2(s * 2.1, float(i) * 3.7)) - 0.5) * 0.35;
    float crest = 1.0 - smoothstep(0.02, 0.16 + 0.04 * float(i) + gPx, abs(w));
    float trailing = (1.0 - smoothstep(0.0, 0.9 + 0.2 * float(i), w)) * smoothstep(0.0, 0.1, w) * smoothstep(0.45, 0.75, noise(vec2(s * 3.0, w * 5.0)));
    float here = smoothstep(0.3, 0.6, noise(vec2(s * 0.19 + float(i) * 13.0, 4.4)));
    foam = max(foam, max(crest, 0.55 * trailing) * here * (1.0 - 0.13 * float(i)));
  }
  foam *= smoothstep(-0.6, 0.1, d);
  float torn = noise(sd * vec2(2.2, 5.5) + noise(xz * 3.0) * 2.0);
  foam *= smoothstep(0.3, 0.72, torn) * 1.25;
  // short level dabs of white and shadow all over the chop
  float chop = noise(sd * vec2(1.1, 4.6) + 77.0);
  float chopKeep = 1.0 - smoothstep(0.3, 1.0, gPx * 2.5);
  foam = max(foam, smoothstep(0.72, 0.84, chop) * smoothstep(0.6, 2.0, d) * (1.0 - smoothstep(8.0, 30.0, d)) * 0.7 * chopKeep);
  water *= 1.0 - 0.22 * smoothstep(0.62, 0.8, noise(sd * vec2(0.8, 3.4) + 5.0)) * chopKeep;

  /* ---- compose ---- */
  vec3 col = sand;
  if (shine > 0.001) {
    float ripple = mix(0.025, 0.11, sea) * (1.0 - 0.6 * smoothstep(10.0, 50.0, dist));
    vec3 n = normalize(vec3(wob.x * ripple, 1.0, wob.y * ripple));
    vec3 r = reflect(view, n);
    r.y = max(r.y, 0.01);
    float c = clamp(-dot(view, n), 0.0, 1.0);
    float fres = clamp(0.16 + 0.8 * pow(1.0 - c, 4.0), 0.0, 1.0);
    vec3 img = dist < 45.0 ? mirror(vW, normalize(r)) : uSky;
    // what shows under the reflection: dark soaked sand in the shallows, the water's own colour beyond
    vec3 under = mix(sand * 0.66, water, sea);
    under = mix(under, uDeep, 0.25 * pool);
    float strength = mix(fres, fres * 0.55, sea);
    // a standing object shows in the water more strongly than the pale sky does
    strength = max(strength, 0.66 * (1.0 - smoothstep(uSky.g * 0.25, uSky.g * 0.85, img.g)));
    vec3 wetted = mix(under, img, strength);
    col = mix(sand, wetted, shine);
  }
  vec2 soaked = (uCartInv * vec4(vW, 1.0)).xz - vec2(0.2, -0.8);
  float soak = 1.0 - smoothstep(0.55, 1.2, length(soaked / vec2(3.6, 2.1)) + 0.9 * (noise(sd * vec2(1.3, 3.5)) - 0.5));
  col *= 1.0 - 0.36 * soak;
  col = mix(col, uFoam, clamp(foam, 0.0, 1.0) * 0.8);
  // the far shore and sea go into the painter's pale air
  float air = smoothstep(32.0, 92.0, length(xz));
  col = mix(col, mix(uDry * 1.15, uFar, smoothstep(-14.0, -2.0, d)), air * 0.85);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

/* ------------------------------------------------------------------ surface */

export function buildBeach(a: AtelierContext, rim: number, f: BeachFeatures): THREE.Group {
  const radii: number[] = [];
  for (let r = 0.35; r < 9; r += 0.45) radii.push(r);
  for (let r = 9; r < 52; r += 0.7) radii.push(r);
  for (let r = 52; r < rim - 0.4; r *= 1.06) radii.push(r);
  radii.push(rim - 0.2);
  const cols = 360;

  const pos: number[] = [0, a.ground(0, 0) + 0.008, 0];
  const depth: number[] = [(shoreZ(0) - 0) * 0.9];
  for (const r of radii) {
    for (let j = 0; j < cols; j++) {
      const az = (j / cols) * Math.PI * 2;
      const x = r * Math.sin(az);
      const z = -r * Math.cos(az);
      const d = (shoreZ(x) - z) * 0.9;
      // a low swell, long crests with the shore, growing with the depth of water
      const phase = d * 1.15 + 0.8 * Math.sin(x * 0.13) + 1.6 * fbm(x * 0.2, z * 0.2);
      const amp = d > 1.2 ? Math.min(0.09, 0.016 * (d - 1.2)) : 0;
      pos.push(x, a.ground(x, z) + 0.008 + r * 0.0005 + amp * (0.5 + 0.5 * Math.sin(phase)), z);
      depth.push(d);
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < cols; j++) idx.push(0, 1 + ((j + 1) % cols), 1 + j);
  for (let i = 0; i + 1 < radii.length; i++) {
    for (let j = 0; j < cols; j++) {
      const k = 1 + i * cols + j;
      const k1 = 1 + i * cols + ((j + 1) % cols);
      idx.push(k, k1, k + cols, k1, k1 + cols, k + cols);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const lin = (hex: string) => ({ value: new THREE.Color(hex) });
  const spare = f.mirrored.slice(0, MAX_MIRRORED);
  const pad = <T>(make: () => T, list: T[]) => [...list, ...Array.from({ length: MAX_MIRRORED - list.length }, make)];
  f.cart.updateWorldMatrix(true, false);
  const { L, W, FLOOR, WALL, ROOF } = f.cabin;
  const map = trackMap(f);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.DoubleSide,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uTracks: { value: map },
      uMap: { value: new THREE.Vector4(MAP.x0, MAP.z0, MAP.size, MAP.size / MAP.px) },
      uCartInv: { value: f.cart.matrixWorld.clone().invert() },
      uCartMin: { value: new THREE.Vector3(0, FLOOR - 0.2, -W) },
      uCartMax: { value: new THREE.Vector3(L, FLOOR + WALL + ROOF * 0.55, 0) },
      uC: { value: pad(() => new THREE.Vector3(0, -50, 0), spare.map((m) => m.centre)) },
      uR: { value: pad(() => new THREE.Vector3(1, 1, 1), spare.map((m) => new THREE.Vector3(...m.radii))) },
      uK: { value: pad(() => new THREE.Color(0), spare.map((m) => new THREE.Color(m.color))) },
      uN: { value: spare.length },
      // Boudin's own mixtures, sampled from the original
      uDry: lin('#776141'),
      uLoose: lin('#8a7654'),
      uDamp: lin('#5e5138'),
      uFilm: lin('#8e8a6b'),
      uSky: lin('#b0ad92'),
      uSkyHigh: lin('#9aa19a'),
      uShallow: lin('#666249'),
      uSea: lin('#55665f'),
      uFar: lin('#7f8875'),
      uFoam: lin('#c3c1aa'),
      uDeep: lin('#33332c'),
      uCartColor: lin('#343832'),
      uShell: lin('#a69a7a'),
    },
  });
  mat.addEventListener('dispose', () => map.dispose());

  const g = new THREE.Group();
  g.name = 'beach, tide line and sea';
  const sheet = new THREE.Mesh(geo, mat);
  sheet.name = 'beach:sand and water';
  g.add(sheet);
  const catcher = new THREE.Mesh(
    geo,
    new THREE.ShadowMaterial({ opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
  );
  catcher.name = 'beach:shadows';
  catcher.position.y = 0.002;
  catcher.renderOrder = 3;
  catcher.receiveShadow = true;
  g.add(catcher);
  a.scene.add(g);
  return g;
}
