# @neat-evolution/executor

Runs a compiled neural network phenotype synchronously: inputs in, outputs out.

Most apps do not install this package directly. Use
[`@neat-evolution/evolution-session`](../evolution-session/README.md) and call
`championExecutor()` to run a finished network, or use the `StaticExecutor` passed into your
[`Environment`](../environment/README.md) callback. Install `@neat-evolution/executor` directly
when you are running a `Phenotype` (the network a genome describes, ready to run) yourself, or
calling `toActivationFunction()` or `softmax()`. It has no Node APIs and requires Node 24 or newer
when run in Node.

## Install

Configure GitHub Packages first (see [Install](../../README.md#install)), then install the packages
used in the example:

```sh
npm install @neat-evolution/core @neat-evolution/executor
```

## Run a phenotype

In an app, a `Phenotype` usually comes from `algorithm.createPhenotype(genome)`. Here it is built
by hand so the example runs on its own:

```ts
import {
  Activation,
  type Phenotype,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { createExecutor, softmax } from '@neat-evolution/executor'

const phenotype: Phenotype = {
  inputs: [0, 1],
  outputs: [2],
  length: 3,
  actions: [
    [PhenotypeActionType.Link, 0, 2, 0.5],
    [PhenotypeActionType.Link, 1, 2, -1.0],
    [PhenotypeActionType.Activation, 2, 0.25, Activation.Sigmoid],
  ],
}

const executor = createExecutor(phenotype)

console.log('forward:', executor.forward([1.0, 0.5]))

const buffer = new Float64Array(phenotype.outputs.length)
executor.forwardInto?.([1.0, 0.5], buffer)
console.log('forwardInto:', buffer)

console.log('forwardBatch:', executor.forwardBatch([
  [1.0, 0.5],
  [0.2, 0.8],
]))

console.log('softmax:', softmax([2, 1]))
```

Running this in Node 24 prints:

```text
forward: Float64Array(1) [ 0.5621765008857981 ]
forwardInto: Float64Array(1) [ 0.5621765008857981 ]
forwardBatch: [
  Float64Array(1) [ 0.5621765008857981 ],
  Float64Array(1) [ 0.389360766050778 ]
]
softmax: [ 0.7310585786300049, 0.2689414213699951 ]
```

## API

| Export | What it does |
| --- | --- |
| `createExecutor(phenotype)` | Compiles a `Phenotype` into a `StaticExecutor`. |
| `StaticExecutor` | `forward(input)`, optional `forwardInto?(input, output)`, and `forwardBatch(batch)`. |
| `groupLinks(phenotype)` | The first half of `createExecutor()`: one step for each node, with the links into it side by side. HyperNEAT uses it to run a CPPN for many links at once. |
| `toActivationFunction(activation)` | Maps an `Activation` value to its scalar function. |
| `softmax(values, isAlreadyExponentiated?)` | Converts logits (or pre-exponentiated values) to probabilities (`number[]`). |

`createExecutor()` returns `Float64Array` outputs. Use `forwardInto(input, output)` in tight loops
to reuse your buffer; `forwardBatch(batch)` is a plain loop over `forward()`.

## Execution behavior

- **Stateless and deterministic:** node values are cleared before every forward pass.
- **Order:** the actions of a phenotype may come in any order, and the result is that of running them one
  by one. It is fastest when each node is activated after all links into it, as in the networks of
  `createPhenotype()`.
- **Grouped softmax:** when `phenotype.outputActivationGroups` is set, counts must cover every
  output; otherwise contiguous `Activation.Softmax` outputs are grouped together.
- **Softmax overflow and `NaN`:** if a softmax output turns `NaN` from huge weights, the executor
  retries with signals clamped to `[-1e100, 1e100]`. `NaN` in an input still throws.
- **Activations:** `Activation.Gaussian` is `exp(-(2.5 * x)²)` and `Activation.OffsetGaussian` is
  `2 * exp(-(2.5 * x)²) - 1` ([ADR 0002](../../docs/decisions/0002-gaussian-formula.md)).
  `Activation.Linear` is unbounded; use `Activation.HardTanh` for `[-1, 1]`.

## Why is my output 0?

- **Overflow or `NaN` on a non-softmax output:** the executor replaces `Infinity`, `-Infinity`, and
  `NaN` with `0`.
- **Missing input values:** input length is not checked; missing entries default to `0` (and extra
  entries are ignored).
- **Unconnected output node:** without incoming links and with a bias of `0`, an output is its
  activation of `0`. That is `0` for `Tanh` and `Linear`, and `0.5` for `Sigmoid`.
- **Zero sum in `softmax(values, true)`:** pre-exponentiated values that sum to `0` produce all
  `0`s.

## License

MIT. See [LICENSE](../../LICENSE).
