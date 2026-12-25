---
title: Make `evolution-session` simple to use in an app
status: closed
track: session
created: 2026-12-25
updated: 2026-12-25
---

This comes before the next release, so that apps only have to move once.

It should take a task and an algorithm and just run. Today:

- **No test runs in a real browser.** The default schedule once failed there because worker code used
  a Node global. That is fixed and has a unit test, but only a browser run would catch the next one.
- **Workers are the only backend.** A small run, a test or a page that cannot start workers has no
  option. `LocalEvaluator` and the local reproducer already exist, so this is mostly wiring.
- **A task must be a module that a worker can import.** With a local backend, an app could pass the
  task object directly.
- **All five algorithms are always imported**, even if the app uses one. Let the app pass in the
  algorithm it wants, and move the built-in list to a separate entry point.
- **A bundled browser app must supply two worker script URLs.** Document a working Vite setup, or
  provide entry points that bundlers understand.

Known so far: on 2026-12-24 a production Vite build ran an evolution in headless Chromium. It
imported both worker scripts with `?worker&url`. That was done by hand, and the Vite development
server was not tried.

## Done when

- [x] A small browser example runs one algorithm, shows progress, stops, and resumes from a saved
      checkpoint.
- [x] A test runs that example in a real browser.
- [x] A session runs without workers, with a task object passed in directly.
- [x] An app that uses one algorithm does not import the other four.
- [x] The `evolution-session` README shows the browser setup, and the quick start in the root README
      uses `evolution-session`.

## Log

- 2026-12-25: filed from the old board, where it was the first item.
- 2026-12-25: completed. An app passes objects and one worker file
  ([decision 0008](../../../docs/decisions/0008-sessions-take-objects.md)), and `yarn test:browser`
  runs two examples in Chromium. The CI job for it has not run yet.
