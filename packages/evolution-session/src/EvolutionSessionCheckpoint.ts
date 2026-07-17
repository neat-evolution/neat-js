import type {
  AlgorithmContext,
  ConfigDataOf,
  GenomeFactoryOptionsOf,
  GenomeOptionsOf,
  LinkDataOf,
  NodeHiddenDataOf,
  StateDataOf,
} from '@neat-evolution/core'
import type { PopulationData } from '@neat-evolution/evolution'

export const EVOLUTION_SESSION_CHECKPOINT_VERSION = 1 as const
export const EVALUATION_LOCAL_OPTIMIZER_STATE =
  'evaluation-local-reset' as const

export interface CheckpointLearnerIdentity {
  moduleSpecifier: string
  inheritance: 'baldwinian' | 'lamarckian'
  options?: Record<string, unknown>
}

export interface EvolutionSessionCheckpoint<
  Ctx extends AlgorithmContext = AlgorithmContext,
> {
  version: typeof EVOLUTION_SESSION_CHECKPOINT_VERSION
  algorithmId: string
  taskModuleSpecifier: string
  learner?: CheckpointLearnerIdentity
  optimizerStateLifetime: typeof EVALUATION_LOCAL_OPTIMIZER_STATE
  rngSeed: string
  nextEvolutionIteration: number
  populationInitialized: true
  population: PopulationData<
    ConfigDataOf<Ctx>,
    StateDataOf<Ctx>,
    NodeHiddenDataOf<Ctx>,
    LinkDataOf<Ctx>,
    GenomeFactoryOptionsOf<Ctx>,
    GenomeOptionsOf<Ctx>
  >
}

export function validateEvolutionSessionCheckpoint(
  checkpoint: EvolutionSessionCheckpoint
): void {
  if (checkpoint.version !== EVOLUTION_SESSION_CHECKPOINT_VERSION) {
    throw new Error(
      `Unsupported evolution-session checkpoint version ${String(checkpoint.version)}`
    )
  }
  assertNonempty(checkpoint.algorithmId, 'algorithmId')
  assertNonempty(checkpoint.taskModuleSpecifier, 'taskModuleSpecifier')
  assertNonempty(checkpoint.rngSeed, 'rngSeed')
  if (
    !Number.isSafeInteger(checkpoint.nextEvolutionIteration) ||
    checkpoint.nextEvolutionIteration < 0
  ) {
    throw new Error(
      'Evolution-session checkpoint nextEvolutionIteration must be non-negative'
    )
  }
  if (checkpoint.populationInitialized !== true) {
    throw new Error(
      'Evolution-session checkpoints require an initialized population'
    )
  }
  if (checkpoint.optimizerStateLifetime !== EVALUATION_LOCAL_OPTIMIZER_STATE) {
    throw new Error('Unsupported optimizer-state lifetime in checkpoint')
  }
  if (
    checkpoint.population == null ||
    checkpoint.population.algorithmId !== checkpoint.algorithmId
  ) {
    throw new Error(
      'Evolution-session checkpoint population algorithm identity does not match'
    )
  }
  validateLearnerIdentity(checkpoint.learner)
}

export function assertCheckpointCompatibility(
  checkpoint: EvolutionSessionCheckpoint,
  current: {
    algorithmId: string
    taskModuleSpecifier: string
    learner?: CheckpointLearnerIdentity
  }
): void {
  validateEvolutionSessionCheckpoint(checkpoint)
  if (checkpoint.algorithmId !== current.algorithmId) {
    throw new Error(
      `Checkpoint algorithm ${checkpoint.algorithmId} does not match ${current.algorithmId}`
    )
  }
  if (checkpoint.taskModuleSpecifier !== current.taskModuleSpecifier) {
    throw new Error('Checkpoint task module does not match this session')
  }
  if (
    stableValueSignature(checkpoint.learner) !==
    stableValueSignature(current.learner)
  ) {
    throw new Error(
      'Checkpoint learner configuration does not match this session'
    )
  }
}

function validateLearnerIdentity(
  learner: CheckpointLearnerIdentity | undefined
): void {
  if (learner == null) return
  assertNonempty(learner.moduleSpecifier, 'learner.moduleSpecifier')
  if (
    learner.inheritance !== 'baldwinian' &&
    learner.inheritance !== 'lamarckian'
  ) {
    throw new Error('Checkpoint learner inheritance is invalid')
  }
}

function assertNonempty(value: string, label: string): void {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Evolution-session checkpoint ${label} must not be empty`)
  }
}

function stableValueSignature(value: unknown): string {
  if (value === undefined) return 'undefined'
  if (value === null) return 'null'
  if (typeof value === 'number') return `number:${String(value)}`
  if (typeof value === 'string') return `string:${JSON.stringify(value)}`
  if (typeof value === 'boolean') return `boolean:${String(value)}`
  if (typeof value === 'bigint') return `bigint:${String(value)}`
  if (Array.isArray(value)) {
    return `array:[${value.map(stableValueSignature).join(',')}]`
  }
  if (ArrayBuffer.isView(value)) {
    const bytes = new Uint8Array(
      value.buffer,
      value.byteOffset,
      value.byteLength
    )
    return `view:${value.constructor.name}:${Array.from(bytes).join(',')}`
  }
  if (value instanceof ArrayBuffer) {
    return `buffer:${Array.from(new Uint8Array(value)).join(',')}`
  }
  if (value instanceof Date) return `date:${value.toISOString()}`
  if (value instanceof Map) {
    const entries = Array.from(
      value,
      ([key, entryValue]) =>
        `${stableValueSignature(key)}=>${stableValueSignature(entryValue)}`
    )
    entries.sort()
    return `map:{${entries.join(',')}}`
  }
  if (value instanceof Set) {
    const entries = Array.from(value, stableValueSignature)
    entries.sort()
    return `set:{${entries.join(',')}}`
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value).map(
      ([key, entryValue]) =>
        `${JSON.stringify(key)}:${stableValueSignature(entryValue)}`
    )
    entries.sort()
    return `object:{${entries.join(',')}}`
  }
  throw new Error('Checkpoint identity contains an unsupported value')
}
