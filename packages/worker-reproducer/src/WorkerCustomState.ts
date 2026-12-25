import type { LinkKey, NEATState, State } from '@neat-evolution/core'

import { WorkerState } from './WorkerState.ts'

/** Tells the main thread that `key` uses the CPPN state of `oldKey` from now on. */
export type CloneCPPNState = (key: LinkKey, oldKey: LinkKey) => void

/** Stands in for the state that keeps one CPPN state for each link, as DES-HyperNEAT does. */
export class WorkerCustomState implements State<undefined> {
  private readonly cloneCPPNState: CloneCPPNState
  private readonly singleCPPNState = new WorkerState()
  private readonly uniqueCPPNStates = new Map<LinkKey, NEATState>()

  constructor(cloneCPPNState: CloneCPPNState) {
    this.cloneCPPNState = cloneCPPNState
  }

  getKey(key: LinkKey): LinkKey {
    return key
  }

  getState(key: LinkKey, singleCPPNState: boolean): NEATState | undefined {
    return this.getOrCreateState(key, singleCPPNState)
  }

  getOrCreateState(key: LinkKey, singleCPPNState: boolean): NEATState {
    if (singleCPPNState) return this.singleCPPNState
    let state = this.uniqueCPPNStates.get(key)
    if (state == null) {
      state = new WorkerState()
      this.uniqueCPPNStates.set(key, state)
    }
    return state
  }

  setState(key: LinkKey, state: NEATState): void {
    if (this.uniqueCPPNStates.has(key)) return
    if (!(state instanceof WorkerState)) throw new Error('Invalid state')
    this.uniqueCPPNStates.set(key, state)
  }

  cloneState(key: LinkKey, oldKey: LinkKey): void {
    this.cloneCPPNState(key, oldKey)
    const oldState = this.uniqueCPPNStates.get(oldKey)
    if (oldState != null) this.uniqueCPPNStates.set(key, oldState)
  }

  toJSON(): undefined {
    throw new Error('Not implemented.')
  }
}
