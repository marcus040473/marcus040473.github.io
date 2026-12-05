// Für Tests in Node: dieselben Aufträge wie im Worker, mit manifold aus node_modules.
import Module from 'manifold-3d'
import { makeHandle } from './jobs.mjs'

let ready = null
export const handle = makeHandle(() => {
  if (!ready) ready = Module().then((wasm) => { wasm.setup(); return wasm })
  return ready
})
