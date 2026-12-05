// Rahmen-Generator: aus den Einstellungen alle Teile. Die Leisten kommen aus dem Sweep; Zapfen, Taschen,
// Schlüssellöcher und Nummern rechnet manifold hinein. Dazu Rückwand, Passepartout, Riegel und Standfüße, und
// alles verteilt auf die Druckplatten. Jedes Teil hat seine Lage im fertigen Rahmen (positions) und eine
// Lage auf seiner Platte (place: drehen um z, dann verschieben).

import { BUILD, normalizeParams } from './params.mjs'
import { buildOutline, evalOutline, frameDims, offsetOutline, sideCenter } from './outline.mjs'
import { acrossSamples } from './profile.mjs'
import { edgeFunction, textureFunction } from './textures.mjs'
import { sweepMesh } from './sweep.mjs'
import { convexHull, fitAngles, isBlocked, piecesFromCuts, planCuts, rotatedBox } from './split.mjs'

/** Schrittweiten je Qualität: entlang, quer, in der Schrift (mm). */
export const STEPS = { vorschau: [1.2, 1.0, 0.45], standard: [0.5, 0.45, 0.25], fein: [0.3, 0.3, 0.18] }

const mod = (a, m) => ((a % m) + m) % m
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))

/** Matrix (Spalten) vom örtlichen System an der Stelle s in die Welt: x entlang, y nach innen, z nach vorn. */
function frameAt(outline, s) {
  const ev = evalOutline(outline, s, false)
  const [tx, ty] = ev.tangent, [nx, ny] = ev.normal
  const [ox, oy] = ev.point
  return [tx, ty, 0, 0, -nx, -ny, 0, 0, 0, 0, 1, 0, ox, oy, 0, 1]
}

/** Sieben-Segment-Ziffern als Rechtecke (x nach rechts, y nach oben), für eingravierte Teilenummern. */
const SEGMENTS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg']
function digitRects(text, height) {
  const w = height * 0.56, st = Math.max(0.9, height * 0.16), gap = height * 0.28
  const rects = []
  const total = text.length * w + (text.length - 1) * gap
  let x0 = -total / 2
  for (const ch of text) {
    const segs = SEGMENTS[Number(ch)] ?? ''
    const y0 = -height / 2, ym = 0, y1 = height / 2
    const box = (ax, ay, bx, by) => rects.push([x0 + ax, ay, x0 + bx, by])
    if (segs.includes('a')) box(0, y1 - st, w, y1)
    if (segs.includes('g')) box(0, ym - st / 2, w, ym + st / 2)
    if (segs.includes('d')) box(0, y0, w, y0 + st)
    if (segs.includes('f')) box(0, ym, st, y1)
    if (segs.includes('b')) box(w - st, ym, w, y1)
    if (segs.includes('e')) box(0, y0, st, ym)
    if (segs.includes('c')) box(w - st, y0, w, ym)
    x0 += w + gap
  }
  return rects
}

const rectPoly = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]

function stadium(x0, x1, y, r, segments = 16) {
  // Ein Langloch von x0 nach x1 (Mittelpunkte der Rundungen) mit Radius r, in der Höhe y.
  const pts = []
  for (let i = 0; i <= segments; i++) { const a = -Math.PI / 2 + (Math.PI * i) / segments; pts.push([x1 + r * Math.cos(a), y + r * Math.sin(a)]) }
  for (let i = 0; i <= segments; i++) { const a = Math.PI / 2 + (Math.PI * i) / segments; pts.push([x0 + r * Math.cos(a), y + r * Math.sin(a)]) }
  return pts
}

function circlePoly(cx, cy, r, segments = 32) {
  const pts = []
  for (let i = 0; i < segments; i++) { const a = (2 * Math.PI * i) / segments; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]) }
  return pts
}

/** Mesh aus manifold in einfache Felder. */
function meshArrays(m) {
  const mesh = m.getMesh()
  const np = mesh.numProp
  const vp = mesh.vertProperties
  const count = vp.length / np
  const positions = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) { positions[i * 3] = vp[i * np]; positions[i * 3 + 1] = vp[i * np + 1]; positions[i * 3 + 2] = vp[i * np + 2] }
  return { positions, indices: new Uint32Array(mesh.triVerts) }
}

/**
 * Baut alles. wasm: das geladene manifold-Modul. Liefert { params, dims, parts, viewParts, plates, bed, stats,
 * notes, error }.
 */
export function buildFrame(wasm, input, { quality = 'standard' } = {}) {
  const started = Date.now()
  const { Manifold, CrossSection, Mesh } = wasm
  const garbage = []
  const own = (x) => { garbage.push(x); return x }
  const notes = []
  const note = (level, text) => notes.push({ level, text })
  try {
    return build()
  } finally {
    for (const g of garbage) { try { g.delete() } catch { /* schon frei */ } }
  }

  function build() {
    const p = normalizeParams(input)
    const dims = frameDims(p)
    if (dims.sightW < 10 || dims.sightH < 10) {
      return { params: p, dims, parts: [], viewParts: [], plates: 0, notes, error: 'Das Bild ist für diese Überdeckung bzw. dieses Passepartout zu klein.' }
    }
    if (dims.heightRaised) note('info', `Die Höhe ist auf ${dims.height.toFixed(1)} mm gesetzt: Falz (${dims.rabbet.toFixed(1)} mm) und Lippe brauchen so viel.`)
    if (dims.faceWidened) note('info', `Die Leiste ist auf ${dims.faceWidth.toFixed(1)} mm verbreitert: Hinter dem Falz braucht es eine Wand.`)
    const outline = buildOutline(p, dims)
    const L = outline.length
    const play = p.play
    const [stepAlong, stepAcross, stepText] = STEPS[quality] ?? STEPS.standard

    // Bett
    let bedW = p.bedW, bedD = p.bedD
    if (p.bedRound) { bedW = bedD = Math.floor(p.bedW / Math.SQRT2) }
    const bed = { w: bedW - 2 * p.bedMargin, d: bedD - 2 * p.bedMargin }
    if (dims.height > p.bedH) return { params: p, dims, parts: [], viewParts: [], plates: 0, notes, error: 'Der Rahmen ist höher, als der Drucker drucken kann.' }

    // Oberfläche
    const tex = p.texture === 'keine' ? null : textureFunction(p.texture, p.texScale, p.image)
    if (p.texture === 'bild' && !p.image) note('info', 'Für "Eigenes Bild" noch kein Bild gewählt: die Sichtseite bleibt glatt.')
    let text = null
    if (p.text.trim() && p.textMap) {
      const maxH = dims.faceWidth - 3
      let mmW = p.textMap.mmW, mmH = p.textMap.mmH
      if (mmH > maxH) { mmW *= maxH / mmH; mmH = maxH; note('info', 'Die Schrift ist kleiner gesetzt: Sie muss auf die Leiste passen.') }
      const side = p.textSide === 'oben' ? 'oben' : 'unten'
      const sideLen = p.shape === 'oval' ? L * 0.25 : side === 'oben' && p.shape === 'arch' ? L * 0.2 : dims.sightW
      if (mmW > sideLen) { const k = sideLen / mmW; mmW *= k; mmH *= k; note('info', 'Die Schrift ist kleiner gesetzt: Sie muss auf die Seite passen.') }
      text = { map: p.textMap, s: sideCenter(outline, side), dir: side === 'oben' ? -1 : 1, uc: dims.faceWidth / 2, w: mmW, h: mmH, depth: p.textDepth, raised: p.textRaised }
    }
    const detail = Boolean(tex) || Boolean(text)
    const edge = edgeFunction(p.edge, dims.edgeAmp, p.edgePitch, L)
    const ts = acrossSamples(p, dims, detail ? stepAcross : 0)
    const along = detail ? stepAlong : p.edge !== 'glatt' ? Math.min(stepAlong * 1.5, p.edgePitch / 16) : 0
    const ctx = { p, dims, outline, ts, edge, tex, texAmp: tex ? p.texDepth : 0, text }

    // Verbinder: wo sie in der Leiste Platz haben.
    const u0 = dims.lipU + 2, u1 = dims.faceWidth - 2
    const avail = u1 - u0
    const roofZ = dims.minFace - 1.6 - Math.max(0, p.edgeBreak - 2)
    let connector = p.connector
    let tenon = null
    if (connector === 'schwalbe') {
      const wt = Math.min(16, avail - 2.8 - 2 * play)
      if (wt < 5 || roofZ < 3) {
        connector = 'stifte'
        note('warn', 'Für den Schwalbenschwanz ist die Leiste zu schmal oder zu flach: Es werden Filament-Stifte genommen.')
      } else {
        const len = clamp(wt * 0.9, 6, 14)
        const wn = Math.max(wt * 0.55, wt - 2 * len * Math.tan((12 * Math.PI) / 180))
        let h = roofZ
        if (p.tenonHeight > 0) {
          h = clamp(p.tenonHeight, 3, roofZ)
          if (p.tenonHeight > roofZ + 0.01) note('info', `Der Zapfen ist so hoch, wie die Leiste es erlaubt: ${h.toFixed(1).replace('.', ',')} mm.`)
        }
        // Konisch: je Seite 1,5° schmaler zur Sichtseite hin. Die Nut hat am Rücken kein Spiel und oben das volle,
        // so findet der Zapfen leicht hinein und sitzt am Ende stramm.
        tenon = { wt, wn, len, h, uc: (u0 + u1) / 2, taper: p.tenonTaper ? Math.tan((1.5 * Math.PI) / 180) : 0 }
      }
    }
    let pins = null
    if (connector === 'stifte') {
      const r = 0.875 + play + 0.05
      const z = clamp(dims.minFace * 0.45, r + 1.2, dims.minFace - r - 1.4)
      pins = { r, z, depth: 10, us: avail > 9 ? [u0 + avail * 0.3, u0 + avail * 0.7] : [(u0 + u1) / 2] }
    }
    const reach = tenon ? tenon.len : pins ? pins.depth : 0

    // Aufhänger: Schlüssellöcher oben.
    const hangers = []
    let keyhole = null
    if (p.hangers > 0) {
      for (const [rh, ls, rs] of [[4.5, 8, 2.3], [3.75, 6, 1.9], [3, 5, 1.6]]) {
        if (2 * rh + ls <= avail) { keyhole = { rh, ls, rs, uh: u0 + rh, z1: 2, z2: Math.min(5, dims.minFace - 1.4) }; break }
      }
      if (!keyhole || keyhole.z2 - keyhole.z1 < 1.8) {
        keyhole = null
        note('warn', 'Für ein Schlüsselloch ist die Leiste zu schmal oder zu flach.')
      } else {
        const top = L / 2
        if (p.hangers === 2 && (p.shape === 'rect' || p.shape === 'rounded')) {
          const off = Math.min(dims.sightW / 4, dims.sightW / 2 - (p.shape === 'rounded' ? p.cornerRadius : 0) - 15)
          if (off > 20) hangers.push(top - off, top + off)
          else hangers.push(top)
        } else {
          hangers.push(top)
          if (p.hangers === 2) note('info', 'Bei dieser Form sitzt ein Schlüsselloch oben in der Mitte.')
        }
      }
    }

    // Gesperrte Stellen für Schnitte: Ecken, Bögen abgerundeter Ecken, Aufhänger, Schrift.
    const blocked = []
    for (let i = 0; i < outline.count; i++) {
      if (!outline.sharp[i]) continue
      const z = dims.faceMax + reach + 6
      blocked.push([outline.cum[i] - z, outline.cum[i] + z])
    }
    for (const [a, b] of outline.cornerArcs) blocked.push([a - reach - 6, b + reach + 6])
    for (const s of hangers) blocked.push([s - 14 - reach, s + 14 + reach])
    if (text) blocked.push([text.s - text.w / 2 - 4 - reach, text.s + text.w / 2 + 4 + reach])

    // Aufteilen
    const plan = planCuts(ctx, bed, { diagonal: p.diagonal, extra: reach, blocked })
    let cuts = plan.cuts ?? []
    let error = null
    if (plan.error) {
      error = 'Diese Leiste passt auch in kleinen Stücken nicht auf das Bett. Schmalere Leiste, kleinere Muster-Randzonen oder einen größeren Drucker wählen.'
      cuts = []
    }
    const pieces = piecesFromCuts(cuts, L)

    // Riegel: auf jeder geraden Seite (bzw. jedem Abschnitt zwischen Ecken) verteilt, fern von Schnitten.
    const clipSites = []
    if (p.clips) {
      const breaks = []
      for (let i = 0; i < outline.count; i++) if (outline.sharp[i]) breaks.push(outline.cum[i])
      const arcs = outline.cornerArcs
      for (const [a, b] of arcs) breaks.push(a, b)
      breaks.sort((x, y) => x - y)
      const runs = []
      if (!breaks.length) runs.push([0, L])
      else {
        for (let k = 0; k < breaks.length; k++) {
          const a = breaks[k], b = k + 1 < breaks.length ? breaks[k + 1] : breaks[0] + L
          const mid = mod((a + b) / 2, L)
          if (arcs.some(([x, y]) => mid > x && mid < y)) continue
          if (b - a > 1) runs.push([a, b])
        }
      }
      const clipBlocked = [...blocked]
      for (const c of cuts) clipBlocked.push([c - reach - BUILD.clipWidth / 2 - 6, c + reach + BUILD.clipWidth / 2 + 6])
      const cornerKeep = BUILD.clipWidth / 2 + dims.lipU + BUILD.clipDepth + 4
      for (const [a, b] of runs) {
        const len = b - a
        const count = Math.max(1, Math.round(len / 150))
        if (!breaks.length && count < 4) continue
        for (let k = 0; k < count; k++) {
          const ideal = a + ((k + 0.5) * len) / count
          let found = null
          for (let d = 0; d <= len / (2 * count); d += 2) {
            for (const s of [ideal + d, ideal - d]) {
              if (s < a + cornerKeep || s > b - cornerKeep) continue
              if (clipBlocked.some(([x, y]) => isBlocked([[x, y]], L, s))) continue
              found = s
              break
            }
            if (found !== null) break
          }
          if (found !== null) clipSites.push(mod(found, L))
        }
      }
      if (!breaks.length) {
        // Oval: gleichmäßig rundum, mindestens vier.
        const count = Math.max(4, Math.round(L / 150))
        for (let k = 0; k < count; k++) {
          let s = (k * L) / count + L / (2 * count)
          for (let d = 0; d < L / (2 * count); d += 2) {
            const t = [s + d, s - d].find((x) => !clipBlocked.some(([a, b]) => isBlocked([[a, b]], L, x)))
            if (t !== undefined) { s = t; break }
          }
          clipSites.push(mod(s, L))
        }
      }
    }

    // Die Leisten
    const parts = []
    const inPiece = (piece, s) => piece.closed || mod(s - piece.a, L) < piece.b - piece.a
    const z0 = -1
    pieces.forEach((piece, index) => {
      const sweep = sweepMesh(ctx, piece.a, piece.b, piece.closed, along, text ? stepText : 0)
      const meshIn = new Mesh({ numProp: 3, vertProperties: sweep.positions, triVerts: sweep.indices })
      meshIn.merge()
      let body = own(new Manifold(meshIn))
      const adds = [], cutters = []
      const extrude = (poly, height, mat, zFrom = 0) => {
        const cs = own(new CrossSection([poly], 'NonZero'))
        return own(own(own(cs.extrude(height)).translate([0, 0, zFrom])).transform(mat))
      }
      if (!piece.closed) {
        const ends = [{ s: piece.a, at: 'start' }, { s: piece.b, at: 'end' }]
        for (const end of ends) {
          const mat = frameAt(outline, end.s)
          if (tenon) {
            const y = -tenon.uc
            const ht = tenon.h - 0.25
            // Breite des Zapfens in Höhe z (vom Rücken aus), bezogen auf die Breite am Rücken.
            const k = tenon.taper
            const tenonW = (w0, z) => w0 - 2 * k * z
            const dove = (wn, wt, len, x0) => [[x0, -wn / 2], [0, -wn / 2], [len, -wt / 2], [len, wt / 2], [0, wn / 2], [x0, wn / 2]]
            const taperExtrude = (poly, height, scaleTop, zFrom, grow = 0) => {
              const cs = own(new CrossSection([poly], 'NonZero'))
              return own(own(own(cs.extrude(height, 0, 0, [1, scaleTop])).translate([0, y, zFrom])).transform(mat))
            }
            if (end.at === 'end') {
              // Bis zur Schnittfläche gerade, erst dahinter die Schwalbe: genau die Form der Nut.
              const scale = tenonW(tenon.wt, ht) / tenon.wt
              adds.push(taperExtrude(dove(tenon.wn, tenon.wt, tenon.len, -0.6), ht, scale, 0))
            } else {
              const c = play
              // Spiel je Seite in Höhe z: konisch von 0 am Rücken bis c oben, sonst überall c.
              const gap = (z) => (k ? c * Math.max(0, z) / ht : c)
              const nut = (w0, z) => tenonW(w0, z) + 2 * gap(z)
              const zb = z0, zt = tenon.h
              const scale = nut(tenon.wt, zt) / nut(tenon.wt, zb)
              const len = tenon.len + c
              cutters.push(taperExtrude(dove(nut(tenon.wn, zb), nut(tenon.wt, zb), len, -1), zt - zb, scale, zb))
              // Eine kleine Fase am Eingang, damit der Zapfen leicht hineinfindet.
              const wn = nut(tenon.wn, 0) + 1.2, wt = nut(tenon.wt, 0) + 1.2
              const lead = [[-1, -wn / 2], [len + 0.6, -wt / 2], [len + 0.6, wt / 2], [-1, wn / 2]]
              cutters.push(taperExtrude(lead, 0.6 - z0, 1, z0))
            }
          }
          if (pins) {
            for (const u of pins.us) {
              // Liegendes Loch als Tropfen (Spitze nach oben), damit es ohne Stütze druckt.
              const r = pins.r
              const drop = [...circlePoly(0, 0, r, 24).filter(([, yy]) => yy <= r * 0.7), [0, r * 1.414]]
              drop.sort((pA, pB) => Math.atan2(pA[1], pA[0]) - Math.atan2(pB[1], pB[0]))
              const cs = own(new CrossSection([drop], 'NonZero'))
              // Der Tropfen ist in (y, z) gezeichnet und läuft entlang x durch den Schnitt.
              const cyl = own(own(own(own(cs.extrude(2 * pins.depth)).translate([0, 0, -pins.depth])).transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, -u, pins.z, 1])).transform(mat))
              cutters.push(cyl)
            }
          }
        }
      }
      for (const s of clipSites) {
        if (!inPiece(piece, s)) continue
        const mat = frameAt(outline, s)
        const w = BUILD.clipWidth / 2 + play
        const poly = rectPoly(-w, -(dims.lipU + BUILD.clipDepth + play), w, -(dims.lipU - 1))
        cutters.push(extrude(poly, BUILD.clipThickness + 2 * play, mat, BUILD.clipFloor - play))
      }
      if (keyhole) {
        for (const s of hangers) {
          if (!inPiece(piece, s)) continue
          const mat = frameAt(outline, s)
          const k = keyhole
          // Örtlich: y = -u, das Langloch läuft nach außen (oben), also zu kleinerem y.
          const yHead = -k.uh, yEnd = -(k.uh + k.ls)
          const slot = [...stadium(yEnd, yHead, 0, k.rs)].map(([a, b]) => [b, a])
          const cave = [...stadium(yEnd, yHead, 0, k.rh)].map(([a, b]) => [b, a])
          cutters.push(extrude(circlePoly(0, yHead, k.rh), k.z2 - z0, mat, z0))
          cutters.push(extrude(slot, k.z1 - z0 + 0.01, mat, z0))
          cutters.push(extrude(cave, k.z2 - k.z1, mat, k.z1))
        }
      }
      if (pieces.length > 1) {
        // Nummer auf der Rückseite, von hinten lesbar, oben = außen.
        const h = clamp(avail - 2, 4, 7)
        let s = piece.a + (piece.b - piece.a) / 2
        for (let d = 0; d < (piece.b - piece.a) / 2 - 15; d += 3) {
          const free = (x) => !hangers.some((hs) => Math.abs(mod(x - hs + L / 2, L) - L / 2) < 16) && !clipSites.some((cs) => Math.abs(mod(x - cs + L / 2, L) - L / 2) < 14)
          if (free(s + d)) { s += d; break }
          if (free(s - d)) { s -= d; break }
        }
        const mat = frameAt(outline, s)
        const uc = (u0 + u1) / 2
        for (const [x0, ya, x1, yb] of digitRects(String(index + 1), h)) {
          // Von hinten gesehen läuft x andersherum: gespiegelt zeichnen.
          cutters.push(extrude(rectPoly(-x1, -(uc + yb), -x0, -(uc + ya)), 0.45 - z0, mat, z0))
        }
      }
      if (adds.length) body = own(Manifold.union([body, ...adds]))
      if (cutters.length) body = own(body.subtract(own(Manifold.union(cutters))))
      const status = body.status()
      if (status !== 'NoError' && status !== 0 && status?.value !== 0) note('warn', `Teil ${index + 1}: manifold meldet ${String(status)}.`)
      const arrays = meshArrays(body)
      const mid = evalOutline(outline, piece.closed ? 0 : (piece.a + piece.b) / 2, false)
      parts.push({
        kind: 'frame', name: pieces.length > 1 ? `Rahmen Teil ${index + 1}` : 'Rahmen', ...arrays,
        volume: body.volume(), explode: mid.normal, range: [piece.a, piece.b],
      })
    })

    // Schieberiegel
    if (p.clips && clipSites.length) {
      const len = BUILD.clipDepth - 0.4 + BUILD.clipReach
      const w = BUILD.clipWidth - 0.3
      const t = BUILD.clipThickness - 0.2
      // Örtlich: y = -u. Zunge in der Falzwand, Blatt nach innen auf der Rückwand, vorn abgerundet.
      const yIn = -(dims.lipU + BUILD.clipDepth - 0.4), yOut = yIn + len
      const r = 2.5
      const shape = [[-w / 2, yIn], [w / 2, yIn], [w / 2, yOut - r], ...arcPts(w / 2 - r, yOut - r, r, 0, Math.PI / 2), ...arcPts(-w / 2 + r, yOut - r, r, Math.PI / 2, Math.PI)]
      const cs = own(new CrossSection([shape], 'NonZero'))
      // Griffmulde: eine flache Rille quer über das Blatt, auf der Seite, die man von hinten sieht.
      const groove = own(new CrossSection([rectPoly(-w / 2 - 1, yOut - 3.2, w / 2 + 1, yOut - 2.2)]))
      // Keil: Vor der Falzwand steigt das Blatt zur Spitze hin um 0,5 mm an. Beim Hineinschieben läuft es unter die
      // Rückwand und drückt sie gegen Bild und Glas; die Zunge in der Tasche bleibt gleich dick.
      let wedge = null
      if (p.clipWedge) {
        const zTop = BUILD.clipFloor + 0.1 + t, rise = 0.5, yA = -(dims.lipU - 1) + 0.3, W = w / 2 + 1
        const ramp = own(Manifold.hull([[-W, yA, zTop - 0.2], [W, yA, zTop - 0.2], [-W, yOut, zTop - 0.2], [W, yOut, zTop - 0.2], [-W, yA, zTop], [W, yA, zTop], [-W, yOut, zTop + rise], [W, yOut, zTop + rise]]))
        const outline2d = own(own(cs.extrude(t + rise + 1)).translate([0, 0, BUILD.clipFloor]))
        wedge = own(ramp.intersect(outline2d))
      }
      clipSites.forEach((s, i) => {
        const mat = frameAt(outline, s)
        let solid = own(own(cs.extrude(t)).translate([0, 0, BUILD.clipFloor + 0.1]))
        if (wedge) solid = own(solid.add(wedge))
        const cutGroove = own(own(groove.extrude(1)).translate([0, 0, BUILD.clipFloor + 0.1 - 1 + 0.4]))
        const clip = own(own(solid.subtract(cutGroove)).transform(mat))
        parts.push({ kind: 'clip', name: `Riegel ${i + 1}`, ...meshArrays(clip), volume: clip.volume(), explode: [0, 0] })
      })
    }

    // Rückwand und Passepartout, falls nötig in Kacheln.
    const backerOutline = offsetOutline(outline, dims.lipU - 0.3 - play)
    const tiles = (cs, thickness, zBase, kind, label, extra = null, pose = null) => {
      const box = own(cs.extrude(thickness)).boundingBox()
      const w = box.max[0] - box.min[0], d = box.max[1] - box.min[1]
      const fitsWhole = fitAngles(convexHull(backerOutline), bed, p.diagonal).length > 0
      let nx = 1, ny = 1
      if (!fitsWhole) {
        const span = Math.min(bed.w, bed.d) - 2, spanL = Math.max(bed.w, bed.d) - 2
        // Die längere Bettseite längs der längeren Seite des Teils.
        const [a, b] = w >= d ? [spanL, span] : [span, spanL]
        nx = Math.ceil(w / a); ny = Math.ceil(d / b)
        const alt = [Math.ceil(w / span), Math.ceil(d / spanL)]
        if (alt[0] * alt[1] < nx * ny) [nx, ny] = alt
      }
      const out = []
      let solid = own(own(cs.extrude(thickness)).translate([0, 0, zBase]))
      if (extra) solid = own(own(solid.add(extra.add)).subtract(extra.cut))
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        let piece = solid
        if (nx * ny > 1) {
          const x0 = box.min[0] + (w * i) / nx, x1 = box.min[0] + (w * (i + 1)) / nx
          const y0 = box.min[1] + (d * j) / ny, y1 = box.min[1] + (d * (j + 1)) / ny
          const cell = own(own(Manifold.cube([x1 - x0, y1 - y0, thickness + 400])).translate([x0, y0, zBase - 200]))
          piece = own(solid.intersect(cell))
          if (extra) {
            const [ex0, ey0, ex1, ey1] = extra.box
            const inside = ex0 >= x0 && ex1 <= x1 && ey0 >= y0 && ey1 <= y1
            const touches = ex1 > x0 && ex0 < x1 && ey1 > y0 && ey0 < y1
            if (touches && !inside) extra.split = true
          }
        }
        if (piece.isEmpty?.()) continue
        out.push({ kind, name: nx * ny > 1 ? `${label} ${out.length + 1}` : label, ...meshArrays(piece), volume: piece.volume(), explode: [0, 0], ...(pose ? { pose } : {}) })
      }
      return { list: out, split: nx * ny > 1 }
    }
    const backerZ = dims.backerZ
    // Aufsteller: ein Halter auf der Rückseite der Rückwand mit einer Tasche, die nach hinten offen ist, und eine
    // Stütze, deren Zunge in die Tasche gesteckt wird. Die Stütze ist so lang, dass der Rahmen um die eingestellte
    // Neigung nach hinten geneigt steht. Die Rückwand wird dafür umgedreht gedruckt (Halter oben, ohne Stützen),
    // die Stütze liegt flach auf der Seite.
    let socket = null
    if (p.stand && !p.backerPrint) note('warn', 'Der Aufsteller sitzt auf der Rückwand: Dafür „Rückwand mitdrucken“ einschalten.')
    if (p.stand && p.backerPrint) {
      const a = (p.standAngle * Math.PI) / 180
      const beta = (Math.min(60, 2 * p.standAngle + 5) * Math.PI) / 180
      const wl = 16, tt = 4, hb = 12, pocket = 10, tl = 5
      const zTop = backerZ - hb // Oberkante des Halters, hinter der Rückseite des Rahmens
      const uTop = -zTop // dieselbe Stelle als Abstand nach hinten
      const yB = -dims.outerH / 2
      const yS = yB + dims.outerH * 0.42
      const bw = wl + 10, bd = tt + 10
      const block = own(own(Manifold.cube([bw, bd, hb + 0.5])).translate([-bw / 2, yS - bd / 2, zTop]))
      const hole = own(own(Manifold.cube([wl + 2 * play, tt + 2 * play, pocket + 1])).translate([-(wl / 2 + play), yS - tt / 2 - play, zTop - 1]))
      socket = { add: block, cut: hole, box: [-bw / 2, yS - bd / 2, bw / 2, yS + bd / 2], split: false }
      // Die Stütze in ihrer Seitenansicht: u nach hinten (weg von der Rückwand), v am Rahmen nach oben.
      const sinB = Math.sin(beta), cosB = Math.cos(beta)
      const len = (yS - yB - uTop * Math.tan(a)) / (cosB + sinB * Math.tan(a))
      const P0 = [uTop, yS], P1 = [uTop + len * sinB, yS - len * cosB]
      const n = [cosB, sinB]
      const ccw = (poly) => {
        let area = 0
        for (let i = 0; i < poly.length; i++) { const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length]; area += x0 * y1 - x1 * y0 }
        return area >= 0 ? poly : poly.slice().reverse()
      }
      const tab = rectPoly(uTop - pocket + 0.4, yS - tt / 2, uTop + 3, yS + tt / 2)
      const strip = [[P0[0] - n[0] * tl / 2, P0[1] - n[1] * tl / 2], [P1[0] - n[0] * tl / 2, P1[1] - n[1] * tl / 2], [P1[0] + n[0] * tl / 2, P1[1] + n[1] * tl / 2], [P0[0] + n[0] * tl / 2, P0[1] + n[1] * tl / 2]]
      const e = [Math.cos(a), Math.sin(a)], up = [-Math.sin(a), Math.cos(a)]
      const at = (base, s1, s2) => [base[0] + e[0] * s1 + up[0] * s2, base[1] + e[1] * s1 + up[1] * s2]
      const pad = [at(P1, -8, 0), at(P1, 8, 0), at(P1, 8, 3), at(P1, -8, 3)]
      const elbow = circlePoly(uTop + 3, yS, 4.5, 24)
      // Nur die Zunge reicht in den Halter; alles andere bleibt 0,3 mm dahinter.
      const behind = own(new CrossSection([ccw(rectPoly(uTop + 0.3, -5000, uTop + 5000, 5000))], 'NonZero'))
      const body = own(own(new CrossSection([strip, pad, elbow].map(ccw), 'NonZero')).intersect(behind))
      const shape = own(body.add(own(new CrossSection([ccw(tab)], 'NonZero'))))
      // Was unter den Tisch ragen würde, fällt weg: die Stütze steht flach auf.
      const B = [0, yB]
      const above = own(new CrossSection([ccw([at(B, -2000, 0), at(B, 2000, 0), at(B, 2000, 2000), at(B, -2000, 2000)])], 'NonZero'))
      const legShape = own(shape.intersect(above))
      // (u, v, w) -> Rahmen: x = w - wl/2, y = v, z = -u
      const toFrame = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, -wl / 2, 0, 0, 1]
      const leg = own(own(legShape.extrude(wl)).transform(toFrame))
      const legPose = [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, wl / 2, 1]
      parts.push({ kind: 'stand', name: 'Aufsteller', ...meshArrays(leg), volume: leg.volume(), explode: [0, 0], pose: legPose })
      note('info', `Aufsteller: Die Stütze steckt hinten in den Halter auf der Rückwand; der Rahmen steht dann um ${p.standAngle}° nach hinten geneigt. Die Rückwand wird umgedreht gedruckt, mit dem Halter nach oben.`)
    }
    if (p.backerPrint) {
      const cs = own(new CrossSection([backerOutline], 'NonZero'))
      const flip = socket ? [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1] : null
      const r = tiles(cs, p.backerThickness, backerZ, 'backer', 'Rückwand', socket, flip)
      if (socket?.split) note('warn', 'Der Halter des Aufstellers liegt auf einer Fuge der Rückwand. Besser eine Rückwand im Ganzen (größerer Drucker) oder den Halter auf eine feste Pappe kleben.')
      parts.push(...r.list)
      if (r.split) note('info', `Die Rückwand ist in ${r.list.length} Kacheln geteilt; sie liegen im Falz nebeneinander und werden von den Riegeln gehalten. Bei großen Bildern ist feste Pappe oft die bessere Rückwand.`)
    }
    const viewParts = []
    const artZ = backerZ + p.backerThickness
    {
      // Das Bild selbst, nur zum Ansehen.
      const artOutline = offsetOutline(outline, p.overlap)
      const cs = own(new CrossSection([artOutline], 'NonZero'))
      const art = own(own(cs.extrude(Math.max(0.3, p.artThickness))).translate([0, 0, artZ]))
      viewParts.push({ kind: 'art', name: 'Bild', ...meshArrays(art) })
    }
    if (p.mat) {
      const window = offsetOutline(outline, -p.matBorder)
      const ring = own(new CrossSection([backerOutline, window.slice().reverse()], 'EvenOdd'))
      const matZ = artZ + p.artThickness
      if (p.matPrint) {
        const r = tiles(ring, p.matThickness, matZ, 'mat', 'Passepartout')
        parts.push(...r.list)
        if (r.split) note('warn', `Das Passepartout passt nicht im Ganzen aufs Bett und ist in ${r.list.length} Stücke geteilt; die Fugen sieht man. Bei dieser Größe lieber Karton schneiden lassen.`)
      } else {
        const m = own(own(ring.extrude(p.matThickness)).translate([0, 0, matZ]))
        viewParts.push({ kind: 'matView', name: 'Passepartout (Karton)', ...meshArrays(m) })
      }
    }

    // Standfüße
    if (p.feet) {
      const T = dims.height + (tex ? p.texDepth : 0) + (text && text.raised ? text.depth : 0) + 2 * play + 0.4
      // Seitenansicht des Fußes (x nach hinten, z nach oben), quer dazu 18 mm breit. Der Schlitz ist um die Neigung
      // nach hinten gekippt; unter ihm bleibt ein fester Boden, so hält der Fuß auch bei 25° als ein Stück zusammen.
      const wf = 18, hf = 16, floor = 4, slotX = 6
      const a = (p.feetAngle * Math.PI) / 180
      const lean = (hf - floor) * Math.tan(a), wide = T / Math.cos(a)
      const xFB = slotX, xFT = slotX + lean, xBB = slotX + wide, xBT = xFT + wide
      const tail = xBT + 5, Lf = Math.max(50, tail + 30)
      const sideView = [[0, 0], [Lf, 0], [Lf, 3], [tail, hf], [xBT, hf], [xBB, floor], [xFB, floor], [xFT, hf], [0, hf]]
      const cs = own(new CrossSection([sideView], 'NonZero'))
      const foot = own(own(own(cs.extrude(wf)).rotate([90, 0, 0])).translate([0, wf, 0]))
      const outerH = dims.outerH
      for (const side of [-1, 1]) {
        const placed = own(foot.translate([side * Math.min(dims.outerW / 4, 60) - Lf / 2, -outerH / 2 - 50, 0]))
        parts.push({ kind: 'foot', name: `Standfuß ${side < 0 ? 1 : 2}`, ...meshArrays(placed), volume: placed.volume(), explode: [0, 0] })
      }
      if (Math.max(dims.outerW, dims.outerH) > 450) note('warn', 'Für einen so großen Rahmen sind Standfüße wacklig; er gehört an die Wand.')
    }

    // Auf die Platten
    const plates = layout(parts, bed, p.bedMargin, p.diagonal, notes)

    // Zahlen
    // Gedruckt wird nicht massiv: Wände und Deckflächen (rund 1 mm unter der Oberfläche), innen 15 % Füllung.
    let printed = 0, solid = 0
    for (const part of parts) {
      const shell = Math.min(part.volume, meshArea(part.positions, part.indices) * 1.0)
      part.printed = shell + (part.volume - shell) * 0.15
      printed += part.printed
      solid += part.volume
    }
    const grams = (printed / 1000) * BUILD.density
    const hours = (printed / 8 + plates * 360) / 3600
    const frames = parts.filter((x) => x.kind === 'frame').length
    if (connector === 'stifte' && frames > 1) note('info', `Für die Verbindungen ${frames * pins.us.length} Stücke Filament (1,75 mm) à ${2 * pins.depth - 1} mm abschneiden.`)
    if (!p.lipChamfer && dims.lipU > 4.5) note('warn', `Die Lippe über dem Falz steht ${dims.lipU.toFixed(1)} mm frei über. Gute Kühlung hilft; sonst "Lippe abschrägen" wählen oder die Überdeckung verringern.`)
    if (frames > 1 && tenon) note('info', 'Zusammenbauen: Die Teile mit der Sichtseite nach unten hinlegen und jeden Zapfen von hinten in die Nut des Nachbarteils drücken. Ein Tropfen Sekundenkleber macht es dauerhaft.')
    if (frames > 1 && p.diagonal && parts.some((x) => x.kind === 'frame' && Math.abs(Math.sin(2 * x.place?.angle || 0)) > 0.2)) note('info', 'Lange Teile liegen schräg über das Bett, so werden es weniger Teile.')

    return {
      params: p, dims, parts, viewParts, plates, bed: { w: bedW, d: bedD, margin: p.bedMargin, round: p.bedRound, diameter: p.bedW },
      stats: {
        outerW: dims.outerW, outerH: dims.outerH, sightW: dims.sightW, sightH: dims.sightH, depth: dims.height,
        rabbet: dims.rabbet, frames, parts: parts.length, plates, grams, hours, solidGrams: (solid / 1000) * BUILD.density,
        triangles: parts.reduce((n, x) => n + x.indices.length / 3, 0), ms: Date.now() - started,
        connector, cuts,
      },
      notes, error,
    }
  }
}

function meshArea(P, I) {
  let area = 0
  for (let k = 0; k < I.length; k += 3) {
    const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2]
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
    area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2
  }
  return area
}

function arcPts(cx, cy, r, from, to, steps = 8) {
  const out = []
  for (let i = 0; i <= steps; i++) { const a = from + ((to - from) * i) / steps; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]) }
  return out
}

/**
 * Verteilt die Teile auf Platten: jedes in der Drehung mit der kleinsten Fläche, die passt; dann in Reihen
 * (Regale) auf die Platten, die größten zuerst. Schreibt part.place = { plate, angle, x, y, z }.
 */
export function layout(parts, bed, margin, diagonal, notes) {
  const gap = BUILD.partGap
  const items = []
  for (const part of parts) {
    const P = part.positions
    const pts = []
    let zMin = Infinity
    for (let i = 0; i < P.length; i += 3) {
      const [x, y, z] = applyPose(part.pose, P[i], P[i + 1], P[i + 2])
      pts.push([x, y]); if (z < zMin) zMin = z
    }
    const hull = convexHull(pts)
    let fit = fitAngles(hull, bed, diagonal)[0]
    if (!fit) {
      const [w, d] = rotatedBox(hull, 0)
      fit = { angle: 0, w, d }
      notes?.push({ level: 'warn', text: `${part.name} passt nicht aufs Bett.` })
    }
    const [, , x0, y0] = rotatedBox(hull, fit.angle)
    items.push({ part, angle: fit.angle, w: fit.w, d: fit.d, x0, y0, zMin })
  }
  items.sort((a, b) => b.d - a.d || b.w - a.w)
  const plates = [] // je Platte: Regale [{ y, h, x }]
  for (const item of items) {
    let placed = false
    for (let k = 0; k < plates.length && !placed; k++) placed = tryPlace(plates[k], k, item)
    if (!placed) {
      plates.push({ shelves: [], used: 0 })
      tryPlace(plates[plates.length - 1], plates.length - 1, item, true)
    }
  }
  function tryPlace(plate, k, item, force = false) {
    for (const shelf of plate.shelves) {
      if (item.d <= shelf.h + 1e-6 && shelf.x + item.w <= bed.w + 1e-6) {
        set(item, k, shelf.x, shelf.y)
        shelf.x += item.w + gap
        return true
      }
    }
    if (plate.used + item.d <= bed.d + 1e-6 || force) {
      const shelf = { y: plate.used, h: item.d, x: 0 }
      plate.shelves.push(shelf)
      plate.used += item.d + gap
      set(item, k, 0, shelf.y)
      shelf.x += item.w + gap
      return true
    }
    return false
  }
  function set(item, k, x, y) {
    item.part.place = { plate: k, angle: item.angle, x: margin + x - item.x0, y: margin + y - item.y0, z: -item.zMin, ...(item.part.pose ? { pose: item.part.pose } : {}) }
  }
  return plates.length
}

/**
 * Lage zum Drucken: Manche Teile werden anders gedruckt, als sie im Rahmen sitzen (die Rückwand mit Aufsteller-Halter
 * umgedreht, die Stütze flach auf der Seite). part.pose ist dann eine Drehung (4 × 4, spaltenweise) vor dem Auflegen.
 */
export function applyPose(m, x, y, z) {
  if (!m) return [x, y, z]
  return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]
}

/** Punkt eines Teils auf seiner Platte (Bettkoordinaten). */
export function placePoint(place, x0, y0, z0) {
  const [x, y, z] = applyPose(place.pose, x0, y0, z0)
  const c = Math.cos(place.angle), s = Math.sin(place.angle)
  return [x * c - y * s + place.x, x * s + y * c + place.y, z + place.z]
}
