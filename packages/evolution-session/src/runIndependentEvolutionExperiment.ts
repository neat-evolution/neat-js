import type { AlgorithmContext } from '@neat-evolution/core'
import type { Organism } from '@neat-evolution/evolution'
import type { EvolutionSession } from './EvolutionSession.js'

export interface IndependentExperimentGeneration {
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

export interface IndependentExperimentChampionContext<
  Ctx extends AlgorithmContext,
  Generation extends IndependentExperimentGeneration,
> {
  champion: Organism<Ctx>
  championGeneration: Generation
  generations: readonly Generation[]
  session: EvolutionSession<Ctx>
}

export interface IndependentExperimentResult<
  Ctx extends AlgorithmContext,
  HeldOut,
  Generation extends IndependentExperimentGeneration,
> {
  champion: Organism<Ctx>
  championGeneration: Generation
  generations: Generation[]
  heldOut: HeldOut
  summary: IndependentExperimentSummary
}

export interface IndependentExperimentOptions<
  Ctx extends AlgorithmContext,
  HeldOut,
  Generation extends IndependentExperimentGeneration,
> {
  session: EvolutionSession<Ctx>
  maxGenerations: number
  targetFitness: number
  /** Earliest generation that may count as achievement. Defaults to zero. */
  minimumTargetGeneration?: number
  stopOnTarget?: boolean
  label?: string
  createGeneration?: (
    generation: IndependentExperimentGeneration,
    best: Organism<Ctx>,
    session: EvolutionSession<Ctx>
  ) => Generation
  evaluateChampion: (
    context: IndependentExperimentChampionContext<Ctx, Generation>
  ) => HeldOut | Promise<HeldOut>
}

/**
 * Run the common lifecycle for an independently evaluated population.
 *
 * Generation zero is the primed population's first evaluation. Each following
 * generation performs exactly one evolution step. The best selection-fitness
 * organism is retained for one task-defined held-out evaluation, and the
 * session is always terminated after that evaluation or any failure.
 *
 * Tournament and coevolution schedules have different champion semantics and
 * intentionally do not use this runner.
 */
export async function runIndependentEvolutionExperiment<
  Ctx extends AlgorithmContext,
  HeldOut,
  Generation extends
    IndependentExperimentGeneration = IndependentExperimentGeneration,
>(
  options: IndependentExperimentOptions<Ctx, HeldOut, Generation>
): Promise<IndependentExperimentResult<Ctx, HeldOut, Generation>> {
  if (!Number.isInteger(options.maxGenerations) || options.maxGenerations < 0) {
    throw new Error('Experiment maxGenerations must be a non-negative integer')
  }
  if (!Number.isFinite(options.targetFitness)) {
    throw new Error('Experiment targetFitness must be finite')
  }
  const minimumTargetGeneration = options.minimumTargetGeneration ?? 0
  if (
    !Number.isInteger(minimumTargetGeneration) ||
    minimumTargetGeneration < 0
  ) {
    throw new Error(
      'Experiment minimumTargetGeneration must be a non-negative integer'
    )
  }

  const startedAt = performance.now()
  const stopOnTarget = options.stopOnTarget ?? true
  const label = options.label ?? 'Experiment'

  const createGeneration = (
    generation: number,
    best: Organism<Ctx>
  ): Generation => {
    const selectionFitness = best.fitness ?? 0
    const base: IndependentExperimentGeneration = {
      generation,
      selectionFitness,
      targetReached:
        generation >= minimumTargetGeneration &&
        selectionFitness >= options.targetFitness,
      elapsedMs: performance.now() - startedAt,
    }
    return options.createGeneration == null
      ? (base as Generation)
      : options.createGeneration(base, best, options.session)
  }

  try {
    await options.session.initializePopulation()
    const initialBest = options.session.currentPopulation?.best()
    if (initialBest == null) {
      throw new Error(`${label} population produced no initial best organism`)
    }

    const generations: Generation[] = []
    let champion = initialBest
    let championGeneration = createGeneration(0, initialBest)
    generations.push(championGeneration)
    let firstTargetGeneration = championGeneration.targetReached ? 0 : null
    let timeToTargetMs = championGeneration.targetReached
      ? championGeneration.elapsedMs
      : null

    for (
      let generation = 1;
      generation <= options.maxGenerations &&
      (!stopOnTarget || firstTargetGeneration === null);
      generation++
    ) {
      const generationBest = await options.session.evolve({ iterations: 1 })
      if (generationBest == null) {
        throw new Error(
          `${label} population produced no best organism in generation ${generation}`
        )
      }
      const generationResult = createGeneration(generation, generationBest)
      generations.push(generationResult)
      if (
        generationResult.selectionFitness > championGeneration.selectionFitness
      ) {
        champion = generationBest
        championGeneration = generationResult
      }
      if (generationResult.targetReached && firstTargetGeneration === null) {
        firstTargetGeneration = generation
        timeToTargetMs = generationResult.elapsedMs
      }
    }

    const heldOut = await options.evaluateChampion({
      champion,
      championGeneration,
      generations,
      session: options.session,
    })
    const targetStopped = stopOnTarget && firstTargetGeneration !== null

    return {
      champion,
      championGeneration,
      generations,
      heldOut,
      summary: {
        selectionFitness: championGeneration.selectionFitness,
        targetFitness: options.targetFitness,
        firstTargetGeneration,
        evaluatedGenerations: generations.length,
        evolvedGenerations: generations.length - 1,
        stopReason: targetStopped ? 'target-reached' : 'max-generations',
        timeToTargetMs,
        elapsedMs: performance.now() - startedAt,
      },
    }
  } finally {
    await options.session.terminate()
  }
}
