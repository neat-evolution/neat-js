import type { InitConfig } from '@neat-evolution/core'

import type { Matrix } from './types.ts'

export type Dimensions = InitConfig

export interface Dataset {
  dimensions: Dimensions
  isClassification: boolean
  oneHotOutput: boolean

  trainingInputs: Matrix
  trainingTargets: Matrix
  validationInputs: Matrix
  validationTargets: Matrix
  testInputs: Matrix
  testTargets: Matrix

  totalCount: number
  trainingCount: number
  validationCount: number
  testCount: number

  /** Optional local manifest; normalized values are serialized independently. */
  preparation?: DatasetPreparation
}

export interface DatasetPreparation {
  readonly sourceDigest: string
  readonly splitDigest: string
  readonly splitSeed: string
  readonly stratified: boolean
  readonly trainingIndices: readonly number[]
  readonly validationIndices: readonly number[]
  readonly testIndices: readonly number[]
  readonly classCounts?: {
    readonly training: readonly number[]
    readonly validation: readonly number[]
    readonly test: readonly number[]
  }
  inputNormalization?: {
    kind: 'z-score'
    means: readonly number[]
    standardDeviations: readonly number[]
  }
}
