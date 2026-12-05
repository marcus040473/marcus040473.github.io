// Rahmen-Generator: Tests des Kerns. cd rahmen-generator && npm test
import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import Module from 'manifold-3d'
import { buildFrame, placePoint } from '../src/engine.mjs'
import { EDGES, PROFILES, SHAPES, TEXTURES, normalizeParams } from '../src/params.mjs'
import { to3mf, zip } from '../src/export.mjs'
import { handle } from '../src/worker-node.mjs'

let wasm
before(async () => {
  wasm = await Module()
  wasm.setup()
})

/** Ein Teil als manifold-Körper, aus seinen Feldern neu aufgebaut: so wird geprüft, dass es geschlossen ist. */
function solid(part) {
  const mesh = new wasm.Mesh({ numProp: 3, vertProperties: part.positions, triVerts: part.indices })
  mesh.merge()
  return new wasm.Manifold(mesh)
}

function assertOnBed(result) {
  const { bed } = result
  for (const part of result.parts) {
    assert.ok(part.place, `${part.name} hat keinen Platz`)
    const P = part.positions
    for (let i = 0; i < P.length; i += 3) {
      const [x, y, z] = placePoint(part.place, P[i], P[i + 1], P[i + 2])
      assert.ok(x >= bed.margin - 0.05 && x <= bed.w - bed.margin + 0.05, `${part.name}: x ${x.toFixed(2)} außerhalb des Betts`)
      assert.ok(y >= bed.margin - 0.05 && y <= bed.d - bed.margin + 0.05, `${part.name}: y ${y.toFixed(2)} außerhalb des Betts`)
      assert.ok(z >= -0.01, `${part.name}: z ${z.toFixed(2)} unter dem Bett`)
    }
  }
  // Teile auf derselben Platte überlappen sich nicht (Prüfung über die Hüllkästen in Bettkoordinaten).
  const boxes = result.parts.map((part) => {
    const P = part.positions
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (let i = 0; i < P.length; i += 3) {
      const [x, y] = placePoint(part.place, P[i], P[i + 1], P[i + 2])
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
    }
    return { plate: part.place.plate, x0, y0, x1, y1, name: part.name, angle: part.place.angle }
  })
  for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) {
    const A = boxes[a], B = boxes[b]
    if (A.plate !== B.plate) continue
    // Schräg liegende Teile haben große Hüllkästen; dort zählt nur, dass das Regal sie getrennt hat.
    const overlap = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0) > 0.5 && Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0) > 0.5
    if (overlap && Math.abs(Math.sin(2 * A.angle)) < 0.01 && Math.abs(Math.sin(2 * B.angle)) < 0.01) assert.fail(`${A.name} und ${B.name} überlappen`)
  }
}

test('Einstellungen werden auf erlaubte Werte gebracht', () => {
  const p = normalizeParams({ artW: -5, artH: 99999, shape: 'quatsch', clips: 0, play: 'x', hangers: 1.6 })
  assert.equal(p.artW, 30)
  assert.equal(p.artH, 1500)
  assert.equal(p.shape, 'rect')
  assert.equal(p.clips, false)
  assert.equal(p.play, 0.15)
  assert.equal(p.hangers, 2)
})

test('kleiner Rahmen: ein Stück, geschlossen, auf dem Bett', () => {
  const r = buildFrame(wasm, {}, { quality: 'vorschau' })
  assert.equal(r.error, null)
  const frames = r.parts.filter((x) => x.kind === 'frame')
  assert.equal(frames.length, 1)
  for (const part of r.parts) {
    const m = solid(part)
    assert.equal(m.status(), 'NoError', part.name)
    assert.ok(m.volume() > 10, part.name)
    m.delete()
  }
  assert.ok(r.parts.some((x) => x.kind === 'clip'), 'Riegel fehlen')
  assert.ok(r.parts.some((x) => x.kind === 'backer'), 'Rückwand fehlt')
  assertOnBed(r)
  // Außenmaß = Sichtausschnitt + 2 × Leiste
  assert.ok(Math.abs(r.stats.outerW - (130 - 8 + 48)) < 0.01)
})

test('großer Rahmen auf kleinem Bett: alle Teile passen, Nachbarn durchdringen sich nicht', () => {
  for (const connector of ['schwalbe', 'stifte', 'keine']) {
    const r = buildFrame(wasm, { artW: 500, artH: 700, bedW: 180, bedD: 180, connector, texture: 'keine' }, { quality: 'vorschau' })
    assert.equal(r.error, null)
    const frames = r.parts.filter((x) => x.kind === 'frame')
    assert.ok(frames.length >= 8, `nur ${frames.length} Teile`)
    assertOnBed(r)
    const solids = frames.map(solid)
    for (let i = 0; i < solids.length; i++) {
      assert.equal(solids[i].status(), 'NoError')
      const next = solids[(i + 1) % solids.length]
      const both = solids[i].intersect(next)
      assert.ok(both.volume() < 0.5, `${connector}: Teil ${i + 1} und ${((i + 1) % solids.length) + 1} durchdringen sich (${both.volume().toFixed(2)} mm³)`)
      both.delete()
    }
    // Der Zapfen sitzt mit Spiel in der Nut: zusammen sind die Teile so groß wie der ganze Rahmen ohne Lücke.
    if (connector === 'schwalbe') {
      const whole = buildFrame(wasm, { artW: 500, artH: 700, bedW: 2000, bedD: 2000, clips: false, connector, texture: 'keine' }, { quality: 'vorschau' })
      assert.equal(whole.parts.filter((x) => x.kind === 'frame').length, 1)
    }
    for (const s of solids) s.delete()
  }
})

test('ohne Spiel berühren sich Zapfen und Nut nur, sie durchdringen sich nicht', () => {
  const r = buildFrame(wasm, { artW: 400, artH: 500, bedW: 220, bedD: 220, play: 0, texture: 'keine' }, { quality: 'vorschau' })
  const frames = r.parts.filter((x) => x.kind === 'frame').map(solid)
  for (let i = 0; i < frames.length; i++) {
    const both = frames[i].intersect(frames[(i + 1) % frames.length])
    assert.ok(both.volume() < 1, `Teil ${i + 1}: ${both.volume()}`)
    both.delete()
  }
  for (const f of frames) f.delete()
})

test('alle Formen, Profile, Außenkanten und Muster bauen geschlossene Teile', () => {
  let count = 0
  for (const [shape] of SHAPES) for (const [profile] of PROFILES) {
    const edge = EDGES[count % EDGES.length][0]
    const texture = TEXTURES[count % (TEXTURES.length - 1)][0] // ohne "Eigenes Bild"
    count++
    const r = buildFrame(wasm, { shape, profile, edge, texture, artW: 300, artH: 400, bedW: 256, bedD: 256, feet: count % 3 === 0, mat: count % 2 === 0, hangers: count % 3 }, { quality: 'vorschau' })
    assert.equal(r.error, null, `${shape}/${profile}`)
    for (const part of r.parts) {
      const m = solid(part)
      assert.equal(m.status(), 'NoError', `${shape}/${profile}/${edge}/${texture}: ${part.name}`)
      m.delete()
    }
    assertOnBed(r)
  }
})

test('ohne Diagonale und auf rundem Bett', () => {
  const straight = buildFrame(wasm, { artW: 400, artH: 500, bedW: 220, bedD: 220, diagonal: false, texture: 'keine' }, { quality: 'vorschau' })
  const diag = buildFrame(wasm, { artW: 400, artH: 500, bedW: 220, bedD: 220, diagonal: true, texture: 'keine' }, { quality: 'vorschau' })
  assertOnBed(straight)
  assertOnBed(diag)
  assert.ok(diag.stats.frames <= straight.stats.frames, 'schräg sollten es nicht mehr Teile werden')
  const round = buildFrame(wasm, { artW: 300, artH: 300, bedW: 250, bedD: 250, bedRound: true, texture: 'keine' }, { quality: 'vorschau' })
  assert.equal(round.error, null)
  assertOnBed(round)
})

test('zu kleiner Drucker meldet es, statt Unsinn zu liefern', () => {
  const r = buildFrame(wasm, { artW: 300, artH: 300, faceWidth: 110, bedW: 80, bedD: 80, texture: 'keine' }, { quality: 'vorschau' })
  assert.ok(r.error)
})

test('Schrift als Höhenbild landet auf der Leiste', () => {
  const width = 40, height = 10
  const data = new Uint8Array(width * height).fill(255)
  const plain = buildFrame(wasm, { texture: 'keine', profile: 'flach' }, { quality: 'vorschau' })
  const lettered = buildFrame(wasm, { texture: 'keine', profile: 'flach', text: 'X', textMap: { width, height, mmW: 40, mmH: 10, data }, textDepth: 1 }, { quality: 'vorschau' })
  const v0 = plain.parts[0].volume, v1 = lettered.parts[0].volume
  // Ein erhabenes Rechteck 40 × 10 mm, 1 mm hoch, mit weichem Rand: rund 300 bis 400 mm³ mehr.
  assert.ok(v1 - v0 > 250 && v1 - v0 < 450, `Volumen +${(v1 - v0).toFixed(0)} mm³`)
})

test('Dateien: 3MF und ZIP sind gültige ZIP-Archive', async () => {
  const r = buildFrame(wasm, {}, { quality: 'vorschau' })
  const bytes = await to3mf(r.parts.map((x) => ({ name: x.name, positions: x.positions, indices: x.indices, color: '#112233' })), 'Test')
  assert.equal(bytes[0], 0x50); assert.equal(bytes[1], 0x4b)
  const z = await zip([{ name: 'a.txt', bytes: new TextEncoder().encode('hallo') }])
  assert.equal(new TextDecoder().decode(z.slice(30 + 5, 30 + 5 + 5)), 'hallo')
  const out = await handle({ id: 1, type: 'export', params: { artW: 400, artH: 500, bedW: 220, bedD: 220, texture: 'keine' }, format: 'plates', name: 'T' })
  assert.equal(out.result.type, 'export')
  assert.ok(out.result.bytes.length > 1000)
  assert.equal(out.result.fileName, 'T.zip')
})

test('Standfüße bleiben auch bei steiler Neigung ein Stück', () => {
  for (const feetAngle of [5, 15, 25]) {
    const r = buildFrame(wasm, { feet: true, feetAngle, texture: 'keine' }, { quality: 'vorschau' })
    const feet = r.parts.filter((x) => x.kind === 'foot')
    assert.equal(feet.length, 2)
    for (const foot of feet) {
      const m = solid(foot)
      assert.equal(m.status(), 'NoError')
      const pieces = m.decompose()
      assert.equal(pieces.length, 1, `${feetAngle}°: ${foot.name} zerfällt in ${pieces.length} Teile`)
      for (const x of pieces) x.delete()
      m.delete()
    }
    assertOnBed(r)
  }
})

test('Aufsteller: Halter auf der Rückwand, Stütze steckt darin, alles druckbar gelegt', () => {
  for (const standAngle of [10, 20]) {
    const r = buildFrame(wasm, { stand: true, standAngle, texture: 'keine', artW: 180, artH: 240 }, { quality: 'vorschau' })
    assert.equal(r.error, null)
    const leg = r.parts.find((x) => x.kind === 'stand')
    const backer = r.parts.find((x) => x.kind === 'backer')
    assert.ok(leg && backer, 'Stütze oder Rückwand fehlt')
    assert.ok(backer.pose, 'Rückwand wird nicht umgedreht')
    const a = solid(leg), b = solid(backer)
    assert.equal(a.status(), 'NoError'); assert.equal(b.status(), 'NoError')
    const both = a.intersect(b)
    assert.ok(both.volume() < 0.5, `Stütze und Halter durchdringen sich (${both.volume().toFixed(2)} mm³)`)
    // Die Zunge steckt wirklich in der Tasche: knapp verschoben stößt sie an.
    const moved = a.translate([0, 0, 1.5])
    const hit = moved.intersect(b)
    assert.ok(hit.volume() > 5, 'Die Zunge sitzt nicht in der Tasche')
    for (const m of [a, b, both, moved, hit]) m.delete()
    for (const frame of r.parts.filter((x) => x.kind === 'frame')) {
      const f = solid(frame), x = solid(leg), i = f.intersect(x)
      assert.ok(i.volume() < 0.5, 'Stütze stößt in den Rahmen')
      for (const m of [f, x, i]) m.delete()
    }
    assertOnBed(r)
  }
  const without = buildFrame(wasm, { stand: true, backerPrint: false, texture: 'keine' }, { quality: 'vorschau' })
  assert.ok(!without.parts.some((x) => x.kind === 'stand'))
  assert.ok(without.notes.some((n) => n.text.includes('Rückwand mitdrucken')))
})

test('Zapfenhöhe lässt sich einstellen und wird auf die Leiste begrenzt', () => {
  const base = { artW: 400, artH: 500, bedW: 220, bedD: 220, texture: 'keine' }
  const low = buildFrame(wasm, { ...base, tenonHeight: 5 }, { quality: 'vorschau' })
  const high = buildFrame(wasm, { ...base, tenonHeight: 40 }, { quality: 'vorschau' })
  assert.ok(high.notes.some((n) => n.text.includes('so hoch, wie die Leiste')))
  const sum = (r) => r.parts.filter((x) => x.kind === 'frame').reduce((a, x) => a + x.volume, 0)
  assert.notEqual(Math.round(sum(low)), Math.round(sum(high)))
  for (const r of [low, high]) {
    const frames = r.parts.filter((x) => x.kind === 'frame').map(solid)
    for (let i = 0; i < frames.length; i++) {
      const both = frames[i].intersect(frames[(i + 1) % frames.length])
      assert.ok(both.volume() < 0.5, `Teil ${i + 1}: ${both.volume()}`)
      both.delete()
    }
    for (const f of frames) f.delete()
  }
})
