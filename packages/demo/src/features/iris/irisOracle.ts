import { join } from 'node:path'
import {
  DatasetEnvironment,
  defaultDatasetOptions,
  loadDataset,
  oneHotAccuracy,
} from '@neat-evolution/dataset-environment'
import { IndependentEvaluationSchedule } from '@neat-evolution/evaluation-schedule'
import type { Population } from '@neat-evolution/evolution'
import {
  type AlgorithmName,
  algorithms,
} from '@neat-evolution/evolution-session/algorithms'
import {
  combineWorkerEvaluationPerformance,
  compactWorkerEvaluationPerformance,
  type WorkerEvaluationPerformanceAggregate,
  WorkerEvaluator,
} from '@neat-evolution/worker-evaluator'
import { createDatasetWorker } from '../../workers.js'
import { runExperimentMatrix } from '../harness/runExperimentMatrix.js'
import {
  type IndependentExperimentGeneration,
  type IndependentExperimentSummary,
  runIndependentExperiment,
} from '../harness/runIndependentExperiment.js'
import {
  readSpeciesGenerationTelemetry,
  type SpeciesStabilitySummary,
  summarizeSpeciesStability,
} from '../harness/speciesTelemetry.js'
import {
  createIrisGenomeOptions,
  type IrisAlgorithmProfileName,
} from './irisGenomeOptions.js'

export interface IrisOracleRunOptions {
  /** Defaults to `generated/iris` in the working directory. */
  datasetPath?: string
  algorithm: AlgorithmName
  seed?: string
  iterations?: number
  populationSize?: number
  initialMutations?: number
  threadCount?: number
  pageSize?: number
  profile?: IrisAlgorithmProfileName
  stopOnTarget?: boolean
}

export interface IrisOracleCompletedResult extends IndependentExperimentSummary {
  algorithm: AlgorithmName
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

export interface IrisPerformanceSummary extends WorkerEvaluationPerformanceAggregate {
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
  algorithm: AlgorithmName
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
  const experiment = await runIndependentExperiment({
    session: {
      algorithm: algorithms[options.algorithm],
      environment,
      createWorker: createDatasetWorker,
      ...(options.threadCount == null ? {} : { threads: options.threadCount }),
      schedule: new IndependentEvaluationSchedule({
        seedMode: 'shared',
        ...(options.pageSize == null ? {} : { pageSize: options.pageSize }),
      }),
      genomeOptions: createIrisGenomeOptions(options.algorithm, profile),
      population: { populationSize },
      initialMutations,
      seed: `${seed}:evolution:${options.algorithm}`,
    },
    maxGenerations,
    targetFitness: IRIS_TARGET_FITNESS,
    minimumTargetGeneration: 1,
    ...(options.stopOnTarget == null
      ? {}
      : { stopOnTarget: options.stopOnTarget }),
    createGeneration: (generation, population): IrisSpeciesGeneration => {
      const { evaluator } = population
      if (!(evaluator instanceof WorkerEvaluator)) {
        throw new Error('Iris reports need the evaluator of a session')
      }
      const evaluationPerformance = evaluator.getLastPerformanceSummary()
      if (evaluationPerformance == null) {
        throw new Error('Iris evaluation did not report worker performance')
      }
      const validationAccuracy = readSelectionAccuracy(evaluator, population)
      return {
        ...generation,
        ...readSpeciesGenerationTelemetry(population),
        targetReached:
          generation.targetReached &&
          validationAccuracy >= IRIS_TARGET_ACCURACY,
        validationAccuracy,
        evaluationPerformance: compactWorkerEvaluationPerformance(
          evaluationPerformance
        ),
      }
    },
    evaluateChampion: (executor) => {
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

function readSelectionAccuracy(
  evaluator: WorkerEvaluator,
  population: Population
): number {
  const genome = population.best()?.genome
  const records = genome == null ? [] : (evaluator.getTelemetry(genome) ?? [])
  for (const record of records) {
    const selection = record.values['dataset-selection']
    if (!isRecord(selection)) continue
    const accuracy = selection.accuracy
    if (typeof accuracy === 'number' && Number.isFinite(accuracy)) {
      return accuracy
    }
  }
  throw new Error('Iris evaluation did not report selection accuracy')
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

export async function runIrisOracleMatrix(
  options: Omit<IrisOracleRunOptions, 'algorithm'> & {
    algorithms: readonly AlgorithmName[]
  }
): Promise<IrisOracleResult[]> {
  return runExperimentMatrix<AlgorithmName, IrisOracleResult>({
    algorithms: options.algorithms,
    run: (algorithm) => runIrisOracleCase({ ...options, algorithm }),
    failure: (algorithm, error): IrisOracleFailedResult => ({
      algorithm,
      status: 'failed',
      error,
    }),
  })
}
