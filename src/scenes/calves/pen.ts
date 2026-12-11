import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { T, WOOD } from './traces';
import { blockLine, foot, groundDepth, mat, paintTube, rng, rockBack, stone, type Shop } from './util';

/**
 * Everything the painting shows that is not an animal: the felled-trunk pole with its dead
 * branches, the forked stakes and stump that carry it, the boulder it rests on, the brush
 * pile and corner posts, the rock pile and leaning poles of the left corner, the stone hut
 * with its doorway, the snag hung with a hoop and a jug, and the far range.
 */

const BARK = '#4a3a28';
const BARK_DARK = '#33281c';

/** Plain bark continuation from a painted stick's lower end down into the ground. */
function footing(a: AtelierContext, name: string, top: THREE.Vector3, r: number, lean: [number, number] = [0, 0], parent?: THREE.Object3D): void {
  const x = top.x + lean[0];
  const z = top.z + lean[1];
  a.limb(name, [top.x, top.y + 0.02, top.z], [x, a.ground(x, z) - 0.12, z], r, r * 1.08, BARK, parent);
  a.block(x, z, r);
}

export function buildPen(S: Shop): { hutDepth: number } {
  const a = S.a;

  /* ---------------- boulder and brush at the right end ---------------- */
  const boulderDepth = 7.25;
  const boulder = a.relief({ name: 'boulder', outline: T.boulder, depth: boulderDepth, thickness: 1.0, color: '#5e4638', shape: 'rounded', relief: 0.85 });
  rockBack(a, T.boulder, boulderDepth, 5, 0.62, ['#5c483c', '#6a5446', '#54433a'], 900);
  // lichened shoulders on the hidden far side, so the back is not one smooth dome
  {
    const c = a.pixel(0.79, 0.52, boulderDepth + 0.8);
    const R = rng(71);
    for (let i = 0; i < 5; i++) {
      const x = c.x - 0.9 + i * 0.45 + (R() - 0.5) * 0.2;
      const z = c.z - 0.3 - R() * 0.3;
      stone(a, x, z, [0.4 + R() * 0.22, 0.34 + R() * 0.3, 0.38 + R() * 0.2], i % 2 ? '#6a5147' : '#7b6252', 300 + i);
    }
  }
  const brushDepth = 6.05;
  const brush = a.relief({ name: 'brush-pile', outline: T.brush, depth: brushDepth, thickness: 0.7, color: '#2e231a', shape: 'foliage', relief: 0.4 });
  {
    // cut thorn stacked against the boulder: real sticks inside and behind the painted mass
    const R = rng(19);
    const base = a.pixel(0.965, 0.69, brushDepth + 0.3);
    for (let i = 0; i < 12; i++) {
      const x = base.x - 0.1 + R() * 0.6;
      const z = base.z - R() * 0.5;
      const g = a.ground(x, z);
      const h = 0.45 + R() * 0.4;
      a.limb('brush:stick', [x, g, z], [x + 0.05 + R() * 0.3, g + h, z - 0.2 + R() * 0.25], 0.016 + R() * 0.01, 0.006, i % 3 ? BARK_DARK : BARK, brush);
    }
  }

  /* ---------------- the long pole and its dead branches ---------------- */
  const fence = a.group('pole-fence');
  const pole = paintTube(S, 'pole', WOOD.pole, { sides: 12 });
  void fence;
  for (const k of ['twigUp1', 'twigUp1b', 'twigUp2', 'twigUp3', 'twigUp3b', 'twigUp4', 'limbLow', 'limbDown', 'limbAlong', 'stubUp', 'twigEar', 'splinter']) {
    paintTube(S, `pole:${k}`, WOOD[k], { sides: 6 });
  }
  paintTube(S, 'twig:right', WOOD.twigRight, { sides: 6 });
  paintTube(S, 'twig:right-up', WOOD.twigRightUp, { sides: 6 });
  // crossed forked stakes and the stump
  const stakeA = paintTube(S, 'stake:a', WOOD.stakeA);
  const stakeB = paintTube(S, 'stake:b', WOOD.stakeB);
  footing(a, 'stake:a:foot', stakeA.line[0], 0.042, [0.05, 0.12], fence);
  footing(a, 'stake:b:foot', stakeB.line[0], 0.042, [-0.12, 0.08], fence);
  const stump = paintTube(S, 'stump', WOOD.stump, { sides: 12 });
  footing(a, 'stump:foot', stump.line[0], 0.085, [0, 0], fence);
  const postR = paintTube(S, 'post:right', WOOD.postRight);
  footing(a, 'post:right:foot', postR.line[0], 0.058, [0, 0], fence);
  // the butt of the pole lies on a stone behind the rear-view calf
  {
    const p = pole.line[0];
    stone(a, p.x - 0.12, p.z - 0.16, [0.23, 0.3, 0.22], '#54433a', 41, true, 0, true);
    stone(a, p.x - 0.2, p.z - 0.5, [0.2, 0.13, 0.17], '#5e4a3e', 43, false, 0, true);
  }
  // nobody walks through the pole: block it up to the boulder
  for (let i = 0; i + 1 < pole.line.length; i += 3) {
    const p = pole.line[i];
    const q = pole.line[Math.min(pole.line.length - 1, i + 3)];
    blockLine(a, p.x, p.z, q.x, q.z, 0.1);
  }

  /* ---------------- left corner: post, leaning poles, rock pile ---------------- */
  const corner = a.group('left-corner');
  for (const k of ['rockL1', 'rockL2', 'rockL3'] as const) {
    const f = foot(T[k]);
    const depth = groundDepth(a, f[0], f[1]) + (k === 'rockL3' ? 0.32 : 0.12);
    corner.add(a.relief({ name: `rock:${k}`, outline: T[k], depth, thickness: k === 'rockL2' ? 0.26 : 0.4, color: k === 'rockL2' ? '#6f675a' : '#56443a', shape: 'rounded', relief: 0.8 }));
    rockBack(a, T[k], depth, 2, k === 'rockL2' ? 0.2 : 0.3, k === 'rockL2' ? ['#6a6256', '#5e574c'] : ['#56443a', '#62504a'], 940 + k.charCodeAt(5));
  }
  paintTube(S, 'post:left', WOOD.postLeft, { sides: 10 });
  for (const k of ['leanPole', 'leanLog', 'railDark', 'railLow', 'twigL1', 'twigL2']) paintTube(S, `left:${k}`, WOOD[k], { sides: 8 });
  {
    const p = a.pixel(0.125, 0.782, 4.92);
    a.block(p.x, p.z, 0.08);
    const l0 = a.pixel(0.0, 0.64, 4.55);
    const l1 = a.pixel(0.225, 0.428, 5.56);
    blockLine(a, l0.x, l0.z, l1.x, l1.z, 0.12);
  }
  // fallen branches on the earth
  paintTube(S, 'fallen-branch', WOOD.fallen, { sides: 7 });
  paintTube(S, 'fallen-branch:twig', WOOD.fallenTwig, { sides: 5 });
  paintTube(S, 'fallen-branch:left', WOOD.fallenLeft, { sides: 7 });

  /* ---------------- stone hut ---------------- */
  const hut = a.group('hut');
  const hutDepth = groundDepth(a, 0.2, 0.501);
  const wallL = a.relief({ name: 'hut:wall-left', outline: T.hutLeft, depth: hutDepth, thickness: 1.7, color: '#4a3b33', shape: 'hard', relief: 0.06 });
  const wallR = a.relief({ name: 'hut:wall-right', outline: T.hutRight, depth: hutDepth, thickness: 1.7, color: '#4e3f36', shape: 'hard', relief: 0.06 });
  const roof = a.relief({ name: 'hut:roof', outline: T.hutRoof, depth: hutDepth - 0.05, thickness: 1.85, color: '#3d3029', shape: 'hard', relief: 0.05, base: false });
  hut.add(wallL, wallR, roof);
  a.erase(T.hutDoor, 2);
  {
    // the doorway is a real opening: dark back wall and floor 1.5 m in, stones closing the back
    const dl = a.pixel(0.1, 0.47, hutDepth + 1.55);
    const dr = a.pixel(0.147, 0.47, hutDepth + 1.55);
    const top = a.pixel(0.125, 0.372, hutDepth + 1.55);
    const g = a.ground((dl.x + dr.x) / 2, dl.z);
    a.box('hut:back-wall', [(dl.x + dr.x) / 2, (g + top.y) / 2, dl.z - 0.12], [dr.x - dl.x + 0.3, top.y - g, 0.3], '#261b14', hut);
    const fl = a.pixel(0.1, 0.47, hutDepth + 0.1);
    const fr = a.pixel(0.147, 0.47, hutDepth + 0.1);
    a.box('hut:floor', [(fl.x + fr.x) / 2, g + 0.02, (fl.z + dl.z) / 2], [fr.x - fl.x + 0.3, 0.05, fl.z - dl.z], '#2a1f17', hut);
    const xl = a.pixel(0.02, 0.45, hutDepth + 1.8).x;
    const xr = a.pixel(0.225, 0.45, hutDepth + 1.8).x;
    const R = rng(88);
    for (let i = 0; i < 7; i++) {
      const x = xl + ((xr - xl) * i) / 6;
      stone(a, x, dl.z - 0.62 - R() * 0.15, [0.4 + R() * 0.15, 0.42 + R() * 0.2, 0.34], i % 2 ? '#5a473d' : '#6c564a', 500 + i, false);
    }
    a.rectBlock(xl - 0.4, dl.z - 0.6, xr + 0.4, -hutDepth + 0.05);
  }
  paintTube(S, 'hut:roof-pole', WOOD.hutPole, { depthBase: hutDepth });
  {
    // iron pot hanging from the roof pole, basket on the wall head
    const pot = a.pixel(0.1925, 0.345, hutDepth);
    a.erase([[0.182, 0.333], [0.204, 0.333], [0.204, 0.357], [0.182, 0.357]], 2);
    a.ellipsoid('hut:pot', [pot.x, pot.y, pot.z], [0.09, 0.085, 0.09], '#3a2c1a', hut);
    a.limb('hut:pot-bail', [pot.x, pot.y + 0.08, pot.z], [pot.x, pot.y + 0.24, pot.z], 0.008, 0.008, '#2c241c', hut);
    const basket = a.pixel(0.188, 0.377, hutDepth + 0.3);
    a.erase([[0.173, 0.366], [0.202, 0.366], [0.202, 0.386], [0.173, 0.386]], 2);
    a.ellipsoid('hut:basket', [basket.x, basket.y, basket.z], [0.15, 0.08, 0.15], '#6a5230', hut);
  }
  // snag with the hoop and the jug
  const snag = paintTube(S, 'snag', WOOD.snag, { depthBase: hutDepth, sides: 8 });
  footing(a, 'snag:foot', snag.line[0], 0.06, [0, 0], hut);
  for (const k of ['snagB1', 'snagB2', 'snagB3', 'snagB4']) paintTube(S, `snag:${k}`, WOOD[k], { depthBase: hutDepth, sides: 5 });
  {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.028, 6, 14), mat(a, '#6f6046'));
    hoop.name = 'snag:hoop';
    hoop.position.copy(a.pixel(0.0365, 0.386, hutDepth - 0.58));
    hoop.rotation.x = 0.5;
    hoop.castShadow = true;
    hut.add(hoop);
    a.erase([[0.024, 0.374], [0.05, 0.374], [0.05, 0.398], [0.024, 0.398]], 2);
    const jug = a.pixel(0.021, 0.412, hutDepth - 0.6);
    a.erase([[0.008, 0.398], [0.034, 0.398], [0.034, 0.427], [0.008, 0.427]], 2);
    a.ellipsoid('snag:jug', [jug.x, jug.y, jug.z], [0.11, 0.12, 0.11], '#6e6252', hut);
    a.limb('snag:jug-neck', [jug.x, jug.y + 0.08, jug.z], [jug.x, jug.y + 0.19, jug.z], 0.045, 0.035, '#62574a', hut);
  }

  /* ---------------- stray rock in the pasture, and the far range ---------------- */
  {
    const f = foot(T.rockMid);
    a.relief({ name: 'rock:pasture', outline: T.rockMid, depth: groundDepth(a, f[0], f[1]) + 0.3, thickness: 1.2, color: '#6a5048', shape: 'rounded', relief: 0.45 });
  }
  const range = a.relief({ name: 'far-range', outline: T.mountains, depth: 150, thickness: 26, color: '#a3948c', shape: 'hard', relief: 0.1, base: false });
  a.mark('peak', range, a.pixel(0.524405, 0.143704, 150));

  return { hutDepth };
}
