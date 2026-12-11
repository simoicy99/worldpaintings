/**
 * Hand-traced outlines of the painted objects, in source pixels of the 1680 × 1122 museum crop
 * (top-left origin). Each one is erased from the background plate so that no second, flat copy
 * of an object is left on the wall or boards as the visitor walks. The modelled objects carry the
 * paint themselves.
 */
export type Px = [number, number];

/** cranium, face and teeth; the lower back runs on behind the glass */
export const SKULL: Px[] = [
  [1030, 93], [1120, 100], [1200, 118], [1270, 145], [1330, 185], [1385, 235], [1425, 290], [1455, 350],
  [1472, 420], [1476, 480], [1470, 540], [1462, 585], [1430, 622], [1300, 645], [1150, 682], [1080, 700],
  [1040, 698], [1000, 704], [960, 722], [915, 758], [905, 796], [880, 806], [840, 809], [810, 792],
  [780, 772], [750, 768], [720, 766], [695, 752], [684, 722], [679, 680], [679, 620], [676, 560],
  [680, 500], [685, 440], [691, 380], [702, 334], [730, 290], [770, 240], [820, 190], [880, 145], [950, 110],
];

/** the tipped roemer: prunted stem against the skull, bowl and mouth toward the painter */
export const GLASS: Px[] = [
  [1085, 470], [1130, 440], [1200, 425], [1270, 440], [1318, 478], [1342, 560], [1362, 640], [1420, 688],
  [1500, 686], [1580, 704], [1636, 750], [1663, 820], [1657, 900], [1622, 970], [1562, 1030], [1482, 1062],
  [1400, 1067], [1320, 1052], [1260, 1012], [1230, 952], [1224, 880], [1200, 822], [1170, 782], [1130, 742],
  [1095, 702], [1080, 642], [1077, 560],
];

/** the vane of the quill, from where the bare shaft leaves the inkwell to the tip under the teeth */
export const VANE: Px[] = [
  [515, 935], [560, 920], [640, 895], [720, 868], [790, 840], [850, 812], [905, 782], [960, 752],
  [1010, 728], [1060, 708], [1110, 692], [1140, 690], [1146, 702], [1135, 737], [1100, 762], [1050, 788],
  [1000, 810], [950, 830], [900, 850], [850, 868], [800, 885], [750, 903], [700, 915], [610, 935], [560, 943], [520, 946],
];

/** the bare shaft and nib, left of the inkwell */
export const SHAFT: Px[] = [
  [128, 962], [200, 954], [366, 943], [368, 957], [200, 967], [130, 973],
];

/** the thick book: front page block, covers and left end */
export const BOOK: Px[] = [
  [438, 840], [455, 822], [520, 830], [700, 860], [900, 905], [1100, 945], [1182, 960], [1192, 1000],
  [1172, 1046], [1100, 1042], [900, 1001], [700, 959], [500, 916], [440, 901],
];

/** the pamphlet in its blue-grey limp cover and its curled white leaves */
export const PAPERS: Px[] = [
  [214, 762], [228, 702], [262, 690], [300, 660], [380, 630], [460, 610], [540, 600], [620, 600],
  [700, 615], [690, 722], [722, 772], [800, 800], [900, 803], [1000, 794], [1060, 800], [1150, 820],
  [1176, 846], [1170, 882], [1100, 893], [1000, 882], [900, 873], [800, 862], [700, 846], [600, 831],
  [520, 823], [470, 816], [400, 802], [320, 792], [250, 787], [220, 779],
];

/** the terracotta lamp: saucer, stem and knop, bowl with spout, loop handle */
export const LAMP: Px[] = [
  [33, 660], [50, 628], [110, 600], [200, 585], [272, 578], [288, 560], [286, 530], [296, 500],
  [300, 472], [240, 465], [180, 440], [140, 406], [116, 380], [150, 350], [200, 333], [280, 320],
  [380, 315], [440, 300], [480, 274], [530, 257], [576, 255], [606, 275], [616, 312], [601, 352],
  [566, 373], [546, 388], [525, 421], [470, 451], [400, 468], [370, 472], [366, 502], [376, 540],
  [370, 584], [440, 590], [520, 600], [582, 611], [602, 628], [590, 652], [520, 700], [420, 736],
  [320, 749], [220, 746], [130, 726], [70, 702], [40, 682],
];

/** the pewter inkwell on its side, with its crenellated rim */
export const INKWELL: Px[] = [
  [354, 960], [380, 934], [420, 921], [470, 917], [520, 929], [556, 959], [573, 989], [584, 1010],
  [577, 1035], [587, 1056], [571, 1082], [546, 1100], [500, 1114], [440, 1114], [394, 1097], [364, 1062],
  [351, 1010],
];

/** its loose cap */
export const CAP: Px[] = [
  [249, 995], [264, 977], [295, 971], [326, 979], [339, 1005], [333, 1036], [310, 1049], [274, 1049], [254, 1031],
];

/** the pen case, running out of the frame on the left */
export const PENCASE: Px[] = [
  [0, 788], [60, 784], [110, 797], [150, 813], [160, 834], [151, 857], [100, 868], [40, 870], [0, 868],
];

/** centre line of the cord from the pen case to the inkwell */
export const CORD: Px[] = [
  [150, 826], [190, 815], [240, 811], [282, 822], [300, 848], [318, 872], [350, 868], [384, 880],
  [392, 904], [372, 922], [352, 936], [362, 950],
];

/** centre line of the smoke rising from the wick */
export const SMOKE: Px[] = [
  [122, 372], [112, 340], [118, 300], [138, 268], [156, 236], [170, 204], [178, 178],
];

/** a polyline grown into a closed outline `r` pixels either side */
export function band(line: Px[], r: number): Px[] {
  const left: Px[] = [];
  const right: Px[] = [];
  for (let i = 0; i < line.length; i++) {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const tx = b[0] - a[0];
    const ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    const nx = -ty / l;
    const ny = tx / l;
    left.push([line[i][0] + nx * r, line[i][1] + ny * r]);
    right.push([line[i][0] - nx * r, line[i][1] - ny * r]);
  }
  return [...left, ...right.reverse()];
}

/** source px → normalised (u, v) outline */
export const norm = (o: Px[]): [number, number][] => o.map(([x, y]) => [x / 1680, y / 1122]);
