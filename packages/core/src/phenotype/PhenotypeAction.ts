import type { Activation } from '../Activation.ts'

export const PhenotypeActionType = {
  Link: 'Link',
  Activation: 'Activation',
} as const

export type PhenotypeActionType =
  (typeof PhenotypeActionType)[keyof typeof PhenotypeActionType]

export type PhenotypeLinkAction = [
  type: typeof PhenotypeActionType.Link,
  from: number,
  to: number,
  weight: number,
]

export type PhenotypeActivationAction = [
  type: typeof PhenotypeActionType.Activation,
  node: number,
  bias: number,
  activation: Activation,
]

export type PhenotypeAction = PhenotypeLinkAction | PhenotypeActivationAction

export function isPhenotypeLinkAction(
  action: PhenotypeAction
): action is PhenotypeLinkAction {
  return action[0] === PhenotypeActionType.Link
}

export function isPhenotypeActivationAction(
  action: PhenotypeAction
): action is PhenotypeActivationAction {
  return action[0] === PhenotypeActionType.Activation
}
