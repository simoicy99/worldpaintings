import * as THREE from 'three';
import { makeAtelier, type AtelierContext } from '../../atelier';
import { bounded, height, LOOKOUT, onSteps, RANGE, REAR_END, rearX, RIVER, RIVER_LINE, shore, sm, STEPS, trackY, trackZ } from './ground';
import { leafCrown } from '../../atelier/flora';
import { C, cypress, fbm, flagPaint, inRing, join, leafMass, noise3, oliveBough, prep, rock, sequence, tube, tuftGeometry, V } from './parts';
import * as T from './traces';
import { TOLEDO_LANDSCAPE } from './landscape';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { contactShade, dressedTread, stoneMaterial } from './stone';

/**
 * El Greco, View of Toledo (ca. 1599–1600).
 *
 * The painter stands on a track cut into the right bank of the Tagus, 22.5 m
 * above the water, and looks 4° up at the city under the storm. The world is
 * built at about 0.63 of true size, the scale at which one level river runs
 * through both the painted pool and the painted bridge piers:
 *
 *   8–10 m   the grass spur: great tussock, its neighbour, the signed stone lying in the grass
 *  10–14 m   the young flowering thicket on the left bank, stems standing free below it
 *  80 m      the dark tree on the near bank
 *  92–107 m  the mills on their weir, the light pool, the boulder in the river
 *  138 m     the farmhouse on its terrace, far left
 *  157–177 m the trees and the fence of the green hill
 *  300–430 m the Alcántara bridge with its open arches and the wall climbing to the city
 *  405 m     the castle of San Servando on the left ridge
 *  370–520 m the lower town, the high city, the cathedral spire and the Alcázar
 *
 * Everything painted as a separate object is traced on the canvas (traces.ts)
 * and stands as a closed solid at its distance; the faces toward the painter
 * carry the canvas, everything else is lit stone, bark, grass and leaf. Behind
 * and beside the painter (none of it inside his frame): the track with its
 * river parapet, the crag with a stair cut into it, the walled lookout with its
 * wayside cross, olives and cypresses, a muleteer with his donkey.
 */

type Ring = T.Ring;

const EYE = 1.65;
const FOV = 50;
const PITCH = 4;
const HORIZON = 0.425;
const FAR = 900;

// palette read off the canvas (lit side colours are a little brighter than the painted means)
const STONE = C('#8d9895');
const STONE_DARK = C('#3b4645');
const STONE_WET = C('#5d6866');
const LICHEN = C('#6d7448');
const GRASS = C('#5f6c34');
const BARK = C('#2a241b');
const BARK_LIT = C('#6a604c');
const OLIVE_DARK = C('#283326');
const OLIVE_LIT = C('#7d8a6e');
const LEAF_DARK = C('#1c2718');
const LEAF_LIT = C('#55683a');

async function build(a: AtelierContext): Promise<void> {
  const eye = a.eye.clone();
  const project = (p: THREE.Vector3) => a.project(p);
  const inFrame = (p: THREE.Vector3, pad = 0.02) => {
    const q = a.project(p);
    return !!q && q.u > -pad && q.u < 1 + pad && q.v > -pad && q.v < 1 + pad;
  };
  const depthAt = (u: number, v: number) => -a.fromGround(u, v).z;
  const span = (d: number) => a.pixel(1, 0.5, d).x - a.pixel(0, 0.5, d).x;
  const onGround = (x: number, z: number, lift = 0) => V(x, a.ground(x, z) + lift, z);
  /** where the painter's ray through (u, v) meets the level y */
  const rayAtY = (u: number, v: number, y: number) => {
    const d = a.pixel(u, v, 1).sub(eye);
    return eye.clone().addScaledVector(d, (y - eye.y) / d.y);
  };

  const vc = a.material('#ffffff');
  vc.vertexColors = true;
  vc.roughness = 1;
  const vc2 = a.material('#ffffff');
  vc2.vertexColors = true;
  vc2.roughness = 1;
  vc2.side = THREE.DoubleSide;
  // painted limestone for the stair, parapets, crag and bastion: one shared material (stone.ts) with the
  // lichen rock scan applied triplanar over the vertex colour; the plain vertex-colour stone if it is missing
  const stone = await stoneMaterial(vc);

  const mesh = (name: string, geo: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, shadow = true): THREE.Mesh => {
    const m = new THREE.Mesh(geo, material);
    m.name = name;
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const lit = (name: string, parts: THREE.BufferGeometry[], parent: THREE.Object3D, material: THREE.Material = vc) => mesh(name, join(parts), material, parent);

  const matOf = (g: THREE.Object3D): THREE.MeshStandardMaterial => {
    let found: THREE.MeshStandardMaterial | null = null;
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!found && m.isMesh) found = m.material as THREE.MeshStandardMaterial;
    });
    if (!found) throw new Error(`toledo: ${g.name} has no material`);
    return found;
  };
  /** the kit's painter-projecting material, lit on its other faces by vertex colour */
  const coloured = (m: THREE.MeshStandardMaterial, twoSided = false): THREE.MeshStandardMaterial => {
    const c = m.clone();
    c.onBeforeCompile = m.onBeforeCompile;
    c.customProgramCacheKey = m.customProgramCacheKey;
    c.color.set('#ffffff');
    c.vertexColors = true;
    if (twoSided) c.side = THREE.DoubleSide;
    return c;
  };
  /**
   * Registers a traced outline with the kit (erased from the far paint, ranked
   * for occlusion) and returns its painter-projecting material for modelled
   * solids. The kit's own thin slab is hidden.
   */
  const paintOf = (name: string, outline: Ring, depth: number, color: string): THREE.MeshStandardMaterial => {
    const g = a.relief({ name: `${name}:trace`, outline, depth, thickness: 0.02, color, shape: 'hard', base: false });
    const m = matOf(g);
    g.visible = false;
    return coloured(m);
  };
  /** modelled solid whose faces toward the painter carry the canvas */
  const painted = (name: string, parts: THREE.BufferGeometry[], parent: THREE.Object3D, material: THREE.Material, ring: Ring | null = null, all = false): THREE.Mesh =>
    mesh(name, flagPaint(join(parts), eye, project, ring, 0.003, all), material, parent);
  /** the visible point of a built object on the painter's ray through (u, v) */
  const hit = (g: THREE.Object3D, u: number, v: number, fallback: number): THREE.Vector3 => {
    g.updateWorldMatrix(true, true);
    const dir = a.pixel(u, v, 100).sub(eye).normalize();
    const hits = new THREE.Raycaster(eye.clone(), dir).intersectObject(g, true);
    return hits.length ? hits[0].point.clone() : a.pixel(u, v, fallback);
  };
  const stoneColour = (base: THREE.Color, light: THREE.Color, seed: number) => (p: THREE.Vector3, n: THREE.Vector3) => {
    const g = fbm(p.x * 0.35 + seed, p.y * 0.6, p.z * 0.35);
    return base.clone().lerp(light, Math.max(0, Math.min(1, 0.25 + 0.55 * g + 0.25 * n.y))).multiplyScalar(0.85 + 0.3 * noise3(p.x * 2.3, p.y * 3.1, p.z * 2.3));
  };
  const shade = (g: THREE.BufferGeometry, f: (p: THREE.Vector3, n: THREE.Vector3) => THREE.Color) => {
    const h = prep(g);
    const pos = h.getAttribute('position');
    const nor = h.getAttribute('normal');
    const col = h.getAttribute('color');
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      n.fromBufferAttribute(nor, i);
      const c = f(p, n);
      col.setXYZ(i, c.r, c.g, c.b);
    }
    return h;
  };

  /**
   * A traced outline made a solid: its front is the outline seen from the eye,
   * each point at its own forward depth (so a wall can climb away up a slope),
   * pushed back `thickness` metres. Feet are carried straight down into the
   * ground below them, so nothing hangs in the air when seen from the side.
   */
  const prism = (ring: Ring, depthOf: (u: number, v: number) => number, thickness: number, feet: number[], base: THREE.Color, light: THREE.Color, seed: number): THREE.BufferGeometry => {
    const front = ring.map(([u, v], i) => {
      const p = a.pixel(u, v, depthOf(u, v));
      if (feet.includes(i)) p.y = Math.min(p.y, a.ground(p.x, p.z) - 2.5);
      return p;
    });
    const back = front.map((p, i) => {
      const q = p.clone().add(V(0, 0, -thickness));
      if (feet.includes(i)) q.y = Math.min(q.y, a.ground(q.x, q.z) - 2.5);
      return q;
    });
    const flat = front.map((p) => {
      const q = project(p) ?? { u: 0, v: 0 };
      return new THREE.Vector2(q.u, -q.v);
    });
    const tris = THREE.ShapeUtils.triangulateShape(flat, []);
    const pos: number[] = [];
    const tri = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, want: THREE.Vector3) => {
      const n = q.clone().sub(p).cross(r.clone().sub(p));
      if (n.dot(want) < 0) pos.push(p.x, p.y, p.z, r.x, r.y, r.z, q.x, q.y, q.z);
      else pos.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
    };
    const fwd = V(0, 0, 1);
    const bwd = V(0, 0, -1);
    for (const [i, j, k] of tris) {
      tri(front[i], front[j], front[k], fwd);
      tri(back[i], back[j], back[k], bwd);
    }
    // winding of the outline as seen (x right, y up): sides face outward
    let area = 0;
    for (let i = 0, j = front.length - 1; i < front.length; j = i++) area += (front[j].x - front[i].x) * (front[j].y + front[i].y);
    const ccw = area < 0;
    for (let i = 0; i < front.length; i++) {
      const j = (i + 1) % front.length;
      const dx = front[j].x - front[i].x;
      const dy = front[j].y - front[i].y;
      const out = ccw ? V(dy, -dx, 0) : V(-dy, dx, 0);
      tri(front[i], front[j], back[j], out);
      tri(front[i], back[j], back[i], out);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return shade(g, stoneColour(base, light, seed));
  };
  const box = (c: THREE.Vector3, s: THREE.Vector3, rotY = 0) => {
    const g = new THREE.BoxGeometry(s.x, s.y, s.z);
    g.rotateY(rotY);
    g.translate(c.x, c.y, c.z);
    return g;
  };
  const stoneBox = (c: THREE.Vector3, s: THREE.Vector3, rotY: number, seed: number, base = STONE_WET, light = STONE) => shade(box(c, s, rotY), stoneColour(base, light, seed));

  /* ================================================================== the city on the ridge */

  const city = a.group('city');
  city.add(a.relief({ name: 'city:west-quarter', outline: T.CITY_WEST, depth: 450, thickness: 45, color: '#6f7b7a', shape: 'hard', base: false }));
  city.add(a.relief({ name: 'city:high-town', outline: T.CITY_HIGH, depth: 465, thickness: 70, color: '#6c7877', shape: 'hard', base: false }));
  city.add(a.relief({ name: 'city:lower-town', outline: T.CITY_LOW, depth: 368, thickness: 35, color: '#6a7472', shape: 'hard', base: false }));

  {
    // the outlying quarter past the right edge of the city: masonry blocks in two tiers that step down the
    // hill. Each block is placed at its analytic painted top (a.pixel at that v) and hangs down to its
    // painted base, so every volume is continuous with the hillside; the next tier hides the bottoms.
    // Facades are deep charcoal with narrow lit strips and darker bases; roofs are warm graphite with
    // pitched ridges, and some carry spires. Deterministic placement from a hash of the block index.
    const ROOF = C('#4d4a45');
    const RIDGE = C('#5a544c');
    const CHIMNEY = C('#6b625a');
    const GLASS = C('#15181b');
    const GLASS_LIT = C('#b8a878');
    const wallMat = new THREE.MeshBasicMaterial({ map: a.original, vertexColors: true });
    /** a four-sided hip roof on the wall top c (base centre at c.y - rise/2), w by d, rising by rise */
    const roofOf = (c: THREE.Vector3, w: number, d: number, rotY: number, rise: number) => {
      const g = new THREE.ConeGeometry(1, 1, 4, 1);
      g.rotateY(Math.PI / 4);
      g.scale(w / 1.414, rise, d / 1.414);
      g.rotateY(rotY);
      g.translate(c.x, c.y, c.z);
      return g;
    };
    /**
     * one masonry block: each of its six faces paints a small weathered patch of the museum original
     * (top-left v .374..45), tinted per vertex: a darker base (.75) rising to near-white, a little
     * lighter or darker by the real normal.x, and a random gain per face
     */
    const wallOf = (c: THREE.Vector3, w: number, h: number, d: number, rotY: number, seed: number): THREE.BufferGeometry => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.rotateY(rotY);
      g.translate(c.x, c.y, c.z);
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      const nor = g.getAttribute('normal') as THREE.BufferAttribute;
      const src = g.getAttribute('uv') as THREE.BufferAttribute;
      const uv = new Float32Array(pos.count * 2);
      const col = new Float32Array(pos.count * 3);
      const rnd = (k: number) => {
        const s = Math.sin((seed * 7.13 + k) * 127.1 + 311.7) * 43758.5453;
        return s - Math.floor(s);
      };
      for (let i = 0; i < pos.count; i++) {
        const face = Math.floor(i / 4);
        const fr = (k: number) => rnd(face * 5 + k);
        const uw = 0.023 + 0.02 * fr(1);
        const vh = 0.03;
        const u0 = 0.9 + (0.994 - 0.9 - uw) * fr(2);
        const v0 = 0.374 + (0.45 - 0.374 - vh) * fr(3);
        const v = v0 + (1 - src.getY(i)) * vh;
        uv[i * 2] = u0 + src.getX(i) * uw;
        uv[i * 2 + 1] = 1 - v;
        const hf = Math.min(1, Math.max(0, (pos.getY(i) - (c.y - h / 2)) / h));
        const k = (0.82 + 0.31 * fr(4)) * (0.75 + 0.25 * hf) * (1 + 0.08 * nor.getX(i));
        col.set([k, k * 0.97, k * 0.9], i * 3);
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return g;
    };
    const tiers: Array<{ n: number; u0: number; u1: number; D: number; top: [number, number]; drop: [number, number] | null; bot: [number, number] | null }> = [
      { n: 12, u0: 0.992, u1: 1.142, D: 450, top: [0.365, 0.447], drop: [0.091, 0.12], bot: null },
      { n: 9, u0: 0.987, u1: 1.17, D: 350, top: [0.42, 0.49], drop: null, bot: [0.536, 0.575] },
    ];
    let block = 0;
    tiers.forEach((t, ti) => {
      const walls: THREE.BufferGeometry[] = [];
      const parts: THREE.BufferGeometry[] = [];
      for (let i = 0; i < t.n; i++) {
        block++;
        const r = (k: number) => {
          const s = Math.sin((block * 7.13 + k) * 127.1 + 311.7) * 43758.5453;
          return s - Math.floor(s);
        };
        const f = (i + 0.5) / t.n;
        const uC = t.u0 + (t.u1 - t.u0) * f + 0.004 * (r(1) - 0.5);
        const top = t.top[0] + (t.top[1] - t.top[0]) * f + (r(2) - 0.5) * 0.018;
        const bottom = t.drop ? top + t.drop[0] + (t.drop[1] - t.drop[0]) * r(3) : t.bot![0] + (t.bot![1] - t.bot![0]) * r(3);
        const D = t.D + (r(4) - 0.5) * 8;
        const w = 0.82 * 0.024 * D * (0.9 + 0.2 * r(5));
        const dd = 3 + 3 * r(6);
        const rot = (r(7) - 0.5) * 0.08;
        const p = a.pixel(uC, top, D);
        const q = a.pixel(uC, bottom, D);
        const h = Math.max(1.5, p.y - q.y);
        // the wall, a stone cornice course on its top, and windows scattered over the face toward the painter
        walls.push(wallOf(V(p.x, p.y - h / 2, p.z), w, h, dd, rot, block * 3));
        walls.push(wallOf(V(p.x, p.y - 0.11, p.z), w * 1.06, 0.22, dd * 1.06, rot, block * 3 + 1));
        const nWin = 2 + Math.floor(3 * r(8));
        for (let k = 0; k < nWin; k++) {
          const sx = (r(20 + k) - 0.5) * w * 0.7;
          const sy = p.y - h * (0.22 + 0.6 * r(30 + k));
          const warm = r(40 + k) > 0.6;
          parts.push(shade(box(V(p.x + sx, sy, p.z + dd / 2 + 0.05), V(w * 0.14, Math.min(1.1, h * 0.12), 0.06), rot), () => (warm ? GLASS_LIT : GLASS).clone()));
        }
        // pitched roof of varied height and depth, a ridge along it, and sometimes a chimney
        const rise = 1.0 + 2.6 * r(9);
        const rw = w * (0.9 + 0.3 * r(14));
        const rd = dd * (0.95 + 0.35 * r(15));
        parts.push(shade(roofOf(V(p.x, p.y + rise / 2, p.z), rw * 1.04, rd * 1.1, rot, rise), () => ROOF.clone()));
        parts.push(shade(box(V(p.x, p.y + rise + 0.12, p.z), V(rw * 0.9, 0.25, 0.3), rot), () => RIDGE.clone()));
        if (r(16) > 0.45) {
          const ch = 1.2 + 1.4 * r(17);
          parts.push(shade(box(V(p.x + (r(18) - 0.5) * w * 0.5, p.y + rise * 0.5 + ch / 2, p.z - dd * 0.2), V(0.45, ch, 0.45), rot), () => CHIMNEY.clone()));
        }
        if (ti === 0 && r(10) > 0.7) {
          // a spire on the high town
          const sh = 4 + 3 * r(11);
          const sp = new THREE.ConeGeometry(w * 0.1, sh, 6, 1);
          sp.translate(p.x, p.y + rise + sh / 2, p.z);
          parts.push(shade(sp, () => ROOF.clone()));
        }
      }
      const masonry = mergeGeometries(walls, false)!;
      walls.forEach((g) => g.dispose());
      mesh(`city:outskirts-${ti}`, masonry, wallMat, city, false);
      lit(`city:outskirts-roofs-${ti}`, parts, city);
    });
  }

  {
    // the cathedral: octagonal belfry stages, pinnacles at each, the needle spire
    const D = 500;
    const mat = paintOf('cathedral', T.SPIRE, D, '#8e9a98');
    const g = a.group('cathedral');
    city.add(g);
    const yAt = (v: number) => a.pixel(0.6845, v, D).y;
    const cx = a.pixel(0.6845, 0.36, D).x;
    const cz = -D - 6;
    const parts: THREE.BufferGeometry[] = [];
    const stages: Array<[number, number, number]> = [
      [0.395, 0.36, 6.4], [0.36, 0.345, 5.4], [0.345, 0.328, 4.4], [0.328, 0.318, 3.2],
    ];
    stages.forEach(([v0, v1, r], i) => {
      const y0 = i === 0 ? yAt(v0) - 30 : yAt(v0);
      const y1 = yAt(v1);
      const s = new THREE.CylinderGeometry(r * 0.96, r, y1 - y0, 8, 2);
      s.rotateY(Math.PI / 8);
      s.translate(cx, (y0 + y1) / 2, cz);
      parts.push(s);
      // cornice and eight pinnacles
      const c = new THREE.CylinderGeometry(r * 1.04, r * 1.04, 0.7, 8);
      c.rotateY(Math.PI / 8);
      c.translate(cx, y1 - 0.35, cz);
      parts.push(c);
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2 + Math.PI / 8;
        const p = new THREE.ConeGeometry(0.45, 3.2 - i * 0.4, 6);
        p.translate(cx + Math.sin(ang) * r * 0.9, y1 + 1.5, cz + Math.cos(ang) * r * 0.9);
        parts.push(p);
      }
    });
    const top = yAt(0.318);
    const needle = new THREE.ConeGeometry(2.5, yAt(0.298) - top, 8, 4);
    needle.rotateY(Math.PI / 8);
    needle.translate(cx, top + (yAt(0.298) - top) / 2, cz);
    parts.push(needle);
    const tower = painted('cathedral:tower-and-spire', parts.map((p) => shade(p, stoneColour(STONE_DARK, STONE, 3))), g, mat);
    a.mark('spire', tower, hit(tower, T.ANCHOR.spire[0], T.ANCHOR.spire[1], D));
  }
  {
    // the Alcázar: four wings round a court, square corner towers, the belfry on the roof
    const D = 520;
    const mat = paintOf('alcazar', T.ALCAZAR, D, '#8f9a97');
    const g = a.group('alcazar');
    city.add(g);
    const P = (u: number, v: number, d = D) => a.pixel(u, v, d);
    const x0 = P(0.808, 0.34).x;
    const x1 = P(0.906, 0.34).x;
    const yTop = P(0.845, 0.307).y;
    const yBot = yTop - 55;
    const deep = 44;
    const wing = 9;
    const parts: THREE.BufferGeometry[] = [];
    const W = x1 - x0;
    const cxm = (x0 + x1) / 2;
    const cyy = (yTop + yBot) / 2;
    const hh = yTop - yBot;
    parts.push(box(V(cxm, cyy, -D - wing / 2), V(W, hh, wing)));
    parts.push(box(V(cxm, cyy, -D - deep + wing / 2), V(W, hh, wing)));
    parts.push(box(V(x0 + wing / 2, cyy, -D - deep / 2), V(wing, hh, deep)));
    parts.push(box(V(x1 - wing / 2, cyy, -D - deep / 2), V(wing, hh, deep)));
    // court floor
    parts.push(box(V(cxm, yTop - 22, -D - deep / 2), V(W - 2 * wing, 1, deep - 2 * wing)));
    const towers: Array<[number, number, number]> = [[0.8026, 0.8207, 0.3131], [0.886, 0.9055, 0.3115], [0.906, 0.914, 0.3225]];
    for (const [u0, u1, vt] of towers) {
      const d = D - 1.5;
      const tx0 = P(u0, vt, d).x;
      const tx1 = P(u1, vt, d).x;
      const ty = P(u0, vt, d).y;
      parts.push(box(V((tx0 + tx1) / 2, (ty + yBot) / 2, -d - 5), V(tx1 - tx0, ty - yBot, 10)));
    }
    // rear corner towers (lower in the view, hidden behind the front)
    for (const x of [x0 + 4.5, x1 - 4.5]) parts.push(box(V(x, yTop - 25, -D - deep + 4), V(10, 52, 10)));
    {
      const d = D + 4;
      const bx0 = P(0.8325, 0.3, d).x;
      const bx1 = P(0.8375, 0.3, d).x;
      const by = P(0.835, 0.3, d).y;
      parts.push(box(V((bx0 + bx1) / 2, (by + yTop - 4) / 2, -d - 2.5), V(bx1 - bx0, by - yTop + 4, 5)));
    }
    const palace = painted('alcazar:wings-and-towers', parts.map((p) => shade(p, stoneColour(STONE_DARK, STONE, 7))), g, mat);
    a.mark('palace', palace, hit(palace, T.ANCHOR.palace[0], T.ANCHOR.palace[1], D));
  }

  /* ================================================================== the bridge and the wall to the city */

  const bridgeG = a.group('bridge');
  {
    const D = 315;
    const mat = paintOf('bridge', T.BRIDGE, D, '#8a9692');
    const body = prism(T.BRIDGE, () => D, 9, T.BRIDGE_FOOT, STONE_WET, STONE, 11);
    // cutwater on the upstream face of the pier and the paved road on the deck
    const pierL = a.pixel(0.383, 0.64, D).x;
    const pierR = a.pixel(0.403, 0.64, D).x;
    const pierTop = a.pixel(0.39, 0.62, D).y;
    const cut = new THREE.CylinderGeometry(0.01, (pierR - pierL) * 0.62, pierTop - RIVER + 2, 3, 1);
    cut.rotateY(Math.PI / 6);
    cut.translate((pierL + pierR) / 2, (pierTop + RIVER - 2) / 2, -D - 9 - 1.2);
    const parts = [body, shade(cut, stoneColour(STONE_DARK, STONE, 12))];
    const b = painted('bridge:arches-pier-tower', parts, bridgeG, mat);
    a.mark('bridge', b, hit(b, T.ANCHOR.bridge[0], T.ANCHOR.bridge[1], D));
    // the gate tower's passage: a dark arch through it along the road, on its far side
    const gx = (a.pixel(0.258, 0.57, D).x + a.pixel(0.29, 0.57, D).x) / 2;
    const gy = a.pixel(0.27, 0.597, D).y;
    lit('bridge:gate-passage-back', [shade(box(V(gx, gy + 2.6, -D - 9.05), V(4.2, 5.2, 0.12)), () => C('#141a19'))], bridgeG);
  }
  {
    // the great tower at the bridge end and its neighbours, then the wall climbing to the gate
    const matT = paintOf('towers', T.TOWERS, 300, '#8a9692');
    painted('walls:bridge-towers', [prism(T.TOWERS, () => 300, 18, T.TOWERS_FOOT, STONE_WET, STONE, 13)], bridgeG, matT);
    const wallDepth = (u: number) => {
      const k: Array<[number, number]> = [[0.5, 312], [0.53, 336], [0.56, 368], [0.6, 430]];
      for (let i = 0; i + 1 < k.length; i++) if (u <= k[i + 1][0]) return k[i][1] + ((u - k[i][0]) / (k[i + 1][0] - k[i][0])) * (k[i + 1][1] - k[i][1]);
      return 430;
    };
    const matW = paintOf('wall', T.WALL, 312, '#8a9692');
    painted('walls:climbing-wall', [prism(T.WALL, (u) => wallDepth(u), 14, T.WALL_FOOT, STONE_WET, STONE, 14)], bridgeG, matW);
  }
  {
    // San Servando on its hill: the traced front, and the far halves of its six towers
    const D = 405;
    const g = a.group('castle');
    const mat = paintOf('castle', T.CASTLE, D, '#8a9590');
    const parts = [prism(T.CASTLE, () => D, 12, T.CASTLE_FOOT, STONE_WET, STONE, 21)];
    for (const [u0, u1, vt] of T.CASTLE_TOWERS) {
      const d = D + 12;
      const p0 = a.pixel(u0, vt, d);
      const p1 = a.pixel(u1, vt, d);
      const yb = a.ground((p0.x + p1.x) / 2, -d - 4) - 3;
      parts.push(stoneBox(V((p0.x + p1.x) / 2, (p0.y + yb) / 2, -d - 4), V(p1.x - p0.x, p0.y - yb, 8), 0, 22));
    }
    const castle = painted('castle:towers-and-curtain', parts, g, mat);
    a.mark('hill', castle, hit(castle, T.ANCHOR.hill[0], T.ANCHOR.hill[1], D));
  }
  {
    // the farmhouse on its terrace at the far left
    const D = depthAt(0.06, 0.68);
    const mat = paintOf('farmhouse', T.HOUSE, D, '#7c8580');
    painted('farmhouse', [prism(T.HOUSE, () => D, 9, [10, 11, 12], STONE_WET, STONE, 31)], a.group('farmhouse'), mat);
    // low pasture and scrub take over around the farmhouse, running off the left cut of the canvas
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 9; i++) {
      const p = a.pixel(-0.14 + (0.26 * i) / 8, 0.7 + 0.03 * ((i * 5) % 3), D + 4 * (i % 3));
      p.y = a.ground(p.x, p.z);
      const r = 0.7 + (0.5 * ((i * 7) % 4)) / 3;
      parts.push(leafMass(V(p.x, p.y + r * 0.6, p.z), V(r * 1.3, r * 0.8, r * 1.2), 600 + i, C('#2c3720'), C('#7c8048')));
      parts.push(tuftGeometry(600 + i, 9).translate(p.x, p.y, p.z));
    }
    lit('farmhouse-pasture', parts, a.group('farmhouse-pasture'));
  }

  /* ================================================================== the green hill: its trees */

  const hillTrees = a.group('green-hill-trees');
  const lowest = (r: Ring) => r.reduce((b, p) => (p[1] > b[1] ? p : b), r[0]);
  const crownTree = (name: string, ring: Ring, color: string, seed: number, trunkUV: T.UV[] | null = null, depthOverride?: number) => {
    const [lu, lv] = lowest(ring);
    const d = depthOverride ?? depthAt(lu, Math.min(0.999, lv + 0.004));
    const us = ring.map((p) => p[0]);
    const wide = (Math.max(...us) - Math.min(...us)) * span(d);
    const crown = a.relief({ name: `${name}:crown`, outline: ring, depth: d, thickness: wide * 0.85, color, shape: 'foliage', relief: 0.3, base: false });
    hillTrees.add(crown);
    const m = coloured(matOf(crown));
    // trunk from the ground into the heart of the crown, two boughs
    const rand = sequence(seed);
    const pts = (trunkUV ?? [[lu, lv], [lu, lv - 0.03]]).map(([u, v]) => a.pixel(u, v, d + wide * 0.3));
    const foot = onGround(pts[0].x, pts[0].z, -0.4);
    const [cu, cv] = [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
    const heart = a.pixel(cu, cv, d + wide * 0.35);
    const wood = [tube([foot, ...pts.slice(1), heart], wide * 0.045 + 0.12, wide * 0.02, BARK, BARK_LIT, 7, 0.2, seed)];
    for (let k = 0; k < 3; k++) {
      const end = heart.clone().add(V((rand() - 0.5) * wide * 0.7, (rand() - 0.2) * wide * 0.5, (rand() - 0.5) * wide * 0.5));
      wood.push(tube([heart.clone(), heart.clone().lerp(end, 0.5).add(V(0, wide * 0.05, 0)), end], wide * 0.02, wide * 0.006, BARK, BARK_LIT, 6, 0.2, seed + k));
    }
    painted(`${name}:trunk-and-boughs`, wood, crown, m);
    return { crown, depth: d };
  };
  crownTree('hill-tree:west', T.HILL_TREE_A, '#2b3a22', 41);
  crownTree('hill-tree:east', T.HILL_TREE_B, '#2b3a22', 42);
  crownTree('hill-tree:tall', T.POPLAR, '#26331e', 43, [[0.765, 0.668], [0.764, 0.64], [0.766, 0.6]]);
  crownTree('hill-tree:middle', T.MID_TREE, '#2a3720', 44);
  crownTree('hill-tree:right', T.RIGHT_TREE, '#28351f', 45, [[0.935, 0.7], [0.937, 0.665], [0.94, 0.62]]);
  {
    // the fence along the road on the hill: posts and two rails
    const g = a.group('hill-fence');
    const ends: Array<[number, number]> = [[0.705, 0.684], [0.8, 0.662]];
    const p0 = a.fromGround(ends[0][0], ends[0][1]);
    const p1 = a.fromGround(ends[1][0], ends[1][1]);
    const parts: THREE.BufferGeometry[] = [];
    const n = 14;
    for (let i = 0; i <= n; i++) {
      const p = p0.clone().lerp(p1, i / n);
      p.y = a.ground(p.x, p.z);
      parts.push(tube([p.clone().add(V(0, -0.3, 0)), p.clone().add(V(0, 1.3, 0))], 0.09, 0.07, BARK, BARK_LIT, 5, 0.1, i));
    }
    for (const h of [0.75, 1.2]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= n; i += 2) {
        const p = p0.clone().lerp(p1, i / n);
        pts.push(V(p.x, a.ground(p.x, p.z) + h, p.z));
      }
      parts.push(tube(pts, 0.05, 0.05, BARK, BARK_LIT, 5, 0.1, 9));
    }
    lit('hill-fence:posts-and-rails', parts, g);
  }

  /* ================================================================== the gorge: mills, weir, pool, rock, the dark tree */

  const gorge = a.group('gorge');
  {
    const mills: Array<[string, Ring, number, number, number[]]> = [
      ['mill:upstream', T.MILL_L, depthAt(0.495, 0.88), 3.6, [3, 4, 5, 6]],
      ['mill:downstream', T.MILL_R, depthAt(0.55, 0.862), 3.8, [3, 4, 5, 6]],
      ['mill:hut', T.HUT, depthAt(0.518, 0.858), 1.8, [3, 4]],
    ];
    for (const [name, ring, d, thick, feet] of mills) {
      const mat = paintOf(name, ring, d, '#7f8a86');
      // the house, and its wheel race on the far side
      const body = prism(ring, () => d, thick, feet, STONE_WET, STONE, 51);
      const parts = [body];
      if (thick > 3) {
        const c = a.pixel(ring[0][0] + 0.012, ring[4][1] - 0.01, d + thick + 0.5);
        const wheel = new THREE.TorusGeometry(1.1, 0.12, 6, 14);
        wheel.translate(c.x, RIVER + 0.5, c.z);
        parts.push(shade(wheel, () => C('#2f2a22')));
        for (let k = 0; k < 6; k++) {
          const ang = (k / 6) * Math.PI;
          const spoke = box(V(0, 0, 0), V(0.06, 2.1, 0.22));
          spoke.rotateZ(ang);
          spoke.translate(c.x, RIVER + 0.5, c.z);
          parts.push(shade(spoke, () => C('#3a3328')));
        }
      }
      painted(`${name}:house`, parts, gorge, mat);
    }
    // the weir: a stone sill across the river with the white water spilling over it
    const w0 = rayAtY(T.WEIR[0][0], T.WEIR[0][1], RIVER + 0.25);
    const w1 = rayAtY(T.WEIR[1][0], T.WEIR[1][1], RIVER + 0.25);
    const ring: Ring = [
      [T.WEIR[0][0] - 0.004, T.WEIR[0][1] - 0.005], [T.WEIR[1][0], T.WEIR[1][1] - 0.006], [T.WEIR[1][0] + 0.004, T.WEIR[1][1] + 0.003], [T.WEIR[0][0], T.WEIR[0][1] + 0.006],
    ];
    const mat = paintOf('weir', ring, -w0.z, '#c9d2ce');
    const dir = w1.clone().sub(w0);
    const len = dir.length();
    const yaw = Math.atan2(-dir.z, dir.x);
    const mid = w0.clone().lerp(w1, 0.5);
    const sill = shade(box(V(mid.x, RIVER - 0.5, mid.z), V(len + 2, 1.5, 1.4), yaw), stoneColour(STONE_DARK, STONE_WET, 52));
    const spill = shade(box(V(mid.x, RIVER + 0.05, mid.z + 0.9), V(len + 1.5, 0.35, 1.0), yaw), () => C('#c3cfcc'));
    painted('weir:sill-and-spill', [sill, spill], gorge, mat);
  }
  {
    // the light pool: a sheet of water lying on the river, carrying the paint
    const pts = T.POOL.map(([u, v]) => rayAtY(u, v, RIVER + 0.03));
    const d = -pts.reduce((s, p) => s + p.z, 0) / pts.length;
    const mat = paintOf('pool', T.POOL, d, '#86a09c');
    const shape = pts.map((p) => new THREE.Vector2(p.x, p.z));
    const tris = THREE.ShapeUtils.triangulateShape(shape, []);
    const pos: number[] = [];
    for (const [i, j, k] of tris) {
      const [p, q, r] = [pts[i], pts[j], pts[k]];
      const n = q.clone().sub(p).cross(r.clone().sub(p));
      if (n.y < 0) pos.push(p.x, p.y, p.z, r.x, r.y, r.z, q.x, q.y, q.z);
      else pos.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const pool = painted('river:pool', [shade(g, () => C('#6f8a87'))], gorge, mat);
    pool.castShadow = false;
    a.mark('river', pool, rayAtY(T.ANCHOR.river[0], T.ANCHOR.river[1], RIVER + 0.03));
  }
  {
    const d = depthAt(0.42, 0.838) - 2;
    const r = a.relief({ name: 'river:boulder', outline: T.ROCK, depth: d, thickness: 7.5, color: '#8a8470', shape: 'rounded', relief: 0.35, base: false });
    gorge.add(r);
  }
  {
    // the dark tree on the near bank: crown lobes, the trunk bending down behind the tussock
    const d = depthAt(0.671, 0.86);
    const crown = a.relief({ name: 'dark-tree:crown', outline: T.DARK_TREE, depth: d, thickness: 7, color: '#1f2b1b', shape: 'foliage', relief: 0.3, base: false });
    gorge.add(crown);
    const m = coloured(matOf(crown));
    const pts = T.DARK_TRUNK.map(([u, v]) => a.pixel(u, v, d + 1.2));
    const foot = onGround(pts[pts.length - 1].x, pts[pts.length - 1].z, -0.5);
    const wood = [tube([foot, ...pts.slice().reverse().slice(1)], 0.42, 0.2, BARK, BARK_LIT, 9, 0.25, 61)];
    const fork = pts[0];
    const rand = sequence(62);
    const boughs: Array<[number, number]> = [[0.65, 0.64], [0.7, 0.635], [0.715, 0.7], [0.635, 0.74], [0.705, 0.76]];
    for (const [u, v] of boughs) {
      const end = a.pixel(u, v, d + 2 + rand() * 2.5);
      wood.push(tube([fork.clone(), fork.clone().lerp(end, 0.5).add(V(0, 0.6, 0.3)), end], 0.2, 0.05, BARK, BARK_LIT, 7, 0.25, 63 + u * 100));
    }
    painted('dark-tree:trunk-and-boughs', wood, crown, m);
    // the far half of the crown, kept inside its outline from the painter's eye
    const back: THREE.BufferGeometry[] = [];
    for (let k = 0, tries = 0; k < 8 && tries < 300; tries++) {
      const u = 0.63 + rand() * 0.09;
      const v = 0.62 + rand() * 0.17;
      if (!inRing(T.DARK_TREE, u, v) || !inRing(T.DARK_TREE, u + 0.018, v) || !inRing(T.DARK_TREE, u - 0.018, v) || !inRing(T.DARK_TREE, u, v - 0.02) || !inRing(T.DARK_TREE, u, v + 0.02)) continue;
      const c = a.pixel(u, v, d + 4.5 + rand() * 2);
      back.push(leafMass(c, V(1.4, 1.2, 1.6), 70 + k, LEAF_DARK, LEAF_LIT));
      k++;
    }
    if (back.length) painted('dark-tree:far-crown', back, crown, m);
    a.block(foot.x, foot.z, 0.6);
  }

  /* ================================================================== the near spur and the thicket */

  const spur = a.group('spur');
  const tussock = a.relief({ name: 'spur:great-tussock', outline: T.TUSSOCK, depth: depthAt(0.62, 0.99) + 0.8, thickness: 1.1, color: '#556332', shape: 'foliage', relief: 0.45 });
  spur.add(tussock);
  const tussockSmall = a.relief({ name: 'spur:small-tussock', outline: T.TUSSOCK_SMALL, depth: depthAt(0.44, 0.99) + 0.6, thickness: 0.7, color: '#4c5a2e', shape: 'foliage', relief: 0.45 });
  spur.add(tussockSmall);
  // grass of the spur: real blades that show the canvas toward the painter's eye and grass everywhere else
  const spurGrass = coloured(matOf(tussock), true);
  {
    const blades: THREE.BufferGeometry[] = [];
    const rand = sequence(81);
    for (const [ring, d, w, count] of [[T.TUSSOCK, depthAt(0.62, 0.99) + 0.8, 1.1, 760], [T.TUSSOCK_SMALL, depthAt(0.44, 0.99) + 0.6, 0.7, 420]] as const) {
      const us = ring.map((p) => p[0]);
      const u0 = Math.min(...us);
      const u1 = Math.max(...us);
      const heart = a.pixel((u0 + u1) / 2, 0.95, d + w * 0.35);
      const hy = a.ground(heart.x, heart.z);
      const R = (u1 - u0) * span(d) * 0.42;
      for (let k = 0; k < count; k++) {
        const ang = rand() * Math.PI * 2;
        const rr = Math.sqrt(rand()) * R * 0.55;
        const base = onGround(heart.x + Math.cos(ang) * rr, heart.z + Math.sin(ang) * rr * 0.7, -0.05);
        const out = 0.35 + rand() * 0.9;
        const tall = 0.7 + rand() * 0.85;
        const tip = V(base.x + Math.cos(ang) * out, hy + tall, base.z + Math.sin(ang) * out * 0.8);
        const mid = base.clone().lerp(tip, 0.5).add(V(0, tall * 0.25, 0));
        blades.push(tube([base, mid, tip], 0.022, 0.003, C('#34401f'), C('#b0ad62'), 3, 0, k));
      }
    }
    painted('spur:tussock-blades', blades, spur, spurGrass, null, true);
  }
  {
    // the spur's own grass, ahead of and around the descent, also in the painter's frame
    const tuft = tuftGeometry(77, 9);
    tuft.setAttribute('aPaint', new THREE.BufferAttribute(new Float32Array(tuft.getAttribute('position').count).fill(1), 1));
    const rand = sequence(82);
    const places: THREE.Matrix4[] = [];
    const cols: THREE.Color[] = [];
    const q = new THREE.Quaternion();
    // never in the band along the frame's edge, where the canvas gives way to lit paint
    const edgeBand = (p: THREE.Vector3) => inFrame(p, 0.03) && !inFrame(p, -0.035);
    for (let i = 0; i < 6000 && places.length < 760; i++) {
      const x = -4 + rand() * 13;
      const z = -1.6 - rand() * 13;
      const s = z - trackZ(x);
      if (s > -1.5 || !bounded(x, z)) continue;
      if (noise3(x * 0.7, 2.5, z * 0.7) < 0.35) continue;
      const p = onGround(x, z, -0.03);
      if ([[0, 0, 0], [0, 0.5, 0], [0.5, 0.4, 0], [-0.5, 0.4, 0], [0, 0.4, 0.5], [0, 0.4, -0.5]].some(([dx, dy, dz]) => edgeBand(V(p.x + dx, p.y + dy, p.z + dz)))) continue;
      q.setFromAxisAngle(V(0, 1, 0), rand() * Math.PI * 2);
      places.push(new THREE.Matrix4().compose(p, q, V(0.6 + rand() * 0.5, 0.28 + rand() * 0.35, 0.6 + rand() * 0.5)));
      cols.push(C('#6b7a3a').lerp(C('#a9a35e'), rand() * rand()).multiplyScalar(0.8 + rand() * 0.4));
    }
    const grass = new THREE.InstancedMesh(tuft, spurGrass, places.length);
    grass.name = 'spur:grass';
    grass.receiveShadow = true;
    places.forEach((m4, i) => {
      grass.setMatrixAt(i, m4);
      grass.setColorAt(i, cols[i]);
    });
    grass.instanceMatrix.needsUpdate = true;
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
    grass.computeBoundingSphere();
    spur.add(grass);
  }
  {
    // the signed stone lies in the grass: its top is the painted face, its body goes into the ground
    const g = a.group('spur:signed-stone');
    spur.add(g);
    const centre = a.fromGround(0.86, 0.935);
    const tops = T.LEDGE.map(([u, v]) => rayAtY(u, v, centre.y + 0.28));
    const d = -tops.reduce((s, p) => s + p.z, 0) / tops.length;
    const mat = paintOf('signed-stone', T.LEDGE, d, '#a39c86');
    const shape = tops.map((p) => new THREE.Vector2(p.x, p.z));
    const tris = THREE.ShapeUtils.triangulateShape(shape, []);
    const pos: number[] = [];
    const push = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, want: THREE.Vector3) => {
      const n = q.clone().sub(p).cross(r.clone().sub(p));
      if (n.dot(want) < 0) pos.push(p.x, p.y, p.z, r.x, r.y, r.z, q.x, q.y, q.z);
      else pos.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
    };
    const bottoms = tops.map((p) => V(p.x, a.ground(p.x, p.z) - 0.45, p.z));
    const cx = tops.reduce((s, p) => s + p.x, 0) / tops.length;
    const cz = tops.reduce((s, p) => s + p.z, 0) / tops.length;
    for (const [i, j, k] of tris) {
      push(tops[i], tops[j], tops[k], V(0, 1, 0));
      push(bottoms[i], bottoms[j], bottoms[k], V(0, -1, 0));
    }
    for (let i = 0; i < tops.length; i++) {
      const j = (i + 1) % tops.length;
      const out = tops[i].clone().add(tops[j]).multiplyScalar(0.5).sub(V(cx, 0, cz)).setY(0);
      push(tops[i], tops[j], bottoms[j], out);
      push(tops[i], bottoms[j], bottoms[i], out);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    painted('spur:signed-stone:slab', [shade(geo, stoneColour(C('#6e6a5a'), C('#bdb6a0'), 91))], g, mat, T.LEDGE);
    // three smaller stones broken off along its foot
    const rest: THREE.BufferGeometry[] = [];
    [[0.6, 0.55], [-0.35, 0.9], [1.4, 0.2]].forEach(([dx, dz], i) => {
      const p = onGround(cx + dx, cz - 0.9 - dz, 0.05);
      rest.push(rock(p, V(0.32, 0.2, 0.28), 92 + i, { base: C('#5d5a4c'), light: C('#a8a18a'), moss: LICHEN, mossy: 0.5, seat: 0.3 }));
    });
    lit('spur:signed-stone:fragments', rest, g);
    let minX = Infinity;
    let maxX = -Infinity;
    for (const p of tops) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
    }
    for (let t = 0; t <= 1.001; t += 0.25) {
      const x = minX + (maxX - minX) * t;
      let zs = tops.filter((p) => Math.abs(p.x - x) < 0.6).map((p) => p.z);
      if (!zs.length) zs = [cz];
      a.block(x, (Math.min(...zs) + Math.max(...zs)) / 2, Math.max(0.3, (Math.max(...zs) - Math.min(...zs)) / 2));
    }
  }
  {
    // the young trees of the thicket: three flowering masses at their own distances, stems free below
    const masses: Array<[string, Ring, number]> = [['thicket:left', T.THICKET_L, 13.6], ['thicket:middle', T.THICKET_M, 12.2], ['thicket:right', T.THICKET_R, 10.8]];
    const groups: THREE.Group[] = [];
    for (const [name, ring, d] of masses) {
      const g = a.relief({ name, outline: ring, depth: d, thickness: 2.4, color: '#3e4c2c', shape: 'foliage', relief: 0.4 });
      spur.add(g);
      groups.push(g);
      // flower sprays on its far side
      const rand = sequence(Math.round(d * 10));
      const flowers: THREE.BufferGeometry[] = [];
      for (let k = 0, tries = 0; k < 26 && tries < 400; tries++) {
        const u = Math.min(...ring.map((p) => p[0])) + rand() * 0.13;
        const v = 0.8 + rand() * 0.19;
        if (!inRing(ring, u, v) || !inRing(ring, u + 0.012, v - 0.014) || !inRing(ring, u - 0.012, v - 0.014)) continue;
        const c = a.pixel(u, v, d + 1.6 + rand() * 0.6);
        flowers.push(leafMass(c, V(0.18, 0.12, 0.18), 100 + k, C('#8f9466'), C('#e3e0b8')));
        k++;
      }
      lit(`${name}:flowers`, flowers, g);
    }
    // brush crowns carrying the left thicket past the frame edge: about fifteen mass centres in one
    // volume (u -.18..12, v .86..1.06, 11-12 m deep), in two vertex-coloured leaf crowns
    type Mass = { center: [number, number, number]; radius: [number, number, number] };
    const crownDark: Mass[] = [];
    const crownDeep: Mass[] = [];
    const rb = sequence(4417);
    for (let k = 0; k < 15; k++) {
      const u = -0.18 + rb() * 0.3;
      const v = 0.86 + rb() * 0.2;
      const c = a.pixel(u, v, 11 + rb() * 1);
      c.y = a.ground(c.x, c.z) + 0.6 + rb() * 1.8;
      const r = 0.42 + rb() * 0.54;
      const m: Mass = { center: [c.x, c.y, c.z], radius: [r, r * 0.8, r] };
      (k % 2 ? crownDark : crownDeep).push(m);
    }
    lit('thicket:left:brush', [leafCrown(crownDark, '#415027', 'toledo-brush-olive'), leafCrown(crownDeep, '#303d21', 'toledo-brush-deep')], spur);
    const stems: THREE.BufferGeometry[] = [];
    T.THICKET_STEMS.forEach((s, i) => {
      const d = i < 1 ? 13.9 : 12.5;
      const pts = s.map(([u, v]) => a.pixel(u, v, d));
      if (i < 3) {
        const f = onGround(pts[0].x, pts[0].z, -0.2);
        pts[0] = f;
      }
      stems.push(tube(pts, i < 3 ? 0.09 : 0.05, 0.03, BARK, C('#8c7b5c'), 7, 0.2, 110 + i));
    });
    painted('thicket:stems', stems, groups[1], coloured(matOf(groups[1])));
  }

  /* ================================================================== the track, the parapet, the crag */

  const track = a.group('track');
  const nearSteps = (x: number, z: number) => {
    let best = Infinity;
    for (let i = 0; i + 1 < STEPS.length; i++) {
      const [ax, az] = STEPS[i];
      const [bx, bz] = STEPS[i + 1];
      const ex = bx - ax;
      const ez = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
      best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t));
    }
    return Math.min(best, Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) - LOOKOUT.r);
  };
  /** dry-stone rubble: two stones below, one above, a flat coping stone, set along `yaw` */
  const rubble = (parts: THREE.BufferGeometry[], px: number, pz: number, yaw: number, seed: number, h = 0.72) => {
    const y = a.ground(px, pz);
    const rand = sequence(seed);
    const along = (d: number, up: number) => V(px + Math.cos(yaw) * d, y + up, pz - Math.sin(yaw) * d);
    const st = { base: C('#4a5250'), light: C('#9a9d90'), moss: LICHEN, mossy: 0.5, seat: 0.6, detail: 3, yaw, block: 0.6 };
    parts.push(rock(along(-0.27, 0.12), V(0.3, 0.26, 0.24), seed, { ...st, turn: rand() }));
    parts.push(rock(along(0.29, 0.12), V(0.29, 0.25, 0.25), seed + 1, { ...st, turn: rand() }));
    parts.push(rock(along(0.02 + (rand() - 0.5) * 0.2, h * 0.58), V(0.36, 0.2, 0.23), seed + 2, { ...st, turn: rand() }));
    parts.push(rock(along(0, h), V(0.56, 0.085, 0.28), seed + 3, { ...st, turn: 0, block: 0.8, moss: C('#7c8150'), mossy: 0.9 }));
  };
  {
    const pts: [number, number][] = [];
    for (let x = -27; x <= 27.01; x += 1.5) pts.push([x, trackZ(x)]);
    a.path('track:bed', pts, 2.5, '#8d8a78');
    const rear: [number, number][] = [];
    for (let z = 0.6; z <= REAR_END + 0.01; z += 1.2) rear.push([rearX(z), z]);
    a.path('track:rear', rear, 2.1, '#88846f');
    // the river parapet of the main track, broken by the gap down onto the spur
    const parts: THREE.BufferGeometry[] = [];
    let k = 0;
    for (let x = -26.5; x <= 26.5; x += 1.12) {
      if (x > -2.6 && x < 4.8) continue;
      const z = trackZ(x);
      const slope = (trackZ(x + 0.1) - trackZ(x - 0.1)) / 0.2;
      const nl = Math.hypot(slope, 1);
      const px = x + (slope / nl) * 1.62;
      const pz = z - (1 / nl) * 1.62;
      rubble(parts, px, pz, -Math.atan(slope), 1200 + k++);
      a.block(px, pz, 0.45);
    }
    // the parapet of the rear track on its river side
    for (let z = 2.6; z <= REAR_END; z += 1.12) {
      const x = rearX(z);
      const slope = (rearX(z + 0.1) - rearX(z - 0.1)) / 0.2;
      const nl = Math.hypot(slope, 1);
      const px = x - (1 / nl) * 1.38;
      const pz = z + (slope / nl) * 1.38;
      rubble(parts, px, pz, Math.PI / 2 - Math.atan(slope), 1500 + k++);
      a.block(px, pz, 0.45);
    }
    lit('track:parapets', parts.map(contactShade), track, stone);
  }
  {
    // the crag: wet stone along its faces over both tracks, boulders on the plateau
    const crag = a.group('crag');
    const parts: THREE.BufferGeometry[] = [];
    const rand = sequence(141);
    const isCrag = (x: number, z: number) => z - trackZ(x) > 1.3 && x - rearX(z) > 1.1;
    let n = 0;
    const put = (x0: number, z0: number, r: number, tall: number) => {
      // keep the walk clear: push the stone out of the track and rear-track half-widths plus its own reach
      const x = Math.max(x0, rearX(z0) + 1.11 + r);
      const z = Math.max(z0, trackZ(x0) + 1.28 + r);
      if (!isCrag(x, z) || nearSteps(x, z) < 1.8) return;
      const p = onGround(x, z, -0.12);
      if (inFrame(p, 0.05)) return;
      // exposure varies along each row by deterministic noise, so the tiers do not share one height
      const expo = 0.75 + 0.5 * noise3(x * 0.8 + 3, 0.2, z * 0.8);
      const sx = r * 1.15 * (0.8 + rand() * 0.6);
      const hy = r * tall * expo * (0.7 + rand() * 0.5);
      const g = rock(p, V(sx, hy, r), 150 + n, { base: C('#3e4340'), light: C('#9a988a'), moss: LICHEN, mossy: 0.6, seat: 0.99, detail: 3, weather: 0.85, block: 0.5 });
      // weld the underside into the slope: each vertex sinks toward the ground at its own x/z
      const wp = g.getAttribute('position');
      const top = p.y + 0.28 * hy;
      const bottom = p.y - 0.48 * hy;
      for (let i = 0; i < wp.count; i++) {
        const y = wp.getY(i);
        const blend = sm(top, bottom, y);
        const ground = height(wp.getX(i), wp.getZ(i)) - 0.35;
        wp.setY(i, y - Math.max(0, y - ground) * blend);
      }
      g.computeVertexNormals();
      parts.push(g);
      n++;
    };
    for (let x = 1.5; x <= 26; x += 1.5) for (const s of [2.2, 3.7]) put(x + (rand() - 0.5) * 0.8, trackZ(x) + s + (rand() - 0.5) * 0.5, 0.55 + rand() * 0.6, s < 3 ? 1.3 : 0.8);
    for (let z = 2.5; z <= 21; z += 1.4) for (const o of [2.1, 3.5]) put(rearX(z) + o + (rand() - 0.5) * 0.5, z + (rand() - 0.5) * 0.6, 0.55 + rand() * 0.6, o < 3 ? 1.35 : 0.8);
    const plateau: Array<[number, number, number]> = [
      [9.5, 10, 1.0], [4, 15, 0.9], [12.5, 15.5, 1.2], [16, 12, 1.3], [8, 18, 1.0], [20, 11, 1.2], [1.5, 19, 0.9],
      [-6.5, 6.5, 0.9], [-10, 10, 1.2], [-15, 7, 0.8], [-20, 12, 1.3], [-8.5, 16, 1.0],
    ];
    plateau.forEach(([x, z, r], i) => {
      if (nearSteps(x, z) < 1.4 || Math.abs(x - rearX(z)) < 1.4 + r) return;
      parts.push(rock(onGround(x, z, r * 0.15), V(r * 1.5, r * 0.75, r * 1.1), 190 + i, { base: C('#3e4340'), light: C('#9a988a'), moss: LICHEN, mossy: 0.7, seat: 0.35, detail: 3, weather: 0.9, block: 0.35 }));
      a.block(x, z, r);
    });
    // a rough bank between the rocks: one triangulated face over the steep slope beside both tracks
    const CELL = 0.26;
    const bankD = (x: number, z: number) => Math.min(z - trackZ(x) - 1.3, x - rearX(z) - 1.1);
    const bankAt = (x: number, z: number) => {
      const d = Math.max(0, Math.min(3, bankD(x, z)));
      const f = Math.min(sm(0, 0.45, d), 1 - sm(2.55, 3, d));
      const lift = 0.13 + 0.12 * noise3(x * 2.3, 0.5, z * 2.3) + 0.08 * noise3(x * 0.6 + 5, 0.5, z * 0.6);
      const y = height(x, z) + lift * f - 0.18 * (1 - f);
      // mossy olive slate and cool shadow grey, pale veins, wet earth at the foot near the grasses
      const col = C('#4d5634').lerp(C('#5d6367'), noise3(x * 3.1, 0.3, z * 3.1));
      col.lerp(C('#a3a596'), Math.max(0, noise3(x * 7, 1.1, z * 7) - 0.7) * 2);
      col.lerp(C('#3a3a2a'), (1 - sm(0, 0.8, d)) * 0.6);
      return { p: [x, y, z], c: [col.r, col.g, col.b] };
    };
    const bankPos: number[] = [];
    const bankCol: number[] = [];
    const emit = (v: { p: number[]; c: number[] }) => {
      bankPos.push(v.p[0], v.p[1], v.p[2]);
      bankCol.push(v.c[0], v.c[1], v.c[2]);
    };
    for (let x = -8; x < 28; x += CELL) {
      for (let z = 1; z < 22; z += CELL) {
        const cx = x + CELL / 2;
        const cz = z + CELL / 2;
        const d = bankD(cx, cz);
        if (d <= 0 || d >= 3 || nearSteps(cx, cz) < 1.2) continue;
        const a = bankAt(x, z);
        const b = bankAt(x + CELL, z);
        const c = bankAt(x + CELL, z + CELL);
        const e = bankAt(x, z + CELL);
        // winding (a, e, b) and (b, e, c) both face +Y
        for (const v of [a, e, b, b, e, c]) emit(v);
      }
    }
    if (bankPos.length) {
      const bank = new THREE.BufferGeometry();
      bank.setAttribute('position', new THREE.Float32BufferAttribute(bankPos, 3));
      bank.setAttribute('color', new THREE.Float32BufferAttribute(bankCol, 3));
      bank.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((bankPos.length / 3) * 2).fill(0), 2));
      bank.computeVertexNormals();
      parts.push(bank);
    }
    lit('crag:stones', parts.map(contactShade), crag, stone);
  }
  {
    // the stair cut into the crag: treads, kerbs of rough stone either side
    const g = a.group('stair');
    // each tread: dressed blocks with radiused edges on a dark mortar bed (stone.ts)
    const parts: THREE.BufferGeometry[] = [];
    let k = 0;
    let m = 0; // seeds for the added backings and footings, kept apart from the k stream
    for (let i = 0; i + 1 < STEPS.length; i++) {
      const [ax, az] = STEPS[i];
      const [bx, bz] = STEPS[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const yaw = Math.atan2(-(bz - az), bx - ax) + Math.PI / 2;
      const nx = -(bz - az) / len;
      const nz = (bx - ax) / len;
      const n = Math.round(len / 0.42);
      for (let j = 0; j < n; j++) {
        const t = (j + 0.5) / n;
        const x = ax + (bx - ax) * t;
        const z = az + (bz - az) * t;
        const y = height(x, z);
        parts.push(...dressedTread(V(x, y - 0.25 + 0.2, z), V(1.75, 0.55, 0.5), yaw, 200 + k++));
        // solid recessed backing under the tread, on a dark mortar bed (top at y - 0.01)
        parts.push(stoneBox(V(x, y - 0.755, z), V(1.94, 1.1, 0.45), yaw, 5000 + m++, C('#333129'), C('#575449')));
        // masonry footings on both flanks, buried to y - 1.35, bearing the overlapping rock faces
        for (const side of [-1, 1]) {
          const topOff = side > 0 ? 0.16 : 0.55;
          const fx = x + nx * side * 1.21;
          const fz = z + nz * side * 1.21;
          parts.push(stoneBox(V(fx, y + (topOff - 1.35) / 2, fz), V(0.46, topOff + 1.35, 0.47), yaw, 7000 + 2 * m + (side > 0 ? 1 : 0), C('#373b32'), C('#686859')));
        }
      }
      // continuous retaining masonry on both flanks: staggered courses of fitted stone on a buried footing.
      // Each stone bears on the stair's centre-line height, not the lateral grade, so the wall stands on the stair.
      const runLen = len + 0.1;
      const hash = (v: number) => {
        const s = Math.sin(v * 91.7 + 3.1) * 43758.5453;
        return s - Math.floor(s);
      };
      const nAlong = Math.max(2, Math.round(runLen / 0.5));
      const sp = runLen / nAlong;
      for (const side of [-1, 1]) {
        const topH = side > 0 ? 0.37 : 0.8;
        const COURSES = 4;
        const hk = (topH + 0.9) / COURSES;
        for (let c = 0; c < COURSES; c++) {
          const top = c === COURSES - 1;
          for (let j = 0; j <= nAlong; j++) {
            const s = -0.05 + (j + 0.5 * (c & 1)) * sp;
            if (s > len + 0.05) continue;
            const t = s / len;
            const x = ax + (bx - ax) * t;
            const z = az + (bz - az) * t;
            const bearing = height(x, z);
            const jit = hash(j * 7 + c * 3 + side * 5 + i * 11);
            const lx = x + nx * side * (1.12 + (jit - 0.5) * 0.05);
            const lz = z + nz * side * (1.12 + (jit - 0.5) * 0.05);
            const ly = bearing - 0.9 + (c + 0.5) * hk + (top ? 0.03 * jit : 0);
            const sc = 0.9 + 0.2 * hash(j * 13 + c * 5 + side * 3 + i * 17);
            const rY = (hk * 0.62 + (top ? 0.1 : 0.04)) * sc;
            const opts = { base: C('#4a4e48'), light: C('#a7a493'), moss: LICHEN, mossy: 0.6, seat: 0.88, detail: top ? 3 : 2, weather: 0.85, block: 0.7, turn: 0, yaw };
            parts.push(contactShade(rock(V(lx, ly, lz), V(0.34 * sc, rY, sp / 2 + 0.12), 260 + k++, opts)));
          }
        }
      }
      // steep cut-bank outcrops behind the negative flank: large overlapping rocky outcrops,
      // one per sample along the run, tapered and buried toward the lookout so the top stays out of the viewpoint
      for (let j = 0; j < n; j++) {
        const t = (j + 0.5) / n;
        const mx = ax + (bx - ax) * t;
        const mz = az + (bz - az) * t;
        const seed = i * 40 + j;
        const jit = (hash(seed * 3 + 1) - 0.5) * 0.14; // ±0.07 lateral jitter
        const ox = mx - nx * (1.65 + jit);
        const oz = mz - nz * (1.65 + jit);
        const dEdge = Math.hypot(mx - LOOKOUT.x, mz - LOOKOUT.z) - LOOKOUT.r;
        const f = Math.min(1, Math.max(0, dEdge / 1.5));
        const ry = (1.35 + 0.57 * hash(seed * 5 + 3)) * (0.35 + 0.65 * f);
        const oy = height(mx, mz) + 0.5 - (1 - f) * 0.6;
        const rx = 0.74 * (0.92 + 0.16 * hash(seed * 7 + 2));
        parts.push(contactShade(rock(V(ox, oy, oz), V(rx, ry, 0.65), 9000 + seed, { base: C('#374139'), light: C('#808873'), moss: LICHEN, mossy: 0.25, seat: 0.97, detail: 4, weather: 0.84, block: 0.34, turn: 0, yaw })));
      }
    }
    lit('stair:treads-and-kerbs', parts, g, stone);
  }
  {
    // the lookout: a round paved bastion with a crenellated parapet, a bench and a wayside cross
    const g = a.group('lookout');
    const { x: cx, z: cz, y: cy, r: R } = LOOKOUT;
    const parts: THREE.BufferGeometry[] = [];
    const pave = new THREE.CylinderGeometry(R + 0.2, R + 0.45, 3.4, 32, 1);
    pave.translate(cx, cy + 0.03 - 1.7, cz);
    parts.push(shade(pave, stoneColour(C('#5f625a'), C('#a9a797'), 301)));
    const gap = Math.atan2(STEPS[2][1] - cz, STEPS[2][0] - cx);
    const segs = 28;
    for (let i = 0; i < segs; i++) {
      const ang = (i / segs) * Math.PI * 2;
      const dAng = Math.abs(((ang - gap + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      if (dAng < 0.42) continue;
      const x = cx + Math.cos(ang) * (R + 0.15);
      const z = cz + Math.sin(ang) * (R + 0.15);
      // lower toward the city, so the view over it stays open
      const toward = Math.max(0, -Math.sin(ang));
      rubble(parts, x, z, -ang + Math.PI / 2, 2000 + i, 0.78 - 0.18 * toward);
    }
    // stone bench against the back of the parapet
    const bAng = gap + Math.PI;
    const bx = cx + Math.cos(bAng) * (R - 0.55);
    const bz = cz + Math.sin(bAng) * (R - 0.55);
    parts.push(stoneBox(V(bx, cy + 0.42, bz), V(1.7, 0.12, 0.5), -bAng + Math.PI / 2, 380));
    for (const s of [-0.65, 0.65]) {
      const px = bx + Math.cos(bAng + Math.PI / 2) * s;
      const pz = bz + Math.sin(bAng + Math.PI / 2) * s;
      parts.push(stoneBox(V(px, cy + 0.19, pz), V(0.3, 0.38, 0.42), -bAng + Math.PI / 2, 381));
    }
    lit('lookout:bastion', parts.map(contactShade), g, stone);
    // the wayside cross outside the parapet on the uphill side
    const crossAng = bAng + 0.7;
    const kx = cx + Math.cos(crossAng) * (R + 1.5);
    const kz = cz + Math.sin(crossAng) * (R + 1.5);
    const ky = a.ground(kx, kz);
    const cross = [
      stoneBox(V(kx, ky + 0.2, kz), V(1.2, 0.4, 1.2), crossAng, 390, STONE_DARK, STONE),
      stoneBox(V(kx, ky + 0.55, kz), V(0.8, 0.3, 0.8), crossAng, 391, STONE_DARK, STONE),
      stoneBox(V(kx, ky + 1.75, kz), V(0.22, 2.2, 0.22), crossAng, 392, STONE_DARK, STONE),
      stoneBox(V(kx, ky + 2.45, kz), V(0.95, 0.18, 0.2), crossAng, 393, STONE_DARK, STONE),
    ];
    lit('lookout:wayside-cross', cross, g);
    a.block(kx, kz, 0.6);
  }

  /* ================================================================== olives, cypresses, scrub */

  const trees = a.group('bank-trees');
  const olive = (name: string, x: number, z: number, h: number, seed: number) => {
    const rand = sequence(seed);
    const foot = onGround(x, z, -0.3);
    const wood: THREE.BufferGeometry[] = [];
    const leaves: THREE.BufferGeometry[] = [];
    // the old trunk twists and splits low into three limbs
    const split = foot.clone().add(V((rand() - 0.5) * 0.5, h * 0.3, (rand() - 0.5) * 0.5));
    wood.push(tube([foot, foot.clone().add(V(0.15, h * 0.12, -0.1)), split], 0.36, 0.26, BARK, BARK_LIT, 10, 0.35, seed));
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + rand();
      const reach = h * (0.25 + rand() * 0.15);
      const end = split.clone().add(V(Math.cos(ang) * reach, h * (0.3 + rand() * 0.25), Math.sin(ang) * reach));
      const elbow = split.clone().lerp(end, 0.5).add(V((rand() - 0.5) * 0.4, 0.2, (rand() - 0.5) * 0.4));
      wood.push(tube([split.clone(), elbow, end], 0.2, 0.06, BARK, BARK_LIT, 8, 0.3, seed + i));
      for (let k = 0; k < 3; k++) {
        const c = end.clone().add(V((rand() - 0.5) * 1.2, (rand() - 0.2) * 0.6, (rand() - 0.5) * 1.2));
        const r = h * (0.12 + rand() * 0.06);
        leaves.push(oliveBough(c, r, seed * 7 + i * 3 + k));
      }
    }
    const g = a.group(name);
    trees.add(g);
    lit(`${name}:wood`, wood, g);
    lit(`${name}:leaves`, leaves, g, vc2);
    a.block(x, z, 0.45);
  };
  olive('olive:bank-1', -12.5, 4.2, 4.6, 401);
  olive('olive:bank-2', -17.5, 6.2, 5.2, 402);
  olive('olive:plateau', -7.5, 14.5, 4.8, 403);
  olive('olive:by-the-lookout', 10.5, 14.2, 4.2, 404);
  olive('olive:track-end', 23, 8.5, 5.0, 405);
  [[9.5, 6.8, 11, 1.25], [13.5, 8.2, 9, 1.0], [18.5, 7.0, 12.5, 1.35], [-21.5, 8.5, 10, 1.1], [3.5, 15.5, 10.5, 1.2]].forEach(([x, z, h, w], i) => {
    const g = a.group(`cypress:${i + 1}`);
    trees.add(g);
    lit(`cypress:${i + 1}:tree`, cypress(onGround(x, z, -0.2), h, w, 420 + i), g, vc2);
    a.block(x, z, 0.5);
  });
  {
    // broom and thyme on the banks beside the spur, all outside the painter's frame
    const parts: THREE.BufferGeometry[] = [];
    const rand = sequence(441);
    let made = 0;
    for (let i = 0; i < 400 && made < 34; i++) {
      const x = -13 + rand() * 25;
      const z = trackZ(x) - 2.4 - rand() * 14;
      const r = 0.35 + rand() * 0.45;
      const p = onGround(x, z, r * 0.4);
      if (inFrame(p.clone().add(V(0, r, 0)), 0.04) || inFrame(p.clone().add(V(0, -r, 0)), 0.04)) continue;
      if (Math.abs(x - 1.2) < 2.2 && z > -9) continue; // keep the descent clear
      parts.push(leafMass(p, V(r * 1.3, r * 0.8, r * 1.2), 450 + i, C('#2c3720'), C('#7c8048')));
      a.block(x, z, r * 0.8);
      made++;
    }
    lit('bank:scrub', parts, trees);
  }

  /* ================================================================== the muleteer and his donkey on the track */

  {
    const g = a.group('muleteer');
    const x = -13.5;
    const z = trackZ(x) + 0.1;
    const y = a.ground(x, z);
    g.position.set(x, y, z);
    g.rotation.y = 0.35;
    const coat = '#6b6358';
    const dark = '#2e2a24';
    // donkey, walking toward the painter
    a.ellipsoid('donkey:barrel', [0, 0.82, 0], [0.62, 0.3, 0.27], coat, g);
    a.ellipsoid('donkey:chest', [0.45, 0.85, 0], [0.28, 0.3, 0.25], coat, g);
    a.ellipsoid('donkey:croup', [-0.48, 0.88, 0], [0.3, 0.28, 0.26], coat, g);
    a.limb('donkey:neck', [0.55, 0.95, 0], [0.82, 1.25, 0], 0.17, 0.12, coat, g);
    a.limb('donkey:head', [0.82, 1.25, 0], [1.1, 1.02, 0], 0.12, 0.08, coat, g);
    a.ellipsoid('donkey:muzzle', [1.12, 1.0, 0], [0.08, 0.07, 0.07], '#c8bfae', g);
    for (const s of [-1, 1]) {
      a.limb('donkey:ear', [0.8, 1.33, s * 0.05], [0.72, 1.62, s * 0.11], 0.04, 0.02, coat, g);
      a.limb('donkey:foreleg', [0.48, 0.7, s * 0.13], [0.5, 0.05, s * 0.13], 0.06, 0.04, coat, g);
      a.limb('donkey:hindleg', [-0.5, 0.75, s * 0.14], [-0.55, 0.05, s * 0.14], 0.08, 0.04, coat, g);
      // panniers of esparto either side
      a.ellipsoid('donkey:pannier', [-0.05, 0.82, s * 0.4], [0.34, 0.28, 0.16], '#8a6e44', g);
    }
    a.box('donkey:pack-saddle', [-0.05, 1.12, 0], [0.7, 0.14, 0.6], '#5a3a28', g);
    a.limb('donkey:tail', [-0.75, 0.95, 0], [-0.88, 0.5, 0], 0.03, 0.02, dark, g);
    a.limb('donkey:mane', [0.55, 1.05, 0], [0.8, 1.34, 0], 0.04, 0.03, dark, g);
    // the muleteer in a dark cloak and wide hat, staff in hand, at the donkey's head
    const m = new THREE.Group();
    m.position.set(1.35, 0, 0.55);
    g.add(m);
    a.limb('muleteer:cloak', [0, 0.05, 0], [0, 1.42, 0], 0.36, 0.2, '#2c2a2c', m);
    a.ellipsoid('muleteer:shoulders', [0, 1.4, 0], [0.24, 0.12, 0.18], '#2c2a2c', m);
    a.ellipsoid('muleteer:head', [0, 1.6, 0], [0.1, 0.12, 0.1], '#8a6a52', m);
    a.limb('muleteer:hat-brim', [0, 1.7, 0], [0, 1.72, 0], 0.27, 0.27, '#1f1d1b', m);
    a.limb('muleteer:hat-crown', [0, 1.71, 0], [0, 1.84, 0], 0.12, 0.1, '#1f1d1b', m);
    a.limb('muleteer:arm', [0.18, 1.35, 0.05], [0.3, 1.05, 0.2], 0.06, 0.05, '#2c2a2c', m);
    a.limb('muleteer:staff', [0.34, 0.0, 0.25], [0.28, 1.75, 0.2], 0.022, 0.018, '#5a4a36', m);
    a.limb('muleteer:halter', [0.25, 1.0, 0.1], [-0.25, 1.0, -0.55], 0.008, 0.008, '#3a2c20', m);
    a.block(x, z, 0.9);
  }

  /* ================================================================== olive groves on the banks, outside the frame */

  {
    // one old olive, instanced in loose groves over the shoulder and the far bank
    const rand = sequence(777);
    const parts: THREE.BufferGeometry[] = [];
    const foot = V(0, -0.4, 0);
    const split = V(0.1, 1.5, 0.05);
    parts.push(tube([foot, V(0.12, 0.7, -0.05), split], 0.26, 0.18, BARK, BARK_LIT, 7, 0.3, 5));
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.4;
      const end = split.clone().add(V(Math.cos(ang) * 1.3, 1.3 + rand() * 0.6, Math.sin(ang) * 1.3));
      parts.push(tube([split.clone(), split.clone().lerp(end, 0.5).add(V(0, 0.2, 0)), end], 0.13, 0.05, BARK, BARK_LIT, 6, 0.3, 6 + i));
      parts.push(leafMass(end.clone().add(V(0, 0.25, 0)), V(1.3, 0.85, 1.3), 30 + i, OLIVE_DARK, OLIVE_LIT));
    }
    parts.push(leafMass(V(0.1, 3.4, 0), V(1.4, 0.9, 1.4), 40, OLIVE_DARK, OLIVE_LIT));
    const proto = join(parts);
    const mats: THREE.Matrix4[] = [];
    const cols: THREE.Color[] = [];
    const q = new THREE.Quaternion();
    for (let i = 0; i < 9000 && mats.length < 320; i++) {
      const ang = (rand() * 2 - 1) * Math.PI;
      if (Math.abs(ang) < 0.52) continue;
      const r = 36 + Math.pow(rand(), 0.7) * 230;
      const x = Math.sin(ang) * r;
      const z = -Math.cos(ang) * r;
      if (shore(x, z).d < 6) continue;
      // in groves: rows of the terraces where the noise is high
      if (noise3(x * 0.025, 0.7, z * 0.025) < 0.5 || Math.abs(Math.sin(x * 0.13 + z * 0.07)) < 0.25) continue;
      const y = a.ground(x, z);
      if (y < RIVER + 1.5) continue;
      const p = V(x, y, z);
      const sc = 0.75 + rand() * 0.6;
      if (inFrame(p, 0.04) || inFrame(V(x, y + 4.5 * sc, z), 0.04)) continue;
      q.setFromAxisAngle(V(0, 1, 0), rand() * Math.PI * 2);
      mats.push(new THREE.Matrix4().compose(p, q, V(sc, sc * (0.85 + rand() * 0.3), sc)));
      // farther trees take the grey-green of the air, as the studies paint them
      const f = (0.75 + rand() * 0.4) * (1 + 0.65 * sm(45, 260, r));
      cols.push(new THREE.Color(f * 0.97, f, f * 1.04));
    }
    const groves = new THREE.InstancedMesh(proto, vc, mats.length);
    groves.name = 'olive-groves';
    groves.castShadow = true;
    groves.receiveShadow = true;
    mats.forEach((m4, i) => {
      groves.setMatrixAt(i, m4);
      groves.setColorAt(i, cols[i]);
    });
    groves.instanceMatrix.needsUpdate = true;
    if (groves.instanceColor) groves.instanceColor.needsUpdate = true;
    groves.computeBoundingSphere();
    a.scene.add(groves);
  }

  /* ================================================================== dry country outside the frame: scrub and outcrops */

  {
    // The banks and shoulders the painter does not show are the studies' scrubby hill country:
    // clumps of grey-green scrub and broom and pale weathered limestone breaking the modelled
    // grass from the walk out to where the studies' own distant ground takes over.
    const rand = sequence(4242);
    const lump = (seed: number, dark: THREE.Color, light: THREE.Color, r: THREE.Vector3) => {
      const g = new THREE.IcosahedronGeometry(1, 1);
      const pos = g.getAttribute('position');
      const p = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i);
        p.multiplyScalar(0.7 + 0.55 * noise3(p.x * 2.2 + seed, p.y * 2.2, p.z * 2.2 - seed));
        if (p.y < -0.2) p.y = -0.2;
        pos.setXYZ(i, p.x, p.y, p.z);
      }
      g.scale(r.x, r.y, r.z);
      g.translate(0, r.y * 0.55, 0);
      g.computeVertexNormals();
      const n = g.getAttribute('normal');
      const out: number[] = [];
      const c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        c.copy(dark).lerp(light, Math.max(0, Math.min(1, 0.25 + 0.55 * n.getY(i) + 0.3 * noise3(pos.getX(i) * 3, pos.getY(i) * 3 + seed, pos.getZ(i) * 3))));
        out.push(c.r, c.g, c.b);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(out, 3));
      return prep(g);
    };
    const kinds: Array<{ geo: THREE.BufferGeometry; n: number; size: [number, number] }> = [
      { geo: lump(3, C('#2e3729'), C('#7e8968'), V(0.9, 0.55, 0.85)), n: 1300, size: [0.8, 2.1] },
      { geo: lump(9, C('#3d3d26'), C('#9b9560'), V(0.7, 0.5, 0.7)), n: 600, size: [0.7, 1.6] },
      {
        geo: rock(V(0, 0.2, 0), V(1.3, 0.6, 1.0), 4100, { base: C('#4f4d44'), light: C('#b2aa92'), moss: LICHEN, mossy: 0.4, seat: 0.3, detail: 2, weather: 0.9, block: 0.4 }),
        n: 300,
        size: [0.8, 3.2],
      },
    ];
    const q = new THREE.Quaternion();
    const up = V(0, 1, 0);
    kinds.forEach((k, ki) => {
      const mats: THREE.Matrix4[] = [];
      const cols: THREE.Color[] = [];
      for (let i = 0; i < k.n * 12 && mats.length < k.n; i++) {
        const ang = (rand() * 2 - 1) * Math.PI;
        if (Math.abs(ang) < 0.46) continue;
        const r = 30 + Math.pow(rand(), 0.85) * 240;
        const x = Math.sin(ang) * r;
        const z = -Math.cos(ang) * r;
        if (shore(x, z).d < 4) continue;
        // in drifts, thinning where the grass runs clean
        const drift = noise3(x * 0.04 + ki, 1.3, z * 0.04);
        if (drift < (ki === 2 ? 0.6 : 0.4)) continue;
        const y = a.ground(x, z);
        if (y < RIVER + 0.8) continue;
        const sc = k.size[0] + (k.size[1] - k.size[0]) * rand() * (0.6 + 0.4 * sm(40, 200, r));
        const p = V(x, y - (ki === 2 ? 0.15 * sc : 0.05), z);
        if (inFrame(p, 0.05) || inFrame(V(x, y + 2 * sc, z), 0.05)) continue;
        if (r < RANGE + 4 && (bounded(x, z) || Math.abs(z - trackZ(x)) < 3)) continue;
        q.setFromAxisAngle(up, rand() * Math.PI * 2);
        mats.push(new THREE.Matrix4().compose(p, q, V(sc * (0.8 + rand() * 0.4), sc * (0.7 + rand() * 0.5), sc)));
        // the pale stone is already near the air's value: it only greys a little with distance
        const f = ki === 2 ? (0.62 + rand() * 0.25) * (1 + 0.15 * sm(50, 260, r)) : (0.8 + rand() * 0.35) * (1 + 0.5 * sm(50, 260, r));
        cols.push(new THREE.Color(f * 0.97, f, f * 1.03));
      }
      const inst = new THREE.InstancedMesh(k.geo, vc, mats.length);
      inst.name = ['scrub:grey-green', 'scrub:broom', 'outcrops:limestone'][ki];
      inst.castShadow = ki === 2;
      inst.receiveShadow = true;
      mats.forEach((m4, i) => {
        inst.setMatrixAt(i, m4);
        inst.setColorAt(i, cols[i]);
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      a.scene.add(inst);
    });
  }

  /* ================================================================== the river passing below the painter's left */

  {
    const pos: number[] = [];
    const col: number[] = [];
    const pts: THREE.Vector3[] = [];
    const widths: number[] = [];
    for (let i = 9; i < RIVER_LINE.length; i++) {
      const [x, z, w] = RIVER_LINE[i];
      pts.push(V(x, 0, z));
      widths.push(w + 3);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const n = 80;
    const deep = C('#14262a');
    const light = C('#5f7c7a');
    for (let i = 0; i < n; i++) {
      const t0 = i / n;
      const t1 = (i + 1) / n;
      const quad: THREE.Vector3[] = [];
      for (const t of [t0, t1]) {
        const p = curve.getPointAt(t);
        const tg = curve.getTangentAt(t);
        const w = widths[Math.min(widths.length - 1, Math.floor(t * (widths.length - 1)))];
        quad.push(V(p.x - tg.z * w, RIVER - 0.08, p.z + tg.x * w), V(p.x + tg.z * w, RIVER - 0.08, p.z - tg.x * w));
      }
      const [a0, b0, a1, b1] = quad;
      for (const p of [a0, a1, b0, b0, a1, b1]) {
        pos.push(p.x, p.y, p.z);
        const c = deep.clone().lerp(light, 0.5 * noise3(p.x * 0.08, 0, p.z * 0.3) * noise3(p.x * 0.5, 1, p.z * 0.12));
        col.push(c.r, c.g, c.b);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const water = a.material('#ffffff');
    water.vertexColors = true;
    water.roughness = 0.22;
    water.metalness = 0.15;
    water.side = THREE.DoubleSide;
    mesh('river:downstream', geo, water, a.scene, false);
  }

  /* ================================================================== grass over the banks, the crag and the plateau */

  {
    const tuft = tuftGeometry(1599);
    const places: Array<{ p: THREE.Vector3; s: number; sy: number; c: THREE.Color }> = [];
    const rand = sequence(1600);
    const g0 = C('#4e5c2a');
    const g1 = C('#a19a58');
    for (let i = 0; i < 20000 && places.length < 3600; i++) {
      const x = -27 + rand() * 54;
      const z = -20 + rand() * 40;
      if (x * x + z * z > RANGE * RANGE) continue;
      const s = z - trackZ(x);
      if (Math.abs(s) < 1.45) continue;
      if (onSteps(x, z) || Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) < LOOKOUT.r + 0.6) continue;
      if (s > 0 && z < REAR_END + 0.5 && Math.abs(x - rearX(z)) < 1.6) continue;
      if (s < -21) continue;
      if (noise3(x * 0.4, 0.5, z * 0.4) < 0.3) continue;
      const p = onGround(x, z);
      if ([[0, 0, 0], [0, 1.2, 0], [1, 0.9, 0], [-1, 0.9, 0], [0, 0.9, 1], [0, 0.9, -1]].some(([dx, dy, dz]) => inFrame(V(p.x + dx, p.y + dy, p.z + dz), 0.07))) continue;
      const tight = nearSteps(p.x, p.z) < 1.85;
      places.push({ p, s: (0.7 + rand() * 0.7) * (tight ? 0.48 : 1), sy: (0.45 + rand() * 0.7) * (tight ? 0.4 : 1), c: g0.clone().lerp(g1, rand() * rand()).multiplyScalar(0.8 + rand() * 0.45) });
    }
    const grass = new THREE.InstancedMesh(tuft, vc2, places.length);
    grass.name = 'grass';
    grass.receiveShadow = true;
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = V(0, 1, 0);
    places.forEach((gp, i) => {
      q.setFromAxisAngle(up, rand() * Math.PI * 2);
      m4.compose(gp.p, q, V(gp.s, gp.sy, gp.s));
      grass.setMatrixAt(i, m4);
      grass.setColorAt(i, gp.c);
    });
    grass.instanceMatrix.needsUpdate = true;
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
    grass.computeBoundingSphere();
    a.scene.add(grass);
  }
  void GRASS;
  void trackY;
  void bounded;
}

export const createWorld = makeAtelier({
  id: 'toledo',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  // storm: dark blue-green overhead, the low sky a little lighter behind the city, slate below
  sky: ['#33494b', '#55706f', '#2d3b3b'],
  floor: ['#3f4a2c', '#232a1b'],
  horizon: HORIZON,
  range: RANGE,
  depth: FAR,
  height,
  bounded,
  // the storm light breaks through behind the painter on his left: the city's faces toward him and the hill tops are lit
  cast: [-0.5, 0.8, 0.55],
  // one storm sky over every turn; the side studies' repeats of the city and its pale bridge are cleared to it
  continuity: { cloud: '#a9b8b3', shade: '#2a3b3c', clearRange: [0.95, 0.8] },
  build,
  landscape: TOLEDO_LANDSCAPE,
});
