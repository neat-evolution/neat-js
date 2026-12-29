# @neat-evolution/tournament-schedule

Scores a population by matches for `@neat-evolution/evolution-session`. Everybody plays the same
matches, earlier champions sit down as opponents (Hall of Fame with MaxSolve-style coverage-utility
eviction), rare wins receive shared credit, and the matches that good players lost are replayed in
the next generation.

## Usage

```ts
import { EvolutionSession } from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'
import { ReplayTournament } from '@neat-evolution/tournament-schedule'

import { environment, playMatch } from './myGame.ts'

const session = new EvolutionSession({
  algorithm: NEATAlgorithm,
  environment,
  schedule: new ReplayTournament({
    seats: 2,
    matches: 1600,
    play: (players, matches) =>
      matches.map((match) => players.map((player) => playMatch(player, match))),
  }),
})
await session.evolve({ generations: 100 })
const champion = session.checkpoint?.champion
```

| Option         | What it does                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------- |
| `play`         | plays every match with every player, and gives `results[match][player]`, from 0 (lost) to 1 (won) |
| `seats`        | how many players a match has. It can be 1, for a game without opponents, or more than 2           |
| `matches`      | how many matches each player plays in a generation. More is steadier, and takes longer            |
| `maxChampions` | how many earlier champions are kept as opponents. Defaults to `100`                               |
| `replayShare`  | the share of a generation's matches that may be replayed from the previous one. Defaults to `0.5` |

A `Match` has:

| Field       | What it is                                                                        |
| ----------- | --------------------------------------------------------------------------------- |
| `seed`      | decides all the luck. **The same seed must always give the same match**           |
| `seat`      | where the scored player sits, from 0                                              |
| `opponents` | who sits in the other seats, in order. `undefined` is somebody who acts at random |

`play` also gets the context of the schedule. With `context.evaluateIndependentBatch` it can play in
workers, for games that take longer.

When the opponents are networks that always answer the same, give them some luck too so every match
between two networks is not identical.

## Champion nomination

Under `shareCredit`, a brittle specialist that wins one rare match can outscore an all-rounder on
raw fitness. `ReplayTournament` keeps specialists thriving during selection via shared-credit
fitness while nominating the best all-rounder (`pickChampion(results, credit)`) through
`EvaluationSchedule.getChampion()`. `EvolutionSession` records the nominated genome as
`checkpoint.champion` and falls back to `argmax(fitness)` for schedules that omit `getChampion`.

## Comparing networks across generations (`rankPlayers`)

Because `ReplayTournament` scores each generation relative to its peers, raw fitness numbers from
different generations or populations cannot be compared directly. To rank champions across
generations or populations on a common Elo scale (anchored at mean `1500`), pass shared-match
`Results` or a pairwise win matrix to `rankPlayers`:

```ts
import { rankPlayers } from '@neat-evolution/tournament-schedule'

// Shared matches: results[match][player]
const ratings = rankPlayers(results)

// Or pairwise wins / win rates: matrix[i][j] = player i's wins against player j
const pairwiseRatings = rankPlayers(winMatrix, { mode: 'pairwise' })
```

`rankPlayers` fits a regularized Bradley-Terry maximum likelihood model (Hunter's MM algorithm) with
deterministic convergence, scale invariance, and finite ratings even on 0% or 100% win rates.

| Option          | What it does                                                                       |
| --------------- | ---------------------------------------------------------------------------------- |
| `mode`          | `'matches'` (default) for `results[match][player]`, or `'pairwise'` for win table  |
| `anchor`        | mean rating on the Elo scale. Defaults to `1500`                                   |
| `scale`         | Elo scale factor (10:1 strength ratio = `scale` points). Defaults to `400`         |
| `prior`         | small symmetric prior per player to keep 0%/100% and sparse graphs finite (`0.01`) |
| `maxIterations` | maximum MM iterations. Defaults to `5000`                                          |
| `tolerance`     | convergence tolerance on log-strength. Defaults to `1e-9`                          |

## Which network to use

- **Do not use `session.checkpoint.best`, and do not set `patience`.** The fitness says how a
  network did among the others of its generation. The best number of all generations is usually an
  early one, when everybody else was still bad.
- Use `session.checkpoint.champion`, the nominated all-rounder of the last generation.
- Better, train several populations and let their champions play the same new matches.
  `pickChampion(results)` gives the one that lost the fewest (with an optional second `tiebreaker`
  argument). One population may keep a hole; it is rare that all of them do.

## License

MIT. See [LICENSE](../../LICENSE).
