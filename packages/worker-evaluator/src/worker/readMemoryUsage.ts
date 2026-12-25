export interface WorkerMemoryUsage {
  rss: number
  heapUsed: number
}

/** Memory of the current process, or zeros where it cannot be read, such as in a browser. */
export const readMemoryUsage = (): WorkerMemoryUsage => {
  if (
    typeof process === 'undefined' ||
    typeof process.memoryUsage !== 'function'
  ) {
    return { rss: 0, heapUsed: 0 }
  }
  const { rss, heapUsed } = process.memoryUsage()
  return { rss, heapUsed }
}
