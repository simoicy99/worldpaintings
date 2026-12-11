import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { Furniture } from './furniture';
import type { Room } from './room';
import { grow } from './camera';
import { sculpt } from './sculpt';
import { buildDoorManBody, buildPlatoBody } from './seated';
import * as T from './traces';

/**
 * The figures as closed painted volumes, each at the depth of its own floor
 * contact (feet, block, bed), nearest first:
 *
 *  Crito 5.45 · boy 5.65 · cup 5.90 · Socrates 5.95 · near mourners 6.28 ·
 *  Plato 6.32 · bedding 6.38 · far mourners 7.00 · man at the door 7.35
 *
 * Socrates sits on the front edge of the bed (front rail 5.97), his foot on
 * the step; the boy's hand holds the cup out beyond his own body toward him.
 * The order fixes which nearer relief hides which: furniture.ts NEARER counts
 * these.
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

export function buildFigures(a: AtelierContext, room: Room, furniture: Furniture): void {
  const crito = a.relief({ name: 'crito', outline: grow(T.CRITO), depth: DEPTH.crito, thickness: 0.62, color: '#8a3d22', shape: 'cloth', relief: 0.4 });
  const boy = a.relief({ name: 'boy', outline: grow(T.BOY), depth: DEPTH.boy, thickness: 0.42, color: '#8c3420', shape: 'rounded', relief: 0.45 });
  const cup = a.relief({ name: 'cup', outline: T.CUP, depth: DEPTH.cup, thickness: 0.1, color: '#9a4a28', shape: 'rounded', relief: 0.5, base: false });
  const socrates = a.relief({ name: 'socrates', outline: grow(T.SOCRATES), depth: DEPTH.socrates, thickness: 0.6, color: '#c9bea4', shape: 'cloth', relief: 0.3, base: false });
  // the raised arm on its own, as thin as an arm (grown only a little: nothing farther ranks between it and the body)
  const arm = a.relief({ name: 'socrates-arm', outline: grow(T.SOCRATES_ARM, 2), depth: DEPTH.socrates - 0.01, thickness: 0.12, color: '#a37b56', shape: 'rounded', relief: 0.5, base: false });
  socrates.add(arm);
  const near = a.relief({ name: 'mourners-near', outline: grow(T.MOURNERS_NEAR), depth: DEPTH.mournersNear, thickness: 0.7, color: '#6a5a2c', shape: 'cloth', relief: 0.4 });
  // Plato and the man at the door are modelled whole (seated.ts): their reliefs are only the painted skin
  const plato = a.relief({ name: 'plato', outline: grow(T.PLATO), depth: DEPTH.plato, thickness: 0.3, color: '#5c5e60', shape: 'cloth', relief: 0.62 });
  a.relief({ name: 'bedding', outline: grow(T.BEDDING), depth: DEPTH.bedding, thickness: 0.88, color: '#b39a68', shape: 'cloth', relief: 0.35, base: false });
  const far = a.relief({ name: 'mourners-far', outline: grow(T.MOURNERS_FAR), depth: DEPTH.mournersFar, thickness: 0.62, color: '#5c2c1c', shape: 'cloth', relief: 0.4 });
  const doorMan = a.relief({ name: 'door-man', outline: grow(T.DOOR_MAN), depth: DEPTH.doorMan, thickness: 0.26, color: '#4a3a2c', shape: 'cloth', relief: 0.62 });
  const bodies: Array<[string, THREE.Object3D]> = [
    ['socrates', socrates], ['boy', boy], ['plato', plato], ['crito', crito],
    ['door-man', doorMan], ['mourners-near', near], ['mourners-far', far],
  ];
  for (const [n, g] of bodies) sculpt(a, n, g);
  buildPlatoBody(a, plato, DEPTH.plato);
  buildDoorManBody(a, doorMan, DEPTH.doorMan);
  // their footprints as before the reliefs were thinned: the modelled bodies fill them
  a.rectBlock(-2.22, -6.66, -1.0, -6.04);
  a.rectBlock(-1.42, -7.6, -0.87, -7.14);

  // the bed carries Socrates' weight: his reclining leg and lap are over it, so the bed blocks there
  furniture.bed.add(socrates);

  buildBeyondFrame(a, far);

  /* ----- the five measured points, on the objects they name ----- */
  a.mark('finger', socrates, a.pixel(0.690476, 0.310376, DEPTH.socrates));
  a.mark('cup', cup, a.pixel(0.525595, 0.446333, DEPTH.cup - 0.02));
  a.mark('plato', plato, a.pixel(0.27381, 0.491055, DEPTH.plato - 0.16));
  // white linen over Socrates' knee where it lies on the bed
  a.mark('bed', furniture.bed, a.pixel(0.616667, 0.636852, DEPTH.socrates - 0.14));
  // the stone edge of the curved opening: where the painter's ray meets the passage vault
  const ray = new THREE.Raycaster(a.eye.clone(), a.pixel(0.303571, 0.179785, 10).sub(a.eye).normalize(), 0.1, 30);
  room.passage.updateMatrixWorld(true);
  const hit = ray.intersectObject(room.passage, true)[0];
  a.mark('arch', room.passage, hit ? hit.point : a.pixel(0.303571, 0.179785, 8.2));
}

/**
 * The man in red at the right edge raises his arm inside the canvas; his body
 * runs on past the frame. Modelled there (out of the painter's view) so the
 * group does not end on the canvas edge.
 */
function buildBeyondFrame(a: AtelierContext, parent: THREE.Object3D): void {
  const g = new THREE.Group();
  g.name = 'mourners-far:beyond-frame';
  parent.add(g);
  const red = '#7a2e1c';
  const dark = '#3a2418';
  const skin = '#9a7452';
  const x = 3.42;
  const z = -7.08;
  // mantle falling from the shoulders to the floor
  const mantle = new THREE.Mesh(
    new THREE.LatheGeometry(
      [[0, 0], [0.26, 0], [0.27, 0.3], [0.24, 0.7], [0.22, 1.05], [0.2, 1.3], [0.12, 1.42], [0, 1.44]].map(([r, y]) => new THREE.Vector2(r, y)),
      18,
    ),
    a.material(dark),
  );
  mantle.name = 'beyond-frame:mantle';
  mantle.scale.set(1, 1, 0.72);
  mantle.position.set(x, 0, z);
  mantle.castShadow = true;
  g.add(mantle);
  a.ellipsoid('beyond-frame:chiton', [x - 0.04, 1.22, z + 0.05], [0.21, 0.28, 0.15], red, g);
  a.ellipsoid('beyond-frame:head', [x - 0.08, 1.66, z + 0.02], [0.1, 0.12, 0.11], skin, g);
  a.ellipsoid('beyond-frame:hair', [x - 0.07, 1.71, z - 0.01], [0.105, 0.09, 0.105], '#2e2016', g);
  // the raised arm reaching back into the canvas, and the other arm across the chest
  a.limb('beyond-frame:upper-arm', [x - 0.2, 1.42, z + 0.02], [x - 0.33, 1.72, z + 0.06], 0.055, 0.045, red, g);
  a.limb('beyond-frame:forearm', [x - 0.33, 1.72, z + 0.06], [x - 0.36, 2.02, z + 0.08], 0.042, 0.035, skin, g);
  a.limb('beyond-frame:arm', [x + 0.17, 1.4, z + 0.02], [x + 0.05, 1.15, z + 0.17], 0.05, 0.04, red, g);
  a.limb('beyond-frame:hand', [x + 0.05, 1.15, z + 0.17], [x - 0.07, 1.2, z + 0.19], 0.035, 0.03, skin, g);
  // feet under the hem
  for (const s of [-1, 1]) a.ellipsoid('beyond-frame:foot', [x + s * 0.09, 0.03, z + 0.2], [0.05, 0.03, 0.11], skin, g);
  a.block(x, z, 0.3);
}
