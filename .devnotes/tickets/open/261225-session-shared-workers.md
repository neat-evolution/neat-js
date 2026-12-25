---
title: Train several populations at once
status: open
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
- [ ] Measured: shared workers against one pool for each session, how the time is shared, how busy the
      population worker is, and how long the page is held up.
- [ ] A worker that starts workers runs in Chromium, from Vite's development server and from a build.
- [ ] The README of `evolution-session` shows it, in one short section.

## Log

- 2026-12-25: filed. `SharedWorkers`, `servePopulations` and `PopulationWorker` work in Node.
