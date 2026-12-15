import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { DOOR, FAR_Z, passage as passageAt, ROOM, SIDE_DOOR, WALL_T, WALL_Z, WINDOW } from './camera';
import { mesh, type Paint } from './paint';

type P2 = [number, number];

/** half ellipse from (x0, spring) over the crown to (x1, spring), n segments */
function arc(x0: number, x1: number, spring: number, crown: number, n = 24): P2[] {
  const c = (x0 + x1) / 2;
  const hw = (x1 - x0) / 2;
  const out: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = Math.PI - (i / n) * Math.PI;
    out.push([c + hw * Math.cos(t), spring + (crown - spring) * Math.sin(t)]);
  }
  return out;
}

/** arched opening profile from the left foot, over the arch, to the right foot */
function opening(x0: number, x1: number, foot: number, spring: number, crown: number): P2[] {
  return [[x0, foot], ...arc(x0, x1, spring, crown), [x1, foot]];
}

/** flat shape (s, y) mapped into the world by `at`, both faces */
function shapeMesh(name: string, outer: P2[], holes: P2[][], at: (s: number, y: number) => THREE.Vector3, mat: THREE.Material, parent: THREE.Object3D): THREE.Mesh {
  const shape = new THREE.Shape(outer.map(([s, y]) => new THREE.Vector2(s, y)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([s, y]) => new THREE.Vector2(s, y))));
  const geo = new THREE.ShapeGeometry(shape, 24);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const p = at(pos.getX(i), pos.getY(i));
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return mesh(name, geo, mat, parent);
}

/**
 * A profile swept between two placements: `front(i)` and `back(i)` give the
 * two ends of profile point i. Gives the passage, the reveals and the ribs.
 */
function sweep(name: string, n: number, front: (i: number) => THREE.Vector3, back: (i: number) => THREE.Vector3, mat: THREE.Material, parent: THREE.Object3D, steps = 6): THREE.Mesh {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    for (let i = 0; i < n; i++) {
      const p = front(i).lerp(back(i), t);
      pos.push(p.x, p.y, p.z);
    }
  }
  for (let k = 0; k < steps; k++) {
    for (let i = 0; i + 1 < n; i++) {
      const a = k * n + i;
      const b = a + n;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return mesh(name, geo, mat, parent);
}

function boxMesh(name: string, c: [number, number, number], s: [number, number, number], mat: THREE.Material, parent: THREE.Object3D, cast = false): THREE.Mesh {
  const m = mesh(name, new THREE.BoxGeometry(s[0], s[1], s[2]), mat, parent, cast);
  m.position.set(...c);
  return m;
}

export interface Room {
  group: THREE.Group;
  passage: THREE.Group;
}

export function buildRoom(a: AtelierContext, paint: Paint): Room {
  const group = a.group('prison');
  const wallMat = paint.material('#62584a', 'ashlar');
  wallMat.side = THREE.DoubleSide;
  const floorMat = paint.material('#5a4e3a', 'slabs');
  const darkMat = paint.material('#4a4238', 'ashlar', 'plate', 0, 0.9, 0.6);
  darkMat.side = THREE.DoubleSide;
  const plainMat = paint.material('#4a4338', 'plain');
  plainMat.side = THREE.DoubleSide;

  /* ----- floor: slabs everywhere, the painted floor where the painter saw it ----- */
  // from the far arch to under the niche in the reverse wall, and out under the side door
  const fz0 = FAR_Z - 0.1;
  const fz1 = ROOM.front + 0.6;
  const floorGeo = new THREE.PlaneGeometry(12.4, fz1 - fz0, 1, 1);
  floorGeo.rotateX(-Math.PI / 2);
  floorGeo.translate(0, 0.006, (fz0 + fz1) / 2);
  const floor = mesh('prison:floor', floorGeo, floorMat, group);
  paint.attach(floor);

  /* ----- the painted back wall with the prison door cut through it ----- */
  const door = opening(DOOR.x0, DOOR.x1, 0, DOOR.spring, DOOR.crown);
  const outer: P2[] = [[ROOM.x0, 0], [DOOR.x0, 0], ...door.slice(1, -1), [DOOR.x1, 0], [ROOM.x1, 0], [ROOM.x1, ROOM.ceiling], [ROOM.x0, ROOM.ceiling]];
  shapeMesh('prison:back-wall', outer, [], (s, y) => new THREE.Vector3(s, y, WALL_Z), wallMat, group);

  /* ----- the passage behind the door: one skewed barrel vault to the far arch ----- */
  const passage = a.group('prison:passage');
  const prof = door;
  const mid = (DOOR.x0 + DOOR.x1) / 2;
  const half = (DOOR.x1 - DOOR.x0) / 2;
  const rise = DOOR.crown - DOOR.spring;
  /** profile point i at depth z, moved `inset` metres into the opening; the opening tapers to the far arch */
  const at = (i: number, z: number, inset = 0) => {
    const [x, y] = prof[i];
    const [l, r] = passageAt(z);
    const cm = (l + r) / 2;
    const ch = (r - l) / 2;
    let xi = x;
    let yi = y;
    if (y > DOOR.spring + 1e-6) {
      const t = Math.atan2((y - DOOR.spring) / rise, (x - mid) / half);
      xi = cm + (ch - inset) * Math.cos(t);
      yi = DOOR.spring + (rise - inset) * Math.sin(t);
    } else {
      xi = x < mid ? l + inset : r - inset;
    }
    return new THREE.Vector3(xi, yi, z);
  };
  // the wall's own thickness first: the reveal round the opening, lit on its right side where
  // the painter shows the stone's bevel; then the vault on to the far arch
  sweep('prison:arch-reveal', prof.length, (i) => at(i, WALL_Z), (i) => at(i, WALL_Z - WALL_T), darkMat, passage, 3);
  sweep('prison:passage-vault', prof.length, (i) => at(i, WALL_Z - WALL_T), (i) => at(i, FAR_Z - 0.06), darkMat, passage, 10);
  // two transverse ribs, as the corridor of the left study recedes in arches
  for (const [k, z] of [[0, -10.4], [1, -13.1]] as const) {
    const ring = (zz: number, inset: number) => (i: number) => at(i, zz, inset);
    sweep(`prison:rib-${k}:face`, prof.length, ring(z, 0), ring(z, 0.12), darkMat, passage, 1);
    sweep(`prison:rib-${k}:soffit`, prof.length, ring(z, 0.12), ring(z - 0.38, 0.12), darkMat, passage, 1);
    sweep(`prison:rib-${k}:back`, prof.length, ring(z - 0.38, 0.12), ring(z - 0.38, 0), darkMat, passage, 1);
  }
  group.add(passage);

  /* ----- the left wall and its door to the transverse corridor (left study) ----- */
  const sd = opening(SIDE_DOOR.z0, SIDE_DOOR.z1, 0, SIDE_DOOR.spring, SIDE_DOOR.crown);
  const leftOuter: P2[] = [[ROOM.back, 0], [SIDE_DOOR.z0, 0], ...sd.slice(1, -1), [SIDE_DOOR.z1, 0], [ROOM.front, 0], [ROOM.front, ROOM.ceiling], [ROOM.back, ROOM.ceiling]];
  shapeMesh('prison:left-wall', leftOuter, [], (s, y) => new THREE.Vector3(ROOM.x0, y, s), wallMat, group);
  const sideX1 = ROOM.x0 - SIDE_DOOR.depth;
  sweep('prison:side-door-reveal', sd.length, (i) => new THREE.Vector3(ROOM.x0, sd[i][1], sd[i][0]), (i) => new THREE.Vector3(sideX1, sd[i][1], sd[i][0]), darkMat, group, 3);
  // the worn, staggered threshold
  const sill = paint.material('#5b5040', 'plain');
  boxMesh('prison:threshold-1', [ROOM.x0 - 0.22, 0.04, (SIDE_DOOR.z0 + SIDE_DOOR.z1) / 2], [0.46, 0.08, SIDE_DOOR.z1 - SIDE_DOOR.z0], sill, group);
  boxMesh('prison:threshold-2', [ROOM.x0 - 0.75, 0.09, (SIDE_DOOR.z0 + SIDE_DOOR.z1) / 2], [0.62, 0.18, SIDE_DOOR.z1 - SIDE_DOOR.z0], sill, group);

  /* ----- the right wall with two buttress piers (right study) ----- */
  shapeMesh('prison:right-wall', [[ROOM.back, 0], [ROOM.front, 0], [ROOM.front, ROOM.ceiling], [ROOM.back, ROOM.ceiling]], [], (s, y) => new THREE.Vector3(ROOM.x1, y, s), wallMat, group);
  for (const [i, z] of [[0, -1.1], [1, 1.6]] as const) {
    boxMesh(`prison:pier-${i}`, [ROOM.x1 - 0.16, ROOM.ceiling / 2, z], [0.32, ROOM.ceiling, 0.74], wallMat, group);
    boxMesh(`prison:pier-${i}:plinth`, [ROOM.x1 - 0.2, 0.14, z], [0.4, 0.28, 0.82], plainMat, group);
    a.rectBlock(ROOM.x1 - 0.4, z - 0.41, ROOM.x1, z + 0.41);
  }
  // plinth course along the walls
  boxMesh('prison:plinth-right', [ROOM.x1 - 0.04, 0.11, (ROOM.back + ROOM.front) / 2], [0.08, 0.22, ROOM.front - ROOM.back], plainMat, group);

  /* ----- the reverse wall: broad high daylight recess (back study) ----- */
  const rec = { x0: -1.9, x1: 1.3, sill: 2.25, spring: 3.3, crown: 3.95, depth: 0.75 };
  const recess = opening(rec.x0, rec.x1, rec.sill, rec.spring, rec.crown);
  const niche = { x0: 2.7, x1: 4.15, spring: 1.95, crown: 2.7, depth: 0.45 };
  const nicheP = opening(niche.x0, niche.x1, 0, niche.spring, niche.crown);
  // seen from inside the room looking back, +x is on the left
  const backOuter: P2[] = [[ROOM.x0, 0], [niche.x0, 0], ...nicheP.slice(1, -1), [niche.x1, 0], [ROOM.x1, 0], [ROOM.x1, ROOM.ceiling], [ROOM.x0, ROOM.ceiling]];
  shapeMesh('prison:reverse-wall', backOuter, [recess], (s, y) => new THREE.Vector3(s, y, ROOM.front), wallMat, group);
  const zr = ROOM.front + rec.depth;
  // sloped sill rising to the window
  sweep('prison:recess-reveal', recess.length, (i) => new THREE.Vector3(recess[i][0], recess[i][1], ROOM.front), (i) => new THREE.Vector3(recess[i][0], recess[i][1] + (recess[i][1] <= rec.sill + 1e-3 ? 0.3 : 0), zr), wallMat, group, 3);
  const sillGeo = new THREE.BufferGeometry();
  sillGeo.setAttribute('position', new THREE.Float32BufferAttribute([rec.x0, rec.sill, ROOM.front, rec.x1, rec.sill, ROOM.front, rec.x1, rec.sill + 0.3, zr, rec.x0, rec.sill + 0.3, zr], 3));
  sillGeo.setIndex([0, 1, 2, 0, 2, 3]);
  sillGeo.computeVertexNormals();
  mesh('prison:recess-sill', sillGeo, plainMat, group);
  // back of the recess with the barred window
  const win = WINDOW;
  const recBack: P2[] = [[rec.x0, rec.sill + 0.3], [rec.x1, rec.sill + 0.3], ...arc(rec.x0, rec.x1, rec.spring, rec.crown).reverse()];
  shapeMesh('prison:recess-back', recBack, [[[win.x0, win.y0], [win.x1, win.y0], [win.x1, win.y1], [win.x0, win.y1]]], (s, y) => new THREE.Vector3(s, y, zr), wallMat, group);
  buildWindow(a, group, win, zr);
  // the dark niche on the left of the reverse wall
  sweep('prison:niche-reveal', nicheP.length, (i) => new THREE.Vector3(nicheP[i][0], nicheP[i][1], ROOM.front), (i) => new THREE.Vector3(nicheP[i][0], nicheP[i][1], ROOM.front + niche.depth), darkMat, group, 2);
  shapeMesh('prison:niche-back', nicheP, [], (s, y) => new THREE.Vector3(s, y, ROOM.front + niche.depth), paint.material('#1c1914', 'ashlar'), group);

  /* ----- ceiling with three stone beams on corbels ----- */
  const ceilGeo = new THREE.PlaneGeometry(ROOM.x1 - ROOM.x0, ROOM.front - ROOM.back);
  ceilGeo.rotateX(Math.PI / 2);
  ceilGeo.translate(0, ROOM.ceiling, (ROOM.front + ROOM.back) / 2);
  mesh('prison:ceiling', ceilGeo, paint.material('#3a332b', 'slabs', 'plate', 0, 0.9, 1.4), group);
  const beamMat = paint.material('#4a4136', 'plain', 'plate', 0, 0.9, 1.25);
  for (const [i, z] of [[0, -4.7], [1, -0.9], [2, 2.9]] as const) {
    boxMesh(`prison:beam-${i}`, [0, ROOM.ceiling - 0.17, z], [ROOM.x1 - ROOM.x0, 0.34, 0.5], beamMat, group);
    for (const s of [-1, 1]) boxMesh(`prison:beam-${i}:corbel`, [s * (ROOM.x1 - 0.17), ROOM.ceiling - 0.52, z], [0.34, 0.36, 0.56], beamMat, group);
  }

  return { group, passage };
}

/** Iron grille and a pale day behind it, with a cypress against the sky as in the back study. */
function buildWindow(a: AtelierContext, parent: THREE.Object3D, win: { x0: number; x1: number; y0: number; y1: number }, z: number): void {
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    const grd = g.createLinearGradient(0, 0, 0, 128);
    grd.addColorStop(0, '#93a9bb');
    grd.addColorStop(0.6, '#d9d2bd');
    grd.addColorStop(1, '#cdb88f');
    g.fillStyle = grd;
    g.fillRect(0, 0, 192, 128);
    // soft piled cloud, brushed from many faint dabs
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 220; i++) {
      const x = 20 + rnd() * 150;
      const y = 30 + rnd() * 42 - Math.max(0, 60 - Math.abs(x - 80)) * 0.3;
      const r = 6 + rnd() * 14;
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(252,246,230,0.16)');
      rg.addColorStop(1, 'rgba(252,246,230,0)');
      g.fillStyle = rg;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    // a far hill and a cypress, as in the back study
    g.fillStyle = '#948b6e';
    g.beginPath();
    g.moveTo(0, 104);
    g.quadraticCurveTo(70, 92, 192, 100);
    g.lineTo(192, 128);
    g.lineTo(0, 128);
    g.fill();
    g.fillStyle = '#3c4630';
    g.beginPath();
    g.moveTo(152, 112);
    g.quadraticCurveTo(144, 80, 156, 52);
    g.quadraticCurveTo(168, 80, 160, 112);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const day = new THREE.Mesh(new THREE.PlaneGeometry(win.x1 - win.x0 + 0.2, win.y1 - win.y0 + 0.2), new THREE.MeshBasicMaterial({ map: tex, fog: false }));
  day.name = 'prison:daylight';
  day.position.set((win.x0 + win.x1) / 2, (win.y0 + win.y1) / 2, z + 0.12);
  day.rotation.y = Math.PI;
  parent.add(day);
  const iron = '#1d1a17';
  const bars = a.group('prison:grille');
  for (let i = 1; i < 6; i++) {
    const x = win.x0 + ((win.x1 - win.x0) * i) / 6;
    a.limb(`grille:v${i}`, [x, win.y0, z + 0.03], [x, win.y1, z + 0.03], 0.016, 0.016, iron, bars);
  }
  for (let i = 1; i < 4; i++) {
    const y = win.y0 + ((win.y1 - win.y0) * i) / 4;
    a.limb(`grille:h${i}`, [win.x0, y, z + 0.05], [win.x1, y, z + 0.05], 0.014, 0.014, iron, bars);
  }
  parent.add(bars);
}
