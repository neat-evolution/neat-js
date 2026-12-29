# Settings

Every setting has a default tuned for balanced multi-species evolution without long-term bloat
([decision 0014](decisions/0014-balanced-multi-species-defaults.md)). For common workloads, spread a
named preset from `PRESETS` (`tabular`, `control`, `longHorizon`, `fastConvergence`) in
`@neat-evolution/evolution-session` — see [Recipes](recipes.md) for examples and optimizer workflows.

Name only what you change. The rest keeps its default:

```ts
const session = new EvolutionSession({
  algorithm: NEATAlgorithm,
  environment,
  createWorker,
  genomeOptions: { outputActivation: Activation.Tanh },
  population: { populationSize: 200 },
  config: { neat: { addNodeProbability: 0.1 } },
})
```

## Before the settings

- **The score matters more than any setting.** A better network has to get a better score, also when
  both are still bad. When luck plays a part, let each network play more games.
- **Only the order of the scores counts,** not their size. A score may be negative or start at 1500. With
  several species the size plays a part too, but in our runs it made no clear difference.
- **Give inputs from -1 to 1, or from 0 to 1.** Networks read them as they are. When an input can become
  much larger, such as a speed, send it through `Math.tanh` first.

## Try these first

1. **`genomeOptions.outputActivation`** has to fit what the task reads. `Sigmoid` gives each output a
   number from 0 to 1, `Tanh` one from -1 to 1, and `None` any number. `[[4, Activation.Softmax]]` makes
   four outputs that add up to 1, to choose one of four moves or classes. NEAT starts with `Sigmoid`,
   and the three HyperNEATs with `Softmax`. A softmax over one output is always
   1, so with one output they stop with an error until you set another function, such as `Sigmoid`. A
   CPPN chooses by itself, unless `standaloneOutputActivation` is set.
2. **`generations`**, which you give to `session.evolve()`, is the plain way to a better result. With 48
   inputs, four times as many generations raised the share of right answers from 0.45 to 0.52. Let
   `patience` stop the run when the best score no longer moves. With few examples to learn from, more
   generations can do harm: test the network on examples that it never saw, and stop when that gets worse.
3. **`config.neat.addNodeProbability`**: try `0.1` when a task needs hidden nodes and the score stays
   where it is. On a puzzle with 6 inputs that raised the score from 0.82 to 0.88. With few examples to
   learn from it can do harm, because the networks learn them by heart: Iris fell from 0.86 to 0.81. A CPPN
   has `0.1` already.
4. **`population.populationSize`**: defaults to `120` (~20 genomes per species across 6 species). Try
   `160` with `speciesTarget: 8` (`PRESETS.longHorizon`) for open-ended multi-thousand-generation runs.
5. **`population.speciesTarget`**: defaults to `6` so distinct topologies live side by side and new
   hidden nodes get time to tune their weights. Use `PRESETS.fastConvergence` (`speciesTarget: 1`,
   pruning off) only if you want maximum greedy hill-climbing speed on short (< 300 generation) runs.

No defaults are the best for every task. These did well on all six of our tasks, and on a puzzle with 6
inputs other settings did better.

To see whether a setting helps, run both with at least 12 seeds. The difference between two seeds is
often larger than what a setting does. The demo package has [a command for
that](../packages/demo/README.md#does-a-setting-help).

**Which algorithm?** Start with NEAT. Try HyperNEAT when the inputs have a place, such as the pixels of a
picture or a ring of sensors, and what matters is the same everywhere. **Always tell it the places,** with
`inputConfig` and `outputConfig`. With them it beat NEAT clearly on three such tasks: 0.73 against 0.21 with
192 inputs. Without them it was not better than NEAT on any of the three that we tried. Where a few inputs
decide everything, NEAT stays ahead. DES-HyperNEAT was as good as HyperNEAT or better on all our tasks, in
about the same time. ES-HyperNEAT was better in a small game with falling rocks, and worse in the picture.
Try CPPN for patterns: on pictures that mirror or repeat it beat NEAT clearly, 0.88 against 0.57 with stripes in
the shape of a V. On our other tasks it did about as well as NEAT. When its outputs are
buttons, fix them with `standaloneOutputActivation`, such as `Sigmoid`. With free outputs, the pilots of one game
held a button most of the time and were no better than NEAT.

**The first setting to try with HyperNEAT is `hiddenLayerSizes: []`.** Without a hidden layer it was as good
or better on four of our six tasks, and on three of them in less than half the time. It then cannot learn
anything that needs hidden nodes, such as XOR. That is why a hidden layer is the default.

## All settings

The last column says what changed when only this setting changed, in the runs of
[decision 0010](decisions/0010-tested-defaults.md). "The same" means that 12 seeds showed no clear
difference. Each setting was tried with one, three or eight species.

### Mutation: `config`

`config.neat` has these settings for every algorithm. DES-HyperNEAT has them twice: `config.neat` is for
the large network of nodes and links, and `config.cppn` for the small CPPN inside each of them. A
probability goes from 0 (never) to 1 (always).

| Setting | Default | What it does | Sensible range | What our runs showed |
| --- | --- | --- | --- | --- |
| `initialLinkProbability` | `1` | the chance that a new network has a link, for each pair of an input and an output | 0.2 to 1 | with 48 inputs 0.5 is worse, and 0.2 much worse |
| `initialMutations` | `0` | how often a new network is mutated before it is scored. It is `100` for HyperNEAT and ES-HyperNEAT, and `10` for DES-HyperNEAT | 0 to 100 | NEAT gets worse with it. HyperNEAT is a little better with 30 or 100 than with 0, and 300 is worse on XOR |
| `initialLinkWeightSize` | `0.5` | a new link gets a random weight, at most this far from 0 | 0.1 to 2 | 0.1 and 1 are no better |
| `mutateLinkWeightProbability` | `0.9` | the chance that a mutation moves weights | 0.5 to 1 | 0.5 is slower with 48 inputs, 1 is the same |
| `mutateLinkWeightShare` | `0.1` | the share of the weights that then move; one always does | 0.05 to 0.2 | 0.05 is the same, 0.2 is worse with 48 inputs, 1 is much worse |
| `mutateLinkWeightSize` | `0.5` | a weight moves by a random step, at most this big | 0.1 to 1 | 0.25 is slower on XOR, 1 is worse with 48 inputs |
| `mutateBiasProbability` | `0.2` | the chance that a mutation moves the bias of one hidden node or output | 0 to 0.5 | with 0 no run solved XOR, 0.5 is the same |
| `mutateBiasSize` | `0.5` | a bias moves by a random step, at most this big | 0.1 to 1 | 0.1 is the same |
| `addLinkProbability` | `0.1` | the chance that a mutation adds a link | 0.05 to 0.3 | balanced with `removeLinkProbability` to prevent unbounded bloat on long runs |
| `removeLinkProbability` | `0.03` | the chance that a mutation removes a link | 0 to 0.08 | 0.03 caps long-run bloat while keeping 12/12 XOR solve rate; use 0.08 in `PRESETS.longHorizon` |
| `addNodeProbability` | `0.03` | the chance that a mutation puts a new hidden node in the middle of a link. It is `0.1` for CPPN | 0.02 to 0.3 | 0.1 is better on the puzzle with 6 inputs, worse on Iris, and the same with 42 and 48 inputs |
| `removeNodeProbability` | `0.01` | the chance that a mutation removes a hidden node with its links | 0 to 0.05 | keeps hidden-node count bounded over thousands of generations |

### Population: `population`

| Setting | Default | What it does | Sensible range | What our runs showed |
| --- | --- | --- | --- | --- |
| `populationSize` | `120` | how many networks a generation has | 50 to 500 | 120 across 6 species gives ~20 genomes (~4 parents) per species; use 160/8 for long horizons |
| `speciesTarget` | `6` | how many species the population is sorted into. A species is a group of similar networks that have children with each other, and each species gets its share of the next generation | 1 to 10 | 6–8 protects structural diversity on long runs; 1 is faster only on short (< 300 gen) greedy runs |
| `survivalRatio` | `0.2` | the share of a species that may have children, at least 2 networks | 0.1 to 0.5 | 0.1 and 0.4 make no clear difference |
| `tournamentSize` | `2` | a parent is the best of this many random survivors, so higher is stricter | 1 to 5 | 1 and 4 make no clear difference |
| `asexualReproductionProbability` | `0.25` | the chance that a child has one parent instead of two | 0 to 0.5 | 0 is the same, 0.75 is worse with 42 and 48 inputs |
| `elites` | `1` | how many of its best networks each species copies unchanged. The best network of all always stays, unless this is 0 | 0 to 5 | 0, 3 and 5 are the same |
| `interspeciesReproductionProbability` | `0.05` | with several species, the chance that one of the parents comes from any of them | 0 to 0.1 | 0.05 consistently helps multi-species runs on 42 and 48 inputs |
| `dropoffAge` | `30` | with several species, one that did not improve for this many generations gets a fifth of its children | 10 to 50 | 30–40 gives new species room to tune weights before stagnation |

The library compares networks to sort them into species: links count for one half, hidden nodes for the
other. It moves the limit by itself until there are `speciesTarget` species.

### NEAT

These and the following ones are `genomeOptions`.

| Setting | Default | What it does | What our runs showed |
| --- | --- | --- | --- |
| `hiddenActivation` | `Tanh` | the function of every hidden node | `GELU` and `ReLU` are the same, `Sigmoid` is slower on XOR |
| `outputActivation` | `Sigmoid` | the function of every output, or a list such as `[[3, Softmax], [1, Tanh]]` | has to fit the task, see above |

### CPPN

HyperNEAT, ES-HyperNEAT and DES-HyperNEAT have them too, because what they evolve is a CPPN. The 8 functions
are tanh, sigmoid, ReLU, Gaussian, sine, cosine, absolute value and square. The three HyperNEATs start with a
longer list of 21, because the short one was slower there and worse in one game.

| Setting | Default | What it does | What our runs showed |
| --- | --- | --- | --- |
| `mutateHiddenActivationProbability` | `0.1` | the chance that a mutation gives one hidden node another function | 0.03 and 0.3 are the same for HyperNEAT. For CPPN 0.3 makes no clear difference, and 0.03 is worse on one picture |
| `mutateOutputActivationProbability` | `0.1` | the same for one output | tested together with the one above |
| `hiddenActivations` | 8 functions | what a hidden node may use | with 10% new nodes much better on pictures than 21 functions, the default before |
| `outputActivations` | 8 functions | what an output may use | three (linear, tanh, Gaussian) are the same for HyperNEAT, only linear is worse |
| `standaloneOutputActivation` | none | fixed functions for the outputs, for a CPPN that solves a task itself | has to fit the task, see above |

### HyperNEAT

| Setting | Default | What it does | What our runs showed |
| --- | --- | --- | --- |
| `hiddenLayerSizes` | `[8]` | how many nodes each hidden layer has. `[]` leaves only the links from the inputs to the outputs | `[]` is faster, and as good or better on the ring, the box and the rocks; no run solved XOR with it. `[16]` is the same |
| `hiddenLayers` | `null` | the hidden layers as lists of points, instead of `hiddenLayerSizes` | grids of 9 and 16 points, or a copy of the inputs or outputs, are the same |
| `hiddenActivation` | `GELU` | the function of the hidden nodes | better than `Tanh`; with `None` no run solved XOR |
| `outputActivation` | `Softmax` | the function of the outputs | has to fit the task, see above |
| `inputConfig` | `'line'` | where the inputs are: on a line, or a list of points from -1 to 1 | always give the real places: on a line, the ring with 48 inputs fell from 0.77 to 0.26 |
| `outputConfig` | `'line'` | the same for the outputs | as for the inputs: an output should be near the inputs that matter to it |
| `weightThreshold` | `0.1` | minimum absolute painted weight required to express a substrate link | not tested |
| `useLeo` | `false` | add a locality-seeded Link Expression Output (`Leo`) to the CPPN to gate link expression | not tested |
| `leoThreshold` | `0` | expression threshold for the `Leo` CPPN output when `useLeo` is `true` | not tested |

### ES-HyperNEAT

The CPPN paints weights from -1 to 1, and the three thresholds are made for that. The network uses three
times the painted weight.

| Setting | Default | What it does | What our runs showed |
| --- | --- | --- | --- |
| `varianceThreshold` | `0.03` | a region whose weights vary less than this becomes one point, so lower gives more points | 0.2 is the same; 0.003 takes up to twice as long, or more on XOR, and is worse on the ring |
| `divisionThreshold` | `0.03` | a region is divided again when its weights vary more than this, so lower searches finer. It only plays a part when `maxSearchDepth` is above `initialSearchDepth` | tested together with the one above |
| `bandThreshold` | `0.03` | how much a point has to differ from its neighbors to be kept; 0 keeps all | with 0.3 almost no hidden points are left, and no run solved XOR; 0.1 and 0.01 are about the same |
| `initialSearchDepth` | `3` | the grid that the search always looks at: 3 is 4 by 4 points, and 4 is 8 by 8 | 4, with a `maxSearchDepth` of 4, is the same and takes up to twice as long. Try it when hidden nodes have to be close together |
| `maxSearchDepth` | `3` | the finest grid that it may use, counted in the same way | 4 is the same and takes longer |
| `iterationLevel` | `1` | how many more times it searches on from the hidden points that it found | 3 is the same |
| `maxDiscoveries` | `256` | stop the search from one point after this many finds; 0 is no limit | a grid of 4 by 4 or 8 by 8 never gets there |
| `maxOutgoing` | `32` | keep only this many of the strongest links of a point; 0 is no limit | 8 is the same on XOR and the ring, and perhaps a little worse in tic-tac-toe; no limit is the same |
| `hiddenActivation` | `Tanh` | the function of the hidden nodes | `GELU` is better on XOR and worse on Iris; with `None` no run solved XOR |
| `outputActivation` | `Softmax` | the function of the outputs | has to fit the task, see above |
| `inputConfig` | `'line'` | where the inputs are, as in HyperNEAT | give the real places, as with HyperNEAT |
| `outputConfig` | `'line'` | where the outputs are. All points share one plane, so an output cannot be where an input is | put it just next to that input, 0.02 away: 0.70 in the game with the rocks, and 0.23 with all outputs in a half of their own |
| `useLeo` | `false` | add a locality-seeded Link Expression Output (`Leo`, output `4`) to the CPPN to gate candidate links | not tested |
| `leoThreshold` | `0` | expression threshold for the `Leo` CPPN output when `useLeo` is `true` | not tested |

### DES-HyperNEAT

It also has the settings of ES-HyperNEAT, except `iterationLevel`. Its nodes have inner layers instead.
`inputConfig` and `outputConfig` may be `'separate'`, which gives each input or output a node of its own.

| Setting | Default | What it does | What our runs showed |
| --- | --- | --- | --- |
| `mutateNodeDepthProbability` | `0.1` | the chance that a mutation gives one node an inner layer more or less | see the next one |
| `maxHiddenSubstrateDepth` | `5` | how many inner layers a hidden node may have | without any, with `0`, the scores are the same |
| `maxInputSubstrateDepth` | `0` | the same for an input node | not tested |
| `maxOutputSubstrateDepth` | `0` | the same for an output node | not tested |
| `staticSubstrateDepth` | `-1` | this many inner layers for all hidden nodes; -1 lets the number evolve | not tested |
| `mutateAllComponents` | `true` | a mutation changes the CPPNs of all nodes and links; `false` picks about three of each | the same |
| `enableIdentityMapping` | `true` | a link that is added later starts by copying its input to the same place | no clear difference without it |
| `useLeo` | `false` | add a locality-seeded Link Expression Output (`Leo`, output `2`) to node/link CPPNs to gate substrate links | not tested |
| `leoThreshold` | `0` | expression threshold for the `Leo` CPPN output when `useLeo` is `true` | not tested |

## Compared with other libraries

| | Here | Before | [Paper of 2002](https://nn.cs.utexas.edu/downloads/papers/stanley.ec02.pdf) | neat-python, XOR example | SharpNEAT |
| --- | --- | --- | --- | --- | --- |
| Population | 100 | 100 | 150 | 150 | 400 |
| First links | all | none, then 100 mutations | all | all | 5% |
| Bias | each node | none | a constant input | each node | a constant input |
| Hidden nodes | tanh | sigmoid | steep sigmoid | steep sigmoid | leaky ReLU |
| Mutations that move weights | 90% | 90% | 80% | all | 94% |
| Weights that then move | 10% | one | all | 80% | one to three |
| A weight can get a new value | no | no | yes | yes | yes |
| Add a link | 20% | 20% | 5%, or 30% in a large population | 50% | 2.5% |
| Add a node | 3% | 3% | 3% | 20% | 1% |
| Remove a link | never | 8% | never | 50% | 2.5% |
| Species | 1 | 8 | as many as differ enough | as many as differ enough | 10 |
| Share that has children | 20% | 20% | not stated | 20% | 20% |
| Children of one parent | 25% | 25% | 25% | none | 50% |
| A species stops after | 20 generations | 20 | 15 | 20 | never |

"Before" is what the Rust project [des-hyperneat](https://github.com/tenstad/des-hyperneat) uses, where
these settings came from.
