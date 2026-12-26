# Change Log - @neat-evolution/utils

<!-- This log was last generated on Sat, 26 Dec 2026 06:21:31 GMT and should not be manually modified. -->

<!-- Start content -->

## 0.7.2

Sat, 26 Dec 2026 06:21:31 GMT

### Patches

- `createRNG` no longer ignores text after a seed that came from `toSeed()`. Such a seed now gives other numbers than before. (not-known)

## 0.7.1

Sat, 26 Dec 2026 00:09:06 GMT

### Patches

- Rewrite the README and describe the package in package.json. (not-known)

## 0.7.0

Fri, 25 Dec 2026 17:14:36 GMT

### Minor changes

- BREAKING: remove `binarySearchFirst`, which nothing uses. (github@heygrady.net)
- BREAKING: `threadRNG`, `setThreadRNGSeed` and `resetThreadRNG` are gone. Create a generator with `createRNG()` and pass it on. `hashString` is exported. (github@heygrady.net)
- BREAKING: `genRange` is now `genIntRange`, and seeds give different numbers than before (xoroshiro128+ replaces mulberry32). Add `genGaussian`, `derive`, `deriveInt` and `toSeed`. (github@heygrady.net)
- BREAKING: ES modules only, for Node 24 or newer. The CommonJS build and the copy of `src` are gone, and files moved from `dist/esm` to `dist`. (github@heygrady.net)

### Patches

- Require `pure-rand` ^8.4.2. (github@heygrady.net)

## 0.6.0

Tue, 10 Mar 2026 23:01:45 GMT

### Minor changes

- add setThreadRNGSeed and resetThreadRNG functions (github@heygrady.net)

## 0.4.0

Thu, 26 Feb 2026 22:05:36 GMT

### Minor changes

- apply Biome formatting; replace seedrandom with native crypto mulberry32 PRNG (github@heygrady.net)

## 0.2.5

Fri, 28 Nov 2025 20:11:15 GMT

### Patches

- Upgrade dependencies and update scripts (github@heygrady.net)

## 0.2.2

Mon, 18 Dec 2023 17:46:28 GMT

### Patches

- feat: remove innovation log, use hash key for node and link ids (github@heygrady.net)

## 0.2.1

Wed, 29 Nov 2023 17:31:33 GMT

### Patches

- fix: format (github@heygrady.net)

## 0.2.0

Thu, 09 Nov 2023 08:12:03 GMT

### Minor changes

- feat: utils (github@heygrady.net)
