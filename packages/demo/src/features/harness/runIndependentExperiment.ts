import type { Population } from '@neat-evolution/evolution'
import {
  type Champion,
  championExecutor,
  EvolutionSession,
  type EvolutionSessionOptions,
} from '@neat-evolution/evolution-session'
import type { StaticExecutor } from '@neat-evolution/executor'

export interface IndependentExperimentGeneration {
  /** Generation 0 is the first population, before any evolution. */
  generation: number
  selectionFitness: number
  targetReached: boolean
  elapsedMs: number
}

export interface IndependentExperimentSummary {
  selectionFitness: number
  targetFitness: number
  firstTargetGeneration: number | null
  evaluatedGenerations: number
  evolvedGenerations: number
  stopReason: 'target-reached' | 'max-generations'
  timeToTargetMs: number | null
  elapsedMs: number
}

export interface IndependentExperimentResult<
  HeldOut,
  Generation extends IndependentExperimentGeneration,
> {
  championGeneration: Generation
  generations: Generation[]
  heldOut: HeldOut
  summary: IndependentExperimentSummary
}

export interface IndependentExperimentOptions<
  HeldOut,
  Generation extends IndependentExperimentGeneration,
> {
  session: Omit<EvolutionSessionOptions, 'onGeneration'>
  /** How often the first population evolves, at most. */
  maxGenerations: number
  targetFitness: number
  /**
   * A second check for a champion that reaches the target. Its score may be luck, because it is the
   * best of many. Only a champion that passes counts, and the first one is the network of the run.
   */
  confirmTarget?: (executor: StaticExecutor) => boolean
  /** Earliest generation that may count as achievement. Defaults to zero. */
  minimumTargetGeneration?: number
  stopOnTarget?: boolean
  /** Adds what the task wants to know about each generation. */
  createGeneration?: (
    generation: IndependentExperimentGeneration,
    population: Population
  ) => Generation
  /** Scores the best network of the run on data that selection never saw. */
  evaluateChampion: (executor: StaticExecutor) => HeldOut
}

/**
 * Evolves a population whose networks are scored one by one, until it reaches a fitness or the last
 * generation. It then tests one network once on held-out data: the confirmed one, or else the one with
 * the best selection fitness.
 *
 * Tournaments need another way to choose a champion, because their scores cannot be compared
 * between generations.
 */
export async function runIndependentExperiment<
  HeldOut,
  Generation extends IndependentExperimentGeneration =
    IndependentExperimentGeneration,
>(
  options: IndependentExperimentOptions<HeldOut, Generation>
): Promise<IndependentExperimentResult<HeldOut, Generation>> {
  const { maxGenerations, targetFitness, stopOnTarget = true } = options
  const minimumTargetGeneration = options.minimumTargetGeneration ?? 0
  if (!Number.isInteger(maxGenerations) || maxGenerations < 0) {
    throw new Error('Experiment maxGenerations must be a non-negative integer')
  }

  const startedAt = performance.now()
  const elapsedMs = () => performance.now() - startedAt
  const generations: Generation[] = []
  const best: Array<{ champion: Champion; generation: Generation }> = []
  let confirmed: (typeof best)[number] | undefined
  const session = new EvolutionSession({
    ...options.session,
    onGeneration: ({ number, champion }) => {
      const base: IndependentExperimentGeneration = {
        generation: number - 1,
        selectionFitness: champion.fitness,
        targetReached:
          number - 1 >= minimumTargetGeneration &&
          champion.fitness >= targetFitness &&
          (options.confirmTarget?.(
            championExecutor(options.session.algorithm, champion)
          ) ??
            true),
        elapsedMs: elapsedMs(),
      }
      const { population } = session
      const generation =
        options.createGeneration != null && population != null
          ? options.createGeneration(base, population)
          : (base as Generation)
      generations.push(generation)
      if (options.confirmTarget != null && generation.targetReached) {
        confirmed ??= { champion, generation }
      }
      const previous = best.at(-1)?.generation.selectionFitness ?? -Infinity
      if (champion.fitness > previous) best.push({ champion, generation })
      if (stopOnTarget && generation.targetReached) void session.stop()
    },
  })
  await session.evolve({ generations: maxGenerations + 1 })

  const winner = confirmed ?? best.at(-1)
  if (winner == null) throw new Error('The experiment has no best network')
  const firstTarget = generations.find(({ targetReached }) => targetReached)
  const heldOut = options.evaluateChampion(
    championExecutor(options.session.algorithm, winner.champion)
  )
  return {
    championGeneration: winner.generation,
    generations,
    heldOut,
    summary: {
      selectionFitness: winner.champion.fitness,
      targetFitness,
      firstTargetGeneration: firstTarget?.generation ?? null,
      evaluatedGenerations: generations.length,
      evolvedGenerations: generations.length - 1,
      stopReason:
        stopOnTarget && firstTarget != null
          ? 'target-reached'
          : 'max-generations',
      timeToTargetMs: firstTarget?.elapsedMs ?? null,
      elapsedMs: elapsedMs(),
    },
  }
}
