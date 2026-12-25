import { CPPNAlgorithm } from '@neat-evolution/cppn'
import { DESHyperNEATAlgorithm } from '@neat-evolution/des-hyperneat'
import { ESHyperNEATAlgorithm } from '@neat-evolution/es-hyperneat'
import { HyperNEATAlgorithm } from '@neat-evolution/hyperneat'
import { NEATAlgorithm } from '@neat-evolution/neat'

import type { EvolutionAlgorithm } from './EvolutionSession.js'

export type AlgorithmName =
  | 'NEAT'
  | 'CPPN'
  | 'HyperNEAT'
  | 'ES-HyperNEAT'
  | 'DES-HyperNEAT'

/**
 * All five algorithms by name, for an app that lets a person choose. An app with one algorithm
 * should import that one from its own package, so that the other four are not downloaded.
 */
export const algorithms = {
  NEAT: NEATAlgorithm,
  CPPN: CPPNAlgorithm,
  HyperNEAT: HyperNEATAlgorithm,
  'ES-HyperNEAT': ESHyperNEATAlgorithm,
  'DES-HyperNEAT': DESHyperNEATAlgorithm,
} as unknown as Readonly<Record<AlgorithmName, EvolutionAlgorithm>>
