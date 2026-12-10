// Replays the capture routes against layout.ts with the viewer's own stepping rule and dumps
// the as-built plan for overhead.py.  node src/scenes/giverny/tools/sim.mjs > /tmp/gv/plan.json
import { readFileSync } from 'node:fs';
import * as L from '../layout.ts';
const plan = JSON.parse(readFileSync(new URL('../../../../tools/capture/giverny.json', import.meta.url)));
const SPEED = 2.7, TURN = Math.PI / 2, STEP = 0.05;
function run(route, dt, jitter) {
  let x = 0, z = 0, yaw = 0; const trail = [[x, z]]; let blocked = 0;
  for (const s of route.steps) {
    if (!s.hold) continue;
    let t = s.ms / 1000 + jitter;
    while (t > 1e-9) {
      const h = Math.min(dt, t); t -= h;
      let f = 0, st = 0;
      for (const k of s.hold) { if (k === 'KeyW') f += 1; if (k === 'KeyS') f -= 1; if (k === 'KeyD') st += 1; if (k === 'KeyA') st -= 1; if (k === 'KeyQ') yaw += TURN * h; if (k === 'KeyE') yaw -= TURN * h; }
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      const dx = (-sin * f + cos * st) * SPEED * h, dz = (-cos * f - sin * st) * SPEED * h;
      const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / STEP));
      for (let i = 0; i < n; i += 1) {
        const sx = dx / n, sz = dz / n;
        if (L.canStand(x + sx, z + sz)) { x += sx; z += sz; }
        else if (sx !== 0 && L.canStand(x + sx, z)) { x += sx; blocked += 1; }
        else if (sz !== 0 && L.canStand(x, z + sz)) { z += sz; blocked += 1; }
        else { blocked += 1; break; }
      }
      trail.push([x, z]);
    }
  }
  return { x, z, yaw: (yaw * 180) / Math.PI, y: L.groundY(x, z), blocked, trail };
}
const routes = plan.routes.map((r) => {
  const variants = [[1 / 60, 0], [1 / 30, 0.02], [1 / 120, -0.02], [1 / 45, 0.035]].map(([dt, j]) => run(r, dt, j));
  const c = r.end_region.centre;
  return { id: r.id, purpose: r.purpose, end_region: r.end_region, ends: variants.map((v) => ({ x: +v.x.toFixed(2), z: +v.z.toFixed(2), y: +v.y.toFixed(2), yaw: +v.yaw.toFixed(1), blocked: v.blocked, miss: +Math.hypot(v.x - c[0], v.z - c[1]).toFixed(2) })), trail: variants[0].trail.filter((_, i) => i % 6 === 0).map((p) => [+p[0].toFixed(2), +p[1].toFixed(2)]) };
});
const grid = []; for (let z = -20; z <= 11.01; z += 0.2) { let row = ''; for (let x = -12; x <= 12.01; x += 0.2) row += L.canStand(x, z) ? '1' : L.pondDist(x, z) < 0 ? 'w' : '0'; grid.push(row); }
process.stdout.write(JSON.stringify({ routes, grid, pond: L.POND, paths: L.PATHS, trees: L.TREES, shrubs: L.SHRUBS, bench: L.BENCH, boat: L.BOAT, arches: L.ARCHES, bridge: L.BRIDGE, bounds: L.BOUNDS, gaps: L.SKY_GAPS, deckCrown: L.deckY(0), start: [0, 0] }));
