import {
  CoreState,
  type ExtendedState,
  type StateData,
} from '@neat-evolution/core'

import { type CloneCPPNState, WorkerCustomState } from './WorkerCustomState.js'

/** The state of an algorithm inside a worker. The main thread has the real one. */
export class WorkerState<
  NSD = unknown,
  LSD = unknown,
  NS extends ExtendedState<NSD> = ExtendedState<NSD>,
  LS extends ExtendedState<LSD> = ExtendedState<LSD>,
  SD extends StateData = StateData,
> extends CoreState<NSD, LSD, NS, LS, SD> {
  public readonly custom: WorkerCustomState | null

  /** @param cloneCPPNState For algorithms that give each link a CPPN of its own. */
  constructor(cloneCPPNState?: CloneCPPNState) {
    super()
    this.custom =
      cloneCPPNState == null ? null : new WorkerCustomState(cloneCPPNState)
  }

  override node(): NS {
    return this.custom as unknown as NS
  }

  override link(): LS {
    return this.custom as unknown as LS
  }
}
