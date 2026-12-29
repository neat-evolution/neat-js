import type { InitConfig } from '@neat-evolution/core'

/** What each output of the CPPN paints. HyperNEAT has them in the same order. */
export const CPPNOutput = {
  /** The weight of a link from an input, or from a hidden point, to a hidden point. */
  ToHidden: 0,
  /** The weight of a link from a hidden point to an output. */
  ToOutput: 1,
  /** The weight of a link straight from an input to an output. */
  Direct: 2,
  /** The bias of the point where the link ends. */
  Bias: 3,
} as const

/** Output index for the optional Link Expression Output (`Leo`) when `useLeo` is `true`. */
export const CPPN_LEO_OUTPUT = 4

/** The CPPN reads where a link starts, where it ends and how long it is. */
export const cppnInitConfig: InitConfig = {
  inputs: 5,
  outputs: Object.keys(CPPNOutput).length,
}

/** Returns the CPPN init config, adding the `Leo` output when `useLeo` is `true`. */
export const createCPPNInitConfig = (options?: {
  useLeo?: boolean
}): InitConfig => ({
  inputs: 5,
  outputs: options?.useLeo ? CPPN_LEO_OUTPUT + 1 : cppnInitConfig.outputs,
})

/** The CPPN paints weights from -1 to 1. The weights of the network are this much larger. */
export const MAX_WEIGHT = 3
