# ChronoLattice

**Deterministic causal event lattice for distributed systems.**

Hybrid logical clocks · vector-clock causality · CRDT state folds · time-travel debugger.

```
npm i   # optional, for TypeScript build
npx tsx src/core/selftest.ts
# open index.html in a browser for the live DAG debugger
```

## Why

Most event-sourced systems give you an append-only log and hope. ChronoLattice gives you:

1. **Causal structure** — every event carries a vector clock and parent links, forming a DAG.
2. **Hybrid Logical Clocks** — timestamps stay near wall-clock time while still capturing happens-before.
3. **CRDT-friendly folds** — concurrent events are merged with commutative reducers (G-Counter, OR-Set, LWW-Register included).
4. **Time travel** — materialize state at any event frontier without replaying the entire world from scratch logic.
5. **Concurrency detection** — frontier events that are pairwise concurrent are flagged.

This is the hard core of multi-master replication, collaborative editors, and offline-first apps — packaged as a pure TypeScript library you can read in an afternoon.

## Core concepts

### Hybrid Logical Clock (HLC)

```
HLC = (wall_ms, logical, nodeId)
```

- When physical time advances → reset logical to 0.
- When two events share the same wall time → bump logical.
- On receive → take `max(local, remote, now)` and bump logical accordingly.

HLCs stay close to real time (useful for debugging and TTLs) while remaining a total order that respects causality.

### Vector Clock

```
VC = { nodeId → counter }
```

- `VC_a < VC_b`  ⇒  a happened-before b  
- incomparable     ⇒  concurrent  

Used for causal edges and concurrency detection.

### The Lattice

Events form a **join-semilattice** under causal merge:

- Emit locally → tick VC + HLC, attach parents (current frontier).
- Ingest remote → merge clocks, add to DAG.
- Fold in any topological order that respects happens-before; CRDT reducers make concurrent orders agree.

## Quick start (library)

```ts
import { ChronoLattice } from './src/engine/lattice.ts';
import { gCounterCreate, gCounterInc, gCounterValue } from './src/crdt/g-counter.ts';

type State = ReturnType<typeof gCounterCreate>;
type Payload = { by: number };

const node = new ChronoLattice<State, Payload>({
  nodeId: 'A',
  nodeIds: ['A', 'B'],
  initial: gCounterCreate(['A', 'B']),
  reducer: (s, e) => gCounterInc(s, e.nodeId, e.payload.by),
});

node.emit({ by: 1 });
node.emit({ by: 3 });
console.log(gCounterValue(node.state())); // 4

// Time-travel to first event
const e1 = node.allEvents()[0];
console.log(gCounterValue(node.stateAt(e1.id))); // 1
```

## Interactive playground

Open `index.html` in any modern browser (no build step).

- Switch active node (A / B / C)
- Emit `+1` or key/value sets
- **Sync all** to exchange events (simulates network)
- Click any event in the log or DAG to **time-travel** state to that frontier
- Watch concurrent pairs light up when nodes diverge

## Package layout

```
src/
  core/
    hlc.ts            Hybrid Logical Clock
    vector-clock.ts   Classical vector clocks
    event.ts          CausalEvent type
    selftest.ts       Zero-dep correctness suite
  crdt/
    g-counter.ts      Grow-only counter
    or-set.ts         Observed-Remove set
    lww-register.ts   Last-Writer-Wins register (HLC ordered)
  engine/
    lattice.ts        ChronoLattice — DAG + fold + time-travel
  index.ts            Public exports
index.html            Live causal-DAG debugger
```

## Correctness properties

| Property | Guarantee |
|----------|-----------|
| Causal delivery | Topological order never violates happens-before |
| Convergence | Identical event sets → identical state (with CRDT reducer) |
| HLC monotonicity | Local emit & receive never decrease HLC |
| Time-travel | `stateAt(e)` ≡ fold of all events ≤ e in VC order |

Run the suite:

```bash
npx tsx src/core/selftest.ts
```

## License

MIT
