# Change Log - @neat-evolution/executor

<!-- This log was last generated on Tue, 29 Dec 2026 08:43:49 GMT and should not be manually modified. -->

<!-- Start content -->

## 0.7.0

Tue, 29 Dec 2026 08:43:49 GMT

### Minor changes

- Support 1-tick recurrentLinks in createExecutor with zero overhead for feedforward networks, and add reset() to clear recurrent state. (github@heygrady.net)
- Bump @neat-evolution/core to v0.10.0

### Patches

- Include optional recurrentFrom, recurrentTo, and recurrentWeights typed arrays on PackedPhenotype and include their buffers in getPackedPhenotypeTransferables. (github@heygrady.net)

## 0.6.2

Mon, 28 Dec 2026 01:25:01 GMT

### Patches

- Bump @neat-evolution/core to v0.9.0

## 0.6.1

Sun, 27 Dec 2026 17:54:52 GMT

### Patches

- Bump @neat-evolution/core to v0.8.0

## 0.6.0

Sun, 27 Dec 2026 05:17:56 GMT

### Minor changes

- Add PackedPhenotype v1 binary contract, frozen ActivationId (0..23), forwardBatchFlat, and getPackedPhenotypeTransferables. (github@heygrady.net)

## 0.5.1

Sat, 26 Dec 2026 07:10:26 GMT

### Patches

- Bump @neat-evolution/core to v0.7.3

## 0.5.0

Sat, 26 Dec 2026 06:21:31 GMT

### Minor changes

- Export `groupLinks`, which puts the links into each node of a phenotype side by side. (not-known)
- Bump @neat-evolution/core to v0.7.2

### Patches

- Running a network is 1.3 to 5 times as fast, and at least twice as fast for the evolved networks with more than 50 links that we measured. The outputs are the same to the last bit. (not-known)

## 0.4.2

Sat, 26 Dec 2026 00:09:06 GMT

### Patches

- Rewrite the README and describe the package in package.json. (not-known)
- Bump @neat-evolution/core to v0.7.1
- Bump @neat-evolution/ml-core to v0.2.1

## 0.4.1

Fri, 25 Dec 2026 22:29:18 GMT

### Patches

- Bump @neat-evolution/core to v0.7.0

## 0.4.0

Fri, 25 Dec 2026 17:14:36 GMT

### Minor changes

- BREAKING: one `StaticExecutor` replaces the sync and async executors, their factories and `isSyncExecutor`/`isAsyncExecutor`. Add `forwardInto` for caller-owned outputs and softmax over groups of outputs. Activation functions come from ml-core. (github@heygrady.net)
- BREAKING: ES modules only, for Node 24 or newer. The CommonJS build and the copy of `src` are gone, and files moved from `dist/esm` to `dist`. (github@heygrady.net)
- Bump @neat-evolution/core to v0.6.0
- Bump @neat-evolution/ml-core to v0.2.0

### Patches

- A network whose huge weights overflow no longer ends a run with "must not be NaN" when its outputs use softmax. (github@heygrady.net)

## 0.3.13

Tue, 10 Mar 2026 23:01:45 GMT

### Patches

- replace action objects with typed arrays for hot path performance; adopt AlgorithmContext-based generics (github@heygrady.net)

## 0.3.11

Fri, 27 Feb 2026 09:07:42 GMT

### Patches

- optimize phenotype execution using Float64Array and cached activation functions (github@heygrady.net)

## 0.3.9

Thu, 26 Feb 2026 22:05:36 GMT

### Patches

- apply Biome formatting (github@heygrady.net)

## 0.3.5

Fri, 28 Nov 2025 20:11:15 GMT

### Patches

- Upgrade dependencies and update scripts (github@heygrady.net)
- Fix strict null check error in createExecutor (github@heygrady.net)
- Bump @neat-evolution/core to v0.3.3

## 0.3.2

Mon, 18 Dec 2023 17:46:28 GMT

### Patches

- feat: remove innovation log, use hash key for node and link ids (github@heygrady.net)
- Bump @neat-evolution/core to v0.3.0

## 0.3.1

Wed, 29 Nov 2023 17:31:33 GMT

### Patches

- fix: format (github@heygrady.net)
- Bump @neat-evolution/core to v0.2.1

## 0.3.0

Thu, 16 Nov 2023 03:32:05 GMT

### Minor changes

- feat(executor): new executor interface (github@heygrady.net)

## 0.2.0

Thu, 09 Nov 2023 08:12:03 GMT

### Minor changes

- feat: executor (github@heygrady.net)
- Bump @neat-evolution/core to v0.2.0
