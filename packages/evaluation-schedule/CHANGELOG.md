# Change Log - @neat-evolution/evaluation-schedule

<!-- This log was last generated on Tue, 29 Dec 2026 08:43:49 GMT and should not be manually modified. -->

<!-- Start content -->

## 0.3.0

Tue, 29 Dec 2026 08:43:49 GMT

### Minor changes

- Add optional getChampion() nomination hook to EvaluationSchedule. (github@heygrady.net)
- Bump @neat-evolution/core to v0.10.0
- Bump @neat-evolution/worker-runtime to v0.4.1

## 0.2.7

Mon, 28 Dec 2026 01:25:01 GMT

### Patches

- Bump @neat-evolution/core to v0.9.0

## 0.2.6

Sun, 27 Dec 2026 17:54:52 GMT

### Patches

- Bump @neat-evolution/core to v0.8.0

## 0.2.5

Sun, 27 Dec 2026 05:17:56 GMT

### Patches

- Bump @neat-evolution/worker-runtime to v0.4.0

## 0.2.4

Sat, 26 Dec 2026 07:10:26 GMT

### Patches

- Bump @neat-evolution/core to v0.7.3
- Bump @neat-evolution/telemetry to v0.2.2

## 0.2.3

Sat, 26 Dec 2026 06:21:31 GMT

### Patches

- Bump @neat-evolution/core to v0.7.2
- Bump @neat-evolution/utils to v0.7.2

## 0.2.2

Sat, 26 Dec 2026 00:09:06 GMT

### Patches

- Rewrite the README and describe the package in package.json. (not-known)
- Bump @neat-evolution/core to v0.7.1
- Bump @neat-evolution/telemetry to v0.2.1
- Bump @neat-evolution/utils to v0.7.1
- Bump @neat-evolution/worker-runtime to v0.3.0

## 0.2.1

Fri, 25 Dec 2026 22:29:18 GMT

### Patches

- Bump @neat-evolution/core to v0.7.0

## 0.2.0

Fri, 25 Dec 2026 17:14:36 GMT

### Minor changes

- A schedule can keep state, such as ratings, in a checkpoint with `save()` and `restore()`. (github@heygrady.net)
- First release. Decides which genomes are evaluated alone, in pages or together in a group. Replaces evaluation-strategy. (github@heygrady.net)
- BREAKING: ES modules only, for Node 24 or newer. The CommonJS build and the copy of `src` are gone, and files moved from `dist/esm` to `dist`. (github@heygrady.net)
- Bump @neat-evolution/core to v0.6.0
- Bump @neat-evolution/telemetry to v0.2.0
- Bump @neat-evolution/utils to v0.7.0
- Bump @neat-evolution/worker-runtime to v0.2.0
