# 0010: Defaults are tested, not copied

- Status: decided
- Date: 2026-12-25

**Decision:** a default setting is one that did well in our own runs. A setting stays only when someone
could have a reason to change it. [Settings](../settings.md) lists them all.

## What was wrong

The defaults came from the Rust project that this library started from, and nobody had tested them here.
With them, no run of 24 solved XOR. Four things held every network back:

- **Inputs were bent before use.** Each input went through a sigmoid, so 0 became 0.5 and 1 became 0.73.
- **No bias.** A hidden node or output could not shift its result, unless the task added a constant input.
- **Networks started almost without links.** With 48 inputs and 8 outputs, the best networks ended with
  about 26 links, so many inputs were never read.
- **A mutation moved one weight.** That is too slow for a network with hundreds.

A fifth one matters with many inputs. Eight species in a population of 100 are groups of about 12, and
each group has two parents. Good networks from different groups never meet.

## What changed

| | Before | Now |
| --- | --- | --- |
| Inputs | through a sigmoid | as they are |
| Bias | none | each hidden node and output, in 20% of the mutations |
| First networks of NEAT and CPPN | no links, then 100 mutations | every input linked to every output |
| First networks of the three HyperNEATs | no links, then 100 mutations | all links, then 100 mutations |
| Weights that a mutation moves | one | a tenth |
| Hidden nodes of NEAT | sigmoid | tanh |
| Hidden nodes of the three HyperNEATs | none, so they could only add up | GELU, or tanh in ES-HyperNEAT and DES-HyperNEAT |
| Removing links and hidden nodes | in 8% and 0.6% of the mutations | off |
| Species | 8 | 1 |
| Copies of the best networks | three settings | one, `elites` |

Score for NEAT after 10,000 networks were scored in each run. Iris, the pole, the game and the ring are
scored on examples that the networks did not learn from. XOR and the puzzle have no other examples. 1 is
perfect in each task. Each number is the median of 24 runs, with the lowest and highest run behind it.

| Task | Inputs, outputs | Before | Now |
| --- | --- | --- | --- |
| XOR | 2, 1 | 0.77 (0.76 to 0.79), none solved | 1.00 (1.00 to 1.00), all solved |
| Puzzle: two inputs pick one of four others | 6, 1 | 0.69 (0.63 to 0.73) | 0.84 (0.67 to 0.98) |
| Iris | 4, 3 | 0.68 (0.65 to 0.70) | 0.88 (0.36 to 0.97) |
| Pole on a cart | 4, 2 | 0.71 (0.20 to 0.87) | 0.86 (0.75 to 0.87) |
| Small game with falling rocks | 42, 3 | 0.28 (0.16 to 0.69) | 0.88 (0.77 to 0.93) |
| Which eighth of a ring sees the most | 48, 8 | 0.17 (0.11 to 0.23), chance is 0.125 | 0.50 (0.42 to 0.56) |

Both columns use the same 24 seeds, which no earlier comparison had used. In 21 to 24 of the 24 seeds
the new defaults did better. Two Iris runs ended at 0.36 and 0.37, below every run of the old defaults.
They had 0.81 after 4,000 networks, and then learned the 90 examples by heart: their score on those went
to 1.00.

All numbers here and in the settings page come from a plain loop that is gone since
[0013](0013-one-way-to-run.md). A session names its random streams differently, so the same seed gives
other networks there.

## What we learned about the rest

- **Removing links traps small networks.** With two inputs, a network that loses both links answers 0.5
  to everything. That is as good as any network without a hidden node, so evolution stays there. With
  three species, 24 of 100 XOR runs of 100 generations ended like that, and none of 100 with removal
  off. The puzzle with 6 inputs got a little better too. The game with 42 inputs lost 0.05 with three
  species and nothing with one. The others stayed the same.
- **Growth is not too slow for most tasks.** Adding nodes three times as often helped only on that puzzle
  (0.82 to 0.88). It changed nothing with 42 and 48 inputs, and did harm on Iris (0.86 to 0.81), where
  networks learned the 90 examples by heart.
- **Species do not help.** One species beat three and eight with 42 and with 48 inputs, in every
  comparison. With 2 to 6 inputs there was no difference on XOR, Iris and the pole. A puzzle with 6
  inputs that needs hidden nodes was the only exception: 0.82 with one species and 0.87 with three (30
  runs each). Adding hidden nodes more often gives the same gain without species.
- **One species makes the rest simpler.** The size of the scores then does not matter, only their order,
  and the settings that compare species do nothing.
- **A larger population was no better** for the same number of scored networks.
- **HyperNEAT and ES-HyperNEAT did worse than NEAT** on XOR and Iris.

## What it costs

- A network that was saved before this change gives other answers now, because its inputs are no longer
  bent. Train it again.
- Large inputs need care. Before, an activation function also held each input within a limit. The CartPole
  demo has two speeds, which have no limit. That demo had chosen tanh for its hidden nodes, and before the
  changes tanh then bent its inputs too. Of 40 runs, 35 solved it before, 30 with the new defaults alone,
  and 36 since the task sends its two speeds through tanh itself. Removing links was not the cause.
- **No defaults are the best for every task.** These are a little worse than others on the puzzle with 6
  inputs, and they do much better with many inputs.
- A first network with many inputs and outputs is large. With 48 inputs and 8 outputs it has 384 links.

## What this does not show

- The runs were short. A setting that made no difference may still make one after millions of networks.
- Most settings were tried one at a time, so pairs that only work together were missed.
- No task had places for its inputs, which is what the three HyperNEATs are made for. Their own search
  settings were not tested, and DES-HyperNEAT was hardly tested.
- The tasks here are not the tasks of an app. `compare-settings` in the
  [demo package](../../packages/demo/README.md#does-a-setting-help) repeats the comparison on four of them.
