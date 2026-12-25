import type { OutputActivationGroup } from '../OutputActivation.js'
import type { PhenotypeAction } from './PhenotypeAction.js'

export interface Phenotype {
  length: number
  inputs: number[]
  outputs: number[]
  actions: PhenotypeAction[]

  /**
   * Consecutive output groups from the genome configuration. This preserves
   * boundaries between adjacent groups using the same activation, notably
   * two independent softmax groups.
   */
  outputActivationGroups?: readonly OutputActivationGroup[]
}
