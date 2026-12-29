# Change Log - @neat-evolution/evolution-session

<!-- This log was last generated on Tue, 29 Dec 2026 08:43:49 GMT and should not be manually modified. -->

<!-- Start content -->

## 0.9.0

Tue, 29 Dec 2026 08:43:49 GMT

### Minor changes

- Use schedule.getChampion() when recording checkpoint.champion, falling back to argmax fitness. (github@heygrady.net)
- Bump @neat-evolution/core to v0.10.0
- Bump @neat-evolution/cppn to v0.11.0
- Bump @neat-evolution/des-hyperneat to v0.10.0
- Bump @neat-evolution/environment to v0.7.3
- Bump @neat-evolution/es-hyperneat to v0.11.0
- Bump @neat-evolution/evaluation-schedule to v0.3.0
- Bump @neat-evolution/evolution to v0.12.0
- Bump @neat-evolution/executor to v0.7.0
- Bump @neat-evolution/hyperneat to v0.13.0
- Bump @neat-evolution/neat to v0.10.0
- Bump @neat-evolution/worker-evaluator to v0.10.9
- Bump @neat-evolution/worker-reproducer to v0.10.9
- Bump @neat-evolution/worker-runtime to v0.4.1
- Bump @neat-evolution/evaluator to v0.7.5

### Patches

- Keep feedforward connections graph weights in sync in OptimizerSession applyWeightsToGenome while skipping recurrent links. (github@heygrady.net)

## 0.8.0

Mon, 28 Dec 2026 01:25:01 GMT

### Minor changes

- Add named workload presets (TABULAR_PRESET, CONTROL_PRESET, LONG_HORIZON_PRESET, FAST_CONVERGENCE_PRESET, PRESETS) for common NEAT training workloads. (github@heygrady.net)
- Bump @neat-evolution/core to v0.9.0
- Bump @neat-evolution/cppn to v0.10.3
- Bump @neat-evolution/des-hyperneat to v0.9.4
- Bump @neat-evolution/environment to v0.7.2
- Bump @neat-evolution/es-hyperneat to v0.10.4
- Bump @neat-evolution/evaluation-schedule to v0.2.7
- Bump @neat-evolution/evolution to v0.11.0
- Bump @neat-evolution/executor to v0.6.2
- Bump @neat-evolution/hyperneat to v0.12.2
- Bump @neat-evolution/neat to v0.9.4
- Bump @neat-evolution/worker-evaluator to v0.10.8
- Bump @neat-evolution/worker-reproducer to v0.10.8
- Bump @neat-evolution/evaluator to v0.7.4

## 0.7.0

Sun, 27 Dec 2026 17:54:52 GMT

### Minor changes

- Add OptimizerSession, evaluateOptimizerStep, extractChampionWeights, and createMirrorPairSchedule to fan continuous optimizer candidates across workers with mirror-pair CRN support and serializable OptimizerState. (not-known)
- Bump @neat-evolution/core to v0.8.0
- Bump @neat-evolution/cppn to v0.10.2
- Bump @neat-evolution/des-hyperneat to v0.9.3
- Bump @neat-evolution/environment to v0.7.1
- Bump @neat-evolution/es-hyperneat to v0.10.3
- Bump @neat-evolution/evaluation-schedule to v0.2.6
- Bump @neat-evolution/evolution to v0.10.3
- Bump @neat-evolution/evolution-optimizer to v0.2.1
- Bump @neat-evolution/executor to v0.6.1
- Bump @neat-evolution/hyperneat to v0.12.1
- Bump @neat-evolution/neat to v0.9.3
- Bump @neat-evolution/worker-evaluator to v0.10.7
- Bump @neat-evolution/worker-reproducer to v0.10.7
- Bump @neat-evolution/evaluator to v0.7.3

## 0.6.0

Sun, 27 Dec 2026 10:28:28 GMT

### Minor changes

- Auto-forward environment.description.substrate into inputConfig/outputConfig for HyperNEAT, ES-HyperNEAT, and DES-HyperNEAT when not explicitly overridden. (not-known)
- Bump @neat-evolution/cppn to v0.10.1
- Bump @neat-evolution/des-hyperneat to v0.9.2
- Bump @neat-evolution/environment to v0.7.0
- Bump @neat-evolution/es-hyperneat to v0.10.2
- Bump @neat-evolution/evolution to v0.10.2
- Bump @neat-evolution/hyperneat to v0.12.0
- Bump @neat-evolution/neat to v0.9.2
- Bump @neat-evolution/worker-evaluator to v0.10.6
- Bump @neat-evolution/worker-reproducer to v0.10.6
- Bump @neat-evolution/evaluator to v0.7.2

### Patches

- The Node example keeps each worker small, and the README says how much memory that saves. (not-known)

## 0.5.1

Sun, 27 Dec 2026 05:17:56 GMT

### Patches

- Bump @neat-evolution/cppn to v0.10.0
- Bump @neat-evolution/des-hyperneat to v0.9.1
- Bump @neat-evolution/environment to v0.6.5
- Bump @neat-evolution/es-hyperneat to v0.10.1
- Bump @neat-evolution/evaluation-schedule to v0.2.5
- Bump @neat-evolution/evolution to v0.10.1
- Bump @neat-evolution/executor to v0.6.0
- Bump @neat-evolution/hyperneat to v0.11.0
- Bump @neat-evolution/neat to v0.9.1
- Bump @neat-evolution/worker-evaluator to v0.10.5
- Bump @neat-evolution/worker-reproducer to v0.10.5
- Bump @neat-evolution/worker-runtime to v0.4.0
- Bump @neat-evolution/evaluator to v0.7.1

## 0.5.0

Sat, 26 Dec 2026 07:10:26 GMT

### Minor changes

- BREAKING: a saved genome has a `version`. `championExecutor` throws for a champion of another version or without one, and a session ignores a checkpoint with such genomes. Before, a champion of 0.2.0 loaded and played differently. (not-known)
- Bump @neat-evolution/core to v0.7.3
- Bump @neat-evolution/cppn to v0.9.0
- Bump @neat-evolution/des-hyperneat to v0.9.0
- Bump @neat-evolution/environment to v0.6.4
- Bump @neat-evolution/es-hyperneat to v0.10.0
- Bump @neat-evolution/evaluation-schedule to v0.2.4
- Bump @neat-evolution/evolution to v0.10.0
- Bump @neat-evolution/executor to v0.5.1
- Bump @neat-evolution/hyperneat to v0.10.0
- Bump @neat-evolution/neat to v0.9.0
- Bump @neat-evolution/telemetry to v0.2.2
- Bump @neat-evolution/worker-evaluator to v0.10.4
- Bump @neat-evolution/worker-reproducer to v0.10.4
- Bump @neat-evolution/evaluator to v0.7.0

## 0.4.1

Sat, 26 Dec 2026 06:21:31 GMT

### Patches

- A session no longer copies every genome a second time for the checkpoint. A NEAT run in one thread with 48 inputs takes 10 to 21% less time. (not-known)
- The README says when to use the champion of the newest generation and when the best network of the run. (not-known)
- Bump @neat-evolution/core to v0.7.2
- Bump @neat-evolution/cppn to v0.8.2
- Bump @neat-evolution/des-hyperneat to v0.8.2
- Bump @neat-evolution/environment to v0.6.3
- Bump @neat-evolution/es-hyperneat to v0.9.1
- Bump @neat-evolution/evaluation-schedule to v0.2.3
- Bump @neat-evolution/evolution to v0.9.2
- Bump @neat-evolution/executor to v0.5.0
- Bump @neat-evolution/hyperneat to v0.9.0
- Bump @neat-evolution/neat to v0.8.2
- Bump @neat-evolution/utils to v0.7.2
- Bump @neat-evolution/worker-evaluator to v0.10.3
- Bump @neat-evolution/worker-reproducer to v0.10.3
- Bump @neat-evolution/evaluator to v0.6.3

## 0.4.0

Sat, 26 Dec 2026 00:09:06 GMT

### Minor changes

- Several sessions can share one set of workers with `SharedWorkers`, each with its own algorithm and task. `servePopulations` and `PopulationWorker` run the sessions in a worker of their own, so the page only draws (not-known)
- Bump @neat-evolution/core to v0.7.1
- Bump @neat-evolution/cppn to v0.8.1
- Bump @neat-evolution/des-hyperneat to v0.8.1
- Bump @neat-evolution/environment to v0.6.2
- Bump @neat-evolution/es-hyperneat to v0.9.0
- Bump @neat-evolution/evaluation-schedule to v0.2.2
- Bump @neat-evolution/evolution to v0.9.1
- Bump @neat-evolution/executor to v0.4.2
- Bump @neat-evolution/hyperneat to v0.8.1
- Bump @neat-evolution/neat to v0.8.1
- Bump @neat-evolution/telemetry to v0.2.1
- Bump @neat-evolution/utils to v0.7.1
- Bump @neat-evolution/worker-evaluator to v0.10.2
- Bump @neat-evolution/worker-reproducer to v0.10.2
- Bump @neat-evolution/worker-runtime to v0.3.0
- Bump @neat-evolution/evaluator to v0.6.2

### Patches

- Rewrite the README and describe the package in package.json. (not-known)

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
