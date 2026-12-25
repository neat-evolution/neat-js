import { CoreState } from '@neat-evolution/core'

import { CustomState } from './CustomState.ts'
import type { CustomStateData } from './CustomStateData.ts'
import type { DESHyperNEATStateData } from './DESHyperNEATStateData.ts'

export class DESHyperNEATState extends CoreState<
  CustomStateData,
  CustomStateData,
  CustomState,
  CustomState,
  DESHyperNEATStateData
> {
  public readonly custom: CustomState

  constructor(factoryOptions?: DESHyperNEATStateData) {
    super()
    this.custom = new CustomState(factoryOptions?.custom)
  }

  override node(): CustomState {
    return this.custom
  }

  override link(): CustomState {
    return this.custom
  }

  override toJSON(): DESHyperNEATStateData {
    return {
      ...super.toJSON(),
      custom: this.custom.toJSON(),
    }
  }
}
