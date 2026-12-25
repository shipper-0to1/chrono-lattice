/**
 * ChronoLattice — causal event graph + deterministic state fold.
 * Events form a DAG ordered by vector-clock happens-before.
 * State is derived by folding events in topological order.
 * CRDTs make concurrent folds commute. Time-travel via stateAt().
 */

import { hlcNow, hlcReceive, hlcCompare, type HLC } from '../core/hlc.ts';
import {
  vcCreate,
  vcTick,
  vcMerge,
  vcCompare,
  type VectorClock,
} from '../core/vector-clock.ts';
import { makeEventId, type CausalEvent, type EventId } from '../core/event.ts';

export type Reducer<S, P> = (state: S, event: CausalEvent<P>) => S;

export interface LatticeSnapshot<S> {
  frontier: EventId[];
  state: S;
  events: Map<EventId, CausalEvent>;
}

export class ChronoLattice<S, P = unknown> {
  readonly nodeId: string;
  private seq = 0;
  private lastHlc: HLC;
  private vc: VectorClock;
  private events = new Map<EventId, CausalEvent<P>>();
  private children = new Map<EventId, Set<EventId>>();
  private reducer: Reducer<S, P>;
  private initial: S;
  private nodeIds: string[];

  constructor(opts: {
    nodeId: string;
    nodeIds: string[];
    initial: S;
    reducer: Reducer<S, P>;
  }) {
    this.nodeId = opts.nodeId;
    this.nodeIds = opts.nodeIds;
    this.initial = opts.initial;
    this.reducer = opts.reducer;
    this.vc = vcCreate(opts.nodeIds);
    this.lastHlc = hlcNow(opts.nodeId);
  }

  emit(payload: P, parentIds?: EventId[]): CausalEvent<P> {
    this.seq += 1;
    this.vc = vcTick(this.vc, this.nodeId);
    this.lastHlc = hlcNow(this.nodeId, this.lastHlc);
    const parents = parentIds ?? this.frontier().map((e) => e.id);
    const event: CausalEvent<P> = {
      id: makeEventId(this.nodeId, this.seq),
      hlc: { ...this.lastHlc },
      vc: { ...this.vc },
      nodeId: this.nodeId,
      payload,
      parents,
    };
    this.ingest(event);
    return event;
  }

  ingest(event: CausalEvent<P>): void {
    if (this.events.has(event.id)) return;
    this.events.set(event.id, event);
    for (const p of event.parents) {
      if (!this.children.has(p)) this.children.set(p, new Set());
      this.children.get(p)!.add(event.id);
    }
    this.lastHlc = hlcReceive(this.lastHlc, event.hlc);
    this.vc = vcMerge(this.vc, event.vc);
  }

  frontier(): CausalEvent<P>[] {
    const isParent = new Set<EventId>();
    for (const e of this.events.values()) {
      for (const p of e.parents) isParent.add(p);
    }
    return [...this.events.values()].filter((e) => !isParent.has(e.id));
  }

  topological(): CausalEvent<P>[] {
    const indegree = new Map<EventId, number>();
    for (const e of this.events.values()) indegree.set(e.id, 0);
    for (const e of this.events.values()) {
      for (const p of e.parents) {
        if (this.events.has(p)) {
          indegree.set(e.id, (indegree.get(e.id) ?? 0) + 1);
        }
      }
    }
    const queue: CausalEvent<P>[] = [];
    for (const e of this.events.values()) {
      if ((indegree.get(e.id) ?? 0) === 0) queue.push(e);
    }
    queue.sort((a, b) => hlcCompare(a.hlc, b.hlc));
    const result: CausalEvent<P>[] = [];
    while (queue.length) {
      const cur = queue.shift()!;
      result.push(cur);
      const kids = this.children.get(cur.id) ?? new Set();
      const nextBatch: CausalEvent<P>[] = [];
      for (const kidId of kids) {
        const d = (indegree.get(kidId) ?? 1) - 1;
        indegree.set(kidId, d);
        if (d === 0) {
          const kid = this.events.get(kidId);
          if (kid) nextBatch.push(kid);
        }
      }
      nextBatch.sort((a, b) => hlcCompare(a.hlc, b.hlc));
      queue.push(...nextBatch);
      queue.sort((a, b) => hlcCompare(a.hlc, b.hlc));
    }
    return result;
  }

  state(): S {
    return this.topological().reduce((s, e) => this.reducer(s, e), this.initial);
  }

  stateAt(frontierIds: EventId | EventId[]): S {
    const ids = Array.isArray(frontierIds) ? frontierIds : [frontierIds];
    const allowed = new Set<EventId>();
    for (const fid of ids) {
      const target = this.events.get(fid);
      if (!target) continue;
      for (const e of this.events.values()) {
        const cmp = vcCompare(e.vc, target.vc);
        if (cmp === -1 || cmp === 0) allowed.add(e.id);
      }
    }
    return this.topological()
      .filter((e) => allowed.has(e.id))
      .reduce((s, e) => this.reducer(s, e), this.initial);
  }

  concurrentPairs(): [CausalEvent<P>, CausalEvent<P>][] {
    const front = this.frontier();
    const pairs: [CausalEvent<P>, CausalEvent<P>][] = [];
    for (let i = 0; i < front.length; i++) {
      for (let j = i + 1; j < front.length; j++) {
        const cmp = vcCompare(front[i].vc, front[j].vc);
        if (cmp === undefined) pairs.push([front[i], front[j]]);
      }
    }
    return pairs;
  }

  getEvent(id: EventId): CausalEvent<P> | undefined {
    return this.events.get(id);
  }

  allEvents(): CausalEvent<P>[] {
    return [...this.events.values()];
  }

  snapshot(): {
    events: CausalEvent<P>[];
    nodeId: string;
    seq: number;
    vc: VectorClock;
    lastHlc: HLC;
  } {
    return {
      events: this.allEvents(),
      nodeId: this.nodeId,
      seq: this.seq,
      vc: { ...this.vc },
      lastHlc: { ...this.lastHlc },
    };
  }

  load(events: CausalEvent<P>[]): void {
    const sorted = [...events].sort((a, b) => hlcCompare(a.hlc, b.hlc));
    for (const e of sorted) this.ingest(e);
  }
}
