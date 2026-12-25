import os from 'node:os'

export const hardwareConcurrency = Math.max(1, os.availableParallelism())
