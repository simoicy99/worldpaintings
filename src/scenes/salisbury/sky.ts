import * as THREE from 'three';
import { SKY_BUILDINGS, SKY_TREES, type UV } from './trace';
import { HORIZON } from './terrain';
import type { Tools } from './tools';

/**
 * The painted sky as it is behind the trees and the cathedral.
 *
 * Seen from the easel the sky is the original, untouched. Where the framing
 * elms, the left wood and the cathedral stand in front of it, the sky is
 * continued from the open sky beside them (clouds mirrored across each
 * silhouette edge, the band behind the cathedral drawn down from the sky above
 * its roofs), so stepping aside shows sky behind them rather than their paint.
 * It hangs as a curved backdrop just inside the distant field.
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

  const mask = (outlines: UV[][], grow: number): Uint8Array => {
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
  // one mask of everything that stands before the sky, barely grown: the leafy fringe stays painted on the sky
  const m = mask([...SKY_TREES, ...SKY_BUILDINGS], 3);
  c.drawImage(a.original.image as CanvasImageSource, 0, 0, W, H);
  const img = c.getImageData(0, 0, W, H);
  const px = img.data;
  const yMax = Math.min(H, Math.round((HORIZON + 0.004) * H));
  const yTop = Math.round(0.022 * H);
  const filled = new Uint8Array(W * H);
  const MARGIN = 5;
  const NEED = 14;

  // rows: a covered run cross-fades the open sky mirrored in from either side (skipping the fringe at the edge)
  const row = new Uint8ClampedArray(W * 3);
  for (let y = yTop; y < yMax; y++) {
    for (let x = 0; x < W; x++) for (let k = 0; k < 3; k++) row[x * 3 + k] = px[(y * W + x) * 4 + k];
    let x = 0;
    while (x < W) {
      if (!m[y * W + x]) {
        x++;
        continue;
      }
      let x1 = x;
      while (x1 < W && m[y * W + x1]) x1++;
      let l0 = x - 1;
      while (l0 >= 0 && !m[y * W + l0]) l0--;
      let r1 = x1;
      while (r1 < W && !m[y * W + r1]) r1++;
      const lenL = x - 1 - l0 - 2 * MARGIN;
      const lenR = r1 - x1 - 2 * MARGIN;
      const okL = lenL >= NEED;
      const okR = lenR >= NEED;
      if (okL || okR) {
        for (let k = x; k < x1; k++) {
          const sL = okL ? x - 1 - MARGIN - pingPong(k - x, lenL) : -1;
          const sR = okR ? x1 + MARGIN + pingPong(x1 - 1 - k, lenR) : -1;
          const w = !okL ? 1 : !okR ? 0 : (k - x + 0.5) / (x1 - x);
          for (let q = 0; q < 3; q++) {
            px[(y * W + k) * 4 + q] = (sL >= 0 ? row[sL * 3 + q] : 0) * (1 - w) + (sR >= 0 ? row[sR * 3 + q] : 0) * w;
          }
          filled[y * W + k] = 1;
        }
      }
      x = x1;
    }
  }
  // columns: what no open sky reaches sideways (the band behind the cathedral body) is drawn down from above
  for (let y = yTop + 1; y < yMax; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!m[i] || filled[i]) continue;
      for (let q = 0; q < 3; q++) {
        let s = 0;
        let n = 0;
        for (let dx = -10; dx <= 10; dx += 2) {
          const xx = x + dx;
          if (xx < 0 || xx >= W) continue;
          s += px[((y - 1) * W + xx) * 4 + q];
          n++;
        }
        // drawn down row by row, the band settles into the pale haze of the painted horizon
        px[i * 4 + q] = (s / n) * 0.94 + HAZE[q] * 0.06;
      }
      filled[i] = 1;
    }
  }
  // the canvas edge at the very top repeats the first clean row
  for (let y = 0; y < yTop; y++) {
    for (let x = 0; x < W; x++) {
      if (!m[y * W + x]) continue;
      for (let q = 0; q < 3; q++) px[(y * W + x) * 4 + q] = px[(yTop * W + x) * 4 + q];
    }
  }
  // soften the continued sky vertically so the rows knit together
  for (let pass = 0; pass < 2; pass++) {
    const src = new Uint8ClampedArray(px);
    for (let y = 0; y < yMax; y++) {
      for (let x = 0; x < W; x++) {
        if (!filled[y * W + x]) continue;
        for (let q = 0; q < 3; q++) {
          let s = 0;
          let n = 0;
          for (let dy = -4; dy <= 4; dy++) {
            const yy = y + dy;
            if (yy < 0 || yy >= yMax) continue;
            s += src[(yy * W + x) * 4 + q];
            n++;
          }
          px[(y * W + x) * 4 + q] = s / n;
        }
      }
    }
  }
  c.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;

  const RADIUS = 408;
  const vLow = HORIZON + 0.003;
  const nu = 56;
  const nv = 36;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const v = (j / nv) * vLow;
      const p = a.pixel(u, v, 100).sub(a.eye);
      p.multiplyScalar(RADIUS / Math.hypot(p.x, p.z)).add(a.eye);
      pos.push(p.x, p.y, p.z);
      uv.push(u, v);
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const k = j * (nu + 1) + i;
      idx.push(k, k + 1, k + nu + 1, k + 1, k + nu + 2, k + nu + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const mat = new THREE.ShaderMaterial({
    uniforms: { uSky: { value: tex } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uSky;
      varying vec2 vUv;
      void main() {
        float edge = smoothstep(0.0, 0.035, vUv.x) * smoothstep(0.0, 0.035, 1.0 - vUv.x) * smoothstep(0.0, 0.03, vUv.y);
        gl_FragColor = vec4(texture2D(uSky, vec2(vUv.x, 1.0 - vUv.y)).rgb, edge);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  mat.addEventListener('dispose', () => tex.dispose());
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sky:behind-the-trees';
  mesh.renderOrder = -1;
  a.scene.add(mesh);
}

/** pale horizon haze of the painting (sRGB bytes) */
const HAZE = [196, 194, 190];

function pingPong(i: number, len: number): number {
  const m = i % (2 * len);
  return m < len ? m : 2 * len - 1 - m;
}
