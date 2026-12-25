import { createRNG } from '@neat-evolution/utils'

import {
  defaultEvolutionOptions,
  type EvolutionOptions,
} from './EvolutionOptions.ts'
import { logger, tui } from './logger.ts'
import type { Organism } from './Organism.ts'
import type { Population } from './Population.ts'
import type { GenerationRecord } from './records/GenerationRecord.ts'
import type { RunSummaryRecord } from './records/RunSummaryRecord.ts'

/** Evolves a population in this thread until a limit, and returns its best network ever. */
export const evolve = async <
  P extends Population<any>,
  O extends Organism<any> = Organism<any>,
>(
  population: P,
  options: Partial<EvolutionOptions<P>> = {}
): Promise<O | undefined> => {
  const { generations, secondsLimit, patience, logInterval } = {
    ...defaultEvolutionOptions,
    ...options,
  }
  const { afterEvaluate, signal, telemetry } = options
  const rootRng = options.rng ?? createRNG()
  const print = (...lines: string[]): void => {
    if (logInterval > 0) for (const line of lines) tui.log(line)
  }

  const startTime = Date.now()
  let bestFitness = -Infinity
  let bestIteration = -1
  let bestOrganism: O | undefined
  let stopReason: RunSummaryRecord['stopReason'] = 'completed'
  let completedIterations = 0

  for (
    let iteration = 0;
    generations <= 0 || iteration < generations;
    iteration++
  ) {
    const iterationStartTime = Date.now()

    // Check abort/timeout before doing work
    if (signal?.aborted === true) {
      logger.log('🛑 Evolution aborted')
      stopReason = 'aborted'
      break
    }
    if (secondsLimit > 0 && Date.now() - startTime >= secondsLimit * 1000) {
      logger.log(`⌛ seconds limit ${secondsLimit} reached`)
      stopReason = 'timeout'
      break
    }

    const generationRng = rootRng.derive(`generation:${iteration}`)
    if (population.isNew) {
      await population.start(generationRng.derive('start'))
    } else {
      await population.evolve(generationRng.derive('reproduction'))
    }
    await population.evaluate(generationRng.derive('evaluation'))
    afterEvaluate?.(population, iteration)

    // Post-evaluation record keeping
    const best = population.best() as O
    const currentFitness = best.fitness ?? 0
    if (currentFitness > bestFitness) {
      bestFitness = currentFitness
      bestOrganism = best
      bestIteration = iteration
      print(`🌟 New best ${bestFitness} in iteration ${bestIteration}`, `---`)
    }
    completedIterations = iteration + 1

    const iterationMs = Date.now() - iterationStartTime
    const speciesSizes = Array.from(
      population.species.values(),
      ({ organisms }) => organisms.length
    )
    if (iteration % logInterval === 0) {
      print(
        `Iter: ${iteration}`,
        `fitness: ${currentFitness}`,
        `best: ${bestFitness} in iteration ${bestIteration}`,
        'genome:',
        ` hiddenNodes: ${best.genome.hiddenNodes.size}`,
        ` links: ${best.genome.links.size}`,
        `Population(species: ${population.species.size}, extinct: ${
          population.extinctSpecies.size
        }) ${speciesSizes.join(' ')}`,
        `took ${iterationMs}ms`,
        '---'
      )
    }
    if (telemetry?.wants('generation') === true) {
      const record: GenerationRecord = {
        iteration,
        fitness: best.fitness ?? null,
        bestFitness,
        bestIteration,
        speciesCount: population.species.size,
        extinctSpeciesCount: population.extinctSpecies.size,
        speciesSizes,
        hiddenNodes: best.genome.hiddenNodes.size,
        links: best.genome.links.size,
        iterationMs,
        totalMs: Date.now() - startTime,
      }
      telemetry.record('generation', record)
    }

    if (patience > 0 && iteration - bestIteration >= patience) {
      logger.log(`🥵 early stop after ${completedIterations} iterations`)
      stopReason = 'early-stop'
      break
    }
  }

  if (telemetry?.wants('run-summary') === true) {
    const summary: RunSummaryRecord = {
      totalIterations: completedIterations,
      totalMs: Date.now() - startTime,
      bestFitness,
      bestIteration,
      stopReason,
    }
    telemetry.record('run-summary', summary)
  }

  print(
    `ended after ${Date.now() - startTime}ms`,
    `🏆 best fitness: ${bestFitness}`
  )
  return bestOrganism
}
