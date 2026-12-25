# Lifetime learning removed

**Decision:** the library evolves networks and does not train them. Backpropagation, optimizers,
PPO and other reinforcement learning, and the writing of learned weights back into genomes were
removed before any release.

## What was tried

*Lifetime learning* trains each network with gradients while it is being evaluated. With
*Lamarckian* inheritance the learned weights are written back into the genome and passed on. With
*Baldwinian* inheritance they affect fitness but are then discarded.

For the HyperNEAT family, gradients went through the generated network into the CPPN that produced
it. The generated network was then rebuilt from the changed CPPN and scored again.

Two tasks were used: Iris classification with plain gradient descent, and Asteroids with PPO.

## Results on Iris: it helped, at a cost

Paired runs, each pair sharing a seed and data split. "Learned" is Lamarckian.

| Algorithm | Pairs | Held-out accuracy, evolution only | Learned | Median run time, evolution only | Learned |
| --- | ---: | ---: | ---: | ---: | ---: |
| NEAT | 20 | 83.7% | 95.8% | 0.19 s | 11.69 s |
| CPPN | 20 | 91.2% | 96.2% | 0.21 s | 0.88 s |
| HyperNEAT | 20 | 86.7% | 94.7% | 0.28 s | 2.42 s |
| ES-HyperNEAT | 30 | 90.3% | 96.0% | 12.14 s | 52.26 s |
| DES-HyperNEAT | 10 | 92.0% | 95.7% | 1.62 s | 1.39 s |

For ES-HyperNEAT the mean paired gain was 5.7 points (95% interval 3.2 to 8.1). For DES-HyperNEAT
it was 3.7 points (-0.4 to 7.7), so that gain is not established.

Limits:

- Pairs had the same limit on generations, not the same computing time. No equal-time comparison
  was made.
- The rows used different settings, and NEAT ran with one worker thread. Do not compare rows.
- Iris has 150 examples and four inputs. It showed that the gradients and inheritance worked. It
  does not show that evolving and training together beats training alone.

## Results on Asteroids: no reliable gain

PPO worked without evolution. On a fixed network, over 20 seeds not used for tuning, the selected
policy scored 1,126 on held-out games against 666 for its untrained start. The mean gain was 460
(95% interval 220 to 757): ten seeds improved, nine kept the untrained policy, and one got worse.
It is not evidence that the game was solved.

Inside evolution the gain did not carry over. These are direct NEAT results from three seeds, with a
population of 8 and generations 0 to 5:

| Setup | Held-out score, no weight updates | Lamarckian | Difference |
| --- | ---: | ---: | ---: |
| Normal crossover and mutation | 539.7 | 545.3 | +5.6 |
| No crossover | 602.7 | 559.0 | -43.7 |
| No crossover, gentler mutation | 587.3 | 575.3 | -12.0 |
| No crossover or mutation of offspring | 436.7 | 589.3 | +152.6 |

Three seeds cannot settle this. The pattern suggests that ordinary mutation was large enough to
undo what a short lifetime of learning had gained. The one large difference comes from a weak
baseline: the learned score of 589 is no better than evolution without crossover reached with no
weight updates at all (603).

ES-HyperNEAT had an earlier problem. In an earlier three-seed study of the same size, random play
scored 445, evolution alone 230, and the arms with the PPO network between 50 and 138. Some evolved
networks had no connections, so there was nothing for the gradient to change. Giving the critic its own network, or its own evolved genome,
did not fix this in later runs of one to three seeds. The combined actor and critic genomes were
removed too.

## Why it was removed

The cost was spread through the library, and the gain was not shown on Asteroids, the harder task.
Genomes and phenotypes had to track which parameter owned which gradient, evaluation results had to
carry weight updates, and all five algorithms had to accept them. That affected users who only
wanted evolution.

## What would justify bringing it back

A suggested bar:

1. A task that matters to a user, where the learned version wins at equal computing time and also
   beats ordinary training of a fixed network.
2. At least 20 paired seeds that were not used for tuning.
3. For Lamarckian learning, a gain that survives normal crossover and mutation.
4. For the HyperNEAT family, connected networks that beat random play before any learning.
5. A design that stays outside `core` and the five algorithm packages.

The removed code is in the git history before the commits "park reinforcement learning and learning
demos", "remove composite genomes" and "remove lifetime learning and genome weight inheritance".

## Related work

- Whiteson and Stone, [Evolutionary Function Approximation for Reinforcement
  Learning](https://www.jmlr.org/papers/v7/whiteson06a.html), JMLR 7, 2006. NEAT+Q evolves networks
  that learn by Q-learning. Lamarckian inheritance did better on mountain car and worse on server
  job scheduling than discarding the learned weights (section 5.5).
- Fernando et al., [Convolution by Evolution: Differentiable Pattern Producing
  Networks](https://arxiv.org/abs/1606.02580), 2016. The structure of a CPPN-like network is evolved
  and its weights are learned. On an image reconstruction task, in batches of 10 runs, Lamarckian
  inheritance had the lowest mean error (0.021), then Baldwinian (0.037), then no learning (0.079).

So inheriting learned weights helped on some published tasks and hurt on another.

## Where the numbers come from

The ES-HyperNEAT and DES-HyperNEAT Iris figures were recomputed from the saved run reports. The
others come from summaries written when the runs were made; their raw reports were not kept. None of
the reports are in this repository.
