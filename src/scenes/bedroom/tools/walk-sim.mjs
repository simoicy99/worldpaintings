// node --import ./src/scenes/bedroom/tools/ts-resolve.mjs src/scenes/bedroom/tools/walk-sim.mjs tools/capture/bedroom.json
// Replays the capture routes against canStand with the viewer's own stepping (2.7 m/s, 90 deg/s, 0.05 m sub-steps,
// axis slide) at 60 Hz, with every hold shortened and lengthened by 50 ms, and prints the endpoints.
import { readFileSync } from 'node:fs';
import { canStand } from '../layout';
const plan = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const KEYS = { KeyW: [1, 0, 0], KeyS: [-1, 0, 0], KeyA: [0, -1, 0], KeyD: [0, 1, 0], KeyQ: [0, 0, 1], KeyE: [0, 0, -1] };
function run(route, jitter) {
  let x = 0, z = 0, yaw = 0; const path = [[x, z]];
  for (const s of route.steps) {
    if (!s.hold) continue;
    let f = 0, r = 0, t = 0;
    for (const k of s.hold) { f += KEYS[k][0]; r += KEYS[k][1]; t += KEYS[k][2]; }
    const ms = s.ms + jitter; const dt = 1 / 60;
    for (let e = 0; e < ms / 1000 - 1e-9; e += dt) {
      const h = Math.min(dt, ms / 1000 - e);
      yaw += t * (Math.PI / 2) * h;
      const dx = (-Math.sin(yaw) * f + Math.cos(yaw) * r) * 2.7 * h, dz = (-Math.cos(yaw) * f - Math.sin(yaw) * r) * 2.7 * h;
      const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.05));
      for (let i = 0; i < n; i += 1) {
        const sx = dx / n, sz = dz / n;
        if (canStand(x + sx, z + sz)) { x += sx; z += sz; continue; }
        const axes = Math.abs(sx) >= Math.abs(sz) ? [[sx, 0], [0, sz]] : [[0, sz], [sx, 0]];
        let moved = false;
        for (const [ax, az] of axes) if ((ax || az) && canStand(x + ax, z + az)) { x += ax; z += az; moved = true; break; }
        if (!moved) break;
      }
      path.push([x, z]);
    }
  }
  return { x, z, yaw: (yaw * 180) / Math.PI, path };
}
const out = {};
for (const route of plan.routes) {
  const c = route.end_region.centre;
  for (const j of [-50, 0, 50]) {
    const r = run(route, j);
    if (j === 0) out[route.id] = r.path;
    console.log(route.id, 'jitter', j, 'end', r.x.toFixed(2), r.z.toFixed(2), 'yaw', r.yaw.toFixed(0), 'miss', Math.hypot(r.x - c[0], r.z - c[1]).toFixed(2), 'radius', route.end_region.radius);
  }
}
if (process.argv[3]) (await import('node:fs')).writeFileSync(process.argv[3], JSON.stringify(out));
