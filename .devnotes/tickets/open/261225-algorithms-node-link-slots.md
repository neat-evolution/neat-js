---
title: Remove per-node and per-link settings and state slots used only by DES-HyperNEAT
status: open
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

Every node and link carries `config` and `state` typed through 11 per-node/per-link context slots
(22 slots per algorithm context overall), but four algorithms fill those slots with `null`, and
DES-HyperNEAT returns the same object for both node and link
(`packages/des-hyperneat/src/DESHyperNEATContext.ts:25-38`). Of the 21 `*Of` helper types in
`packages/core/src/contexts/helpers.ts`, 10 are never used outside `core`. Six type parameters
(`<CD, SD, HND, LD, GFO, GO>`) also travel together through nine declarations where one (`<GD
extends GenomeData>`) would do.

This is the largest and least certain refactor in the plan: the review did not prototype
DES-HyperNEAT's factories (its link `identity` and `crossover` read `this.state`). **Begin with a
prototype on DES-HyperNEAT** before changing the rest of the packages.

Part of [01-package-organization](../../projects/01-package-organization/README.md) (step 6). Do
after [261225-algorithms-innovation-state](261225-algorithms-innovation-state.md), which removes
roughly half of the machinery. Keep in sync with
[261225-repo-large-files](261225-repo-large-files.md) so `CoreGenome.ts` is not refactored twice at
once.

**Files that matter:**

- `packages/core/src/contexts/helpers.ts` (`*Of` helpers)
- `packages/core/src/genome/GenomeData.ts` (six type parameters)
- `packages/core/src/CoreGenome.ts:74-76,357-358,591-592`
- `packages/core/src/config/CoreConfig.ts:27-35`
- `packages/neat/src/NEATContext.ts:24-37` and the matching context files in `cppn`, `hyperneat`,
  `es-hyperneat`, `des-hyperneat`
- `packages/des-hyperneat/src/DESHyperNEATConfig.ts`, `DESHyperNEATState.ts`,
  `DESHyperNEATGenome.ts`
- `packages/evolution/src/SpeciesData.ts`, `OrganismData.ts`, `PopulationData.ts`,
  `PopulationFactoryOptions.ts`, `PopulationCreator.ts`
- `packages/neat/test/NEATNode.test.ts:69`, `NEATLink.test.ts:198` (only callers of
  `Node.toJSON` / `Link.toJSON`)

## Done when

- [ ] A prototype on DES-HyperNEAT shows DES binding its own settings and state in its own
      factories and classes, and its size and risks are noted in the log.
- [ ] `config` and `state` are removed from `CoreNode`, `CoreLink`, and generic factory signatures.
- [ ] Unused node/link context slots, unused `*Of` helpers, `Node.toJSON`/`Link.toJSON`, and
      `NodeData`/`LinkData` are removed.
- [ ] The six-parameter serialization signatures in `core` and `evolution` collapse to one type
      parameter (`<GD extends GenomeData>`).
- [ ] [261225-algorithms-full-run-test](../closed/261225-algorithms-full-run-test.md) passes.

## Log

- 2026-12-25: filed from the package review.
