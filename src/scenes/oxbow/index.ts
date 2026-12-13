import * as THREE from 'three';
import { makeAtelier, type AtelierContext } from '../../atelier';
import { bounded, CLIFF, height, LOOKOUT, LOOKOUT_Y, rim, STEPS, stairPoint, STAIR_A, STAIR_B, TREAD } from './ground';
import { barkMaterial, barkRelief } from './bark';
import * as T from './trace';
import { buildValleySurround } from './valley';
import { fern, hemlock, join, leafCloud, limb, mass, noise3, oak, sequence, shrub, slab, stone, type TreeParts } from './wood';

/**
 * Thomas Cole, View from Mount Holyoke, Northampton, Massachusetts, after a
 * Thunderstorm (The Oxbow), 1836.
 *
 * The painter stands on a shoulder of the mountain. The ground falls ahead to
 * a bench that carries the storm-blasted tree, the shattered stump, the great
 * boulder and, at the rim, the ledge where Cole sits with his easel beside a
 * furled umbrella. Past the rim the wooded flank drops to the Connecticut
 * valley and the river bend.
 *
 * Everything painted as a separate object is traced on the museum image
 * (trace.ts) and stands at its own distance. What the canvas cannot show is
 * modelled here: the far sides and hidden limbs of the tree, its crown in
 * depth, the gully under the ledge, the wooded ridge to the left, the valley
 * rim to the right and, behind, stone steps climbing to a lookout slab under
 * hemlocks. Modelled parts stay out of the painter's view of the canvas (or
 * behind a painted object), so the opening is the painting.
 */

type P3 = [number, number, number];
type UVD = readonly [number, number, number];

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const C = (hex: string) => new THREE.Color(hex);

// palette from the canvas: storm shade on the left, wet bark, lichen, sunlit moss
const BARK = C('#4a3d28');
const BARK_DARK = C('#33291b');
const LICHEN = C('#7d8064');
const MOSS = C('#55602a');
const TORN = C('#a5713a');
const LEAF = C('#55632c');
const LEAF_WARM = C('#8d8a3c');
const OAK_LEAF = C('#4a6129');
const NEEDLE = C('#35492d');
const GRANITE = C('#6a655a');
const STEP = C('#77726a');
const RUST = C('#8a4a2a');

const EYE = 1.65;
const FOV = 40;
const PITCH = 1.25;
const FAR = 1800;
/** forward distances of the painted planes, metres */
const D = {
  trunk: 11.6,
  leader: 11.75,
  bent: 11.25,
  cross: 11.4,
  crown: 12.3,
  sprayHigh: 11.2,
  sprayRight: 11.0,
  sprayLeft: 12.4,
  sprayLow: 10.9,
  stump: 14.4,
  fallen: 14.25,
  boulder: 15.8,
  stoneLeft: 14.6,
  ledge: 21,
  cole: 20.5,
  pack: 22,
  rimShrub: 14,
  spur: 110,
  crest: 1500,
};

function inPoly(o: T.Outline, u: number, v: number): boolean {
  let c = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    if (o[i][1] > v !== o[j][1] > v && u < ((o[j][0] - o[i][0]) * (v - o[i][1])) / (o[j][1] - o[i][1]) + o[i][0]) c = !c;
  }
  return c;
}

async function build(a: AtelierContext): Promise<void> {
  const paint = a.material('#ffffff');
  paint.vertexColors = true;
  paint.roughness = 1;
  const twoSided = a.material('#ffffff');
  twoSided.vertexColors = true;
  twoSided.roughness = 1;
  twoSided.side = THREE.DoubleSide;
  const rock = a.material('#ffffff');
  rock.vertexColors = true;
  rock.roughness = 0.95;
  rock.flatShading = true;
  const wet = a.material('#ffffff');
  wet.vertexColors = true;
  wet.roughness = 0.3;
  wet.flatShading = true;

  const add = (name: string, parts: THREE.BufferGeometry[], parent: THREE.Object3D, material = paint, shadow = true): THREE.Mesh => {
    const m = new THREE.Mesh(join(parts), material);
    m.name = name;
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const addTree = (name: string, t: TreeParts, parent: THREE.Object3D) => {
    add(`${name}:wood`, t.wood, parent);
    if (t.leaves.length) add(`${name}:leaves`, t.leaves, parent, twoSided);
  };
  // the returning sun (spec.cast), for the moss on the shaded side of the bark
  const SUN = V(0.6, 0.72, 0.34);
  const barkWood = barkMaterial(a.material('#ffffff'), SUN);
  barkWood.vertexColors = true;
  barkWood.roughness = 1;
  /** the long direction of a painted outline laid at its depth (principal axis, world space) */
  const grain = (outline: T.Outline, depth: number): THREE.Vector3 => {
    const pts = outline.map(([u, v]) => a.pixel(u, v, depth));
    const m = pts.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / pts.length);
    let xx = 0;
    let xy = 0;
    let yy = 0;
    for (const p of pts) {
      const dx = p.x - m.x;
      const dy = p.y - m.y;
      xx += dx * dx;
      xy += dx * dy;
      yy += dy * dy;
    }
    const ang = 0.5 * Math.atan2(2 * xy, xx - yy);
    return V(Math.cos(ang), Math.sin(ang), 0);
  };
  const at = (u: number, v: number, depth: number): P3 => {
    const p = a.pixel(u, v, depth);
    return [p.x, p.y, p.z];
  };
  const px = (q: UVD | readonly [number, number], depth?: number) => a.pixel(q[0], q[1], depth ?? (q as UVD)[2]);
  const onGround = (x: number, z: number, lift = 0) => V(x, a.ground(x, z) + lift, z);

  /* ----- what the painter can see: used to keep modelled additions off the canvas ----- */
  const covers: Array<{ outline: T.Outline; depth: number }> = [];
  const relief = (o: Parameters<AtelierContext['relief']>[0]) => {
    covers.push({ outline: o.outline as T.Outline, depth: o.depth });
    return a.relief(o);
  };
  /** true when a world point shows on the canvas from the painter's eye */
  const seen = (p: THREE.Vector3, pad = 0.02): boolean => {
    const q = a.project(p);
    if (!q || q.u < -pad || q.u > 1 + pad || q.v < -pad || q.v > 1 + pad) return false;
    // behind a painted object
    for (const c of covers) if (-p.z > c.depth && inPoly(c.outline, q.u, q.v)) return false;
    // below the ground the painter looks across
    const e = a.eye;
    for (let i = 1; i < 40; i++) {
      const t = i / 40;
      const x = e.x + (p.x - e.x) * t;
      const z = e.z + (p.z - e.z) * t;
      if (a.ground(x, z) > e.y + (p.y - e.y) * t + 0.03) return false;
    }
    return true;
  };
  /** true when any of five points across a top of radius r shows on the canvas */
  const peeks = (p: THREE.Vector3, r: number): boolean =>
    [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([ox, oz]) => seen(V(p.x + ox, p.y, p.z + oz), 0.03));
  /** a limb along painted image points, each at its own depth */
  const uvLimb = (path: UVD[], r0: number, r1: number, bark = BARK, seed = 1, moss?: THREE.Color) =>
    limb(path.map((q) => px(q)), r0, r1, { bark, moss, gnarl: 0.2, radial: 7, seed });
  /** leaf clouds behind a painted foliage mass, inside its silhouette */
  const behind = (outline: T.Outline, depth: number, reach: number, count: number, radius: number, seed: number): THREE.BufferGeometry[] => {
    const rand = sequence(seed);
    const out: THREE.BufferGeometry[] = [];
    let u0 = 1;
    let u1 = 0;
    let v0 = 1;
    let v1 = 0;
    for (const [u, v] of outline) {
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    for (let i = 0; i < 900 && out.length < count; i++) {
      const u = u0 + rand() * (u1 - u0);
      const v = v0 + rand() * (v1 - v0);
      const d = depth + 0.12 + rand() * rand() * reach;
      const du = radius / (1.07 * d);
      const dv = (radius * 0.75) / (0.73 * d);
      if (u < 0.01 || !inPoly(outline, u, v) || !inPoly(outline, u - du, v) || !inPoly(outline, u + du, v) || !inPoly(outline, u, v - dv) || !inPoly(outline, u, v + dv)) continue;
      out.push(leafCloud(a.pixel(u, v, d), V(radius, radius * 0.7, radius * 1.3), 150, seed + i, LEAF, 0.034, LEAF_WARM));
    }
    return out;
  };

  /* ------------------------------------------------------------------ the far valley */

  {
    // the sunny hill beyond the river is a real hill in front of the sky
    const crest = relief({ name: 'distant-crest', outline: T.crest, depth: D.crest, thickness: 180, color: '#8a8468', shape: 'rounded', base: false });
    a.mark('distant-crest', crest, px(T.ANCHOR.distantCrest, D.crest - 2));

    // water of the outer bend: a level sheet just above the valley floor, carrying the painted river
    const ring = T.bend.map(([u, v]) => a.fromGround(u, v));
    const shape = new THREE.Shape(ring.map((p) => new THREE.Vector2(p.x, -p.z)));
    const geo = new THREE.ShapeGeometry(shape);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const level = ring.reduce((s, p) => s + p.y, 0) / ring.length + 0.8;
    for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i), level, -pos.getY(i));
    geo.computeBoundingSphere();
    const tanV = Math.tan((FOV * Math.PI) / 360);
    const pr = (PITCH * Math.PI) / 180;
    const water = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        uniforms: {
          uOrig: { value: a.original },
          uEye: { value: a.eye.clone() },
          uPitch: { value: new THREE.Vector2(Math.cos(pr), Math.sin(pr)) },
          uTan: { value: new THREE.Vector2(tanV * a.size.aspect, tanV) },
        },
        vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `uniform sampler2D uOrig; uniform vec3 uEye; uniform vec2 uPitch; uniform vec2 uTan; varying vec3 vW;
          void main(){
            vec3 d = vW - uEye;
            vec3 c = vec3(d.x, d.y * uPitch.x + d.z * uPitch.y, d.y * uPitch.y - d.z * uPitch.x);
            vec2 uv = vec2(0.5 + c.x / (max(c.z, 1e-3) * uTan.x) * 0.5, 0.5 + c.y / (max(c.z, 1e-3) * uTan.y) * 0.5);
            gl_FragColor = vec4(texture2D(uOrig, clamp(uv, 0.0, 1.0)).rgb * 1.03, 1.0);
            #include <colorspace_fragment>
          }`,
        side: THREE.DoubleSide,
        fog: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    water.name = 'oxbow:water';
    const oxbow = a.group('oxbow');
    oxbow.add(water);
    // the measured tip, where its sight line meets the water
    const far = px(T.ANCHOR.oxbowTip, 1000);
    const k = (level - a.eye.y) / (far.y - a.eye.y);
    a.mark('oxbow-tip', water, a.eye.clone().lerp(far, k));

    // the wooded spur of the mountain below the ledge
    relief({ name: 'wooded-spur', outline: T.spur, depth: D.spur, thickness: 60, color: '#3d4a22', shape: 'foliage', base: false });
  }

  /* ------------------------------------------------------------------ the valley to the right of the canvas */

  let fieldsTone: THREE.Color | null = null;
  let fieldsMaterial: THREE.MeshBasicMaterial | null = null;
  {
    // Past the right edge the valley goes on: harvest fields, pasture, hedgerows and the river
    // winding away downstream, laid on the valley floor and fading into the painted distance.
    const half = Math.atan(Math.tan((FOV * Math.PI) / 360) * a.size.aspect);
    const az0 = half + 0.055;
    const az1 = 2.55;
    const r0 = 120;
    const r1 = 1500;
    const na = 110;
    const nr = 46;
    const ss = (lo: number, hi: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
      return t * t * (3 - 2 * t);
    };
    // a painted map of the valley floor, in metres: X0..X1 across, Z0..Z1 from far ahead to behind
    const X0 = 60;
    const X1 = 1560;
    const Z0 = -1500;
    const Z1 = 1300;
    const cw = 1024;
    const ch = 2048;
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const g2 = canvas.getContext('2d');
    const mx = (x: number) => ((x - X0) / (X1 - X0)) * cw;
    const mz = (z: number) => ((z - Z0) / (Z1 - Z0)) * ch;
    if (g2) {
      const rand = sequence(1836);
      g2.fillStyle = '#9a9656';
      g2.fillRect(0, 0, cw, ch);
      const crops = ['#bfa458', '#ae8f4a', '#8d9450', '#748646', '#c8b46a', '#93744a', '#7f8c4c', '#a89a52'];
      // fields: a skewed patchwork, some hedged, some showing their rows
      const ux = [0.94, 0.34];
      const uz = [-0.34, 0.94];
      for (let i = -12; i < 22; i++) {
        for (let j = -34; j < 30; j++) {
          const fw = 96;
          const fh = 62;
          const corner = (di: number, dj: number): [number, number] => {
            const a0 = (i + di) * fw + (noise3((i + di) * 3.3, 1.1, (j + dj) * 2.7) - 0.5) * 40;
            const b0 = (j + dj) * fh + (noise3((i + di) * 1.9, 6.1, (j + dj) * 3.9) - 0.5) * 26;
            return [mx(600 + a0 * ux[0] + b0 * uz[0]), mz(a0 * ux[1] + b0 * uz[1])];
          };
          const q = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
          g2.beginPath();
          g2.moveTo(q[0][0], q[0][1]);
          for (let k = 1; k < 4; k++) g2.lineTo(q[k][0], q[k][1]);
          g2.closePath();
          g2.fillStyle = crops[Math.floor(rand() * crops.length)];
          g2.globalAlpha = 0.75 + rand() * 0.25;
          g2.fill();
          g2.globalAlpha = 1;
          if (rand() < 0.3) {
            // crop rows or stooks
            g2.strokeStyle = 'rgba(90,70,35,0.28)';
            g2.lineWidth = 1;
            for (let r = 1; r < 8; r++) {
              const t = r / 8;
              g2.beginPath();
              g2.moveTo(q[0][0] + (q[3][0] - q[0][0]) * t, q[0][1] + (q[3][1] - q[0][1]) * t);
              g2.lineTo(q[1][0] + (q[2][0] - q[1][0]) * t, q[1][1] + (q[2][1] - q[1][1]) * t);
              g2.stroke();
            }
          }
          if (rand() < 0.5) {
            // a hedgerow of single trees along one side
            const [p0, p1] = rand() < 0.5 ? [q[0], q[1]] : [q[1], q[2]];
            const n = 5 + Math.floor(rand() * 9);
            for (let k = 0; k < n; k++) {
              const t = (k + rand() * 0.6) / n;
              const tx = p0[0] + (p1[0] - p0[0]) * t;
              const tz = p0[1] + (p1[1] - p0[1]) * t;
              const tr = 2.2 + rand() * 3;
              g2.fillStyle = 'rgba(40,45,25,0.45)';
              g2.beginPath();
              g2.ellipse(tx - tr * 0.6, tz + tr * 0.25, tr * 1.2, tr * 0.8, 0, 0, Math.PI * 2);
              g2.fill();
              g2.fillStyle = rand() < 0.5 ? '#4c5a2e' : '#5f6a34';
              g2.beginPath();
              g2.arc(tx, tz, tr, 0, Math.PI * 2);
              g2.fill();
            }
          }
        }
      }
      // woodlots
      for (let k = 0; k < 26; k++) {
        const wx = rand() * cw;
        const wz = rand() * ch;
        for (let t = 0; t < 60; t++) {
          g2.fillStyle = ['#3f4c28', '#4a5a2c', '#58652f'][Math.floor(rand() * 3)];
          g2.beginPath();
          g2.arc(wx + (rand() - 0.5) * 70 * rand(), wz + (rand() - 0.5) * 90 * rand(), 3 + rand() * 4, 0, Math.PI * 2);
          g2.fill();
        }
      }
      // the river going on downstream: banks, pale water, a streak of sky
      const course: Array<[number, number]> = [[110, -330], [165, -298], [255, -258], [380, -275], [500, -350], [620, -385], [760, -335], [900, -380], [1100, -520], [1320, -560], [1600, -500]];
      const river = (width: number, style: string) => {
        g2.strokeStyle = style;
        g2.lineWidth = width;
        g2.lineCap = 'round';
        g2.lineJoin = 'round';
        g2.beginPath();
        g2.moveTo(mx(course[0][0]), mz(course[0][1]));
        for (let i = 1; i + 1 < course.length; i++) {
          g2.quadraticCurveTo(mx(course[i][0]), mz(course[i][1]), mx((course[i][0] + course[i + 1][0]) / 2), mz((course[i][1] + course[i + 1][1]) / 2));
        }
        g2.stroke();
      };
      river(78, '#5b6234');
      river(66, '#c9b98a');
      river(58, '#a9b6b6');
      river(30, 'rgba(214,222,224,0.55)');
      // haze thickening with distance from the mountain
      const haze = g2.createRadialGradient(mx(0), mz(0), (300 / (X1 - X0)) * cw, mx(0), mz(0), (1500 / (X1 - X0)) * cw);
      haze.addColorStop(0, 'rgba(190,180,150,0)');
      haze.addColorStop(1, 'rgba(190,180,150,0.72)');
      g2.fillStyle = haze;
      g2.fillRect(0, 0, cw, ch);
    }
    if (g2) {
      // mean of the fields near the hand-over (the first few hundred metres past the surround), linear
      const x0 = Math.round(mx(250));
      const z0 = Math.round(mz(-700));
      const dd = g2.getImageData(x0, z0, Math.round(mx(700)) - x0, Math.round(mz(-250)) - z0).data;
      let r = 0;
      let gg = 0;
      let b = 0;
      const n = dd.length / 4;
      for (let i = 0; i < dd.length; i += 4) {
        r += dd[i];
        gg += dd[i + 1];
        b += dd[i + 2];
      }
      fieldsTone = new THREE.Color().setRGB(r / n / 255, gg / n / 255, b / n / 255, THREE.SRGBColorSpace);
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const pos: number[] = [];
    const col: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= nr; j++) {
      const r = r0 * Math.pow(r1 / r0, j / nr);
      for (let i = 0; i <= na; i++) {
        const az = az0 + ((az1 - az0) * i) / na;
        const x = r * Math.sin(az);
        const z = -r * Math.cos(az);
        pos.push(x, a.ground(x, z) + 1 + r * 0.004, z);
        uvs.push((x - X0) / (X1 - X0), 1 - (z - Z0) / (Z1 - Z0));
        // full under the surround's hand-over (valley.ts), so no blurred ground shows between them
        const alpha = ss(az0 - 0.035, az0 + 0.09, az) * (1 - ss(az1 - 0.35, az1, az)) * ss(r0, r0 + 70, r) * (1 - ss(1000, r1, r));
        col.push(1, 1, 1, alpha);
      }
    }
    for (let j = 0; j < nr; j++) {
      for (let i = 0; i < na; i++) {
        const p = j * (na + 1) + i;
        idx.push(p, p + 1, p + na + 1, p + 1, p + na + 2, p + na + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    fieldsMaterial = new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide });
    fieldsMaterial.addEventListener('dispose', () => map.dispose());
    const fields = new THREE.Mesh(g, fieldsMaterial);
    fields.name = 'valley-fields';
    fields.renderOrder = 1;
    a.scene.add(fields);
  }

  // the surround's own valley, laid on the valley floor right of the canvas and handing over to the fields above
  const valley = await buildValleySurround(a, {
    fov: FOV,
    pitch: PITCH,
    horizon: 0.54,
    az0: Math.atan(Math.tan((FOV * Math.PI) / 360) * a.size.aspect) - 0.05,
    az1: 0.95,
    r0: 45,
    // out to the rim, where the terrain meets the far wall on the painted horizon
    r1: 1780,
  });
  // the painted fields beyond take the surround's own light at the hand-over
  if (valley?.margin && fieldsTone) {
    const k = new THREE.Color(valley.margin.r / Math.max(0.01, fieldsTone.r), valley.margin.g / Math.max(0.01, fieldsTone.g), valley.margin.b / Math.max(0.01, fieldsTone.b));
    fieldsMaterial?.color.setRGB(Math.min(1.25, Math.max(0.45, k.r)), Math.min(1.25, Math.max(0.45, k.g)), Math.min(1.25, Math.max(0.45, k.b)));
  }

  /* ------------------------------------------------------------------ the storm tree */

  const tree = a.group('storm-tree');
  {
    const SIDE = '#3b3122';
    const trunk = relief({ name: 'storm-tree:trunk', outline: T.trunk, depth: D.trunk, thickness: 0.9, color: SIDE, shape: 'rounded' });
    a.mark('broken-limb', trunk, px(T.ANCHOR.brokenLimb, D.trunk - 0.08));
    const leader = relief({ name: 'storm-tree:leader', outline: T.leader, depth: D.leader, thickness: 0.5, color: SIDE, shape: 'rounded', base: false });
    const bent = relief({ name: 'storm-tree:bent-stem', outline: T.bent, depth: D.bent, thickness: 0.55, color: '#30261a', shape: 'rounded' });
    const cross = relief({ name: 'storm-tree:cross-limb', outline: T.crossLimb, depth: D.cross, thickness: 0.16, color: '#5d5f48', shape: 'rounded', base: false });
    const foliage = (name: string, outline: T.Outline, depth: number, thickness: number) =>
      relief({ name: `storm-tree:${name}`, outline, depth, thickness, color: '#46512a', shape: 'foliage', base: false });
    // the painted leaves are thin sheets; the volume of the crown is real leaf sprays behind and beside them
    const crown = foliage('crown', T.crown, D.crown, 0.3);
    a.mark('storm-tree', crown, px(T.ANCHOR.stormTree, D.crown - 0.08));
    const sprays = [
      foliage('spray-high', T.sprayHigh, D.sprayHigh, 0.05),
      foliage('spray-right', T.sprayRight, D.sprayRight, 0.05),
      foliage('spray-left', T.sprayLeft, D.sprayLeft, 0.05),
      foliage('spray-low', T.sprayLow, D.sprayLow, 0.05),
    ];
    tree.add(trunk, leader, bent, cross, crown, ...sprays);
    // their closed sides and backs wear Cole's bark rather than one mean colour
    barkRelief(trunk, grain(T.trunk, D.trunk), SUN);
    barkRelief(leader, grain(T.leader, D.leader), SUN);
    barkRelief(bent, grain(T.bent, D.bent), SUN);
    barkRelief(cross, grain(T.crossLimb, D.cross), SUN, 0.7);

    const wood: THREE.BufferGeometry[] = [];
    const leaves: THREE.BufferGeometry[] = [];
    // limbs the canvas hides: each runs away from the painter behind its own painted wood
    const hidden: Array<{ path: UVD[]; r0: number; r1: number }> = [
      // dead limb straight back from the fork
      { path: [[0.156, 0.556, 11.95], [0.139, 0.516, 12.8], [0.121, 0.477, 13.7], [0.106, 0.442, 14.5]], r0: 0.09, r1: 0.025 },
      // crown boughs going back from both forks
      { path: [[0.066, 0.222, 12.5], [0.052, 0.172, 13.0], [0.037, 0.132, 13.6]], r0: 0.07, r1: 0.02 },
      { path: [[0.066, 0.222, 12.5], [0.079, 0.162, 13.1], [0.084, 0.128, 13.8]], r0: 0.07, r1: 0.02 },
      { path: [[0.031, 0.25, 12.5], [0.017, 0.2, 13.0], [0.012, 0.152, 13.4]], r0: 0.06, r1: 0.02 },
      { path: [[0.1, 0.19, 12.6], [0.112, 0.225, 13.2], [0.124, 0.262, 13.7]], r0: 0.045, r1: 0.015 },
      // the right-hand bough has a twin behind it, and the left one too
      { path: [[0.118, 0.42, 11.9], [0.15, 0.41, 12.3], [0.182, 0.425, 12.6], [0.215, 0.462, 12.8]], r0: 0.06, r1: 0.015 },
      { path: [[0.098, 0.486, 12.5], [0.062, 0.468, 13.0], [0.03, 0.458, 13.4]], r0: 0.05, r1: 0.015 },
      // second torn top behind the shattered one
      { path: [[0.172, 0.6, 11.9], [0.174, 0.56, 12.05], [0.18, 0.528, 12.25]], r0: 0.1, r1: 0.02 },
    ];
    hidden.forEach((h, i) => wood.push(uvLimb(h.path, h.r0, h.r1, i === 7 ? TORN : BARK, 10 + i, LICHEN)));
    // bare twigs and the dead stub, taken off the canvas and rebuilt as wood
    a.erase(T.twigs);
    a.erase(T.deadStub);
    const twig = C('#5a4a34');
    wood.push(uvLimb([[0.082, 0.36, 11.7], [0.088, 0.335, 11.55], [0.106, 0.335, 11.45], [0.126, 0.325, 11.35]], 0.03, 0.008, twig, 31));
    wood.push(uvLimb([[0.088, 0.335, 11.55], [0.094, 0.322, 11.7], [0.102, 0.32, 11.85]], 0.014, 0.005, twig, 32));
    wood.push(uvLimb([[0.106, 0.335, 11.45], [0.114, 0.343, 11.3]], 0.012, 0.005, twig, 33));
    wood.push(uvLimb([[0.106, 0.401, 11.7], [0.12, 0.4, 11.55], [0.135, 0.403, 11.45]], 0.035, 0.012, TORN, 34));
    // splinters standing behind the shattered top, and bracket fungi on the far side
    for (let k = 0; k < 9; k++) {
      const u = 0.167 + k * 0.002;
      const d = 11.68 + 0.05 * k + 0.2 * noise3(k * 1.7, 0.2, 0.9);
      const top = 0.508 + 0.03 * noise3(k * 2.3, 4.1, 0.3);
      wood.push(limb([px([u, 0.556, d]), px([u + 0.003 * (noise3(k, 1, 1) - 0.3), (0.556 + top) / 2, d + 0.04]), px([u + 0.008 * (noise3(k, 2, 2) - 0.4), top, d + 0.1])], 0.022, 0.002, { bark: TORN, gnarl: 0.35, radial: 4, seed: 40 + k }));
    }
    // roots on the side the canvas does not show
    const foot = px([0.25, 0.945, 12.05]);
    const root = (dx: number, len: number, r: number, seed: number) => {
      const pts = [foot.clone().add(V(dx * 0.2, 0.25, 0))];
      for (let i = 1; i <= 4; i++) {
        const s = (len * i) / 4;
        const x = foot.x + dx * s + (noise3(seed, i * 1.3, 0.5) - 0.5) * 0.3;
        const z = foot.z - s;
        pts.push(V(x, a.ground(x, z) + (i === 4 ? -0.06 : r * 0.5), z));
      }
      return limb(pts, r, r * 0.25, { bark: BARK_DARK, moss: MOSS, gnarl: 0.28, radial: 6, seed });
    };
    wood.push(root(-0.25, 1.9, 0.12, 51), root(0.1, 2.3, 0.11, 52), root(0.42, 1.7, 0.1, 53), root(-0.6, 1.5, 0.09, 54));
    // the crown in depth: leaf sprays behind every painted mass
    leaves.push(...behind(T.crown, D.crown, 2.4, 34, 0.26, 700));
    leaves.push(...behind(T.sprayRight, D.sprayRight, 1.3, 12, 0.15, 720));
    leaves.push(...behind(T.sprayLeft, D.sprayLeft, 1.2, 8, 0.15, 740));
    leaves.push(...behind(T.sprayHigh, D.sprayHigh, 1.0, 6, 0.13, 760));
    leaves.push(...behind(T.sprayLow, D.sprayLow, 1.0, 8, 0.15, 780));
    // the sprays hang from the painted trunk: each gets a curved stem into its mass and two forked twigs through it
    const centre = (o: T.Outline): [number, number] => {
      let su = 0;
      let sv = 0;
      for (const [u, v] of o) {
        su += u;
        sv += v;
      }
      return [su / o.length, sv / o.length];
    };
    const nearest = (o: T.Outline, cu: number, cv: number): [number, number] => {
      let best: [number, number] = [o[0][0], o[0][1]];
      let bd = Infinity;
      for (const [u, v] of o) {
        const dd = (u - cu) ** 2 + (v - cv) ** 2;
        if (dd < bd) {
          bd = dd;
          best = [u, v];
        }
      }
      return best;
    };
    // leaf clouds across a spray's front, ragged edge clouds, and short hanging shoots from its lower edge
    const wrap = (o: T.Outline, d: number, seed: number, c: [number, number], wood: THREE.BufferGeometry[], leaves: THREE.BufferGeometry[]): void => {
      const rand = sequence(seed);
      const [cu, cv] = c;
      let u0 = 1;
      let u1 = 0;
      let v0 = 1;
      let v1 = 0;
      for (const [u, v] of o) {
        u0 = Math.min(u0, u);
        u1 = Math.max(u1, u);
        v0 = Math.min(v0, v);
        v1 = Math.max(v1, v);
      }
      let placed = 0;
      for (let i = 0; i < 900 && placed < 24; i++) {
        const u = u0 + rand() * (u1 - u0);
        const v = v0 + rand() * (v1 - v0);
        const r = 0.13 + rand() * 0.15;
        const du = r / (1.07 * d);
        const dv = (r * 0.75) / (0.73 * d);
        if (!inPoly(o, u, v) || !inPoly(o, u - du, v) || !inPoly(o, u + du, v) || !inPoly(o, u, v - dv) || !inPoly(o, u, v + dv)) continue;
        placed++;
        leaves.push(leafCloud(a.pixel(u, v, d + 0.1), V(r, r * 0.7, r * 1.3), 150, seed + i, LEAF, 0.034, LEAF_WARM));
      }
      for (let k = 0; k < 14; k++) {
        const [eu, ev] = o[Math.floor(rand() * o.length)];
        const r = 0.13 + rand() * 0.12;
        const iu = eu + (cu - eu) * 0.12;
        const iv = ev + (cv - ev) * 0.12;
        leaves.push(leafCloud(a.pixel(iu, iv, d + 0.04), V(r, r * 0.7, r * 1.3), 150, seed + 500 + k, LEAF, 0.034, LEAF_WARM));
        if (ev > cv && k % 2 === 0) {
          const len = 0.011 + rand() * 0.016;
          const sdu = (rand() * 2 - 1) * 0.018;
          const tipU = eu + sdu;
          const tipV = ev + len;
          wood.push(uvLimb([[eu, ev, d], [eu + sdu * 0.5, ev + len * 0.5, d + 0.03], [tipU, tipV, d + 0.05]], 0.014, 0.004, BARK, seed + 600 + k));
          leaves.push(leafCloud(a.pixel(tipU, tipV, d + 0.05), V(0.08, 0.055, 0.09), 150, seed + 700 + k, LEAF, 0.034, LEAF_WARM));
        }
      }
    };
    const spraySet: Array<{ o: T.Outline; d: number; seed: number }> = [
      { o: T.sprayHigh, d: D.sprayHigh, seed: 800 },
      { o: T.sprayRight, d: D.sprayRight, seed: 820 },
      { o: T.sprayLeft, d: D.sprayLeft, seed: 840 },
      { o: T.sprayLow, d: D.sprayLow, seed: 860 },
    ];
    for (const s of spraySet) {
      const c = centre(s.o);
      const [tu, tv] = nearest(T.trunk, c[0], c[1]);
      const rand = sequence(s.seed);
      const mid: UVD = [(tu + c[0]) / 2 + (rand() - 0.5) * 0.02, (tv + c[1]) / 2, (D.trunk + s.d) / 2];
      wood.push(uvLimb([[tu, tv, D.trunk - 0.05], mid, [c[0], c[1], s.d - 0.1]], 0.06, 0.022, BARK, s.seed + 1));
      for (let k = 0; k < 2; k++) {
        const eu = c[0] + (k === 0 ? -1 : 1) * (0.04 + rand() * 0.04);
        const ev = c[1] + (rand() - 0.5) * 0.05;
        wood.push(uvLimb([mid, [(mid[0] + eu) / 2, (mid[1] + ev) / 2 - 0.02, s.d - 0.05], [eu, ev, s.d - 0.05]], 0.03, 0.008, BARK, s.seed + 3 + k));
      }
      wrap(s.o, s.d, s.seed, c, wood, leaves);
    }
    // past the left edge of the canvas the tree goes on: two crown boughs, the left bough and the torn end of the bent stem
    const outside: Array<{ path: UVD[]; r0: number; r1: number; leafy: boolean }> = [
      { path: [[0.02, 0.2, 12.4], [-0.02, 0.17, 12.5], [-0.06, 0.15, 12.3], [-0.1, 0.16, 12.0]], r0: 0.06, r1: 0.015, leafy: true },
      { path: [[0.01, 0.27, 12.5], [-0.03, 0.26, 12.8], [-0.07, 0.28, 13.1]], r0: 0.05, r1: 0.015, leafy: true },
      { path: [[0.01, 0.452, 12.45], [-0.03, 0.44, 12.5], [-0.07, 0.445, 12.3], [-0.1, 0.47, 12.1]], r0: 0.05, r1: 0.012, leafy: true },
      { path: [[0.0, 0.574, 11.3], [-0.025, 0.56, 11.35], [-0.05, 0.575, 11.5], [-0.065, 0.62, 11.6]], r0: 0.11, r1: 0.03, leafy: false },
    ];
    outside.forEach((o, i) => {
      wood.push(uvLimb(o.path, o.r0, o.r1, i === 3 ? BARK_DARK : BARK, 60 + i, LICHEN));
      if (!o.leafy) return;
      for (const q of o.path.slice(1)) {
        const p = px(q);
        if (!seen(V(p.x + 0.35, p.y, p.z), 0)) leaves.push(leafCloud(p, V(0.34, 0.26, 0.4), 170, 600 + i * 7 + leaves.length, LEAF, 0.034, LEAF_WARM));
      }
    });
    add('storm-tree:hidden-wood', wood, tree, barkWood);
    add('storm-tree:leaf-sprays', leaves, tree, twoSided);
  }

  /* ------------------------------------------------------------------ stump, boulder, stones */

  {
    const stump = relief({ name: 'stump', outline: T.stump, depth: D.stump, thickness: 0.55, color: '#3a2c1c', shape: 'rounded' });
    const parts: THREE.BufferGeometry[] = [];
    // splinters behind the painted ones, and the butt going into the ground
    const shards: UVD[][] = [
      [[0.326, 0.8, 14.6], [0.33, 0.762, 14.7], [0.338, 0.728, 14.85]],
      [[0.332, 0.8, 14.65], [0.34, 0.77, 14.85], [0.346, 0.745, 15.0]],
      [[0.322, 0.81, 14.6], [0.324, 0.775, 14.75], [0.327, 0.748, 14.9]],
    ];
    shards.forEach((s, i) => parts.push(limb(s.map((q) => px(q)), 0.045, 0.004, { bark: TORN, gnarl: 0.3, radial: 4, seed: 80 + i })));
    add('stump:far-side', parts, stump, barkWood);
    barkRelief(stump, grain(T.stump, D.stump), SUN);

    // its top hangs split from the butt, clear of the ground at the far end
    const fallen = relief({ name: 'fallen-top', outline: T.fallen, depth: D.fallen, thickness: 0.3, color: '#6a4a2a', shape: 'rounded', base: false });
    barkRelief(fallen, grain(T.fallen, D.fallen), SUN, 0.75);

    const boulder = relief({ name: 'boulder', outline: T.boulder, depth: D.boulder, thickness: 0.8, color: '#4b473c', shape: 'hard' });
    add(
      'boulder:back',
      [
        stone(px([0.425, 0.868, D.boulder + 1.05]), V(0.95, 0.4, 0.75), 21, GRANITE, MOSS, 0.6, 0.3),
        stone(px([0.5, 0.892, D.boulder + 1.0]), V(0.62, 0.36, 0.6), 22, GRANITE, MOSS, 0.5, 1.1),
        stone(px([0.465, 0.88, D.boulder + 1.7]), V(0.7, 0.3, 0.6), 24, GRANITE, MOSS, 0.7, 2.0),
      ],
      boulder,
      rock,
    );

    const left = relief({ name: 'left-stone', outline: T.stoneLeft, depth: D.stoneLeft, thickness: 1.0, color: '#45423a', shape: 'hard' });
    add('left-stone:back', [stone(px([0.07, 0.912, D.stoneLeft + 0.75]), V(0.4, 0.22, 0.4), 23, GRANITE, MOSS, 0.6)], left, rock);
  }

  /* ------------------------------------------------------------------ the artist's ledge */

  {
    // the lit rim rock: three metres of granite behind the painted face, level enough to stand on
    const ledge = relief({ name: 'artist-ledge', outline: T.ledge, depth: D.ledge, thickness: 1.4, color: '#5a5446', shape: 'hard', base: false });
    // the rock goes on down to the slope, below the painter's line of sight over the bench crest
    const under: THREE.BufferGeometry[] = [];
    for (const [u, dd, r] of [[0.6, 21.9, 0.9], [0.64, 22.4, 1.2], [0.69, 22.6, 1.25], [0.735, 22.3, 1.0], [0.665, 21.7, 0.9], [0.715, 21.8, 0.85], [0.66, 23.4, 1.1], [0.71, 23.5, 1.0]] as Array<[number, number, number]>) {
      const p = a.pixel(u, 0.94, dd);
      const g = a.ground(p.x, p.z);
      for (let top = p.y - 0.1; top > g + 0.2; top -= 0.15) {
        if (peeks(V(p.x, top, p.z), r * 0.9)) continue;
        under.push(stone(V(p.x, (top + g) / 2 - 0.1, p.z), V(r, (top - g) / 2 + 0.25, r * 0.9), Math.round(u * 1000), GRANITE, MOSS, 0.3, u * 9));
        break;
      }
    }
    add('artist-ledge:granite', under, ledge, rock);
    {
      const l = a.pixel(0.578, 0.93, D.ledge);
      const r = a.pixel(0.754, 0.93, D.ledge + 3);
      a.rectBlock(l.x, -D.ledge - 3.2, r.x, -D.ledge + 0.1);
    }

    // Cole, turned on his seat to look back at the painter
    const cole = relief({ name: 'cole', outline: T.cole, depth: D.cole, thickness: 0.3, color: '#4a3020', shape: 'cloth', base: false });
    const d = D.cole;
    a.ellipsoid('cole:hat', at(0.5602, 0.9045, d + 0.16), [0.12, 0.045, 0.12], '#8b6c3d', cole);
    a.ellipsoid('cole:head', at(0.5602, 0.9095, d + 0.16), [0.075, 0.09, 0.085], '#b98a68', cole);
    a.ellipsoid('cole:back', at(0.5605, 0.924, d + 0.2), [0.16, 0.22, 0.12], '#5a2f22', cole);
    a.limb('cole:thigh-left', at(0.557, 0.9335, d + 0.2), at(0.5565, 0.9345, d + 0.65), 0.07, 0.06, '#3d3528', cole);
    a.limb('cole:thigh-right', at(0.564, 0.9335, d + 0.2), at(0.5645, 0.9345, d + 0.65), 0.07, 0.06, '#3d3528', cole);
    const cp = a.pixel(0.5605, 0.925, d);
    a.block(cp.x, cp.z, 0.25);
    // the stone he sits on, behind him
    add('cole:seat', [stone(V(cp.x, a.ground(cp.x, cp.z - 0.3) + 0.12, cp.z - 0.3), V(0.2, 0.3, 0.24), 77, GRANITE, MOSS, 0.4)], cole, rock);

    // easel and panel: taken off the canvas and stood on three legs
    a.erase(T.easel, 3);
    const easel = a.group('easel');
    const apex = at(T.EASEL.apex[0], T.EASEL.apex[1], d + 0.5);
    a.limb('easel:leg-left', at(T.EASEL.left[0], T.EASEL.left[1], d + 0.42), apex, 0.014, 0.012, '#6d4c2c', easel);
    a.limb('easel:leg-right', at(T.EASEL.right[0], T.EASEL.right[1], d + 0.42), apex, 0.014, 0.012, '#6d4c2c', easel);
    a.limb('easel:leg-back', at(T.EASEL.apex[0], 0.9215, d + 1.0), apex, 0.014, 0.012, '#5a3e24', easel);
    a.box('easel:panel', at(T.EASEL.panel[0], T.EASEL.panel[1], d + 0.44), [0.2, 0.15, 0.015], '#8795a3', easel);
    a.box('easel:ledge', at(T.EASEL.panel[0], 0.9205, d + 0.43), [0.22, 0.015, 0.03], '#6d4c2c', easel);

    // pack and folded stool at the umbrella foot
    const kit = a.group('artist-kit');
    const pack = relief({ name: 'artist-kit:pack', outline: T.pack, depth: D.pack, thickness: 0.32, color: '#4a3324', shape: 'cloth', base: false });
    kit.add(pack);
    a.mark('artist', pack, px(T.ANCHOR.artist, D.pack - 0.04));
    const pd = D.pack + 0.55;
    a.box('artist-kit:stool-seat', at(0.712, 0.889, pd), [0.34, 0.03, 0.28], '#6b5236', kit);
    a.limb('artist-kit:stool-leg-a', at(0.706, 0.908, pd - 0.12), at(0.718, 0.89, pd + 0.12), 0.012, 0.012, '#4f3a22', kit);
    a.limb('artist-kit:stool-leg-b', at(0.718, 0.908, pd - 0.12), at(0.706, 0.89, pd + 0.12), 0.012, 0.012, '#4f3a22', kit);
    a.limb('artist-kit:stool-leg-c', at(0.706, 0.908, pd + 0.12), at(0.718, 0.89, pd - 0.12), 0.012, 0.012, '#4f3a22', kit);
    a.limb('artist-kit:stool-leg-d', at(0.718, 0.908, pd + 0.12), at(0.706, 0.89, pd - 0.12), 0.012, 0.012, '#4f3a22', kit);
    // the furled umbrella, planted beside the pack
    a.erase(T.umbrella, 3);
    const ud = D.pack + 0.05;
    const footU = at(T.UMBRELLA.foot[0], T.UMBRELLA.foot[1], ud);
    const tieU = at(T.UMBRELLA.tie[0], T.UMBRELLA.tie[1], ud);
    const tipU = at(T.UMBRELLA.tip[0], T.UMBRELLA.tip[1], ud);
    a.limb('artist-kit:umbrella-staff', footU, tipU, 0.016, 0.012, '#5a3a22', kit);
    a.limb('artist-kit:umbrella-cloth', tieU, at(0.7462, 0.808, ud), 0.075, 0.03, '#d9cfba', kit);
    a.limb('artist-kit:umbrella-fold', at(0.7325, 0.846, ud + 0.03), at(0.742, 0.82, ud + 0.05), 0.05, 0.035, '#b9ad98', kit);
    a.ellipsoid('artist-kit:umbrella-tie', tieU, [0.06, 0.035, 0.06], '#9a3324', kit);
    a.ellipsoid('artist-kit:umbrella-ferrule', tipU, [0.02, 0.05, 0.02], '#2b2019', kit);
    const pp = a.pixel(0.713, 0.895, D.pack + 0.2);
    a.block(pp.x, pp.z, 0.35);
  }

  /* ------------------------------------------------------------------ shrub at the rim */

  {
    const rs = relief({ name: 'rim-shrub', outline: T.rimShrub, depth: D.rimShrub, thickness: 1.6, color: '#4a5628', shape: 'foliage', base: false });
    const wood: THREE.BufferGeometry[] = [];
    const leaves: THREE.BufferGeometry[] = [];
    // rooted in the rim below the frame, its stems climb up behind the painted leaves
    const rootAt = onGround(rim(14.6) + 0.5, -14.6, -0.4);
    for (const [u, v, dd] of [[0.79, 0.95, 14.5], [0.84, 0.96, 14.9], [0.9, 0.955, 15.2], [0.935, 0.97, 14.7]] as Array<[number, number, number]>) {
      const tip = a.pixel(u, v, dd);
      const mid = rootAt.clone().lerp(tip, 0.55).add(V(0, -0.25, -0.2));
      wood.push(limb([rootAt, mid, tip], 0.07, 0.015, { bark: BARK_DARK, moss: LICHEN, gnarl: 0.3, radial: 6, seed: Math.round(u * 100) }));
    }
    leaves.push(...behind(T.rimShrub, D.rimShrub, 1.3, 7, 0.2, 800));
    add('rim-shrub:stems', wood, rs);
    add('rim-shrub:leaves', leaves, rs, twoSided);
  }

  /* ------------------------------------------------------------------ steps and lookout behind */

  const turn = Math.atan2(STAIR_B[0] - STAIR_A[0], STAIR_B[1] - STAIR_A[1]);
  {
    const steps = a.group('granite-steps');
    const stones: THREE.BufferGeometry[] = [];
    for (let i = 0; i < STEPS; i++) {
      const l = (noise3(i * 1.7, 0.3, 4.1) - 0.5) * 0.3;
      const [x, z] = stairPoint((i + 0.5) * TREAD + 0.05, l);
      // level with the climb at its back edge, so its front stands proud as a riser
      const [bx, bz] = stairPoint((i + 1) * TREAD + 0.1, l);
      stones.push(slab(x, a.ground(bx, bz) + 0.03, z, 1.85 + 0.4 * noise3(i * 2.3, 1.1, 0.7), TREAD + 0.22, 0.42, turn + (noise3(i, 5.5, 2.2) - 0.5) * 0.12, 300 + i, STEP, MOSS));
      // a kerb stone on alternating sides
      const side = i % 2 ? 1 : -1;
      const [kx, kz] = stairPoint((i + 0.5) * TREAD, side * 1.35);
      stones.push(stone(onGround(kx, kz, 0.05), V(0.32, 0.24, 0.36), 320 + i, GRANITE, MOSS, 0.85, i, 2));
    }
    add('granite-steps:treads', stones, steps, rock);

    const lookout = a.group('lookout');
    add('lookout:slab', [slab(LOOKOUT[0], LOOKOUT_Y + 0.03, LOOKOUT[1], 4.7, 4.3, 0.6, 0.3, 350, STEP, MOSS)], lookout, rock);
    const parapet: Array<[number, number, number]> = [
      [-0.6, 13.1, 0.55],
      [-5.6, 12.3, 0.6],
      [-5.5, 15.0, 0.7],
      [-1.4, 15.7, 0.6],
    ];
    add(
      'lookout:parapet',
      parapet.map(([x, z, r], i) => stone(onGround(x, z, r * 0.25), V(r, r * 0.75, r), 360 + i, GRANITE, MOSS, 0.7, i * 2)),
      lookout,
      rock,
    );
    for (const [x, z, r] of parapet) a.block(x, z, r * 0.8);
  }

  /* ------------------------------------------------------------------ trees beyond the frame */

  {
    const forest = a.group('ridge-forest');
    // hemlocks: the tall one beside the steps, others up the slope
    const hemlocks: Array<[number, number, number]> = [
      [4.4, 7.6, 15],
      [6.2, 12.6, 12],
      [-9.0, 13.6, 16],
      [1.8, 15.4, 11],
      [-13.2, 7.5, 13],
    ];
    hemlocks.forEach(([x, z, h], i) => {
      addTree(i === 0 ? 'hemlock' : `hemlock-${i}`, hemlock({ foot: onGround(x, z), height: h, boughs: i === 0 ? 34 : 26, from: 0.3, seed: 60 + i, bark: C('#5a4334'), needle: NEEDLE }), forest);
      a.block(x, z, 0.02 * h + 0.1);
    });
    // old oaks on the uphill bank of the ridge path; their crowns touch
    const oaks: Array<[number, number, number, number, number]> = [
      [-8.8, 4.2, 9.5, -0.3, -0.7],
      [-11.4, 2.6, 11, -0.4, -0.9],
      [-9.8, 9.2, 11.5, 0.5, -0.3],
      [-6.6, 16.0, 10, 0.2, -0.5],
      [7.0, 16.2, 9, -0.5, -0.2],
    ];
    oaks.forEach(([x, z, h, lx, lz], i) => {
      addTree(`oak-${i + 1}`, oak({ foot: onGround(x, z), height: h, seed: 20 + i, bark: BARK, moss: MOSS, leaf: OAK_LEAF, warm: LEAF_WARM, lean: [lx, lz] }), forest);
      a.block(x, z, 0.035 * h + 0.12);
    });
    // a storm-thinned sapling where the ridge path leaves the shoulder
    addTree('sapling', oak({ foot: onGround(-8.6, -5.6), height: 3.6, seed: 31, bark: BARK, moss: LICHEN, leaf: LEAF, warm: LEAF_WARM, fullness: 0.8, core: false }), forest);
    a.block(-8.6, -5.6, 0.15);

    // closing woods past the walk limit, left and behind
    const far: THREE.BufferGeometry[] = [];
    const farWood: THREE.BufferGeometry[] = [];
    const rand = sequence(1836);
    for (let i = 0; i < 26; i++) {
      const ang = Math.PI * (0.52 + 0.98 * (i / 25)) + (rand() - 0.5) * 0.1;
      const r = 19 + rand() * 13;
      const x = Math.sin(ang) * r * 1.05;
      const z = -Math.cos(ang) * r;
      if (x > rim(-z) - 2 || (z < 2 && x > -16)) continue;
      const h = 9 + rand() * 6;
      const foot = onGround(x, z);
      farWood.push(limb([V(foot.x, foot.y - 0.3, foot.z), V(foot.x + (rand() - 0.5), foot.y + h * 0.5, foot.z + (rand() - 0.5)), V(foot.x, foot.y + h * 0.8, foot.z)], 0.3, 0.1, { bark: BARK_DARK, radial: 6, seed: 400 + i }));
      for (let k = 0; k < 4; k++) {
        const c = V(foot.x + (rand() - 0.5) * h * 0.45, foot.y + h * (0.62 + rand() * 0.3), foot.z + (rand() - 0.5) * h * 0.45);
        far.push(mass(c, V(h * 0.24, h * 0.17, h * 0.24), 410 + i * 4 + k, OAK_LEAF, 2));
        far.push(leafCloud(c, V(h * 0.27, h * 0.2, h * 0.27), 110, 900 + i * 4 + k, OAK_LEAF, 0.2, LEAF_WARM));
      }
    }
    add('far-woods:stems', farWood, forest, paint, false);
    add('far-woods:crowns', far, forest, twoSided, false);

    // The flank below the break and the rim: a closed canopy of tree tops. None of it can be seen
    // from the painter's eye (it lies under the bottom of the canvas or behind the painted spur).
    {
      const step = 2.6;
      const x0 = -96;
      const f0 = CLIFF + 1.2;
      const nxc = 80;
      const nfc = 60;
      const pos: number[] = [];
      const col: number[] = [];
      const ok: boolean[] = [];
      const idx: number[] = [];
      const c = new THREE.Color();
      const deep = C('#1f2c17');
      const lit = C('#66752f');
      for (let j = 0; j <= nfc; j++) {
        for (let i = 0; i <= nxc; i++) {
          const x = x0 + i * step + (noise3(i * 3.1, 0.7, j * 2.3) - 0.5) * step * 0.7;
          // rows follow the rim, so the canopy starts right under it on the right as well
          const f = f0 + j * step + (noise3(i * 1.7, 5.7, j * 4.1) - 0.5) * step * 0.7 - 36 * Math.max(0, Math.min(1, (x - 4) / 9));
          const g = a.ground(x, -f);
          // one rounded crown every seven metres or so, creases between them
          const n = noise3(x / 7.5, 2.2, f / 7.5);
          const crownN = Math.pow(1 - Math.abs(2 * n - 1), 1.4);
          const tall = noise3(x / 23, 4.4, f / 23);
          const y = g + 3.5 + 5 * tall + 6.5 * crownN + 0.8 * noise3(x * 0.9, 8.8, f * 0.9);
          pos.push(x, y, -f);
          c.copy(deep).lerp(OAK_LEAF, Math.min(1, crownN * 1.3)).lerp(lit, Math.max(0, crownN - 0.55) * 1.2 * noise3(x * 0.05, 3.3, f * 0.05));
          c.multiplyScalar(0.7 + 0.6 * noise3(x * 1.9, 6.6, f * 1.9));
          col.push(c.r, c.g, c.b);
          // kept only where it cannot reach the canvas: off its sides, under its bottom edge, or well behind the painted spur
          const q = a.project(V(x, y, -f));
          const off = !q || q.u < -0.06 || q.u > 1.06 || q.v > 1.03;
          const behindSpur = !!q && f > D.spur + 4 && [[0, 0], [0.02, 0], [-0.02, 0], [0, 0.035], [0, -0.03]].every(([du, dv]) => inPoly(T.spur, q.u + du, q.v + dv));
          ok.push((x > rim(f) + 2.5 || f > CLIFF + 1) && (off || behindSpur));
        }
      }
      for (let j = 0; j < nfc; j++) {
        for (let i = 0; i < nxc; i++) {
          const p = j * (nxc + 1) + i;
          if (!(ok[p] && ok[p + 1] && ok[p + nxc + 1] && ok[p + nxc + 2])) continue;
          idx.push(p, p + 1, p + nxc + 1, p + 1, p + nxc + 2, p + nxc + 1);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const canopy = new THREE.Mesh(g, twoSided);
      canopy.name = 'flank-canopy';
      canopy.receiveShadow = true;
      forest.add(canopy);
    }
  }

  /* ------------------------------------------------------------------ rim shrubs, granite, wet path */

  {
    const rimGroup = a.group('valley-rim');
    const wood: THREE.BufferGeometry[] = [];
    const leaves: THREE.BufferGeometry[] = [];
    const shrubs: Array<[number, number]> = [
      [1.0, 1.3],
      [4.2, 1.6],
      [7.8, 1.2],
      [11.5, 1.7],
      [-2.4, 1.1],
      [14.6, 1.4],
    ];
    shrubs.forEach(([z, h], i) => {
      const x = rim(-z) - 0.5;
      const s = shrub(onGround(x, z), h, 90 + i, BARK_DARK, LEAF, RUST);
      wood.push(...s.wood);
      leaves.push(...s.leaves);
    });
    add('valley-rim:shrub-stems', wood, rimGroup);
    add('valley-rim:shrub-leaves', leaves, rimGroup, twoSided);

    const granite = a.group('granite');
    const blocks: THREE.BufferGeometry[] = [];
    const rocks: Array<[number, number, number, number, number, number]> = [
      // x, z, rx, ry, rz, moss
      [-5.6, 1.9, 0.9, 0.7, 0.8, 0.8], // ridge path, uphill side
      [-9.3, -2.7, 1.0, 0.8, 1.2, 0.7],
      [-12.6, 0.9, 1.2, 1.0, 1.0, 0.8],
      [-6.4, -3.6, 0.7, 0.5, 0.6, 0.6],
      [2.3, 4.7, 0.8, 0.6, 0.7, 0.7], // foot of the steps
      [-4.6, 6.2, 0.9, 0.7, 0.8, 0.8],
      [1.6, 10.6, 1.0, 0.8, 0.9, 0.8],
      [-6.6, 11.6, 1.1, 0.9, 1.0, 0.9],
      [rim(-1.2) - 0.4, 1.2, 0.8, 0.5, 0.7, 0.4], // valley rim
      [rim(-5.4) - 0.3, 5.4, 0.9, 0.6, 0.8, 0.5],
      [rim(2.7) - 0.4, -2.7, 0.7, 0.45, 0.6, 0.4],
      [rim(-9.6) - 0.5, 9.6, 1.0, 0.7, 0.9, 0.5],
      [-6.2, -24.2, 0.8, 0.4, 0.7, 0.6], // on the slope below the bench crest
      [-1.5, -25.2, 0.7, 0.38, 0.6, 0.5],
      [-10.5, -23.8, 0.9, 0.42, 0.8, 0.7],
    ];
    rocks.forEach(([x, z, rx, ry, rz, mossy], i) => {
      const p = onGround(x, z, ry * 0.3);
      if (peeks(V(p.x, p.y + ry * 0.8, p.z), Math.max(rx, rz))) return;
      blocks.push(stone(p, V(rx, ry, rz), 100 + i * 3, GRANITE, MOSS, mossy, i * 1.3));
      a.block(x, z, Math.min(rx, rz) * 0.8);
    });
    add('granite:blocks', blocks, granite, rock);

    // wet slabs and puddles on the ridge path, in the storm shade
    const slabs: Array<[number, number, number, number]> = [
      [-3.4, 0.3, 1.5, 0.4],
      [-6.6, -0.5, 1.8, 1.1],
      [-9.6, -0.9, 1.4, 0.2],
      [-12.0, -1.4, 1.7, 0.8],
    ];
    add(
      'ridge-path:wet-rock',
      slabs.map(([x, z, w, t], i) => stone(onGround(x, z, -0.02), V(w * 0.55, 0.16, w * 0.4), 200 + i, C('#4b4a45'), C('#3d4a26'), 0.35, t, 2)),
      granite,
      wet,
    );
    const puddle = new THREE.MeshStandardMaterial({ color: '#7b8482', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.7 });
    for (const [x, z, r] of [[-4.9, -0.2, 0.3], [-8.1, -0.9, 0.4], [-10.9, -1.0, 0.28]] as Array<[number, number, number]>) {
      const g = new THREE.CircleGeometry(r, 18);
      g.rotateX(-Math.PI / 2);
      const gp = g.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 1; i < gp.count; i++) {
        const k = 0.65 + 0.7 * noise3(gp.getX(i) * 3 + x, 0.5, gp.getZ(i) * 3);
        gp.setXYZ(i, gp.getX(i) * k * 1.6, 0, gp.getZ(i) * k * 0.8);
      }
      const m = new THREE.Mesh(g, puddle);
      m.name = 'ridge-path:puddle';
      m.position.copy(onGround(x, z, 0.04));
      m.renderOrder = 2;
      m.receiveShadow = true;
      granite.add(m);
    }
  }

  /* ------------------------------------------------------------------ paths */

  // Only where the canvas does not already show the ground: the painted bench takes over 11 m ahead.
  a.path('descent', [[0, -0.6], [0.4, -3.2], [0.2, -6.4], [-0.5, -9.3]], 1.1, '#5a4a30');
  a.path('ridge-path', [[-0.6, 0.2], [-3.6, 0.3], [-7.4, -0.7], [-11, -1.1], [-14.5, -1.6]], 1.2, '#55472f');
  a.path('to-the-steps', [[0.1, 0.6], [0.1, 2.0], [STAIR_A[0], STAIR_A[1] - 0.2]], 1.2, '#5a4a30');

  /* ------------------------------------------------------------------ the slope below the bench crest */

  {
    // The painter's eye never reaches this slope (it falls away faster than the sight line over the
    // crest), so it gets a real forest floor instead of stretched paint: moss, leaf litter, bare earth.
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const f0 = 17.5;
    const nz = 30;
    const nx = 56;
    const earth = C('#4a4028');
    const litter = C('#6a5630');
    const moss = C('#46562a');
    const c = new THREE.Color();
    for (let j = 0; j <= nz; j++) {
      const f = f0 + ((CLIFF + 0.6 - f0) * j) / nz;
      const x1 = rim(f) + 0.9;
      for (let i = 0; i <= nx; i++) {
        const x = -17 + ((x1 + 17) * i) / nx;
        pos.push(x, a.ground(x, -f) + 0.045, -f);
        const n1 = noise3(x * 0.45, 1.3, f * 0.45);
        const n2 = noise3(x * 1.9, 7.7, f * 1.9);
        const n3 = noise3(x * 6.1, 3.3, f * 6.1);
        c.copy(earth).lerp(moss, Math.min(1, Math.max(0, (n1 - 0.35) * 2.6))).lerp(litter, Math.max(0, n2 - 0.6) * 1.6);
        c.multiplyScalar(0.7 + 0.5 * n3);
        col.push(c.r, c.g, c.b);
      }
    }
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const p = j * (nx + 1) + i;
        idx.push(p, p + 1, p + nx + 1, p + 1, p + nx + 2, p + nx + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const floor = new THREE.Mesh(g, paint);
    floor.name = 'lower-slope';
    floor.receiveShadow = true;
    a.scene.add(floor);
  }

  /* ------------------------------------------------------------------ ferns */

  {
    const places: Array<{ p: THREE.Vector3; s: number; c: THREE.Color }> = [];
    const rand = sequence(1908);
    const green = C('#7c9440');
    const dark = C('#3f5c2a');
    const onPath = (x: number, z: number): boolean => {
      if (Math.abs(x - 0.1) < 0.9 && z < 3.4 && z > -10) return true; // descent and the way to the steps
      if (x < 0 && x > -15 && Math.abs(z - (0.3 - 0.13 * -x)) < 0.9) return true; // ridge path
      const [sx, sz] = [x - STAIR_A[0], z - STAIR_A[1]];
      const s = (sx * (STAIR_B[0] - STAIR_A[0]) + sz * (STAIR_B[1] - STAIR_A[1])) / (STEPS * TREAD);
      const l = Math.abs(sx * Math.cos(turn) - sz * Math.sin(turn));
      if (s > -0.5 && s < STEPS * TREAD + 0.5 && l < 1.2) return true;
      return Math.hypot(x - LOOKOUT[0], z - LOOKOUT[1]) < 2.7;
    };
    for (let i = 0; places.length < 380 && i < 9000; i++) {
      const x = -15.5 + rand() * 25;
      const z = -26 + rand() * 44;
      if (!bounded(x, z) || onPath(x, z)) continue;
      if (noise3(x * 0.5, 0, z * 0.5) < 0.36) continue;
      const p = onGround(x, z);
      const s = 0.26 + rand() * 0.26;
      // leave the painter's view of the canvas to the painted ferns
      if (peeks(V(p.x, p.y + s * 0.95, p.z), s * 1.2)) continue;
      places.push({ p, s, c: green.clone().lerp(dark, rand()).multiplyScalar(0.7 + rand() * 0.6) });
    }
    const ferns = new THREE.InstancedMesh(fern(), twoSided, places.length);
    ferns.name = 'ferns';
    ferns.receiveShadow = true;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = V(0, 1, 0);
    places.forEach((g, i) => {
      q.setFromAxisAngle(up, rand() * Math.PI * 2);
      m.compose(g.p, q, V(g.s * 1.15, g.s, g.s * 1.15));
      ferns.setMatrixAt(i, m);
      ferns.setColorAt(i, g.c);
    });
    ferns.instanceMatrix.needsUpdate = true;
    if (ferns.instanceColor) ferns.instanceColor.needsUpdate = true;
    a.scene.add(ferns);
  }
}

export const createWorld = makeAtelier({
  id: 'oxbow',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  canopyEdge: true,
  stormEdge: true,
  // the storm passing off to the left, clearing sky over the valley, warm haze at the horizon
  sky: ['#666b70', '#d3c9b4', '#8a876c'],
  floor: ['#56532f', '#2b2d1d'],
  horizon: 0.54,
  range: 30,
  depth: FAR,
  height,
  bounded,
  // the returning sun stands to the right and a little behind, lighting the valley and the right of every trunk
  cast: [0.6, 0.72, 0.34],
  build,
});
