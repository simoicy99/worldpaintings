import * as THREE from 'three';
import { makeAtelier, type AtelierContext } from '../../atelier';
import { bounded, EYE, FOV, height, LOOKOUT, PITCH, STAIR_DIR, STAIR_LENGTH, trackBack } from './ground';
import * as T from './trace';
import { C, noise3, Sculpt, seeded, V, type Leafage, type P3 } from './wood';

/**
 * Frederic Edwin Church, Heart of the Andes (1859).
 *
 * The painter stands on a ledge of a hillside track and looks slightly upward
 * across a gorge. The ground falls away in front: the track drops to the left
 * past a broken ivy-clad trunk toward a wayside cross 60 m off, the pool lies
 * 15 m below, the cascade pours over a rock step 86 m away, and the right
 * bank carries tall pale-stemmed trees over an undercut root bank. Mountains
 * and the snow summit stand a kilometre and more beyond.
 *
 * Painted objects are traced on the museum image (trace.ts) and stand at their
 * own distances on terrain shaped column by column from the same image
 * (ground.ts). What the canvas cannot show is modelled here: the far sides of
 * the crowns and their boughs, roots, the cross and its pilgrims in the round,
 * the slope below the frame, a rock lookout with a stair on the right of the
 * ledge, and the forest track behind.
 */

const BARK = C('#6e5638');
const BARK_DARK = C('#45341f');
const BARK_PALE = C('#b3a685');
const MOSS = C('#5a6226');
const LEAF = C('#6c7a30');
const LEAF_SUN = C('#a3a640');
const LEAF_DARK = C('#3b4a20');
const FERN = C('#6f7d2c');
const FERN_DARK = C('#34401a');
const STONE = C('#6c5f4c');
const STONE_WARM = C('#8a744f');
const TRACK = '#b9a577';

/*
 * Leafage pigments, read off the museum canvas: Church's forest is warm (umber shade, olive body,
 * gold where the sun catches a spray), never black, and veils toward a pale blue-grey with distance.
 */
const SUN = new THREE.Vector3(-0.55, 0.7, 0.4).normalize();
const HAZE = C('#9aa6a4');
type Tone = Omit<Leafage, 'haze' | 'mist'>;
const LEAFAGE: Tone = { light: C('#a99a2c'), mid: C('#626221'), shade: C('#3d3312'), accent: C('#d6b543'), cool: C('#55685a') };
const SUNLEAF: Tone = { light: C('#bba634'), mid: C('#747126'), shade: C('#463b14'), accent: C('#e0c252'), cool: C('#5f7062') };
const MOSSLEAF: Tone = { light: C('#9a8c34'), mid: C('#6b6524'), shade: C('#3d3613'), accent: C('#c8ad4c'), cool: C('#56665a') };

/** aerial perspective: how far a crown at p is veiled toward the haze, by its distance from the painter */
const mistAt = (p: THREE.Vector3): number => Math.min(0.55, Math.max(0, (Math.hypot(p.x, p.z) - 6) / 150) + Math.max(0, (p.y - 8) / 120) * 0.2);

/**
 * Crowns are built in two parts: a small dark-olive core (so a crown is not see-through at its
 * heart) and the broken shell of leaf dabs around it that makes the silhouette and the light.
 */
class Crowns {
  private readonly core = new Sculpt();
  private readonly cards = new Sculpt();

  add(c: THREE.Vector3, radii: P3, seed: number, tone: Tone = LEAFAGE, density = 1): void {
    const mist = mistAt(c);
    const lit = tone.mid.clone().lerp(tone.shade, 0.25).lerp(HAZE, mist * 0.9);
    const dark = tone.shade.clone().lerp(HAZE, mist * 0.9);
    this.core.mass(c, [radii[0] * 0.4, radii[1] * 0.32, radii[2] * 0.4], lit, dark, seed, 0.45, 1);
    this.cards.foliage(c, radii, { ...tone, haze: HAZE, mist }, seed, SUN, density);
  }

  build(name: string, material: THREE.Material, parent: THREE.Object3D): void {
    this.core.build(`${name}:core`, material, parent);
    this.cards.build(name, material, parent);
  }
}

const GROUNDED = new Set(['snag', 'left-undergrowth', 'left-understory', 'blue-shrub', 'broad-leaves', 'bank-stump']);

function build(a: AtelierContext): void {
  const paint = a.material('#ffffff');
  paint.vertexColors = true;
  const blade = a.material('#ffffff');
  blade.vertexColors = true;
  blade.side = THREE.DoubleSide;

  const P = (u: number, v: number, depth: number): THREE.Vector3 => a.pixel(u, v, depth);
  const relief = (t: T.Trace): THREE.Group =>
    a.relief({ name: t.name, outline: t.outline, depth: t.depth, thickness: t.thickness, color: t.color, shape: t.shape, base: GROUNDED.has(t.name) });
  const onGround = (x: number, z: number, lift = 0): THREE.Vector3 => V(x, a.ground(x, z) + lift, z);

  /** foliage masses inside a traced crown, behind its painted face */
  const crownBack = (s: Crowns, t: T.Trace, spots: Array<[number, number, number]>, tone: Tone = LEAFAGE): void => {
    spots.forEach(([u, v, r], i) => {
      const c = P(u, v, t.depth + t.thickness * 0.5 + r * 0.45);
      s.add(c, [r * 0.9, r * 0.75, r], Math.round(t.depth * 10) + i * 37, tone);
    });
  };

  /* ================= far: snow summit, ridge, spur ================= */

  const snow = relief(T.SNOW);
  a.mark('snow', snow, P(0.182143, 0.193231, T.SNOW.depth - 20));
  const ridge = relief(T.RIDGE);
  a.mark('high-ridge', ridge, P(0.644643, 0.138646, T.RIDGE.depth - 20));

  /* ================= village on the plain ================= */
  {
    a.erase([[0.376, 0.645], [0.4135, 0.645], [0.4135, 0.634], [0.4215, 0.634], [0.422, 0.659], [0.376, 0.659]], 3);
    const g = a.group('village');
    const church = a.fromGround(0.4175, 0.657);
    const m = (-church.z * 2 * Math.tan((FOV * Math.PI) / 360)) / 916; // metres per source pixel there
    const yaw = Math.atan2(church.x, -church.z);
    g.position.copy(church);
    g.rotation.y = -yaw;
    const wall = '#e4dcc8';
    const roof = '#8c5a3c';
    a.box('church-nave', [0, 5 * m, -4 * m], [9 * m, 10 * m, 16 * m], wall, g);
    a.box('church-nave-roof', [0, 11 * m, -4 * m], [10 * m, 2.4 * m, 17 * m], roof, g);
    a.box('church-tower', [-1 * m, 9.5 * m, 5 * m], [6 * m, 19 * m, 6 * m], wall, g);
    a.box('church-belfry', [-1 * m, 20 * m, 5 * m], [4.4 * m, 3 * m, 4.4 * m], '#cfc6ae', g);
    a.limb('church-spire', [-1 * m, 21.5 * m, 5 * m], [-1 * m, 26 * m, 5 * m], 2.6 * m, 0.2 * m, roof, g);
    const houses: Array<[number, number, number]> = [[-52, 10, 16], [-34, 2, 20], [-18, 6, 14], [16, -6, 12]];
    houses.forEach(([dx, dz, w], i) => {
      a.box(`house-${i + 1}`, [dx * m, 3.2 * m, dz * m], [w * m, 6.4 * m, 8 * m], wall, g);
      a.box(`house-${i + 1}-roof`, [dx * m, 7.4 * m, dz * m], [(w + 1.5) * m, 2.2 * m, 9.5 * m], roof, g);
    });
  }

  /* ================= left bank: forest tree, understory, snag, quetzal ================= */
  {
    const crown = relief(T.LEFT_CROWN);
    const under = relief(T.LEFT_UNDERSTORY);
    const wood = new Sculpt();
    const leaves = new Crowns();
    // main trunk rises behind the understory into the crown
    const foot = a.fromGround(0.052, 0.762);
    const d = -foot.z;
    wood.limb([foot.clone().setY(foot.y - 0.4), P(0.054, 0.66, d + 0.4), P(0.06, 0.56, d + 1.6), P(0.064, 0.47, d + 2.6)], 0.55, 0.3, BARK, MOSS, 10);
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 + 0.4;
      const r = 1.5 + (i % 2) * 0.6;
      wood.limb(
        [foot.clone().add(V(Math.cos(ang) * 0.3, 1.1, Math.sin(ang) * 0.3)), foot.clone().add(V(Math.cos(ang) * 0.9, 0.35, Math.sin(ang) * 0.9)), onGround(foot.x + Math.cos(ang) * r, foot.z + Math.sin(ang) * r, -0.1)],
        0.24, 0.05, BARK, MOSS, 6,
      );
    }
    const fork = P(0.06, 0.56, d + 1.6);
    const boughs: Array<[number, number, number]> = [[0.03, 0.44, 34.5], [0.085, 0.47, 35], [0.115, 0.53, 35.5], [0.02, 0.54, 34.5], [0.07, 0.42, 36.5]];
    boughs.forEach(([u, v, dd]) => wood.limb([fork, P((u + 0.06) / 2, (v + 0.6) / 2, dd - 0.6), P(u, v, dd)], 0.2, 0.05, BARK, BARK_DARK, 6));
    crownBack(leaves, T.LEFT_CROWN, [[0.035, 0.47, 1.8], [0.075, 0.5, 1.9], [0.105, 0.55, 1.1], [0.03, 0.56, 2], [0.06, 0.45, 1.3]]);
    // a slighter stem carries the understory mass
    const foot2 = a.fromGround(0.03, 0.8);
    wood.limb([foot2.clone().setY(foot2.y - 0.3), P(0.034, 0.72, T.LEFT_UNDERSTORY.depth + 0.6), P(0.045, 0.65, T.LEFT_UNDERSTORY.depth + 1)], 0.22, 0.1, BARK_DARK, MOSS, 7);
    crownBack(leaves, T.LEFT_UNDERSTORY, [[0.03, 0.7, 1.3], [0.065, 0.71, 1.0], [0.05, 0.66, 0.9]]);
    wood.build('left-tree:wood', paint, crown);
    leaves.build('left-tree:crown-back', paint, crown);
    void under;
  }
  relief(T.UNDERGROWTH);
  {
    const snag = relief(T.SNAG);
    const wood = new Sculpt();
    const base = a.fromGround(0.0665, 0.936);
    for (let i = 0; i < 3; i++) {
      // short roots on the far side, where the painter cannot see them
      const dx = (i - 1) * 0.3;
      wood.limb([base.clone().add(V(dx * 0.3, 0.3, -0.12)), base.clone().add(V(dx * 0.7, 0.1, -0.35)), onGround(base.x + dx, base.z - 0.6, -0.05)], 0.07, 0.02, BARK, MOSS, 6);
    }
    // the dark broken twin behind it
    const twin = a.fromGround(0.0855, 0.8);
    wood.limb([twin.clone().setY(twin.y - 0.2), P(0.0858, 0.75, -twin.z), P(0.0852, 0.702, -twin.z)], 0.13, 0.09, BARK_DARK, MOSS, 7);
    wood.build('snag:roots', paint, snag);
    // ivy on the far side of the trunk
    const ivy = new Sculpt();
    for (let i = 0; i < 14; i++) {
      const c = P(0.0705 + 0.003 * Math.sin(i * 2.1), 0.92 - i * 0.02, T.SNAG.depth + 0.2 + 0.03 * Math.cos(i * 1.3));
      ivy.mass(c, [0.11, 0.13, 0.07], LEAF_SUN, LEAF_DARK, 40 + i, 0.45, 2);
    }
    ivy.build('snag:ivy', paint, snag);

    // perch twigs and the quetzal, erased from the paint and rebuilt
    a.erase([[0.1145, 0.888], [0.1225, 0.888], [0.131, 0.925], [0.137, 0.985], [0.1305, 0.996], [0.121, 0.972], [0.1155, 0.93]], 3);
    const perch = a.group('quetzal-perch');
    const D = 19;
    const twigs = new Sculpt();
    const pale = C('#c0b08a');
    twigs.limb([P(0.1268, 1.02, D), P(0.1255, 0.965, D), P(0.1225, 0.935, D), P(0.1205, 0.915, D), P(0.1185, 0.891, D)], 0.022, 0.008, pale, BARK, 5);
    twigs.limb([P(0.1225, 0.935, D), P(0.1262, 0.938, D - 0.02), P(0.131, 0.928, D - 0.03)], 0.012, 0.005, pale, BARK, 5);
    twigs.limb([P(0.1205, 0.915, D), P(0.117, 0.912, D + 0.05), P(0.1135, 0.903, D + 0.1)], 0.011, 0.005, pale, BARK, 5);
    twigs.build('quetzal-perch:twigs', paint, perch);
    const bird = new THREE.Group();
    bird.name = 'quetzal';
    bird.position.copy(P(0.127, 0.9335, D - 0.04));
    perch.add(bird);
    const green = '#1f7f52';
    a.ellipsoid('quetzal-body', [0, 0.05, 0], [0.055, 0.085, 0.06], green, bird);
    a.ellipsoid('quetzal-breast', [0.005, 0.02, 0.03], [0.045, 0.06, 0.04], '#b02a20', bird);
    a.ellipsoid('quetzal-head', [-0.005, 0.15, 0.015], [0.04, 0.04, 0.042], '#2a9a5c', bird);
    a.limb('quetzal-beak', [-0.02, 0.15, 0.05], [-0.04, 0.145, 0.085], 0.01, 0.003, '#d8c04a', bird);
    a.limb('quetzal-tail-1', [0.01, -0.02, -0.02], [0.075, -0.62, -0.05], 0.02, 0.006, green, bird);
    a.limb('quetzal-tail-2', [0.0, -0.02, -0.02], [0.05, -0.5, -0.02], 0.018, 0.006, '#2a9a5c', bird);
    a.limb('quetzal-wing', [0.03, 0.11, -0.02], [0.035, -0.06, -0.05], 0.035, 0.012, '#176a44', bird);
  }

  /* ================= cross knoll ================= */
  {
    const clump = relief(T.CLUMP);
    const small = relief(T.CLUMP_SMALL);
    const wood = new Sculpt();
    const leaves = new Crowns();
    const f1 = a.fromGround(0.262, 0.7635);
    wood.limb([f1.clone().setY(f1.y - 0.5), P(0.262, 0.7, T.CLUMP.depth + 0.5), P(0.256, 0.6, T.CLUMP.depth + 1), P(0.25, 0.52, T.CLUMP.depth + 1.5)], 0.6, 0.25, BARK_PALE, BARK, 8);
    wood.limb([P(0.262, 0.7, T.CLUMP.depth + 0.5), P(0.28, 0.64, T.CLUMP.depth + 3), P(0.295, 0.6, T.CLUMP.depth + 4)], 0.3, 0.1, BARK, BARK_DARK, 6);
    wood.limb([P(0.256, 0.6, T.CLUMP.depth + 1), P(0.235, 0.56, T.CLUMP.depth + 3), P(0.225, 0.52, T.CLUMP.depth + 4)], 0.25, 0.08, BARK, BARK_DARK, 6);
    crownBack(leaves, T.CLUMP, [[0.25, 0.53, 4], [0.275, 0.6, 3.4], [0.25, 0.63, 3], [0.28, 0.69, 3], [0.26, 0.71, 3.2]]);
    const f2 = a.fromGround(0.197, 0.672);
    wood.limb([f2.clone().setY(f2.y - 0.5), P(0.197, 0.63, T.CLUMP_SMALL.depth + 0.4), P(0.195, 0.57, T.CLUMP_SMALL.depth + 1)], 0.4, 0.15, BARK, BARK_DARK, 7);
    crownBack(leaves, T.CLUMP_SMALL, [[0.195, 0.57, 1.8], [0.197, 0.62, 1.7]]);
    wood.build('clump:wood', paint, clump);
    leaves.build('clump:crown-back', paint, clump);
    void small;

    const tree = relief(T.CROSS_TREE);
    const w2 = new Sculpt();
    const l2 = new Crowns();
    const f3 = a.fromGround(0.372, 0.893);
    w2.limb([f3.clone().setY(f3.y - 0.4), P(0.371, 0.86, T.CROSS_TREE.depth + 0.3), P(0.368, 0.82, T.CROSS_TREE.depth + 0.8)], 0.28, 0.12, BARK, MOSS, 7);
    w2.limb([P(0.371, 0.86, T.CROSS_TREE.depth + 0.3), P(0.39, 0.83, T.CROSS_TREE.depth + 1.2)], 0.12, 0.05, BARK, BARK_DARK, 6);
    w2.limb([P(0.371, 0.86, T.CROSS_TREE.depth + 0.3), P(0.35, 0.82, T.CROSS_TREE.depth + 1.4)], 0.12, 0.05, BARK, BARK_DARK, 6);
    crownBack(l2, T.CROSS_TREE, [[0.355, 0.825, 1.5], [0.385, 0.83, 1.5], [0.37, 0.805, 0.95]]);
    w2.build('bluff-tree:wood', paint, tree);
    l2.build('bluff-tree:crown-back', paint, tree);
    const bluff = relief(T.BLUFF_ROCK);
    // broken rock behind the painted face, so the outcrop is not a smooth shell from the side
    const br = new Sculpt();
    br.rock(P(0.36, 0.955, T.BLUFF_ROCK.depth + 2.4), [1.1, 1.3, 1.0], STONE_WARM, MOSS, 61, 0.5);
    br.rock(P(0.352, 0.975, T.BLUFF_ROCK.depth + 3.4), [0.9, 0.9, 0.9], STONE, MOSS, 62, 0.6);
    br.rock(P(0.366, 0.965, T.BLUFF_ROCK.depth + 3.2), [0.7, 0.7, 0.7], STONE_WARM, MOSS, 63, 0.7);
    br.build('bluff-rock:back', paint, bluff);
  }
  {
    // the wayside cross: timber on a stone footing, garlanded, with two pilgrims
    a.erase(T.CROSS_ERASE, 3);
    a.erase(T.PILGRIMS_ERASE, 3);
    const foot = a.fromGround(0.312, 0.8325);
    const D = -foot.z;
    const yaw = Math.atan2(foot.x, foot.z); // face the painter
    const cross = a.group('wayside-cross');
    cross.position.copy(foot);
    cross.rotation.y = yaw + Math.PI;
    const topY = P(0.312, 0.7875, D).y - foot.y;
    const barY = P(0.312, 0.7953, D).y - foot.y;
    const barHalf = (P(0.3167, 0.795, D).x - P(0.3073, 0.795, D).x) / 2;
    const timber = '#e2dcc6';
    a.box('cross-post', [0, topY / 2, 0], [0.12, topY, 0.1], timber, cross);
    a.box('cross-bar', [0, barY, 0.005], [barHalf * 2, 0.11, 0.09], timber, cross);
    a.box('cross-cap', [0, topY + 0.015, 0], [0.16, 0.03, 0.14], '#cfc8b0', cross);
    const footing = new Sculpt();
    const rnd = seeded(71);
    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2;
      const r = 0.26 + rnd() * 0.12;
      footing.rock([Math.cos(ang) * r, 0.08 + rnd() * 0.06, Math.sin(ang) * r], [0.2, 0.15 + rnd() * 0.08, 0.18], STONE_WARM, MOSS, 80 + i, 0.5);
    }
    footing.rock([0, 0.16, 0], [0.24, 0.2, 0.24], STONE, MOSS, 90, 0.3);
    footing.build('cross-footing', paint, cross);
    // garland wound on the post and hung from the bar, offerings at the foot
    const flowers = ['#e8d86a', '#d9728a', '#f0ead2', '#7fa04a'];
    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      const ang = t * Math.PI * 3.2;
      a.ellipsoid(`garland-${i + 1}`, [Math.cos(ang) * 0.085, 0.32 + t * (barY - 0.4), Math.sin(ang) * 0.075], [0.04, 0.035, 0.04], flowers[i % 4], cross);
    }
    for (let i = 0; i < 9; i++) {
      const t = i / 8 - 0.5;
      a.ellipsoid(`bar-garland-${i + 1}`, [t * barHalf * 1.9, barY - 0.07 - 0.1 * Math.cos(t * Math.PI), 0.06], [0.04, 0.035, 0.035], flowers[(i + 1) % 4], cross);
    }
    for (let i = 0; i < 6; i++) a.ellipsoid(`offering-${i + 1}`, [-0.5 + i * 0.07 + 0.1 * Math.sin(i * 2.2), 0.07, 0.34 + 0.08 * Math.cos(i * 1.7)], [0.07, 0.05, 0.06], flowers[i % 4], cross);
    a.mark('cross', cross, P(0.307143, 0.824236, D - 0.3));

    // pilgrims: a child standing in a red poncho, a woman seated in blue and white
    const kidFoot = a.fromGround(0.293, 0.8395);
    const kid = a.group('pilgrim-child');
    kid.position.copy(kidFoot);
    kid.rotation.y = yaw + Math.PI - 0.5;
    const kh = P(0.293, 0.8115, -kidFoot.z).y - kidFoot.y; // standing height from the paint
    const skin = '#b07a52';
    a.limb('child-leg-l', [-0.06, 0, 0], [-0.055, kh * 0.45, 0], 0.045, 0.055, '#e6e0d0', kid);
    a.limb('child-leg-r', [0.06, 0, 0.02], [0.055, kh * 0.45, 0], 0.045, 0.055, '#e6e0d0', kid);
    a.limb('child-poncho', [0, kh * 0.4, 0], [0, kh * 0.8, 0], 0.2, 0.09, '#b3261e', kid);
    a.ellipsoid('child-shoulders', [0, kh * 0.74, 0], [0.15, 0.07, 0.1], '#a3221b', kid);
    a.limb('child-arm-l', [-0.14, kh * 0.72, 0], [-0.2, kh * 0.48, 0.05], 0.035, 0.03, '#b3261e', kid);
    a.limb('child-arm-r', [0.14, kh * 0.72, 0], [0.17, kh * 0.5, 0.1], 0.035, 0.03, '#b3261e', kid);
    a.ellipsoid('child-head', [0, kh * 0.88, 0.01], [0.075, 0.085, 0.08], skin, kid);
    a.ellipsoid('child-hat-brim', [0, kh * 0.95, 0], [0.15, 0.015, 0.15], '#3a2c20', kid);
    a.ellipsoid('child-hat-crown', [0, kh * 0.985, 0], [0.075, 0.05, 0.075], '#3a2c20', kid);

    const sitAt = a.fromGround(0.2985, 0.8405);
    const woman = a.group('pilgrim-woman');
    woman.position.copy(sitAt);
    woman.rotation.y = yaw + Math.PI + 0.9;
    a.ellipsoid('woman-skirt', [0, 0.17, 0.1], [0.3, 0.18, 0.36], '#3f5f8f', woman);
    a.limb('woman-torso', [0, 0.25, 0], [0, 0.66, 0.03], 0.15, 0.12, '#e8e2d2', woman);
    a.ellipsoid('woman-shawl', [0, 0.62, 0], [0.19, 0.09, 0.14], '#8a3a2a', woman);
    a.limb('woman-arm-l', [-0.17, 0.62, 0.02], [-0.1, 0.36, 0.26], 0.04, 0.035, '#e8e2d2', woman);
    a.limb('woman-arm-r', [0.17, 0.62, 0.02], [0.08, 0.38, 0.28], 0.04, 0.035, '#e8e2d2', woman);
    a.ellipsoid('woman-hands', [0, 0.36, 0.28], [0.07, 0.04, 0.05], skin, woman);
    a.ellipsoid('woman-head', [0, 0.8, 0.03], [0.085, 0.1, 0.09], skin, woman);
    a.ellipsoid('woman-hair', [0, 0.82, -0.02], [0.09, 0.1, 0.085], '#1f1712', woman);
    a.limb('woman-braid', [0, 0.78, -0.08], [0.02, 0.5, -0.12], 0.025, 0.015, '#1f1712', woman);
  }

  /* ================= pool: dark tree, far cliffs, cascade ================= */
  {
    const trunk = relief(T.DARK_TRUNK);
    const pads = T.DARK_PADS.map(relief);
    const wood = new Sculpt();
    const D = T.DARK_TRUNK.depth;
    const low = P(0.5, 1.0, D);
    const root = onGround(low.x + 0.4, low.z, -0.3);
    wood.limb([root, V(low.x + 0.15, (root.y + low.y) / 2, low.z), low, P(0.497, 0.94, D + 0.12)], 0.22, 0.14, BARK_DARK, BARK, 8);
    for (let i = 0; i < 4; i++) {
      const ang = 0.6 + i * 1.6;
      wood.limb([root.clone().add(V(0, 0.6, 0)), onGround(root.x + Math.cos(ang) * 1.3, root.z + Math.sin(ang) * 1.3, -0.1)], 0.1, 0.03, BARK_DARK, BARK, 6);
    }
    const fork = P(0.4965, 0.9, D + 0.1);
    // limbs into each pad, and the bare branches that show across the gaps between them
    wood.limb([fork, P(0.498, 0.87, D + 0.5), P(0.5, 0.845, D + 0.9)], 0.1, 0.04, BARK_DARK, BARK_DARK, 6);
    wood.limb([fork, P(0.485, 0.875, D + 0.4), P(0.475, 0.85, D + 0.8)], 0.07, 0.03, BARK_DARK, BARK_DARK, 6);
    wood.limb([fork, P(0.512, 0.893, D - 0.1), P(0.53, 0.9, T.DARK_PADS[1].depth + 0.3), P(0.545, 0.902, T.DARK_PADS[1].depth + 0.4)], 0.06, 0.02, BARK_DARK, BARK_DARK, 6);
    wood.limb([P(0.499, 0.94, D + 0.1), P(0.482, 0.925, T.DARK_PADS[3].depth), P(0.462, 0.92, T.DARK_PADS[3].depth + 0.3)], 0.06, 0.02, BARK_DARK, BARK_DARK, 6);
    wood.limb([P(0.503, 0.965, D), P(0.515, 0.975, T.DARK_PADS[2].depth + 0.2), P(0.535, 0.972, T.DARK_PADS[2].depth + 0.3)], 0.06, 0.02, BARK_DARK, BARK_DARK, 6);
    wood.build('pool-tree:wood', paint, trunk);
    void pads;
  }
  relief(T.FAR_CLIFFS);
  {
    const falls = relief(T.FALLS);
    a.mark('falls', falls, P(0.611905, 0.754367, T.FALLS.depth));
    const rockR = relief(T.FALLS_ROCK);
    // the rock step the water pours over, behind the sheet, and the lip ledges at both ends
    const rocks = new Sculpt();
    const D = T.FALLS.depth;
    for (let i = 0; i < 6; i++) {
      const u = 0.578 + i * 0.008;
      rocks.rock(P(u, 0.8, D + 2.2), [1.2, 2.6, 1.6], STONE, MOSS, 120 + i, 0.2);
      rocks.rock(P(u + 0.004, 0.765, D + 2.8), [1.1, 0.7, 1.5], STONE_WARM, MOSS, 130 + i, 0.5);
    }
    rocks.build('cascade:step', paint, falls);
    void rockR;
  }

  /* ================= right bank ================= */
  {
    relief(T.RIGHT_CLIFF);
    const roots = relief(T.ROOTS);
    const pale = relief(T.PALE_TRUNK);
    a.mark('right-trunk', pale, P(0.772619, 0.760917, T.PALE_TRUNK.depth - 0.25));
    relief(T.BROWN_TRUNK);
    relief(T.MOSSY_TRUNK);
    relief(T.LEANING_TRUNK);
    relief(T.SHADE_TRUNK);
    const canopy = T.CANOPY.map(relief);
    relief(T.THICKET);
    const [cLeft, cTop, cMossy, cUnder] = T.CANOPY;

    const wood = new Sculpt();
    const D = T.PALE_TRUNK.depth;
    // Each painted stem ends where it enters foliage. From there a short limb runs straight
    // away along the painter's ray (so the stem tip hides it) and the boughs spread inside the crown.
    const hop = (u: number, v: number, d0: number, d1: number): void => wood.limb([P(u, v, d0), P(u, v, d1)], 0.13, 0.13, BARK, BARK_DARK, 6);
    const dl = cLeft.depth;
    const dt = cTop.depth;
    const du = cUnder.depth;
    hop(0.7285, 0.355, D + 0.3, dl + 1);
    wood.limb([P(0.7285, 0.355, dl + 1), P(0.71, 0.345, dl + 1.5), P(0.69, 0.35, dl + 2.5), P(0.668, 0.375, dl + 3)], 0.14, 0.05, BARK_PALE, BARK, 6);
    wood.limb([P(0.71, 0.345, dl + 1.5), P(0.705, 0.31, dl + 3), P(0.71, 0.285, dl + 3.5)], 0.1, 0.04, BARK_PALE, BARK, 6);
    hop(0.779, 0.355, D + 0.3, dt + 1);
    wood.limb([P(0.779, 0.355, dt + 1), P(0.785, 0.32, dt + 1.5), P(0.8, 0.28, dt + 2.5), P(0.815, 0.24, dt + 3)], 0.14, 0.05, BARK_PALE, BARK, 6);
    wood.limb([P(0.785, 0.32, dt + 1.5), P(0.82, 0.33, dt + 3), P(0.845, 0.31, dt + 4)], 0.1, 0.04, BARK_PALE, BARK, 6);
    hop(0.7275, 0.478, T.MOSSY_TRUNK.depth + 0.3, dl + 1);
    wood.limb([P(0.7275, 0.478, dl + 1), P(0.71, 0.44, dl + 2), P(0.685, 0.42, dl + 3)], 0.14, 0.05, BARK, MOSS, 6);
    hop(0.772, 0.448, T.BROWN_TRUNK.depth + 0.3, dt + 1);
    wood.limb([P(0.772, 0.448, dt + 1), P(0.775, 0.42, dt + 1.5), P(0.79, 0.39, dt + 2.5)], 0.14, 0.05, BARK, BARK_DARK, 6);
    hop(0.853, 0.468, T.LEANING_TRUNK.depth + 0.3, du + 1);
    wood.limb([P(0.853, 0.468, du + 1), P(0.85, 0.44, du + 1.5), P(0.835, 0.43, du + 2.5)], 0.14, 0.05, BARK_PALE, BARK, 6);
    hop(0.8775, 0.448, T.SHADE_TRUNK.depth + 0.3, du + 1);
    wood.limb([P(0.8775, 0.448, du + 1), P(0.87, 0.42, du + 2), P(0.86, 0.41, du + 3)], 0.14, 0.05, BARK_DARK, BARK, 6);
    // root flares on the bank top, behind the painted trunks
    const b0 = a.fromGround(0.766, 0.7645);
    for (let i = 0; i < 6; i++) {
      const ang = Math.PI + (i / 5) * Math.PI; // the half circle away from the painter
      const r = 2 + (i % 2) * 1.2;
      wood.limb([b0.clone().add(V(Math.cos(ang) * 0.3, 1.4, -0.5)), b0.clone().add(V(Math.cos(ang) * r * 0.5, 0.4, Math.sin(ang) * r * 0.5 - 0.5)), onGround(b0.x + Math.cos(ang) * r, b0.z + Math.sin(ang) * r - 0.5, -0.1)], 0.3, 0.06, BARK, MOSS, 6);
    }
    wood.build('right-bank:boughs', paint, pale);

    // roots hanging through and below the undercut bank
    const hang = new Sculpt();
    const rootC = C('#4a2f1c');
    const rr = seeded(7);
    for (let i = 0; i < 9; i++) {
      const u = 0.708 + i * 0.009;
      const d0 = T.ROOTS.depth + 0.5 + rr() * 0.5;
      const v1 = 0.825 + rr() * 0.012;
      hang.limb([P(u + 0.004, 0.795, d0 + 0.4), P(u, 0.812, d0), P(u + (rr() - 0.5) * 0.006, v1, d0 + 0.2), P(u + (rr() - 0.5) * 0.008, v1 + 0.012, d0 + 0.5)], 0.09, 0.02, rootC, BARK_DARK, 5);
    }
    hang.limb([P(0.703, 0.805, T.ROOTS.depth + 0.6), P(0.72, 0.82, T.ROOTS.depth + 0.3), P(0.745, 0.815, T.ROOTS.depth + 0.5), P(0.775, 0.82, T.ROOTS.depth + 0.7)], 0.12, 0.06, rootC, BARK_DARK, 6);
    hang.build('root-mass:roots', paint, roots);

    const leaves = new Crowns();
    crownBack(leaves, cLeft, [[0.675, 0.38, 2.4], [0.7, 0.33, 2.8], [0.69, 0.44, 2.4], [0.715, 0.4, 2.6], [0.715, 0.3, 2.2]]);
    crownBack(leaves, cTop, [[0.775, 0.25, 2.6], [0.81, 0.24, 3], [0.845, 0.27, 2.4], [0.8, 0.33, 4], [0.82, 0.36, 2.4], [0.775, 0.37, 2]]);
    crownBack(leaves, cUnder, [[0.82, 0.48, 2.8], [0.86, 0.46, 2.8], [0.875, 0.5, 2]], SUNLEAF);
    leaves.build('right-bank:crown-back', paint, canopy[0]);

    // the great moss-hung tree at the right edge: trunk just outside the frame, lianas inside its crown
    const mossy = new Sculpt();
    const md = cMossy.depth + 1.5;
    const mfoot = a.fromGround(1.035, 0.7);
    mossy.limb([mfoot.clone().setY(mfoot.y - 0.5), P(1.035, 0.55, md), P(1.03, 0.4, md), P(1.02, 0.27, md + 0.5), P(1.0, 0.17, md + 1)], 0.75, 0.3, BARK, MOSS, 10);
    for (let i = 0; i < 5; i++) {
      const ang = 0.3 + (i / 5) * Math.PI * 2;
      mossy.limb([mfoot.clone().add(V(Math.cos(ang) * 0.4, 1.6, Math.sin(ang) * 0.4)), mfoot.clone().add(V(Math.cos(ang) * 1.3, 0.5, Math.sin(ang) * 1.3)), onGround(mfoot.x + Math.cos(ang) * 2.6, mfoot.z + Math.sin(ang) * 2.6, -0.1)], 0.34, 0.07, BARK, MOSS, 6);
    }
    mossy.limb([P(1.03, 0.4, md), P(0.98, 0.33, md + 0.5), P(0.93, 0.27, md + 1.5), P(0.9, 0.22, md + 2)], 0.3, 0.08, BARK, MOSS, 7);
    mossy.limb([P(1.02, 0.27, md + 0.5), P(0.975, 0.2, md + 1), P(0.95, 0.15, md + 2)], 0.24, 0.07, BARK, MOSS, 7);
    for (let i = 0; i < 7; i++) {
      // hanging lianas and moss beards, inside the crown volume
      const u = 0.9 + i * 0.013;
      const v0 = 0.24 + (i % 3) * 0.03;
      mossy.limb([P(u, v0, md + 1.2), P(u + 0.002, v0 + 0.09, md + 1.1), P(u - 0.001, v0 + 0.17, md + 1.3)], 0.05, 0.015, C('#6b6a2a'), MOSS, 5);
    }
    const mossCrown = new Crowns();
    crownBack(mossCrown, cMossy, [[0.93, 0.2, 3.2], [0.965, 0.16, 2.6], [0.955, 0.3, 3.4], [0.915, 0.33, 2.5], [0.97, 0.4, 2.8], [0.93, 0.4, 1.8]], MOSSLEAF);
    // crown continued beyond the right edge of the canvas: boughs out of the trunk into separate sprays
    const top = P(1.02, 0.27, md + 0.5);
    for (let i = 0; i < 6; i++) {
      const c = P(1.07 + (i % 3) * 0.04, 0.14 + Math.floor(i / 3) * 0.16 + (i % 2) * 0.04, md + (i % 2) * 3);
      mossy.limb([i < 3 ? top : P(1.03, 0.4, md), top.clone().lerp(c, 0.55).add(V(0, 0.8, 0)), c], 0.22, 0.05, BARK, MOSS, 6);
      mossCrown.add(c, [3.0, 2.3, 2.8], 300 + i * 7, MOSSLEAF);
    }
    mossy.build('mossy-tree', paint, canopy[2]);
    mossCrown.build('mossy-tree:crown', paint, canopy[2]);
  }
  {
    // tree fern: fibrous trunk and real fronds behind the traced crown
    const crown = relief(T.FERN_CROWN);
    const D = T.FERN_CROWN.depth + 0.9;
    const foot = a.fromGround(0.943, 0.708);
    const head = P(0.942, 0.565, D);
    const s = new Sculpt();
    s.limb([foot.clone().setY(foot.y - 0.3), V((foot.x + head.x) / 2 + 0.08, (foot.y + head.y) / 2, (foot.z + head.z) / 2), head], 0.17, 0.12, C('#3a2c1c'), C('#4d3d24'), 8);
    s.build('tree-fern:trunk', paint, crown);
    const f = new Sculpt();
    for (let i = 0; i < 12; i++) {
      const ang = Math.PI + ((i + 0.5) / 12) * Math.PI; // the half away from the painter
      const tip = head.clone().add(V(Math.cos(ang) * 1.3, 0.25 - (i % 3) * 0.2, Math.sin(ang) * 1.7));
      f.frond(head.clone().add(V(0, 0.05, 0)), tip, 0.7, 0.34, FERN, FERN_DARK, 12);
    }
    f.build('tree-fern:fronds', blade, crown);
  }
  relief(T.BLUE_SHRUB);
  relief(T.STUMP);
  {
    // broad-leaved plants: the traced mass, and modelled leaves continuing it beside and below the frame
    const mass = relief(T.BROAD_LEAVES);
    const s = new Sculpt();
    const stalks = new Sculpt();
    const rnd = seeded(19);
    const plants: Array<[number, number, number]> = [[9.2, -13.6, 7], [10.3, -12.4, 6], [8.6, -10.9, 6], [9.9, -15.2, 5], [11.4, -13.9, 6], [7.9, -9.2, 5]];
    for (const [x, z, n] of plants) {
      const root = onGround(x, z);
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2 + rnd() * 0.8;
        const len = 0.45 + rnd() * 0.35;
        const reach = 0.25 + rnd() * 0.3;
        const tipBase = root.clone().add(V(Math.cos(ang) * reach, 0.35 + rnd() * 0.4, Math.sin(ang) * reach));
        stalks.limb([root, tipBase], 0.018, 0.012, C('#6f7d2c'), C('#4a5a22'), 5);
        const out = V(Math.cos(ang), -0.25 - rnd() * 0.3, Math.sin(ang));
        const across = V(-Math.sin(ang), 0, Math.cos(ang));
        s.leaf(tipBase, out, across, len, C('#9aa832'), C('#566620'));
      }
      a.block(x, z, 0.25);
    }
    stalks.build('broad-leaves:stalks', paint, mass);
    s.build('broad-leaves:leaves', blade, mass);
  }

  /* ================= the ledge, the track and the slope below the frame ================= */
  const track: Array<[number, number]> = [];
  for (let z = 30; z >= 0; z -= 3) track.push([trackBack(z), z]);
  track.push([-1.1, -4.5], [-3.2, -10], [-5.2, -15], [-6.4, -19], [-7.1, -23], [-7.45, -25.3]);
  a.path('track', track, 1.5, TRACK);
  {
    const g = a.group('ledge');
    const s = new Sculpt();
    const f = new Sculpt();
    const rnd = seeded(5);
    // low stones along the outer edge of the ledge and beside the track (kept under the painter's lowest ray)
    const stones: Array<[number, number, number]> = [
      [1.6, -2.7, 0.32], [2.5, -2.3, 0.26], [-0.2, -3.0, 0.22], [3.6, -2.6, 0.36], [-2.6, -3.4, 0.3], [-4.4, -5.6, 0.34],
      [-1.2, -8.4, 0.3], [-3.0, -13.2, 0.36], [-8.8, -12.4, 0.4], [-4.6, -18.0, 0.34], [-5.4, -22.6, 0.3],
      [-6.8, 1.2, 0.5], [-9.6, -1.6, 0.6], [4.2, 2.6, 0.45], [-12.4, -6.5, 0.55],
    ];
    stones.forEach(([x, z, r], i) => {
      s.rock(onGround(x, z, r * 0.25), [r * (1 + rnd() * 0.5), r * 0.8, r * (0.9 + rnd() * 0.4)], i % 3 ? STONE : STONE_WARM, MOSS, 200 + i, 0.6);
      if (r > 0.33) a.block(x, z, r * 0.8);
    });
    // ferns outside the frame on both sides of the slope
    const ferns: Array<[number, number, number]> = [
      [-6.2, -1.6, 0.9], [-8.4, 0.6, 1.1], [-10.8, -3.8, 1.0], [-13.2, -9.5, 1.2], [-15.5, -15, 1.1], [-12.2, -1.2, 0.9],
      [4.6, -3.6, 0.8], [6.2, -6.4, 1.0], [5.4, 3.4, 0.9], [12.6, -7.6, 1.0], [14.2, -4.2, 1.1], [7.4, -5.0, 0.7],
    ];
    ferns.forEach(([x, z, len], i) => fernClump(f, onGround(x, z), 7 + (i % 3), len, 400 + i));
    s.build('ledge:stones', paint, g);
    f.build('ledge:ferns', blade, g);
  }

  /* ================= rock lookout with its stair ================= */
  buildLookout(a, paint, blade);

  /* ================= forest beside and behind the ledge ================= */
  {
    const g = a.group('forest');
    const wood = new Sculpt();
    const leaves = new Sculpt();
    const crowns = new Crowns();
    // x, z, height, trunk radius
    const trees: Array<[number, number, number, number]> = [
      [-3.4, 6.2, 19, 0.5], [3.3, 9.4, 17, 0.42], [-4.6, 16.2, 24, 0.75], [3.4, 17.6, 18, 0.45], [-5.2, 24.5, 20, 0.5], [2.4, 26.4, 19, 0.48],
      [-9.4, 3.2, 18, 0.46], [-14.2, -2.6, 20, 0.5], [-10.8, 11.6, 21, 0.55], [8.6, 7.4, 18, 0.45], [13.8, 3.6, 20, 0.5], [9.2, 15.4, 21, 0.5],
      [-20, -9, 18, 0.45], [15.6, -6.6, 17, 0.42], [-16, 8, 20, 0.5], [16, 12, 19, 0.5],
    ];
    trees.forEach(([x, z, h, r], i) => {
      forestTree(a, wood, crowns, x, z, h, r, 500 + i * 13);
      a.block(x, z, r * 1.5);
    });
    // surface roots across the track from the great tree, and a liana looped between two crowns
    const big = onGround(-4.6, 16.2);
    for (let i = 0; i < 4; i++) {
      const z = 14.6 + i * 1.1;
      const x1 = trackBack(z) + 1.6 + (i % 2) * 0.5;
      wood.limb([big.clone().add(V(0.6, 0.25, (i - 1.5) * 0.5)), onGround((big.x + x1) / 2, z, 0.03), onGround(x1, z + 0.3, -0.05)], 0.11, 0.035, BARK, MOSS, 6);
    }
    wood.limb([V(-4.2, a.ground(-4.6, 16.2) + 11, 16), V(-0.6, a.ground(0, 17) + 6.4, 17), V(3.2, a.ground(3.4, 17.6) + 9.5, 17.5)], 0.04, 0.04, C('#4c4a26'), MOSS, 5);
    // fallen log beside the track
    const l0 = onGround(2.6, 5.4, 0.3);
    const l1 = onGround(6.6, 7.6, 0.32);
    wood.limb([l0, l0.clone().lerp(l1, 0.5).add(V(0, 0.04, 0)), l1], 0.34, 0.26, BARK, MOSS, 10);
    wood.limb([l0.clone().lerp(l1, 0.6), l0.clone().lerp(l1, 0.66).add(V(-0.3, 0.8, 0.5))], 0.09, 0.03, BARK_DARK, BARK, 6);
    for (let i = 0; i < 5; i++) leaves.mass(l0.clone().lerp(l1, 0.12 + i * 0.19).add(V(0, 0.3, 0)), [0.34, 0.1, 0.3], MOSS, C('#3c4a1c'), 610 + i, 0.4, 1);
    a.rectBlock(3.0, 5.5, 6.4, 7.5);
    wood.build('forest:wood', paint, g);
    leaves.build('forest:log-moss', paint, g);
    crowns.build('forest:crowns', paint, g);

    const s = new Sculpt();
    const f = new Sculpt();
    const rocks: Array<[number, number, number]> = [[-2.2, 10.4, 0.5], [2.0, 13.2, 0.45], [-2.6, 20.6, 0.6], [1.6, 22.4, 0.5], [-7.4, 7.6, 0.8], [6.4, 11.6, 0.7], [-1.9, 3.4, 0.35], [-12.6, 5.2, 0.9]];
    rocks.forEach(([x, z, r], i) => {
      s.rock(onGround(x, z, r * 0.2), [r * 1.2, r * 0.8, r], i % 2 ? STONE : STONE_WARM, MOSS, 700 + i, 0.85);
      a.block(x, z, r * 0.8);
    });
    const ferns: Array<[number, number, number]> = [
      [-2.4, 8.2, 1.1], [2.2, 11.2, 1.0], [-2.8, 13.4, 1.2], [2.4, 20.0, 1.1], [-3.0, 27.2, 1.0], [1.9, 28.6, 1.1],
      [-6.6, 10.2, 1.2], [6.2, 14.4, 1.1], [-8.2, 18.6, 1.3], [5.8, 21.6, 1.2], [-11.5, 7.5, 1.2], [11.2, 9.8, 1.1], [-6.4, 4.4, 0.9], [7.2, 3.6, 0.9],
    ];
    ferns.forEach(([x, z, len], i) => fernClump(f, onGround(x, z), 8 + (i % 3), len, 800 + i));
    s.build('forest:rocks', paint, g);
    f.build('forest:ferns', blade, g);
  }
}

/** A clump of arching fern fronds rooted at `root`. */
function fernClump(f: Sculpt, root: THREE.Vector3, n: number, len: number, seed: number): void {
  const rnd = seeded(seed);
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + rnd() * 0.6;
    const l = len * (0.7 + rnd() * 0.4);
    const tip = root.clone().add(V(Math.cos(ang) * l, l * (0.1 + rnd() * 0.25), Math.sin(ang) * l));
    f.frond(root.clone().add(V(0, 0.06, 0)), tip, l * 0.45, l * 0.17, FERN, FERN_DARK, 11);
  }
}

/** Forest tree with buttress roots, spreading boughs forking boughs and a crown of separate leaf sprays. World coordinates. */
function forestTree(a: AtelierContext, wood: Sculpt, crowns: Crowns, x: number, z: number, h: number, r: number, seed: number): void {
  const rnd = seeded(seed);
  const y0 = a.ground(x, z);
  const lx = (rnd() - 0.5) * h * 0.12;
  const lz = (rnd() - 0.5) * h * 0.12;
  const p1 = V(x + (rnd() - 0.5) * r, y0 + h * 0.2, z + (rnd() - 0.5) * r);
  const p2 = V(x + lx * 0.6, y0 + h * 0.4, z + lz * 0.6);
  const top = V(x + lx, y0 + h * 0.6, z + lz);
  wood.limb([V(x, y0 - 0.4, z), p1, p2, top], r, r * 0.5, BARK, BARK_DARK, 12);
  const nb = 5 + Math.floor(rnd() * 3);
  for (let i = 0; i < nb; i++) {
    const ang = (i / nb) * Math.PI * 2 + rnd() * 0.5;
    const reach = r * (2.4 + rnd() * 2);
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const ex = x + c * (r + reach);
    const ez = z + s * (r + reach);
    wood.limb([V(x + c * r * 0.5, y0 + 1.1 + rnd() * 0.9, z + s * r * 0.5), V(x + c * (r + reach * 0.3), y0 + 0.4, z + s * (r + reach * 0.3)), V(ex, a.ground(ex, ez) - 0.08, ez)], r * 0.42, 0.05, BARK, MOSS, 6);
  }
  // boughs out of the upper trunk, each forking into twigs that carry separate sprays of leafage,
  // so the crown is a cloud of clumps on visible limbs with sky between, as Church paints them
  const nB = 4 + Math.floor(rnd() * 2);
  for (let i = 0; i < nB; i++) {
    const ang = (i / nB) * Math.PI * 2 + rnd();
    const t = 0.15 + rnd() * 0.8;
    const start = p2.clone().lerp(top, t);
    const len = h * (0.22 + 0.12 * rnd());
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const elbow = start.clone().add(V(c * len * 0.45, len * 0.26, s * len * 0.45));
    const end = start.clone().add(V(c * len, len * (0.36 + 0.25 * rnd()), s * len));
    wood.limb([start, elbow, end], r * 0.34, r * 0.1, BARK, BARK_DARK, 7);
    const nf = rnd() < 0.4 ? 3 : 2;
    for (let k = 0; k < nf; k++) {
      const fa = ang + (k - (nf - 1) / 2) * 0.95 + (rnd() - 0.5) * 0.4;
      const fl = len * (0.34 + 0.2 * rnd());
      const tip = end.clone().add(V(Math.cos(fa) * fl, fl * (0.12 + 0.35 * rnd()), Math.sin(fa) * fl));
      wood.limb([end, end.clone().lerp(tip, 0.5).add(V(0, fl * 0.12, 0)), tip], r * 0.11, 0.03, BARK, BARK_DARK, 5);
      const cr = len * (0.24 + 0.08 * rnd());
      crowns.add(tip.clone().add(V(0, cr * 0.2, 0)), [cr * 1.15, cr * 0.6, cr * 1.1], seed + i * 11 + k, rnd() < 0.35 ? SUNLEAF : LEAFAGE);
    }
    const er = len * 0.2;
    crowns.add(elbow.clone().add(V(0, er * 0.6, 0)), [er * 1.1, er * 0.55, er], seed + i * 11 + 7, LEAFAGE, 0.8);
    if (i === 0) wood.limb([elbow, elbow.clone().add(V(0.2, -len * 0.6, 0.1)), elbow.clone().add(V(0.1, -len * 1.1, 0.3))], 0.03, 0.02, C('#4c4a26'), MOSS, 5);
  }
  for (let i = 0; i < 3; i++) {
    const c = top.clone().add(V((rnd() - 0.5) * h * 0.26, h * (0.12 + 0.1 * rnd()), (rnd() - 0.5) * h * 0.26));
    wood.limb([top, top.clone().lerp(c, 0.5).add(V(0, h * 0.02, 0)), c], r * 0.28, 0.04, BARK, BARK_DARK, 6);
    const cr = h * (0.1 + 0.03 * rnd());
    crowns.add(c, [cr * 1.15, cr * 0.62, cr * 1.15], seed + 40 + i, i % 2 ? LEAFAGE : SUNLEAF);
  }
}

/**
 * The lookout: a weathered rock mesa with a level top 2.3 m above the ledge,
 * nine rough-cut steps up its flank, loose rim stones on the valley side and
 * two small trees leaning out beside it.
 */
function buildLookout(a: AtelierContext, paint: THREE.Material, blade: THREE.Material): void {
  const g = a.group('lookout');
  const s = new Sculpt();
  const L = LOOKOUT;
  const stone = (geo: THREE.BufferGeometry, seed: number, mossy: number): THREE.BufferGeometry => {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const sh = 0.72 + 0.5 * noise3(x * 2.1 + seed, y * 2.1, z * 2.1);
      const m = Math.min(1, Math.max(0, noise3(x * 0.9, y * 0.9 + seed, z * 0.9) * 1.6 - 0.6)) * mossy;
      c.copy(STONE).lerp(STONE_WARM, noise3(x * 0.6, y * 1.4, z * 0.6)).multiplyScalar(sh).lerp(MOSS, m);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  };

  // mesa: level top, sides pushed in and out by weathering
  const hTop = L.top + 0.02;
  const mesa = new THREE.CylinderGeometry(L.radius + 0.25, L.radius + 1.3, hTop + 1.2, 22, 5);
  mesa.translate(0, (hTop - 1.2) / 2, 0);
  const mp = mesa.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < mp.count; i++) {
    const x = mp.getX(i);
    const y = mp.getY(i);
    const z = mp.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.01) continue;
    const ang = Math.atan2(z, x);
    const k = 1 + 0.16 * (noise3(Math.cos(ang) * 2.2 + 4, y * 0.9, Math.sin(ang) * 2.2) - 0.5) * 2 * (y > hTop - 0.01 ? 0.45 : 1);
    mp.setXYZ(i, x * k, y, z * k);
  }
  mesa.translate(L.x, 0, L.z);
  s.add(stone(mesa, 1, 0.5));

  // stair: nine treads, each a rough slab standing on the ground
  const run = STAIR_LENGTH / L.steps;
  const rise = L.top / L.steps;
  const yaw = Math.atan2(STAIR_DIR[0], STAIR_DIR[1]);
  const rnd = seeded(33);
  for (let i = 0; i < L.steps; i++) {
    const t = (i + 0.5) * run;
    const top = (i + 1) * rise + 0.03;
    const slab = new THREE.BoxGeometry(L.halfWidth * 2 + 0.35 + rnd() * 0.2, top + 0.7, run + 0.06, 3, 2, 1);
    const sp = slab.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < sp.count; k++) {
      // worn edges: nudge everything but the tread surface
      if (sp.getY(k) < (top + 0.7) / 2 - 0.01) sp.setX(k, sp.getX(k) + (noise3(sp.getX(k) * 3 + i, sp.getY(k) * 3, sp.getZ(k) * 3) - 0.5) * 0.14);
    }
    slab.translate((rnd() - 0.5) * 0.08, (top - 0.7) / 2, 0);
    slab.rotateY(yaw + (rnd() - 0.5) * 0.05);
    slab.translate(L.foot[0] + STAIR_DIR[0] * t, 0, L.foot[1] + STAIR_DIR[1] * t);
    s.add(stone(slab, 10 + i, 0.25));
  }
  // boulders flanking the stair and footing the mesa
  const flank: Array<[number, number, number, number]> = [
    [4.9, -0.7, 0.6, 0.55], [5.9, -1.9, 0.8, 0.9], [7.2, -3.0, 0.9, 1.3], [5.9, 1.9, 0.6, 0.6], [7.1, 1.2, 0.8, 1.0], [8.6, 0.9, 0.9, 1.5],
    [9.6, 0.5, 1.0, 1.6], [11.6, 0.2, 1.1, 1.2], [12.9, -1.6, 1.0, 1.1], [12.6, -3.8, 1.1, 1.0], [10.6, -4.9, 1.2, 0.9], [8.4, -4.2, 1.0, 1.1],
  ];
  const [ecx, ecz, erx, erz] = L.rock;
  flank.forEach(([x, z, r, hgt], i) => {
    s.rock([x, a.ground(x, z) + hgt * 0.35, z], [r, hgt, r * 0.9], i % 2 ? STONE : STONE_WARM, MOSS, 900 + i, 0.7);
    if (((x - ecx) / erx) ** 2 + ((z - ecz) / erz) ** 2 > 0.9) a.block(x, z, r * 0.8);
  });
  // loose stones on the valley rim of the platform: a low natural parapet
  for (let i = 0; i < 7; i++) {
    const ang = -Math.PI * 0.95 + (i / 6) * Math.PI * 1.15; // from the left round the valley side
    const x = L.x + Math.cos(ang) * (L.radius - 0.05);
    const z = L.z + Math.sin(ang) * (L.radius - 0.05);
    s.rock([x, L.top + 0.14, z], [0.3 + (i % 2) * 0.08, 0.26, 0.26], STONE_WARM, MOSS, 950 + i, 0.6);
  }
  s.build('lookout:rock', paint, g);

  // two small trees leaning out over the drop beside the rock, and ferns in its joints
  const wood = new Sculpt();
  const leaves = new Crowns();
  const lean: Array<[number, number, number, number]> = [[13.6, -5.4, 1.5, -2.2], [6.6, -5.2, -0.6, -2.6]];
  lean.forEach(([x, z, dx, dz], i) => {
    const y = a.ground(x, z);
    const top = V(x + dx, y + 5.5 + i, z + dz);
    wood.limb([V(x, y - 0.3, z), V(x + dx * 0.2, y + 2, z + dz * 0.25), V(x + dx * 0.6, y + 4, z + dz * 0.7), top], 0.2, 0.08, BARK_PALE, BARK, 8);
    for (let k = 0; k < 4; k++) {
      const ang = k * 1.7 + i;
      const end = top.clone().add(V(Math.cos(ang) * 1.6, 0.3 + (k % 2) * 0.7, Math.sin(ang) * 1.6));
      wood.limb([top.clone().add(V(0, -0.6, 0)), end], 0.06, 0.02, BARK, BARK_DARK, 5);
      leaves.add(end, [1.5, 0.95, 1.5], 970 + i * 10 + k, k % 2 ? SUNLEAF : LEAFAGE);
    }
    a.block(x, z, 0.3);
  });
  wood.build('lookout:trees', paint, g);
  leaves.build('lookout:crowns', paint, g);
  const f = new Sculpt();
  const spots: P3[] = [[6.4, 0, -2.9], [8.9, 0, 1.6], [12.4, 0, 0.9], [13.6, 0, -2.8], [9.4, 0, -5.4]];
  spots.forEach(([x, , z], i) => fernClump(f, V(x, a.ground(x, z) + 0.2, z), 7, 0.8, 990 + i));
  f.build('lookout:ferns', blade, g);
}

export const createWorld = makeAtelier({
  id: 'andes',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  canopyEdge: true,
  sky: ['#6f90ba', '#cdd2d6', '#b7a88e'],
  floor: ['#62652c', '#34381b'],
  horizon: 0.555,
  range: 33,
  depth: 1750,
  height,
  bounded,
  cast: [-0.55, 0.7, 0.4],
  build,
});
