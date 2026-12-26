---
title: HyperNEAT spends most of its time painting weights
status: open
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

Half to four fifths of a HyperNEAT run goes into building the networks: 22 of 30 seconds on the ring with
192 inputs, for 10,000 networks. Running the same networks takes 8 seconds.
[0010](../../../docs/decisions/0010-tested-defaults.md#hyperneat) has the numbers.

- `createPhenotype` runs the whole CPPN for each link, with all its outputs, and uses one of them.
- It makes the list of all links again for every genome, though the list is the same for all.
- ES-HyperNEAT had the same problem. Its `WeightPainter` calculates once what depends on only one end of a
  link ([261225-algorithms-des-speed](../closed/261225-algorithms-des-speed.md)). The length depends on both
  ends, so it saves less here.

## Done when

- [ ] Building takes much less time, and every network is the same bit for bit.

## Log

- 2026-12-25: filed after measuring where the time goes.
