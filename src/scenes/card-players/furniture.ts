import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { merge, type Paint } from './paint';
import { CENTER_PLAYER, RIGHT_PLAYER, SIDEBOARD, TABLE, ROOM } from './plan';
import { cardAtlas, cardGeometry, type CardFace } from './cards';
import { CHAIR_FRONT_LEG, CHAIR_POST, CHAIR_RUNGS, TABLE_BACK_LEG, TABLE_LEFT_END, TABLE_PAINT, TABLE_RIGHT_END, TABLE_THINGS, TABLE_TOP, WALL_PIPES } from './traces';

const WOOD = '#8a5a32';
const WOOD_DARK = '#5a3a24';
const RUSH = '#a38a4c';
const TABLE_PAINTED = '#b8c2c6';

export interface Furniture {
  drawer: THREE.Mesh;
  cards: THREE.Mesh;
  table: THREE.Group;
}

/** The pale card table with its drawer, and what lies on it. */
export function buildTable(a: AtelierContext, P: Paint): Furniture {
  const g = a.group('card-table');
  const T = TABLE;
  const paint = P.object(TABLE_PAINTED, 0.8, 5);
  const cx = (T.x0 + T.x1) / 2;
  const cz = (T.front + T.back) / 2;
  const w = T.x1 - T.x0;
  const d = T.front - T.back;
  // Top: a thick scrubbed board. It is painted like the room's surfaces: the canvas where the
  // painter saw bare top; where a man's arm, a hand or the cards lay on it in the picture, the top
  // as Cézanne painted it round them, filled in (never the arm, never flat grey); and off the
  // canvas, his own pale touch sampled from the bare front of the top.
  const touch = P.splat([[0.28, 0.695, 0.44, 0.712], [0.58, 0.7, 0.69, 0.716]], { seed: 41, size: 512 });
  const topMat = P.surface({ tex: touch.tex, mean: touch.mean, au: new THREE.Vector3(1 / 0.7, 0, 0), av: new THREE.Vector3(0, 0, 1 / 0.7), lit: 0.8 });
  const topGeo = new THREE.BoxGeometry(w, T.slab, d, Math.round(w / 0.12), 1, Math.round(d / 0.12));
  topGeo.translate(cx, T.top - T.slab / 2, cz);
  P.mesh('card-table:top', topGeo, topMat, g, { object: false });
  const ap = T.top - T.slab;
  const apronY = ap - T.apron / 2;
  const legW = T.leg;
  const fl = [T.legFront[0] + legW / 2, T.legFront[1] + legW / 2];
  const bl = [T.legBack[0] + legW / 2, T.legBack[1] + legW / 2];
  const zf = T.front - 0.035;
  const zb = T.back + 0.04;
  // legs: square, slightly tapered to the foot
  const legs: Array<[number, number]> = [[fl[0], zf - legW / 2], [fl[1], zf - legW / 2], [bl[0], zb + legW / 2], [bl[1], zb + legW / 2]];
  legs.forEach(([x, z], i) => {
    const lg = new THREE.CylinderGeometry(legW * 0.42 * Math.SQRT2, legW * 0.5 * Math.SQRT2, ap, 4, 4);
    lg.rotateY(Math.PI / 4);
    lg.translate(x, ap / 2, z);
    P.mesh(`card-table:leg-${i}`, lg, paint, g);
  });
  // apron: front (with the drawer opening), back and two sides
  const drawerW = 0.5;
  const drawerX = cx + 0.01;
  const frontZ = zf - 0.012;
  const dx0 = drawerX - drawerW / 2;
  const dx1 = drawerX + drawerW / 2;
  const frontRail = (x0: number, x1: number, y0: number, y1: number, n: string) =>
    P.box(`card-table:apron-${n}`, [(x0 + x1) / 2, (y0 + y1) / 2, frontZ], [x1 - x0, y1 - y0, 0.024], paint, g);
  frontRail(fl[0], dx0, ap - T.apron, ap, 'l');
  frontRail(dx1, fl[1], ap - T.apron, ap, 'r');
  frontRail(dx0, dx1, ap - 0.014, ap, 't');
  frontRail(dx0, dx1, ap - T.apron, ap - T.apron + 0.012, 'b');
  // apron moulding: a bead along the bottom edge of the whole front, proud of the rails
  P.box('card-table:apron-moulding', [(fl[0] + fl[1]) / 2, ap - T.apron + 0.005, frontZ + 0.01], [fl[1] - fl[0], 0.01, 0.012], P.object(TABLE_PAINTED, 0.8, 5), g);
  P.box('card-table:apron-back', [(bl[0] + bl[1]) / 2, apronY, zb + 0.012], [bl[1] - bl[0], T.apron, 0.024], paint, g);
  for (const [n, x0, x1] of [['left', fl[0], bl[0]], ['right', fl[1], bl[1]]] as const) {
    const s = new THREE.BoxGeometry(0.024, T.apron, zf - zb, 1, 1, 4);
    const ang = Math.atan2(x0 - x1, zf - zb);
    s.rotateY(ang);
    s.translate((x0 + x1) / 2, apronY, (zf + zb) / 2);
    P.mesh(`card-table:apron-${n}`, s, paint, g);
  }
  // drawer: a real box sliding on runners, face a little proud, a turned knob
  const dz = 0.42;
  const dh = T.apron - 0.03;
  const drawer = P.box('card-table:drawer-face', [drawerX, apronY + 0.001, frontZ + 0.008], [drawerW - 0.008, dh, 0.02], P.object('#c4ccce', 0.8, 5), g);
  // dark corner trim on the drawer face: four small blocks at the corners, proud of the face
  const trim = P.object('#4a3a2a', 0.7);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    P.box(`card-table:drawer-corner-${sx > 0 ? 'r' : 'l'}${sy > 0 ? 't' : 'b'}`, [drawerX + sx * (drawerW / 2 - 0.012), apronY + 0.001 + sy * (dh / 2 - 0.012), frontZ + 0.02], [0.012, 0.012, 0.006], trim, g);
  }
  P.box('card-table:drawer-box-l', [dx0 + 0.012, apronY, frontZ - dz / 2], [0.012, dh - 0.01, dz], P.object('#a89a7e'), g);
  P.box('card-table:drawer-box-r', [dx1 - 0.012, apronY, frontZ - dz / 2], [0.012, dh - 0.01, dz], P.object('#a89a7e'), g);
  P.box('card-table:drawer-bottom', [drawerX, apronY - dh / 2 + 0.006, frontZ - dz / 2], [drawerW - 0.02, 0.01, dz], P.object('#a89a7e'), g);
  const knob = P.at(0.48, 0.775, -frontZ);
  const kg = new THREE.SphereGeometry(0.014, 12, 8);
  kg.scale(1, 1, 0.8);
  kg.translate(knob.x, knob.y, frontZ + 0.03);
  // worn brass pull on a dark iron-brown backplate
  P.box('card-table:pull-base', [knob.x, knob.y, frontZ + 0.02], [0.026, 0.02, 0.008], P.object('#2e2a26', 0.6), g);
  P.mesh('card-table:knob', kg, P.object('#a98246', 0.45), g);
  a.erase(TABLE_PAINT);
  P.claim(5, TABLE_PAINT, 3.5);
  // the top itself: what the arms and hands leave of it (their nearer claims win)
  P.claim(5, TABLE_TOP, 3.5);
  // its two ends, where the men's broad outlines overlap them: nearer than the men
  P.claim(5, TABLE_LEFT_END, 3.3);
  P.claim(5, TABLE_RIGHT_END, 3.3);
  P.claim(5, TABLE_BACK_LEG, 3.7);

  /* ----- on the top: the cards, folded tobacco paper, a white clay pipe ----- */
  // Laid where Cézanne put them (measured on the crop): a pale card by the left player's fingers,
  // the court card with its red, blue and yellow in the middle, a second pale card below it, the
  // grey folded paper and the pipe. The cards carry their own painted faces (they read from any
  // side of the table); the table top under the painted group takes its own paint, not theirs.
  const topY = T.top;
  P.claim(8, TABLE_THINGS, 3.45);
  const deck = P.object('#ffffff', 0.85, 0);
  deck.map = cardAtlas();
  const lay = (face: CardFace, px: number, py: number, rot: number, lift: number): THREE.BufferGeometry => {
    const c = P.onPlaneY(px / 1680, py / 1325, topY);
    const cg = cardGeometry(face);
    cg.rotateY(rot);
    cg.translate(c.x, topY + 0.00045 + lift, c.z);
    return cg;
  };
  const cardsMesh = P.mesh(
    'card-table:cards',
    merge([lay('court', 878, 861, Math.PI / 2 - 0.08, 0.0009), lay('hearts', 870, 858, Math.PI / 2 + 0.12, 0), lay('clubs', 806, 854, 0.35, 0), lay('diamonds', 833, 886, Math.PI / 2 - 0.25, 0)]),
    deck,
    g,
    { paint: 0 },
  );
  const paper = P.onPlaneY(802 / 1680, 914 / 1325, topY);
  const pg = new THREE.BoxGeometry(0.075, 0.012, 0.11, 2, 1, 2);
  const pp = pg.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pp.count; i++) if (pp.getY(i) > 0 && pp.getX(i) > 0.01) pp.setY(i, pp.getY(i) + 0.006); // folded edge
  pg.rotateY(0.55);
  pg.translate(paper.x, topY + 0.006, paper.z);
  P.mesh('card-table:tobacco-paper', pg, P.object('#5a5c60', 0.8), g);
  // deck strata: a squared packet of card edges beside the pale card, alternating stock layers
  const packet = P.onPlaneY(806 / 1680, 1000 / 1325, topY);
  const stockPale = P.object('#f1ecde', 0.85);
  const stockDark = P.object('#c9c2ae', 0.85);
  for (let i = 0; i < 4; i++) P.box(`card-table:deck-strata-${i}`, [packet.x, topY + 0.00045 + i * 0.0009, packet.z], [0.06, 0.0009, 0.09], i % 2 ? stockDark : stockPale, g);
  // clay pipe lying on its side, bowl toward the painter at the table edge
  const stemEnd = P.onPlaneY(860 / 1680, 899 / 1325, topY + 0.007);
  const bowlC = P.onPlaneY(913 / 1680, 922 / 1325, topY + 0.019);
  const clay = P.object('#ebe6d8', 0.85);
  P.limb('card-table:pipe-stem', stemEnd, bowlC, 0.0055, 0.0062, clay, g, 8);
  const bowl = new THREE.LatheGeometry(
    [new THREE.Vector2(0.001, 0), new THREE.Vector2(0.012, 0.004), new THREE.Vector2(0.017, 0.022), new THREE.Vector2(0.018, 0.04), new THREE.Vector2(0.012, 0.04), new THREE.Vector2(0.011, 0.012)],
    14,
  );
  bowl.rotateX(Math.PI / 2 - 0.2);
  bowl.translate(bowlC.x, topY + 0.019, bowlC.z + 0.004);
  P.mesh('card-table:pipe-bowl', bowl, clay, g);
  return { drawer, cards: cardsMesh, table: g };
}

/**
 * Provençal ladder-back chair: turned posts, three curved slats, rush seat, side and front
 * stretchers. Local frame: seat centre on the floor, sitter facing +z.
 */
export function ladderChair(P: Paint, name: string, parent: THREE.Object3D, x: number, z: number, facing: number, o: { seat?: number; back?: number; rake?: number; wood?: string } = {}): THREE.Group {
  const c = new THREE.Group();
  c.name = name;
  c.position.set(x, 0, z);
  c.rotation.y = facing;
  parent.add(c);
  const seat = o.seat ?? 0.45;
  const back = o.back ?? 0.98;
  const rake = o.rake ?? 0.09;
  const wood = P.object(o.wood ?? WOOD, 0.85);
  const dowel = P.object('#d2b07c', 0.8);
  const hw = 0.2;
  const fz = 0.19;
  const bz = -0.18;
  const r = 0.017;
  for (const sx of [-hw, hw]) {
    P.limb(`${name}:front-leg-${sx > 0 ? 'r' : 'l'}`, [sx, 0, fz], [sx, seat + 0.03, fz], r, r * 0.9, wood, c, 8);
    P.chain(`${name}:back-post-${sx > 0 ? 'r' : 'l'}`, [[sx, 0, bz], [sx, seat, bz - rake * 0.15], [sx * 0.97, back, bz - rake]], [r, r, r * 0.8], wood, c, 8);
    P.ellipsoid(`${name}:finial-${sx > 0 ? 'r' : 'l'}`, [sx * 0.97, back + 0.02, bz - rake], [0.02, 0.028, 0.02], wood, c);
    for (const y of [0.14, 0.27]) P.limb(`${name}:side-rung`, [sx, y, fz], [sx, y, bz], 0.011, 0.011, wood, c, 6);
    // tenons of the front rungs, pegged through the front leg
    for (const y of [0.12, 0.25]) P.ellipsoid(`${name}:front-tenon`, [sx * 1.1, y, fz], [0.008, 0.008, 0.009], dowel, c);
  }
  for (const y of [0.12, 0.25]) P.limb(`${name}:front-rung`, [-hw, y, fz], [hw, y, fz], 0.011, 0.011, wood, c, 6);
  P.limb(`${name}:back-rung`, [-hw, 0.2, bz], [hw, 0.2, bz], 0.011, 0.011, wood, c, 6);
  // three curved slats between the raked posts
  for (const [i, t] of [0.45, 0.68, 0.9].entries()) {
    const y = seat + (back - seat) * t;
    const zz = bz - rake * (0.15 + 0.85 * t);
    const sg = new THREE.BoxGeometry(hw * 2, 0.055, 0.016, 8, 1, 1);
    const sp = sg.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < sp.count; k++) sp.setZ(k, sp.getZ(k) - 0.022 * (1 - (sp.getX(k) / hw) ** 2));
    sg.computeVertexNormals();
    sg.translate(0, y, zz);
    P.mesh(`${name}:slat-${i}`, sg, wood, c);
    // round dowel ends where each slat is pinned through the raked posts
    for (const sx of [-hw, hw]) P.ellipsoid(`${name}:slat-dowel-${i}`, [sx * 1.1, y, zz], [0.008, 0.009, 0.008], dowel, c);
  }
  // rush seat: a slightly dished pad wider at the front
  const shape = new THREE.Shape([new THREE.Vector2(-hw - 0.02, fz + 0.02), new THREE.Vector2(hw + 0.02, fz + 0.02), new THREE.Vector2(hw, bz), new THREE.Vector2(-hw, bz)]);
  const sg = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 2, curveSegments: 2 });
  sg.rotateX(Math.PI / 2);
  sg.translate(0, seat + 0.035, 0);
  P.mesh(`${name}:rush-seat`, sg, P.object(RUSH, 0.85), c);
  return c;
}

/**
 * The left player's chair, built on its painted strokes: the near back post bending to its finial,
 * the front leg and three side rungs, all on the chair's near side 3.24 m out; the far side
 * repeats them 0.38 m further.
 */
export function buildLeftChair(a: AtelierContext, P: Paint): THREE.Group {
  const g = a.group('left-chair');
  const near = 3.24;
  const far = 3.62;
  const wood = P.object('#9a5f30', 0.85);
  const post = CHAIR_POST.map(([u, v]) => P.at(u, v, near));
  // carry the post down to the floor along its last painted run
  const a1 = post[post.length - 2];
  const b1 = post[post.length - 1];
  const t = b1.y / Math.max(1e-3, a1.y - b1.y);
  post.push(new THREE.Vector3(b1.x + (b1.x - a1.x) * t, 0, b1.z));
  const leg0 = P.at(CHAIR_FRONT_LEG[0][0], CHAIR_FRONT_LEG[0][1], near);
  const seatY = P.at(0.15, 0.822, near).y;
  const front = [new THREE.Vector3(leg0.x, seatY + 0.03, -near), new THREE.Vector3(leg0.x, 0, -near)];
  const shift = new THREE.Vector3(0, 0, -(far - near));
  for (const [side, off] of [['near', new THREE.Vector3()], ['far', shift]] as const) {
    P.chain(`left-chair:${side}-post`, post.map((p) => p.clone().add(off)), [0.019, 0.019, 0.019, 0.02, 0.02, 0.02], wood, g, 8);
    P.ellipsoid(`left-chair:${side}-finial`, post[0].clone().add(off).add(new THREE.Vector3(-0.012, 0.02, 0)), [0.022, 0.03, 0.022], wood, g);
    P.chain(`left-chair:${side}-front-leg`, front.map((p) => p.clone().add(off)), [0.019, 0.02], wood, g, 8);
    for (const [i, [p, q]] of CHAIR_RUNGS.entries()) {
      const A = P.at(p[0], p[1], near).add(off);
      const B = P.at(q[0], q[1], near).add(off);
      // rungs run from post to front leg at the painted heights
      const xa = postX(post, A.y);
      P.limb(`left-chair:${side}-rung-${i}`, [xa, A.y, A.z], [leg0.x, B.y, B.z], 0.012, 0.012, wood, g, 6);
    }
  }
  // front and back stretchers across, slats between the raked posts, rush seat
  for (const y of [0.16, 0.3]) P.limb('left-chair:front-stretcher', [leg0.x, y, -near], [leg0.x, y, -far], 0.012, 0.012, wood, g, 6);
  P.limb('left-chair:back-stretcher', [postX(post, 0.22), 0.22, -near], [postX(post, 0.22), 0.22, -far], 0.012, 0.012, wood, g, 6);
  for (const [i, y] of [seatY + 0.2, seatY + 0.33, post[0].y - 0.06].entries()) {
    const x = postX(post, y);
    P.box(`left-chair:slat-${i}`, [x - 0.005, y, -(near + far) / 2], [0.018, 0.055, far - near], wood, g);
  }
  const shape = new THREE.Shape([
    new THREE.Vector2(leg0.x + 0.02, near - 0.02),
    new THREE.Vector2(leg0.x + 0.02, far + 0.02),
    new THREE.Vector2(postX(post, seatY) - 0.01, far),
    new THREE.Vector2(postX(post, seatY) - 0.01, near),
  ]);
  const sg = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.008, bevelSegments: 2 });
  sg.rotateX(-Math.PI / 2);
  sg.translate(0, seatY, 0);
  P.mesh('left-chair:rush-seat', sg, P.object(RUSH, 0.85), g);
  return g;
}

/** x of a polyline post at height y */
function postX(post: THREE.Vector3[], y: number): number {
  for (let i = 0; i + 1 < post.length; i++) {
    const p = post[i];
    const q = post[i + 1];
    if ((y <= p.y && y >= q.y) || (y >= p.y && y <= q.y)) {
      const t = (y - p.y) / (q.y - p.y || 1e-6);
      return p.x + (q.x - p.x) * t;
    }
  }
  return post[post.length - 1].x;
}

/** chairs under the other two players (hidden by them from the painter) */
export function buildOtherChairs(a: AtelierContext, P: Paint): void {
  const g = a.group('player-chairs');
  ladderChair(P, 'center-chair', g, CENTER_PLAYER.x, CENTER_PLAYER.z - 0.04, 0, { seat: 0.44, back: 0.92, wood: '#7f5532' });
  // the right player sits facing the table (−x): the chair's back toward the right wall
  ladderChair(P, 'right-chair', g, RIGHT_PLAYER.x + 0.03, RIGHT_PLAYER.z - 0.02, -Math.PI / 2, { seat: 0.44, back: 0.95 });
}

/** the rail of clay pipes on the back wall */
export function buildPipeRack(a: AtelierContext, P: Paint): void {
  const g = a.group('pipe-rack');
  const wall = -ROOM.back - 0.03;
  const r0 = P.at(0.585, 0.118, wall);
  const r1 = P.at(0.705, 0.118, wall);
  const rail = P.object('#3d3a3c');
  P.limb('pipe-rack:rail', r0, r1, 0.008, 0.008, rail, g, 8);
  P.ellipsoid('pipe-rack:peg', P.at(0.692, 0.12, wall), [0.018, 0.016, 0.022], rail, g);
  for (const [i, p] of WALL_PIPES.entries()) {
    const depth = wall - 0.04;
    const b = P.at(p.bowl[0], p.bowl[1], depth);
    const e = P.at(p.end[0], p.end[1], depth + 0.02);
    const m = P.object(p.color, 0.85);
    const bowl = new THREE.LatheGeometry(
      [new THREE.Vector2(0.001, 0), new THREE.Vector2(p.r * 0.75, 0.004), new THREE.Vector2(p.r, 0.02), new THREE.Vector2(p.r * 1.05, 0.042), new THREE.Vector2(p.r * 0.75, 0.042), new THREE.Vector2(p.r * 0.7, 0.012)],
      14,
    );
    bowl.translate(b.x, b.y - 0.022, b.z);
    P.mesh(`pipe-rack:bowl-${i}`, bowl, m, g);
    P.limb(`pipe-rack:stem-${i}`, b.clone().add(new THREE.Vector3(0, -0.02, 0)), e, 0.007, 0.0045, m, g, 8);
  }
}

/** sideboard against the rear wall (rear study) with its jug and bowl */
export function buildSideboard(a: AtelierContext, P: Paint): void {
  const g = a.group('sideboard');
  const S = SIDEBOARD;
  const z1 = ROOM.rear;
  const w = S.x1 - S.x0;
  const cx = (S.x0 + S.x1) / 2;
  const cz = (S.z0 + z1) / 2;
  const d = z1 - S.z0;
  const wood = P.object('#6b4329', 0.85);
  const dark = P.object(WOOD_DARK, 0.85);
  P.box('sideboard:carcass', [cx, 0.5, cz + 0.01], [w - 0.04, 0.84, d - 0.04], wood, g);
  P.box('sideboard:top', [cx, S.top - 0.02, cz - 0.01], [w + 0.04, 0.04, d + 0.02], P.object('#7a4e30'), g);
  P.box('sideboard:plinth', [cx, 0.05, cz], [w, 0.1, d], dark, g);
  // two drawers over two panelled doors, facing the room (−z)
  const fz = S.z0;
  for (const s of [-1, 1]) {
    const x = cx + (s * w) / 4;
    P.box('sideboard:drawer', [x, 0.82, fz - 0.005], [w / 2 - 0.06, 0.12, 0.02], P.object('#74492c'), g);
    P.ellipsoid('sideboard:drawer-knob', [x, 0.82, fz - 0.025], [0.016, 0.016, 0.012], P.object('#c09a62'), g);
    P.box('sideboard:door', [x, 0.42, fz - 0.005], [w / 2 - 0.06, 0.56, 0.02], P.object('#704529'), g);
    P.box('sideboard:panel', [x, 0.42, fz - 0.02], [w / 2 - 0.18, 0.4, 0.012], P.object('#5f3a22'), g);
    P.ellipsoid('sideboard:door-knob', [x - s * (w / 4 - 0.07), 0.48, fz - 0.025], [0.013, 0.013, 0.01], P.object('#c09a62'), g);
  }
  // stoneware jug with a handle and a glazed bowl
  const jug = new THREE.LatheGeometry(
    [0, 0.01, 0.07, 0.15, 0.22, 0.26, 0.28, 0.3].map((y, i) => new THREE.Vector2([0.001, 0.055, 0.075, 0.08, 0.06, 0.045, 0.05, 0.056][i], y)),
    20,
  );
  jug.translate(S.x0 + 0.33, S.top, cz - 0.02);
  P.mesh('sideboard:jug', jug, P.object('#c9c1a6', 0.85), g);
  const handle = new THREE.TorusGeometry(0.06, 0.011, 8, 16, Math.PI * 1.1);
  handle.rotateZ(-Math.PI / 2 - 0.15);
  handle.translate(S.x0 + 0.33 + 0.075, S.top + 0.17, cz - 0.02);
  P.mesh('sideboard:jug-handle', handle, P.object('#c9c1a6', 0.85), g);
  const bowl = new THREE.LatheGeometry(
    [new THREE.Vector2(0.001, 0), new THREE.Vector2(0.05, 0.005), new THREE.Vector2(0.1, 0.045), new THREE.Vector2(0.115, 0.08), new THREE.Vector2(0.105, 0.08), new THREE.Vector2(0.09, 0.05), new THREE.Vector2(0.001, 0.015)],
    24,
  );
  bowl.translate(S.x0 + 0.85, S.top, cz - 0.03);
  P.mesh('sideboard:bowl', bowl, P.object('#b88a4e', 0.85), g);
}
