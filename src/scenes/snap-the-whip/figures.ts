import * as THREE from 'three';
import type { AtelierContext, ReliefShape } from '../../atelier';
import { v3, type UV } from './util';

/**
 * The chain of seven boys and the fallen pair.
 *
 * Every contour below was traced by hand on the museum image in native u, v
 * (origin top left). Each boy is several separate volumes (head and hat,
 * body, arms, legs) so that hats, shirts and breeches keep their own colour
 * on the sides and back, and so that arms sit at the depth of the hand they
 * hold: the chain is one physically continuous line, not seven cut-outs.
 */

interface Part {
  key: string;
  outline: UV[];
  /** forward depth of this part's painted plane, metres */
  depth: number;
  thickness: number;
  color: string;
  shape?: ReliefShape;
}

interface Boy {
  name: string;
  parts: Part[];
  /** image point of the standing foot, used for the walking obstacle */
  foot: UV;
  footDepth: number;
  block: number;
}

const SKIN = '#b5734f';

const BOYS: Boy[] = [
  {
    name: 'boy-1-white-shirt',
    foot: [0.275, 0.7],
    footDepth: 5.65,
    block: 0.22,
    parts: [
      {
        key: 'legs',
        depth: 5.65,
        thickness: 0.17,
        color: '#8a6f45',
        outline: [
          [0.278, 0.503], [0.3, 0.508], [0.33, 0.512], [0.338, 0.54], [0.346, 0.575], [0.352, 0.6], [0.366, 0.597],
          [0.385, 0.588], [0.396, 0.592], [0.402, 0.612], [0.4, 0.634], [0.39, 0.63], [0.378, 0.618], [0.36, 0.622],
          [0.35, 0.64], [0.338, 0.645], [0.326, 0.63], [0.312, 0.6], [0.3, 0.59], [0.29, 0.612], [0.286, 0.636],
          [0.284, 0.665], [0.28, 0.69], [0.272, 0.704], [0.258, 0.71], [0.255, 0.7], [0.264, 0.69], [0.268, 0.665],
          [0.268, 0.64], [0.258, 0.632], [0.255, 0.605], [0.26, 0.57], [0.268, 0.54], [0.274, 0.52],
        ],
      },
      {
        key: 'body',
        depth: 5.64,
        thickness: 0.22,
        color: '#d8d2bf',
        shape: 'cloth',
        outline: [
          [0.29, 0.418], [0.281, 0.432], [0.277, 0.455], [0.276, 0.495], [0.28, 0.512], [0.3, 0.516], [0.328, 0.518],
          [0.33, 0.49], [0.334, 0.462], [0.332, 0.438], [0.318, 0.424], [0.305, 0.42],
        ],
      },
      {
        key: 'arm',
        depth: 5.45,
        thickness: 0.09,
        color: '#d8d2bf',
        outline: [
          [0.322, 0.428], [0.335, 0.44], [0.347, 0.457], [0.361, 0.475], [0.373, 0.487], [0.377, 0.5], [0.369, 0.514],
          [0.357, 0.512], [0.341, 0.498], [0.328, 0.492], [0.322, 0.47], [0.318, 0.445],
        ],
      },
      {
        key: 'head',
        depth: 5.63,
        thickness: 0.17,
        color: '#5b4426',
        outline: [
          [0.275, 0.372], [0.283, 0.358], [0.3, 0.352], [0.316, 0.357], [0.326, 0.372], [0.327, 0.392], [0.322, 0.408],
          [0.312, 0.42], [0.3, 0.428], [0.288, 0.426], [0.28, 0.418], [0.274, 0.405], [0.277, 0.39],
        ],
      },
    ],
  },
  {
    name: 'boy-2-dark-jacket',
    foot: [0.34, 0.688],
    footDepth: 6.0,
    block: 0.22,
    parts: [
      {
        key: 'legs',
        depth: 6.0,
        thickness: 0.17,
        color: '#4f3524',
        outline: [
          [0.336, 0.505], [0.385, 0.508], [0.4, 0.53], [0.415, 0.55], [0.42, 0.575], [0.41, 0.59], [0.395, 0.585],
          [0.38, 0.575], [0.365, 0.585], [0.352, 0.6], [0.346, 0.63], [0.345, 0.655], [0.35, 0.675], [0.346, 0.69],
          [0.332, 0.692], [0.325, 0.684], [0.33, 0.668], [0.332, 0.64], [0.328, 0.61], [0.326, 0.57], [0.33, 0.535],
        ],
      },
      {
        key: 'body',
        depth: 5.99,
        thickness: 0.22,
        color: '#4a4638',
        shape: 'cloth',
        outline: [
          [0.345, 0.408], [0.337, 0.425], [0.334, 0.46], [0.336, 0.51], [0.36, 0.515], [0.385, 0.512], [0.392, 0.49],
          [0.398, 0.465], [0.396, 0.44], [0.388, 0.422], [0.374, 0.41], [0.36, 0.414],
        ],
      },
      {
        key: 'head',
        depth: 5.98,
        thickness: 0.17,
        color: '#6b3322',
        outline: [
          [0.334, 0.381], [0.342, 0.366], [0.352, 0.354], [0.364, 0.351], [0.374, 0.358], [0.38, 0.374], [0.379, 0.398],
          [0.372, 0.41], [0.36, 0.416], [0.348, 0.415], [0.343, 0.404], [0.344, 0.39],
        ],
      },
    ],
  },
  {
    name: 'boy-3-red-braces',
    foot: [0.41, 0.745],
    footDepth: 4.9,
    block: 0.2,
    parts: [
      {
        key: 'legs',
        depth: 4.9,
        thickness: 0.16,
        color: '#5d6b7c',
        outline: [
          [0.414, 0.514], [0.464, 0.518], [0.47, 0.55], [0.466, 0.6], [0.452, 0.65], [0.447, 0.69], [0.432, 0.698],
          [0.422, 0.712], [0.419, 0.736], [0.406, 0.752], [0.391, 0.758], [0.389, 0.75], [0.398, 0.73], [0.403, 0.704],
          [0.398, 0.675], [0.396, 0.64], [0.399, 0.6], [0.405, 0.565], [0.411, 0.538],
        ],
      },
      {
        key: 'trailing-foot',
        depth: 4.92,
        thickness: 0.07,
        color: SKIN,
        outline: [
          [0.474, 0.692], [0.486, 0.69], [0.496, 0.7], [0.506, 0.715], [0.507, 0.724], [0.498, 0.722], [0.486, 0.712],
          [0.476, 0.706],
        ],
      },
      {
        key: 'body',
        depth: 4.89,
        thickness: 0.21,
        color: '#8d8a82',
        shape: 'cloth',
        outline: [
          [0.432, 0.434], [0.42, 0.444], [0.414, 0.462], [0.414, 0.484], [0.415, 0.522], [0.44, 0.526], [0.464, 0.524],
          [0.464, 0.47], [0.46, 0.436], [0.448, 0.43],
        ],
      },
      {
        key: 'arm',
        depth: 5.1,
        thickness: 0.08,
        color: '#8d8a82',
        outline: [
          [0.424, 0.44], [0.416, 0.446], [0.4, 0.458], [0.388, 0.467], [0.383, 0.48], [0.39, 0.493], [0.404, 0.49],
          [0.416, 0.484], [0.424, 0.47],
        ],
      },
      {
        key: 'head',
        depth: 4.88,
        thickness: 0.16,
        color: '#5a4a30',
        outline: [
          [0.419, 0.388], [0.42, 0.37], [0.428, 0.358], [0.44, 0.354], [0.452, 0.36], [0.458, 0.375], [0.458, 0.398],
          [0.455, 0.415], [0.448, 0.43], [0.436, 0.438], [0.427, 0.436], [0.42, 0.425], [0.417, 0.412], [0.42, 0.4],
        ],
      },
    ],
  },
  {
    name: 'boy-4-straw-hat',
    foot: [0.456, 0.77],
    footDepth: 4.6,
    block: 0.22,
    parts: [
      {
        key: 'legs',
        depth: 4.6,
        thickness: 0.17,
        color: '#6a472a',
        outline: [
          [0.467, 0.492], [0.5, 0.492], [0.512, 0.525], [0.522, 0.548], [0.548, 0.545], [0.56, 0.572], [0.576, 0.598],
          [0.592, 0.598], [0.6, 0.588], [0.604, 0.572], [0.613, 0.567], [0.622, 0.58], [0.633, 0.6], [0.636, 0.614],
          [0.629, 0.623], [0.616, 0.612], [0.606, 0.616], [0.601, 0.636], [0.58, 0.64], [0.556, 0.637], [0.538, 0.618],
          [0.52, 0.595], [0.503, 0.575], [0.49, 0.59], [0.48, 0.62], [0.474, 0.66], [0.471, 0.692], [0.469, 0.72],
          [0.474, 0.748], [0.47, 0.766], [0.456, 0.77], [0.447, 0.782], [0.438, 0.787], [0.436, 0.78], [0.446, 0.765],
          [0.454, 0.745], [0.455, 0.722], [0.443, 0.716], [0.441, 0.68], [0.44, 0.64], [0.443, 0.6], [0.452, 0.568],
          [0.461, 0.535],
        ],
      },
      {
        key: 'body',
        depth: 4.59,
        thickness: 0.24,
        color: '#5f6f7e',
        shape: 'cloth',
        outline: [
          [0.47, 0.39], [0.461, 0.402], [0.458, 0.44], [0.459, 0.5], [0.465, 0.538], [0.476, 0.53], [0.478, 0.497],
          [0.5, 0.495], [0.51, 0.522], [0.52, 0.548], [0.535, 0.55], [0.549, 0.543], [0.553, 0.522], [0.546, 0.495],
          [0.542, 0.47], [0.54, 0.445], [0.53, 0.415], [0.508, 0.39], [0.492, 0.394],
        ],
      },
      {
        key: 'arm',
        depth: 4.72,
        thickness: 0.09,
        color: '#5f6f7e',
        outline: [
          [0.508, 0.39], [0.524, 0.402], [0.546, 0.42], [0.566, 0.438], [0.586, 0.453], [0.598, 0.456], [0.602, 0.468],
          [0.596, 0.48], [0.584, 0.48], [0.56, 0.47], [0.542, 0.468], [0.528, 0.45], [0.512, 0.42],
        ],
      },
      {
        key: 'head',
        depth: 4.58,
        thickness: 0.17,
        color: '#8a7a4c',
        outline: [
          [0.454, 0.333], [0.463, 0.32], [0.475, 0.311], [0.488, 0.309], [0.499, 0.317], [0.506, 0.334], [0.511, 0.358],
          [0.506, 0.374], [0.498, 0.39], [0.486, 0.398], [0.472, 0.396], [0.462, 0.384], [0.457, 0.368], [0.458, 0.35],
          [0.46, 0.341],
        ],
      },
    ],
  },
  {
    name: 'boy-5-stretched',
    foot: [0.69, 0.72],
    footDepth: 5.05,
    block: 0.22,
    parts: [
      {
        key: 'legs',
        depth: 5.05,
        thickness: 0.17,
        color: '#6f5d44',
        outline: [
          [0.662, 0.508], [0.69, 0.514], [0.722, 0.494], [0.735, 0.518], [0.738, 0.55], [0.736, 0.582], [0.741, 0.612],
          [0.75, 0.642], [0.758, 0.668], [0.758, 0.684], [0.755, 0.694], [0.762, 0.712], [0.761, 0.726], [0.75, 0.73],
          [0.742, 0.722], [0.741, 0.7], [0.733, 0.69], [0.722, 0.668], [0.712, 0.64], [0.703, 0.6], [0.697, 0.57],
          [0.685, 0.58], [0.673, 0.605], [0.664, 0.635], [0.659, 0.665], [0.657, 0.69], [0.656, 0.71], [0.65, 0.727],
          [0.638, 0.734], [0.628, 0.731], [0.631, 0.72], [0.642, 0.706], [0.646, 0.69], [0.642, 0.676], [0.645, 0.64],
          [0.647, 0.6], [0.649, 0.57], [0.654, 0.545], [0.66, 0.525],
        ],
      },
      {
        key: 'body',
        depth: 5.04,
        thickness: 0.22,
        color: '#e0dccb',
        shape: 'cloth',
        outline: [
          [0.67, 0.42], [0.66, 0.432], [0.657, 0.466], [0.661, 0.49], [0.663, 0.512], [0.685, 0.516], [0.71, 0.508],
          [0.722, 0.492], [0.727, 0.47], [0.724, 0.44], [0.712, 0.414], [0.694, 0.412], [0.682, 0.42],
        ],
      },
      {
        key: 'arm-left',
        depth: 4.9,
        thickness: 0.08,
        color: '#e0dccb',
        outline: [
          [0.668, 0.422], [0.652, 0.431], [0.632, 0.443], [0.613, 0.451], [0.603, 0.457], [0.601, 0.47], [0.61, 0.479],
          [0.626, 0.476], [0.646, 0.469], [0.66, 0.466], [0.668, 0.445],
        ],
      },
      {
        key: 'arm-right',
        depth: 5.1,
        thickness: 0.08,
        color: '#e0dccb',
        outline: [
          [0.706, 0.411], [0.732, 0.418], [0.752, 0.425], [0.772, 0.431], [0.792, 0.436], [0.801, 0.44], [0.8, 0.452],
          [0.789, 0.457], [0.772, 0.454], [0.754, 0.456], [0.738, 0.46], [0.725, 0.47], [0.712, 0.45],
        ],
      },
      {
        key: 'head',
        depth: 5.03,
        thickness: 0.16,
        color: '#5e5632',
        outline: [
          [0.657, 0.376], [0.664, 0.362], [0.676, 0.353], [0.688, 0.354], [0.696, 0.364], [0.699, 0.382], [0.697, 0.4],
          [0.69, 0.414], [0.68, 0.422], [0.669, 0.42], [0.662, 0.41], [0.659, 0.397], [0.661, 0.386],
        ],
      },
    ],
  },
  {
    name: 'boy-6-leader',
    foot: [0.86, 0.71],
    footDepth: 5.25,
    block: 0.22,
    parts: [
      {
        key: 'legs',
        depth: 5.25,
        thickness: 0.17,
        color: '#6b5a40',
        outline: [
          [0.853, 0.5], [0.88, 0.51], [0.908, 0.508], [0.916, 0.545], [0.913, 0.58], [0.919, 0.61], [0.927, 0.64],
          [0.931, 0.656], [0.922, 0.666], [0.906, 0.661], [0.896, 0.64], [0.889, 0.61], [0.882, 0.58], [0.874, 0.565],
          [0.864, 0.585], [0.855, 0.612], [0.848, 0.642], [0.843, 0.67], [0.84, 0.694], [0.836, 0.712], [0.826, 0.724],
          [0.811, 0.732], [0.798, 0.73], [0.797, 0.721], [0.81, 0.708], [0.819, 0.692], [0.817, 0.683], [0.824, 0.672],
          [0.828, 0.648], [0.83, 0.62], [0.833, 0.59], [0.84, 0.565], [0.848, 0.54],
        ],
      },
      {
        key: 'body',
        depth: 5.24,
        thickness: 0.22,
        color: '#6c7078',
        shape: 'cloth',
        outline: [
          [0.862, 0.408], [0.852, 0.42], [0.855, 0.468], [0.852, 0.5], [0.85, 0.532], [0.862, 0.536], [0.88, 0.52],
          [0.905, 0.522], [0.912, 0.5], [0.912, 0.45], [0.906, 0.422], [0.892, 0.404], [0.878, 0.412],
        ],
      },
      {
        key: 'arms',
        depth: 5.2,
        thickness: 0.09,
        color: '#6c7078',
        outline: [
          [0.86, 0.408], [0.846, 0.412], [0.83, 0.421], [0.815, 0.427], [0.806, 0.433], [0.8, 0.444], [0.805, 0.456],
          [0.82, 0.46], [0.84, 0.464], [0.858, 0.468], [0.866, 0.44],
        ],
      },
      {
        key: 'head',
        depth: 5.23,
        thickness: 0.17,
        color: '#a39560',
        outline: [
          [0.842, 0.363], [0.849, 0.347], [0.86, 0.331], [0.872, 0.327], [0.881, 0.337], [0.886, 0.352], [0.894, 0.365],
          [0.892, 0.388], [0.888, 0.405], [0.876, 0.414], [0.862, 0.412], [0.852, 0.403], [0.846, 0.39], [0.848, 0.374],
        ],
      },
    ],
  },
  {
    name: 'boy-7-anchor',
    foot: [0.936, 0.715],
    footDepth: 5.32,
    block: 0.22,
    parts: [
      {
        key: 'legs',
        depth: 5.32,
        thickness: 0.17,
        color: '#4d3826',
        outline: [
          [0.908, 0.506], [0.944, 0.514], [0.95, 0.545], [0.949, 0.585], [0.945, 0.615], [0.94, 0.64], [0.946, 0.662],
          [0.947, 0.69], [0.943, 0.704], [0.946, 0.72], [0.938, 0.728], [0.928, 0.724], [0.928, 0.704], [0.927, 0.68],
          [0.924, 0.664], [0.915, 0.64], [0.91, 0.6], [0.908, 0.55],
        ],
      },
      {
        key: 'body',
        depth: 5.31,
        thickness: 0.22,
        color: '#8a4a26',
        shape: 'cloth',
        outline: [
          [0.932, 0.386], [0.916, 0.39], [0.908, 0.402], [0.906, 0.44], [0.905, 0.484], [0.912, 0.512], [0.94, 0.518],
          [0.956, 0.502], [0.968, 0.472], [0.973, 0.44], [0.971, 0.41], [0.963, 0.392], [0.948, 0.394],
        ],
      },
      {
        // his forearms lock round boy 6's waist, so they stand in front of boy 6
        key: 'arms',
        depth: 5.13,
        thickness: 0.09,
        color: '#9a4c22',
        outline: [
          [0.912, 0.438], [0.898, 0.445], [0.876, 0.445], [0.863, 0.452], [0.86, 0.466], [0.866, 0.478], [0.88, 0.482],
          [0.905, 0.484], [0.93, 0.482], [0.95, 0.476], [0.958, 0.455], [0.955, 0.425], [0.935, 0.432],
        ],
      },
      {
        key: 'head',
        depth: 5.3,
        thickness: 0.16,
        color: '#b9a98a',
        outline: [
          [0.928, 0.366], [0.931, 0.353], [0.94, 0.343], [0.952, 0.333], [0.964, 0.334], [0.973, 0.345], [0.976, 0.362],
          [0.972, 0.38], [0.962, 0.39], [0.948, 0.392], [0.936, 0.388], [0.93, 0.378],
        ],
      },
    ],
  },
  {
    name: 'fallen-boy-kneeling',
    foot: [0.175, 0.612],
    footDepth: 8.4,
    block: 0.5,
    parts: [
      {
        key: 'body',
        depth: 8.4,
        thickness: 0.34,
        color: '#4a4238',
        shape: 'cloth',
        outline: [
          [0.146, 0.502], [0.168, 0.503], [0.19, 0.504], [0.21, 0.509], [0.224, 0.526], [0.23, 0.556], [0.233, 0.59],
          [0.236, 0.612], [0.232, 0.622], [0.212, 0.624], [0.196, 0.62], [0.186, 0.606], [0.176, 0.586], [0.166, 0.574],
          [0.158, 0.588], [0.15, 0.582], [0.146, 0.56], [0.132, 0.572], [0.118, 0.59], [0.106, 0.603], [0.094, 0.606],
          [0.09, 0.598], [0.1, 0.588], [0.112, 0.57], [0.124, 0.548], [0.134, 0.528],
        ],
      },
      {
        key: 'head',
        depth: 8.36,
        thickness: 0.2,
        color: '#5a3a24',
        outline: [
          [0.117, 0.502], [0.12, 0.49], [0.128, 0.483], [0.139, 0.482], [0.147, 0.489], [0.151, 0.502], [0.152, 0.52],
          [0.149, 0.531], [0.138, 0.529], [0.127, 0.528], [0.12, 0.518],
        ],
      },
    ],
  },
  {
    name: 'fallen-boy-rolling',
    foot: [0.25, 0.612],
    footDepth: 8.8,
    block: 0.35,
    parts: [
      {
        key: 'body',
        depth: 8.8,
        thickness: 0.3,
        color: '#453c33',
        outline: [
          [0.238, 0.528], [0.245, 0.52], [0.256, 0.524], [0.263, 0.535], [0.258, 0.546], [0.25, 0.552], [0.252, 0.575],
          [0.258, 0.595], [0.262, 0.612], [0.256, 0.622], [0.24, 0.62], [0.236, 0.6], [0.238, 0.57], [0.236, 0.548],
        ],
      },
    ],
  },
];

/** Traced contour of the foreground boulder. */
const ROCK: UV[] = [
  [0.618, 0.918], [0.626, 0.895], [0.645, 0.878], [0.668, 0.868], [0.69, 0.868], [0.703, 0.878], [0.712, 0.893],
  [0.708, 0.912], [0.7, 0.928], [0.68, 0.938], [0.655, 0.94], [0.632, 0.936],
];

export function buildFigures(a: AtelierContext): void {
  const chain = a.group('whip-chain');
  const groups = new Map<string, THREE.Group>();

  for (const boy of BOYS) {
    const g = new THREE.Group();
    g.name = boy.name;
    chain.add(g);
    for (const part of boy.parts) {
      const r = a.relief({
        name: `${boy.name}:${part.key}`,
        outline: part.outline,
        depth: part.depth,
        thickness: part.thickness,
        color: part.color,
        shape: part.shape ?? 'rounded',
        base: false,
      });
      g.add(r);
      groups.set(`${boy.name}:${part.key}`, r);
    }
    const f = a.pixel(boy.foot[0], boy.foot[1], boy.footDepth);
    a.block(f.x, f.z, boy.block);
  }
  const part = (key: string): THREE.Group => groups.get(key) ?? chain;

  /* ----- modelled solids that only show from the side and behind ----- */
  // All of these sit at or behind the painted plane and inside the traced
  // silhouette, so the opening view stays pure Homer.
  const behind = (u: number, v: number, depth: number) => v3(a.pixel(u, v, depth));

  // hat crowns and cap backs
  const crowns: Array<[string, number, number, number, [number, number, number], string]> = [
    ['boy-1-white-shirt:head', 0.3, 0.374, 5.63, [0.075, 0.05, 0.08], '#4f3b22'],
    ['boy-2-dark-jacket:head', 0.36, 0.376, 5.98, [0.08, 0.055, 0.085], '#5e2c1e'],
    ['boy-3-red-braces:head', 0.438, 0.377, 4.88, [0.072, 0.048, 0.078], '#4e4029'],
    ['boy-4-straw-hat:head', 0.482, 0.33, 4.58, [0.072, 0.05, 0.078], '#7d6e44'],
    ['boy-5-stretched:head', 0.678, 0.371, 5.03, [0.07, 0.045, 0.078], '#514a2b'],
    ['boy-6-leader:head', 0.866, 0.346, 5.23, [0.07, 0.05, 0.075], '#978957'],
    ['boy-7-anchor:head', 0.957, 0.354, 5.3, [0.06, 0.058, 0.07], '#a89a7e'],
  ];
  for (const [key, u, v, d, r, color] of crowns) a.ellipsoid(`${key}:crown`, behind(u, v, d + 0.075), r, color, part(key));

  // hair at the nape under each hat
  const napes: Array<[string, number, number, number, string]> = [
    ['boy-1-white-shirt:head', 0.306, 0.402, 5.63, '#6a4a2a'],
    ['boy-2-dark-jacket:head', 0.364, 0.398, 5.98, '#3e2a1c'],
    ['boy-3-red-braces:head', 0.442, 0.408, 4.88, '#4a3320'],
    ['boy-4-straw-hat:head', 0.487, 0.372, 4.58, '#3b2a1d'],
    ['boy-5-stretched:head', 0.682, 0.396, 5.03, '#33261b'],
    ['boy-6-leader:head', 0.872, 0.39, 5.23, '#3a2a1c'],
    ['boy-7-anchor:head', 0.955, 0.372, 5.3, '#6b4a30'],
  ];
  for (const [key, u, v, d, color] of napes) a.ellipsoid(`${key}:hair`, behind(u, v, d + 0.08), [0.062, 0.06, 0.07], color, part(key));

  // straw hat brims (flat discs behind the painted brim)
  for (const [key, u, v, d, tilt] of [
    ['boy-4-straw-hat:head', 0.483, 0.347, 4.58, -0.22],
    ['boy-6-leader:head', 0.868, 0.362, 5.23, 0.1],
  ] as Array<[string, number, number, number, number]>) {
    const brim = a.ellipsoid(`${key}:brim`, behind(u, v, d + 0.125), [0.125, 0.014, 0.12], '#8f8050', part(key));
    brim.rotation.z = tilt;
  }
  // the feather in the leader's hat
  a.limb('boy-6-leader:feather', behind(0.874, 0.35, 5.3), behind(0.893, 0.332, 5.36), 0.006, 0.002, '#e4dfd0', part('boy-6-leader:head'));

  // braces crossing on the backs of the shirt-sleeved boys
  const braces: Array<[string, number, [UV, UV], [UV, UV], string]> = [
    ['boy-1-white-shirt:body', 5.64 + 0.135, [[0.298, 0.512], [0.316, 0.43]], [[0.32, 0.512], [0.3, 0.428]], '#5a4028'],
    ['boy-3-red-braces:body', 4.89 + 0.13, [[0.428, 0.52], [0.452, 0.438]], [[0.452, 0.52], [0.432, 0.44]], '#a8503a'],
    ['boy-5-stretched:body', 5.04 + 0.135, [[0.676, 0.512], [0.7, 0.42]], [[0.706, 0.508], [0.68, 0.422]], '#a8503a'],
  ];
  for (const [key, d, s1, s2, color] of braces) {
    for (const [i, s] of [s1, s2].entries()) {
      a.limb(`${key}:brace-${i}`, behind(s[0][0], s[0][1], d), behind(s[1][0], s[1][1], d), 0.011, 0.011, color, part(key));
    }
  }

  // handclasps carried through depth: real forearms and fists between neighbours
  const clasps: Array<[string, UV, number, UV, number]> = [
    ['clasp-1-3', [0.386, 0.482], 5.1, [0.369, 0.5], 5.45],
    ['clasp-4-5', [0.598, 0.467], 4.72, [0.604, 0.466], 4.9],
    ['clasp-5-6', [0.797, 0.446], 5.1, [0.806, 0.445], 5.2],
    ['clasp-7-6', [0.868, 0.466], 5.13, [0.868, 0.47], 5.24],
  ];
  for (const [name, p0, d0, p1, d1] of clasps) {
    const s = a.pixel(p0[0], p0[1], d0 + 0.02);
    const e = a.pixel(p1[0], p1[1], d1 - 0.02);
    a.limb(`${name}:wrist`, v3(s), v3(e), 0.026, 0.026, SKIN, chain);
    a.ellipsoid(`${name}:fist-a`, v3(s), [0.03, 0.032, 0.035], SKIN, chain);
    a.ellipsoid(`${name}:fist-b`, v3(e), [0.03, 0.032, 0.035], SKIN, chain);
    const mid = s.clone().lerp(e, 0.5);
    a.block(mid.x, mid.z, 0.16);
  }

  // calves and heels behind the painted bare feet (skin, not trouser colour, from behind)
  const heels: Array<[string, number, number, number]> = [
    ['boy-1-white-shirt:legs', 0.272, 0.672, 5.65],
    ['boy-3-red-braces:legs', 0.409, 0.728, 4.9],
    ['boy-4-straw-hat:legs', 0.462, 0.745, 4.6],
    ['boy-4-straw-hat:legs', 0.617, 0.592, 4.6],
    ['boy-5-stretched:legs', 0.648, 0.708, 5.05],
    ['boy-5-stretched:legs', 0.751, 0.708, 5.05],
    ['boy-6-leader:legs', 0.822, 0.712, 5.25],
    ['boy-7-anchor:legs', 0.937, 0.7, 5.32],
  ];
  for (const [key, u, v, d] of heels) a.ellipsoid(`${key}:heel`, behind(u, v, d + 0.06), [0.035, 0.06, 0.04], SKIN, part(key));

  // the cap knocked off beside the leader's foot
  const cap = a.fromGround(0.81, 0.704);
  a.ellipsoid('cast-off-cap', [cap.x, cap.y + 0.035, cap.z], [0.1, 0.04, 0.085], '#3a3026', chain);
  a.ellipsoid('cast-off-cap:peak', [cap.x - 0.09, cap.y + 0.02, cap.z + 0.02], [0.05, 0.012, 0.045], '#2e2620', chain);

  /* ----- anchors on the painted surfaces ----- */
  a.mark('middle-hat', part('boy-4-straw-hat:head'), a.pixel(0.477976, 0.321637, 4.58 - 0.05));
  a.mark('leading-hat', part('boy-6-leader:head'), a.pixel(0.86131, 0.345029, 5.23 - 0.05));
  a.mark('fallen', part('fallen-boy-kneeling:head'), a.pixel(0.14881, 0.525341, 8.36 - 0.03));

  /* ----- foreground boulder ----- */
  const rockDepth = 3.08;
  const rock = a.relief({ name: 'foreground-boulder', outline: ROCK, depth: rockDepth, thickness: 0.22, color: '#67645a', shape: 'rounded', relief: 0.8, base: false });
  const rc = a.pixel(0.665, 0.91, rockDepth + 0.05);
  // buried shoulder and lichen behind the painted face
  a.ellipsoid('foreground-boulder:shoulder', [rc.x + 0.02, a.ground(rc.x, rc.z) + 0.02, rc.z - 0.02], [0.14, 0.05, 0.07], '#5f5c53', rock);
  a.block(rc.x, rc.z, 0.2);
}
