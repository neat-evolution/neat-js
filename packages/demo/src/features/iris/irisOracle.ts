import { join } from 'node:path'
import type { AlgorithmContext } from '@neat-evolution/core'
import {
  DatasetEnvironment,
  defaultDatasetOptions,
  loadDataset,
} from '@neat-evolution/dataset-environment'
import type { Organism } from '@neat-evolution/evolution'
import {
  createIndependentWorkerEvaluationConfig,
  createModuleEvaluationTaskConfig,
  EvolutionSession,
} from '@neat-evolution/evolution-session'
import { createRNG } from '@neat-evolution/utils'
import { createDemoAlgorithmConfig, type Methods } from '../../demo.js'
import type { DemoAlgorithm, DemoMode } from '../harness/demoMatrix.js'
import {
  createIrisBackpropAlgorithmOptions,
  createIrisBackpropLearner,
} from '../iris-backprop/irisBackpropDemo.js'

export interface IrisOracleRunOptions {
  algorithm: DemoAlgorithm
  mode: Extract<
    DemoMode,
    'vanilla' | 'backprop-baldwinian' | 'backprop-lamarckian'
  >
  seed?: string
  iterations?: number
  populationSize?: number
  initialMutations?: number
  epochs?: number
  learningRate?: number
  threadCount?: number
  taskCount?: number
  stopOnTarget?: boolean
}

export interface IrisOracleResult {
  algorithm: DemoAlgorithm
  mode: IrisOracleRunOptions['mode']
  status: 'completed' | 'failed'
  error?: string
  selectionFitness: number
  inheritedTestFitness: number
  firstSolvedGeneration: number | null
  evaluatedGenerations: number
  elapsedMs: number
  populationSize: number
  initialMutations: number
  targetFitness: number
}

const IRIS_TARGET_FITNESS = 0.95

export async function runIrisOracleCase(
  options: IrisOracleRunOptions
): Promise<IrisOracleResult> {
  const startedAt = performance.now()
  const populationSize = options.populationSize ?? 100
  const initialMutations = options.initialMutations ?? 100
  const maxGenerations = options.iterations ?? 100
  const seed = options.seed ?? 'demo:iris'
  const method = options.algorithm as Methods
  const dataset = await loadDataset({
    ...defaultDatasetOptions,
    dataset: join(process.cwd(), 'generated', 'iris'),
    validationFraction: 0.1,
    testFraction: 0.1,
    seed: `${seed}:dataset`,
  })
  const environment = new DatasetEnvironment(dataset)
  const learning = options.mode !== 'vanilla'
  const algorithmOverride = learning
    ? createIrisBackpropAlgorithmOptions(method)
    : undefined
  const baseAlgorithm = createDemoAlgorithmConfig(
    method,
    dataset.dimensions.outputs
  ).algorithm
  const session = new EvolutionSession({
    algorithm: {
      ...baseAlgorithm,
      ...(algorithmOverride ?? {}),
    },
    task: createModuleEvaluationTaskConfig({
      descriptor: environment,
      moduleSpecifier: '@neat-evolution/dataset-environment',
    }),
    population: { options: { populationSize } },
    evolution: {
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
    ...(learning
      ? {
          learner: createIrisBackpropLearner({
            inheritance: options.mode.endsWith('lamarckian')
              ? 'lamarckian'
              : 'baldwinian',
            optimizer: {
              kind: 'adam',
              learningRate: options.learningRate ?? 0.001,
            },
            epochs: options.epochs ?? 5,
          }),
        }
      : {}),
    rng: createRNG(`${seed}:evolution:${options.algorithm}`),
  })

  try {
    await session.initializePopulation()
    const initialBest = session.currentPopulation?.best()
    if (initialBest == null) throw new Error('Iris population has no organism')

    let champion: Organism<AlgorithmContext> = initialBest
    let selectionFitness = initialBest.fitness ?? 0
    let evaluatedGenerations = 1
    let firstSolvedGeneration =
      selectionFitness >= IRIS_TARGET_FITNESS ? 0 : null
    for (
      let generation = 1;
      generation <= maxGenerations &&
      (options.stopOnTarget === false || firstSolvedGeneration == null);
      generation++
    ) {
      const best = await session.evolve({ iterations: 1 })
      if (best == null) throw new Error('Iris evolution returned no organism')
      evaluatedGenerations++
      const fitness = best.fitness ?? 0
      if (fitness > selectionFitness) {
        champion = best
        selectionFitness = fitness
      }
      if (fitness >= IRIS_TARGET_FITNESS && firstSolvedGeneration == null) {
        firstSolvedGeneration = generation
        champion = best
        selectionFitness = fitness
      }
    }

    const executor = session.organismToExecutor(champion)
    const predictions = executor.forwardBatch(dataset.testInputs)
    const inheritedTestFitness = environment.computeFitness(
      dataset.testTargets,
      predictions
    )
    return {
      algorithm: options.algorithm,
      mode: options.mode,
      status: 'completed',
      selectionFitness,
      inheritedTestFitness,
      firstSolvedGeneration,
      evaluatedGenerations,
      elapsedMs: performance.now() - startedAt,
      populationSize,
      initialMutations,
      targetFitness: IRIS_TARGET_FITNESS,
    }
  } finally {
    await session.terminate()
  }
}

export async function runIrisOracleMatrix(
  options: Omit<IrisOracleRunOptions, 'algorithm' | 'mode'> & {
    algorithms: readonly DemoAlgorithm[]
    modes: readonly IrisOracleRunOptions['mode'][]
  }
): Promise<IrisOracleResult[]> {
  const results: IrisOracleResult[] = []
  for (const algorithm of options.algorithms) {
    for (const mode of options.modes) {
      try {
        results.push(await runIrisOracleCase({ ...options, algorithm, mode }))
      } catch (error) {
        results.push({
          algorithm,
          mode,
          status: 'failed',
          error: error instanceof Error ? error.message : String(error),
          selectionFitness: 0,
          inheritedTestFitness: 0,
          firstSolvedGeneration: null,
          evaluatedGenerations: 0,
          elapsedMs: 0,
          populationSize: options.populationSize ?? 100,
          initialMutations: options.initialMutations ?? 100,
          targetFitness: IRIS_TARGET_FITNESS,
        })
      }
    }
  }
  return results
}
