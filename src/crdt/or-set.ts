/**
 * OR-Set (Observed-Remove Set) CRDT
 * Add tags elements with unique tags; remove removes observed tags.
 * Concurrent add/remove: add wins if a newer tag exists.
 */
export type Tag = string; // usually `${nodeId}:${seq}`

export interface ORSetElement {
  value: string;
  tags: Set<Tag>;
}

export interface ORSet {
  elements: Map<string, Set<Tag>>; // value → tags
}

export function orSetCreate(): ORSet {
  return { elements: new Map() };
}

export function orSetAdd(set: ORSet, value: string, tag: Tag): ORSet {
  const elements = new Map(set.elements);
  const existing = elements.get(value) ?? new Set<Tag>();
  const next = new Set(existing);
  next.add(tag);
  elements.set(value, next);
  return { elements };
}

export function orSetRemove(set: ORSet, value: string, observedTags: Set<Tag>): ORSet {
  const elements = new Map(set.elements);
  const existing = elements.get(value);
  if (!existing) return { elements };
  const next = new Set([...existing].filter((t) => !observedTags.has(t)));
  if (next.size === 0) elements.delete(value);
  else elements.set(value, next);
  return { elements };
}

export function orSetMerge(a: ORSet, b: ORSet): ORSet {
  const elements = new Map<string, Set<Tag>>();
  const keys = new Set([...a.elements.keys(), ...b.elements.keys()]);
  for (const k of keys) {
    const tagsA = a.elements.get(k) ?? new Set<Tag>();
    const tagsB = b.elements.get(k) ?? new Set<Tag>();
    elements.set(k, new Set([...tagsA, ...tagsB]));
  }
  return { elements };
}

export function orSetValues(set: ORSet): string[] {
  return [...set.elements.keys()];
}

export function orSetHas(set: ORSet, value: string): boolean {
  const tags = set.elements.get(value);
  return !!tags && tags.size > 0;
}
