import type {
  Environment,
  EnvironmentDescription,
} from '@neat-evolution/environment'
import type { EnvironmentRuntimeOptions } from '@neat-evolution/evaluation-runtime'
import type { StaticExecutor } from '@neat-evolution/executor'

export class RuntimeTask implements Environment<{ label: string }> {
  readonly description: EnvironmentDescription = { inputs: 1, outputs: 1 }
  readonly isAsync = false

  constructor(
    readonly options: { label: string },
    readonly runtimeOptions: EnvironmentRuntimeOptions = {}
  ) {}

  evaluate(_executor: StaticExecutor): number {
    return 0
  }

  async evaluateAsync(_executor: StaticExecutor): Promise<number> {
    return 0
  }

  toFactoryOptions(): { label: string } {
    return this.options
  }
}

export function createEnvironment(
  options: { label: string },
  runtimeOptions?: EnvironmentRuntimeOptions
): RuntimeTask {
  return new RuntimeTask(options, runtimeOptions)
}
