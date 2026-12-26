---
title: Keep good networks when the score is partly luck
status: closed
track: session
created: 2026-12-26
updated: 2026-12-26
---

In a game, the score of a network is partly luck. In a longer game with 90 inputs, one score is the average of
eight rounds, and it still goes up and down by about 40% for the same pilot. The champion of a generation is then
mostly a lucky one, and a good pilot is gone after its first bad score. So the pilots get better for a while,
and then their real skill goes up and down.

The first idea was a list of the best pilots next to the population, with extra games to find out how good
they are. One "game" of the test task had the luck of eight real ones, so the extra games would have been 27%
of all games, and not 3%.

## Done when

- [x] An option keeps good networks, and does not change a run without it.
- [x] `onGeneration` and the checkpoint have them, with a score without luck.
- [x] The same seed gives the same ones, however many workers there are.
- [x] A checkpoint of an older release goes on.
- [x] A task without luck gives the same run with and without the option.

## Log

- 2026-12-26: filed and built. The good networks stay inside the population. Its elites are scored again in each
  generation anyway, so they prove themselves without extra games. In a test task the population itself no
  longer drifts either. In the game the heroes are steadier, and not clearly better within 300 generations
  ([0014](../../../docs/decisions/0014-heroes.md)). Completed.
