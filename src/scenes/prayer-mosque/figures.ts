import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { levelAt } from './calib';
import type { Painter3 } from './paint';

type UV = Array<[number, number]>;

/**
 * The worshippers, each a closed relief on its own traced outline (source u, v), standing at
 * the depth of its painted feet. All face the qibla, to the left.
 */

/** the red-robed man on the rug, turban to hem, with the jewelled sword hilt */
export const MAN: UV = [
  [0.6845, 0.6285], [0.69, 0.6225], [0.705, 0.62], [0.7215, 0.6255], [0.725, 0.6315], [0.723, 0.645], [0.718, 0.654],
  [0.716, 0.6645], [0.727, 0.675], [0.7355, 0.699], [0.739, 0.729], [0.741, 0.768], [0.7425, 0.792], [0.734, 0.7935],
  [0.732, 0.81], [0.7355, 0.855], [0.739, 0.876], [0.7355, 0.8925], [0.716, 0.897], [0.695, 0.8955], [0.6635, 0.8925],
  [0.6458, 0.888], [0.642, 0.87], [0.6458, 0.84], [0.649, 0.804], [0.653, 0.78], [0.6387, 0.762], [0.6405, 0.75],
  [0.649, 0.741], [0.653, 0.729], [0.6458, 0.699], [0.635, 0.687], [0.6264, 0.6615], [0.6334, 0.66], [0.6458, 0.684],
  [0.6616, 0.69], [0.6757, 0.675], [0.6792, 0.6645], [0.674, 0.6495], [0.6792, 0.642], [0.6827, 0.6345],
];

/** the boy in the blue turban and white fustanella, hands raised */
export const BOY: UV = [
  [0.8298, 0.632], [0.8485, 0.6384], [0.8466, 0.6544], [0.8485, 0.6832], [0.8503, 0.728], [0.852, 0.78], [0.8522, 0.8272],
  [0.836, 0.832], [0.8354, 0.8688], [0.8316, 0.8816], [0.812, 0.884], [0.7961, 0.8848], [0.7924, 0.8816], [0.806, 0.872],
  [0.809, 0.835], [0.783, 0.825], [0.7886, 0.7984], [0.7961, 0.7664], [0.8017, 0.7248], [0.7811, 0.7152], [0.7755, 0.6832],
  [0.7718, 0.664], [0.784, 0.666], [0.7924, 0.6688], [0.8055, 0.6624], [0.811, 0.651], [0.813, 0.6384],
];

/** the man in the white headcloth and red trousers, bag on his back */
export const MAN2: UV = [
  [0.8605, 0.6396], [0.878, 0.628], [0.9088, 0.6314], [0.9242, 0.6495], [0.9358, 0.6825], [0.9435, 0.709], [0.9397, 0.742],
  [0.9242, 0.755], [0.9223, 0.785], [0.9262, 0.8145], [0.9165, 0.831], [0.9107, 0.864], [0.9107, 0.887], [0.903, 0.9036],
  [0.8779, 0.9086], [0.874, 0.8987], [0.8876, 0.8904], [0.876, 0.8838], [0.8586, 0.8904], [0.8412, 0.8937], [0.8432, 0.8871],
  [0.8644, 0.8772], [0.8567, 0.8376], [0.849, 0.798], [0.8432, 0.7452], [0.842, 0.712], [0.8354, 0.6892], [0.8354, 0.6792],
  [0.848, 0.676], [0.8663, 0.666], [0.8625, 0.6495],
];

/** the centre row on the yellow mat: the man in black with his neighbour, then the receding row */
export const ROW_FRONT: UV = [
  [0.5108, 0.6624], [0.5117, 0.6558], [0.522, 0.651], [0.5307, 0.6485], [0.5402, 0.6436], [0.548, 0.645], [0.556, 0.652],
  [0.558, 0.68], [0.557, 0.72], [0.556, 0.755], [0.5554, 0.7585], [0.5402, 0.7634], [0.5288, 0.7659], [0.5193, 0.7651],
  [0.5203, 0.7585], [0.5183, 0.7341], [0.5165, 0.7015], [0.5117, 0.6738],
];
export const ROW_MID: UV = [
  [0.556, 0.652], [0.5611, 0.646], [0.572, 0.647], [0.58, 0.649], [0.581, 0.69], [0.578, 0.7374], [0.5706, 0.7439],
  [0.563, 0.7504], [0.5554, 0.7585], [0.556, 0.72], [0.558, 0.68],
];
export const ROW_FAR: UV = [
  [0.58, 0.649], [0.601, 0.6518], [0.6029, 0.6624], [0.602, 0.6885], [0.5953, 0.7015], [0.5877, 0.721], [0.5782, 0.7374],
  [0.581, 0.69],
];

/** the near group in the left bay: blue, teal, white and striped robes, a small boy */
export const LEFT_GROUP: UV = [
  [0.0613, 0.6529], [0.068, 0.648], [0.105, 0.645], [0.1418, 0.647], [0.1645, 0.648], [0.182, 0.671], [0.1838, 0.7097],
  [0.18, 0.7546], [0.175, 0.7605], [0.154, 0.768], [0.14, 0.7695], [0.1155, 0.7755], [0.091, 0.78], [0.084, 0.7845],
  [0.0525, 0.783], [0.0508, 0.7546], [0.0525, 0.7097], [0.0455, 0.6918], [0.035, 0.6843], [0.0368, 0.6723], [0.0525, 0.6649],
];

/** the youth from the ablutions, bare to the waist */
export const BATHER: UV = [
  [0.28, 0.647], [0.2923, 0.6514], [0.2975, 0.6649], [0.301, 0.6918], [0.301, 0.7157], [0.2958, 0.7456], [0.2993, 0.768],
  [0.2905, 0.7695], [0.28, 0.774], [0.271, 0.7725], [0.2765, 0.7456], [0.273, 0.7187], [0.268, 0.7037], [0.266, 0.68],
  [0.271, 0.656],
];

export const BEHIND_L: UV = [
  [0.228, 0.665], [0.235, 0.652], [0.245, 0.648], [0.258, 0.65], [0.265, 0.66], [0.267, 0.7], [0.262, 0.73], [0.258, 0.745],
  [0.245, 0.748], [0.232, 0.75], [0.228, 0.72],
];
export const BEHIND_R: UV = [
  [0.302, 0.66], [0.31, 0.65], [0.32, 0.648], [0.335, 0.652], [0.345, 0.66], [0.345, 0.72], [0.335, 0.735], [0.315, 0.737],
  [0.303, 0.73],
];

interface Fig {
  name: string;
  outline: UV;
  feet: [number, number];
  thickness: number;
  color: string;
  shape?: 'rounded' | 'cloth';
}

const FIGS: Fig[] = [
  { name: 'figure: red-robed man', outline: MAN, feet: [0.69, 0.896], thickness: 0.5, color: '#8c2a1e' },
  { name: 'figure: boy in fustanella', outline: BOY, feet: [0.812, 0.884], thickness: 0.4, color: '#c9c1ad' },
  { name: 'figure: man in red trousers', outline: MAN2, feet: [0.885, 0.905], thickness: 0.5, color: '#a5402a' },
  { name: 'figure: centre row front', outline: ROW_FRONT, feet: [0.53, 0.766], thickness: 0.7, color: '#2f2b22' },
  { name: 'figure: centre row middle', outline: ROW_MID, feet: [0.566, 0.752], thickness: 1.5, color: '#6c7a34' },
  { name: 'figure: centre row far', outline: ROW_FAR, feet: [0.59, 0.72], thickness: 3.2, color: '#5a5240' },
  { name: 'figure: left group', outline: LEFT_GROUP, feet: [0.09, 0.782], thickness: 1.0, color: '#4f6d7a' },
  { name: 'figure: bather', outline: BATHER, feet: [0.285, 0.773], thickness: 0.32, color: '#b98c66', shape: 'rounded' },
  { name: 'figure: behind the column', outline: BEHIND_L, feet: [0.245, 0.748], thickness: 0.8, color: '#5f7a6a' },
  { name: 'figure: right of the bather', outline: BEHIND_R, feet: [0.322, 0.736], thickness: 0.8, color: '#3f3a32' },
];

export interface Figures {
  man: THREE.Group;
  manDepth: number;
  all: THREE.Group[];
}

export function buildFigures(a: AtelierContext, pt: Painter3): Figures {
  const all: THREE.Group[] = [];
  let man: THREE.Group | null = null;
  let manDepth = 6.4;
  for (const f of FIGS) {
    const depth = -levelAt(f.feet[0], f.feet[1], 0).z;
    const g = a.relief({ name: f.name, outline: f.outline, depth, thickness: f.thickness, color: f.color, shape: f.shape ?? 'cloth' });
    pt.occluder(g);
    all.push(g);
    if (f.outline === MAN) {
      man = g;
      manDepth = depth;
    }
  }
  return { man: man!, manDepth, all };
}
