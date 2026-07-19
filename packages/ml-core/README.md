# @neat-evolution/ml-core

Dependency-free numerical primitives shared by neat-js learning packages.

Project 27a established separate public namespaces for activations, losses,
computed metrics, scalar schedules, and descriptive statistics.
Project 27b adds scalar activation values and derivatives, stable softmax, and
explicit probability-domain regression and classification losses with
typed-array-compatible value/gradient contracts. Logits-only APIs are omitted
because executors expose post-activation outputs.
Project 27c adds stateless metrics and shared constant, linear, and cosine-decay
schedules. Objective regularizers are intentionally omitted until a neat-js
learner demonstrates a benefit.

```ts
import { meanSquaredError } from '@neat-evolution/ml-core/loss'
import { explainedVariance } from '@neat-evolution/ml-core/metric'
import { scalarScheduleValueAt } from '@neat-evolution/ml-core/schedule'
import { summary } from '@neat-evolution/ml-core/statistics'
```

This package does not contain tensors, autodiff, models, optimizer state,
evolutionary types, or telemetry transport.

New exports must follow the repository's
[ML core extension policy](../../docs/ml-core-extension-policy.md): every
primitive needs a consumer or named near-term owner, explicit equations and
domain behavior, a declared reduction, and derivative evidence where
applicable.
