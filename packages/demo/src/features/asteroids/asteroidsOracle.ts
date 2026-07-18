import type { AlgorithmContext } from '@neat-evolution/core'
import {
  defaultEvolutionOptions,
  defaultPopulationOptions,
  type Organism,
} from '@neat-evolution/evolution'
import {
  createIndependentWorkerEvaluationConfig,
  createModuleEvaluationTaskConfig,
  createModuleLearnerConfig,
  EvolutionSession,
} from '@neat-evolution/evolution-session'
import type { PPOStepAgentConfig } from '@neat-evolution/rl-core'
import { createRNG } from '@neat-evolution/utils'
import { createPolicyAlgorithmOptions } from '../harness/createPolicyAlgorithmOptions.js'
import type { DemoAlgorithm, DemoMode } from '../harness/demoMatrix.js'
import {
  ASTEROIDS_ACTION_COUNT,
  AsteroidsEnvironment,
  type AsteroidsFactoryOptions,
  asteroidsFitnessToReturn,
  createAsteroidsScreenInputPoints,
} from './AsteroidsEnvironment.js'

export type AsteroidsMode = Extract<
  DemoMode,
  'vanilla' | 'ppo-baldwinian' | 'ppo-lamarckian'
>

export interface AsteroidsOracleRunOptions {
  algorithm: DemoAlgorithm
  mode: AsteroidsMode
  seed?: string
  iterations?: number
  populationSize?: number
  initialMutations?: number
  episodes?: number
  testEpisodes?: number
  maxEpisodeSteps?: number
  frameSkip?: number
  maxNoops?: number
  observation?: 'ram' | 'screen'
  threadCount?: number
  taskCount?: number
  learningRate?: number
  stopOnTarget?: boolean
}

export interface AsteroidsOracleResult {
  algorithm: DemoAlgorithm
  mode: AsteroidsMode
  status: 'completed' | 'unsupported' | 'failed'
  reason?: string
  error?: string
  selectionFitness: number
  inheritedTestFitness: number
  selectionRawReturn: number
  inheritedTestRawReturn: number
  firstSolvedGeneration: number | null
  evaluatedGenerations: number
  elapsedMs: number
  populationSize: number
  initialMutations: number
  targetFitness: number
  observation: 'ram' | 'screen'
  trainingEpisodes: number
  testEpisodes: number
  maxEpisodeSteps: number
}

const ASTEROIDS_TARGET_FITNESS = 0.5

export async function runAsteroidsOracleCase(
  options: AsteroidsOracleRunOptions
): Promise<AsteroidsOracleResult> {
  const startedAt = performance.now()
  const populationSize = options.populationSize ?? 32
  const initialMutations = options.initialMutations ?? 100
  const maxGenerations = options.iterations ?? 500
  const episodes = options.episodes ?? 4
  const testEpisodes = options.testEpisodes ?? 20
  const maxEpisodeSteps = options.maxEpisodeSteps ?? 2_048
  const observation = options.observation ?? 'ram'
  const seed = options.seed ?? 'demo:asteroids'
  const ppo = options.mode !== 'vanilla'
  if (ppo && options.algorithm === 'CPPN') {
    return createEmptyResult(options, {
      status: 'unsupported',
      reason:
        'Direct CPPN execution has independent scalar outputs and cannot represent the grouped categorical policy plus value head required by PPO.',
      populationSize,
      initialMutations,
      episodes,
      testEpisodes,
      maxEpisodeSteps,
      observation,
    })
  }

  const outputCount = ASTEROIDS_ACTION_COUNT + (ppo ? 1 : 0)
  const environmentOptions: AsteroidsFactoryOptions = {
    outputCount,
    episodes,
    maxEpisodeSteps,
    frameSkip: options.frameSkip ?? 4,
    maxNoops: options.maxNoops ?? 30,
    observation,
    seed,
    normalizeFitness: true,
    scoreAfterLearning: ppo,
  }
  const environment = new AsteroidsEnvironment(environmentOptions)
  const session = new EvolutionSession({
    algorithm: createPolicyAlgorithmOptions({
      algorithm: options.algorithm,
      actionCount: ASTEROIDS_ACTION_COUNT,
      valueHead: ppo,
      trainable: ppo,
      hiddenLayerSizes: observation === 'ram' ? [16, 16] : [32, 16],
      ...(observation === 'screen'
        ? { inputPoints: createAsteroidsScreenInputPoints() }
        : {}),
    }),
    task: createModuleEvaluationTaskConfig({
      descriptor: environment,
      moduleSpecifier: '@neat-evolution/demo/asteroids-environment',
    }),
    population: {
      options: { ...defaultPopulationOptions, populationSize },
    },
    evolution: {
      ...defaultEvolutionOptions,
      iterations: maxGenerations,
      initialMutations,
      quiet: true,
    },
    evaluation: createIndependentWorkerEvaluationConfig({
      seedMode: 'shared',
      ...(options.threadCount == null
        ? {}
        : { threadCount: options.threadCount }),
      ...(options.taskCount == null ? {} : { taskCount: options.taskCount }),
    }),
    ...(ppo
      ? { learner: createPPOLearner(options, episodes, maxEpisodeSteps) }
      : {}),
    rng: createRNG(`${seed}:evolution:${options.algorithm}`),
  })

  try {
    await session.initializePopulation()
    const initialBest = session.currentPopulation?.best()
    if (initialBest == null) {
      throw new Error('Asteroids population has no organism')
    }
    let champion: Organism<AlgorithmContext> = initialBest
    let selectionFitness = initialBest.fitness ?? 0
    let evaluatedGenerations = 1
    let firstSolvedGeneration =
      selectionFitness >= ASTEROIDS_TARGET_FITNESS ? 0 : null

    for (
      let generation = 1;
      generation <= maxGenerations &&
      (options.stopOnTarget === false || firstSolvedGeneration == null);
      generation++
    ) {
      const best = await session.evolve({ iterations: 1 })
      if (best == null) {
        throw new Error('Asteroids evolution returned no organism')
      }
      evaluatedGenerations++
      const fitness = best.fitness ?? 0
      if (fitness > selectionFitness) {
        champion = best
        selectionFitness = fitness
      }
      if (
        fitness >= ASTEROIDS_TARGET_FITNESS &&
        firstSolvedGeneration == null
      ) {
        firstSolvedGeneration = generation
        champion = best
        selectionFitness = fitness
      }
    }

    const inheritedEnvironment = new AsteroidsEnvironment({
      ...environmentOptions,
      episodes: testEpisodes,
      seed: `${seed}:test`,
      scoreAfterLearning: false,
    })
    const inheritedTestFitness = await inheritedEnvironment.evaluateAsync(
      session.organismToExecutor(champion),
      { rng: createRNG(`${seed}:test-policy`) }
    )
    return {
      algorithm: options.algorithm,
      mode: options.mode,
      status: 'completed',
      selectionFitness,
      inheritedTestFitness,
      selectionRawReturn: asteroidsFitnessToReturn(selectionFitness),
      inheritedTestRawReturn: asteroidsFitnessToReturn(inheritedTestFitness),
      firstSolvedGeneration,
      evaluatedGenerations,
      elapsedMs: performance.now() - startedAt,
      populationSize,
      initialMutations,
      targetFitness: ASTEROIDS_TARGET_FITNESS,
      observation,
      trainingEpisodes: episodes,
      testEpisodes,
      maxEpisodeSteps,
    }
  } finally {
    await session.terminate()
  }
}

export async function runAsteroidsOracleMatrix(
  options: Omit<AsteroidsOracleRunOptions, 'algorithm' | 'mode'> & {
    algorithms: readonly DemoAlgorithm[]
    modes: readonly AsteroidsMode[]
  }
): Promise<AsteroidsOracleResult[]> {
  const results: AsteroidsOracleResult[] = []
  for (const algorithm of options.algorithms) {
    for (const mode of options.modes) {
      try {
        results.push(
          await runAsteroidsOracleCase({ ...options, algorithm, mode })
        )
      } catch (error) {
        results.push(
          createEmptyResult(
            { ...options, algorithm, mode },
            {
              status: 'failed',
              error: error instanceof Error ? error.message : String(error),
              populationSize: options.populationSize ?? 32,
              initialMutations: options.initialMutations ?? 100,
              episodes: options.episodes ?? 4,
              testEpisodes: options.testEpisodes ?? 20,
              maxEpisodeSteps: options.maxEpisodeSteps ?? 2_048,
              observation: options.observation ?? 'ram',
            }
          )
        )
      }
    }
  }
  return results
}

function createPPOLearner(
  options: AsteroidsOracleRunOptions,
  episodes: number,
  maxEpisodeSteps: number
) {
  const availableTransitions = episodes * maxEpisodeSteps
  const batchTransitions = Math.min(2_048, availableTransitions)
  const config: PPOStepAgentConfig = {
    optimizer: {
      kind: 'adam',
      learningRate: options.learningRate ?? 0.00025,
    },
    policy: { kind: 'categorical', categories: ASTEROIDS_ACTION_COUNT },
    discountFactor: 0.99,
    gaeLambda: 0.95,
    clipRange: 0.1,
    entropyCoefficient: 0.01,
    valueLossCoefficient: 0.5,
    valueClipRange: 0.1,
    targetKL: 0.02,
    normalizeAdvantages: true,
    minibatchSize: Math.min(256, batchTransitions),
    epochs: 4,
    trajectoryConfig: {
      rolloutLength: Math.min(256, maxEpisodeSteps),
      batchTransitions,
    },
  }
  return createModuleLearnerConfig({
    moduleSpecifier: '@neat-evolution/rl-core/ppo',
    inheritance:
      options.mode === 'ppo-lamarckian' ? 'lamarckian' : 'baldwinian',
    options: { config },
  })
}

function createEmptyResult(
  options: Pick<AsteroidsOracleRunOptions, 'algorithm' | 'mode'>,
  fields: {
    status: 'unsupported' | 'failed'
    reason?: string
    error?: string
    populationSize: number
    initialMutations: number
    episodes: number
    testEpisodes: number
    maxEpisodeSteps: number
    observation: 'ram' | 'screen'
  }
): AsteroidsOracleResult {
  return {
    algorithm: options.algorithm,
    mode: options.mode,
    status: fields.status,
    ...(fields.reason == null ? {} : { reason: fields.reason }),
    ...(fields.error == null ? {} : { error: fields.error }),
    selectionFitness: 0,
    inheritedTestFitness: 0,
    selectionRawReturn: 0,
    inheritedTestRawReturn: 0,
    firstSolvedGeneration: null,
    evaluatedGenerations: 0,
    elapsedMs: 0,
    populationSize: fields.populationSize,
    initialMutations: fields.initialMutations,
    targetFitness: ASTEROIDS_TARGET_FITNESS,
    observation: fields.observation,
    trainingEpisodes: fields.episodes,
    testEpisodes: fields.testEpisodes,
    maxEpisodeSteps: fields.maxEpisodeSteps,
  }
}
