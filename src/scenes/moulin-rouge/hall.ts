import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { BRASS, IRON, bentwood, bottle, cafeTable, glassMaterial, smallGlass } from './furniture';
import { hash, mottleTexture, paintedSolid, parquetTexture, sweep } from './paint';
import { COLUMN, COLUMN_R, COUNTER, HALL, RAIL, RC, RD, RN, railLocal, railWorld } from './plan';
import { FLOOR_SEEN } from './traces';

const AMBER = '#7a4a12';
const AMBER_DARK = '#4e2f0b';
const RAIL_WOOD = '#5f380c';
const BEAM = '#30261a';

/** True when the painter's line of sight to p passes through the rail first. */
export function behindRail(a: AtelierContext, p: THREE.Vector3): boolean {
  const e = a.eye;
  const [se, oe] = railLocal(e.x, e.z);
  const [sp, op] = railLocal(p.x, p.z);
  if (op >= 0) return false;
  // the sight line crosses the rail's slab o in [0, cap] between t0 and t1; lowest at t1
  const t1 = oe / (oe - op);
  const s1 = se + (sp - se) * t1;
  const y1 = e.y + (p.y - e.y) * t1;
  if (y1 > RAIL.top + 0.003) return false;
  return RAIL.runs.some(([a0, a1]) => s1 > a0 && s1 < a1);
}

/** Is a world point inside the painter's frame (and in front of him)? */
export function inFrame(a: AtelierContext, p: THREE.Vector3, m = 0): boolean {
  const q = a.project(p);
  return !!q && q.u > -m && q.u < 1 + m && q.v > -m && q.v < 1 + m;
}

/** Group whose local frame is the rail's: x = s along it, z = o across it. */
function railFrame(a: AtelierContext, name: string): THREE.Group {
  const g = a.group(name);
  g.position.set(RC[0], 0, RC[1]);
  g.rotation.y = Math.atan2(-RD[1], RD[0]);
  return g;
}

/* ------------------------------------------------------------------ floor */

export function buildFloor(a: AtelierContext): void {
  const { halfWidth: hw, back, front } = HALL;
  const shape = new THREE.Shape([
    new THREE.Vector2(-hw, back),
    new THREE.Vector2(hw, back),
    new THREE.Vector2(hw, -front),
    new THREE.Vector2(-hw, -front),
  ]);
  for (const poly of FLOOR_SEEN) {
    const pts = poly.map(([u, v]) => {
      const p = a.fromGround(u, v);
      return new THREE.Vector2(p.x, -p.z);
    });
    shape.holes.push(new THREE.Path(pts));
  }
  const geo = new THREE.ShapeGeometry(shape, 4);
  geo.rotateX(-Math.PI / 2);
  // the parquet runs along the painted boards: their vanishing point lies at u 0.91 on the eye line
  const vp = a.pixel(0.91, 0.1097, 10);
  const ang = Math.atan2(vp.x, -vp.z);
  const tex = parquetTexture(4, 26);
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    // board length along the painted direction, width across it
    uv.setXY(i, (x * c + z * s) / 4, (x * s - z * c) / 4);
  }
  const mat = a.material('#ffffff');
  mat.map = tex;
  mat.roughness = 0.38;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  mat.polygonOffsetUnits = -2;
  const floor = new THREE.Mesh(geo, mat);
  floor.name = 'parquet';
  floor.position.y = 0.004;
  floor.receiveShadow = true;
  a.scene.add(floor);
}

/* ------------------------------------------------------------------ the rail */

const RAIL_PROFILE: Array<[number, number]> = [
  [0.015, 0], [0.205, 0], [0.205, 0.11], [0.186, 0.13], [0.186, 0.9], [0.2, 0.918], [0.215, 0.95], [0.215, 0.985],
  [0.2, 1.0], [0.012, 1.0], [0.0, 0.988], [0.0, 0.95], [0.016, 0.918], [0.034, 0.9], [0.034, 0.13], [0.015, 0.11],
];

export function buildRail(a: AtelierContext): THREE.Group {
  const rail = a.group('rail');
  // what the painter never saw: lit amber varnish with a brushy mottle, close to the painted mean
  const plainWood = a.material('#7a4810');
  for (const [s0, s1] of RAIL.runs) {
    // fine stations and profile steps near the painter, so the projected paint has no saw teeth
    const step = (s: number) => Math.min(0.12, Math.max(0.025, Math.hypot(s - 1.113, 0.554) * 0.05));
    const geo = sweep(RAIL_PROFILE, RC, RD, RN, s0, s1, step, 0.03);
    paintedSolid(
      a,
      `rail:run-${s0}`,
      geo,
      {
        color: RAIL_WOOD,
        material: plainWood,
        inside: (m) => {
          const [s] = railLocal(m.x, m.z);
          const sc = Math.min(s1 - 0.05, Math.max(s0 + 0.05, s));
          const [x, z] = railWorld(sc, 0.11);
          return new THREE.Vector3(x, Math.min(0.9, Math.max(0.1, m.y)), z);
        },
      },
      rail,
    );
  }
  const f = railFrame(a, 'rail:joinery');
  // newel posts with turned finials at every end of a run
  for (const [s0, s1] of RAIL.runs) {
    for (const s of [s0, s1]) {
      a.box('rail:newel', [s, 0.53, 0.11], [0.17, 1.06, 0.17], RAIL_WOOD, f);
      a.box('rail:newel-cap', [s, 1.075, 0.11], [0.2, 0.03, 0.2], AMBER_DARK, f);
      a.ellipsoid('rail:finial', [s, 1.14, 0.11], [0.07, 0.07, 0.07], AMBER, f);
      a.ellipsoid('rail:collar', [s, 1.095, 0.11], [0.045, 0.02, 0.045], BRASS, f);
    }
  }
  // raised panel mouldings on both faces wherever the painter did not see the face
  const seen = (s: number, o: number, y: number) => {
    const [x, z] = railWorld(s, o);
    return inFrame(a, new THREE.Vector3(x, y, z), 0.02);
  };
  for (const [s0, s1] of RAIL.runs) {
    const n = Math.max(1, Math.round((s1 - s0 - 0.3) / 0.92));
    const w = (s1 - s0 - 0.3) / n;
    for (let i = 0; i < n; i++) {
      const sa = s0 + 0.15 + i * w + 0.05;
      const sb = sa + w - 0.1;
      const sm = (sa + sb) / 2;
      for (const [o, d] of [
        [0.186, 1],
        [0.034, -1],
      ] as Array<[number, number]>) {
        if ([sa, sb].some((s) => [0.2, 0.85].some((y) => seen(s, o, y)))) continue;
        const oo = o + d * 0.012;
        a.box('rail:moulding', [sm, 0.82, oo], [sb - sa, 0.035, 0.024], AMBER_DARK, f);
        a.box('rail:moulding', [sm, 0.22, oo], [sb - sa, 0.035, 0.024], AMBER_DARK, f);
        a.box('rail:moulding', [sa, 0.52, oo], [0.035, 0.6, 0.024], AMBER_DARK, f);
        a.box('rail:moulding', [sb, 0.52, oo], [0.035, 0.6, 0.024], AMBER_DARK, f);
        // the dark green painted ornament of the panels (as on the canvas at lower left)
        a.ellipsoid('rail:ornament', [sm, 0.52, o + d * 0.006], [Math.min(0.06, (sb - sa) * 0.08), 0.17, 0.006], '#4a4a1c', f);
      }
    }
  }
  // brass foot rail on the aisle side, below the painter's frame
  const brass = a.material(BRASS);
  brass.metalness = 0.6;
  brass.roughness = 0.3;
  for (const [s0, s1] of RAIL.runs) {
    for (let s = s0 + 0.1; s < s1 - 0.1; s += 0.3) {
      const e = Math.min(s1 - 0.1, s + 0.3);
      if (seen(s, 0.36, 0.17) || seen(e, 0.36, 0.17)) continue;
      const seg = a.limb('rail:foot-rail', [s, 0.17, 0.36], [e, 0.17, 0.36], 0.022, 0.022, BRASS, f);
      seg.material = brass;
    }
    for (let s = s0 + 0.4; s < s1 - 0.2; s += 1.2) {
      if (seen(s, 0.3, 0.17)) continue;
      a.limb('rail:foot-bracket', [s, 0.17, 0.2], [s, 0.17, 0.36], 0.012, 0.012, BRASS, f);
    }
  }
  return rail;
}

/* ------------------------------------------------------------------ column, walls, ceiling */

export function buildArchitecture(a: AtelierContext): void {
  const { halfWidth: hw, back, front, ceiling } = HALL;

  /* the slender column at the left edge of the canvas, carrying the painter's amber strokes */
  const colGeo = new THREE.CylinderGeometry(COLUMN_R, COLUMN_R, ceiling - 0.6, 28, 48, true);
  colGeo.translate(COLUMN[0], (ceiling - 0.6) / 2 + 0.3, COLUMN[1]);
  const column = paintedSolid(a, 'column', colGeo, {
    color: '#6b4313',
    inside: (m) => new THREE.Vector3(COLUMN[0], m.y, COLUMN[1]),
    occluded: (p) => behindRail(a, p),
  });
  a.limb('column:base', [COLUMN[0], 0, COLUMN[1]], [COLUMN[0], 0.3, COLUMN[1]], COLUMN_R + 0.07, COLUMN_R + 0.02, AMBER_DARK, column);
  a.limb('column:capital', [COLUMN[0], ceiling - 0.3, COLUMN[1]], [COLUMN[0], ceiling, COLUMN[1]], COLUMN_R + 0.01, COLUMN_R + 0.14, AMBER_DARK, column);
  a.erase([[0, 0], [0.05, 0], [0.05, 0.49], [0, 0.49]], 6);
  a.block(COLUMN[0], COLUMN[1], COLUMN_R + 0.07);

  /* the mirror wall ahead: amber mullions where Lautrec painted them, a cornice above the canvas */
  const wall = a.group('mirror-wall');
  // (below the top of the canvas the painted mullions stand on the wall as Lautrec drew them, upright in
  // the picture; modelled ones there would converge under the painter's downward pitch)
  const topOfFrame = a.pixel(0.5, 0, back).y + 0.08;
  for (const u of [0.137, 0.321, 0.462, 0.539, 0.711, 0.84, 0.918]) {
    const p = a.pixel(u, 0.0, back - 0.04);
    const h = ceiling - topOfFrame;
    a.box('mirror-wall:mullion', [p.x, topOfFrame + h / 2, -back + 0.05], [0.09, h, 0.1], AMBER, wall);
    a.box('mirror-wall:mullion-foot', [p.x, topOfFrame + 0.04, -back + 0.07], [0.14, 0.08, 0.14], AMBER_DARK, wall);
  }
  a.box('mirror-wall:cornice', [0, 4.15, -back + 0.12], [hw * 2, 0.22, 0.24], AMBER_DARK, wall);
  a.box('mirror-wall:frieze', [0, 4.5, -back + 0.06], [hw * 2, 0.5, 0.1], '#2f3b2a', wall);
  a.box('mirror-wall:cornice', [0, 4.8, -back + 0.15], [hw * 2, 0.12, 0.3], AMBER_DARK, wall);

  /* side and front walls: amber dado, pilasters with sconces, cornice; the studies show between */
  const sides = a.group('walls');
  const dadoMat = a.material(AMBER_DARK);
  dadoMat.map = mottleTexture('#8a5a26', 0.18);
  const runs: Array<{ from: [number, number]; to: [number, number]; n: [number, number] }> = [
    { from: [-hw, -back], to: [-hw, front], n: [1, 0] },
    { from: [hw, front], to: [hw, -back], n: [-1, 0] },
    { from: [-hw, front], to: [hw, front], n: [0, -1] },
  ];
  for (const r of runs) {
    const len = Math.hypot(r.to[0] - r.from[0], r.to[1] - r.from[1]);
    const dx = (r.to[0] - r.from[0]) / len;
    const dz = (r.to[1] - r.from[1]) / len;
    const yaw = Math.atan2(-dz, dx);
    const at = (t: number, off: number): [number, number] => [r.from[0] + dx * t + r.n[0] * off, r.from[1] + dz * t + r.n[1] * off];
    const dado = new THREE.Mesh(new THREE.BoxGeometry(len, 1.05, 0.05), dadoMat);
    const [mx, mz] = at(len / 2, 0.025);
    dado.position.set(mx, 0.525, mz);
    dado.rotation.y = yaw;
    dado.castShadow = dado.receiveShadow = true;
    sides.add(dado);
    const rail = a.box('walls:dado-rail', [mx, 1.06, mz], [len, 0.05, 0.09], AMBER, sides);
    rail.rotation.y = yaw;
    const top = a.box('walls:cornice', [mx, 5.2, mz], [len, 0.22, 0.2], AMBER_DARK, sides);
    top.rotation.y = yaw;
    for (let t = 1.2; t < len - 0.6; t += 2.4) {
      const [px, pz] = at(t, 0.07);
      const pil = a.box('walls:pilaster', [px, 2.6, pz], [0.28, 5.2, 0.14], AMBER, sides);
      pil.rotation.y = yaw;
      const [sx, sz] = at(t, 0.3);
      a.limb('walls:sconce-arm', [px + r.n[0] * 0.07, 2.35, pz + r.n[1] * 0.07], [sx, 2.45, sz], 0.012, 0.01, BRASS, sides);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), lampMaterial(a));
      globe.position.set(sx, 2.53, sz);
      globe.name = 'walls:sconce';
      sides.add(globe);
    }
  }

  /* the hall's open timber ceiling */
  const roof = a.group('ceiling');
  for (let x = -6; x <= 6; x += 3) a.box('ceiling:beam', [x, ceiling - 0.2, (front - back) / 2], [0.22, 0.34, back + front], BEAM, roof);
  for (let z = -10; z <= 6; z += 3.2) a.box('ceiling:joist', [0, ceiling - 0.45, z], [hw * 2, 0.22, 0.18], BEAM, roof);

  /* electric globe chandeliers hung well above the painter's frame */
  const lit: Array<[number, number]> = [
    [0.2, -3.2],
    [-3.4, -7.4],
    [3.4, -7.4],
    [-2.6, 2.6],
    [2.8, 3.4],
  ];
  lit.forEach(([x, z], i) => chandelier(a, `chandelier-${i}`, x, z, ceiling, i < 3));
}

function lampMaterial(a: AtelierContext): THREE.MeshStandardMaterial {
  const m = a.material('#fff2c8');
  m.emissive = new THREE.Color('#ffd58a');
  m.emissiveIntensity = 1.6;
  return m;
}

function chandelier(a: AtelierContext, name: string, x: number, z: number, ceiling: number, light: boolean): void {
  const g = a.group(name);
  const y = 3.75;
  a.limb(`${name}:rod`, [x, ceiling - 0.3, z], [x, y + 0.25, z], 0.015, 0.015, IRON, g);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.018, 8, 40), a.material(BRASS));
  ring.rotation.x = Math.PI / 2;
  ring.position.set(x, y, z);
  g.add(ring);
  const lm = lampMaterial(a);
  for (let k = 0; k < 6; k++) {
    const t = (k / 6) * Math.PI * 2;
    const gx = x + Math.cos(t) * 0.42;
    const gz = z + Math.sin(t) * 0.42;
    a.limb(`${name}:arm`, [x, y + 0.22, z], [gx, y, gz], 0.01, 0.01, BRASS, g);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 14), lm);
    globe.position.set(gx, y - 0.1, gz);
    globe.name = `${name}:globe`;
    g.add(globe);
  }
  const centre = new THREE.Mesh(new THREE.SphereGeometry(0.14, 18, 14), lm);
  centre.position.set(x, y - 0.22, z);
  g.add(centre);
  if (light) {
    const p = new THREE.PointLight('#ffcf86', 7, 11, 2);
    p.position.set(x, y - 0.3, z);
    p.name = `${name}:light`;
    g.add(p);
  }
}

/* ------------------------------------------------------------------ the painter's aisle and the dance floor */

export function buildAisle(a: AtelierContext): void {
  const aisle = a.group('aisle');
  // café tables of the near drinking aisle (left study), each with chairs, carafes and glasses
  const tables: Array<[number, number, number]> = [
    [-2.1, 1.3, 0.3],
    [-3.7, 2.9, 0.9],
    [-1.4, 3.7, 2.1],
    [-4.3, -0.9, 1.7],
    [-3.3, -2.7, 2.6],
  ];
  tables.forEach(([x, z, rot], i) => {
    cafeTable(a, `aisle:table-${i}`, x, z, 0.3, aisle);
    for (let k = 0; k < 2; k++) {
      const t = rot + k * Math.PI * 0.95;
      const cx = x + Math.cos(t) * 0.5;
      const cz = z + Math.sin(t) * 0.5;
      bentwood(a, `aisle:chair-${i}-${k}`, cx, cz, Math.atan2(cx - x, cz - z), aisle);
      a.block(cx, cz, 0.22);
    }
    const y = a.ground(x, z) + 0.735;
    if (i % 2 === 0) bottle(a, `aisle:bottle-${i}`, new THREE.Vector3(x - 0.08, y, z + 0.05), 0.3, '#1f3a24', aisle, i);
    else {
      const car = new THREE.Mesh(
        new THREE.LatheGeometry([new THREE.Vector2(0.001, 0), new THREE.Vector2(0.045, 0.005), new THREE.Vector2(0.048, 0.09), new THREE.Vector2(0.02, 0.15), new THREE.Vector2(0.018, 0.2), new THREE.Vector2(0.024, 0.21)], 18),
        glassMaterial(a),
      );
      car.position.set(x - 0.06, y, z);
      aisle.add(car);
    }
    smallGlass(a, new THREE.Vector3(x + 0.1, y, z - 0.06), aisle, i % 2 === 0);
    smallGlass(a, new THREE.Vector3(x + 0.02, y, z + 0.13), aisle, true);
    // a small shaded table lamp, as in the study behind the painter
    if (i === 1 || i === 2) {
      a.limb(`aisle:lamp-stem`, [x + 0.12, y, z + 0.1], [x + 0.12, y + 0.28, z + 0.1], 0.012, 0.01, BRASS, aisle);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.09, 18, 1, true), a.material('#c9532d'));
      shade.position.set(x + 0.12, y + 0.31, z + 0.1);
      (shade.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      (shade.material as THREE.MeshStandardMaterial).emissive = new THREE.Color('#ff8a40');
      (shade.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.5;
      aisle.add(shade);
    }
  });

  /* zinc counter with bottles against the left wall, a tall mirror and shelves behind it */
  const { x0, z0, x1, z1, top } = COUNTER;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const counter = a.group('counter');
  a.box('counter:body', [cx, (top - 0.05) / 2, cz], [x1 - x0, top - 0.05, z1 - z0], '#5a3410', counter);
  const zinc = a.box('counter:zinc', [cx + 0.02, top - 0.025, cz], [x1 - x0 + 0.08, 0.05, z1 - z0 + 0.06], '#9a9a92', counter);
  (zinc.material as THREE.MeshStandardMaterial).metalness = 0.7;
  for (let z = z0 + 0.35; z < z1 - 0.2; z += 0.7) a.box('counter:panel', [x1 + 0.012, 0.5, z], [0.02, 0.62, 0.55], '#6e4515', counter);
  a.box('counter:footrail', [x1 + 0.16, 0.16, cz], [0.04, 0.04, z1 - z0], BRASS, counter);
  a.rectBlock(x0, z0, x1 + 0.2, z1);
  const shelfX = -HALL.halfWidth + 0.13;
  const mirror = a.box('counter:mirror', [-HALL.halfWidth + 0.03, 2.4, cz], [0.03, 2.2, z1 - z0 - 0.2], '#26392d', counter);
  const mm = mirror.material as THREE.MeshStandardMaterial;
  mm.roughness = 0.08;
  mm.metalness = 0.55;
  a.box('counter:mirror-frame', [-HALL.halfWidth + 0.05, 3.55, cz], [0.06, 0.1, z1 - z0], BRASS, counter);
  a.box('counter:mirror-frame', [-HALL.halfWidth + 0.05, 1.25, cz], [0.06, 0.1, z1 - z0], BRASS, counter);
  let seed = 0;
  for (const y of [1.55, 2.15, 2.75]) {
    a.box('counter:shelf', [shelfX + 0.05, y, cz], [0.2, 0.03, z1 - z0 - 0.3], '#4a2c0c', counter);
    for (let z = z0 + 0.3; z < z1 - 0.3; z += 0.16 + 0.06 * hash(seed, 3)) {
      const col = ['#1d3a22', '#3a1c14', '#2c2a18', '#5a4a18', '#1a2c36'][Math.floor(hash(seed, 7) * 5)];
      bottle(a, 'counter:bottle', new THREE.Vector3(shelfX + 0.05, y + 0.015, z), 0.26 + 0.08 * hash(seed, 9), col, counter, seed);
      seed++;
    }
  }
  for (let z = z0 + 0.4; z < z1 - 0.3; z += 0.55) {
    bottle(a, 'counter:bottle', new THREE.Vector3(cx + 0.05, top, z), 0.3, ['#1f3a24', '#4a1a12', '#5a4a18'][seed % 3], counter, seed);
    smallGlass(a, new THREE.Vector3(cx + 0.2, top, z + 0.15), counter, seed % 2 === 0);
    seed++;
  }
  // bar stools along it
  for (let z = z0 + 0.6; z < z1 - 0.3; z += 1.1) {
    a.limb('counter:stool', [x1 + 0.5, 0, z], [x1 + 0.5, 0.72, z], 0.02, 0.02, IRON, counter);
    a.ellipsoid('counter:stool-seat', [x1 + 0.5, 0.74, z], [0.17, 0.03, 0.17], '#5a1e16', counter);
    a.block(x1 + 0.5, z, 0.17);
  }

  /* the dance floor side: bentwood chairs along the right wall, the bright doorway of the study */
  const dance = a.group('dance-floor');
  for (let z = -9.6; z < 5.5; z += 1.5) {
    if (z > -8.4 && z < -6.0) continue; // the doorway
    bentwood(a, 'dance-floor:chair', HALL.halfWidth - 0.45, z, -Math.PI / 2, dance);
    a.block(HALL.halfWidth - 0.45, z, 0.22);
  }
  const dz = -7.2;
  const door = a.group('doorway');
  a.box('doorway:jamb', [HALL.halfWidth - 0.06, 1.35, dz - 0.72], [0.14, 2.7, 0.14], AMBER, door);
  a.box('doorway:jamb', [HALL.halfWidth - 0.06, 1.35, dz + 0.72], [0.14, 2.7, 0.14], AMBER, door);
  a.box('doorway:lintel', [HALL.halfWidth - 0.06, 2.75, dz], [0.16, 0.18, 1.6], AMBER, door);
  const glow = a.box('doorway:light', [HALL.halfWidth - 0.015, 1.3, dz], [0.01, 2.6, 1.3], '#ffd890', door);
  const gm = glow.material as THREE.MeshStandardMaterial;
  gm.emissive = new THREE.Color('#ffc870');
  gm.emissiveIntensity = 1.2;
  const leaf = a.box('doorway:leaf', [HALL.halfWidth - 0.4, 1.3, dz + 0.68], [0.7, 2.55, 0.05], '#5e3812', door);
  leaf.rotation.y = 0.5;
  const doorLight = new THREE.PointLight('#ffc878', 4, 6, 2);
  doorLight.position.set(HALL.halfWidth - 0.6, 1.8, dz);
  door.add(doorLight);
  // two small tables near the wall with a forgotten fan and gloves
  for (const [x, z] of [
    [5.4, -3.4],
    [5.3, 1.6],
  ] as Array<[number, number]>) {
    cafeTable(a, 'dance-floor:table', x, z, 0.28, dance);
    smallGlass(a, new THREE.Vector3(x + 0.05, 0.735, z + 0.04), dance, true);
    bentwood(a, 'dance-floor:chair', x - 0.5, z + 0.1, Math.PI / 2 + 0.3, dance);
    a.block(x - 0.5, z + 0.1, 0.22);
  }
}

/* ------------------------------------------------------------------ the cabaret beyond the frame */

/** Emissive helper: a glowing bar/pane of dim gas colour (no shadow casting). */
function glow(a: AtelierContext, name: string, center: [number, number, number], size: [number, number, number], color: string, intensity: number, parent: THREE.Object3D): THREE.Mesh {
  const m = a.box(name, center, size, color, parent);
  const mat = m.material as THREE.MeshStandardMaterial;
  mat.emissive = new THREE.Color(color);
  mat.emissiveIntensity = intensity;
  mat.roughness = 0.5;
  m.castShadow = false;
  return m;
}

/**
 * A tall mirror in a brass frame, canted a little off the wall, its dark glass
 * smeared with the obscure green and red of the gas globes — the looking-glasses
 * that ring the real promenade and double its lights. `yaw` turns the face into
 * the room; the glass plane is the group's local x–y, thin along local z.
 */
function pierMirror(a: AtelierContext, name: string, x: number, z: number, yaw: number, w: number, h: number, yc: number): void {
  const g = a.group(name);
  g.position.set(x, yc, z);
  g.rotation.y = yaw;
  // dark green quicksilver glass, low roughness so the hall's warm globes streak in it
  const glass = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), a.material('#1d3327'));
  const gm = glass.material as THREE.MeshStandardMaterial;
  gm.roughness = 0.1;
  gm.metalness = 0.55;
  gm.emissive = new THREE.Color('#223a2b');
  gm.emissiveIntensity = 0.25;
  g.add(glass);
  // brass frame
  const brass = a.material(BRASS);
  brass.metalness = 0.6;
  brass.roughness = 0.3;
  for (const [cy, sy] of [[h / 2, 0.05], [-h / 2, 0.05]] as Array<[number, number]>) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, sy, 0.05), brass);
    bar.position.set(0, cy, 0.01);
    g.add(bar);
  }
  for (const sx of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, h + 0.08, 0.05), brass);
    bar.position.set(sx * (w / 2), 0, 0.01);
    g.add(bar);
  }
  // obscure smears of green and red gas light reflected in the glass: soft, off-centre
  // columns, dimmer at the edges so they read as reflections rather than painted bars
  const smears: Array<[number, number, number, number, string, number]> = [
    [-w * 0.24, -0.12, w * 0.09, h * 0.52, '#2c5e37', 0.4],
    [w * 0.02, 0.16, w * 0.055, h * 0.44, '#6e2a24', 0.34],
    [w * 0.27, -0.06, w * 0.07, h * 0.58, '#2f5c3f', 0.3],
  ];
  for (const [sx, sy, sw, sh, col, inten] of smears) {
    for (let i = 0; i < 3; i++) {
      // stacked, narrowing panes fake a soft vertical gradient of reflected light
      glow(a, `${name}:smear`, [sx, sy, 0.018 + i * 0.002], [sw * (1 - i * 0.28), sh, 0.004], col, inten * (1 - i * 0.22), g);
    }
  }
}

/** Zinc-tubbed palm, a cabaret-hall staple, as a dim green fan of fronds. */
function palm(a: AtelierContext, name: string, x: number, z: number): void {
  const g = a.group(name);
  const y0 = a.ground(x, z);
  g.position.set(x, y0, z);
  a.limb(`${name}:tub`, [0, 0, 0], [0, 0.34, 0], 0.22, 0.26, '#8f918a', g);
  a.limb(`${name}:tub-foot`, [0, 0, 0], [0, 0.05, 0], 0.27, 0.27, '#5a5c55', g);
  a.box(`${name}:soil`, [0, 0.34, 0], [0.4, 0.04, 0.4], '#241c12', g);
  const frond = a.material('#294a2d');
  frond.roughness = 0.6;
  for (let k = 0; k < 9; k++) {
    const t = (k / 9) * Math.PI * 2;
    const lean = 0.45 + 0.35 * ((k % 3) / 2);
    const tipx = Math.cos(t) * lean;
    const tipz = Math.sin(t) * lean;
    const blade = a.limb(`${name}:frond`, [0, 0.4, 0], [tipx, 0.4 + 1.25 - lean * 0.6, tipz], 0.03, 0.004, '#294a2d', g);
    blade.material = frond;
  }
  a.block(x, z, 0.3);
}

/** Cast-iron coat-and-hat stand with a hung silk top hat and a dark coat. */
function coatStand(a: AtelierContext, name: string, x: number, z: number): void {
  const g = a.group(name);
  g.position.set(x, a.ground(x, z), z);
  a.limb(`${name}:pole`, [0, 0, 0], [0, 1.78, 0], 0.03, 0.022, IRON, g);
  for (let k = 0; k < 3; k++) {
    const t = (k / 3) * Math.PI * 2 + 0.3;
    a.limb(`${name}:foot`, [0, 0.07, 0], [Math.cos(t) * 0.26, 0.012, Math.sin(t) * 0.26], 0.02, 0.012, IRON, g);
  }
  for (let k = 0; k < 4; k++) {
    const t = (k / 4) * Math.PI * 2;
    a.limb(`${name}:hook`, [0, 1.62, 0], [Math.cos(t) * 0.14, 1.72, Math.sin(t) * 0.14], 0.012, 0.009, BRASS, g);
  }
  // a silk top hat hung on one hook
  a.limb(`${name}:hat-crown`, [0.16, 1.49, 0.04], [0.16, 1.65, 0.04], 0.08, 0.08, '#1a1712', g);
  a.ellipsoid(`${name}:hat-brim`, [0.16, 1.49, 0.04], [0.115, 0.012, 0.115], '#15120e', g);
  // a dark cloak draped from the far hook: narrow shoulders over a tapering, folded body
  const cloth = a.material('#2a2330');
  cloth.roughness = 0.75;
  const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.12), cloth);
  shoulder.position.set(-0.16, 1.48, 0.03);
  shoulder.castShadow = true;
  g.add(shoulder);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.17, 0.92, 10), cloth);
  body.position.set(-0.16, 1.0, 0.04);
  body.castShadow = true;
  g.add(body);
  // a coral lining glimpsed down the front fold
  a.box(`${name}:cloak-lining`, [-0.16, 1.02, 0.12], [0.07, 0.7, 0.015], '#6a2a22', g);
  a.block(x, z, 0.22);
}

/** A long red-plush banquette against a wall, seen from the room. `yaw` faces it inward. */
function banquette(a: AtelierContext, name: string, x: number, z: number, len: number, yaw: number): void {
  const g = a.group(name);
  g.position.set(x, a.ground(x, z), z);
  g.rotation.y = yaw;
  const plush = a.material('#5c1b22');
  plush.roughness = 0.75;
  const seat = new THREE.Mesh(new THREE.BoxGeometry(len, 0.2, 0.56), plush);
  seat.position.set(0, 0.42, 0);
  seat.castShadow = seat.receiveShadow = true;
  g.add(seat);
  const bolster = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, len - 0.2, 6, 12), plush);
  bolster.rotation.z = Math.PI / 2;
  bolster.position.set(0, 0.56, -0.2);
  g.add(bolster);
  const back = new THREE.Mesh(new THREE.BoxGeometry(len, 0.62, 0.14), plush);
  back.position.set(0, 0.78, -0.28);
  back.castShadow = true;
  g.add(back);
  // dark wood apron and turned feet
  a.box(`${name}:apron`, [0, 0.26, 0.02], [len, 0.14, 0.52], '#2c1810', g);
  for (const sx of [-1, 1]) a.limb(`${name}:foot`, [sx * (len / 2 - 0.12), 0.18, 0.18], [sx * (len / 2 - 0.12), 0, 0.18], 0.03, 0.02, '#1c120a', g);
  // footprint across the seat
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  for (let t = -len / 2 + 0.3; t <= len / 2 - 0.3; t += 0.5) a.block(x + c * t, z - s * t, 0.32);
}

/** A champagne bucket on a stand, catching the globes — a point of interest at the rail's reach. */
function champagne(a: AtelierContext, name: string, x: number, z: number, parent: THREE.Object3D): void {
  cafeTable(a, `${name}:gueridon`, x, z, 0.3, parent);
  const y = a.ground(x, z) + 0.735;
  // silver bucket
  const bucket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.082, 0.16, 20),
    a.material('#c3c6cb'),
  );
  (bucket.material as THREE.MeshStandardMaterial).metalness = 0.8;
  (bucket.material as THREE.MeshStandardMaterial).roughness = 0.18;
  bucket.position.set(x, y + 0.08, z);
  bucket.castShadow = true;
  parent.add(bucket);
  a.ellipsoid(`${name}:ice`, [x, y + 0.15, z], [0.09, 0.03, 0.09], '#dfe6ea', parent);
  // foil-necked bottle tilted out of the ice
  const neck = a.limb(`${name}:bottle`, [x, y + 0.12, z], [x + 0.07, y + 0.4, z - 0.02], 0.05, 0.03, '#15321f', parent);
  neck.castShadow = true;
  a.limb(`${name}:foil`, [x + 0.055, y + 0.33, z - 0.015], [x + 0.07, y + 0.41, z - 0.02], 0.033, 0.03, '#b89a46', parent);
  smallGlass(a, new THREE.Vector3(x - 0.16, y, z + 0.08), parent, true);
  smallGlass(a, new THREE.Vector3(x - 0.1, y, z + 0.17), parent, true);
}

/**
 * Everything the painter could not see from his spot: distinct furniture, canted
 * mirrors doubling the gas lights in green and red, and two lit still-lifes set
 * within the viewer's reach. All of it sits outside the painted frame, so the
 * opening view and its optical pull toward the group and May Milton's face are
 * untouched; it only answers the empty tables and reflections off to the sides.
 */
export function buildSurround(a: AtelierContext): void {
  const g = a.group('surround');
  const { halfWidth: hw, front } = HALL;

  // canted pier mirrors: two on the right wall, one on the entrance wall behind the painter
  pierMirror(a, 'surround:mirror-r0', hw - 0.07, -1.8, -Math.PI / 2 + 0.1, 1.0, 2.0, 1.95);
  pierMirror(a, 'surround:mirror-r1', hw - 0.07, -5.1, -Math.PI / 2 - 0.08, 1.1, 2.1, 1.95);
  pierMirror(a, 'surround:mirror-b0', 2.9, front - 0.07, Math.PI + 0.1, 1.2, 2.0, 1.95);

  // distinct beyond-the-frame furniture
  banquette(a, 'surround:banquette', hw - 0.42, -2.6, 2.3, -Math.PI / 2);
  palm(a, 'surround:palm', 4.6, 0.9);
  coatStand(a, 'surround:coat-stand', 1.75, 2.9);

  // two points of interest within arm's length of the spawn, off to the sides
  champagne(a, 'surround:champagne', 2.62, -0.42, g);
  // a rolled playbill and a coupe left on a guéridon just behind the painter's left
  cafeTable(a, 'surround:poster-table', -1.0, 1.0, 0.28, g);
  const py = a.ground(-1.0, 1.0) + 0.735;
  const roll = a.limb('surround:playbill', [-1.05, py, 1.05], [-0.86, py + 0.34, 0.92], 0.028, 0.026, '#d8cba6', g);
  roll.castShadow = true;
  a.ellipsoid('surround:playbill-ink', [-0.95, py + 0.17, 0.985], [0.03, 0.12, 0.028], '#8a2b22', g);
  smallGlass(a, new THREE.Vector3(-1.12, py, 0.92), g, true);
}
