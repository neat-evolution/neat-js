import type { NEATContext } from '@neat-evolution/neat'
import { describe, expect, test } from 'vitest'
import {
  EvolutionSession,
  runIndependentEvolutionExperiment,
} from '../src/index.js'
import { createEnvironment } from '../src/xorTask.js'

function createSession(): EvolutionSession<NEATContext> {
  return new EvolutionSession({
    algorithm: { name: 'NEAT' },
    task: {
      kind: 'module',
      descriptor: createEnvironment(null),
      moduleSpecifier: '@neat-evolution/evolution-session/xor-task',
    },
    population: { options: { populationSize: 2 } },
    evolution: { initialMutations: 0, quiet: true },
    evaluation: {
      backend: { kind: 'workers', threadCount: 1, taskCount: 2 },
      schedule: { kind: 'independent', seedMode: 'shared' },
    },
  })
}

describe('runIndependentEvolutionExperiment', () => {
  test('treats the primed evaluation as generation zero and scores its champion', async () => {
    const session = createSession()
    const result = await runIndependentEvolutionExperiment({
      session,
      maxGenerations: 0,
      targetFitness: 0,
      evaluateChampion: ({ champion }) => champion.fitness ?? 0,
    })

    expect(result.summary.firstTargetGeneration).toBe(0)
    expect(result.summary.evaluatedGenerations).toBe(1)
    expect(result.summary.evolvedGenerations).toBe(0)
    expect(result.summary.stopReason).toBe('target-reached')
    expect(result.heldOut).toBe(result.summary.selectionFitness)
    expect(session.currentPopulation).toBeUndefined()
  })

  test('records every generation and completes held-out evaluation before termination', async () => {
    const session = createSession()
    const result = await runIndependentEvolutionExperiment({
      session,
      maxGenerations: 1,
      targetFitness: 2,
      createGeneration: (generation) => ({
        ...generation,
        marker: `generation:${generation.generation}`,
      }),
      evaluateChampion: ({ champion, session: activeSession }) =>
        activeSession.organismToExecutor(champion).forward([0, 0])[0] ?? 0,
    })

    expect(result.generations.map(({ marker }) => marker)).toEqual([
      'generation:0',
      'generation:1',
    ])
    expect(result.summary.firstTargetGeneration).toBeNull()
    expect(result.summary.evaluatedGenerations).toBe(2)
    expect(result.summary.evolvedGenerations).toBe(1)
    expect(result.summary.stopReason).toBe('max-generations')
    expect(Number.isFinite(result.heldOut)).toBe(true)
    expect(session.currentPopulation).toBeUndefined()
  })

  test('can require evolved achievement after generation zero', async () => {
    const session = createSession()
    const result = await runIndependentEvolutionExperiment({
      session,
      maxGenerations: 1,
      targetFitness: 0,
      minimumTargetGeneration: 1,
      evaluateChampion: ({ champion }) => champion.fitness ?? 0,
    })

    expect(result.generations[0]?.targetReached).toBe(false)
    expect(result.generations[1]?.targetReached).toBe(true)
    expect(result.summary.firstTargetGeneration).toBe(1)
    expect(result.summary.evolvedGenerations).toBe(1)
  })
})
