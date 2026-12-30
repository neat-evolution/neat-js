# 0007: Manual releases

- Status: superseded by [0015](0015-vibes-publish-auto.md)
- Date: 2026-12-24

**Decision:** packages are published only when someone starts the `Release` workflow by hand, from
`main`. Merging a pull request publishes nothing.

## Why

The workflow used to run on pushes to `main`, so merging and publishing were the same act. Almost
every package here is public, and a published version should be treated as permanent. Work can now
land, be tested on `main` and be released together later.

## What it costs

`main` can be ahead of the published packages, so check the registry for what users have. Someone
also has to remember to release.

## How a release stays honest

Every pull request that changes a package needs a change file, and a check fails without one. The
release turns those files into version numbers and changelogs. The steps are in
[development.md](../../development.md).
