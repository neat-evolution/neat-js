# Change Log - @neat-evolution/dataset-environment

<!-- This log was last generated on Tue, 29 Dec 2026 08:43:49 GMT and should not be manually modified. -->

<!-- Start content -->

## 0.6.9

Tue, 29 Dec 2026 08:43:49 GMT

### Patches

- Bump @neat-evolution/core to v0.10.0
- Bump @neat-evolution/environment to v0.7.3
- Bump @neat-evolution/evaluation-runtime to v0.2.8
- Bump @neat-evolution/executor to v0.7.0

## 0.6.8

Mon, 28 Dec 2026 01:25:01 GMT

### Patches

- Bump @neat-evolution/core to v0.9.0
- Bump @neat-evolution/environment to v0.7.2
- Bump @neat-evolution/evaluation-runtime to v0.2.7
- Bump @neat-evolution/executor to v0.6.2

## 0.6.7

Sun, 27 Dec 2026 17:54:52 GMT

### Patches

- Bump @neat-evolution/core to v0.8.0
- Bump @neat-evolution/environment to v0.7.1
- Bump @neat-evolution/evaluation-runtime to v0.2.6
- Bump @neat-evolution/executor to v0.6.1

## 0.6.6

Sun, 27 Dec 2026 10:28:28 GMT

### Patches

- Bump @neat-evolution/environment to v0.7.0

## 0.6.5

Sun, 27 Dec 2026 05:17:56 GMT

### Patches

- Bump @neat-evolution/environment to v0.6.5
- Bump @neat-evolution/evaluation-runtime to v0.2.5
- Bump @neat-evolution/executor to v0.6.0

## 0.6.4

Sat, 26 Dec 2026 07:10:26 GMT

### Patches

- Bump @neat-evolution/core to v0.7.3
- Bump @neat-evolution/environment to v0.6.4
- Bump @neat-evolution/evaluation-runtime to v0.2.4
- Bump @neat-evolution/executor to v0.5.1

## 0.6.3

Sat, 26 Dec 2026 06:21:31 GMT

### Patches

- Bump @neat-evolution/core to v0.7.2
- Bump @neat-evolution/environment to v0.6.3
- Bump @neat-evolution/evaluation-runtime to v0.2.3
- Bump @neat-evolution/executor to v0.5.0
- Bump @neat-evolution/utils to v0.7.2

## 0.6.2

Sat, 26 Dec 2026 00:09:06 GMT

### Patches

- Rewrite the README and describe the package in package.json. (not-known)
- Bump @neat-evolution/core to v0.7.1
- Bump @neat-evolution/environment to v0.6.2
- Bump @neat-evolution/evaluation-runtime to v0.2.2
- Bump @neat-evolution/executor to v0.4.2
- Bump @neat-evolution/ml-core to v0.2.1
- Bump @neat-evolution/utils to v0.7.1

## 0.6.1

Fri, 25 Dec 2026 22:29:18 GMT

### Patches

- Bump @neat-evolution/core to v0.7.0
- Bump @neat-evolution/environment to v0.6.1
- Bump @neat-evolution/evaluation-runtime to v0.2.1
- Bump @neat-evolution/executor to v0.4.1

## 0.6.0

Fri, 25 Dec 2026 17:14:36 GMT

### Minor changes

- BREAKING: evaluation takes a `StaticExecutor` and an evaluation context, and `argmax` is no longer exported. Add repeatable training, validation and test splits with stratified sampling and standardized inputs. Losses come from ml-core. (github@heygrady.net)
- BREAKING: ES modules only, for Node 24 or newer. The CommonJS build and the copy of `src` are gone, and files moved from `dist/esm` to `dist`. (github@heygrady.net)
- Bump @neat-evolution/core to v0.6.0
- Bump @neat-evolution/environment to v0.6.0
- Bump @neat-evolution/evaluation-runtime to v0.2.0
- Bump @neat-evolution/executor to v0.4.0
- Bump @neat-evolution/ml-core to v0.2.0
- Bump @neat-evolution/utils to v0.7.0

### Patches

- `DatasetEnvironment` no longer has async methods that only called the sync ones. (github@heygrady.net)

## 0.5.8

Tue, 10 Mar 2026 23:01:45 GMT

### Patches

- improve type safety and update test fixtures (github@heygrady.net)

## 0.5.6

Fri, 27 Feb 2026 09:07:42 GMT

### Patches

- refactor DatasetEnvironment and error handling for better performance and type safety (github@heygrady.net)

## 0.5.4

Thu, 26 Feb 2026 22:05:36 GMT

### Patches

- apply Biome formatting (github@heygrady.net)

## 0.5.0

Fri, 28 Nov 2025 20:11:15 GMT

### Minor changes

- Implement batch evaluation methods (github@heygrady.net)
- Bump @neat-evolution/core to v0.3.3
- Bump @neat-evolution/environment to v0.5.0
- Bump @neat-evolution/evolution to v0.5.0
- Bump @neat-evolution/executor to v0.3.5
- Bump @neat-evolution/utils to v0.2.5

### Patches

- Fix strict null check error in normalize (github@heygrady.net)

## 0.3.2

Mon, 18 Dec 2023 17:46:28 GMT

### Patches

- feat: remove innovation log, use hash key for node and link ids (github@heygrady.net)
- Bump @neat-evolution/core to v0.3.0
- Bump @neat-evolution/environment to v0.3.2
- Bump @neat-evolution/evolution to v0.3.2
- Bump @neat-evolution/executor to v0.3.2
- Bump @neat-evolution/utils to v0.2.2

## 0.3.1

Wed, 29 Nov 2023 17:31:33 GMT

### Patches

- fix: format (github@heygrady.net)
- Bump @neat-evolution/core to v0.2.1
- Bump @neat-evolution/environment to v0.3.1
- Bump @neat-evolution/evolution to v0.3.1
- Bump @neat-evolution/executor to v0.3.1
- Bump @neat-evolution/utils to v0.2.1

## 0.3.0

Thu, 16 Nov 2023 03:32:05 GMT

### Minor changes

- Bump @neat-evolution/environment to v0.3.0
- Bump @neat-evolution/evolution to v0.3.0
- Bump @neat-evolution/executor to v0.3.0

### Patches

- fix(dataset-environment): implement standard environment (github@heygrady.net)

## 0.2.0

Thu, 09 Nov 2023 08:12:03 GMT

### Minor changes

- feat: dataset environment (github@heygrady.net)
- Bump @neat-evolution/core to v0.2.0
- Bump @neat-evolution/environment to v0.2.0
- Bump @neat-evolution/evolution to v0.2.0
- Bump @neat-evolution/executor to v0.2.0
- Bump @neat-evolution/utils to v0.2.0
