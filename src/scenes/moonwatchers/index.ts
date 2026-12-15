import * as THREE from 'three';
import type { WorldFactory } from '../../world';
import { makeAtelier, type AtelierContext } from '../../atelier';
import { bounded, height, LEDGE } from './ground';
import * as T from './trace';
import { appearing, FADE, skyDome, valleyForest, valleyGround } from './exterior';
import { loft, type LoftSpec } from './figures';
import { brushTexture, frondTexture, leafTexture, softEdged } from './paint';
import { brushed, floorSheet, outcrop, yieldGround, type CoverView } from './terrain';
import { join, leaves, limb, noise3, sequence, spruce, stone, tuft } from './wood';
import type { CardPlayersVariant, Portraits } from '../../atelier/portrait';

/**
 * Caspar David Friedrich, Two Men Contemplating the Moon (ca. 1825–30).
 *
 * The painter stands low on a forest path and looks 3° upward. The path climbs
 * a metre to an outlook where two cloaked men watch a sinking crescent. An old
 * oak leans out over the drop on the right, above a boulder; a spruce stands
 * on a mound at the left. The ground ends 9.6 m ahead.
 *
 * Everything painted as a separate object is traced on the museum image
 * (trace.ts) and stands at its own distance. What the canvas cannot show is
 * modelled here: the far sides of the men, the oak's roots, its crown above
 * the frame and a limb behind the trunk, the spruce above the frame, the
 * granite ledge and trail on the left, the spruce stand and the forest path
 * behind. Modelled parts stay out of the painter's view of the canvas, or
 * directly behind a painted object, so the opening is the painting.
 *
 * The sky, the far ridges and the fir valley under the rim are this scene's
 * own (exterior.ts): one closed dome that carries the canvas only from the
 * painter's place, and clean dusk sky from anywhere else.
 */

type P3 = [number, number, number];

/** one man's face: where it is, where it looks, and the image row where his beret's brim ends */
interface FaceSite {
  name: string;
  variant: CardPlayersVariant;
  centre: THREE.Vector3;
  facing: THREE.Vector3;
  height: number;
  bow: number;
  hairline: number;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const C = (hex: string) => new THREE.Color(hex);

// dusk palette, taken from the shaded passages of the canvas
const OAK_BARK = C('#3e301e');
const OAK_LIGHT = C('#5c4a2b');
const SPRUCE_BARK = C('#2a2118');
const NEEDLE = C('#2f3528');
const FAR_NEEDLE = C('#4a5148');
const GRANITE = C('#463d33');
const MOSS = C('#3c3c20');
const LEAF = C('#573a17');
const ROOT = C('#33281a');

const EYE = 1.6;
const FOV = 44;
const PITCH = 3;
const FAR = 60;
const HORIZON = 0.645;
/** forward distances of the painted planes, metres */
const D = { tall: 6.25, short: 6.45, oak: 7.4, boulder: 8.1, spruce: 5.0, snag: 4.6 };

async function build(a: AtelierContext): Promise<void> {
  const paint = a.material('#ffffff');
  paint.vertexColors = true;
  paint.roughness = 1;
  const twoSided = a.material('#ffffff');
  twoSided.vertexColors = true;
  twoSided.roughness = 1;
  twoSided.side = THREE.DoubleSide;

  // twigs and needles the canvas shows painted on the sky: these appear as the visitor leaves the painter's place
  const late = appearing(a.eye, FADE);
  // painted foliage and weathered stone
  const picture = a.original.image as HTMLImageElement;
  const brush = brushTexture(picture, picture.width, picture.height);
  const frond = frondTexture();
  const sprig = leafTexture();
  const painted = <M extends THREE.MeshStandardMaterial>(m: M, map: THREE.Texture): M => {
    m.vertexColors = true;
    m.roughness = 1;
    m.side = THREE.DoubleSide;
    m.map = map;
    softEdged(m);
    m.addEventListener('dispose', () => map.dispose());
    return m;
  };
  const needleMat = painted(a.material('#ffffff'), frond);
  const needleLate = painted(appearing(a.eye, FADE), frond);
  const leafMat = painted(a.material('#ffffff'), sprig);
  const leafLate = painted(appearing(a.eye, FADE), sprig);
  const view: CoverView = { eye: a.eye.clone(), fov: FOV, pitch: PITCH, aspect: a.size.aspect };
  const earthy = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  const rockMat = brushed(earthy(), brush, 1.5, 'rock');
  const rockLate = brushed(appearing(a.eye, FADE), brush, 1.5, 'rock-late');
  rockMat.addEventListener('dispose', () => brush.dispose());
  /** every contour built in depth; the sky behind each is kept clean */
  const zones: T.Outline[] = [];
  const soft: T.Outline[] = [];
  const relief = (o: Parameters<AtelierContext['relief']>[0]): THREE.Group => {
    zones.push(o.outline);
    return a.relief(o);
  };

  const add = (name: string, parts: THREE.BufferGeometry[], parent: THREE.Object3D, material = paint): THREE.Mesh => {
    const m = new THREE.Mesh(join(parts), material);
    m.name = name;
    // parts that only arrive with the walk cast none: their shadows would fall on the canvas
    m.castShadow = !(material.customProgramCacheKey?.() ?? '').includes('appearing');
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const at = (u: number, v: number, depth: number): P3 => {
    const p = a.pixel(u, v, depth);
    return [p.x, p.y, p.z];
  };
  /** forward distance at which the painter's ray through (u, v) meets the ground */
  const depthAt = (u: number, v: number, lo: number, hi: number): number =>
    Math.min(hi, Math.max(lo, -a.fromGround(u, v).z));
  const onGround = (x: number, z: number, lift = 0) => V(x, a.ground(x, z) + lift, z);

  /** true when a world point shows inside the original frame */
  const inFrame = (p: THREE.Vector3, pad = 0.06): boolean => {
    const q = a.project(p);
    return !!q && q.u > -pad && q.u < 1 + pad && q.v > -pad && q.v < 1 + pad;
  };
  /** raises a point until it (and `hang` metres below it) clears the top of the frame */
  const clear = (p: THREE.Vector3, hang = 0): THREE.Vector3 => {
    const low = p.clone();
    for (let i = 0; i < 80; i++) {
      low.set(p.x, p.y - hang, p.z);
      if (!inFrame(low)) break;
      p.y += 0.15;
    }
    return p;
  };
  /** a root creeping over the ground from (x, z) toward `deg` (0 = +X, 90 = ahead) */
  const root = (x: number, z: number, deg: number, len: number, r: number, seed: number, floor = -Infinity): THREE.BufferGeometry => {
    const t = (deg * Math.PI) / 180;
    const dx = Math.cos(t);
    const dz = -Math.sin(t);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 6; i++) {
      const s = 0.1 + (len - 0.1) * (i / 6);
      const sway = (noise3(seed * 1.3, i * 0.9, 0.5) - 0.5) * 0.34 * (i / 6);
      const px = x + dx * s - dz * sway;
      const pz = z + dz * s + dx * sway;
      const lift = i === 0 ? r * 3.2 : i === 1 ? r * 1.5 : i === 6 ? -r : r * (0.2 + 0.7 * noise3(seed, i * 1.7, 2.5));
      pts.push(V(px, Math.max(a.ground(px, pz), floor) + lift, pz));
    }
    return limb(pts, r, r * 0.22, { bark: ROOT, moss: OAK_BARK, gnarl: 0.26, radial: 6, seed });
  };

  /* ------------------------------------------------------------------ moon */

  {
    // One moon. The painted glow stays in the far sky; the crescent itself is a bright solid just in front of it.
    const dMoon = FAR * 0.96;
    const centre = a.pixel(T.MOON[0], T.MOON[1], dMoon);
    const radius = a.pixel(T.MOON[0] + 0.0165, T.MOON[1], dMoon).distanceTo(centre);
    const moon = a.group('moon');
    moon.position.copy(centre);
    // lit limb on the lower right, as painted
    const arc = new THREE.TorusGeometry(radius, radius * 0.075, 6, 40, (165 * Math.PI) / 180);
    arc.rotateZ((-138 * Math.PI) / 180);
    arc.scale(1, 1, 0.3);
    const crescent = new THREE.Mesh(arc, new THREE.MeshBasicMaterial({ color: '#ffe3ad', fog: false, toneMapped: false }));
    crescent.name = 'moon:crescent';
    moon.add(crescent);
    a.mark('moon', moon, centre);
  }

  /** the reverse of `appearing`: the painted face leaves in the same dither the stone arrives in */
  const yieldPainted = (m: THREE.Material): void => {
    const before = m.onBeforeCompile.bind(m);
    m.onBeforeCompile = (shader, renderer) => {
      before(shader, renderer);
      shader.uniforms.uPainter = { value: a.eye.clone() };
      shader.fragmentShader = shader.fragmentShader.replace(
        'void main() {',
        `uniform vec3 uPainter;
void main() {
  if (smoothstep(${FADE[0].toFixed(2)}, ${FADE[1].toFixed(2)}, distance(cameraPosition, uPainter)) > fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;`,
      );
    };
    m.customProgramCacheKey = () => 'moonwatchers-yield-face';
  };
  /** the complement of yieldPainted: a built solid or head appears as the visitor steps off the painter's place */
  const fadeIn = (m: THREE.Material, key: string): void => {
    const before = m.onBeforeCompile.bind(m);
    const prior = m.customProgramCacheKey.bind(m);
    m.onBeforeCompile = (shader, renderer) => {
      before(shader, renderer);
      shader.uniforms.uPainter = { value: a.eye.clone() };
      shader.fragmentShader = shader.fragmentShader.replace(
        'void main() {',
        `uniform vec3 uPainter;
void main() {
  if (smoothstep(${FADE[0].toFixed(2)}, ${FADE[1].toFixed(2)}, distance(cameraPosition, uPainter)) <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;`,
      );
    };
    m.customProgramCacheKey = () => `${key}|${prior()}`;
  };
  /** a painted figure becomes one solid as the visitor steps off the painter's place */
  const solid = (group: THREE.Group, parts: Array<[string, Omit<LoftSpec, 'outline'>]>, outline: T.Outline): void => {
    group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) yieldPainted((o as THREE.Mesh).material as THREE.Material);
    });
    for (const [name, spec] of parts) {
      const painted = new THREE.MeshBasicMaterial({ map: a.original, vertexColors: true, fog: false });
      fadeIn(painted, 'moonwatchers-solid-figure');
      const mesh = new THREE.Mesh(loft(a, { ...spec, outline }), painted);
      mesh.name = name;
      group.add(mesh);
    }
  };

  /* ------------------------------------------------------------------ the two men */

  /** a trousered leg with knee and calf, ending in a low pointed shoe on the path */
  const leg = (name: string, hip: [number, number], foot: [number, number], d: number, cloth: string, parent: THREE.Object3D): void => {
    const between = (t: number): P3 => at(hip[0] + (foot[0] - hip[0]) * t, hip[1] + (foot[1] - hip[1]) * t, d);
    a.limb(`${name}:thigh`, between(0), between(0.46), 0.062, 0.038, cloth, parent);
    a.ellipsoid(`${name}:knee`, between(0.46), [0.038, 0.042, 0.04], cloth, parent);
    a.limb(`${name}:shin`, between(0.46), between(0.68), 0.037, 0.047, cloth, parent);
    a.limb(`${name}:calf`, between(0.68), between(0.96), 0.047, 0.026, cloth, parent);
    const heel = between(1);
    a.ellipsoid(`${name}:shoe`, [heel[0], heel[1], heel[2] - 0.035], [0.042, 0.032, 0.095], '#231b14', parent);
    a.ellipsoid(`${name}:toe`, [heel[0], heel[1] - 0.008, heel[2] - 0.13], [0.024, 0.018, 0.055], '#231b14', parent);
  };

  const SKIN = '#a67b5d';
  const CLOAK = '#3b4843';
  const COAT = '#35423e';
  // subdued moonlit ochre for the portrait heads
  const HEAD_TINT = C('#a89878');
  // the men's faces look up at the moon, a little apart; each beret keeps its crown and the brim ends 4.5 cm above the hair
  const moonAt = a.pixel(T.MOON[0], T.MOON[1], FAR * 0.96);
  const metresPerRow = (d: number): number => a.pixel(0.5, 0.42, d).distanceTo(a.pixel(0.5, 0.52, d)) / 0.1;
  // the heads tip back a further 6 degrees (bow is nose down, so negative lifts the gaze)
  const HEAD_TILT = (6 * Math.PI) / 180;
  const face = (name: string, variant: CardPlayersVariant, u: number, v: number, d: number, height: number, yaw: number): FaceSite => {
    const centre = a.pixel(u, v, d);
    const toMoon = V(moonAt.x - centre.x, 0, moonAt.z - centre.z);
    const pitch = Math.atan2(moonAt.y - centre.y, toMoon.length());
    return {
      name,
      variant,
      centre,
      facing: toMoon.normalize().applyAxisAngle(V(0, 1, 0), yaw),
      height,
      bow: -pitch - HEAD_TILT,
      hairline: v - (height / 2 - 0.045) / metresPerRow(d),
    };
  };
  const tallFace = face('man-tall', 'left-player', 0.276, 0.39, D.tall + 0.14, 0.23, 0.12);
  const shortFace = face('man-short', 'observer', 0.235, 0.396, D.short + 0.135, 0.22, -0.1);
  const tall = relief({ name: 'man-tall', outline: T.manTall, depth: D.tall, thickness: 0.46, color: '#1b2220', shape: 'cloth' });
  {
    // All of this sits just behind the painted plane: it is the far side of the figure.
    const d = D.tall;
    // the beret and the cloak are painted solids; the face is a fitted head set behind the painting (placeFaces)
    solid(
      tall,
      [
        ['man-tall:head-solid', { from: 0.351, to: tallFace.hairline, depth: d + 0.09, round: 0.95, most: 0.11 }],
        ['man-tall:cloak-solid', { from: 0.4045, to: 0.6015, depth: d + 0.12, round: 0.62, most: 0.2, folds: 0.09 }],
      ],
      T.manTall,
    );
    a.ellipsoid('man-tall:hand', at(0.333, 0.497, d + 0.09), [0.028, 0.036, 0.032], SKIN, tall);
    // the stick stands free of the cloak: taken off the canvas and set in his hand
    const stickZone: T.Outline = [[0.301, 0.622], [0.316, 0.622], [0.313, 0.673], [0.299, 0.673]];
    a.erase(stickZone);
    zones.push(stickZone);
    a.limb('man-tall:stick', at(0.3195, 0.552, d - 0.03), at(0.3055, 0.668, d - 0.03), 0.011, 0.009, '#6a4a2a', tall);
    a.limb('man-tall:stick-grip', at(0.334, 0.495, d + 0.08), at(0.3195, 0.552, d + 0.02), 0.012, 0.011, '#6a4a2a', tall);
    leg('man-tall:leg-left', [0.2705, 0.592], [0.2695, 0.678], d + 0.14, '#3a3a2e', tall);
    leg('man-tall:leg-right', [0.2825, 0.592], [0.2845, 0.678], d + 0.14, '#44402f', tall);
    a.mark('near-cap', tall, a.pixel(T.NEAR_CAP[0], T.NEAR_CAP[1], d - 0.04));
  }
  const short = relief({ name: 'man-short', outline: T.manShort, depth: D.short, thickness: 0.4, color: '#1a201e', shape: 'cloth' });
  {
    const d = D.short;
    solid(
      short,
      [
        ['man-short:head-solid', { from: 0.3703, to: shortFace.hairline, depth: d + 0.09, round: 0.95, most: 0.1 }],
        ['man-short:coat-solid', { from: 0.403, to: 0.576, depth: d + 0.11, round: 0.7, most: 0.17, folds: 0.07 }],
      ],
      T.manShort,
    );
    a.limb('man-short:arm', at(0.222, 0.424, d + 0.1), at(0.262, 0.409, D.tall + 0.16), 0.05, 0.04, COAT, short);
    // the hand: a dark tailored cuff at the wrist, a flat draped palm, four close fingers and a short thumb, in shadow
    const HAND = '#704b38';
    const hd = D.tall + 0.17;
    const perU = a.pixel(0.51, 0.42, hd).distanceTo(a.pixel(0.5, 0.42, hd)) / 0.01; // metres per 0.01 across
    const perV = metresPerRow(hd) / 10; // metres per 0.01 down
    // x runs toward +u (across his friend's shoulder), y down the image, z out from the painted plane
    const hand = (x: number, y: number, z = 0): P3 => {
      const q = a.pixel(0.264 + (x / perU) * 0.01, 0.407 + (y / perV) * 0.01, hd + z);
      return [q.x, q.y, q.z];
    };
    a.limb('man-short:cuff', at(0.2585, 0.4103, D.tall + 0.155), at(0.2615, 0.4092, D.tall + 0.166), 0.043, 0.041, '#1c2622', short);
    a.ellipsoid('man-short:hand', hand(0, 0), [0.03, 0.024, 0.012], HAND, short);
    for (let i = 0; i < 4; i++) {
      const fy = -0.012 + i * 0.0075;
      a.limb(`man-short:finger-${i + 1}`, hand(0.02, fy), hand(0.05, fy + 0.02, -0.004), 0.0068, 0.0042, HAND, short);
    }
    a.limb('man-short:thumb', hand(-0.012, -0.02, 0.003), hand(0.012, -0.032, 0), 0.0078, 0.0045, HAND, short);
    leg('man-short:leg-left', [0.2112, 0.566], [0.2132, 0.654], d + 0.13, '#27302a', short);
    leg('man-short:leg-right', [0.2202, 0.566], [0.2225, 0.654], d + 0.13, '#2b342d', short);
    a.mark('far-cap', short, a.pixel(T.FAR_CAP[0], T.FAR_CAP[1], d - 0.03));
  }

  /* ------------------------------------------------------------------ the oak */

  const oak = a.group('oak');
  // sides and backs take half their colour from the canvas, so the lit colour is kept very dark
  const OAK_SIDE = '#130f0a';
  const trunk = relief({ name: 'oak:trunk', outline: T.trunk, depth: D.oak, thickness: 0.8, color: OAK_SIDE, shape: 'rounded' });
  oak.add(trunk);
  a.mark('oak-fork', trunk, a.pixel(T.OAK_FORK[0], T.OAK_FORK[1], D.oak - 0.22));
  const bough = (name: string, outline: T.Outline, depth: number, thickness: number) =>
    oak.add(relief({ name: `oak:${name}`, outline, depth, thickness, color: OAK_SIDE, shape: 'rounded', base: false }));
  // each limb at its own distance, all within the girth of the trunk they leave
  bough('great-limb', T.greatLimb, 7.2, 0.34);
  bough('arched-limb', T.limbArc, 7.08, 0.2);
  bough('broken-branch', T.limbStub, 7.14, 0.2);
  bough('upper-limb', T.limbU1, 7.6, 0.3);
  bough('looping-limb', T.limbU2, 7.74, 0.28);
  bough('right-limb', T.limbRight, 7.62, 0.3);
  {
    // the low dead limb hangs at chest height across the rim
    const l = a.pixel(0.356, 0.6, 7.3);
    const r = a.pixel(0.604, 0.6, 7.3);
    a.rectBlock(l.x, -7.42, r.x, -7.18);
  }
  {
    const wood: THREE.BufferGeometry[] = [];
    const foliage: THREE.BufferGeometry[] = [];
    const rand = sequence(1825);
    const barkPaint = { bark: OAK_BARK, moss: OAK_LIGHT, gnarl: 0.2 };

    // leader and second stem above the frame, continuing the lean of the painted trunk
    const top = a.pixel(0.9, 0.0, D.oak + 0.12);
    const lean = top.clone().sub(a.pixel(0.69, 0.55, D.oak + 0.12)).normalize();
    const above = (dx: number, dy: number, dz: number, hang = 0.45) => clear(top.clone().add(V(dx, dy, dz)), hang);
    const leader = [
      top.clone().addScaledVector(lean, -0.5),
      top.clone().addScaledVector(lean, 0.35),
      above(0.45, 1.2, -0.1),
      above(0.6, 2.3, -0.5),
      above(0.25, 3.5, -0.9),
      above(0.55, 4.6, -1.2),
    ];
    wood.push(limb(leader, 0.3, 0.05, { ...barkPaint, radial: 10, seed: 3 }));
    // bark over the join of the leader: two narrow chevron ribs and a tapered twig rising from .835,-.009
    wood.push(limb([a.pixel(0.8, 0.02, D.oak + 0.3), a.pixel(0.835, -0.02, D.oak + 0.35), a.pixel(0.87, -0.07, D.oak + 0.3)], 0.07, 0.03, { ...barkPaint, radial: 6, seed: 5 }));
    wood.push(limb([a.pixel(0.86, -0.02, D.oak + 0.3), a.pixel(0.9, -0.075, D.oak + 0.35), a.pixel(0.93, -0.08, D.oak + 0.3)], 0.06, 0.025, { ...barkPaint, radial: 6, seed: 6 }));
    const twigBase = a.pixel(0.835, -0.009, D.oak + 0.2);
    wood.push(limb([twigBase.clone(), twigBase.clone().add(V(0.15, 0.5, 0.05)), twigBase.clone().add(V(0.35, 1.0, -0.1))], 0.07, 0.012, { ...barkPaint, radial: 5, seed: 8 }));
    // fork of the right arm going back into the trunk
    wood.push(limb([a.pixel(0.81, 0.332, D.oak), a.pixel(0.89, 0.302, 7.62), a.pixel(0.95, 0.27, 7.62)], 0.14, 0.06, { ...barkPaint, radial: 7, seed: 7 }));
    // the second stem starts inside the trunk top, its top covered by a short cap
    const stem2 = a.pixel(0.973, 0.105, D.oak + 0.25);
    wood.push(limb([stem2.clone(), a.pixel(0.985, -0.03, D.oak + 0.25)], 0.12, 0.05, { ...barkPaint, radial: 6, seed: 4 }));
    const spread: Array<{ from: THREE.Vector3; via: P3[]; r: number }> = [
      // toward the painter, out over the men
      { from: leader[2], via: [[-0.8, 1.9, 1.4], [-2.2, 2.4, 2.7], [-3.5, 2.2, 3.7]], r: 0.15 },
      // back and left, over the rim
      { from: leader[2], via: [[-1.1, 2.1, -1.5], [-2.5, 2.7, -2.9], [-3.6, 2.6, -3.6]], r: 0.14 },
      // straight back over the drop
      { from: leader[3], via: [[0.5, 2.8, -2.0], [0.6, 3.2, -3.7]], r: 0.12 },
      // right, out over the boulder
      { from: leader[2], via: [[1.45, 1.9, -0.2], [2.3, 1.45, 0.05], [3.1, 2.25, -0.25], [4.3, 1.55, 0.7]], r: 0.15 },
      // right and toward the painter, a shorter staggered arm
      { from: leader[3], via: [[1.1, 2.9, 0.8], [1.9, 3.0, 2.0], [2.2, 3.8, 2.9]], r: 0.12 },
      // up and left
      { from: leader[4], via: [[-0.8, 4.1, -0.4], [-1.9, 4.8, 0.3]], r: 0.1 },
      // from the second stem at the right edge
      { from: stem2, via: [[1.25, 1.1, -0.7], [1.55, 2.2, -1.5], [2.0, 2.9, -1.1], [2.9, 3.0, -1.6]], r: 0.2 },
    ];
    let sprays = 0;
    let masses = 0;
    spread.forEach((s, i) => {
      const pts = [s.from.clone(), ...s.via.map(([x, y, z]) => above(x, y, z, 0.6))];
      wood.push(limb(pts, s.r, 0.03, { ...barkPaint, seed: 10 + i }));
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      for (const t of [0.45, 0.68, 0.88, 1]) {
        if (t < 0.5 && s.via.length < 3) continue;
        const o = curve.getPointAt(t);
        const along = curve.getTangentAt(t);
        sprays++;
        for (let k = 0; k < 3; k++) {
          // crooked twigs: out, a kink, then on
          const dir = V(along.x + (rand() - 0.5) * 1.6, 0.15 + rand() * 0.8, along.z + (rand() - 0.5) * 1.6).normalize();
          const len = 0.6 + rand() * 0.6;
          const mid = o.clone().addScaledVector(dir, len * 0.5).add(V((rand() - 0.5) * 0.25, (rand() - 0.5) * 0.2, (rand() - 0.5) * 0.25));
          const end = clear(o.clone().addScaledVector(dir, len).add(V(0, (rand() - 0.6) * 0.3, 0)), 0.5);
          wood.push(limb([o.clone(), mid, end], 0.024, 0.006, { bark: OAK_BARK, gnarl: 0.1, radial: 5, seed: 40 + sprays * 3 + k }));
          // sparse late foliage: not every twig carries leaves
          if (rand() < 0.36 && masses < 26) {
            masses++;
            foliage.push(leaves(clear(end.clone(), 0.5), 0.28 + rand() * 0.2, 30, 200 + masses, LEAF));
          }
        }
      }
    });

    // Bark bodies for the far sides. Each runs along the middle of its painted
    // limb, a little behind the painted plane and narrower than the contour,
    // so the painter never sees it and every other standpoint does.
    const fine: THREE.BufferGeometry[] = [];
    const fineLeaves: THREE.BufferGeometry[] = [];
    const within = (o: T.Outline, u: number, v: number): boolean => {
      let inside = false;
      for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
        if (o[i][1] > v !== o[j][1] > v && u < ((o[j][0] - o[i][0]) * (v - o[i][1])) / (o[j][1] - o[i][1]) + o[i][0]) inside = !inside;
      }
      return inside;
    };
    /**
     * Runs a bark body along a painted limb, from the trunk outward, as far as
     * the traced contour covers it. The thin end the contour leaves to the
     * painted sky becomes a built twig that appears off the painter's place.
     */
    const body = (outline: T.Outline, path: Array<[number, number]>, depth: number, r0: number, r1: number, seed: number) => {
      const curve = new THREE.CatmullRomCurve3(path.map(([u, v]) => V(u, v, 0)), false, 'centripetal');
      const N = 48;
      const uv = Array.from({ length: N + 1 }, (_, i) => curve.getPoint(i / N));
      const ok = uv.map((p) => within(outline, p.x, p.y));
      let best: [number, number] = [0, -1];
      for (let i = 0; i <= N; i++) {
        if (!ok[i]) continue;
        let j = i;
        while (j < N && ok[j + 1]) j++;
        if (j - i > best[1] - best[0]) best = [i, j];
        i = j;
      }
      const [i0, i1] = best;
      const rad = (i: number) => r0 + (r1 - r0) * (i / N);
      const world = (i: number) => a.pixel(uv[i].x, uv[i].y, depth);
      if (i1 - i0 >= 6) {
        const pts: THREE.Vector3[] = [];
        for (let i = i0; i <= i1; i += 3) pts.push(world(i));
        wood.push(limb(pts, rad(i0), Math.min(rad(i1), i1 < N ? 0.02 : 1), { ...barkPaint, radial: 11, seed }));
      }
      if (N - i1 >= 4 && i1 > 0) {
        const pts: THREE.Vector3[] = [];
        for (let i = i1 - 1; i <= N; i += 3) pts.push(world(Math.min(N, i)));
        fine.push(limb(pts, Math.min(0.03, rad(i1) * 0.6), 0.006, { ...barkPaint, radial: 6, seed: seed + 200 }));
      }
    };
    body(T.trunk, [[0.615, 0.705], [0.652, 0.6], [0.69, 0.5], [0.73, 0.41], [0.778, 0.32], [0.83, 0.22], [0.872, 0.11], [0.9, 0.0]], D.oak + 0.27, 0.31, 0.29, 80);
    body(T.greatLimb, [[0.74, 0.335], [0.66, 0.33], [0.6, 0.322], [0.54, 0.305], [0.48, 0.276], [0.42, 0.276], [0.36, 0.29]], 7.31, 0.13, 0.035, 81);
    body(T.limbU1, [[0.81, 0.1], [0.76, 0.085], [0.705, 0.062], [0.64, 0.062], [0.56, 0.086], [0.47, 0.095]], 7.71, 0.11, 0.035, 82);
    body(T.limbU2, [[0.81, 0.212], [0.75, 0.212], [0.716, 0.165], [0.69, 0.134], [0.64, 0.131], [0.6, 0.15]], 7.84, 0.1, 0.05, 83);
    body(T.limbRight, [[0.845, 0.32], [0.9, 0.307], [0.96, 0.305], [1.04, 0.314]], 7.72, 0.11, 0.08, 84);
    {
      // past the frame edge the right limb is two contorted arms, graded to fine twigs
      const arms: Array<[number, number][]> = [
        [[0.95, 0.27], [1.02, 0.255], [1.12, 0.25], [1.2, 0.244], [1.28, 0.24]],
        [[0.95, 0.3], [1.02, 0.302], [1.12, 0.292], [1.2, 0.298], [1.28, 0.3]],
      ];
      arms.forEach((path, i) => {
        const pts = path.map(([u, v], k) => a.pixel(u, v, 7.62 + 0.06 * Math.sin((k / (path.length - 1)) * Math.PI) * (i ? -1 : 1)));
        wood.push(limb(pts, 0.1 - 0.01 * i, 0.012, { ...barkPaint, radial: 8, gnarl: 0.25, seed: 1907 + i, step: 0.1 }));
        for (const idx of [2, 3]) {
          // crooked twigs graded from the arm, each with a kink
          const up = i ? -0.03 : 0.03;
          const [u0, v0] = path[idx];
          const mid = a.pixel(u0 + 0.03, v0 + up * 0.5, 7.62);
          const end = a.pixel(u0 + 0.07, v0 + up + (idx === 2 ? 0.02 : -0.02), 7.62);
          wood.push(limb([pts[idx].clone(), mid, end], 0.03, 0.006, { bark: OAK_BARK, gnarl: 0.15, radial: 5, seed: 1910 + 2 * i + idx }));
        }
      });
    }
    body(T.limbArc, [[0.49, 0.256], [0.45, 0.19], [0.39, 0.156], [0.3, 0.138], [0.2, 0.111], [0.13, 0.088]], 7.14, 0.065, 0.02, 85);
    // the low dead limb is all modelled: two arms and three stubs, taken off the painted sky
    a.erase(T.lowLimbZone, 4);
    soft.push(T.lowLimbZone);
    T.lowLimbPaths.forEach((path, i) => {
      const pts = path.map(([u, v], k) => a.pixel(u, v, 7.3 + (i === 1 ? 0.12 : 0) - 0.1 * Math.sin((k / (path.length - 1)) * Math.PI) * (i % 2 ? 1 : -1)));
      wood.push(limb(pts, path[0][2], path[path.length - 1][2], { bark: C('#4a3b27'), moss: C('#5a5230'), gnarl: 0.28, radial: 8, seed: 86 + i, step: 0.12 }));
    });

    // Fine twigs and the last leaves inside the frame are painted on the sky; their
    // built counterparts grow from the same limbs and appear as the painted ones go.
    {
      const runs: Array<{ path: Array<[number, number]>; depth: number }> = [
        { path: [[0.74, 0.335], [0.66, 0.33], [0.6, 0.322], [0.54, 0.305], [0.48, 0.276], [0.42, 0.276], [0.36, 0.29]], depth: 7.31 },
        { path: [[0.81, 0.1], [0.76, 0.085], [0.705, 0.062], [0.64, 0.062], [0.56, 0.086], [0.47, 0.095]], depth: 7.71 },
        { path: [[0.81, 0.212], [0.75, 0.212], [0.716, 0.165], [0.69, 0.134], [0.64, 0.131], [0.6, 0.15]], depth: 7.84 },
        { path: [[0.845, 0.32], [0.9, 0.307], [0.96, 0.305], [1.04, 0.314]], depth: 7.72 },
        { path: [[0.49, 0.256], [0.45, 0.19], [0.39, 0.156], [0.3, 0.138], [0.2, 0.111], [0.13, 0.088]], depth: 7.14 },
        { path: [[0.8, 0.42], [0.86, 0.45], [0.93, 0.47], [1.0, 0.5]], depth: 7.6 },
      ];
      const r2 = sequence(1827);
      runs.forEach((run, i) => {
        const curve = new THREE.CatmullRomCurve3(run.path.map(([u, v]) => a.pixel(u, v, run.depth)), false, 'centripetal');
        for (let k = 0; k < 9; k++) {
          const t = 0.2 + 0.8 * (k / 8);
          const o = curve.getPointAt(t);
          const along = curve.getTangentAt(t);
          for (let j = 0; j < 2; j++) {
            const dir = V(along.x * 0.7 + (r2() - 0.5) * 1.2, (r2() - 0.45) * 1.3, (r2() - 0.5) * 2.2).normalize();
            const len = 0.45 + r2() * 0.75;
            const mid = o.clone().addScaledVector(dir, len * 0.5).add(V((r2() - 0.5) * 0.22, (r2() - 0.5) * 0.22, (r2() - 0.5) * 0.22));
            const end = o.clone().addScaledVector(dir, len).add(V((r2() - 0.5) * 0.2, (r2() - 0.6) * 0.3, (r2() - 0.5) * 0.2));
            fine.push(limb([o.clone(), mid, end], 0.02, 0.005, { bark: OAK_BARK, gnarl: 0.12, radial: 5, seed: 700 + i * 40 + k * 2 + j }));
            const tip = end.clone().add(V((r2() - 0.5) * 0.5, (r2() - 0.5) * 0.4, (r2() - 0.5) * 0.5));
            fine.push(limb([end.clone(), tip], 0.008, 0.003, { bark: OAK_BARK, gnarl: 0.1, radial: 4, seed: 900 + i * 40 + k * 2 + j }));
            if (r2() < 0.3) fineLeaves.push(leaves(end, 0.2 + r2() * 0.16, 18, 1200 + i * 40 + k * 2 + j, LEAF));
          }
        }
      });
      add('oak:fine-twigs', fine, oak, late);
      add('oak:fine-leaves', fineLeaves, oak, leafLate);
    }

    // a limb behind the trunk, running straight away from the painter (hidden at the opening)
    wood.push(
      limb(
        [a.pixel(0.775, 0.33, D.oak + 0.15), a.pixel(0.79, 0.31, D.oak + 1.1), a.pixel(0.805, 0.285, D.oak + 2.1), a.pixel(0.815, 0.27, D.oak + 2.9)],
        0.17,
        0.04,
        { ...barkPaint, seed: 71 },
      ),
    );
    {
      const tip = a.pixel(0.815, 0.27, D.oak + 2.9);
      foliage.push(leaves(tip, 0.3, 22, 260, LEAF));
    }
    // burls on the far side
    wood.push(stone(a.pixel(0.705, 0.5, D.oak + 0.34), V(0.2, 0.26, 0.2), 5, OAK_BARK, OAK_LIGHT, 0.3));
    wood.push(stone(a.pixel(0.66, 0.62, D.oak + 0.38), V(0.26, 0.22, 0.2), 8, OAK_BARK, OAK_LIGHT, 0.3));
    add('oak:crown', wood, oak);
    add('oak:leaves', foliage, oak, leafMat);

    // roots on the sides the canvas does not show: behind the trunk and down the bank
    const foot = a.pixel(0.64, 0.7, D.oak + 0.3);
    const level = a.ground(foot.x, foot.z);
    const roots = [
      root(foot.x, foot.z, 48, 2.0, 0.085, 90, level - 1.4),
      root(foot.x, foot.z, 78, 1.7, 0.075, 91),
      root(foot.x, foot.z, 104, 1.9, 0.08, 92),
      root(foot.x + 0.25, foot.z - 0.2, 22, 2.1, 0.08, 94, level - 1.4),
      root(foot.x + 0.3, foot.z - 0.35, 2, 1.8, 0.07, 95, level - 1.4),
    ];
    add('oak:roots', roots, oak);
  }

  /* ------------------------------------------------------------------ boulder and rim stones */

  const boulder = relief({ name: 'boulder', outline: T.boulder, depth: D.boulder, thickness: 1.7, color: '#1c1813', shape: 'hard' });
  add('boulder:back', [outcrop(a.pixel(0.79, 0.705, D.boulder + 1.15), V(0.74, 0.6, 0.72), 21, GRANITE, MOSS, 0.6, 0.4)], boulder, rockMat);
  a.mark('boulder', boulder, a.pixel(T.BOULDER[0], T.BOULDER[1], D.boulder - 0.08));

  const rim = a.group('rim-rocks');
  const rimStones: THREE.BufferGeometry[] = [];
  const rimRock = (name: string, outline: T.Outline, uMid: number, vMid: number, r: number, seed: number) => {
    const d = depthAt(uMid, 0.692, 6.6, 7.2);
    const face = relief({ name: `rim-rocks:${name}`, outline, depth: d, thickness: 0.55, color: '#1f1b15', shape: 'hard' });
    rim.add(face);
    // the flat painted face gives way to a whole stone as the visitor walks round it
    face.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) yieldPainted((o as THREE.Mesh).material as THREE.Material);
    });
    rimStones.push(outcrop(a.pixel(uMid, vMid, d + 0.16), V(r * 1.35, r * 1.2, r * 1.2), seed, GRANITE, MOSS, 0.55, seed));
  };
  rimRock('round', T.rockRound, 0.367, 0.672, 0.17, 31);
  rimRock('block', T.rockA, 0.426, 0.672, 0.12, 32);
  rimRock('gable', T.rockB, 0.486, 0.668, 0.15, 33);
  add('rim-rocks:stones', rimStones, rim, rockLate);

  /* ------------------------------------------------------------------ spruces */

  const hero = a.group('spruce');
  hero.add(relief({ name: 'spruce:trunk', outline: T.spruceTrunk, depth: D.spruce, thickness: 0.46, color: '#15110c', shape: 'rounded', relief: 0.5 }));
  const wood: THREE.BufferGeometry[] = [];
  const needles: THREE.BufferGeometry[] = [];
  {
    // the painted trunk goes on above the frame, with its boughs
    const b = a.pixel(0.0725, 0.0, D.spruce + 0.06);
    const foot = onGround(b.x, b.z);
    const h = 11.4 - foot.y;
    const parts = spruce({
      foot,
      height: h,
      boughs: 30,
      from: (b.y + 0.9 - foot.y) / h,
      trunkFrom: b.y - 0.25,
      girth: 0.135,
      bark: SPRUCE_BARK,
      needle: NEEDLE,
      seed: 5,
      fix: (p, hang) => clear(p, hang + 0.15),
    });
    // bark body for the far side of the painted trunk
    parts.wood.push(
      limb([[0.088, 0.585], [0.079, 0.42], [0.074, 0.2], [0.0725, 0.0]].map(([u, v]) => a.pixel(u, v, D.spruce + 0.1)), 0.18, 0.135, {
        bark: SPRUCE_BARK,
        gnarl: 0.1,
        radial: 10,
        seed: 58,
      }),
    );
    // The hanging boughs inside the frame are painted wisps over the sky. They are
    // built as real boughs that appear as the visitor leaves the painter's place.
    const lower = spruce({ foot, height: h, boughs: 14, reach: 0.42, fringe: 0.45, from: (2.9 - foot.y + a.ground(0, 0)) / h, to: (b.y + 0.7 - foot.y) / h, boughsOnly: true, bark: SPRUCE_BARK, needle: C('#3b4234'), seed: 6 });
    add('spruce:lower-boughs', lower.wood, hero, late);
    add('spruce:lower-needles', lower.needles, hero, needleLate);
    add('spruce:upper', parts.wood, hero);
    add('spruce:needles', parts.needles, hero, needleMat);
    add('spruce:roots', [root(b.x - 0.15, b.z - 0.05, 185, 1.5, 0.07, 55), root(b.x - 0.1, b.z - 0.2, 235, 1.3, 0.06, 56)], hero);
  }
  const stand: Array<[number, number, number]> = [
    // left, uphill
    [-7.4, -0.4, 12], [-8.0, -3.6, 13.5], [-7.6, -7.4, 11], [-9.6, -5.6, 14], [-9.4, 1.6, 12.5],
    // either side of the return path
    [-2.9, 3.4, 11.5], [2.7, 4.6, 12.5], [-3.3, 7.3, 13], [3.0, 8.8, 11], [-1.4, 12.3, 12], [1.6, 12.6, 9.5],
    // the slopes beside and below the outlook, outside the painter's view: real spruces before the hazy wood begins
    [-10.8, -9.6, 13], [-12.4, -6.8, 15], [-11.8, -2.6, 13.5], [-13.6, -12.2, 16], [-14.5, -9.0, 14], [-12.6, 2.4, 14],
    [13.0, -10.4, 15], [11.4, -7.2, 14], [8.4, -3.4, 11], [9.2, 2.2, 12.5],
  ];
  stand.forEach(([x, z, h], i) => {
    const parts = spruce({ foot: onGround(x, z), height: h, boughs: 34, from: 0.24, bark: SPRUCE_BARK, needle: NEEDLE, seed: 20 + i });
    wood.push(...parts.wood);
    needles.push(...parts.needles);
    wood.push(root(x, z, 40 + i * 67, 1.2, 0.07, 500 + i), root(x, z, 170 + i * 67, 1.0, 0.06, 520 + i), root(x, z, 290 + i * 67, 1.1, 0.06, 540 + i));
    a.block(x, z, 0.022 * h + 0.05);
  });
  // firs on the slope below, pale in the haze like the painted ones at the right edge
  const firs: Array<[number, number, number]> = [
    [7.6, -2.5, 6], [9.6, -5.0, 7], [8.3, 1.6, 6.5], [11.6, -1.0, 8], [10.6, -8.6, 7],
    [12.6, -5.6, 8], [8.9, 5.1, 7], [12.1, 3.6, 9], [7.6, -8.9, 5.5],
  ];
  const farWood: THREE.BufferGeometry[] = [];
  const farNeedles: THREE.BufferGeometry[] = [];
  firs.forEach(([x, z, h], i) => {
    const parts = spruce({ foot: onGround(x, z), height: h, boughs: 20, from: 0.14, bark: C('#3a352f'), needle: FAR_NEEDLE, seed: 70 + i });
    farWood.push(...parts.wood);
    farNeedles.push(...parts.needles);
  });
  const forest = a.group('spruce-stand');
  add('spruce-stand:wood', wood, forest);
  add('spruce-stand:needles', needles, forest, needleMat);
  const below = a.group('far-firs');
  add('far-firs:wood', farWood, below);
  add('far-firs:needles', farNeedles, below, needleMat);

  /* ------------------------------------------------------------------ stump and snag */

  const dStump = depthAt(0.205, 0.812, 3.6, 4.9);
  const stump = relief({ name: 'stump', outline: T.stump, depth: dStump, thickness: 0.2, color: '#1a130c', shape: 'hard', relief: 0.3 });
  // the pale cut face, level, where the canvas shows it
  a.ellipsoid('stump:cut', at(0.2055, 0.741, dStump + 0.04), [0.085, 0.012, 0.08], '#9a6b3c', stump);

  const snag = relief({ name: 'snag', outline: T.snag, depth: D.snag, thickness: 0.14, color: '#15100b', shape: 'rounded', base: false });
  {
    // the painted twig fan is taken off the canvas and rebuilt in depth
    const fan: T.Outline = [[0.83, 0.662], [0.9, 0.655], [1, 0.655], [1, 0.8], [0.935, 0.8], [0.905, 0.71], [0.86, 0.715]];
    a.erase(fan);
    zones.push(fan);
    const hub = a.pixel(0.912, 0.735, D.snag);
    const fork = a.pixel(0.87, 0.86, D.snag);
    const twigs: Array<[THREE.Vector3, P3, P3, P3]> = [
      [hub, [0.89, 0.722, 4.5], [0.868, 0.7, 4.38], [0.845, 0.675, 4.2]],
      [hub, [0.902, 0.715, 4.7], [0.888, 0.695, 4.82], [0.882, 0.672, 5.0]],
      [hub, [0.918, 0.712, 4.55], [0.93, 0.7, 4.42], [0.932, 0.678, 4.3]],
      [hub, [0.925, 0.715, 4.72], [0.942, 0.692, 4.95], [0.948, 0.668, 5.15]],
      [hub, [0.935, 0.722, 4.55], [0.965, 0.7, 4.45], [0.995, 0.676, 4.35]],
      [hub, [0.935, 0.742, 4.7], [0.962, 0.735, 4.85], [0.998, 0.742, 4.95]],
      [hub, [0.93, 0.752, 4.5], [0.955, 0.765, 4.38], [0.975, 0.792, 4.25]],
      [fork, [0.855, 0.872, 4.5], [0.83, 0.895, 4.3], [0.8, 0.905, 4.15]],
      [fork, [0.878, 0.878, 4.55], [0.888, 0.91, 4.45], [0.905, 0.935, 4.35]],
    ];
    const parts = twigs.map(([from, p1, p2, end], i) =>
      limb([from.clone(), a.pixel(...p1), a.pixel(...p2), a.pixel(...end)], 0.011, 0.003, { bark: C('#41352a'), gnarl: 0.2, radial: 5, seed: 300 + i }),
    );
    add('snag:twigs', parts, snag);
    a.block(hub.x - 0.2, hub.z, 0.45);
  }

  /* ------------------------------------------------------------------ granite beyond the frame */

  const granite = a.group('granite');
  const blocks: THREE.BufferGeometry[] = [];
  const rocks: Array<[number, number, number, number, number, number]> = [
    // x, z, rx, ry, rz, moss
    [LEDGE[0] + 0.9, LEDGE[1] + 2.1, 0.75, 0.6, 0.85, 0.7], // ledge, where the trail arrives
    [LEDGE[0] - 1.5, LEDGE[1] - 1.3, 0.9, 0.9, 0.8, 0.8], // ledge, back
    [LEDGE[0] - 1.7, LEDGE[1] + 1.0, 0.8, 0.7, 1.0, 0.8], // ledge, uphill
    [LEDGE[0] + 0.2, LEDGE[1] - 2.2, 0.8, 0.55, 0.7, 0.7], // ledge, toward the rim
    [-3.7, -1.3, 0.8, 0.6, 0.65, 0.8], // beside the lateral trail
    [-6.9, -0.9, 0.9, 0.75, 1.1, 0.9],
    [3.7, -1.4, 0.85, 0.6, 0.7, 0.4], // edge of the fall, right
    [4.5, 1.2, 0.7, 0.55, 0.9, 0.5],
    [3.3, 2.9, 0.6, 0.45, 0.6, 0.5],
    [-1.9, 5.0, 0.8, 0.7, 0.75, 0.7], // return path
    [1.9, 6.7, 1.0, 0.85, 0.8, 0.7],
    [-2.3, 9.1, 0.9, 0.7, 1.0, 0.8],
    [1.5, 3.3, 0.5, 0.36, 0.45, 0.5],
  ];
  rocks.forEach(([x, z, rx, ry, rz, mossy], i) => {
    blocks.push(outcrop(onGround(x, z, ry * 0.22), V(rx, ry, rz), 100 + i * 3, GRANITE, MOSS, mossy, i * 1.3));
    // a shed slab leaning at its foot, so no block sits like a dropped pebble
    blocks.push(outcrop(onGround(x + rx * 0.75 * Math.cos(i * 2.1), z + rz * 0.75 * Math.sin(i * 2.1), 0.03), V(rx * 0.55, ry * 0.3, rz * 0.45), 140 + i, GRANITE, MOSS, mossy, i * 2.7));
    a.block(x, z, Math.min(rx, rz) * 0.8);
  });
  add('granite:blocks', blocks, granite, rockMat);

  /* ------------------------------------------------------------------ the crag under the outlook */

  {
    // Behind the men the hill breaks off as bedded rock: ledges stepping down the
    // drop, held by the roots of the oak and of the spruce.
    const solid: THREE.BufferGeometry[] = [];
    const veiled: THREE.BufferGeometry[] = [];
    const rand = sequence(9610);
    const place = (x: number, z: number, lift: number, r: P3, seed: number, mossy: number) => {
      const p = onGround(x, z, lift);
      // whatever the painter could see arrives only once the visitor has moved off
      (inFrame(V(p.x, p.y + r[1], p.z), 0.04) || inFrame(p, 0.04) ? veiled : solid).push(
        outcrop(p, V(r[0], r[1], r[2]), seed, GRANITE, MOSS, mossy, (rand() - 0.5) * 0.9),
      );
    };
    for (let i = 0, x = -9.6; x < 7.4; i++, x += 0.75 + rand() * 0.45) {
      const f = 9.75 + 0.55 * (0.5 + 0.5 * Math.sin(x * 0.9 + 0.6)) + 0.25 * (0.5 + 0.5 * Math.sin(x * 2.3 + 2));
      // the lip, a second ledge and the foot of the crag
      place(x, -(f - 0.1 + rand() * 0.25), -0.12, [0.45 + rand() * 0.35, 0.2 + rand() * 0.2, 0.45 + rand() * 0.3], 600 + i, 0.75);
      place(x + 0.4, -(f + 0.7 + rand() * 0.4), -0.1, [0.6 + rand() * 0.4, 0.55 + rand() * 0.45, 0.6], 640 + i, 0.5);
      place(x - 0.2, -(f + 1.7 + rand() * 0.6), -0.1, [0.75 + rand() * 0.5, 0.8 + rand() * 0.6, 0.7], 680 + i, 0.35);
    }
    // low slabs and broken stone on the shoulder behind the men and about the oak's foot
    const scatter: Array<[number, number, number]> = [
      [-2.6, -8.3, 0.6], [-1.7, -9.0, 0.42], [-0.5, -8.7, 0.3], [0.6, -8.95, 0.38], [-3.6, -7.6, 0.45], [-4.5, -8.6, 0.7],
      [1.9, -9.1, 0.55], [3.1, -8.4, 0.5], [2.9, -6.6, 0.35], [4.3, -7.5, 0.6], [3.6, -5.2, 0.45], [-2.3, -6.4, 0.22],
    ];
    scatter.forEach(([x, z, r], i) => {
      place(x, z, r * 0.02, [r, r * 0.45, r * 0.8], 720 + i, 0.65);
      place(x + r * 0.8, z + r * 0.3, 0, [r * 0.45, r * 0.3, r * 0.4], 750 + i, 0.5);
    });
    // shelves of rock banked against the far side of the boulder and behind the oak
    place(3.3, -9.3, 0.15, [0.7, 0.55, 0.6], 781, 0.6);
    place(2.2, -9.45, -0.05, [0.55, 0.4, 0.5], 782, 0.7);
    const crag = a.group('crag');
    add('crag:rock', solid, crag, rockMat);
    add('crag:rock-veiled', veiled, crag, rockLate);
    // roots gripping the lip and running back over the shoulder
    const creepers: Array<[number, number, number, number, number]> = [
      // x, z, heading, length, radius
      [2.0, -7.9, 96, 2.3, 0.09], [1.9, -7.8, 128, 2.6, 0.1], [1.7, -7.5, 164, 2.2, 0.085], [1.8, -7.3, 190, 1.7, 0.06],
      [-3.0, -8.4, 72, 1.7, 0.075], [-2.6, -8.1, 118, 1.9, 0.065], [-5.0, -8.6, 84, 1.8, 0.08], [2.6, -8.0, 44, 2.0, 0.08],
    ];
    add(
      'crag:roots',
      creepers.map(([x, z, deg, len, r], i) => root(x, z, deg, len, r, 800 + i)),
      crag,
      late,
    );
  }

  /* ------------------------------------------------------------------ roots across the trails */

  add(
    'trail-roots',
    [
      root(-3.3, -1.0, -82, 1.7, 0.05, 400), // short root across the lateral trail
      root(-1.2, 3.45, 4, 2.5, 0.055, 401), // two across the return path
      root(1.3, 6.3, 176, 2.5, 0.055, 402),
    ],
    a.scene,
  );

  /* ------------------------------------------------------------------ forest floor */

  {
    const ground = (u: number, v: number): [number, number] => {
      const p = a.fromGround(u, v);
      return [p.x, p.z];
    };
    a.scene.add(
      floorSheet(a, brushed(earthy(), brush, 1.7, 'floor', view), [
        // the path as painted, from the painter's feet to the men
        { line: [[0.1, 0.4], ground(0.6, 0.93), ground(0.52, 0.8), ground(0.43, 0.72), ground(0.32, 0.685), [-0.9, -7.4]], half: 0.55 },
        { line: [[-0.5, 0.35], [-1.8, 0.6], [-4.2, -0.6], [-5.8, -2.6], [LEDGE[0], LEDGE[1] + 0.7]], half: 0.45 },
        { line: [[0.2, 2.4], [0.5, 5.0], [-0.2, 8.0], [0.3, 11.2]], half: 0.6 },
      ]),
    );
  }

  /* ------------------------------------------------------------------ grass */

  {
    const places: Array<{ p: THREE.Vector3; s: number; c: THREE.Color }> = [];
    const rand = sequence(1830);
    const ochre = C('#6a5222');
    const olive = C('#3a3d22');
    for (let i = 0; places.length < 260 && i < 6000; i++) {
      const x = -8.5 + rand() * 13.5;
      const z = -9.0 + rand() * 20.5;
      if (!bounded(x, z)) continue;
      // keep the three paths clear
      if (Math.abs(x) < 0.9 && z > -3.2) continue;
      if (x < -0.3 && x > -6.6 && Math.abs(z - (0.6 - 0.55 * Math.max(0, -x - 2))) < 0.7) continue;
      const p = onGround(x, z);
      // and leave the painter's view of the canvas to the painted grass
      if (inFrame(V(p.x, p.y + 0.3, p.z), 0.02)) continue;
      if (noise3(x * 0.6, 0, z * 0.6) < 0.38) continue;
      places.push({ p, s: 0.14 + rand() * 0.2, c: ochre.clone().lerp(olive, rand()).multiplyScalar(0.5 + rand() * 0.5) });
    }
    const grass = new THREE.InstancedMesh(tuft(), twoSided, places.length);
    grass.name = 'grass';
    grass.receiveShadow = true;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = V(0, 1, 0);
    places.forEach((g, i) => {
      q.setFromAxisAngle(up, rand() * Math.PI * 2);
      m.compose(g.p, q, V(g.s * 1.4, g.s, g.s * 1.4));
      grass.setMatrixAt(i, m);
      grass.setColorAt(i, g.c);
    });
    grass.instanceMatrix.needsUpdate = true;
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
    a.scene.add(grass);
  }

  /* ------------------------------------------------------------------ sky, far ridges, fir valley */

  {
    const beyond = a.group('beyond');
    beyond.add(skyDome(a, { fov: FOV, pitch: PITCH, horizon: HORIZON, radius: FAR * 0.98, moon: T.MOON, zones, soft, fade: FADE, id: 'moonwatchers', rect: [0.18, 0.2441667, 0.82, 0.755] }));
    beyond.add(valleyGround(a, 13.2, 60));
    beyond.add(valleyForest(a, 12.5, 56, 1150));
  }

  /**
   * The faces: card-players portrait heads, fetched only for this scene. Each sits behind the painted plane and
   * appears with the solids' dither, so it shows as the painted face leaves. Without a usable pack each man gets a
   * plain dusk head in the same place. Heads and stand-in materials are released when the scene is removed.
   */
  const placeFaces = async (list: Array<[FaceSite, THREE.Group]>): Promise<void> => {
    let pack: Portraits<CardPlayersVariant> | null = null;
    const owned: Array<{ dispose(): void }> = [];
    let gone = false;
    a.scene.addEventListener('removed', () => {
      gone = true;
      pack?.dispose();
      for (const o of owned) o.dispose();
    });
    try {
      const mod = await import('../../atelier/portrait');
      const p = await mod.loadPortraits('card-players');
      if (p.pack === 'card-players' && p.quality !== 'placeholder') pack = p;
      else {
        console.warn(`moonwatchers: portrait pack not usable (pack ${p.pack}, quality ${p.quality}); using plain stand-ins`);
        p.dispose();
      }
    } catch (e) {
      console.warn('moonwatchers: portrait heads unavailable, using plain stand-ins', e);
    }
    if (gone) {
      pack?.dispose();
      return;
    }
    const tinted = new Set<THREE.Material>();
    for (const [s, parent] of list) {
      if (pack) {
        const head = pack.add(parent, { name: `${s.name}:face`, variant: s.variant, center: s.centre, facing: s.facing, height: s.height, bow: s.bow });
        head.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = false;
          const mat = mesh.material as THREE.Material;
          if (tinted.has(mat)) return;
          tinted.add(mat);
          if ('color' in mat) (mat as THREE.MeshStandardMaterial).color.multiply(HEAD_TINT);
          fadeIn(mat, 'moonwatchers-face-appear');
        });
      } else {
        const mat = new THREE.MeshStandardMaterial({ color: '#4d4032', roughness: 1 });
        const geo = new THREE.SphereGeometry(1, 16, 12);
        owned.push(mat, geo);
        fadeIn(mat, 'moonwatchers-face-appear');
        const k = s.height / 0.23;
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = `${s.name}:face`;
        mesh.position.copy(s.centre);
        mesh.scale.set(0.05 * k, 0.062 * k, 0.056 * k);
        mesh.castShadow = false;
        parent.add(mesh);
      }
    }
  };
  await placeFaces([
    [tallFace, tall],
    [shortFace, short],
  ]);
}

let context: CoverView | null = null;

const atelier = makeAtelier({
  id: 'moonwatchers',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  // dusk: mauve overhead, peach afterglow at the horizon, brown haze below it
  sky: ['#6b6173', '#c8a08a', '#8a7263'],
  floor: ['#5a4a36', '#2c241a'],
  horizon: HORIZON,
  range: 14,
  depth: FAR,
  height,
  bounded,
  // the last light comes from the sky around the moon, ahead of the painter
  cast: [-0.1, 0.6, -1],
  build: async (a) => {
    context = { eye: a.eye.clone(), fov: FOV, pitch: PITCH, aspect: a.size.aspect };
    await build(a);
  },
});

/** The shared terrain is made after the scene is built: hand its near patch over to the modelled floor. */
export const createWorld: WorldFactory = async (scene) => {
  const world = await atelier(scene);
  const terrain = scene.getObjectByName('atelier:terrain') as THREE.Mesh | undefined;
  if (terrain && context) yieldGround(terrain.material as THREE.Material, context);
  context = null;
  return world;
};
