import type { InitConfig } from '@neat-evolution/core'
import type { PartialEvaluationContext } from '@neat-evolution/evaluation-runtime'
import type { StaticExecutor } from '@neat-evolution/executor'

export type SubstratePoint = [x: number, y: number]

/**
 * Optional normalized `[-1, 1]` substrate geometry described by an environment.
 * Plain `NEAT` and `CPPN` ignore these coordinates; `EvolutionSession` forwards them to
 * `HyperNEAT`, `ES-HyperNEAT`, and `DES-HyperNEAT` when `inputConfig`/`outputConfig` are not
 * explicitly overridden.
 */
export interface EnvironmentSubstrate {
  /** Input node coordinates (`Point[]`) or planes of coordinates (`Point[][]` for DES-HyperNEAT). */
  inputs?: SubstratePoint[] | SubstratePoint[][]
  /** Output node coordinates (`Point[]`) or planes of coordinates (`Point[][]` for DES-HyperNEAT). */
  outputs?: SubstratePoint[] | SubstratePoint[][]
  /** Optional grouped input planes for `DES-HyperNEAT` (e.g. `[ownGrid3x3, oppGrid3x3]`). */
  inputGroups?: SubstratePoint[][]
  /** Optional grouped output planes for `DES-HyperNEAT` (e.g. `[outGrid3x3]`). */
  outputGroups?: SubstratePoint[][]
}

export interface EnvironmentDescription extends InitConfig {
  /** Optional spatial substrate coordinates for geometry-aware algorithms. */
  substrate?: EnvironmentSubstrate
}

/** A task that scores networks. */
export interface Environment<EFO = unknown> {
  description: EnvironmentDescription
  /** What an `EnvironmentFactory` needs to make this environment again in a worker. */
  toFactoryOptions: () => EFO
  /** Use the async methods. `evaluateAsync` is then required. */
  isAsync: boolean
  evaluate: (
    executor: StaticExecutor,
    context?: PartialEvaluationContext
  ) => number
  evaluateAsync?: (
    executor: StaticExecutor,
    context?: PartialEvaluationContext
  ) => Promise<number>
  evaluateBatch?: (
    executors: StaticExecutor[],
    contexts?: readonly PartialEvaluationContext[]
  ) => number[]
  evaluateBatchAsync?: (
    executors: StaticExecutor[],
    contexts?: readonly PartialEvaluationContext[]
  ) => Promise<number[]>
  /** Evaluate participants together in one semantic interaction. */
  evaluateGroup?: (
    executors: StaticExecutor[],
    context?: PartialEvaluationContext
  ) => number[]
  /** Async semantic-group counterpart to `evaluateGroup`. */
  evaluateGroupAsync?: (
    executors: StaticExecutor[],
    context?: PartialEvaluationContext
  ) => Promise<number[]>
}
