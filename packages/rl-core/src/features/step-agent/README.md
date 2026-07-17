# Step-agent features

`StepAgent` is the environment-facing lifecycle boundary for stateful policies:

1. `startEpisode()` opens episode state.
2. `act()` opens exactly one action.
3. `completeStep()` closes that action with its outcome.
4. `endEpisode()` closes the episode.
5. `finalize()` flushes eligible evaluation-local work.

This directory contains implementations with supported lifecycle and
serialization contracts:

- `core/` owns the protocol, factory context, transition types, and vanilla
  adapter.
- `behavior-cloning/` owns the supported supervised step-agent feature.
- `ppo/` owns the production-beta discrete PPO feature.

PPO is split by responsibility:

- `createPPOStepAgent.ts` coordinates environment lifecycle, normalization,
  and immutable rollout collection.
- `PPOTrainer.ts` owns epochs, minibatches, optimizer state, target-KL control,
  and update diagnostics.
- `config.ts` validates and normalizes the public configuration.
- `state.ts` validates serialized continuation boundaries.
- `types.ts` defines the public and normalized contracts.
- `plugin.ts` adapts PPO to worker-hydratable `StepAgentFactory` evaluation.

Reusable numerical primitives remain sibling features (`trajectory/`,
`normalization/`, `policy/`, `policy-gradient/`, and `schedule/`) rather than
becoming PPO internals.

Experimental Actor-Critic, A2C, Q-learning, and DQN implementations remain in
their provisional feature directories and are exported only through
`@neat-evolution/rl-core/experimental*`. Promotion into this directory requires
the same lifecycle, numeric, efficacy, diagnostics, and persistence evidence as
PPO.
