/**
 * Vector Clock — classical causal tracking across a fixed set of nodes.
 * VC[a] ≤ VC[b]  ⇔  a happened-before b (or concurrent if incomparable)
 */

export type VectorClock = Record<string, number>;

export function vcCreate(nodeIds: string[]): VectorClock {
  const vc: VectorClock = {};
  for (const id of nodeIds) vc[id] = 0;
  return vc;
}

export function vcTick(vc: VectorClock, nodeId: string): VectorClock {
  return { ...vc, [nodeId]: (vc[nodeId] ?? 0) + 1 };
}

export function vcMerge(a: VectorClock, b: VectorClock): VectorClock {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const out: VectorClock = {};
  for (const k of keys) {
    out[k] = Math.max(a[k] ?? 0, b[k] ?? 0);
  }
  return out;
}

/** Returns -1 if a < b, 1 if a > b, 0 if equal, undefined if concurrent */
export function vcCompare(a: VectorClock, b: VectorClock): -1 | 0 | 1 | undefined {
  let less = false;
  let greater = false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const av = a[k] ?? 0;
    const bv = b[k] ?? 0;
    if (av < bv) less = true;
    if (av > bv) greater = true;
  }
  if (less && greater) return undefined; // concurrent
  if (less) return -1;
  if (greater) return 1;
  return 0;
}

export function vcHappensBefore(a: VectorClock, b: VectorClock): boolean {
  return vcCompare(a, b) === -1;
}

export function vcConcurrent(a: VectorClock, b: VectorClock): boolean {
  return vcCompare(a, b) === undefined;
}

export function vcToString(vc: VectorClock): string {
  return Object.entries(vc)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}:${v}`)
    .join(',');
}
