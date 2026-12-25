import {
  Activation,
  isPhenotypeActivationAction,
  type Phenotype,
  type PhenotypeAction,
} from '@neat-evolution/core'

/**
 * The Rust project sent the inputs through the sigmoid as well. This library does not, because an
 * input of 0 then reads as 0.5. This puts it back, to compare the rest of the network with Rust.
 */
export const withRustInputs = (phenotype: Phenotype): Phenotype => ({
  ...phenotype,
  actions: phenotype.actions.map((action): PhenotypeAction =>
    isPhenotypeActivationAction(action) && phenotype.inputs.includes(action[1])
      ? [action[0], action[1], action[2], Activation.Sigmoid]
      : action
  ),
})
