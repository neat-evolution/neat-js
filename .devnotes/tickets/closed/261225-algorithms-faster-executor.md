---
title: Running a network goes through its links one by one
status: closed
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

`createExecutor` ran the actions of a phenotype one by one: for each link it read the target node from
memory, added to it and wrote it back. Every training runs networks all the time, so all of them gain
from a faster one.

## What changed

- **The links into a node lie side by side now** (`packages/executor/src/groupLinks.ts`), so a node is one
  short loop that keeps its sum in a register. The links keep their order, because another order can
  change the last bit.
- **An input without an activation needs no step.** Its bias is added while the input is read.
- **Any order of actions still works.** The algorithms sort their networks. For other orders, waiting
  links are added before somebody reads their target or changes their source.
- **The old code is the reference in the tests** (`packages/executor/test/reference/`). Two tests compare
  every output with it, to the last bit: 20,000 random networks with actions in any order, and 1,800
  evolved networks of the five algorithms, each also with weights so large that signals overflow.

## Numbers

Nanoseconds, from 24 networks per row, on a busy machine: the median of 5 processes, old and new in
turns. `Links` is for the network in the middle.

| Network | Links | Build, before | Build, now | One pass, before | One pass, now | Pass, times as fast |
| --- | --- | --- | --- | --- | --- | --- |
| 2 inputs, NEAT | 4 | 250 | 245 | 133 | 97 | 1.4 |
| 2 inputs, HyperNEAT | 23 | 796 | 707 | 458 | 353 | 1.3 |
| 2 inputs, ES-HyperNEAT | 6 | 633 | 608 | 372 | 248 | 1.5 |
| 2 inputs, DES-HyperNEAT | 571 | 8,672 | 8,248 | 5,739 | 2,779 | 2.1 |
| 18 inputs, NEAT | 162 | 2,559 | 2,274 | 1,307 | 501 | 2.6 |
| 18 inputs, HyperNEAT | 213 | 2,973 | 2,812 | 1,799 | 870 | 2.1 |
| 18 inputs, ES-HyperNEAT | 320 | 4,146 | 3,991 | 2,766 | 1,272 | 2.2 |
| 18 inputs, DES-HyperNEAT | 5,130 | 51,694 | 54,030 | 29,551 | 9,912 | 3.0 |
| 90 inputs, NEAT | 360 | 5,271 | 4,727 | 2,772 | 536 | 5.2 |
| 90 inputs, HyperNEAT | 68 | 3,536 | 2,296 | 1,723 | 584 | 3.0 |
| 90 inputs, ES-HyperNEAT | 464 | 5,157 | 4,878 | 2,943 | 1,299 | 2.3 |
| 90 inputs, DES-HyperNEAT | 9,166 | 81,701 | 94,325 | 49,673 | 22,118 | 2.2 |
| made up, 1 link | 1 | 196 | 192 | 84 | 66 | 1.3 |
| made up, dense | 11,000 | 97,607 | 110,548 | 57,548 | 24,333 | 2.4 |
| made up, sparse | 551 | 9,442 | 8,521 | 5,999 | 3,595 | 1.7 |

Building a network with thousands of links takes 5 to 15% longer, because each link gets a place first.
The first pass wins that back. CPPN is like NEAT here.

Processor seconds of short trainings with 4 workers, without the first generation, in which the workers
start: the median of 4 runs each, old and new in turns, with the same seed. They ran 8 generations of
tic-tac-toe and 6 of the longer game, and 3 with DES-HyperNEAT. Each pair of runs had the same champion
in every generation.

| Training | Before | Now | Less time, in the 4 pairs |
| --- | --- | --- | --- |
| tic-tac-toe, NEAT | 24.2 | 20.1 | 13 to 24% |
| tic-tac-toe, HyperNEAT | 24.3 | 18.6 | 14 to 37% |
| tic-tac-toe, DES-HyperNEAT | 80.2 | 73.9 | 3 to 18% |
| a longer game with 90 inputs, NEAT | 33.1 | 18.2 | 42 to 46% |
| the same game, HyperNEAT | 47.4 | 24.5 | 48 to 49% |
| the same game, DES-HyperNEAT | 62.5 | 23.8 | 61 to 67% |

Tic-tac-toe gains less. Its games are short, so more of the time probably goes into building networks,
breeding and the rules of the game. This was not measured.

## Known and left alone

- `forward` ran at one of two speeds for the same network, about 500 or 1,000 ns with 90 inputs, and the
  machine code was the same. Making the output array after the pass mostly avoids the slow one.
- A version that keeps the order of the actions was 1.2 to 1.7 times as fast to build, but its passes
  were only 1.1 to 2.2 times as fast as before.

## Done when

- [x] A pass is about twice as fast, and the outputs are the same to the last bit.
- [x] Building a network and running it once is not slower for any of the networks above.

## Log

- 2026-12-25: filed after a game got twice the speed with a flat executor of its own.
- 2026-12-25: done in the library, with the same outputs. Completed.
