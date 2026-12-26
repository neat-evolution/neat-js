# 0014: Good networks stay because of all their scores

- Status: decided
- Date: 2026-12-26

**Decision:** with the option `population.heroes`, a population gives that many of its places to the networks
that are the best by all the scores they ever got. They replace the `elites`, which are the best by their
last score. The option is off by default.

## Why

In a game, a score is partly luck. In a longer game with 90 inputs, one score is the average of eight rounds,
and it still goes up and down by about 40% for the same pilot. The pilots of one generation differ by only 10 to 20%
in skill. So the best score of a generation mostly belongs to a lucky pilot: it is about twice what that pilot
gets in other rounds. With one elite, a good pilot is gone after its first bad score, and nothing keeps the
population as good as it was.

## How it works

- The elites were scored again in each generation already. Now a copy also keeps its earlier scores.
  So a good network proves itself while it stays, and that needs **no extra games**.
- One score says little, so a network with few scores counts as an average one until it has more. How many it
  needs follows from the scores: the same network's scores differ by luck alone, and those of new networks by
  luck and skill.
- The networks get better during a run, and the rounds of one generation can be easy for everybody. So the
  average that new networks are pulled to is one over the last generations.
- Parents are still chosen by the last score. Choosing them by all scores was worse.
- When a network gets the same score again, there is no luck. Then `elites` count, and the run is the same as
  without heroes.

## What it brings

**A test task** where the true skill of a network is known: copy a fixed random network with 30 inputs and 4
outputs, and multiply each score by luck of about 40%. 1,500 generations of 100 networks, six seeds. The
numbers are the average true skill in the second half, and in brackets the deepest fall from an earlier best.

| | Newest three champions | Three best heroes | Whole population |
| --- | --- | --- | --- |
| `heroes: 0` | 643 (18%) | | 618 |
| `heroes: 10` | 740 (8%) | 764 (2%) | 727 |

- The heroes were 9 to 35% better than the newest champions of a run without them, in all six seeds. In the
  first 300 generations there was no gain, and perhaps a loss of 2 to 5%.
- When the scores of a whole generation also went up and down together, by about 30%, the heroes were 13 to 39%
  better.
- 5, 10 and 20 heroes were about the same (three seeds): 753, 754 and 735.
- The `fitness` of the heroes was 2% too high on average. That of the champions was 134% too high.
- Without luck, the runs with and without heroes were the same.

**The game with 90 inputs.** Every pilot was judged in the same 64 new rounds.

| | Newest three champions, `heroes: 0` | Three best heroes, `heroes: 10` |
| --- | --- | --- |
| From the start, generations 140 to 300, three runs each | 1,776 (1,188 to 2,508) | 1,756 (1,481 to 2,105) |
| 200 more generations from one trained population, three runs each | 1,927 (1,489 to 2,279) | 2,015 (1,782 to 2,203) |

So in this game the heroes are steadier, and not clearly better yet: the 5% in the second row is -6 to 12% in the
single pairs. The runs were too short to see what the test task shows after 750 generations. One of the runs from the
start used an earlier version of the average that new networks are pulled to. The `fitness` of the heroes was
between 11% too low and 8% too high, and that of the champions was twice as high as it should be.

## What we tried instead

All with the test task, seeds 1 to 3. The newest champions without any of this had 656.

| | Extra games | Skill |
| --- | --- | --- |
| A list of three next to the population, tested in extra games | 10% | 739, and the population still drifts |
| The same, and the best of the list goes back into the population | 10% | 767 |
| Ten elites instead of one, by their last score | none | 641 |
| Ten places by all scores, and parents by all scores too | none | 683 |
| Half as many networks, with twice the games for each | none | 548 |
| **Ten places by all scores** | none | 751 to 777, in five versions of the average |

## What it costs

- Ten of 100 places go to copies, so there are ten new networks less in each generation.
- A checkpoint holds ten more networks, which makes it 10% larger. The time of a generation did not change.
- Scores of different generations have to mean the same. In a tournament against opponents that get better they
  do not, so leave the option off there.
