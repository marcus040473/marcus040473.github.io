// Rahmen-Generator: das Profil, der Querschnitt einer Leiste. u zählt von der Kante des Sichtausschnitts nach
// außen, v von der Rückseite nach vorn. Die Sichtseite ist eine Höhe über t (0 = Außenkante, 1 = Innenkante);
// jede Form liefert dazu einen Anteil f(t) zwischen der niedrigsten und der höchsten Stelle.

const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
const ramp = (t, at, width) => smooth((t - at) / width + 0.5)

/**
 * Die Formen. breaks: Stellen in t, an denen die Form einen Knick hat (dort liegt immer ein Punkt).
 * Die Breite eines Übergangs ist in Millimetern angegeben und wird über die Leistenbreite w umgerechnet.
 */
const SHAPES = {
  flach: { f: () => 1, curved: false, breaks: () => [] },
  schraeg: { f: (t) => 1 - t, curved: false, breaks: () => [] },
  ansteigend: { f: (t) => t, curved: false, breaks: () => [] },
  hohlkehle: { f: (t) => 1 - Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t))), curved: true, breaks: () => [] },
  wulst: { f: (t) => Math.sqrt(Math.max(0, 1 - (2 * t - 1) * (2 * t - 1))), curved: true, breaks: () => [] },
  karnies: {
    // Eine S-Linie von außen hoch nach innen tief, innen ein kleiner Rundstab als Abschluss.
    f: (t) => (t < 0.8 ? 0.2 + 0.8 * (0.5 + 0.5 * Math.cos((Math.PI * t) / 0.8)) : 0.2 + 0.28 * Math.sin((Math.PI * (t - 0.8)) / 0.2)),
    curved: true,
    breaks: () => [0.8],
  },
  stufen: {
    f: (t, w) => {
      const k = 0.35 / w
      return 1 - 0.4 * ramp(t, 1 / 3, k) - 0.4 * ramp(t, 2 / 3, k)
    },
    curved: false,
    breaks: (w) => { const k = 0.175 / w; return [1 / 3 - k, 1 / 3 + k, 2 / 3 - k, 2 / 3 + k] },
  },
  perlstab: {
    // Außen ein hoher Rand, dann eine flache Platte, innen ein Rundstab.
    f: (t, w) => {
      const k = 0.35 / w
      const plate = 1 - 0.45 * ramp(t, 0.14, k)
      if (t < 0.74) return plate
      return 0.55 + 0.4 * Math.sin((Math.PI * (t - 0.74)) / 0.26)
    },
    curved: true,
    breaks: (w) => { const k = 0.175 / w; return [0.14 - k, 0.14 + k, 0.74] },
  },
  rinne: {
    f: (t) => (t < 0.15 || t > 0.85 ? 1 : 1 - 0.85 * Math.sin((Math.PI * (t - 0.15)) / 0.7)),
    curved: true,
    breaks: () => [0.15, 0.85],
  },
}

export function profileShape(name) {
  return SHAPES[name] ?? SHAPES.flach
}

/**
 * Die Stellen quer über die Sichtseite, an denen gerechnet wird, als t von außen (0) nach innen (1).
 * step: Abstand in mm für Muster und Schrift, 0 = nur so fein, wie die Form es verlangt.
 */
export function acrossSamples(p, dims, step) {
  const w = dims.faceWidth
  const shape = profileShape(p.profile)
  const n = step > 0 ? Math.max(8, Math.ceil(w / step)) : shape.curved ? 40 : 6
  const set = new Set()
  for (let i = 0; i <= n; i++) set.add(i / n)
  for (const b of shape.breaks(w)) if (b > 0 && b < 1) set.add(b)
  const c = p.edgeBreak
  if (c > 0) for (const b of [c / w, 1 - c / w]) if (b > 0 && b < 1) set.add(b)
  const list = [...set].sort((a, b) => a - b)
  // Zu dicht beieinander liegende Stellen zusammenlegen: die Fläche bleibt so ohne Splitter.
  const out = [list[0]]
  for (const t of list.slice(1)) if (t - out[out.length - 1] > 0.02 / w) out.push(t)
  out[out.length - 1] = 1
  return out
}

/**
 * Höhe der Sichtseite bei t, ohne Muster. wOut: Breite der Leiste an dieser Stelle (mit gewellter Außenkante
 * breiter als die Grundbreite). Nie niedriger als minFace, damit die Lippe über dem Falz trägt; nur die
 * gebrochene Kante darf an den Rändern darunter gehen.
 */
export function faceHeight(p, dims, t, wOut) {
  const shape = profileShape(p.profile)
  const top = dims.height
  const low = Math.max(dims.minFace, top - p.relief)
  let v = low + (top - low) * shape.f(t, dims.faceWidth)
  v = Math.max(v, dims.minFace)
  const c = p.edgeBreak
  if (c > 0) {
    const fromOuter = t * wOut, fromInner = (1 - t) * wOut
    v -= Math.max(0, c - fromOuter) + Math.max(0, c - fromInner)
  }
  return Math.max(v, dims.rabbet + dims.chamfer + 0.4)
}

/**
 * Der ganze Querschnitt als geschlossenes Vieleck (u, v) gegen den Uhrzeigersinn, für eine Stelle mit der
 * Breite wOut und den Höhen heights (eine je Stelle aus acrossSamples). Reihenfolge: Falzwand unten, Außenkante
 * unten, über die Sichtseite von außen nach innen, Lippe vorn, Falzdecke, Falzwand.
 */
export function crossSection(dims, ts, heights, wOut) {
  const poly = [[dims.lipU, 0], [wOut, 0]]
  for (let j = 0; j < ts.length; j++) poly.push([wOut * (1 - ts[j]), heights[j]])
  poly.push([0, dims.rabbet + dims.chamfer], [dims.lipU, dims.rabbet])
  return poly
}

/** Zahl der Punkte im Querschnitt bei n Stellen quer über die Sichtseite. */
export const crossSectionSize = (n) => n + 4
