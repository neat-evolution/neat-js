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
| `packages/des-hyperneat/src/createPhenotype.ts` | 498 |

Others are profiling scripts in `packages/demo`.

Some of this code runs in tight loops. Run the benchmarks before and after.

## Done when

- [ ] No source file in a published package has more than 500 lines, and each split follows what the
      code does, not a line count.
- [ ] Results from a fixed seed and the benchmark times have not changed.

## Log

- 2026-12-25: filed with today's line counts.
- 2026-12-25: `WorkerPool.ts` and `EvolutionSession.ts` are now shorter than 500 lines.
