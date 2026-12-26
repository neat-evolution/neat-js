# @neat-evolution/worker-reproducer

Breeds the next generation with mutation running in workers.

An app does not install this package. [`evolution-session`](../evolution-session/README.md) sets
up both sides for you. See
[`packages/evolution-session/src/startWorker.ts`](../evolution-session/src/startWorker.ts) and
[`packages/evolution-session/src/EvolutionSession.ts`](../evolution-session/src/EvolutionSession.ts)
for the real wiring.

## How it works

- **Deterministic offspring.** Parents are chosen and crossed on the main thread in a fixed order,
  and elites are copied there too. Each child gets its own seed (`rng.derive('offspring:i')`), and
  only mutation runs in workers. That produces the same offspring for any worker count.
- **Paging.** `mutationPageSize` defaults to `chooseWorkerPageSize`.
- **DES-HyperNEAT state.** Most algorithms keep no shared state between genomes. DES-HyperNEAT keeps
  a CPPN state for each node and link on the main thread; when `algorithm.enableCustomState` is
  true, workers send `requestSetCPPNStateRedirect` back to record clones.
- **Ownership.** Whoever creates the [`Dispatcher`](../worker-runtime/README.md) closes it. The
  same dispatcher can be shared with [`worker-evaluator`](../worker-evaluator/README.md).

Order-dependent random choices stay on one thread and each mutation has its own seed so results
never depend on worker timing.

## License

MIT. See [LICENSE](../../LICENSE).
