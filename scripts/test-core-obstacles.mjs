import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';

// Same loader as test-rescue-walk.mjs: import the real TypeScript modules without build output.
const moduleUrls = new Map();
function moduleUrl(filename) {
  const absolute = path.resolve(filename);
  if (moduleUrls.has(absolute)) return moduleUrls.get(absolute);
  let source = ts.transpileModule(fs.readFileSync(absolute, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  source = source.replace(/(from\s*|import\s*)(['"])(\.\.?\/[^'"]+)\2/g, (_match, prefix, quote, relative) => {
    const dependency = path.resolve(path.dirname(absolute), relative);
    return `${prefix}${quote}${moduleUrl(path.extname(dependency) ? dependency : `${dependency}.ts`)}${quote}`;
  });
  const url = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
  moduleUrls.set(absolute, url);
  return url;
}
const rules = await import(moduleUrl('src/coreObstacleRules.ts'));
const walk = await import(moduleUrl('src/rescueWalkModel.ts'));

const dt = 1 / 60;
/** Hold push on one box for `seconds` (force builds from zero), as the screens do every frame. */
function hold(hall, lane, seconds) {
  let held = 0;
  for (let t = 0; t < seconds - 1e-9; t += dt) { held += dt; hall = rules.pushHall(hall, lane, held, dt); }
  return hall;
}
const secondsToClear = lane => { for (let s = 0; s < 10; s += dt) if (hold(rules.closedHall(), lane, s).cleared) return s; return Infinity; };
const open = { zeroed: true, measured: true, gate: true, route: 'short', force: 1, runs: [], delivered: false };

test('walking without pushing stops right in front of the box, in both lanes', () => {
  const hall = rules.closedHall(), course = walk.walkCourse;
  for (const lane of rules.hallLanes) {
    let x = course.gateX + 1;
    for (let t = 0; t < 5; t += dt) x = Math.min(x + 3 * dt, walk.hallStopX(lane, hall));
    assert.ok(x < walk.hallBoxX(0) - course.boxHalf, `${lane}: stopped before the box`);
    assert.ok(x < walk.hallBoxX(1), `${lane}: never over the pit`);
  }
});

test('a short press moves neither box, and the force grows only while the button is held', () => {
  for (const lane of rules.hallLanes) assert.equal(hold(rules.closedHall(), lane, .4)[lane], 0, lane);
  assert.equal(rules.pushForce(0), 0);
  assert.ok(rules.pushForce(1) > rules.pushForce(.5) && rules.pushForce(9) === 1, 'grows with the hold, up to full force');
  // Letting go throws the built-up force away: four short pushes do not add up to one long push on the heavy box.
  let hall = rules.closedHall();
  for (let i = 0; i < 4; i++) hall = hold(hall, rules.heavyLane, 1);
  assert.equal(hall[rules.heavyLane], 0, 'short pushes never reach the force the heavy box needs');
});

test('the heavy box needs a bigger force: it starts later and takes longer to clear', () => {
  const light = rules.hallLanes.find(lane => lane !== rules.heavyLane);
  assert.equal(rules.hallWeight(light), 'light');
  assert.equal(rules.hallWeight(rules.heavyLane), 'heavy');
  const start = lane => { for (let s = 0; s < 5; s += dt) if (hold(rules.closedHall(), lane, s)[lane] > 0) return s; return Infinity; };
  assert.ok(start(light) < start(rules.heavyLane), 'the light box starts moving at a smaller force');
  const tLight = secondsToClear(light), tHeavy = secondsToClear(rules.heavyLane);
  assert.ok(tLight < tHeavy && tHeavy < 4, `light ${tLight.toFixed(2)} s, heavy ${tHeavy.toFixed(2)} s`);
});

test('clearing one box is enough, and the other box stays where it was', () => {
  for (const lane of rules.hallLanes) {
    const other = lane === 'back' ? 'front' : 'back';
    const hall = hold(rules.closedHall(), lane, 4);
    assert.equal(hall.cleared, lane);
    assert.equal(hall[other], 0);
    assert.equal(walk.hallStopX(lane, hall), Infinity, 'its lane is open');
    assert.ok(walk.hallStopX(other, hall) < walk.hallBoxX(0), 'the other lane is still blocked');
    assert.equal(rules.pushHall(hall, other, 2, 1), hall, 'nothing moves once the way is open');
    assert.equal(walk.walkZone({ x: walk.hallBoxX(0) - 1, y: 0, z: walk.walkCourse.laneZ[other] }, open, hall), null, 'no push button once a lane is open');
  }
});

test('a box is a place to push only after the door is open, and only from its own lane', () => {
  const hall = rules.closedHall(), course = walk.walkCourse;
  for (const lane of rules.hallLanes) {
    const front = { x: walk.hallBoxX(0) - course.boxHalf - .6, y: 0, z: course.laneZ[lane] };
    assert.equal(walk.walkZone(front, open, hall), `box-${lane}`);
    assert.deepEqual(walk.walkActions(open, `box-${lane}`), ['push-box']);
    assert.equal(walk.walkZone(front, { ...open, gate: false }, hall), null);
    const hand = walk.hallHoldSpot(lane, .5);
    assert.ok(hand.x < walk.hallBoxX(.5) - course.boxHalf && hand.z === course.laneZ[lane], 'the explorer stays behind the box it pushes');
  }
  assert.ok(rules.doorHintAfter >= 2, 'the door hint waits for at least two blocked pushes');
});

test('a first frame stamped before the press starts the hold at zero instead of ending it', () => {
  assert.equal(rules.holdShare(-8, 1000), 0, 'frame 8 ms before the press');
  assert.equal(rules.holdShare(500, 1000), .5);
});

test('coming back after only opening the door keeps both boxes; a tried ramp means they were passed', () => {
  assert.equal(rules.hallPassed(false, 0), false);
  assert.equal(rules.hallPassed(true, 0), false, 'door opened, no ramp yet');
  assert.equal(rules.hallPassed(true, 1), true, 'older saves with ramp runs go on as before');
});
