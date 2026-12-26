---
title: Replace the empty innovation-state machinery with two plain functions
status: open
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

Innovation numbers are pure functions of the two node keys
(`packages/core/src/state/CoreState.ts:24-35`). The class has no fields, `toJSON()` returns
`{ neat: null }`, and no subclass overrides either method. Yet the repository still carries the
full machinery for a shared, synchronized registry: state classes and factories in `core`, `neat`,
and `des-hyperneat`; a map of empty objects per link in DES-HyperNEAT; a worker-to-main redirect
message; `Algorithm.enableCustomState`; state slots in all five `*Context.ts` files; the `state`
argument on every genome, node, and link factory; and `GenomeData.state`. 16 files name the custom
state alone.

Removing it clears the way for
[261225-algorithms-cppn-without-neat](261225-algorithms-cppn-without-neat.md) and removes roughly
half of the machinery targeted by
[261225-algorithms-node-link-slots](261225-algorithms-node-link-slots.md).

Part of [01-package-organization](../../projects/01-package-organization/README.md) (step 3).
Start after [261225-algorithms-full-run-test](../closed/261225-algorithms-full-run-test.md). Related:
[261225-algorithms-genome-version](../closed/261225-algorithms-genome-version.md) (saved genomes change shape
here, so coordinate the checkpoint version bump;
[0008](../../../docs/decisions/0008-sessions-take-objects.md) allows it).

**Files that matter:**

- `packages/core/src/state/CoreState.ts:24-35,41-53`
- `packages/core/src/Algorithm.ts` (`createState`, `enableCustomState`)
- `packages/core/src/contexts/helpers.ts` (`StateTypes`, `StateNodeOf`, ...)
- `packages/core/src/genome/GenomeData.ts` (`state`)
- `packages/neat/src/NEATState.ts`, `createState.ts`
- `packages/des-hyperneat/src/CustomState.ts:7-66`, `CustomStateData.ts`, `DESHyperNEATState.ts`,
  `DESHyperNEATStateData.ts`, `createState.ts`
- `packages/worker-reproducer/src/WorkerState.ts`, `WorkerCustomState.ts`, `actions.ts:15-28`,
  `registerReproducer.ts:31-38,54-58`, `WorkerReproducer.ts:54-58,102-115`
- All five `*Context.ts` files (`State:` blocks)

Note: the review did not check whether `mutate` can become synchronous once `NodeKey |
Promise<NodeKey>` is gone; check that after deleting the state protocol.

## Done when

- [ ] Split and connect innovation numbers are two plain functions in `core`.
- [ ] Empty state classes, factories, context slots, `enableCustomState`, `GenomeData.state`, and
      the worker-to-main redirect message are deleted.
- [ ] Whether `mutate` can become synchronous is checked and recorded in the log.
- [ ] `GENOME_VERSION` is raised if saved genomes change shape
      ([0012](../../../docs/decisions/0012-versions-of-saved-genomes.md)). Checkpoints follow it.
- [ ] [261225-algorithms-full-run-test](../closed/261225-algorithms-full-run-test.md) produces the same
      seeded results (random draws are unaffected).

## Log

- 2026-12-25: filed from the package review.
