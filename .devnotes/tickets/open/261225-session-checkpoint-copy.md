---
title: Copy less for the checkpoint
status: open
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

## Done when

- [ ] It is known which parts of `population.toJSON()` still belong to the living population.
- [ ] Only those are copied, or the copy is made when somebody asks for the checkpoint.
- [ ] A test shows that a checkpoint does not change while the run goes on.

## Log

- 2026-12-25: filed while measuring [261225-session-shared-workers](../closed/261225-session-shared-workers.md).
