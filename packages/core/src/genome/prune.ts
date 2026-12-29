import type { Connections } from '../Connections.ts'
import type { LinkKey } from '../link/linkRefToKey.ts'
import type { NodeKey } from '../node/nodeRefToKey.ts'

/** Default minimum absolute weight kept by `pruneLinkWeights` and `pruneGenome`. */
export const DEFAULT_PRUNE_MIN_WEIGHT = 0.05

/** Default minimum number of strongest links retained even if below `minWeight`. */
export const DEFAULT_PRUNE_MIN_LINKS = 40

/** Minimal link shape accepted by `pruneLinkWeights`. */
export interface PrunableLink {
  from: NodeKey
  to: NodeKey
  weight: number
  recurrent?: boolean
}

/** Options controlling weak-link pruning. */
export interface PruneLinkOptions {
  /** Drop links whose `|weight|` is strictly below this threshold (default `0.05`). */
  minWeight?: number
  /** Always keep at least this many strongest links even if below `minWeight` (default `40`). */
  minLinks?: number
  /** Output node keys whose incoming connectivity should be preserved if currently connected. */
  outputKeys?: ReadonlySet<NodeKey>
}

/** Minimal genome shape accepted by `pruneGenome`. */
export interface PrunableGenome {
  readonly inputs: Map<NodeKey, unknown>
  readonly hiddenNodes: Map<NodeKey, unknown>
  readonly outputs: Map<NodeKey, unknown>
  readonly links: Map<LinkKey, PrunableLink>
  readonly connections: Connections<NodeKey, number>
}

/** Summary returned by `pruneGenome`. */
export interface PruneGenomeResult {
  /** Total links removed, including links dropped when orphaned hidden nodes are cleaned up. */
  removedLinks: number
  /** Number of orphaned hidden nodes removed. */
  removedHiddenNodes: number
  /** Number of links remaining after pruning. */
  remainingLinks: number
  /** Number of hidden nodes remaining after pruning. */
  remainingHiddenNodes: number
}

function assertValidOptions(minWeight: number, minLinks: number): void {
  if (!Number.isFinite(minWeight) || minWeight < 0) {
    throw new Error(
      `minWeight must be a finite number >= 0, got ${String(minWeight)}`
    )
  }
  if (!Number.isInteger(minLinks) || minLinks < 0) {
    throw new Error(`minLinks must be an integer >= 0, got ${String(minLinks)}`)
  }
}

/**
 * Selects the indices of links to retain according to `minWeight`, output preservation,
 * and `minLinks` floor. Ties are broken deterministically by original index ascending.
 */
function selectKeptLinkIndices(
  links: readonly PrunableLink[],
  options?: PruneLinkOptions
): Set<number> {
  const minWeight = options?.minWeight ?? DEFAULT_PRUNE_MIN_WEIGHT
  const minLinks = options?.minLinks ?? DEFAULT_PRUNE_MIN_LINKS
  assertValidOptions(minWeight, minLinks)

  const kept = new Set<number>()
  if (links.length === 0) return kept

  if (links.length <= minLinks) {
    for (let i = 0; i < links.length; i++) {
      kept.add(i)
    }
    return kept
  }

  // 1. Keep every link meeting the magnitude threshold.
  for (let i = 0; i < links.length; i++) {
    const link = links[i]
    if (link !== undefined && Math.abs(link.weight) >= minWeight) {
      kept.add(i)
    }
  }

  // 2. Output preservation: never disconnect an output that currently has incoming links.
  const outputKeys = options?.outputKeys
  if (outputKeys !== undefined && outputKeys.size > 0) {
    const coveredOutputs = new Set<NodeKey>()
    const bestIncoming = new Map<
      NodeKey,
      { index: number; absWeight: number }
    >()

    for (let i = 0; i < links.length; i++) {
      const link = links[i]
      if (link === undefined || !outputKeys.has(link.to)) continue

      if (kept.has(i)) {
        coveredOutputs.add(link.to)
        continue
      }

      const absWeight = Math.abs(link.weight)
      const current = bestIncoming.get(link.to)
      if (current === undefined || absWeight > current.absWeight) {
        bestIncoming.set(link.to, { index: i, absWeight })
      }
    }

    for (const [outputKey, candidate] of bestIncoming) {
      if (!coveredOutputs.has(outputKey)) {
        kept.add(candidate.index)
      }
    }
  }

  // 3. Enforce the minLinks floor with the strongest remaining links.
  const targetMin = Math.min(minLinks, links.length)
  if (kept.size < targetMin) {
    const unkept: Array<{ index: number; absWeight: number }> = []
    for (let i = 0; i < links.length; i++) {
      if (kept.has(i)) continue
      const link = links[i]
      if (link !== undefined) {
        unkept.push({ index: i, absWeight: Math.abs(link.weight) })
      }
    }
    unkept.sort((a, b) => b.absWeight - a.absWeight || a.index - b.index)

    for (const candidate of unkept) {
      if (kept.size >= targetMin) break
      kept.add(candidate.index)
    }
  }

  return kept
}

/**
 * Deterministically filters a list of links, dropping weak links (`|weight| < minWeight`)
 * while preserving connected outputs (when `outputKeys` is provided) and keeping at least
 * `minLinks` strongest links. Original relative order is preserved.
 */
export function pruneLinkWeights<L extends PrunableLink>(
  links: readonly L[],
  options?: PruneLinkOptions
): L[] {
  const kept = selectKeptLinkIndices(links, options)
  const result: L[] = []
  for (let i = 0; i < links.length; i++) {
    const link = links[i]
    if (link !== undefined && kept.has(i)) {
      result.push(link)
    }
  }
  return result
}

/**
 * Prunes weak links from a genome in place and removes any orphaned hidden nodes
 * that lose all incoming or outgoing paths.
 *
 * Input and output nodes are never removed. When an output currently has incoming
 * links, its strongest incoming link is preserved during the weak-link pass.
 */
export function pruneGenome(
  genome: PrunableGenome,
  options?: Omit<PruneLinkOptions, 'outputKeys'>
): PruneGenomeResult {
  const initialLinks = genome.links.size
  const initialHiddenNodes = genome.hiddenNodes.size

  const outputKeys = new Set<NodeKey>(genome.outputs.keys())
  const entries = Array.from(genome.links.entries())
  const links = entries.map(([, link]) => link)

  const kept = selectKeptLinkIndices(links, {
    ...options,
    outputKeys,
  })

  for (let i = 0; i < entries.length; i++) {
    if (kept.has(i)) continue
    const entry = entries[i]
    if (entry === undefined) continue
    const [linkKey, link] = entry
    genome.links.delete(linkKey)
    if (link.recurrent !== true) {
      genome.connections.delete(link.from, link.to)
    }
  }

  // Fixed-point cleanup of hidden nodes missing either incoming or outgoing links.
  let removedHidden = false
  let changed = true
  while (changed) {
    changed = false
    const hasIncoming = new Set<NodeKey>()
    const hasOutgoing = new Set<NodeKey>()
    for (const link of genome.links.values()) {
      hasOutgoing.add(link.from)
      hasIncoming.add(link.to)
    }

    const orphanKeys: NodeKey[] = []
    for (const nodeKey of genome.hiddenNodes.keys()) {
      if (!hasIncoming.has(nodeKey) || !hasOutgoing.has(nodeKey)) {
        orphanKeys.push(nodeKey)
      }
    }

    if (orphanKeys.length > 0) {
      changed = true
      removedHidden = true
      const orphanSet = new Set(orphanKeys)
      for (const nodeKey of orphanKeys) {
        genome.hiddenNodes.delete(nodeKey)
        genome.connections.deleteNode(nodeKey)
      }
      for (const [linkKey, link] of genome.links) {
        if (orphanSet.has(link.from) || orphanSet.has(link.to)) {
          genome.links.delete(linkKey)
        }
      }
    }
  }

  if (removedHidden) {
    genome.connections.rebuildNodeKeyCache()
    genome.connections.rebuildLinkKeyCache()
  }

  return {
    removedLinks: initialLinks - genome.links.size,
    removedHiddenNodes: initialHiddenNodes - genome.hiddenNodes.size,
    remainingLinks: genome.links.size,
    remainingHiddenNodes: genome.hiddenNodes.size,
  }
}
