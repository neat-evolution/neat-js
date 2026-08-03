import { isCompositePhenotype, type Phenotype } from '@neat-evolution/core'

import {
  type CompositeExecutor,
  createCompositeExecutor,
} from './CompositeExecutor.js'

/** Worker-compatible executor factory for configured composite algorithms. */
export function createExecutor(phenotype: Phenotype): CompositeExecutor {
  if (!isCompositePhenotype(phenotype)) {
    throw new Error('Composite executor requires a composite phenotype')
  }
  return createCompositeExecutor(phenotype)
}
