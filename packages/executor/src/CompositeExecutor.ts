import type { CompositePhenotype } from '@neat-evolution/core'

import type { StaticExecutor } from './Executor.js'
import { isTrainableExecutor } from './Executor.js'
import { createTrainableExecutor } from './features/backprop/createTrainableExecutor.js'
import type { TrainableExecutor } from './features/backprop/TrainableExecutor.js'

export interface CompositeExecutorComponent {
  key: string
  algorithmId: string
  executor: TrainableExecutor
}

/** Primary-compatible executor exposing every independently owned component. */
export class CompositeExecutor implements StaticExecutor {
  readonly components: readonly CompositeExecutorComponent[]
  readonly executors: readonly StaticExecutor[]

  constructor(components: readonly CompositeExecutorComponent[]) {
    if (components.length === 0) {
      throw new Error('Composite executor requires at least one component')
    }
    this.components = [...components]
    this.executors = components.map(({ executor }) => executor)
  }

  get primary(): StaticExecutor {
    const primary = this.executors[0]
    if (primary == null)
      throw new Error('Composite executor is missing primary')
    return primary
  }

  component(key: string): StaticExecutor {
    const component = this.components.find((candidate) => candidate.key === key)
    if (component == null) {
      throw new Error(`Unknown composite executor component: ${key}`)
    }
    return component.executor
  }

  trainableComponent(key: string): TrainableExecutor {
    const executor = this.component(key)
    if (!isTrainableExecutor(executor)) {
      throw new Error(`Composite executor component is not trainable: ${key}`)
    }
    return executor
  }

  forward: StaticExecutor['forward'] = (input) => this.primary.forward(input)

  forwardInto: NonNullable<StaticExecutor['forwardInto']> = (input, output) => {
    const forwardInto = this.primary.forwardInto
    if (forwardInto == null) {
      const values = this.primary.forward(input)
      for (let index = 0; index < values.length; index++) {
        output[index] = values[index] ?? 0
      }
      return output
    }
    return forwardInto(input, output)
  }

  forwardBatch: StaticExecutor['forwardBatch'] = (batch) =>
    this.primary.forwardBatch(batch)
}

export function createCompositeExecutor(
  phenotype: CompositePhenotype
): CompositeExecutor {
  return new CompositeExecutor(
    phenotype.composite.components.map((component) => ({
      key: component.key,
      algorithmId: component.algorithmId,
      executor: createTrainableExecutor(component.phenotype),
    }))
  )
}
