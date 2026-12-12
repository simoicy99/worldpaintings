import * as THREE from 'three';
import { C } from './front';
import type { Studio } from './studio';

/**
 * The overhead of an abstraction: an authored, painted firmament in place of a weather sky.
 *
 * Improvisation 30 has no sky to continue, only its upper band of laid colour: the dark teal field
 * and white bristled fringe at the top left, the crimson peaks and the red sweep at the top right,
 * cream-pink ground between. Above the canvas, the atelier's outdoor shell would paint a generic
 * gradient with drifting cloud masses (meteorological, not Kandinsky). This scene closes it with
 * its own shell, just inside the far field, that hides that cloud field entirely above the canvas
 * and above the directional studies, and paints a continuation of the canvas's own vocabulary:
 *
 *  - a cream-pink ground with canvas tooth;
 *  - flat ochre, rose, pale yellow and lilac washes with sharp, pooled edges (a darker tide line just
 *    inside, a thin tinted bleed just outside) and a laid brush direction inside each, no puffs;
 *  - deep teal fields, strongest up over the canvas's own teal corner, fringed by bristled white;
 *  - just above the canvas, the colour of the canvas's own top band carried up and dissolved, so
 *    the teal, crimson and pink rise out of the painting rather than meet a new sky on a line.
 *
 * Its lower edge is a ragged brushed line: above the canvas top (which stays the painter's opening
 * exactly; the edge is held over it in front) and over the tops of the side studies elsewhere.
 * Confident indigo, ultramarine, vermilion, crimson and black strokes are laid as solid tapered
 * strokes at 22-56 m, dispersed round the overhead, so they move against the washes as one walks.
 */

const DEG = Math.PI / 180;
/** radius of the firmament shell, just inside the atelier's far field (70 m here) */
const RADIUS = 67;
/** lowest elevation the shell reaches (its ragged edge stands above this everywhere) */
const FOOT = 12 * DEG;

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAG = /* glsl */ `
varying vec3 vDir;
uniform sampler2D uOrig;
uniform vec2 uTan;      // painter half-tangents (x, y)
uniform vec2 uPitch;    // cos, sin of painter pitch
uniform float uEdgeF;   // edge elevation over the canvas (radians)
uniform float uEdgeS;   // edge elevation over the studies (radians)
uniform vec3 uPaper;
uniform vec3 uPaperWarm;
uniform vec3 uOchre;
uniform vec3 uYellow;
uniform vec3 uRose;
uniform vec3 uLilac;
uniform vec3 uTeal;
uniform vec3 uTealDeep;
uniform vec3 uCrimson;
uniform vec3 uWhite;
const float DEG = 0.017453292519943295;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * noise(p);
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
    a *= 0.5;
  }
  return s / 0.9375;
}

// planar coordinates of the overhead (a painted ceiling: marks foreshorten toward the horizon)
vec2 plane(vec3 d) { return d.xz / (d.y + 0.25); }
mat2 rot(float a) { float c = cos(a); float s = sin(a); return mat2(c, s, -s, c); }

// Brush dabs laid in rows along a fixed direction a: L long, W wide (plane units). Returns the dab's
// coverage (tapered ends, ragged sides) and, in id, three hashes for its colour and value jitter.
float dab(vec2 p, float a, float L, float W, float seed, out vec3 id) {
  vec2 r = rot(a) * p;
  float row = floor(r.y / W);
  float x = r.x / L + hash(vec3(row, seed, 1.0)) * 7.0;
  vec2 cell = vec2(floor(x), row);
  vec2 f = vec2(fract(x), fract(r.y / W));
  id = vec3(hash(vec3(cell, seed + 5.0)), hash(vec3(cell, seed + 9.0)), hash(vec3(cell, seed + 13.0)));
  float bristle = noise(vec3(r.x * 9.0 / L, r.y * 26.0 / W, seed));
  float side = smoothstep(0.0, 0.22 + 0.2 * id.y, f.y) * (1.0 - smoothstep(0.62 + 0.2 * id.z, 1.0, f.y));
  float ends = smoothstep(0.0, 0.18, f.x) * (1.0 - smoothstep(0.7 + 0.25 * id.x, 1.0, f.x));
  return side * ends * smoothstep(0.25, 0.55, bristle + 0.25);
}

// the brushwork of a region: dabs in one of three laid directions, the direction changing across
// the overhead in patches (as the studies' hatching does), never swirling
float hatch(vec2 p, float seed, float L, float W, out vec3 id) {
  float k = fbm(vec3(p * 0.35, seed + 2.0));
  float a = k < 0.45 ? 0.5 : (k < 0.58 ? 2.1 : -0.35);
  return dab(p, a + seed * 0.37, L, W, seed, id);
}

// a laid field: its outline elongated along angle a, bristled along the dabs at its edge, the
// pigment pooled a little just inside the edge (rim)
float field(vec2 p, float a, vec2 stretch, float seed, float t, float brk, out float rim) {
  vec2 r = rot(a) * p;
  float n = fbm(vec3(r * stretch, seed)) + brk;
  float e = max(fwidth(n) * 1.2, 0.003);
  float m = smoothstep(t - e, t + e, n);
  rim = m * (1.0 - smoothstep(t, t + 0.03, n));
  return m;
}

vec3 jitter(vec3 c, vec3 id, float amt) {
  return c * (1.0 - amt + 2.0 * amt * id.x) + (id.yzx - 0.5) * amt * 0.6;
}

void main() {
  vec3 d = normalize(vDir);
  float elev = asin(clamp(d.y, -1.0, 1.0));
  float az = atan(d.x, -d.z);

  /* ----- the ragged brushed lower edge ----- */
  // where the painter's frame (and its mirror just past the frame) stands, the edge is held just
  // above the canvas top row, so the painter's opening is untouched; farther round it comes down
  // to the tops of the directional studies
  float f = -d.z;
  float cz = f * uPitch.x + d.y * uPitch.y;
  float cy = d.y * uPitch.x - f * uPitch.y;
  float zc = max(cz, 1e-3);
  float u = 0.5 + d.x / (zc * uTan.x) * 0.5;
  float v = 0.5 - cy / (zc * uTan.y) * 0.5;
  float front = cz > 0.05 ? 1.0 - smoothstep(1.55, 1.9, abs(2.0 * u - 1.0)) : 0.0;
  float jl = noise(vec3(az * 7.0, 1.3, 0.0));
  float jh = noise(vec3(az * 46.0, 7.7, elev * 30.0));
  float jag = (jl - 0.35) * 3.4 * DEG + (jh - 0.5) * 1.6 * DEG;
  float aSide = smoothstep(uEdgeS + jag, uEdgeS + jag + 0.9 * DEG, elev);
  // in image heights above the canvas top
  float above = -v - 0.006 - max(jl - 0.35, 0.0) * 0.05 - jh * 0.01;
  float aFront = smoothstep(0.0, 0.01, above);
  float alpha = mix(aSide, aFront, front);
  if (alpha <= 0.0) discard;

  vec2 p = plane(d) * 3.0;
  vec3 id;
  float rim;
  float m;
  float tooth = noise(d * 420.0) * 0.6 + noise(vec3(d.x * 900.0, d.y * 140.0, d.z * 900.0)) * 0.4;

  /* ----- ground: cream-pink paint laid in pale dabs over the canvas tooth ----- */
  vec3 col = mix(uPaper, uPaperWarm, smoothstep(0.35, 0.7, fbm(vec3(p * 0.4, 2.0))));
  col *= 0.97 + 0.04 * tooth;
  float g = hatch(p, 1.0, 0.55, 0.11, id);
  col = mix(col, jitter(mix(uPaper, uPaperWarm, id.z), id, 0.06), g * 0.7);

  // each field takes its own body colour from dabs of two neighbouring pigments
  // ochre: broad diagonal fields
  m = field(p, 0.6, vec2(0.32, 0.8), 3.0, 0.5, 0.0, rim);
  g = hatch(p, 3.0, 0.5, 0.1, id);
  vec3 c = mix(uOchre, uYellow, smoothstep(0.55, 0.9, id.y));
  col = mix(col, mix(col, jitter(c, id, 0.09), 0.55 + 0.45 * g) * (1.0 - 0.14 * rim), m);
  // rose: crossing the ochre at another angle (the overlap reads as a second glaze)
  m = field(p, -0.9, vec2(0.3, 0.75), 12.0, 0.54, 0.0, rim);
  g = hatch(p, 7.0, 0.45, 0.09, id);
  c = mix(uRose, uPaperWarm, smoothstep(0.6, 0.95, id.y));
  col = mix(col, mix(col, jitter(c, id, 0.08), 0.6 + 0.4 * g) * (1.0 - 0.14 * rim), m);
  // lilac, few and small
  m = field(p, 1.9, vec2(0.6, 1.2), 23.0, 0.63, 0.0, rim);
  g = hatch(p, 11.0, 0.35, 0.08, id);
  col = mix(col, mix(col, jitter(uLilac, id, 0.08), 0.6 + 0.4 * g) * (1.0 - 0.12 * rim), m);

  // deep teal fields: largest up over the canvas's own teal corner (front left, high) and in a
  // second body behind on the right, fringed with white bristles where they meet the warm paint
  float bias = 0.2 * smoothstep(0.35, 0.95, dot(d, normalize(vec3(-0.45, 0.7, -0.55))))
             + 0.12 * smoothstep(0.5, 0.95, dot(d, normalize(vec3(0.6, 0.55, 0.6))));
  vec2 rt = rot(0.3) * p;
  float nt = fbm(vec3(rt * vec2(0.3, 0.6), 57.0)) + bias;
  float tt = 0.67;
  float bri = noise(vec3(az * 80.0, elev * 7.0, 3.3)) * 0.75 + noise(d * 170.0) * 0.25;
  float fr = smoothstep(tt - 0.07, tt - 0.03, nt) * (1.0 - smoothstep(tt - 0.006, tt + 0.004, nt));
  col = mix(col, uWhite * (0.96 + 0.06 * tooth), fr * smoothstep(0.4, 0.58, bri));
  float et = max(fwidth(nt) * 1.2, 0.003);
  m = smoothstep(tt - et, tt + et, nt + (bri - 0.5) * 0.02);
  g = hatch(p, 17.0, 0.6, 0.12, id);
  c = mix(uTeal, uTealDeep, smoothstep(tt + 0.02, tt + 0.16, nt) * 0.7 + 0.3 * id.y);
  col = mix(col, mix(c * 0.92, jitter(c, id, 0.1), g), m);

  // a crimson ribbon wandering across (as the red band over the canvas's right)
  float nb = fbm(vec3(rot(1.2) * p * vec2(0.25, 0.5), 91.0));
  float bw = 0.022 * smoothstep(0.42, 0.72, fbm(vec3(p * 0.5, 5.0)));
  g = hatch(p, 23.0, 0.7, 0.07, id);
  float band = 1.0 - smoothstep(bw - 0.006, bw + 0.004, abs(nb - 0.5) + (g - 0.5) * 0.008);
  col = mix(col, jitter(uCrimson, id, 0.1), band);

  /* ----- out of the canvas: its own top band carried up and broken into dabs ----- */
  if (front > 0.0 && cz > 0.05) {
    float uu = clamp(u + (noise(vec3(elev * 40.0, az * 6.0, 1.0)) - 0.5) * 0.08, 0.03, 0.97);
    vec3 top = textureLod(uOrig, vec2(uu, 1.0 - 0.04), 4.5).rgb;
    float reach = 0.05 + 0.1 * noise(vec3(uu * 9.0, 2.0, 5.0));
    g = dab(p, 0.15 + (u - 0.5) * 0.8, 0.5, 0.1, 31.0, id);
    float carry = front * (1.0 - smoothstep(reach * 0.4, reach, above + (id.x - 0.5) * 0.04));
    col = mix(col, mix(col, jitter(top, id, 0.07), 0.45 + 0.55 * g), carry);
  }

  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}
`;

/** direction from the painter's eye at azimuth `az` (degrees, + right of the canvas) and elevation `el` (degrees) */
function toward(eye: THREE.Vector3, az: number, el: number, dist: number): THREE.Vector3 {
  const a = az * DEG;
  const e = el * DEG;
  return new THREE.Vector3(eye.x + Math.sin(a) * Math.cos(e) * dist, eye.y + Math.sin(e) * dist, eye.z - Math.cos(a) * Math.cos(e) * dist);
}

export function buildFirmament(s: Studio, cam: { fov: number; pitch: number }): void {
  const a = s.a;
  const g = a.group('firmament');

  /* ----- the shell ----- */
  const lin = (hex: string) => new THREE.Color(hex);
  const tanY = Math.tan((cam.fov / 2) * DEG);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uOrig: { value: a.original },
      uTan: { value: new THREE.Vector2(tanY * a.size.aspect, tanY) },
      uPitch: { value: new THREE.Vector2(Math.cos(cam.pitch * DEG), Math.sin(cam.pitch * DEG)) },
      // the canvas top stands at pitch + half field (29 deg) on the axis and lower toward its corners
      uEdgeF: { value: (cam.pitch + cam.fov / 2 + 1.6) * DEG },
      // the studies' painted tops stand near 21 deg; the edge overlaps them a little
      uEdgeS: { value: 19.5 * DEG },
      uPaper: { value: lin('#e9d9c4') },
      uPaperWarm: { value: lin('#e7c9bb') },
      uOchre: { value: lin('#d4ac63') },
      uYellow: { value: lin('#e2cf7a') },
      uRose: { value: lin('#dc9f97') },
      uLilac: { value: lin('#b3a2c2') },
      uTeal: { value: lin('#2f6a6a') },
      uTealDeep: { value: lin('#1d3f4c') },
      uCrimson: { value: lin('#b2343b') },
      uWhite: { value: lin('#efe8dc') },
    },
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
    lights: false,
  });
  const geo = new THREE.SphereGeometry(RADIUS, 128, 48, 0, Math.PI * 2, 0, Math.PI / 2 - FOOT);
  const shell = new THREE.Mesh(geo, mat);
  shell.name = 'firmament:shell';
  shell.position.copy(a.eye);
  // drawn first among the transparent layers; it is farther than everything but the far field
  shell.renderOrder = -1;
  shell.frustumCulled = false;
  g.add(shell);

  /* ----- dispersed strokes: indigo, ultramarine, vermilion, crimson, black ----- */
  const eye = a.eye;
  type Mark = { name: string; pts: Array<[number, number, number]>; color: string; r0: number; r1: number; flat?: number; taper?: number; wobble?: number };
  const indigo = '#26306e';
  const ultramarine = C.fin;
  const vermilion = '#d2492b';
  const crimson = '#a8323c';
  const black = C.black;
  // [azimuth deg, elevation deg, distance m] per point; front azimuths (|az| < 40) keep above 36 deg
  const marks: Mark[] = [
    // a great indigo sweep rising over the left shoulder and on behind
    { name: 'indigo-sweep', pts: [[-58, 30, 44], [-80, 44, 46], [-112, 52, 48], [-140, 50, 50]], color: indigo, r0: 1.5, r1: 0.7, taper: 0.3 },
    // an ultramarine comma high on the right, hooked at its foot
    { name: 'ultramarine-comma', pts: [[46, 58, 40], [60, 50, 40], [74, 44, 41], [82, 46, 42], [86, 51, 42]], color: ultramarine, r0: 1.1, r1: 0.5, taper: 0.35 },
    // a short heavy ultramarine diagonal behind on the left
    { name: 'ultramarine-slab', pts: [[-152, 34, 38], [-164, 41, 38], [-174, 47, 39]], color: ultramarine, r0: 1.3, r1: 1.0, taper: 0.22 },
    // indigo stroke up across the zenith, from behind to the front left (long, thinning)
    { name: 'indigo-zenith', pts: [[160, 60, 52], [120, 74, 52], [40, 82, 52], [-20, 72, 52]], color: indigo, r0: 0.9, r1: 0.35, taper: 0.4 },
    // vermilion: the canvas's red sweep carried up and over from its top right
    { name: 'vermilion-sweep', pts: [[20, 38, 46], [34, 45, 46], [52, 47, 47], [68, 41, 48]], color: vermilion, r0: 1.3, r1: 0.6, taper: 0.3 },
    // a vermilion hook behind on the right
    { name: 'vermilion-hook', pts: [[118, 30, 34], [128, 40, 34], [140, 44, 35], [146, 39, 35]], color: vermilion, r0: 0.9, r1: 0.45, taper: 0.3 },
    // two short parallel vermilion dashes high behind the left
    { name: 'vermilion-dash0', pts: [[-118, 64, 30], [-128, 68, 30]], color: vermilion, r0: 0.5, r1: 0.3, taper: 0.4 },
    { name: 'vermilion-dash1', pts: [[-112, 61, 31], [-121, 65.5, 31]], color: vermilion, r0: 0.45, r1: 0.28, taper: 0.4 },
    // black calligraphy: a long thin arc high over the front right, like a cannon line
    { name: 'black-arc', pts: [[8, 44, 36], [24, 56, 34], [48, 62, 33], [74, 60, 33], [92, 52, 34]], color: black, r0: 0.28, r1: 0.12, taper: 0.15, wobble: 0.3 },
    // a lattice of three crossing black lines behind, as the citadel's drawn towers
    { name: 'black-lattice0', pts: [[166, 28, 30], [172, 46, 30], [176, 58, 31]], color: black, r0: 0.22, r1: 0.1, taper: 0.12, wobble: 0.3 },
    { name: 'black-lattice1', pts: [[180, 30, 31], [-176, 44, 31], [-172, 55, 31]], color: black, r0: 0.2, r1: 0.1, taper: 0.12, wobble: 0.3 },
    { name: 'black-lattice2', pts: [[160, 44, 30], [172, 41, 30], [-178, 40, 31], [-168, 43, 31]], color: black, r0: 0.16, r1: 0.1, taper: 0.1, wobble: 0.3 },
    // a black hook over the left study
    { name: 'black-hook', pts: [[-96, 26, 26], [-88, 36, 26], [-78, 41, 27], [-70, 38, 27]], color: black, r0: 0.24, r1: 0.1, taper: 0.2, wobble: 0.3 },
    // crimson threads: a loop high on the front left, a thread behind
    { name: 'crimson-thread0', pts: [[-30, 46, 36], [-40, 54, 36], [-26, 60, 36], [-16, 52, 37], [-24, 47, 37]], color: crimson, r0: 0.14, r1: 0.1, taper: 0.1, wobble: 0.35 },
    { name: 'crimson-thread1', pts: [[96, 34, 30], [108, 50, 30], [116, 62, 31]], color: crimson, r0: 0.13, r1: 0.08, taper: 0.1, wobble: 0.35 },
  ];
  for (const m of marks) {
    const pts = m.pts.map(([az, el, d]) => toward(eye, az, el, d));
    s.stroke(`firmament:${m.name}`, pts, m.color, { r0: m.r0, r1: m.r1, flat: m.flat ?? 0.32, taper: Math.max(0.3, m.taper ?? 0.3), wobble: Math.min(0.1, m.wobble ?? 0.08), radial: 12 }, g, false, 0);
  }
}
