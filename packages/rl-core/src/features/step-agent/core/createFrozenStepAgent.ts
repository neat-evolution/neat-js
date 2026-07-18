import type { StaticExecutor } from '@neat-evolution/executor'
import { createVanillaStepAgent } from './createVanillaStepAgent.js'
import type { StepAgent } from './StepAgent.js'

/** Preserve learner-owned inference transforms and action-head semantics. */
export function createFrozenStepAgent(
  learnedAgent: StepAgent,
  executor: StaticExecutor
): StepAgent {
  return (
    learnedAgent.createFrozenAgent?.(executor) ??
    createVanillaStepAgent(executor)
  )
}
