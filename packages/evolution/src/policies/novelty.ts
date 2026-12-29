import type { EvolutionPolicy } from './types.ts'

export interface NoveltyPolicyOptions {
  /** Number of nearest neighbors used to compute sparseness. Default `15`. */
  k?: number
  /** Minimum novelty distance required to insert a descriptor into the archive. Default `0.5`. */
  archiveThreshold?: number
  /** Maximum number of behavior descriptors stored in the archive. Default `500`. */
  maxArchiveSize?: number
  /**
   * Weight for blending novelty with objective fitness:
   * `(1 - noveltyWeight) * fitness + noveltyWeight * normalizedNovelty`.
   * Default `0.5`.
   */
  noveltyWeight?: number
}

export interface NoveltyEvaluationEntry {
  readonly fitness: number
  readonly behavior: readonly number[]
}

export interface NoveltyPolicy extends EvolutionPolicy {
  readonly name: 'novelty'
  getArchive(): ReadonlyArray<readonly number[]>
  getArchiveSize(): number
  /**
   * Computes novelty distance for `descriptor` against `populationDescriptors ∪ archive`,
   * inserts a copy into the bounded archive if `novelty >= archiveThreshold`, and returns
   * the raw novelty distance.
   */
  record(
    descriptor: readonly number[],
    populationDescriptors?: ReadonlyArray<readonly number[]>
  ): number
  /**
   * Computes novelty scores for a full generation of entries, updates the archive for
   * qualifying behaviors, normalizes novelty to `[0, 1]` by the generation maximum,
   * and returns blended fitness scores.
   */
  evaluateGeneration(entries: ReadonlyArray<NoveltyEvaluationEntry>): number[]
  /** Clears all archived behavior descriptors. */
  clear(): void
}

const DEFAULT_K = 15
const DEFAULT_ARCHIVE_THRESHOLD = 0.5
const DEFAULT_MAX_ARCHIVE_SIZE = 500
const DEFAULT_NOVELTY_WEIGHT = 0.5

/** Euclidean distance between two behavior descriptor vectors. */
export function euclideanDistance(
  a: readonly number[],
  b: readonly number[]
): number {
  const len = Math.max(a.length, b.length)
  let sumSq = 0
  for (let i = 0; i < len; i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)
    sumSq += diff * diff
  }
  return Math.sqrt(sumSq)
}

/**
 * Computes the k-nearest-neighbor mean Euclidean distance (sparseness) of `descriptor`
 * against `populationDescriptors ∪ archive`.
 */
export function computeNovelty(
  descriptor: readonly number[],
  populationDescriptors: ReadonlyArray<readonly number[]>,
  archive: ReadonlyArray<readonly number[]>,
  k: number
): number {
  if (k <= 0) return 0
  const distances: number[] = []
  let skippedSelf = false
  for (const other of populationDescriptors) {
    if (!skippedSelf && other === descriptor) {
      skippedSelf = true
      continue
    }
    distances.push(euclideanDistance(descriptor, other))
  }
  for (const other of archive) {
    distances.push(euclideanDistance(descriptor, other))
  }
  if (distances.length === 0) return 0
  distances.sort((a, b) => a - b)
  const count = Math.min(k, distances.length)
  let sum = 0
  for (let i = 0; i < count; i++) {
    sum += distances[i] as number
  }
  return sum / count
}

/**
 * Novelty Search policy (Lehman & Stanley, 2008 / 2011).
 *
 * Maintains a bounded archive of behavior descriptors, computes k-nearest-neighbor Euclidean
 * novelty distance, and blends normalized novelty with objective fitness:
 * `(1 - noveltyWeight) * fitness + noveltyWeight * normalizedNovelty`.
 */
export function createNoveltyPolicy(
  options: NoveltyPolicyOptions = {}
): NoveltyPolicy {
  const k = options.k ?? DEFAULT_K
  const archiveThreshold = options.archiveThreshold ?? DEFAULT_ARCHIVE_THRESHOLD
  const maxArchiveSize = options.maxArchiveSize ?? DEFAULT_MAX_ARCHIVE_SIZE
  const noveltyWeight = Math.min(
    1,
    Math.max(0, options.noveltyWeight ?? DEFAULT_NOVELTY_WEIGHT)
  )

  const archive: Array<readonly number[]> = []

  const pushArchive = (descriptor: readonly number[]): void => {
    if (maxArchiveSize <= 0) return
    archive.push([...descriptor])
    if (archive.length > maxArchiveSize) {
      archive.shift()
    }
  }

  return {
    name: 'novelty',
    getArchive: () => archive,
    getArchiveSize: () => archive.length,
    record(descriptor, populationDescriptors = []): number {
      const novelty = computeNovelty(
        descriptor,
        populationDescriptors,
        archive,
        k
      )
      if (archive.length === 0 || novelty >= archiveThreshold) {
        pushArchive(descriptor)
      }
      return novelty
    },
    evaluateGeneration(
      entries: ReadonlyArray<NoveltyEvaluationEntry>
    ): number[] {
      if (entries.length === 0) return []
      const populationDescriptors = entries.map((entry) => entry.behavior)
      const novelties = entries.map((entry) =>
        computeNovelty(entry.behavior, populationDescriptors, archive, k)
      )

      let maxNovelty = 0
      for (let i = 0; i < novelties.length; i++) {
        const novelty = novelties[i] as number
        if (novelty > maxNovelty) maxNovelty = novelty
      }

      for (let i = 0; i < entries.length; i++) {
        const novelty = novelties[i] as number
        if (archive.length === 0 || novelty >= archiveThreshold) {
          pushArchive(populationDescriptors[i] as readonly number[])
        }
      }

      return entries.map((entry, i) => {
        const raw = novelties[i] as number
        const normalized = maxNovelty > 0 ? raw / maxNovelty : 0
        return (1 - noveltyWeight) * entry.fitness + noveltyWeight * normalized
      })
    },
    adjustFitness(organism): number | null {
      if (organism.fitness === null) return null
      if (organism.behavior === undefined) return organism.fitness
      const novelty = computeNovelty(organism.behavior, [], archive, k)
      const normalized = novelty / (1 + novelty)
      return (1 - noveltyWeight) * organism.fitness + noveltyWeight * normalized
    },
    clear(): void {
      archive.length = 0
    },
  }
}
