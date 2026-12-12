/**
 * Hand-traced contours of Madame X in SOURCE PIXELS of the 861 x 1650 crop (top-left origin),
 * read off 3x/1.5x gridded enlargements of the museum image. Each is a closed ring.
 */
import { SRC } from './plan';

export type PX = [number, number];
export type UV = [number, number];

export const uv = (p: PX): UV => [p[0] / SRC.w, p[1] / SRC.h];
export const uvs = (o: ReadonlyArray<PX>): UV[] => o.map(uv);

/**
 * The sitter from the chignon to the hem: profile, throat, left shoulder, the side under her
 * left arm, the skirt's right edge with its flare into the train, the hem on the floor, the
 * skirt's left edge (continued straight behind the table's end) and the right shoulder and nape.
 */
export const BODY: PX[] = [
  // chignon top and tiara
  [357, 195], [372, 193], [387, 194], [400, 205], [412, 213], [424, 216], [428, 206], [433, 198], [439, 200],
  [441, 212], [447, 226], [458, 236], [463, 243],
  // forehead, brow, the tipped nose, lips and chin
  [470, 260], [477, 280], [480, 288], [479, 298], [483, 306], [490, 317], [498, 327], [503, 331], [500, 336],
  [493, 338], [487, 339], [485, 344], [488, 348], [483, 353], [485, 357], [480, 363], [482, 372], [481, 380],
  [476, 386], [457, 388], [440, 390], [435, 394], [432, 403], [433, 413],
  // her left shoulder (image right)
  [450, 423], [473, 427], [490, 431], [510, 437], [528, 448], [538, 470],
  // side under the left arm, waist, hip
  [541, 510], [540, 530], [543, 570], [543, 620], [538, 670], [533, 700], [534, 730], [545, 760], [556, 790],
  [565, 850], [575, 920],
  [600, 965], [622, 995],
  // skirt's right edge, flaring back into the train
  [625, 1050], [627, 1100], [628, 1200], [630, 1260], [640, 1300], [652, 1340], [660, 1400], [662, 1446],
  [657, 1485], [642, 1508],
  // hem on the floor
  [611, 1527], [572, 1542], [534, 1547], [495, 1539], [449, 1531], [403, 1515], [365, 1500], [326, 1477],
  // skirt's left edge (behind the table's end) up to the hip
  [330, 1462], [325, 1440], [322, 1400], [318, 1340], [315, 1280], [312, 1200], [308, 1100], [303, 1040], [300, 1000],
  [300, 960], [300, 915], [298, 890],
  // the wasp waist curving in from the hip, wall between it and her right arm
  [303, 860], [317, 820], [333, 780], [350, 750], [367, 730], [373, 715], [360, 700], [343, 680], [330, 660],
  [317, 640], [313, 620], [300, 580], [302, 548],
  // under the right arm to the right shoulder and nape
  [300, 500], [298, 470], [305, 448], [325, 430], [345, 420], [362, 411], [362, 400], [362, 385], [357, 369],
  // the curl at the nape and the back of the swept hair
  [348, 369], [340, 360], [337, 348], [325, 332], [315, 308], [310, 283], [312, 258], [322, 226], [340, 203],
];

const at = (p: PX): number => BODY.findIndex(([x, y]) => x === p[0] && y === p[1]);
/** under the chin, where the jaw meets the throat */
const THROAT = at([440, 390]);
/** the back of the neck below the nape curl */
const NAPE = at([362, 385]);

/**
 * The body without the head: the throat, shoulders, bodice and skirt, with the neck rising inside
 * the head behind the jaw (the top is hidden by whichever head is set on it).
 */
export const BODY_NECK: PX[] = [
  ...BODY.slice(THROAT, NAPE + 1),
  [368, 362], [386, 346], [412, 341], [431, 352], [440, 372],
];

/**
 * The head above the jaw and the nape: chignon, crown, profile and chin, closed under the jaw so it
 * overlaps the top of BODY_NECK. The crescent pin's bump is left to the modelled crescent.
 */
export const HEAD: PX[] = [
  ...BODY.slice(NAPE + 1),
  ...BODY.slice(0, 5),
  [424, 216], [432, 214], [441, 215],
  ...BODY.slice(at([447, 226]), THROAT + 1),
  [428, 375], [405, 364], [380, 368], [362, 385],
];

/** the crescent pin in the hair above the brow (source pixels) */
export const CRESCENT: PX = [434, 206];

/** swept auburn hair (fill region inside BODY) */
export const HAIR: PX[] = [
  [357, 195], [387, 194], [424, 216], [447, 226], [463, 243], [445, 250], [428, 262], [418, 280], [405, 290],
  [392, 300], [385, 320], [378, 345], [365, 365], [348, 369], [337, 348], [315, 308], [310, 283], [312, 258],
  [322, 226], [340, 203],
];

/** bare skin above the bodice's sweetheart neckline (fill region inside BODY) */
export const SKIN: PX[] = [
  [250, 150], [250, 545], [290, 545], [344, 541], [387, 552], [425, 574], [437, 586], [456, 533], [481, 508],
  [506, 505], [528, 511], [545, 530], [620, 530], [620, 150],
];

/** her right arm, from the shoulder to the hand resting on the tabletop */
export const RIGHT_ARM: PX[] = [
  [305, 446], [290, 453], [270, 473], [253, 500], [243, 553], [237, 620], [230, 673], [220, 727], [207, 780],
  [197, 820], [192, 860], [200, 885], [212, 905], [225, 920], [238, 927], [250, 922], [257, 900], [252, 880],
  [243, 860], [243, 833], [257, 780], [270, 733], [283, 700], [290, 640], [297, 587], [303, 548], [310, 500],
  [312, 470],
];

/** her left arm, hanging to the hand that gathers the skirt */
export const LEFT_ARM: PX[] = [
  [515, 447], [530, 452], [545, 470], [556, 495], [565, 530], [569, 580], [574, 630], [580, 680], [587, 730],
  [595, 780], [602, 830], [607, 880], [610, 910], [611, 932], [607, 950], [598, 968], [588, 978], [575, 974],
  [563, 966], [556, 945], [557, 905], [560, 880], [557, 830], [552, 780], [546, 730], [544, 680], [542, 630],
  [541, 580], [540, 530], [536, 495], [528, 470], [515, 458],
];

/** the closed black fan in her left hand */
export const FAN: PX[] = [[600, 935], [625, 945], [652, 962], [657, 975], [640, 990], [612, 995], [598, 980]];

/** visible part of the train on the floor, right of the skirt */
export const TRAIN: PX[] = [
  [640, 1298], [680, 1303], [750, 1315], [817, 1328], [842, 1348], [849, 1354], [818, 1366], [757, 1373],
  [708, 1380], [670, 1405], [660, 1440], [655, 1440], [645, 1400], [640, 1340],
];

/** mahogany top and gilt rim as painted */
export const TABLETOP: PX[] = [
  [0, 883], [60, 887], [150, 894], [230, 900], [300, 905], [330, 930], [341, 955], [336, 972], [312, 990],
  [250, 1004], [200, 1011], [145, 1021], [100, 1024], [50, 1027], [0, 1030],
];

/** the end of the top that passes in front of her right hip */
export const TABLE_BUMP: PX[] = [[300, 912], [330, 930], [341, 955], [336, 972], [312, 990], [300, 993]];

/** front gilt leg: caryatid capital, twisted shaft, two ring collars, paw foot */
export const FRONT_LEG: PX[] = [
  [92, 1028], [118, 1028], [124, 1045], [116, 1065], [104, 1085], [100, 1100], [102, 1130], [99, 1160],
  [101, 1190], [98, 1220], [100, 1250], [96, 1280], [92, 1300], [91, 1365], [95, 1368], [95, 1376], [91, 1380],
  [90, 1520], [96, 1525], [96, 1538], [91, 1542], [92, 1590], [108, 1600], [113, 1620], [110, 1643], [60, 1645],
  [60, 1640], [62, 1615], [70, 1598], [73, 1590], [69, 1538], [69, 1525], [73, 1520], [73, 1380], [69, 1376],
  [69, 1368], [73, 1365], [74, 1300], [71, 1280], [74, 1250], [70, 1220], [73, 1190], [70, 1160], [74, 1130],
  [72, 1100], [80, 1080], [86, 1060], [85, 1040],
];

/** back gilt leg */
export const BACK_LEG: PX[] = [
  [190, 1028], [214, 1028], [216, 1045], [212, 1070], [214, 1100], [213, 1200], [213, 1300], [215, 1380],
  [216, 1415], [234, 1425], [236, 1438], [195, 1440], [196, 1425], [203, 1415], [204, 1380], [203, 1300],
  [203, 1200], [202, 1100], [200, 1070], [193, 1045],
];

/** gilt ring stretcher as painted (the bright band sweeping up from the front leg) */
export const RING: PX[] = [
  [80, 1512], [105, 1478], [130, 1462], [160, 1448], [190, 1438], [225, 1431], [260, 1428], [300, 1424],
  [314, 1430], [305, 1440], [260, 1441], [225, 1444], [190, 1450], [160, 1459], [140, 1471], [115, 1496],
  [97, 1530], [85, 1542],
];

/** source rectangles of each material's own paint (x0, y0, x1, y1), sampled for unseen sides */
export const FILLS = {
  // the lit powdered skin of her chest between the straps
  skin: [325, 448, 392, 525],
  // the coiled hair behind the ear, dark with auburn lights (the shading adds their sheen)
  hair: [330, 228, 400, 300],
  velvet: [330, 600, 420, 690],
  satin: [420, 1060, 560, 1260],
  mahogany: [30, 925, 220, 990],
  gilt: [73, 1305, 90, 1500],
  drum: [130, 1560, 280, 1625],
  wall: [650, 560, 840, 900],
  floor: [660, 1440, 850, 1530],
} as const;
export type FillName = keyof typeof FILLS;
export const FILL_ORDER: FillName[] = ['skin', 'hair', 'velvet', 'satin', 'mahogany', 'gilt', 'drum', 'wall', 'floor'];
export const fillIndex = (n: FillName): number => FILL_ORDER.indexOf(n);

/** the five measured landmarks (anchors.json, profile and strap as remeasured), source pixels */
export const ANCHORS = {
  profile: [499, 331] as PX,
  strap: [499, 458] as PX,
  hand: [593, 929] as PX,
  table: [145, 1020] as PX,
  hem: [550, 1522] as PX,
} as const;

export function insidePx(o: ReadonlyArray<PX>, x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [xi, yi] = o[i];
    const [xj, yj] = o[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
