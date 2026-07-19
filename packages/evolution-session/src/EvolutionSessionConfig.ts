import type {
  Algorithm,
  AlgorithmContext,
  ConfigDataOf,
  GenomeFactoryOptionsOf,
  GenomeOptionsOf,
  LinkDataOf,
  NodeHiddenDataOf,
  StateDataOf,
} from '@neat-evolution/core'
import type { EnvironmentConfig } from '@neat-evolution/environment'
import type { LearningInheritance } from '@neat-evolution/evaluation-runtime'
import {
  type EvaluationSchedule,
  IndependentEvaluationSchedule,
} from '@neat-evolution/evaluation-schedule'
import type {
  EvolutionOptions,
  PopulationCreator,
  PopulationFactoryOptions,
  PopulationOptions,
} from '@neat-evolution/evolution'
import type { MetricSink } from '@neat-evolution/telemetry'
import type { RNG } from '@neat-evolution/utils'
import { createRNG } from '@neat-evolution/utils'

import {
  type BuiltInEvolutionAlgorithmName,
  type EvolutionAlgorithmDefinition,
  getBuiltInEvolutionAlgorithmDefinition,
} from './builtInAlgorithms.js'
import {
  assertCheckpointCompatibility,
  type EvolutionSessionCheckpoint,
} from './EvolutionSessionCheckpoint.js'

export interface WorkerEvaluationBackendConfig {
  kind: 'workers'
  algorithmModuleSpecifier?: string
  executorModuleSpecifier?: string
  threadCount?: number
  taskCount?: number
  evaluatorWorkerScriptUrl?: URL | string
  reproducerWorkerScriptUrl?: URL | string
  callTimeoutMs?: number
  startupTimeoutMs?: number
  shutdownTimeoutMs?: number
  verbose?: boolean
}

export type EvaluationBackendConfig = WorkerEvaluationBackendConfig

export interface EvolutionSessionAlgorithmOptions<
  Ctx extends AlgorithmContext = AlgorithmContext,
> {
  name?: BuiltInEvolutionAlgorithmName
  definition?: EvolutionAlgorithmDefinition
  algorithm?: Algorithm<Ctx> & PopulationCreator<Ctx>
  configData?: ConfigDataOf<Ctx>
  genomeOptions?: GenomeOptionsOf<Ctx>
}

export interface ModuleEvaluationTaskConfig {
  kind: 'module'
  descriptor: EnvironmentConfig
  moduleSpecifier: string
}

export type EvaluationTaskConfig = ModuleEvaluationTaskConfig

/** Construct and validate one worker-hydratable evaluation task contract. */
export function createModuleEvaluationTaskConfig(
  config: Omit<ModuleEvaluationTaskConfig, 'kind'>
): ModuleEvaluationTaskConfig {
  const task: ModuleEvaluationTaskConfig = {
    kind: 'module',
    ...config,
  }
  validateTask(task)
  return task
}

export interface ModuleLearnerConfig<
  TOptions extends Record<string, unknown> = Record<string, unknown>,
> {
  kind: 'module'
  moduleSpecifier: string
  inheritance: LearningInheritance
  options?: TOptions
}

export type LearnerConfig = ModuleLearnerConfig

export interface IndependentScheduleConfig {
  kind: 'independent'
  pageSize?: number
  seedMode?: 'per-organism' | 'shared'
}

export interface CustomScheduleConfig {
  kind: 'custom'
  schedule: EvaluationSchedule
}

export type EvaluationScheduleConfig =
  | IndependentScheduleConfig
  | CustomScheduleConfig

export interface EvolutionSessionPopulationOptions<
  Ctx extends AlgorithmContext = AlgorithmContext,
> {
  options?: Partial<PopulationOptions>
  factoryOptions?: PopulationFactoryOptions<
    ConfigDataOf<Ctx>,
    StateDataOf<Ctx>,
    NodeHiddenDataOf<Ctx>,
    LinkDataOf<Ctx>,
    GenomeFactoryOptionsOf<Ctx>,
    GenomeOptionsOf<Ctx>
  >
}

export interface EvolutionSessionEvaluationOptions {
  backend?: EvaluationBackendConfig
  schedule?: EvaluationScheduleConfig
  telemetry?: MetricSink
}

export interface IndependentWorkerEvaluationOptions
  extends Omit<WorkerEvaluationBackendConfig, 'kind'> {
  pageSize?: number
  seedMode?: IndependentScheduleConfig['seedMode']
  telemetry?: MetricSink
}

/** Build the standard worker-backed independent-evaluation rig. */
export function createIndependentWorkerEvaluationConfig(
  options: IndependentWorkerEvaluationOptions = {}
): EvolutionSessionEvaluationOptions {
  const { pageSize, seedMode, telemetry, ...backend } = options
  const evaluation: EvolutionSessionEvaluationOptions = {
    schedule: {
      kind: 'independent',
      ...(pageSize == null ? {} : { pageSize }),
      ...(seedMode == null ? {} : { seedMode }),
    },
    backend: {
      kind: 'workers',
      ...backend,
    },
    ...(telemetry == null ? {} : { telemetry }),
  }
  normalizeSchedule(evaluation.schedule, false)
  normalizeBackend(evaluation.backend, undefined)
  return evaluation
}

export interface EvolutionSessionOptions<
  Ctx extends AlgorithmContext = AlgorithmContext,
> {
  algorithm: EvolutionSessionAlgorithmOptions<Ctx>
  task: EvaluationTaskConfig
  learner?: LearnerConfig
  population?: EvolutionSessionPopulationOptions<Ctx>
  evolution?: Partial<EvolutionOptions>
  evaluation?: EvolutionSessionEvaluationOptions
  rng?: RNG
  signal?: AbortSignal
  checkpoint?: EvolutionSessionCheckpoint<Ctx>
}

export interface NormalizedEvolutionSessionConfig<
  Ctx extends AlgorithmContext = AlgorithmContext,
> {
  algorithm: Algorithm<Ctx> & PopulationCreator<Ctx>
  task: EnvironmentConfig
  taskModuleSpecifier: string
  learner?: ModuleLearnerConfig
  schedule: EvaluationSchedule
  backend: WorkerEvaluationBackendConfig
  evolutionOptions?: Partial<EvolutionOptions>
  populationOptions?: Partial<PopulationOptions>
  configData?: ConfigDataOf<Ctx>
  genomeOptions?: GenomeOptionsOf<Ctx>
  populationFactoryOptions?: PopulationFactoryOptions<
    ConfigDataOf<Ctx>,
    StateDataOf<Ctx>,
    NodeHiddenDataOf<Ctx>,
    LinkDataOf<Ctx>,
    GenomeFactoryOptionsOf<Ctx>,
    GenomeOptionsOf<Ctx>
  >
  rng?: RNG
  telemetry?: MetricSink
  signal?: AbortSignal
  restoredNextEvolutionIteration?: number
  restoredPopulationInitialized?: true
}

function assertNonEmptyString(
  value: unknown,
  label: string
): asserts value is string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`${label} must be a non-empty string`)
  }
}

function assertModuleSpecifier(
  value: unknown,
  label: string
): asserts value is string {
  try {
    assertNonEmptyString(value, label)
  } catch {
    throw new TypeError(`${label} must be a non-empty module specifier`)
  }
}

function assertStructuredCloneable(value: unknown, label: string): void {
  const clone = globalThis.structuredClone as
    | ((input: unknown) => unknown)
    | undefined
  if (clone == null) return
  try {
    clone(value)
  } catch {
    throw new TypeError(`${label} must be structured-cloneable worker data`)
  }
}

function assertPositiveInteger(value: unknown, label: string): void {
  if (!Number.isInteger(value) || (value as number) <= 0) {
    throw new RangeError(`${label} must be a positive integer`)
  }
}

function assertPositiveFinite(value: unknown, label: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive finite number`)
  }
}

function validateTask(task: EvaluationTaskConfig): void {
  if (task == null || task.kind !== 'module') {
    throw new TypeError('task.kind must be "module"')
  }
  assertModuleSpecifier(task.moduleSpecifier, 'task.moduleSpecifier')
  const descriptor = task.descriptor
  if (descriptor == null || typeof descriptor.toFactoryOptions !== 'function') {
    throw new TypeError('task.descriptor must provide toFactoryOptions()')
  }
  const description = descriptor.description
  if (description == null || typeof description !== 'object') {
    throw new TypeError('task.descriptor.description must be an object')
  }
  const { inputs, outputs } = description
  if (!Number.isInteger(inputs) || inputs < 0) {
    throw new RangeError(
      'task.descriptor.description.inputs must be a non-negative integer'
    )
  }
  assertPositiveInteger(outputs, 'task.descriptor.description.outputs')
}

function validateLearner(learner: LearnerConfig | undefined): void {
  if (learner == null) return
  if (learner.kind !== 'module') {
    throw new TypeError('learner.kind must be "module"')
  }
  assertModuleSpecifier(learner.moduleSpecifier, 'learner.moduleSpecifier')
  if (
    learner.inheritance !== 'baldwinian' &&
    learner.inheritance !== 'lamarckian'
  ) {
    throw new TypeError(
      'learner.inheritance must be "baldwinian" or "lamarckian"'
    )
  }
  if (
    learner.options != null &&
    (typeof learner.options !== 'object' || Array.isArray(learner.options))
  ) {
    throw new TypeError('learner.options must be an object')
  }
  if (
    learner.options != null &&
    ('inheritance' in learner.options || 'isLamarckian' in learner.options)
  ) {
    throw new TypeError(
      'learner runtime inheritance is derived from learner.inheritance'
    )
  }
  if (learner.options != null) {
    assertStructuredCloneable(learner.options, 'learner.options')
  }
}

/** Construct and validate one worker-hydratable learner module contract. */
export function createModuleLearnerConfig<
  TOptions extends Record<string, unknown> = Record<string, unknown>,
>(
  config: Omit<ModuleLearnerConfig<TOptions>, 'kind'>
): ModuleLearnerConfig<TOptions> {
  const learner: ModuleLearnerConfig<TOptions> = {
    kind: 'module',
    ...config,
  }
  validateLearner(learner)
  return learner
}

function normalizeSchedule(
  config: EvaluationScheduleConfig | undefined,
  hasLearner: boolean
): EvaluationSchedule {
  if (config == null || config.kind === 'independent') {
    return new IndependentEvaluationSchedule(
      config == null
        ? hasLearner
          ? { pageSize: 1 }
          : {}
        : {
            ...(config.pageSize == null
              ? hasLearner
                ? { pageSize: 1 }
                : {}
              : { pageSize: config.pageSize }),
            ...(config.seedMode == null ? {} : { seedMode: config.seedMode }),
          }
    )
  }
  if (config.kind === 'custom') {
    if (
      config.schedule == null ||
      typeof config.schedule.evaluate !== 'function'
    ) {
      throw new TypeError(
        'evaluation.schedule.schedule must implement evaluate()'
      )
    }
    return config.schedule
  }
  throw new TypeError(
    'evaluation.schedule.kind must be "independent" or "custom"'
  )
}

function normalizeBackend(
  backend: EvaluationBackendConfig | undefined,
  learner: LearnerConfig | undefined
): WorkerEvaluationBackendConfig {
  const normalized: WorkerEvaluationBackendConfig = backend ?? {
    kind: 'workers',
  }
  if (normalized.kind !== 'workers') {
    throw new TypeError('evaluation.backend.kind must be "workers"')
  }
  if (normalized.algorithmModuleSpecifier != null) {
    assertModuleSpecifier(
      normalized.algorithmModuleSpecifier,
      'evaluation.backend.algorithmModuleSpecifier'
    )
  }
  if (normalized.executorModuleSpecifier != null) {
    assertModuleSpecifier(
      normalized.executorModuleSpecifier,
      'evaluation.backend.executorModuleSpecifier'
    )
  }
  if (normalized.threadCount != null) {
    assertPositiveInteger(
      normalized.threadCount,
      'evaluation.backend.threadCount'
    )
  }
  if (normalized.taskCount != null) {
    assertPositiveInteger(normalized.taskCount, 'evaluation.backend.taskCount')
  }
  for (const [label, value] of [
    ['callTimeoutMs', normalized.callTimeoutMs],
    ['startupTimeoutMs', normalized.startupTimeoutMs],
    ['shutdownTimeoutMs', normalized.shutdownTimeoutMs],
  ] as const) {
    if (value != null) {
      assertPositiveFinite(value, `evaluation.backend.${label}`)
    }
  }
  return {
    ...normalized,
    ...(normalized.executorModuleSpecifier == null && learner != null
      ? { executorModuleSpecifier: '@neat-evolution/executor/backprop' }
      : {}),
  }
}

function resolveAlgorithmDefinition<
  Ctx extends AlgorithmContext = AlgorithmContext,
>(
  options: EvolutionSessionAlgorithmOptions<Ctx>
): EvolutionAlgorithmDefinition | undefined {
  if (options.definition != null) return options.definition
  if (options.name != null) {
    return getBuiltInEvolutionAlgorithmDefinition(options.name)
  }
  return undefined
}

function resolveAlgorithm<Ctx extends AlgorithmContext = AlgorithmContext>(
  options: EvolutionSessionAlgorithmOptions<Ctx>
): Algorithm<Ctx> & PopulationCreator<Ctx> {
  const definition = resolveAlgorithmDefinition(options)
  const algorithm =
    options.algorithm ??
    (definition?.algorithm as
      | (Algorithm<Ctx> & PopulationCreator<Ctx>)
      | undefined)
  if (algorithm == null) {
    throw new Error('EvolutionSession requires an algorithm')
  }
  assertModuleSpecifier(algorithm.moduleSpecifier, 'algorithm.moduleSpecifier')
  assertNonEmptyString(algorithm.id, 'algorithm.id')
  return algorithm
}

export function createEvolutionSessionConfig<
  Ctx extends AlgorithmContext = AlgorithmContext,
>(config: EvolutionSessionOptions<Ctx>): NormalizedEvolutionSessionConfig<Ctx> {
  if (config.algorithm == null) {
    throw new Error('EvolutionSession requires an algorithm')
  }
  validateTask(config.task)
  validateLearner(config.learner)

  const algorithmDefinition = resolveAlgorithmDefinition(config.algorithm)
  const algorithm = resolveAlgorithm(config.algorithm)
  const checkpoint = config.checkpoint
  if (checkpoint != null) {
    if (config.rng != null) {
      throw new Error(
        'EvolutionSession checkpoint supplies RNG state; config.rng must be omitted'
      )
    }
    assertCheckpointCompatibility(checkpoint, {
      algorithmId: algorithm.id,
      taskModuleSpecifier: config.task.moduleSpecifier,
      ...(config.learner == null
        ? {}
        : {
            learner: {
              moduleSpecifier: config.learner.moduleSpecifier,
              inheritance: config.learner.inheritance,
              ...(config.learner.options == null
                ? {}
                : { options: config.learner.options }),
            },
          }),
    })
  }

  return {
    algorithm,
    ...(checkpoint != null
      ? { configData: checkpoint.population.config as ConfigDataOf<Ctx> }
      : config.algorithm.configData != null ||
          algorithmDefinition?.createDefaultConfigData != null
        ? {
            configData: (config.algorithm.configData ??
              algorithmDefinition?.createDefaultConfigData?.()) as ConfigDataOf<Ctx>,
          }
        : {}),
    ...(checkpoint != null
      ? {
          genomeOptions: checkpoint.population
            .genomeOptions as GenomeOptionsOf<Ctx>,
        }
      : config.algorithm.genomeOptions != null ||
          algorithmDefinition?.createDefaultGenomeOptions != null
        ? {
            genomeOptions: (config.algorithm.genomeOptions ??
              algorithmDefinition?.createDefaultGenomeOptions?.() ??
              algorithm.defaultOptions) as GenomeOptionsOf<Ctx>,
          }
        : {}),
    task: config.task.descriptor,
    taskModuleSpecifier: config.task.moduleSpecifier,
    ...(config.learner != null ? { learner: { ...config.learner } } : {}),
    schedule: normalizeSchedule(
      config.evaluation?.schedule,
      config.learner != null
    ),
    backend: normalizeBackend(config.evaluation?.backend, config.learner),
    ...(config.evolution != null ? { evolutionOptions: config.evolution } : {}),
    ...(checkpoint != null
      ? { populationOptions: checkpoint.population.populationOptions }
      : config.population?.options != null
        ? { populationOptions: config.population.options }
        : {}),
    ...(checkpoint != null
      ? {
          populationFactoryOptions: checkpoint.population.factoryOptions,
          restoredNextEvolutionIteration: checkpoint.nextEvolutionIteration,
          restoredPopulationInitialized: true,
        }
      : config.population?.factoryOptions != null
        ? { populationFactoryOptions: config.population.factoryOptions }
        : {}),
    ...(config.evaluation?.telemetry != null
      ? { telemetry: config.evaluation.telemetry }
      : {}),
    ...(checkpoint != null
      ? { rng: createRNG(checkpoint.rngSeed) }
      : config.rng != null
        ? { rng: config.rng }
        : {}),
    ...(config.signal != null ? { signal: config.signal } : {}),
  }
}
