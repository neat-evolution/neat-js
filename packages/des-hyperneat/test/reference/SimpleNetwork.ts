/** What a node adds to its links, and what it makes of the sum. */
export interface SimpleNode {
  bias: number
  activate: (sum: number) => number
}

/**
 * A network that asks each output what it reads, and so on back to the inputs. It is slow, but short
 * enough to see that it is right. The nodes have names.
 */
export class SimpleNetwork {
  private readonly links = new Map<string, Array<[from: string, number]>>()
  private readonly nodeAt: (name: string) => SimpleNode

  constructor(nodeAt: (name: string) => SimpleNode) {
    this.nodeAt = nodeAt
  }

  add(from: string, to: string, weight: number): void {
    const links = this.links.get(to) ?? []
    if (links.some(([other]) => other === from)) {
      throw new Error(`Two links from ${from} to ${to}`)
    }
    this.links.set(to, [...links, [from, weight]])
  }

  run(inputs: Map<string, number>, outputs: string[]): number[] {
    const known = new Map<string, number | undefined>(inputs)
    // A node that no input leads to is not a part of the network.
    const read = (name: string): number | undefined => {
      if (known.has(name)) return known.get(name)
      const node = this.nodeAt(name)
      let sum: number | undefined
      for (const [from, weight] of this.links.get(name) ?? []) {
        const value = read(from)
        if (value !== undefined) sum = (sum ?? node.bias) + value * weight
      }
      const value = sum === undefined ? undefined : node.activate(sum)
      known.set(name, value)
      return value
    }
    return outputs.map((name) => read(name) ?? 0)
  }
}
