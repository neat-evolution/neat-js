import type { Reproducer } from './Reproducer.ts'

export type ReproducerFactory<P> = (population: P) => Reproducer
