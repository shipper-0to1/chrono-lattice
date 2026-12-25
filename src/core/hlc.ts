/**
 * Hybrid Logical Clock (HLC)
 * Combines physical time with a logical counter so that:
 *   - timestamps remain close to wall-clock time
 *   - causality is still captured even when clocks drift
 * Reference: Kulkarni et al. / CockroachDB HLC
 */

export interface HLC {
  /** Wall-clock milliseconds since epoch (or simulated) */
  wall: number;
  /** Logical counter that increments on same-wall events */
  logical: number;
  /** Node that produced this timestamp */
  nodeId: string;
}

export function hlcNow(nodeId: string, last?: HLC, physicalNow = Date.now()): HLC {
  if (!last) {
    return { wall: physicalNow, logical: 0, nodeId };
  }
  if (physicalNow > last.wall) {
    return { wall: physicalNow, logical: 0, nodeId };
  }
  // Same or behind physical time → bump logical
  return { wall: last.wall, logical: last.logical + 1, nodeId };
}

export function hlcReceive(
  local: HLC,
  remote: HLC,
  physicalNow = Date.now()
): HLC {
  const maxWall = Math.max(local.wall, remote.wall, physicalNow);
  let logical = 0;
  if (maxWall === local.wall && maxWall === remote.wall) {
    logical = Math.max(local.logical, remote.logical) + 1;
  } else if (maxWall === local.wall) {
    logical = local.logical + 1;
  } else if (maxWall === remote.wall) {
    logical = remote.logical + 1;
  }
  return { wall: maxWall, logical, nodeId: local.nodeId };
}

export function hlcCompare(a: HLC, b: HLC): number {
  if (a.wall !== b.wall) return a.wall - b.wall;
  if (a.logical !== b.logical) return a.logical - b.logical;
  return a.nodeId < b.nodeId ? -1 : a.nodeId > b.nodeId ? 1 : 0;
}

export function hlcToString(h: HLC): string {
  return `${h.wall}.${h.logical}@${h.nodeId}`;
}

export function hlcFromString(s: string): HLC {
  const [timePart, nodeId] = s.split('@');
  const [wall, logical] = timePart.split('.').map(Number);
  return { wall, logical, nodeId };
}
