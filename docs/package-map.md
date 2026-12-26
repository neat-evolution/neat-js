# Package map

All packages are in `packages/` and are named `@neat-evolution/<name>`. The last column lists what
each package's source imports from this repository, leaving out tests and benchmarks. There are no
import cycles.

This describes what is there. The rules for what a package may import are in
[AGENTS.md](../AGENTS.md).

## Base: imports nothing from this repository

| Package | What it does |
| --- | --- |
| `utils` | seeded random numbers, shuffle, string hash |
| `ml-core` | activation, loss and accuracy functions |
| `telemetry` | delivers metrics to the application |
| `logger` | text output by channel |
| `worker-runtime` | starts, calls and stops workers in Node and the browser |

## Networks and tasks

| Package | What it does | Imports |
| --- | --- | --- |
| `core` | genome, node, link, configuration and phenotype types | `utils` |
| `executor` | runs a phenotype: inputs in, outputs out | `core`, `ml-core` |
| `evaluation-runtime` | the context a task receives while it scores a network | `executor`, `telemetry`, `utils` |
| `environment` | the interface a task implements | `core`, `evaluation-runtime`, `executor` |
| `dataset-environment` | a ready-made task for datasets (Node only) | `core`, `environment`, `evaluation-runtime`, `executor`, `ml-core`, `utils` |

## Evaluation and evolution

| Package | What it does | Imports |
| --- | --- | --- |
| `evaluation-schedule` | who is evaluated together | `core`, `telemetry`, `utils`, `worker-runtime` |
| `evaluator` | the evaluator contract and `LocalEvaluator` | `core`, `environment`, `evaluation-runtime`, `evaluation-schedule`, `executor`, `telemetry`, `utils` |
| `evolution` | population, species, reproduction and the `evolve()` loop | `core`, `evaluator`, `logger`, `telemetry`, `utils` |

## Algorithms

All five import `core`, `evaluator` and `evolution`. The last column lists the rest.

| Package | What it evolves | Also imports |
| --- | --- | --- |
| `neat` | the network itself | none |
| `cppn` | a network with a choice of activation at each node | `neat`, `utils` |
| `hyperneat` | a CPPN that sets the weights of a fixed layout of nodes | `cppn`, `executor`, `neat` |
| `es-hyperneat` | a CPPN that also decides where hidden nodes go | `cppn`, `executor`, `hyperneat`, `neat` |
| `des-hyperneat` | the layout of layers, with CPPNs for its nodes and links | `cppn`, `es-hyperneat`, `executor`, `hyperneat`, `neat`, `utils` |

## Workers and whole runs

| Package | What it does | Imports |
| --- | --- | --- |
| `worker-evaluator` | evaluates genomes in workers | `core`, `environment`, `evaluation-schedule`, `evaluator`, `executor`, `telemetry`, `utils`, `worker-runtime` |
| `worker-reproducer` | mutates offspring in workers | `core`, `evolution`, `utils`, `worker-runtime` |
| `evolution-session` | runs one or more evolutions: populations, one pool of workers, checkpoints, shutdown | the algorithms, `core`, `environment`, `evaluation-schedule`, `evolution`, `executor`, `telemetry`, `utils`, `worker-evaluator`, `worker-reproducer`, `worker-runtime` |
| `demo` | private examples, acceptance checks and profiling | most of the above |

## One generation

1. `evolution` picks parents and creates the next population. Mutation runs locally or through
   `worker-reproducer`.
2. A schedule from `evaluation-schedule` groups the genomes.
3. The evaluator, local or worker, asks the algorithm for a phenotype and `executor` makes it
   runnable.
4. The task runs the network and returns a fitness.
5. `evolution` checks that every organism has a score, then assigns them all.

## Where to start

- **Whole run, in Node or a browser, with or without workers:** `evolution-session`. The main entry
  imports no algorithm. The entry `evolution-session/algorithms` imports all five.
- **The plain loop:** an algorithm package, `LocalEvaluator` from `evaluator`, and `createReproducer`
  from `evolution`.
- **Using a finished network:** the algorithm package's `createPhenotype` and `executor`.
