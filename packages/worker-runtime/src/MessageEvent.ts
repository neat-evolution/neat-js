export class CompatMessageEvent<T = unknown> {
  public readonly type = 'message'

  constructor(public readonly data: T) {}
}

export type WorkerMessageEvent<T = unknown> =
  | MessageEvent<T>
  | CompatMessageEvent<T>
