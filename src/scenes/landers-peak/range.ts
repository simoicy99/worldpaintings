import * as THREE from 'three';
import { artUrl, type AtelierContext } from '../../atelier';
import { noise3 } from './parts';

/**
 * The range carried on past the canvas's right edge, in world space.
 *
 * Bierstadt's sunlit spur climbs out of the right-hand side of the canvas to a rocky summit in its
 * top right corner; off the canvas the landscape had nothing there but the continuation's sky
 * (the right-hand study's second snow range is cleared, so there is one Lander's Peak). Two real
 * ridges now stand there, as terrain on the valley floor:
 *
 *  - the near spur (crest about 400 m out) leaves the canvas's corner summit at its painted
 *    height and runs round to the right and behind the camp as rock over dark, sunlit-gladed
 *    forest, falling to rolling wooded hills;
 *  - a far snow range (crest about 515 m) shows over it where the spur drops, cool violet rock
 *    and cream snow, lit from the left as the canvas is, and sunk in the valley's luminous haze.
 *
 * Both are heightfields on polar strips, so they occlude each other and the sky with their own
 * silhouettes and shift with true parallax as the walker moves. Inside the painter's frame (seen
 * from the painter's eye) neither covers the canvas: each fragment is tested against the painter's
 * frustum and given up along a brushy feather a little outside the frame line, where the canvas's
 * own continuation (the surround) carries the same spur.
 */

interface Crest {
  /** azimuth, degrees, + to the painter's right */
  az: number;
  /** elevation of the crest from the painter's eye, degrees */
  e: number;
}

interface Layer {
  name: string;
  crest: Crest[];
  /** crest distance and the inner / outer foot distances, metres */
  rc: number;
  rIn: number;
  rOut: number;
  /** jaggedness of the crest (0 smooth forest, 1 sharp snow peaks) */
  sharp: number;
  seed: number;
  haze: number;
  paint: {
    forest: THREE.Color;
    glade: THREE.Color;
    rock: THREE.Color;
    rockShade: THREE.Color;
    snow: THREE.Color;
    snowShade: THREE.Color;
  };
  /** fraction of the height above which rock, and snow, take over */
  rockAt: number;
  snowAt: number;
}

const DEG = Math.PI / 180;
const C = (h: string) => new THREE.Color(h);
const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** the canvas's sun: high on the left */
const SUN = new THREE.Vector3(-0.7, 0.72, 0.12).normalize();

function crestAt(crest: Crest[], az: number): number {
  if (az <= crest[0].az) return crest[0].e;
  for (let i = 1; i < crest.length; i++) {
    if (az <= crest[i].az) {
      const a = crest[i - 1];
      const b = crest[i];
      const t = (az - a.az) / (b.az - a.az);
      const s = t * t * (3 - 2 * t);
      return a.e + (b.e - a.e) * s;
    }
  }
  return crest[crest.length - 1].e;
}

const VERT = /* glsl */ `
attribute vec3 aCol;
attribute float frac;
varying vec3 vCol;
varying vec3 vW;
varying float vFrac;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vCol = aCol;
  vFrac = frac;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAG = /* glsl */ `
uniform vec3 uEye;
uniform vec4 uPainter;   // cosP, sinP, tanH, tanV
uniform vec3 uHaze;
uniform vec3 uHazeLow;
uniform float uHazeK;
uniform sampler2D uStudy; // the artist's study right.webp (top-left uv, flipped as uSur)
uniform float uStudyOn;
uniform sampler2D uSur;  // the canvas's own registered continuation (surround.webp)
uniform float uSurOn;
uniform vec4 uSurRect;   // the canvas inside it: left, top, right, bottom (top-left uv)
varying vec3 vCol;
varying vec3 vW;
varying float vFrac;
float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// measured snow skyline of the study (900x540, top-left v) along u, and the foot of each relief
float skyTop(float u) {
  const float X[11] = float[11](0.025, 0.06, 0.113, 0.17, 0.25, 0.32, 0.4, 0.45, 0.52, 0.6, 0.68);
  const float Y[11] = float[11](0.205, 0.16, 0.085, 0.16, 0.19, 0.212, 0.23, 0.19, 0.223, 0.192, 0.157);
  float r = Y[0];
  for (int i = 0; i < 10; i++) if (u >= X[i]) r = mix(Y[i], Y[i + 1], clamp((u - X[i]) / (X[i + 1] - X[i]), 0.0, 1.0));
  return r;
}
float footV(float u) {
  const float X[5] = float[5](0.025, 0.2, 0.34, 0.4, 1.0);
  const float Y[5] = float[5](0.399, 0.275, 0.28, 0.34, 0.34);
  float r = Y[0];
  for (int i = 0; i < 4; i++) if (u >= X[i]) r = mix(Y[i], Y[i + 1], clamp((u - X[i]) / (X[i + 1] - X[i]), 0.0, 1.0));
  return r;
}
void main() {
  // the painter's frame: the canvas stands there, so nothing of this range may cover it
  vec3 d = vW - uEye;
  float cy = d.y * uPainter.x + d.z * uPainter.y;
  float cz = d.y * uPainter.y - d.z * uPainter.x;
  float outside = 1.0;
  vec2 cuv = vec2(-9.0);
  if (cz > 1e-3) {
    // signed canvas uv (top-left origin) of this point as the painter sees it
    cuv = vec2(0.5 + 0.5 * d.x / (cz * uPainter.z), 0.5 - 0.5 * cy / (cz * uPainter.w));
    outside = max(max(-cuv.x, cuv.x - 1.0), max(-cuv.y, cuv.y - 1.0));
  }
  float jt = (n3(vW * vec3(0.03, 0.06, 0.03)) - 0.5) * 0.035 + (n3(vW * 0.21) - 0.5) * 0.008;
  // the range takes over just past the frame line, where the canvas's continuation carries the
  // same spur in the same paint, so the hand-over is paint to the same paint
  float alpha = smoothstep(0.004, 0.05, outside + jt);
  if (alpha <= 0.002) discard;
  // brushwork: broad patches of tone, then short strokes laid down the slope
  float broad = n3(vW * vec3(0.018, 0.03, 0.018));
  float stroke = n3(vec3(vW.x * 0.11, vW.y * 0.19, vW.z * 0.11) + 3.1);
  float fleck = n3(vW * 0.9 + 7.7);
  vec3 col = vCol * (0.9 + 0.2 * broad) * (0.94 + 0.12 * stroke) * (0.97 + 0.06 * fleck);
  // aerial perspective: the valley's luminous haze, thickest low on the slopes
  float hz = uHazeK * (1.0 + 0.6 * (1.0 - smoothstep(0.0, 0.4, vFrac)));
  hz *= 0.92 + 0.16 * n3(vW * vec3(0.012, 0.05, 0.012) + 1.3);
  // mixed in display (painted) values, not linear light, so a breath of haze stays a breath
  vec3 hzc = pow(mix(uHazeLow, uHaze, smoothstep(0.0, 0.6, vFrac)), vec3(1.0 / 2.2));
  col = pow(mix(pow(max(col, vec3(0.0)), vec3(1.0 / 2.2)), hzc, clamp(hz, 0.0, 0.95)), vec3(2.2));
  // the artist's study (right.webp) laid over both reliefs: azimuth picks the study column, height
  // (vFrac) runs from each relief's foot up to its skyline; the lit and shaded base keeps 12% of the tone
  if (uStudyOn > 0.5) {
    float azd = mod(atan(d.x, -d.z) + 6.2831853, 6.2831853) * 57.2957795;
    bool far = uHazeK > 0.15;
    float su = far ? clamp(0.025 + (azd - 42.0) / 170.0 * 0.655, 0.025, 0.68)
      : clamp(0.565 + (azd - 35.0) / 155.0 * 0.353, 0.565, 0.918);
    float top = far ? skyTop(su) + 0.016 + (n3(vec3(su * 140.0, 2.0, 4.0)) - 0.5) * 0.012
      : mix(0.397, 0.19, (su - 0.565) / 0.353);
    float foot = far ? footV(su) : 0.55;
    vec3 pig = textureLod(uStudy, vec2(su, 1.0 - mix(foot, top, vFrac)), 0.3).rgb;
    float lumC = dot(col, vec3(0.3, 0.59, 0.11));
    float lumP = max(dot(pig, vec3(0.3, 0.59, 0.11)), 0.02);
    col = mix(pig, pig * clamp(lumC / lumP, 0.5, 1.5), 0.12) * (0.97 + 0.06 * n3(vW * 0.35 + 4.2));
  }
  // near the canvas the range wears the canvas's own continuation, projected from the painter's
  // eye onto the real ridge (at 400-550 m a walk of a few metres moves it by a fraction of a degree);
  // past the continuation's edge it is the modelled rock, forest and snow above
  if (uSurOn > 0.5 && cz > 1e-3) {
    vec2 s = uSurRect.xy + cuv * (uSurRect.zw - uSurRect.xy);
    float js = (n3(vW * vec3(0.02, 0.05, 0.02) + 5.1) - 0.5) * 0.08 + (n3(vW * 0.17 + 2.3) - 0.5) * 0.02;
    // past the continuation's right edge its own forested flank is read back (mirrored about the
    // edge, rows kept below the corner summit, so no second peak), broadening as it goes, and gives
    // way to the modelled paint only well out round the valley
    float past = max(s.x - 1.0, 0.0);
    float sx = s.x > 1.0 ? 1.0 - 0.6 * past : s.x;
    float sy = clamp(s.y + 0.12 * past, 0.0, 1.0);
    float ws = (1.0 - smoothstep(0.16, 0.42, past + js)) * smoothstep(0.0, 0.05, min(s.x, 1.0 - s.y) + 0.3 * past + js) * step(0.0, s.y);
    if (ws > 0.0) {
      vec3 sc = textureLod(uSur, vec2(clamp(sx, 0.0, 1.0), 1.0 - sy), 0.8 + 6.0 * past).rgb;
      col = mix(col, sc, ws);
    }
  }
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}
`;

export function buildRange(a: AtelierContext, pitchDeg: number, fovDeg: number): THREE.Group {
  const group = a.group('far-range:right');
  const eye = a.eye;
  // the summit in the canvas's top right corner: where the near spur leaves the frame
  const corner = a.pixel(1, 0.17, 400);
  const az0 = Math.atan2(corner.x - eye.x, -(corner.z - eye.z)) / DEG;
  const e0 = Math.atan2(corner.y - eye.y, Math.hypot(corner.x - eye.x, corner.z - eye.z)) / DEG;
  // and the forested foot of its flank at the same edge (row 0.5)
  const flank = a.pixel(1, 0.5, 400);
  const e1 = Math.atan2(flank.y - eye.y, Math.hypot(flank.x - eye.x, flank.z - eye.z)) / DEG;

  const near: Layer = {
    name: 'far-range:spur',
    crest: [
      { az: az0 - 6, e: e0 },
      { az: az0 + 1, e: e0 + 0.5 },
      { az: az0 + 6, e: e0 - 3.5 },
      { az: az0 + 11, e: e0 - 1.5 },
      { az: az0 + 18, e: e0 - 8 },
      { az: az0 + 26, e: Math.max(e1 + 2, e0 - 13) },
      { az: 82, e: Math.max(e1 - 1, 9) },
      { az: 98, e: 7.5 },
      { az: 118, e: 6.2 },
      { az: 140, e: 4.6 },
      { az: 160, e: 3.2 },
      { az: 178, e: 1.2 },
      { az: 190, e: -1.5 },
    ],
    rc: 405,
    rIn: 300,
    rOut: 468,
    sharp: 0.3,
    seed: 3,
    haze: 0.06,
    paint: {
      forest: C('#22301a'),
      glade: C('#75702f'),
      rock: C('#b89878'),
      rockShade: C('#5a5560'),
      snow: C('#f2ebde'),
      snowShade: C('#a9adc0'),
    },
    rockAt: 0.7,
    snowAt: 0.98,
  };
  const far: Layer = {
    name: 'far-range:snow',
    crest: [
      { az: az0 - 4, e: e0 - 6 },
      { az: az0 + 14, e: e0 - 5 },
      { az: 74, e: 17 },
      { az: 86, e: 14.5 },
      { az: 96, e: 16.5 },
      { az: 108, e: 12 },
      { az: 122, e: 13.5 },
      { az: 140, e: 9.5 },
      { az: 162, e: 7.5 },
      { az: 184, e: 5.5 },
      { az: 200, e: 2.5 },
      { az: 212, e: -1.5 },
    ],
    rc: 515,
    rIn: 470,
    rOut: 552,
    sharp: 1,
    seed: 11,
    haze: 0.26,
    paint: {
      forest: C('#4b5560'),
      glade: C('#7e8088'),
      rock: C('#b9a8a4'),
      rockShade: C('#5f6080'),
      snow: C('#f6f0e4'),
      snowShade: C('#b4bacd'),
    },
    rockAt: 0.2,
    snowAt: 0.76,
  };

  // the artist's right study, read by azimuth and height over both reliefs
  const studyOn = { value: 0 };
  const study = new THREE.TextureLoader().load(artUrl('landers-peak', 'right.webp'), () => (studyOn.value = 1));
  study.colorSpace = THREE.SRGBColorSpace;
  study.anisotropy = 4;
  // the registered continuation of the canvas (src/atelier/surrounds.json: landers-peak)
  const surOn = { value: 0 };
  const sur = new THREE.TextureLoader().load(artUrl('landers-peak', 'surround.webp'), () => (surOn.value = 1));
  sur.colorSpace = THREE.SRGBColorSpace;
  sur.anisotropy = 4;
  const uniforms = (k: number) => ({
    uSur: { value: sur },
    uStudy: { value: study },
    uStudyOn: studyOn,
    uSurOn: surOn,
    uSurRect: { value: new THREE.Vector4(0.18, 0.3083333, 0.82, 0.6916667) },
    uEye: { value: eye.clone() },
    uPainter: { value: new THREE.Vector4(Math.cos(pitchDeg * DEG), Math.sin(pitchDeg * DEG), Math.tan((fovDeg * DEG) / 2) * a.size.aspect, Math.tan((fovDeg * DEG) / 2)) },
    uHaze: { value: C('#d3dbdc') },
    uHazeLow: { value: C('#d9d6c4') },
    uHazeK: { value: k },
  });

  for (const L of [far, near]) {
    const a0 = L.crest[0].az;
    const a1 = L.crest[L.crest.length - 1].az;
    const nA = Math.ceil((a1 - a0) / 0.13);
    const nR = 64;
    const pos: number[] = [];
    const col: number[] = [];
    const frac: number[] = [];
    const idx: number[] = [];
    const hs: number[] = [];
    for (let i = 0; i <= nA; i++) {
      const az = a0 + ((a1 - a0) * i) / nA;
      const ar = az * DEG;
      // the crest wanders in and out, and spurs run down toward the valley
      const wander = (noise3(az * 0.09, L.seed, 0.5) - 0.5) * 70;
      const rc = L.rc + wander * (L.rc - L.rIn) / 120;
      const eC = crestAt(L.crest, az);
      const jag =
        L.sharp * ((noise3(az * 0.32, L.seed + 2, 1.7) - 0.5) * 2.2 + (0.5 - Math.abs(noise3(az * 0.9, L.seed + 5, 3.1) - 0.5)) * 1.4) +
        (1 - L.sharp) * (noise3(az * 0.45, L.seed + 7, 2.2) - 0.5) * 1.1;
      const xc = rc * Math.sin(ar);
      const zc = -rc * Math.cos(ar);
      const H = Math.max(0, eye.y + rc * Math.tan((eC + jag) * DEG) - a.ground(xc, zc));
      for (let j = 0; j <= nR; j++) {
        const r = L.rIn + ((L.rOut - L.rIn) * j) / nR;
        const x = r * Math.sin(ar);
        const z = -r * Math.cos(ar);
        // profile: a long inner flank, a shorter fall behind the crest
        const t = r < rc ? (r - L.rIn) / Math.max(1, rc - L.rIn) : 1 - (r - rc) / Math.max(1, L.rOut - rc);
        let prof = Math.pow(Math.sin((Math.max(0, Math.min(1, t)) * Math.PI) / 2), r < rc ? 1.6 : 1.1);
        // spurs and gullies running down the inner flank (ridged noise along the range, drifting
        // a little as they descend), cut deeper toward the foot; crags and benches on the faces
        const tt = Math.max(0, Math.min(1, t));
        const drift = r * 0.012;
        const ridge = 1 - Math.abs(2 * noise3(az * 0.3 + drift, L.seed + 9, 0.7) - 1);
        const ridge2 = 1 - Math.abs(2 * noise3(az * 0.8 - drift * 2.5, L.seed + 13, 4.1) - 1);
        const incise = (r < rc ? 1 : 0.6) * Math.pow(1 - tt, 0.6) * (0.34 * (1 - ridge) + 0.08 * (1 - ridge2));
        const crag = 0.07 * (noise3(x * 0.045, z * 0.045, L.seed) - 0.5) + 0.035 * (noise3(x * 0.13, z * 0.13, L.seed + 3) - 0.5);
        prof = Math.max(0, prof * (1 - incise) + crag * Math.sin(tt * Math.PI));
        const base = a.ground(x, z) - 3;
        const y = base + (H + 3) * prof;
        pos.push(x, y, z);
        hs.push(H > 1 ? Math.max(0, (y - base - 3) / H) : 0);
      }
    }
    for (let i = 0; i < nA; i++) {
      for (let j = 0; j < nR; j++) {
        const p = i * (nR + 1) + j;
        const q = p + nR + 1;
        idx.push(p, q, p + 1, p + 1, q, q + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const nor = g.getAttribute('normal') as THREE.BufferAttribute;
    const n = new THREE.Vector3();
    const c = new THREE.Color();
    const s = new THREE.Color();
    for (let k = 0; k < pos.length / 3; k++) {
      n.fromBufferAttribute(nor, k);
      // normals of a ring heightfield built inner-to-outer face up; keep them so
      if (n.y < 0) n.negate();
      const x = pos[k * 3];
      const y = pos[k * 3 + 1];
      const z = pos[k * 3 + 2];
      const f = hs[k];
      const lit = Math.max(0, n.dot(SUN));
      const steep = 1 - n.y;
      const b = noise3(x * 0.02, y * 0.03, z * 0.02 + L.seed);
      const fine = noise3(x * 0.09, y * 0.12, z * 0.09);
      // forest with sunlit glades on the gentler lower slopes
      c.copy(L.paint.forest).lerp(L.paint.glade, ss(0.55, 0.8, b) * (1 - ss(0.25, 0.55, steep)) * 0.6);
      c.multiplyScalar(0.4 + 0.85 * lit);
      // rock above the tree line and on the steep faces
      const rockW = Math.max(ss(L.rockAt - 0.08, L.rockAt + 0.06, f + 0.12 * (b - 0.5)), ss(0.55, 0.75, steep) * ss(0.25, 0.5, f));
      s.copy(L.paint.rockShade).lerp(L.paint.rock, ss(0.15, 0.75, lit));
      c.lerp(s, rockW);
      // snow in the hollows and ledges near the summits, cream in the sun, blue in shade
      // only the irregular tips and broken patches on crags: a noise break keeps it off the bands
      const snowW = ss(L.snowAt - 0.06, L.snowAt + 0.08, f + 0.18 * (fine - 0.5) + 0.1 * (b - 0.5))
        * (1 - ss(0.55, 0.8, steep) * 0.7)
        * ss(0.42, 0.62, noise3(x * 0.16, y * 0.22, z * 0.16 + L.seed + 4));
      s.copy(L.paint.snowShade).lerp(L.paint.snow, ss(0.2, 0.7, lit));
      // snow lies on the ledges and sunward faces; shaded walls stay bare rock
      c.lerp(s, snowW * (0.35 + 0.65 * ss(0.2, 0.55, lit)) * (1 - 0.5 * ss(0.35, 0.6, steep)));
      col.push(c.r, c.g, c.b);
      frac.push(f);
    }
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('frac', new THREE.Float32BufferAttribute(frac, 1));
    g.computeBoundingSphere();
    const m = new THREE.ShaderMaterial({
      uniforms: uniforms(L.haze),
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
      fog: false,
      lights: false,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.name = L.name;
    // far layer first, near over it, both after the shell
    mesh.renderOrder = L === far ? -2 : -1;
    mesh.frustumCulled = true;
    group.add(mesh);
  }
  return group;
}
