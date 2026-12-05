// Rahmen-Generator: die Aufträge an den Kern (bauen, Dateien schreiben), unabhängig davon, woher manifold kommt.
// Der Worker gibt die eingebettete WASM-Datei hinein, die Tests die aus node_modules.

import { buildFrame } from './engine.mjs'
import { instructions, placedPositions, to3mf, toBinaryStl, zip } from './export.mjs'

const COLORS = { frame: '#9A6A3E', clip: '#9A6A3E', backer: '#9A6A3E', foot: '#9A6A3E', mat: '#F2EEE6' }

function slim(part) {
  return {
    kind: part.kind, name: part.name, positions: part.positions, indices: part.indices, place: part.place ?? null,
    explode: part.explode ?? [0, 0], volume: part.volume ?? 0, printed: part.printed ?? 0,
  }
}

const safeName = (s) => s.replace(/[^\p{L}\p{N} _-]+/gu, '').replace(/\s+/g, '-')

export function makeHandle(getWasm) {
  return async function handle(message) {
  const wasm = await getWasm()
  if (message.type === 'build') {
    const result = buildFrame(wasm, message.params, { quality: message.quality })
    const parts = result.parts.map(slim)
    const viewParts = (result.viewParts || []).map(slim)
    const transfer = []
    for (const part of [...parts, ...viewParts]) transfer.push(part.positions.buffer, part.indices.buffer)
    return {
      result: { id: message.id, type: 'build', parts, viewParts, plates: result.plates, bed: result.bed, stats: result.stats, notes: result.notes, error: result.error, dims: result.dims },
      transfer,
    }
  }
  if (message.type === 'export') {
    const result = buildFrame(wasm, message.params, { quality: message.params.quality || 'standard' })
    if (result.error) return { result: { id: message.id, type: 'error', error: result.error }, transfer: [] }
    const colors = { ...COLORS, ...(message.colors || {}) }
    const color = (part) => colors[part.kind] || colors.frame
    const name = message.name || 'Rahmen'
    const files = []
    const plateFilter = message.plate ?? null
    if (message.format === 'plates') {
      for (let k = 0; k < result.plates; k++) {
        if (plateFilter !== null && plateFilter !== k) continue
        const objects = result.parts.filter((x) => x.place.plate === k).map((x) => ({ name: x.name, positions: placedPositions(x), indices: x.indices, color: color(x) }))
        files.push({ name: `${name}-Platte-${k + 1}.3mf`, bytes: await to3mf(objects, `${name} – Platte ${k + 1}`) })
      }
    } else if (message.format === 'all') {
      const gap = result.bed.w + 30
      const objects = result.parts.map((x) => ({ name: x.name, positions: placedPositions(x, x.place.plate * gap), indices: x.indices, color: color(x) }))
      files.push({ name: `${name}.3mf`, bytes: await to3mf(objects, name) })
    } else {
      for (const x of result.parts) files.push({ name: `${name}-${safeName(x.name)}.stl`, bytes: toBinaryStl(placedPositions(x), x.indices, x.name) })
    }
    const text = new TextEncoder()
    let bytes, fileName
    if (files.length === 1 && message.single) {
      bytes = files[0].bytes
      fileName = files[0].name
    } else {
      files.push({ name: 'Anleitung.txt', bytes: text.encode(instructions(result, colors)) })
      files.push({ name: 'Einstellungen.json', bytes: text.encode(JSON.stringify({ ...result.params, image: null, textMap: null }, null, 2)) })
      bytes = await zip(files)
      fileName = `${name}.zip`
    }
    return { result: { id: message.id, type: 'export', bytes, fileName, triangles: result.stats.triangles }, transfer: [bytes.buffer] }
  }
  return { result: { id: message.id, type: 'error', error: 'unbekannt' }, transfer: [] }
}
}
