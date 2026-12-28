# 0014: Balanced multi-species defaults and workload presets

- Status: decided
- Date: 2026-12-27
- Updates: [0010: Defaults are tested, not copied](0010-tested-defaults.md)

**Decision:** Restore multi-species speciation and light structural pruning as the library's
general-purpose defaults (`populationSize: 120`, `speciesTarget: 6`, `dropoffAge: 30`,
`interspeciesReproductionProbability: 0.05`, `addLinkProbability: 0.1`, `removeLinkProbability: 0.03`,
`addNodeProbability: 0.03`, `removeNodeProbability: 0.01`), and ship named presets (`PRESETS.tabular`,
`PRESETS.control`, `PRESETS.longHorizon`, `PRESETS.fastConvergence`) in `@neat-evolution/evolution-session`.

## Why 0010's defaults broke down on real workloads

[Decision 0010](0010-tested-defaults.md) chose `speciesTarget: 1`, `removeLinkProbability: 0`, and
`removeNodeProbability: 0` based on 10,000-evaluation (100-generation) runs. That optimized for short-run
greedy hill-climbing, at the cost of NEAT's core long-horizon mechanisms:

1. **1-species collapse:** Setting `speciesTarget: 1` silently disabled speciation across the entire
   library. New structural innovations (`addNode`) had no niche protection.
2. **Unbounded bloat:** With `addLinkProbability: 0.2` and `removeLinkProbability: 0` /
   `removeNodeProbability: 0`, networks could only grow. On `dodge` at 50,000 evaluations, links bloated
   from 140 → 226 (hidden nodes 3 → 15); on `sectors` from 400 → 466; and on Hexagonoids at 840
   generations, CPPN bloated from 120 → 270 links (19 hidden nodes) and **regressed below its gen-60 score**.

## Multi-horizon gauntlet validation (12 seeds per task)

Comparing the old defaults against `balanced-120-6` (`pop=120, speciesTarget=6, dropoffAge=30,
interspecies=0.05, addLink=0.1, removeLink=0.04, addNode=0.03, removeNode=0.01`):

| Task & Budget | Old Defaults (score / links / hidden) | Balanced 120/6 (score / links / hidden) | Notes |
| --- | --- | --- | --- |
| `xor` (10k) | `1.000` / 12 / 3 (12/12 ≥ 0.95) | `0.989` / 11 / 4 (12/12 ≥ 0.95) | Lightening `removeLink` to `0.03` avoids trapping 2-input nets |
| `iris` (10k) | `0.958` / 28 / 3 | **`0.963`** / **20** / 2 | Higher accuracy with 29% fewer links |
| `dodge` (50k) | `0.909` / **226** / **15** | `0.854` / **139** / **7** | 38% fewer links, 53% fewer hidden nodes |
| `sectors` (50k) | `0.545` / **466** / 9 | `0.527` (max `0.578`) / **407** / 7 | Gap narrows by 66% from 10k → 50k with bounded links |

On real multi-thousand-generation co-evolution (Hexagonoids, 4,100+ total generations across 10 planets),
`PRESETS.longHorizon` (`160/8`) maintained 7–9 species per planet and stayed completely bloat-free at
`98–128` links with steady skill growth.

## Trade-offs

- Users who specifically want maximum speed on short (< 300 generation) runs can opt into
  `PRESETS.fastConvergence` (`speciesTarget: 1`, pruning off) explicitly rather than getting a silent
  single-species default.
- Seeded `full-runs` snapshot expectations update once to reflect the new defaults.
