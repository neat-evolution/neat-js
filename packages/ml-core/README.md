# @neat-evolution/ml-core

Dependency-free numerical functions shared by the executor and the dataset
environment.

- `@neat-evolution/ml-core/activation` — scalar activation functions and a
  numerically stable softmax.
- `@neat-evolution/ml-core/loss` — `meanSquaredError` and
  `categoricalCrossEntropy`.
- `@neat-evolution/ml-core/metric` — `binaryAccuracy` and
  `categoricalAccuracy`.

```ts
import { sigmoid, softmax } from '@neat-evolution/ml-core/activation'
import { meanSquaredError } from '@neat-evolution/ml-core/loss'
import { categoricalAccuracy } from '@neat-evolution/ml-core/metric'
```

Functions accept plain arrays and typed arrays, never keep state between calls,
and throw on misaligned or non-finite input.
