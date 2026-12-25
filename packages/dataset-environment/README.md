# @neat-evolution/dataset-environment

Loads a text dataset in Node and provides an Environment that scores networks on its rows.

Install it when you are doing supervised learning on a tabular text file in Node. It is Node only:
its entry module statically imports `node:crypto` and `node:fs`, so a browser bundle cannot import
even `DatasetEnvironment`.

## Install

Configure GitHub Packages first (see [Install](../../README.md#install)), then install the packages
used in the example:

```sh
npm install @neat-evolution/dataset-environment @neat-evolution/evolution-session @neat-evolution/neat
```

## Example

A dataset file has three header lines—whether it is classification (`true`/`false`), whether targets
are one-hot (`true`/`false`), and one skipped line—then comma-separated input rows, a blank line,
and comma-separated target rows:

```text
false
false

0,0
0,1
1,0
1,1

0
1
1
0
```

Load the file and pass `DatasetEnvironment` to an
[evolution session](../evolution-session/README.md):

```ts
// main.ts
import {
  DatasetEnvironment,
  defaultDatasetOptions,
  loadDataset,
} from '@neat-evolution/dataset-environment'
import { EvolutionSession } from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'

const dataset = await loadDataset({
  ...defaultDatasetOptions,
  dataset: new URL('./xor.txt', import.meta.url).pathname,
  validationFraction: 0,
  testFraction: 0,
})

const session = new EvolutionSession({
  algorithm: NEATAlgorithm,
  environment: new DatasetEnvironment(dataset),
  seed: 'docs',
})

await session.evolve({ generations: 50 })
console.log(session.checkpoint?.best.fitness) // 0.9946844529147583
```

## Options and splitting

`loadDataset(options)` needs every option, so spread `defaultDatasetOptions` and change what you
need:

| Option | In `defaultDatasetOptions` | What it does |
| --- | --- | --- |
| `dataset` | `'./generated/iris'` | Path to the text file (always pass your own path). |
| `seed` | `'10'` | Seed used to shuffle and split the rows. |
| `validationFraction` | `0.1` | Fraction of rows reserved for validation (`[0, 1)`). |
| `testFraction` | `0.1` | Fraction of rows reserved for test (`[0, 1)`; sum with validation `< 1`). |
| `addBiasInput` | `false` | Appends a constant `1` input to every row. |
| `stratify` | `false` | Keeps classification label proportions across splits. |
| `standardizeInputs` | `false` | Z-scores inputs using training-split mean and standard deviation. |

Any load failure, including bad options, throws a generic file-load error without the underlying
cause (tracked in `261225-repo-small-cleanups`).

## Fitness and telemetry

`DatasetEnvironment(dataset, options?)` accepts `{ selectionSplit?: 'training' | 'validation' }`. It
scores on the training split by default and never uses the test split.

- For one-hot classification, fitness is `exp(-cross-entropy)` on normalized outputs.
- For all other tasks, fitness is `1 - mse`, which can be negative (and becomes `0` if non-finite).

Each evaluation records telemetry under `'dataset-selection'` with `{ fitness, accuracy }`, where
`accuracy` is `null` unless the task is one-hot classification.

## Using workers

Pass `createEnvironment` from this package to `serveWorker` in your worker file:

```ts
// train.worker.ts
import { createEnvironment } from '@neat-evolution/dataset-environment'
import { serveWorker } from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'

serveWorker({ algorithms: [NEATAlgorithm], createEnvironment })
```

`toFactoryOptions()` serializes the dataset into a `SharedArrayBuffer` so workers need no file
access ([ADR 0008](../../docs/decisions/0008-sessions-take-objects.md)). Each worker copies every
value out into ordinary `number[][]` arrays via `datasetFromSharedBuffer`; `preparation` metadata is
not carried over.

## License

MIT. See [LICENSE](../../LICENSE).
