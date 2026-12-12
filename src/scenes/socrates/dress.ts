import * as THREE from 'three';
import { Field, merge, robe, roll, sheet, shell, type RobeOptions, type SheetOptions } from './cloth';
import type { BodyAsset, Rig } from './skeleton';

/**
 * Dressing one posed figure: its skinned body, the collision field of that body, and the
 * garments laid on it. A garment names its fabric (local colours, and the painted spot its
 * colour is measured from) and is merged with its rolled hems into one mesh.
 */

export interface Fabric {
  /** lit local colour and the colour of its hollows (sRGB hex) */
  lit: string;
  shade: string;
  /** painted spot (u, v, radius) the local colour is measured from, inside the figure's own region */
  sample?: [number, number, number];
  /** colour of the rolled hem (a woven border), defaults to the cloth */
  border?: string;
}

export interface Garment {
  name: string;
  geo: THREE.BufferGeometry;
  fabric: Fabric;
  cloth: boolean;
  /** a closed hanging tube (robe) wound outward: its inside is the darker face, and it casts
   * its shadow from its far side only */
  closed?: boolean;
}

/** what cloth rests on: floor, bed, the blocks and the step (furniture.ts) */
export function support(x: number, z: number): number {
  if (x > -0.8 && x < 1.3 && z < -5.95 && z > -6.86) return 0.8;
  if (x > 1.33 && x < 1.66 && z < -5.19 && z > -5.76) return 0.58;
  if (x > 0.94 && x < 1.33 && z < -5.19 && z > -5.56) return 0.12;
  if (x > -1.53 && x < -1.06 && z < -6.06 && z > -6.62) return 0.45;
  if (x > 0.42 && x < 0.86 && z < -5.8 && z > -6.2) return 0.13;
  return 0;
}

export type BonePred = (name: string) => boolean;

export const TORSO: BonePred = (n) => /^(root|spine|pelvis|clavicle|neck01)/.test(n);
export const UPPER_ARM: BonePred = (n) => /^(shoulder01|upperarm)/.test(n);
export const FOREARM: BonePred = (n) => /^lowerarm/.test(n);
export const HAND: BonePred = (n) => /^(wrist|metacarpal|finger)/.test(n);
export const THIGH: BonePred = (n) => /^upperleg/.test(n);
export const SHIN: BonePred = (n) => /^lowerleg/.test(n);
export const FOOT: BonePred = (n) => /^foot/.test(n);
export const side = (p: BonePred, s: 'L' | 'R'): BonePred => (n) => p(n) && n.endsWith(`.${s}`);
export const any = (...ps: BonePred[]): BonePred => (n) => ps.some((p) => p(n));

export class Dresser {
  readonly garments: Garment[] = [];
  readonly field: Field;
  readonly nrm: Float32Array;

  constructor(readonly rig: Rig, readonly body: BodyAsset, readonly pos: Float32Array) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(body.index, 1));
    geo.computeVertexNormals();
    this.nrm = (geo.getAttribute('normal') as THREE.BufferAttribute).array as Float32Array;
    geo.dispose();
    this.field = new Field().add(pos, this.nrm);
  }

  /** body weight on bones matching `p` at vertex i */
  w(i: number, p: BonePred): number {
    return this.rig.weight(i, p);
  }

  /** posed body points whose weight on `p` is at least `min` (optionally filtered) */
  points(p: BonePred, min = 0.5, keep?: (v: THREE.Vector3) => boolean): THREE.Vector3[] {
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < this.body.n; i++) {
      if (this.w(i, p) < min) continue;
      const v = new THREE.Vector3().fromArray(this.pos, i * 3);
      if (!keep || keep(v)) out.push(v);
    }
    return out;
  }

  /** posed joint */
  j(name: string): THREE.Vector3 {
    return this.rig.head(name);
  }

  private add(name: string, fabric: Fabric, parts: Array<THREE.BufferGeometry | null>, cloth = true, closed = false): void {
    const geo = merge(parts);
    if (closed && geo.index) {
      // robe grids and hem rolls are built facing in: turned so their front faces are outside
      const ix = geo.index.array as Uint32Array | Uint16Array;
      for (let t = 0; t + 2 < ix.length; t += 3) {
        const k = ix[t + 1];
        ix[t + 1] = ix[t + 2];
        ix[t + 2] = k;
      }
      geo.index.needsUpdate = true;
      geo.computeVertexNormals();
    }
    this.garments.push({ name, geo, fabric, cloth, closed });
  }

  /** a hanging garment over the body region `bones` (see cloth.ts robe) */
  robe(name: string, fabric: Fabric, bones: BonePred, o: Omit<RobeOptions, 'points' | 'field' | 'ground'> & { keep?: (v: THREE.Vector3) => boolean; extra?: THREE.Vector3[]; hemRoll?: number; layer?: boolean }): THREE.BufferGeometry {
    const pts = this.points(bones, 0.5, o.keep).concat(o.extra ?? []);
    const geo = robe({ ...o, points: pts, field: this.field, ground: support });
    if (o.layer) this.layer(geo);
    const hem = geo.userData.hem as THREE.Vector3[];
    const r = o.hemRoll ?? 0.008;
    const parts = [geo, roll(hem, r, true, 0.25)];
    if (o.neckline) parts.push(roll(geo.userData.top as THREE.Vector3[], r * 1.4, true, 0.25));
    const border = fabric.border ? roll(hem.map((p) => p.clone().add(new THREE.Vector3(0, 0.012, 0))), r * 0.8, true, 0.1) : null;
    this.add(name, fabric, parts, true, true);
    if (border) this.add(`${name}:border`, { ...fabric, lit: fabric.border!, shade: fabric.border! }, [border]);
    return geo;
  }

  /**
   * Adds a robe to the collision field, so cloth laid on afterwards (a mantle over a tunic)
   * rests on it instead of passing through to the body. Its normals are turned outward from
   * the axis of each ring, the robe being a closed hanging tube.
   */
  private layer(geo: THREE.BufferGeometry): void {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
    const n = pos.count;
    // ring centres: the mean of the vertices at each height band
    const band = new Map<number, [number, number, number]>();
    for (let i = 0; i < n; i++) {
      const k = Math.round(pos.getY(i) / 0.03);
      const b = band.get(k) ?? [0, 0, 0];
      b[0] += pos.getX(i);
      b[1] += pos.getZ(i);
      b[2] += 1;
      band.set(k, b);
    }
    const out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const b = band.get(Math.round(pos.getY(i) / 0.03))!;
      const ox = pos.getX(i) - b[0] / b[2];
      const oz = pos.getZ(i) - b[1] / b[2];
      const s = nrm.getX(i) * ox + nrm.getZ(i) * oz < 0 ? -1 : 1;
      out[i * 3] = nrm.getX(i) * s;
      out[i * 3 + 1] = nrm.getY(i) * s;
      out[i * 3 + 2] = nrm.getZ(i) * s;
    }
    this.field.add(pos.array, out, (i) => out[i * 3] ** 2 + out[i * 3 + 1] ** 2 + out[i * 3 + 2] ** 2 > 0.25);
  }

  /** a lofted cloth through cross-sections, support first (see cloth.ts sheet) */
  sheet(name: string, fabric: Fabric, o: Omit<SheetOptions, 'field' | 'ground'> & { collide?: boolean; hems?: number[]; hemRoll?: number }): THREE.BufferGeometry {
    const geo = sheet({ ...o, field: o.collide === false ? undefined : this.field, ground: support });
    const edges = geo.userData.edges as THREE.Vector3[][];
    const r = o.hemRoll ?? 0.008;
    const which = o.hems ?? [0, 1, 2];
    const rolls = which.map((k) => roll(edges[k], r, false, 0.25));
    this.add(name, fabric, [geo, ...rolls]);
    if (fabric.border) {
      const b = which.map((k) => roll(edges[k], r * 1.25, false, 0.1));
      this.add(`${name}:border`, { ...fabric, lit: fabric.border, shade: fabric.border }, b);
    }
    return geo;
  }

  /** close cloth over a body region (coverage = weight on `bones`, optionally clipped) */
  shell(name: string, fabric: Fabric, bones: BonePred, offset: number, clip?: (v: THREE.Vector3, i: number) => number, wrinkle = 0.006): THREE.BufferGeometry {
    const v = new THREE.Vector3();
    const geo = shell({
      pos: this.pos,
      nrm: this.nrm,
      index: this.body.index,
      triangles: this.body.headStart,
      cover: (i) => {
        const w = this.w(i, bones);
        if (w < 0.5 || !clip) return w;
        v.fromArray(this.pos, i * 3);
        return Math.min(w, clip(v, i));
      },
      offset,
      wrinkle,
    });
    const loops = (geo.userData.loops as THREE.Vector3[][]).map((l) => roll(l, 0.006, true, 0.3));
    this.add(name, fabric, [geo, ...loops]);
    return geo;
  }
}
