# 0012: A saved genome has a version, and other versions are refused

- Status: decided
- Date: 2026-12-25

**Decision:** each saved genome says which version it is. A release reads one version. It refuses every
other genome with a clear message, and also one without a version.

## Why

A saved genome holds nodes, links and settings, but not the calculation that turns them into answers.
When the calculation changes, an old genome still loads, plays differently, and nothing warns you. That
happened twice:

- [0002](0002-gaussian-formula.md) made the Gaussian curve narrower.
- [0010](0010-tested-defaults.md) lets networks read their inputs as they are. A NEAT champion of
  `evolution-session` 0.2.0 answered 0.82 for one question of XOR. Loaded by 0.3.0, it answered 0.33.

## How it works

- `GENOME_VERSION` is in `packages/evolution-session/src/champion.ts`. Version 1 is what 0.3.0 and later
  calculate.
- A checkpoint has its own version, and also counts as old when its genomes are. So a change to the
  genomes needs one number to go up, not two.
- A test keeps a champion of each algorithm with its answers. When a champion answers differently, the
  test fails: either the change was a mistake, or the version has to go up.

## What it costs

- **Genomes without a version are refused, also good ones.** Champions of 0.3.0 would still play the
  same, but nothing in the file tells them from those of 0.2.0. A wrong answer that nobody notices is
  worse than evolving again.
- **There is no converter.** Each one would need its own code and tests, and evolving again takes
  minutes.
- The test only sees what its five champions use. A change to an activation that none of them has can
  still slip through.
