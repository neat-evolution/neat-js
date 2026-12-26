/**
 * Collects the links that the searches find, and orders the steps of the network. The numbers of the
 * nodes start at 0 and have few gaps, so arrays hold everything that is known about them.
 */
export class LinkCollector {
  private readonly from: number[] = []
  private readonly to: number[] = []
  private readonly weights: number[] = []

  /** Adds a link. The caller makes sure that there is one per pair of nodes, and never a circle. */
  add(from: number, to: number, weight: number): void {
    this.from.push(from)
    this.to.push(to)
    this.weights.push(weight)
  }

  /** Keeps the links that are on a way from an input to an output. */
  connect(inputs: Iterable<number>, outputs: Iterable<number>): LinkOrder {
    const { from, to, weights } = this
    const ends = [...inputs]
    const goals = [...outputs]
    let size = 0
    for (const node of ends) size = Math.max(size, node + 1)
    for (const node of goals) size = Math.max(size, node + 1)
    for (let link = 0; link < from.length; link++) {
      size = Math.max(
        size,
        (from[link] as number) + 1,
        (to[link] as number) + 1
      )
    }
    const outgoing = groupLinks(from, size)
    const incoming = groupLinks(to, size)

    // Forward from the inputs, then back from the outputs.
    const isReached = new Uint8Array(size)
    const isFed = new Uint8Array(size)
    for (const node of ends) isReached[node] = 1
    while (ends.length > 0) {
      const node = ends.pop() as number
      const end = outgoing.start[node + 1] as number
      for (let i = outgoing.start[node] as number; i < end; i++) {
        const target = to[outgoing.links[i] as number] as number
        isFed[target] = 1
        if (isReached[target] === 1) continue
        isReached[target] = 1
        ends.push(target)
      }
    }
    const isUseful = new Uint8Array(size)
    for (const node of goals) isUseful[node] = 1
    while (goals.length > 0) {
      const node = goals.pop() as number
      const end = incoming.start[node + 1] as number
      for (let i = incoming.start[node] as number; i < end; i++) {
        const source = from[incoming.links[i] as number] as number
        if (isUseful[source] === 1) continue
        isUseful[source] = 1
        goals.push(source)
      }
    }

    // Count what each node waits for.
    const waitsFor = new Int32Array(size)
    const isSource = new Uint8Array(size)
    const isKnown = new Uint8Array(size)
    const sources: number[] = []
    for (let link = 0; link < from.length; link++) {
      const source = from[link] as number
      const target = to[link] as number
      if (isKnown[source] === 0) {
        isKnown[source] = 1
        sources.push(source)
      }
      if (isReached[source] === 0 || isUseful[target] === 0) continue
      waitsFor[target] = (waitsFor[target] as number) + 1
      isSource[source] = 1
    }

    // A node comes after all nodes that it reads, and its links right behind it.
    const steps: number[] = []
    const ready = sources.filter(
      (node) => isSource[node] === 1 && waitsFor[node] === 0
    )
    while (ready.length > 0) {
      const node = ready.pop() as number
      steps.push(~node)
      if (isSource[node] === 0) continue
      const end = outgoing.start[node + 1] as number
      for (let i = outgoing.start[node] as number; i < end; i++) {
        const link = outgoing.links[i] as number
        const target = to[link] as number
        if (isUseful[target] === 0) continue
        steps.push(link)
        const left = (waitsFor[target] as number) - 1
        waitsFor[target] = left
        if (left === 0) ready.push(target)
      }
    }

    return {
      isRemoved: (node) =>
        node < size &&
        (isReached[node] === 0
          ? outgoing.start[node] !== outgoing.start[node + 1]
          : isUseful[node] === 0 && isFed[node] === 1),
      forEachStep: (onNode, onLink) => {
        for (const step of steps) {
          if (step < 0) onNode(~step)
          else
            onLink(
              from[step] as number,
              to[step] as number,
              weights[step] as number
            )
        }
      },
    }
  }
}

export interface LinkOrder {
  /** Whether a node lost all its links, because it is on no way from an input to an output. */
  isRemoved(node: number): boolean
  /** Goes through the nodes and links in the order in which the network calculates them. */
  forEachStep(
    onNode: (node: number) => void,
    onLink: (from: number, to: number, weight: number) => void
  ): void
}

/** The links of node `n` are `links[start[n]]` up to `links[start[n + 1]]`, in the order they came. */
function groupLinks(
  nodes: number[],
  size: number
): { start: Int32Array; links: Int32Array } {
  const start = new Int32Array(size + 1)
  for (const node of nodes) start[node + 1] = (start[node + 1] as number) + 1
  for (let i = 0; i < size; i++) {
    start[i + 1] = (start[i + 1] as number) + (start[i] as number)
  }
  const next = start.slice()
  const links = new Int32Array(nodes.length)
  for (const [link, node] of nodes.entries()) {
    const at = next[node] as number
    links[at] = link
    next[node] = at + 1
  }
  return { start, links }
}
