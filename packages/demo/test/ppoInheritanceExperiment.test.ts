import { describe, expect, test } from 'vitest'
import {
  runPPOInheritanceExperiment,
  runPPOInheritanceStudy,
} from '../src/features/ppo-inheritance/runPPOInheritanceExperiment.js'

describe('Project 16 PPO inheritance experiment', () => {
  test('runs paired reset and inherited-Adam arms through the real local transaction', async () => {
    const result = await runPPOInheritanceExperiment({
      task: 'cartpole',
      arms: ['reset', 'adam', 'normalization', 'adam-and-normalization'],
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
    expect(result.identicalGenerationZero).toBe(true)
    expect(result.arms).toHaveLength(4)
    const reset = result.arms[0]
    const adam = result.arms[1]
    const normalization = result.arms[2]
    const combined = result.arms[3]
    if (
      reset == null ||
      adam == null ||
      normalization == null ||
      combined == null
    ) {
      throw new Error('Expected four paired arms')
    }
    expect(reset.totalTransitions).toBeGreaterThan(0)
    expect(adam.totalTransitions).toBeGreaterThan(0)
    expect(reset.generations[0]?.optimizerSlots).toBe(0)
    expect(reset.generations[0]?.observationSamples).toBeGreaterThan(0)
    expect(adam.generations[0]?.optimizerSlots).toBeGreaterThan(0)
    expect(adam.generations[1]?.optimizerSlots).toBeGreaterThan(0)
    expect(reset.generations[1]?.inheritedOptimizerSlots).toBe(0)
    expect(adam.generations[1]?.inheritedOptimizerSlots).toBeGreaterThan(0)
    expect(adam.generations[1]?.inheritedOptimizerUpdateStep).toBeGreaterThan(0)
    expect(reset.generations[1]?.inheritedObservationSamples).toBe(0)
    expect(adam.generations[1]?.inheritedObservationSamples).toBe(0)
    expect(
      normalization.generations[1]?.inheritedObservationSamples
    ).toBeGreaterThan(0)
    expect(
      combined.generations[1]?.inheritedObservationSamples
    ).toBeGreaterThan(0)
    expect(reset.generations[1]?.durableExperimentalStateGenomes).toBe(2)
    expect(reset.generations[1]?.durableInferenceTransformGenomes).toBe(2)
    expect(reset.generations[1]?.durableOptimizerStateGenomes).toBe(0)
    expect(reset.generations[1]?.durableLearningNormalizationStateGenomes).toBe(
      0
    )
    expect(adam.generations[1]?.durableExperimentalStateGenomes).toBe(2)
    expect(adam.generations[1]?.durableOptimizerStateGenomes).toBe(2)
    expect(reset.validationSelectionGeneration).toBeGreaterThanOrEqual(0)
    expect(Number.isFinite(reset.validationSelectionRawReturn)).toBe(true)
    expect(Number.isFinite(reset.heldOutRawReturn)).toBe(true)
    expect(reset.selectedCandidateReproduced).toBe(true)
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
    expect(arm.generations[0]?.durableExperimentalStateGenomes).toBe(0)
  })

  test('summarizes paired effects without claiming efficacy from a mechanical run', async () => {
    const result = await runPPOInheritanceStudy({
      phase: 'mechanical',
      runCount: 2,
      bootstrapSamples: 20,
      task: 'cartpole',
      arms: ['reset', 'adam'],
      stage: 'exact-clone',
      seed: 'project-27-study-test',
      generations: 1,
      populationSize: 2,
      initialMutations: 8,
      episodes: 1,
      validationEpisodes: 2,
      testEpisodes: 2,
      maxEpisodeSteps: 32,
      epochs: 1,
      batchTransitions: 16,
      minibatchSize: 8,
      rolloutLength: 16,
    })

    expect(result.completedRuns).toBe(2)
    expect(result.failedRuns).toBe(0)
    expect(result.parityPassed).toBe(true)
    expect(result.candidateReproductionPassed).toBe(true)
    expect(result.pairedEffects).toHaveLength(1)
    expect(result.pairedEffects[0]?.completedPairs).toBe(2)
    expect(result.recommendation).toBe('insufficient-evidence')
  })

  test('keeps discovery and confirmation on their preregistered exact-clone arms', async () => {
    await expect(
      runPPOInheritanceStudy({
        phase: 'discovery',
        arms: ['reset', 'adam'],
      })
    ).rejects.toThrow(/all four/i)
    await expect(
      runPPOInheritanceStudy({
        phase: 'discovery',
        stage: 'numeric-mutation',
      })
    ).rejects.toThrow(/exact-clone/i)
    await expect(
      runPPOInheritanceStudy({
        phase: 'confirmation',
        arms: ['reset', 'adam', 'normalization'],
      })
    ).rejects.toThrow(/exactly one/i)
  })
})
