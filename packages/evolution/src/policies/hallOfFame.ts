import type { RNG } from '@neat-evolution/utils'

import { euclideanDistance } from './novelty.ts'
import type { EvolutionPolicy } from './types.ts'

export interface HallOfFameEntry<T = unknown> {
  readonly generation: number
  readonly fitness: number
  readonly item: T
  readonly behavior?: readonly number[]
}

export interface HallOfFameData<T = unknown> {
  readonly version: 1
  readonly entries: Array<HallOfFameEntry<T>>
}

export interface HallOfFameOptions<T = unknown> {
  /** Only accept automatic snapshots when `generation % snapshotEvery === 0`. Default `10`. */
  snapshotEvery?: number
  /** Maximum number of entries retained in the rolling archive. Default `20`. */
  maxSize?: number
  /**
   * Minimum diversity distance required to admit a new entry relative to existing entries.
   * Uses `distanceFn` when provided, or Euclidean distance between `behavior` vectors.
   * Default `0` (no diversity filter).
   */
  minDistance?: number
  /** Optional custom distance function for diversity filtering between archived items. */
  distanceFn?: (a: T, b: T) => number
}

export interface HallOfFamePolicy<T = unknown> extends EvolutionPolicy {
  readonly name: 'hall-of-fame'
  /**
   * Attempts to add a champion snapshot to the rolling archive.
   * Returns `true` if admitted, `false` if skipped by `snapshotEvery` or `minDistance`.
   */
  snapshot(entry: HallOfFameEntry<T>, force?: boolean): boolean
  getEntries(): ReadonlyArray<HallOfFameEntry<T>>
  getSize(): number
  /** Samples up to `count` distinct entries without replacement using the provided `rng`. */
  sample(count: number, rng: RNG): Array<HallOfFameEntry<T>>
  /** Serializes the archive into a JSON-compatible checkpoint object. */
  toJSON(): HallOfFameData<T>
  /** Restores the archive from a serialized checkpoint object. */
  fromJSON(data: HallOfFameData<T>): void
  /** Clears all entries from the archive. */
  clear(): void
}

const DEFAULT_SNAPSHOT_EVERY = 10
const DEFAULT_MAX_SIZE = 20
const DEFAULT_MIN_DISTANCE = 0

/**
 * Hall of Fame policy (Rosin & Belew, 1997 / Stanley & Miikkulainen, 2004).
 *
 * Maintains a rolling, diversity-filtered archive of historical champions for competitive
 * evaluation and anti-forgetting in co-evolutionary games. Supports deterministic seeded
 * sampling and JSON checkpoint serialization.
 */
export function createHallOfFamePolicy<T = unknown>(
  options: HallOfFameOptions<T> = {}
): HallOfFamePolicy<T> {
  const snapshotEvery = Math.max(
    1,
    options.snapshotEvery ?? DEFAULT_SNAPSHOT_EVERY
  )
  const maxSize = Math.max(1, options.maxSize ?? DEFAULT_MAX_SIZE)
  const minDistance = options.minDistance ?? DEFAULT_MIN_DISTANCE
  const distanceFn = options.distanceFn

  const entries: Array<HallOfFameEntry<T>> = []

  const isDiverseEnough = (candidate: HallOfFameEntry<T>): boolean => {
    if (minDistance <= 0) return true
    for (const existing of entries) {
      if (distanceFn !== undefined) {
        if (distanceFn(candidate.item, existing.item) < minDistance) {
          return false
        }
      } else if (
        candidate.behavior !== undefined &&
        existing.behavior !== undefined
      ) {
        if (
          euclideanDistance(candidate.behavior, existing.behavior) < minDistance
        ) {
          return false
        }
      }
    }
    return true
  }

  return {
    name: 'hall-of-fame',
    snapshot(entry: HallOfFameEntry<T>, force = false): boolean {
      if (!force && entry.generation % snapshotEvery !== 0) {
        return false
      }
      if (!isDiverseEnough(entry)) {
        return false
      }
      entries.push(
        entry.behavior === undefined
          ? entry
          : { ...entry, behavior: [...entry.behavior] }
      )
      if (entries.length > maxSize) {
        entries.shift()
      }
      return true
    },
    getEntries: () => entries,
    getSize: () => entries.length,
    sample(count: number, rng: RNG): Array<HallOfFameEntry<T>> {
      const target = Math.min(Math.max(0, Math.floor(count)), entries.length)
      if (target === 0) return []
      const pool = [...entries]
      const result: Array<HallOfFameEntry<T>> = []
      for (let i = 0; i < target; i++) {
        const index = rng.genIntRange(0, pool.length)
        const picked = pool[index]
        if (picked !== undefined) {
          result.push(picked)
        }
        const last = pool.pop()
        if (index < pool.length && last !== undefined) {
          pool[index] = last
        }
      }
      return result
    },
    toJSON(): HallOfFameData<T> {
      return {
        version: 1,
        entries: entries.map((entry) =>
          entry.behavior === undefined
            ? { ...entry }
            : { ...entry, behavior: [...entry.behavior] }
        ),
      }
    },
    fromJSON(data: HallOfFameData<T>): void {
      if (data.version !== 1 || !Array.isArray(data.entries)) {
        throw new Error('Invalid Hall of Fame checkpoint data')
      }
      entries.length = 0
      const start = Math.max(0, data.entries.length - maxSize)
      for (let i = start; i < data.entries.length; i++) {
        const entry = data.entries[i]
        if (entry === undefined) continue
        entries.push(
          entry.behavior === undefined
            ? { ...entry }
            : { ...entry, behavior: [...entry.behavior] }
        )
      }
    },
    clear(): void {
      entries.length = 0
    },
  }
}
