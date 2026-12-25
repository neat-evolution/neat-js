---
title: The test run crashes inside Node now and then
status: open
track: repo
created: 2026-12-25
updated: 2026-12-25
---

Once in 7 runs of the whole test suite, `packages/evolution-session/test/evaluation-transactions.test.ts`
died with the signal SIGTRAP and this message, on Node 24.11.1:

```text
Check failed: end > addr
```

That message comes from V8, the JavaScript engine in Node. No test failed. When CI is red with this
message, run it again. Do not look for the cause in our code first.

## Done when

- [ ] It did not happen in 30 runs of the suite with a newer Node 24, or it is reported to Node with a
      small example.

## Log

- 2026-12-25: filed. Seen once.
