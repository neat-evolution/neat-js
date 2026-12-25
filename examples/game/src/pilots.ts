import { Activation } from '@neat-evolution/core'
import { algorithms } from '@neat-evolution/evolution-session/algorithms'

/** Each pilot has a population of its own, with its own algorithm and its own task. */
export const pilots = {
  hunter: { algorithm: algorithms.HyperNEAT, task: { distance: 0 } },
  guard: { algorithm: algorithms.NEAT, task: { distance: 0.3 } },
  scout: { algorithm: algorithms.CPPN, task: { distance: 0.6 } },
}

export type PilotName = keyof typeof pilots

/** A pilot steers left and right, and up and down. */
export const genomeOptions = { outputActivation: Activation.Tanh }
