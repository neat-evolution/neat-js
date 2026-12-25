# 0006: Lifetime learning removed

- Status: decided
- Date: 2026-12-24

**Decision:** this library evolves networks. It does not train them. Training was built, tested and
taken out before any release.

## The idea

Evolution makes random changes to a network and keeps the versions that score well. Training adjusts
the weights of one network, step by step, to reduce its mistakes. The idea was to do both: give each
network a short burst of training while it was being scored.

There were two choices for what happens to the trained weights afterwards:

- **Lamarckian:** the children inherit them.
- **Baldwinian:** training raises the parent's score, but the children start from the untrained
  weights.

## What happened on Iris

Iris is a small task: sort 150 flowers into three species from four measurements. Training helped.
Each network was scored on flowers it had not seen, and the children inherited the trained weights.

| Algorithm | Pairs of runs | Correct, evolution only | Correct, with training | Time, evolution only | Time, with training |
| --- | ---: | ---: | ---: | ---: | ---: |
| NEAT | 20 | 84% | 96% | 0.2 s | 11.7 s |
| CPPN | 20 | 91% | 96% | 0.2 s | 0.9 s |
| HyperNEAT | 20 | 87% | 95% | 0.3 s | 2.4 s |
| ES-HyperNEAT | 30 | 90% | 96% | 12.1 s | 52.3 s |
| DES-HyperNEAT | 10 | 92% | 96% | 1.6 s | 1.4 s |

It was not a fair race, though:

- **Training usually got more time.** Both sides ran for up to the same number of generations, but
  four of the five algorithms took 4 to 60 times longer with training. Nobody checked how well
  evolution would do with that extra time.
- **Nothing was compared with plain training.** The usual way to solve a task like this is to train
  one ordinary network, with no evolution. These runs do not show that mixing the two is better.
- **The DES-HyperNEAT gain could be luck.** Ten pairs were too few to be sure.

Each algorithm used its own settings, so compare the numbers within a row, not between rows.

## What happened on Asteroids

Asteroids is much harder, and training made no clear difference there.

Training worked without evolution. A network with a fixed shape went from 666 points to 1,126 on
average, over 20 runs. That is better, but still far from playing well.

Inside evolution the gain disappeared. NEAT scored 540 without training and 545 with it, over three
runs. The likely reason is that the random changes made to each child undid what its parent had just
learned, but three runs are too few to prove it.

ES-HyperNEAT did worse with training than without: at most 138 points, against 230. Pressing buttons
at random scored 445. Some of its networks had no connections at all, so there was nothing to train.

## Why it was removed

Training touched almost everything. Every network had to remember which weight came from which gene,
every score had to carry weight changes with it, and all five algorithms had to support both. People
who only wanted evolution paid for that too, and on the harder task there was no clear gain to show
for it.

## When to try again

When there is a real task where training during evolution beats both evolution alone and ordinary
training, given the same amount of time. Use at least 20 pairs of runs, so the result is not luck.
It should also live in its own package, outside `core` and the five algorithms.

The old code is in the git history, before the commit "remove lifetime learning and genome weight
inheritance" and the two before it.

## Related work

- Whiteson and Stone, [Evolutionary Function Approximation for Reinforcement
  Learning](https://www.jmlr.org/papers/v7/whiteson06a.html), 2006. NEAT networks that also learn
  while they are scored. Inheriting the learned weights helped on one task and hurt on another.
- Fernando et al., [Convolution by Evolution: Differentiable Pattern Producing
  Networks](https://arxiv.org/abs/1606.02580), 2016. Evolves the shape of a network similar to a CPPN
  and trains its weights. Inheriting the trained weights worked best.

## Where the numbers come from

The ES-HyperNEAT and DES-HyperNEAT results on Iris were recalculated from the saved runs. The rest
come from summaries written at the time, because the full results were not kept.
