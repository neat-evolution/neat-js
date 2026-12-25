---
title: A mutation test checks before the mutation is done
status: open
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

In `packages/neat/test/Organism.test.ts`, the test "should not change fitness, adjustedFitness, or
generation after mutation" calls `organism.mutate()` without `await`. `mutate` is asynchronous, so
the checks can run before the mutation is finished. No other test does this.

## Done when

- [ ] The test waits for the mutation.

## Log

- 2026-12-25: filed.
