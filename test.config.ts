/**
 * Node flags for tests whose worker threads load TypeScript.
 *
 * Node strips types with WebAssembly. After 1,000 calls from there to JavaScript, V8 swaps in faster
 * code for such calls. When several worker threads start and stop, that swap can crash the whole
 * process, with "Check failed: end > addr" (https://github.com/nodejs/node/issues/66366) or, on Apple
 * silicon, with an illegal instruction. Node 26 does the latter too. With this limit the swap never
 * comes.
 */
export const workerTestFlags = ['--wasm-wrapper-tiering-budget=1000000000']
