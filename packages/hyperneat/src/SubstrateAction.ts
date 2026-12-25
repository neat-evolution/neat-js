export const SubstrateActionType = {
  Activation: 'Activation',
  Link: 'Link',
} as const

export type SubstrateActionType =
  (typeof SubstrateActionType)[keyof typeof SubstrateActionType]

export interface SubstrateActivationAction {
  type: typeof SubstrateActionType.Activation
  node: number
  x: number
  y: number
}

export interface SubstrateLinkAction {
  type: typeof SubstrateActionType.Link
  from: number
  to: number
  x0: number
  y0: number
  x1: number
  y1: number
}

export type SubstrateAction = SubstrateActivationAction | SubstrateLinkAction

export function isSubstrateActivationAction(
  action: SubstrateAction
): action is SubstrateActivationAction {
  return action.type === SubstrateActionType.Activation
}

export function isSubstrateLinkAction(
  action: SubstrateAction
): action is SubstrateLinkAction {
  return action.type === SubstrateActionType.Link
}
