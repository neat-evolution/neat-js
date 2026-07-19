# @neat-evolution/ml-core

Dependency-free numerical primitives shared by neat-js learning packages.

Project 27a establishes separate public namespaces for activations, losses,
computed metrics, regularizers, scalar schedules, and descriptive statistics.
The first implementation contains the existing loss and statistics helpers;
Projects 27b through 27d fill the remaining namespaces with tested primitives.

```ts
import { mse } from '@neat-evolution/ml-core/loss'
import { summary } from '@neat-evolution/ml-core/statistics'
```

This package does not contain tensors, autodiff, models, optimizer state,
evolutionary types, or telemetry transport.
