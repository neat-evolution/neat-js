import { muteChannel } from '@neat-evolution/logger'
import { createRNG } from '@neat-evolution/utils'

import type { EvolutionOptions } from './EvolutionOptions.js'
import { logger, tui } from './logger.js'
import type { Organism } from './Organism.js'
import type { Population } from './Population.js'
import type { GenerationRecord } from './records/GenerationRecord.js'
import type { RunSummaryRecord } from './records/RunSummaryRecord.js'

export const evolve = async <
  P extends Population<any>,
  O extends Organism<any> = Organism<any>,
>(
  population: P,
  options: EvolutionOptions<P, O>
): Promise<O | undefined> => {
  if (options.quiet === true) {
    muteChannel('neat:evolution:tui')
  }
  const iterations =
    options.iterations > 0 ? options.iterations : Number.MAX_SAFE_INTEGER
  const iterationOffset = options.iterationOffset ?? 0
  if (!Number.isSafeInteger(iterationOffset) || iterationOffset < 0) {
    throw new Error('Evolution iteration offset must be non-negative')
  }

  const startTime = Date.now()
  let bestFitness = -Infinity
  let bestIteration = -1
  let bestOrganism: O | undefined
  let earlyStopReferenceFitness = -Infinity
  let nonImprovingIterations = 0
  let stopReason: RunSummaryRecord['stopReason'] = 'completed'
  let completedIterations = 0
  let prevLogTime = startTime

  for (let i = 0; i < iterations; i++) {
    const iteration = iterationOffset + i
    const iterationStartTime = Date.now()

    // Check abort/timeout before doing work
    if (options.signal?.aborted === true) {
      logger.log('🛑 Evolution aborted')
      stopReason = 'aborted'
      break
    }
    if (
      options.secondsLimit > 0 &&
      Date.now() - startTime >= (options.secondsLimit + 3) * 1000
    ) {
      logger.log(`⌛ seconds limit ${options.secondsLimit} reached`)
      stopReason = 'timeout'
      break
    }

    options.onIterationStart?.(population, iteration)

    // Mutate: initial mutations for i===0, or single mutation for i>0
    const rootRng = options.rng ?? createRNG()
    const generationRng = rootRng.derive(`generation:${iteration}`)
    if (i === 0 && options.initialMutations > 0) {
      for (let pass = 0; pass < options.initialMutations; pass++) {
        await population.mutate(generationRng.derive(`mutation:${pass}`))
      }
    } else {
      await population.evolve(generationRng.derive('reproduction'))
    }

    const afterEvolveCallback = options.afterEvolve
    if (afterEvolveCallback != null) {
      const afterEvolveInterval = options.afterEvolveInterval ?? 1
      if (iteration % afterEvolveInterval === 0) {
        afterEvolveCallback(population, iteration)
      }
    }

    // Evaluate
    await population.evaluate(generationRng.derive('evaluation'))
    const afterEvaluateCallback = options.afterEvaluate
    if (afterEvaluateCallback != null) {
      const afterEvaluateInterval = options.afterEvaluateInterval ?? 1
      if (iteration % afterEvaluateInterval === 0) {
        afterEvaluateCallback(population, iteration)
      }
    }

    // Post-evaluation record keeping
    const best = population.best() as O

    const currentFitness = best.fitness ?? 0
    if (currentFitness > bestFitness) {
      bestFitness = currentFitness
      bestOrganism = best
      bestIteration = iteration
      tui.log(`🌟 New best ${bestFitness} in iteration ${bestIteration}`)
      tui.log(`---`)
      options.handleNewBest?.(best, iteration)
    }

    let shouldEarlyStop = false
    if (options.earlyStop) {
      const improvement = currentFitness - earlyStopReferenceFitness
      if (
        earlyStopReferenceFitness === -Infinity ||
        (currentFitness > earlyStopReferenceFitness &&
          improvement >= options.earlyStopMinThreshold)
      ) {
        earlyStopReferenceFitness = currentFitness
        nonImprovingIterations = 0
      } else {
        nonImprovingIterations++
        shouldEarlyStop = nonImprovingIterations >= options.earlyStopPatience
      }
    }

    completedIterations = i + 1

    const now = Date.now()
    const wantsIterationLog =
      options.logInterval > 0 && iteration % options.logInterval === 0
    const wantsTimeLog =
      options.logTimeIntervalMs > 0 &&
      now - prevLogTime >= options.logTimeIntervalMs
    const wantsLog = wantsIterationLog || wantsTimeLog
    const wantsTelemetry = options.telemetry?.wants('generation') === true

    // Core evolution reporting — gated by logInterval or logTimeIntervalMs
    if (wantsLog || wantsTelemetry) {
      if (wantsLog) {
        prevLogTime = now
      }
      const iterationMs = Date.now() - iterationStartTime
      const speciesSizes = Array.from(population.species.values()).map(
        (s) => s.organisms.length
      )

      if (wantsLog) {
        tui.log(`Iter: ${iteration}`)
        tui.log(`fitness: ${best.fitness ?? 0}`)
        tui.log(`best: ${bestFitness} in iteration ${bestIteration}`)
        tui.log('genome:')
        tui.log(` hiddenNodes: ${best.genome.hiddenNodes.size}`)
        tui.log(` links: ${best.genome.links.size}`)
        tui.log(
          `Population(species: ${population.species.size}, extinct: ${
            population.extinctSpecies.size
          }) ${speciesSizes.join(' ')}`
        )
        tui.log(`took ${iterationMs}ms`)
        tui.log('---')
      }

      // Consumer telemetry — every iteration, consumers gate themselves
      if (wantsTelemetry && options.telemetry != null) {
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
        options.telemetry.record('generation', record)
      }
    }

    options.onIterationComplete?.(population, iteration)

    // Stop only after the evaluated generation has been accounted for.
    if (shouldEarlyStop) {
      logger.log(`🥵 early stop after ${completedIterations} iterations`)
      stopReason = 'early-stop'
      break
    }
  }

  // Record run summary
  if (options.telemetry?.wants('run-summary') === true) {
    const summary: RunSummaryRecord = {
      totalIterations: completedIterations,
      totalMs: Date.now() - startTime,
      bestFitness,
      bestIteration,
      stopReason,
    }
    options.telemetry.record('run-summary', summary)
  }

  tui.log(`ended after ${Date.now() - startTime}ms`)
  tui.log(`🏆 best fitness: ${bestFitness}`)
  return bestOrganism
}
