---
title: Split the largest source files
status: open
track: repo
created: 2026-12-25
updated: 2026-12-25
---

29 source, test and script files have more than 300 lines, and 11 have more than 500. Long files are
hard to read and to change. The largest in the published packages:

| File | Lines |
| --- | ---: |
| `packages/core/src/CoreGenome.ts` | 674 |
| `packages/core/src/Connections.ts` | 574 |
| `packages/evolution/src/Population.ts` | 570 |
| `packages/worker-runtime/src/WorkerPool.ts` | 556 |
| `packages/des-hyperneat/src/createPhenotype.ts` | 498 |
| `packages/evolution-session/src/EvolutionSession.ts` | 470 |

Others are profiling scripts in `packages/demo`. Some of those may be deleted instead, see
[261225-algorithms-profiler-scripts](261225-algorithms-profiler-scripts.md). Do `evolution-session`
together with [261225-session-simple-session](261225-session-simple-session.md), which changes the
same files.

Some of this code runs in tight loops. Run the benchmarks before and after.

## Done when

- [ ] No source file in a published package has more than 500 lines, and each split follows what the
      code does, not a line count.
- [ ] Results from a fixed seed and the benchmark times have not changed.

## Log

- 2026-12-25: filed with today's line counts.
