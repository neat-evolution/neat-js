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
export * from './AsteroidsScoreProfile.js'
export * from './AsteroidsWorldModel.js'
