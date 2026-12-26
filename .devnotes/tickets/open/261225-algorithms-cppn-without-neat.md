---
title: Make `core` defaults usable so `cppn` does not depend on `neat`
status: open
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

`cppn` imports `neat` only for empty defaults: `createConfig`, `createState`, `createLink`, and
their types (`NEATConfig`, `NEATLink`, `NEATLinkData`, `NEATState`). Those return `null` or a plain
link because `core`'s base classes throw "Method not implemented"
(`packages/core/src/config/CoreConfig.ts:27-35`, `CoreState.ts:41-47`). `CPPNGenome` does not extend
`NEATGenome`, and fitting `NEATLink` in requires type casts
(`packages/cppn/src/CPPNGenome.ts:64-70`). Four packages re-export these factories from each other,
giving one function several import paths.

Part of [01-package-organization](../../projects/01-package-organization/README.md) (step 3). Do
after [261225-algorithms-innovation-state](261225-algorithms-innovation-state.md), which removes the
state half of this dependency.

**Files that matter:**

- `packages/core/src/config/CoreConfig.ts:27-35` (return `null` instead of throwing)
- `packages/cppn/src/CPPNAlgorithm.ts:4-7`, `CPPNContext.ts:8-13`, `CPPNGenome.ts:13-16,64-70`
- `packages/neat/src/NEATConfig.ts`, `createConfig.ts`, `createLink.ts`, `createNode.ts` (and
  `NEATState.ts`/`createState.ts` if not already removed)
- Re-exports in `packages/cppn/src/index.ts`, `packages/hyperneat/src/index.ts`, and
  `packages/es-hyperneat/src/index.ts`
- `packages/*/package.json`, `docs/package-map.md`, and `AGENTS.md`

## Done when

- [ ] `CoreConfig` and `core`'s plain link type serve as usable defaults without throwing.
- [ ] `packages/cppn`, `packages/hyperneat`, and `packages/es-hyperneat` do not depend on
      `@neat-evolution/neat` in source or `package.json`.
- [ ] Pass-through re-exports of `createConfig`/`createLink`/`createState`/`createNode` are
      removed from `cppn`, `hyperneat`, and `es-hyperneat`.
- [ ] `docs/package-map.md` matches the new dependencies, and
      [261225-algorithms-full-run-test](../closed/261225-algorithms-full-run-test.md) passes.

## Log

- 2026-12-25: filed from the package review.
