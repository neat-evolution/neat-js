# Manual releases

**Decision:** packages are published only when someone starts the `Release` workflow by hand, from
`main`. Merging a pull request publishes nothing.

## Why

The workflow used to run on pushes to `main`, so merging and publishing were the same act. Almost
every package here is public, and a published version should be treated as permanent. Work can now
land, be tested on `main` and be released together later.

## What it costs

`main` can be ahead of the published packages, so check the registry for what users have. Someone
also has to remember to release.

## Before the next release

The change files are out of date and the check that would catch it is switched off. Fix both first:
see the [board](../board.md). The steps are in [development.md](../../development.md).
