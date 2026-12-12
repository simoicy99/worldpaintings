import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { loadPortraits } from '../../atelier/portrait';
import type { Furniture } from './furniture';
import type { Room } from './room';
import { grow } from './camera';
import type { Fabric, Garment } from './dress';
import { Dresser } from './dress';
import { buildBedding } from './bedding';
import { FigurePaint, clothSwatch, loadClothDetail, type Region } from './figpaint';
import { CAST, CUP, cupAxis, painted, type Person } from './people';
import { Rig, loadBody } from './skeleton';
import * as T from './traces';

/**
 * Painted-plane depths of the figures (forward distances), nearest first. They order the
 * painted outlines (which nearer figure owns a shared pixel) and keep the furniture's NEARER
 * counts; the bodies themselves are modelled in the round about them (people.ts).
 */
export const DEPTH = {
  crito: 5.45,
  boy: 5.65,
  cup: 5.9,
  socrates: 5.95,
  mournersNear: 6.28,
  plato: 6.32,
  bedding: 6.38,
  mournersFar: 7.0,
  doorMan: 7.35,
} as const;

/** painted regions (owner ids used by people.ts): a figure only carries pixels of its own */
const REGIONS: Region[] = [
  { id: 1, outline: grow(T.CRITO), depth: DEPTH.crito },
  { id: 2, outline: grow(T.BOY), depth: DEPTH.boy },
  { id: 3, outline: T.CUP, depth: DEPTH.cup },
  { id: 4, outline: grow(T.SOCRATES), depth: DEPTH.socrates },
  { id: 5, outline: grow(T.SOCRATES_ARM, 2), depth: DEPTH.socrates - 0.01 },
  { id: 6, outline: grow(T.MOURNERS_NEAR), depth: DEPTH.mournersNear },
  { id: 7, outline: grow(T.PLATO), depth: DEPTH.plato },
  { id: 8, outline: grow(T.MOURNERS_FAR), depth: DEPTH.mournersFar },
  { id: 9, outline: grow(T.DOOR_MAN), depth: DEPTH.doorMan },
  { id: 10, outline: grow(T.BEDDING), depth: DEPTH.bedding },
];

interface Built {
  person: Person;
  group: THREE.Group;
  body: THREE.BufferGeometry;
  garments: Garment[];
  head: { center: THREE.Vector3; height: number; facing: THREE.Vector3; bow: number };
  /** with a portrait: the neck from inside the collar up into the portrait's own neck stump */
  neck: THREE.BufferGeometry | null;
  /** the portrait's skin colour round its neck cut (linear), when measured */
  neckSkin: THREE.Color | null;
  /** per body vertex, 0..1: how far it has turned into the portrait's skin (just under its cut) */
  neckGrade: Float32Array | null;
  /** body vertices on the open rim the neck bridge starts from (joined to a portrait's neck ring) */
  rim: number[] | null;
  /** the plane of the portrait's neck ring (the bridge's top), when joined to one */
  ringPlane: { axis: THREE.Vector3; at: THREE.Vector3 } | null;
}

export async function buildFigures(a: AtelierContext, room: Room, furniture: Furniture): Promise<void> {
  /* ----- painted outlines: erase the figures from the wall paint and rank their ownership ----- */
  const outline = (name: string, o: [number, number][], depth: number, thickness: number, shape: 'cloth' | 'rounded', relief: number, base = true) => {
    // same volume as the former reliefs, so the walkable floor they block is unchanged; never drawn
    const g = a.relief({ name, outline: o, depth, thickness, color: '#000000', shape, relief, base });
    const v = g.getObjectByName(`${name}:volume`);
    if (v) {
      v.visible = false;
      v.castShadow = false;
    }
    return g;
  };
  outline('crito', grow(T.CRITO), DEPTH.crito, 0.62, 'cloth', 0.4);
  outline('boy', grow(T.BOY), DEPTH.boy, 0.42, 'rounded', 0.45);
  outline('cup', T.CUP, DEPTH.cup, 0.1, 'rounded', 0.5, false);
  outline('socrates', grow(T.SOCRATES), DEPTH.socrates, 0.6, 'cloth', 0.3, false);
  outline('socrates-arm', grow(T.SOCRATES_ARM, 2), DEPTH.socrates - 0.01, 0.12, 'rounded', 0.5, false);
  outline('mourners-near', grow(T.MOURNERS_NEAR), DEPTH.mournersNear, 0.7, 'cloth', 0.4);
  outline('plato', grow(T.PLATO), DEPTH.plato, 0.3, 'cloth', 0.62);
  outline('bedding', grow(T.BEDDING), DEPTH.bedding, 0.88, 'cloth', 0.35, false);
  outline('mourners-far', grow(T.MOURNERS_FAR), DEPTH.mournersFar, 0.62, 'cloth', 0.4);
  outline('door-man', grow(T.DOOR_MAN), DEPTH.doorMan, 0.26, 'cloth', 0.62);
  // footprints kept from the former modelled bodies (Plato, the man at the door, the man beyond the frame)
  a.rectBlock(-2.22, -6.66, -1.0, -6.04);
  a.rectBlock(-1.42, -7.6, -0.87, -7.14);
  a.block(3.42, -7.08, 0.3);

  /* ----- bodies in the round, posed once, dressed ----- */
  const P = painted(a);
  const [body, portraits, clothDetail] = await Promise.all([
    loadBody(),
    loadPortraits().catch((e: unknown) => {
      console.warn('socrates: portrait heads unavailable, keeping the bodies\' own heads', e);
      return null;
    }),
    loadClothDetail(),
  ]);
  const people = a.group('people');
  // the portrait module owns its textures; the atelier removes this root on close (and on a failed build)
  if (portraits) a.scene.addEventListener('removed', () => portraits.dispose());
  const built: Built[] = [];
  for (const person of CAST) {
    let rig = new Rig(body, person.build);
    person.pose(rig, P);
    const group = new THREE.Group();
    group.name = person.name;
    people.add(group);
    // the portrait at its painted place and size, its chin kept where the body's own chin was
    const h = rig.portrait();
    const up = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3().crossVectors(h.facing, new THREE.Vector3(0, 1, 0)).normalize(), h.bow);
    h.center.addScaledVector(up, (person.headH - h.height) * 0.5);
    h.height = person.headH;
    let end: THREE.Vector3 | null = null;
    let stump = 0;
    let ho: THREE.Object3D | null = null;
    if (portraits) {
      ho = portraits.add(group, { name: person.name, variant: person.variant, center: h.center.clone(), facing: h.facing.clone(), height: h.height, bow: h.bow });
      const info = ho.userData.portrait as { neck?: THREE.Vector3 } | undefined;
      end = info?.neck ? ho.localToWorld(info.neck.clone()) : h.center.clone().addScaledVector(up, -h.height * 0.6);
      stump = stumpRadius(ho, h.height);
      // pose again with the body's neck carried under the portrait's own neck (a few cm at most),
      // its collar a little above the stump's cut so the stump's flare sinks into the shoulders
      const bias = end.clone().sub(rig.head('neck01').addScaledVector(up, -0.012));
      if (bias.length() > 0.004) {
        rig = new Rig(body, person.build);
        rig.headBias.copy(bias);
        person.pose(rig, P);
      }
    }
    const pos = rig.skin();
    const d = new Dresser(rig, body, pos);
    person.dress(d, P);
    // a portrait that publishes its own ordered neck rim is joined to it exactly; an older head
    // (no rim) keeps the guessed tube into its stump
    const rim = ho ? portraitRim(ho, person.name, h.facing) : null;
    const joined = rim ? ringNeck(rig, pos, rim) : null;
    if (joined) {
      built.push({ person, group, body: joined.body, neck: joined.neck, neckSkin: rim!.skin ?? portraitNeckColour(group, person.name, rim!.centre), neckGrade: null, rim: joined.rim, ringPlane: { axis: rim!.axis, at: rim!.centre }, garments: d.garments, head: h });
      continue;
    }
    const neck = end ? neckGeometry(rig, pos, end, up, stump) : null;
    const neckSkin = neck && end ? portraitNeckColour(group, person.name, end) : null;
    const bodyGeo = bodyGeometry(rig, pos, !portraits, end ? { end, up } : undefined);
    built.push({ person, group, body: bodyGeo, neck, neckSkin, neckGrade: end ? neckGrade(rig, pos, end, up) : null, rim: null, ringPlane: null, garments: d.garments, head: h });
  }
  const cup = buildCup(a);
  people.add(cup);
  const bedding = buildBedding();

  /* ----- what the painter saw: one depth buffer of every figure from his eye ----- */
  const fp = new FigurePaint(a, REGIONS);
  fp.setClothDetail(clothDetail);
  for (const b of built) {
    fp.occlude(b.body);
    if (b.neck) fp.occlude(b.neck);
    for (const g of b.garments) fp.occlude(g.geo);
    fp.occludeSphere(b.head.center, b.head.height * 0.5);
  }
  fp.occlude(cup.geometry);
  for (const g of bedding) fp.occlude(g.geo);

  // skin measured from the painted faces before those pixels are kept for the portraits
  const skins = built.map((b) => colours(fp, b.person.skin, b.person.owner, 0.8));
  if (portraits) for (const b of built) fp.reserveHead(b.head.center, b.head.height * 0.6);
  for (const [i, b] of built.entries()) {
    const owner = b.person.owner;
    const skin = skins[i];
    const cav = skinHollows(b.body);
    // an open rim has neighbours on one side only: its measured hollow is meaningless there, and
    // the bridge starts from the plain skin value
    if (b.rim) for (const i of b.rim) cav[i] = 0.22;
    b.body.setAttribute('aCav', new THREE.BufferAttribute(cav, 1));
    const sb = fp.bake(b.body, owner, 1, false, srgb(skin.lit));
    settle(skin, sb.mean, 0.8);
    const bm = new THREE.Mesh(b.body, fp.material(skin.lit, skin.shade, { rough: 0.7, skin: true }));
    if (b.neckSkin && b.neckGrade) {
      // the top of the body's own neck, just under the portrait's cut, takes the portrait's skin
      const g = b.neckGrade;
      const col = new Float32Array(g.length * 3);
      for (let i = 0; i < g.length; i++) {
        col[i * 3] = THREE.MathUtils.lerp(1, b.neckSkin.r / Math.max(skin.lit.r, 1e-3), g[i]);
        col[i * 3 + 1] = THREE.MathUtils.lerp(1, b.neckSkin.g / Math.max(skin.lit.g, 1e-3), g[i]);
        col[i * 3 + 2] = THREE.MathUtils.lerp(1, b.neckSkin.b / Math.max(skin.lit.b, 1e-3), g[i]);
      }
      b.body.setAttribute('color', new THREE.BufferAttribute(col, 3));
      bm.material.vertexColors = true;
    }
    bm.name = `${b.person.name}:body`;
    bm.castShadow = bm.receiveShadow = true;
    b.group.add(bm);
    if (b.neck) {
      fp.bake(b.neck, owner, 1, false, srgb(skin.lit));
      // the neck turns from the body's skin at the collar to the portrait's own skin at its cut,
      // so walking round there is no step in colour where the two meet; without a measured
      // portrait colour, the deeper tone of a neck in shadow under the jaw
      const top = b.neckSkin ?? skin.lit.clone().multiplyScalar(0.7);
      shadeAlong(b.neck, skin.lit, top);
      // joined to a ring, the bridge's top shades as the head's own skin does (no room fill there)
      const fade = b.ringPlane ? { ...b.ringPlane, span: 0.025 } : undefined;
      const nm = new THREE.Mesh(b.neck, fp.material(top, top.clone().multiplyScalar(0.42), { rough: 0.7, skin: true, fade }));
      nm.material.vertexColors = true;
      nm.name = `${b.person.name}:neck`;
      nm.castShadow = nm.receiveShadow = true;
      b.group.add(nm);
    }
    // one cloth is one colour: the pieces of the same fabric (tunic, mantle, lap) settle together,
    // weighted by how much of each the painter saw, so their overlaps never show as a patchwork
    const pooled = new Map<string, { sum: THREE.Color; n: number }>();
    for (const g of b.garments) {
      const gb = fp.bake(g.geo, owner, 2, g.cloth, srgb(new THREE.Color(g.fabric.lit)));
      if (!gb.mean) continue;
      const k = g.fabric.lit;
      const acc = pooled.get(k) ?? { sum: new THREE.Color(0, 0, 0), n: 0 };
      acc.sum.add(gb.mean.clone().multiplyScalar(gb.seen));
      acc.n += gb.seen;
      pooled.set(k, acc);
    }
    const fabricColour = new Map<string, { lit: THREE.Color; shade: THREE.Color }>();
    for (const g of b.garments) {
      if (fabricColour.has(g.fabric.lit)) continue;
      const c = colours(fp, g.fabric, owner, 1);
      const acc = pooled.get(g.fabric.lit);
      settle(c, acc ? acc.sum.clone().multiplyScalar(1 / acc.n) : null, 1);
      fabricColour.set(g.fabric.lit, c);
    }
    for (const g of b.garments) {
      const c = fabricColour.get(g.fabric.lit)!;
      const m = new THREE.Mesh(g.geo, fp.material(c.lit, c.shade, { cloth: g.cloth, closed: g.closed, swatch: clothSwatch(g.fabric.lit) }));
      m.name = g.name;
      m.castShadow = m.receiveShadow = true;
      b.group.add(m);
    }
  }
  for (const g of bedding) {
    fp.bake(g.geo, [10], 2, g.cloth);
    const c = colours(fp, g.fabric, [10], 1);
    const m = new THREE.Mesh(g.geo, fp.material(c.lit, c.shade, { cloth: g.cloth, swatch: clothSwatch(g.fabric.lit) }));
    m.name = g.name;
    m.castShadow = m.receiveShadow = true;
    furniture.bed.add(m);
  }
  fp.bake(cup.geometry, [3], 1);
  const cc = colours(fp, { lit: '#9a4a28', shade: '#4a1e10', sample: [0.525, 0.458, 0.006] }, [3], 0.8);
  const cupMat = cup.material as THREE.Material;
  cup.material = fp.material(cc.lit, cc.shade, { rough: 0.5 });
  cupMat.dispose();
  fp.release();

  const soc = built.find((b) => b.person.name === 'socrates')!;
  const plato = built.find((b) => b.person.name === 'plato')!;

  /* ----- the five measured points (references/socrates/anchors.json), each marked where the
     painter's ray through it first meets the surface it names: never an empty point ----- */
  const scene = a.scene;
  scene.updateMatrixWorld(true);
  const linen = soc.group.getObjectByName('socrates:linen-lap') ?? soc.group;
  const head = plato.group.getObjectByName('plato:head') ?? plato.group;
  const finger = soc.group.getObjectByName('socrates:body') ?? soc.group;
  markHit(a, 'finger', soc.group, finger, 0.693452, 0.29517);
  markHit(a, 'cup', cup, cup, 0.525595, 0.449911);
  markHit(a, 'plato', plato.group, head, 0.27381, 0.491055);
  markHit(a, 'bed', furniture.bed, linen, 0.616667, 0.636852);
  markHit(a, 'arch', room.passage, room.passage.getObjectByName('prison:arch-reveal') ?? room.passage, 0.341071, 0.179785);
}

/**
 * Marks `name` on `owner` at the first surface of `target` on the painter's ray through (u, v).
 * The anchor must land on that surface: a miss is a modelling error, reported loudly, and the
 * mark then falls back to the nearest point of the target the ray passes.
 */
function markHit(a: AtelierContext, name: string, owner: THREE.Object3D, target: THREE.Object3D, u: number, v: number): void {
  const dir = a.pixel(u, v, 10).sub(a.eye).normalize();
  const ray = new THREE.Raycaster(a.eye.clone(), dir, 0.1, 40);
  const hit = ray.intersectObject(target, true)[0];
  if (hit) {
    a.mark(name, owner, hit.point);
    return;
  }
  console.warn(`socrates: the ${name} anchor ray misses ${target.name}`);
  const box = new THREE.Box3().setFromObject(target);
  const c = box.getCenter(new THREE.Vector3());
  const t = c.clone().sub(a.eye).dot(dir);
  a.mark(name, owner, a.eye.clone().addScaledVector(dir, t));
}

/** the skinned body as a mesh geometry: without the head when the portraits supply it */
const UPPER_NECK = (n: string) => n === 'neck02' || n === 'neck03' || n === 'head';

/**
 * The posed body. With a portrait the body stops at the base of the neck: its own upper neck
 * would poke through the portrait wherever the two necks disagree by a few centimetres.
 */
function bodyGeometry(rig: Rig, pos: Float32Array, withHead: boolean, cut?: { end: THREE.Vector3; up: THREE.Vector3 }): THREE.BufferGeometry {
  const body = rig.body;
  const geo = new THREE.BufferGeometry();
  if (withHead) {
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(body.index.slice(), 1));
  } else {
    const p = pos.slice();
    const keep: number[] = [];
    const up = new Float32Array(body.n);
    for (let i = 0; i < body.n; i++) up[i] = rig.weight(i, UPPER_NECK);
    const kept = new Uint8Array(body.n);
    const dropped = new Uint8Array(body.n);
    for (let t = 0; t < body.headStart; t++) {
      const a = body.index[t * 3], b = body.index[t * 3 + 1], c = body.index[t * 3 + 2];
      const on = Math.max(up[a], up[b], up[c]) < 0.5;
      if (on) keep.push(a, b, c);
      for (const k of [a, b, c]) (on ? kept : dropped)[k] = 1;
    }
    // the open rim of the neck laid on one plane just inside the portrait's cut, so it is a
    // clean collar the portrait sits on rather than a stepped edge of dropped triangles
    if (cut) {
      const v = new THREE.Vector3();
      const h0 = 0.004;
      for (let i = 0; i < body.n; i++) {
        if (!kept[i] || !dropped[i]) continue;
        v.fromArray(p, i * 3).sub(cut.end);
        if (v.length() > 0.13) continue;
        const dh = h0 - v.dot(cut.up);
        p[i * 3] += cut.up.x * dh;
        p[i * 3 + 1] += cut.up.y * dh;
        p[i * 3 + 2] += cut.up.z * dh;
      }
      // the skin round the neck relaxed a little (the posed nape can pinch into a small fin);
      // the rim itself stays on its plane
      const near = new Uint8Array(body.n);
      for (let i = 0; i < body.n; i++) {
        v.fromArray(p, i * 3).sub(cut.end);
        near[i] = kept[i] && !dropped[i] && v.length() < 0.16 ? 1 : 0;
      }
      const sum = new Float32Array(body.n * 3);
      const cnt = new Float32Array(body.n);
      for (let it = 0; it < 3; it++) {
        sum.fill(0);
        cnt.fill(0);
        for (let t = 0; t < keep.length; t += 3) {
          for (let e = 0; e < 3; e++) {
            const i = keep[t + e];
            if (!near[i]) continue;
            for (const j of [keep[t + ((e + 1) % 3)], keep[t + ((e + 2) % 3)]]) {
              sum[i * 3] += p[j * 3];
              sum[i * 3 + 1] += p[j * 3 + 1];
              sum[i * 3 + 2] += p[j * 3 + 2];
              cnt[i]++;
            }
          }
        }
        for (let i = 0; i < body.n; i++) {
          if (!near[i] || !cnt[i]) continue;
          for (let k = 0; k < 3; k++) p[i * 3 + k] += (sum[i * 3 + k] / cnt[i] - p[i * 3 + k]) * 0.5;
        }
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    geo.setIndex(keep);
  }
  geo.computeVertexNormals();
  return geo;
}

/** the portrait's neck stump radius at its cut (metres; 0 when it cannot be measured) */
function stumpRadius(head: THREE.Object3D, height: number): number {
  const info = head.userData.portrait as { neck?: THREE.Vector3 } | undefined;
  const mesh = head.children.find((c): c is THREE.Mesh => (c as THREE.Mesh).isMesh);
  if (!info?.neck || !mesh) return 0;
  const p = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!p) return 0;
  const n = info.neck;
  const d: number[] = [];
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(p.getY(i) - n.y) > 0.05) continue;
    d.push(Math.hypot(p.getX(i) - n.x, p.getZ(i) - n.z));
  }
  if (d.length < 8) return 0;
  d.sort((a, b) => a - b);
  return d[Math.floor(d.length * 0.6)] * height;
}

/**
 * A neck joining the body's collar to the portrait: a tapered tube from inside the body (at
 * the base of the neck, its radius measured from the body's own neck) up into the portrait's
 * neck stump, bending through the body's mid-neck.
 */
/**
 * The mean albedo of the portrait's skin round its neck cut: its texture read at the uvs of
 * the head vertices nearest the cut (null without a textured portrait or a document)
 */
function portraitNeckColour(group: THREE.Object3D, name: string, end: THREE.Vector3): THREE.Color | null {
  const head = group.getObjectByName(`${name}:head`) as THREE.Mesh | undefined;
  const mat = head?.material as THREE.MeshStandardMaterial | undefined;
  const tex = mat?.map;
  const img = tex?.image as CanvasImageSource & { width: number; height: number } | undefined;
  const uv = head?.geometry.getAttribute('uv');
  if (!head || !img || !uv || typeof document === 'undefined' || !img.width) return null;
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  if (!cx) return null;
  try {
    cx.drawImage(img, 0, 0, S, S);
  } catch {
    return null;
  }
  const px = cx.getImageData(0, 0, S, S).data;
  head.updateWorldMatrix(true, false);
  const pos = head.geometry.getAttribute('position');
  const v = new THREE.Vector3();
  const near: Array<[number, number]> = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(head.matrixWorld);
    near.push([v.distanceToSquared(end), i]);
  }
  near.sort((p, q) => p[0] - q[0]);
  const acc = [0, 0, 0, 0];
  for (const [, i] of near.slice(0, Math.min(240, near.length))) {
    const x = Math.min(S - 1, Math.max(0, Math.floor(uv.getX(i) * S)));
    const yv = tex!.flipY ? 1 - uv.getY(i) : uv.getY(i);
    const y = Math.min(S - 1, Math.max(0, Math.floor(yv * S)));
    const q = (y * S + x) * 4;
    if (px[q + 3] < 128) continue;
    acc[0] += px[q];
    acc[1] += px[q + 1];
    acc[2] += px[q + 2];
    acc[3]++;
  }
  if (acc[3] < 20) return null;
  return new THREE.Color().setRGB(acc[0] / acc[3] / 255, acc[1] / acc[3] / 255, acc[2] / acc[3] / 255, THREE.SRGBColorSpace);
}

/**
 * The skin's hollows and ridges as a fixed local tone (aCav, 0.22 on a plain surface): deeper
 * between the fingers, at the wrist's tendons and in the elbow's fold, lighter over knuckles and
 * the ridge of a bone, so the form reads from any side and in any light. Measured as how far a
 * vertex lies below the mean of its neighbours along its normal, per unit of edge length.
 */
function skinHollows(geo: THREE.BufferGeometry): Float32Array {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
  const n = pos.count;
  const sum = new Float32Array(n * 3);
  const len = new Float32Array(n);
  const cnt = new Float32Array(n);
  const ix = geo.index!;
  for (let t = 0; t < ix.count; t += 3) {
    for (let e = 0; e < 3; e++) {
      const i = ix.getX(t + e);
      for (const j of [ix.getX(t + ((e + 1) % 3)), ix.getX(t + ((e + 2) % 3))]) {
        const dx = pos.getX(j) - pos.getX(i);
        const dy = pos.getY(j) - pos.getY(i);
        const dz = pos.getZ(j) - pos.getZ(i);
        sum[i * 3] += dx;
        sum[i * 3 + 1] += dy;
        sum[i * 3 + 2] += dz;
        len[i] += Math.hypot(dx, dy, dz);
        cnt[i]++;
      }
    }
  }
  let cav = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (!cnt[i]) continue;
    const h = (sum[i * 3] * nrm.getX(i) + sum[i * 3 + 1] * nrm.getY(i) + sum[i * 3 + 2] * nrm.getZ(i)) / len[i];
    cav[i] = h;
  }
  // one relaxing pass, so single vertices do not speckle
  const tmp = new Float32Array(n);
  const tc = new Float32Array(n);
  for (let t = 0; t < ix.count; t += 3) {
    const a = ix.getX(t), b = ix.getX(t + 1), c = ix.getX(t + 2);
    tmp[a] += cav[b] + cav[c];
    tmp[b] += cav[a] + cav[c];
    tmp[c] += cav[a] + cav[b];
    tc[a] += 2;
    tc[b] += 2;
    tc[c] += 2;
  }
  const hs = new Float32Array(n);
  const used: number[] = [];
  for (let i = 0; i < n; i++) {
    hs[i] = tc[i] ? 0.5 * cav[i] + 0.5 * (tmp[i] / tc[i]) : 0;
    if (tc[i]) used.push(hs[i]);
  }
  // a body is convex all over: tone only what departs from its typical roundness
  used.sort((p, q) => p - q);
  const mid = used.length ? used[used.length >> 1] : 0;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = tc[i] ? THREE.MathUtils.clamp(0.22 + (hs[i] - mid) * 1.4, 0.1, 0.5) : 0.22;
  cav = out;
  return cav;
}

/** body vertices of the neck just under the portrait's cut (1) fading to the collar (0) */
function neckGrade(rig: Rig, pos: Float32Array, end: THREE.Vector3, up: THREE.Vector3): Float32Array {
  const g = new Float32Array(rig.body.n);
  const v = new THREE.Vector3();
  for (let i = 0; i < rig.body.n; i++) {
    const w = rig.weight(i, (n) => n === 'neck01' || n === 'neck02');
    if (w < 0.05) continue;
    v.fromArray(pos, i * 3).sub(end);
    if (v.length() > 0.16) continue;
    const h = v.dot(up);
    g[i] = Math.min(1, w * 1.5) * THREE.MathUtils.smoothstep(h, -0.1, -0.025);
  }
  return g;
}

/** vertex colours along the neck tube: the body's colour at its base to the portrait's at its top */
function shadeAlong(geo: THREE.BufferGeometry, base: THREE.Color, top: THREE.Color): void {
  const R = geo.userData.ring as number;
  const L = geo.userData.rings as number;
  const n = geo.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  const f = new THREE.Color();
  // a bridge to a published neck ring carries the head's own skin column by column, reached only
  // at the ring itself (eased over the whole bridge); the older tube takes one colour from halfway up
  const tops = geo.userData.tops as THREE.Color[] | undefined;
  const one = new THREE.Color(1, 1, 1);
  for (let i = 0; i < n; i++) {
    const s = Math.min(1, Math.floor(i / R) / L);
    // a multiplier on the top colour: base/top at the collar, the head's own at the top
    const t = tops ? THREE.MathUtils.smoothstep(s, 0.05, 0.95) : THREE.MathUtils.smoothstep(s, 0.1, 0.55);
    const end = tops ? one.setRGB(tops[i % R].r / Math.max(top.r, 1e-3), tops[i % R].g / Math.max(top.g, 1e-3), tops[i % R].b / Math.max(top.b, 1e-3)) : one.setRGB(1, 1, 1);
    f.setRGB(base.r / Math.max(top.r, 1e-3), base.g / Math.max(top.g, 1e-3), base.b / Math.max(top.b, 1e-3)).lerp(end, t);
    col[i * 3] = Math.min(f.r, 2.5);
    col[i * 3 + 1] = Math.min(f.g, 2.5);
    col[i * 3 + 2] = Math.min(f.b, 2.5);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

function neckGeometry(rig: Rig, pos: Float32Array, end: THREE.Vector3, up: THREE.Vector3, stump: number): THREE.BufferGeometry {
  // past the stump's cut so its rim is sleeved, narrowing so the tube's own rim hides inside it
  const INTO = 0.025;
  const top = end.clone().addScaledVector(up, INTO);
  const base = rig.head('neck01');
  const mid = rig.head('neck02');
  const axis = top.clone().sub(base).normalize();
  // the body's neck radius: its neck vertices' distance from the base-to-top line
  const d: number[] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < rig.body.n; i++) {
    if (rig.weight(i, (n) => n === 'neck01' || n === 'neck02') < 0.6) continue;
    v.fromArray(pos, i * 3).sub(base);
    d.push(v.clone().sub(axis.clone().multiplyScalar(v.dot(axis))).length());
  }
  d.sort((p, q) => p - q);
  const r = THREE.MathUtils.clamp(d.length ? d[Math.floor(d.length * 0.5)] : 0.055, 0.04, 0.07);
  const rs = stump > 0 ? stump : r * 0.9;
  const se = 1 - INTO / Math.max(INTO * 2, top.distanceTo(base) + 0.04);
  const radius = (s: number) => (s < se ? THREE.MathUtils.lerp(r * 1.02, rs * 1.04, s / se) : THREE.MathUtils.lerp(rs * 1.04, rs * 0.8, (s - se) / (1 - se)));
  const start = base.clone().addScaledVector(axis, -0.04);
  const curve = new THREE.QuadraticBezierCurve3(start, mid.clone().lerp(start.clone().lerp(top, 0.5), 0.5), top);
  const R = 18;
  const L = 8;
  const p = new Float32Array((L + 1) * R * 3);
  const index: number[] = [];
  const t0 = new THREE.Vector3();
  const n0 = new THREE.Vector3();
  const b0 = new THREE.Vector3();
  const ref = Math.abs(axis.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  for (let k = 0; k <= L; k++) {
    const s = k / L;
    const c = curve.getPoint(s);
    curve.getTangent(s, t0);
    n0.crossVectors(t0, ref).normalize();
    b0.crossVectors(t0, n0).normalize();
    const rr = radius(s);
    for (let j = 0; j < R; j++) {
      const a = (j / R) * Math.PI * 2;
      v.copy(c).addScaledVector(n0, Math.cos(a) * rr).addScaledVector(b0, Math.sin(a) * rr);
      v.toArray(p, (k * R + j) * 3);
      if (k < L) {
        const i0 = k * R + j, i1 = k * R + ((j + 1) % R);
        index.push(i0, i1, i0 + R, i1, i1 + R, i0 + R);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // wound outward?  flip if the first normal points at the axis
  const nn = geo.getAttribute('normal') as THREE.BufferAttribute;
  v.fromArray(p, 0).sub(curve.getPoint(0));
  if (v.dot(new THREE.Vector3(nn.getX(0), nn.getY(0), nn.getZ(0))) < 0) {
    for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
    geo.setIndex(index);
    geo.computeVertexNormals();
  }
  // the body's skin tone at the collar; the portrait's texture already carries its own shading
  const cav = new Float32Array((L + 1) * R);
  for (let k = 0; k <= L; k++) cav.fill(THREE.MathUtils.lerp(0.22, 0.05, THREE.MathUtils.smoothstep(k / L, 0.1, 0.55)), k * R, (k + 1) * R);
  geo.setAttribute('aCav', new THREE.BufferAttribute(cav, 1));
  geo.userData.ring = R;
  geo.userData.rings = L;
  return geo;
}

/** a portrait's published neck rim in world space, with the head's own surface normals along it */
interface Rim {
  /** the head's ordered neck boundary (throat first, then toward the sitter's left) */
  ring: THREE.Vector3[];
  /** the bottom of the head's underlap tube below it, same order */
  under: THREE.Vector3[];
  /** the head's outward normals at the ring's points */
  normals: THREE.Vector3[];
  /** the head's painted skin (linear) just above each ring point, when its texture can be read */
  colours: THREE.Color[] | null;
  /** how far (m) the underlap tube swells beyond a straight taper, by depth from ring (0) to bottom */
  bulge: number[];
  centre: THREE.Vector3;
  /** normal of the ring's plane, toward the head */
  axis: THREE.Vector3;
  /** throat direction in that plane; `left` the sitter's left (axis × throat) */
  throat: THREE.Vector3;
  left: THREE.Vector3;
  skin: THREE.Color | null;
}

function portraitRim(ho: THREE.Object3D, name: string, facing: THREE.Vector3): Rim | null {
  const info = ho.userData.portrait as { neckRing?: THREE.Vector3[]; underlapRing?: THREE.Vector3[]; skin?: THREE.Color } | undefined;
  const nr = info?.neckRing;
  const ur = info?.underlapRing;
  if (!nr || !ur || nr.length < 8 || ur.length !== nr.length) return null;
  ho.updateWorldMatrix(true, true);
  const ring = nr.map((p) => ho.localToWorld(p.clone()));
  const under = ur.map((p) => ho.localToWorld(p.clone()));
  const centre = ring.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / ring.length);
  // Newell's normal of the ring, turned toward the head (away from its underlap)
  const axis = new THREE.Vector3();
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    axis.x += (a.y - b.y) * (a.z + b.z);
    axis.y += (a.z - b.z) * (a.x + b.x);
    axis.z += (a.x - b.x) * (a.y + b.y);
  }
  axis.normalize();
  const below = under.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / under.length);
  if (axis.dot(centre.clone().sub(below)) < 0) axis.negate();
  const throat = facing.clone().addScaledVector(axis, -facing.dot(axis)).normalize();
  const left = new THREE.Vector3().crossVectors(axis, throat);
  // the head mesh's own normals where it ends, so the bridge's top row shades exactly as the head does
  const head = (ho.getObjectByName(`${name}:head`) ?? ho.children.find((c) => (c as THREE.Mesh).isMesh)) as THREE.Mesh | undefined;
  const hp = head?.geometry.getAttribute('position');
  const hn = head?.geometry.getAttribute('normal');
  const normals: THREE.Vector3[] = [];
  let colours: THREE.Color[] | null = null;
  const bulge = new Float32Array(BULGE_BINS + 1);
  if (head && hp && hn) {
    const nm = new THREE.Matrix3().getNormalMatrix(head.matrixWorld);
    const wp = new Float32Array(hp.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < hp.count; i++) v.fromBufferAttribute(hp, i).applyMatrix4(head.matrixWorld).toArray(wp, i * 3);
    const read = textureReader(head);
    const cols: THREE.Color[] = [];
    for (const p of ring) {
      // the head vertices nearest this rim point, above the cut (not the underlap's own): the
      // nearest one's normal, and the few nearest ones' painted skin
      const near: Array<[number, number]> = [];
      for (let i = 0; i < hp.count; i++) {
        const dx = wp[i * 3] - p.x, dy = wp[i * 3 + 1] - p.y, dz = wp[i * 3 + 2] - p.z;
        const d = dx * dx + dy * dy + dz * dz;
        if (d > 0.02 * 0.02 || (dx * axis.x + dy * axis.y + dz * axis.z) < -0.002) continue;
        near.push([d, i]);
      }
      near.sort((a, b) => a[0] - b[0]);
      normals.push(near.length ? v.fromBufferAttribute(hn, near[0][1]).applyMatrix3(nm).normalize().clone() : new THREE.Vector3());
      if (!read) continue;
      const acc = [0, 0, 0, 0];
      for (const [, i] of near.slice(0, 6)) {
        const t = read(i);
        if (!t) continue;
        acc[0] += t[0];
        acc[1] += t[1];
        acc[2] += t[2];
        acc[3]++;
      }
      if (acc[3]) cols.push(new THREE.Color().setRGB(acc[0] / acc[3], acc[1] / acc[3], acc[2] / acc[3], THREE.SRGBColorSpace));
    }
    if (cols.length === ring.length) {
      // eased round the ring, so a single dark hair or beard fleck does not streak down the bridge
      colours = cols.map((_, k) => {
        const c = new THREE.Color(0, 0, 0);
        for (let o = -2; o <= 2; o++) c.add(cols[(k + o + cols.length) % cols.length].clone().multiplyScalar((3 - Math.abs(o)) / 9));
        return c;
      });
    }
    // how far the head's underlap tube swells beyond a straight taper from its top ring to its
    // bottom one (its vertices below the cut, within the tube's girth: not a beard hanging below)
    const c0 = new THREE.Vector3();
    for (let i = 0; i < hp.count; i++) {
      const q = v.fromArray(wp, i * 3).sub(centre);
      const h = q.dot(axis);
      if (h > -0.001) continue;
      q.addScaledVector(axis, -h);
      const r = q.length();
      let k = 0, kd = Infinity;
      for (let j = 0; j < ring.length; j++) {
        c0.copy(ring[j]).sub(centre);
        const d = c0.addScaledVector(axis, -c0.dot(axis)).sub(q).lengthSq();
        if (d < kd) {
          kd = d;
          k = j;
        }
      }
      const ht = c0.copy(ring[k]).sub(centre).dot(axis);
      const hb = c0.copy(under[k]).sub(centre).dot(axis);
      if (ht - hb < 1e-4) continue;
      const f = (ht - h) / (ht - hb);
      if (f < 0 || f > 1) continue;
      const rl = c0.copy(ring[k]).lerp(under[k], f).sub(centre).addScaledVector(axis, -h).length();
      if (r > rl * 1.25) continue;
      const bin = Math.round(f * BULGE_BINS);
      bulge[bin] = Math.max(bulge[bin], r - rl);
    }
  }
  // without the head's normals (or for a bad one): outward from the ring's centre, in its plane
  for (let i = 0; i < ring.length; i++) {
    const out = ring[i].clone().sub(centre);
    out.addScaledVector(axis, -out.dot(axis)).normalize();
    if (!normals[i] || normals[i].lengthSq() < 0.5 || normals[i].dot(out) < 0.2) normals[i] = out;
  }
  // the swell spread to the neighbouring heights too (the tube's few vertices fall in some bins only)
  const swell = Array.from(bulge, (_, k) => Math.max(bulge[k], bulge[k - 1] ?? 0, bulge[k + 1] ?? 0));
  return { ring, under, normals, colours, bulge: swell, centre, axis, throat, left, skin: info?.skin ? info.skin.clone() : null };
}

const BULGE_BINS = 8;

/** reads a textured mesh's colour (sRGB, 0..1) at a vertex's uv; null without a readable texture */
function textureReader(mesh: THREE.Mesh): ((i: number) => [number, number, number] | null) | null {
  const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
  const tex = mat?.map;
  const img = tex?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  const uv = mesh.geometry.getAttribute('uv');
  if (!tex || !img || !uv || typeof document === 'undefined' || !img.width) return null;
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  if (!cx) return null;
  let px: Uint8ClampedArray;
  try {
    cx.drawImage(img, 0, 0, S, S);
    px = cx.getImageData(0, 0, S, S).data;
  } catch {
    return null;
  }
  return (i: number) => {
    const x = Math.min(S - 1, Math.max(0, Math.floor(uv.getX(i) * S)));
    const yv = tex.flipY ? 1 - uv.getY(i) : uv.getY(i);
    const y = Math.min(S - 1, Math.max(0, Math.floor(yv * S)));
    const q = (y * S + x) * 4;
    if (px[q + 3] < 128) return null;
    return [px[q] / 255, px[q + 1] / 255, px[q + 2] / 255];
  };
}

/** NECK: the rig's whole neck, cut at its base where it meets the clavicles and the trapezius */
const NECK = (n: string) => n === 'neck01' || n === 'neck02' || n === 'neck03' || n === 'head';

/**
 * The body cut at the base of its neck, joined to a portrait's published neck ring by a bridge of
 * skin: each column a Hermite curve leaving the body's rim along its surface and arriving at the
 * ring along the head's own neck, so the head's capped underlap stays inside (the hidden body
 * skin round and inside the underlap is trimmed so nothing of the body enters the head); normals
 * at both rims are the body's and the head's own. Null when the body's rim cannot be traced (the
 * caller keeps the older tube).
 */
function ringNeck(rig: Rig, pos: Float32Array, rim: Rim): { body: THREE.BufferGeometry; neck: THREE.BufferGeometry; rim: number[] } | null {
  const body = rig.body;
  const { ring, under, axis, centre, throat, left } = rim;
  const radial = (v: THREE.Vector3, c: THREE.Vector3) => {
    const d = v.clone().sub(c);
    return d.addScaledVector(axis, -d.dot(axis)).length();
  };
  let rMax = 0;
  for (const p of ring) rMax = Math.max(rMax, radial(p, centre));
  const p = pos.slice();
  const v = new THREE.Vector3();
  // angle round the neck's axis from the throat toward the sitter's left
  const frame = (q: THREE.Vector3, c: THREE.Vector3) => {
    const d = q.clone().sub(c);
    return Math.atan2(d.dot(left), d.dot(throat));
  };
  // both rims parametrised by their angle round their own centres, from the throat toward the
  // sitter's left (kept non-decreasing, so a rim that doubles back a little still maps in order)
  const params = (pts: THREE.Vector3[]) => {
    const c = pts.reduce((s, q) => s.add(q), new THREE.Vector3()).multiplyScalar(1 / pts.length);
    const ang = pts.map((q) => frame(q, c));
    let s0 = 0;
    for (let k = 1; k < pts.length; k++) if (Math.abs(ang[k]) < Math.abs(ang[s0])) s0 = k;
    const order = pts.map((_, k) => (s0 + k) % pts.length);
    const u: number[] = [];
    let acc = 0;
    for (let k = 0; k < order.length; k++) {
      if (k) {
        let d = ang[order[k]] - ang[order[k - 1]];
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        acc += Math.max(0, d);
      }
      u.push(acc);
    }
    let close = ang[order[0]] - ang[order[order.length - 1]];
    if (close < 0) close += Math.PI * 2;
    const total = acc + close;
    return { order, u: u.map((x) => (x / total) * Math.PI * 2 + ang[order[0]]) };
  };
  const pr = params(ring);
  // a point (and a weight pair) on a parametrised rim at parameter t
  const sample = (pp: { order: number[]; u: number[] }, t: number): [number, number, number] => {
    const n = pp.order.length;
    const u0 = pp.u[0];
    let x = t;
    while (x < u0) x += Math.PI * 2;
    while (x >= u0 + Math.PI * 2) x -= Math.PI * 2;
    for (let k = 0; k < n; k++) {
      const a = pp.u[k], b = k + 1 < n ? pp.u[k + 1] : u0 + Math.PI * 2;
      if (x >= a && x <= b) return [pp.order[k], pp.order[(k + 1) % n], b > a ? (x - a) / (b - a) : 0];
    }
    return [pp.order[n - 1], pp.order[0], 0];
  };
  // the underlap's radial extent at a height below the ring, along one column's direction
  const underAt = (dir: THREE.Vector3, h: number) => {
    const [a, b, w] = sample(pr, Math.atan2(dir.dot(left), dir.dot(throat)));
    const top = ring[a].clone().lerp(ring[b], w);
    const bot = under[a].clone().lerp(under[b], w);
    const ht = top.clone().sub(centre).dot(axis), hb = bot.clone().sub(centre).dot(axis);
    if (h > ht || h < hb || ht - hb < 1e-4) return 0;
    const f = (ht - h) / (ht - hb);
    const x = f * BULGE_BINS, k = Math.min(BULGE_BINS - 1, Math.floor(x));
    return radial(top.lerp(bot, f), centre) + THREE.MathUtils.lerp(rim.bulge[k], rim.bulge[k + 1], x - k);
  };
  // dropped: the neck itself; any of the body that rises to the head's cut round it (the
  // trapezius behind), so the bridge always climbs from the body to the ring and never hangs
  // from a higher rim down into it; and the body's skin inside or just outside the head's
  // underlap tube (a narrower nape than the head's), so the bridge rises from below it and
  // closes round the whole tube
  const reach = Math.max(rMax * 1.3, 0.1);
  const gone = new Uint8Array(body.n);
  const hidden = new Uint8Array(body.n);
  for (let i = 0; i < body.n; i++) {
    if (rig.weight(i, NECK) >= 0.5) {
      gone[i] = 1;
      continue;
    }
    const d = v.fromArray(p, i * 3).sub(centre);
    const h = d.dot(axis);
    d.addScaledVector(axis, -h);
    const r = d.length();
    if ((h > -0.01 && r < reach) || (r > 1e-4 && r < underAt(d.normalize(), h) + 0.006)) hidden[i] = 1;
  }
  // grown out from the neck's own opening only (a deeply bowed head's axis runs on into the back,
  // where a stray patch must not be cut)
  for (let grew = true; grew; ) {
    grew = false;
    for (let t = 0; t < body.headStart; t++) {
      const a = body.index[t * 3], b = body.index[t * 3 + 1], c = body.index[t * 3 + 2];
      if (!(gone[a] || gone[b] || gone[c])) continue;
      for (const k of [a, b, c]) {
        if (gone[k] || !hidden[k]) continue;
        gone[k] = 1;
        grew = true;
      }
    }
  }
  const keep: number[] = [];
  for (let t = 0; t < body.headStart; t++) {
    const a = body.index[t * 3], b = body.index[t * 3 + 1], c = body.index[t * 3 + 2];
    if (!gone[a] && !gone[b] && !gone[c]) keep.push(a, b, c);
  }
  // the open rim: directed edges of kept triangles without their twin, near the neck
  const key = (a: number, b: number) => a * body.n + b;
  const edges = new Set<number>();
  for (let t = 0; t < keep.length; t += 3) for (let e = 0; e < 3; e++) edges.add(key(keep[t + e], keep[t + ((e + 1) % 3)]));
  const next = new Map<number, number[]>();
  for (let t = 0; t < keep.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = keep[t + e], b = keep[t + ((e + 1) % 3)];
      if (edges.has(key(b, a))) continue;
      if (v.fromArray(p, a * 3).distanceTo(centre) > 0.25) continue;
      const l = next.get(a) ?? [];
      l.push(b);
      next.set(a, l);
    }
  }
  // the loops, keeping the one that goes once round the neck's axis
  const used = new Set<number>();
  let loop: number[] | null = null;
  let loopFar = 0.12;
  for (const s of next.keys()) {
    if (used.has(s)) continue;
    const l: number[] = [];
    let a = s;
    for (let guard = 0; guard < 4000; guard++) {
      l.push(a);
      used.add(a);
      const nb = (next.get(a) ?? []).filter((b) => b === s || !used.has(b));
      if (!nb.length) break;
      a = nb[0];
      if (a === s) break;
    }
    if (a !== s || l.length < 8) continue;
    let turn = 0, len = 0;
    const mid = new THREE.Vector3();
    for (let i = 0; i < l.length; i++) {
      const q0 = v.fromArray(p, l[i] * 3).clone();
      const q1 = new THREE.Vector3().fromArray(p, l[(i + 1) % l.length] * 3);
      let d = frame(q1, centre) - frame(q0, centre);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      turn += d;
      len += q0.distanceTo(q1);
      mid.add(q0);
    }
    // round the neck once, at least the ring's own girth, and the nearest such loop to the ring
    if (Math.abs(Math.abs(turn) - Math.PI * 2) > 0.5 || len < Math.PI * rMax) continue;
    const far = mid.multiplyScalar(1 / l.length).distanceTo(centre);
    if (far >= loopFar) continue;
    loop = turn > 0 ? l : l.reverse();
    loopFar = far;
  }
  if (!loop) {
    console.warn('socrates: no neck rim on the body to join the portrait to; keeping the tube');
    return null;
  }
  const M = loop.length;
  // the rim relaxed along itself (a cut through triangles is stepped), then the skin just below it
  const at = (i: number) => new THREE.Vector3().fromArray(p, i * 3);
  for (let it = 0; it < 6; it++) {
    const q = loop.map((i) => at(i));
    for (let k = 0; k < M; k++) q[k].multiplyScalar(0.5).addScaledVector(q[(k + M - 1) % M].clone().add(q[(k + 1) % M]), 0.25).toArray(p, loop[k] * 3);
  }
  const onRim = new Uint8Array(body.n);
  for (const i of loop) onRim[i] = 1;
  const near = new Uint8Array(body.n);
  for (let t = 0; t < keep.length; t++) {
    const i = keep[t];
    if (!onRim[i] && at(i).distanceTo(centre) < 0.2) near[i] = 1;
  }
  const sum = new Float32Array(body.n * 3);
  const cnt = new Float32Array(body.n);
  for (let it = 0; it < 3; it++) {
    sum.fill(0);
    cnt.fill(0);
    for (let t = 0; t < keep.length; t += 3) {
      for (let e = 0; e < 3; e++) {
        const i = keep[t + e];
        if (!near[i]) continue;
        for (const j of [keep[t + ((e + 1) % 3)], keep[t + ((e + 2) % 3)]]) {
          sum[i * 3] += p[j * 3];
          sum[i * 3 + 1] += p[j * 3 + 1];
          sum[i * 3 + 2] += p[j * 3 + 2];
          cnt[i]++;
        }
      }
    }
    for (let i = 0; i < body.n; i++) {
      if (!near[i] || !cnt[i]) continue;
      for (let k = 0; k < 3; k++) p[i * 3 + k] += (sum[i * 3 + k] / cnt[i] - p[i * 3 + k]) * 0.5;
    }
  }
  const bodyGeo = new THREE.BufferGeometry();
  bodyGeo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  bodyGeo.setIndex(keep);
  bodyGeo.computeVertexNormals();
  const bn = bodyGeo.getAttribute('normal') as THREE.BufferAttribute;
  const bottom = loop.map((i) => at(i));
  const pb = params(bottom);
  // every vertex of both rims is a column (the bridge meets the body's rim edge for edge)
  const cols = [...pb.u.map((u) => ({ u, b: true })), ...pr.u.map((u) => ({ u, b: false }))];
  const ub0 = pb.u[0];
  const wrap = (u: number) => {
    let x = u;
    while (x < ub0) x += Math.PI * 2;
    while (x >= ub0 + Math.PI * 2) x -= Math.PI * 2;
    return x;
  };
  cols.sort((q, r) => wrap(q.u) - wrap(r.u) || Number(r.b) - Number(q.b));
  const R = cols.length;
  const L = 12;
  const pos3 = new Float32Array((L + 1) * R * 3);
  const endN: THREE.Vector3[][] = [[], []];
  const tops: THREE.Color[] = [];
  const grid: THREE.Vector3[][] = [];
  // the head's underlap tube stays inside the bridge, a few millimetres clear (less toward the
  // ring itself): pushed out where it would show, then eased along the column so a push is a
  // swell of the skin rather than a step, and pushed again
  const clear = (col: THREE.Vector3[], pass = 0): void => {
    let moved = false;
    for (let k = 1; k < L; k++) {
      const d = col[k].clone().sub(centre);
      const h = d.dot(axis);
      const out = d.addScaledVector(axis, -h);
      const r = out.length();
      const need = underAt(out.clone().normalize(), h) + 0.0045 * (1 - THREE.MathUtils.smoothstep(k / L, 0.8, 1.05));
      if (r > 1e-4 && r < need) {
        col[k].addScaledVector(out, (need - r) / r);
        moved = true;
      }
    }
    if (!moved || pass > 2) return;
    for (let it = 0; it < 2; it++) {
      const q = col.map((c) => c.clone());
      for (let k = 1; k < L; k++) col[k].copy(q[k]).multiplyScalar(0.5).addScaledVector(q[k - 1].clone().add(q[k + 1]), 0.25);
    }
    clear(col, pass + 1);
  };
  for (let j = 0; j < R; j++) {
    const [b0, b1, wb] = sample(pb, cols[j].u);
    const B = bottom[b0].clone().lerp(bottom[b1], wb);
    const nB = new THREE.Vector3(bn.getX(loop[b0]), bn.getY(loop[b0]), bn.getZ(loop[b0])).lerp(new THREE.Vector3(bn.getX(loop[b1]), bn.getY(loop[b1]), bn.getZ(loop[b1])), wb).normalize();
    const [r0, r1, wr] = sample(pr, cols[j].u);
    const T = ring[r0].clone().lerp(ring[r1], wr);
    const nT = rim.normals[r0].clone().lerp(rim.normals[r1], wr).normalize();
    endN[0].push(nB);
    endN[1].push(nT);
    if (rim.colours) tops.push(rim.colours[r0].clone().lerp(rim.colours[r1], wr));
    const span = T.distanceTo(B);
    // leaving the body along its own surface toward the ring (over the shoulder's top that is
    // inward, at the throat and nape upward), arriving along the head's own neck: a concave
    // fillet where neck meets shoulders, never a shelf or a crease
    const tB = T.clone().sub(B);
    tB.addScaledVector(nB, -tB.dot(nB));
    if (tB.lengthSq() < 1e-8) tB.copy(axis);
    tB.normalize().multiplyScalar(span);
    const tT = axis.clone().addScaledVector(nT, -axis.dot(nT)).normalize().multiplyScalar(span * 0.8);
    const col: THREE.Vector3[] = [];
    for (let k = 0; k <= L; k++) {
      const s = k / L;
      const s2 = s * s, s3 = s2 * s;
      col.push(B.clone().multiplyScalar(2 * s3 - 3 * s2 + 1)
        .addScaledVector(tB, s3 - 2 * s2 + s)
        .addScaledVector(T, -2 * s3 + 3 * s2)
        .addScaledVector(tT, s3 - s2));
    }
    clear(col);
    grid.push(col);
  }
  // relaxed across its columns as well as along them, so no single column pleats against its
  // neighbours (the two rims' vertices interleave, each with its own tangent), cleared again
  for (let it = 0; it < 3; it++) {
    const q = grid.map((c) => c.map((p) => p.clone()));
    for (let j = 0; j < R; j++) {
      for (let k = 1; k < L; k++) {
        const across = q[(j + R - 1) % R][k].clone().add(q[(j + 1) % R][k]);
        const along = q[j][k - 1].clone().add(q[j][k + 1]);
        grid[j][k].copy(q[j][k]).multiplyScalar(0.4).addScaledVector(across, 0.15).addScaledVector(along, 0.15);
      }
    }
    for (const col of grid) clear(col);
  }
  for (let j = 0; j < R; j++) for (let k = 0; k <= L; k++) grid[j][k].toArray(pos3, (k * R + j) * 3);
  const index: number[] = [];
  for (let k = 0; k < L; k++) {
    for (let j = 0; j < R; j++) {
      const i0 = k * R + j, i1 = k * R + ((j + 1) % R);
      index.push(i0, i1, i0 + R, i1, i1 + R, i0 + R);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos3, 3));
  geo.setIndex(index);
  // wound outward?  every face votes, by its area, on whether it faces away from the neck's axis
  let vote = 0;
  const fa = new THREE.Vector3(), fb = new THREE.Vector3(), fc = new THREE.Vector3();
  for (let t = 0; t < index.length; t += 3) {
    fa.fromArray(pos3, index[t] * 3);
    fb.fromArray(pos3, index[t + 1] * 3).sub(fa);
    fc.fromArray(pos3, index[t + 2] * 3).sub(fa);
    const n = new THREE.Vector3().crossVectors(fb, fc);
    v.copy(fa).sub(centre);
    v.addScaledVector(axis, -v.dot(axis));
    vote += n.dot(v);
  }
  geo.computeVertexNormals();
  let nn = geo.getAttribute('normal') as THREE.BufferAttribute;
  if (vote < 0) {
    for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
    geo.setIndex(index);
    geo.computeVertexNormals();
    nn = geo.getAttribute('normal') as THREE.BufferAttribute;
  }
  // normals at the seams: the body's (shared with its rim, averaged with the bridge's own) at the
  // bottom, the head's at the top, and eased into the bridge's own on the rows beside them
  const own = (i: number) => new THREE.Vector3(nn.getX(i), nn.getY(i), nn.getZ(i));
  const setN = (i: number, n: THREE.Vector3) => nn.setXYZ(i, n.x, n.y, n.z);
  for (let j = 0; j < R; j++) {
    const nb = endN[0][j].clone().add(own(j)).normalize();
    endN[0][j] = nb;
    if (cols[j].b) {
      const bi = loop[sample(pb, cols[j].u)[0]];
      bn.setXYZ(bi, nb.x, nb.y, nb.z);
    }
  }
  for (let j = 0; j < R; j++) {
    setN(j, endN[0][j]);
    setN(L * R + j, endN[1][j]);
    setN(R + j, own(R + j).lerp(endN[0][j], 0.4).normalize());
    setN((L - 1) * R + j, own((L - 1) * R + j).lerp(endN[1][j], 0.4).normalize());
  }
  nn.needsUpdate = bn.needsUpdate = true;
  // painted tone: the body's plain skin at the collar to the portrait's at its rim
  const cav = new Float32Array((L + 1) * R);
  for (let k = 0; k <= L; k++) cav.fill(THREE.MathUtils.lerp(0.22, 0.05, THREE.MathUtils.smoothstep(k / L, 0.1, 0.55)), k * R, (k + 1) * R);
  geo.setAttribute('aCav', new THREE.BufferAttribute(cav, 1));
  geo.userData.ring = R;
  geo.userData.rings = L;
  // the head's own skin just above the ring, column by column, for the bridge's top
  if (tops.length === R) geo.userData.tops = tops;
  return { body: bodyGeo, neck: geo, rim: loop };
}

/** an sRGB copy of a (linear) colour, for comparing with the painting's pixels */
function srgb(c: THREE.Color): THREE.Color {
  return c.clone().convertLinearToSRGB();
}

/**
 * Local paint keyed to what the painter shows of the same surface: the mean of its painted
 * pixels sets the lit value (lifted, as the mean includes its shadows) and the hollows, so the
 * turn from David's pixels into the unseen side keeps his value group instead of switching tone.
 * Blends with the authored colour, whose hue it keeps when only a sliver was seen.
 */
/** `c` rescaled so its luminance stays within 0.6..1.6 of the reference colour's */
function bounded(c: THREE.Color, ref: THREE.Color): THREE.Color {
  const lum = (x: THREE.Color) => 0.2126 * x.r + 0.7152 * x.g + 0.0722 * x.b;
  const l0 = lum(ref);
  const l1 = lum(c);
  if (l1 > 1e-4) c.multiplyScalar(THREE.MathUtils.clamp(l1, 0.6 * l0, 1.6 * l0) / l1);
  return c;
}

function settle(c: { lit: THREE.Color; shade: THREE.Color }, mean: THREE.Color | null, gain: number): void {
  if (!mean) return;
  // a figure the painter left mostly in shadow keeps a believable lit colour for its turned sides
  const lit = bounded(mean.clone().multiplyScalar(1.3 * gain), c.lit);
  c.lit.lerp(lit, 0.75);
  c.shade.copy(c.lit).multiplyScalar(0.42);
}

/** local colours of a fabric: measured from its painted spot when the figure owns it there */
function colours(fp: FigurePaint, f: Fabric, owner: number[], gain: number): { lit: THREE.Color; shade: THREE.Color } {
  const lit = new THREE.Color(f.lit);
  const shade = new THREE.Color(f.shade);
  if (f.sample) {
    const m = fp.sample(f.sample[0], f.sample[1], f.sample[2], owner);
    if (m) {
      // a sample that caught shadow or hair keeps the authored colour's value range
      const k = bounded(m.clone().multiplyScalar(gain), lit);
      lit.copy(k);
      shade.copy(k).multiplyScalar(0.42);
    }
  }
  return { lit, shade };
}

/** the hemlock cup: a shallow red bowl on a short stem and foot, where the boy holds it */
function buildCup(a: AtelierContext): THREE.Mesh {
  const axis = cupAxis(painted(a));
  const prof = CUP.profile;
  const geo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 32);
  geo.translate(axis.x, axis.y, axis.z);
  geo.setAttribute('aCav', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count).fill(0.2), 1));
  const m = new THREE.Mesh(geo, a.material('#9a4a28'));
  m.name = 'cup';
  m.castShadow = m.receiveShadow = true;
  return m;
}
