// Baut den Rahmen-Generator in eine einzige Datei: app/index.html öffnet sich ohne Server und ohne Internet,
// manifold (WASM) ist eingebettet. Braucht esbuild und manifold-3d (npm install in diesem Ordner).
//   node rahmen-generator/build.mjs

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import esbuild from 'esbuild'

const here = dirname(fileURLToPath(import.meta.url))
const wasm = await readFile(join(here, 'node_modules/manifold-3d/manifold.wasm'))

const common = { bundle: true, format: 'iife', minify: true, target: 'es2022', write: false, legalComments: 'none', logLevel: 'warning' }
const virtual = (name, contents) => ({
  name,
  setup(build) {
    build.onResolve({ filter: new RegExp(`^${name}$`) }, () => ({ path: name, namespace: name }))
    build.onLoad({ filter: /.*/, namespace: name }, () => ({ contents, loader: 'js' }))
  },
})
const workerBuild = await esbuild.build({
  ...common,
  entryPoints: [join(here, 'src/worker.mjs')],
  // manifold fragt in Node nach eingebauten Modulen; im Browser gibt es sie nicht.
  external: ['module', 'fs', 'path', 'url', 'node:*'],
  define: { 'import.meta.url': '"file:///manifold.js"' },
  plugins: [virtual('manifold-wasm', `export default ${JSON.stringify(wasm.toString('base64'))}`)],
})
const workerSource = workerBuild.outputFiles[0].text
const appBuild = await esbuild.build({
  ...common,
  entryPoints: [join(here, 'src/app.mjs')],
  plugins: [virtual('worker-source', `export default ${JSON.stringify(workerSource)}`)],
})
// Ein schließendes Script-Tag im Code würde das Script zu früh beenden.
const appSource = appBuild.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
const page = (await readFile(join(here, 'src/page.html'), 'utf8')).replace('/*APP*/', () => appSource)
await mkdir(join(here, 'app'), { recursive: true })
const head = page.slice(0, page.indexOf('<div class="app">'))
const body = page.slice(page.indexOf('<div class="app">'))
await writeFile(join(here, 'app/index.html'), `<!doctype html>\n<html lang="de">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<meta name="description" content="Bilderrahmen für jeden 3D-Drucker entwerfen: Profil, Muster, Schrift – in Teilen, die aufs Bett passen.">\n<style>body{margin:0}[hidden]{display:none!important}</style>\n${head}</head>\n<body>\n${body}</body>\n</html>\n`)
console.log(`app/index.html ${(page.length / 1024).toFixed(0)} KB (Worker ${(workerSource.length / 1024).toFixed(0)} KB)`)
