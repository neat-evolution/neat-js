import { createGenomeUpdate, type GenomeUpdate } from '../GenomeUpdate.js'
import {
  normalizeOwnedGradients,
  normalizeOwnedParameterValues,
  type OwnedGradient,
  type OwnedParameterValue,
  type ParameterId,
  type ParameterOwnerId,
} from '../TrainableParameter.js'
import type { Phenotype } from './Phenotype.js'
import { type PhenotypeAction, PhenotypeActionType } from './PhenotypeAction.js'

export function phenotypeStructuralSignature(
  phenotype: Pick<Phenotype, 'length' | 'inputs' | 'outputs' | 'actions'>,
  parameterIds?: readonly ParameterId[]
): string {
  assertParameterIds(phenotype.actions, parameterIds)
  const actionKeys = phenotype.actions.map((action, index) =>
    actionStructuralKey(action, parameterIds?.[index])
  )
  actionKeys.sort((left, right) => left.localeCompare(right))
  const inputKeys = phenotype.inputs.map((value, index) => `${index}:${value}`)
  const outputKeys = phenotype.outputs.map(
    (value, index) => `${index}:${value}`
  )
  return [
    'phenotype/v1',
    `length:${phenotype.length}`,
    `inputs:${inputKeys.join(',')}`,
    `outputs:${outputKeys.join(',')}`,
    ...actionKeys,
  ].join('\n')
}

export function ownedParameterValuesFromActions(
  actions: readonly PhenotypeAction[],
  ownerId: ParameterOwnerId,
  parameterIds?: readonly ParameterId[]
): OwnedParameterValue[] {
  assertParameterIds(actions, parameterIds)
  return normalizeOwnedParameterValues(
    actions.map((action, index) => ({
      ownerId,
      parameterId: parameterIds?.[index] ?? inferParameterIdFromAction(action),
      value: action[0] === PhenotypeActionType.Link ? action[3] : action[2],
    }))
  )
}

export function ownedGradientsFromActions(
  actions: readonly PhenotypeAction[],
  gradients: Float64Array,
  ownerId: ParameterOwnerId,
  parameterIds?: readonly ParameterId[]
): OwnedGradient[] {
  if (gradients.length !== actions.length) {
    throw new Error(
      `Expected ${actions.length} action gradients, received ${gradients.length}`
    )
  }
  assertParameterIds(actions, parameterIds)
  return normalizeOwnedGradients(
    actions.map((action, index) => ({
      ownerId,
      parameterId: parameterIds?.[index] ?? inferParameterIdFromAction(action),
      value: gradients[index] ?? 0,
    }))
  )
}

export function createDirectGenomeUpdate(
  phenotype: Pick<Phenotype, 'length' | 'inputs' | 'outputs' | 'actions'>,
  algorithm: string,
  sourceRevision: number,
  ownerId: ParameterOwnerId,
  parameterIds?: readonly ParameterId[]
): GenomeUpdate {
  return createGenomeUpdate({
    algorithm,
    sourceRevision,
    structuralSignature: phenotypeStructuralSignature(phenotype, parameterIds),
    parameters: ownedParameterValuesFromActions(
      phenotype.actions,
      ownerId,
      parameterIds
    ),
  })
}

function actionStructuralKey(
  action: PhenotypeAction,
  parameterId?: ParameterId
): string {
  if (parameterId?.kind === 'link-weight') {
    return `link:${parameterId.fromNodeKey}:${parameterId.toNodeKey}`
  }
  if (parameterId?.kind === 'node-bias') {
    return `activation:${parameterId.nodeKey}:${action[3]}`
  }
  if (action[0] === PhenotypeActionType.Link) {
    return `link:${action[1]}:${action[2]}`
  }
  return `activation:${action[1]}:${action[3]}`
}

function inferParameterIdFromAction(action: PhenotypeAction): ParameterId {
  if (action[0] === PhenotypeActionType.Link) {
    return {
      kind: 'link-weight',
      fromNodeKey: action[1],
      toNodeKey: action[2],
    }
  }
  return { kind: 'node-bias', nodeKey: action[1] }
}

function assertParameterIds(
  actions: readonly PhenotypeAction[],
  parameterIds?: readonly ParameterId[]
): void {
  if (parameterIds == null) return
  if (parameterIds.length !== actions.length) {
    throw new Error(
      `Expected ${actions.length} parameter IDs, received ${parameterIds.length}`
    )
  }
  for (let index = 0; index < actions.length; index++) {
    const action = actions[index]
    const parameterId = parameterIds[index]
    if (action == null || parameterId == null) {
      throw new Error(`Missing action parameter ID at index ${index}`)
    }
    const valid =
      (action[0] === PhenotypeActionType.Link &&
        parameterId.kind === 'link-weight') ||
      (action[0] === PhenotypeActionType.Activation &&
        parameterId.kind === 'node-bias')
    if (!valid) {
      throw new Error(`Action parameter ID kind mismatch at index ${index}`)
    }
  }
}
