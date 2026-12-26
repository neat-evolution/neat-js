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
| First networks of the three HyperNEATs | no links, then 100 mutations | all links, then 100 mutations, or 10 in DES-HyperNEAT |
| What the CPPN of the three HyperNEATs reads | the two places of a link | also its length |
| What it writes in HyperNEAT and ES-HyperNEAT | one weight and a bias | a weight for each pair of layers and a bias |
| Links of the three HyperNEATs | from each layer to the next | also from the inputs straight to the outputs |
| Search for hidden nodes | 8 by 8 points and finer, thresholds 0.2 and 0.3 for weights without a limit | 4 by 4 points, thresholds 0.03 for weights from -1 to 1 |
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

## HyperNEAT

HyperNEAT is made for tasks where the inputs and outputs have a place. So it was studied by itself, on
tasks with real places. Even there it was far behind NEAT, and no setting helped. What held it back was
its shape. Three changes together put it ahead:

- **The CPPN reads the length of a link,** next to where it starts and ends. Many tasks are about what is
  near, and now the CPPN does not have to work that out.
- **The inputs have links straight to the outputs,** next to those through the hidden layer.
- **Each pair of layers has its own weight output** in the CPPN. One output for all of them has to paint
  the same picture everywhere.

They are how HyperNEAT works now, not settings. Without the length or without the direct links the score
on the ring falls back to between 0.2 and 0.3. The own outputs matter less.

Median score of 24 runs with 10,000 scored networks each, with the lowest and highest run behind it, on
seeds that no earlier comparison had used. The large box had not been used at all before.

| Task | Inputs, outputs | HyperNEAT before | HyperNEAT now | NEAT |
| --- | --- | --- | --- | --- |
| Which eighth of a ring sees the most | 48, 8 | 0.21 (0.13 to 0.28) | **0.77** (0.51 to 0.96) | 0.49 (0.42 to 0.55) |
| The same with more sensors | 192, 8 | 0.20 (0.11 to 0.28) | **0.73** (0.11 to 0.94) | 0.21 (0.18 to 0.24) |
| Where is the large box in a picture? | 49, 49 | 0.82 (0.77 to 0.92) | **1.00** (0.99 to 1.00) | 0.86 (0.79 to 0.90) |
| Small game with falling rocks | 42, 3 | 0.19 (0.16 to 0.32) | 0.47 (0.16 to 0.85) | **0.87** (0.81 to 0.92) |
| Puzzle: two inputs pick one of four others | 6, 1 | 0.82 (0.81 to 0.85) | 0.83 (0.81 to 0.88) | **0.89** (0.81 to 0.96) |
| XOR | 2, 1 | 0.98 (0.88 to 1.00) | 1.00 (0.93 to 1.00) | 1.00 (1.00 to 1.00) |

With many inputs a run takes a tenth to six tenths of the processor time of NEAT, and with a few inputs
about three times as much. These are whole runs of a session with 10,000 networks in one thread, in
processor seconds. Each number is the median of 6 runs on a busy machine, with the lowest and highest run
behind it.

| Task | NEAT | HyperNEAT now |
| --- | --- | --- |
| Ring, 48 inputs | 16.2 (14.0 to 16.8) | 7.2 (5.2 to 7.9) |
| Ring, 192 inputs | 65.8 (63.2 to 66.8) | 16.9 (13.5 to 21.4) |
| Box | 91.5 (81.9 to 93.5) | 9.5 (7.7 to 10.8) |
| Rocks | 10.9 (9.9 to 11.5) | 6.6 (5.1 to 8.3) |
| Puzzle | 1.1 (0.9 to 1.3) | 2.8 (2.0 to 3.3) |
| XOR | 0.7 (0.6 to 0.8) | 2.4 (1.9 to 2.7) |

Since then a checkpoint copies the genomes only once, which saves NEAT 10 to 21% on the ring with 48
inputs ([261225-session-checkpoint-copy](../../.devnotes/tickets/closed/261225-session-checkpoint-copy.md)).

Where the time goes was measured in the plain loop, in three runs of each, in seconds. This table leaves
out what a session adds: it copies every genome for breeding, for scoring and for the checkpoint, and the
memory has to be cleaned up after that. The genome of NEAT holds every link of the network, and that of
HyperNEAT only a small CPPN, so most of what is missing here belongs to NEAT.

| Task | NEAT: breeding, building, running | HyperNEAT now: breeding, building, running |
| --- | --- | --- |
| Ring, 48 inputs | 1.5, 0.5, 1.4 | 0.2, 6.1, 2.7 |
| Ring, 192 inputs | 5.6, 1.7, 3.8 | 0.2, 21.9, 7.8 |
| Box | 8.3, 2.5, 2.6 | 0.1, 18.0, 3.6 |
| Rocks | 0.5, 0.2, 3.9 | 0.2, 2.9, 2.5 |

Most of the building was painting the weights. That was before the painting got 2.4 to 4.5 times as fast
([261225-algorithms-hyperneat-painting](../../.devnotes/tickets/closed/261225-algorithms-hyperneat-painting.md)).
Building takes 13 to 20% of a whole run on the ring now.

- **It only works with the real places.** With the inputs on one line and the outputs on another, which is
  the default, the ring fell from 0.77 to 0.26, the box from 1.00 to 0.84 and the rocks from 0.43 to 0.13
  (12 other seeds). That is no better than NEAT anywhere.
- **It is good at one rule for the whole field,** such as "look at the sensors near you". The CPPN needs
  about 40 links for that, however many inputs there are. NEAT has to find each link by itself.
- **It is bad at a few links that have to be exact.** In the game with the rocks, almost everything
  depends on three cells of one row. NEAT can change three links. A CPPN has to paint a sharp stripe.
- **Without a hidden layer** (`hiddenLayerSizes: []`) it did as well or better on the first four tasks,
  and on the ring in a little more than half the time. It then cannot solve XOR, or anything else that needs
  hidden nodes, so a hidden layer stays the default.
- **A limit on the weights changed nothing.** Weights cut off at 3, scaled to 3 as in the first HyperNEAT,
  or bent by tanh were never better, with the old shape or the new one. So there is none.
- **The settings that were tuned on NEAT fit HyperNEAT too.** Other activation functions for the CPPN,
  more nodes or links, removing links, more species, larger or smaller steps, and another start were all
  no better. Five functions instead of 21 looked better at first, and were the same on new seeds.
- **`weightThreshold` is gone.** 0, 0.1 and 0.3 gave the same scores and about the same number of links.

## ES-HyperNEAT and DES-HyperNEAT

In both, a search in the weights that a CPPN paints decides where hidden nodes go. Both were behind NEAT on
every task, and DES-HyperNEAT was very slow. Again the settings were not the main cause, but the shape:

- **Painted weights have a limit now.** They go through tanh, and the network uses three times that. Before,
  some activation functions made weights of 100 and more, while the search compared them with 0.2. So in the
  first networks of DES-HyperNEAT, one search in ten kept every point that it could. That took most of the
  time.
- **The thresholds fit those weights.** All three are 0.03. The paper has 0.03 too, but 0.3 for the bands: a
  point stays only when it differs that much from its neighbours. With that, a smooth pattern leaves almost
  no hidden points, and no run solved XOR.
- **Links from the inputs straight to the outputs are painted, not searched for.** The search only looks at
  the middles of cells, where an input or an output hardly ever is.
- **The CPPN reads the length of a link,** as in HyperNEAT. In ES-HyperNEAT it also has a weight output for
  each kind of link.
- **DES-HyperNEAT starts with one hidden node,** next to the direct links, and with 10 mutations instead of
  100. A mutation changes every CPPN of a network, so 100 of them made the first networks large. All nodes
  have a bias.
- **The search looks at 4 by 4 points** instead of 8 by 8 and 16 by 16.

Median score of 24 runs with 5,000 scored networks each, with the lowest and highest run behind it. "ES" and
"DES" are short for the two algorithms.

| Task | ES before | ES now | DES before | DES now | HyperNEAT | NEAT |
| --- | --- | --- | --- | --- | --- | --- |
| Ring, 48 sensors | 0.23 (0.16 to 0.33) | **0.73** (0.18 to 0.98) | 0.20 (0.08 to 0.25) | **0.77** (0.39 to 0.99) | 0.70 | 0.40 |
| Ring, 192 sensors | 0.16 (0.12 to 0.26) | 0.53 (0.14 to 0.86) | 0.17 (0.11 to 0.21) | **0.72** (0.45 to 0.81) | 0.64 | 0.19 |
| Large box in a picture | 0.77 (0.71 to 0.79) | 0.93 (0.79 to 1.00) | 0.75 (0.72 to 0.81) | **1.00** (0.99 to 1.00) | **1.00** | 0.84 |
| Falling rocks | 0.29 (0.16 to 0.62) | 0.70 (0.19 to 0.91) | 0.30 (0.16 to 0.73) | 0.44 (0.20 to 0.87) | 0.25 | **0.80** |
| Tic-tac-toe | 0.79 (0.64 to 0.90) | 0.77 (0.56 to 0.88) | 0.81 (0.55 to 0.91) | 0.76 (0.63 to 0.91) | 0.77 | **0.99** |
| Puzzle with 6 inputs | 0.81 (0.80 to 0.83) | 0.82 (0.81 to 0.86) | 0.79 (0.77 to 0.82) | 0.82 (0.81 to 0.86) | 0.81 | 0.82 |
| XOR | 0.91 (0.83 to 1.00) | 0.98 (0.90 to 1.00) | 0.94 (0.92 to 1.00) | 1.00 (0.96 to 1.00) | 1.00 | 0.99 |

Processor time of such a run, in seconds:

| Task | ES before | ES now | DES before | DES now | HyperNEAT | NEAT |
| --- | --- | --- | --- | --- | --- | --- |
| Ring, 48 sensors | 3.7 | 3.0 | 28 | 3.3 | 3.8 | 1.6 |
| Ring, 192 sensors | 9.8 | 9.7 | 44 | 8.4 | 10.7 | 5.0 |
| Large box in a picture | 8.6 | 5.6 | 116 | 8.2 | 10.7 | 6.9 |
| Falling rocks | 6.0 | 2.6 | 37 | 2.9 | 3.0 | 1.8 |
| Tic-tac-toe | 8.2 | 4.3 | 97 | 4.5 | 4.9 | 2.9 |
| Puzzle with 6 inputs | 2.0 | 0.6 | 20 | 0.9 | 0.5 | 0.1 |
| XOR | 1.8 | 0.4 | 62 | 0.8 | 0.3 | 0.1 |

No earlier comparison had used these seeds. Everything but the grid of 4 by 4 was chosen before, on other
seeds, and the box, the rocks and the larger ring had chosen nothing. The grid was compared with 8 by 8 on
these seeds, and then once more on 24 new ones: the same scores each time, in half to three quarters of the time.
"DES before" had 12 seeds on the larger ring, the box, the rocks and the puzzle. There a run stopped after 60
seconds, which 24 of the 48 did. Their time is what 50 generations would have taken. The tic-tac-toe score is
the chance not to lose against random moves, after 400 matches in each generation.

- **DES-HyperNEAT is as good as HyperNEAT or better** on all seven, and takes about the same time with many
  inputs. In tic-tac-toe it did not get better, only about 20 times faster.
- **ES-HyperNEAT is the best of the three with the falling rocks,** and the weakest on the box, where
  HyperNEAT was better in 23 of 24 runs.
- **For the same processor time as NEAT,** both stay ahead on both rings and the box.
- **NEAT stays far ahead in tic-tac-toe,** and ahead with the rocks. Telling the networks where the cells of
  the board are changed nothing in tic-tac-toe.
- **In ES-HyperNEAT, put an output next to its input.** All nodes are on one plane, so the two cannot have the
  same place. We first moved the outputs of the box and the rocks to a half of their own. Then the length of a
  link says nothing about what belongs together, and the scores were 0.85 and 0.23 instead of 0.93 and 0.70.
- **Each part is needed.** Without the first hidden node, 18 of 24 runs of DES-HyperNEAT did not solve XOR,
  because a hidden node that comes later is lost again. The others were tested in a version without bands, on
  12 other seeds: without the length of a link the ring fell to between 0.2 and 0.3, and without direct links
  ES-HyperNEAT fell to 0.21. Without the limit, tic-tac-toe took DES-HyperNEAT twice as long.
- **The parts that the paper is known for stay.** We also tried a simpler search on the same seeds: no bands,
  and no search back from the outputs, only links from the points that were found. For DES-HyperNEAT the scores
  and the time were the same. For ES-HyperNEAT they were worse with the rocks (0.47 instead of 0.70) and on the
  box (0.83 instead of 0.93), and 0.015 better on XOR.
- **ES-HyperNEAT keeps its 100 first mutations.** With 30 it was faster, but worse with the rocks (0.43).
- **Many settings made no difference:** inner layers, copying links, changing all CPPNs or a few, finer
  grids, five functions instead of 21, more nodes, more species.

A generation does not get slower during a run. Seconds of processor time for 100 networks:

| Task | Algorithm | Generation 1 | 2 to 10 | 11 to 30 | 31 to 50 | Slowest of all runs |
| --- | --- | --- | --- | --- | --- | --- |
| Tic-tac-toe | DES before | 0.98 | 1.32 | 2.00 | 2.20 | 9.23 |
| | DES now | 0.10 | 0.08 | 0.08 | 0.10 | 0.22 |
| | ES before | 0.22 | 0.20 | 0.14 | 0.13 | 1.71 |
| | ES now | 0.12 | 0.08 | 0.09 | 0.09 | 0.15 |
| Ring, 48 sensors | DES before | 1.09 | 0.70 | 0.44 | 0.52 | 2.28 |
| | DES now | 0.08 | 0.06 | 0.06 | 0.07 | 0.16 |
| | ES before | 0.21 | 0.08 | 0.07 | 0.07 | 0.26 |
| | ES now | 0.08 | 0.06 | 0.06 | 0.06 | 0.14 |

On the ring, most of it is painting and searching: breeding, building and running took DES-HyperNEAT 0.3, 2.3
and 0.8 seconds in a whole run. A task that plays many matches with each network should keep the built
network, or it pays for the building each time.

## CPPN

A CPPN is NEAT with one thing more: each hidden node has an activation function of its own, picked at random.
Its shape needed no change. But with the settings of NEAT it hardly ever used that one thing. After 50
generations its best networks had 0 to 2 hidden nodes, so they were plain NEAT. Two settings are its own now:

- **Eight functions instead of 21:** tanh, sigmoid, ReLU, Gaussian, sine, cosine, absolute value and square. Most
  of the 21 were steps and bends that are much alike, so a new node rarely got a wave or a hill.
- **It adds hidden nodes three times as often as NEAT,** in 10% of the mutations.

Median score of 24 runs with the same number of scored networks, with the lowest and highest run behind it. A
picture is learned from 256 points and scored on other points, where a guess gets 0.5. The pictures had 30,000
networks in each run and the other tasks 5,000. No earlier comparison had used the seeds of the pictures. The other
tasks had chosen nothing.

| Task | CPPN before | CPPN now | NEAT |
| --- | --- | --- | --- |
| Picture: stripes in the shape of a V | 0.58 (0.56 to 0.92) | **0.88** (0.57 to 0.98) | 0.57 (0.57 to 0.65) |
| Picture: rings | 0.73 (0.57 to 0.95) | **0.88** (0.67 to 0.93) | 0.60 (0.51 to 0.68) |
| Picture: a board of dark and light fields | 0.61 (0.51 to 0.83) | **0.77** (0.55 to 0.87) | 0.56 (0.53 to 0.66) |
| Picture: a spiral | 0.68 (0.60 to 0.77) | **0.76** (0.60 to 0.85) | 0.65 (0.56 to 0.83) |
| Picture: a house, with nothing that repeats | 0.93 (0.90 to 0.94) | 0.92 (0.89 to 0.94) | 0.92 (0.91 to 0.93) |
| Puzzle with 6 inputs | 0.84 (0.81 to 0.89) | **0.87** (0.84 to 0.92) | 0.86 (0.81 to 0.89) |
| Tic-tac-toe | 0.98 (0.85 to 1.00) | 0.99 (0.84 to 1.00) | 0.98 (0.84 to 1.00) |
| Falling rocks | 0.79 (0.72 to 0.87) | 0.79 (0.56 to 0.90) | 0.82 (0.73 to 0.87) |
| Ring, 48 sensors | 0.41 (0.34 to 0.44) | 0.40 (0.33 to 0.44) | 0.41 (0.35 to 0.44) |
| XOR | 1.00 (1.00 to 1.00) | 1.00 (1.00 to 1.00) | 0.99 (0.75 to 1.00) |

A run on a picture takes about 2 seconds of processor time, no more than NEAT. In tic-tac-toe it takes 3.5
seconds instead of 2.4, and with the rocks 2.2 instead of 1.8.

We also tried it as the pilot in a real game with 30 inputs and 4 buttons, where a button is pressed while its
output is above 0.5. There is no reason to take CPPN for that:

- **With sigmoid outputs it was as good as NEAT, not better.** That held for pilots that collect rocks, hunt ships
  or do both, in 16 pairs of runs each with one minute of processor time.
- **With free outputs it was worse at hunting ships,** 285 against 502 for NEAT. For the other two goals there was
  no clear difference. But 15 of the 16 pilots for rocks turned to one side most of the time, against 6 of NEAT.
- **A higher score can come from a trick.** In an earlier version of the game, pilots shot faster and aimed badly.
  There, pilots with free outputs collected far more points from rocks than NEAT (9,414 against 6,392, 24 runs), by
  turning all the time and shooting around them. A cosine is 1 at 0, so it presses a button by itself. Without the
  functions that do this they got 3,804.

What else we learned:

- **NEAT does not get there with more hidden nodes.** With 10% new nodes it took twice as long on the pictures,
  and scored the same as before. So it is the functions that help.
- **Both settings are needed.** On the pictures, the eight functions alone gave 0.02 (±0.02) and both together
  0.08 (±0.02). The 21 functions with as many new nodes, and with biases and functions that change faster, gained
  0.03 (±0.02).
- **It does not learn how a pattern goes on.** Outside the square that it saw, every network guesses.
- **A new node often does harm.** It made a good CPPN worse in 54% of the cases on XOR, 48% with the rocks and 24%
  on the stripes. For NEAT that was 13% at most. A function such as cosine is not 0 at 0, so it adds a constant.
  Putting the new node next to the link, or taking that constant out again, looked better at first and was the
  same on new seeds.
- **Square in the list does no harm.** Of 226,000 networks, fewer than 1 in 2,000 reached a number too large to
  hold. On a picture 0.3% reached a number above a million, and in the two games hardly any did.
- **These changed nothing for sure:** a function that changes in 3% or 30% of the mutations instead of 10%, five
  functions, larger steps, and first networks with hidden nodes. Three or eight species were worse with the rocks.
- **The three HyperNEATs keep the 21 functions.** On the ring and the rocks, with 24 runs each, the eight made
  DES-HyperNEAT fall from 0.45 to 0.32 with the rocks. HyperNEAT was behind in 34 of 48 pairs of runs, and
  ES-HyperNEAT scored about the same. All three took 5 to 36% longer.
- **Species do not look at the functions.** With one species that plays no part.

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
- The three HyperNEATs were tested on tasks where the inputs have a place.
- The tasks here are not the tasks of an app. `compare-settings` in the
  [demo package](../../packages/demo/README.md#does-a-setting-help) repeats the comparison on six of them.
