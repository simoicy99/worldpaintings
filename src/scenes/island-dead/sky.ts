import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { Ring } from './traces';
import { NOISE_GLSL } from './pigment';
import { fbm, Merger, seeded } from './util';
import { stillWater } from './water';

/**
 * The night around the island, closed inside the world:
 *
 *  - a sky dome 220 m out: one continuous night built from the panel's own open sky (its colour by
 *    height, with drawn cloud and brush grain), the panel itself showing where the painter looks
 *    and dissolving into it well inside its edges;
 *  - still water under the whole night (water.ts), as dark as the panel's, mirroring the island;
 *  - the far indigo shore of the rear study, low hills from 60 degrees round behind to -60
 *    degrees, with a pale villa and a clump of cypresses behind the painter.
 */
export interface SkyCamera {
  fov: number;
  pitch: number;
}

const DOME_R = 220;

export function buildSurroundings(a: AtelierContext, outlines: Ring[], cam: SkyCamera): void {
  const img = a.original.image as HTMLImageElement;
  const W = a.size.width;
  const H = a.size.height;
  const tanV = Math.tan((cam.fov * Math.PI) / 360);
  const tanH = tanV * a.size.aspect;
  const P = (cam.pitch * Math.PI) / 180;
  const camU = new THREE.Vector4(tanH, tanV, Math.cos(P), Math.sin(P));

  /* ------------------------------------------------------------ clean sky plate */
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c2d = canvas.getContext('2d', { willReadFrequently: true });
  if (!c2d) return;
  c2d.drawImage(img, 0, 0, W, H);
  const d = c2d.getImageData(0, 0, W, H).data;
  // where the panel is not open sky: the island, the trees, the boat, softened outward
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = W;
  maskCanvas.height = H;
  const m2d = maskCanvas.getContext('2d', { willReadFrequently: true });
  if (!m2d) return;
  m2d.fillStyle = '#000';
  m2d.fillRect(0, 0, W, H);
  const silhouettes = (ctx: CanvasRenderingContext2D) => {
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = W * 0.016;
    ctx.lineJoin = 'round';
    for (const o of outlines) {
      ctx.beginPath();
      o.forEach(([u, v], i) => (i ? ctx.lineTo(u * W, v * H) : ctx.moveTo(u * W, v * H)));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  };
  m2d.filter = `blur(${Math.round(W * 0.008)}px)`;
  silhouettes(m2d);
  m2d.filter = 'none';
  silhouettes(m2d);
  const open = m2d.getImageData(0, 0, W, H).data;

  const clean = new THREE.CanvasTexture(canvas);
  clean.colorSpace = THREE.SRGBColorSpace;
  const mask = new THREE.CanvasTexture(maskCanvas);

  // the sky's own colour by height, left and right, from its open pixels only
  const profile = document.createElement('canvas');
  profile.width = 2;
  profile.height = 256;
  const e2d = profile.getContext('2d');
  if (!e2d) return;
  const rows = [0, 1].map((side) => {
    const out: Array<[number, number, number] | null> = [];
    for (let r = 0; r < 256; r++) {
      const y = Math.min(H - 1, Math.round((0.012 + (r / 255) * 0.76) * H));
      const acc = [0, 0, 0];
      let n = 0;
      for (let x = Math.round((side ? 0.55 : 0.02) * W); x < (side ? 0.98 : 0.45) * W; x += 3) {
        const i = (y * W + x) * 4;
        if (open[i] > 4) continue;
        acc[0] += d[i];
        acc[1] += d[i + 1];
        acc[2] += d[i + 2];
        n++;
      }
      out.push(n > 8 ? [acc[0] / n, acc[1] / n, acc[2] / n] : null);
    }
    return out;
  });
  const smoothed = rows.map((out) => {
    const filled = out.map((v, r) => v ?? out.slice(0, r).reverse().find(Boolean) ?? out.find(Boolean) ?? [20, 30, 40]);
    return filled.map((_, r) => {
      const win = filled.slice(Math.max(0, r - 14), r + 15);
      return [0, 1, 2].map((k) => win.reduce((t, v) => t + v[k], 0) / win.length);
    });
  });
  smoothed.forEach((col, side) =>
    col.forEach(([R, G, B], r) => {
      e2d.fillStyle = `rgb(${R | 0},${G | 0},${B | 0})`;
      e2d.fillRect(side, r, 1, 1);
    }),
  );
  const profileTex = new THREE.CanvasTexture(profile);
  profileTex.colorSpace = THREE.SRGBColorSpace;
  profileTex.minFilter = THREE.LinearFilter;
  profileTex.generateMipmaps = false;
  const tone = (rgb: number[], k = 1) => new THREE.Color().setRGB((rgb[0] / 255) * k, (rgb[1] / 255) * k, (rgb[2] / 255) * k, THREE.SRGBColorSpace);
  const zenith = tone(smoothed[0][0], 0.78);
  const hzCol = tone(smoothed[0][250]);
  // the near-black of the painted water, low and left
  const sea = [0, 0, 0];
  let n = 0;
  for (let y = Math.round(0.95 * H); y < 0.98 * H; y += 2) {
    for (let x = Math.round(0.05 * W); x < 0.3 * W; x += 3) {
      const i = (y * W + x) * 4;
      sea[0] += d[i];
      sea[1] += d[i + 1];
      sea[2] += d[i + 2];
      n++;
    }
  }
  const seaCol = tone(sea.map((v) => v / n));

  const eye = a.eye.clone();
  const common = {
    uEye: { value: eye },
    uCam: { value: camU },
  };
  const PAINTER = /* glsl */ `
    uniform vec3 uEye;
    uniform vec4 uCam; // tanH, tanV, cos pitch, sin pitch
    // painter's image point (top-left v) of a world direction; z <= 0 behind him
    vec3 painterUV(vec3 d) {
      float cy = d.y * uCam.z + d.z * uCam.w;
      float cz = d.y * uCam.w - d.z * uCam.z;
      if (cz <= 1e-4) return vec3(-1.0, -1.0, 0.0);
      return vec3(0.5 + d.x / (cz * uCam.x) * 0.5, 0.5 - cy / (cz * uCam.y) * 0.5, 1.0);
    }
    float insideFrame(vec2 uv, float margin) {
      return smoothstep(0.0, margin, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
    }
  `;
  const VERT = /* glsl */ `
    varying vec3 vW;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vW = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }
  `;

  /* ------------------------------------------------------------ sky dome */
  {
    const geo = new THREE.SphereGeometry(DOME_R, 96, 40, 0, Math.PI * 2, 0, Math.PI * 0.53);
    geo.translate(eye.x, eye.y, eye.z);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...common, uClean: { value: clean }, uMask: { value: mask }, uProfile: { value: profileTex }, uZenith: { value: zenith }, uPitch: { value: P }, uHalfH: { value: Math.atan(tanH) } },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D uClean;
        uniform sampler2D uMask;
        uniform sampler2D uProfile;
        uniform vec3 uZenith;
        uniform float uPitch;
        uniform float uHalfH;
        varying vec3 vW;
        ${PAINTER}
        ${NOISE_GLSL}
        void main() {
          vec3 d = normalize(vW - uEye);
          float el = asin(clamp(d.y, -1.0, 1.0));
          float az = atan(d.x, -d.z);
          // one continuous night: the panel's gradient by height, all the way round
          float vr = 0.5 - tan(clamp(el - uPitch, -1.3, 1.3)) / uCam.y * 0.5;
          float row = clamp((vr - 0.012) / 0.76, 0.0, 1.0);
          float wr = smoothstep(-uHalfH, uHalfH, az);
          wr = mix(wr, 0.5, smoothstep(1.3, 3.1416, abs(az)));
          vec3 col = mix(texture2D(uProfile, vec2(0.25, 1.0 - row)).rgb, texture2D(uProfile, vec2(0.75, 1.0 - row)).rgb, wr);
          col = mix(col, uZenith, smoothstep(0.0, 1.6, -vr));
          // long drawn cloud and the grain of broad horizontal strokes, seamless in every direction
          vec3 dir = vec3(d.x, d.y * 7.0, d.z);
          float band = idFbm(dir * 2.4 + 4.0);
          float stroke = idNoise(vec3(d.x * 9.0, d.y * 120.0, d.z * 9.0));
          float fine = idNoise(d * 170.0);
          col *= 1.0 + 0.55 * (band - 0.47) * smoothstep(0.0, 0.12, el) + 0.09 * (stroke - 0.5) + 0.06 * (fine - 0.5);
          float glow = exp(-pow((az - 3.5) * 0.7, 2.0)) + exp(-pow((az + 2.8) * 0.7, 2.0));
          col += vec3(0.03, 0.018, 0.012) * glow * exp(-max(el, 0.0) * 9.0);
          // the panel's own open sky where the painter looks, dissolving well before its edges
          vec3 q = painterUV(d);
          if (q.z > 0.5) {
            float k = insideFrame(q.xy, 0.09) * (1.0 - texture2D(uMask, vec2(q.x, 1.0 - q.y)).r);
            if (k > 0.0) col = mix(col, texture2D(uClean, vec2(q.x, 1.0 - q.y)).rgb, k);
          }
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `,
      side: THREE.BackSide,
      fog: false,
      depthWrite: true,
    });
    const dome = new THREE.Mesh(geo, mat);
    dome.name = 'night sky dome';
    dome.frustumCulled = false;
    dome.renderOrder = -1;
    a.scene.add(dome);
  }

  /* ------------------------------------------------------------ still water */
  a.scene.add(stillWater(seaCol, hzCol));

  /* ------------------------------------------------------------ far shore, villa and cypresses */
  {
    const m = new Merger();
    /** One band of low hills round behind the painter, fading out at its ends. */
    const layer = (R0: number, seedA: number, base: number, amp: number, low: THREE.Color, high: THREE.Color, from: number, to: number, jag = 0): void => {
      const a0 = (from * Math.PI) / 180;
      const a1 = (to * Math.PI) / 180;
      const n = 140;
      const pos: number[] = [];
      const col: number[] = [];
      const idx: number[] = [];
      for (let j = 0; j <= n; j++) {
        const az = a0 + ((a1 - a0) * j) / n;
        const ends = Math.min(1, (az - a0) / 0.5, (a1 - az) / 0.5);
        const hgt =
          (base + amp * (0.5 + 0.5 * fbm(az * 2.2 + seedA, 0.3, 1.7 + seedA, 4)) + 0.5 * amp * Math.max(0, Math.sin(az * 1.3 + seedA)) + jag * fbm(az * 14 + seedA, 1.1, 0.4, 3)) *
          Math.max(0, ends);
        const x = Math.sin(az);
        const z = -Math.cos(az);
        const rows: Array<[number, number, THREE.Color]> = [
          [R0, -1, low],
          [R0 - 4, hgt * 0.55, low.clone().lerp(high, 0.5)],
          [R0 - 7, Math.max(0.2, hgt), high],
        ];
        for (const [r, y, c] of rows) {
          pos.push(x * r, y, z * r);
          col.push(c.r, c.g, c.b);
        }
      }
      for (let j = 0; j < n; j++) for (let k = 0; k < 2; k++) {
        const p0 = j * 3 + k;
        idx.push(p0, p0 + 3, p0 + 1, p0 + 1, p0 + 3, p0 + 4);
      }
      const ridge = new THREE.BufferGeometry();
      ridge.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      ridge.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      ridge.setIndex(idx);
      ridge.computeVertexNormals();
      m.add(ridge);
    };
    // far blue range, nearer ridge, and a low dark shore at the waterline, each darker than the last
    layer(208, 5.1, 9, 20, new THREE.Color('#1c2733'), new THREE.Color('#26344a'), 48, 312);
    layer(190, 0, 5, 12, new THREE.Color('#10141d'), new THREE.Color('#1a2130'), 60, 300);
    layer(128, 2.4, 0.8, 3.2, new THREE.Color('#0b0e13'), new THREE.Color('#12161d'), 78, 282, 1.2);
    // small cypresses along the low shore
    {
      const r = seeded(77);
      for (let k = 0; k < 14; k++) {
        const az = ((95 + r() * 170) * Math.PI) / 180;
        const hgt = 3.2 + r() * 3.4;
        const cone = new THREE.ConeGeometry(0.32 + r() * 0.16, hgt, 6);
        cone.translate(Math.sin(az) * 126, hgt / 2, -Math.cos(az) * 126);
        m.add(cone, new THREE.Color('#080b0c'));
      }
    }
    // the villa and its cypresses, behind and a little left of the painter (rear study)
    const vaz = (196 * Math.PI) / 180;
    const vx = Math.sin(vaz) * 172;
    const vz = -Math.cos(vaz) * 172;
    m.box([vx, 3.0, vz], [11, 6, 7], new THREE.Color('#5c4a36'), vaz);
    m.box([vx, 6.4, vz], [12, 0.8, 8], new THREE.Color('#3c3026'), vaz);
    m.box([vx + 9, 2.2, vz + 3], [6, 4.4, 5], new THREE.Color('#4f4031'), vaz);
    for (let k = 0; k < 7; k++) {
      const cz = new THREE.ConeGeometry(1.1, 11 + (k % 3) * 3, 8);
      cz.translate(vx - 12 - k * 3.2, (11 + (k % 3) * 3) / 2, vz - 2 + (k % 2) * 3);
      m.add(cz, new THREE.Color('#0f130f'));
    }
    const mat = a.material('#ffffff');
    mat.vertexColors = true;
    m.mesh('far shore, villa and cypresses', mat, a.scene);
  }
}
