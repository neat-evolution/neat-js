# @neat-evolution/utils

Provides a seeded random number generator, in-place shuffle, and 32-bit string hash.

Install it when you need repeatable random numbers or deterministic shuffling in your own task. It
works in Node, browsers, and workers with no Node APIs.

## Install

Configure GitHub Packages first (see [Install](../../README.md#install)), then install the package:

```sh
npm install @neat-evolution/utils
```

## Example

```ts
import { createRNG, hashString, shuffle } from '@neat-evolution/utils'

const rng = createRNG('my seed')
console.log(rng.gen()) // 0.7555691269226372
console.log(rng.genIntRange(1, 10)) // 3
console.log(shuffle([1, 2, 3, 4, 5], rng)) // [4, 1, 5, 2, 3]
console.log(rng.derive('generation:0').gen()) // 0.6535283867269754
console.log(rng.toSeed()) // '__rng:524911302'
console.log(createRNG(rng.toSeed()).gen()) // 0.7555691269226372 (starts over)
console.log(hashString('abc')) // 2056387065
```

## API

### `createRNG(seed?: string): RNG`

Creates an `RNG` backed by `xoroshiro128plus` (via `pure-rand`). The same seed always gives the
same sequence.

- If `seed` is omitted, it seeds from `crypto.getRandomValues`, falling back to `Math.random`.
- A string starting with `'__rng:'` is parsed back as a numeric seed instead of being hashed.
- Seeds are 32 bits, so two different labels can rarely collide.

### `RNG`

| Method | What it does |
| --- | --- |
| `gen()` | Float in `[0, 1)` with 31 bits of resolution. |
| `genIntRange(min, max)` | Integer in `[min, max)` without modulo bias. Throws if `min >= max`. |
| `genBool()` | Uniform `true` or `false`. |
| `genGaussian()` | Standard normal variate (Box-Muller transform). |
| `derive(label)` | Returns a deterministic child `RNG` from a string label without advancing the parent. |
| `deriveInt(id)` | Same as `derive`, from an integer id. |
| `toSeed()` | Returns the **starting** seed as `'__rng:<n>'`, not the generator's current position. |

### `shuffle<T>(array: T[], rng: RNG): T[]`

Shuffles `array` in place using the Fisher-Yates (Durstenfeld) algorithm and returns the same array.

### `hashString(str: string): number`

Returns a 32-bit unsigned integer hash of `str` for seeds and checksums. Not for security.

## For contributors

Every random draw in the library comes from a passed-in `RNG`, and `derive(label)` gives each
generation and child its own stream so worker completion order does not change results
([ADR 0001](../../docs/decisions/0001-seeded-randomness.md)). See
[docs/package-map.md](../../docs/package-map.md) for all importers.

## License

MIT. See [LICENSE](../../LICENSE).
