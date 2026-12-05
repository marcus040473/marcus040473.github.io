// Rahmen-Generator: die Aufteilung in druckbare Teile. Ein Teil ist ein Stück des Rings von a bis b (in s).
// Es passt, wenn sein Grundriss in irgendeiner Drehung aufs Bett geht, auch schräg über die Diagonale.
// Gesucht wird die kleinste Zahl von Teilen; Schnitte liegen nie in Ecken, unter Schrift oder an Aufhängern,
// und zum Schluss werden die Teile so gleich lang wie möglich gemacht.

import { evalOutline } from './outline.mjs'

const mod = (a, m) => ((a % m) + m) % m

/** Konvexe Hülle (Andrew), Punkte [x, y]. */
export function convexHull(points) {
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (pts.length < 3) return pts
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower = [], upper = []
  for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p) }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p) }
  upper.pop(); lower.pop()
  return lower.concat(upper)
}

/** Ausmaße eines Punkthaufens, um angle gedreht: [Breite, Tiefe, minX, minY] im gedrehten System. */
export function rotatedBox(points, angle) {
  const c = Math.cos(angle), s = Math.sin(angle)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [x, y] of points) {
    const rx = x * c - y * s, ry = x * s + y * c
    if (rx < x0) x0 = rx; if (rx > x1) x1 = rx
    if (ry < y0) y0 = ry; if (ry > y1) y1 = ry
  }
  return [x1 - x0, y1 - y0, x0, y0]
}

/**
 * Die Drehungen, in denen ein Grundriss aufs Bett passt; die mit der kleinsten Fläche zuerst.
 * bed: { w, d } nutzbar. diagonal: auch beliebige Winkel, sonst nur die eigene Ausrichtung der Teile
 * (an den Kanten der Hülle, wie ein Teil von selbst liegt) und um 90° gedreht.
 */
export function fitAngles(hull, bed, diagonal) {
  const angles = new Set()
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length]
    const ang = -Math.atan2(b[1] - a[1], b[0] - a[0])
    angles.add(mod(ang, Math.PI))
    angles.add(mod(ang + Math.PI / 2, Math.PI))
  }
  if (diagonal) for (let k = 0; k < 180; k++) angles.add((k * Math.PI) / 180)
  const fits = []
  for (const angle of angles) {
    const [w, d] = rotatedBox(hull, angle)
    if (w <= bed.w + 1e-6 && d <= bed.d + 1e-6) fits.push({ angle, w, d, area: w * d })
    else if (w <= bed.d + 1e-6 && d <= bed.w + 1e-6) fits.push({ angle: angle + Math.PI / 2, w: d, d: w, area: w * d })
  }
  if (diagonal && !fits.length) {
    // Feinere Suche nur dort, wo es knapp ist: um die besten Winkel herum in Zehntelgrad.
    let best = null
    for (const angle of angles) {
      const [w, d] = rotatedBox(hull, angle)
      const over = Math.max(w - bed.w, d - bed.d)
      if (!best || over < best.over) best = { angle, over }
    }
    if (best && best.over < 15) {
      for (let k = -10; k <= 10; k++) {
        const angle = best.angle + (k * Math.PI) / 1800
        const [w, d] = rotatedBox(hull, angle)
        if (w <= bed.w && d <= bed.d) fits.push({ angle, w, d, area: w * d })
      }
    }
  }
  fits.sort((x, y) => x.area - y.area)
  return fits
}

/** Passt der Grundriss in irgendeiner Drehung? Bricht beim ersten Treffer ab (für die Suche nach Schnitten). */
export function fitsSomehow(hull, bed, diagonal) {
  const test = (angle) => {
    const [w, d] = rotatedBox(hull, angle)
    return (w <= bed.w + 1e-6 && d <= bed.d + 1e-6) || (w <= bed.d + 1e-6 && d <= bed.w + 1e-6)
  }
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length]
    if (test(-Math.atan2(b[1] - a[1], b[0] - a[0]))) return true
  }
  if (!diagonal) return false
  for (let k = 0; k < 90; k++) if (test((k * Math.PI) / 180)) return true
  return false
}

/** Grundriss eines Stücks von a bis b: Innenkante und Außenkante, dazu der Zapfen am Ende (extra in s). */
export function pieceFootprint(ctx, a, b, extra = 0) {
  const { outline } = ctx
  const L = outline.length
  const pts = []
  const wMax = ctx.dims.faceMax
  const add = (s, miter) => {
    const ev = evalOutline(outline, s, miter)
    pts.push(ev.point, [ev.point[0] + ev.offset[0] * wMax, ev.point[1] + ev.offset[1] * wMax])
  }
  add(a, false)
  // Ecken genau, dazwischen alle 5 mm (auf Bögen genügt das, die Hülle ändert sich darunter kaum).
  for (let lap = Math.floor(a / L) - 1; lap <= Math.floor(b / L) + 1; lap++) {
    for (let i = 0; i < outline.count; i++) {
      if (!outline.sharp[i]) continue
      const s = outline.cum[i] + lap * L
      if (s > a && s < b) add(s, true)
    }
  }
  for (let s = a + 5; s < b; s += 5) add(s, false)
  add(b, false)
  if (extra > 0) {
    const ev = evalOutline(outline, b, false)
    const q = [ev.point[0] + ev.tangent[0] * extra, ev.point[1] + ev.tangent[1] * extra]
    pts.push(q, [q[0] + ev.offset[0] * wMax, q[1] + ev.offset[1] * wMax])
  }
  return convexHull(pts)
}

/** Der ganze Ring als Grundriss. */
export function ringFootprint(ctx) {
  const { outline, dims } = ctx
  const pts = outline.points.map((pt, i) => [pt[0] + outline.miters[i][0] * dims.faceMax, pt[1] + outline.miters[i][1] * dims.faceMax])
  return convexHull(pts)
}

/** Liegt s in einem gesperrten Bereich? blocked: [[von, bis]] auf dem Umlauf (von > bis heißt über 0 hinweg). */
function isBlocked(blocked, L, s) {
  const t = mod(s, L)
  for (const [x, y] of blocked) {
    const a = mod(x, L), b = mod(y, L)
    if (a <= b ? t >= a && t <= b : t >= a || t <= b) return true
  }
  return false
}

/** Die größte erlaubte Stelle in (lo, hi]; null, wenn es keine gibt. */
function lastAllowed(blocked, L, lo, hi) {
  let s = hi
  for (let guard = 0; guard < 400 && s > lo; guard++) {
    if (!isBlocked(blocked, L, s)) return s
    s -= 0.5
  }
  return null
}

/**
 * Die Schnitte. Liefert { cuts: [s...] aufsteigend, oder [] für einen Ring aus einem Stück, angle: Drehung
 * auf dem Bett je Teil } oder { error }.
 * ctx braucht outline, dims; bed { w, d }; extra = Länge des Zapfens; blocked = gesperrte Bereiche.
 */
export function planCuts(ctx, bed, { diagonal = true, extra = 0, blocked = [], minPiece = 30 } = {}) {
  const L = ctx.outline.length
  if (fitsSomehow(ringFootprint(ctx), bed, diagonal)) return { cuts: [] }
  const fits = (a, b) => fitsSomehow(pieceFootprint(ctx, a, b, extra), bed, diagonal)
  // Längstes passendes Stück ab a, auf 0,5 mm genau (längere Stücke passen nie besser als kürzere).
  const longest = (a, limit) => {
    let lo = 0, hi = Math.min(limit, L)
    if (fits(a, a + hi)) return hi
    if (!fits(a, a + minPiece)) return 0
    lo = minPiece
    while (hi - lo > 0.5) {
      const mid = (lo + hi) / 2
      if (fits(a, a + mid)) lo = mid
      else hi = mid
    }
    return lo
  }
  const greedy = (start, limit = Infinity) => {
    const cuts = [start]
    let at = start
    for (let guard = 0; guard < 200; guard++) {
      if (cuts.length >= limit) return null // schon schlechter als die beste Lösung
      const remaining = start + L - at
      const reach = longest(at, remaining)
      if (reach >= remaining - 1e-6) return cuts
      if (reach < minPiece) return null
      const next = lastAllowed(blocked, L, at + minPiece, at + reach)
      if (next === null) return null
      cuts.push(next)
      at = next
    }
    return null
  }
  // Startpunkte: über den Umlauf verteilt, nur erlaubte.
  const starts = []
  const tries = 24
  for (let k = 0; k < tries; k++) {
    const s = (k * L) / tries
    if (!isBlocked(blocked, L, s)) starts.push(s)
  }
  // Auch Mitten der erlaubten Bereiche, damit kurze Geraden zwischen Ecken nicht übersehen werden.
  for (let s = 0; s < L; s += 2) if (!isBlocked(blocked, L, s) && isBlocked(blocked, L, s - 2)) starts.push(s + 0.5)
  let bestLen = Infinity
  let best = null
  for (const s of starts) {
    const cuts = greedy(s, bestLen)
    if (!cuts) continue
    if (!best || cuts.length < best.length) { best = cuts; bestLen = cuts.length }
  }
  if (!best) return { error: 'too-small' }
  const cuts = balance(best.map((s) => mod(s, L)).sort((x, y) => x - y), L, fits, blocked)
  return { cuts }
}

/** Schnitte zur Mitte ihrer Nachbarn schieben, solange beide Stücke passen: gleich lange Teile. */
function balance(cuts, L, fits, blocked) {
  const n = cuts.length
  if (n < 2) return cuts
  const c = cuts.slice()
  for (let round = 0; round < 24; round++) {
    let moved = false
    for (let i = 0; i < n; i++) {
      const prev = i === 0 ? c[n - 1] - L : c[i - 1]
      const next = i === n - 1 ? c[0] + L : c[i + 1]
      const target = (prev + next) / 2
      const cur = c[i]
      if (Math.abs(target - cur) < 0.5) continue
      // Schrittweise hin, so weit es geht.
      for (const f of [1, 0.5, 0.25]) {
        const s = cur + (target - cur) * f
        if (isBlocked(blocked, L, s)) continue
        if (fits(prev, s) && fits(s, next)) { c[i] = s; moved = true; break }
      }
    }
    if (!moved) break
  }
  return c.map((s) => mod(s, L)).sort((x, y) => x - y)
}

/** Die Teile aus den Schnitten: [{ a, b }] mit b > a (b darf über L hinausgehen). */
export function piecesFromCuts(cuts, L) {
  if (!cuts.length) return [{ a: 0, b: L, closed: true }]
  if (cuts.length === 1) return [{ a: cuts[0], b: cuts[0] + L, closed: false }]
  return cuts.map((a, i) => ({ a, b: i === cuts.length - 1 ? cuts[0] + L : cuts[i + 1], closed: false }))
}

export { isBlocked }
