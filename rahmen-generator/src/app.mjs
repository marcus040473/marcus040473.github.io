// Rahmen-Generator: die Seite. Baut die Schubladen mit den Einstellungen, schickt sie an den Worker, zeigt das
// Ergebnis in drei Ansichten (Rahmen, auseinander, Druckplatten) und holt die Dateien.

import { CONNECTORS, DEFAULTS, EDGES, FORMATS, GLASS, LIMITS, PROFILES, QUALITIES, SHAPES, TEXT_FONTS, TEXTURES, normalizeParams } from './params.mjs'
import { PRINTERS } from './printers.mjs'
import { frameDims } from './outline.mjs'
import { acrossSamples, crossSection, faceHeight } from './profile.mjs'
import { createRenderer, placeMatrix } from './renderer.mjs'
import WORKER_SOURCE from 'worker-source'

const STORE = 'rahmen-generator.v1'
const FRAME_COLORS = [
  ['Nussbaum', '#6B4426'], ['Eiche', '#B88A55'], ['Kirsche', '#8E4A2E'], ['Schwarz', '#2A2A2C'], ['Weiß', '#ECE9E3'],
  ['Grau', '#8B8F94'], ['Gold', '#C9A227'], ['Silber', '#B9BCC0'], ['Rot', '#A8322D'], ['Grün', '#3F6B4A'], ['Blau', '#2F4F7F'],
]
const MAT_COLORS = [['Weiß', '#F4F1EA'], ['Creme', '#EADFC8'], ['Schwarz', '#232325'], ['Grau', '#9A9EA3'], ['Salbei', '#A9B8A0']]

const hexRgb = (hex) => [1, 3, 5].map((i) => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2))
const $ = (sel) => document.querySelector(sel)
const el = (tag, props = {}, ...children) => {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v
    else if (k === 'dataset') Object.assign(node.dataset, v)
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v)
    else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v === true ? '' : v)
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) node.append(c.nodeType ? c : document.createTextNode(String(c)))
  return node
}
const fmt = (v, d = 0) => Number(v).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d })

// ---------- Zustand ----------

let saved = {}
try { saved = JSON.parse(localStorage.getItem(STORE) || '{}') } catch { saved = {} }
const state = {
  params: normalizeParams(saved.params || {}),
  colors: { frame: '#6B4426', mat: '#F4F1EA', ...(saved.colors || {}) },
  view: 'rahmen',
  result: null,
  version: 0,
  framedFor: '',
}
let imageMap = null // Graustufenbild für "Eigenes Bild", nur im Speicher

function save() {
  try {
    const { image, textMap, ...rest } = state.params
    localStorage.setItem(STORE, JSON.stringify({ params: rest, colors: state.colors }))
  } catch { /* privat oder voll: dann eben nicht */ }
}

// ---------- Worker ----------

let worker = null
const waiting = new Map()
let nextId = 1
function startWorker() {
  try {
    const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }))
    worker = new Worker(url)
    worker.onmessage = (event) => {
      const w = waiting.get(event.data.id)
      if (!w) return
      waiting.delete(event.data.id)
      if (event.data.type === 'error') w.reject(new Error(event.data.error))
      else w.resolve(event.data)
    }
    worker.onerror = () => {
      worker.terminate()
      worker = null
      for (const w of waiting.values()) w.retry()
      waiting.clear()
    }
  } catch {
    worker = null
  }
}
let inline = null
async function inlineHandle() {
  if (!inline) {
    // Ohne Worker: denselben Code in der Seite ausführen.
    new Function(WORKER_SOURCE)()
    inline = globalThis.rahmenHandle
  }
  return inline
}
function call(message) {
  const id = nextId++
  const msg = { ...message, id }
  return new Promise((resolve, reject) => {
    const run = async () => {
      try {
        const handle = await inlineHandle()
        const { result } = await handle(msg)
        if (result.type === 'error') reject(new Error(result.error))
        else resolve(result)
      } catch (error) { reject(error) }
    }
    if (!worker) { run(); return }
    waiting.set(id, { resolve, reject, retry: run })
    worker.postMessage(msg)
  })
}

// ---------- Bilder für Schrift und Muster ----------

function makeTextMap(p) {
  if (!p.text.trim()) return null
  const font = (TEXT_FONTS.find((f) => f[0] === p.textFont) || TEXT_FONTS[0])[2]
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d')
  g.font = font
  const m = g.measureText(p.text)
  const ascent = Math.max(70, m.actualBoundingBoxAscent || 72), descent = Math.max(4, m.actualBoundingBoxDescent || 20)
  const pad = 8
  canvas.width = Math.ceil(m.width + 2 * pad)
  canvas.height = Math.ceil(ascent + descent + 2 * pad)
  g.font = font
  g.fillStyle = '#000'
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.fillStyle = '#fff'
  g.textBaseline = 'alphabetic'
  g.fillText(p.text, pad, pad + ascent)
  const img = g.getImageData(0, 0, canvas.width, canvas.height).data
  const data = new Uint8Array(canvas.width * canvas.height)
  for (let i = 0; i < data.length; i++) data[i] = img[i * 4]
  // Schrifthöhe = Höhe der Großbuchstaben (rund 72 % der Schriftgröße).
  const mmPerPx = p.textHeight / 72
  return { width: canvas.width, height: canvas.height, mmW: canvas.width * mmPerPx, mmH: canvas.height * mmPerPx, data }
}

async function loadImage(file) {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const k = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.max(2, Math.round(img.naturalWidth * k)), h = Math.max(2, Math.round(img.naturalHeight * k))
    const canvas = document.createElement('canvas')
    canvas.width = w; canvas.height = h
    const g = canvas.getContext('2d')
    g.drawImage(img, 0, 0, w, h)
    const px = g.getImageData(0, 0, w, h).data
    const data = new Uint8Array(w * h)
    for (let i = 0; i < data.length; i++) data[i] = Math.round((0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]) * (px[i * 4 + 3] / 255))
    return { width: w, height: h, data }
  } finally {
    URL.revokeObjectURL(url)
  }
}

// ---------- Schubladen ----------

const controls = [] // { key, update(p), when?(p), row }
const panel = $('#panel')

function section(title, open = false) {
  const body = el('div', { class: 'group-body' })
  const details = el('details', { class: 'group', open }, el('summary', {}, title), body)
  panel.append(details)
  return body
}

function set(key, value, rebuild = true) {
  state.params = normalizeParams({ ...state.params, [key]: value, image: imageMap, textMap: state.params.textMap })
  if (key === 'bedW' || key === 'bedD' || key === 'bedH') state.params.printer = 'custom'
  if (key.startsWith('text')) state.params.textMap = makeTextMap(state.params)
  save()
  refresh()
  if (rebuild) scheduleBuild()
}

let uid = 0
function numberRow(target, key, label, unit, { soft, when } = {}) {
  const [lo, hi, step] = LIMITS[key]
  const id = `f${uid++}`
  const range = el('input', { type: 'range', min: soft?.[0] ?? lo, max: soft?.[1] ?? hi, step, 'aria-label': label })
  const number = el('input', { type: 'number', class: 'number', id, min: lo, max: hi, step, inputmode: 'decimal' })
  range.addEventListener('input', () => { number.value = range.value; set(key, Number(range.value)) })
  number.addEventListener('change', () => set(key, Number(String(number.value).replace(',', '.'))))
  const row = el('div', { class: 'row' }, el('label', { for: id }, label), range, el('div', { class: 'number-box' }, number, unit ? el('span', { class: 'unit' }, unit) : null))
  target.append(row)
  controls.push({ row, when, update: (p) => { if (document.activeElement !== number) number.value = p[key]; range.value = p[key] } })
}

function selectRow(target, key, label, options, { when, onPick } = {}) {
  const id = `f${uid++}`
  const select = el('select', { id })
  for (const [value, text] of options) select.append(el('option', { value }, text))
  select.addEventListener('change', () => (onPick ? onPick(select.value) : set(key, select.value)))
  const row = el('div', { class: 'row row-select' }, el('label', { for: id }, label), select)
  target.append(row)
  controls.push({ row, when, update: (p) => { if (key) select.value = p[key] } })
  return select
}

function toggleRow(target, key, label, { when } = {}) {
  const id = `f${uid++}`
  const box = el('input', { type: 'checkbox', id })
  box.addEventListener('change', () => set(key, box.checked))
  const row = el('div', { class: 'row row-toggle' }, box, el('label', { for: id }, label))
  target.append(row)
  controls.push({ row, when, update: (p) => { box.checked = Boolean(p[key]) } })
}

function hintRow(target, textFn, { when } = {}) {
  const p = el('p', { class: 'hint' })
  target.append(p)
  controls.push({ row: p, when, update: (params) => { p.textContent = typeof textFn === 'function' ? textFn(params) : textFn } })
}

function refresh() {
  for (const c of controls) {
    c.update(state.params)
    if (c.when) c.row.hidden = !c.when(state.params)
  }
  drawProfile()
}

// Bild
{
  const body = section('Bild', true)
  const pick = selectRow(body, null, 'Format', [['', 'Eigenes Maß'], ...FORMATS.map((f, i) => [String(i), f[0]])], {
    onPick: (value) => {
      if (value === '') return
      const [, w, h] = FORMATS[Number(value)]
      const landscape = state.params.artW > state.params.artH
      state.params.artW = landscape ? Math.max(w, h) : Math.min(w, h)
      state.params.artH = landscape ? Math.min(w, h) : Math.max(w, h)
      set('artW', state.params.artW)
    },
  })
  controls.push({ row: pick.parentElement, update: (p) => {
    const i = FORMATS.findIndex((f) => (f[1] === p.artW && f[2] === p.artH) || (f[1] === p.artH && f[2] === p.artW))
    pick.value = i >= 0 ? String(i) : ''
  } })
  numberRow(body, 'artW', 'Breite', 'mm', { soft: [50, 1000] })
  numberRow(body, 'artH', 'Höhe', 'mm', { soft: [50, 1000] })
  const flip = el('button', { type: 'button', class: 'small', onclick: () => { const { artW, artH } = state.params; state.params.artW = artH; set('artH', artW) } }, 'Hoch ↔ Quer')
  body.append(el('div', { class: 'button-row' }, flip))
  numberRow(body, 'overlap', 'Überdeckung', 'mm')
  hintRow(body, 'So weit liegt der Rahmen vorn über dem Rand des Bildes.')
  selectRow(body, 'glass', 'Glas', GLASS.map((g) => [g[0], g[1]]))
  numberRow(body, 'artThickness', 'Bilddicke', 'mm')
  toggleRow(body, 'backerPrint', 'Rückwand mitdrucken')
  numberRow(body, 'backerThickness', 'Rückwand', 'mm')
  toggleRow(body, 'mat', 'Passepartout')
  numberRow(body, 'matBorder', 'Rand sichtbar', 'mm', { when: (p) => p.mat, soft: [5, 100] })
  numberRow(body, 'matThickness', 'Dicke', 'mm', { when: (p) => p.mat })
  toggleRow(body, 'matPrint', 'Passepartout mitdrucken (zweite Farbe)', { when: (p) => p.mat })
  hintRow(body, (p) => `Mit Passepartout ist "Breite × Höhe" das Foto; es wird ${2} mm überdeckt.`, { when: (p) => p.mat })
}

// Form und Profil
let profileCanvas
{
  const body = section('Form und Profil', true)
  selectRow(body, 'shape', 'Umriss', SHAPES)
  numberRow(body, 'cornerRadius', 'Eckenradius', 'mm', { when: (p) => p.shape === 'rounded', soft: [2, 120] })
  selectRow(body, 'profile', 'Profil', PROFILES)
  profileCanvas = el('canvas', { class: 'profile', width: 640, height: 360, 'aria-label': 'Querschnitt der Leiste' })
  body.append(profileCanvas)
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => drawProfile()).observe(profileCanvas)
  numberRow(body, 'faceWidth', 'Leistenbreite', 'mm', { soft: [10, 80] })
  numberRow(body, 'height', 'Höhe', 'mm', { soft: [5, 40] })
  numberRow(body, 'relief', 'Profiltiefe', 'mm', { soft: [0, 20] })
  numberRow(body, 'edgeBreak', 'Kanten brechen', 'mm')
  toggleRow(body, 'lipChamfer', 'Lippe abschrägen (druckt ohne Überhang)')
}

// Außenkante und Oberfläche
{
  const body = section('Außenkante und Oberfläche')
  selectRow(body, 'edge', 'Außenkante', EDGES)
  numberRow(body, 'edgeAmp', 'Ausladung', 'mm', { when: (p) => p.edge !== 'glatt' })
  numberRow(body, 'edgePitch', 'Teilung', 'mm', { when: (p) => p.edge !== 'glatt' })
  selectRow(body, 'texture', 'Muster', TEXTURES)
  numberRow(body, 'texDepth', 'Tiefe', 'mm', { when: (p) => p.texture !== 'keine' })
  numberRow(body, 'texScale', 'Größe', '×', { when: (p) => p.texture !== 'keine' })
  const file = el('input', { type: 'file', accept: 'image/*', class: 'file' })
  file.addEventListener('change', async () => {
    if (!file.files?.[0]) return
    imageMap = await loadImage(file.files[0])
    set('texture', 'bild')
  })
  const row = el('div', { class: 'row row-select' }, el('span', { class: 'label' }, 'Bild'), file)
  body.append(row)
  controls.push({ row, when: (p) => p.texture === 'bild', update: () => {} })
  hintRow(body, 'Hell wird hoch, dunkel tief. Das Bild füllt die Leiste in der Breite und wiederholt sich.', { when: (p) => p.texture === 'bild' })
}

// Schrift
{
  const body = section('Schrift auf dem Rahmen')
  const id = `f${uid++}`
  const input = el('input', { type: 'text', id, maxlength: 80, placeholder: 'z. B. Zuhause' })
  input.addEventListener('input', () => { clearTimeout(input.t); input.t = setTimeout(() => set('text', input.value), 250) })
  body.append(el('div', { class: 'row row-select' }, el('label', { for: id }, 'Text'), input))
  controls.push({ row: input.parentElement, update: (p) => { if (document.activeElement !== input) input.value = p.text } })
  const has = (p) => p.text.trim().length > 0
  selectRow(body, 'textFont', 'Schrift', TEXT_FONTS.map((f) => [f[0], f[1]]), { when: has })
  selectRow(body, 'textSide', 'Seite', [['unten', 'Unten'], ['oben', 'Oben']], { when: has })
  numberRow(body, 'textHeight', 'Schrifthöhe', 'mm', { when: has, soft: [4, 30] })
  numberRow(body, 'textDepth', 'Tiefe', 'mm', { when: has })
  toggleRow(body, 'textRaised', 'Erhaben (aus: vertieft)', { when: has })
}

// Drucker
{
  const body = section('Drucker und Teile', true)
  const id = `f${uid++}`
  const select = el('select', { id })
  select.append(el('option', { value: 'custom' }, 'Eigener Drucker'))
  const vendors = new Map()
  for (const [vendor, model] of PRINTERS) {
    if (!vendors.has(vendor)) { const g = el('optgroup', { label: vendor }); vendors.set(vendor, g); select.append(g) }
    vendors.get(vendor).append(el('option', { value: `${vendor}|${model}` }, model))
  }
  select.addEventListener('change', () => {
    const hit = PRINTERS.find(([v, m]) => `${v}|${m}` === select.value)
    if (hit) Object.assign(state.params, { bedW: hit[2], bedD: hit[3], bedH: hit[4], bedRound: Boolean(hit[5]) })
    state.params.printer = select.value
    save(); refresh(); scheduleBuild()
  })
  body.append(el('div', { class: 'row row-select' }, el('label', { for: id }, 'Drucker'), select))
  controls.push({ row: select.parentElement, update: (p) => { select.value = PRINTERS.some(([v, m]) => `${v}|${m}` === p.printer) ? p.printer : 'custom' } })
  numberRow(body, 'bedW', 'Bett Breite', 'mm', { soft: [100, 500] })
  numberRow(body, 'bedD', 'Bett Tiefe', 'mm', { soft: [100, 500] })
  numberRow(body, 'bedH', 'Bauhöhe', 'mm', { soft: [50, 500] })
  numberRow(body, 'bedMargin', 'Rand frei', 'mm')
  toggleRow(body, 'diagonal', 'Teile auch schräg aufs Bett legen (weniger Teile)')
  selectRow(body, 'connector', 'Verbinder', CONNECTORS)
  numberRow(body, 'tenonHeight', 'Zapfenhöhe', 'mm', { when: (p) => p.connector === 'schwalbe', soft: [0, 20] })
  hintRow(body, 'Zapfenhöhe 0 = so hoch, wie die Leiste es erlaubt.', { when: (p) => p.connector === 'schwalbe' })
  toggleRow(body, 'tenonTaper', 'Zapfen leicht konisch: klemmt beim Eindrücken', { when: (p) => p.connector === 'schwalbe' })
  numberRow(body, 'play', 'Spiel', 'mm')
  hintRow(body, 'Spiel je Seite für Zapfen, Stifte und Riegel. 0,1–0,2 mm passt für die meisten Drucker.')
}

// Zubehör
{
  const body = section('Halter, Aufhänger, Füße')
  toggleRow(body, 'clips', 'Schieberiegel halten die Rückwand')
  toggleRow(body, 'clipWedge', 'Riegel als Keil: drücken die Rückwand an', { when: (p) => p.clips })
  selectRow(body, 'hangers', 'Schlüssellöcher', [[0, 'Keins'], [1, 'Eins oben'], [2, 'Zwei oben']].map(([a, b]) => [String(a), b]), { onPick: (v) => set('hangers', Number(v)) })
  toggleRow(body, 'feet', 'Zwei Standfüße zum Aufstellen')
  numberRow(body, 'feetAngle', 'Neigung', '°', { when: (p) => p.feet })
  toggleRow(body, 'stand', 'Aufsteller hinten an der Rückwand')
  numberRow(body, 'standAngle', 'Neigung', '°', { when: (p) => p.stand })
  hintRow(body, 'Ein Halter auf der Rückwand und eine Stütze zum Einstecken. Braucht „Rückwand mitdrucken“.', { when: (p) => p.stand })
}

// Farben und Dateien
const platesBox = el('div', { class: 'plates' })
{
  const body = section('Farben und Dateien', true)
  const swatchRow = (title, list, key) => {
    const box = el('div', { class: 'swatches', role: 'group', 'aria-label': title })
    for (const [name, hex] of list) {
      const b = el('button', { type: 'button', class: 'swatch', title: name, 'aria-label': name, style: `background:${hex}`, onclick: () => { state.colors[key] = hex; save(); paint(); refresh() } })
      box.append(b)
      controls.push({ row: b, update: () => b.setAttribute('aria-pressed', String(state.colors[key] === hex)) })
    }
    body.append(el('span', { class: 'hint' }, title), box)
  }
  swatchRow('Rahmenfarbe (nur Ansicht und 3MF)', FRAME_COLORS, 'frame')
  swatchRow('Passepartout', MAT_COLORS, 'mat')
  selectRow(body, 'quality', 'Dateien in', QUALITIES.filter((q) => q[0] !== 'vorschau'))
  const status = el('p', { class: 'hint', 'aria-live': 'polite' })
  const run = (format, extra = {}) => async (event) => {
    const button = event.currentTarget
    button.disabled = true
    status.textContent = 'Die Dateien werden gerechnet …'
    try {
      const res = await call({ type: 'export', params: payload(), format, colors: state.colors, name: fileBase(), ...extra })
      download(res.bytes, res.fileName)
      status.textContent = `Fertig: ${res.fileName} (${fmt(res.bytes.length / 1048576, 1)} MB).`
    } catch (error) {
      status.textContent = `Das ging nicht: ${error.message}`
    } finally {
      button.disabled = false
    }
  }
  body.append(
    el('div', { class: 'button-row' },
      el('button', { type: 'button', class: 'primary', onclick: run('plates') }, 'Alle Platten als 3MF (ZIP)'),
      el('button', { type: 'button', onclick: run('all', { single: true }) }, 'Eine 3MF'),
      el('button', { type: 'button', onclick: run('stl') }, 'STL je Teil'),
    ),
    status,
    platesBox,
    el('div', { class: 'button-row' },
      el('button', { type: 'button', class: 'small', onclick: () => download(new TextEncoder().encode(JSON.stringify({ params: { ...state.params, image: null, textMap: null }, colors: state.colors }, null, 2)), `${fileBase()}.json`) }, 'Einstellungen sichern'),
      (() => {
        const input = el('input', { type: 'file', accept: '.json,application/json', hidden: true })
        input.addEventListener('change', async () => {
          try {
            const data = JSON.parse(await input.files[0].text())
            state.params = normalizeParams(data.params || data)
            if (data.colors) Object.assign(state.colors, data.colors)
            state.params.textMap = makeTextMap(state.params)
            save(); refresh(); scheduleBuild()
          } catch { status.textContent = 'Die Datei ließ sich nicht lesen.' }
        })
        return [el('button', { type: 'button', class: 'small', onclick: () => input.click() }, 'Einstellungen laden'), input]
      })(),
      el('button', { type: 'button', class: 'small', onclick: () => { const url = renderer?.snapshot(); if (url) { const a = el('a', { href: url, download: `${fileBase()}.png` }); a.click() } } }, 'Bild der Ansicht'),
    ),
  )
  panel.append(el('footer', { class: 'about' }, 'Rahmen-Generator · freie Software (AGPL-3.0) · ', el('a', { href: 'https://github.com/marcus040473/marcus040473.github.io/tree/main/rahmen-generator', target: '_blank', rel: 'noopener' }, 'Quellcode'), ' · Entwürfe bleiben in diesem Browser.'))
}

function fileBase() {
  const p = state.params
  return `Rahmen-${Math.round(p.artW / 10)}x${Math.round(p.artH / 10)}`
}

function download(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: name.endsWith('.zip') ? 'application/zip' : name.endsWith('.3mf') ? 'model/3mf' : 'application/octet-stream' }))
  const a = el('a', { href: url, download: name })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

function payload() {
  return { ...state.params, image: imageMap, textMap: state.params.textMap }
}

// ---------- Profilskizze ----------

function drawProfile() {
  const canvas = profileCanvas
  if (!canvas) return
  const g = canvas.getContext('2d')
  // In der Auflösung des Bildschirms zeichnen, damit die Maße lesbar bleiben.
  const rect = canvas.getBoundingClientRect()
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  if (rect.width > 0) {
    const w = Math.round(rect.width * dpr), h = Math.round(rect.height * dpr)
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  }
  const scale = rect.width > 0 ? dpr : canvas.width / 360
  const W = canvas.width / scale, H = canvas.height / scale
  g.setTransform(scale, 0, 0, scale, 0, 0)
  g.clearRect(0, 0, W, H)
  const p = state.params
  const dims = frameDims(p)
  const ts = acrossSamples(p, dims, 0.25)
  const heights = ts.map((t) => faceHeight(p, dims, t, dims.faceWidth))
  const poly = crossSection(dims, ts, heights, dims.faceWidth)
  const css = getComputedStyle(document.documentElement)
  const ink = css.getPropertyValue('--fg').trim() || '#222', muted = css.getPropertyValue('--muted').trim() || '#777'
  // Maßstab: Leiste und ein Stück Bild davor.
  const extraLeft = Math.max(10, dims.faceWidth * 0.45)
  const spanU = dims.faceWidth + extraLeft, spanV = dims.height + (p.texture !== 'keine' ? p.texDepth : 0)
  g.font = '12px system-ui, sans-serif'
  const labelW = g.measureText(`${fmt(dims.height, 1)} mm`).width + 24
  const k = Math.min((W - 16 - labelW) / spanU, (H - 56) / spanV)
  const ox = 16 + extraLeft * k, oy = H - 28
  // u wächst nach außen = nach rechts; v nach oben.
  const X = (u) => ox + u * k, Y = (v) => oy - v * k
  // Schichten im Falz
  const layers = []
  let z = dims.backerZ
  if (p.clips) layers.push(['Riegel', 1, 1.6, '#c9a66b', -6])
  layers.push(['Rückwand', z, p.backerThickness, '#b9ad9b', -extraLeft]); z += p.backerThickness
  layers.push(['Bild', z, Math.max(0.3, p.artThickness), '#d9534f', -extraLeft]); z += p.artThickness
  if (p.mat) { layers.push(['Passepartout', z, p.matThickness, state.colors.mat, -extraLeft]); z += p.matThickness }
  const glass = GLASS.find((x) => x[0] === p.glass)?.[2] ?? 0
  if (glass) layers.push(['Glas', z, glass, '#9cc7e0', -extraLeft])
  for (const [, z0, t, color, from] of layers) {
    g.fillStyle = color
    g.globalAlpha = 0.85
    const right = from === -6 ? dims.lipU + 4 : dims.lipU - 0.3
    g.fillRect(X(from), Y(z0 + t), (right - from) * k, Math.max(1.5, t * k))
  }
  g.globalAlpha = 1
  g.beginPath()
  poly.forEach(([u, v], i) => (i ? g.lineTo(X(u), Y(v)) : g.moveTo(X(u), Y(v))))
  g.closePath()
  g.fillStyle = state.colors.frame
  g.fill()
  g.lineWidth = 1.5
  g.strokeStyle = ink
  g.stroke()
  // Maße
  g.fillStyle = muted
  g.strokeStyle = muted
  g.lineWidth = 1
  g.font = '12px system-ui, sans-serif'
  const dimLine = (x0, y0, x1, y1, label, lx, ly) => {
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke()
    g.fillText(label, lx, ly)
  }
  dimLine(X(0), oy + 10, X(dims.faceWidth), oy + 10, `${fmt(dims.faceWidth, 1)} mm`, X(dims.faceWidth / 2) - 22, oy + 24)
  dimLine(X(dims.faceWidth) + 10, Y(0), X(dims.faceWidth) + 10, Y(dims.height), `${fmt(dims.height, 1)} mm`, X(dims.faceWidth) + 14, Y(dims.height / 2) + 4)
  g.fillText(`Falz ${fmt(dims.rabbet, 1)} mm tief`, X(-extraLeft), 16)
  g.fillText('← innen (Bild)', 4, oy + 24)
}

// ---------- Ansicht ----------

const canvas = $('#view')
let renderer = null
try { renderer = createRenderer(canvas) } catch { renderer = null }
if (!renderer) $('#no-webgl').hidden = false

/** Lage auf der Platte nach der Drucklage (pose) des Teils: beide Matrizen spaltenweise, erst pose, dann m. */
function withPose(m, pose) {
  if (!pose) return m
  const out = new Float32Array(16)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) out[c * 4 + r] = m[r] * pose[c * 4] + m[4 + r] * pose[c * 4 + 1] + m[8 + r] * pose[c * 4 + 2] + m[12 + r] * pose[c * 4 + 3]
  return out
}

function viewItems() {
  const r = state.result
  if (!r) return { items: [], plates: [], box: [-100, -100, 100, 100, 10] }
  const frame = hexRgb(state.colors.frame), mat = hexRgb(state.colors.mat)
  const backer = hexRgb('#B6AA98'), art = hexRgb('#E9E4DA')
  const colorOf = (kind) => (kind === 'mat' || kind === 'matView' ? mat : kind === 'backer' ? backer : kind === 'art' ? art : frame)
  const items = [], plates = []
  const all = [...r.parts, ...r.viewParts]
  const ident = placeMatrix(0, 0, 0, 0)
  if (state.view === 'platten') {
    const cols = Math.ceil(Math.sqrt(r.plates))
    const gap = 40
    const offset = (k) => [(k % cols) * (r.bed.w + gap), -Math.floor(k / cols) * (r.bed.d + gap)]
    r.parts.forEach((part, i) => {
      const [dx, dy] = offset(part.place.plate)
      items.push({ mesh: i, color: colorOf(part.kind), matrix: withPose(placeMatrix(part.place.angle, part.place.x + dx, part.place.y + dy, part.place.z), part.place.pose) })
    })
    for (let k = 0; k < r.plates; k++) { const [dx, dy] = offset(k); plates.push({ x: dx, y: dy, w: r.bed.w, d: r.bed.d, fill: true, spacing: 10 }) }
    const rows = Math.ceil(r.plates / cols)
    return { items, plates, box: [0, -(rows - 1) * (r.bed.d + gap), Math.min(cols, r.plates) * (r.bed.w + gap) - gap, r.bed.d, 30] }
  }
  const explode = state.view === 'explode'
  all.forEach((part, i) => {
    let m = ident
    if (explode) {
      // Von hinten nach vorn übereinander: Riegel, Rückwand, Bild, Passepartout, Rahmen ganz oben.
      const out = part.kind === 'frame' ? 18 : part.kind === 'clip' ? 14 : 0
      const lift = Math.max(14, r.dims.height)
      const dz = { stand: -lift * 0.6, backer: lift * 0.8, art: lift * 1.6, mat: lift * 2.4, matView: lift * 2.4, frame: lift * 3.4 }[part.kind] ?? 0
      m = placeMatrix(0, part.explode[0] * out, part.explode[1] * out, dz)
    }
    items.push({ mesh: i, color: colorOf(part.kind), matrix: m })
  })
  const d = r.dims
  const pad = 60
  const top = explode ? Math.max(14, d.height) * 3.4 + d.height : d.height
  const box = [-d.outerW / 2 - 20, -d.outerH / 2 - (r.parts.some((x) => x.kind === 'foot') ? 90 : 20), d.outerW / 2 + 20, d.outerH / 2 + 20, top]
  plates.push({ x: box[0] - pad, y: box[1] - pad, w: box[2] - box[0] + 2 * pad, d: box[3] - box[1] + 2 * pad, fill: false, spacing: 10 })
  return { items, plates, box }
}

function paint(refit = false) {
  if (!renderer) return
  const { items, plates, box } = viewItems()
  renderer.show(items, plates)
  const key = `${state.view}|${box.map((v) => Math.round(v / 20)).join(',')}`
  if (refit || key !== state.framedFor) {
    state.framedFor = key
    const pitch = state.view === 'platten' ? 1.25 : state.view === 'explode' ? 0.55 : 0.95
    renderer.frame(box, { pitch, yaw: -Math.PI / 2 })
  }
}

for (const button of document.querySelectorAll('[data-view]')) {
  button.addEventListener('click', () => {
    state.view = button.dataset.view
    for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b === button))
    paint(true)
  })
}
$('#refit').addEventListener('click', () => paint(true))
$('#reset').addEventListener('click', () => {
  if (!confirm('Alle Einstellungen auf den Anfang setzen?')) return
  state.params = normalizeParams({})
  imageMap = null
  save(); refresh(); scheduleBuild()
})

// ---------- Rechnen ----------

let timer = 0, building = false, pending = false, refineTimer = 0
function scheduleBuild() {
  state.version++
  clearTimeout(timer)
  clearTimeout(refineTimer)
  timer = setTimeout(() => runBuild('vorschau'), 140)
}

async function runBuild(quality) {
  if (building) { pending = true; return }
  building = true
  pending = false
  const version = state.version
  $('#busy').hidden = false
  $('#busy').textContent = quality === 'vorschau' ? 'rechnet …' : 'verfeinert …'
  try {
    const res = await call({ type: 'build', params: payload(), quality })
    if (version === state.version || quality === 'vorschau') show(res)
    // Mit Muster oder Schrift die Ansicht danach in feinerer Auflösung nachreichen.
    const p = state.params
    if (quality === 'vorschau' && version === state.version && (p.texture !== 'keine' || p.text.trim()) && res.stats && res.stats.triangles < 1.5e6) {
      refineTimer = setTimeout(() => { if (version === state.version) runBuild('standard') }, 400)
    }
  } catch (error) {
    showError(error.message)
  } finally {
    building = false
    $('#busy').hidden = true
    if (pending) runBuild('vorschau')
  }
}

function show(res) {
  state.result = res
  if (renderer) renderer.setMeshes([...res.parts, ...res.viewParts])
  paint()
  showStats(res)
}

function showError(text) {
  const notes = $('#notes')
  notes.replaceChildren(el('li', { class: 'note note-error' }, text))
}

function showStats(res) {
  const s = res.stats
  const readout = $('#readout')
  readout.replaceChildren()
  const fig = (label, value) => readout.append(el('div', { class: 'figure' }, el('span', { class: 'figure-label' }, label), el('span', { class: 'figure-value' }, value)))
  if (s) {
    fig('Außenmaß', `${fmt(s.outerW / 10, 1)} × ${fmt(s.outerH / 10, 1)} cm`)
    fig('Sichtausschnitt', `${fmt(s.sightW / 10, 1)} × ${fmt(s.sightH / 10, 1)} cm`)
    fig('Tiefe', `${fmt(s.depth, 1)} mm`)
    fig('Leisten', s.frames === 1 ? 'ein Stück' : `${s.frames} Teile`)
    fig('Druckplatten', String(s.plates))
    fig('Filament', `ca. ${fmt(s.grams)} g`)
    fig('Druckzeit', `ca. ${s.hours < 1 ? `${fmt(s.hours * 60)} min` : `${fmt(s.hours, 1)} h`}`)
  }
  const notes = $('#notes')
  notes.replaceChildren()
  if (res.error) notes.append(el('li', { class: 'note note-error' }, res.error))
  for (const n of res.notes || []) notes.append(el('li', { class: `note${n.level === 'warn' ? ' note-warn' : ''}` }, n.text))
  // Platten
  platesBox.replaceChildren()
  for (let k = 0; k < (res.plates || 0); k++) {
    const names = res.parts.filter((x) => x.place?.plate === k).map((x) => x.name)
    const short = names.length > 4 ? `${names.slice(0, 3).join(', ')} und ${names.length - 3} weitere` : names.join(', ')
    const button = el('button', { type: 'button', class: 'small', onclick: async () => {
      button.disabled = true
      try {
        const out = await call({ type: 'export', params: payload(), format: 'plates', plate: k, single: true, colors: state.colors, name: fileBase() })
        download(out.bytes, out.fileName)
      } catch (error) { showError(error.message) } finally { button.disabled = false }
    } }, '3MF')
    platesBox.append(el('div', { class: 'plate-row' }, el('div', {}, `Platte ${k + 1}`, el('small', {}, short)), button))
  }
}

// ---------- Los ----------

startWorker()
if (state.params.text.trim()) state.params.textMap = makeTextMap(state.params)
refresh()
scheduleBuild()
