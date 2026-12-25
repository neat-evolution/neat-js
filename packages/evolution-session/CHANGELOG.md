# Change Log - @neat-evolution/evolution-session

<!-- This log was last generated on Fri, 25 Dec 2026 22:29:18 GMT and should not be manually modified. -->

<!-- Start content -->

## 0.3.0

Fri, 25 Dec 2026 22:29:18 GMT

### Minor changes

- BREAKING: checkpoints have version 3. A stored run of an older version starts again. (not-known)
- BREAKING: `config` is merged over the defaults, so name only what you change: `config: { neat: { … } }`. `initialMutations` moved there. (not-known)
- Bump @neat-evolution/core to v0.7.0
- Bump @neat-evolution/cppn to v0.8.0
- Bump @neat-evolution/des-hyperneat to v0.8.0
- Bump @neat-evolution/environment to v0.6.1
- Bump @neat-evolution/es-hyperneat to v0.8.0
- Bump @neat-evolution/evaluation-schedule to v0.2.1
- Bump @neat-evolution/evolution to v0.9.0
- Bump @neat-evolution/executor to v0.4.1
- Bump @neat-evolution/hyperneat to v0.8.0
- Bump @neat-evolution/neat to v0.8.0
- Bump @neat-evolution/worker-evaluator to v0.10.1
- Bump @neat-evolution/worker-reproducer to v0.10.1
- Bump @neat-evolution/evaluator to v0.6.1

## 0.2.0

Fri, 25 Dec 2026 17:14:36 GMT

### Minor changes

- First release. Runs a whole evolution from one configuration: population, workers, seed, saving, resuming and shutdown. (github@heygrady.net)
- BREAKING: ES modules only, for Node 24 or newer. The CommonJS build and the copy of `src` are gone, and files moved from `dist/esm` to `dist`. (github@heygrady.net)
- An app passes the algorithm and the environment as objects and writes one small worker file with `serveWorker()`. Scoring and breeding share one pool of workers, and a session also runs without workers. A checkpoint that cannot be used is ignored, and `ignoredCheckpoint` says why. All five algorithms by name are in the entry `evolution-session/algorithms`. (github@heygrady.net)
- Bump @neat-evolution/core to v0.6.0
- Bump @neat-evolution/cppn to v0.7.0
- Bump @neat-evolution/des-hyperneat to v0.7.0
- Bump @neat-evolution/environment to v0.6.0
- Bump @neat-evolution/es-hyperneat to v0.7.0
- Bump @neat-evolution/evaluation-schedule to v0.2.0
- Bump @neat-evolution/evolution to v0.8.0
- Bump @neat-evolution/executor to v0.4.0
- Bump @neat-evolution/hyperneat to v0.7.0
- Bump @neat-evolution/neat to v0.7.0
- Bump @neat-evolution/telemetry to v0.2.0
- Bump @neat-evolution/utils to v0.7.0
- Bump @neat-evolution/worker-evaluator to v0.10.0
- Bump @neat-evolution/worker-reproducer to v0.10.0
- Bump @neat-evolution/worker-runtime to v0.2.0
- Bump @neat-evolution/evaluator to v0.6.0
