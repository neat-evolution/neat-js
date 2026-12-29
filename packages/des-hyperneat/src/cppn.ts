import type { InitConfig } from '@neat-evolution/core'

/** What each output of a small CPPN paints. */
export const CPPNOutput = {
  /** The weight of a link. */
  Weight: 0,
  /** The bias of the point where the link ends. Only the CPPN of a node is asked for it. */
  Bias: 1,
} as const

/** Output index for the optional Link Expression Output (`Leo`) when `useLeo` is `true`. */
export const CPPN_LEO_OUTPUT = 2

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
