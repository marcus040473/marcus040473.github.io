// Rahmen-Generator: eine Leiste als Netz. Der Querschnitt wird entlang des Umrisses geführt; an jeder Stelle
// (Station) wird er neu gerechnet, mit Außenkante, Muster und Schrift. Ein ganzer Rahmen ist ein Ring ohne
// Enden, ein Teil hat zwei ebene Schnittflächen. Das Netz ist geschlossen und jeder Punkt kommt einmal vor,
// so nimmt manifold es ohne Reparatur an.

import { evalOutline } from './outline.mjs'
import { crossSection, faceHeight } from './profile.mjs'
import { sampleGray } from './textures.mjs'

const smooth01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
const mod = (a, m) => ((a % m) + m) % m

/**
 * Alles, was für die Höhe der Sichtseite an einer Stelle gebraucht wird, einmal vorbereitet.
 * ctx: { p, dims, outline, ts, edge(s), tex(x, y, w) | null, texAmp, text: { map, s, dir, uc, w, h, depth } | null }
 */
export function surfaceHeights(ctx, s, wOut, out) {
  const { p, dims, ts, outline } = ctx
  const L = outline.length
  const sw = mod(s, L)
  const blendLen = Math.min(30, L * 0.1)
  const blend = smooth01((sw - (L - blendLen)) / blendLen)
  const text = ctx.text
  let tx = 0, inTextAlong = false
  if (text) {
    tx = (mod(s - text.s + L / 2, L) - L / 2) * text.dir
    inTextAlong = Math.abs(tx) < text.w / 2 + 2
  }
  const floor = dims.rabbet + dims.chamfer + 0.8
  for (let j = 0; j < ts.length; j++) {
    const t = ts[j]
    const u = wOut * (1 - t)
    let v = faceHeight(p, dims, t, wOut)
    const taper = smooth01(Math.min(u, wOut - u) / 1.2)
    let mask = 1
    let textValue = 0
    if (inTextAlong) {
      const ty = text.dir > 0 ? text.uc - u : u - text.uc
      // Unter der Schrift bleibt die Fläche glatt, mit einem weichen Rand.
      const ex = Math.abs(tx) - text.w / 2, ey = Math.abs(ty) - text.h / 2
      mask = smooth01(Math.max(ex, ey) / 1.5)
      if (ex < 0 && ey < 0) {
        textValue = sampleGray(text.map, (tx / text.w + 0.5) * text.map.width - 0.5, (0.5 - ty / text.h) * text.map.height - 0.5)
      }
    }
    if (ctx.tex && ctx.texAmp > 0) {
      let value = ctx.tex(sw, u, wOut)
      if (blend > 0) value = value * (1 - blend) + ctx.tex(sw - L, u, wOut) * blend
      v += ctx.texAmp * value * taper * mask
    }
    if (textValue > 0) v += (text.raised ? 1 : -1) * text.depth * textValue * taper
    out[j] = Math.max(v, floor)
  }
  return out
}

/**
 * Die Stationen eines Teils von a bis b (b > a, darf über den Umlauf hinausgehen), bzw. des ganzen Rings.
 * Eckpunkte des Umrisses sind immer dabei; step > 0 legt dazwischen weitere im Abstand step, in der
 * Schriftzone im Abstand textStep.
 */
export function stationList(ctx, a, b, closed, step, textStep) {
  const { outline } = ctx
  const L = outline.length
  const list = []
  const marks = []
  const end = closed ? a + L : b
  // Eckpunkte im Bereich, auch über den Umlauf hinweg.
  for (let lap = Math.floor(a / L) - 1; lap <= Math.floor(end / L) + 1; lap++) {
    for (let i = 0; i < outline.count; i++) {
      const s = outline.cum[i] + lap * L
      if (s > a + 1e-6 && s < end - 1e-6) marks.push(s)
    }
  }
  marks.sort((x, y) => x - y)
  const stops = [a, ...marks, end]
  const text = ctx.text
  const stepAt = (s) => {
    if (text && textStep > 0) {
      const d = Math.abs(mod(s - text.s + L / 2, L) - L / 2)
      if (d < text.w / 2 + 4) return textStep
    }
    return step
  }
  for (let k = 0; k < stops.length - 1; k++) {
    const s0 = stops[k], s1 = stops[k + 1]
    list.push({ s: s0, miter: k > 0 || closed })
    const span = s1 - s0
    const h = stepAt((s0 + s1) / 2)
    if (h > 0 && span > h * 1.2) {
      // In der Schriftzone wird enger gesetzt; die Schrittweite folgt der Stelle.
      let s = s0
      while (true) {
        const next = s + stepAt(s + h / 2)
        if (next >= s1 - stepAt(s1) * 0.4) break
        list.push({ s: next, miter: false })
        s = next
      }
    }
  }
  if (!closed) list.push({ s: end, miter: false })
  return list
}

/** Zerlegt ein einfaches Vieleck (gegen den Uhrzeigersinn) in Dreiecke; Indizes in das Vieleck. */
export function triangulate(poly) {
  const n = poly.length
  const idx = []
  for (let i = 0; i < n; i++) idx.push(i)
  const tris = []
  const cross = (a, b, c) => (poly[b][0] - poly[a][0]) * (poly[c][1] - poly[a][1]) - (poly[b][1] - poly[a][1]) * (poly[c][0] - poly[a][0])
  const inside = (p, a, b, c) => {
    const d1 = (poly[b][0] - poly[a][0]) * (p[1] - poly[a][1]) - (poly[b][1] - poly[a][1]) * (p[0] - poly[a][0])
    const d2 = (poly[c][0] - poly[b][0]) * (p[1] - poly[b][1]) - (poly[c][1] - poly[b][1]) * (p[0] - poly[b][0])
    const d3 = (poly[a][0] - poly[c][0]) * (p[1] - poly[c][1]) - (poly[a][1] - poly[c][1]) * (p[0] - poly[c][0])
    return d1 >= -1e-12 && d2 >= -1e-12 && d3 >= -1e-12
  }
  let guard = 0
  while (idx.length > 3 && guard++ < n * n) {
    let cut = false
    for (let k = 0; k < idx.length; k++) {
      const a = idx[(k + idx.length - 1) % idx.length], b = idx[k], c = idx[(k + 1) % idx.length]
      if (cross(a, b, c) <= 1e-12) continue
      let empty = true
      for (const q of idx) {
        if (q === a || q === b || q === c) continue
        if (inside(poly[q], a, b, c)) { empty = false; break }
      }
      if (!empty) continue
      tris.push(a, b, c)
      idx.splice(k, 1)
      cut = true
      break
    }
    if (!cut) {
      // Nur bei entarteten Vielecken: das flachste Ohr nehmen, damit das Netz geschlossen bleibt.
      let best = 0, bestArea = -Infinity
      for (let k = 0; k < idx.length; k++) {
        const area = cross(idx[(k + idx.length - 1) % idx.length], idx[k], idx[(k + 1) % idx.length])
        if (area > bestArea) { bestArea = area; best = k }
      }
      tris.push(idx[(best + idx.length - 1) % idx.length], idx[best], idx[(best + 1) % idx.length])
      idx.splice(best, 1)
    }
  }
  if (idx.length === 3) tris.push(idx[0], idx[1], idx[2])
  return tris
}

/**
 * Das Netz einer Leiste von a bis b, oder des ganzen Rings (closed). Liefert { positions, indices }.
 */
export function sweepMesh(ctx, a, b, closed, step, textStep) {
  const { outline, ts, dims } = ctx
  const stations = stationList(ctx, a, b, closed, step, textStep)
  const n = ts.length
  const J = n + 4
  const M = stations.length
  const positions = new Float32Array(M * J * 3)
  const heights = new Float64Array(n)
  const firstPoly = [], lastPoly = []
  for (let i = 0; i < M; i++) {
    const { s, miter } = stations[i]
    const ev = evalOutline(outline, s, miter)
    const wOut = dims.faceWidth + ctx.edge(mod(s, outline.length))
    surfaceHeights(ctx, s, wOut, heights)
    const poly = crossSection(dims, ts, heights, wOut)
    if (i === 0) firstPoly.push(...poly)
    if (i === M - 1) lastPoly.push(...poly)
    const [px, py] = ev.point, [ox, oy] = ev.offset
    let o = i * J * 3
    for (let j = 0; j < J; j++) {
      const [u, v] = poly[j]
      positions[o++] = px + ox * u
      positions[o++] = py + oy * u
      positions[o++] = v
    }
  }
  const tris = []
  const ringCount = closed ? M : M - 1
  for (let i = 0; i < ringCount; i++) {
    const A = i * J, B = ((i + 1) % M) * J
    for (let j = 0; j < J; j++) {
      const j1 = (j + 1) % J
      tris.push(A + j, B + j, B + j1, A + j, B + j1, A + j1)
    }
  }
  if (!closed) {
    const start = triangulate(firstPoly)
    for (let k = 0; k < start.length; k++) tris.push(start[k])
    const end = triangulate(lastPoly)
    const base = (M - 1) * J
    for (let k = 0; k < end.length; k += 3) tris.push(base + end[k], base + end[k + 2], base + end[k + 1])
  }
  const indices = new Uint32Array(tris)
  if (signedVolume(positions, indices) < 0) {
    for (let k = 0; k < indices.length; k += 3) { const t = indices[k + 1]; indices[k + 1] = indices[k + 2]; indices[k + 2] = t }
  }
  return { positions, indices, stations: M }
}

export function signedVolume(P, I) {
  let v = 0
  for (let k = 0; k < I.length; k += 3) {
    const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3
    v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])
  }
  return v / 6
}
