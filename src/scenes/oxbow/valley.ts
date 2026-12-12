import * as THREE from 'three';
import { artUrl, type AtelierContext } from '../../atelier';
import { registerSurround, surroundComposite, surroundRect } from '../../atelier/surround';

/**
 * The valley floor past the right edge of the canvas, painted where it lies.
 *
 * The registered surround (public/art/oxbow/surround.webp) carries Cole's valley on to the right:
 * the river going downstream, the golden meadows and the hill beyond. Seen from the painter's eye it
 * continues the canvas; here it is laid on the valley floor itself, through the painter's eye, so it
 * stays fixed in the world: walking about on the shoulder the fields keep their places on the
 * ground, the near flank and the rim pass in front of them, and nothing is left behind as a soft
 * picture of the valley floating at the frame line (the shell's ground only has a heavily blurred
 * colour there). Inside the canvas the overlay gives way just inside the frame line, exactly where
 * the shell's own plate takes over, so the opening is still the painting.
 */

export interface ValleyOptions {
  /** painter's vertical field of view (degrees) and pitch (degrees, + up) */
  fov: number;
  pitch: number;
  horizon: number;
  /** azimuth (radians, + right) where the overlay starts: a little inside the canvas edge */
  az0: number;
  /** azimuth past the surround's right edge where it ends */
  az1: number;
  r0: number;
  r1: number;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  return img.decode().then(() => img);
}

/**
 * Mean colour (linear) of the surround's valley floor just inside its right margin, where it hands
 * over to the painted fields: the fields are toned to it so the hand-over is one light.
 */
function marginMean(comp: HTMLCanvasElement): THREE.Color | null {
  const g = comp.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  const S = comp.width;
  const d = g.getImageData(Math.round(0.86 * S), Math.round(0.5 * S), Math.round(0.12 * S), Math.round(0.24 * S)).data;
  let r = 0;
  let gg = 0;
  let b = 0;
  const n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) {
    r += d[i];
    gg += d[i + 1];
    b += d[i + 2];
  }
  return new THREE.Color().setRGB(r / n / 255, gg / n / 255, b / n / 255, THREE.SRGBColorSpace);
}

export async function buildValleySurround(a: AtelierContext, o: ValleyOptions): Promise<{ mesh: THREE.Mesh; margin: THREE.Color | null } | null> {
  const rect0 = surroundRect('oxbow');
  const orig = a.original.image as HTMLImageElement | undefined;
  if (!rect0 || !orig) return null;
  const sur = await loadImage(artUrl('oxbow', 'surround.webp')).catch(() => null);
  if (!sur) return null;
  const { width: W, height: H } = a.size;
  // the same registration and colour membrane the shell uses (on the uncleaned canvas: the valley at the right edge has nothing erased)
  const rect = registerSurround(sur, rect0, orig, null, W, H, o.horizon);
  const plate = document.createElement('canvas');
  plate.width = W;
  plate.height = H;
  plate.getContext('2d')?.drawImage(orig, 0, 0);
  const comp = surroundComposite(sur, rect, plate);
  if (!comp) return null;
  const margin = marginMean(comp);
  const tex = new THREE.CanvasTexture(comp);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;

  const ss = (lo: number, hi: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
    return t * t * (3 - 2 * t);
  };
  const na = 140;
  const nr = 90;
  const pos: number[] = [];
  const alpha: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nr; j++) {
    const r = o.r0 * Math.pow(o.r1 / o.r0, j / nr);
    for (let i = 0; i <= na; i++) {
      const az = o.az0 + ((o.az1 - o.az0) * i) / na;
      const x = r * Math.sin(az);
      const z = -r * Math.cos(az);
      // lifted like the painted fields beside it, clear of the coarser terrain mesh
      pos.push(x, a.ground(x, z) + 1 + r * 0.004, z);
      alpha.push(ss(o.r0, o.r0 * 1.6, r) * (1 - ss(o.r1 * 0.9, o.r1, r)));
    }
  }
  for (let j = 0; j < nr; j++) {
    for (let i = 0; i < na; i++) {
      const p = j * (na + 1) + i;
      idx.push(p, p + 1, p + na + 1, p + 1, p + na + 2, p + na + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aFade', new THREE.Float32BufferAttribute(alpha, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();

  const tanV = Math.tan((o.fov * Math.PI) / 360);
  const pr = (o.pitch * Math.PI) / 180;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uSur: { value: tex },
      uRect: { value: new THREE.Vector4(...rect) },
      uEye: { value: a.eye.clone() },
      uPitch: { value: new THREE.Vector2(Math.cos(pr), Math.sin(pr)) },
      uTan: { value: new THREE.Vector2(tanV * a.size.aspect, tanV) },
    },
    vertexShader: `attribute float aFade; varying float vFade; varying vec3 vW;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vFade = aFade; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform sampler2D uSur; uniform vec4 uRect; uniform vec3 uEye; uniform vec2 uPitch; uniform vec2 uTan;
      varying float vFade; varying vec3 vW;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
      void main(){
        vec3 d = vW - uEye;
        vec3 c = vec3(d.x, d.y * uPitch.x + d.z * uPitch.y, d.y * uPitch.y - d.z * uPitch.x);
        float cz = max(c.z, 1e-3);
        // canvas point through the painter's eye (top-left origin) and the same point on the surround
        vec2 uv = vec2(0.5 + c.x / (cz * uTan.x) * 0.5, 0.5 - c.y / (cz * uTan.y) * 0.5);
        vec2 s = uRect.xy + uv * (uRect.zw - uRect.xy);
        // inside the frame the shell's plate is the painting. Its feather (0.008..0.05 plus a world
        // jitter) fades the plate into a heavily blurred ground colour, which read as a dark column on the
        // frame line: the overlay covers that whole band with the composite (the plate itself from 0.06
        // in, colour-matched surround nearer the line) and gives way only where the plate is solid
        float e = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
        float aIn = 1.0 - smoothstep(0.062, 0.08, e);
        // the surround's own margins hand over, along a brushy line, to the painted fields beyond
        float j = (n2(vW.xz * 0.012) - 0.5) * 0.05 + (n2(vW.xz * 0.07) - 0.5) * 0.015;
        float es = min(1.0 - s.x, s.y);
        float aS = smoothstep(0.0, 0.08, es + j);
        // its lowest rows are the near grass of the shoulder, which belongs to the walked ground
        float aLow = 1.0 - smoothstep(0.86, 0.93, s.y + j);
        vec3 col = texture2D(uSur, vec2(clamp(s.x, 0.0, 1.0), 1.0 - clamp(s.y, 0.0, 1.0))).rgb;
        gl_FragColor = vec4(col, aIn * aS * aLow * vFade);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
  });
  mat.addEventListener('dispose', () => tex.dispose());
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'valley-surround';
  mesh.renderOrder = 2;
  a.scene.add(mesh);
  return { mesh, margin };
}
