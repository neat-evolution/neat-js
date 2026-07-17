export interface GenomeFactoryOptions<HND = unknown, LD = unknown> {
  /** Monotonic inherited-parameter revision. Fresh genomes default to zero. */
  revision?: number
  hiddenNodes: HND[]
  links: LD[]
}
