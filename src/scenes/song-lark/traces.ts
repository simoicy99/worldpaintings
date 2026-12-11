/**
 * Hand-traced contours of The Song of the Lark, in normalised (u, v) of the
 * original (1273 x 1650), top-left origin. Each was traced over 2-3x zoomed
 * crops of public/art/song-lark/original.jpg with a 0.01 grid and checked as an
 * overlay; points run round the visible paint edge of the object.
 */
export type UV = [number, number];

/** The reaper's whole standing silhouette without arms, kerchief knot or legs: crown, right side, hem, left side, profile. */
export const BODY: UV[] = [
  [0.575, 0.143], [0.598, 0.147], [0.618, 0.152], [0.632, 0.157], [0.643, 0.162], [0.652, 0.17], [0.66, 0.18], [0.666, 0.19], [0.673, 0.2], [0.678, 0.212], [0.668, 0.228], [0.656, 0.243], [0.646, 0.252], [0.636, 0.265],
  [0.652, 0.274], [0.682, 0.282], [0.7, 0.291], [0.711, 0.307], [0.714, 0.335], [0.714, 0.368], [0.712, 0.393], [0.706, 0.399], [0.672, 0.401],
  [0.66, 0.402], [0.646, 0.413], [0.646, 0.432], [0.656, 0.445], [0.662, 0.5], [0.68, 0.535], [0.693, 0.56], [0.697, 0.6], [0.702, 0.66], [0.704, 0.73], [0.7, 0.787],
  [0.665, 0.79], [0.626, 0.787], [0.577, 0.779], [0.527, 0.775], [0.478, 0.772], [0.443, 0.765],
  [0.449, 0.72], [0.45, 0.66], [0.452, 0.6], [0.452, 0.555], [0.456, 0.52], [0.458, 0.47], [0.462, 0.43], [0.466, 0.405],
  [0.457, 0.39], [0.464, 0.368], [0.47, 0.34], [0.473, 0.313], [0.482, 0.296], [0.503, 0.285], [0.525, 0.277], [0.545, 0.27],
  [0.552, 0.255], [0.552, 0.243], [0.542, 0.235], [0.536, 0.226], [0.531, 0.214], [0.528, 0.203], [0.53, 0.192], [0.529, 0.178], [0.529, 0.163], [0.54, 0.152], [0.556, 0.146],
];

/** Upturned face and neck down to the open collar. */
export const FACE: UV[] = [
  [0.531, 0.168], [0.548, 0.163], [0.566, 0.168], [0.582, 0.18], [0.59, 0.2], [0.594, 0.225], [0.603, 0.245], [0.614, 0.262], [0.626, 0.272],
  [0.6, 0.278], [0.585, 0.292], [0.574, 0.302], [0.562, 0.29], [0.548, 0.276], [0.552, 0.255], [0.552, 0.243], [0.542, 0.235], [0.536, 0.226],
  [0.531, 0.214], [0.528, 0.203], [0.53, 0.192], [0.529, 0.178],
];

/** Red-brown kerchief over the hair, including the knot and its loose tail behind the neck. Upper right edge re-measured against the sky (dark paint threshold): it lies 0.02-0.03 u outside the first trace. */
export const SCARF: UV[] = [
  [0.529, 0.163], [0.54, 0.152], [0.556, 0.146], [0.575, 0.143], [0.598, 0.147], [0.618, 0.152], [0.632, 0.157], [0.643, 0.162], [0.652, 0.17],
  [0.66, 0.18], [0.666, 0.19], [0.673, 0.2], [0.68, 0.21], [0.685, 0.22], [0.696, 0.229], [0.684, 0.238], [0.688, 0.254], [0.672, 0.259], [0.65, 0.264], [0.636, 0.265],
  [0.626, 0.272], [0.614, 0.262], [0.603, 0.245], [0.594, 0.225], [0.59, 0.2], [0.582, 0.18], [0.566, 0.168], [0.548, 0.163], [0.531, 0.168],
];

/** Knot and tail of the kerchief, for its own modelled lump. */
export const KNOT: UV[] = [[0.64, 0.205], [0.664, 0.2], [0.68, 0.21], [0.685, 0.22], [0.696, 0.229], [0.684, 0.238], [0.688, 0.254], [0.672, 0.259], [0.65, 0.264], [0.64, 0.25]];

/** Loose wisp of hair just right of the knot, lying on the sky past the kerchief's outline. */
export const WISP: UV[] = [[0.693, 0.241], [0.703, 0.239], [0.711, 0.245], [0.709, 0.256], [0.698, 0.258], [0.692, 0.25]];

/** The sliver of shadowed ground boxed in between her right forearm, fist and apron: wholly enclosed by her outlines, so it is erased with them (left in, its dark paint is smeared into the fill). */
export const FIST_GAP: UV[] = [[0.438, 0.512], [0.45, 0.512], [0.45, 0.534], [0.438, 0.534]];

/** White linen blouse with its two gathered half sleeves, from the collar to the apron band. */
export const BLOUSE: UV[] = [
  [0.545, 0.27], [0.548, 0.276], [0.562, 0.29], [0.574, 0.302], [0.585, 0.292], [0.6, 0.278], [0.626, 0.272], [0.636, 0.265], [0.652, 0.274],
  [0.682, 0.282], [0.7, 0.291], [0.711, 0.307], [0.714, 0.335], [0.714, 0.368], [0.711, 0.393], [0.672, 0.398], [0.66, 0.4], [0.62, 0.405],
  [0.58, 0.408], [0.52, 0.405], [0.475, 0.402], [0.457, 0.39], [0.464, 0.368], [0.47, 0.34], [0.473, 0.313], [0.482, 0.296], [0.503, 0.285], [0.525, 0.277],
];

/** Indigo apron, bunched up over the belly. */
export const APRON: UV[] = [
  [0.466, 0.405], [0.52, 0.408], [0.58, 0.41], [0.62, 0.407], [0.646, 0.413], [0.646, 0.432], [0.656, 0.445], [0.662, 0.5], [0.668, 0.522],
  [0.62, 0.535], [0.58, 0.54], [0.52, 0.545], [0.47, 0.54], [0.456, 0.52], [0.458, 0.47], [0.462, 0.43],
];

/** Long brown skirt below the apron to the hem. */
export const SKIRT: UV[] = [
  [0.456, 0.52], [0.47, 0.54], [0.52, 0.545], [0.58, 0.54], [0.62, 0.535], [0.668, 0.522], [0.68, 0.535], [0.693, 0.56], [0.697, 0.6], [0.702, 0.66],
  [0.704, 0.73], [0.7, 0.787], [0.665, 0.79], [0.626, 0.787], [0.577, 0.779], [0.527, 0.775], [0.478, 0.772], [0.443, 0.765], [0.449, 0.72],
  [0.45, 0.66], [0.452, 0.6], [0.452, 0.555],
];

/** Her right forearm (image left) from the sleeve to the fist round the sickle handle. */
export const ARM_R: UV[] = [
  [0.458, 0.395], [0.452, 0.42], [0.446, 0.44], [0.439, 0.46], [0.431, 0.48], [0.42, 0.497], [0.405, 0.507], [0.388, 0.511], [0.374, 0.517],
  [0.367, 0.524], [0.366, 0.54], [0.372, 0.552], [0.381, 0.557], [0.398, 0.553], [0.412, 0.548], [0.438, 0.549], [0.44, 0.536], [0.43, 0.528],
  [0.44, 0.51], [0.448, 0.49], [0.453, 0.465], [0.457, 0.44], [0.462, 0.41],
];

/** Her left forearm (image right) hanging past the apron, the hand loosely open at the skirt. */
export const ARM_L: UV[] = [
  [0.711, 0.395], [0.703, 0.42], [0.7, 0.46], [0.697, 0.5], [0.692, 0.53], [0.685, 0.548], [0.672, 0.56], [0.655, 0.575], [0.645, 0.588],
  [0.628, 0.59], [0.622, 0.575], [0.632, 0.56], [0.648, 0.545], [0.657, 0.52], [0.655, 0.47], [0.655, 0.42], [0.668, 0.395],
];

/** Sickle blade: outer edge from the fist to the point, back along the inner (cutting) edge. */
export const SICKLE: UV[] = [
  [0.364, 0.531], [0.342, 0.526], [0.317, 0.524], [0.293, 0.526], [0.273, 0.531], [0.259, 0.539], [0.249, 0.549], [0.244, 0.558], [0.245, 0.569],
  [0.249, 0.583], [0.254, 0.569], [0.259, 0.556], [0.271, 0.547], [0.293, 0.537], [0.317, 0.533], [0.342, 0.535], [0.359, 0.541],
];

/** Leading bare leg and foot (her right), shin below the hem to the splayed toes. */
export const LEG_FRONT: UV[] = [
  [0.547, 0.785], [0.55, 0.8], [0.542, 0.855], [0.522, 0.885], [0.5, 0.9], [0.49, 0.92], [0.508, 0.927], [0.547, 0.923], [0.577, 0.912],
  [0.586, 0.885], [0.596, 0.847], [0.6, 0.8], [0.6, 0.785],
];

/** Trailing leg: ankle and raised heel under the hem, toes showing left of the front shin. */
export const LEG_BACK: UV[] = [
  [0.6, 0.787], [0.665, 0.79], [0.662, 0.815], [0.645, 0.828], [0.62, 0.835], [0.596, 0.846], [0.56, 0.85], [0.532, 0.852], [0.524, 0.846],
  [0.53, 0.838], [0.548, 0.83], [0.596, 0.81],
];

/** The two corn ricks at the far left: smaller one behind, taller one in front. */
export const HAY_BACK: UV[] = [
  [0.015, 0.356], [0.018, 0.335], [0.024, 0.328], [0.039, 0.316], [0.056, 0.304], [0.073, 0.311], [0.085, 0.316], [0.09, 0.358],
];
export const HAY_FRONT: UV[] = [
  [0.082, 0.358], [0.084, 0.318], [0.097, 0.307], [0.114, 0.298], [0.127, 0.304], [0.139, 0.314], [0.148, 0.323], [0.152, 0.337], [0.152, 0.358],
];

/** The red half sun sitting on the tree line. */
export const SUN: UV[] = [
  [0.323, 0.33], [0.326, 0.318], [0.334, 0.309], [0.346, 0.304], [0.358, 0.303], [0.37, 0.305], [0.381, 0.311], [0.388, 0.319], [0.391, 0.33],
  [0.375, 0.333], [0.35, 0.334],
];

/** The lark itself, a dark fleck high in the sky at upper left, and a second bird at right. */
export const LARK: UV[] = [
  [0.241, 0.0605], [0.248, 0.059], [0.252, 0.0595], [0.256, 0.0585], [0.262, 0.0555], [0.2635, 0.057], [0.258, 0.061], [0.255, 0.0635], [0.251, 0.062], [0.247, 0.0625],
];
/** Small flock of swallows/larks low over the right-hand field: [centre u, centre v, half span u, heading tilt]. */
export const BIRDS_R: Array<[number, number, number, number]> = [
  [0.925, 0.2565, 0.009, -0.12],
  [0.9, 0.2555, 0.006, 0.15],
  [0.931, 0.246, 0.005, -0.35],
  [0.939, 0.233, 0.005, -0.4],
];

/** A green weed rosette in the near field at lower left (paint source for the field's modelled weeds). */
export const WEED: UV[] = [[0.133, 0.892], [0.137, 0.885], [0.144, 0.884], [0.148, 0.89], [0.146, 0.898], [0.138, 0.899]];

/** A patch of the green crop band at the far left, inside one drilled row (paint source for the crop's modelled ground). */
export const CROP: UV[] = [[0.06, 0.382], [0.074, 0.382], [0.074, 0.388], [0.06, 0.388]];

/** A pale clod of bare earth in the near field left of the reaper (paint source for the ridges' clods). */
export const CLOD: UV[] = [[0.331, 0.689], [0.337, 0.685], [0.344, 0.687], [0.346, 0.693], [0.339, 0.697], [0.332, 0.695]];

/**
 * Paint patches well inside each garment (and the blade): the colour each part shows on its
 * sides and back is the mean of the painter's paint here.
 */
export const PATCH: Record<'face' | 'scarf' | 'blouse' | 'apron' | 'skirt' | 'sickle', UV[]> = {
  face: [[0.54, 0.18], [0.575, 0.18], [0.58, 0.22], [0.545, 0.225]],
  scarf: [[0.6, 0.165], [0.628, 0.178], [0.64, 0.22], [0.612, 0.24], [0.598, 0.2]],
  blouse: [[0.5, 0.31], [0.68, 0.31], [0.68, 0.38], [0.5, 0.38]],
  apron: [[0.48, 0.43], [0.64, 0.43], [0.64, 0.51], [0.48, 0.51]],
  skirt: [[0.47, 0.6], [0.68, 0.6], [0.68, 0.74], [0.47, 0.74]],
  sickle: [[0.29, 0.527], [0.32, 0.525], [0.32, 0.532], [0.29, 0.535]],
};
