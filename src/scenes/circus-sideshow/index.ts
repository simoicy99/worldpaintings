import * as THREE from 'three';
import { makeAtelier, type AtelierContext } from '../../atelier';
import type { WorldFactory } from '../../world';
import { buildBooth, type Studio } from './booth';
import { buildCrowdBeyond, buildFigures } from './figures';
import { buildAvenue, buildPromenade, buildTrees } from './grounds';
import { cleanedCanvas, haloTexture, Paint } from './paint';
import { loadSeller, type SellerAsset } from './seller';
import { loadCrowd, type CrowdAsset } from './crowd';
import { bounded, D, EYE, FOV, height, HORIZON, PITCH } from './plan';
import { BAND, BOUGHS, BOY, CLOWN, CROWD, FLAMES, flameOutline, GLOBE_R, GLOBES, RINGMASTER, TROMBONIST, TRUNK, type UV } from './traces';

/**
 * Georges Seurat, Circus Sideshow (Parade de cirque), 1887–88. The Metropolitan Museum of Art.
 *
 * A night parade outside a fairground booth. The painter stands in the crowd,
 * eye level among the hats, looking 7.75° up at the stage: the trombonist in
 * his cone hat on a shallow pedestal 7.4 m away, the band behind a panelled
 * parapet to the left under a bare street tree, the boy, the ringmaster and a
 * clown on the right before the green door and the bays of glass globes, the
 * frieze of gas jets along the top. Every figure is its own traced volume; the
 * booth front, stage, parapet, pedestal and pilasters are real surfaces that
 * carry the cleaned canvas through the painter's camera, so they match the
 * painting from his eye and stand in depth from anywhere else.
 *
 * Off the canvas: the stage and frieze run on down the avenue to the left, the
 * ticket wing with its stair up onto the stage on the right, a striped tent
 * behind the booth, and behind the crowd a promenade with iron railings and gas lamps.
 */

/** outlines erased from the booth paint (they are modelled in front of it) */
function holes(a: AtelierContext): UV[][] {
  const out: UV[][] = [TROMBONIST, BOY, RINGMASTER, CLOWN, ...BAND.map((t) => t.outline), ...CROWD.map((t) => t.outline), ...FLAMES.map(flameOutline)];
  const strip = (pts: UV[], half: (i: number) => number): UV[] => {
    const left: UV[] = [];
    const right: UV[] = [];
    pts.forEach((p, i) => {
      const q = pts[Math.min(pts.length - 1, i + 1)];
      const o = pts[Math.max(0, i - 1)];
      const dx = q[0] - o[0];
      const dy = (q[1] - o[1]) / a.size.aspect;
      const l = Math.hypot(dx, dy) || 1;
      const h = half(i);
      left.push([p[0] - (dy / l) * h, p[1] + ((dx / l) * h) * a.size.aspect]);
      right.push([p[0] + (dy / l) * h, p[1] - ((dx / l) * h) * a.size.aspect]);
    });
    return [...left, ...right.reverse()];
  };
  out.push(strip(TRUNK.pts, () => TRUNK.half + 0.003));
  for (const b of BOUGHS) {
    const n = b.pts.length;
    out.push(
      strip(b.pts, (i) => {
        const d = b.d[0] + ((b.d[1] - b.d[0]) * i) / (n - 1);
        const r = b.r[0] + ((b.r[1] - b.r[0]) * i) / (n - 1);
        return r / (a.pixel(1, 0.3, d).x - a.pixel(0, 0.3, d).x) + 0.0025;
      }),
    );
  }
  for (const [u, v] of GLOBES) {
    const ring: UV[] = [];
    for (let k = 0; k < 18; k++) {
      const t = (k / 18) * Math.PI * 2;
      ring.push([u + Math.cos(t) * (GLOBE_R + 0.002), v + Math.sin(t) * (GLOBE_R + 0.002) * a.size.aspect]);
    }
    out.push(ring);
  }
  return out;
}

function build(a: AtelierContext, seller: SellerAsset | null, crowd: CrowdAsset | null): void {
  const wallTex = cleanedCanvas(a, holes(a), HORIZON);
  const halo = haloTexture();
  const mats = new Map<string, THREE.MeshStandardMaterial>();
  const s: Studio = {
    a,
    wall: new Paint(a),
    obj: new Paint(a),
    wallTex,
    glow: new THREE.MeshBasicMaterial({ color: '#ffd9a0', toneMapped: false, side: THREE.DoubleSide }),
    halo: new THREE.SpriteMaterial({ map: halo, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }),
    mat(color) {
      let m = mats.get(color);
      if (!m) {
        m = a.material(color);
        mats.set(color, m);
      }
      return m;
    },
    lights: [],
    seller,
    crowd,
  };
  a.scene.userData.circusTextures = [wallTex, halo, ...(seller?.pigment ? [seller.pigment] : [])];

  buildBooth(s);
  buildFigures(s);
  buildCrowdBeyond(s);
  buildTrees(s);
  buildPromenade(s);
  buildAvenue(s);

  const paint = a.group('booth-paint');
  s.wall.mesh('booth:painted-surfaces', paint, wallTex);
  s.obj.mesh('canvas-objects', paint, a.original);

  // gaslight: warm point sources at the frieze, globes, lamps and the ticket window
  for (const [x, y, z, i] of s.lights) {
    const l = new THREE.PointLight('#ffb469', i, 0, 2);
    l.position.set(x, y, z);
    l.name = 'gaslight';
    a.scene.add(l);
  }
  void D;
}

const spec = (seller: SellerAsset | null, crowd: CrowdAsset | null) => makeAtelier({
  id: 'circus-sideshow',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  sky: ['#1c1a36', '#3a3050', '#4a3a4c'],
  floor: ['#4a4058', '#2c283c'],
  horizon: HORIZON,
  range: 12.5,
  depth: 40,
  height,
  bounded,
  // the key stands for the massed gas jets above the stage front: high, ahead of the painter
  cast: [0.12, 0.9, -0.42],
  build: (a) => build(a, seller, crowd),
});

/**
 * The atelier with its daylight turned to gaslight: a dim violet night fill and a
 * warm key, so modelled sides and backs sit in the painting's own night.
 */
export const createWorld: WorldFactory = async (scene) => {
  const [seller, crowd] = await Promise.all([loadSeller(), loadCrowd()]);
  const world = await spec(seller, crowd)(scene);
  const root = scene.getObjectByName('atelier:circus-sideshow');
  const fill = root?.getObjectByName('atelier:fill') as THREE.HemisphereLight | undefined;
  if (fill) {
    fill.color.set('#8a78b0');
    fill.groundColor.set('#3a2c34');
    fill.intensity = 0.85;
  }
  const key = root?.getObjectByName('atelier:key') as THREE.DirectionalLight | undefined;
  if (key) {
    key.color.set('#ffc488');
    key.intensity = 1.25;
  }
  const textures = (root?.userData.circusTextures as THREE.Texture[] | undefined) ?? [];
  const dispose = world.dispose;
  return {
    ...world,
    dispose() {
      dispose?.();
      for (const t of textures) t.dispose();
    },
  };
};
