import type { Dispatcher } from '../Dispatcher.js'

export {
  bindActionCreators,
  bindMessageCreators,
  createAction,
  createActions,
  createMessage,
  createMessages,
  isFSA,
  isWorkerAction,
  isWorkerMessage,
} from '@neat-evolution/worker-runtime'

export const addTypedMessageHandler = (
  dispatcher: Dispatcher,
  type: string,
  handler: Parameters<Dispatcher['addMessageHandler']>[1]
) => {
  dispatcher.addMessageHandler(type, handler)
}
