import type { SubstrateAction } from './SubstrateAction.ts'

export interface Substrate {
  length: number
  inputs: number[]
  outputs: number[]
  actions: SubstrateAction[]
}
