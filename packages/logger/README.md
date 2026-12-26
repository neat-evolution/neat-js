# @neat-evolution/logger

Provides named console log channels that can be muted or redirected per channel.

Nothing in this library uses it any more: `evolution-session` prints nothing, and hands each generation
to `onGeneration` instead. The package may go away
([the open decision](../../.devnotes/projects/01-package-organization/README.md#open-fold-the-five-thin-packages)).

## Install

```sh
npm install @neat-evolution/logger
```

Configure the `@neat-evolution` registry first; see [Install](../../README.md#install).

## API

- `createLogger(channel)` returns a `Logger` with `log`, `info`, `warn`, `error`, and `debug`.
  `error` is never muted.
- `muteChannel(channel)` takes a name, or a `prefix:*` wildcard that covers the prefix and
  everything below it. `unmuteChannel(channel)` takes back exactly what was muted: after muting
  `'neat:*'`, unmute `'neat:*'`.
- `muteAll()`, `unmuteAll()`, and `isMuted(channel)` control global muting. Test runs
  (`NODE_ENV=test`, `VITEST=true`, `JEST_WORKER_ID`) mute at import; use `unmuteAll()` to override,
  since `unmuteChannel` does not.
- `setEngine(engine)`, `setChannelEngine(channel, engine)`, and `resolveEngine(channel)` redirect
  output from `console`. Engines inherit by prefix without `*`.

```ts
import { createLogger, muteChannel } from '@neat-evolution/logger'

const log = createLogger('neat:demo')
log.log('hello') // prints: hello
muteChannel('neat:*')
log.log('muted') // nothing
log.error('error passes') // prints: error passes
```

State is global to the thread. Use [`telemetry`](../telemetry/README.md) for metrics.

## License

MIT. See [LICENSE](../../LICENSE).
