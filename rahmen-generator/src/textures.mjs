// Rahmen-Generator: Oberflächenmuster und Außenkanten. Ein Muster ist eine Höhe zwischen 0 und 1 über der
// abgewickelten Sichtseite: x läuft entlang der Leiste (mm), y quer von der Innenkante nach außen (mm).
// Alles ist aus einfachen Funktionen gebaut, ohne Bilddateien; nur "Eigenes Bild" liest ein Graustufenbild.

const TAU = Math.PI * 2

function hash2(x, y) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function valueNoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y)
  const fx = x - xi, fy = y - yi
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1)
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
}

function fbm(x, y, octaves = 3) {
  let sum = 0, amp = 0.5, norm = 0
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(x, y)
    norm += amp
    x *= 2.03; y *= 2.03; amp *= 0.5
  }
  return sum / norm
}

/** Abstand zum nächsten und zweitnächsten Zellpunkt (Voronoi), in Zellengrößen. */
function cells(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y)
  let d1 = 9, d2 = 9
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i + 0.15 + 0.7 * hash2(xi + i, yi + j)
    const cy = yi + j + 0.15 + 0.7 * hash2(yi + j + 917, xi + i - 331)
    const d = Math.hypot(x - cx, y - cy)
    if (d < d1) { d2 = d1; d1 = d } else if (d < d2) d2 = d
  }
  return [d1, d2]
}

const tri = (x) => Math.abs(((x % 1) + 1) % 1 - 0.5) * 2 // 1 an den ganzen Zahlen, 0 dazwischen
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** Ein Muster als Funktion (x, y) -> 0..1. scale streckt es; image ist { width, height, data } in Grauwerten. */
export function textureFunction(name, scale = 1, image = null) {
  const k = 1 / Math.max(0.05, scale)
  switch (name) {
    case 'holz':
      // Jahresringe, längs der Leiste gestreckt und vom Rauschen verbogen, dazu feine Poren.
      return (x, y) => {
        const bend = fbm(x * 0.012 * k, y * 0.09 * k) * 6 + Math.sin(x * 0.004 * k) * 2
        const ring = 0.5 + 0.5 * Math.cos(TAU * ((y * k + bend) / 2.2))
        const pores = fbm(x * 0.6 * k, y * 2.5 * k, 2)
        return Math.min(1, Math.pow(ring, 1.6) * 0.8 + pores * 0.25)
      }
    case 'riefen':
      return (x, y) => 0.5 + 0.5 * Math.cos((TAU * y * k) / 2.4)
    case 'quer':
      return (x) => 0.5 + 0.5 * Math.cos((TAU * x * k) / 2.4)
    case 'raendel':
      return (x, y) => {
        const p = 3 * scale
        return 1 - Math.max(tri((x + y) / p), tri((x - y) / p))
      }
    case 'hammerschlag':
      return (x, y) => {
        const [d1] = cells((x * k) / 4.5, (y * k) / 4.5)
        return Math.min(1, d1 * d1 * 2.2)
      }
    case 'zellen':
      return (x, y) => {
        const [d1, d2] = cells((x * k) / 6, (y * k) / 6)
        return smooth(0.02, 0.16, d2 - d1)
      }
    case 'waben':
      return (x, y) => {
        // Sechsecke: Abstand zur Kante der Wabe, die Kante als Steg.
        const px = x / (5 * scale), py = y / (5 * scale), r = 1.7320508
        const mod = (a, m) => a - m * Math.floor(a / m)
        const a0 = mod(px, 1) - 0.5, a1 = mod(py, r) - r / 2
        const b0 = mod(px - 0.5, 1) - 0.5, b1 = mod(py - r / 2, r) - r / 2
        const use = a0 * a0 + a1 * a1 < b0 * b0 + b1 * b1
        const gx = Math.abs(use ? a0 : b0), gy = Math.abs(use ? a1 : b1)
        const d = Math.max(gx * 0.5 + gy * 0.8660254, gx) // 0 in der Mitte, 0,5 an der Kante
        return smooth(0.39, 0.47, d)
      }
    case 'wellen':
      return (x, y) => 0.5 + 0.5 * Math.sin(TAU * ((x * k) / 9 + 0.35 * Math.sin((TAU * y * k) / 14)))
    case 'punkte':
      return (x, y) => {
        const s = 4 * scale
        const gx = x / s, gy = y / s
        const row = Math.floor(gy)
        const off = row % 2 ? 0.5 : 0
        const dx = ((gx + off) % 1 + 1) % 1 - 0.5, dy = (gy % 1 + 1) % 1 - 0.5
        const r = Math.hypot(dx, dy) / 0.36
        return r >= 1 ? 0 : Math.sqrt(1 - r * r)
      }
    case 'bild':
      if (!image) return null
      return (x, y, width) => {
        // Das Bild füllt die Leiste in der Breite und wiederholt sich entlang, im eigenen Seitenverhältnis.
        const tile = (width * image.width) / image.height * scale
        const u = (((x / tile) % 1) + 1) % 1
        const v = Math.min(1, Math.max(0, y / width))
        return sampleGray(image, u * image.width - 0.5, (1 - v) * image.height - 0.5)
      }
    default:
      return null
  }
}

/** Ein Grauwert 0..1 aus einem Bild { width, height, data }, bilinear, am Rand fortgesetzt. */
export function sampleGray(img, px, py) {
  const w = img.width, h = img.height
  const x = Math.min(w - 1, Math.max(0, px)), y = Math.min(h - 1, Math.max(0, py))
  const x0 = Math.floor(x), y0 = Math.floor(y)
  const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1)
  const fx = x - x0, fy = y - y0
  const d = img.data
  const a = d[y0 * w + x0], b = d[y0 * w + x1], c = d[y1 * w + x0], e = d[y1 * w + x1]
  return ((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + e * fx) * fy) / 255
}

/** Außenkante: wie weit sie an der Stelle s über die Grundbreite hinausgeht (0..amp). */
export function edgeFunction(name, amp, pitch, length) {
  if (name === 'glatt' || !(amp > 0)) return () => 0
  // So viele Wiederholungen, dass der Umlauf aufgeht.
  const count = Math.max(3, Math.round(length / pitch))
  const period = length / count
  switch (name) {
    case 'wellen': return (s) => amp * (0.5 - 0.5 * Math.cos((TAU * s) / period))
    case 'boegen': return (s) => { const f = ((s / period) % 1 + 1) % 1; return amp * Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2)) }
    case 'perlen': return (s) => { const f = ((s / period) % 1 + 1) % 1; return amp * Math.pow(Math.max(0, 1 - (2 * f - 1) ** 2), 0.35) }
    case 'zacken': return (s) => amp * tri(s / period + 0.5)
    default: return () => 0
  }
}
