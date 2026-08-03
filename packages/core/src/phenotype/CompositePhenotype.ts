import type { Phenotype } from './Phenotype.js'

export interface CompositePhenotypeComponent {
  key: string
  algorithmId: string
  phenotype: Phenotype
}

/** Primary-compatible phenotype carrying every component phenotype. */
export interface CompositePhenotype extends Phenotype {
  composite: {
    version: 1
    algorithmId: string
    revision: number
    schemaSignature: string
    components: readonly CompositePhenotypeComponent[]
  }
}

export function isCompositePhenotype(
  phenotype: Phenotype
): phenotype is CompositePhenotype {
  const composite = 'composite' in phenotype ? phenotype.composite : undefined
  return (
    typeof composite === 'object' &&
    composite !== null &&
    'version' in composite &&
    composite.version === 1 &&
    'algorithmId' in composite &&
    typeof composite.algorithmId === 'string' &&
    'revision' in composite &&
    typeof composite.revision === 'number' &&
    'components' in composite &&
    Array.isArray(composite.components)
  )
}
