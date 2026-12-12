import * as THREE from 'three';

/**
 * Playing cards as Cézanne's men would have held them: thin pale stock with real thickness, faces
 * laid in with a few loose dabs (pips, or the court figure's red, blue and yellow blocks the painter
 * put on the card in the middle of the table), backs plain. One small painted atlas; every card is
 * a box whose top carries a face tile, whose underside carries the back and whose four thin edges
 * carry the bare card stock, so a card reads from any side of the table.
 */

export type CardFace = 'clubs' | 'hearts' | 'court' | 'diamonds';
const TILES: Array<CardFace | 'back'> = ['clubs', 'hearts', 'court', 'diamonds', 'back'];
const TW = 96;
const TH = 144;

let atlas: THREE.CanvasTexture | null = null;

function rnd(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** a soft, slightly irregular dab of paint */
function dab(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, r: () => number, a = 0.92): void {
  g.save();
  g.globalAlpha = a;
  g.fillStyle = color;
  g.translate(x, y);
  g.rotate((r() - 0.5) * 0.5);
  g.beginPath();
  g.ellipse(0, 0, w * (0.85 + r() * 0.3), h * (0.85 + r() * 0.3), 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function paintTile(g: CanvasRenderingContext2D, ox: number, kind: CardFace | 'back'): void {
  const r = rnd(ox + 17);
  // card stock: warm off-white laid in with a few broad, nearly flat strokes
  const stock = kind === 'back' ? '#5c4d44' : '#e7e1d1';
  g.fillStyle = stock;
  g.fillRect(ox, 0, TW, TH);
  for (let i = 0; i < 26; i++) {
    const light = kind === 'back' ? ['#665649', '#51443d', '#6b5a4c'] : ['#efe9da', '#ddd6c4', '#e9e2cf', '#d6d4c8'];
    g.save();
    g.globalAlpha = 0.35 + r() * 0.3;
    g.fillStyle = light[Math.floor(r() * light.length)];
    g.translate(ox + r() * TW, r() * TH);
    g.rotate(-0.5 + r() * 0.25);
    g.fillRect(-14 - r() * 10, -3, 28 + r() * 20, 6 + r() * 4);
    g.restore();
  }
  if (kind === 'back') {
    // a plain back: a slightly lighter margin, nothing printed
    g.strokeStyle = 'rgba(150,130,110,0.55)';
    g.lineWidth = 5;
    g.strokeRect(ox + 6, 6, TW - 12, TH - 12);
    return;
  }
  // the printed frame of a face, faint grey-blue as he would have struck it in
  g.strokeStyle = 'rgba(120,130,150,0.35)';
  g.lineWidth = 2;
  g.strokeRect(ox + 7, 7, TW - 14, TH - 14);
  const red = '#b8412c';
  const black = '#2b2a30';
  if (kind === 'court') {
    // the court card on the table: red and blue blocks over a yellow ground, as painted
    const blocks: Array<[number, number, number, number, string]> = [
      [0.3, 0.28, 0.2, 0.14, '#d2b25a'],
      [0.7, 0.3, 0.22, 0.12, '#3a5aa8'],
      [0.32, 0.5, 0.24, 0.13, red],
      [0.66, 0.52, 0.2, 0.14, red],
      [0.5, 0.7, 0.24, 0.12, '#d6b858'],
      [0.28, 0.74, 0.14, 0.1, '#3d5ca0'],
      [0.72, 0.76, 0.16, 0.1, '#d6c99a'],
    ];
    for (const [u, v, w, h, c] of blocks) dab(g, ox + u * TW, v * TH, w * TW * 0.5, h * TH * 0.5, c, r);
    dab(g, ox + 0.2 * TW, 0.14 * TH, 6, 7, red, r);
    dab(g, ox + 0.8 * TW, 0.86 * TH, 6, 7, red, r);
    return;
  }
  // pips: loose dabs in two columns and a middle, a corner index
  const col = kind === 'clubs' ? black : red;
  const pips: Array<[number, number]> =
    kind === 'clubs' ? [[0.32, 0.26], [0.68, 0.26], [0.5, 0.5], [0.32, 0.74], [0.68, 0.74]] : kind === 'hearts' ? [[0.32, 0.28], [0.68, 0.28], [0.32, 0.72], [0.68, 0.72]] : [[0.5, 0.3], [0.5, 0.5], [0.5, 0.7]];
  for (const [u, v] of pips) {
    if (kind === 'clubs') {
      dab(g, ox + u * TW - 4, v * TH + 1, 4.2, 4.2, col, r);
      dab(g, ox + u * TW + 4, v * TH + 1, 4.2, 4.2, col, r);
      dab(g, ox + u * TW, v * TH - 5, 4.2, 4.2, col, r);
    } else if (kind === 'hearts') {
      dab(g, ox + u * TW - 3.5, v * TH - 2, 4.5, 4.2, col, r);
      dab(g, ox + u * TW + 3.5, v * TH - 2, 4.5, 4.2, col, r);
      dab(g, ox + u * TW, v * TH + 3, 4.6, 4.6, col, r);
    } else {
      dab(g, ox + u * TW, v * TH, 5.5, 8, col, r);
    }
  }
  dab(g, ox + 12, 15, 3.5, 5, col, r, 0.85);
  dab(g, ox + TW - 12, TH - 15, 3.5, 5, col, r, 0.85);
}

/** the shared painted atlas (one per page; small) */
export function cardAtlas(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const c = document.createElement('canvas');
  c.width = TW * TILES.length;
  c.height = TH;
  const g = c.getContext('2d')!;
  TILES.forEach((k, i) => paintTile(g, i * TW, k));
  atlas = new THREE.CanvasTexture(c);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 8;
  return atlas;
}

/** release the atlas with the world */
export function disposeCardAtlas(): void {
  atlas?.dispose();
  atlas = null;
}

/**
 * One card lying flat: `w` across, `h` long, `t` thick, centred at the origin with its face up (+y).
 * Top face takes the face tile, underside the back, edges plain stock.
 */
export function cardGeometry(face: CardFace, w = 0.056, h = 0.086, t = 0.0009): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, t, h);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const n = TILES.length;
  const tile = (k: number, u: number, v: number): [number, number] => [(k + 0.02 + u * 0.96) / n, 0.01 + v * 0.98];
  const fi = TILES.indexOf(face);
  const bi = TILES.indexOf('back');
  for (let i = 0; i < uv.count; i++) {
    const f = Math.floor(i / 4); // px, nx, py, ny, pz, nz
    const u = uv.getX(i);
    const v = uv.getY(i);
    if (f === 2) uv.setXY(i, ...tile(fi, u, v));
    else if (f === 3) uv.setXY(i, ...tile(bi, u, v));
    else uv.setXY(i, ...tile(fi, 0.03, 0.5));
  }
  return g;
}
