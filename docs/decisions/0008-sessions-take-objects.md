# 0008: A session takes objects, and the app starts the workers

- Status: decided
- Date: 2026-12-25

**Decision:** an `EvolutionSession` receives the algorithm and the environment as objects. An app
writes one small worker file per environment, which calls `serveWorker()`, and passes a function that
starts it. Nothing is found by name or by module path. The packages ship no worker files.

```ts
serveWorker({ algorithms: [NEATAlgorithm], createEnvironment }) // the whole worker file
```

This changes a part of [0003](0003-worker-runtime.md): the default worker script URLs and the time
limit of calls are gone.

## Why

- **Bundlers find a worker only when the app writes `new Worker(new URL('./x.ts', import.meta.url))`.**
  A path in a string, or a worker file inside an installed package, needed settings for each app. The
  main app of this library had a list of 15 packages to leave out of Vite's pre-bundling, and a
  hand-written rule for splitting files.
- **An app imports what it uses.** Algorithms by name brought all five into every page.
- **One pool.** Scoring and breeding never run at the same time, but each had its own pool. On 14
  cores a run started 26 workers, and now 13. A run of NEAT on CartPole (population 200, 20
  generations, 3 runs each) used 379 to 393 MB instead of 478 to 599 MB. The time per generation did
  not change by more than the noise of a busy machine.
- **The same code without workers.** A session without `createWorker` runs the worker's code in the
  calling thread, so the result is the same and there is no second code path to keep right.

## Saved runs

A checkpoint has a version. A session never throws on what an app has in storage. A checkpoint that is
old, damaged, or made for another algorithm or task is ignored, the run starts fresh, and
`session.ignoredCheckpoint` says why. There is no code that reads older versions.

## No time limits

Calls to workers had a limit of 60 seconds. A laptop that sleeps, or a page in the background, passes
it without anything being wrong. Now only an error or `stop()` ends a run.

## What it costs

- An app has one more file. The page and the worker each bundle the library, so a visitor downloads
  the shared code twice (about 16 kB with gzip for NEAT).
- An environment that never returns looks like a run without progress.
- Saved runs end with each new checkpoint version.

## Evidence

- A comparison of 82 seeded runs with all five algorithms gave the same networks before and after.
- `yarn test:browser` runs two apps in Chromium from packed packages, without any setting for workers.
  The [examples](../../examples/README.md) say what it checks.
