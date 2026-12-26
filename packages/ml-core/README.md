# @neat-evolution/ml-core

Provides dependency-free activation, loss, and accuracy functions.

This package is shared internally by [`executor`](../executor/README.md) (activations) and
[`dataset-environment`](../dataset-environment/README.md) (losses and metrics). Most apps do not
install it directly.

Import from one of the three subpath exports (there is no root `.` entry):

- `@neat-evolution/ml-core/activation` — 22 scalar activations, plus `softmax` and `softmaxInto`.
- `@neat-evolution/ml-core/loss` — `meanSquaredError` and `categoricalCrossEntropy`.
- `@neat-evolution/ml-core/metric` — `binaryAccuracy` and `categoricalAccuracy`.

```ts
import { sigmoid, softmax } from '@neat-evolution/ml-core/activation'
import { categoricalCrossEntropy, meanSquaredError } from '@neat-evolution/ml-core/loss'
import { binaryAccuracy, categoricalAccuracy } from '@neat-evolution/ml-core/metric'

softmax([1, 2, 3]) // [0.0900, 0.2447, 0.6652]
sigmoid(0) // 0.5
meanSquaredError([1, 2], [1, 4]) // 2
categoricalCrossEntropy([0.2, 0.8], [0, 1]) // 0.2231
binaryAccuracy([0.9, 0.2], [1, 1]) // 0.5
categoricalAccuracy([0.1, 0.9], [0, 1]) // 1
```

## Input rules

Functions accept plain arrays and typed arrays and keep no state between calls.

- **Losses and metrics** take `(predicted, expected)` and throw on unequal lengths or non-finite
  values. `categoricalCrossEntropy` defaults to `epsilon = 1e-7`, rejects probabilities outside
  `[0, 1]`, and requires targets to sum to `1` unless `requireNormalizedTargets: false`.
- **Scalar activations** do no checking, so `NaN` passes through (`step` turns it into `0`).
  `softmax` throws only on `NaN`; `+Infinity` entries share probability `1`, and all `-Infinity`
  entries return a uniform distribution.
- **`gaussian`** is `exp(-6.25 * x^2)` to match the original Rust implementation.

## License

MIT. See [LICENSE](../../LICENSE).
