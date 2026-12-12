import * as THREE from 'three';
import { Batch, PAL, mix, planTexture, rng, skyMaterial, skyTexture, stoneTexture } from './kit';
import { BANK_Y, BRIDGE_L, DECK_HALF, FAR_GROUND_Y, LAND, RAMP, WILLOWS } from './layout';
import type { Mats } from './structures';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function planQuad(s0: number, s1: number, w0: number, w1: number, y: number, map: THREE.Texture, cs: number, cw: number, size: number, name: string): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  const pos = [s0, y, w0, s1, y, w0, s1, y, w1, s0, y, w1];
  const uv: number[] = [];
  for (let i = 0; i < 4; i += 1) uv.push((pos[i * 3] - cs) / size + 0.5, (pos[i * 3 + 2] - cw) / size + 0.5);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }));
  m.name = name;
  return m;
}

/** River, both quays and their walls. Local frame. */
export function buildRiver(mats: Mats, textures: THREE.Texture[]): THREE.Group {
  const group = new THREE.Group();
  group.name = 'river-and-banks';
  const L = BRIDGE_L;

  // ---- water: printed bokashi, deep Prussian blue under the Edo quay grading to celadon
  const WS = 220;
  const wcs = 33;
  const water = planTexture(512, (u, v, r) => {
    const s = wcs + (u - 0.5) * WS;
    const w = (v - 0.5) * WS;
    const edge = Math.min(16, Math.max(2.5, 9.46 + 1.515 * w)); // follows the lower edge of the print
    const deep = 1 - smooth(edge - 4.5, edge + 0.8, s);
    const n = (r() - 0.5) * 0.05 * (1 - 0.55 * deep); // the indigo block prints flat: less tooth, and never white
    let c = mix(PAL.waterNear, PAL.waterMid, smooth(8, 34, s));
    c = mix(c, PAL.waterFar, smooth(30, 62, s));
    c = mix(c, PAL.waterTeal, (1 - smooth(edge - 0.5, edge + 4.5, s)) * 0.95);
    c = mix(c, PAL.waterBlue, deep);
    c = mix(c, 0x1b2a49, (1 - smooth(edge - 9.5, edge - 2.5, s)) * 0.7); // deepest Prussian blue against the Edo quay
    c = mix(c, PAL.waterTeal, (1 - smooth(1, 6, L - s)) * 0.45); // shade under the Atake shore
    if (Math.abs(w + 0.9) < DECK_HALF + 0.9 && s > 0 && s < L) c = mix(c, 0x2c3f4c, 0.16); // quiet shadow of the bridge
    return mix(c, n > 0 ? mix(0xffffff, PAL.waterTeal, deep) : 0x1e2a33, Math.abs(n) + (Math.sin(w * 3.1 + s * 0.13) > 0.93 ? 0.035 * (1 - deep) : 0));
  }, 41);
  textures.push(water);
  const waterMesh = planQuad(-3, L + 3, -700, 700, 0, water, wcs, 0, WS, 'water');
  group.add(waterMesh);

  // ---- Edo quay top: wet earth, the worn way to the bridge, puddles, stone kerb
  const GS = 110;
  const gcs = -25;
  const puddles: Array<[number, number, number, number]> = [];
  const pr = rng(53);
  for (let i = 0; i < 46; i += 1) puddles.push([-2 - pr() * 34, -26 + pr() * 46, 0.5 + pr() * 1.4, 0.3 + pr() * 0.5]);
  const ground = planTexture(512, (u, v, r) => {
    const s = gcs + (u - 0.5) * GS;
    const w = (v - 0.5) * GS;
    let c: number = PAL.earth;
    c = mix(c, 0xc6bea6, (1 - smooth(1.6, 4.2, Math.abs(w))) * 0.5 * smooth(-60, -30, s) + (1 - smooth(2, 6, Math.abs(w))) * 0.4 * (1 - smooth(-12, 0, s)) * 0);
    c = mix(c, 0x8f8f83, smooth(18, 40, Math.abs(w)) * 0.35);
    for (const p of puddles) {
      const d = Math.hypot((s - p[0]) / p[2], (w - p[1]) / (p[2] * p[3] * 2));
      if (d < 1) c = mix(c, 0x8fa5a6, (1 - d * d) * 0.6);
    }
    if (s > -0.55) c = mix(PAL.stone, PAL.stoneDark, Math.floor(w / 1.1) % 2 === 0 ? 0.15 : 0.5);
    const n = (r() - 0.5) * 0.09;
    return mix(c, n > 0 ? 0xffffff : 0x3a3a36, Math.abs(n));
  }, 67);
  textures.push(ground);
  group.add(planQuad(-520, 0, -700, 700, BANK_Y, ground, gcs, 0, GS, 'edo-quay-ground'));

  // ---- quay walls
  const stone = stoneTexture();
  textures.push(stone);
  const wall = (s: number, yTop: number, name: string): void => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([s, -1.2, -700, s, -1.2, 700, s, yTop, 700, s, yTop, -700], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 350, 0, 350, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: stone, side: THREE.DoubleSide }));
    m.name = name;
    group.add(m);
  };
  wall(0, BANK_Y, 'edo-quay-wall');

  const b = new Batch();
  // timber wheel-guard along the quay edge, open at the bridge and at the ramp head
  for (const [w0, w1] of [[-700, RAMP.wTop1 - 0.05], [RAMP.wTop0 + 0.05, -DECK_HALF - 0.3], [DECK_HALF + 0.3, 700]]) {
    b.box(-0.2, BANK_Y + 0.14, (w0 + w1) / 2, 0.28, 0.28, w1 - w0, PAL.timber);
  }
  // the Edo quay meets the river: a wet dark course at the waterline cut by one light key line of
  // ripple, rubble at its foot, and mooring piles standing off the wall (none at the bridge or ramp)
  const r = rng(515);
  for (let w = -260; w < 260; w += 9 + r() * 7) {
    const w1 = Math.min(260, w + 7 + r() * 8);
    b.quad(V(0.012, -0.3, w), V(0.012, -0.3, w1), V(0.012, 0.42 + r() * 0.18, w1), V(0.012, 0.38 + r() * 0.18, w), mix(PAL.stoneDark, PAL.waterBlue, 0.35), false);
    b.poly([V(0.03, 0.05, w + r() * 1.5), V(0.03, 0.05, w1 - r() * 1.5)]);
  }
  const clear = (w: number): boolean => Math.abs(w) > DECK_HALF + 2.5 && !(w < RAMP.wTop0 + 1 && w > RAMP.wEnd - 1);
  for (let w = -150; w < 150; w += 5.5 + r() * 4) {
    if (!clear(w)) continue;
    const s = 0.5 + r() * 0.5;
    const top = 0.9 + r() * 1.3;
    b.rod(V(s, -1.0, w), V(s + (r() - 0.5) * 0.12, top, w + (r() - 0.5) * 0.12), 0.11, 0.09, mix(PAL.timberWet, PAL.timberDark, r()), 7);
    b.poly([V(s - 0.12, 0.1, w), V(s + 0.12, 0.1, w)]);
  }
  for (let w = -200; w < 200; w += 1.1 + r() * 1.6) {
    if (!clear(w)) continue;
    b.ball(V(0.2 + r() * 0.35, 0.02, w), 0.28 + r() * 0.2, 0.16 + r() * 0.12, 0.3 + r() * 0.25, mix(PAL.stoneDark, PAL.stone, r() * 0.6), 1, 0.6);
  }
  // Atake shore: a low earth bank sloping into the water, fringed with reeds and a dark wet edge;
  // only the bridgehead is built up to deck level
  const far = mix(PAL.bankMid, PAL.bankLight, 0.5);
  b.quad(V(L, FAR_GROUND_Y, -700), V(L + 520, FAR_GROUND_Y, -700), V(L + 520, FAR_GROUND_Y, 700), V(L, FAR_GROUND_Y, 700), far);
  b.quad(V(L - 3.2, -0.6, -700), V(L - 3.2, -0.6, 700), V(L, FAR_GROUND_Y, 700), V(L, FAR_GROUND_Y, -700), mix(PAL.bankMid, PAL.bankDark, 0.35));
  b.quad(V(L - 3.4, -0.4, -700), V(L - 3.4, -0.4, 700), V(L - 2.55, 0.25, 700), V(L - 2.55, 0.25, -700), mix(PAL.bankDark, PAL.waterBlue, 0.3), false);
  for (let w = -320; w < 320; w += 0.9 + r() * 2.4) {
    if (Math.abs(w) < 6) continue;
    const s0 = L - 1.6 + r() * 1.4;
    const y0 = FAR_GROUND_Y * (1 - (L - s0) / 3.2) - 0.05;
    for (let k = 0; k < 3; k += 1) {
      const h = 0.5 + r() * 0.9;
      b.poly([V(s0, y0, w + k * 0.12), V(s0 - 0.12 - r() * 0.25, y0 + h, w + k * 0.12 + (r() - 0.5) * 0.2)]);
    }
  }
  b.box(L + 4.5, BANK_Y / 2 - 0.6, 0, 9, BANK_Y + 1.2, 10.4, PAL.stone);
  b.box(L + 4.5, BANK_Y - 0.02, 0, 9, 0.04, 10.4, PAL.earth, 0, false);
  for (let y = 0.7; y < BANK_Y; y += 0.7) b.poly([V(L - 0.004, y, -5.2), V(L - 0.004, y, 5.2)]);
  group.add(b.group(mats.solid, mats.key, 'quay-edges'));
  void LAND;
  return group;
}

/** Storm sky dome: the overhead is the print's black bokashi band. World frame. */
export function buildSky(textures: THREE.Texture[]): THREE.Mesh {
  const map = skyTexture();
  textures.push(map);
  const sky = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1900, 3),
    skyMaterial(map),
  );
  sky.name = 'sky';
  sky.renderOrder = -10;
  return sky;
}

/**
 * Slanted rain as fixed strands in the air, cut at two angles like the print's two rain blocks.
 * Every strand starts below the ground and water and runs far overhead, where it thins to nothing,
 * so none begins or ends in mid-air; strands are gathered loosely into sheaves with open air between.
 */
export function buildRain(): THREE.LineSegments {
  const r = rng(77);
  const pos: number[] = [];
  const rgba: number[] = [];
  const ink = new THREE.Color(0x2a2b30);
  const strand = (x: number, z: number, steep: boolean, weight: number): void => {
    const a = (steep ? 5.4 : 8.6) * (Math.PI / 180) + (r() - 0.5) * 0.012;
    const top = 46 + r() * 30;
    const y0 = -1.6;
    const tan = Math.tan(a);
    const at = (y: number): [number, number, number] => [x + tan * (y - y0), y, z + tan * (y - y0) * 0.18];
    // the ink comes in softly above the water and ground and thins out far overhead: no cut ends
    const stops: Array<[number, number]> = [[y0, 0], [y0 + 2.2, weight * 0.35], [y0 + 7 + r() * 5, weight], [top * (0.5 + r() * 0.2), weight], [top, 0]];
    for (let i = 0; i + 1 < stops.length; i += 1) {
      pos.push(...at(stops[i][0]), ...at(stops[i + 1][0]));
      rgba.push(ink.r, ink.g, ink.b, stops[i][1], ink.r, ink.g, ink.b, stops[i + 1][1]);
    }
  };
  // most strands fall close round the places one can stand, so they cross the whole view as in the
  // print; the open river beyond carries a thinner, fainter veil
  const place = (): [number, number, number] => {
    if (r() < 0.6) {
      const a = r() * Math.PI * 2;
      const d = 3 + Math.pow(r(), 0.7) * 44;
      return [-4 + Math.cos(a) * d, -14 + Math.sin(a) * d, 1];
    }
    return [-85 + r() * 170, -135 + r() * 190, 0.7];
  };
  // sheaves: a few strands of one block falling side by side, then a gap
  for (let i = 0; i < 170; i += 1) {
    const [cx, cz, f] = place();
    const steep = r() < 0.5;
    const n = 2 + Math.floor(r() * 3);
    const weight = (0.36 + r() * 0.36) * f;
    for (let k = 0; k < n; k += 1) strand(cx + (r() - 0.5) * 5, cz + (r() - 0.5) * 5, steep, weight * (0.75 + r() * 0.25));
  }
  // loose single strands between them
  for (let i = 0; i < 300; i += 1) {
    const [x, z, f] = place();
    strand(x, z, r() < 0.5, (0.26 + r() * 0.34) * f);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  const rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false }));
  rain.name = 'rain';
  rain.renderOrder = 5;
  return rain;
}

/** Tree-top height above the water along the Atake shore, read from the print's silhouette. */
function atakeTop(w: number): number {
  const pts: Array<[number, number]> = [[-560, 15], [-420, 22], [-300, 27], [-236, 26.4], [-207, 24], [-148, 20], [-123, 16.3], [-113, 15.1], [-89, 13.8], [-75, 12], [-65, 11.4], [-52, 10], [-47, 8.9], [-37, 7.7], [10, 8.6], [60, 9.5], [140, 11], [300, 13], [460, 14]];
  if (w <= pts[0][0]) return pts[0][1];
  for (let i = 0; i + 1 < pts.length; i += 1) {
    if (w <= pts[i + 1][0]) {
      const t = (w - pts[i][0]) / (pts[i + 1][0] - pts[i][0]);
      return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t;
    }
  }
  return pts[pts.length - 1][1];
}

/** Tree masses as instanced rounded volumes in flat printed greys. Local frame. */
export function buildTrees(): THREE.InstancedMesh {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const n = geo.getAttribute('normal');
  const c = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i += 1) {
    const f = 0.84 + 0.16 * n.getY(i);
    c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = f;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const r = rng(303);
  const items: Array<[number, number, number, number, number, number, number]> = []; // s y w rx ry rz colour
  const L = BRIDGE_L;
  // Atake: a pale low band at the shore, a dark crowned mass behind that climbs upstream
  for (let w = -600; w < 470; ) {
    const top = atakeTop(w) * (0.9 + r() * 0.2);
    const R = Math.max(2.2, (top - FAR_GROUND_Y) * (0.36 + r() * 0.14));
    const s = L + 15 + r() * 10 + R;
    items.push([s, top - R * 0.86, w, R * 1.25, R, R * 1.25, mix(PAL.bankDark, PAL.bankMid, r() * 0.7)]);
    items.push([s + 4, FAR_GROUND_Y + (top - FAR_GROUND_Y) * 0.35, w + (r() - 0.5) * R, R * 1.5, (top - FAR_GROUND_Y) * 0.45, R * 1.5, PAL.bankDark]);
    if (r() < 0.6) {
      const lowR = 1.6 + r() * 1.6;
      items.push([L + 13 + r() * 3, FAR_GROUND_Y + lowR * 0.8 + 2.2, w + r() * 3, lowR * 1.2, lowR, lowR * 1.2, mix(PAL.bankMid, PAL.bankLight, 0.4 + r() * 0.6)]);
    }
    w += Math.max(2.4, R * (0.75 + r() * 0.5));
  }
  // the river closes behind a bend both upstream and downstream
  for (const end of [-1, 1]) {
    for (let s = -60; s < L + 90; s += 9 + r() * 7) {
      const R = 9 + r() * 7;
      items.push([s, 4 + R * 0.6, end * (560 + r() * 60), R * 1.4, R, R * 1.4, mix(PAL.bankMid, PAL.skyLow, 0.35 + r() * 0.2)]);
    }
  }
  // groves behind the Edo roofs
  for (let w = -330; w < 330; w += 7 + r() * 9) {
    const R = 5 + r() * 5;
    items.push([-150 - r() * 30, BANK_Y + 3 + R * 0.7, w, R * 1.3, R, R * 1.3, mix(PAL.bankDark, PAL.bankMid, r())]);
    if (r() < 0.22) {
      const R2 = 3 + r() * 2.5;
      items.push([-44 - r() * 90, BANK_Y + 4 + R2, w * 0.5, R2 * 1.1, R2 * 1.25, R2 * 1.1, mix(PAL.bankDark, 0x5b6b62, 0.5)]);
    }
  }
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true }), items.length);
  mesh.name = 'tree-masses';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const col = new THREE.Color();
  items.forEach((it, i) => {
    q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, r() * 6.28);
    m.compose(V(it[0], it[1], it[2]), q, V(it[3], it[4], it[5]));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, col.setHex(it[6]));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Weeping willows on both quays: bent trunk, hanging ribbons of leaf. Local frame. */
export function buildWillows(mats: Mats): THREE.Group {
  const b = new Batch();
  const r = rng(404);
  for (const [s, w, h] of WILLOWS) {
    const base = s < 0 ? BANK_Y : s < BRIDGE_L + 9 && Math.abs(w) < 5.2 ? BANK_Y : FAR_GROUND_Y;
    const leanS = (s < 0 ? 1 : -1) * 0.9; // crowns lean out over the water
    const p0 = V(s, base, w);
    const p1 = V(s + leanS * 0.3, base + h * 0.33, w + 0.2);
    const p2 = V(s + leanS * 0.9, base + h * 0.62, w - 0.15);
    b.rod(p0, p1, 0.3, 0.22, PAL.timberDark, 7);
    b.rod(p1, p2, 0.22, 0.14, PAL.timberDark, 7);
    const crown = V(s + leanS * 1.2, base + h * 0.8, w);
    const strands = 54;
    for (let i = 0; i < strands; i += 1) {
      const a = (i / strands) * Math.PI * 2 + r() * 0.3;
      const rad = h * (0.12 + r() * 0.26);
      const top = V(crown.x + Math.cos(a) * rad * 0.45, crown.y + h * 0.2 * (1 - rad / (h * 0.38)) + r() * 0.4, crown.z + Math.sin(a) * rad * 0.45);
      const mid = V(crown.x + Math.cos(a) * rad, top.y - h * 0.12, crown.z + Math.sin(a) * rad);
      const drop = h * (0.3 + r() * 0.3);
      const end = V(mid.x + Math.cos(a) * 0.25 - 0.35, mid.y - drop, mid.z + Math.sin(a) * 0.25); // blown slightly by the squall
      const wd = 0.22 + r() * 0.2;
      const t = V(-Math.sin(a) * wd, 0, Math.cos(a) * wd);
      const colr = r() < 0.5 ? PAL.willow : PAL.willowDark;
      if (i % 3 === 0) b.rod(p2, top, 0.05, 0.025, PAL.timberDark, 4);
      b.quad(top.clone().sub(t), top.clone().add(t), mid.clone().add(t), mid.clone().sub(t), colr);
      b.quad(mid.clone().sub(t), mid.clone().add(t), end.clone().addScaledVector(t, 0.3), end.clone().addScaledVector(t, -0.3), mix(colr, PAL.willowDark, 0.4));
    }
  }
  return b.group(mats.solid, mats.key, 'willows');
}

/** Soft contact shadows under people and broken ink wake strokes where the piles enter the water. Local frame. */
export function buildContacts(shadows: Array<[number, number, number, number]>, postFeet: Array<[number, number]>): THREE.Group {
  const group = new THREE.Group();
  group.name = 'contacts';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2);
  const disc = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 18),
    new THREE.MeshBasicMaterial({ color: 0x2f2a2a, transparent: true, opacity: 0.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    shadows.length,
  );
  disc.name = 'contact-shadows';
  shadows.forEach((s, i) => disc.setMatrixAt(i, m.compose(V(s[0] + 0.12, s[1] + 0.015, s[2] + 0.1), q, V(s[3], s[3] * 0.8, 1))));
  disc.instanceMatrix.needsUpdate = true;

  // wake strokes: short tapered arcs of darker water hugging each pile, open and uneven like brush
  // marks cut in the blue block; the stream runs toward +w so they trail a little that way
  const r = rng(131);
  const pos: number[] = [];
  const colr: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  const stroke = (cx: number, cz: number, rad: number, a0: number, sweep: number, width: number, color: number, alpha: number): void => {
    const n = Math.max(4, Math.ceil(sweep / 0.22));
    const wob = r() * 6.28;
    c.setHex(color);
    for (let i = 0; i <= n; i += 1) {
      const t = i / n;
      const a = a0 + sweep * t;
      const rr = rad * (1 + 0.07 * Math.sin(wob + t * 5.5));
      const half = width * 0.5 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.05)), 0.7); // brush taper
      for (const side of [-1, 1]) {
        const d = rr + side * half;
        pos.push(cx + Math.cos(a) * d * 0.92, 0.02, cz + Math.sin(a) * d * 1.3 + 0.12 * rad);
        colr.push(c.r, c.g, c.b, alpha);
      }
      if (i > 0) {
        const b = pos.length / 3 - 4;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
  };
  postFeet.forEach((p) => {
    // over the pale celadon the strokes are teal to slate blue; inside the deep indigo band they are near-black blue
    const deep = p[0] < Math.min(16, Math.max(2.5, 9.46 + 1.515 * p[1])) + 1.5;
    const n = 2 + Math.floor(r() * 3);
    let a = r() * 6.28;
    for (let k = 0; k < n; k += 1) {
      const rad = 0.3 + k * (0.13 + r() * 0.08) + r() * 0.05;
      const sweep = 0.55 + r() * 1.25;
      const color = deep ? mix(0x16233c, PAL.waterBlue, r() * 0.6) : mix(PAL.waterTeal, PAL.waterBlue, 0.15 + r() * 0.55);
      stroke(p[0], p[1], rad, a, sweep, 0.05 + r() * 0.06, color, deep ? 0.7 : 0.42 + r() * 0.3);
      a += sweep + 0.7 + r() * 1.9;
    }
    // one or two short dashes drawn off downstream
    for (let k = 0; k < 1 + Math.floor(r() * 2); k += 1) {
      stroke(p[0] + (r() - 0.5) * 0.5, p[1] + 0.5 + r() * 0.5, 0.5 + r() * 0.5, 1.1 + r() * 0.5, 0.35 + r() * 0.3, 0.03 + r() * 0.03, deep ? 0x1a2944 : mix(PAL.waterTeal, PAL.waterBlue, 0.3), deep ? 0.6 : 0.4);
    }
  });
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  wg.setAttribute('color', new THREE.Float32BufferAttribute(colr, 4));
  wg.setIndex(idx);
  const wakes = new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  wakes.name = 'pile-wakes';
  group.add(disc, wakes);
  return group;
}
