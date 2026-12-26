---
title: Build a network once for a whole tournament
status: open
track: session
created: 2026-12-25
updated: 2026-12-25
---

`registerEvaluator` builds a network again for every request. That is right when each network is scored
once. A schedule that plays many matches with each network pays for it every time.

The first tic-tac-toe tournament asked for 25 batches and about 7 rounds of matches in each generation, so
it built each network about 32 times. For DES-HyperNEAT that was most of the time of a generation. The new
tournament keeps the built networks itself and scores in one thread, so it does not have this problem.
Nobody else asks for more than one match for each network today.

A built network keeps nothing between two calls, so a worker could keep the networks of one evaluation
and use them again.

## Done when

- [ ] A schedule that calls `evaluateGroup` several times with a network builds it at most once in each
      worker, with the same results as before.
- [ ] Or the documentation of the schedules says that a match costs a build, and what to do about it.

## Log

- 2026-12-25: found while looking for the reason why DES-HyperNEAT was slow in tic-tac-toe.
