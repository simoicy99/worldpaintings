import type { UV } from './paint';

/**
 * Contours hand-traced on the AIC image (1680 x 1341), normalised u, v with the
 * origin top left. Measured on 0.01 grids over 1.6x enlargements.
 */

/** Wine bottle: lip, neck, shoulder and body; its foot runs on under the cloth crest and the apples. */
export const BOTTLE: UV[] = [
  [0.4454, 0.035], [0.446, 0.02], [0.455, 0.0155], [0.465, 0.015], [0.476, 0.016], [0.4848, 0.022], [0.4848, 0.036],
  [0.4836, 0.05], [0.4855, 0.08], [0.487, 0.1], [0.49, 0.12], [0.495, 0.14], [0.5022, 0.17], [0.5115, 0.2],
  [0.5182, 0.23], [0.5238, 0.26], [0.5283, 0.3], [0.534, 0.35], [0.538, 0.4], [0.543, 0.45], [0.547, 0.48],
  [0.54, 0.487], [0.5, 0.49], [0.46, 0.488], [0.432, 0.484], [0.428, 0.45], [0.428, 0.4], [0.429, 0.35],
  [0.4305, 0.3], [0.4327, 0.26], [0.4353, 0.23], [0.439, 0.2], [0.4446, 0.17], [0.449, 0.14], [0.45, 0.1],
  [0.4494, 0.05], [0.4485, 0.036],
];

/**
 * Tipped wicker basket with its handle; the polygon keyholes round the opening of
 * the handle so the wall seen through it stays in the background paint.
 */
export const BASKET: UV[] = [
  [0.08, 0.071], [0.097, 0.079], [0.112, 0.1], [0.123, 0.114], [0.141, 0.1], [0.167, 0.093], [0.186, 0.09],
  [0.223, 0.095], [0.26, 0.107], [0.298, 0.123], [0.324, 0.137], [0.346, 0.16], [0.365, 0.184], [0.383, 0.202],
  [0.402, 0.226], [0.417, 0.249], [0.428, 0.277], [0.436, 0.31], [0.439, 0.366], [0.428, 0.413], [0.41, 0.44],
  [0.39, 0.452], [0.372, 0.462], [0.335, 0.476], [0.3, 0.486], [0.268, 0.494], [0.23, 0.5], [0.197, 0.504],
  [0.167, 0.492], [0.123, 0.47], [0.089, 0.436], [0.071, 0.404], [0.06, 0.367], [0.052, 0.297], [0.045, 0.25],
  [0.041, 0.193], [0.043, 0.14], [0.0455, 0.122],
  // keyhole round the handle's opening
  [0.0668, 0.124], [0.073, 0.14], [0.085, 0.146], [0.095, 0.14], [0.099, 0.125], [0.096, 0.113], [0.088, 0.111],
  [0.076, 0.111], [0.069, 0.116], [0.0668, 0.1235],
  [0.0458, 0.1215], [0.048, 0.109], [0.0595, 0.086],
];

/** The heap of apples filling the basket's mouth. */
export const HEAP: UV[] = [
  [0.12, 0.215], [0.15, 0.195], [0.19, 0.185], [0.22, 0.18], [0.26, 0.19], [0.3, 0.215], [0.33, 0.243],
  [0.36, 0.24], [0.4, 0.25], [0.415, 0.28], [0.43, 0.32], [0.43, 0.36], [0.415, 0.4], [0.4, 0.44], [0.37, 0.455],
  [0.33, 0.462], [0.3, 0.467], [0.27, 0.467], [0.24, 0.462], [0.21, 0.45], [0.18, 0.43], [0.16, 0.4], [0.13, 0.388],
  [0.11, 0.37], [0.1, 0.33], [0.097, 0.29], [0.105, 0.25],
];

/** Apples in the basket: centre u, v, radius (fraction of width) and the hue family. */
export const HEAP_APPLES: Array<[number, number, number, string]> = [
  [0.18, 0.25, 0.04, 'green'],
  [0.26, 0.235, 0.039, 'red'],
  [0.15, 0.225, 0.018, 'red'],
  [0.315, 0.285, 0.033, 'orange'],
  [0.38, 0.27, 0.03, 'yellow'],
  [0.175, 0.355, 0.033, 'green'],
  [0.249, 0.338, 0.037, 'green'],
  [0.24, 0.425, 0.035, 'red'],
  [0.31, 0.43, 0.035, 'yellow'],
  [0.342, 0.333, 0.026, 'peach'],
  [0.362, 0.376, 0.03, 'yellow'],
  [0.375, 0.42, 0.026, 'yellow'],
  [0.405, 0.34, 0.024, 'peach'],
  [0.117, 0.305, 0.02, 'yellow'],
  [0.143, 0.37, 0.02, 'red'],
  [0.19, 0.41, 0.018, 'green'],
  [0.21, 0.205, 0.015, 'red'],
];

/** Wooden block propping the basket: front face and top, its right end under the basket. */
export const BLOCK: UV[] = [
  [0.0353, 0.434], [0.052, 0.428], [0.074, 0.42], [0.1, 0.44], [0.13, 0.462], [0.16, 0.48], [0.197, 0.5],
  [0.2, 0.534], [0.16, 0.533], [0.12, 0.531], [0.08, 0.528], [0.039, 0.525], [0.036, 0.49], [0.035, 0.455],
];

/**
 * The white cloth, clockwise from the tip of its left lobe: crest against the bottle,
 * the right-hand folded flap, the fall over the right edge to the canvas foot, then the
 * hem rising diagonally back to the lobe.
 */
export const CLOTH: UV[] = [
  [0.097, 0.765], [0.106, 0.752], [0.125, 0.722], [0.146, 0.695], [0.165, 0.668], [0.179, 0.646], [0.196, 0.624],
  [0.212, 0.604], [0.228, 0.585], [0.245, 0.57], [0.265, 0.56], [0.298, 0.548], [0.33, 0.553], [0.352, 0.552],
  [0.378, 0.538], [0.383, 0.5], [0.381, 0.483], [0.393, 0.444], [0.412, 0.42], [0.45, 0.413], [0.475, 0.417],
  [0.481, 0.444], [0.487, 0.487], [0.494, 0.53], [0.519, 0.554], [0.535, 0.585], [0.552, 0.61], [0.57, 0.625],
  [0.618, 0.603], [0.66, 0.592], [0.698, 0.583], [0.731, 0.571], [0.76, 0.585], [0.79, 0.6], [0.843, 0.6],
  [0.86, 0.612], [0.857, 0.674], [0.843, 0.757], [0.823, 0.823], [0.81, 0.881], [0.797, 0.94], [0.787, 1.0],
  [0.46, 1.0], [0.397, 0.944], [0.345, 0.902], [0.278, 0.869], [0.212, 0.836], [0.159, 0.811], [0.12, 0.795],
  [0.1, 0.785],
];
/** index range of CLOTH lying on the tabletop: from the hem's meeting with the left edge round to the right edge */
export const CLOTH_TABLE_FROM = 45; // [0.278, 0.869]
export const CLOTH_TABLE_TO = 37; // [0.843, 0.757]
/** the hem of the left fall, on the curtain over the left edge */
export const CLOTH_HEM: UV[] = [[0.278, 0.869], [0.345, 0.902], [0.397, 0.944], [0.46, 1.0]];
/** right side of the right fall */
export const CLOTH_RIGHT_SIDE: UV[] = [[0.843, 0.757], [0.823, 0.823], [0.81, 0.881], [0.797, 0.94], [0.787, 1.0]];

/** Rimmed oval plate under the biscuits, with its dark foot. */
export const PLATE: UV[] = [
  [0.5805, 0.383], [0.597, 0.36], [0.634, 0.35], [0.68, 0.345], [0.73, 0.342], [0.783, 0.3435], [0.813, 0.348],
  [0.835, 0.36], [0.845, 0.383], [0.839, 0.4065], [0.82, 0.425], [0.8, 0.445], [0.76, 0.455], [0.7, 0.458],
  [0.64, 0.452], [0.627, 0.432], [0.597, 0.416], [0.582, 0.399],
];

/** Stack of biscuits, with the two that lean up from its top. */
export const BISCUITS: UV[] = [
  [0.622, 0.345], [0.63, 0.318], [0.64, 0.3], [0.65, 0.283], [0.66, 0.268], [0.672, 0.262], [0.686, 0.263],
  [0.7, 0.272], [0.703, 0.29], [0.702, 0.31], [0.708, 0.3], [0.722, 0.285], [0.738, 0.27], [0.752, 0.262],
  [0.765, 0.265], [0.772, 0.28], [0.768, 0.3], [0.762, 0.322], [0.77, 0.34], [0.777, 0.362], [0.775, 0.385],
  [0.77, 0.405], [0.755, 0.42], [0.735, 0.428], [0.7, 0.431], [0.672, 0.431], [0.645, 0.425], [0.628, 0.41],
  [0.623, 0.39], [0.621, 0.37],
];
/** leaning biscuits: foot and tip on the canvas */
export const LEANING: Array<[UV, UV]> = [
  [[0.645, 0.335], [0.678, 0.268]],
  [[0.715, 0.34], [0.755, 0.268]],
];

/**
 * Loose apples on the table and cloth: centre u, v, radius (fraction of width),
 * vertical stretch, whether it rests on the cloth, rank depth, and a name.
 */
export interface LooseApple {
  id: string;
  u: number;
  v: number;
  r: number;
  tall?: number;
  onCloth: boolean;
  rank: number;
}
export const LOOSE: LooseApple[] = [
  { id: 'left-apple', u: 0.232, v: 0.545, r: 0.036, onCloth: false, rank: 4.2 },
  { id: 'red-apple', u: 0.293, v: 0.64, r: 0.042, onCloth: true, rank: 3.1 },
  { id: 'crest-apple', u: 0.368, v: 0.545, r: 0.031, onCloth: true, rank: 4.15 },
  { id: 'front-apple', u: 0.488, v: 0.664, r: 0.037, onCloth: true, rank: 3.2 },
  { id: 'bottle-apple', u: 0.515, v: 0.487, r: 0.025, onCloth: false, rank: 4.9 },
  { id: 'plate-apple', u: 0.583, v: 0.465, r: 0.03, onCloth: false, rank: 5.0 },
  { id: 'peach-apple', u: 0.572, v: 0.52, r: 0.037, onCloth: false, rank: 4.6 },
  { id: 'yellow-apple', u: 0.645, v: 0.488, r: 0.032, onCloth: false, rank: 4.95 },
  { id: 'big-red-apple', u: 0.636, v: 0.566, r: 0.047, onCloth: true, rank: 3.9 },
  { id: 'gold-apple', u: 0.722, v: 0.532, r: 0.039, onCloth: false, rank: 4.4 },
  { id: 'back-red-apple', u: 0.786, v: 0.492, r: 0.036, onCloth: false, rank: 4.8 },
  { id: 'low-red-apple', u: 0.797, v: 0.568, r: 0.032, onCloth: false, rank: 4.35 },
  { id: 'lone-apple', u: 0.912, v: 0.558, r: 0.034, tall: 1.75, onCloth: false, rank: 4.0 },
];

/** Front faces of the two table parts (apron boards) as painted. */
export const APRON_LEFT: UV[] = [
  [0.0, 0.885], [0.1, 0.887], [0.2, 0.889], [0.3, 0.892], [0.38, 0.894], [0.47, 0.896], [0.47, 1.0], [0.0, 1.0],
];
export const APRON_RIGHT: UV[] = [[0.8, 0.752], [0.9, 0.754], [1.0, 0.756], [1.0, 0.878], [0.9, 0.877], [0.8, 0.876]];

/** The five premeasured landmarks (anchors.json) */
export const ANCHOR = {
  bottle: [0.463095, 0.055183] as UV,
  basket: [0.089286, 0.108128] as UV,
  greenApple: [0.179762, 0.275168] as UV,
  plate: [0.727976, 0.387025] as UV,
  redApple: [0.292857, 0.645787] as UV,
};
