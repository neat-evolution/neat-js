import { join } from 'node:path'
import type { AlgorithmContext } from '@neat-evolution/core'
import {
  DatasetEnvironment,
  defaultDatasetOptions,
  loadDataset,
} from '@neat-evolution/dataset-environment'
import {
  createIndependentWorkerEvaluationConfig,
  createModuleEvaluationTaskConfig,
  EvolutionSession,
  type IndependentExperimentSummary,
  runIndependentEvolutionExperiment,
} from '@neat-evolution/evolution-session'
import { createRNG } from '@neat-evolution/utils'
import { createDemoAlgorithmConfig, type Methods } from '../../demo.js'
import type { DemoAlgorithm, DemoMode } from '../harness/demoMatrix.js'
import { runExperimentMatrix } from '../harness/runExperimentMatrix.js'
import {
  type LearningWorkSummary,
  summarizeLearningWork,
} from '../harness/summarizeLearningWork.js'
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

export interface IrisOracleCompletedResult
  extends IndependentExperimentSummary {
  algorithm: DemoAlgorithm
  mode: IrisOracleRunOptions['mode']
  status: 'completed'
  inheritedTestFitness: number
  populationSize: number
  initialMutations: number
  learningWork: LearningWorkSummary
}

export interface IrisOracleFailedResult {
  algorithm: DemoAlgorithm
  mode: IrisOracleRunOptions['mode']
  status: 'failed'
  error: string
}

export type IrisOracleResult =
  | IrisOracleCompletedResult
  | IrisOracleFailedResult

const IRIS_TARGET_FITNESS = 0.95

export async function runIrisOracleCase(
  options: IrisOracleRunOptions
): Promise<IrisOracleCompletedResult> {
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
  let learningWork: LearningWorkSummary | undefined

  const experiment = await runIndependentEvolutionExperiment<
    AlgorithmContext,
    number
  >({
    session,
    maxGenerations,
    targetFitness: IRIS_TARGET_FITNESS,
    ...(options.stopOnTarget == null
      ? {}
      : { stopOnTarget: options.stopOnTarget }),
    label: 'Iris',
    evaluateChampion: ({ champion, session: activeSession }) => {
      learningWork = summarizeLearningWork(
        activeSession.currentPopulation?.evaluator,
        champion.genome
      )
      const executor = activeSession.organismToExecutor(champion)
      const predictions = executor.forwardBatch(dataset.testInputs)
      return environment.computeFitness(dataset.testTargets, predictions)
    },
  })
  if (learningWork == null) {
    throw new Error('Iris experiment did not summarize champion work')
  }

  return {
    algorithm: options.algorithm,
    mode: options.mode,
    status: 'completed',
    ...experiment.summary,
    inheritedTestFitness: experiment.heldOut,
    populationSize,
    initialMutations,
    learningWork,
  }
}

export async function runIrisOracleMatrix(
  options: Omit<IrisOracleRunOptions, 'algorithm' | 'mode'> & {
    algorithms: readonly DemoAlgorithm[]
    modes: readonly IrisOracleRunOptions['mode'][]
  }
): Promise<IrisOracleResult[]> {
  return runExperimentMatrix<
    DemoAlgorithm,
    IrisOracleRunOptions['mode'],
    IrisOracleResult
  >({
    algorithms: options.algorithms,
    modes: options.modes,
    run: ({ algorithm, mode }) =>
      runIrisOracleCase({ ...options, algorithm, mode }),
    failure: ({ algorithm, mode }, error): IrisOracleFailedResult => ({
      algorithm,
      mode,
      status: 'failed',
      error,
    }),
  })
}
