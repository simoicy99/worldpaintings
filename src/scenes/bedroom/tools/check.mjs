// node --import ./src/scenes/bedroom/tools/ts-resolve.mjs src/scenes/bedroom/tools/check.mjs [built.json]
// Builds the room without a browser and prints where the landmark nodes fall on the canvas.
import * as THREE from 'three';
import { readFileSync, writeFileSync } from 'node:fs';
import { buildBedroom } from '../build';
import * as L from '../layout';
const t = new THREE.Texture();
const room = buildBedroom({ painting: t, floor: t, wall: t });
const anchors = JSON.parse(readFileSync('references/bedroom/anchors.json', 'utf8')).anchors;
for (const a of anchors) {
  const o = room.landmarks[a.id];
  const w = o.getWorldPosition(new THREE.Vector3());
  const p = L.project([w.x, w.y, w.z]);
  console.log(a.id.padEnd(10), 'world', w.toArray().map((n) => n.toFixed(2)).join(','), 'px', p.map((n) => n.toFixed(1)).join(','), 'anchor', a.pixel.join(','), 'parent', o.parent?.name);
}
const marks = {};
for (const [k, o] of Object.entries(room.landmarks)) marks[k] = o.getWorldPosition(new THREE.Vector3()).toArray();
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify({ landmarks: marks, plan: room.plan }));
let tris = 0;
room.root.traverse((o) => {
  const m = o;
  if (!m.isMesh) return;
  m.geometry.computeBoundingBox();
  const b = m.geometry.boundingBox;
  const n = m.geometry.index.count / 3;
  tris += n;
  console.log(m.name.padEnd(28), String(n).padStart(6), 'min', b.min.toArray().map((v) => v.toFixed(2)).join(','), 'max', b.max.toArray().map((v) => v.toFixed(2)).join(','));
});
console.log('triangles', tris);
for (const w of L.WALLS) console.log(w.name, 'floor px', L.project(w.a).map(Math.round), 'top px', L.project(w.top[0]).map(Math.round), 'topY', w.top[0][1].toFixed(2));
