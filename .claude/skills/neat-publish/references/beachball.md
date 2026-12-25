# Beachball Reference

Beachball manages versioning and publishing for the neat-js monorepo. Change files declare intent to release packages at specific semver bumps.

## Change File Format

Beachball creates one JSON file per change in `change/`, named after the package:

```
change/@neat-evolution-package-name-<uuid>.json
```

Each file contains:

```json
{
  "type": "patch",
  "comment": "Description of what changed",
  "packageName": "@neat-evolution/package-name",
  "email": "not-known",
  "dependentChangeType": "patch"
}
```

## Creating Change Files

```bash
# Interactive (prompts for package, type, message)
yarn beachball change --no-commit

# Non-interactive (for automation)
yarn beachball change --no-commit --package @neat-evolution/foo --type patch --message "fix something"
```

### Bump Types

| Type    | When to Use                        |
| ------- | ---------------------------------- |
| `patch` | Bug fixes, small improvements      |
| `minor` | New features (backwards compatible)|
| `major` | Breaking changes, from 1.0.0 on    |

Every package is still 0.x. Use `minor` for a breaking change and start the comment with
`BREAKING:`.

## When to Add Change Files

**Add change file:**
- New features
- Bug fixes
- Breaking changes
- Public API changes

**Skip change file:**
- Refactoring (no behavior change)
- Documentation updates
- Test additions
- DevDependency updates
- Internal tooling changes

`beachball check` asks for a change file for every changed package, these included. Use type
`none` when nothing should be published:

```bash
yarn beachball change --no-commit --package @neat-evolution/foo --type none --message "update tests"
```

## Checking Change Files

```bash
yarn check:beachball        # fetches main first; CI runs this
yarn check:beachball:local  # compares with the local origin/main
```

## How the Release Workflow Uses Change Files

Unlike changesets, beachball publishes directly (no "Version Packages" PR):

1. **PR merged to main** -> nothing is published yet
2. **Release workflow started by hand** (`gh workflow run release.yml`)
3. **`beachball publish` runs** -> bumps versions, updates CHANGELOGs, publishes to registry, commits version bump
4. **Done** - the `chore: publish [skip ci]` commit appears on main

## Release Workflow

The Release workflow (`.github/workflows/release.yml`) runs only when it is started by hand on `main`:
- Builds all packages
- Runs `beachball publish` with `--message "chore: publish [skip ci]"`
- Publishes to GitHub Package Registry (`npm.pkg.github.com`)
- Updates `yarn.lock` if needed

## Beachball Config

`beachball.config.cjs`:
```js
module.exports = {
  branch: 'origin/main',
  registry: 'https://npm.pkg.github.com',
}
```
