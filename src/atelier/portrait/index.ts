/**
 * Painted portrait heads: physically static, anatomical heads for figure worlds.
 *
 * Geometry is the CC0 MakeHuman base mesh's real head (cranium, brow ridge, eye sockets with
 * eyeballs, nose, lips, jaw, ears, a short neck) with its own UV islands. The authoring tool
 * (tools/bake_portrait_assets.py) warps it per role to the landmarks of a painted head sheet,
 * sculpts role anatomy (brow, cheek, jaw, nose, age), and grows hair and beard as one continuous
 * surface fitted to the painted front, profile and back silhouettes. Paint is baked ONCE into the
 * surface UV from the views that actually saw each point (front, profile, mirrored profile, back),
 * so it is fixed on the head: nothing faces the camera, nothing changes as you walk round.
 *
 * Packs: each picture's heads are a separate same-origin download, fetched only when asked for.
 *   loadPortraits()                  David's Socrates: 'socrates' | 'youth' | 'crito' | 'plato'
 *   loadPortraits('card-players')    Cezanne: 'left-player' | 'center-player' | 'right-player' | 'observer'
 *                                    (no hats: they belong to the scene; userData.portrait.hatBand
 *                                    gives the skull's girth at the sweatband)
 *   loadPortraits('madame-x')        Sargent: 'gautreau', with her jewelled crescent as its own small
 *                                    mesh ('<name>:crescent'); her crown-chin height excludes the chignon
 *
 * Usage (a scene owns the handle and disposes it on close):
 *
 *   const portraits = await loadPortraits('card-players');
 *   portraits.add(group, { name: 'left', variant: 'left-player', center, facing, height, bow });
 *   ...
 *   portraits.dispose();
 *
 * Frame: `center` is the head centre, midway between crown (top of the hair / scalp) and chin
 * (the skin chin, not the beard) and midway front-to-back at that height; `height` is crown to
 * chin in metres (a beard hangs below it, the neck stump below that); `facing` is the horizontal
 * direction from the ears to the nose; `bow` tips the head forward (positive = nose down, radians)
 * about the centre. `center` and `facing` are WORLD coordinates; the head is placed correctly
 * under any parent transform (identity parents are the usual case).
 *
 * Failure never leaves an empty face: without a texture the head shows its baked per-vertex
 * paint, without any data a modest sculpted placeholder in the role's colours. Repeat visits
 * re-use each pack's (small) downloaded bytes; every GPU resource belongs to one handle and is
 * released by dispose(). Handles are independent: a scene revisited gets a fresh one.
 */
import * as THREE from 'three';

export type SocratesVariant = 'socrates' | 'youth' | 'crito' | 'plato';
export type CardPlayersVariant = 'left-player' | 'center-player' | 'right-player' | 'observer';
export type MadameXVariant = 'gautreau';
/** each pack and the heads it carries */
export interface PortraitPackVariants {
  socrates: SocratesVariant;
  'card-players': CardPlayersVariant;
  'madame-x': MadameXVariant;
}
export type PortraitPack = keyof PortraitPackVariants;
export type PortraitVariant = PortraitPackVariants[PortraitPack];

export const PORTRAIT_PACKS: { readonly [P in PortraitPack]: readonly PortraitPackVariants[P][] } = {
  socrates: ['socrates', 'youth', 'crito', 'plato'],
  'card-players': ['left-player', 'center-player', 'right-player', 'observer'],
  'madame-x': ['gautreau'],
};
/** every variant of every pack */
export const PORTRAIT_VARIANTS: readonly PortraitVariant[] = [
  ...PORTRAIT_PACKS.socrates,
  ...PORTRAIT_PACKS['card-players'],
  ...PORTRAIT_PACKS['madame-x'],
];

const PACK_DIR: Record<PortraitPack, string> = { socrates: '', 'card-players': 'card-players/', 'madame-x': 'madame-x/' };
/** what an unknown variant name gets (with a warning): a plain, beardless head of the same picture */
const PACK_FALLBACK: { [P in PortraitPack]: PortraitPackVariants[P] } = { socrates: 'youth', 'card-players': 'center-player', 'madame-x': 'gautreau' };

export interface PortraitOptions<V extends string = PortraitVariant> {
  name: string;
  variant: V;
  /** world point midway crown–chin (see the frame note above) */
  center: THREE.Vector3;
  /** world direction from the ears toward the nose; only its horizontal part is used */
  facing: THREE.Vector3;
  /** crown to chin in metres, beard and neck excluded */
  height: number;
  /** forward tilt, nose down positive (radians) */
  bow?: number;
}

export type PortraitQuality = 'painted' | 'vertex-paint' | 'placeholder';

export interface Portraits<V extends string = PortraitVariant> {
  add(parent: THREE.Object3D, o: PortraitOptions<V>): THREE.Object3D;
  /** re-pose a head returned by add() (same frame as add) */
  pose(head: THREE.Object3D, o: Omit<PortraitOptions, 'name' | 'variant'>): void;
  /** removes every head this handle added and frees its GPU resources; safe to call twice */
  dispose(): void;
  /** what the heads show: the baked paint, the per-vertex fallback, or the placeholder */
  readonly quality: PortraitQuality;
  /** the pack this handle draws from, and its heads */
  readonly pack: PortraitPack;
  readonly variants: readonly V[];
}

/**
 * Head-local data on each returned object's userData.portrait.
 *
 * Units: head units (crown to chin = 1), in the returned group's own frame. The group is scaled by the
 * head height, so these ARE the group's local coordinates: `group.localToWorld(p.clone())` gives
 * world metres; multiply by `height` for metres relative to the head centre. Axes: +x the sitter's
 * left, +y up, +z toward the nose (before `bow`, which the group's rotation already carries).
 */
export interface PortraitInfo {
  variant: PortraitVariant;
  /** centre of the neck cut (the centre of `neckRing`) */
  neck: THREE.Vector3;
  /**
   * The ordered boundary where the head's own neck ends: an even, nearly level ring (its heights differ
   * by under 0.04 head units after each role's shaping), starting at the throat and running toward the
   * sitter's left, round the nape and back. Join a body's neck or bridge here. Below it the head
   * continues as a short tube, straight then tapering inward to the level `underlapRing` (about 0.2 head
   * units lower), capped flat, so a body's neck that meets the ring hides the tube.
   */
  neckRing?: THREE.Vector3[];
  /** the bottom ring of that underlap tube, same order as `neckRing` */
  underlapRing?: THREE.Vector3[];
  /** representative neck skin of this head (its own bare neck just above the cut, as painted) */
  skin?: THREE.Color;
  /** lowest point of the beard (or chin) in head units below the centre (negative y) */
  beardBottom: number;
  /** card players: the skull's girth where a hat's sweatband sits, head units (up from the centre,
   * half width, front and back extent); hats are the scene's own geometry */
  hatBand?: { up: number; halfWidth: number; front: number; back: number };
}

interface CrescentSpec { center: [number, number, number]; radius: number }

interface Section { offset: number; length: number; type: string }
interface Manifest {
  format: number;
  counts: { triangles: number; vertices: number; positions: number };
  sections: Record<string, Section>;
  variants: Partial<Record<PortraitVariant, {
    texture: string;
    positionScale: number;
    neck: [number, number, number];
    beardBottom: number;
    hatBand?: PortraitInfo['hatBand'];
    crescent?: CrescentSpec;
    neckRing?: [number, number, number][];
    underlapRing?: [number, number, number][];
    skin?: string;
  }>>;
}
interface Raw { manifest: Manifest; bin: ArrayBuffer; images: Map<PortraitVariant, Blob | null> }

function assetUrl(pack: PortraitPack, file: string): string {
  const base = import.meta.env.BASE_URL || './';
  const rel = `${base.endsWith('/') ? base : base + '/'}art/portrait/${PACK_DIR[pack]}${file}`;
  return typeof document !== 'undefined' ? new URL(rel, document.baseURI).href : rel;
}

/* Each pack's compressed bytes (~0.5 MB) are shared by every visit; decoded images and GPU objects are not. */
const rawPromises = new Map<PortraitPack, Promise<Raw>>();

async function fetchOk(url: string): Promise<Response> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
}

function loadRaw(pack: PortraitPack): Promise<Raw> {
  let p = rawPromises.get(pack);
  if (!p) {
    let mine: Promise<Raw> | undefined = undefined;
    mine = (async () => {
      const [manifest, bin] = await Promise.all([
        fetchOk(assetUrl(pack, 'heads.json')).then((r) => r.json() as Promise<Manifest>),
        fetchOk(assetUrl(pack, 'heads.bin')).then((r) => r.arrayBuffer()),
      ]);
      if (manifest.format !== 1) throw new Error('portrait heads: unknown format');
      const variants: readonly PortraitVariant[] = PORTRAIT_PACKS[pack];
      if (!variants.every((v) => manifest.variants[v])) throw new Error(`portrait heads: the ${pack} pack is incomplete`);
      const images = new Map<PortraitVariant, Blob | null>();
      await Promise.all(
        variants.map(async (v) => {
          const spec = manifest.variants[v]!;
          images.set(v, await fetchOk(assetUrl(pack, spec.texture)).then((r) => r.blob()).catch(() => null));
        }),
      );
      // a missing texture is retried on the next visit
      if ([...images.values()].some((b) => !b) && rawPromises.get(pack) === mine) rawPromises.delete(pack);
      return { manifest, bin, images };
    })();
    p = mine;
    rawPromises.set(pack, mine);
    p.catch(() => { if (rawPromises.get(pack) === mine) rawPromises.delete(pack); });
  }
  return p;
}

async function decode(blob: Blob): Promise<{ source: TexImageSource; flipY: boolean; close(): void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob, { imageOrientation: 'flipY' });
      return { source: bmp, flipY: false, close: () => bmp.close() };
    } catch { /* fall through to an <img> */ }
  }
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  try {
    await img.decode();
  } finally {
    URL.revokeObjectURL(url);
  }
  return { source: img, flipY: true, close: () => { img.src = ''; } };
}

function view<T extends Int16Array | Uint16Array | Uint8Array>(raw: Raw, name: string, C: { new (b: ArrayBuffer, o: number, l: number): T; BYTES_PER_ELEMENT: number }): T {
  const s = raw.manifest.sections[name];
  if (!s) throw new Error(`portrait heads: missing ${name}`);
  return new C(raw.bin, s.offset, s.length / C.BYTES_PER_ELEMENT);
}

/** one variant's head geometry: shared index/UV, its own positions; normals welded across UV seams */
function buildGeometry(raw: Raw, v: PortraitVariant): THREE.BufferGeometry {
  const { counts } = raw.manifest;
  const index = view(raw, 'index', Uint16Array);
  const uvq = view(raw, 'uv', Uint16Array);
  const weld = view(raw, 'weld', Uint16Array);
  const pq = view(raw, `${v}.position`, Int16Array);
  const cq = view(raw, `${v}.color`, Uint8Array);
  const s = raw.manifest.variants[v]!.positionScale / 32767;
  const n = counts.positions;
  const P = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) P[i] = pq[i] * s;
  // canonical (welded) normals so UV seams do not crease the shading
  const N = new Float32Array(n * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < index.length; t += 3) {
    const i0 = weld[index[t]], i1 = weld[index[t + 1]], i2 = weld[index[t + 2]];
    a.fromArray(P, i0 * 3); b.fromArray(P, i1 * 3); c.fromArray(P, i2 * 3);
    b.sub(a); c.sub(a); b.cross(c); // area-weighted face normal
    for (const i of [i0, i1, i2]) { N[i * 3] += b.x; N[i * 3 + 1] += b.y; N[i * 3 + 2] += b.z; }
  }
  const m = counts.vertices;
  const pos = new Float32Array(m * 3), nor = new Float32Array(m * 3), uv = new Float32Array(m * 2), col = new Float32Array(m * 3);
  for (let j = 0; j < m; j++) {
    const i = weld[j];
    let nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    pos[j * 3] = P[i * 3]; pos[j * 3 + 1] = P[i * 3 + 1]; pos[j * 3 + 2] = P[i * 3 + 2];
    nor[j * 3] = nx; nor[j * 3 + 1] = ny; nor[j * 3 + 2] = nz;
    uv[j * 2] = uvq[j * 2] / 65535; uv[j * 2 + 1] = uvq[j * 2 + 1] / 65535;
    const k = new THREE.Color().setRGB(cq[i * 3] / 255, cq[i * 3 + 1] / 255, cq[i * 3 + 2] / 255, THREE.SRGBColorSpace);
    col[j * 3] = k.r; col[j * 3 + 1] = k.g; col[j * 3 + 2] = k.b;
  }
  const g = new THREE.BufferGeometry();
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(index), 1));
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/* ---------- placeholder: only when no head data could be read at all ---------- */

const PLACEHOLDER: Record<PortraitVariant, { skin: string; hair: string; beard: string | null; bald: number }> = {
  socrates: { skin: '#b88358', hair: '#d8cbb0', beard: '#8a5530', bald: 0.55 },
  youth: { skin: '#c58b62', hair: '#5a3418', beard: null, bald: 0 },
  crito: { skin: '#a8754a', hair: '#2a2420', beard: '#2f2822', bald: 0 },
  plato: { skin: '#b68a62', hair: '#cfcac0', beard: '#d6d2ca', bald: 0.45 },
  // Cezanne's orange flesh planes and near-black hair (moustaches are left to the real heads)
  'left-player': { skin: '#b0704c', hair: '#3a2a20', beard: '#4a3324', bald: 0 },
  'center-player': { skin: '#b47a58', hair: '#2a211c', beard: null, bald: 0 },
  'right-player': { skin: '#9a5a3c', hair: '#231b18', beard: null, bald: 0 },
  observer: { skin: '#a0603e', hair: '#2e231d', beard: null, bald: 0 },
  // Sargent's lavender-white skin and dark auburn hair
  gautreau: { skin: '#e2d6d2', hair: '#5a2c1a', beard: null, bald: 0 },
};

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** a sculpted (not spherical) head in head units with hair, brow, eye shadows, nose and beard in vertex paint */
function placeholderGeometry(v: PortraitVariant): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.5, 40, 30);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const spec = PLACEHOLDER[v];
  const skin = new THREE.Color(spec.skin), hair = new THREE.Color(spec.hair), dark = new THREE.Color(spec.skin).multiplyScalar(0.45);
  const beard = spec.beard ? new THREE.Color(spec.beard) : null;
  const col = new Float32Array(p.count * 3);
  const k = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // skull deeper than wide, jaw narrowing toward the chin, nose and brow on the face
    const low = Math.max(0, -y) * 2;
    x *= 0.78 - 0.18 * low;
    z *= 0.95 - 0.12 * low;
    if (z > 0) z += 0.09 * Math.exp(-((x / 0.07) ** 2 + ((y + 0.04) / 0.11) ** 2)) + 0.04 * Math.exp(-((x / 0.28) ** 2 + ((y - 0.12) / 0.05) ** 2));
    p.setXYZ(i, x, y, z);
    const r = Math.hypot(x, y, z) || 1;
    const fz = z / r; // +1 straight at the face, -1 at the back
    // hair: everything behind the face's rim and above the hairline; bald heads keep a bare crown
    let wHair = smooth(-0.05, 0.25, y - 0.25 * Math.max(0, fz)) * (1 - smooth(0.2, 0.55, fz) * smooth(0.18, 0.08, y));
    wHair = Math.max(wHair, smooth(0.35, -0.1, fz) * smooth(-0.3, -0.12, y));
    if (spec.bald > 0) wHair *= 1 - spec.bald * smooth(0.22, 0.4, y) * smooth(-0.6, 0.2, fz);
    k.copy(skin).lerp(hair, wHair);
    if (beard) k.lerp(beard, smooth(-0.08, -0.2, y) * smooth(-0.1, 0.25, fz) * (1 - 0.7 * Math.exp(-((x / 0.08) ** 2 + ((y + 0.16) / 0.04) ** 2))));
    k.lerp(dark, 0.7 * Math.exp(-(((Math.abs(x) - 0.12) / 0.05) ** 2 + ((y - 0.06) / 0.03) ** 2)) * smooth(0.2, 0.4, z));
    col[i * 3] = k.r; col[i * 3 + 1] = k.g; col[i * 3 + 2] = k.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/* ---------- Madame X's crescent: a small jewelled mesh of its own, never paint on the hair ---------- */

/** a thin crescent, horns up, in the xy plane (radius 1), plus the cut stones set along it */
function crescentGeometries(): { metal: THREE.BufferGeometry; stones: THREE.BufferGeometry } {
  const shape = new THREE.Shape();
  // outer arc through the bottom, inner arc (a smaller circle set higher) back: the classic moon
  shape.absarc(0, 0, 1, Math.PI * 0.92, Math.PI * 0.08, false);
  shape.absarc(0, 0.38, 0.78, Math.PI * 0.08 - 0.12, Math.PI * 0.92 + 0.12, true);
  const metal = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2, curveSegments: 36 });
  metal.translate(0, 0, -0.06);
  const stones: THREE.BufferGeometry[] = [];
  const n = 13;
  for (let k = 0; k < n; k++) {
    // graded stones down the middle of the band, largest where it is widest (the bottom), smaller to the horns
    const a = Math.PI * (0.97 + (1.06 * k) / (n - 1));
    const sa = Math.sin(a);
    const inner = 0.38 * sa + Math.sqrt(0.1444 * sa * sa + 0.464); // where this ray leaves the inner circle
    const width = 1 - inner;
    if (width < 0.12) continue;
    const r = Math.min(0.17, 0.36 * width);
    const mid = (1 + inner) / 2;
    const g = new THREE.IcosahedronGeometry(r, 1);
    g.scale(1, 1, 0.6);
    g.translate(Math.cos(a) * mid, sa * mid, 0.13);
    stones.push(g);
  }
  // one buffer for the stones: positions and normals concatenated (all non-indexed)
  const flat = stones.map((g) => (g.index ? g.toNonIndexed() : g));
  const count = flat.reduce((c, g) => c + g.getAttribute('position').count, 0);
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3);
  let o = 0;
  for (const g of flat) {
    pos.set(g.getAttribute('position').array as Float32Array, o);
    nor.set(g.getAttribute('normal').array as Float32Array, o);
    o += g.getAttribute('position').count * 3;
  }
  for (const g of new Set([...stones, ...flat])) g.dispose();
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sg.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return { metal, stones: sg };
}

/* ---------- the handle ---------- */

const _q = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _ps = new THREE.Vector3();
const _pp = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _f = new THREE.Vector3();

function place(obj: THREE.Object3D, o: Omit<PortraitOptions, 'name' | 'variant'>): void {
  const parent = obj.parent;
  _f.set(o.facing.x, 0, o.facing.z);
  if (_f.lengthSq() < 1e-10) _f.set(0, 0, 1);
  _f.normalize();
  const yaw = Math.atan2(_f.x, _f.z);
  // bow about the head's own ear-to-ear axis, then turn it to face
  _q.setFromEuler(new THREE.Euler(o.bow ?? 0, yaw, 0, 'YXZ'));
  const h = Math.max(1e-4, o.height);
  if (parent) {
    parent.updateWorldMatrix(true, false);
    parent.matrixWorld.decompose(_pp, _pq, _ps);
    _m.copy(parent.matrixWorld).invert();
    obj.position.copy(o.center).applyMatrix4(_m);
    obj.quaternion.copy(_pq).invert().multiply(_q);
    obj.scale.setScalar(h / Math.max(1e-6, (_ps.x + _ps.y + _ps.z) / 3));
  } else {
    obj.position.copy(o.center);
    obj.quaternion.copy(_q);
    obj.scale.setScalar(h);
  }
  obj.updateMatrixWorld(true);
}

class PortraitSet<V extends PortraitVariant> implements Portraits<V> {
  private readonly geos = new Map<PortraitVariant, THREE.BufferGeometry>();
  private readonly mats = new Map<PortraitVariant, THREE.Material>();
  private readonly extras: { dispose(): void }[] = [];
  private crescent: { metal: THREE.BufferGeometry; stones: THREE.BufferGeometry; gold: THREE.Material; gem: THREE.Material } | null = null;
  private readonly heads = new Set<THREE.Object3D>();
  private disposed = false;

  constructor(
    readonly pack: PortraitPack,
    readonly variants: readonly V[],
    private readonly raw: Raw | null,
    private readonly textures: Map<PortraitVariant, { tex: THREE.Texture; close(): void }>,
    readonly quality: PortraitQuality,
  ) {}

  private geometry(v: PortraitVariant): THREE.BufferGeometry {
    let g = this.geos.get(v);
    if (!g) {
      g = this.raw ? buildGeometry(this.raw, v) : placeholderGeometry(v);
      this.geos.set(v, g);
    }
    return g;
  }

  private material(v: PortraitVariant): THREE.Material {
    let m = this.mats.get(v);
    if (!m) {
      const t = this.textures.get(v)?.tex;
      // paint carries its own light softly (the bake removed most of the sheet's lighting); stay matte
      m = new THREE.MeshStandardMaterial(
        t ? { map: t, roughness: 0.82, metalness: 0 } : { vertexColors: true, roughness: 0.85, metalness: 0 },
      );
      m.name = `portrait:${v}`;
      this.mats.set(v, m);
    }
    return m;
  }

  private crescentMesh(name: string, spec: CrescentSpec): THREE.Object3D {
    if (!this.crescent) {
      const { metal, stones } = crescentGeometries();
      // a pale gold setting carrying white stones: it reads as the painted diamond crescent, not a gold one
      const gold = new THREE.MeshStandardMaterial({ color: 0xe6dcc0, metalness: 0.45, roughness: 0.35, name: 'portrait:crescent-gold' });
      const gem = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0, roughness: 0.08, emissive: 0x4a4740, name: 'portrait:crescent-stones' });
      this.crescent = { metal, stones, gold, gem };
      this.extras.push(metal, stones, gold, gem);
    }
    const c = this.crescent;
    const pin = new THREE.Group();
    pin.name = `${name}:crescent`;
    const metal = new THREE.Mesh(c.metal, c.gold);
    metal.name = `${name}:crescent-metal`;
    const stones = new THREE.Mesh(c.stones, c.gem);
    stones.name = `${name}:crescent-stones`;
    for (const m of [metal, stones]) { m.castShadow = true; pin.add(m); }
    // at its painted place (triangulated from the sheet's three views), horns up and leaning toward her
    // left as the sheet shows it, its face turned to the front; its lower curve sits in the chignon
    pin.position.set(spec.center[0], spec.center[1], spec.center[2]);
    pin.rotation.set(-0.25, 0, -0.35);
    pin.scale.setScalar(spec.radius);
    return pin;
  }

  add(parent: THREE.Object3D, o: PortraitOptions<V>): THREE.Object3D {
    const group = new THREE.Group();
    group.name = o.name;
    if (this.disposed) {
      console.warn('portraits: add() after dispose()');
      return group;
    }
    let v: PortraitVariant = o.variant;
    if (!(this.variants as readonly string[]).includes(v)) {
      const fb = PACK_FALLBACK[this.pack];
      console.warn(`portraits: no '${String(o.variant)}' head in the ${this.pack} pack, using '${fb}'`);
      v = fb;
    }
    const mesh = new THREE.Mesh(this.geometry(v), this.material(v));
    mesh.name = `${o.name}:head`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    const spec = this.raw?.manifest.variants[v];
    const info: PortraitInfo = {
      variant: v,
      neck: spec ? new THREE.Vector3(...spec.neck) : new THREE.Vector3(0, -0.62, -0.05),
      beardBottom: spec ? spec.beardBottom : -0.5,
    };
    if (spec?.hatBand) info.hatBand = { ...spec.hatBand };
    if (spec?.neckRing) info.neckRing = spec.neckRing.map((p) => new THREE.Vector3(...p));
    if (spec?.underlapRing) info.underlapRing = spec.underlapRing.map((p) => new THREE.Vector3(...p));
    if (spec?.skin) info.skin = new THREE.Color(spec.skin);
    if (spec?.crescent) group.add(this.crescentMesh(o.name, spec.crescent));
    group.userData.portrait = info;
    parent.add(group);
    place(group, o);
    this.heads.add(group);
    return group;
  }

  pose(head: THREE.Object3D, o: Omit<PortraitOptions, 'name' | 'variant'>): void {
    if (!this.disposed) place(head, o);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const h of this.heads) h.removeFromParent();
    this.heads.clear();
    for (const g of this.geos.values()) g.dispose();
    for (const m of this.mats.values()) m.dispose();
    for (const t of this.textures.values()) { t.tex.dispose(); t.close(); }
    for (const e of this.extras) e.dispose();
    this.geos.clear();
    this.mats.clear();
    this.textures.clear();
    this.extras.length = 0;
    this.crescent = null;
  }
}

/**
 * Loads one pack of painted heads (same-origin static assets, no external network): no argument or
 * 'socrates' for David's four, 'card-players' for Cezanne's four men, 'madame-x' for Gautreau.
 * Only that pack is fetched. Never rejects: missing textures fall back to vertex paint, missing data
 * to a placeholder (an unknown pack name too, with a warning), and the next call tries the network
 * again. Each call returns an independent handle; dispose it with its scene.
 */
export function loadPortraits(): Promise<Portraits<SocratesVariant>>;
export function loadPortraits<P extends PortraitPack>(pack: P): Promise<Portraits<PortraitPackVariants[P]>>;
export function loadPortraits(pack?: string): Promise<Portraits<PortraitVariant>>;
export async function loadPortraits(pack?: string): Promise<Portraits<PortraitVariant>> {
  const known = pack === undefined || Object.prototype.hasOwnProperty.call(PORTRAIT_PACKS, pack);
  const p: PortraitPack = known && pack !== undefined ? (pack as PortraitPack) : 'socrates';
  const variants: readonly PortraitVariant[] = PORTRAIT_PACKS[p];
  if (!known) {
    console.warn(`portraits: no '${pack}' pack (have ${Object.keys(PORTRAIT_PACKS).join(', ')}); using placeholders`);
    return new PortraitSet(p, variants, null, new Map(), 'placeholder');
  }
  let raw: Raw;
  try {
    raw = await loadRaw(p);
  } catch (e) {
    console.warn(`portraits: ${p} head data unavailable, using placeholders`, e);
    return new PortraitSet(p, variants, null, new Map(), 'placeholder');
  }
  const textures = new Map<PortraitVariant, { tex: THREE.Texture; close(): void }>();
  await Promise.all(
    variants.map(async (v) => {
      const blob = raw.images.get(v);
      if (!blob) return;
      try {
        const img = await decode(blob);
        const tex = new THREE.Texture(img.source as THREE.Texture['image']);
        tex.flipY = img.flipY;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = 4;
        tex.generateMipmaps = true;
        tex.needsUpdate = true;
        tex.name = `portrait:${v}`;
        textures.set(v, { tex, close: img.close });
      } catch (e) {
        console.warn(`portraits: ${v} texture undecodable, using vertex paint`, e);
      }
    }),
  );
  const quality: PortraitQuality = textures.size === variants.length ? 'painted' : 'vertex-paint';
  return new PortraitSet(p, variants, raw, textures, quality);
}
