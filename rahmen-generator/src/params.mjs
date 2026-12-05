// Rahmen-Generator: alle Einstellungen, ihre Grenzen und Vorgaben. Reine Daten, keine Geometrie.
// Längen in Millimetern. "Bild" ist, was in den Falz kommt; ohne Passepartout das Foto selbst.

export const FORMATS = [
  ['9 × 13 cm', 90, 130],
  ['10 × 15 cm', 100, 150],
  ['13 × 18 cm', 130, 180],
  ['15 × 20 cm', 150, 200],
  ['18 × 24 cm', 180, 240],
  ['20 × 30 cm', 200, 300],
  ['A5', 148, 210],
  ['A4', 210, 297],
  ['24 × 30 cm', 240, 300],
  ['30 × 40 cm', 300, 400],
  ['A3', 297, 420],
  ['40 × 50 cm', 400, 500],
  ['A2', 420, 594],
  ['50 × 70 cm', 500, 700],
  ['A1', 594, 841],
  ['Poster 61 × 91,5 cm', 610, 915],
  ['Quadrat 20 cm', 200, 200],
  ['Quadrat 30 cm', 300, 300],
]

export const SHAPES = [
  ['rect', 'Rechteck'],
  ['rounded', 'Abgerundet'],
  ['arch', 'Bogen oben'],
  ['oval', 'Oval / Kreis'],
]

export const PROFILES = [
  ['flach', 'Flach'],
  ['schraeg', 'Schräg nach innen'],
  ['ansteigend', 'Ansteigend nach innen'],
  ['hohlkehle', 'Hohlkehle'],
  ['wulst', 'Wulst (halbrund)'],
  ['karnies', 'Karnies (S-Linie)'],
  ['stufen', 'Stufen'],
  ['perlstab', 'Plattleiste mit Perlstab'],
  ['rinne', 'Rinne'],
]

export const EDGES = [
  ['glatt', 'Glatt'],
  ['wellen', 'Wellen'],
  ['boegen', 'Bögen'],
  ['perlen', 'Perlen'],
  ['zacken', 'Zacken'],
]

export const TEXTURES = [
  ['keine', 'Keine'],
  ['holz', 'Holzmaserung'],
  ['riefen', 'Riefen längs'],
  ['quer', 'Riefen quer'],
  ['raendel', 'Rändel'],
  ['hammerschlag', 'Hammerschlag'],
  ['zellen', 'Zellen'],
  ['waben', 'Waben'],
  ['wellen', 'Wellen'],
  ['punkte', 'Noppen'],
  ['bild', 'Eigenes Bild'],
]

export const GLASS = [
  ['keins', 'Kein Glas', 0],
  ['folie', 'Klarsichtfolie 0,5 mm', 0.5],
  ['acryl1', 'Acrylglas 1 mm', 1],
  ['acryl2', 'Acrylglas 2 mm', 2],
  ['glas2', 'Glas 2 mm', 2],
  ['glas3', 'Glas 3 mm', 3],
]

export const CONNECTORS = [
  ['schwalbe', 'Schwalbenschwanz, angeformt'],
  ['stifte', 'Filament-Stifte 1,75 mm'],
  ['keine', 'Keine (kleben)'],
]

export const QUALITIES = [
  ['vorschau', 'Vorschau'],
  ['standard', 'Standard'],
  ['fein', 'Fein'],
]

export const TEXT_FONTS = [
  ['sans', 'Serifenlos', '600 100px system-ui, "Segoe UI", Roboto, Arial, sans-serif'],
  ['serif', 'Antiqua', '600 100px Georgia, "Times New Roman", serif'],
  ['schreib', 'Schreibschrift', 'italic 600 100px "Segoe Script", "Brush Script MT", "Snell Roundhand", cursive'],
  ['mono', 'Schreibmaschine', '600 100px "Courier New", Courier, monospace'],
]

/** Grenzen der Zahlen: [kleinster, größter Wert, Schritt]. */
export const LIMITS = {
  artW: [30, 1500, 1],
  artH: [30, 1500, 1],
  overlap: [2, 15, 0.5],
  matBorder: [5, 150, 1],
  matThickness: [0.8, 3, 0.1],
  artThickness: [0, 5, 0.1],
  backerThickness: [1.2, 5, 0.1],
  cornerRadius: [2, 200, 1],
  faceWidth: [10, 120, 0.5],
  height: [5, 60, 0.5],
  relief: [0, 40, 0.5],
  edgeBreak: [0, 3, 0.1],
  edgeAmp: [0.5, 15, 0.5],
  edgePitch: [6, 80, 1],
  texDepth: [0.2, 2.5, 0.1],
  texScale: [0.3, 4, 0.1],
  textHeight: [4, 60, 1],
  textDepth: [0.3, 2, 0.1],
  bedW: [80, 1000, 1],
  bedD: [80, 1000, 1],
  bedH: [20, 1000, 1],
  bedMargin: [0, 20, 1],
  play: [0, 0.6, 0.05],
  feetAngle: [5, 25, 1],
  tenonHeight: [0, 40, 0.5],
  standAngle: [8, 30, 1],
  hangers: [0, 2, 1],
}

export const DEFAULTS = {
  // Bild
  artW: 130,
  artH: 180,
  overlap: 4,
  mat: false,
  matBorder: 30,
  matThickness: 1.2,
  matPrint: true,
  glass: 'acryl1',
  artThickness: 0.3,
  backerPrint: true,
  backerThickness: 2,
  // Form
  shape: 'rect',
  cornerRadius: 20,
  // Profil
  profile: 'karnies',
  faceWidth: 24,
  height: 16,
  relief: 6,
  edgeBreak: 0.6,
  lipChamfer: false,
  // Außenkante
  edge: 'glatt',
  edgeAmp: 3,
  edgePitch: 20,
  // Oberfläche
  texture: 'holz',
  texDepth: 0.6,
  texScale: 1,
  image: null, // { width, height, data: Uint8Array (Grauwerte) }
  // Schrift
  text: '',
  textFont: 'serif',
  textSide: 'unten',
  textHeight: 9,
  textDepth: 0.8,
  textRaised: true,
  textMap: null, // { width, height, mmW, mmH, data: Uint8Array } vom Browser gezeichnet
  // Drucker
  printer: 'Bambu Lab|A1',
  bedW: 256,
  bedD: 256,
  bedH: 256,
  bedRound: false,
  bedMargin: 5,
  play: 0.15,
  diagonal: true,
  connector: 'schwalbe',
  tenonHeight: 0, // 0 = so hoch, wie die Leiste es erlaubt
  tenonTaper: true, // Zapfen und Nut leicht konisch: unten am Rücken ohne Spiel, klemmt beim Eindrücken
  // Zubehör
  clips: true,
  clipWedge: true, // Riegel steigen zur Spitze hin an und drücken die Rückwand an
  hangers: 1,
  feet: false,
  feetAngle: 15,
  stand: false, // Aufsteller: Halter auf der Rückwand und eine eingesteckte Stütze
  standAngle: 15,
  // Ausgabe
  quality: 'standard',
}

const enums = {
  shape: SHAPES, profile: PROFILES, edge: EDGES, texture: TEXTURES, glass: GLASS, connector: CONNECTORS,
  quality: QUALITIES, textFont: TEXT_FONTS, textSide: [['unten'], ['oben']],
}

/** Einstellungen von außen (Seite, Datei, Test) auf erlaubte Werte gebracht; Unbekanntes fällt weg. */
export function normalizeParams(input = {}) {
  const p = { ...DEFAULTS }
  for (const key of Object.keys(DEFAULTS)) {
    if (!(key in input) || input[key] === undefined) continue
    const value = input[key]
    const def = DEFAULTS[key]
    if (LIMITS[key]) {
      const n = Number(value)
      if (Number.isFinite(n)) p[key] = Math.min(LIMITS[key][1], Math.max(LIMITS[key][0], n))
    } else if (enums[key]) {
      if (enums[key].some((entry) => entry[0] === value)) p[key] = value
    } else if (typeof def === 'boolean') {
      p[key] = Boolean(value)
    } else if (typeof def === 'string') {
      p[key] = String(value).slice(0, 200)
    } else if (key === 'image' || key === 'textMap') {
      if (value && value.width > 0 && value.height > 0 && value.data && value.data.length >= value.width * value.height) p[key] = value
    }
  }
  p.hangers = Math.round(p.hangers)
  return p
}

export function glassThickness(p) {
  return GLASS.find((g) => g[0] === p.glass)?.[2] ?? 0
}

/** Feste Maße der Bauweise, an einer Stelle. */
export const BUILD = {
  clipFloor: 1.0,      // Boden unter der Riegeltasche
  clipThickness: 1.6,  // Dicke des Schieberiegels
  clipWidth: 10,
  clipDepth: 4,        // so tief greift der Riegel in die Falzwand
  clipReach: 8,        // so weit liegt er auf der Rückwand
  lipMin: 1.2,         // dünnste Stelle der Lippe über dem Falz
  paperPlay: 0.5,      // Luft für Bild und Glas im Falz, je Seite
  stackPlay: 0.3,      // Luft in der Tiefe
  matOverlap: 2,       // so weit liegt das Passepartout über dem Foto
  partGap: 4,          // Abstand der Teile auf der Platte
  density: 1.24,       // PLA, g/cm³
}
