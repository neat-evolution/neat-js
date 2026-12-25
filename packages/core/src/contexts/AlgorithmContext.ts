import type { BaseContext } from './BaseContext.ts'
import type { GenomeTypes } from './GenomeTypes.ts'
import type { LinkTypes } from './LinkTypes.ts'
import type { NodeTypes } from './NodeTypes.ts'

export interface AlgorithmContext
  extends BaseContext, NodeTypes, LinkTypes, GenomeTypes {}
