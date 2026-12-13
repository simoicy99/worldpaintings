import * as THREE from 'three';
import { artUrl } from '../../atelier';
import * as T from './trace';
import { EYE, FOV, HORIZON, PITCH } from './terrain';
import type { Tools } from './tools';

const DEG = Math.PI / 180;
/** where the museum crop sits on the square empty-landscape plate (public/art/salisbury/surround.webp) */
const SURROUND_RECT: [number, number, number, number] = [0.18, 0.2483333, 0.82, 0.7508333];

/**
 * The far sky: one continuous dome centred on the easel, inside the distant field.
 *
 * Every point of the dome is shaded by its direction from the easel. Where that
 * direction falls on open sky in the painting it carries the painting's own
 * pixel, and from the easel itself it carries the whole painting. Once the visitor walks off, where the painting shows a
 * tree, a branch, leaf fringe or the cathedral instead (the union mask: the
 * traced silhouettes plus every foliage-coloured pixel near them), and
 * everywhere beyond the canvas, it carries the empty landscape: the registered
 * plate with neither church nor trees when it is present, otherwise painted
 * cloud, with a low tree line on the horizon. The dome fades out sideways and
 * overhead into the shared sky, so it has no edge.
 */
export function buildSky(t: Tools): void {
  const { a } = t;
  const W = 840;
  const H = Math.round(W / a.size.aspect);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (!c) return;

  const asp = a.size.aspect;
  const outlines: T.UV[][] = [
    ...T.SKY_TREES,
    ...T.SKY_BUILDINGS,
    T.GARDEN_WALL,
    T.WEST_THICKET,
    T.strip(T.RIGHT_BOUGH, asp),
    T.strip(T.SMALL_TREE_LIMB, asp),
    T.strip(T.SMALL_TREE_BRANCH, asp),
  ];
  const raster = (grow: number): Uint8Array => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#fff';
    c.strokeStyle = '#fff';
    c.lineWidth = grow;
    c.lineJoin = 'round';
    for (const o of outlines) {
      c.beginPath();
      o.forEach(([u, v], i) => (i ? c.lineTo(u * W, v * H) : c.moveTo(u * W, v * H)));
      c.closePath();
      c.fill();
      c.stroke();
    }
    const d = c.getImageData(0, 0, W, H).data;
    const m = new Uint8Array(W * H);
    for (let i = 0; i < m.length; i++) m[i] = d[i * 4] > 100 ? 1 : 0;
    return m;
  };
  const solid = raster(8);
  const near = raster(110);
  c.drawImage(a.original.image as CanvasImageSource, 0, 0, W, H);
  const px = c.getImageData(0, 0, W, H).data;

  // union mask: silhouettes, plus whatever near them is painted in leaf, bark or stone rather than sky
  let mask: Float32Array = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (solid[i] || x < 8 || x >= W - 8 || y < 14) {
        mask[i] = 1;
        continue;
      }
      const r = px[i * 4];
      const g = px[i * 4 + 1];
      const b = px[i * 4 + 2];
      const lum = 0.3 * r + 0.59 * g + 0.11 * b;
      const warm = r - b;
      // anywhere: nothing in this sky is as dark as a twig; near a silhouette: leaf and bark colours too
      if (lum < 96 && warm > -6) mask[i] = 1;
      else if (near[i] && (lum < 104 || warm > 40 || (lum < 124 && warm > 6) || (g > b + 10 && lum < 155))) mask[i] = 1;
    }
  }
  const blur = (src: Float32Array, rad: number, grow: number): Float32Array => {
    const tmp = new Float32Array(W * H);
    const out = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let s = 0;
        let n = 0;
        for (let k = -rad; k <= rad; k++) {
          const xx = x + k;
          if (xx < 0 || xx >= W) continue;
          s += src[y * W + xx];
          n++;
        }
        tmp[y * W + x] = s / n;
      }
    }
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let s = 0;
        let n = 0;
        for (let k = -rad; k <= rad; k++) {
          const yy = y + k;
          if (yy < 0 || yy >= H) continue;
          s += tmp[yy * W + x];
          n++;
        }
        out[y * W + x] = Math.min(1, (s / n) * grow);
      }
    }
    return out;
  };
  mask = blur(mask, 3, 4.5); // closes pin-holes and takes the halo round each dab
  mask = blur(mask, 3, 1.25); // soft edge
  const bytes = new Uint8Array(W * H);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Math.round(mask[i] * 255);
  const maskTex = new THREE.DataTexture(bytes, W, H, THREE.RedFormat, THREE.UnsignedByteType);
  maskTex.unpackAlignment = 1;
  maskTex.magFilter = maskTex.minFilter = THREE.LinearFilter;
  maskTex.needsUpdate = true;

  const tanV = Math.tan((FOV * DEG) / 2);
  const srgb = (hex: string) => new THREE.Color(hex);
  const uniforms: Record<string, THREE.IUniform> = {
    uOrig: { value: a.original },
    uMask: { value: maskTex },
    uSurround: { value: a.original },
    uHasSurround: { value: 0 },
    uRect: { value: new THREE.Vector4(...SURROUND_RECT) },
    uEye: { value: new THREE.Vector3(0, EYE, 0) },
    uTan: { value: new THREE.Vector2(tanV * a.size.aspect, tanV) },
    uPitch: { value: new THREE.Vector2(Math.cos(PITCH * DEG), Math.sin(PITCH * DEG)) },
    uHorizon: { value: HORIZON },
    uZenith: { value: srgb('#5a7a9b') },
    uMid: { value: srgb('#8ba2b8') },
    uLow: { value: srgb('#c8c6bd') },
    uCream: { value: srgb('#e7e0d1') },
    uShade: { value: srgb('#a5a29d') },
    uWarm: { value: srgb('#c9b6a2') },
    uTrees: { value: srgb('#5e6238') },
    uTreesLit: { value: srgb('#8a8450') },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uOrig;
      uniform sampler2D uMask;
      uniform sampler2D uSurround;
      uniform float uHasSurround;
      uniform vec4 uRect;
      uniform vec3 uEye;
      uniform vec2 uTan;
      uniform vec2 uPitch;
      uniform float uHorizon;
      uniform vec3 uZenith, uMid, uLow, uCream, uShade, uWarm, uTrees, uTreesLit;
      varying vec3 vW;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float s = 0.0;
        float a = 0.5;
        for (int i = 0; i < 5; i++) {
          s += a * vnoise(p);
          p = p * 2.03 + vec2(17.3, 9.1);
          a *= 0.5;
        }
        return s;
      }
      // broken-cloud summer sky in the painting's palette, a function of direction only
      vec3 painted(float az, float el) {
        vec3 air = mix(uLow, uMid, smoothstep(0.0, 0.2, el));
        air = mix(air, uZenith, smoothstep(0.15, 0.95, el));
        vec2 q = vec2(az * 3.2, el * 8.5 / (1.0 + el * 1.6));
        float body = fbm(q + vec2(3.7, 1.9));
        float cover = smoothstep(0.43, 0.66, body + 0.12 * (1.0 - smoothstep(0.0, 0.5, el)));
        float lit = fbm(q * 2.1 + vec2(-0.25, 0.6) + 11.0);
        vec3 cloud = mix(uShade, uCream, smoothstep(0.35, 0.7, lit + (body - 0.55)));
        cloud = mix(cloud, uWarm, 0.35 * smoothstep(0.55, 0.3, lit) * smoothstep(0.35, 0.0, el));
        vec3 col = mix(air, cloud, cover * 0.92);
        col *= 0.96 + 0.08 * vnoise(vec2(az * 90.0, el * 140.0));
        // low tree line of the close, standing on the horizon
        float top = 0.008 + 0.013 * fbm(vec2(az * 26.0, 4.0)) + 0.004 * vnoise(vec2(az * 140.0, 1.0));
        float tree = 1.0 - smoothstep(top * 0.75, top, el);
        vec3 leaf = mix(uTrees, uTreesLit, vnoise(vec2(az * 60.0, el * 400.0)) * smoothstep(0.0, top, el));
        return mix(col, mix(leaf, uLow, 0.28), tree);
      }
      void main() {
        vec3 d = normalize(vW - uEye);
        float az = atan(d.x, -d.z);
        float el = atan(d.y, length(d.xz));
        float cz = d.y * uPitch.y - d.z * uPitch.x;
        float cy = d.y * uPitch.x + d.z * uPitch.y;
        float front = step(0.05, cz);
        vec2 uv = vec2(0.5 + d.x / (max(cz, 0.05) * uTan.x) * 0.5, 0.5 - cy / (max(cz, 0.05) * uTan.y) * 0.5);

        vec3 empty = painted(az, el);
        if (uHasSurround > 0.5) {
          vec2 s = uRect.xy + uv * (uRect.zw - uRect.xy);
          float ws = front * smoothstep(0.0, 0.07, s.x) * smoothstep(0.0, 0.07, 1.0 - s.x) * smoothstep(0.0, 0.07, s.y) * step(s.y, 1.0);
          empty = mix(empty, texture2D(uSurround, vec2(clamp(s.x, 0.0, 1.0), 1.0 - clamp(s.y, 0.0, 1.0))).rgb, ws);
        }
        // the painting's own open sky, exactly, wherever the painter saw sky
        vec2 cuv = clamp(uv, 0.0, 1.0);
        float inside = front * step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
        // at the easel nothing is masked: the dome is the painting. The mask comes in as the visitor
        // walks off, when the trees and the church leave their painted places and stand on their own.
        float away = smoothstep(0.6, 4.5, distance(cameraPosition.xz, uEye.xz));
        // off the easel the canvas has no border either: its last tenth dissolves into the wider sky
        // the irregular rim is on at every distance: a narrow feather on the top and both sides only
        float wob = 0.01 * (vnoise(d.xy * 37.0 + 2.3) * 2.0 - 1.0);
        float rim = smoothstep(0.012 + wob, 0.077 + wob, uv.x) * smoothstep(0.012 + wob, 0.077 + wob, 1.0 - uv.x) * smoothstep(0.014 + wob, 0.092 + wob, uv.y);
        float open = inside * rim * (1.0 - away * texture2D(uMask, cuv).r);
        vec3 col = mix(empty, texture2D(uOrig, vec2(cuv.x, 1.0 - cuv.y)).rgb, open);

        float alpha = (1.0 - smoothstep(0.66, 1.08, abs(az))) * (1.0 - smoothstep(0.8, 1.22, el));
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    fog: false,
  });
  mat.addEventListener('dispose', () => {
    maskTex.dispose();
    const s = uniforms.uSurround.value as THREE.Texture;
    if (s !== a.original) s.dispose();
  });

  // the empty landscape plate, when the coordinator has delivered it
  new THREE.TextureLoader().load(
    artUrl('salisbury', 'surround.webp'),
    (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      uniforms.uSurround.value = tex;
      uniforms.uHasSurround.value = 1;
    },
    undefined,
    () => undefined,
  );

  // spherical patch round the easel: 66 degrees either side of the view, from just under the horizon to 72 degrees up
  const R = 400;
  const geo = new THREE.SphereGeometry(R, 72, 40, Math.PI * 1.5 - 66 * DEG, 132 * DEG, Math.PI * 0.5 - 72 * DEG, 73.5 * DEG);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sky:dome';
  mesh.position.set(0, EYE, 0);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  a.scene.add(mesh);
}
