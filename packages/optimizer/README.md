# @neat-evolution/optimizer

Stateful optimization for the stable owned-parameter gradients exposed by
neat-js trainable executors.

The package is independent of phenotype layout and evolutionary algorithms.
It identifies every slot by `ParameterOwnerId` plus `ParameterId`, so the same
optimizer handles direct NEAT weights, root CPPNs, and nested DES-HyperNEAT
owners.

```ts
import { createOptimizer } from '@neat-evolution/optimizer'

const optimizer = createOptimizer({
  kind: 'adam',
  learningRate: {
    kind: 'linear',
    initialValue: 3e-4,
    finalValue: 0,
    totalSteps: 1_000,
  },
  clipGlobalNorm: 0.5,
})

// executor has accumulated output-loss derivatives.
const metrics = optimizer.update(executor)
const state = optimizer.toJSON()
```

`restoreOptimizer(state)` restores counters, partial accumulation, parameter
identity, and Adam moments exactly.

## Update order

For each applied update the optimizer:

1. validates and accumulates one complete stable parameter set;
2. performs configured `sum` or weighted `mean` reduction;
3. removes frozen owners;
4. computes and applies global-norm clipping;
5. applies SGD or Adam bias correction and the current schedule value;
6. applies exact per-owner learning-rate scaling;
7. asks the executor to commit the transformed owned gradients atomically.

Adam uses
`m = beta1*m + (1-beta1)*g`,
`v = beta2*v + (1-beta2)*g²`, and the standard step-indexed bias correction.
The optimizer commits moments and counters only after parameter application
succeeds.

Optimizer state is evaluation-local in Project 09. Lamarckian writeback commits
learned parameters, not optimizer moments.
