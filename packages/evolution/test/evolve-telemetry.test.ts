import { createRNG, type RNG } from '@neat-evolution/utils'
import { describe, expect, it } from 'vite-plus/test'

import type { EvolutionOptions } from '../src/EvolutionOptions.js'
import { evolve } from '../src/evolve.js'
import type { GenerationRecord } from '../src/records/GenerationRecord.js'
import type { RunSummaryRecord } from '../src/records/RunSummaryRecord.js'

function createMockPopulation(speciesCount = 1, organismsPerSpecies = 5) {
  const organisms = Array.from({ length: organismsPerSpecies }, (_) => ({
    fitness: null as number | null,
    genome: {
      hiddenNodes: new Map([[0, {}]]),
      links: new Map(
        Array.from({ length: 3 }, (__, j) => [j, {}] as [number, unknown])
      ),
    },
  }))

  const species = new Map(
    Array.from({ length: speciesCount }, (__, i) => [
      i,
      { organisms, organismValues: () => organisms },
    ])
  )

  let evaluateCount = 0

  return {
    species,
    extinctSpecies: new Map(),
    async mutate() {},
    async evolve() {},
    async evaluate() {
      evaluateCount++
      for (const o of organisms) {
        o.fitness = evaluateCount * 0.1
      }
    },
    best() {
      let best: (typeof organisms)[number] | undefined
      for (const o of organisms) {
        if (
          best == null ||
          (o.fitness ?? -Infinity) > (best.fitness ?? -Infinity)
        ) {
          best = o
        }
      }
      return best
    },
  }
}

describe('evolve telemetry recording', () => {
  it('uses an independent deterministic stream for every initial mutation pass', async () => {
    const population = createMockPopulation()
    const mutationSeeds: string[] = []
    population.mutate = async (rng?: RNG) => {
      if (rng === undefined) {
        throw new Error('Initial mutation requires an RNG')
      }
      mutationSeeds.push(rng.toSeed())
    }

    await evolve(population as never, {
      threadCount: 0,
      iterations: 1,
      initialMutations: 4,
      secondsLimit: 0,
      logInterval: 0,
      logTimeIntervalMs: 0,
      earlyStop: false,
      earlyStopPatience: 10,
      earlyStopMinThreshold: 0,
      rng: createRNG('project-15-initial-mutations'),
      quiet: true,
    })

    expect(new Set(mutationSeeds).size).toBe(4)
    expect(mutationSeeds).toEqual([
      '__rng:1263888592',
      '__rng:2016226097',
      '__rng:4042438595',
      '__rng:598995211',
    ])
  })

  it('records generation and run-summary', async () => {
    const population = createMockPopulation()
    const recorded: Array<{ metric: string; value: unknown }> = []

    const telemetry = {
      wants() {
        return true
      },
      record(metric: string, value: unknown) {
        recorded.push({ metric, value })
      },
      toJSON() {
        return { wantedMetrics: ['generation', 'run-summary'] }
      },
    }

    const options: EvolutionOptions = {
      threadCount: 0,
      iterations: 3,
      initialMutations: 0,
      secondsLimit: 0,
      logInterval: 10,
      logTimeIntervalMs: 0,
      earlyStop: false,
      earlyStopPatience: 10,
      earlyStopMinThreshold: 0,
      telemetry,
    }

    await evolve(population as never, options)

    const generations = recorded.filter((r) => r.metric === 'generation')
    const summaries = recorded.filter((r) => r.metric === 'run-summary')

    expect(generations).toHaveLength(3)
    expect(summaries).toHaveLength(1)

    // Check first generation record shape
    const gen0 = (generations[0] as { value: unknown })
      .value as GenerationRecord
    expect(gen0.iteration).toBe(0)
    expect(gen0.speciesCount).toBe(1)
    expect(gen0.extinctSpeciesCount).toBe(0)
    expect(gen0.hiddenNodes).toBe(1)
    expect(gen0.links).toBe(3)
    expect(gen0.iterationMs).toBeGreaterThanOrEqual(0)
    expect(gen0.totalMs).toBeGreaterThanOrEqual(0)
    expect(gen0.fitness).toBe(0.1)

    // Check iteration numbers increment
    const gen1 = (generations[1] as { value: unknown })
      .value as GenerationRecord
    const gen2 = (generations[2] as { value: unknown })
      .value as GenerationRecord
    expect(gen1.iteration).toBe(1)
    expect(gen2.iteration).toBe(2)

    // Check run summary
    const summary = (summaries[0] as { value: unknown })
      .value as RunSummaryRecord
    expect(summary.totalIterations).toBe(3)
    expect(summary.bestFitness).toBeGreaterThan(0)
    expect(summary.stopReason).toBe('completed')
    expect(summary.totalMs).toBeGreaterThanOrEqual(0)
  })

  it('records early-stop reason', async () => {
    const population = createMockPopulation()
    const recorded: Array<{ metric: string; value: unknown }> = []

    const telemetry = {
      wants() {
        return true
      },
      record(metric: string, value: unknown) {
        recorded.push({ metric, value })
      },
      toJSON() {
        return { wantedMetrics: ['generation', 'run-summary'] }
      },
    }

    // Make fitness decrease after first iteration so early stop triggers
    let evalCount = 0
    population.evaluate = async () => {
      evalCount++
      const fitness = evalCount === 1 ? 0.5 : 0.3
      const speciesEntry = population.species.get(0)
      if (speciesEntry == null) return
      for (const o of speciesEntry.organisms) {
        o.fitness = fitness
      }
    }

    const options: EvolutionOptions = {
      threadCount: 0,
      iterations: 100,
      initialMutations: 0,
      secondsLimit: 0,
      logInterval: 10,
      logTimeIntervalMs: 0,
      earlyStop: true,
      earlyStopPatience: 1,
      earlyStopMinThreshold: 0,
      telemetry,
    }

    await evolve(population as never, options)

    const summaries = recorded.filter((r) => r.metric === 'run-summary')
    expect(summaries).toHaveLength(1)

    const summary = (summaries[0] as { value: unknown })
      .value as RunSummaryRecord
    expect(summary.stopReason).toBe('early-stop')
  })

  it('uses min threshold independently from the historical best and records the stopping generation', async () => {
    const population = createMockPopulation()
    const recorded: Array<{ metric: string; value: unknown }> = []
    const fitnesses = [10, 10.5, 10.6, 20]
    let evalCount = 0
    population.evaluate = async () => {
      const fitness = fitnesses[evalCount] ?? 20
      evalCount++
      const speciesEntry = population.species.get(0)
      if (speciesEntry == null) return
      for (const organism of speciesEntry.organisms) {
        organism.fitness = fitness
      }
    }

    const options: EvolutionOptions = {
      threadCount: 0,
      iterations: fitnesses.length,
      initialMutations: 0,
      secondsLimit: 0,
      logInterval: 0,
      logTimeIntervalMs: 0,
      earlyStop: true,
      earlyStopPatience: 2,
      earlyStopMinThreshold: 1,
      telemetry: {
        wants() {
          return true
        },
        record(metric: string, value: unknown) {
          recorded.push({ metric, value })
        },
        toJSON() {
          return { wantedMetrics: ['generation', 'run-summary'] }
        },
      },
    }

    await evolve(population as never, options)

    const generations = recorded.filter(({ metric }) => metric === 'generation')
    const summary = recorded.find(({ metric }) => metric === 'run-summary')
      ?.value as RunSummaryRecord
    expect(generations).toHaveLength(3)
    expect(summary.totalIterations).toBe(3)
    expect(summary.stopReason).toBe('early-stop')
    expect(summary.bestFitness).toBe(10.6)
    expect(summary.bestIteration).toBe(2)
  })

  it('treats an improvement equal to the minimum threshold as significant', async () => {
    const population = createMockPopulation()
    const recorded: Array<{ metric: string; value: unknown }> = []
    const fitnesses = [10, 11, 11, 11, 50]
    let evalCount = 0
    population.evaluate = async () => {
      const fitness = fitnesses[evalCount] ?? 50
      evalCount++
      const speciesEntry = population.species.get(0)
      if (speciesEntry == null) return
      for (const organism of speciesEntry.organisms) {
        organism.fitness = fitness
      }
    }

    await evolve(population as never, {
      threadCount: 0,
      iterations: fitnesses.length,
      initialMutations: 0,
      secondsLimit: 0,
      logInterval: 0,
      logTimeIntervalMs: 0,
      earlyStop: true,
      earlyStopPatience: 2,
      earlyStopMinThreshold: 1,
      telemetry: {
        wants() {
          return true
        },
        record(metric: string, value: unknown) {
          recorded.push({ metric, value })
        },
        toJSON() {
          return { wantedMetrics: ['run-summary'] }
        },
      },
    })

    const summary = recorded.find(({ metric }) => metric === 'run-summary')
      ?.value as RunSummaryRecord
    expect(summary.totalIterations).toBe(4)
    expect(summary.stopReason).toBe('early-stop')
    expect(summary.bestFitness).toBe(11)
    expect(summary.bestIteration).toBe(1)
  })

  it('records aborted reason', async () => {
    const population = createMockPopulation()
    const recorded: Array<{ metric: string; value: unknown }> = []

    const telemetry = {
      wants() {
        return true
      },
      record(metric: string, value: unknown) {
        recorded.push({ metric, value })
      },
      toJSON() {
        return { wantedMetrics: ['generation', 'run-summary'] }
      },
    }

    const controller = new AbortController()
    controller.abort()

    const options: EvolutionOptions = {
      threadCount: 0,
      iterations: 10,
      initialMutations: 0,
      secondsLimit: 0,
      logInterval: 10,
      logTimeIntervalMs: 0,
      earlyStop: false,
      earlyStopPatience: 10,
      earlyStopMinThreshold: 0,
      telemetry,
      signal: controller.signal,
    }

    await evolve(population as never, options)

    const summaries = recorded.filter((r) => r.metric === 'run-summary')
    expect(summaries).toHaveLength(1)

    const summary = (summaries[0] as { value: unknown })
      .value as RunSummaryRecord
    expect(summary.stopReason).toBe('aborted')
    expect(summary.totalIterations).toBe(0)
  })

  it('does not record when telemetry is not provided', async () => {
    const population = createMockPopulation()

    const options: EvolutionOptions = {
      threadCount: 0,
      iterations: 2,
      initialMutations: 0,
      secondsLimit: 0,
      logInterval: 10,
      logTimeIntervalMs: 0,
      earlyStop: false,
      earlyStopPatience: 10,
      earlyStopMinThreshold: 0,
    }

    // Should not throw
    const result = await evolve(population as never, options)
    expect(result).toBeDefined()
  })

  it('uses absolute iteration labels for deterministic continuation', async () => {
    const population = createMockPopulation()
    const evaluated: number[] = []
    const started: number[] = []
    const completed: number[] = []

    await evolve(population as never, {
      threadCount: 0,
      iterations: 2,
      initialMutations: 0,
      secondsLimit: 0,
      logInterval: 0,
      logTimeIntervalMs: 0,
      earlyStop: false,
      earlyStopPatience: 10,
      earlyStopMinThreshold: 0,
      iterationOffset: 7,
      onIterationStart: (_population, iteration) => started.push(iteration),
      afterEvaluate: (_population, iteration) => evaluated.push(iteration),
      onIterationComplete: (_population, iteration) =>
        completed.push(iteration),
    })

    expect(started).toEqual([7, 8])
    expect(evaluated).toEqual([7, 8])
    expect(completed).toEqual([7, 8])
  })
})
