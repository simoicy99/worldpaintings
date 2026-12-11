import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { Ring } from './traces';
import { fbm, Merger, seeded } from './util';

/**
 * The night around the island, closed inside the world so no generated study stands on the
 * horizon as a giant wall:
 *
 *  - a sky dome 220 m out. Seen from the painter's eye inside the panel it is Böcklin's own sky,
 *    with the island's silhouette cleared row by row from the sky either side of it; outside the
 *    panel each elevation keeps the colour of the panel's own edge columns, darkening to the
 *    zenith and evening out behind the painter;
 *  - still water everywhere outside the panel's view of the lake, as dark as the panel's water,
 *    with a faint sheen of sky at grazing angles and long slow ripples;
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
  const data = c2d.getImageData(0, 0, W, H);
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = W;
  maskCanvas.height = H;
  const m2d = maskCanvas.getContext('2d', { willReadFrequently: true });
  if (!m2d) return;
  m2d.fillStyle = '#fff';
  m2d.strokeStyle = '#fff';
  m2d.lineWidth = Math.max(10, W * 0.009);
  m2d.lineJoin = 'round';
  for (const o of outlines) {
    m2d.beginPath();
    o.forEach(([u, v], i) => (i ? m2d.lineTo(u * W, v * H) : m2d.moveTo(u * W, v * H)));
    m2d.closePath();
    m2d.fill();
    m2d.stroke();
  }
  const mask = m2d.getImageData(0, 0, W, H).data;
  const d = data.data;
  const rnd = seeded(26);
  const span = 6;
  for (let y = 0; y < H; y++) {
    let x = 0;
    while (x < W) {
      if (!mask[(y * W + x) * 4]) {
        x++;
        continue;
      }
      const x0 = x;
      while (x < W && mask[(y * W + x) * 4]) x++;
      const x1 = x; // exclusive
      const side = (from: number, dir: number): [number, number, number] => {
        const acc = [0, 0, 0];
        let n = 0;
        for (let k = 1; k <= span; k++) {
          const xx = from + dir * k;
          if (xx < 0 || xx >= W) continue;
          const i = (y * W + xx) * 4;
          acc[0] += d[i];
          acc[1] += d[i + 1];
          acc[2] += d[i + 2];
          n++;
        }
        return n ? [acc[0] / n, acc[1] / n, acc[2] / n] : [20, 26, 30];
      };
      const L = side(x0, -1);
      const R = x1 < W ? side(x1 - 1, 1) : L;
      const Lc = x0 > 0 ? L : R;
      for (let xx = x0; xx < x1; xx++) {
        const t = (xx - x0 + 0.5) / Math.max(1, x1 - x0);
        const i = (y * W + xx) * 4;
        const jitter = (rnd() - 0.5) * 3;
        d[i] = Lc[0] + (R[0] - Lc[0]) * t + jitter;
        d[i + 1] = Lc[1] + (R[1] - Lc[1]) * t + jitter;
        d[i + 2] = Lc[2] + (R[2] - Lc[2]) * t + jitter;
      }
    }
  }
  c2d.putImageData(data, 0, 0);
  const clean = new THREE.CanvasTexture(canvas);
  clean.colorSpace = THREE.SRGBColorSpace;
  clean.generateMipmaps = true;
  clean.minFilter = THREE.LinearMipmapLinearFilter;

  // edge columns, smoothed down the rows, for the sky beyond the panel's sides
  const edge = document.createElement('canvas');
  edge.width = 2;
  edge.height = 256;
  const e2d = edge.getContext('2d');
  if (!e2d) return;
  const strip = (u0: number, u1: number, v: number): [number, number, number] => {
    const acc = [0, 0, 0];
    let n = 0;
    const ya = Math.max(0, Math.round((v - 0.02) * H));
    const yb = Math.min(H - 1, Math.round((v + 0.02) * H));
    for (let y = ya; y <= yb; y += 2) {
      for (let x = Math.round(u0 * W); x < Math.round(u1 * W); x += 2) {
        const i = (y * W + x) * 4;
        acc[0] += d[i];
        acc[1] += d[i + 1];
        acc[2] += d[i + 2];
        n++;
      }
    }
    return [acc[0] / n, acc[1] / n, acc[2] / n];
  };
  for (let r = 0; r < 256; r++) {
    const v = r / 255;
    for (const [col, u0, u1] of [[0, 0.004, 0.035], [1, 0.965, 0.996]] as Array<[number, number, number]>) {
      const [R, G, B] = strip(u0, u1, v);
      e2d.fillStyle = `rgb(${R | 0},${G | 0},${B | 0})`;
      e2d.fillRect(col, r, 1, 1);
    }
  }
  const edgeTex = new THREE.CanvasTexture(edge);
  edgeTex.colorSpace = THREE.SRGBColorSpace;
  edgeTex.minFilter = THREE.LinearFilter;
  edgeTex.generateMipmaps = false;
  const top = strip(0.05, 0.95, 0.02);
  const zenith = new THREE.Color().setRGB((top[0] / 255) * 0.8, (top[1] / 255) * 0.8, (top[2] / 255) * 0.85, THREE.SRGBColorSpace);
  const sea = strip(0.05, 0.3, 0.965);
  const seaCol = new THREE.Color().setRGB(sea[0] / 255, sea[1] / 255, sea[2] / 255, THREE.SRGBColorSpace);
  const hz = strip(0.004, 0.035, 0.76);
  const hzCol = new THREE.Color().setRGB(hz[0] / 255, hz[1] / 255, hz[2] / 255, THREE.SRGBColorSpace);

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
      uniforms: {
        ...common,
        uClean: { value: clean },
        uEdge: { value: edgeTex },
        uZenith: { value: zenith },
        uPitch: { value: P },
        uHalfH: { value: Math.atan(tanH) },
      },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D uClean;
        uniform sampler2D uEdge;
        uniform vec3 uZenith;
        uniform float uPitch;
        uniform float uHalfH;
        varying vec3 vW;
        ${PAINTER}
        void main() {
          vec3 d = normalize(vW - uEye);
          float el = asin(clamp(d.y, -1.0, 1.0));
          float az = atan(d.x, -d.z);
          float vr = 0.5 - tan(clamp(el - uPitch, -1.3, 1.3)) / uCam.y * 0.5;
          float vc = 1.0 - clamp(vr, 0.0, 1.0);
          vec3 L = texture2D(uEdge, vec2(0.25, vc)).rgb;
          vec3 R = texture2D(uEdge, vec2(0.75, vc)).rgb;
          float wr = smoothstep(-uHalfH, uHalfH, az);
          wr = mix(wr, 0.5, smoothstep(1.5708, 3.1416, abs(az)));
          vec3 col = mix(L, R, wr);
          col = mix(col, uZenith, smoothstep(0.0, 1.4, -vr));
          vec3 q = painterUV(d);
          if (q.z > 0.5) {
            float k = insideFrame(q.xy, 0.012);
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

  /* ------------------------------------------------------------ still water beyond the panel */
  {
    const geo = new THREE.RingGeometry(0.5, DOME_R - 2, 160, 60);
    geo.rotateX(-Math.PI / 2);
    // finer near the islet: push rings inward
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const t = (r - 0.5) / (DOME_R - 2.5);
      const r2 = 0.5 + (DOME_R - 2.5) * t * t;
      const k = r > 1e-6 ? r2 / r : 1;
      pos.setXYZ(i, x * k, 0.012, z * k);
    }
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...common, uDeep: { value: seaCol }, uSky: { value: hzCol } },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        uniform vec3 uDeep;
        uniform vec3 uSky;
        varying vec3 vW;
        ${PAINTER}
        void main() {
          vec3 toCam = normalize(cameraPosition - vW);
          float grazing = pow(1.0 - clamp(toCam.y, 0.0, 1.0), 4.0);
          float rip = 0.5 + 0.5 * sin(vW.z * 1.7 + 1.9 * sin(vW.x * 0.23 + vW.z * 0.05));
          rip *= 0.6 + 0.4 * sin(vW.x * 0.61 - vW.z * 0.37);
          vec3 col = mix(uDeep * (0.92 + 0.14 * rip), uSky * 1.35, grazing * (0.55 + 0.3 * rip));
          vec3 q = painterUV(vW - uEye);
          float inside = q.z > 0.5 ? insideFrame(q.xy, 0.035) : 0.0;
          gl_FragColor = vec4(col, 1.0 - inside);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const water = new THREE.Mesh(geo, mat);
    water.name = 'still water beyond the panel';
    water.renderOrder = 1;
    a.scene.add(water);
  }

  /* ------------------------------------------------------------ far shore, villa and cypresses */
  {
    const m = new Merger();
    const R0 = 190;
    const a0 = (60 * Math.PI) / 180;
    const a1 = (300 * Math.PI) / 180;
    const n = 120;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const low = new THREE.Color('#10141d');
    const high = new THREE.Color('#1a2130');
    for (let j = 0; j <= n; j++) {
      const az = a0 + ((a1 - a0) * j) / n;
      const ends = Math.min(1, (az - a0) / 0.5, (a1 - az) / 0.5);
      const hgt = (5 + 12 * (0.5 + 0.5 * fbm(az * 2.2, 0.3, 1.7, 4)) + 6 * Math.max(0, Math.sin(az * 1.3 + 0.8))) * Math.max(0, ends);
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
