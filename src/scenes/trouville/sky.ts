import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { Ring } from './traces';

/**
 * One sky all round. The painter's own sky stays exactly where he put it and
 * passes, over a broad brushy margin, into one continuous overcast in the same
 * mixtures: cream low down, greyer overhead, long level smears of blue-grey
 * cloud. It is a dome fixed in the world about the painter's eye (colour by
 * direction, nothing follows the walker), laid just inside the far wall and
 * starting above the distant coast, town and pier so those stay in view.
 */

/** Sky paint with the standing things brushed out level, so none is left behind its solid self. */
function cleanedSky(a: AtelierContext, erase: Ring[]): THREE.CanvasTexture {
  const img = a.original.image as CanvasImageSource;
  const { width: W, height: H } = a.size;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, W, H);
  const mask = document.createElement('canvas');
  mask.width = W;
  mask.height = H;
  const m = mask.getContext('2d', { willReadFrequently: true })!;
  m.fillStyle = m.strokeStyle = '#fff';
  m.lineWidth = 26;
  m.lineJoin = 'round';
  for (const ring of erase) {
    m.beginPath();
    ring.forEach(([u, v], i) => (i ? m.lineTo(u * W, v * H) : m.moveTo(u * W, v * H)));
    m.closePath();
    m.fill();
    m.stroke();
  }
  const src = g.getImageData(0, 0, W, H);
  const hit = m.getImageData(0, 0, W, H).data;
  const d = src.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; ) {
      if (hit[(y * W + x) * 4] < 128) {
        x++;
        continue;
      }
      let end = x;
      while (end < W && hit[(y * W + end) * 4] >= 128) end++;
      const l = Math.max(0, x - 1);
      const r = Math.min(W - 1, end);
      for (let k = x; k < end; k++) {
        const t = (k - l) / Math.max(1, r - l);
        // carry each side's own strokes inward as well as the blend between them
        const il = (y * W + Math.max(0, l - ((k - l) % 23))) * 4;
        const ir = (y * W + Math.min(W - 1, r + ((r - k) % 23))) * 4;
        for (let ch = 0; ch < 3; ch++) d[(y * W + k) * 4 + ch] = d[il + ch] * (1 - t) + d[ir + ch] * t;
      }
      x = end;
    }
  }
  g.putImageData(src, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
uniform sampler2D uPaint;
uniform vec3 uEye;
uniform vec3 uFwd, uUp;
uniform vec2 uTan;
uniform vec3 uLow, uMid, uHigh, uWarm, uCloud, uCloudLit;
varying vec3 vW;

float h3(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + 1.0), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  return 0.53 * noise(p) + 0.27 * noise(p * 2.07 + 5.3) + 0.13 * noise(p * 4.3 + 1.7) + 0.07 * noise(p * 8.9);
}

void main() {
  vec3 d = normalize(vW - uEye);
  float el = asin(clamp(d.y, -1.0, 1.0));
  float az = atan(d.x, -d.z);

  // level brush weather: the direction squashed in height so clouds lie in long bars
  vec3 q = vec3(d.x, d.y * 4.5, d.z);
  vec3 sky = mix(uLow, uMid, smoothstep(0.03, 0.2, el));
  sky = mix(sky, uHigh, smoothstep(0.22, 0.75, el));
  sky = mix(sky, uWarm, smoothstep(0.42, 0.7, fbm(q * 1.6 + 7.0)) * 0.55);
  float n = fbm(q * 3.1 + 0.6 * fbm(q * 5.0));
  float bar = smoothstep(0.55, 0.72, n) * smoothstep(0.04, 0.16, el);
  sky = mix(sky, uCloud, bar * 0.6);
  sky = mix(sky, uCloudLit, smoothstep(0.55, 0.7, fbm(q * 3.1 + vec3(0.0, -0.45, 0.0))) * (1.0 - bar) * 0.45);
  // small torn scraps of darker cloud, as in his upper sky
  float scrap = smoothstep(0.66, 0.76, fbm(vec3(d.x, d.y * 3.2, d.z) * 8.0 + 3.0)) * smoothstep(0.45, 0.6, noise(q * 1.3 + 21.0)) * smoothstep(0.1, 0.25, el);
  sky = mix(sky, uCloud * 0.86, scrap * 0.55);
  // bristle grain
  sky *= 1.0 + 0.05 * (noise(vec3(d.x * 45.0, d.y * 190.0, d.z * 45.0)) - 0.5) + 0.04 * (noise(d * 230.0) - 0.5);

  // the painter's own sky inside his frame
  vec3 col = sky;
  float z = dot(d, uFwd);
  if (z > 0.05) {
    vec2 uv = vec2(0.5 + d.x / z / (2.0 * uTan.x), 0.5 - dot(d, uUp) / z / (2.0 * uTan.y));
    float j = (fbm(q * 9.0) - 0.5) * 0.09;
    float w = smoothstep(0.012, 0.13, min(uv.x, 1.0 - uv.x) + j) * smoothstep(0.02, 0.16, uv.y + j)
            * step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y);
    if (w > 0.0) col = mix(sky, texture(uPaint, vec2(uv.x, 1.0 - uv.y)).rgb, w);
  }

  // the dome begins above the distant scenery: the town behind stands higher than the sea horizon
  float back = smoothstep(1.9, 2.4, abs(az));
  float side = smoothstep(0.75, 1.2, abs(az)) * (1.0 - back);
  float from = 0.012 + 0.066 * back + 0.026 * side + 0.012 * (noise(vec3(az * 14.0, 3.0, 1.0)) - 0.5);
  float alpha = smoothstep(from, from + 0.035, el);
  if (alpha <= 0.004) discard;
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}
`;

export function buildSky(a: AtelierContext, erase: Ring[], tanHalf: [number, number], pitch: number): void {
  const radius = 90;
  const geo = new THREE.SphereGeometry(radius, 96, 48, 0, Math.PI * 2, 0, Math.PI / 2 + 0.02);
  const paint = cleanedSky(a, erase);
  const lin = (hex: string) => ({ value: new THREE.Color(hex) });
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      uPaint: { value: paint },
      uEye: { value: a.eye.clone() },
      uFwd: { value: new THREE.Vector3(0, Math.sin(pitch), -Math.cos(pitch)) },
      uUp: { value: new THREE.Vector3(0, Math.cos(pitch), Math.sin(pitch)) },
      uTan: { value: new THREE.Vector2(...tanHalf) },
      uLow: lin('#bcb391'),
      uMid: lin('#beb394'),
      uHigh: lin('#a7a895'),
      uWarm: lin('#c5b58e'),
      uCloud: lin('#8f958c'),
      uCloudLit: lin('#cbc0a0'),
    },
  });
  mat.addEventListener('dispose', () => paint.dispose());
  const dome = new THREE.Mesh(geo, mat);
  dome.name = 'continuous sky';
  dome.position.copy(a.eye);
  dome.renderOrder = -1;
  a.scene.add(dome);
}
