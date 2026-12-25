import type { Environment } from './Environment.ts'

export type EnvironmentFactory<EFO> = (options: EFO) => Environment<EFO>
