# 0004: Evaluation schedules

- Status: decided. [0013](0013-one-way-to-run.md) removed `LocalEvaluator`
- Date: 2026-07-17

**Decision:** an `EvaluationSchedule` decides which genomes are evaluated together and in what
order. The evaluator decides where the work runs. This replaced the `evaluation-strategy` package.

## Why

The old strategy context included the worker dispatcher, so a strategy was tied to workers. It also
had a single batch call, meant for tournaments, with no separate way to send a group of unrelated
genomes to a worker together.

A schedule sees three operations and no worker details:

| Operation | Use it for |
| --- | --- |
| `evaluateIndependent` | one genome |
| `evaluateIndependentBatch` | several unrelated genomes sent together to save overhead |
| `evaluateGroup` | genomes that interact, such as players in a match |

The same schedule runs in `LocalEvaluator` and `WorkerEvaluator`. The default,
`IndependentEvaluationSchedule`, gives each organism its own seed. Use `seedMode: 'shared'` when
every organism in a generation should face the same random conditions.

## Results are applied only when complete

An evaluator returns a transaction. `Population.evaluate()` reads every result and checks that none
is missing, repeated or not a finite number. Only then does it commit and assign fitness. If a
worker fails halfway, no organism is left with a score from an unfinished generation.

Code that calls an evaluator directly has to commit or abort the transaction itself.

## Moving from strategies

| Before | Now |
| --- | --- |
| `EvaluationStrategy` | `EvaluationSchedule` |
| `IndividualStrategy` | `IndependentEvaluationSchedule` |
| `evaluateGenomeEntry` | `evaluateIndependent` |
| `evaluateGenomeEntryBatch` | `evaluateGroup` for matches, `evaluateIndependentBatch` for unrelated genomes |
| `strategy` option | `schedule` option |

The new operations return result objects. Use `toFitnessData()` from `@neat-evolution/core` to turn
one into the value a schedule yields.
