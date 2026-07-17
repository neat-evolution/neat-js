import type { Outputs, TrainableExecutor } from '@neat-evolution/executor'
import type { StepAgent } from '../../core/StepAgent.js'
import type { StepOutcome } from '../../core/StepTypes.js'

export interface BehaviorCloningStepAgentConfig {
  learningRate: number
  actionCount: number
  /** StepOutcome.info field containing the integer teacher action. */
  targetActionKey?: string
}

function releaseOutput(output: Outputs): void {
  if (
    output instanceof Float64Array &&
    'release' in output &&
    typeof (output as unknown as { release: () => void }).release === 'function'
  ) {
    ;(output as unknown as { release: () => void }).release()
  }
}

function readTargetAction(
  outcome: StepOutcome,
  targetActionKey: string,
  actionCount: number
): number {
  const info = outcome.info
  if (typeof info !== 'object' || info === null) {
    throw new Error(`Behavior cloning requires outcome.info.${targetActionKey}`)
  }

  const targetAction = (info as Record<string, unknown>)[targetActionKey]
  if (
    !Number.isInteger(targetAction) ||
    (targetAction as number) < 0 ||
    (targetAction as number) >= actionCount
  ) {
    throw new Error(
      `Behavior cloning target ${targetActionKey} must be an integer in [0, ${actionCount})`
    )
  }
  return targetAction as number
}

/**
 * Online supervised control agent.
 *
 * The environment supplies one integer teacher action on every step. The agent
 * acts with its current policy, then takes one backpropagation step toward the
 * teacher's one-hot target. This is deliberately a supervised baseline, not a
 * reward-learning algorithm.
 */
export function createBehaviorCloningStepAgent(
  trainable: TrainableExecutor,
  config: BehaviorCloningStepAgentConfig
): StepAgent {
  validateConfig(config)

  const targetActionKey = config.targetActionKey ?? 'targetAction'
  const action = new Float64Array(config.actionCount)
  const errors = new Float64Array(config.actionCount)
  let stepOpen = false

  return {
    act(observation: Float64Array): Float64Array {
      if (stepOpen) {
        throw new Error(
          'completeStep() must be called before act() opens another step'
        )
      }

      const output = trainable.forward(observation)
      if (output.length !== config.actionCount) {
        releaseOutput(output)
        throw new Error(
          `Behavior cloning expected ${config.actionCount} outputs, received ${output.length}`
        )
      }
      action.set(output)
      releaseOutput(output)
      stepOpen = true
      return action
    },

    completeStep(outcome: StepOutcome): void {
      if (!stepOpen) {
        throw new Error('completeStep() called without an open step')
      }

      const targetAction = readTargetAction(
        outcome,
        targetActionKey,
        config.actionCount
      )
      for (let i = 0; i < errors.length; i++) {
        errors[i] = (action[i] as number) - (i === targetAction ? 1 : 0)
      }
      trainable.backward(errors, config.learningRate)
      stepOpen = false
    },

    startEpisode(): void {
      if (stepOpen) {
        throw new Error('Cannot start an episode with an open step')
      }
    },

    endEpisode(): void {
      if (stepOpen) {
        throw new Error('Cannot end an episode with an open step')
      }
    },

    finalize(): void {
      if (stepOpen) {
        throw new Error('Cannot finalize behavior cloning with an open step')
      }
    },
  }
}

function validateConfig(config: BehaviorCloningStepAgentConfig): void {
  if (!Number.isFinite(config.learningRate) || config.learningRate < 0) {
    throw new Error(
      'Behavior cloning learning rate must be finite and non-negative'
    )
  }
  if (!Number.isInteger(config.actionCount) || config.actionCount <= 0) {
    throw new Error('Behavior cloning action count must be a positive integer')
  }
  if (
    config.targetActionKey !== undefined &&
    config.targetActionKey.length === 0
  ) {
    throw new Error('Behavior cloning target action key cannot be empty')
  }
}
