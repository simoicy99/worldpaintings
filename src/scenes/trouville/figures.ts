import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { Sculpt, smoothstep, vnoise, type Station } from './sculpt';

/**
 * The strollers, the dog and the two at the water, built in the round. Each
 * cross-section is placed on the painter's ray (u, v) so the silhouette he saw
 * is kept, and given a real depth; his colours are dabbed onto the forms.
 */

type Paint = (p: THREE.Vector3) => THREE.Color;
/** [u, v, half width as a fraction of the picture width, half depth in metres] */
type Row = [number, number, number, number];

const tmp = new THREE.Color();

/** A broken mixture of two or three colours at brush scale. */
function brushed(base: string, light: string, dark = base, seed = 0): Paint {
  const b = new THREE.Color(base);
  const l = new THREE.Color(light);
  const d = new THREE.Color(dark);
  return (p) => {
    tmp.copy(b).lerp(l, smoothstep(0.52, 0.78, vnoise(p.x * 9 + seed, p.y * 14, p.z * 9)));
    tmp.lerp(d, smoothstep(0.55, 0.75, vnoise(p.x * 7, p.y * 8 + seed, p.z * 7)));
    return tmp.multiplyScalar(0.82 + 0.36 * vnoise(p.x * 26, p.y * 40, p.z * 26)).clone();
  };
}

class Figure {
  readonly sculpt = new Sculpt();
  private readonly mPerU: number;
  constructor(
    private readonly a: AtelierContext,
    readonly depth: number,
  ) {
    this.mPerU = a.pixel(0.5, 0.75, depth).distanceTo(a.pixel(0.501, 0.75, depth)) * 1000;
  }
  at(u: number, v: number, near = 0): THREE.Vector3 {
    return this.a.pixel(u, v, this.depth - near);
  }
  /** point at (u) standing on the sand */
  foot(u: number, v: number, near = 0): THREE.Vector3 {
    const p = this.at(u, v, near);
    p.y = this.a.ground(p.x, p.z);
    return p;
  }
  form(rows: Row[], paint: Paint, seg = 16, near = 0): void {
    const st: Station[] = rows.map(([u, v, w, d]) => ({ c: this.at(u, v, near), rn: w * this.mPerU, rz: d }));
    this.sculpt.tube(st, seg, paint);
  }
  /** a jointed limb through points, radii in metres */
  limb(points: THREE.Vector3[], radii: number[], paint: Paint, seg = 9): void {
    this.sculpt.tube(points.map((c, i) => ({ c, rn: radii[i], rz: radii[i] })), seg, paint);
  }
  ball(c: THREE.Vector3, rx: number, ry: number, rz: number, paint: Paint): void {
    const st: Station[] = [-1, -0.8, -0.4, 0, 0.4, 0.8, 1].map((t) => {
      const k = Math.max(0.05, Math.sqrt(1 - t * t));
      return { c: c.clone().add(new THREE.Vector3(0, t * ry, 0)), rn: rx * k, rz: rz * k };
    });
    this.sculpt.tube(st, 12, paint);
  }
  build(name: string): THREE.Group {
    const g = this.a.group(name);
    const m = this.a.material('#ffffff');
    m.vertexColors = true;
    m.roughness = 1;
    const mesh = new THREE.Mesh(this.sculpt.geometry(), m);
    mesh.name = `${name}:sculpted`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.paint = true;
    g.add(mesh);
    return g;
  }
}

const SKIN = brushed('#8c6a50', '#a88266', '#6b4c39');
const HAIR = brushed('#2c2119', '#4a3626');

export function buildMan(a: AtelierContext): THREE.Group {
  const f = new Figure(a, 10.2);
  const coat = brushed('#1d1916', '#35302a', '#100d0c');
  const trousers = brushed('#1a1716', '#2e2a26');
  // legs and shoes, one a little forward
  for (const [hip, knee, ankle, near] of [[0.317, 0.3165, 0.3148, 0.1], [0.328, 0.3325, 0.3455, -0.1]] as const) {
    f.limb([f.at(hip, 0.762, near), f.at(knee, 0.828, near), f.at(ankle, 0.884, near)], [0.1, 0.072, 0.05], trousers);
    f.limb([f.foot(ankle - 0.002, 0.891, near).add(new THREE.Vector3(0, 0.05, 0)), f.foot(ankle + 0.012, 0.894, near).add(new THREE.Vector3(0, 0.035, 0))], [0.055, 0.035], brushed('#100d0b', '#262019'));
  }
  // frock coat: skirt, waist, back and shoulders
  f.form([[0.3235, 0.793, 0.0215, 0.17], [0.323, 0.755, 0.019, 0.16], [0.3225, 0.718, 0.0165, 0.13], [0.3235, 0.69, 0.0185, 0.15], [0.325, 0.655, 0.0225, 0.17], [0.327, 0.638, 0.02, 0.15], [0.329, 0.627, 0.009, 0.08]], coat, 20);
  f.form([[0.3355, 0.652, 0.0032, 0.025], [0.3345, 0.69, 0.0038, 0.03]], brushed('#8f897a', '#b6b0a0'), 7, 0.1);
  for (const near of [0.19, -0.19]) {
    f.limb([f.at(0.318, 0.646, near), f.at(0.3185, 0.695, near * 1.15), f.at(0.336, 0.718, near)], [0.07, 0.055, 0.042], coat);
    f.ball(f.at(0.3385, 0.721, near), 0.035, 0.038, 0.03, SKIN);
  }
  f.limb([f.at(0.33, 0.628), f.at(0.331, 0.615)], [0.055, 0.05], SKIN);
  f.ball(f.at(0.3315, 0.608), 0.092, 0.11, 0.095, SKIN);
  f.ball(f.at(0.3342, 0.6185), 0.075, 0.075, 0.08, HAIR);
  f.ball(f.at(0.328, 0.6045), 0.095, 0.075, 0.1, HAIR);
  f.form([[0.3315, 0.5985, 0.0125, 0.125], [0.3318, 0.5955, 0.0122, 0.122], [0.3315, 0.595, 0.0092, 0.095], [0.3308, 0.5855, 0.008, 0.085], [0.3305, 0.582, 0.0045, 0.05]], brushed('#201c19', '#3b352e'), 16);
  const g = f.build('man in dark coat');
  a.limb('man:cane', f.at(0.3395, 0.722, 0.19).toArray(), f.foot(0.3408, 0.9, 0.19).toArray(), 0.014, 0.011, '#6b5433', g);
  return g;
}

export function buildWoman(a: AtelierContext): { woman: THREE.Group; parasol: THREE.Group } {
  const f = new Figure(a, 11.8);
  // the printed skirt: flounces of blue, ivory and slate brushed round the bell
  const ivory = new THREE.Color('#a39f8c');
  const blue = new THREE.Color('#2c4357');
  const slate = new THREE.Color('#57605c');
  const skirt: Paint = (p) => {
    const flounce = vnoise(p.x * 5 + p.z * 3, p.y * 19 + Math.sin(p.x * 9) * 1.3, p.z * 4);
    tmp.copy(slate).lerp(blue, smoothstep(0.42, 0.56, flounce)).lerp(ivory, smoothstep(0.6, 0.74, flounce));
    return tmp.multiplyScalar(0.75 + 0.5 * vnoise(p.x * 22, p.y * 30, p.z * 22)).clone();
  };
  f.form([[0.2585, 0.868, 0.047, 0.6], [0.259, 0.86, 0.049, 0.62], [0.261, 0.82, 0.045, 0.56], [0.268, 0.79, 0.033, 0.42], [0.2805, 0.752, 0.024, 0.28], [0.287, 0.722, 0.0135, 0.15]], skirt, 36);
  const cape = brushed('#4f5550', '#777a70', '#363b39', 4);
  f.form([[0.262, 0.778, 0.036, 0.36], [0.2655, 0.765, 0.035, 0.34], [0.276, 0.72, 0.027, 0.26], [0.285, 0.68, 0.021, 0.21], [0.29, 0.652, 0.018, 0.18], [0.293, 0.638, 0.01, 0.11], [0.2935, 0.63, 0.004, 0.05]], cape, 30, -0.04);
  f.limb([f.at(0.293, 0.638), f.at(0.2935, 0.62)], [0.05, 0.045], SKIN);
  f.ball(f.at(0.2945, 0.611), 0.09, 0.105, 0.09, SKIN);
  f.ball(f.at(0.2925, 0.606, -0.03), 0.105, 0.09, 0.11, HAIR);
  // straw bonnet and its red ribbons
  f.form([[0.2945, 0.606, 0.0135, 0.155], [0.2948, 0.6025, 0.013, 0.15], [0.294, 0.599, 0.0085, 0.095], [0.2935, 0.593, 0.0045, 0.05]], brushed('#9a834e', '#c0a96c', '#6f5c36'), 18);
  const red = brushed('#8e3226', '#b25240', '#6a2119');
  for (const near of [0.08, -0.08]) f.limb([f.at(0.29, 0.605, near), f.at(0.281, 0.622, near * 2), f.at(0.2725, 0.632, near * 2.4)], [0.028, 0.02, 0.006], red, 6);
  // sleeves to the parasol handle
  for (const near of [0.16, -0.16]) f.limb([f.at(0.292, 0.652, near), f.at(0.3, 0.685, near * 1.2), f.at(0.3035, 0.664, near * 0.4)], [0.07, 0.05, 0.03], cape);
  const woman = f.build('woman in crinoline');

  const s = new Figure(a, 11.9);
  const silk = brushed('#6c685a', '#97917d', '#4e4b41', 9);
  const hub = s.at(0.2915, 0.586, 0.1);
  const up = new THREE.Vector3(-0.24, 0.9, 0.36).normalize();
  s.sculpt.tube(
    ([[0, 0.5], [0.05, 0.49], [0.11, 0.4], [0.17, 0.22], [0.2, 0.03]] as const).map(([h, r]) => ({ c: hub.clone().addScaledVector(up, h - 0.1), rn: r, rz: r * 0.9 })),
    16,
    silk,
    { caps: false },
  );
  s.limb([hub.clone().addScaledVector(up, 0.14), s.at(0.3035, 0.664, 0.2)], [0.011, 0.011], brushed('#3a2c20', '#4d3b2a'), 6);
  const parasol = s.build('parasol');
  a.mark('umbrella', parasol, a.pixel(0.295238, 0.575563, 11.8));
  return { woman, parasol };
}

export function buildDogFigure(a: AtelierContext): THREE.Group {
  const f = new Figure(a, 11.2);
  const fur = brushed('#1b1714', '#3a3029', '#0e0b0a', 2);
  // barrel from chest to rump, neck, head with muzzle toward the walker's left, plumed tail
  f.form([[0.415, 0.835, 0.0035, 0.07], [0.4195, 0.837, 0.0065, 0.13], [0.428, 0.842, 0.0065, 0.12], [0.438, 0.8445, 0.0055, 0.105], [0.4445, 0.8445, 0.006, 0.11], [0.448, 0.846, 0.002, 0.04]], fur, 16);
  f.limb([f.at(0.4195, 0.838), f.at(0.4175, 0.816), f.at(0.418, 0.805)], [0.1, 0.066, 0.06], fur);
  f.ball(f.at(0.4183, 0.8045), 0.075, 0.072, 0.066, fur);
  f.limb([f.at(0.416, 0.807), f.at(0.4095, 0.8095)], [0.043, 0.025], fur, 8);
  for (const near of [0.05, -0.05]) f.limb([f.at(0.4205, 0.799, near), f.at(0.4228, 0.813, near * 1.4)], [0.026, 0.008], fur, 6);
  f.limb([f.at(0.4455, 0.841), f.at(0.4525, 0.846), f.at(0.458, 0.8485)], [0.03, 0.038, 0.006], fur, 8);
  const legs: Array<[number, number, number]> = [[0.4172, 0.416, 0.08], [0.4215, 0.4232, -0.08], [0.4362, 0.4318, 0.08], [0.4435, 0.449, -0.08]];
  for (const [top, paw, near] of legs) {
    const p = f.foot(paw, 0.885, near);
    f.limb([f.at(top, 0.845, near), f.at((top + paw) / 2 + 0.001, 0.866, near), p.clone().add(new THREE.Vector3(0, 0.03, 0))], [0.045, 0.027, 0.02], fur, 8);
    f.ball(p.clone().add(new THREE.Vector3(-0.015, 0.018, 0)), 0.038, 0.02, 0.028, fur);
  }
  const g = f.build('dog');
  a.mark('dog', g, a.pixel(0.420238, 0.80493, 11.13));
  return g;
}

export function buildFisherman(a: AtelierContext): THREE.Group {
  const f = new Figure(a, 17.3);
  const jacket = brushed('#7a4530', '#a0603f', '#4f2c20', 6);
  const black = brushed('#1c1915', '#302a23');
  for (const [u, near] of [[0.7838, 0.11], [0.8, -0.11]] as const) {
    f.limb([f.at(u, 0.752, near), f.at(u + (u - 0.792) * 0.1, 0.786, near)], [0.115, 0.075], black);
    f.limb([f.at(u + (u - 0.792) * 0.1, 0.786, near), f.foot(u + (u - 0.792) * 0.25, 0.821, near)], [0.062, 0.045], SKIN);
  }
  f.form([[0.7915, 0.754, 0.0125, 0.16], [0.7915, 0.73, 0.0115, 0.14], [0.7912, 0.706, 0.0145, 0.175], [0.7905, 0.69, 0.0135, 0.155], [0.79, 0.681, 0.006, 0.07]], jacket, 18);
  for (const near of [0.21, -0.21]) f.limb([f.at(0.7905, 0.694, near), f.at(0.793, 0.722, near * 1.25), f.at(0.792, 0.741, near * 0.8)], [0.085, 0.065, 0.045], jacket);
  f.ball(f.at(0.7898, 0.674), 0.1, 0.11, 0.1, SKIN);
  f.ball(f.at(0.7892, 0.672, -0.03), 0.105, 0.1, 0.11, HAIR);
  f.form([[0.7896, 0.668, 0.0095, 0.19], [0.7896, 0.6655, 0.009, 0.18], [0.7896, 0.6645, 0.0058, 0.11], [0.7895, 0.6595, 0.005, 0.095], [0.7895, 0.658, 0.0015, 0.03]], brushed('#8b7445', '#b09a62', '#66532f'), 16);
  return f.build('fisherman in red');
}

export function buildAttendant(a: AtelierContext): THREE.Group {
  const f = new Figure(a, 21.3);
  const dress = brushed('#2f515e', '#4f7884', '#203640', 8);
  // she stoops toward the machine's sea step, skirts gathered in the shallows
  f.form([[0.7565, 0.792, 0.0125, 0.27], [0.756, 0.77, 0.0112, 0.24], [0.755, 0.742, 0.007, 0.14]], dress, 18);
  f.form([[0.755, 0.746, 0.0065, 0.14], [0.7495, 0.722, 0.0085, 0.175], [0.7425, 0.7, 0.008, 0.16], [0.7405, 0.692, 0.003, 0.06]], dress, 16);
  for (const near of [0.17, -0.17]) {
    f.limb([f.at(0.744, 0.704, near), f.at(0.7388, 0.727, near)], [0.07, 0.05], dress);
    f.limb([f.at(0.7388, 0.727, near), f.at(0.733, 0.733, near * 0.6)], [0.045, 0.032], SKIN);
  }
  f.ball(f.at(0.7385, 0.688), 0.1, 0.115, 0.1, SKIN);
  f.ball(f.at(0.7393, 0.682, -0.02), 0.12, 0.075, 0.12, brushed('#284654', '#46707c'));
  for (const near of [0.09, -0.09]) f.limb([f.at(0.755, 0.79, near), f.foot(0.7545, 0.82, near)], [0.06, 0.04], SKIN);
  return f.build('girl behind the cart');
}

/**
 * A woman seated with her back to the painter, in the sitter's own frame
 * (facing -Z, chair seat at 0.46 m): one mottled mass of skirt, shawl and
 * straw bonnet, as Boudin dabbed them, with creases that break the outline.
 */
export function buildSeatedWoman(
  a: AtelierContext,
  parent: THREE.Object3D,
  look: { dress: string; top: string; hat: string; shawl?: string },
  rnd: () => number,
): void {
  const seed = rnd() * 40;
  const shade = (hex: string, k: number) => `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;
  const dab = (hex: string) => brushed(hex, shade(hex, 1.5), shade(hex, 0.55), seed);
  const wrap = look.shawl ?? look.top;
  const s = new Sculpt();
  const lean = (rnd() - 0.5) * 0.1;
  const ring = (y: number, rn: number, rz: number, z = 0, x = 0): Station => ({
    c: new THREE.Vector3(x + lean * Math.max(0, y - 0.55), y, z),
    rn: rn * (0.92 + rnd() * 0.16),
    rz: rz * (0.92 + rnd() * 0.16),
  });
  const wide = 0.88 + rnd() * 0.24;
  s.tube([ring(0.02, 0.33 * wide, 0.34, -0.04), ring(0.24, 0.3 * wide, 0.33, -0.02), ring(0.45, 0.26 * wide, 0.29), ring(0.58, 0.2, 0.2, -0.02), ring(0.66, 0.12, 0.11)], 18, dab(look.dress));
  s.tube([ring(0.56, 0.2 * wide, 0.16, 0.08), ring(0.7, 0.22 * wide, 0.17, 0.07), ring(0.86, 0.2, 0.14, 0.05), ring(0.98, 0.17, 0.11, 0.03), ring(1.05, 0.07, 0.065, 0.02)], 16, dab(wrap));
  s.tube([ring(1.02, 0.045, 0.045, 0.01), ring(1.09, 0.07, 0.075), ring(1.16, 0.082, 0.09), ring(1.22, 0.055, 0.06)], 10, dab('#4a3425'));
  const tip = (rnd() - 0.5) * 0.08;
  s.tube([ring(1.18 - tip, 0.15, 0.15, 0.01, -0.02), ring(1.2, 0.165, 0.16, 0.01), ring(1.215 + tip, 0.1, 0.11, 0.01, 0.01)], 16, dab(look.hat));
  s.tube([ring(1.21, 0.088, 0.095, 0.02), ring(1.26, 0.075, 0.085, 0.025), ring(1.285, 0.03, 0.035, 0.03)], 12, dab(look.hat));
  s.tube([ring(1.205, 0.094, 0.1, 0.02), ring(1.228, 0.092, 0.098, 0.022)], 12, dab(wrap), { caps: false });
  for (const sx of [-1, 1]) {
    const arm = (x: number, y: number, z: number, r: number): Station => ({ c: new THREE.Vector3(sx * x, y, z), rn: r, rz: r });
    s.tube([arm(0.14, 0.95, 0.03, 0.06), arm(0.22, 0.74, 0.0, 0.048), arm(0.09, 0.63, -0.21, 0.03)], 8, dab(wrap));
  }
  const geometry = s.geometry();
  // creases: push each point in or out by a smooth noise of its own position
  const p = geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    if (y > 1.1) continue;
    const k = 1 + (vnoise(x * 13 + seed, y * 6, z * 13) - 0.5) * 0.34;
    p.setX(i, x * k);
    p.setZ(i, z * k);
  }
  geometry.computeVertexNormals();
  const m = a.material('#ffffff');
  m.vertexColors = true;
  m.roughness = 1;
  const mesh = new THREE.Mesh(geometry, m);
  mesh.name = 'seated woman:sculpted';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.paint = true;
  parent.add(mesh);
}
