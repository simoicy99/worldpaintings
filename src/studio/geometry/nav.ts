/**
 * Walking in a studio world: a circular area on flat ground with an occupancy
 * grid filled from the reconstructed geometry (what stands between ankle and
 * head height blocks; what is overhead does not).
 */

const BODY = 0.3;

export class NavGrid {
  readonly cell = 0.2;
  readonly size: number;
  private readonly blocked: Uint8Array;
  private reach: Uint8Array | null = null;
  private readonly x0: number;
  private readonly z0: number;
  reachableArea = 0;

  constructor(
    readonly cx: number,
    readonly cz: number,
    readonly radius: number,
  ) {
    this.size = Math.ceil((radius * 2) / this.cell) + 2;
    this.blocked = new Uint8Array(this.size * this.size);
    this.x0 = cx - (this.size * this.cell) / 2;
    this.z0 = cz - (this.size * this.cell) / 2;
  }

  private index(x: number, z: number): number {
    const i = Math.floor((x - this.x0) / this.cell);
    const j = Math.floor((z - this.z0) / this.cell);
    if (i < 0 || j < 0 || i >= this.size || j >= this.size) return -1;
    return j * this.size + i;
  }

  /** Marks a disc of the given radius (the body radius is added) as not walkable. */
  occupy(x: number, z: number, radius: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const r = Math.max(0, radius) + BODY;
    const i0 = Math.floor((x - r - this.x0) / this.cell);
    const i1 = Math.floor((x + r - this.x0) / this.cell);
    const j0 = Math.floor((z - r - this.z0) / this.cell);
    const j1 = Math.floor((z + r - this.z0) / this.cell);
    if (i1 < 0 || j1 < 0 || i0 >= this.size || j0 >= this.size) return;
    for (let j = Math.max(0, j0); j <= Math.min(this.size - 1, j1); j += 1) {
      const pz = this.z0 + (j + 0.5) * this.cell - z;
      for (let i = Math.max(0, i0); i <= Math.min(this.size - 1, i1); i += 1) {
        const px = this.x0 + (i + 0.5) * this.cell - x;
        if (px * px + pz * pz <= r * r) this.blocked[j * this.size + i] = 1;
      }
    }
  }

  /** Frees a disc (the starting spot must always be standable). */
  clear(x: number, z: number, radius: number): void {
    const i0 = Math.floor((x - radius - this.x0) / this.cell);
    const i1 = Math.floor((x + radius - this.x0) / this.cell);
    const j0 = Math.floor((z - radius - this.z0) / this.cell);
    const j1 = Math.floor((z + radius - this.z0) / this.cell);
    for (let j = Math.max(0, j0); j <= Math.min(this.size - 1, j1); j += 1) {
      const pz = this.z0 + (j + 0.5) * this.cell - z;
      for (let i = Math.max(0, i0); i <= Math.min(this.size - 1, i1); i += 1) {
        const px = this.x0 + (i + 0.5) * this.cell - x;
        if (px * px + pz * pz <= radius * radius) this.blocked[j * this.size + i] = 0;
      }
    }
  }

  inside(x: number, z: number): boolean {
    const dx = x - this.cx;
    const dz = z - this.cz;
    return dx * dx + dz * dz <= this.radius * this.radius;
  }

  canStand(x: number, z: number): boolean {
    if (!this.inside(x, z)) return false;
    const i = this.index(x, z);
    return i >= 0 && this.blocked[i] === 0;
  }

  /** Flood from the start; afterwards `reachable` answers whether a spot can be walked to. */
  settle(startX: number, startZ: number): void {
    const reach = new Uint8Array(this.blocked.length);
    const start = this.index(startX, startZ);
    this.reach = reach;
    this.reachableArea = 0;
    if (start < 0) return;
    const stack = [start];
    reach[start] = 1;
    let count = 0;
    const n = this.size;
    while (stack.length > 0) {
      const k = stack.pop() as number;
      count += 1;
      const i = k % n;
      const j = (k - i) / n;
      const tryCell = (ii: number, jj: number): void => {
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) return;
        const kk = jj * n + ii;
        if (reach[kk] || this.blocked[kk]) return;
        if (!this.inside(this.x0 + (ii + 0.5) * this.cell, this.z0 + (jj + 0.5) * this.cell)) return;
        reach[kk] = 1;
        stack.push(kk);
      };
      tryCell(i - 1, j);
      tryCell(i + 1, j);
      tryCell(i, j - 1);
      tryCell(i, j + 1);
    }
    this.reachableArea = count * this.cell * this.cell;
  }

  reachable(x: number, z: number): boolean {
    const i = this.index(x, z);
    return i >= 0 && this.reach !== null && this.reach[i] === 1;
  }

  /** Every point on the straight segment can be stood on (checked every 10 cm). */
  clearLine(x0: number, z0: number, x1: number, z1: number): boolean {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.1));
    for (let k = 0; k <= steps; k += 1) {
      const t = k / steps;
      if (!this.canStand(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) return false;
    }
    return true;
  }

  /**
   * Nearest reachable spot with a little clearance, searching outwards up to
   * `within` metres; with `from`, only spots in plain sight on foot from there.
   */
  nearestReachable(x: number, z: number, within: number, from?: [number, number]): [number, number] | null {
    const ok = (px: number, pz: number): boolean =>
      this.reachable(px, pz) &&
      this.reachable(px + 0.25, pz) &&
      this.reachable(px - 0.25, pz) &&
      this.reachable(px, pz + 0.25) &&
      this.reachable(px, pz - 0.25) &&
      (!from || this.clearLine(from[0], from[1], px, pz));
    if (ok(x, z)) return [x, z];
    for (let r = this.cell * 2; r <= within; r += this.cell * 2) {
      const steps = Math.max(8, Math.round((2 * Math.PI * r) / (this.cell * 2)));
      for (let k = 0; k < steps; k += 1) {
        const a = (k / steps) * Math.PI * 2;
        const px = x + Math.sin(a) * r;
        const pz = z + Math.cos(a) * r;
        if (ok(px, pz)) return [px, pz];
      }
    }
    return null;
  }
}
