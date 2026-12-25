# Track: session

**Purpose:** let an app run an evolution with little code, in Node or a browser. **Status:** active.

## Scope

Everything between an app and one finished run: `evolution-session`, `evolution`, `evaluator`,
`evaluation-schedule`, `evaluation-runtime`, `environment`, `dataset-environment`, the worker packages
(`worker-runtime`, `worker-evaluator`, `worker-reproducer`), `telemetry` and `logger`.

Not here: what the algorithms do to a genome. That is [algorithms](algorithms.md).

Read first: [the package map](../../docs/package-map.md), and the decisions on
[worker runtime](../../docs/decisions/0003-worker-runtime.md),
[evaluation schedules](../../docs/decisions/0004-evaluation-schedules.md) and
[telemetry](../../docs/decisions/0005-telemetry.md).

## Now

- Next, and before the next release: make `evolution-session` simple to use in an app
  ([261225-session-simple-session](../tickets/open/261225-session-simple-session.md)).

## Backlog

- Tests for `worker-reproducer`
  ([261225-session-reproducer-tests](../tickets/open/261225-session-reproducer-tests.md)).
- `evaluation-schedule` without `worker-runtime`
  ([261225-session-schedule-page-size](../tickets/open/261225-session-schedule-page-size.md)).
