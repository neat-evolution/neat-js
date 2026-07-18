import type { Phenotype } from '@neat-evolution/core'
import {
  createTrainableExecutor,
  type TrainableExecutor,
} from '@neat-evolution/executor'
import {
  attachExperimentalExecutorOwner,
  getExperimentalPhenotypeOwner,
} from './phenotypeBridge.js'

export function createExecutor(phenotype: Phenotype): TrainableExecutor {
  return attachExperimentalExecutorOwner(
    createTrainableExecutor(phenotype),
    getExperimentalPhenotypeOwner(phenotype)
  )
}
