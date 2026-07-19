import type { EnvironmentFactory } from '@neat-evolution/environment'
import {
  AsteroidsEnvironment,
  type AsteroidsFactoryOptions,
} from './AsteroidsEnvironment.js'

export const createEnvironment: EnvironmentFactory<AsteroidsFactoryOptions> = (
  options,
  runtimeOptions
) => new AsteroidsEnvironment(options, runtimeOptions)

export * from './AsteroidsEnvironment.js'
export * from './AsteroidsPolicyObservation.js'
export * from './AsteroidsPPOCampaign.js'
export * from './AsteroidsPPOResearchProfile.js'
export * from './AsteroidsReferenceActorCritic.js'
export * from './AsteroidsScoreProfile.js'
export * from './AsteroidsStandalonePPO.js'
export * from './AsteroidsVectorPPO.js'
export * from './AsteroidsVectorTrainingEnvironment.js'
export * from './AsteroidsWorldModel.js'
