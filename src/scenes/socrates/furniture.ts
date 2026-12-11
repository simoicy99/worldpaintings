import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { ROOM, WALL_Z } from './camera';
import { mesh, type Paint } from './paint';
import * as T from './traces';

/** number of figure reliefs standing nearer than each modelled object (see figures.ts depths) */
export const NEARER = { crito: 0, step: 2, bed: 4, platoBlock: 4 } as const;

function box(name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: THREE.Material, parent: THREE.Object3D, cast = true): THREE.Mesh {
  const m = mesh(name, new THREE.BoxGeometry(x1 - x0, y1 - y0, Math.abs(z1 - z0)), mat, parent, cast);
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return m;
}

/** turned post: profile radii over its height */
function turned(name: string, x: number, z: number, h: number, r: number, mat: THREE.Material, parent: THREE.Object3D): THREE.Mesh {
  const prof: Array<[number, number]> = [
    [0.0, 0.0], [0.62, 0.0], [0.7, 0.05], [0.45, 0.1], [0.55, 0.2], [0.85, 0.32], [0.55, 0.45], [0.5, 0.6],
    [0.8, 0.7], [0.55, 0.8], [0.9, 0.9], [1.0, 0.97], [0.0, 1.0],
  ];
  const pts = prof.map(([pr, py]) => new THREE.Vector2(pr * r, py * h));
  const m = mesh(name, new THREE.LatheGeometry(pts, 14), mat, parent, true);
  m.position.set(x, 0, z);
  return m;
}

export interface Furniture {
  bed: THREE.Group;
  lamp: THREE.Group;
}

export function buildFurniture(a: AtelierContext, paint: Paint): Furniture {
  /* ----- Socrates' bed: wooden frame on turned legs, a raised head end on the right ----- */
  const bed = a.group('bed');
  const wood = paint.material('#5a3a22', 'wood', 'orig', NEARER.bed, 0.92);
  const bx0 = -0.8;
  const bx1 = 1.3;
  const bz0 = -5.97;
  const bz1 = -6.86;
  box('bed:front-rail', bx0, 0.44, bz0 - 0.07, bx1, 0.62, bz0, wood, bed);
  box('bed:back-rail', bx0, 0.44, bz1, bx1, 0.62, bz1 + 0.07, wood, bed);
  box('bed:foot-rail', bx0, 0.44, bz1, bx0 + 0.07, 0.62, bz0, wood, bed);
  box('bed:head-rail', bx1 - 0.07, 0.44, bz1, bx1, 0.62, bz0, wood, bed);
  for (let i = 0; i < 6; i++) {
    const x = bx0 + 0.15 + i * ((bx1 - bx0 - 0.3) / 5);
    box(`bed:strap-${i}`, x - 0.04, 0.58, bz1 + 0.07, x + 0.04, 0.6, bz0 - 0.07, paint.material('#6b4a2c', 'plain'), bed, false);
  }
  for (const [n, x, z] of [['fl', -0.7, bz0 - 0.05], ['fr', 1.2, bz0 - 0.05], ['bl', -0.7, bz1 + 0.05], ['br', 1.2, bz1 + 0.05]] as const) {
    turned(`bed:leg-${n}`, x, z, 0.66, 0.05, wood, bed);
  }
  // the raised head end (fulcrum) under the bolster, carved with a scroll
  const head = new THREE.Shape();
  head.moveTo(0, 0);
  head.lineTo(0.62, 0);
  head.quadraticCurveTo(0.7, 0.36, 0.52, 0.5);
  head.quadraticCurveTo(0.36, 0.58, 0.3, 0.44);
  head.quadraticCurveTo(0.42, 0.4, 0.4, 0.3);
  head.quadraticCurveTo(0.2, 0.18, 0, 0.12);
  const fulcrum = mesh('bed:fulcrum', new THREE.ExtrudeGeometry(head, { depth: 0.06, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 }), wood, bed, true);
  fulcrum.position.set(bx1 - 0.64, 0.6, bz0 - 0.08);
  const fulcrum2 = fulcrum.clone();
  fulcrum2.position.z = bz1 + 0.01;
  bed.add(fulcrum2);
  a.erase(T.BED_FRAME);
  a.rectBlock(bx0 - 0.05, bz1, bx1 + 0.05, bz0);

  /* ----- wooden step under Socrates' foot ----- */
  const step = paint.material('#6a4428', 'wood', 'orig', NEARER.step, 0.92);
  box('bed:step', 0.42, 0, -6.2, 0.86, 0.13, -5.8, step, bed);
  a.erase(T.STEP);
  a.rectBlock(0.42, -6.2, 0.86, -5.8);

  /* ----- Plato's stone bench, signed L.D on its face ----- */
  const props = a.group('props');
  const pb = paint.material('#4c4236', 'plain', 'orig', NEARER.platoBlock, 0.92);
  box('plato-block', -1.53, 0, -6.62, -1.06, 0.45, -6.06, pb, props);
  a.erase(T.PLATO_BLOCK);
  a.rectBlock(-1.53, -6.62, -1.06, -6.06);

  /* ----- Crito's block with its lower step and carved owl panel ----- */
  const cb = paint.material('#4a4036', 'plain', 'orig', NEARER.crito, 0.92);
  box('crito-block', 1.33, 0, -5.76, 1.66, 0.58, -5.19, cb, props);
  box('crito-block:step', 0.94, 0, -5.56, 1.33, 0.12, -5.19, cb, props);
  const owl = a.pixel(0.832, 0.788, 5.19);
  box('crito-block:owl-panel', owl.x - 0.055, owl.y - 0.06, -5.2, owl.x + 0.055, owl.y + 0.06, -5.185, cb, props, false);
  a.erase(T.CRITO_BLOCK);
  a.rectBlock(0.94, -5.76, 1.66, -5.19);

  /* ----- bronze lamp stand behind the bed: tripod, knopped shaft, dish, lamp, flame, smoke ----- */
  const lamp = a.group('lamp-stand');
  const bronze = '#4a3a24';
  const top = a.pixel(0.4645, 0.268, 7.2);
  const lx = top.x;
  const lz = -7.2;
  const ly = top.y;
  for (let i = 0; i < 3; i++) {
    const t = (i / 3) * Math.PI * 2 + 0.4;
    const fx = lx + Math.cos(t) * 0.22;
    const fz = lz + Math.sin(t) * 0.22;
    a.limb(`lamp:leg-${i}`, [lx, 0.32, lz], [fx, 0.05, fz], 0.022, 0.016, bronze, lamp);
    a.ellipsoid(`lamp:paw-${i}`, [fx, 0.035, fz], [0.04, 0.035, 0.04], bronze, lamp);
  }
  a.limb('lamp:shaft', [lx, 0.3, lz], [lx, ly - 0.02, lz], 0.024, 0.018, bronze, lamp);
  for (const k of [0.34, 0.9, 1.5, ly - 0.08]) a.ellipsoid('lamp:knop', [lx, k, lz], [0.04, 0.03, 0.04], bronze, lamp);
  const dish = mesh('lamp:dish', new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.06, 0.005), new THREE.Vector2(0.17, 0.03), new THREE.Vector2(0.18, 0.045), new THREE.Vector2(0.16, 0.04), new THREE.Vector2(0, 0.025)], 24), a.material(bronze), lamp, true);
  dish.position.set(lx, ly - 0.03, lz);
  a.ellipsoid('lamp:oil-lamp', [lx - 0.02, ly + 0.035, lz], [0.07, 0.03, 0.045], '#7a5a3a', lamp);
  a.limb('lamp:nozzle', [lx + 0.03, ly + 0.035, lz], [lx + 0.1, ly + 0.05, lz], 0.018, 0.012, '#7a5a3a', lamp);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.05, 8), new THREE.MeshBasicMaterial({ color: '#ffcf7a' }));
  flame.name = 'lamp:flame';
  flame.position.set(lx + 0.105, ly + 0.08, lz);
  lamp.add(flame);
  const smoke = a.material('#8c8478');
  smoke.transparent = true;
  smoke.opacity = 0.35;
  smoke.depthWrite = false;
  let p = new THREE.Vector3(lx + 0.105, ly + 0.1, lz);
  for (let i = 0; i < 5; i++) {
    const q = p.clone().add(new THREE.Vector3(0.02 + 0.015 * Math.sin(i * 1.7), 0.05, 0.01 * Math.cos(i)));
    const m = mesh(`lamp:smoke-${i}`, new THREE.CylinderGeometry(0.006 + i * 0.002, 0.005 + i * 0.002, q.distanceTo(p), 6), smoke, lamp);
    m.position.copy(p).lerp(q, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize());
    p = q;
  }
  a.erase(T.LAMP);
  a.block(lx, lz, 0.22);

  /* ----- iron ring on the back wall ----- */
  const ring = a.group('wall-ring');
  const rc = a.pixel(0.815, 0.142, -WALL_Z - 0.06);
  const iron = a.material('#2a2622');
  const torus = mesh('wall-ring:ring', new THREE.TorusGeometry(0.1, 0.02, 10, 28), iron, ring, true);
  torus.position.copy(rc);
  torus.rotation.x = -0.25;
  a.limb('wall-ring:staple', [rc.x, rc.y + 0.1, WALL_Z + 0.01], [rc.x, rc.y + 0.1, rc.z - 0.01], 0.018, 0.018, '#2a2622', ring);
  a.erase(T.RING);

  /* ----- the struck-off chain and open shackle on the floor ----- */
  const chainPts = T.CHAIN.map(([u, v]) => a.fromGround(u, v));
  const curve = new THREE.CatmullRomCurve3(chainPts.map((q) => new THREE.Vector3(q.x, 0.02, q.z)));
  const len = curve.getLength();
  const n = Math.max(8, Math.round(len / 0.05));
  const linkGeo = new THREE.TorusGeometry(0.024, 0.007, 6, 12);
  linkGeo.scale(1.35, 1, 1);
  const links = new THREE.InstancedMesh(linkGeo, iron, n);
  links.name = 'chain:links';
  links.castShadow = true;
  links.receiveShadow = true;
  const m4 = new THREE.Matrix4();
  const tq = new THREE.Quaternion();
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const yaw = Math.atan2(-tan.z, tan.x);
    tq.setFromEuler(new THREE.Euler(i % 2 ? Math.PI / 2 : 0.15, yaw, 0, 'YXZ'));
    m4.compose(new THREE.Vector3(pt.x, i % 2 ? 0.026 : 0.009, pt.z), tq, new THREE.Vector3(1, 1, 1));
    links.setMatrixAt(i, m4);
  }
  props.add(links);
  const sh = a.fromGround(...T.SHACKLE);
  const shackle = mesh('chain:shackle', new THREE.TorusGeometry(0.055, 0.012, 8, 20, Math.PI * 1.4), iron, props, true);
  shackle.position.set(sh.x, 0.014, sh.z);
  shackle.rotation.x = -Math.PI / 2;
  a.limb('chain:shackle-pin', [sh.x - 0.06, 0.014, sh.z], [sh.x + 0.03, 0.014, sh.z - 0.05], 0.008, 0.008, '#2a2622', props);
  const chainPoly: [number, number][] = [
    ...T.CHAIN.map(([u, v]) => [u, v - 0.012] as [number, number]),
    [T.SHACKLE[0] + 0.016, T.SHACKLE[1] - 0.014],
    [T.SHACKLE[0] + 0.016, T.SHACKLE[1] + 0.014],
    ...T.CHAIN.slice().reverse().map(([u, v]) => [u, v + 0.012] as [number, number]),
  ];
  a.erase(chainPoly);

  /* ----- scrolls, inkpot and stylus by Plato's bench ----- */
  const vellum = '#8f8468';
  const scroll = (name: string, u0: number, v0: number, u1: number, v1: number, r: number) => {
    const p0 = a.fromGround(u0, v0);
    const p1 = a.fromGround(u1, v1);
    a.limb(name, [p0.x, r, p0.z], [p1.x, r, p1.z], r, r, vellum, props);
    for (const q of [p0, p1]) a.ellipsoid(`${name}:knob`, [q.x, r, q.z], [0.018, 0.018, 0.018], '#3a2a1a', props);
  };
  scroll('scroll-a', 0.197, 0.892, 0.262, 0.915, 0.032);
  scroll('scroll-b', 0.216, 0.872, 0.255, 0.888, 0.028);
  const ink = a.fromGround(0.227, 0.85);
  const pot = mesh('inkpot', new THREE.CylinderGeometry(0.03, 0.035, 0.07, 14), a.material('#2b2a26'), props, true);
  pot.position.set(ink.x, 0.035, ink.z);
  a.limb('stylus', [ink.x + 0.06, 0.0, ink.z + 0.02], [ink.x + 0.02, 0.2, ink.z - 0.03], 0.005, 0.003, '#8a7a5a', props);
  a.erase(T.SCROLLS);

  /* ----- three-legged stool by the right wall (right study) ----- */
  const stool = a.group('stool');
  const sx = ROOM.x1 - 0.5;
  const sz = 2.5;
  const seat = mesh('stool:seat', new THREE.CylinderGeometry(0.18, 0.17, 0.05, 20), a.material('#6e5236'), stool, true);
  seat.position.set(sx, 0.47, sz);
  for (let i = 0; i < 3; i++) {
    const t = (i / 3) * Math.PI * 2;
    a.limb(`stool:leg-${i}`, [sx + Math.cos(t) * 0.1, 0.45, sz + Math.sin(t) * 0.1], [sx + Math.cos(t) * 0.2, 0, sz + Math.sin(t) * 0.2], 0.022, 0.02, '#5a4028', stool);
  }
  a.block(sx, sz, 0.22);

  /* ----- stone seat under the window (back study), the dead man's mantle laid on it ----- */
  const seatG = a.group('window-seat');
  const stone = paint.material('#5a5042', 'plain');
  const zf = ROOM.front;
  box('window-seat:end-l', 1.45, 0, zf - 0.55, 1.85, 0.66, zf, stone, seatG);
  box('window-seat:end-r', -2.45, 0, zf - 0.55, -2.05, 0.66, zf, stone, seatG);
  box('window-seat:slab', -2.05, 0.38, zf - 0.5, 1.45, 0.48, zf, stone, seatG);
  box('window-seat:body', -2.05, 0, zf - 0.42, 1.45, 0.38, zf, paint.material('#4a4236', 'ashlar'), seatG);
  buildMantle(a, seatG, -0.2, zf);
  a.rectBlock(-2.45, zf - 0.55, 1.85, zf);

  return { bed, lamp };
}

/** a linen mantle folded on the seat and hanging over its front edge in folds */
function buildMantle(a: AtelierContext, parent: THREE.Object3D, cx: number, zf: number): void {
  const W = 0.95;
  const nx = 28;
  const nt = 26;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nt; j++) {
    const t = j / nt;
    for (let i = 0; i <= nx; i++) {
      const s = i / nx;
      // hem hangs lower in the middle, folds deepen as the cloth falls
      const x = cx + (s - 0.5) * W * (1 + 0.15 * t);
      let y: number;
      let z: number;
      const onTop = 0.45;
      if (t < onTop) {
        const k = t / onTop;
        y = 0.49 + 0.03 * Math.sin(s * 9 + k * 2) * k;
        z = zf - 0.12 - k * 0.38;
      } else {
        const k = (t - onTop) / (1 - onTop);
        const fold = Math.sin(s * Math.PI * 5 + 0.6) * 0.035 * k + Math.sin(s * Math.PI * 11) * 0.012 * k;
        y = 0.49 - k * (0.42 - 0.1 * Math.sin(s * Math.PI));
        z = zf - 0.5 - 0.03 * Math.sin(k * Math.PI / 2) + fold;
      }
      pos.push(x, y, z);
    }
  }
  for (let j = 0; j < nt; j++) {
    for (let i = 0; i < nx; i++) {
      const p = j * (nx + 1) + i;
      idx.push(p, p + nx + 1, p + 1, p + 1, p + nx + 1, p + nx + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = a.material('#bdb39a');
  mat.side = THREE.DoubleSide;
  mesh('window-seat:mantle', geo, mat, parent, true);
}
