---
title: HyperNEAT spends most of its time painting weights
status: closed
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

`createPhenotype` ran the whole CPPN for each link, with all its outputs, and used one of them. It also
made the list of all links again for every genome, though the list is the same for all.

## What changed

- **Many links at once** (`packages/hyperneat/src/createPainter.ts`). Each step of the CPPN is one plain
  loop over up to 1,024 links. The steps that only other outputs need are left out.
- **The places are worked out once for each run** (`packages/hyperneat/src/planPainting.ts`), with the
  length of each link. The genomes of a run share their options, so the plan belongs to those.
- **The networks are the same to the last bit.** The simple way stays in
  `packages/hyperneat/test/reference/`, and a test compares 2,400 networks of random CPPNs with it.
- **`groupLinks` of `executor` is public now,** because a painter needs the same steps as an executor.

## Numbers

Microseconds to build one network, with CPPNs from generation 5 to 100 of real runs, on a busy machine:
the median of 5 processes, old and new in turns. `Links` is how many the CPPN has to paint.

| Network | Links | Before | Now | Times as fast |
| --- | --- | --- | --- | --- |
| 2 inputs, 1 output, 8 hidden | 26 | 18.5 | 10.6 | 1.7 |
| 2 inputs, 1 output | 2 | 6.0 | 5.7 | 1.1 |
| 18 inputs, 9 outputs, 8 hidden | 378 | 138 | 37 | 3.7 |
| 18 inputs, 9 outputs | 162 | 54 | 22 | 2.4 |
| 48 inputs, 8 outputs, 8 hidden | 832 | 292 | 71 | 4.1 |
| 48 inputs, 8 outputs | 384 | 120 | 45 | 2.7 |
| 90 inputs, 4 outputs, 8 hidden | 1,112 | 381 | 90 | 4.2 |
| 90 inputs, 4 outputs | 360 | 112 | 41 | 2.7 |
| 192 inputs, 8 outputs, 8 hidden | 3,136 | 1,104 | 244 | 4.5 |
| 192 inputs, 8 outputs | 1,536 | 455 | 161 | 2.8 |

The first network of a run takes up to 40% longer, at most 0.15 ms, because it makes the plan too.

Processor seconds of whole trainings: the median of 4 seeds, old and new in pairs. Each pair had the same
champion in every generation. The ring ran for 10,000 networks, tic-tac-toe for 8 generations and the
longer game for 6, both with 4 workers and without the first generation.

| Training | Before | Now | Less time, in the 4 pairs |
| --- | --- | --- | --- |
| ring, 48 inputs, 8 hidden | 10.1 | 7.7 | 23 to 29% |
| ring, 48 inputs | 5.3 | 4.4 | 17 to 20% |
| ring, 192 inputs, 8 hidden | 26.6 | 17.1 | 33 to 38% |
| ring, 192 inputs | 14.2 | 10.1 | 28 to 33% |
| tic-tac-toe, 8 hidden | 21.4 | 17.6 | 1 to 28% |
| tic-tac-toe | 16.3 | 16.2 | -2 to 3% |
| a longer game with 90 inputs, 8 hidden | 25.8 | 24.8 | 1 to 6% |
| the same game | 17.1 | 16.2 | -5 to 17% |

- On the ring, building was 26 to 48% of a run, and is 13 to 20% now.
- The longer game builds 320 networks in 25 seconds, so building was only 2% of it. The differences there
  are mostly noise.

## Known and left alone

- **What depends on one end of a link is not kept,** as `WeightPainter` of ES-HyperNEAT does. The CPPN reads
  the length, and that depends on both ends. So do 6 to 8 of the signals in a CPPN here, and only 0.3
  depend on one end. A version that kept them was no faster.
- Taking two links of a node in one loop saves another 10% of the building, for more code.
- When ES-HyperNEAT and DES-HyperNEAT read the length too, `createPainter` may fit them better than
  `WeightPainter`. It would have to be exported, and take the size of a batch from its caller.

## Done when

- [x] Building takes much less time, and every network is the same bit for bit.

## Log

- 2026-12-25: filed after measuring where the time goes.
- 2026-12-25: done, with the same networks. Completed.
