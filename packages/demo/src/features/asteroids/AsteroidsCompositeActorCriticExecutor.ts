import { isCompositePhenotype, type Phenotype } from '@neat-evolution/core'
import {
  createCompositeExecutor,
  type TrainableExecutor,
} from '@neat-evolution/executor'
import {
  ASTEROIDS_COMPOSITE_ACTOR_KEY,
  ASTEROIDS_COMPOSITE_CRITIC_KEY,
} from './AsteroidsCompositeActorCriticAlgorithm.js'
import { ASTEROIDS_ACTION_COUNT } from './AsteroidsEnvironment.js'
import { createSeparatedActorCriticExecutor } from './SeparatedActorCriticExecutor.js'

/** Worker executor for the coevolved composite Asteroids actor and critic. */
export function createExecutor(phenotype: Phenotype): TrainableExecutor {
  if (!isCompositePhenotype(phenotype)) {
    throw new Error(
      'Asteroids composite executor requires a composite phenotype'
    )
  }
  const composite = createCompositeExecutor(phenotype)
  const actor = composite.trainableComponent(ASTEROIDS_COMPOSITE_ACTOR_KEY)
  const critic = composite.trainableComponent(ASTEROIDS_COMPOSITE_CRITIC_KEY)
  if (
    actor.forward(new Float64Array(phenotype.inputs.length)).length !==
    ASTEROIDS_ACTION_COUNT
  ) {
    throw new Error(
      `Composite actor must expose ${ASTEROIDS_ACTION_COUNT} outputs`
    )
  }
  if (critic.forward(new Float64Array(phenotype.inputs.length)).length !== 1) {
    throw new Error('Composite critic must expose one value output')
  }
  return createSeparatedActorCriticExecutor(
    { actor, critic },
    {
      algorithmId: phenotype.composite.algorithmId,
      schemaSignature: phenotype.composite.schemaSignature,
      revision: phenotype.composite.revision,
      actorKey: ASTEROIDS_COMPOSITE_ACTOR_KEY,
      criticKey: ASTEROIDS_COMPOSITE_CRITIC_KEY,
    }
  )
}
