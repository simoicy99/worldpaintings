import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { merge, type Paint, type UV } from './paint';
import { CENTER_PLAYER, LEFT_PLAYER, OBSERVER, RIGHT_PLAYER, TABLE } from './plan';
import * as T from './traces';

/**
 * The four men. Each is built from his own traced forms at his own depth: coat or jacket, the near
 * sleeve with the hand on the table, the face. Around them sit the parts the canvas hides or only
 * hints at, modelled so the figure is whole from every side: crown of the head, a felt hat or
 * bowler turned on a lathe, thighs, shins and boots under the table, the far arm, the observer's
 * clay pipe.
 */

/** owner ids in the painter's owner map */
export const OWNER = { left: 1, center: 2, right: 3, observer: 4, table: 5, curtain: 6 } as const;

export interface Figures {
  leftHat: THREE.Mesh;
  centerHat: THREE.Mesh;
  pipe: THREE.Mesh;
  groups: THREE.Group[];
}

const TROUSERS = '#3a2c24';
const BOOT = '#241b17';
const HAIR = '#2e231d';

/** lathe hat: a felt with a pinched crown or a round bowler, brim curling at the sides */
function hatGeometry(brim: number, crown: number, height: number, style: 'felt' | 'bowler', curl: number, color: string): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  pts.push(new THREE.Vector2(0.001, -0.004));
  pts.push(new THREE.Vector2(crown * 0.95, -0.004));
  pts.push(new THREE.Vector2(brim * 0.7, -0.006));
  pts.push(new THREE.Vector2(brim, -0.004 + curl));
  pts.push(new THREE.Vector2(brim + 0.004, 0.003 + curl));
  pts.push(new THREE.Vector2(brim * 0.96, 0.008 + curl * 0.9));
  pts.push(new THREE.Vector2(brim * 0.7, 0.007));
  pts.push(new THREE.Vector2(crown * 1.04, 0.009));
  pts.push(new THREE.Vector2(crown, 0.02));
  if (style === 'felt') {
    pts.push(new THREE.Vector2(crown * 0.97, height * 0.55));
    pts.push(new THREE.Vector2(crown * 0.9, height * 0.92));
    pts.push(new THREE.Vector2(crown * 0.72, height));
    pts.push(new THREE.Vector2(crown * 0.35, height * 0.9)); // pinch
    pts.push(new THREE.Vector2(0.001, height * 0.86));
  } else {
    for (let i = 1; i <= 8; i++) {
      const a = (i / 8) * (Math.PI / 2);
      pts.push(new THREE.Vector2(crown * Math.cos(a) * (1 - 0.06 * Math.sin(a)), 0.02 + (height - 0.02) * Math.sin(a)));
    }
  }
  const g = new THREE.LatheGeometry(pts, 40);
  // the brim of a worn felt curls up at the sides and dips at front and back
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r > crown * 1.05) {
      const a = Math.atan2(z, x);
      const t = (r - crown) / Math.max(1e-3, brim - crown);
      p.setY(i, p.getY(i) + curl * 1.4 * t * t * Math.cos(2 * a));
    }
  }
  g.computeVertexNormals();
  // felt colouring: a matte base broken into small tonal facets, with a darker band at the base
  // of the crown, so the hat reads as worn felt turned on the walker rather than smooth plastic.
  const base = new THREE.Color(color);
  const bandHi = Math.min(0.055, 0.02 + height * 0.3);
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const ang = Math.atan2(z, x);
    const r = Math.hypot(x, z);
    const c = base.clone();
    // dusty facets: a little lighter where the felt catches the room, darker in its hollows
    const facet = 0.82 + 0.3 * (0.5 + 0.5 * Math.sin(ang * 5.3 + y * 46)) * (0.6 + 0.4 * Math.sin(ang * 2.1 - 3.0));
    c.multiplyScalar(facet);
    const warm = Math.sin(ang * 3.0 + 1.6);
    c.r *= 1 + 0.06 * warm;
    c.b *= 1 - 0.06 * warm;
    // the band: a ribbon of darker felt at the foot of the crown
    if (r < crown * 1.1 && y > 0.016 && y < bandHi) c.multiplyScalar(0.66);
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** a hat seated on the painted brim: tips give centre, radius and tilt, the crown top its height */
function hat(
  P: Paint,
  name: string,
  parent: THREE.Object3D,
  o: { tipL: UV; tipR: UV; depth: number; crownTop: UV; crownW: [number, number]; style: 'felt' | 'bowler'; color: string; curl: number; yaw?: number; dy?: number; owner: number; outline: UV[] },
): THREE.Mesh {
  const L = P.at(o.tipL[0], o.tipL[1], o.depth);
  const R = P.at(o.tipR[0], o.tipR[1], o.depth);
  const c = L.clone().add(R).multiplyScalar(0.5);
  c.y += o.dy ?? 0;
  const brim = L.distanceTo(R) / 2;
  const cw = P.at(o.crownW[1], o.crownTop[1] + 0.03, o.depth).x - P.at(o.crownW[0], o.crownTop[1] + 0.03, o.depth).x;
  const top = P.at(o.crownTop[0], o.crownTop[1], o.depth - 0.03).y;
  const height = Math.max(0.07, top - c.y);
  const g = hatGeometry(brim, cw / 2, height, o.style, o.curl, o.color);
  g.rotateY(o.yaw ?? 0);
  g.rotateZ(Math.atan2(R.y - L.y, R.x - L.x));
  g.translate(c.x, c.y, c.z);
  P.claim(o.owner, o.outline, o.depth - 0.12);
  const mat = P.object(o.color, 0.72, o.owner);
  mat.roughness = 1.0; // worn felt: no plastic highlight
  return P.mesh(name, g, mat, parent);
}

/** heavy boot on the floor, toe along `dir` (radians in the floor plane, 0 = +x) */
function boot(P: Paint, name: string, parent: THREE.Object3D, x: number, z: number, dir: number, owner: number): void {
  const g1 = new THREE.SphereGeometry(1, 16, 10);
  g1.scale(0.135, 0.06, 0.058);
  g1.translate(0.035, 0.055, 0);
  const g2 = new THREE.CylinderGeometry(0.05, 0.056, 0.13, 12);
  g2.translate(-0.03, 0.1, 0);
  const g = merge([g1, g2]);
  g.rotateY(-dir);
  g.translate(x, 0, z);
  P.mesh(name, g, P.object(BOOT, 0.85, owner), parent);
}

/** vertical extent [vmin, vmax] of a traced ring at column u */
function bandAt(ring: UV[], u: number): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ua, va] = ring[j];
    const [ub, vb] = ring[i];
    if ((ua <= u) !== (ub <= u)) {
      const v = va + ((u - ua) * (vb - va)) / (ub - ua);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  }
  return [lo, hi];
}

/**
 * The whole head behind a traced face: an egg sized to the painted head and set just behind it,
 * skin toward the way the man looks and dark hair over the back and crown, ears on the sides, the
 * neck down into the collar. Seen from the painter it lies inside the traced face; from the side
 * it is the man's skull.
 */
function head(
  P: Paint,
  name: string,
  parent: THREE.Object3D,
  o: { outline: UV[]; depth: number; look: THREE.Vector3; skin: string; hair?: string; owner: number; neck: number; deep?: number; brim: UV; moustache?: boolean },
): void {
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (const [u, v] of o.outline) {
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  const uc = (u0 + u1) / 2;
  const vc = (v0 + v1) / 2;
  const w = P.at(u1, vc, o.depth).distanceTo(P.at(u0, vc, o.depth));
  const h = P.at(uc, v0, o.depth).distanceTo(P.at(uc, v1, o.depth));
  const rz = o.deep ?? 0.105;
  const rx = Math.min(0.088, w * 0.44);
  // chin at the bottom of the painted face, the skull reaching up into the hat's crown
  const chin = P.at(uc, v1, o.depth).y;
  const crown = P.at(o.brim[0], o.brim[1], o.depth).y + 0.045;
  const ry = Math.max(0.1, (crown - chin) / 2);
  const c = P.at(uc, vc, o.depth + rz * 0.62);
  c.y = (crown + chin) / 2;
  void h;
  const look = o.look.clone().setY(0).normalize();
  const g = new THREE.SphereGeometry(1, 26, 18);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const skin = new THREE.Color(o.skin);
  const hair = new THREE.Color(o.hair ?? HAIR);
  const n = new THREE.Vector3();
  // the head's own frame: x across the face, z along the look
  const side = new THREE.Vector3(look.z, 0, -look.x);
  // Cezanne builds the head from a few planes, each leaning warm or cool off the local colour
  const warm = new THREE.Color('#c0875a');
  const cool = new THREE.Color('#7b6a63');
  const ruddy = new THREE.Color('#b8553a');
  for (let i = 0; i < pos.count; i++) {
    n.fromBufferAttribute(pos, i);
    // jaw narrower than the skull, back of the skull fuller
    const along = n.dot(new THREE.Vector3(0, 0, 1));
    const jaw = n.y < 0 ? 1 - 0.18 * -n.y : 1;
    const lx = n.x * rx * jaw;
    const ly = n.y * ry;
    const lz = n.z * rz * (along < 0 ? 1.08 : 1) * jaw;
    const wpos = side.clone().multiplyScalar(lx).add(new THREE.Vector3(0, ly, 0)).add(look.clone().multiplyScalar(lz));
    pos.setXYZ(i, c.x + wpos.x, c.y + wpos.y, c.z + wpos.z);
    const toward = n.z; // +1 toward the face, -1 the back of the skull
    const ax = Math.abs(n.x);
    // skin only on the forward wedge; hair covers the crown, the back and down the nape
    const faceF = THREE.MathUtils.smoothstep(toward, 0.05, 0.42);
    const topF = THREE.MathUtils.smoothstep(n.y, 0.3, 0.58);
    const k = faceF * (1 - topF);
    const m = hair.clone().lerp(skin, k);
    // the hair is not a flat cap: it catches a little light and darkens in its hollows
    if (k < 0.5) {
      const hv = 0.84 + 0.26 * (0.5 + 0.5 * Math.sin(n.x * 8.6 + n.z * 6.9 + n.y * 4.2));
      m.multiplyScalar(THREE.MathUtils.lerp(hv, 1, k * 2));
    }
    // constructive planes across the face
    if (k > 0.2) {
      const facet = 0.5 * (Math.sin(n.x * 6.2 + n.y * 3.8) + Math.sin(n.z * 5.0 - n.y * 3.1));
      m.lerp(warm, Math.max(0, facet) * 0.17 * k);
      m.lerp(cool, Math.max(0, -facet) * 0.15 * k);
    }
    // the face the walker meets from the side: brow shadow, eye sockets, cheekbones, sideburns, beard
    if (toward > 0.36) {
      if (n.y > 0.02 && n.y < 0.3 && ax > 0.12 && ax < 0.56) m.multiplyScalar(0.6 + 0.24 * Math.abs(n.y - 0.16) / 0.14); // eye sockets
      if (n.y > 0.3 && n.y < 0.4 && ax < 0.6) m.lerp(hair, 0.6); // brow / hairline
      if (n.y > -0.22 && n.y < 0.06 && ax > 0.32 && ax < 0.72) m.lerp(ruddy, 0.32); // cheekbones
      if (ax > 0.5 && n.y > -0.3 && n.y < 0.34) m.lerp(hair, 0.55); // sideburns down the side of the face
      if (n.y > -0.58 && n.y < -0.12 && ax < 0.64) m.lerp(hair, (o.moustache ? 0.5 : 0.28) * (1 - ax / 0.9)); // stubble / beard on the jaw
      if (o.moustache && n.y > -0.4 && n.y < -0.22 && ax < 0.42 && toward > 0.7) m.lerp(hair, 0.85); // moustache
    }
    const j = 0.93 + 0.12 * Math.sin(i * 12.9898);
    col.set([m.r * j, m.g * j, m.b * j], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  P.mesh(name + ':head', g, P.object(o.skin, 0.8, o.owner), parent);
  // the nose, set forward of the face along the look, tipped down
  const nose = c.clone().add(look.clone().multiplyScalar(rz * 1.0)).add(new THREE.Vector3(0, -ry * 0.08, 0));
  P.ellipsoid(name + ':nose', nose, [0.014, 0.03, 0.026], P.object(o.skin, 0.8, o.owner), parent, new THREE.Euler(0.35, Math.atan2(look.x, look.z), 0, 'YXZ'));
  // ears on the sides of the skull: small, set back at the jaw hinge and carried in shadow against
  // the hair, so from the side they read as a small form and not a pale disc stuck on
  const earCol = new THREE.Color(o.skin).lerp(new THREE.Color(o.hair ?? HAIR), 0.4).multiplyScalar(0.72);
  for (const s of [-1, 1]) {
    const e = c.clone().add(side.clone().multiplyScalar(s * rx * 0.86)).add(look.clone().multiplyScalar(-rz * 0.22));
    e.y -= ry * 0.14;
    P.ellipsoid(`${name}:ear`, e, [0.007, 0.021, 0.009], P.object(earCol, 0.72, o.owner), parent, new THREE.Euler(0, Math.atan2(look.x, look.z), 0.18 * s));
  }
  const neckTop = c.clone().add(new THREE.Vector3(0, -ry * 0.6, 0)).add(look.clone().multiplyScalar(-rz * 0.25));
  const neckEnd = neckTop.clone().add(new THREE.Vector3(0, -o.neck, 0)).add(look.clone().multiplyScalar(-0.03));
  P.limb(name + ':neck', neckTop, neckEnd, 0.055, 0.065, P.object(o.skin, 0.8, o.owner), parent);
}

/** a hand resting on the table: flat palm, four fingers and a thumb, reaching along `dir` */
function hand(P: Paint, name: string, parent: THREE.Object3D, c: THREE.Vector3, dir: THREE.Vector3, skin: string, owner: number): void {
  const d = dir.clone().setY(0).normalize();
  const side = new THREE.Vector3(-d.z, 0, d.x);
  const m = P.object(skin, 0.8, owner);
  P.ellipsoid(name + ':palm', c, [0.045, 0.02, 0.04], m, parent, new THREE.Euler(0, Math.atan2(-d.z, d.x), 0));
  for (let f = 0; f < 4; f++) {
    const o = side.clone().multiplyScalar((f - 1.5) * 0.017);
    const a = c.clone().add(d.clone().multiplyScalar(0.035)).add(o);
    const k = a.clone().add(d.clone().multiplyScalar(0.035 - Math.abs(f - 1.5) * 0.005)).add(new THREE.Vector3(0, -0.004, 0));
    const t = k.clone().add(d.clone().multiplyScalar(0.012)).add(new THREE.Vector3(0, -0.012, 0));
    P.chain(name + ':finger', [a, k, t], [0.009, 0.008, 0.007], m, parent, 6);
  }
  const ta = c.clone().add(side.clone().multiplyScalar(-0.035));
  P.chain(name + ':thumb', [ta, ta.clone().add(d.clone().multiplyScalar(0.03)).add(side.clone().multiplyScalar(-0.012))], [0.011, 0.009], m, parent, 6);
}

export function buildFigures(a: AtelierContext, P: Paint): Figures {
  /* ============================================================ left player */
  const left = a.group('left-player');
  {
    const L = LEFT_PLAYER;
    const own = OWNER.left;
    P.slab('left-player:coat', { outline: T.LEFT_BODY, depth: 3.42, thick: 0.44, round: 0.13, folds: 0.05, color: '#5c3624', owner: own }, left);
    P.slab(
      'left-player:near-sleeve',
      { outline: T.LEFT_ARM, depth: (u) => 3.22 - 0.15 * Math.min(1, Math.max(0, (u - 0.17) / 0.28)), thick: 0.15, round: 0.06, color: '#6b3e27', owner: own },
      left,
    );
    P.slab('left-player:face', { outline: T.LEFT_HEAD, depth: 3.3, thick: 0.12, front: 0.7, round: 0.06, color: '#a86545', owner: own }, left);
    head(P, 'left-player', left, { brim: [0.3, 0.32], outline: T.LEFT_HEAD, depth: 3.3, look: new THREE.Vector3(1, 0, 0.35), skin: '#a2603f', owner: own, neck: 0.12, moustache: true });
    // far arm, hidden behind the coat from the painter: shoulder to elbow to the hand by the cards
    P.chain('left-player:far-arm', [[-0.74, 1.0, -3.6], [-0.56, 0.83, -3.6], [-0.3, 0.8, -3.47]], [0.065, 0.055, 0.05], P.object('#56321f', 0.8, own), left);
    hand(P, 'left-player:far-hand', left, new THREE.Vector3(-0.25, 0.775, -3.45), new THREE.Vector3(1, 0, 0.15), '#a9654a', own);
    // legs: thighs forward off the seat, shins down beside the table leg, boots toward the table
    for (const [k, z] of [['near', -3.25], ['far', -3.58]] as const) {
      const knee = new THREE.Vector3(k === 'near' ? -0.44 : -0.41, 0.55, z);
      P.chain(`left-player:${k}-leg`, [[L.x + 0.02, L.seat + 0.07, z], knee, [knee.x - 0.06, 0.1, z]], [0.085, 0.07, 0.055], P.object(TROUSERS, 0.8, own), left);
      boot(P, `left-player:${k}-boot`, left, knee.x - 0.04, z, 0, own);
    }
    const hatMesh = hat(P, 'left-player:hat', left, {
      tipL: [0.215, 0.318], tipR: [0.385, 0.322], depth: 3.31, crownTop: [0.3, 0.255], crownW: [0.258, 0.345], style: 'felt', color: '#6a4330', curl: 0.012, yaw: Math.PI / 2, owner: own, outline: T.LEFT_HAT,
    });
    (left.userData as Record<string, unknown>).hat = hatMesh;
  }

  /* ============================================================ middle player */
  const center = a.group('center-player');
  {
    const C = CENTER_PLAYER;
    const own = OWNER.center;
    P.slab('center-player:jacket', { outline: T.CENTER_BODY, depth: 3.88, thick: 0.32, round: 0.12, folds: 0.04, color: '#c8b48e', owner: own }, center);
    // forearms: two round sleeves from the elbows at his sides to the hands that hold the cards,
    // fitted at every column to the painted band so the painter still sees Cezanne's shape
    const armDepth = (u: number) => 3.33 + 0.42 * Math.min(1, ((u - 0.53) / 0.15) ** 2);
    const sleeve = P.object('#cdb994', 0.78, own);
    for (const [k, ua, ub] of [['right', 0.39, 0.505], ['left', 0.66, 0.565]] as const) {
      const pts: THREE.Vector3[] = [];
      const radii: number[] = [];
      for (let i = 0; i <= 6; i++) {
        const u = ua + ((ub - ua) * i) / 6;
        const [lo, hi] = bandAt(T.CENTER_ARMS, u);
        const d = armDepth(u);
        const top = P.at(u, lo, d);
        const bot = P.at(u, hi, d);
        const r = Math.min(0.068, top.distanceTo(bot) / 2) * (i === 6 ? 0.8 : 1);
        pts.push(top.clone().add(bot).multiplyScalar(0.5));
        radii.push(r);
      }
      P.chain(`center-player:${k}-forearm`, pts, radii, sleeve, center, 12);
      // the hand closing on the cards
      const wrist = pts[pts.length - 1];
      const dir = wrist.clone().sub(pts[pts.length - 2]).normalize();
      const hc = wrist.clone().add(dir.clone().multiplyScalar(0.05));
      P.ellipsoid(`center-player:${k}-hand`, hc, [0.05, 0.03, 0.045], P.object('#b77d5a', 0.8, own), center, new THREE.Euler(0, Math.atan2(-dir.z, dir.x), 0.2));
      for (let f = 0; f < 3; f++) {
        const tip = hc.clone().add(dir.clone().multiplyScalar(0.045)).add(new THREE.Vector3(0, 0.012 - f * 0.012, 0));
        P.limb(`center-player:${k}-finger`, hc.clone().add(dir.clone().multiplyScalar(0.02)), tip, 0.011, 0.009, P.object('#b77d5a', 0.8, own), center, 6);
      }
    }
    P.claim(own, T.CENTER_ARMS, 3.33);
    a.erase(T.CENTER_ARMS);
    P.slab('center-player:face', { outline: T.CENTER_HEAD, depth: 3.76, thick: 0.12, front: 0.7, round: 0.06, color: '#b47a58', owner: own }, center);
    head(P, 'center-player', center, { brim: [0.541, 0.327], outline: T.CENTER_HEAD, depth: 3.76, look: new THREE.Vector3(0, 0, 1), skin: '#ad7352', owner: own, neck: 0.12 });
    // the jacket closes below the table edge into the lap and seat
    P.ellipsoid('center-player:waist', [C.x, 0.76, -3.93], [0.2, 0.14, 0.15], P.object('#b9a47e', 0.8, own), center);
    P.ellipsoid('center-player:lap', [C.x, 0.56, -3.98], [0.2, 0.11, 0.2], P.object(TROUSERS, 0.8, own), center);
    for (const [k, x] of [['right', C.x - 0.11], ['left', C.x + 0.12]] as const) {
      const knee = new THREE.Vector3(x + (x < C.x ? -0.03 : 0.03), 0.53, -3.5);
      P.chain(`center-player:${k}-leg`, [[x, 0.55, -4.0], knee, [knee.x, 0.1, -3.44]], [0.085, 0.068, 0.055], P.object('#4a3a2e', 0.8, own), center);
      boot(P, `center-player:${k}-boot`, center, knee.x, -3.4, -Math.PI / 2, own);
    }
    const hatMesh = hat(P, 'center-player:hat', center, {
      tipL: [0.473, 0.331], tipR: [0.609, 0.323], depth: 3.79, crownTop: [0.548, 0.249], crownW: [0.506, 0.588], style: 'bowler', color: '#231c1c', curl: 0.014, owner: own, outline: T.CENTER_HAT,
    });
    (center.userData as Record<string, unknown>).hat = hatMesh;
  }

  /* ============================================================ right player */
  const right = a.group('right-player');
  {
    const R = RIGHT_PLAYER;
    const own = OWNER.right;
    P.slab('right-player:coat', { outline: T.RIGHT_COAT, depth: 3.42, thick: 0.5, round: 0.16, folds: 0.09, color: '#2c3f6c', owner: own }, right);
    P.slab(
      'right-player:sleeve',
      { outline: T.RIGHT_ARM, depth: (u) => 3.2 + 0.06 * Math.min(1, Math.max(0, (u - 0.56) / 0.3)), thick: 0.2, round: 0.08, folds: 0.05, color: '#34497b', owner: own },
      right,
    );
    P.slab('right-player:face', { outline: T.RIGHT_HEAD, depth: 3.32, thick: 0.12, front: 0.7, round: 0.06, color: '#9a5a3c', owner: own }, right);
    head(P, 'right-player', right, { brim: [0.777, 0.33], outline: T.RIGHT_HEAD, depth: 3.32, look: new THREE.Vector3(-1, 0, 0.3), skin: '#93553a', owner: own, neck: 0.12, moustache: true });
    P.chain('right-player:far-arm', [[0.86, 1.04, -3.6], [0.66, 0.86, -3.58], [0.34, 0.8, -3.46]], [0.075, 0.06, 0.05], P.object('#2a3a63', 0.8, own), right);
    hand(P, 'right-player:far-hand', right, new THREE.Vector3(0.29, 0.775, -3.45), new THREE.Vector3(-1, 0, 0.15), '#9c5a3e', own);
    for (const [k, z] of [['near', -3.24], ['far', -3.56]] as const) {
      const knee = new THREE.Vector3(k === 'near' ? 0.44 : 0.42, 0.55, z);
      P.chain(`right-player:${k}-leg`, [[R.x - 0.02, R.seat + 0.07, z], knee, [knee.x + 0.05, 0.1, z]], [0.088, 0.07, 0.056], P.object('#2b2a30', 0.8, own), right);
      boot(P, `right-player:${k}-boot`, right, knee.x + 0.03, z, Math.PI, own);
    }
    hat(P, 'right-player:hat', right, {
      tipL: [0.688, 0.347], tipR: [0.866, 0.31], depth: 3.34, crownTop: [0.78, 0.247], crownW: [0.73, 0.832], style: 'felt', color: '#1f1a1b', curl: 0.01, yaw: Math.PI / 2, owner: own, outline: T.RIGHT_HAT,
    });
  }

  /* ============================================================ standing observer */
  const obs = a.group('observer');
  let pipe: THREE.Mesh;
  {
    const O = OBSERVER;
    const own = OWNER.observer;
    P.slab('observer:smock', { outline: T.OBS_BODY, depth: 4.36, thick: 0.3, round: 0.12, folds: 0.05, color: '#34466e', owner: own }, obs);
    P.slab('observer:face', { outline: T.OBS_HEAD, depth: 4.3, thick: 0.12, front: 0.7, round: 0.06, color: '#a0603e', owner: own }, obs);
    head(P, 'observer', obs, { brim: [0.331, 0.034], outline: T.OBS_HEAD, depth: 4.3, look: new THREE.Vector3(0.15, 0, 1), skin: '#985a3b', owner: own, neck: 0.12, moustache: true });
    // the smock ends at the hip; trousers and boots below, hidden by the seated men from the painter
    const hem = P.at(0.34, 0.55, 4.36).y;
    for (const [k, x] of [['right', O.x - 0.09], ['left', O.x + 0.09]] as const) {
      P.chain(`observer:${k}-leg`, [[x, hem + 0.12, O.z], [x + (x < O.x ? -0.01 : 0.01), 0.48, O.z + 0.02], [x, 0.1, O.z + 0.01]], [0.08, 0.065, 0.055], P.object('#2c2c33', 0.8, own), obs);
      boot(P, `observer:${k}-boot`, obs, x, O.z + 0.04, -Math.PI / 2, own);
    }
    P.ellipsoid('observer:hips', [O.x, hem + 0.06, O.z], [0.19, 0.12, 0.14], P.object('#2f3b5e', 0.8, own), obs);
    hat(P, 'observer:hat', obs, {
      tipL: [0.267, 0.037], tipR: [0.395, 0.031], depth: 4.31, crownTop: [0.325, -0.012], crownW: [0.291, 0.36], style: 'felt', color: '#3a2a22', curl: 0.012, owner: own, outline: T.OBS_HAT,
    });
    // short clay pipe: stem from the lips, bowl turned up at the end
    const mouth = P.at(0.356, 0.107, 4.19);
    const bowl = P.at(0.389, 0.102, 4.1);
    const clay = P.object('#e8e1cf', 0.85, own);
    pipe = P.limb('observer:pipe-stem', mouth, bowl, 0.0055, 0.006, clay, obs, 8);
    const bg = new THREE.CylinderGeometry(0.014, 0.01, 0.032, 12);
    bg.translate(bowl.x + 0.004, bowl.y + 0.012, bowl.z);
    P.mesh('observer:pipe-bowl', bg, clay, obs);
  }

  /* ============================================================ contact shadows on the table */
  // Soft shadow pools where the hands and forearms meet the top, so they read as resting on it and
  // not floating. Each carries the canvas from the painter's eye (the opening is untouched: Cezanne
  // already painted these shadows) and turns to its own dark table-tone once the walker moves off.
  {
    const sg = a.group('hand-shadows');
    const y = TABLE.top + 0.003;
    const shade = P.object('#8a847a', 0.62, OWNER.table);
    const pool = (x: number, z: number, rx: number, rz: number) => P.ellipsoid('table:contact', [x, y, z], [rx, 0.002, rz], shade, sg);
    pool(-0.1, -3.42, 0.06, 0.055); // left player's hands by the cards
    pool(-0.25, -3.46, 0.045, 0.04); // left far hand
    pool(0.06, -3.62, 0.07, 0.06); // middle player's hands on the cards
    pool(0.29, -3.47, 0.045, 0.04); // right far hand
    pool(0.42, -3.5, 0.055, 0.07); // right sleeve and hand
  }

  return {
    leftHat: (left.userData as { hat: THREE.Mesh }).hat,
    centerHat: (center.userData as { hat: THREE.Mesh }).hat,
    pipe,
    groups: [left, center, right, obs],
  };
}
