import type { InitConfig } from '@neat-evolution/core'

/** What each output of a small CPPN paints. */
export const CPPNOutput = {
  /** The weight of a link. */
  Weight: 0,
  /** The bias of the point where the link ends. Only the CPPN of a node is asked for it. */
  Bias: 1,
} as const

/** The CPPN reads where a link starts, where it ends and how long it is. */
export const cppnInitConfig: InitConfig = {
  inputs: 5,
  outputs: Object.keys(CPPNOutput).length,
}
