import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { IRON, glassMaterial } from './furniture';
import { behindRail } from './hall';
import { buildGroup } from './company';
import { band, hash, lathe, paintedSolid, type UV, type V3 } from './paint';
import { RD, TABLE, railWorld } from './plan';
import * as T from './traces';

const arr = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];

const TROUSERS = '#1e1712';

/*
 * The table group and May Milton are solid sculpted figures carrying the paint where the painter saw
 * them (company.ts, figure.ts). The four standing far back on the dance floor stay reliefs cut on their
 * traced contours, modelled behind their painted plane (head, hat, back, skirt or legs) so that from
 * the side they still have a body; every modelled part is set behind the plane and inside the contour.
 */

interface HatSpec {
  left: number;
  right: number;
  top: number;
  brim: number;
  brimL: number;
  brimR: number;
}

/** A silk top hat standing where the painted one is: crown, band and curled brim. */
function topHat(a: AtelierContext, name: string, h: HatSpec, depth: number, parent: THREE.Object3D): THREE.Mesh {
  const u = (h.left + h.right) / 2;
  const base = a.pixel(u, h.brim, depth);
  const top = a.pixel(u, h.top, depth);
  const r = Math.abs(a.pixel(h.right, (h.top + h.brim) / 2, depth).x - a.pixel(h.left, (h.top + h.brim) / 2, depth).x) / 2;
  const rb = Math.abs(a.pixel(h.brimR, h.brim, depth).x - a.pixel(h.brimL, h.brim, depth).x) / 2;
  // set back by its radius so the crown's front is the painted plane
  const back = new THREE.Vector3(base.x - a.eye.x, 0, base.z - a.eye.z).normalize().multiplyScalar(r * 0.9);
  const bx = base.x + back.x;
  const bz = base.z + back.z;
  const crown = a.limb(`${name}:crown`, [bx, base.y, bz], [bx, top.y - 0.005, bz], r * 0.9, r * 0.96, '#141110', parent);
  a.limb(`${name}:band`, [bx, base.y + 0.004, bz], [bx, base.y + 0.035, bz], r * 0.93, r * 0.94, '#0a0908', parent);
  a.ellipsoid(`${name}:brim`, [bx, base.y + 0.006, bz], [rb * 0.92, 0.011, rb * 0.92], '#121010', parent);
  return crown;
}

/** Point behind the painted plane: the painted point pushed `d` metres further along the painter's line. */
function behind(a: AtelierContext, p: THREE.Vector3, d: number): THREE.Vector3 {
  const away = new THREE.Vector3(p.x - a.eye.x, 0, p.z - a.eye.z).normalize();
  return p.clone().addScaledVector(away, d);
}

/** A long skirt from the waist to the floor, set back by its hem radius so the painter never sees it. */
function skirt(a: AtelierContext, name: string, waist: THREE.Vector3, rTop: number, rHem: number, color: string, parent: THREE.Object3D): void {
  const hem = behind(a, new THREE.Vector3(waist.x, 0.02, waist.z), rHem * 1.25);
  const top = behind(a, waist, rTop * 1.2);
  a.limb(`${name}:skirt`, [hem.x, 0.02, hem.z], [top.x, waist.y, top.z], rHem, rTop, color, parent);
}

/** A round chair seat (cane in a bentwood rim) whose painter-facing faces carry the paint. */
function paintedDisc(a: AtelierContext, name: string, c: THREE.Vector3, r: number, h: number, color: string, parent: THREE.Object3D, occluded?: (p: THREE.Vector3) => boolean): void {
  const g = new THREE.CylinderGeometry(r, r * 0.96, h, 48, 2, true);
  // subdivide the top into rings so the projection stays true across it
  const pos: number[] = [];
  const rings = 8;
  const seg = 48;
  const at = (k: number, j: number, y: number): V3 => {
    const rr = (r * k) / rings;
    const t = (j / seg) * Math.PI * 2;
    return [c.x + Math.cos(t) * rr, y, c.z + Math.sin(t) * rr];
  };
  for (const y of [c.y + h / 2, c.y - h / 2]) {
    for (let k = 0; k < rings; k++) {
      for (let j = 0; j < seg; j++) pos.push(...at(k, j, y), ...at(k + 1, j + 1, y), ...at(k + 1, j, y), ...at(k, j, y), ...at(k, j + 1, y), ...at(k + 1, j + 1, y));
    }
  }
  g.translate(c.x, c.y, c.z);
  const side = g.toNonIndexed();
  const all = new Float32Array([...(side.getAttribute('position').array as Float32Array), ...pos]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(all, 3));
  g.dispose();
  side.dispose();
  paintedSolid(a, name, geo, { color, inside: () => c.clone(), occluded }, parent);
}

export async function buildPeople(a: AtelierContext): Promise<void> {
  const studio = await buildGroup(a);
  const P = (u: number, v: number, d: number) => a.pixel(u, v, d);
  const asp = a.size.aspect;

  /* ----- the empty bentwood chair: its bows traced from the canvas, the seat coming toward the rail ----- */
  const chair = a.relief({ name: 'chair:outer-bow', outline: band(T.CHAIR_OUTER, 0.0048, asp), depth: 1.61, thickness: 0.03, color: '#8a6416', shape: 'rounded', relief: 0.5, base: false });
  a.relief({ name: 'chair:inner-loop', outline: band(T.CHAIR_INNER, 0.0042, asp), depth: 1.62, thickness: 0.026, color: '#8a6416', shape: 'rounded', relief: 0.5, base: false });
  {
    const wood = a.material('#5d3b0c');
    const back = P(0.578, 0.83, 1.61);
    const seat = new THREE.Vector3(back.x, 0.45, back.z + 0.19);
    // the seat is inside the frame: from the eye it carries the painted floor and skirts it hides
    paintedDisc(a, 'chair:seat', seat, 0.19, 0.035, '#8c6a33', chair);
    for (const sx of [-1, 1]) a.limb('chair:front-leg', [seat.x + sx * 0.12, 0.45, seat.z + 0.12], [seat.x + sx * 0.16, 0, seat.z + 0.18], 0.016, 0.013, '#5d3b0c', chair);
    const lf = P(0.482, 0.85, 1.61);
    a.limb('chair:back-leg', [lf.x, lf.y, lf.z], [lf.x - 0.01, 0, lf.z - 0.04], 0.016, 0.013, '#5d3b0c', chair);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.009, 6, 30), wood);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(seat.x, 0.2, seat.z + 0.02);
    chair.add(ring);
    a.block(seat.x, seat.z - 0.05, 0.23);
  }

  /* ----- the table group and May Milton are solid figures (company.ts) ----- */

  /* ----- standing behind: La Goulue, the woman in black, the cousin and Lautrec ----- */
  const goulue = a.relief({ name: 'la-goulue', outline: T.GOULUE, depth: 5.5, thickness: 0.3, color: '#5e4a50', shape: 'cloth', relief: 0.6 });
  {
    for (const [i, arm] of T.GOULUE_ARMS.entries()) {
      const [sh, el, hd] = arm.map(([u, v]) => behind(a, P(u, v, 5.5), 0.05));
      a.limb(`la-goulue:upper-arm-${i}`, arr(sh), arr(el), 0.04, 0.034, '#7a5e66', goulue);
      a.limb(`la-goulue:forearm-${i}`, arr(el), arr(hd), 0.032, 0.026, '#7a5e66', goulue);
    }
    const hair = behind(a, P(0.65, 0.1, 5.5), 0.08);
    a.ellipsoid('la-goulue:head', [hair.x, hair.y, hair.z], [0.08, 0.095, 0.085], '#c08a3a', goulue);
    const back = behind(a, P(0.66, 0.2, 5.5), 0.12);
    a.ellipsoid('la-goulue:back', [back.x, back.y, back.z], [0.17, 0.2, 0.12], '#8a7070', goulue);
    const waist = P(0.67, 0.3, 5.5);
    skirt(a, 'la-goulue', new THREE.Vector3(waist.x, 0.95, waist.z), 0.16, 0.42, '#6a5458', goulue);
  }
  a.mark('dancer', goulue, P(0.654167, 0.134196, 5.5 - 0.1));

  const black = a.relief({ name: 'woman-in-black', outline: T.BLACK_WOMAN, depth: 4.4, thickness: 0.32, color: '#2c241a', shape: 'cloth', relief: 0.6 });
  {
    const sh = behind(a, P(0.79, 0.17, 4.4), 0.06);
    const el = behind(a, P(0.81, 0.235, 4.4), 0.06);
    const hip = behind(a, P(0.78, 0.27, 4.4), 0.06);
    a.limb('woman-in-black:upper-arm', arr(sh), arr(el), 0.045, 0.038, '#231c14', black);
    a.limb('woman-in-black:forearm', arr(el), arr(hip), 0.036, 0.03, '#231c14', black);
    const head = behind(a, P(0.757, 0.11, 4.4), 0.08);
    a.ellipsoid('woman-in-black:head', [head.x, head.y, head.z], [0.075, 0.09, 0.085], '#6a4a2a', black);
    const back = behind(a, P(0.77, 0.22, 4.4), 0.12);
    a.ellipsoid('woman-in-black:back', [back.x, back.y, back.z], [0.16, 0.22, 0.12], '#231c14', black);
    skirt(a, 'woman-in-black', new THREE.Vector3(back.x + 0.04, 0.95, back.z - 0.12), 0.13, 0.3, '#2a2219', black);
  }

  const tall = a.relief({ name: 'tall-cousin', outline: T.TALL_MAN, depth: 5.8, thickness: 0.28, color: '#1b1612', shape: 'rounded', relief: 0.65 });
  topHat(a, 'tall-cousin:hat', T.TALL_HAT, 5.8, tall);
  {
    const c = behind(a, P(0.418, 0.115, 5.8), 0.08);
    a.ellipsoid('tall-cousin:skull', [c.x, c.y, c.z], [0.08, 0.1, 0.09], '#2a1d14', tall);
    const sh = behind(a, P(0.44, 0.17, 5.8), 0.12);
    a.ellipsoid('tall-cousin:back', [sh.x, sh.y - 0.1, sh.z], [0.17, 0.28, 0.12], '#1b1612', tall);
    const hip = behind(a, P(0.445, 0.29, 5.8), 0.08);
    for (const k of [-1, 1]) a.limb('tall-cousin:leg', [hip.x + k * 0.09, hip.y, hip.z], [hip.x + k * 0.11, 0.05, hip.z + 0.05], 0.07, 0.05, TROUSERS, tall);
  }
  const lautrec = a.relief({ name: 'lautrec', outline: T.LAUTREC, depth: 5.6, thickness: 0.28, color: '#3a2a1c', shape: 'rounded', relief: 0.65 });
  {
    const b = behind(a, P(0.468, 0.17, 5.6), 0.08);
    a.ellipsoid('lautrec:bowler', [b.x, b.y, b.z], [0.08, 0.055, 0.085], '#15110d', lautrec);
    a.ellipsoid('lautrec:brim', [b.x, b.y - 0.035, b.z], [0.115, 0.01, 0.115], '#15110d', lautrec);
    const sh = behind(a, P(0.478, 0.25, 5.6), 0.16);
    a.ellipsoid('lautrec:back', [sh.x, sh.y, sh.z], [0.16, 0.2, 0.12], '#3a2a1c', lautrec);
    const hip = behind(a, P(0.48, 0.3, 5.6), 0.14);
    for (const k of [-1, 1]) a.limb('lautrec:leg', [hip.x + k * 0.08, hip.y, hip.z], [hip.x + k * 0.1, 0.05, hip.z + 0.04], 0.07, 0.05, TROUSERS, lautrec);
  }

  /* ----- red plush settee in the far corner, and the chair behind the rail at the left ----- */
  const settee = a.relief({ name: 'settee', outline: T.SETTEE, depth: 7.1, thickness: 0.5, color: '#4a2214', shape: 'hard', relief: 0.3 });
  {
    // we see the back of the settee: its seat lies on the far side, behind the painted back
    const s = a.fromGround(0.095, 0.364);
    a.box('settee:seat', [s.x, 0.22, s.z - 0.6], [0.78, 0.44, 0.55], '#4a2214', settee);
  }
  const leftChair = a.relief({ name: 'left-chair', outline: band(T.LEFT_CHAIR, 0.0042, asp), depth: 3.3, thickness: 0.028, color: '#8a6416', shape: 'rounded', relief: 0.5, base: false });
  {
    // it faces the painter: its seat comes forward and sinks below the rail's sight line
    const b = P(0.08, 0.55, 3.3);
    const seat = new THREE.Vector3(b.x + 0.03, 0.44, b.z + 0.36);
    paintedDisc(a, 'left-chair:seat', seat, 0.17, 0.03, '#8c6a33', leftChair, (p) => behindRail(a, p));
    for (const sx of [-1, 1]) {
      a.limb('left-chair:front-leg', [seat.x + sx * 0.11, 0.44, seat.z + 0.11], [seat.x + sx * 0.15, 0, seat.z + 0.16], 0.015, 0.012, '#6a4410', leftChair);
      const f = P(sx < 0 ? 0.098 : 0.11, 0.55, 3.3);
      a.limb('left-chair:back-leg', [f.x, f.y, f.z], [f.x, 0, f.z - 0.04], 0.015, 0.012, '#6a4410', leftChair);
    }
    a.block(seat.x, seat.z - 0.15, 0.25);
  }

  buildTable(a);
  // last: the figures' paint needs everything that can stand in front of them (rail, chair, table)
  studio.finish();
}

/* ------------------------------------------------------------------ the table, its cloth, carafe and glass */

/** White cloth over the table: flat top, then a skirt that falls in soft folds on all four sides. */
function clothGeometry(s0: number, s1: number, o0: number, o1: number, top: number, drop: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const P = (s: number, o: number, y: number): V3 => {
    const [x, z] = railWorld(s, o);
    return [x, y, z];
  };
  const quad = (p: V3, q: V3, r: V3, w: V3) => pos.push(...p, ...q, ...r, ...p, ...r, ...w);
  const ns = 24;
  const no = 24;
  // top (subdivided for the projected paint)
  for (let i = 0; i < ns; i++) {
    for (let j = 0; j < no; j++) {
      const sa = s0 + ((s1 - s0) * i) / ns;
      const sb = s0 + ((s1 - s0) * (i + 1)) / ns;
      const oa = o0 + ((o1 - o0) * j) / no;
      const ob = o0 + ((o1 - o0) * (j + 1)) / no;
      quad(P(sa, oa, top), P(sa, ob, top), P(sb, ob, top), P(sb, oa, top));
    }
  }
  // perimeter, walked once around; each side hangs in folds and flares a little at the hem
  const ring: Array<[number, number, number, number]> = []; // s, o, outward s, outward o
  const n = 40;
  for (let i = 0; i < n; i++) ring.push([s0 + ((s1 - s0) * i) / n, o0, 0, -1]);
  for (let i = 0; i < n; i++) ring.push([s1, o0 + ((o1 - o0) * i) / n, 1, 0]);
  for (let i = 0; i < n; i++) ring.push([s1 - ((s1 - s0) * i) / n, o1, 0, 1]);
  for (let i = 0; i < n; i++) ring.push([s0, o1 - ((o1 - o0) * i) / n, -1, 0]);
  const rows = 6;
  const pt = (k: number, r: number): V3 => {
    const [s, o, ds, dobj] = ring[k % ring.length];
    const t = r / rows;
    const wave = Math.sin(k * 0.9) * 0.012 + Math.sin(k * 0.37 + 1.3) * 0.008;
    const flare = (0.006 + Math.max(0, wave)) * t * t + 0.004 * t;
    const len = drop * (1 + 0.12 * Math.sin(k * 0.53 + 0.4)) * (0.97 + 0.03 * hash(k));
    return P(s + ds * flare, o + dobj * flare, top - len * t);
  };
  for (let k = 0; k < ring.length; k++) {
    for (let r = 0; r < rows; r++) quad(pt(k, r), pt(k + 1, r), pt(k + 1, r + 1), pt(k, r + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

function buildTable(a: AtelierContext): void {
  const g = a.group('table');
  const { s0, s1, o0, o1, top } = TABLE;
  const hang = 0.03;
  const [cx, cz] = railWorld((s0 + s1) / 2, (o0 + o1) / 2);
  const centre = new THREE.Vector3(cx, top - 0.12, cz);
  const clothMat = a.material('#c4b89c');
  clothMat.side = THREE.DoubleSide;
  paintedSolid(a, 'table:cloth', clothGeometry(s0 - hang, s1 + hang, o0 - hang, o1 + hang, top + 0.015, 0.25), {
    color: '#c4b89c',
    material: clothMat,
    inside: () => centre,
    occluded: (p) => behindRail(a, p),
  }, g);
  // marble top under the cloth, iron pedestal and feet
  const yaw = Math.atan2(-RD[1], RD[0]);
  const slab = a.box('table:marble', [cx, top - 0.005, cz], [s1 - s0, 0.03, o1 - o0], '#bdb5a2', g);
  slab.rotation.y = yaw;
  a.limb('table:pedestal', [cx, 0.05, cz], [cx, top - 0.03, cz], 0.04, 0.03, IRON, g);
  for (let k = 0; k < 4; k++) {
    const t = (k / 4) * Math.PI * 2 + 0.3;
    a.limb('table:foot', [cx, 0.07, cz], [cx + Math.cos(t) * 0.26, 0.015, cz + Math.sin(t) * 0.26], 0.028, 0.015, IRON, g);
  }
  for (const [s, o] of [[0.25, 0.25], [0.25, 0.75], [0.75, 0.25], [0.75, 0.75], [0.5, 0.5]]) {
    const [x, z] = railWorld(s0 + (s1 - s0) * s, o0 + (o1 - o0) * o);
    a.block(x, z, 0.16);
  }
  a.erase([[0.142, 0.565], [0.2, 0.52], [0.26, 0.5], [0.312, 0.494], [0.334, 0.52], [0.332, 0.6], [0.322, 0.66], [0.29, 0.678], [0.24, 0.66]], 5);

  /* carafe and glass: axis, base and rim read off the canvas; their lit fronts are the painted glass */
  const onCloth = (u: number, v: number): THREE.Vector3 => {
    const e = a.eye;
    const d = a.pixel(u, v, 1).sub(e);
    return e.clone().addScaledVector(d, (top + 0.015 - e.y) / d.y);
  };
  const heightAt = (base: THREE.Vector3, v: number): number => {
    let lo = 0;
    let hi = 0.6;
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2;
      const q = a.project(new THREE.Vector3(base.x, base.y + m, base.z));
      if (q && q.v > v) lo = m;
      else hi = m;
    }
    return (lo + hi) / 2;
  };
  const widthAt = (p: THREE.Vector3, du: number): number => {
    const q = a.project(p)!;
    return a.pixel(q.u + du, q.v, -p.z).distanceTo(a.pixel(q.u - du, q.v, -p.z)) / 2;
  };
  const vessel = (name: string, u: number, vBase: number, vRim: number, half: number, shape: (rb: number, H: number) => Array<[number, number]>) => {
    const base = onCloth(u, vBase);
    const r0 = widthAt(base, half);
    base.add(new THREE.Vector3(base.x - a.eye.x, 0, base.z - a.eye.z).normalize().multiplyScalar(r0 * 0.5));
    const H = heightAt(base, vRim);
    const rb = widthAt(base, half);
    const grp = paintedSolid(a, name, lathe(shape(rb, H), base, 32), {
      color: '#a9bdae',
      material: glassMaterial(a),
      inside: (m) => new THREE.Vector3(base.x, m.y, base.z),
      castShadow: false,
    }, g);
    return { base, H, rb, grp };
  };
  const c = T.CARAFE;
  const carafe = vessel('table:carafe', c.u, c.base, c.rim, c.body, (rb, H) => {
    const rn = rb * (c.neck / c.body);
    return [[0.0, 0], [rb * 0.92, 0], [rb, H * 0.04], [rb, H * 0.46], [rb * 0.9, H * 0.58], [rb * 0.6, H * 0.68], [rn, H * 0.78], [rn, H * 0.94], [rn * 1.2, H], [0.0, H]];
  });
  const water = new THREE.Mesh(lathe([[0, 0.004], [carafe.rb * 0.9, 0.006], [carafe.rb * 0.9, carafe.H * 0.42], [0, carafe.H * 0.42]], carafe.base, 24), glassMaterial(a));
  carafe.grp.add(water);
  a.mark('table', carafe.grp, a.pixel(0.247024, 0.587193, -carafe.base.z - carafe.rb * 0.85));
  const gl = T.GLASS;
  const glass = vessel('table:glass', gl.u, gl.base, gl.rim, gl.half, (r, H) => [[0, 0], [r * 0.8, 0], [r * 0.85, H * 0.08], [r, H]]);
  const tip = a.pixel(gl.strawTop[0], gl.strawTop[1], -glass.base.z);
  a.limb('table:straw', [glass.base.x, glass.base.y + glass.H * 0.3, glass.base.z], arr(tip), 0.003, 0.003, '#d8cfa8', g);
  a.limb('table:straw', [glass.base.x + 0.004, glass.base.y + glass.H * 0.3, glass.base.z], [tip.x + 0.012, tip.y - 0.01, tip.z], 0.0025, 0.0025, '#d8cfa8', g);
}

export type { UV };
