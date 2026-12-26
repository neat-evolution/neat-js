# 0011: Several populations share one set of workers

- Status: decided
- Date: 2026-12-25

**Decision:** an app that trains several populations starts its workers once, and every session uses
them. In a browser the sessions live in a worker too, the population worker. It chooses parents,
crosses them and sorts the species. The other workers score and mutate, for all populations.

```
page ── population worker ─┬─ worker
                           ├─ worker
                           └─ …
```

## Why

- **The page stays free.** While three populations trained behind [examples/game](../../examples/game/),
  Chromium drew 60 frames per second, the longest gap between two frames was 17 ms, and the page used
  4% of a core, of which 1% was drawing.
- **No worker belongs to a population.** When only one of three trained, it made 4.1 to 4.3 generations
  per second on 6 shared workers, and 2.4 to 2.6 on a third of them (3 runs each).
- **Workers do both jobs.** A population breeds only after it was scored, so workers with one job
  would wait for each other. With a game that takes some milliseconds, shared workers were idle for 1%
  to 3% of the time.

## How a worker keeps runs apart

Each `Dispatcher` has a channel. Its name is on every message, and `handler.channel(name)` holds what
the worker registered for it. So metrics, answers and call numbers cannot reach another session. The
settings of a run go to a worker before its first job. At the end of a run the workers forget them.

## Who gets a free worker

The first call of the session that has the fewest workers. In plain order of arrival, the slowest
session set the pace. We gave one of three a game that takes 20 times as long, on 6 workers:

| Queue | Slow population | The two fast ones | Worker time for the slow one | Idle |
| --- | --- | --- | --- | --- |
| order of arrival | 1.2 to 2.7 | 2.5 to 4.1 | 67% to 76% | 4% to 5% |
| fewest workers first | 1.5 to 2.2 | 4.7 to 7.6 | 44% to 48% | 5% to 7% |
| three pools of 2 | 0.7 to 1.6 | 5.0 to 9.2 | 36% to 38% | 14% to 23% |

The numbers are generations per second in 3 to 6 runs of 8 seconds, on a machine that was busy with
other work, so only large differences count. When all three cost the same and never stop, shared
workers and three pools were equally fast.

## What it costs

- **The population worker can hold up the others when the task is quick.** It needs 14 to 20 ms for a
  generation of 100 networks. So with 13 workers it is the limit when scoring and mutating one network
  takes less than about 2 ms, by calculation. More workers do not help then.
- **Crossover stays in the population worker.** For 100 children it takes 2.7 ms. A worker would need
  both parents, which takes 1.1 ms more to send than the child does. That would save about a tenth of its time. The copy for the
  checkpoint takes twice as long as the crossover.
- When a worker dies, all sessions on it end with the same error, and the app starts new workers.
