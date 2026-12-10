// Dumps the as-built plan and simulates the capture routes with the viewer's own stepping rules.
// Run: node src/scenes/hiroshige/tools/plan.mjs [capture.json] > /tmp/hiroshige-plan.json
import { readFileSync } from 'node:fs';
import * as L from '../layout.ts';

const WALK = 2.7, TURN = Math.PI / 2, MAX_STEP = 0.05, FPS = 60;
function simulate(steps) {
  let x = 0, z = 0, yaw = 0;
  const path = [[x, z]];
  const marks = [];
  const tryStep = (dx, dz) => {
    if (L.canStand(x + dx, z + dz)) { x += dx; z += dz; return true; }
    const axes = Math.abs(dx) >= Math.abs(dz) ? [[dx, 0], [0, dz]] : [[0, dz], [dx, 0]];
    for (const [ax, az] of axes) if ((ax || az) && L.canStand(x + ax, z + az)) { x += ax; z += az; return true; }
    return false;
  };
  for (const st of steps) {
    if (!st.hold) continue;
    const frames = Math.round((st.ms / 1000) * FPS), dt = 1 / FPS;
    for (let f = 0; f < frames; f += 1) {
      let fwd = 0, strafe = 0;
      for (const k of st.hold) {
        if (k === 'KeyQ') yaw += TURN * dt;
        if (k === 'KeyE') yaw -= TURN * dt;
        if (k === 'KeyW') fwd += 1;
        if (k === 'KeyS') fwd -= 1;
        if (k === 'KeyD') strafe += 1;
        if (k === 'KeyA') strafe -= 1;
      }
      if (fwd || strafe) {
        const s = Math.sin(yaw), c = Math.cos(yaw);
        const dx = (-s * fwd + c * strafe) * WALK * dt, dz = (-c * fwd - s * strafe) * WALK * dt;
        const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / MAX_STEP));
        for (let i = 0; i < n; i += 1) if (!tryStep(dx / n, dz / n)) break;
        path.push([x, z]);
      }
    }
    const l = L.toLocal(x, z);
    marks.push({ step: st.hold.join('+') + ' ' + st.ms, world: [+x.toFixed(2), +z.toFixed(2)], local: [+l[0].toFixed(2), +l[1].toFixed(2)], yaw: +((yaw * 180) / Math.PI).toFixed(1), y: +L.groundY(x, z).toFixed(2) });
  }
  return { end: [x, z], yaw: (yaw * 180) / Math.PI, y: L.groundY(x, z), path, marks };
}

const out = {
  frame: { phiDeg: (L.PHI * 180) / Math.PI, origin: [L.AX, L.AZ], cameraLocal: L.toLocal(0, 0) },
  heights: { water: 0, quay: L.BANK_Y, crest: L.CREST_Y, stage: L.STAGE_Y, eye: L.EYE_Y, landing: L.RAMP.landY },
  bridge: { length: L.BRIDGE_L, half: L.DECK_HALF, bents: L.BENT_S, pier: L.PIER_LOCAL },
  stage: L.STAGE, stair: L.STAIR, ramp: L.RAMP, houses: L.HOUSES, land: L.LAND,
  deckFigures: L.DECK_FIGURES, landFigures: L.LAND_FIGURES, willows: L.WILLOWS, farW: L.FAR_W,
  raft: [L.hitY(60, 862, 0), L.hitY(540, 897, 0), L.hitY(178, 822, 1.62)],
  routes: [],
};
if (process.argv[2]) {
  const plan = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  for (const r of plan.routes) {
    const sim = simulate(r.steps);
    const c = r.end_region.centre;
    out.routes.push({ id: r.id, end: sim.end, yaw: sim.yaw, y: sim.y, miss: Math.hypot(sim.end[0] - c[0], sim.end[1] - c[1]), radius: r.end_region.radius, marks: sim.marks, path: sim.path });
  }
}
// walkable raster for the overhead drawing
const cells = [];
for (let z = -80; z <= 30; z += 0.5) for (let x = -50; x <= 70; x += 0.5) { const y = L.surfaceAt(x, z); if (y !== null) cells.push([x, z, +y.toFixed(2)]); }
out.cells = cells;
console.log(JSON.stringify(out));
