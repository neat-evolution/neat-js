import type { InitConfig } from '@neat-evolution/core'
import type { Population } from '@neat-evolution/evolution'
import { hashString } from '@neat-evolution/utils'

import { type Champion, explainGenomeVersion, type Hero } from './champion.ts'

/**
 * Raise this when a checkpoint of the last release can no longer be continued. Old checkpoints are
 * then ignored, not converted. When only the genomes changed, raise `GENOME_VERSION` instead.
 */
export const CHECKPOINT_VERSION = 3

/** The last finished generation of a run, as plain data. */
export interface EvolutionCheckpoint {
  version: typeof CHECKPOINT_VERSION
  /** The id of the algorithm that made it. */
  algorithm: string
  /** The inputs and outputs of the environment it was made for. */
  environment: InitConfig
  seed: string
  generation: number
  /** The best network of the last generation. */
  champion: Champion
  /** The best network of the whole run. */
  best: Champion
  /** Networks that proved themselves, the best one first. Only with `population.heroes`. */
  heroes?: Hero[]
  population: ReturnType<Population['toJSON']>
  /** What the schedule wants to keep. */
  schedule?: unknown
  /** Tells a complete checkpoint from a damaged one. */
  checksum: string
}

/** Why a session did not use the checkpoint that it was given. */
export interface IgnoredCheckpoint {
  /**
   * - `damaged`: it is not a checkpoint, or a part of it is missing or was changed.
   * - `version`: another release of this library made it.
   * - `algorithm`: another algorithm made it.
   * - `environment`: it was made for another number of inputs or outputs.
   */
  reason: 'damaged' | 'version' | 'algorithm' | 'environment'
  /** One sentence for a log. */
  message: string
}

export function sealCheckpoint(
  content: Omit<EvolutionCheckpoint, 'checksum'>
): EvolutionCheckpoint {
  return { ...content, checksum: checksumOf(content) }
}

/** Accepts anything that an app may have stored, and never throws. */
export function readCheckpoint(
  value: unknown,
  algorithm: string,
  environment: InitConfig
): EvolutionCheckpoint | IgnoredCheckpoint | undefined {
  if (value == null) return undefined
  if (typeof value !== 'object') {
    return {
      reason: 'damaged',
      message: `The checkpoint is a ${typeof value}, not an object. Was it parsed?`,
    }
  }
  const checkpoint = value as EvolutionCheckpoint
  const { version }: { version?: unknown } = checkpoint
  if (typeof version !== 'number') {
    return { reason: 'damaged', message: 'The object is not a checkpoint.' }
  }
  if (version !== CHECKPOINT_VERSION) {
    return {
      reason: 'version',
      message: `The checkpoint has version ${version}. This release reads version ${CHECKPOINT_VERSION}.`,
    }
  }
  if (!isIntact(checkpoint)) {
    return {
      reason: 'damaged',
      message: 'A part of the checkpoint is missing or was changed.',
    }
  }
  if (checkpoint.algorithm !== algorithm) {
    return {
      reason: 'algorithm',
      message: `The checkpoint was made by ${checkpoint.algorithm}, but this session uses ${algorithm}. Store the checkpoints of each algorithm under their own key.`,
    }
  }
  const problem = explainGenomeVersion(checkpoint.champion.genome)
  if (problem != null) return { reason: 'version', message: problem }
  const { inputs, outputs } = checkpoint.environment
  if (inputs !== environment.inputs || outputs !== environment.outputs) {
    return {
      reason: 'environment',
      message: `The checkpoint was made for ${inputs} inputs and ${outputs} outputs. This environment has ${environment.inputs} and ${environment.outputs}.`,
    }
  }
  return checkpoint
}

function isIntact(checkpoint: EvolutionCheckpoint): boolean {
  try {
    return checkpoint.checksum === checksumOf(checkpoint)
  } catch {
    return false // It holds something that a checkpoint never does, such as a loop.
  }
}

function checksumOf(content: Omit<EvolutionCheckpoint, 'checksum'>): string {
  const { algorithm, environment, seed, generation } = content
  const { champion, best, population, schedule, heroes } = content
  return hashString(
    JSON.stringify([
      [algorithm, environment, seed, generation],
      [champion, best, population, schedule],
      ...(heroes != null ? [heroes] : []),
    ])
  ).toString(36)
}
