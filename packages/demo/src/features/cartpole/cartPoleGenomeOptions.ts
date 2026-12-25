import { Activation, type GenomeOptions } from '@neat-evolution/core'
import { defaultCPPNNodeOptions } from '@neat-evolution/cppn'
import type { AlgorithmName } from '@neat-evolution/evolution-session/algorithms'
import { CART_POLE_ACTION_COUNT } from './CartPole.ts'

/** Genome options with one softmax group over the CartPole actions. */
export function createCartPoleGenomeOptions(
  algorithm: AlgorithmName
): GenomeOptions {
  const outputActivation = [
    [CART_POLE_ACTION_COUNT, Activation.Softmax],
  ] as const

  if (algorithm === 'CPPN') {
    return {
      hiddenActivations: [...defaultCPPNNodeOptions.hiddenActivations],
      outputActivations: [Activation.Linear],
      standaloneOutputActivation: outputActivation,
    }
  }
  return {
    hiddenActivation: Activation.Tanh,
    outputActivation,
    ...(algorithm === 'HyperNEAT' ? { hiddenLayerSizes: [4, 4] } : {}),
  }
}
