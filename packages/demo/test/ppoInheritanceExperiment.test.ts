import { describe, expect, test } from 'vitest'
import { runPPOInheritanceExperiment } from '../src/features/ppo-inheritance/runPPOInheritanceExperiment.js'

describe('Project 16 PPO inheritance experiment', () => {
  test('runs paired reset and inherited-Adam arms through the real local transaction', async () => {
    const result = await runPPOInheritanceExperiment({
      task: 'cartpole',
      arms: ['reset', 'adam'],
      stage: 'exact-clone',
      seed: 'project-16-test',
      generations: 1,
      populationSize: 2,
      initialMutations: 8,
      episodes: 1,
      testEpisodes: 2,
      maxEpisodeSteps: 32,
      epochs: 1,
      batchTransitions: 16,
      minibatchSize: 8,
      rolloutLength: 16,
    })

    expect(result.identicalInitialPopulation).toBe(true)
    expect(result.arms).toHaveLength(2)
    const reset = result.arms[0]
    const adam = result.arms[1]
    if (reset == null || adam == null) throw new Error('Expected paired arms')
    expect(reset.totalTransitions).toBeGreaterThan(0)
    expect(adam.totalTransitions).toBeGreaterThan(0)
    expect(reset.generations[0]?.optimizerSlots).toBe(0)
    expect(adam.generations[0]?.optimizerSlots).toBeGreaterThan(0)
    expect(adam.generations[1]?.optimizerSlots).toBeGreaterThan(0)
    expect(reset.generations[1]?.durableStateGenomes).toBe(0)
    expect(adam.generations[1]?.durableStateGenomes).toBe(2)
  })

  test('Baldwinian evaluation does not make experimental state durable', async () => {
    const result = await runPPOInheritanceExperiment({
      task: 'cartpole',
      arms: ['adam-and-normalization'],
      stage: 'exact-clone',
      learningInheritance: 'baldwinian',
      seed: 'project-16-baldwinian-test',
      generations: 0,
      populationSize: 2,
      initialMutations: 8,
      episodes: 1,
      testEpisodes: 2,
      maxEpisodeSteps: 32,
      epochs: 1,
      batchTransitions: 16,
      minibatchSize: 8,
      rolloutLength: 16,
    })

    const arm = result.arms[0]
    if (arm == null) throw new Error('Expected Baldwinian arm')
    expect(arm.generations[0]?.optimizerSlots).toBeGreaterThan(0)
    expect(arm.generations[0]?.durableStateGenomes).toBe(0)
  })
})
