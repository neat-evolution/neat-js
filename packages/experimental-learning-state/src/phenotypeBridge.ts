import type { Phenotype } from '@neat-evolution/core'
import type { TrainableExecutor } from '@neat-evolution/executor'
import type { ExperimentalLearningStateOwner } from './types.js'

const PHENOTYPE_OWNER_FIELD = '__experimentalLearningStateOwner'
const EXECUTOR_OWNER_FIELD = '__experimentalLearningStateOwner'

export type ExperimentalPhenotype = Phenotype & {
  [PHENOTYPE_OWNER_FIELD]: ExperimentalLearningStateOwner
}

export type ExperimentalTrainableExecutor = TrainableExecutor & {
  [EXECUTOR_OWNER_FIELD]: ExperimentalLearningStateOwner
}

export function attachExperimentalOwner(
  phenotype: Phenotype,
  owner: ExperimentalLearningStateOwner
): ExperimentalPhenotype {
  return Object.assign(phenotype, { [PHENOTYPE_OWNER_FIELD]: owner })
}

export function getExperimentalPhenotypeOwner(
  phenotype: Phenotype
): ExperimentalLearningStateOwner {
  const owner = (phenotype as Partial<ExperimentalPhenotype>)[
    PHENOTYPE_OWNER_FIELD
  ]
  if (owner == null) {
    throw new Error(
      'Experimental phenotype is missing its learning-state owner'
    )
  }
  return owner
}

export function attachExperimentalExecutorOwner(
  executor: TrainableExecutor,
  owner: ExperimentalLearningStateOwner
): ExperimentalTrainableExecutor {
  return Object.assign(executor, { [EXECUTOR_OWNER_FIELD]: owner })
}

export function getExperimentalExecutorOwner(
  executor: TrainableExecutor
): ExperimentalLearningStateOwner {
  const owner = (executor as Partial<ExperimentalTrainableExecutor>)[
    EXECUTOR_OWNER_FIELD
  ]
  if (owner == null) {
    throw new Error('Experimental executor is missing its learning-state owner')
  }
  return owner
}
