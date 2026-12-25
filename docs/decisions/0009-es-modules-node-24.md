# 0009: ES modules only, for Node 24

- Status: decided
- Date: 2026-12-25

**Decision:** packages publish ES modules and nothing else, and ask for Node 24 or newer
(`engines.node: >=24`). There is no CommonJS build, and nothing here supports an older Node or an
older API of this library.

## Why

- Every app that uses the packages has one owner, and all of them run Node 24 with ES modules.
- The CommonJS build was half of every package. It had its own types, its own checks, and a patch for
  the import helper that the bundler writes.
- Two builds can end up in one program. It then has two copies of each class.

## What it costs

- A CommonJS program can still load the packages, because `require()` accepts ES modules in Node 24.
  That is a feature of Node, and nothing here tests it.
- Moving to the next Node version line is one breaking release for all packages.
