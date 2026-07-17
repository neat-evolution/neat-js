export const DEFAULT_TARGET_PAGES_PER_WORKER = 2
export const DEFAULT_MAX_WORKER_PAGE_SIZE = 16

export interface WorkerPageSizingOptions {
  targetPagesPerWorker?: number
  maxPageSize?: number
}

export function chooseWorkerPageSize(
  itemCount: number,
  workerCount: number,
  options: WorkerPageSizingOptions = {}
): number {
  if (!Number.isInteger(itemCount) || itemCount < 0) {
    throw new RangeError('itemCount must be a non-negative integer')
  }
  if (!Number.isInteger(workerCount) || workerCount <= 0) {
    throw new RangeError('workerCount must be a positive integer')
  }
  const targetPagesPerWorker =
    options.targetPagesPerWorker ?? DEFAULT_TARGET_PAGES_PER_WORKER
  const maxPageSize = options.maxPageSize ?? DEFAULT_MAX_WORKER_PAGE_SIZE
  if (!Number.isInteger(targetPagesPerWorker) || targetPagesPerWorker <= 0) {
    throw new RangeError('targetPagesPerWorker must be a positive integer')
  }
  if (!Number.isInteger(maxPageSize) || maxPageSize <= 0) {
    throw new RangeError('maxPageSize must be a positive integer')
  }
  if (itemCount === 0) return 1

  const targetPageCount = Math.min(
    itemCount,
    workerCount * targetPagesPerWorker
  )
  return Math.min(maxPageSize, Math.ceil(itemCount / targetPageCount))
}

export function createWorkerPages<T>(
  items: readonly T[],
  pageSize: number
): T[][] {
  if (!Number.isInteger(pageSize) || pageSize <= 0) {
    throw new RangeError('pageSize must be a positive integer')
  }
  const pages: T[][] = []
  for (let index = 0; index < items.length; index += pageSize) {
    pages.push(items.slice(index, index + pageSize))
  }
  return pages
}
