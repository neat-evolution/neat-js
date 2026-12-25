---
title: Train several populations at once
status: closed
track: session
created: 2026-12-25
updated: 2026-12-25
---

A game wants three populations that train behind it, each with its own algorithm and task. The page
only draws. One population worker holds the sessions, and a pool of workers scores and mutates for all
of them. Until now a session started its own workers and ended them, and a worker knew one run.

## Done when

- [x] Sessions on one pool make the networks that each makes alone.
- [x] One can stop, fail, join or leave while the others go on, and the workers forget it.
- [x] Measured: shared workers against one pool for each session, how the time is shared, how busy the
      population worker is, and how long the page is held up.
- [x] A worker that starts workers runs in Chromium, from Vite's development server and from a build.
- [x] The README of `evolution-session` shows it, in one short section.

## Log

- 2026-12-25: filed. `SharedWorkers`, `servePopulations` and `PopulationWorker` work in Node.
- 2026-12-25: a worker that starts workers runs in Chromium. `examples/game` has the whole layout, and
  the browser test counts its workers.
- 2026-12-25: with the queue in order of arrival, one slow population set the pace for all. A free
  worker now goes to the session that has the fewest. The numbers are in
  [0011](../../../docs/decisions/0011-shared-workers.md).
- 2026-12-25: moving the crossover to the workers would save about a tenth of the population worker's
  time, so it stays. The checkpoint costs more
  ([261225-session-checkpoint-copy](../open/261225-session-checkpoint-copy.md)).
