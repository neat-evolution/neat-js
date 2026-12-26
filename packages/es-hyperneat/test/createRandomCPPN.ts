import {
  Activation,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
} from '@neat-evolution/core'
import type { RNG } from '@neat-evolution/utils'

const activations = [
  Activation.Tanh,
  Activation.Sine,
  Activation.Gaussian,
  Activation.Step,
  Activation.Abs,
  Activation.Exp,
  Activation.None,
]

/** A CPPN with 5 inputs, 2 outputs, and hidden nodes that read any earlier node. */
export function createRandomCPPN(rng: RNG): Phenotype {
  const hidden = rng.genIntRange(0, 5)
  const length = 5 + hidden + 2
  const actions: PhenotypeAction[] = []
  for (let node = 5; node < length; node++) {
    const sources = node < 5 + hidden ? node : 5 + hidden
    for (let from = 0; from < sources; from++) {
      if (rng.gen() < 0.6) {
        const weight = (rng.gen() - 0.5) * 8
        actions.push([PhenotypeActionType.Link, from, node, weight])
      }
    }
    const activation =
      activations[rng.genIntRange(0, activations.length)] ?? Activation.Tanh
    const bias = rng.gen() - 0.5
    actions.push([PhenotypeActionType.Activation, node, bias, activation])
  }
  return {
    length,
    inputs: [0, 1, 2, 3, 4],
    outputs: [length - 2, length - 1],
    actions,
  }
}
