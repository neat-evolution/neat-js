import type { Phenotype } from '@neat-evolution/core'

import type { StaticExecutor } from './Executor.ts'

export type ExecutorFactory = (phenotype: Phenotype) => StaticExecutor
