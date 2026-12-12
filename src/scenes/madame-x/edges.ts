import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { RIM, RIM_GLSL, type Painting } from './paint';
import { CAM, ROOM, SRC } from './plan';

/**
 * The studio past the edges of Sargent's canvas.
 *
 * Inside the frame the back wall and the floor are his paint; outside it they are the studio's own
 * plaster and boards. Left alone the two meet on the frame line, a rectangle on the wall and a cut
 * across the floor. This layer carries the canvas on past each edge, projected from the painter's
 * eye onto the actual wall and floor:
 *
 * - colour: the painting's own wall or floor colour at that row (beside the left and right edges)
 *   or column (above and below), so its value gradient continues, a level floor row staying at one
 *   depth; read from a strip along the edge, clear of the sitter and the table;
 * - grain: his brushwork mirrored back from the strip, fading within a few tens of centimetres;
 * - and then, over about a metre, it gives way to the room's own plaster and boards beneath.
 *
 * Inside the frame it only covers the narrow band where the shared room feathers his paint into its
 * own (with his exact paint, so the canvas keeps its values); objects there stay as they are.
 */
export function buildEdges(a: AtelierContext, paint: Painting): void {
  const edge = edgeColours(a, paint);
  const tanV = Math.tan((CAM.fov * Math.PI) / 360);
  const p = CAM.pitch * (Math.PI / 180);
  const uniforms = {
    uOrig: { value: a.original },
    uIds: { value: paint.idTex },
    uEdge: { value: edge },
    uEye: { value: a.eye.clone() },
    uPitch: { value: new THREE.Vector2(Math.cos(p), Math.sin(p)) },
    uTan: { value: new THREE.Vector2(tanV * (SRC.w / SRC.h), tanV) },
  };
  const material = (floor: boolean): THREE.ShaderMaterial => {
    const m = new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uFloor: { value: floor ? 1 : 0 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    m.name = `madame-x:edges:${floor ? 'floor' : 'wall'}`;
    return m;
  };
  const g = a.group('madame-x:canvas-edges');
  const hw = ROOM.halfWidth;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(2 * hw, ROOM.ceiling), material(false));
  wall.name = 'madame-x:edges-wall';
  wall.position.set(0, ROOM.ceiling / 2, -ROOM.back + 0.01);
  wall.renderOrder = 3.5;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(2 * hw, ROOM.back + ROOM.front), material(true));
  floor.name = 'madame-x:edges-floor';
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.0008, (ROOM.front - ROOM.back) / 2);
  floor.renderOrder = 0.5;
  g.add(wall, floor);
  // the atelier disposes geometry and materials on release; the edge colours are this layer's own
  const release = (): void => {
    a.scene.removeEventListener('removed', release);
    edge.dispose();
  };
  a.scene.addEventListener('removed', release);
}

/** how far in from each edge the colour strip is read, and its width (source pixels) */
const INSET = Math.max(...RIM) + 2;
const STRIP = 44;
/** Sargent's signature and date, bottom right: his lettering, not the floor's brushwork */
const SIGNATURE = [672, 1568, 861, 1640] as const;

/**
 * Per-row (left, right) and per-column (top, bottom) mean colour of the painting's own wall and
 * floor in a strip along each edge, skipping every painted object (and a margin round it); rows
 * the table or the train covers take the colour of the rows round them. Rows of a 1650 x 4 texture:
 * 0 left (by image row), 1 right (by row), 2 top (by column), 3 bottom (by column).
 */
function edgeColours(a: AtelierContext, paint: Painting): THREE.DataTexture {
  const c = document.createElement('canvas');
  c.width = SRC.w;
  c.height = SRC.h;
  const g = c.getContext('2d', { willReadFrequently: true });
  const L = SRC.h;
  const out = new Uint8Array(L * 4 * 4);
  if (!g) return new THREE.DataTexture(out, L, 4);
  g.drawImage(a.original.image as CanvasImageSource, 0, 0, SRC.w, SRC.h);
  const img = g.getImageData(0, 0, SRC.w, SRC.h).data;
  const ids = paint.ids;
  const clear = (x: number, y: number): boolean => {
    if (x >= SIGNATURE[0] && x <= SIGNATURE[2] && y >= SIGNATURE[1] && y <= SIGNATURE[3]) return false;
    for (let dy = -8; dy <= 8; dy += 4) {
      for (let dx = -8; dx <= 8; dx += 4) {
        const xx = Math.min(SRC.w - 1, Math.max(0, x + dx));
        const yy = Math.min(SRC.h - 1, Math.max(0, y + dy));
        // the id map is stored bottom row first, as the GPU reads it
        if (ids[(SRC.h - 1 - yy) * SRC.w + xx]) return false;
      }
    }
    return true;
  };
  const lin = (v: number): number => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const srgb = (v: number): number => {
    const s = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, s)) * 255);
  };
  const line = (n: number, side: boolean, at: (i: number, k: number) => [number, number]): Float32Array => {
    // linear sums and weights along the edge, then a normalised Gaussian that bridges covered rows
    const acc = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < STRIP; k += 2) {
        const [x, y] = at(i, k);
        if (!clear(x, y)) continue;
        const j = (y * SRC.w + x) * 4;
        acc[i * 4] += lin(img[j]);
        acc[i * 4 + 1] += lin(img[j + 1]);
        acc[i * 4 + 2] += lin(img[j + 2]);
        acc[i * 4 + 3] += 1;
      }
    }
    // fourth channel: how much of the strip near this row is his wall or floor and not an object
    const res = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      let seen = 0;
      for (let d = -12; d <= 12; d++) seen += acc[Math.min(n - 1, Math.max(0, i + d)) * 4 + 3];
      res[i * 4 + 3] = Math.min(1, seen / (25 * (STRIP / 2) * 0.8));
      for (const sigma of [10, 40, 160]) {
        let r = 0;
        let gg = 0;
        let b = 0;
        let w = 0;
        const R = Math.ceil(sigma * 2.5);
        // beside the canvas a hidden row takes the wall above it: below the table top his floor
        // is the top's own shadow, which belongs under it and not along the studio wall
        const hidden = side && res[i * 4 + 3] < 0.5;
        for (let d = -R; d <= (hidden ? 0 : R); d++) {
          const q = i + d;
          if (q < 0 || q >= n || !acc[q * 4 + 3]) continue;
          const k = Math.exp(-(d * d) / (2 * sigma * sigma));
          r += acc[q * 4] * k;
          gg += acc[q * 4 + 1] * k;
          b += acc[q * 4 + 2] * k;
          w += acc[q * 4 + 3] * k;
        }
        // enough of the edge seen near this row: done; otherwise widen
        if (w > STRIP * 0.5 * 2) {
          res.set([r / w, gg / w, b / w], i * 4);
          break;
        }
        if (w > 0) res.set([r / w, gg / w, b / w], i * 4);
      }
    }
    return res;
  };
  const rows = [
    line(SRC.h, true, (i, k) => [INSET + k, i]),
    line(SRC.h, true, (i, k) => [SRC.w - 1 - INSET - k, i]),
    line(SRC.w, false, (i, k) => [i, INSET + k]),
    line(SRC.w, false, (i, k) => [i, SRC.h - 1 - INSET - k]),
  ];
  rows.forEach((r, row) => {
    const n = r.length / 4;
    for (let i = 0; i < L; i++) {
      const s = Math.min(n - 1, Math.round((i / (L - 1)) * (n - 1)));
      const o = (row * L + i) * 4;
      out[o] = srgb(r[s * 4]);
      out[o + 1] = srgb(r[s * 4 + 1]);
      out[o + 2] = srgb(r[s * 4 + 2]);
      out[o + 3] = Math.round(r[s * 4 + 3] * 255);
    }
  });
  const t = new THREE.DataTexture(out, L, 4, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

const VERT = /* glsl */ `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uOrig;
uniform sampler2D uIds;
uniform sampler2D uEdge;
uniform vec3 uEye;
uniform vec2 uPitch;
uniform vec2 uTan;
uniform float uFloor;
varying vec3 vW;
${RIM_GLSL}
const float A = ${(SRC.w / SRC.h).toFixed(6)};
const vec4 SIG = vec4(${(SIGNATURE[0] / SRC.w).toFixed(5)}, ${(SIGNATURE[1] / SRC.h).toFixed(5)}, ${(SIGNATURE[2] / SRC.w).toFixed(5)}, ${(SIGNATURE[3] / SRC.h).toFixed(5)});
/** one strip of his brushwork is mirrored out past each edge (frame heights) */
const float S = 0.045;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec4 edgeAt(float row, float t) { return texture2D(uEdge, vec2(clamp(t, 0.0, 1.0), (row + 0.5) / 4.0)); }
float lumi(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }

void main() {
  vec3 d = vW - uEye;
  float cy = d.y * uPitch.x + d.z * uPitch.y;
  float cz = d.y * uPitch.y - d.z * uPitch.x;
  vec2 uv = vec2(0.5 + d.x / (max(cz, 1e-3) * uTan.x) * 0.5, 0.5 - cy / (max(cz, 1e-3) * uTan.y) * 0.5);
  // every texture read happens here, in uniform control flow, with the screen footprint of the
  // unfolded canvas: a pixel quad straddling the frame line takes both branches below, and implicit
  // derivatives there would pick a wrong mip and rule a line down the edge
  vec2 du = dFdx(uv) * vec2(1.0, -1.0);
  vec2 dv = dFdy(uv) * vec2(1.0, -1.0);
  // how far outside the canvas, per axis, in frame heights
  float gx = max(max(-uv.x, uv.x - 1.0), 0.0) * A;
  float gy = max(max(-uv.y, uv.y - 1.0), 0.0);
  float dist = length(vec2(gx, gy));
  // his brushwork: inside, in place; outside, read on through the same reflection as the rim inside
  // (so the frame line is no fold), for one strip and never repeated
  vec2 m = clamp(uv, vec2(0.0), vec2(1.0));
  float sx = S / A;
  if (uv.x < 0.0) m.x = -min(-uv.x, sx);
  else if (uv.x > 1.0) m.x = 1.0 + min(uv.x - 1.0, sx);
  if (uv.y < 0.0) m.y = -min(-uv.y, S);
  else if (uv.y > 1.0) m.y = 1.0 + min(uv.y - 1.0, S);
  vec2 mf = rimFold(m);
  vec2 mt = vec2(mf.x, 1.0 - mf.y);
  vec3 hi = textureGrad(uOrig, mt, du, dv).rgb;
  vec3 lo = textureLod(uOrig, mt, 4.0).rgb;
  bool sig = mf.x > SIG.x && mf.x < SIG.z && mf.y > SIG.y && mf.y < SIG.w;
  float idHere = textureLod(uIds, vec2(clamp(uv.x, 0.0, 1.0), 1.0 - clamp(uv.y, 0.0, 1.0)), 0.0).r * 255.0;
  float clean = (sig || textureLod(uIds, mt, 0.0).r * 255.0 > 0.5) ? 0.0 : 1.0;
  vec4 side = edgeAt(uv.x < 0.5 ? 0.0 : 1.0, uv.y);
  vec4 cap = edgeAt(uv.y < 0.5 ? 2.0 : 3.0, uv.x);
  if (cz < 0.05) discard;

  if (dist <= 0.0) {
    // inside: only the band where the room feathers the canvas into its own paint; his paint, read
    // through the rim's reflection as on every surface of the scene
    float e = min(min(uv.x, 1.0 - uv.x) * A, min(uv.y, 1.0 - uv.y));
    if (e > 0.045 || idHere > 0.5) discard;
    gl_FragColor = vec4(hi, 1.0 - smoothstep(0.03, 0.045, e));
    #include <colorspace_fragment>
    return;
  }
  // world-scale irregularity so no straight line marks where anything hands over
  vec2 wp = uFloor > 0.5 ? vW.xz : vW.xy;
  float j = (noise(wp * 2.3) - 0.5) * 0.05 + (noise(wp * 9.0) - 0.5) * 0.015;
  // the canvas's own colour at this row (beside it) or column (above, below)
  float wx = gx / max(gx + gy, 1e-5);
  vec3 low = mix(cap.rgb, side.rgb, wx);
  // rows the table hides from the strip carry the colour bridged from his wall round them, without
  // his grain (there is none of it to mirror there)
  float seen = smoothstep(0.25, 0.85, mix(cap.a, side.a, wx));
  // right at the edge the strip's own local colour, so the canvas runs straight on
  low = mix(mix(low, lo, clean), low, smoothstep(0.0, 0.05, dist + j * 0.3));
  // the mirrored grain gives way, before the mirror's limit, to grain of the same strength that
  // never repeats: long soft strokes along the edge, as his background is laid
  float g1 = clamp(lumi(hi) / max(lumi(lo), 0.003), 0.7, 1.4);
  vec2 sp = gx > gy ? vec2(wp.x * 7.0, wp.y * 1.6) : vec2(wp.x * 1.6, wp.y * 7.0);
  if (uFloor > 0.5 && gx <= gy) sp = vec2(wp.x * 1.6, wp.y * 6.0);
  float g2 = 1.0 + (noise(sp) - 0.5) * 0.12 + (noise(sp * 3.1 + 7.0) - 0.5) * 0.06;
  float mir = clean * seen * (1.0 - smoothstep(0.45 * S, 0.95 * S, dist + j * 0.4));
  float grain = mix(g2, g1, mir);
  vec3 col = low * mix(1.0, grain, 1.0 - smoothstep(0.12, 0.3, dist + j));
  float alpha = 1.0 - smoothstep(0.08, 0.45, dist + j);
  if (alpha <= 0.002) discard;
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}
`;
