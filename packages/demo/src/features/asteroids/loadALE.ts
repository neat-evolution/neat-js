import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import aleModuleFactory, {
  type ALEInterface,
  type ALEModule,
} from '@farama/ale-wasm'

let modulePromise: Promise<ALEModule> | undefined

type CreateALEModule = (options?: object) => Promise<ALEModule>

export function loadALEModule(): Promise<ALEModule> {
  if (modulePromise != null) return modulePromise
  const createALEModule = aleModuleFactory as unknown as CreateALEModule
  modulePromise = createQuietALEModule(createALEModule)
  return modulePromise
}

async function createQuietALEModule(
  createALEModule: CreateALEModule
): Promise<ALEModule> {
  const warn = console.warn
  console.warn = () => {}
  try {
    return await createALEModule({
      locateFile: (file: string) => join(resolveALEPackageDirectory(), file),
      print: () => {},
      printErr: () => {},
    })
  } finally {
    console.warn = warn
  }
}

function resolveALEPackageDirectory(): string {
  const require = createRequire(import.meta.url)
  return dirname(require.resolve('@farama/ale-wasm/package.json'))
}

export function disposeALE(ale: ALEInterface): void {
  const disposable = ale as ALEInterface & { delete?: () => void }
  disposable.delete?.()
}
