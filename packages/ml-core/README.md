# @neat-evolution/ml-core

Dependency-free numerical primitives shared by neat-js learning packages.

Project 27a established separate public namespaces for activations, losses,
computed metrics, regularizers, scalar schedules, and descriptive statistics.
Project 27b adds scalar activation values and derivatives, stable softmax and
log-softmax operations, and explicit regression and classification losses with
typed-array-compatible value/gradient contracts.

```ts
import { meanSquaredError } from '@neat-evolution/ml-core/loss'
import { summary } from '@neat-evolution/ml-core/statistics'
```

This package does not contain tensors, autodiff, models, optimizer state,
evolutionary types, or telemetry transport.
