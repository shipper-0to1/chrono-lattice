/**
 * LWW-Register (Last-Writer-Wins) using HLC for total order.
 */
import type { HLC } from '../core/hlc.ts';
import { hlcCompare } from '../core/hlc.ts';

export interface LWWRegister<T> {
  value: T | null;
  timestamp: HLC | null;
}

export function lwwCreate<T>(initial?: T, ts?: HLC): LWWRegister<T> {
  return { value: initial ?? null, timestamp: ts ?? null };
}

export function lwwSet<T>(reg: LWWRegister<T>, value: T, ts: HLC): LWWRegister<T> {
  if (!reg.timestamp || hlcCompare(ts, reg.timestamp) > 0) {
    return { value, timestamp: ts };
  }
  return reg;
}

export function lwwMerge<T>(a: LWWRegister<T>, b: LWWRegister<T>): LWWRegister<T> {
  if (!a.timestamp) return b;
  if (!b.timestamp) return a;
  return hlcCompare(a.timestamp, b.timestamp) >= 0 ? a : b;
}
