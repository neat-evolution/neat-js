---
title: Send each network of a tournament to a worker only once
status: parked
track: session
created: 2026-12-25
updated: 2026-12-25
---

A schedule can score one network many times in a generation, for example in a tournament. Each time
`WorkerEvaluator` sends the genome again, and the worker loads and builds it again. For 100 links or more
that takes 0.1 to 0.2 ms, which is more than a short match.

This is built, tested and measured, but not merged, because no task of ours needs it now. Tic-tac-toe did,
with 25 matches alone and 7 rounds for each network. It now plays all matches of a population in one
worker, and keeps the networks there. The longer game with 90 inputs scores each network once.

Reopen: when one of our tasks scores the same network several times in workers.

## What it does

The work is commit `82b86afd` on the local branch `perf/neat-copying`, on top of `251b222d`. To build it
again:

- A worker keeps the phenotypes of one evaluation in a list, and later messages only name their places. It
  makes a new executor for each match, because a custom one may remember something.
- The main thread remembers what each worker has. So it must know the worker before it writes the message,
  and `dispatcher.withWorker()` lends it one.
- The list starts anew with each evaluation, and after an error. When it has more than 250,000 nodes and
  links (26 MB), the worker forgets it and says so.
- The messages of `worker-evaluator` change, so it is a breaking change of that package.

## Numbers

From the old tic-tac-toe, with 4 workers, old and new in turns with the same seeds: the median of 3 to 5
seeds, on a busy machine, in processor seconds. Every pair had the same champion in every generation. The
new version also copied less for the checkpoint, which is
[done](../closed/261225-session-checkpoint-copy.md) and was a small part of it.

| Algorithm | Before | With it | Less time, in the pairs |
| --- | --- | --- | --- |
| NEAT, one generation | 2.87 | 2.35 | 11 to 19% |
| CPPN, 6 generations | 15.7 | 12.6 | 18 to 21% |
| HyperNEAT, 6 generations | 14.3 | 12.6 | 11 to 14% |
| ES-HyperNEAT, 6 generations | 57.1 | 18.3 | 61 to 69% |
| DES-HyperNEAT, 3 generations | 53.5 | 12.4 | 77 to 78% |

With NEAT, 420 genomes traveled in one generation instead of 3,360. The thread with the population was
busy for 54 ms while scoring, instead of 135 ms. The longer game did not change.

## Done when

- [ ] A network goes to each worker only once in an evaluation, with the same runs as before.
- [ ] The task that brought this back trains faster, with numbers.

## Log

- 2026-12-25: built and measured, then parked, because tic-tac-toe no longer sends its networks to workers.
