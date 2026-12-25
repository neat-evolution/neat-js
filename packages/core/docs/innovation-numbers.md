# Innovation numbers

How two networks agree on which structural mutation is the same change without talking to a central
registry. Back to [@neat-evolution/core](../README.md).

## The problem

When two networks are crossed or compared, NEAT has to know which of their genes are the same. It
gives every new link and node an innovation number for that. In the
[original method](https://doi.org/10.1162/106365602320169811) a counter hands out the numbers, and a
list of the changes made in the current generation makes sure that two networks with the same new
link get the same number.

A shared counter and list are in the way here. Mutation runs in several workers, which would have to
wait for each other, and the numbers would depend on which worker came first.

## What neat-js does

`CoreState` ([src/state/CoreState.ts](../src/state/CoreState.ts)) replaces the registry with
deterministic numeric hashes computed from the two endpoint `NodeKey` values. Simplified from the
real signatures (which also allow returning a `Promise`):

```ts
getSplitInnovation(from: NodeKey, to: NodeKey): NodeKey {
  const nodeId = splitInnovationNodeId(from, to)
  return toNodeKey(NodeType.Hidden, nodeId)
}

getConnectInnovation(from: NodeKey, to: NodeKey): InnovationKey {
  return toLinkKey(from, to)
}
```

- **Connecting two nodes** calls `toLinkKey(from, to)`
  ([src/link/linkRefToKey.ts](../src/link/linkRefToKey.ts)), which mixes both lane pairs into a
  53-bit numeric key.
- **Splitting a link** calls `splitInnovationNodeId(from, to)`
  ([src/state/hashInnovationKey.ts](../src/state/hashInnovationKey.ts)), which mixes both endpoint
  keys into a 32-bit unsigned node id, then packs it with `NodeType.Hidden` via `toNodeKey`.

Because the id is a pure function of `(from, to)`, any worker that adds or splits the same link
gets the exact same identifier with no coordination and no retained state.

## What differs from a counter

- **The same change always has the same id,** in every worker, generation and run. With a counter
  that holds within one generation.
- **The ids say nothing about age.** The original method uses the order to tell *disjoint* genes
  (inside the range of the other network) from *excess* genes (after it). `CoreGenome.crossover` and
  `CoreGenome.distance` treat all genes without a partner the same way, so nothing here needs the
  order.

## Trade-off: two changes can get the same id

A node id has 32 bits and a link key has 53, so two different changes can end up with the same one.
If the hash spreads evenly, a network with 1,000 hidden nodes has a chance of about 1 in 8,600 that
two of them share an id. This library accepts that for ids that are plain numbers and need no list.
If exact ids are ever needed, the next step is to store the two endpoints themselves.
