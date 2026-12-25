---
title: The test run crashes inside Node now and then
status: closed
track: repo
created: 2026-12-25
updated: 2026-12-25
---

Once in 7 runs of the whole test suite,
`packages/evolution-session/test/evaluation-transactions.test.ts` died with SIGTRAP and `Check
failed: end > addr` on Node 24.11.1. No test was at fault.

**Cause:** a bug in V8, [nodejs/node#66366](https://github.com/nodejs/node/issues/66366), still open
for Node 24. Our test workers load TypeScript, and Node strips the types with WebAssembly in each
worker. After 1,000 calls from WebAssembly to JavaScript, V8 swaps in faster code for them. When
workers start and stop at that moment, the process can crash. On Apple silicon it can also end with
SIGILL.

**Fix:** `test.config.ts` turns that swap off for the two packages whose test workers load
TypeScript, `evolution-session` and `worker-reproducer`.

| What ran | Without the fix | With it |
| --- | --- | --- |
| the test file that crashed, 22 times (three of four runs without the fix made the swap come earlier) | 3 crashes | 0 |
| short-lived workers that strip types, Node 26.15.1, 9 times | 5 crashes | 0 |
| the whole suite, 3 times | not run | 0 |

**A newer Node does not help on a Mac:** Node 26 crashed more often than 24. An app that starts its
workers once and keeps them is much less exposed than these tests, which start and stop many.

## Done when

- [x] The cause is known, and the test file that crashed no longer does.

## Log

- 2026-12-25: filed. Seen once.
- 2026-12-25: completed. When the issue in Node is fixed in the version that we use,
  `test.config.ts` can go.
