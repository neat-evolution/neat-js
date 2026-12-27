# Track: session

**Purpose:** let an app run an evolution with little code, in Node or a browser. **Status:** active.

## Scope

Everything between an app and one finished run: `evolution-session`, `evolution`, `evaluator`,
`evaluation-schedule`, `evaluation-runtime`, `environment`, `dataset-environment`, the worker packages
(`worker-runtime`, `worker-evaluator`, `worker-reproducer`), `telemetry` and `logger`.

Not here: what the algorithms do to a genome. That is [algorithms](algorithms.md).

Read first: [the package map](../../docs/package-map.md), and the decisions on
[worker runtime](../../docs/decisions/0003-worker-runtime.md),
[evaluation schedules](../../docs/decisions/0004-evaluation-schedules.md),
[telemetry](../../docs/decisions/0005-telemetry.md) and
[sessions](../../docs/decisions/0008-sessions-take-objects.md).

## Now

- Nothing in progress. A session is the one way to run an evolution since 2026-12-25
  ([261225-session-one-way-to-run](../tickets/closed/261225-session-one-way-to-run.md)).
- Trainings in Node need about half the memory since 2026-12-26, with one option for each worker
  ([261226-session-node-memory](../tickets/closed/261226-session-node-memory.md)).
- Several sessions can share workers since 2026-12-25
  ([261225-session-shared-workers](../tickets/closed/261225-session-shared-workers.md)).
- `evolution-session` was rebuilt on 2026-12-25
  ([261225-session-simple-session](../tickets/closed/261225-session-simple-session.md)), and goes out
  with the next release.

## Backlog

- `evaluation-schedule` without `worker-runtime`
  ([261225-session-schedule-page-size](../tickets/open/261225-session-schedule-page-size.md)).
- Make the code smaller ([01-package-organization](../projects/01-package-organization/README.md) has
  the reasons and the order): one set of task methods
  ([261225-session-task-interface](../tickets/open/261225-session-task-interface.md)), and the two worker
  packages as parts of the session
  ([261225-session-workers-inside](../tickets/open/261225-session-workers-inside.md)).
- Parked: send each network of a tournament to a worker only once
  ([261225-session-send-networks-once](../tickets/parked/261225-session-send-networks-once.md)).
