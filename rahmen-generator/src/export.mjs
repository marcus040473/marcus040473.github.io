// Rahmen-Generator: Dateien für den Slicer. 3MF mit einem Objekt je Teil (Name und Farbe), je Druckplatte
// eine Datei oder alle zusammen; STL je Teil; dazu eine Anleitung als Text. ZIP und 3MF komprimiert, wo der
// Browser es kann (CompressionStream).

import { placePoint } from './engine.mjs'

let crcTable = null
function crc32(bytes) {
  if (!crcTable) {
    crcTable = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      crcTable[n] = c >>> 0
    }
  }
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return ~c >>> 0
}

async function deflate(bytes) {
  if (typeof CompressionStream === 'undefined') return null
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** Ein ZIP aus [{ name, bytes }]. */
export async function zip(files) {
  const encoder = new TextEncoder()
  const parts = [], central = []
  let offset = 0
  for (const file of files) {
    const name = encoder.encode(file.name)
    const packed = await deflate(file.bytes)
    const data = packed && packed.length < file.bytes.length ? packed : file.bytes
    const method = data === file.bytes ? 0 : 8
    const crc = crc32(file.bytes)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); local.setUint16(8, method, true)
    local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, file.bytes.length, true)
    local.setUint16(26, name.length, true)
    const entry = new DataView(new ArrayBuffer(46))
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); entry.setUint16(6, 20, true); entry.setUint16(8, 0x0800, true); entry.setUint16(10, method, true)
    entry.setUint32(16, crc, true); entry.setUint32(20, data.length, true); entry.setUint32(24, file.bytes.length, true)
    entry.setUint16(28, name.length, true); entry.setUint32(42, offset, true)
    parts.push(new Uint8Array(local.buffer), name, data)
    central.push(new Uint8Array(entry.buffer), name)
    offset += 30 + name.length + data.length
  }
  const size = central.reduce((sum, part) => sum + part.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true)
  end.setUint32(12, size, true); end.setUint32(16, offset, true)
  const all = [...parts, ...central, new Uint8Array(end.buffer)]
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of all) { out.set(part, at); at += part.length }
  return out
}

/** Die Punkte eines Teils so, wie es auf seiner Platte liegt; dx verschiebt zusätzlich (mehrere Platten in einer Datei). */
export function placedPositions(part, dx = 0) {
  const P = part.positions
  const out = new Float32Array(P.length)
  for (let i = 0; i < P.length; i += 3) {
    const [x, y, z] = placePoint(part.place, P[i], P[i + 1], P[i + 2])
    out[i] = x + dx; out[i + 1] = y; out[i + 2] = z
  }
  return out
}

/** Binäres STL. */
export function toBinaryStl(positions, indices, name = 'Rahmen') {
  const count = indices.length / 3
  const bytes = new Uint8Array(84 + count * 50)
  const view = new DataView(bytes.buffer)
  const header = `Rahmen-Generator: ${name}`.slice(0, 79)
  for (let i = 0; i < header.length; i++) bytes[i] = header.charCodeAt(i) & 0x7f
  view.setUint32(80, count, true)
  let o = 84
  const P = positions
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2]
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const len = Math.hypot(nx, ny, nz) || 1
    view.setFloat32(o, nx / len, true); view.setFloat32(o + 4, ny / len, true); view.setFloat32(o + 8, nz / len, true)
    for (const [k, v] of [[12, a], [24, b], [36, c]]) {
      view.setFloat32(o + k, P[v], true); view.setFloat32(o + k + 4, P[v + 1], true); view.setFloat32(o + k + 8, P[v + 2], true)
    }
    o += 50
  }
  return bytes
}

const escapeXml = (s) => String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c])

/**
 * 3MF mit mehreren Objekten. objects: [{ name, positions, indices, color: '#rrggbb' }]. Jedes Objekt bekommt
 * seine Farbe als Grundmaterial, so landet zum Beispiel das Passepartout im Slicer gleich in einer zweiten Farbe.
 */
export async function to3mf(objects, title = 'Rahmen') {
  const encoder = new TextEncoder()
  const chunks = []
  const colors = [...new Set(objects.map((o) => (o.color || '#b08050').toUpperCase()))]
  let text = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="de-DE" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n<metadata name="Title">${escapeXml(title)}</metadata>\n<metadata name="Application">Rahmen-Generator</metadata>\n<resources>\n<basematerials id="1">\n`
  for (const c of colors) text += `<base name="${escapeXml(c)}" displaycolor="${c}FF"/>\n`
  text += '</basematerials>\n'
  const flush = () => { chunks.push(encoder.encode(text)); text = '' }
  const number = (v) => (Math.round(v * 10000) / 10000).toString()
  objects.forEach((object, k) => {
    const id = k + 2
    const pindex = colors.indexOf((object.color || '#b08050').toUpperCase())
    text += `<object id="${id}" name="${escapeXml(object.name)}" type="model" pid="1" pindex="${pindex}">\n<mesh>\n<vertices>\n`
    const P = object.positions
    for (let v = 0; v < P.length; v += 3) {
      text += `<vertex x="${number(P[v])}" y="${number(P[v + 1])}" z="${number(P[v + 2])}"/>\n`
      if (text.length > 1 << 20) flush()
    }
    text += '</vertices>\n<triangles>\n'
    const I = object.indices
    for (let t = 0; t < I.length; t += 3) {
      text += `<triangle v1="${I[t]}" v2="${I[t + 1]}" v3="${I[t + 2]}"/>\n`
      if (text.length > 1 << 20) flush()
    }
    text += '</triangles>\n</mesh>\n</object>\n'
  })
  text += '</resources>\n<build>\n'
  objects.forEach((_, k) => { text += `<item objectid="${k + 2}"/>\n` })
  text += '</build>\n</model>\n'
  flush()
  const model = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0))
  let at = 0
  for (const chunk of chunks) { model.set(chunk, at); at += chunk.length }
  return zip([
    { name: '[Content_Types].xml', bytes: encoder.encode('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>') },
    { name: '_rels/.rels', bytes: encoder.encode('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>') },
    { name: '3D/3dmodel.model', bytes: model },
  ])
}

const fmt = (v, d = 0) => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d })

/** Die Anleitung: Maße, Teile je Platte, was man sonst braucht, wie man zusammenbaut. */
export function instructions(result, colors) {
  const { stats: s, params: p, dims } = result
  const lines = []
  lines.push('RAHMEN-GENERATOR – Anleitung', '')
  lines.push(`Bild (im Falz): ${fmt(p.artW)} × ${fmt(p.artH)} mm${p.mat ? ` (Foto; mit Passepartout ${fmt(p.matBorder)} mm)` : ''}`)
  lines.push(`Sichtausschnitt: ${fmt(s.sightW, 1)} × ${fmt(s.sightH, 1)} mm`)
  lines.push(`Außenmaß: ${fmt(s.outerW, 1)} × ${fmt(s.outerH, 1)} mm, Tiefe ${fmt(s.depth, 1)} mm, Falztiefe ${fmt(s.rabbet, 1)} mm`)
  lines.push(`Drucker: ${p.printer.replace('|', ' ')} (${fmt(p.bedW)} × ${fmt(p.bedD)} mm), Spiel ${fmt(p.play, 2)} mm`)
  lines.push(`Filament ca. ${fmt(s.grams)} g, Druckzeit ca. ${fmt(s.hours, 1)} h (Schätzung)`, '')
  lines.push('DRUCKPLATTEN')
  for (let k = 0; k < result.plates; k++) {
    const names = result.parts.filter((x) => x.place?.plate === k).map((x) => x.name)
    lines.push(`  Platte ${k + 1}: ${names.join(', ')}`)
  }
  lines.push('', 'DRUCKEN')
  lines.push('  - Leisten mit der Rückseite auf dem Bett, so wie sie in der Datei liegen. Keine Stützen nötig.')
  lines.push('  - 3 Wände, 15–20 % Füllung. Für feine Muster eine Schichthöhe von 0,12–0,16 mm.')
  if (colors?.mat && p.mat && p.matPrint) lines.push('  - Das Passepartout hat in der 3MF eine eigene Farbe; im Slicer das passende Filament zuweisen.')
  lines.push('', 'ZUSAMMENBAUEN')
  const frames = result.parts.filter((x) => x.kind === 'frame').length
  if (frames > 1) {
    lines.push(`  1. Die ${frames} Leisten nach den Nummern auf der Rückseite hinlegen (1, 2, 3 …), Sichtseite nach unten.`)
    if (s.connector === 'schwalbe') lines.push(`  2. Jeden Zapfen von hinten in die Nut des nächsten Teils drücken${p.tenonTaper ? ', bis er bündig sitzt; er ist leicht konisch und klemmt zum Schluss' : ''}. Für dauerhaft einen Tropfen Sekundenkleber.`)
    else if (s.connector === 'stifte') lines.push('  2. Filament-Stücke (1,75 mm) in die Löcher stecken und die Teile zusammenschieben; etwas Kleber hält sie fest.')
    else lines.push('  2. Die Schnittflächen verkleben (Sekundenkleber oder 2K-Kleber), dabei flach auf einer Platte ausrichten.')
  } else lines.push('  1. Der Rahmen ist ein Stück.')
  lines.push(`  ${frames > 1 ? 3 : 2}. Glas bzw. Folie, ${p.mat ? 'Passepartout, ' : ''}Bild und Rückwand von hinten in den Falz legen.`)
  if (p.clips) lines.push(`  ${frames > 1 ? 4 : 3}. Die Riegel seitlich in die Taschen der Falzwand schieben; sie halten die Rückwand.`)
  if (p.hangers) lines.push('  Aufhängen: Schlüsselloch über einen Schraubenkopf (bis 8 mm) setzen und den Rahmen nach unten ziehen.')
  if (p.feet) lines.push('  Aufstellen: Den unteren Rand in die Schlitze der beiden Standfüße stellen.')
  if (p.stand && p.backerPrint) lines.push('  Aufsteller: Die Zunge der Stütze bis zum Anschlag in die Tasche des Halters auf der Rückwand stecken. Der Fuß der Stütze zeigt nach unten.')
  lines.push('', 'HINWEISE')
  for (const n of result.notes) lines.push(`  - ${n.text}`)
  lines.push('', 'Erstellt mit dem Rahmen-Generator (AGPL-3.0).')
  return lines.join('\n')
}
