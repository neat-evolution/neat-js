import type { OutputActivationGroup } from '../OutputActivation.ts'
import type { PhenotypeAction } from './PhenotypeAction.ts'

export type PhenotypeRecurrentLink = [from: number, to: number, weight: number]

export interface Phenotype {
  length: number
  inputs: number[]
  outputs: number[]
  actions: PhenotypeAction[]

  /**
   * Optional 1-tick recurrent links: `[from, to, weight]`.
   * Each reads `prevValues[from]` from tick `t - 1` and adds it to
   * `values[to]` before `to` activates on tick `t`.
   * Omitted for purely feedforward networks.
   */
  recurrentLinks?: PhenotypeRecurrentLink[]

  /**
   * Consecutive output groups from the genome configuration. This preserves
   * boundaries between adjacent groups using the same activation, notably
   * two independent softmax groups.
   */
  outputActivationGroups?: readonly OutputActivationGroup[]
}
