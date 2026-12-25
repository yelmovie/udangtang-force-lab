import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { beforeEach } from 'node:test';
import ts from 'typescript';

// Import the actual TypeScript modules without producing build files or adding dependencies.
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
const state = await import(moduleUrl('src/state.ts'));
const cargo = await import(moduleUrl('src/cargoModel.ts'));

let stored = new Map();
beforeEach(() => {
  stored = new Map();
  globalThis.localStorage = {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, String(value)),
    removeItem: key => stored.delete(key),
  };
});
const saveWith = cargoPatch => {
  const save = state.freshSave();
  Object.assign(save.cargo, cargoPatch);
  return save;
};
const restore = save => { localStorage.setItem(state.SAVE_KEY, JSON.stringify(save)); return state.readSave(); };

test('each bakery order has exactly one force step that stops in the yellow zone', () => {
  assert.equal(cargo.cargoOrders.length, 3);
  for (const order of cargo.cargoOrders) {
    const hits = [1, 2, 3].filter(force => cargo.orderResult(order, cargo.cargoDistance(order.parts, force)) === 'hit');
    assert.equal(hits.length, 1, `parts ${order.parts}: ${hits}`);
    assert.equal(cargo.orderSolution(order), hits[0]);
  }
});

test('heavier orders need a bigger force step to reach the same place', () => {
  const solutions = cargo.cargoOrders.map(cargo.orderSolution);
  assert.deepEqual(solutions, [1, 2, 3]);
  const parts = cargo.cargoOrders.map(order => order.parts);
  assert.deepEqual(parts, [...parts].sort((a, b) => a - b), 'orders get heavier');
  assert.ok(cargo.cargoOrders.every(order => order.target[0] === cargo.cargoOrders[0].target[0] && order.target[1] === cargo.cargoOrders[0].target[1]), 'same bakery door every time');
});

test('distance grows with force and shrinks with load, and stays on the rail', () => {
  for (const parts of [1, 3, 5]) {
    const steps = [1, 2, 3].map(force => cargo.cargoDistance(parts, force));
    assert.ok(steps[0] < steps[1] && steps[1] < steps[2], `parts ${parts}: ${steps}`);
    assert.ok(steps.every(d => d > 0 && d <= 100));
  }
  for (const force of [1, 2, 3]) assert.ok(cargo.cargoDistance(1, force) > cargo.cargoDistance(3, force) && cargo.cargoDistance(3, force) > cargo.cargoDistance(5, force));
});

test('the medium step is the level 1 "same push", so level 1 distances do not change', () => {
  assert.deepEqual([1, 3, 5].map(parts => cargo.cargoDistance(parts)), [66, 44, 22]);
  assert.deepEqual([1, 3, 5].map(parts => cargo.cargoDistance(parts, 2)), [66, 44, 22]);
});

test('a missed delivery explains where the crate stopped and prompts a force adjustment', () => {
  const [light, , heavy] = cargo.cargoOrders;
  assert.equal(cargo.orderResult(light, cargo.cargoDistance(1, 2)), 'over');
  assert.equal(cargo.orderResult(heavy, cargo.cargoDistance(5, 2)), 'short');
  const short = cargo.orderHint('short'), over = cargo.orderHint('over');
  assert.match(short, /못 미쳤어요.+키워/);
  assert.match(over, /지나쳤어요.+줄여/);
  for (const hint of [short, over]) assert.doesNotMatch(hint, /틀렸|실패|땡|작은 힘|중간 힘|큰 힘/);
});

test('old saves without orders keep their cargo completion and stay in the old shape', () => {
  const save = saveWith({ runs: [{ parts: 1, action: 'push', gesture: 100, distance: 60 }, { parts: 5, action: 'push', gesture: 100, distance: 36 }] });
  save.completed = ['cargo'];
  save.evidence = { cargo: '예전 기록' };
  const restored = restore(save);
  assert.deepEqual(restored.completed, ['cargo']);
  assert.equal(restored.evidence.cargo, '예전 기록');
  assert.equal('orders' in restored.cargo, false);
  assert.equal(restored.cargo.runs.length, 2);
});

test('saved orders keep only the valid delivered prefix', () => {
  assert.deepEqual(restore(saveWith({ orders: [] })).cargo.orders, []);
  assert.deepEqual(restore(saveWith({ orders: [1, 2, 3] })).cargo.orders, [1, 2, 3]);
  assert.deepEqual(restore(saveWith({ orders: [1, 2] })).cargo.orders, [1, 2]);
  assert.deepEqual(restore(saveWith({ orders: [1, 3, 3] })).cargo.orders, [1, 3], 'a repeated step stops the prefix');
  assert.deepEqual(restore(saveWith({ orders: [3, 2, 1] })).cargo.orders, [3, 2, 1], 'orders can be delivered in any sequence');
  assert.deepEqual(restore(saveWith({ orders: [2, 4, 1] })).cargo.orders, [2], 'an unknown step stops the prefix');
  assert.deepEqual(restore(saveWith({ orders: [1, 2, 3, 3, 3] })).cargo.orders, [1, 2, 3]);
  assert.equal('orders' in restore(saveWith({ orders: 'all' })).cargo, false);
  assert.equal(cargo.ordersComplete([1, 2, 3]), true);
  assert.equal(cargo.ordersComplete([1, 2]), false);
  assert.equal(cargo.ordersComplete(undefined), false);
});

test('finishing cargo again after free experimenting does not add a second completion', () => {
  const save = state.freshSave();
  state.completeStage(save, 'cargo', 'first');
  state.completeStage(save, 'cargo', 'again');
  assert.deepEqual(save.completed.filter(id => id === 'cargo'), ['cargo']);
  assert.equal(save.evidence.cargo, 'again');
});


test('bakery request needs both light and heavy crates in both push and pull modes', () => {
  const all=['push','pull'].flatMap(action=>[1,3,5].map(parts=>({parts,action})));
  for(let mask=0;mask<64;mask++){
    const runs=all.filter((_,index)=>mask&(1<<index));
    assert.equal(cargo.cargoExplorationReady(runs),mask===63,'completed action subset '+mask);
  }
  assert.equal(cargo.cargoActionCompared(all.slice(0,3),'push'),true);
  assert.equal(cargo.cargoActionCompared(all.slice(0,3),'pull'),false);
  assert.equal(cargo.cargoExplorationReady([...all.slice(0,3),{parts:3,action:'pull'}]),false,'incomplete set cannot unlock the request');
});

test('the hands-on request needs three loads in one action plus the opposite action on a matching load', () => {
  for (const action of ['push','pull']) {
    const other = action === 'push' ? 'pull' : 'push';
    const runs = [1,3,5].map(parts => ({parts,action}));
    assert.equal(cargo.cargoManualEvidence(runs).ready,false);
    assert.equal(cargo.cargoManualEvidence([...runs.slice(0,2),{parts:5,action:other}]).ready,false);
    for (const parts of [1,3,5]) {
      const mixed = [...runs,{parts,action:other}];
      assert.deepEqual(cargo.cargoManualEvidence(mixed),{comparison:action,sameLoad:true,ready:true});
      assert.equal(cargo.cargoExplorationReady(mixed),false,'a full demonstration still has all six runs');
    }
  }
});

test('a visit shuffles the orders but never light→heavy; a miss first asks which way the crate must change', () => {
  const ascending = cargo.cargoOrders.map(cargo.orderSolution).join();
  for (const r of [0, .2, .5, .8, .99]) {
    const seq = cargo.cargoOrderSequence(() => r);
    assert.deepEqual([...seq].sort((a, b) => a.parts - b.parts), [...cargo.cargoOrders], 'same three orders');
    assert.notEqual(seq.map(cargo.orderSolution).join(), ascending, `stepping up one force per order is not the answer (${r})`);
  }
  assert.equal(cargo.orderTurn('short'), 'more');
  assert.equal(cargo.orderTurn('over'), 'less');
  assert.equal(cargo.orderDelivered([2], cargo.cargoOrders[1]), true);
  assert.equal(cargo.orderDelivered([2], cargo.cargoOrders[0]), false);
});
