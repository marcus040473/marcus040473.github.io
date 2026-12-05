// Rahmen-Generator: der Kern auf einem Worker, damit die Seite beim Rechnen nicht hängt. manifold kommt als
// eingebettete WASM-Datei mit (keine Netzverbindung nötig). Gibt es keinen Worker, ruft die Seite dieselbe
// Funktion (globalThis.rahmenHandle) direkt auf.

import Module from 'manifold-3d'
import wasmBase64 from 'manifold-wasm'
import { makeHandle } from './jobs.mjs'

let ready = null
function manifold() {
  if (!ready) {
    ready = (async () => {
      const binary = Uint8Array.from(atob(wasmBase64), (c) => c.charCodeAt(0))
      const wasm = await Module({ wasmBinary: binary })
      wasm.setup()
      return wasm
    })()
  }
  return ready
}

export const handle = makeHandle(manifold)

globalThis.rahmenHandle = handle

if (typeof self !== 'undefined' && typeof window === 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = async (event) => {
    try {
      const { result, transfer } = await handle(event.data)
      self.postMessage(result, transfer)
    } catch (error) {
      self.postMessage({ id: event.data?.id, type: 'error', error: String(error?.message ?? error) })
    }
  }
}
