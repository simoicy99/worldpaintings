import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { HALL } from './plan';
import { Painted } from './sculpt';

type V3 = [number, number, number];

const WOOD = '#6e4632';
const WOOD_DARK = '#4f3023';
const WOOD_LIGHT = '#8a5c40';
const BENT = '#5a3a26';
const CANE = '#a88f5e';
const BRASS = '#8f7034';
const LINEN = '#eceae2';
const LINEN_2 = '#dcdfe0';
const PORCELAIN = '#bcc5cd';

/** Turned and bent parts share one material per colour. */
function shop(a: AtelierContext) {
  const mats = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (c: string) => {
    let m = mats.get(c);
    if (!m) mats.set(c, (m = a.material(c)));
    return m;
  };
  const add = (name: string, geo: THREE.BufferGeometry, color: string, parent: THREE.Object3D, at: V3 = [0, 0, 0]) => {
    const m = new THREE.Mesh(geo, mat(color));
    m.name = name;
    m.position.set(...at);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  return {
    /** turned form: [radius, height] profile from the bottom up */
    lathe: (name: string, profile: Array<[number, number]>, color: string, parent: THREE.Object3D, at: V3) =>
      add(name, new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)), 18), color, parent, at),
    /** bent rod through points */
    tube: (name: string, pts: V3[], r: number, color: string, parent: THREE.Object3D, closed = false) =>
      add(name, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed), pts.length * 10, r, 8, closed), color, parent),
    add,
  };
}

const TURNED_LEG = (h: number): Array<[number, number]> => [
  [0.012, 0], [0.02, 0.02], [0.014, 0.05], [0.024, 0.09], [0.017, 0.14], [0.021, h * 0.45], [0.026, h * 0.62], [0.016, h * 0.68],
  [0.027, h * 0.74], [0.027, h],
];

function placed(a: AtelierContext, name: string, x: number, z: number, turn: number): THREE.Group {
  const g = a.group(name);
  g.position.set(x, 0, z);
  g.rotation.y = turn;
  g.updateMatrixWorld(true);
  return g;
}

/** Everything in the room that the canvas does not show; local +Z of each piece is its front. */
export function buildFurniture(a: AtelierContext): void {
  const k = shop(a);

  // ----- bentwood chair, left wall, facing the room -----
  {
    const g = placed(a, 'bentwood-chair', -2.05, -1.9, Math.PI / 2);
    k.add('chair:seat', new THREE.CylinderGeometry(0.2, 0.2, 0.022, 28), CANE, g, [0, 0.455, 0]);
    const ring = k.add('chair:seat-ring', new THREE.TorusGeometry(0.2, 0.018, 8, 32), BENT, g, [0, 0.455, 0]);
    ring.rotation.x = Math.PI / 2;
    const str = k.add('chair:stretcher', new THREE.TorusGeometry(0.155, 0.009, 6, 28), BENT, g, [0, 0.2, 0]);
    str.rotation.x = Math.PI / 2;
    for (const sx of [-1, 1]) a.limb('chair:front-leg', [sx * 0.14, 0.45, 0.13], [sx * 0.17, 0, 0.19], 0.018, 0.013, BENT, g);
    k.tube('chair:back-hoop', [[-0.18, 0, -0.2], [-0.15, 0.45, -0.14], [-0.17, 0.72, -0.19], [-0.11, 0.88, -0.225], [0, 0.93, -0.235], [0.11, 0.88, -0.225], [0.17, 0.72, -0.19], [0.15, 0.45, -0.14], [0.18, 0, -0.2]], 0.016, BENT, g);
    k.tube('chair:inner-hoop', [[-0.09, 0.455, -0.16], [-0.1, 0.68, -0.2], [0, 0.8, -0.222], [0.1, 0.68, -0.2], [0.09, 0.455, -0.16]], 0.011, BENT, g);
    a.block(-2.05, -1.9, 0.26);
  }

  // ----- linen cabinet with folded towels and soap, left wall toward the back corner -----
  {
    const g = placed(a, 'linen-cabinet', -2.23, -3.35, Math.PI / 2);
    a.box('cabinet:body', [0, 0.45, 0], [0.62, 0.7, 0.5], WOOD, g);
    a.box('cabinet:plinth', [0, 0.085, 0], [0.66, 0.05, 0.54], WOOD_DARK, g);
    a.box('cabinet:top', [0, 0.82, 0.01], [0.7, 0.04, 0.58], WOOD_LIGHT, g);
    a.box('cabinet:top-bead', [0, 0.795, 0.01], [0.66, 0.015, 0.55], WOOD_DARK, g);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) a.ellipsoid('cabinet:foot', [sx * 0.27, 0.03, sz * 0.21], [0.04, 0.033, 0.04], WOOD_DARK, g);
    a.box('cabinet:drawer', [0, 0.7, 0.252], [0.52, 0.12, 0.012], WOOD_LIGHT, g);
    a.ellipsoid('cabinet:drawer-knob', [0, 0.7, 0.268], [0.018, 0.018, 0.014], BRASS, g);
    a.box('cabinet:door-frame', [0, 0.36, 0.252], [0.52, 0.5, 0.012], WOOD_LIGHT, g);
    a.box('cabinet:door-panel', [0, 0.36, 0.256], [0.38, 0.36, 0.012], WOOD_DARK, g);
    a.box('cabinet:door-field', [0, 0.36, 0.262], [0.3, 0.28, 0.01], WOOD, g);
    a.ellipsoid('cabinet:door-knob', [0.22, 0.38, 0.268], [0.014, 0.014, 0.012], BRASS, g);
    [0, 1, 2].forEach((i) => {
      a.box('cabinet:towel', [-0.12 + i * 0.01, 0.862 + i * 0.045, 0.02 - i * 0.008], [0.3, 0.042, 0.24], i === 1 ? LINEN_2 : LINEN, g);
      a.limb('cabinet:towel-fold', [-0.27 + i * 0.01, 0.862 + i * 0.045, 0.14 - i * 0.008], [0.03 + i * 0.01, 0.862 + i * 0.045, 0.14 - i * 0.008], 0.021, 0.021, i === 1 ? LINEN_2 : LINEN, g);
    });
    k.lathe('cabinet:soap-dish', [[0.03, 0], [0.055, 0.012], [0.065, 0.028], [0.06, 0.03], [0.045, 0.016], [0.001, 0.012]], PORCELAIN, g, [0.2, 0.84, 0.05]);
    a.ellipsoid('cabinet:soap', [0.2, 0.866, 0.05], [0.036, 0.014, 0.024], '#d5c8a4', g);
    a.rectBlock(-2.5, -3.68, -1.96, -3.02);
  }

  // ----- towel horse beside the bath, left of the frame -----
  {
    const g = placed(a, 'towel-horse', -1.25, -2.75, 0);
    for (const z of [-0.3, 0.3]) {
      for (const sx of [-1, 1]) a.limb('horse:leg', [sx * 0.17, 0, z], [sx * 0.015, 0.86, z], 0.016, 0.013, WOOD_LIGHT, g);
      a.limb('horse:tie', [-0.115, 0.28, z], [0.115, 0.28, z], 0.01, 0.01, WOOD, g);
      a.ellipsoid('horse:finial', [0, 0.885, z], [0.022, 0.028, 0.022], WOOD, g);
    }
    a.limb('horse:top-rail', [0, 0.86, -0.3], [0, 0.86, 0.3], 0.014, 0.014, WOOD_LIGHT, g);
    for (const sx of [-1, 1]) a.limb('horse:rail', [sx * 0.085, 0.5, -0.3], [sx * 0.085, 0.5, 0.3], 0.011, 0.011, WOOD_LIGHT, g);
    // towel over the top rail: two falls and the fold over the rail, a blue woven band near each hem
    const fall = (sx: number, len: number) => {
      const top: V3 = [sx * 0.018, 0.868, 0.02];
      const bottom: V3 = [sx * (0.018 + len * 0.17), 0.868 - len, 0.02];
      const m = a.box('horse:towel', [(top[0] + bottom[0]) / 2, (top[1] + bottom[1]) / 2, 0.02], [0.012, len, 0.4], LINEN, g);
      m.rotation.z = sx * Math.atan(0.17);
      const band = a.box('horse:towel-band', [bottom[0] - sx * 0.012 + sx * 0.008, bottom[1] + 0.06, 0.02], [0.014, 0.022, 0.402], '#6f8296', g);
      band.rotation.z = m.rotation.z;
    };
    fall(-1, 0.5);
    fall(1, 0.36);
    a.limb('horse:towel-fold', [0, 0.872, -0.18], [0, 0.872, 0.22], 0.024, 0.024, LINEN, g);
    a.block(-1.25, -2.75, 0.33);
  }

  // ----- sponge and soap dish on the rug by the basin, just left of the frame -----
  {
    const g = placed(a, 'bath-things', -0.78, -2.02, 0.4);
    k.lathe('things:dish', [[0.035, 0], [0.06, 0.012], [0.072, 0.03], [0.066, 0.032], [0.05, 0.016], [0.001, 0.012]], PORCELAIN, g, [0, 0, 0]);
    a.ellipsoid('things:soap', [0, 0.03, 0], [0.04, 0.016, 0.027], '#d5c8a4', g);
    a.ellipsoid('things:sponge', [0.15, 0.04, 0.06], [0.07, 0.042, 0.055], '#a98a52', g);
    a.ellipsoid('things:sponge-lobe', [0.19, 0.05, 0.03], [0.04, 0.035, 0.04], '#9c7e49', g);
    a.block(-0.74, -2.0, 0.1);
  }

  // ----- upholstered stool, right wall -----
  {
    const g = placed(a, 'stool', 2.05, -2.3, -Math.PI / 2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.lathe('stool:leg', TURNED_LEG(0.3), WOOD, g, [sx * 0.17, 0, sz * 0.17]);
    a.box('stool:apron', [0, 0.32, 0], [0.4, 0.06, 0.4], WOOD_DARK, g);
    a.box('stool:cushion', [0, 0.39, 0], [0.43, 0.08, 0.43], '#77765a', g);
    a.ellipsoid('stool:cushion-crown', [0, 0.425, 0], [0.2, 0.045, 0.2], '#84825f', g);
    for (const [x, z, c] of [[-0.08, 0.05, '#966c67'], [0.09, -0.06, '#966c67'], [0.02, 0.11, '#5d6b78'], [-0.05, -0.1, '#5f6a50'], [0.11, 0.08, '#5f6a50']] as Array<[number, number, string]>)
      a.ellipsoid('stool:flower', [x, 0.462 - (x * x + z * z) * 0.5, z], [0.03, 0.006, 0.026], c, g);
    for (let i = -3; i <= 3; i++) for (const s of [-1, 1]) a.ellipsoid('stool:nail', [i * 0.06, 0.352, s * 0.216], [0.007, 0.007, 0.004], BRASS, g);
    a.block(2.05, -2.3, 0.25);
  }

  // ----- side table with drawer and vase, right wall beside the painter -----
  {
    const g = placed(a, 'side-table', 2.22, 0.35, -Math.PI / 2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.lathe('table:leg', TURNED_LEG(0.7), WOOD, g, [sx * 0.3, 0, sz * 0.17]);
    a.box('table:top', [0, 0.745, 0], [0.72, 0.03, 0.46], WOOD_LIGHT, g);
    a.box('table:top-bead', [0, 0.724, 0], [0.68, 0.012, 0.42], WOOD_DARK, g);
    a.box('table:apron', [0, 0.66, 0], [0.62, 0.12, 0.36], WOOD, g);
    a.box('table:drawer', [0, 0.66, 0.183], [0.4, 0.085, 0.01], WOOD_LIGHT, g);
    a.ellipsoid('table:drawer-knob', [0, 0.66, 0.196], [0.016, 0.016, 0.013], BRASS, g);
    for (const sx of [-1, 1]) a.limb('table:side-stretcher', [sx * 0.3, 0.13, -0.17], [sx * 0.3, 0.13, 0.17], 0.012, 0.012, WOOD, g);
    a.limb('table:stretcher', [-0.3, 0.13, 0], [0.3, 0.13, 0], 0.013, 0.013, WOOD, g);
    k.lathe('table:vase', [[0.03, 0], [0.036, 0.01], [0.028, 0.03], [0.05, 0.1], [0.055, 0.15], [0.04, 0.21], [0.022, 0.25], [0.024, 0.29], [0.034, 0.31], [0.03, 0.312], [0.018, 0.29]], PORCELAIN, g, [0.12, 0.76, -0.03]);
    for (const [x, y, z] of [[0.115, 0.89, 0.025], [0.14, 0.915, 0.018], [0.1, 0.925, 0.022]] as V3[]) a.ellipsoid('table:vase-flower', [x, y, z], [0.014, 0.018, 0.006], '#a5626e', g);
    a.limb('table:vase-leaf', [0.125, 0.86, 0.024], [0.13, 0.9, 0.026], 0.004, 0.002, '#6f8296', g);
    a.rectBlock(1.98, -0.02, 2.5, 0.72);
  }

  // ----- hall: framed flower picture opposite the door, peg rail with linen, runner -----
  {
    const g = a.group('hall');
    const z = HALL.z1 - 0.012;
    const p = new Painted(a);
    // a study of the pitcher's flowers, in the canvas's own paint
    p.quad([0.33, 1.78, z - 0.012], [-0.46, 0, 0], [0, -0.42, 0], { rect: [0.7, 0.905, 0.83, 0.995], w: 0.46, h: 0.42 }, 1.05);
    p.mesh('hall:picture', g);
    for (const [x, y, w, h] of [[0.1, 1.8, 0.56, 0.05], [0.1, 1.34, 0.56, 0.05], [0.355, 1.57, 0.05, 0.46], [-0.155, 1.57, 0.05, 0.46]]) a.box('hall:picture-frame', [x, y, z - 0.014], [w, h, 0.03], '#8a7340', g);
    a.box('hall:picture-back', [0.1, 1.57, z], [0.52, 0.46, 0.012], '#3f372a', g);
    const xw = HALL.x0 + 0.012;
    a.box('hall:peg-rail', [xw, 1.62, 2.67], [0.024, 0.09, 0.95], '#b5af9d', g);
    for (const pz of [2.3, 2.55, 2.8, 3.05]) {
      a.limb('hall:peg', [xw, 1.62, pz], [xw + 0.09, 1.65, pz], 0.011, 0.008, WOOD_LIGHT, g);
      a.ellipsoid('hall:peg-knob', [xw + 0.095, 1.652, pz], [0.014, 0.014, 0.014], WOOD_LIGHT, g);
    }
    a.box('hall:hung-towel', [xw + 0.06, 1.3, 2.55], [0.03, 0.66, 0.2], LINEN, g);
    for (const dz of [-0.06, 0, 0.06]) a.limb('hall:hung-towel-fold', [xw + 0.078, 1.62, 2.55 + dz], [xw + 0.078, 0.98, 2.55 + dz * 1.3], 0.012, 0.016, LINEN_2, g);
    a.box('hall:hung-towel-band', [xw + 0.062, 1.05, 2.55], [0.032, 0.03, 0.202], '#6f8296', g);
    a.box('hall:hung-cloth', [xw + 0.055, 1.4, 3.05], [0.026, 0.46, 0.16], LINEN_2, g);
    for (const m of [
      a.box('hall:runner', [0.2, 0.003, 2.68], [2.5, 0.006, 0.62], '#6a3a33', g),
      a.box('hall:runner-border', [0.2, 0.0035, 2.4], [2.5, 0.007, 0.05], '#59533a', g),
      a.box('hall:runner-border', [0.2, 0.0035, 2.96], [2.5, 0.007, 0.05], '#59533a', g),
    ])
      m.castShadow = false;
  }
}
