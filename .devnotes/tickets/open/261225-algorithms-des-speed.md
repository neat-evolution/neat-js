---
title: DES-HyperNEAT needs far more time than the others
status: open
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

Processor time for 20 generations of 100 networks on XOR, median, with the default settings:

| Algorithm | Seconds |
| --- | --- |
| NEAT | 0.07 |
| CPPN | 0.06 |
| HyperNEAT | 0.23 |
| ES-HyperNEAT | 2.7 |
| DES-HyperNEAT | 59 |

**It was 17 seconds on the released version** (`ae063d12`, the same five seeds), so it got about 3.4
times slower. The code did not: its networks grew. In one run of 12 generations they had 627
connections instead of 65, for 3.6 times the processor time. On three seeds the median went up with
these commits:

| Commit | Seconds | Connections per network |
| --- | --- | --- |
| `03366bd8`, before the new defaults | 9 | 59 |
| `801ad921`, networks start connected | 12 | 64 |
| `6919aef8`, hidden nodes bend their input | 16 | 146 |
| `98e1ab66`, three species instead of eight | 23 | 315 |
| `a79cc1ba`, one species and no removal | 46 | not counted |

The larger networks are also better: the best score went from 0.75, where no run gets past what a
network without hidden nodes can do, to between 0.85 and 0.94. Turning the removal of links and
nodes on again does not help (61 and 68 seconds).

**Where the time goes:** over 80% is `findConnectionsPoints` in `es-hyperneat`. For each point it
asks a CPPN about a grid of 8 by 8 points and the coarser grids above it, which is 85 times, and 256
times more where the weights differ enough for the 16 by 16 grid. `QuadPoint.acquire` looks
expensive in a profile, but creating new points instead of reusing old ones saved only 3%.

**First thing to try:** a coarser grid, `initialSearchDepth: 3` and `maxSearchDepth: 4`. In 10
generations, five seeds took 8 seconds (median) and scored 0.83, 0.94, 0.94, 0.79 and 0.93. With the
defaults, the four seeds that finished took 17 to 60 seconds and scored 0.87, 0.94, 0.94 and 0.90.
Only XOR was tried. ES-HyperNEAT did not get faster this way (4.2 against 3.0 seconds).

It is too slow to compare its settings, so `docs/settings.md` says little about them.



## Done when

- [x] A profile says where the time goes.
- [ ] The time is much lower, or a decision says why it cannot be.

## Log

- 2026-12-25: filed with the numbers. No work done.
- 2026-12-25: compared with the released version, commit by commit, and profiled. The defaults are
  as they were.
