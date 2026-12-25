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
export interface EvolutionSessionCheckpoint<
  Ctx extends AlgorithmContext = AlgorithmContext,
> {
  version: typeof EVOLUTION_SESSION_CHECKPOINT_VERSION
  algorithmId: string
  taskModuleSpecifier: string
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
  if (
    checkpoint.population == null ||
    checkpoint.population.algorithmId !== checkpoint.algorithmId
  ) {
    throw new Error(
      'Evolution-session checkpoint population algorithm identity does not match'
    )
  }
}

export function assertCheckpointCompatibility(
  checkpoint: EvolutionSessionCheckpoint,
  current: {
    algorithmId: string
    taskModuleSpecifier: string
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
}

function assertNonempty(value: string, label: string): void {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Evolution-session checkpoint ${label} must not be empty`)
  }
}
