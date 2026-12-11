import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { Ring } from './traces';
import { NOISE_GLSL } from './pigment';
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
        ${NOISE_GLSL}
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
          {
            // long drifting cloud bands and a faint afterglow low on the side the light comes from;
            // faded out toward the panel's own sky so the registered view keeps its plate
            float outside = q.z > 0.5 ? max(max(-q.x, q.x - 1.0), max(-q.y, q.y - 1.0)) : 1.0;
            float away = smoothstep(0.0, 0.35, outside);
            float up = smoothstep(0.015, 0.2, el);
            float band = idFbm(vec3(az * 2.6, el * 11.0, 4.0)) + 0.5 * idFbm(vec3(az * 7.0, el * 30.0, 9.0));
            float cloud = smoothstep(0.55, 1.05, band);
            col *= 1.0 + away * up * (0.34 * cloud - 0.1);
            float glow = exp(-pow((az - 3.5) * 0.7, 2.0)) + exp(-pow((az + 2.8) * 0.7, 2.0));
            col += vec3(0.05, 0.03, 0.018) * glow * exp(-max(el, 0.0) * 9.0) * away;
            col *= 1.0 - 0.18 * away * smoothstep(0.0, 0.05, -el);
          }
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
      uniforms: { ...common, uDeep: { value: seaCol }, uSky: { value: hzCol }, uZen: { value: zenith } },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        uniform vec3 uDeep;
        uniform vec3 uSky;
        uniform vec3 uZen;
        varying vec3 vW;
        ${PAINTER}
        ${NOISE_GLSL}
        // reflected ray against an axis-aligned rock mass: returns entry distance or -1
        float hitBox(vec3 ro, vec3 rd, vec3 lo, vec3 hi) {
          vec3 inv = 1.0 / (rd + vec3(1e-5));
          vec3 t0 = (lo - ro) * inv;
          vec3 t1 = (hi - ro) * inv;
          vec3 tn = min(t0, t1);
          vec3 tf = max(t0, t1);
          float a = max(max(tn.x, tn.y), tn.z);
          float b = min(min(tf.x, tf.y), tf.z);
          return (b > max(a, 0.0)) ? a : -1.0;
        }
        void main() {
          vec3 V = normalize(cameraPosition - vW);
          float dist = length(vW.xz - cameraPosition.xz);
          // low swell: long crests across the line of sight, broken by a slow warp, with fine
          // chop riding on them; slopes grow with distance so the far lake still shows its ripple
          vec2 w = vW.xz;
          float warp = idNoise(vec3(w.x * 0.18, w.y * 0.4, 1.3)) * 2.0;
          float h1 = sin(w.y * 2.3 + warp * 3.0 + sin(w.x * 0.37) * 1.6);
          float h2 = sin(w.y * 5.7 - w.x * 0.9 + warp * 5.0);
          float h3 = idNoise(vec3(w.x * 2.2, w.y * 7.0, 0.7)) - 0.5;
          float slope = (0.5 + 0.5 * h1) * 0.5 + h2 * 0.2 + h3 * 0.6;
          float gain = 0.035 + 0.05 * smoothstep(5.0, 90.0, dist);
          vec3 n = normalize(vec3(
            (h3 * 0.8 + 0.3 * h2) * gain * 0.7,
            1.0,
            (cos(w.y * 2.3 + warp * 3.0) * 0.32 + cos(w.y * 5.7 - w.x * 0.9 + warp * 5.0) * 0.5 + h3 * 0.7) * gain));
          vec3 R = reflect(-V, n);
          R.y = abs(R.y);
          float fres = 0.04 + 0.96 * pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0);
          fres = clamp(fres * 1.3, 0.0, 0.55);
          // reflected sky: pale at the horizon, deepening upward
          vec3 skyR = mix(uSky * 1.25, uZen * 0.9, smoothstep(0.0, 0.7, R.y));
          // reflected rock: the warm masses stand in the water as broken, wavering bars
          vec3 refl = skyR;
          float warmMix = 0.0;
          vec3 warmCol = vec3(0.0);
          vec3 ro = vec3(vW.x, 0.0, vW.z);
          float d0 = hitBox(ro, R, vec3(-12.6, 0.0, -3.5), vec3(-4.6, 10.6, 7.7));
          float d1 = hitBox(ro, R, vec3(3.5, 0.0, -6.3), vec3(13.3, 5.7, 5.0));
          float d2 = hitBox(ro, R, vec3(-18.0, 0.0, -44.0), vec3(-7.5, 15.0, -27.5));
          float d3 = hitBox(ro, R, vec3(5.5, 0.0, -48.0), vec3(20.0, 13.0, -32.5));
          vec3 hp;
          if (d0 > 0.0) { hp = ro + R * d0; warmMix = 1.0; warmCol = mix(vec3(0.17, 0.065, 0.03), vec3(0.4, 0.17, 0.07), smoothstep(0.0, 8.0, hp.y)); }
          else if (d1 > 0.0) { hp = ro + R * d1; warmMix = 1.0; warmCol = mix(vec3(0.13, 0.055, 0.03), vec3(0.3, 0.14, 0.06), smoothstep(0.0, 5.0, hp.y)); }
          else if (d2 > 0.0) { hp = ro + R * d2; warmMix = 0.85; warmCol = mix(vec3(0.12, 0.05, 0.025), vec3(0.32, 0.13, 0.05), smoothstep(0.0, 14.0, hp.y)); }
          else if (d3 > 0.0) { hp = ro + R * d3; warmMix = 0.85; warmCol = mix(vec3(0.1, 0.045, 0.02), vec3(0.28, 0.12, 0.05), smoothstep(0.0, 12.0, hp.y)); }
          // broken by the ripple: bars thinned where the surface tilts away
          float broken = smoothstep(0.1, 0.55, 0.55 + 0.9 * h3 + 0.35 * h2 * 0.5);
          refl = mix(refl, warmCol * 0.5, warmMix * broken * 0.8);
          vec3 body = uDeep * (0.88 + 0.22 * (0.5 + 0.5 * h1) + 0.1 * h3);
          vec3 col = mix(body, refl, fres * (0.55 + 0.45 * smoothstep(-0.4, 0.6, slope)));
          // glints: thin pale threads on crests, strongest toward the horizon glow
          float thread = smoothstep(0.9, 1.0, h1 * 0.6 + h2 * 0.4 + h3 * 0.5);
          col += uSky * 0.55 * thread * pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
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

  /* ------------------------------------------------------------ horizon haze (aerial layering) */
  {
    const geo = new THREE.CylinderGeometry(200, 200, 40, 96, 1, true);
    geo.translate(eye.x, 20, eye.z);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...common, uHaze: { value: hzCol } },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        uniform vec3 uHaze;
        varying vec3 vW;
        ${PAINTER}
        void main() {
          float y = vW.y;
          float a = pow(1.0 - clamp(y / 40.0, 0.0, 1.0), 2.2) * 0.34;
          vec3 q = painterUV(vW - uEye);
          float inside = q.z > 0.5 ? insideFrame(q.xy, 0.035) : 0.0;
          gl_FragColor = vec4(uHaze * 1.9, a * (1.0 - inside));
          #include <colorspace_fragment>
        }
      `,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    const haze = new THREE.Mesh(geo, mat);
    haze.name = 'horizon haze';
    haze.frustumCulled = false;
    haze.renderOrder = 2;
    a.scene.add(haze);
  }
}
