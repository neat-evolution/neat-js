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
  summarizeWorkerEvaluationPerformance,
  type WorkerEvaluationPerformanceSummary,
} from '@neat-evolution/worker-evaluator'
import { createDemoAlgorithmConfig, type Methods } from '../../demo.js'
import type { DemoAlgorithm, DemoMode } from '../harness/demoMatrix.js'
import { runExperimentMatrix } from '../harness/runExperimentMatrix.js'
import {
  type LearningWorkSummary,
  summarizeLearningWork,
} from '../harness/summarizeLearningWork.js'
import {
  createIrisAlgorithmOptions,
  createIrisBackpropLearner,
  IRIS_BACKPROP_CLIP_GLOBAL_NORM,
  type IrisAlgorithmProfileName,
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
  pageSize?: number
  profile?: IrisAlgorithmProfileName
  stopOnTarget?: boolean
}

export interface IrisOracleCompletedResult
  extends IndependentExperimentSummary {
  algorithm: DemoAlgorithm
  mode: IrisOracleRunOptions['mode']
  status: 'completed'
  inheritedTestFitness: number
  inheritedTestAccuracy: number
  populationSize: number
  initialMutations: number
  profile: IrisAlgorithmProfileName
  selectionAccuracy: number
  learningWork: LearningWorkSummary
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
  evaluationPerformance: WorkerEvaluationPerformanceSummary
}

export interface IrisPerformanceSummary
  extends Omit<WorkerEvaluationPerformanceSummary, 'pageDetails'> {
  evaluatedGenerations: number
}

export interface IrisSpeciesStabilitySummary {
  initialActiveSpecies: number
  finalActiveSpecies: number
  minimumActiveSpecies: number
  meanActiveSpecies: number
  cumulativeExtinctSpecies: number
  minimumEffectiveSpecies: number
  meanEffectiveSpecies: number
  maximumLargestSpeciesShare: number
  meanLargestSpeciesShare: number
  finalSpeciationThreshold: number
  meanSpeciationThreshold: number
  generationsAtOrBelowTwoSpecies: number
}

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
  mode: IrisOracleRunOptions['mode']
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
    dataset: join(process.cwd(), 'generated', 'iris'),
    validationFraction: 0.2,
    testFraction: 0.2,
    stratify: true,
    standardizeInputs: true,
    seed: `${seed}:dataset`,
  })
  const environment = new DatasetEnvironment(dataset, undefined, {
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
  const learning = options.mode !== 'vanilla'
  const algorithmOverride = createIrisAlgorithmOptions(method, {
    enableBackprop: learning,
    profile,
  })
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
    ...(learning
      ? {
          learner: createIrisBackpropLearner({
            inheritance: options.mode.endsWith('lamarckian')
              ? 'lamarckian'
              : 'baldwinian',
            optimizer: {
              kind: 'sgd',
              learningRate:
                options.learningRate ??
                (options.algorithm === 'ES-HyperNEAT' ? 0.2 : 0.1),
              reduction: 'mean',
              clipGlobalNorm: IRIS_BACKPROP_CLIP_GLOBAL_NORM,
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
      const speciesSizes = Array.from(
        population.species.values(),
        (species) => species.size
      )
      const populationSize = speciesSizes.reduce((sum, size) => sum + size, 0)
      let concentration = 0
      let largestSpeciesShare = 0
      for (const size of speciesSizes) {
        const share = populationSize === 0 ? 0 : size / populationSize
        concentration += share * share
        largestSpeciesShare = Math.max(largestSpeciesShare, share)
      }
      const validationAccuracy = readSelectionAccuracy(
        population.evaluator,
        best.genome
      )
      const evaluationPerformance = readEvaluationPerformance(
        population.evaluator
      )
      return {
        ...generation,
        targetReached:
          generation.targetReached &&
          validationAccuracy >= IRIS_TARGET_ACCURACY,
        activeSpecies: population.species.size,
        extinctSpecies: population.extinctSpecies.size,
        effectiveSpecies: concentration === 0 ? 0 : 1 / concentration,
        largestSpeciesShare,
        speciationThreshold: population.populationOptions.speciationThreshold,
        validationAccuracy,
        evaluationPerformance,
      }
    },
    evaluateChampion: ({ champion, session: activeSession }) => {
      learningWork = summarizeLearningWork(
        activeSession.currentPopulation?.evaluator,
        champion.genome
      )
      const executor = activeSession.organismToExecutor(champion)
      const predictions = executor.forwardBatch(dataset.testInputs)
      return {
        fitness: environment.computeFitness(dataset.testTargets, predictions),
        accuracy: oneHotAccuracy(dataset.testTargets, predictions),
      }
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
    inheritedTestFitness: experiment.heldOut.fitness,
    inheritedTestAccuracy: experiment.heldOut.accuracy,
    populationSize,
    initialMutations,
    profile,
    selectionAccuracy: experiment.championGeneration.validationAccuracy,
    learningWork,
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
): WorkerEvaluationPerformanceSummary {
  if (!isWorkerPerformanceReader(evaluator)) {
    throw new Error('Iris evaluation requires worker performance telemetry')
  }
  const summary = evaluator.getLastPerformanceSummary()
  if (summary == null) {
    throw new Error('Iris evaluation did not report worker performance')
  }
  return summary
}

function summarizePerformance(
  generations: readonly IrisSpeciesGeneration[]
): IrisPerformanceSummary {
  const first = generations[0]?.evaluationPerformance
  if (first == null) {
    throw new Error('Iris performance summary requires one generation')
  }
  const details = generations.flatMap(
    ({ evaluationPerformance }) => evaluationPerformance.pageDetails
  )
  const elapsedMs = generations.reduce(
    (sum, { evaluationPerformance }) => sum + evaluationPerformance.elapsedMs,
    0
  )
  const combined = summarizeWorkerEvaluationPerformance(
    details,
    elapsedMs,
    first.threadCount
  )
  const { pageDetails, ...summary } = combined
  void pageDetails
  return {
    ...summary,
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

function summarizeSpeciesStability(
  generations: readonly IrisSpeciesGeneration[]
): IrisSpeciesStabilitySummary {
  const first = generations[0]
  const last = generations[generations.length - 1]
  if (first == null || last == null) {
    throw new Error('Iris species telemetry requires at least one generation')
  }
  // Generation zero is the freshly primed population before the first
  // reproduction/speciation pass. Report it explicitly, but assess collapse
  // over evolved generations so the expected initial single species does not
  // make every run look collapsed.
  const evolved = generations.length > 1 ? generations.slice(1) : generations
  const mean = (select: (generation: IrisSpeciesGeneration) => number) =>
    evolved.reduce((sum, generation) => sum + select(generation), 0) /
    evolved.length
  return {
    initialActiveSpecies: first.activeSpecies,
    finalActiveSpecies: last.activeSpecies,
    minimumActiveSpecies: Math.min(
      ...evolved.map(({ activeSpecies }) => activeSpecies)
    ),
    meanActiveSpecies: mean(({ activeSpecies }) => activeSpecies),
    cumulativeExtinctSpecies: last.extinctSpecies,
    minimumEffectiveSpecies: Math.min(
      ...evolved.map(({ effectiveSpecies }) => effectiveSpecies)
    ),
    meanEffectiveSpecies: mean(({ effectiveSpecies }) => effectiveSpecies),
    maximumLargestSpeciesShare: Math.max(
      ...evolved.map(({ largestSpeciesShare }) => largestSpeciesShare)
    ),
    meanLargestSpeciesShare: mean(
      ({ largestSpeciesShare }) => largestSpeciesShare
    ),
    finalSpeciationThreshold: last.speciationThreshold,
    meanSpeciationThreshold: mean(
      ({ speciationThreshold }) => speciationThreshold
    ),
    generationsAtOrBelowTwoSpecies: evolved.filter(
      ({ activeSpecies }) => activeSpecies <= 2
    ).length,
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
