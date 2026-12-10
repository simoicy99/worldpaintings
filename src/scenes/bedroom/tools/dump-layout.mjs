// node --import ./src/scenes/bedroom/tools/ts-resolve.mjs src/scenes/bedroom/tools/dump-layout.mjs > /tmp/bed/layout.json
import * as L from '../layout';
const r = (v) => v.map((n) => Math.round(n * 1000) / 1000);
console.log(JSON.stringify({
  cal: L.CAL, pitch: L.PITCH_DEG, fov: L.FOV_DEG, room: L.ROOM.map(r),
  walls: L.WALLS.map((w) => ({ name: w.name, a: r(w.a), b: r(w.b), lean: w.lean, top: w.top.map(r), length: w.length })),
  colliders: L.COLLIDERS.map((c) => ({ ...c, poly: c.poly.map(r) })),
  bed: { fl: r(L.BED.fl), fr: r(L.BED.fr), hl: r(L.BED.hl), hr: r(L.BED.hr), w: L.BED.headWidth },
  table: { feet: L.TABLE.feet.map(r), top: L.TABLE.top.map(r) },
  nearChair: L.NEAR_CHAIR.map(r), farChair: L.FAR_CHAIR.map(r), stool: L.STOOL,
  floorBounds: L.FLOOR_BOUNDS, wallClear: L.WALL_CLEAR,
  walk: (() => { const rows = []; for (let z = -5; z <= 2; z += 0.1) { let s = ''; for (let x = -2.9; x <= 2; x += 0.1) s += L.canStand(x, z) ? '.' : '#'; rows.push(s); } return rows; })(),
}));
