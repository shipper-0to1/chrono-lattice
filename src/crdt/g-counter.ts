/**
 * G-Counter (Grow-only Counter) CRDT
 * Each node owns a slot; merge = component-wise max; value = sum.
 */
import type { VectorClock } from '../core/vector-clock.ts';

export interface GCounter {
  counts: Record<string, number>;
}

export function gCounterCreate(nodeIds: string[] = []): GCounter {
  const counts: Record<string, number> = {};
  for (const id of nodeIds) counts[id] = 0;
  return { counts };
}

export function gCounterInc(c: GCounter, nodeId: string, by = 1): GCounter {
  return {
    counts: { ...c.counts, [nodeId]: (c.counts[nodeId] ?? 0) + by },
  };
}

export function gCounterMerge(a: GCounter, b: GCounter): GCounter {
  const keys = new Set([...Object.keys(a.counts), ...Object.keys(b.counts)]);
  const counts: Record<string, number> = {};
  for (const k of keys) {
    counts[k] = Math.max(a.counts[k] ?? 0, b.counts[k] ?? 0);
  }
  return { counts };
}

export function gCounterValue(c: GCounter): number {
  return Object.values(c.counts).reduce((s, v) => s + v, 0);
}
