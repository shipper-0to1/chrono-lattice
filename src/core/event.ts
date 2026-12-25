import type { HLC } from './hlc.ts';
import type { VectorClock } from './vector-clock.ts';

export type EventId = string;

export interface CausalEvent<T = unknown> {
  id: EventId;
  /** Hybrid logical clock at emission */
  hlc: HLC;
  /** Vector clock at emission (includes this event) */
  vc: VectorClock;
  /** Originating node */
  nodeId: string;
  /** Payload — application specific */
  payload: T;
  /** Parent event ids (direct causal predecessors) */
  parents: EventId[];
}

export function makeEventId(nodeId: string, seq: number): EventId {
  return `${nodeId}:${seq}`;
}
