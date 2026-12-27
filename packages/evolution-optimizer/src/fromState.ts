import { AntitheticES } from './AntitheticES.ts'
import { CMAES } from './CMAES.ts'
import { PGPE } from './PGPE.ts'
import { SNES } from './SNES.ts'
import type { ContinuousOptimizer, OptimizerState } from './types.ts'

/** Reconstruct any continuous optimizer from its serialized `toState()` snapshot. */
export function fromState(state: OptimizerState): ContinuousOptimizer {
  switch (state.type) {
    case 'snes':
      return SNES.fromState(state)
    case 'antithetic-es':
      return AntitheticES.fromState(state)
    case 'pgpe':
      return PGPE.fromState(state)
    case 'cmaes':
      return CMAES.fromState(state)
  }
}
