import * as THREE from 'three';
import type { Painter } from './painter';
import { envMaterial } from './shaders';

export interface Shell {
  group: THREE.Group;
  /** meshes that should show cast shadows (floor near the walk area) */
  shadowCatchers: THREE.Mesh[];
}

/** Ring radii for a polar terrain: fine near the painter, geometric beyond. */
export function ringRadii(R: number): number[] {
  const radii = [0];
  let r = 0;
  while (r < R) {
    r += Math.max(0.3, r * 0.055);
    radii.push(Math.min(r, R));
  }
  if (radii[radii.length - 1] !== R) radii.push(R);
  return radii;
}

const SEGMENTS = 160;

function polarDisc(radii: number[], count: number, surface: (x: number, z: number) => number): THREE.BufferGeometry {
  const pos: number[] = [0, surface(0, 0), 0];
  const idx: number[] = [];
  for (let i = 1; i < count; i++) {
    const r = radii[i];
    for (let j = 0; j < SEGMENTS; j++) {
      const a = (j / SEGMENTS) * Math.PI * 2;
      const x = r * Math.sin(a);
      const z = -r * Math.cos(a);
      pos.push(x, surface(x, z), z);
    }
  }
  for (let j = 0; j < SEGMENTS; j++) idx.push(0, 1 + j, 1 + ((j + 1) % SEGMENTS));
  for (let i = 1; i + 1 < count; i++) {
    const a0 = 1 + (i - 1) * SEGMENTS;
    const b0 = a0 + SEGMENTS;
    for (let j = 0; j < SEGMENTS; j++) {
      const j1 = (j + 1) % SEGMENTS;
      idx.push(a0 + j, b0 + j, a0 + j1, a0 + j1, b0 + j, b0 + j1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/**
 * Outdoor/canopy shell: a polar terrain out to radius R whose rim lies exactly
 * on the painted horizon line, and a far wall + dome rising from that same rim,
 * so ground paint and distant paint meet without a seam from any standpoint.
 */
export function buildOutdoorShell(
  painter: Painter,
  R: number,
  surface: (x: number, z: number) => number,
  uniforms: Record<string, THREE.IUniform>,
  shadowRadius: number,
  landscape?: string,
): Shell {
  const group = new THREE.Group();
  group.name = 'atelier:environment';
  const ground = envMaterial(uniforms, 0, landscape);
  const far = envMaterial(uniforms, 1, landscape);

  const radii = ringRadii(R);
  const terrain = new THREE.Mesh(polarDisc(radii, radii.length, surface), ground);
  terrain.name = 'atelier:terrain';
  terrain.receiveShadow = false;
  group.add(terrain);

  let k = radii.findIndex((r) => r >= shadowRadius);
  if (k < 0) k = radii.length - 1;
  const catcher = new THREE.Mesh(
    polarDisc(radii, k + 1, surface),
    new THREE.ShadowMaterial({ opacity: 0.34, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  );
  catcher.name = 'atelier:ground-shadow';
  catcher.renderOrder = 2;
  catcher.receiveShadow = true;
  group.add(catcher);

  // far wall from the rim up past the top of the frame, then a dome to the zenith
  const topElev = Math.min(
    60 * (Math.PI / 180),
    Math.max(20 * (Math.PI / 180), Math.max(painter.rowElevation(0, 0), painter.rowElevation(0, painter.halfH)) + 0.14),
  );
  const yTop = painter.eye.y + R * Math.tan(topElev);
  const capH = R * 0.35;
  const rows: Array<(x: number, z: number, a: number) => [number, number, number]> = [];
  const wallRows = 14;
  for (let i = 0; i <= wallRows; i++) {
    const t = Math.pow(i / wallRows, 1.6);
    rows.push((x, z) => {
      const yb = surface(x, z);
      return [x, yb + (yTop - yb) * t, z];
    });
  }
  const capRows = 10;
  for (let i = 1; i <= capRows; i++) {
    const phi = (i / capRows) * (Math.PI / 2);
    rows.push((x, z) => {
      const c = Math.cos(phi);
      return [x * c, yTop + capH * Math.sin(phi), z * c];
    });
  }
  const pos: number[] = [];
  for (const row of rows) {
    for (let j = 0; j < SEGMENTS; j++) {
      const a = (j / SEGMENTS) * Math.PI * 2;
      pos.push(...row(R * Math.sin(a), -R * Math.cos(a), a));
    }
  }
  const idx: number[] = [];
  for (let i = 0; i + 1 < rows.length; i++) {
    for (let j = 0; j < SEGMENTS; j++) {
      const j1 = (j + 1) % SEGMENTS;
      const a = i * SEGMENTS + j;
      const b = i * SEGMENTS + j1;
      idx.push(a, b, a + SEGMENTS, b, b + SEGMENTS, a + SEGMENTS);
    }
  }
  const shellGeo = new THREE.BufferGeometry();
  shellGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  shellGeo.setIndex(idx);
  shellGeo.computeBoundingSphere();
  const shell = new THREE.Mesh(shellGeo, far);
  shell.name = 'atelier:far-field';
  group.add(shell);

  return { group, shadowCatchers: [catcher] };
}

export interface Room {
  halfWidth: number;
  back: number;
  front: number;
  floorY: number;
  ceiling: number;
}

/**
 * Interior shell: real floor (painter-projected, following height(x, z)),
 * four walls and a ceiling, all carrying the cleaned original where the
 * painter saw them and continuing it everywhere else.
 */
export function buildRoom(
  room: Room,
  surface: (x: number, z: number) => number,
  uniforms: Record<string, THREE.IUniform>,
): Shell {
  const group = new THREE.Group();
  group.name = 'atelier:room';
  const ground = envMaterial(uniforms, 0);
  const walls = envMaterial(uniforms, 1);
  const { halfWidth: hw, back, front, floorY, ceiling } = room;
  const W = 2 * hw;
  const D = back + front;
  const nx = Math.min(140, Math.max(8, Math.ceil(W / 0.25)));
  const nz = Math.min(160, Math.max(8, Math.ceil(D / 0.25)));
  const floorGeo = new THREE.PlaneGeometry(W, D, nx, nz);
  floorGeo.rotateX(-Math.PI / 2);
  floorGeo.translate(0, 0, (front - back) / 2);
  const p = floorGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setY(i, surface(p.getX(i), p.getZ(i)));
  floorGeo.computeVertexNormals();
  floorGeo.computeBoundingSphere();
  const floor = new THREE.Mesh(floorGeo, ground);
  floor.name = 'atelier:floor';
  group.add(floor);
  const catcher = new THREE.Mesh(
    floorGeo,
    new THREE.ShadowMaterial({ opacity: 0.3, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  );
  catcher.name = 'atelier:floor-shadow';
  catcher.renderOrder = 2;
  catcher.receiveShadow = true;
  group.add(catcher);

  const H = ceiling - floorY;
  const base = floorY - 0.6; // walls run below the floor so uneven floors never open a gap
  const Hw = ceiling - base;
  const plane = (name: string, w: number, h: number, sx: number, sy: number): THREE.Mesh => {
    const g = new THREE.PlaneGeometry(w, h, sx, sy);
    const m = new THREE.Mesh(g, walls);
    m.name = name;
    group.add(m);
    return m;
  };
  const backWall = plane('atelier:back-wall', W, Hw, 8, 8);
  backWall.position.set(0, base + Hw / 2, -back);
  const frontWall = plane('atelier:front-wall', W, Hw, 4, 4);
  frontWall.position.set(0, base + Hw / 2, front);
  frontWall.rotation.y = Math.PI;
  const left = plane('atelier:left-wall', D, Hw, 8, 4);
  left.position.set(-hw, base + Hw / 2, (front - back) / 2);
  left.rotation.y = Math.PI / 2;
  const right = plane('atelier:right-wall', D, Hw, 8, 4);
  right.position.set(hw, base + Hw / 2, (front - back) / 2);
  right.rotation.y = -Math.PI / 2;
  const ceil = plane('atelier:ceiling', W, D, 8, 8);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, ceiling, (front - back) / 2);
  void H;
  return { group, shadowCatchers: [catcher] };
}
