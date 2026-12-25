# Settings

Every setting has a default, and the same defaults work on all of our test tasks, from 2 to 48 inputs.
So start without any. This page says which few to try after that, and then lists all of them.

Name only what you change. The rest keeps its default:

```ts
const session = new EvolutionSession({
  algorithm: NEATAlgorithm,
  environment,
  createWorker,
  genomeOptions: { outputActivation: Activation.Tanh },
  population: { speciesTarget: 1 },
  config: { neat: { mutateLinkWeightSize: 0.25 } },
})
```

## Before the settings

- **The score matters more than any setting.** A better network has to get a better score, also when
  both are still bad. When luck plays a part, let each network play more games.
- **Let the worst score be about 0.** With more than one species, a species gets children in proportion
  to its score. Scores from 1500 to 1900 look almost equal, and all scores of 0 or less count as the
  same tiny number.
- **Give inputs from -1 to 1, or from 0 to 1.** Networks read them as they are.

## Try these first

1. **`genomeOptions.outputActivation`** has to fit what the task reads. `Sigmoid` gives each output a
   number from 0 to 1, `Tanh` one from -1 to 1, and `None` any number. `[[4, Activation.Softmax]]` makes
   four outputs that add up to 1, to choose one of four moves or classes. NEAT starts with `Sigmoid`,
   and the three HyperNEATs with `Softmax`. A CPPN chooses by itself, unless
   `standaloneOutputActivation` is set.
2. **`generations`**, which you give to `session.evolve()`, is the plain way to a better result. With 48
   inputs, four times as many generations raised the share of right answers from 0.45 to 0.52. Let
   `patience` stop the run when the best score no longer moves.
3. **`population.speciesTarget`**: with many inputs, about 20 or more, try `1`. In a small game with 42
   inputs, networks then lasted for 87% of a game instead of 79%. With few inputs keep `3`: on a puzzle
   that needs hidden nodes, `1` was worse in long runs. `8`, the default before, was worse with many
   inputs.
4. **`population.populationSize`**: a larger population needs more time for each generation. With the
   same number of networks scored in total, 200 was no better than 100. Try it when runs with different
   seeds end very differently.

To see whether a setting helps, run both with at least 12 seeds. The difference between two seeds is
often larger than what a setting does. The demo package has [a command for
that](../packages/demo/README.md#does-a-setting-help).

**Which algorithm?** Start with NEAT. In our runs CPPN did as well on XOR and Iris, and HyperNEAT
and ES-HyperNEAT did worse. DES-HyperNEAT was not compared. Those three are made for tasks where the
inputs have a place, such as the pixels of a picture, and none of our tasks tests that.

## All settings

The last column says what changed when only this setting changed, in the runs of
[decision 0010](decisions/0010-tested-defaults.md). "The same" means that 12 seeds showed no clear
difference. Those runs used eight species, except the ones about species.

### Mutation: `config`

`config.neat` has these settings for every algorithm. DES-HyperNEAT has them twice: `config.neat` is for
the large network of nodes and links, and `config.cppn` for the small CPPN inside each of them. A
probability goes from 0 (never) to 1 (always).

| Setting | Default | What it does | Sensible range | What our runs showed |
| --- | --- | --- | --- | --- |
| `initialLinkProbability` | `1` | the chance that a new network has a link, for each pair of an input and an output | 0.2 to 1 | with 48 inputs 0.5 is worse, and 0.2 much worse |
| `initialMutations` | `0` | how often a new network is mutated before it is scored. It is `100` for HyperNEAT, ES-HyperNEAT and DES-HyperNEAT | 0 to 100 | NEAT gets worse with it; HyperNEAT gets slightly better |
| `initialLinkWeightSize` | `0.5` | a new link gets a random weight, at most this far from 0 | 0.1 to 2 | 0.1 and 1 are no better |
| `mutateLinkWeightProbability` | `0.9` | the chance that a mutation moves weights | 0.5 to 1 | 0.5 is slower with 48 inputs, 1 is the same |
| `mutateLinkWeightShare` | `0.1` | the share of the weights that then move; one always does | 0.05 to 0.2 | 0.05 is the same, 0.2 is worse with 48 inputs, 1 is much worse |
| `mutateLinkWeightSize` | `0.5` | a weight moves by a random step, at most this big | 0.1 to 1 | 0.25 is slower on XOR, 1 is worse with 48 inputs |
| `mutateBiasProbability` | `0.2` | the chance that a mutation moves the bias of one hidden node or output | 0 to 0.5 | with 0 no run solved XOR, 0.5 is the same |
| `mutateBiasSize` | `0.5` | a bias moves by a random step, at most this big | 0.1 to 1 | 0.1 is the same |
| `addLinkProbability` | `0.2` | the chance that a mutation adds a link | 0.1 to 0.5 | 0.05 is much slower on XOR, 0.5 is the same |
| `removeLinkProbability` | `0` | the chance that a mutation removes a link. Use it to keep networks small | 0 to 0.05 | with 0.08, the default before, 24 of 100 XOR runs got stuck; with 0, none |
| `addNodeProbability` | `0.03` | the chance that a mutation puts a new hidden node in the middle of a link | 0.03 to 0.3 | 0.1 and 0.3 make larger networks, not better ones |
| `removeNodeProbability` | `0` | the chance that a mutation removes a hidden node with its links | 0 to 0.05 | 0.006, the default before, is the same |
| `onlyHiddenNodeDistance` | `true` | compare only the hidden nodes of two networks when they are sorted into species, and not their inputs and outputs | leave it | not tested |
| `linkDistanceWeight` | `0.5` | how much links count when two networks are compared; nodes count the rest | leave it | not tested |

### Population: `population`

| Setting | Default | What it does | Sensible range | What our runs showed |
| --- | --- | --- | --- | --- |
| `populationSize` | `100` | how many networks a generation has | 50 to 500 | 200 with half the generations is worse with 48 inputs, and no better elsewhere |
| `speciesTarget` | `3` | how many species the population is sorted into. A species is a group of similar networks that have children with each other | 1 to 10 | see above |
| `survivalRatio` | `0.2` | the share of a species that may have children, at least 2 networks | 0.1 to 0.5 | 0.5 is the same |
| `tournamentSize` | `2` | a parent is the best of this many random survivors, so higher is stricter | 1 to 5 | 1 is about the same |
| `asexualReproductionProbability` | `0.25` | the chance that a child has one parent instead of two | 0 to 0.5 | 0 is the same, 0.75 is much worse in the game |
| `interspeciesReproductionProbability` | `0.001` | the chance that one of the parents comes from any species | 0 to 0.1 | 0.05 is better with many inputs when there are eight species |
| `elitesFromOffspring` | `1` | how many of its best networks each species copies unchanged, out of its own share | 0 to 3 | not tested |
| `globalElites` | `1` | how many more copies the species with the best networks get | 0 to 5 | not tested |
| `guaranteedElites` | `0` | how many extra copies every species gets | leave it | not tested |
| `dropoffAge` | `20` | a species that did not improve for this many generations gets fewer children | 10 to 50 | not tested |
| `stagnantSpeciesFitnessMultiplier` | `0.2` | it then counts with this share of its fitness | leave it | not tested |
| `youngAgeLimit` | `20` | a species is young until this many generations | leave it | not tested |
| `youngSpeciesFitnessMultiplier` | `1.01` | a young species counts with this many times its fitness. 1% is next to nothing | leave it | not tested |

The library compares networks to sort them into species. It moves the limit for that by itself until
there are `speciesTarget` species.

### NEAT

These and the following ones are `genomeOptions`.

| Setting | Default | What it does | What our runs showed |
| --- | --- | --- | --- |
| `hiddenActivation` | `Tanh` | the function of every hidden node | `GELU` and `ReLU` are the same, `Sigmoid` is slower on XOR |
| `outputActivation` | `Sigmoid` | the function of every output, or a list such as `[[3, Softmax], [1, Tanh]]` | has to fit the task, see above |

### CPPN

HyperNEAT, ES-HyperNEAT and DES-HyperNEAT have them too, because what they evolve is a CPPN.

| Setting | Default | What it does | What our runs showed |
| --- | --- | --- | --- |
| `mutateHiddenActivationProbability` | `0.1` | the chance that a mutation gives one hidden node another function | not tested |
| `mutateOutputActivationProbability` | `0.1` | the same for one output | not tested |
| `hiddenActivations` | 21 functions | what a hidden node may use | not tested |
| `outputActivations` | 21 functions | what an output may use | not tested |
| `standaloneOutputActivation` | none | fixed functions for the outputs, for a CPPN that solves a task itself | has to fit the task, see above |

### HyperNEAT

| Setting | Default | What it does | What our runs showed |
| --- | --- | --- | --- |
| `hiddenLayerSizes` | `[8]` | how many nodes each hidden layer has | better than `[4, 4]` on Iris, the same on XOR |
| `hiddenLayers` | `null` | the hidden layers as lists of points, instead of `hiddenLayerSizes` | not tested |
| `hiddenActivation` | `GELU` | the function of the hidden nodes | better than `Tanh`; with `None` no run solved XOR |
| `outputActivation` | `Softmax` | the function of the outputs | has to fit the task, see above |
| `inputConfig` | `'line'` | where the inputs are: on a line, or a list of points | not tested |
| `outputConfig` | `'line'` | the same for the outputs | not tested |
| `weightThreshold` | `0.1` | a painted weight below this makes no link | 0 and 0.3 are the same |

### ES-HyperNEAT

| Setting | Default | What it does | What our runs showed |
| --- | --- | --- | --- |
| `varianceThreshold` | `0.2` | a region whose weights vary less than this becomes one point, so lower gives more points | not tested |
| `divisionThreshold` | `0.2` | a region is divided again when its weights vary more than this, so lower searches finer | not tested |
| `bandThreshold` | `0.3` | how much a point has to differ from its neighbors to be kept; 0 keeps all | not tested |
| `initialSearchDepth` | `4` | the grid that the search always looks at: 4 is 8 by 8 points | not tested |
| `maxSearchDepth` | `5` | the finest grid that it may use: 5 is 16 by 16 points | not tested |
| `iterationLevel` | `3` | how many more times it searches on from the hidden points that it found | not tested |
| `maxDiscoveries` | `256` | stop the search from one point after this many finds; 0 is no limit | not tested |
| `maxOutgoing` | `32` | keep only this many of the strongest links of a point; 0 is no limit | not tested |
| `hiddenActivation` | `Tanh` | the function of the hidden nodes | `GELU` is better on XOR and worse on Iris; with `None` no run solved XOR |
| `outputActivation` | `Softmax` | the function of the outputs | has to fit the task, see above |
| `inputConfig` | `'line'` | where the inputs are, as in HyperNEAT | not tested |
| `outputConfig` | `'line'` | where the outputs are | not tested |

### DES-HyperNEAT

It also has the settings of ES-HyperNEAT, except `iterationLevel`. Its nodes have inner layers instead.
`inputConfig` and `outputConfig` may be `'separate'`, which gives each input or output a node of its own.

| Setting | Default | What it does | What our runs showed |
| --- | --- | --- | --- |
| `mutateNodeDepthProbability` | `0.1` | the chance that a mutation gives one node an inner layer more or less | not tested |
| `maxHiddenSubstrateDepth` | `5` | how many inner layers a hidden node may have | not tested |
| `maxInputSubstrateDepth` | `0` | the same for an input node | not tested |
| `maxOutputSubstrateDepth` | `0` | the same for an output node | not tested |
| `staticSubstrateDepth` | `-1` | this many inner layers for all hidden nodes; -1 lets the number evolve | not tested |
| `mutateAllComponents` | `true` | a mutation changes the CPPNs of all nodes and links; `false` picks about three of each | not tested |
| `enableIdentityMapping` | `true` | a link that is added later starts by copying its input to the same place | not tested |
| `useBias` | `false` | give the nodes a bias of their own, next to what their CPPN paints. `config.neat` sets how it changes | not tested |

### The plain loop: `evolve()`

A session has its own options for this, in
[its README](../packages/evolution-session/README.md#a-run). The same seed gives different networks in
`evolve()` and in a session, so compare settings within one of them.

| Setting | Default | What it does |
| --- | --- | --- |
| `generations` | `100` | stop after this many generations; 0 is no limit |
| `secondsLimit` | `0` | start no new generation after this many seconds; 0 is no limit |
| `patience` | `0` | stop when the best network is this many generations old; 0 is no limit |
| `logInterval` | `10` | print progress every this many generations; 0 prints nothing |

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
| Species | 3 | 8 | as many as differ enough | as many as differ enough | 10 |
| Share that has children | 20% | 20% | not stated | 20% | 20% |
| Children of one parent | 25% | 25% | 25% | none | 50% |
| Species stops after | 20 generations | 20 | 15 | 20 | never |

"Before" is what the Rust project [des-hyperneat](https://github.com/tenstad/des-hyperneat) uses, where
these settings came from.
