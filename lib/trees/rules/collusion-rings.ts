import { verificationV2Config } from "@/config/rules";

export type VerificationEdge = Readonly<{
  planterId: string;
  verifierId: string;
}>;

export type DetectedCollusionCluster = Readonly<{
  clusterKey: string;
  userIds: readonly string[];
  internalEdges: number;
  totalIncidentEdges: number;
  internalEdgeRatio: number;
}>;

export type DetectCollusionRingsOptions = Readonly<{
  minSize?: number;
  maxSize?: number;
  internalRatio?: number;
  minClusterSize?: number;
  maxClusterSize?: number;
  internalRatioThreshold?: number;
  collusionClusterMinSize?: number;
  collusionClusterMaxSize?: number;
  collusionClusterInternalRatio?: number;
}>;

type NormalizedEdge = Readonly<{
  a: string;
  b: string;
}>;

type WeightedAdjacency = Map<string, Map<string, number>>;

const FRINGE_INTERNAL_SHARE = 0.5;
const HASH_UNIT_MAX = 4294967296;

function hashString32(value: string, seed: number): string {
  let hash = seed >>> 0;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
    hash >>>= 0;
  }
  return hash.toString(16).padStart(8, "0");
}

function hashUnitInterval(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
    hash >>>= 0;
  }
  return hash / HASH_UNIT_MAX;
}

export function computeCollusionClusterKey(
  userIds: readonly string[],
): string {
  const sorted = [...new Set(userIds)].sort();
  const payload = sorted.join("\u001f");
  return `collusion:${hashString32(payload, 0x811c9dc5)}${hashString32(
    payload,
    0x9e3779b9,
  )}`;
}

/**
 * Deterministic hash split so retries of `applyMilestoneScreen` stay
 * idempotent for the same milestone id.
 */
export function shouldRouteCollusionFlaggedToJury(
  milestoneId: string,
): boolean {
  return (
    hashUnitInterval(milestoneId) <
    verificationV2Config.collusionFlaggedJuryRouteRate
  );
}

function buildAdjacency(edges: readonly NormalizedEdge[]): WeightedAdjacency {
  const adjacency: WeightedAdjacency = new Map();
  for (const edge of edges) {
    let aNeighbors = adjacency.get(edge.a);
    if (!aNeighbors) {
      aNeighbors = new Map();
      adjacency.set(edge.a, aNeighbors);
    }
    aNeighbors.set(edge.b, (aNeighbors.get(edge.b) ?? 0) + 1);

    let bNeighbors = adjacency.get(edge.b);
    if (!bNeighbors) {
      bNeighbors = new Map();
      adjacency.set(edge.b, bNeighbors);
    }
    bNeighbors.set(edge.a, (bNeighbors.get(edge.a) ?? 0) + 1);
  }
  return adjacency;
}

function connectedComponents(adjacency: WeightedAdjacency): string[][] {
  const visited = new Set<string>();
  const components: string[][] = [];
  for (const start of adjacency.keys()) {
    if (visited.has(start)) {
      continue;
    }
    const stack = [start];
    visited.add(start);
    const component: string[] = [];
    while (stack.length > 0) {
      const node = stack.pop()!;
      component.push(node);
      for (const neighbor of adjacency.get(node)?.keys() ?? []) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          stack.push(neighbor);
        }
      }
    }
    component.sort();
    components.push(component);
  }
  return components;
}

/**
 * Iteratively strips degree-0/1 fringe leaves so a single edge to an
 * outsider does not drag the outsider into a candidate cluster. Returns
 * the >=2-core.
 */
function pruneToTwoCore(
  nodes: readonly string[],
  adjacency: WeightedAdjacency,
): string[] {
  const alive = new Set(nodes);
  const degreeWithinAlive = (node: string): number => {
    let degree = 0;
    for (const neighbor of adjacency.get(node)?.keys() ?? []) {
      if (alive.has(neighbor)) {
        degree += 1;
      }
    }
    return degree;
  };
  const queue: string[] = [];
  for (const node of nodes) {
    if (degreeWithinAlive(node) < 2) {
      queue.push(node);
    }
  }
  while (queue.length > 0) {
    const node = queue.pop()!;
    if (!alive.has(node)) {
      continue;
    }
    if (degreeWithinAlive(node) >= 2) {
      continue;
    }
    alive.delete(node);
    for (const neighbor of adjacency.get(node)?.keys() ?? []) {
      if (alive.has(neighbor) && degreeWithinAlive(neighbor) < 2) {
        queue.push(neighbor);
      }
    }
  }
  return [...alive].sort();
}

function edgeKey(a: string, b: string): string {
  return a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
}

/**
 * Graph-theoretic bridges are exactly edges that are not part of any
 * cycle — in a simple undirected graph their endpoints also share no
 * common neighbor. Removing them separates a ring from an attached
 * large community without breaking cycles inside either piece.
 */
function findBridgeEdges(
  nodes: readonly string[],
  adjacency: WeightedAdjacency,
): Set<string> {
  const nodeSet = new Set(nodes);
  const discoveredAt = new Map<string, number>();
  const lowLink = new Map<string, number>();
  const bridges = new Set<string>();
  let timer = 0;

  const visit = (node: string, parent: string | null): void => {
    discoveredAt.set(node, timer);
    lowLink.set(node, timer);
    timer += 1;
    for (const neighbor of adjacency.get(node)?.keys() ?? []) {
      if (!nodeSet.has(neighbor)) {
        continue;
      }
      if (!discoveredAt.has(neighbor)) {
        visit(neighbor, node);
        lowLink.set(
          node,
          Math.min(lowLink.get(node)!, lowLink.get(neighbor)!),
        );
        if (lowLink.get(neighbor)! > discoveredAt.get(node)!) {
          bridges.add(edgeKey(node, neighbor));
        }
      } else if (neighbor !== parent) {
        lowLink.set(
          node,
          Math.min(lowLink.get(node)!, discoveredAt.get(neighbor)!),
        );
      }
    }
  };

  for (const node of nodes) {
    if (!discoveredAt.has(node)) {
      visit(node, null);
    }
  }
  return bridges;
}

function splitByBridgeEdges(
  nodes: readonly string[],
  adjacency: WeightedAdjacency,
  bridges: ReadonlySet<string>,
): string[][] {
  const nodeSet = new Set(nodes);
  const visited = new Set<string>();
  const pieces: string[][] = [];
  for (const start of nodes) {
    if (visited.has(start)) {
      continue;
    }
    const stack = [start];
    visited.add(start);
    const piece: string[] = [];
    while (stack.length > 0) {
      const node = stack.pop()!;
      piece.push(node);
      for (const neighbor of adjacency.get(node)?.keys() ?? []) {
        if (!nodeSet.has(neighbor) || visited.has(neighbor)) {
          continue;
        }
        if (bridges.has(edgeKey(node, neighbor))) {
          continue;
        }
        visited.add(neighbor);
        stack.push(neighbor);
      }
    }
    piece.sort();
    pieces.push(piece);
  }
  return pieces;
}

function splitOversizedPiece(
  nodes: readonly string[],
  adjacency: WeightedAdjacency,
): string[][] {
  const bridges = findBridgeEdges(nodes, adjacency);
  if (bridges.size === 0) {
    return [[...nodes]];
  }
  return splitByBridgeEdges(nodes, adjacency, bridges);
}

/**
 * Iteratively drops fringe nodes whose weighted edges to the current
 * candidate are below 50% of all incident edges in the full 30-day graph.
 */
function pruneFringeBelowInternalShare(
  nodes: readonly string[],
  adjacency: WeightedAdjacency,
): string[] {
  const alive = new Set(nodes);
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of [...alive]) {
      let internalWeight = 0;
      let totalWeight = 0;
      for (const [neighbor, weight] of adjacency.get(node) ?? []) {
        totalWeight += weight;
        if (alive.has(neighbor)) {
          internalWeight += weight;
        }
      }
      const share = totalWeight > 0 ? internalWeight / totalWeight : 0;
      if (share < FRINGE_INTERNAL_SHARE) {
        alive.delete(node);
        changed = true;
      }
    }
  }
  return [...alive].sort();
}

function extractCandidateClusters(
  adjacency: WeightedAdjacency,
  minSize: number,
  maxSize: number,
): string[][] {
  const candidates: string[][] = [];
  for (const component of connectedComponents(adjacency)) {
    const core = pruneToTwoCore(component, adjacency);
    if (core.length < minSize) {
      continue;
    }
    const pieces =
      core.length > maxSize
        ? splitOversizedPiece(core, adjacency)
        : [core];
    for (const piece of pieces) {
      if (piece.length < minSize) {
        continue;
      }
      if (piece.length <= maxSize) {
        candidates.push(piece);
        continue;
      }
      const pruned = pruneFringeBelowInternalShare(piece, adjacency);
      if (pruned.length >= minSize && pruned.length <= maxSize) {
        candidates.push(pruned);
      }
    }
  }
  return candidates;
}

export function detectCollusionRings(
  edges: readonly VerificationEdge[],
  options: DetectCollusionRingsOptions = {},
): readonly DetectedCollusionCluster[] {
  const minSize =
    options.minSize ??
    options.minClusterSize ??
    options.collusionClusterMinSize ??
    verificationV2Config.collusionClusterMinSize;
  const maxSize =
    options.maxSize ??
    options.maxClusterSize ??
    options.collusionClusterMaxSize ??
    verificationV2Config.collusionClusterMaxSize;
  const internalRatio =
    options.internalRatio ??
    options.internalRatioThreshold ??
    options.collusionClusterInternalRatio ??
    verificationV2Config.collusionClusterInternalRatio;

  const normalizedEdges: NormalizedEdge[] = [];
  for (const edge of edges) {
    if (edge.planterId === edge.verifierId) {
      continue;
    }
    if (edge.planterId.length === 0 || edge.verifierId.length === 0) {
      continue;
    }
    normalizedEdges.push({ a: edge.planterId, b: edge.verifierId });
  }
  if (normalizedEdges.length === 0) {
    return [];
  }

  const adjacency = buildAdjacency(normalizedEdges);
  const candidateSets = extractCandidateClusters(
    adjacency,
    minSize,
    maxSize,
  );
  const clusters = new Map<string, DetectedCollusionCluster>();

  for (const candidate of candidateSets) {
    const userIds = [...new Set(candidate)].sort();
    if (userIds.length < minSize || userIds.length > maxSize) {
      continue;
    }
    const members = new Set(userIds);
    let internalEdges = 0;
    let totalIncidentEdges = 0;
    for (const edge of normalizedEdges) {
      const aInternal = members.has(edge.a);
      const bInternal = members.has(edge.b);
      if (aInternal && bInternal) {
        internalEdges += 1;
      }
      if (aInternal || bInternal) {
        totalIncidentEdges += 1;
      }
    }
    if (totalIncidentEdges === 0) {
      continue;
    }
    const internalEdgeRatio = internalEdges / totalIncidentEdges;
    if (!(internalEdgeRatio > internalRatio)) {
      continue;
    }
    const dedupeKey = userIds.join("\u0000");
    if (!clusters.has(dedupeKey)) {
      clusters.set(dedupeKey, {
        clusterKey: computeCollusionClusterKey(userIds),
        userIds,
        internalEdges,
        totalIncidentEdges,
        internalEdgeRatio,
      });
    }
  }

  return [...clusters.values()].sort((left, right) => {
    if (left.clusterKey !== right.clusterKey) {
      return left.clusterKey.localeCompare(right.clusterKey);
    }
    return (left.userIds[0] ?? "").localeCompare(right.userIds[0] ?? "");
  });
}
