/**
 * Self-contained correctness tests for ChronoLattice.
 * Run: npx tsx src/core/selftest.ts
 */
import { hlcNow, hlcReceive, hlcCompare } from './hlc.ts';
import { vcCreate, vcTick, vcMerge, vcCompare, vcConcurrent } from './vector-clock.ts';
import { gCounterCreate, gCounterInc, gCounterMerge, gCounterValue } from '../crdt/g-counter.ts';
import { orSetCreate, orSetAdd, orSetRemove, orSetMerge, orSetValues } from '../crdt/or-set.ts';
import { ChronoLattice } from '../engine/lattice.ts';

let passed = 0;
let failed = 0;

function assert(cond: boolean, msg: string) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${msg}`);
  } else {
    failed++;
    console.error(`  ✗ ${msg}`);
  }
}

console.log('\n══ ChronoLattice Self-Test ══\n');

console.log('Hybrid Logical Clock');
{
  const a = hlcNow('n1', undefined, 1000);
  const b = hlcNow('n1', a, 1000);
  assert(b.logical === 1, 'logical bumps on same wall');
  const c = hlcNow('n1', b, 2000);
  assert(c.wall === 2000 && c.logical === 0, 'wall advances, logical resets');
  const remote = { wall: 1500, logical: 5, nodeId: 'n2' };
  const recv = hlcReceive(c, remote, 1400);
  assert(recv.wall >= 1500, 'receive takes max wall');
  assert(hlcCompare(a, b) < 0, 'a < b by HLC');
}

console.log('\nVector Clock');
{
  let va = vcCreate(['a', 'b']);
  let vb = vcCreate(['a', 'b']);
  va = vcTick(va, 'a');
  vb = vcTick(vb, 'b');
  assert(vcConcurrent(va, vb), 'independent ticks are concurrent');
  const merged = vcMerge(va, vb);
  assert(merged.a === 1 && merged.b === 1, 'merge takes component max');
  const va2 = vcTick(merged, 'a');
  assert(vcCompare(merged, va2) === -1, 'merged happens-before va2');
}

console.log('\nG-Counter CRDT');
{
  let c1 = gCounterCreate(['n1', 'n2']);
  let c2 = gCounterCreate(['n1', 'n2']);
  c1 = gCounterInc(c1, 'n1', 3);
  c2 = gCounterInc(c2, 'n2', 5);
  const m = gCounterMerge(c1, c2);
  assert(gCounterValue(m) === 8, 'g-counter merges to sum of maxes');
  const m2 = gCounterMerge(m, c1);
  assert(gCounterValue(m2) === 8, 'merge is idempotent');
}

console.log('\nOR-Set CRDT');
{
  let s1 = orSetCreate();
  let s2 = orSetCreate();
  s1 = orSetAdd(s1, 'apple', 'n1:1');
  s2 = orSetAdd(s2, 'banana', 'n2:1');
  s1 = orSetAdd(s1, 'cherry', 'n1:2');
  s2 = orSetRemove(s2, 'apple', new Set(['n1:1']));
  const merged = orSetMerge(s1, s2);
  const vals = orSetValues(merged).sort();
  assert(vals.includes('cherry') && vals.includes('banana'), 'OR-Set merge preserves concurrent adds');
  assert(vals.includes('apple'), 'OR-Set: remove on node that never observed is no-op');
}

console.log('\nChronoLattice Engine');
{
  type Payload = { op: 'inc' } | { op: 'set'; key: string; val: number };
  type State = { count: number; kv: Record<string, number> };

  const reducer = (s: State, e: { payload: Payload }): State => {
    if (e.payload.op === 'inc') return { ...s, count: s.count + 1 };
    return { ...s, kv: { ...s.kv, [e.payload.key]: e.payload.val } };
  };

  const nodeA = new ChronoLattice<State, Payload>({
    nodeId: 'A',
    nodeIds: ['A', 'B'],
    initial: { count: 0, kv: {} },
    reducer,
  });
  const nodeB = new ChronoLattice<State, Payload>({
    nodeId: 'B',
    nodeIds: ['A', 'B'],
    initial: { count: 0, kv: {} },
    reducer,
  });

  const e1 = nodeA.emit({ op: 'inc' });
  const e2 = nodeA.emit({ op: 'set', key: 'x', val: 10 });
  assert(nodeA.state().count === 1, 'local fold counts single inc');
  assert(nodeA.state().kv.x === 10, 'local fold sets kv');

  nodeB.load(nodeA.allEvents());
  assert(nodeB.state().count === 1, 'remote node reaches same state after sync');
  assert(nodeB.state().kv.x === 10, 'remote node has kv after sync');

  const e3 = nodeA.emit({ op: 'inc' });
  const e4 = nodeB.emit({ op: 'set', key: 'y', val: 20 });
  nodeA.load([e4]);
  nodeB.load([e3]);
  assert(nodeA.state().count === 2 && nodeA.state().kv.y === 20, 'concurrent events both applied on A');
  assert(nodeB.state().count === 2 && nodeB.state().kv.y === 20, 'both nodes converge');

  const atE1 = nodeA.stateAt(e1.id);
  assert(atE1.count === 1 && atE1.kv.x === undefined, 'time-travel to e1 excludes later events');

  const topo = nodeA.topological().map((e) => e.id);
  const idx = (id: string) => topo.indexOf(id);
  assert(idx(e1.id) < idx(e2.id), 'topo: e1 before e2');
  assert(idx(e2.id) < idx(e3.id), 'topo: e2 before e3');
}

console.log(`\n══ Results: ${passed} passed, ${failed} failed ══\n`);
if (failed > 0) process.exit(1);
