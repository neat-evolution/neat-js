---
title: Copy less for the checkpoint
status: closed
track: session
created: 2026-12-25
updated: 2026-12-25
---

After every generation a session makes a deep copy of the whole population, so that the checkpoint does
not change later. For 100 networks with 42 inputs that takes about 5 ms for NEAT and CPPN, of the 14 to
20 ms that the thread with the sessions needs for one generation. It is twice the crossover. With three
populations in one worker and a quick task, that thread is what the other workers wait for.

`toFactoryOptions()` seems to make new arrays already, so the copy may not be needed, or only for a
part. HyperNEAT copies only 1 ms.

## What changed

- **Only the settings and the state of each species still belong to the living population.** The session
  copies the settings, and `population.toJSON()` copies the state of the species. The genomes are new data
  already, so they are not copied again.
- The data of a checkpoint is the same as before.

Old and new in turns with the same seeds, on a busy machine. Every pair had the same checkpoint at the
end. Processor seconds, all with NEAT:

| Training | Pairs | Before | Now | Less time, in the pairs |
| --- | --- | --- | --- | --- |
| ring, 48 inputs, 5,000 networks, one thread | 6 | 7.3 | 6.2 | 10 to 21% |
| tic-tac-toe, one population in one thread, 40 generations | 6 | 7.9 | 7.7 | 2 to 9%, median 3% |
| a longer game with 90 inputs, 4 generations, 4 workers | 5 | 16.2 | 15.7 | -3 to 5%, which is noise |

The seconds are medians. In the longer game, the thread that makes the checkpoint does only 3% of the work.

## Done when

- [x] It is known which parts of `population.toJSON()` still belong to the living population.
- [x] Only those are copied, or the copy is made when somebody asks for the checkpoint.
- [x] A test shows that a checkpoint does not change while the run goes on.

## Log

- 2026-12-25: filed while measuring [261225-session-shared-workers](261225-session-shared-workers.md).
- 2026-12-25: only the settings and the state of each species belong to the living population. The genomes
  were new data already, and are no longer copied again. Completed.
