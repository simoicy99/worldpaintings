import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';

/**
 * The open summer sky and the far country all round the hillside, closed inside the world.
 *
 * The shared outdoor shell continues the canvas with the side studies, and the left study
 * repeats the pear tree and the meal beside the canvas's edge; from the walk that reads as a
 * second tree painted on a wall. This dome (inside the shell, outside every built thing) is
 * transparent over the canvas as the painter sees it, so the opening keeps the shell's plate,
 * and everywhere else shows:
 *  - Bruegel's milky sky, taken row by row from the clean left edge of the canvas, rising to a
 *    slightly deeper zenith with faint drifting cloud banks;
 *  - below the horizon the far country of the left edge (blue hills, woods, ripe fields)
 *    hazed toward the horizon, its skyline rolling gently with the heading.
 */

const DOME_R = 265;

/** 0 at the painter's eye, 1 once the visitor is a few steps away (a jump in place stays 0) */
export function leftThePainter(cam: THREE.Vector3, eye: THREE.Vector3): number {
  const d = Math.hypot(cam.x - eye.x, cam.z - eye.z) + 0.3 * Math.abs(cam.y - eye.y);
  const t = Math.min(1, Math.max(0, (d - 0.35) / 2.2));
  return t * t * (3 - 2 * t);
}

export function buildSky(a: AtelierContext, cam: { fov: number; pitch: number }): THREE.Mesh | null {
  const img = a.original.image as CanvasImageSource;
  const W = 420;
  const H = Math.round(W / a.size.aspect);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data;
  const strip = (u0: number, u1: number, v: number, dv = 0.015): [number, number, number] => {
    const acc = [0, 0, 0];
    let n = 0;
    const ya = Math.max(0, Math.round((v - dv) * H));
    const yb = Math.min(H - 1, Math.round((v + dv) * H));
    for (let y = ya; y <= yb; y++) {
      for (let x = Math.round(u0 * W); x < Math.round(u1 * W); x++) {
        const i = (y * W + x) * 4;
        acc[0] += d[i];
        acc[1] += d[i + 1];
        acc[2] += d[i + 2];
        n++;
      }
    }
    return n ? [acc[0] / n, acc[1] / n, acc[2] / n] : [200, 196, 180];
  };
  // the left edge column, row by row: the canvas's only clean sky and far country
  const edge = document.createElement('canvas');
  edge.width = 1;
  edge.height = 256;
  const e2d = edge.getContext('2d');
  if (!e2d) return null;
  for (let r = 0; r < 256; r++) {
    const v = r / 255;
    const [R, G, B] = strip(0.004, 0.06, v);
    e2d.fillStyle = `rgb(${R | 0},${G | 0},${B | 0})`;
    e2d.fillRect(0, r, 1, 1);
  }
  const edgeTex = new THREE.CanvasTexture(edge);
  edgeTex.colorSpace = THREE.SRGBColorSpace;
  edgeTex.minFilter = THREE.LinearFilter;
  edgeTex.generateMipmaps = false;
  const top = strip(0.02, 0.3, 0.03, 0.03);
  const zenith = new THREE.Color().setRGB((top[0] / 255) * 0.9, (top[1] / 255) * 0.92, (top[2] / 255) * 0.97, THREE.SRGBColorSpace);
  const hz = strip(0.2, 0.42, 0.265, 0.012);
  const haze = new THREE.Color().setRGB(hz[0] / 255, hz[1] / 255, hz[2] / 255, THREE.SRGBColorSpace);
  // the green valley under the haze
  const vg = strip(0.18, 0.45, 0.36, 0.02);
  const valley = new THREE.Color().setRGB(vg[0] / 255, vg[1] / 255, vg[2] / 255, THREE.SRGBColorSpace);

  const tanV = Math.tan((cam.fov * Math.PI) / 360);
  const tanH = tanV * a.size.aspect;
  const P = (cam.pitch * Math.PI) / 180;
  const eye = a.eye.clone();
  const geo = new THREE.SphereGeometry(DOME_R, 96, 48);
  geo.translate(eye.x, eye.y, eye.z);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uEye: { value: eye },
      uCam: { value: new THREE.Vector4(tanH, tanV, Math.cos(P), Math.sin(P)) },
      uPitch: { value: P },
      uEdge: { value: edgeTex },
      uZenith: { value: zenith },
      uHaze: { value: haze },
      uValley: { value: valley },
      uGone: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uEye;
      uniform vec4 uCam;
      uniform float uPitch;
      uniform sampler2D uEdge;
      uniform vec3 uZenith;
      uniform vec3 uHaze;
      uniform vec3 uValley;
      uniform float uGone;
      varying vec3 vW;
      float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 x) {
        vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
      vec3 painterUV(vec3 d) {
        float cy = d.y * uCam.z + d.z * uCam.w;
        float cz = d.y * uCam.w - d.z * uCam.z;
        if (cz <= 1e-4) return vec3(-1.0, -1.0, 0.0);
        return vec3(0.5 + d.x / (cz * uCam.x) * 0.5, 0.5 - cy / (cz * uCam.y) * 0.5, 1.0);
      }
      void main() {
        vec3 d = normalize(vW - uEye);
        float el = asin(clamp(d.y, -1.0, 1.0));
        float az = atan(d.x, -d.z);
        // the far skyline rolls a little with the heading
        float roll = (fbm(vec3(az * 2.2, 0.0, 3.0)) - 0.5) * 0.035 + (fbm(vec3(az * 9.0, 1.0, 7.0)) - 0.5) * 0.008;
        float e = el - roll * smoothstep(0.12, 0.0, abs(el));
        float vr = 0.5 - tan(clamp(e - uPitch, -1.3, 1.3)) / uCam.y * 0.5;
        // below the skyline the rows wander with the heading, so woods and fields lie in patches
        float wob = (fbm(vec3(az * 7.0, e * 24.0, 5.0)) - 0.5) * 0.16 + (fbm(vec3(az * 23.0, e * 70.0, 8.0)) - 0.5) * 0.05;
        float vl = vr + wob * smoothstep(0.0, -0.02, e);
        vec3 col = texture2D(uEdge, vec2(0.5, 1.0 - clamp(vl, 0.04, 0.6))).rgb;
        // sky: deeper toward the zenith, a few soft banks of cloud
        float up = smoothstep(0.0, 0.3, e);
        col = mix(col, uZenith, smoothstep(0.0, 1.3, -vr));
        float band = fbm(vec3(az * 2.4, e * 9.0, 4.0)) + 0.5 * fbm(vec3(az * 6.5, e * 25.0, 9.0));
        col *= 1.0 + up * (0.07 * smoothstep(0.6, 1.05, band) - 0.025);
        // land: fields and woods in patches, hazed toward the horizon
        if (e < 0.0) {
          // the canvas's far land is pale: blue hills and a silver bay over a green valley with
          // ripe fields in it, all under a summer haze that thickens toward the skyline
          float patchy = fbm(vec3(az * 14.0, e * 60.0, 2.0));
          vec3 land = mix(uValley, col, 0.35) * (0.85 + 0.3 * patchy);
          // a silvery haze that thickens toward the skyline and settles into the sky itself at
          // the horizon, so the far country meets the sky as haze, not a bright seam
          float h = smoothstep(-0.14, 0.0, e);
          vec3 hz = mix(uHaze, col, h);
          col = mix(land, hz, 0.25 + 0.72 * h);
        }
        // over the canvas, as the painter sees it, the shell's plate stands for the land;
        // the dome keeps its own summer sky right across the frame, so no straight edge
        // cuts the skyline where the canvas meets the open country around it
        vec3 q = painterUV(d);
        float alpha = 1.0;
        if (q.z > 0.5) {
          float m = min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y));
          float window = 1.0 - smoothstep(-0.012, 0.004, m);
          // reveal the painted fields, village and foreground only well below the skyline;
          // the dome's own hazed country carries the pale skyline band, in frame and out, as one
          float land = smoothstep(-0.005, -0.05, e);
          alpha = 1.0 - window * land;
        }
        // once the visitor has left the painter's place the dome closes over the canvas too,
        // so the shell's plate (with its erased, smeared crown) never stands as a far wall
        alpha = mix(alpha, 1.0, uGone);
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    fog: false,
    transparent: true,
    depthWrite: false,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.name = 'harvesters:sky-dome';
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  dome.onBeforeRender = (_r, _s, camera) => {
    mat.uniforms.uGone.value = leftThePainter(camera.position, eye);
  };
  dome.addEventListener('removed', () => {
    edgeTex.dispose();
    geo.dispose();
    mat.dispose();
  });
  a.scene.add(dome);
  return dome;
}

/**
 * The sky behind the pear's crown. The crown's outline is erased from the shell's plate, so the
 * many gaps of open sky between its leaves would show the plate's smeared fill (grey, with ghosts
 * of limbs). A far panel (beyond everything built, inside the dome) carries the canvas's own sky
 * there, with every painted leaf and twig replaced by the sky either side of it along the row:
 * from the painter's place the gaps hold Bruegel's sky exactly; from the walk the panel is only sky.
 */
export function buildCrownSky(a: AtelierContext, ring: Array<[number, number]>, maxV: number, depth = 150): THREE.Mesh | null {
  const img = a.original.image as CanvasImageSource;
  const W = 760;
  const H = Math.round(W / a.size.aspect);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(img, 0, 0, W, H);
  const im = g.getImageData(0, 0, W, H);
  const d = im.data;
  const pad = 0.018;
  const span = (v: number): [number, number] | null => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const dv of [-pad, 0, pad]) {
      const s = scan(ring, v + dv);
      if (!s) continue;
      lo = Math.min(lo, s[0]);
      hi = Math.max(hi, s[1]);
    }
    return hi > lo ? [lo - pad, hi + pad] : null;
  };
  const isSky = (i: number) => {
    const r = d[i] / 255;
    const gg = d[i + 1] / 255;
    const b = d[i + 2] / 255;
    const l = 0.3 * r + 0.59 * gg + 0.11 * b;
    return l > 0.6 || (b > gg && l > 0.5);
  };
  const yMax = Math.round(maxV * H);
  const replaced = new Uint8Array(W * H);
  const row = new Float32Array(W * 3);
  for (let y = 0; y <= yMax; y++) {
    const s = span(y / H);
    if (!s) continue;
    const x0 = Math.max(0, Math.floor(s[0] * W));
    const x1 = Math.min(W - 1, Math.ceil(s[1] * W));
    const sky: number[] = [];
    for (let x = 0; x < W; x++) if (isSky((y * W + x) * 4)) sky.push(x);
    for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) row[x * 3 + c] = d[(y * W + x) * 4 + c];
    let k = 0;
    for (let x = x0; x <= x1; x++) {
      const i = (y * W + x) * 4;
      if (isSky(i)) continue;
      while (k < sky.length && sky[k] < x) k++;
      const L = k > 0 ? sky[k - 1] : -1;
      const R = k < sky.length ? sky[k] : -1;
      // inside dense foliage (no sky close by on either side) the painted leaves stay
      const near = Math.min(L >= 0 ? x - L : 1e9, R >= 0 ? R - x : 1e9);
      if (near > 9) continue;
      // a few pixels' average either side, so one stray light pixel does not streak
      const avg = (x: number, dir: number, c: number) => {
        let s2 = 0;
        let n = 0;
        for (let j = 0; j < 4; j++) {
          const xx = x + dir * j;
          if (xx < 0 || xx >= W || !isSky((y * W + xx) * 4)) continue;
          s2 += d[(y * W + xx) * 4 + c];
          n++;
        }
        return n ? s2 / n : d[(y * W + x) * 4 + c];
      };
      for (let c = 0; c < 3; c++) {
        let v: number;
        if (L >= 0 && R >= 0) {
          const t = (x - L) / (R - L);
          v = avg(L, -1, c) * (1 - t) + avg(R, 1, c) * t;
        } else if (L >= 0) v = avg(L, -1, c);
        else if (R >= 0) v = avg(R, 1, c);
        else v = [205, 200, 186][c];
        row[x * 3 + c] = v;
      }
      replaced[y * W + x] = 1;
    }
    for (let x = x0; x <= x1; x++) for (let c = 0; c < 3; c++) d[(y * W + x) * 4 + c] = row[x * 3 + c];
  }
  // soften the filled sky down the columns (rows were filled independently)
  const src = new Uint8ClampedArray(d);
  for (let y = 0; y <= yMax; y++) {
    for (let x = 0; x < W; x++) {
      if (!replaced[y * W + x]) continue;
      for (let c = 0; c < 3; c++) {
        let s2 = 0;
        let n = 0;
        for (let j = -3; j <= 3; j++) {
          const yy = y + j;
          if (yy < 0 || yy >= H) continue;
          s2 += src[(yy * W + x) * 4 + c];
          n++;
        }
        d[(y * W + x) * 4 + c] = s2 / n;
      }
    }
  }
  g.putImageData(im, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;

  // the panel: cells of the canvas grid inside the (padded) crown, at one far depth
  const pos: number[] = [];
  const uv: number[] = [];
  const step = 0.008;
  const P = (u: number, v: number) => {
    const p = a.pixel(u, v, depth);
    pos.push(p.x, p.y, p.z);
    uv.push(u, 1 - v);
  };
  for (let v = 0; v < maxV - 1e-6; v += step) {
    const v1 = Math.min(maxV, v + step);
    for (let u = 0; u < 1 - 1e-6; u += step) {
      const u1 = Math.min(1, u + step);
      const s = span(Math.min(v1, (v + v1) / 2));
      if (!s || u1 < s[0] || u > s[1]) continue;
      P(u, v);
      P(u, v1);
      P(u1, v1);
      P(u, v);
      P(u1, v1);
      P(u1, v);
    }
  }
  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false, side: THREE.DoubleSide, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'pear-tree:sky-behind-the-crown';
  mesh.frustumCulled = false;
  // it belongs to the painter's view alone: gone as the visitor leaves his place (the dome takes over)
  const eye = a.eye.clone();
  mesh.onBeforeRender = (_r, _s, camera) => {
    mat.opacity = 1 - leftThePainter(camera.position, eye);
  };
  mesh.addEventListener('removed', () => {
    tex.dispose();
    geo.dispose();
    mat.dispose();
  });
  a.scene.add(mesh);
  return mesh;
}

function scan(ring: Array<[number, number]>, v: number): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [u0, v0] = ring[j];
    const [u1, v1] = ring[i];
    if ((v0 <= v && v1 > v) || (v1 <= v && v0 > v)) {
      const u = u0 + ((v - v0) / (v1 - v0)) * (u1 - u0);
      lo = Math.min(lo, u);
      hi = Math.max(hi, u);
    }
  }
  return hi > lo ? [lo, hi] : null;
}
