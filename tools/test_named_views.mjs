// Offline checks for the named entry views (src/views.ts). No browser needed:
//   node tools/test_named_views.mjs [path/to/other/walked-views.json]
// Each named view is compared with the independently walked pose it was copied from, recorded in
// references/figure-reconstruction/walked-views.json (required, checked in).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { namedView, parseViewName, viewIsStandable } from '../src/views.ts';

const SURVEY = { 'socrates/right-aisle': ['socrates', 'reported'], 'card-players/blue-coat': ['card-players', 'blue'], 'madame-x/profile': ['madame-x', 'profile'] };

for (const key of Object.keys(SURVEY)) {
  const [world, name] = key.split('/');
  assert.ok(namedView(world, name), `${key} exists`);
  assert.equal(parseViewName(world, name), name);
}
assert.equal(parseViewName('socrates', '  Right-Aisle '), 'right-aisle', 'tidied like the world id');

// Binding is per world, and only exact known names.
assert.equal(namedView('card-players', 'right-aisle'), null);
assert.equal(namedView('socrates', 'profile'), null);
assert.equal(namedView('paris', 'right-aisle'), null);
for (const bad of [null, '', 'x', '__proto__', 'constructor', 'toString', 'hasOwnProperty', '1,2,3', 'position=1,1.55,1']) {
  assert.equal(namedView('socrates', bad), null, `${bad} is not a view`);
  assert.equal(parseViewName('socrates', bad), null);
}
for (const world of ['__proto__', 'constructor', 'toString']) assert.equal(namedView(world, 'right-aisle'), null);

// A pose is accepted only where the world can stand, the ground is a number and the eye height agrees.
const view = namedView('socrates', 'right-aisle');
const flat = (over = {}) => ({ canStand: () => true, groundY: () => 0, ...over });
assert.equal(viewIsStandable(view, flat(), 1.55), true);
assert.equal(viewIsStandable(view, flat({ canStand: () => false }), 1.55), false);
assert.equal(viewIsStandable(view, flat({ groundY: () => Number.NaN }), 1.55), false);
assert.equal(viewIsStandable(view, flat({ groundY: () => 0.4 }), 1.55), false, 'ground moved since the survey');
assert.equal(viewIsStandable(view, flat(), 1.7), false, 'eye height changed');
assert.equal(viewIsStandable(view, flat({ canStand: () => { throw new Error('scene'); } }), 1.55), false);
assert.equal(viewIsStandable(view, flat({ canStand: () => 1 }), 1.55), false, 'only a real true');

const report = process.argv[2] ?? fileURLToPath(new URL('../references/figure-reconstruction/walked-views.json', import.meta.url));
assert.ok(existsSync(report), `walked views file is required and missing: ${report}`);
const worlds = JSON.parse(readFileSync(report, 'utf8')).worlds;
for (const [key, [world, source]] of Object.entries(SURVEY)) {
  const pose = worlds[world].views[source].pose;
  const mine = namedView(world, key.split('/')[1]);
  assert.deepEqual([...mine.position], pose.position, `${key} position`);
  assert.equal(mine.yaw, pose.yaw, `${key} yaw`);
  assert.equal(mine.pitch, pose.pitch, `${key} pitch`);
  if (pose.ground) assert.equal(pose.ground.canStand, true);
}
console.log(`named views match ${report}`);
console.log('named view checks passed');
