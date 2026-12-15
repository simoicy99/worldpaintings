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

// Every catalogue world has a walkaround view; the sideshow has two close views and Toledo has a surveyed 'steps' view.
const source = (name) => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
const ids = [
  ...[...source('catalog.ts').matchAll(/kind: 'world',\s*id: '([a-z0-9-]+)',/g)].map((m) => m[1]),
  ...JSON.parse(source('catalog-additions.json')).map((w) => w.id),
];
const walked = JSON.parse(source('views-walkaround.json'));
assert.deepEqual(Object.keys(walked).sort(), [...new Set(ids)].sort(), 'walkaround views match the catalogue');
assert.equal(Object.keys(walked).length, 45);
for (const [world, views] of Object.entries(walked)) {
  const extra = { 'circus-sideshow': ['ticket-window', 'seller-profile'], toledo: ['steps'] }[world] ?? [];
  assert.deepEqual(Object.keys(views), ['walkaround', ...extra], world);
  for (const name of Object.keys(views)) {
    const { position, yaw, pitch } = namedView(world, name);
    assert.equal(position.length, 3);
    assert.ok([...position, yaw, pitch].every(Number.isFinite) && Math.abs(pitch) < 89, `${world}/${name} pose`);
    assert.equal(parseViewName(world, ` ${name.toUpperCase()} `), name);
  }
}
assert.equal(namedView('paris', 'seller-profile'), null);

// Toledo's 'steps' is the surveyed deep link from a real walk, and only Toledo offers it.
const steps = namedView('toledo', 'steps');
// y 1.5794 = grounded eye height: floor -0.0706 + normal eye height 1.65 (not mid-stride 1.5512)
assert.deepEqual([...steps.position], [1.6068, 1.5794, 5.6063], 'toledo/steps position');
assert.equal(steps.yaw, -141, 'toledo/steps yaw');
assert.equal(steps.pitch, 25, 'toledo/steps pitch');
for (const world of ['socrates', 'card-players', 'horse-fair', 'paris']) assert.equal(namedView(world, 'steps'), null, `${world} has no steps`);

// 'reverse' views: the four original poses from current real browser walks, plus every approved pose in
// src/views-reverse.json (keyed by world id). A recorded pose replaces an original one for the same world.
const ORIGINAL_REVERSE = {
  knitting: [[-0.1195, 1.57, -3.9784], 179.983, -19.183],
  moonwatchers: [[-1.5604, 2.4946, -7.951], -176.044, -12.741],
  'snap-the-whip': [[-0.1106, 1.05, -6.1796], -179.979, -1.736],
  'prayer-mosque': [[1.0852, 1.55, -7.7394], -179.486, -10.644],
};
const recorded = JSON.parse(source('views-reverse.json'));
const expectedReverse = new Map(
  Object.entries(ORIGINAL_REVERSE).map(([world, [position, yaw, pitch]]) => [world, { position, yaw, pitch }]),
);
for (const [world, pose] of Object.entries(recorded)) expectedReverse.set(world, pose);

// Every recorded pose is a well-formed view, bound to a real world id (the catalogue, or a study listed in collection.json).
const catalogue = new Set(ids);
const collection = source('collection.json');
for (const [world, pose] of Object.entries(recorded)) {
  assert.ok(catalogue.has(world) || collection.includes(`"${world}"`), `${world} is a known world id`);
  assert.deepEqual(Object.keys(pose).sort(), ['pitch', 'position', 'yaw'], `${world} reverse fields`);
  assert.ok(Array.isArray(pose.position) && pose.position.length === 3, `${world} reverse position`);
  assert.ok([...pose.position, pose.yaw, pose.pitch].every(Number.isFinite), `${world} reverse numbers`);
  assert.ok(Math.abs(pose.yaw) <= 180 && Math.abs(pose.pitch) < 89, `${world} reverse angles`);
}
// Each recorded or original reverse resolves to exactly its own pose, tidied, and no other world gets one.
for (const world of new Set([...catalogue, ...expectedReverse.keys()])) {
  const want = expectedReverse.get(world);
  assert.equal(parseViewName(world, 'reverse'), want ? 'reverse' : null, `${world} reverse parses only if recorded`);
  assert.equal(parseViewName(world, ' REVERSE '), want ? 'reverse' : null, `${world} reverse is tidied only if recorded`);
  const pose = namedView(world, 'reverse');
  if (want) {
    assert.deepEqual([...pose.position], [...want.position], `${world}/reverse position`);
    assert.equal(pose.yaw, want.yaw, `${world}/reverse yaw`);
    assert.equal(pose.pitch, want.pitch, `${world}/reverse pitch`);
  } else {
    assert.equal(pose, null, `${world} has no reverse view`);
  }
}
// Unknown worlds, inherited keys and worlds outside the catalogue reject the name.
for (const world of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf', '', 'not-a-world', 'nga-99999999']) {
  assert.equal(parseViewName(world, 'reverse'), null, `${world} has no reverse`);
  assert.equal(namedView(world, 'reverse'), null, `${world} has no reverse view`);
}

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
