# @neat-evolution/logger

Provides named console log channels that can be muted or redirected per channel.

Only `@neat-evolution/evolution` imports this package. It writes stop messages to `neat:evolution`
(regardless of `logInterval`) and progress output to `neat:evolution:tui` when `logInterval > 0`.
`evolution-session` does not use it. Install this package only if you need to mute or redirect
`evolve()` output.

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
