# Change Log - @neat-evolution/worker-reproducer

<!-- This log was last generated on Tue, 29 Dec 2026 08:43:49 GMT and should not be manually modified. -->

<!-- Start content -->

## 0.10.9

Tue, 29 Dec 2026 08:43:49 GMT

### Patches

- Bump @neat-evolution/core to v0.10.0
- Bump @neat-evolution/evolution to v0.12.0
- Bump @neat-evolution/worker-runtime to v0.4.1
- Bump @neat-evolution/cppn to v0.11.0
- Bump @neat-evolution/des-hyperneat to v0.10.0
- Bump @neat-evolution/es-hyperneat to v0.11.0
- Bump @neat-evolution/evaluator to v0.7.5
- Bump @neat-evolution/hyperneat to v0.13.0
- Bump @neat-evolution/neat to v0.10.0

## 0.10.8

Mon, 28 Dec 2026 01:25:01 GMT

### Patches

- Bump @neat-evolution/core to v0.9.0
- Bump @neat-evolution/evolution to v0.11.0
- Bump @neat-evolution/cppn to v0.10.3
- Bump @neat-evolution/des-hyperneat to v0.9.4
- Bump @neat-evolution/es-hyperneat to v0.10.4
- Bump @neat-evolution/evaluator to v0.7.4
- Bump @neat-evolution/hyperneat to v0.12.2
- Bump @neat-evolution/neat to v0.9.4

## 0.10.7

Sun, 27 Dec 2026 17:54:52 GMT

### Patches

- Bump @neat-evolution/core to v0.8.0
- Bump @neat-evolution/evolution to v0.10.3
- Bump @neat-evolution/cppn to v0.10.2
- Bump @neat-evolution/des-hyperneat to v0.9.3
- Bump @neat-evolution/es-hyperneat to v0.10.3
- Bump @neat-evolution/evaluator to v0.7.3
- Bump @neat-evolution/hyperneat to v0.12.1
- Bump @neat-evolution/neat to v0.9.3

## 0.10.6

Sun, 27 Dec 2026 10:28:28 GMT

### Patches

- Bump @neat-evolution/evolution to v0.10.2
- Bump @neat-evolution/cppn to v0.10.1
- Bump @neat-evolution/des-hyperneat to v0.9.2
- Bump @neat-evolution/es-hyperneat to v0.10.2
- Bump @neat-evolution/evaluator to v0.7.2
- Bump @neat-evolution/hyperneat to v0.12.0
- Bump @neat-evolution/neat to v0.9.2

## 0.10.5

Sun, 27 Dec 2026 05:17:56 GMT

### Patches

- Bump @neat-evolution/evolution to v0.10.1
- Bump @neat-evolution/worker-runtime to v0.4.0
- Bump @neat-evolution/cppn to v0.10.0
- Bump @neat-evolution/des-hyperneat to v0.9.1
- Bump @neat-evolution/es-hyperneat to v0.10.1
- Bump @neat-evolution/evaluator to v0.7.1
- Bump @neat-evolution/hyperneat to v0.11.0
- Bump @neat-evolution/neat to v0.9.1

## 0.10.4

Sat, 26 Dec 2026 07:10:26 GMT

### Patches

- Bump @neat-evolution/core to v0.7.3
- Bump @neat-evolution/evolution to v0.10.0
- Bump @neat-evolution/cppn to v0.9.0
- Bump @neat-evolution/des-hyperneat to v0.9.0
- Bump @neat-evolution/es-hyperneat to v0.10.0
- Bump @neat-evolution/evaluator to v0.7.0
- Bump @neat-evolution/hyperneat to v0.10.0
- Bump @neat-evolution/neat to v0.9.0

## 0.10.3

Sat, 26 Dec 2026 06:21:31 GMT

### Patches

- Bump @neat-evolution/core to v0.7.2
- Bump @neat-evolution/evolution to v0.9.2
- Bump @neat-evolution/utils to v0.7.2
- Bump @neat-evolution/cppn to v0.8.2
- Bump @neat-evolution/des-hyperneat to v0.8.2
- Bump @neat-evolution/es-hyperneat to v0.9.1
- Bump @neat-evolution/evaluator to v0.6.3
- Bump @neat-evolution/hyperneat to v0.9.0
- Bump @neat-evolution/neat to v0.8.2

## 0.10.2

Sat, 26 Dec 2026 00:09:06 GMT

### Patches

- Rewrite the README and describe the package in package.json. (not-known)
- Bump @neat-evolution/core to v0.7.1
- Bump @neat-evolution/evolution to v0.9.1
- Bump @neat-evolution/utils to v0.7.1
- Bump @neat-evolution/worker-runtime to v0.3.0
- Bump @neat-evolution/cppn to v0.8.1
- Bump @neat-evolution/des-hyperneat to v0.8.1
- Bump @neat-evolution/es-hyperneat to v0.9.0
- Bump @neat-evolution/evaluator to v0.6.2
- Bump @neat-evolution/hyperneat to v0.8.1
- Bump @neat-evolution/neat to v0.8.1

## 0.10.1

Fri, 25 Dec 2026 22:29:18 GMT

### Patches

- Follow the settings of `evolution`: offspring are always mutated. (not-known)
- Bump @neat-evolution/core to v0.7.0
- Bump @neat-evolution/evolution to v0.9.0
- Bump @neat-evolution/cppn to v0.8.0
- Bump @neat-evolution/des-hyperneat to v0.8.0
- Bump @neat-evolution/es-hyperneat to v0.8.0
- Bump @neat-evolution/evaluator to v0.6.1
- Bump @neat-evolution/hyperneat to v0.8.0
- Bump @neat-evolution/neat to v0.8.0

## 0.10.0

Fri, 25 Dec 2026 17:14:37 GMT

### Minor changes

- BREAKING: ES modules only, for Node 24 or newer. The CommonJS build and the copy of `src` are gone, and files moved from `dist/esm` to `dist`. (github@heygrady.net)
- BREAKING: an app writes its own worker file and calls `registerReproducer` in it. The `workerReproducerScript` entry, `createReproducer` and `createReproducerFactory` are gone. `WorkerReproducer` takes a `dispatcher`, so it can share its workers. (github@heygrady.net)
- BREAKING: workers receive complete parents and return new organisms, so the requests back to the main thread (`requestEliteOrganism`, `requestBreedOrganism`, `requestPopulationSnapshot` and the tournament requests) are gone. Results repeat from a seed for any number of threads. (github@heygrady.net)
- Bump @neat-evolution/core to v0.6.0
- Bump @neat-evolution/evolution to v0.8.0
- Bump @neat-evolution/utils to v0.7.0
- Bump @neat-evolution/worker-runtime to v0.2.0
- Bump @neat-evolution/cppn to v0.7.0
- Bump @neat-evolution/des-hyperneat to v0.7.0
- Bump @neat-evolution/es-hyperneat to v0.7.0
- Bump @neat-evolution/evaluator to v0.6.0
- Bump @neat-evolution/hyperneat to v0.7.0
- Bump @neat-evolution/neat to v0.7.0

## 0.9.0

Tue, 10 Mar 2026 23:01:45 GMT

### Minor changes

- replace AnyPopulation with Population<any>; add randomSeed option for deterministic worker RNG; replace per-organism RPCs with batch reproduce action; adopt refined AlgorithmContext-based generics; adopt AlgorithmContext-based generics (github@heygrady.net)

## 0.7.4

Thu, 26 Feb 2026 22:05:36 GMT

### Patches

- apply Biome formatting; update for CallManager-based worker-actions API (github@heygrady.net)

## 0.7.0

Sat, 29 Nov 2025 18:00:45 GMT

### Minor changes

- Add workerScriptUrl option for Vite compatibility (github@heygrady.net)
- Bump @neat-evolution/worker-actions to v0.4.2
- Bump @neat-evolution/worker-pool to v0.4.2
- Bump @neat-evolution/worker-threads to v0.4.2

## 0.5.0

Fri, 28 Nov 2025 20:11:15 GMT

### Minor changes

- Migrate to Dispatcher/Handler pattern (github@heygrady.net)
- Bump @neat-evolution/core to v0.3.3
- Bump @neat-evolution/evaluator to v0.5.0
- Bump @neat-evolution/evolution to v0.5.0
- Bump @neat-evolution/executor to v0.3.5
- Bump @neat-evolution/utils to v0.2.5
- Bump @neat-evolution/worker-actions to v0.4.0
- Bump @neat-evolution/worker-pool to v0.4.0
- Bump @neat-evolution/worker-threads to v0.4.0

## 0.3.2

Mon, 18 Dec 2023 17:46:28 GMT

### Patches

- feat: remove innovation log, use hash key for node and link ids (github@heygrady.net)
- Bump @neat-evolution/core to v0.3.0
- Bump @neat-evolution/evaluator to v0.3.2
- Bump @neat-evolution/evolution to v0.3.2
- Bump @neat-evolution/executor to v0.3.2
- Bump @neat-evolution/utils to v0.2.2
- Bump @neat-evolution/worker-threads to v0.2.2

## 0.3.1

Wed, 29 Nov 2023 17:31:33 GMT

### Patches

- fix: format (github@heygrady.net)
- Bump @neat-evolution/core to v0.2.1
- Bump @neat-evolution/evaluator to v0.3.1
- Bump @neat-evolution/evolution to v0.3.1
- Bump @neat-evolution/executor to v0.3.1
- Bump @neat-evolution/utils to v0.2.1
- Bump @neat-evolution/worker-threads to v0.2.1

## 0.3.0

Thu, 16 Nov 2023 03:32:05 GMT

### Minor changes

- feat(worker-reproducer): refactor code (github@heygrady.net)
- Bump @neat-evolution/evaluator to v0.3.0
- Bump @neat-evolution/evolution to v0.3.0
- Bump @neat-evolution/executor to v0.3.0

## 0.2.0

Thu, 09 Nov 2023 08:12:03 GMT

### Minor changes

- feat: worker-reproducer (github@heygrady.net)
- Bump @neat-evolution/core to v0.2.0
- Bump @neat-evolution/evaluator to v0.2.0
- Bump @neat-evolution/evolution to v0.2.0
- Bump @neat-evolution/executor to v0.2.0
- Bump @neat-evolution/utils to v0.2.0
- Bump @neat-evolution/worker-threads to v0.2.0
