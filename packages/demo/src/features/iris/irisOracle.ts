import { join } from 'node:path'
import type {
  AlgorithmContext,
  AnyGenome,
  EvaluationTelemetryRecord,
} from '@neat-evolution/core'
import {
  DatasetEnvironment,
  defaultDatasetOptions,
  loadDataset,
  oneHotAccuracy,
} from '@neat-evolution/dataset-environment'
import {
  createIndependentWorkerEvaluationConfig,
  createModuleEvaluationTaskConfig,
  EvolutionSession,
  type IndependentExperimentGeneration,
  type IndependentExperimentSummary,
  runIndependentEvolutionExperiment,
} from '@neat-evolution/evolution-session'
import { createRNG } from '@neat-evolution/utils'
import {
  combineWorkerEvaluationPerformance,
  compactWorkerEvaluationPerformance,
  type WorkerEvaluationPerformanceAggregate,
  type WorkerEvaluationPerformanceSummary,
} from '@neat-evolution/worker-evaluator'
import { createDemoAlgorithmConfig, type Methods } from '../../demo.js'
import type { DemoAlgorithm } from '../harness/demoMatrix.js'
import { runExperimentMatrix } from '../harness/runExperimentMatrix.js'
import {
  readSpeciesGenerationTelemetry,
  type SpeciesStabilitySummary,
  summarizeSpeciesStability,
} from '../harness/speciesTelemetry.js'
import {
  createIrisAlgorithmOptions,
  type IrisAlgorithmProfileName,
} from './irisAlgorithmOptions.js'

export interface IrisOracleRunOptions {
  /** Defaults to `generated/iris` in the working directory. */
  datasetPath?: string
  algorithm: DemoAlgorithm
  seed?: string
  iterations?: number
  populationSize?: number
  initialMutations?: number
  threadCount?: number
  taskCount?: number
  pageSize?: number
  profile?: IrisAlgorithmProfileName
  stopOnTarget?: boolean
}

export interface IrisOracleCompletedResult
  extends IndependentExperimentSummary {
  algorithm: DemoAlgorithm
  status: 'completed'
  heldOutFitness: number
  heldOutAccuracy: number
  populationSize: number
  initialMutations: number
  profile: IrisAlgorithmProfileName
  selectionAccuracy: number
  datasetManifest: IrisDatasetManifest
  speciesStability: IrisSpeciesStabilitySummary
  performance: IrisPerformanceSummary
}

export interface IrisSpeciesGeneration extends IndependentExperimentGeneration {
  activeSpecies: number
  extinctSpecies: number
  effectiveSpecies: number
  largestSpeciesShare: number
  speciationThreshold: number
  validationAccuracy: number
  evaluationPerformance: WorkerEvaluationPerformanceAggregate
}

export interface IrisPerformanceSummary
  extends WorkerEvaluationPerformanceAggregate {
  evaluatedGenerations: number
}

export interface IrisSpeciesStabilitySummary extends SpeciesStabilitySummary {}

export interface IrisDatasetManifest {
  sourceDigest: string
  splitDigest: string
  splitSeed: string
  trainingCount: number
  validationCount: number
  testCount: number
  trainingClassCounts: readonly number[]
  validationClassCounts: readonly number[]
  testClassCounts: readonly number[]
  inputMeans: readonly number[]
  inputStandardDeviations: readonly number[]
  loss: 'categorical-cross-entropy'
  fitness: 'exp(-mean-categorical-cross-entropy)'
  selectionSplit: 'validation'
  targetFitness: number
  targetAccuracy: number
  minimumTargetGeneration: 1
}

export interface IrisOracleFailedResult {
  algorithm: DemoAlgorithm
  status: 'failed'
  error: string
}

export type IrisOracleResult =
  | IrisOracleCompletedResult
  | IrisOracleFailedResult

export const IRIS_TARGET_FITNESS = 0.9
export const IRIS_TARGET_ACCURACY = 0.9

export async function runIrisOracleCase(
  options: IrisOracleRunOptions
): Promise<IrisOracleCompletedResult> {
  const populationSize = options.populationSize ?? 100
  const initialMutations = options.initialMutations ?? 100
  const maxGenerations = options.iterations ?? 100
  const seed = options.seed ?? 'demo:iris'
  const profile = options.profile ?? 'project-21'
  const method = options.algorithm as Methods
  const dataset = await loadDataset({
    ...defaultDatasetOptions,
    dataset: options.datasetPath ?? join(process.cwd(), 'generated', 'iris'),
    validationFraction: 0.2,
    testFraction: 0.2,
    stratify: true,
    standardizeInputs: true,
    seed: `${seed}:dataset`,
  })
  const environment = new DatasetEnvironment(dataset, {
    selectionSplit: 'validation',
  })
  const preparation = dataset.preparation
  const normalization = preparation?.inputNormalization
  const classCounts = preparation?.classCounts
  if (preparation == null || normalization == null || classCounts == null) {
    throw new Error('Iris dataset preparation manifest is incomplete')
  }
  const datasetManifest: IrisDatasetManifest = {
    sourceDigest: preparation.sourceDigest,
    splitDigest: preparation.splitDigest,
    splitSeed: preparation.splitSeed,
    trainingCount: dataset.trainingCount,
    validationCount: dataset.validationCount,
    testCount: dataset.testCount,
    trainingClassCounts: classCounts.training,
    validationClassCounts: classCounts.validation,
    testClassCounts: classCounts.test,
    inputMeans: normalization.means,
    inputStandardDeviations: normalization.standardDeviations,
    loss: 'categorical-cross-entropy',
    fitness: 'exp(-mean-categorical-cross-entropy)',
    selectionSplit: 'validation',
    targetFitness: IRIS_TARGET_FITNESS,
    targetAccuracy: IRIS_TARGET_ACCURACY,
    minimumTargetGeneration: 1,
  }
  const algorithmOverride = createIrisAlgorithmOptions(method, profile)
  const baseAlgorithm = createDemoAlgorithmConfig(
    method,
    dataset.dimensions.outputs
  ).algorithm
  const session = new EvolutionSession({
    algorithm: {
      ...baseAlgorithm,
      ...algorithmOverride,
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
      ...(options.pageSize == null ? {} : { pageSize: options.pageSize }),
    }),
    rng: createRNG(`${seed}:evolution:${options.algorithm}`),
  })

  const experiment = await runIndependentEvolutionExperiment<
    AlgorithmContext,
    { fitness: number; accuracy: number },
    IrisSpeciesGeneration
  >({
    session,
    maxGenerations,
    targetFitness: IRIS_TARGET_FITNESS,
    minimumTargetGeneration: 1,
    ...(options.stopOnTarget == null
      ? {}
      : { stopOnTarget: options.stopOnTarget }),
    label: 'Iris',
    createGeneration: (generation, best, activeSession) => {
      const population = activeSession.currentPopulation
      if (population == null) {
        throw new Error('Iris species telemetry requires an active population')
      }
      const species = readSpeciesGenerationTelemetry(population)
      const validationAccuracy = readSelectionAccuracy(
        population.evaluator,
        best.genome
      )
      const evaluationPerformance = readEvaluationPerformance(
        population.evaluator
      )
      return {
        ...generation,
        ...species,
        targetReached:
          generation.targetReached &&
          validationAccuracy >= IRIS_TARGET_ACCURACY,
        validationAccuracy,
        evaluationPerformance,
      }
    },
    evaluateChampion: ({ champion, session: activeSession }) => {
      const executor = activeSession.organismToExecutor(champion)
      const predictions = executor.forwardBatch(dataset.testInputs)
      return {
        fitness: environment.computeFitness(dataset.testTargets, predictions),
        accuracy: oneHotAccuracy(dataset.testTargets, predictions),
      }
    },
  })
  return {
    algorithm: options.algorithm,
    status: 'completed',
    ...experiment.summary,
    heldOutFitness: experiment.heldOut.fitness,
    heldOutAccuracy: experiment.heldOut.accuracy,
    populationSize,
    initialMutations,
    profile,
    selectionAccuracy: experiment.championGeneration.validationAccuracy,
    datasetManifest,
    speciesStability: summarizeSpeciesStability(experiment.generations),
    performance: summarizePerformance(experiment.generations),
  }
}

interface EvaluationTelemetryReader {
  getTelemetry(
    genome: AnyGenome
  ): readonly EvaluationTelemetryRecord[] | undefined
}

interface WorkerPerformanceReader {
  getLastPerformanceSummary(): WorkerEvaluationPerformanceSummary | undefined
}

function readSelectionAccuracy(evaluator: unknown, genome: AnyGenome): number {
  if (!isEvaluationTelemetryReader(evaluator)) {
    throw new Error('Iris selection accuracy requires evaluator telemetry')
  }
  for (const record of evaluator.getTelemetry(genome) ?? []) {
    const selection = record.values['dataset-selection']
    if (!isRecord(selection)) continue
    const accuracy = selection.accuracy
    if (typeof accuracy === 'number' && Number.isFinite(accuracy)) {
      return accuracy
    }
  }
  throw new Error('Iris evaluation did not report selection accuracy')
}

function readEvaluationPerformance(
  evaluator: unknown
): WorkerEvaluationPerformanceAggregate {
  if (!isWorkerPerformanceReader(evaluator)) {
    throw new Error('Iris evaluation requires worker performance telemetry')
  }
  const summary = evaluator.getLastPerformanceSummary()
  if (summary == null) {
    throw new Error('Iris evaluation did not report worker performance')
  }
  return compactWorkerEvaluationPerformance(summary)
}

function summarizePerformance(
  generations: readonly IrisSpeciesGeneration[]
): IrisPerformanceSummary {
  const first = generations[0]?.evaluationPerformance
  if (first == null) {
    throw new Error('Iris performance summary requires one generation')
  }
  const combined = combineWorkerEvaluationPerformance(
    generations.map(({ evaluationPerformance }) => evaluationPerformance)
  )
  return {
    ...combined,
    evaluatedGenerations: generations.length,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isEvaluationTelemetryReader(
  value: unknown
): value is EvaluationTelemetryReader {
  return (
    isRecord(value) &&
    'getTelemetry' in value &&
    typeof value.getTelemetry === 'function'
  )
}

function isWorkerPerformanceReader(
  value: unknown
): value is WorkerPerformanceReader {
  return (
    isRecord(value) &&
    'getLastPerformanceSummary' in value &&
    typeof value.getLastPerformanceSummary === 'function'
  )
}

export async function runIrisOracleMatrix(
  options: Omit<IrisOracleRunOptions, 'algorithm'> & {
    algorithms: readonly DemoAlgorithm[]
  }
): Promise<IrisOracleResult[]> {
  return runExperimentMatrix<DemoAlgorithm, IrisOracleResult>({
    algorithms: options.algorithms,
    run: (algorithm) => runIrisOracleCase({ ...options, algorithm }),
    failure: (algorithm, error): IrisOracleFailedResult => ({
      algorithm,
      status: 'failed',
      error,
    }),
  })
}
