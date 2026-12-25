import type { NEATContext } from '@neat-evolution/neat'
import { describe, expect, test } from 'vite-plus/test'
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
      descriptor: createEnvironment(),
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

  test('can select a detached generation champion after evolution', async () => {
    const session = createSession()
    const result = await runIndependentEvolutionExperiment({
      session,
      maxGenerations: 2,
      targetFitness: 2,
      stopOnTarget: false,
      selectChampion: ({ candidates }) => {
        expect(candidates).toHaveLength(3)
        const initial = candidates[0]
        if (initial == null) throw new Error('Expected generation zero')
        expect(initial.generation.generation).toBe(0)
        return initial
      },
      evaluateChampion: ({ championGeneration }) =>
        championGeneration.generation,
    })

    expect(result.championGeneration.generation).toBe(0)
    expect(result.heldOut).toBe(0)
    expect(result.summary.evaluatedGenerations).toBe(3)
    expect(session.currentPopulation).toBeUndefined()
  })

  test('rejects a candidate that did not come from its archive', async () => {
    const session = createSession()
    await expect(
      runIndependentEvolutionExperiment({
        session,
        maxGenerations: 0,
        targetFitness: 2,
        selectChampion: ({ candidates }) => {
          const initial = candidates[0]
          if (initial == null) throw new Error('Expected generation zero')
          return { ...initial }
        },
        evaluateChampion: () => 0,
      })
    ).rejects.toThrow('outside its archive')
    expect(session.currentPopulation).toBeUndefined()
  })
})
