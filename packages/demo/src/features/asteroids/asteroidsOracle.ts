import type {
  AlgorithmContext,
  AnyGenome,
  ConfigData,
  EvaluationTelemetryRecord,
  GenomeOptions,
} from '@neat-evolution/core'
import { Activation, defaultNEATConfigOptions } from '@neat-evolution/core'
import type {
  CompositeConfigData,
  CompositeGenomeOptions,
} from '@neat-evolution/evolution'
import {
  defaultEvolutionOptions,
  defaultPopulationOptions,
} from '@neat-evolution/evolution'
import {
  createIndependentWorkerEvaluationConfig,
  createModuleEvaluationTaskConfig,
  createModuleLearnerConfig,
  EvolutionSession,
  type EvolutionSessionOptions,
  type IndependentExperimentGeneration,
  type IndependentExperimentSummary,
  runIndependentEvolutionExperiment,
} from '@neat-evolution/evolution-session'
import { defaultBackpropNEATGenomeOptions } from '@neat-evolution/neat'
import type { PPOStepAgentConfig } from '@neat-evolution/rl-core'
import { createRNG } from '@neat-evolution/utils'
import {
  combineWorkerEvaluationPerformance,
  compactWorkerEvaluationPerformance,
  type WorkerEvaluationPerformanceAggregate,
  type WorkerEvaluationPerformanceSummary,
} from '@neat-evolution/worker-evaluator'
import {
  createPolicyAlgorithmOptions,
  createPolicyPopulationOptions,
  type PolicyVariationProfile,
} from '../harness/createPolicyAlgorithmOptions.js'
import type { DemoAlgorithm, DemoMode } from '../harness/demoMatrix.js'
import { runExperimentMatrix } from '../harness/runExperimentMatrix.js'
import {
  readSpeciesGenerationTelemetry,
  type SpeciesGenerationTelemetry,
  type SpeciesStabilitySummary,
  summarizeSpeciesStability,
} from '../harness/speciesTelemetry.js'
import {
  type LearningWorkSummary,
  summarizeLearningWork,
} from '../harness/summarizeLearningWork.js'
import type {
  AsteroidsActorHealthReason,
  AsteroidsActorRepresentationHealth,
} from './AsteroidsActorDiagnostics.js'
import {
  ASTEROIDS_COMPOSITE_ACTOR_KEY,
  ASTEROIDS_COMPOSITE_CRITIC_KEY,
  AsteroidsCompositeActorCriticAlgorithm,
} from './AsteroidsCompositeActorCriticAlgorithm.js'
import {
  ASTEROIDS_ACTION_COUNT,
  AsteroidsEnvironment,
  type AsteroidsFactoryOptions,
  asteroidsFitnessToReturn,
  asteroidsReturnToFitness,
} from './AsteroidsEnvironment.js'
import {
  ASTEROIDS_DEFAULT_POLICY_ENCODING,
  type AsteroidsPolicyEncoding,
  createAsteroidsPolicyInputPoints,
} from './AsteroidsPolicyObservation.js'
import { ASTEROIDS_CONTEXT_IMPORTANCE_SAMPLING } from './AsteroidsPPOResearchProfile.js'
import {
  ASTEROIDS_DEVELOPMENT_SCORE_PROFILE,
  type AsteroidsScoreProfileName,
  parseAsteroidsScoreProfile,
} from './AsteroidsScoreProfile.js'
import {
  type AsteroidsWorkloadCalibration,
  createAsteroidsWorkloadCalibration,
} from './AsteroidsWorkloadCalibration.js'
import {
  type AsteroidsBaselineResult,
  runAsteroidsBaselines,
} from './asteroidsBaselines.js'
import {
  ASTEROIDS_SEPARATED_ACTOR_INITIAL_MUTATIONS,
  SeparatedActorESHyperNEATAlgorithm,
} from './SeparatedActorESHyperNEATAlgorithm.js'

export type AsteroidsMode = Extract<
  DemoMode,
  'vanilla' | 'ppo-no-update' | 'ppo-baldwinian' | 'ppo-lamarckian'
>

export type AsteroidsCriticArchitecture =
  | 'shared-phenotype'
  | 'separate-fixed-topology'
  | 'coevolved-composite'

export interface AsteroidsOracleRunOptions {
  algorithm: DemoAlgorithm
  mode: AsteroidsMode
  seed?: string
  iterations?: number
  populationSize?: number
  initialMutations?: number
  episodes?: number
  validationEpisodes?: number
  testEpisodes?: number
  maxEpisodeSteps?: number
  frameSkip?: number
  maxNoops?: number
  threadCount?: number
  taskCount?: number
  learningRate?: number
  valueLossCoefficient?: number
  criticArchitecture?: AsteroidsCriticArchitecture
  variation?: PolicyVariationProfile
  ppoEpochs?: number
  batchTransitions?: number
  minibatchSize?: number
  rolloutLength?: number
  contextSampling?: boolean
  stopOnTarget?: boolean
  scoreProfile?: AsteroidsScoreProfileName
  observationEncoding?: AsteroidsPolicyEncoding
  onGeneration?: (progress: {
    algorithm: DemoAlgorithm
    mode: AsteroidsMode
    generation: AsteroidsOracleGenerationResult
  }) => void
  collectWorkloadCalibration?: boolean
}

export interface AsteroidsOracleCompletedResult
  extends IndependentExperimentSummary {
  algorithm: DemoAlgorithm
  mode: AsteroidsMode
  status: 'completed'
  inheritedTestFitness: number
  selectionRawReturn: number
  selectionPreLearningRawReturn?: number
  selectionAdaptationRawReturn?: number
  selectionFixedTopologyRawReturn?: number
  selectionAttribution: AsteroidsAttributionSummary
  inheritedTestRawReturn: number
  populationSize: number
  variation: PolicyVariationProfile
  criticArchitecture: AsteroidsCriticArchitecture
  initialMutations: number
  inputEncoding: AsteroidsPolicyEncoding
  scoreProfile: AsteroidsScoreProfileName
  fitnessNormalizerScore: number
  achievementScore: number | null
  trainingEpisodes: number
  validationEpisodes: number
  testEpisodes: number
  maxEpisodeSteps: number
  ppoLearningBudget?: AsteroidsPPOLearningBudget
  ppoValueLossCoefficient?: number
  learningWork: LearningWorkSummary
  actorRepresentationHealth?: AsteroidsActorRepresentationHealth
  redevelopment?: AsteroidsRedevelopmentSummary
  generations: AsteroidsOracleGenerationResult[]
  validationSelection: AsteroidsValidationSelection
  validationControls: AsteroidsBaselineResult
  testControls: AsteroidsBaselineResult
  workloadCalibration?: AsteroidsWorkloadCalibration
  speciesStability: SpeciesStabilitySummary
  performance: AsteroidsPerformanceSummary
  achievementConfirmed: boolean
}

export interface AsteroidsOracleGenerationResult
  extends IndependentExperimentGeneration,
    SpeciesGenerationTelemetry {
  rawReturn: number
  preLearningRawReturn?: number
  adaptationRawReturn?: number
  fixedTopologyRawReturn?: number
  attribution: AsteroidsAttributionSummary
  meanDecisionSteps: number
  meanEmulatorFrames: number
  naturalTerminations: number
  aleTruncations: number
  decisionCapTruncations: number
  populationMeanFitness: number
  populationMedianFitness: number
  environmentWork: AsteroidsGenerationEnvironmentWork
  evaluationPerformance: WorkerEvaluationPerformanceAggregate
  actorRepresentationHealth?: AsteroidsActorRepresentationHealth
}

export interface AsteroidsGenerationEnvironmentWork {
  preLearningDecisions: number
  adaptationDecisions: number
  fixedTopologyScoringDecisions: number
  frozenScoringDecisions: number
  totalDecisions: number
}

export interface AsteroidsAttributionSummary {
  playerProjectilesFired: number
  attributedTargetHits: number
  wastedPlayerProjectiles: number
  unattributedPositiveReward: number
  unresolvedPlayerProjectiles: number
}

export interface AsteroidsRedevelopmentSummary {
  fixedTopologyRawReturn: number
  redevelopedRawReturn: number
  rawReturnDelta: number
  retentionRatio: number | null
  policyKLSamples: number
  policyKLMean: number
  policyKLMaximum: number
  topologyChanged: boolean
  disconnected: boolean
}

export interface AsteroidsPerformanceSummary
  extends WorkerEvaluationPerformanceAggregate {
  evaluatedGenerations: number
}

export interface AsteroidsValidationCandidate {
  generation: number
  trainingRawReturn: number
  validationRawReturn: number
}

export interface AsteroidsValidationSelection {
  generation: number
  rawReturn: number
  fitness: number
  candidates: AsteroidsValidationCandidate[]
}

export interface AsteroidsOracleFailedResult {
  algorithm: DemoAlgorithm
  mode: AsteroidsMode
  inputEncoding: AsteroidsPolicyEncoding
  status: 'failed'
  error: string
}

export type AsteroidsOracleResult =
  | AsteroidsOracleCompletedResult
  | AsteroidsOracleFailedResult

export interface AsteroidsPPOLearningBudget {
  updatesEnabled: boolean
  epochsPerBatch: number
  batchTransitions: number
  minibatchSize: number
  rolloutLength: number
  maximumTransitionsPerLifetime: number
  maximumBatchesPerLifetime: number
  maximumOptimizerUpdatesPerLifetime: number
  scheduleClock: 'accepted-optimizer-update'
  contextSampling: boolean
}

export async function runAsteroidsOracleCase(
  options: AsteroidsOracleRunOptions
): Promise<AsteroidsOracleCompletedResult> {
  const populationSize = options.populationSize ?? 32
  const variation = options.variation ?? 'standard'
  const criticArchitecture = options.criticArchitecture ?? 'shared-phenotype'
  const separateCritic = criticArchitecture === 'separate-fixed-topology'
  const compositeCritic = criticArchitecture === 'coevolved-composite'
  const initialMutations =
    options.initialMutations ??
    (separateCritic || compositeCritic
      ? ASTEROIDS_SEPARATED_ACTOR_INITIAL_MUTATIONS
      : 100)
  const maxGenerations = options.iterations ?? 500
  const scoreProfile = parseAsteroidsScoreProfile(
    options.scoreProfile,
    ASTEROIDS_DEVELOPMENT_SCORE_PROFILE.name
  )
  const episodes = options.episodes ?? scoreProfile.episodes
  const validationEpisodes =
    options.validationEpisodes ?? scoreProfile.validationEpisodes
  const testEpisodes = options.testEpisodes ?? scoreProfile.testEpisodes
  const maxEpisodeSteps =
    options.maxEpisodeSteps ?? scoreProfile.maxEpisodeSteps
  const targetFitness =
    scoreProfile.achievementScore == null
      ? Number.MAX_VALUE
      : asteroidsReturnToFitness(
          scoreProfile.achievementScore,
          scoreProfile.fitnessNormalizerScore
        )
  const seed = options.seed ?? 'demo:asteroids'
  const ppo = options.mode !== 'vanilla'
  if (separateCritic || compositeCritic) {
    if (!ppo) {
      throw new Error('A separate or composite critic requires a PPO mode')
    }
    if (options.algorithm !== 'ES-HyperNEAT') {
      throw new Error(
        'The separate and composite critics currently support ES-HyperNEAT actors only'
      )
    }
  }
  const observationEncoding =
    options.observationEncoding ?? ASTEROIDS_DEFAULT_POLICY_ENCODING
  const outputCount = ASTEROIDS_ACTION_COUNT + (ppo ? 1 : 0)
  const environmentOptions: AsteroidsFactoryOptions = {
    outputCount,
    episodes,
    maxEpisodeSteps,
    frameSkip: options.frameSkip ?? 4,
    maxNoops: options.maxNoops ?? 30,
    seed,
    normalizeFitness: true,
    fitnessNormalizerScore: scoreProfile.fitnessNormalizerScore,
    scoreAfterLearning: ppo,
    observationEncoding,
  }
  const environment = new AsteroidsEnvironment(environmentOptions)
  let learningWork: LearningWorkSummary | undefined
  const learningWorkByGeneration = new Map<number, LearningWorkSummary>()
  let validationSelection: AsteroidsValidationSelection | undefined
  let workloadCalibration: AsteroidsWorkloadCalibration | undefined
  const policyAlgorithmOptions = createPolicyAlgorithmOptions({
    algorithm: options.algorithm,
    actionCount: ASTEROIDS_ACTION_COUNT,
    valueHead: ppo && !separateCritic && !compositeCritic,
    trainable: ppo,
    hiddenLayerSizes: [16, 16],
    inputPoints: createAsteroidsPolicyInputPoints(observationEncoding),
    variation,
  })
  const separatedAlgorithmOptions = {
    algorithm: SeparatedActorESHyperNEATAlgorithm,
    ...(policyAlgorithmOptions.configData == null
      ? {}
      : { configData: policyAlgorithmOptions.configData }),
    ...(policyAlgorithmOptions.genomeOptions == null
      ? {}
      : { genomeOptions: policyAlgorithmOptions.genomeOptions }),
  } as unknown as NonNullable<
    EvolutionSessionOptions<AlgorithmContext>['algorithm']
  >
  const rawActorOptions = policyAlgorithmOptions as {
    configData?: ConfigData
    genomeOptions?: GenomeOptions
  }
  const criticPolicyOptions = createPolicyAlgorithmOptions({
    algorithm: 'NEAT',
    actionCount: 1,
    valueHead: false,
    trainable: true,
    variation,
  }) as { configData?: ConfigData; genomeOptions?: GenomeOptions }
  const compositeConfig: CompositeConfigData = {
    neat: rawActorOptions.configData?.neat ?? defaultNEATConfigOptions,
    version: 1,
    components: [
      {
        key: ASTEROIDS_COMPOSITE_ACTOR_KEY,
        algorithmId: 'es-hyperneat',
        configData: rawActorOptions.configData ?? {
          neat: defaultNEATConfigOptions,
        },
      },
      {
        key: ASTEROIDS_COMPOSITE_CRITIC_KEY,
        algorithmId: 'neat',
        configData: criticPolicyOptions.configData ?? {
          neat: defaultNEATConfigOptions,
        },
      },
    ],
  }
  const compositeOptions: CompositeGenomeOptions = {
    version: 1,
    components: [
      {
        key: ASTEROIDS_COMPOSITE_ACTOR_KEY,
        algorithmId: 'es-hyperneat',
        genomeOptions: {
          ...rawActorOptions.genomeOptions,
          initConfig: {
            inputs: environment.description.inputs,
            outputs: ASTEROIDS_ACTION_COUNT,
          },
        },
        initConfig: { inputs: 4, outputs: 2 },
      },
      {
        key: ASTEROIDS_COMPOSITE_CRITIC_KEY,
        algorithmId: 'neat',
        genomeOptions: {
          ...defaultBackpropNEATGenomeOptions,
          ...criticPolicyOptions.genomeOptions,
          hiddenActivation: Activation.Tanh,
          outputActivation: [[1, Activation.Linear]],
        },
        initConfig: { inputs: environment.description.inputs, outputs: 1 },
      },
    ],
  }
  const compositeAlgorithmOptions = {
    algorithm: AsteroidsCompositeActorCriticAlgorithm,
    configData: compositeConfig,
    genomeOptions: compositeOptions,
  } as unknown as NonNullable<
    EvolutionSessionOptions<AlgorithmContext>['algorithm']
  >
  const session = new EvolutionSession<AlgorithmContext>({
    algorithm: compositeCritic
      ? compositeAlgorithmOptions
      : separateCritic
        ? separatedAlgorithmOptions
        : policyAlgorithmOptions,
    task: createModuleEvaluationTaskConfig({
      descriptor: environment,
      moduleSpecifier: '@neat-evolution/demo/asteroids-environment',
    }),
    population: {
      ...createPolicyPopulationOptions(variation, populationSize),
      options: {
        ...defaultPopulationOptions,
        ...createPolicyPopulationOptions(variation, populationSize).options,
      },
    },
    evolution: {
      ...defaultEvolutionOptions,
      iterations: maxGenerations,
      initialMutations,
      quiet: true,
    },
    evaluation: createIndependentWorkerEvaluationConfig({
      seedMode: 'shared',
      ...(separateCritic
        ? {
            algorithmModuleSpecifier:
              '@neat-evolution/demo/asteroids-separated-actor-es-hyperneat',
            executorModuleSpecifier:
              '@neat-evolution/demo/asteroids-separated-actor-critic-executor',
          }
        : compositeCritic
          ? {
              algorithmModuleSpecifier:
                '@neat-evolution/demo/asteroids-composite-actor-critic-algorithm',
              executorModuleSpecifier:
                '@neat-evolution/demo/asteroids-composite-actor-critic-executor',
            }
          : {}),
      ...(options.threadCount == null
        ? {}
        : { threadCount: options.threadCount }),
      ...(options.taskCount == null ? {} : { taskCount: options.taskCount }),
    }),
    ...(ppo
      ? {
          learner: createPPOLearner(
            createAsteroidsPPOLearningBudget(
              options,
              episodes,
              maxEpisodeSteps
            ),
            options
          ),
        }
      : {}),
    // Keep the generation game schedule paired across algorithm and mode arms.
    // Algorithm-specific random consumption remains isolated behind derived
    // evolution paths; the evaluator receives the same shared generation RNG.
    rng: createRNG(`${seed}:evolution`),
  })

  const experiment = await runIndependentEvolutionExperiment<
    AlgorithmContext,
    { fitness: number; rawReturn: number },
    AsteroidsOracleGenerationResult
  >({
    session,
    maxGenerations,
    targetFitness,
    ...(options.stopOnTarget == null
      ? {}
      : { stopOnTarget: options.stopOnTarget }),
    label: 'Asteroids',
    createGeneration: (generation, best, activeSession) => {
      const population = activeSession.currentPopulation
      if (population == null) {
        throw new Error('Asteroids generation telemetry requires a population')
      }
      const organisms = Array.from(population.organismValues())
      const fitnesses = organisms.map((organism) => organism.fitness ?? 0)
      fitnesses.sort((left, right) => left - right)
      const species = readSpeciesGenerationTelemetry(population)
      const preLearningRawReturn = readTelemetryNumber(
        population.evaluator,
        best.genome,
        'asteroids.preLearningMeanRawReturn'
      )
      const adaptationRawReturn = readTelemetryNumber(
        population.evaluator,
        best.genome,
        'asteroids.adaptationMeanRawReturn'
      )
      const fixedTopologyRawReturn = readTelemetryNumber(
        population.evaluator,
        best.genome,
        'asteroids.fixedTopologyMeanRawReturn'
      )
      const actorRepresentationHealth = readAsteroidsActorRepresentationHealth(
        population.evaluator,
        best.genome
      )
      const result = {
        ...generation,
        ...species,
        // A primed population can be capable, but it has not learned through
        // evolution yet. Never report generation zero as an achievement.
        targetReached:
          generation.generation > 0 &&
          generation.selectionFitness >= targetFitness,
        rawReturn: readRawReturn(
          population.evaluator,
          best.genome,
          generation.selectionFitness,
          scoreProfile.fitnessNormalizerScore
        ),
        ...(preLearningRawReturn == null ? {} : { preLearningRawReturn }),
        ...(adaptationRawReturn == null ? {} : { adaptationRawReturn }),
        ...(fixedTopologyRawReturn == null ? {} : { fixedTopologyRawReturn }),
        attribution: readAsteroidsAttribution(
          population.evaluator,
          best.genome
        ),
        meanDecisionSteps:
          readTelemetryNumber(
            population.evaluator,
            best.genome,
            'asteroids.meanDecisionSteps'
          ) ?? 0,
        meanEmulatorFrames:
          readTelemetryNumber(
            population.evaluator,
            best.genome,
            'asteroids.meanEmulatorFrames'
          ) ?? 0,
        naturalTerminations:
          readTelemetryNumber(
            population.evaluator,
            best.genome,
            'asteroids.naturalTerminations'
          ) ?? 0,
        aleTruncations:
          readTelemetryNumber(
            population.evaluator,
            best.genome,
            'asteroids.aleTruncations'
          ) ?? 0,
        decisionCapTruncations:
          readTelemetryNumber(
            population.evaluator,
            best.genome,
            'asteroids.decisionCapTruncations'
          ) ?? 0,
        populationMeanFitness: mean(fitnesses),
        populationMedianFitness: median(fitnesses),
        environmentWork: summarizeGenerationEnvironmentWork(
          population.evaluator,
          organisms.map(({ genome }) => genome)
        ),
        evaluationPerformance: readEvaluationPerformance(population.evaluator),
        ...(actorRepresentationHealth == null
          ? {}
          : { actorRepresentationHealth }),
      }
      learningWorkByGeneration.set(
        generation.generation,
        summarizeLearningWork(population.evaluator, best.genome)
      )
      if (
        options.collectWorkloadCalibration === true &&
        generation.generation === 0
      ) {
        const evaluator = population.evaluator
        const calibrationCandidates = Array.from(
          population.organismValues()
        ).flatMap((organism) => {
          const episodeReturns = readEpisodeReturns(evaluator, organism.genome)
          return episodeReturns == null ? [] : [{ episodeReturns }]
        })
        workloadCalibration = createAsteroidsWorkloadCalibration(
          calibrationCandidates
        )
      }
      options.onGeneration?.({
        algorithm: options.algorithm,
        mode: options.mode,
        generation: result,
      })
      return result
    },
    selectChampion: async ({ candidates, session: activeSession }) => {
      const validationEnvironment = createFrozenScoreEnvironment({
        environmentOptions,
        episodes: validationEpisodes,
        seed: `${seed}:validation`,
      })
      const scored: Array<{
        candidate: (typeof candidates)[number]
        result: AsteroidsValidationCandidate
      }> = []
      for (const candidate of candidates) {
        const validationRawReturn = await validationEnvironment.evaluateAsync(
          activeSession.organismToExecutor(candidate.champion),
          { rng: createRNG(`${seed}:validation-policy`) }
        )
        scored.push({
          candidate,
          result: {
            generation: candidate.generation.generation,
            trainingRawReturn: candidate.generation.rawReturn,
            validationRawReturn,
          },
        })
      }
      scored.sort((left, right) => {
        const scoreDifference =
          right.result.validationRawReturn - left.result.validationRawReturn
        if (scoreDifference !== 0) return scoreDifference
        return left.result.generation - right.result.generation
      })
      const selected = scored[0]
      if (selected == null) {
        throw new Error('Asteroids validation received no candidates')
      }
      validationSelection = {
        generation: selected.result.generation,
        rawReturn: selected.result.validationRawReturn,
        fitness: asteroidsReturnToFitness(
          selected.result.validationRawReturn,
          scoreProfile.fitnessNormalizerScore
        ),
        candidates: scored
          .map(({ result }) => result)
          .sort((left, right) => left.generation - right.generation),
      }
      learningWork = learningWorkByGeneration.get(selected.result.generation)
      if (learningWork == null) {
        throw new Error(
          `Asteroids validation selected generation ${selected.result.generation} without learning telemetry`
        )
      }
      return selected.candidate
    },
    evaluateChampion: async ({ champion, session: activeSession }) => {
      const inheritedEnvironment = createFrozenScoreEnvironment({
        environmentOptions,
        episodes: testEpisodes,
        seed: `${seed}:test`,
      })
      const rawReturn = await inheritedEnvironment.evaluateAsync(
        activeSession.organismToExecutor(champion),
        { rng: createRNG(`${seed}:test-policy`) }
      )
      return {
        rawReturn,
        fitness: asteroidsReturnToFitness(
          rawReturn,
          scoreProfile.fitnessNormalizerScore
        ),
      }
    },
  })
  if (learningWork == null) {
    throw new Error('Asteroids experiment did not summarize champion work')
  }
  if (validationSelection == null) {
    throw new Error('Asteroids experiment did not select a validation champion')
  }

  const baselineOptions = {
    seed,
    maxEpisodeSteps,
    frameSkip: environmentOptions.frameSkip ?? 4,
    maxNoops: environmentOptions.maxNoops ?? 30,
    fitnessNormalizerScore: scoreProfile.fitnessNormalizerScore,
    observationEncoding,
  }
  const validationControls = await runAsteroidsBaselines({
    ...baselineOptions,
    episodes: validationEpisodes,
    phase: 'validation',
  })
  const testControls = await runAsteroidsBaselines({
    ...baselineOptions,
    episodes: testEpisodes,
    phase: 'test',
  })

  return {
    algorithm: options.algorithm,
    mode: options.mode,
    status: 'completed',
    ...experiment.summary,
    inheritedTestFitness: experiment.heldOut.fitness,
    selectionRawReturn: experiment.championGeneration.rawReturn,
    selectionAttribution: experiment.championGeneration.attribution,
    ...(experiment.championGeneration.preLearningRawReturn == null
      ? {}
      : {
          selectionPreLearningRawReturn:
            experiment.championGeneration.preLearningRawReturn,
        }),
    ...(experiment.championGeneration.adaptationRawReturn == null
      ? {}
      : {
          selectionAdaptationRawReturn:
            experiment.championGeneration.adaptationRawReturn,
        }),
    ...(experiment.championGeneration.fixedTopologyRawReturn == null
      ? {}
      : {
          selectionFixedTopologyRawReturn:
            experiment.championGeneration.fixedTopologyRawReturn,
          redevelopment: createAsteroidsRedevelopmentSummary(
            experiment.championGeneration.fixedTopologyRawReturn,
            experiment.championGeneration.rawReturn,
            learningWork
          ),
        }),
    inheritedTestRawReturn: experiment.heldOut.rawReturn,
    populationSize,
    variation,
    criticArchitecture,
    initialMutations,
    inputEncoding: observationEncoding,
    scoreProfile: scoreProfile.name,
    fitnessNormalizerScore: scoreProfile.fitnessNormalizerScore,
    achievementScore: scoreProfile.achievementScore,
    trainingEpisodes: episodes,
    validationEpisodes,
    testEpisodes,
    maxEpisodeSteps,
    learningWork,
    ...(experiment.championGeneration.actorRepresentationHealth == null
      ? {}
      : {
          actorRepresentationHealth:
            experiment.championGeneration.actorRepresentationHealth,
        }),
    generations: experiment.generations,
    validationSelection,
    validationControls,
    testControls,
    ...(workloadCalibration == null ? {} : { workloadCalibration }),
    speciesStability: summarizeSpeciesStability(experiment.generations),
    performance: summarizePerformance(experiment.generations),
    achievementConfirmed:
      experiment.summary.firstTargetGeneration != null &&
      scoreProfile.achievementScore != null &&
      validationSelection.rawReturn >= scoreProfile.achievementScore &&
      experiment.heldOut.rawReturn >= scoreProfile.achievementScore,
    ...(ppo
      ? {
          ppoLearningBudget: createAsteroidsPPOLearningBudget(
            options,
            episodes,
            maxEpisodeSteps
          ),
          ppoValueLossCoefficient: options.valueLossCoefficient ?? 0.5,
        }
      : {}),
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

function isEvaluationTelemetryReader(
  value: unknown
): value is EvaluationTelemetryReader {
  return (
    typeof value === 'object' &&
    value !== null &&
    'getTelemetry' in value &&
    typeof value.getTelemetry === 'function'
  )
}

function isWorkerPerformanceReader(
  value: unknown
): value is WorkerPerformanceReader {
  return (
    typeof value === 'object' &&
    value !== null &&
    'getLastPerformanceSummary' in value &&
    typeof value.getLastPerformanceSummary === 'function'
  )
}

function readEvaluationPerformance(
  evaluator: unknown
): WorkerEvaluationPerformanceAggregate {
  if (!isWorkerPerformanceReader(evaluator)) {
    throw new Error(
      'Asteroids evaluation requires worker performance telemetry'
    )
  }
  const summary = evaluator.getLastPerformanceSummary()
  if (summary == null) {
    throw new Error('Asteroids evaluation did not report worker performance')
  }
  return compactWorkerEvaluationPerformance(summary)
}

function summarizePerformance(
  generations: readonly AsteroidsOracleGenerationResult[]
): AsteroidsPerformanceSummary {
  return {
    ...combineWorkerEvaluationPerformance(
      generations.map(({ evaluationPerformance }) => evaluationPerformance)
    ),
    evaluatedGenerations: generations.length,
  }
}

function readRawReturn(
  evaluator: unknown,
  genome: AnyGenome,
  fallbackFitness: number,
  fitnessNormalizerScore: number
): number {
  const rawReturn = readTelemetryNumber(
    evaluator,
    genome,
    'asteroids.meanRawReturn'
  )
  if (rawReturn != null) return rawReturn
  return asteroidsFitnessToReturn(fallbackFitness, fitnessNormalizerScore)
}

function readTelemetryNumber(
  evaluator: unknown,
  genome: AnyGenome,
  key: string
): number | undefined {
  if (!isEvaluationTelemetryReader(evaluator)) return undefined
  for (const record of evaluator.getTelemetry(genome) ?? []) {
    const value = record.values[key]
    if (typeof value === 'number' && Number.isFinite(value)) return value
  }
  return undefined
}

function readAsteroidsActorRepresentationHealth(
  evaluator: unknown,
  genome: AnyGenome
): AsteroidsActorRepresentationHealth | undefined {
  if (!isEvaluationTelemetryReader(evaluator)) return undefined
  for (const record of evaluator.getTelemetry(genome) ?? []) {
    const value = record.values['asteroids.actorRepresentationHealth']
    if (!isRecord(value) || value.version !== 1) continue
    const reasonCodes = Array.isArray(value.reasonCodes)
      ? value.reasonCodes.filter(isAsteroidsActorHealthReason)
      : []
    return {
      version: 1,
      probeCount: finiteRecordNumber(value, 'probeCount'),
      actorOutputCount: finiteRecordNumber(value, 'actorOutputCount'),
      trainableParameterCount: finiteRecordNumber(
        value,
        'trainableParameterCount'
      ),
      expressedLinkCount: finiteRecordNumber(value, 'expressedLinkCount'),
      finite: value.finite === true,
      normalized: value.normalized === true,
      connected: value.connected === true,
      responsive: value.responsive === true,
      viable: value.viable === true,
      reasonCodes,
      meanEntropy: finiteRecordNumber(value, 'meanEntropy'),
      distinctGreedyActions: finiteRecordNumber(value, 'distinctGreedyActions'),
      maximumProbabilitySpan: finiteRecordNumber(
        value,
        'maximumProbabilitySpan'
      ),
    }
  }
  return undefined
}

function isAsteroidsActorHealthReason(
  value: unknown
): value is AsteroidsActorHealthReason {
  return (
    value === 'no-probes' ||
    value === 'missing-actor-outputs' ||
    value === 'non-finite-policy' ||
    value === 'invalid-probability-mass' ||
    value === 'disconnected-actor' ||
    value === 'constant-probe-policy'
  )
}

function finiteRecordNumber(
  record: Record<string, unknown>,
  key: string
): number {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function readEpisodeReturns(
  evaluator: unknown,
  genome: AnyGenome
): number[] | undefined {
  if (!isEvaluationTelemetryReader(evaluator)) return undefined
  for (const record of evaluator.getTelemetry(genome) ?? []) {
    const seedPack = record.values['asteroids.seedPack']
    if (typeof seedPack !== 'object' || seedPack == null) continue
    if (!('episodes' in seedPack) || !Array.isArray(seedPack.episodes)) continue
    const returns: number[] = []
    for (const episode of seedPack.episodes) {
      if (
        typeof episode !== 'object' ||
        episode == null ||
        !('rawReturn' in episode) ||
        typeof episode.rawReturn !== 'number' ||
        !Number.isFinite(episode.rawReturn)
      ) {
        return undefined
      }
      returns.push(episode.rawReturn)
    }
    return returns
  }
  return undefined
}

function readAsteroidsAttribution(
  evaluator: unknown,
  genome: AnyGenome
): AsteroidsAttributionSummary {
  return {
    playerProjectilesFired:
      readTelemetryNumber(
        evaluator,
        genome,
        'asteroids.playerProjectilesFired'
      ) ?? 0,
    attributedTargetHits:
      readTelemetryNumber(
        evaluator,
        genome,
        'asteroids.attributedTargetHits'
      ) ?? 0,
    wastedPlayerProjectiles:
      readTelemetryNumber(
        evaluator,
        genome,
        'asteroids.wastedPlayerProjectiles'
      ) ?? 0,
    unattributedPositiveReward:
      readTelemetryNumber(
        evaluator,
        genome,
        'asteroids.unattributedPositiveReward'
      ) ?? 0,
    unresolvedPlayerProjectiles:
      readTelemetryNumber(
        evaluator,
        genome,
        'asteroids.unresolvedPlayerProjectiles'
      ) ?? 0,
  }
}

function summarizeGenerationEnvironmentWork(
  evaluator: unknown,
  genomes: readonly AnyGenome[]
): AsteroidsGenerationEnvironmentWork {
  let preLearningDecisions = 0
  let adaptationDecisions = 0
  let fixedTopologyScoringDecisions = 0
  let frozenScoringDecisions = 0
  for (const genome of genomes) {
    preLearningDecisions += readEpisodeDecisions(
      evaluator,
      genome,
      'asteroids.preLearningSeedPack'
    )
    adaptationDecisions += readEpisodeDecisions(
      evaluator,
      genome,
      'asteroids.adaptationSeedPack'
    )
    fixedTopologyScoringDecisions += readEpisodeDecisions(
      evaluator,
      genome,
      'asteroids.fixedTopologySeedPack'
    )
    frozenScoringDecisions += readEpisodeDecisions(
      evaluator,
      genome,
      'asteroids.seedPack'
    )
  }
  return {
    preLearningDecisions,
    adaptationDecisions,
    fixedTopologyScoringDecisions,
    frozenScoringDecisions,
    totalDecisions:
      preLearningDecisions +
      adaptationDecisions +
      fixedTopologyScoringDecisions +
      frozenScoringDecisions,
  }
}

function createAsteroidsRedevelopmentSummary(
  fixedTopologyRawReturn: number,
  redevelopedRawReturn: number,
  work: LearningWorkSummary
): AsteroidsRedevelopmentSummary {
  return {
    fixedTopologyRawReturn,
    redevelopedRawReturn,
    rawReturnDelta: redevelopedRawReturn - fixedTopologyRawReturn,
    retentionRatio:
      fixedTopologyRawReturn === 0
        ? null
        : redevelopedRawReturn / fixedTopologyRawReturn,
    policyKLSamples: work.redevelopmentPolicyKLSamples,
    policyKLMean: work.redevelopmentPolicyKLMean,
    policyKLMaximum: work.redevelopmentPolicyKLMaximum,
    topologyChanged:
      work.fixedTopologyHash !== work.redevelopedTopologyHash ||
      work.fixedQueryMapHash !== work.redevelopedQueryMapHash,
    disconnected: work.redevelopedLinks === 0,
  }
}

function readEpisodeDecisions(
  evaluator: unknown,
  genome: AnyGenome,
  key: string
): number {
  if (!isEvaluationTelemetryReader(evaluator)) return 0
  for (const record of evaluator.getTelemetry(genome) ?? []) {
    const seedPack = record.values[key]
    if (typeof seedPack !== 'object' || seedPack == null) continue
    if (!('episodes' in seedPack) || !Array.isArray(seedPack.episodes)) continue
    let decisions = 0
    for (const episode of seedPack.episodes) {
      if (
        typeof episode !== 'object' ||
        episode == null ||
        !('decisions' in episode) ||
        typeof episode.decisions !== 'number' ||
        !Number.isFinite(episode.decisions)
      ) {
        throw new Error(`Asteroids ${key} contains invalid decision work`)
      }
      decisions += episode.decisions
    }
    return decisions
  }
  return 0
}

function createFrozenScoreEnvironment(options: {
  environmentOptions: AsteroidsFactoryOptions
  episodes: number
  seed: string
}): AsteroidsEnvironment {
  return new AsteroidsEnvironment({
    ...options.environmentOptions,
    episodes: options.episodes,
    seed: options.seed,
    normalizeFitness: false,
    scoreAfterLearning: false,
  })
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0
  const middle = Math.floor(values.length / 2)
  const right = values[middle]
  if (right == null) return 0
  if (values.length % 2 !== 0) return right
  const left = values[middle - 1]
  return left == null ? right : (left + right) / 2
}

export async function runAsteroidsOracleMatrix(
  options: Omit<AsteroidsOracleRunOptions, 'algorithm' | 'mode'> & {
    algorithms: readonly DemoAlgorithm[]
    modes: readonly AsteroidsMode[]
  }
): Promise<AsteroidsOracleResult[]> {
  return runExperimentMatrix<
    DemoAlgorithm,
    AsteroidsMode,
    AsteroidsOracleResult
  >({
    algorithms: options.algorithms,
    modes: options.modes,
    run: ({ algorithm, mode }) =>
      runAsteroidsOracleCase({ ...options, algorithm, mode }),
    failure: ({ algorithm, mode }, error): AsteroidsOracleFailedResult => ({
      algorithm,
      mode,
      inputEncoding:
        options.observationEncoding ?? ASTEROIDS_DEFAULT_POLICY_ENCODING,
      status: 'failed',
      error,
    }),
  })
}

export function createAsteroidsPPOLearningBudget(
  options: AsteroidsOracleRunOptions,
  episodes: number,
  maxEpisodeSteps: number
): AsteroidsPPOLearningBudget {
  const maximumTransitionsPerLifetime = episodes * maxEpisodeSteps
  const batchTransitions =
    options.batchTransitions ?? Math.min(1_024, maximumTransitionsPerLifetime)
  const minibatchSize = options.minibatchSize ?? Math.min(256, batchTransitions)
  const rolloutLength = options.rolloutLength ?? Math.min(128, maxEpisodeSteps)
  const epochsPerBatch = options.ppoEpochs ?? 4
  const maximumBatchesPerLifetime = Math.ceil(
    maximumTransitionsPerLifetime / batchTransitions
  )
  return {
    updatesEnabled: options.mode !== 'ppo-no-update',
    epochsPerBatch,
    batchTransitions,
    minibatchSize,
    rolloutLength,
    maximumTransitionsPerLifetime,
    maximumBatchesPerLifetime,
    maximumOptimizerUpdatesPerLifetime:
      maximumBatchesPerLifetime *
      epochsPerBatch *
      Math.ceil(batchTransitions / minibatchSize),
    scheduleClock: 'accepted-optimizer-update',
    contextSampling: options.contextSampling === true,
  }
}

function createPPOLearner(
  budget: AsteroidsPPOLearningBudget,
  options: AsteroidsOracleRunOptions
) {
  const config = createAsteroidsPPOStepAgentConfig(budget, options)
  return createModuleLearnerConfig({
    moduleSpecifier: '@neat-evolution/rl-core/ppo',
    inheritance:
      options.mode === 'ppo-lamarckian' ? 'lamarckian' : 'baldwinian',
    options: { config },
  })
}

export function createAsteroidsPPOStepAgentConfig(
  budget: AsteroidsPPOLearningBudget,
  options: Pick<
    AsteroidsOracleRunOptions,
    'learningRate' | 'valueLossCoefficient'
  >
): PPOStepAgentConfig {
  return {
    optimizer: {
      kind: 'adam',
      learningRate:
        options.learningRate ??
        ({
          kind: 'linear',
          initialValue: 0.00025,
          finalValue: 0,
          totalSteps: budget.maximumOptimizerUpdatesPerLifetime,
        } as const),
      epsilon: 1e-5,
      clipGlobalNorm: 0.5,
    },
    updatesEnabled: budget.updatesEnabled,
    policy: { kind: 'categorical', categories: ASTEROIDS_ACTION_COUNT },
    discountFactor: 0.99,
    gaeLambda: 0.95,
    clipRange: 0.1,
    entropyCoefficient: 0.01,
    valueLossCoefficient: options.valueLossCoefficient ?? 0.5,
    valueClipRange: 0.1,
    targetKL: 0.015,
    normalizeAdvantages: true,
    minibatchSize: budget.minibatchSize,
    epochs: budget.epochsPerBatch,
    trajectoryConfig: {
      rolloutLength: budget.rolloutLength,
      batchTransitions: budget.batchTransitions,
    },
    ...(budget.contextSampling
      ? {
          importanceSampling: structuredClone(
            ASTEROIDS_CONTEXT_IMPORTANCE_SAMPLING
          ),
        }
      : {}),
  }
}
