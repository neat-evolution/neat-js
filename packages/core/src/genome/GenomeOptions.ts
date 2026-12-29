export interface GenomeOptions {
  /** Allow 1-tick recurrent links (self-loops and back-edges). Defaults to `false`. */
  allowRecurrentLinks?: boolean | undefined
  [key: string]: unknown
}

export const defaultGenomeOptions: GenomeOptions = {}
