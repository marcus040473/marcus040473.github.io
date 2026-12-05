// Rahmen-Generator: Maße und Umriss. Der Rahmen wird entlang einer geschlossenen Linie gebaut, der Kante des
// Sichtausschnitts. Sie läuft gegen den Uhrzeigersinn und beginnt unten in der Mitte (s = 0); "u" zählt von ihr
// nach außen. Jeder Punkt hat einen Gehrungsvektor: Punkt + Vektor · u liegt im Abstand u neben beiden
// angrenzenden Kanten, so entsteht an jeder Ecke von selbst eine saubere Gehrung.

import { BUILD, glassThickness } from './params.mjs'

/** Alle Maße, die aus den Einstellungen folgen. */
export function frameDims(p) {
  const clipSpace = p.clips ? BUILD.clipFloor + BUILD.clipThickness : 0
  const matT = p.mat ? p.matThickness : 0
  const backerT = p.backerThickness
  // Von hinten nach vorn: Boden und Riegel, Rückwand, Bild, Passepartout, Glas, etwas Luft.
  const rabbet = clipSpace + backerT + p.artThickness + matT + glassThickness(p) + BUILD.stackPlay
  const lipU = p.overlap + BUILD.paperPlay
  const chamfer = p.lipChamfer ? lipU : 0
  const minFace = rabbet + BUILD.lipMin + chamfer
  let sightW, sightH, windowW = 0, windowH = 0
  if (p.mat) {
    windowW = p.artW - 2 * BUILD.matOverlap
    windowH = p.artH - 2 * BUILD.matOverlap
    sightW = windowW + 2 * p.matBorder
    sightH = windowH + 2 * p.matBorder
  } else {
    sightW = p.artW - 2 * p.overlap
    sightH = p.artH - 2 * p.overlap
  }
  const height = Math.max(p.height, minFace + 1)
  const edgeAmp = p.edge === 'glatt' ? 0 : p.edgeAmp
  // Hinter dem Falz bleibt immer eine Wand von mindestens 6 mm.
  const faceWidth = Math.max(p.faceWidth, lipU + 6)
  return {
    sightW, sightH, windowW, windowH,
    contentW: sightW + 2 * p.overlap, contentH: sightH + 2 * p.overlap,
    rabbet, lipU, chamfer, minFace, height, heightRaised: height > p.height,
    faceWidth, faceWidened: faceWidth > p.faceWidth, faceMax: faceWidth + edgeAmp, edgeAmp,
    clipZ: BUILD.clipFloor, backerZ: clipSpace,
    outerW: sightW + 2 * (faceWidth + edgeAmp), outerH: sightH + 2 * (faceWidth + edgeAmp),
  }
}

function pushArc(points, cx, cy, rx, ry, from, to, steps) {
  for (let i = 1; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps
    points.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)])
  }
}

/**
 * Der Sichtausschnitt als Linienzug. points: [x, y]; sharp: Ecke mit Knick (dort wird nicht geteilt);
 * curved: [sVon, sBis] gebogener Abschnitte, die bei abgerundeten Ecken ebenfalls frei bleiben.
 */
export function buildOutline(p, dims) {
  const w = dims.sightW, h = dims.sightH
  const pts = [[0, -h / 2]]
  const cornerArcs = [] // Indizes [von, bis] der Bogenpunkte an abgerundeten Ecken
  if (p.shape === 'rect') {
    pts.push([w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2], [-w / 2, -h / 2])
  } else if (p.shape === 'rounded') {
    const r = Math.max(1, Math.min(p.cornerRadius, w / 2 - 0.5, h / 2 - 0.5))
    const steps = Math.max(8, Math.ceil((r * Math.PI) / 2 / 1.5))
    const corner = (cx, cy, from) => {
      const start = pts.length - 1
      pushArc(pts, cx, cy, r, r, from, from + Math.PI / 2, steps)
      cornerArcs.push([start, pts.length - 1])
    }
    pts.push([w / 2 - r, -h / 2])
    corner(w / 2 - r, -h / 2 + r, -Math.PI / 2)
    pts.push([w / 2, h / 2 - r])
    corner(w / 2 - r, h / 2 - r, 0)
    pts.push([-w / 2 + r, h / 2])
    corner(-w / 2 + r, h / 2 - r, Math.PI / 2)
    pts.push([-w / 2, -h / 2 + r])
    corner(-w / 2 + r, -h / 2 + r, Math.PI)
  } else if (p.shape === 'arch') {
    // Unten eckig, oben ein Halbkreis (bei flachen Formaten eine halbe Ellipse).
    const rx = w / 2, ry = Math.min(w / 2, h * 0.6)
    const cy = h / 2 - ry
    const steps = Math.max(24, Math.ceil((Math.PI * (rx + ry)) / 2 / 1.5))
    pts.push([w / 2, -h / 2], [w / 2, cy])
    pushArc(pts, 0, cy, rx, ry, 0, Math.PI, steps)
    pts.push([-w / 2, -h / 2])
  } else {
    const rx = w / 2, ry = h / 2
    const perimeter = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)))
    const steps = Math.max(96, Math.ceil(perimeter / 1.5))
    pts.length = 0
    for (let i = 0; i < steps; i++) {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / steps
      pts.push([rx * Math.cos(a), ry * Math.sin(a)])
    }
  }
  // Doppelte Punkte (Bogenende auf Geradenanfang) heraus; der letzte Punkt nicht gleich dem ersten.
  const clean = []
  const keep = new Map()
  pts.forEach((pt, i) => {
    const last = clean[clean.length - 1]
    if (last && Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 1e-6) { keep.set(i, clean.length - 1); return }
    keep.set(i, clean.length)
    clean.push(pt)
  })
  while (clean.length > 3 && Math.hypot(clean[0][0] - clean[clean.length - 1][0], clean[0][1] - clean[clean.length - 1][1]) < 1e-6) clean.pop()
  return finishOutline(clean, cornerArcs.map(([a, b]) => [keep.get(a), keep.get(b)]))
}

function finishOutline(points, cornerArcs) {
  const n = points.length
  const cum = new Float64Array(n + 1)
  const tangents = [], normals = []
  for (let i = 0; i < n; i++) {
    const a = points[i], b = points[(i + 1) % n]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    cum[i + 1] = cum[i] + len
    const tx = (b[0] - a[0]) / len, ty = (b[1] - a[1]) / len
    tangents.push([tx, ty])
    normals.push([ty, -tx]) // gegen den Uhrzeigersinn: außen liegt rechts
  }
  const length = cum[n]
  const miters = [], sharp = []
  for (let i = 0; i < n; i++) {
    const e0 = normals[(i - 1 + n) % n], e1 = normals[i]
    const d = 1 + e0[0] * e1[0] + e0[1] * e1[1]
    miters.push([(e0[0] + e1[0]) / d, (e0[1] + e1[1]) / d])
    const turn = Math.acos(Math.max(-1, Math.min(1, e0[0] * e1[0] + e0[1] * e1[1])))
    sharp.push(turn > (12 * Math.PI) / 180)
  }
  const blocked = []
  for (const [a, b] of cornerArcs) blocked.push([cum[a], cum[b]])
  return { points, cum, tangents, normals, miters, sharp, length, cornerArcs: blocked, count: n }
}

/** Der Abschnitt, auf dem s liegt (s beliebig, wird auf den Umlauf gebracht). */
export function segmentAt(outline, s) {
  const L = outline.length
  let t = ((s % L) + L) % L
  const cum = outline.cum
  let lo = 0, hi = outline.count - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (cum[mid] <= t) lo = mid
    else hi = mid - 1
  }
  return { index: lo, local: t - cum[lo], wrapped: t }
}

/** Punkt, Richtung und Normale bei s; vertexMiter: liegt s auf einem Eckpunkt, gilt dessen Gehrungsvektor. */
export function evalOutline(outline, s, vertexMiter = true) {
  const { index, local } = segmentAt(outline, s)
  const a = outline.points[index]
  const t = outline.tangents[index], n = outline.normals[index]
  if (vertexMiter && local < 1e-7) return { point: a, tangent: t, normal: n, offset: outline.miters[index], vertex: index }
  const segLen = outline.cum[index + 1] - outline.cum[index]
  if (vertexMiter && segLen - local < 1e-7) {
    const next = (index + 1) % outline.count
    return { point: outline.points[next], tangent: t, normal: n, offset: outline.miters[next], vertex: next }
  }
  return { point: [a[0] + t[0] * local, a[1] + t[1] * local], tangent: t, normal: n, offset: n, vertex: -1 }
}

/** Der Umriss im Abstand u nach außen (negativ: nach innen), als Punktliste gegen den Uhrzeigersinn. */
export function offsetOutline(outline, u) {
  return outline.points.map((pt, i) => [pt[0] + outline.miters[i][0] * u, pt[1] + outline.miters[i][1] * u])
}

/** s der Mitte der oberen bzw. unteren Seite. Unten ist s = 0, oben (bei allen Formen symmetrisch) die Hälfte. */
export function sideCenter(outline, side) {
  return side === 'oben' ? outline.length / 2 : 0
}
