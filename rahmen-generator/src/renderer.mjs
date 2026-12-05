// Rahmen-Generator: die Ansicht. Jedes Teil ist ein Netz mit eigener Lage (Matrix) und Farbe, gezeichnet
// flach schattiert (die Kanten der Muster bleiben scharf). Druckplatten und der Boden sind Raster.
// WebGL 2, ohne Bibliotheken.

const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 position;
uniform mat4 viewProjection;
uniform mat4 model;
out vec3 vWorld;
void main() {
  vec4 world = model * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = viewProjection * world;
}`

const FRAGMENT = `#version 300 es
precision highp float;
in vec3 vWorld;
uniform vec3 eye;
uniform vec3 color;
out vec4 outColor;
void main() {
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  vec3 v = normalize(eye - vWorld);
  if (dot(n, v) < 0.0) n = -n;
  vec3 key = normalize(vec3(-0.45, -0.6, 0.75));
  vec3 fill = normalize(vec3(0.6, 0.3, 0.4));
  float sky = 0.5 + 0.5 * n.z;
  float diffuse = max(dot(n, key), 0.0) * 0.62 + max(dot(n, fill), 0.0) * 0.18;
  vec3 lit = color * (mix(0.2, 0.42, sky) + diffuse);
  float gloss = pow(max(dot(n, normalize(key + v)), 0.0), 36.0) * 0.08;
  outColor = vec4(pow(lit + gloss, vec3(1.0 / 2.2)), 1.0);
}`

const PLATE_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 corner;
uniform mat4 viewProjection;
uniform vec4 rect; // x, y, w, d
out vec2 vLocal;
void main() {
  vLocal = corner * rect.zw;
  gl_Position = viewProjection * vec4(rect.xy + vLocal, -0.05, 1.0);
}`

const PLATE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vLocal;
uniform vec4 rect;
uniform vec3 lineColor;
uniform vec3 fillColor;
uniform float fill;
uniform float border;
uniform float spacing;
out vec4 outColor;
void main() {
  vec2 g = vLocal / spacing;
  vec2 cell = abs(fract(g - 0.5) - 0.5) / fwidth(g);
  float line = 1.0 - min(min(cell.x, cell.y), 1.0);
  vec2 e = min(vLocal, rect.zw - vLocal) / fwidth(vLocal);
  float edge = border * (1.0 - min(min(e.x, e.y) / 1.5, 1.0));
  float fade = fill > 0.5 ? 1.0 : 1.0 - smoothstep(0.25, 0.5, length(vLocal / rect.zw - 0.5));
  float a = max(line * 0.35 * fade, edge * 0.9);
  vec3 c = mix(lineColor, lineColor * 0.7, edge);
  outColor = vec4(mix(fillColor, c, a / max(a + fill * 0.25, 1e-4)), max(a, fill * 0.25));
}`

function program(gl, vertex, fragment) {
  const make = (type, source) => {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'shader')
    return shader
  }
  const p = gl.createProgram()
  gl.attachShader(p, make(gl.VERTEX_SHADER, vertex))
  gl.attachShader(p, make(gl.FRAGMENT_SHADER, fragment))
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'program')
  const uniforms = {}
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const info = gl.getActiveUniform(p, i)
    uniforms[info.name] = gl.getUniformLocation(p, info.name)
  }
  return { p, uniforms }
}

function perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2)
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]
}

function lookAt(eye, target) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2]
  const zl = Math.hypot(zx, zy, zz) || 1
  zx /= zl; zy /= zl; zz /= zl
  let xx = -zy, xy = zx, xz = 0
  const xl = Math.hypot(xx, xy) || 1
  xx /= xl; xy /= xl
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx
  return [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * eye[0] + xy * eye[1] + xz * eye[2]), -(yx * eye[0] + yy * eye[1] + yz * eye[2]), -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1]
}

function multiply(a, b) {
  const out = new Float32Array(16)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]
  return out
}

/** Drehen um z, dann verschieben: die Lage eines Teils auf seiner Platte. */
export function placeMatrix(angle, x, y, z) {
  const c = Math.cos(angle), s = Math.sin(angle)
  return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, x, y, z, 1])
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, preserveDrawingBuffer: false })
  if (!gl) return null
  const body = program(gl, VERTEX, FRAGMENT)
  const plate = program(gl, PLATE_VERTEX, PLATE_FRAGMENT)
  const quad = gl.createVertexArray(), quadBuffer = gl.createBuffer()
  gl.bindVertexArray(quad)
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.bindVertexArray(null)

  const state = {
    meshes: [], // { vao, buffers, count }
    items: [],  // { mesh, color, matrix }
    plates: [], // { x, y, w, d, fill }
    line: [0.5, 0.55, 0.6], fillColor: [1, 1, 1],
    yaw: -Math.PI / 2, pitch: 0.95, distance: 600, target: [0, 0, 0], dirty: true, raf: 0,
  }

  const draw = () => {
    state.raf = 0
    if (!state.dirty) return
    state.dirty = false
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.max(1, Math.round(canvas.clientWidth * dpr)), height = Math.max(1, Math.round(canvas.clientHeight * dpr))
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height }
    gl.viewport(0, 0, width, height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const eye = eyePosition()
    const viewProjection = multiply(perspective((30 * Math.PI) / 180, width / height, Math.max(1, state.distance / 80), state.distance * 8 + 4000), lookAt(eye, state.target))
    gl.enable(gl.DEPTH_TEST)
    gl.useProgram(body.p)
    gl.uniformMatrix4fv(body.uniforms.viewProjection, false, viewProjection)
    gl.uniform3fv(body.uniforms.eye, eye)
    for (const item of state.items) {
      gl.uniformMatrix4fv(body.uniforms.model, false, item.matrix)
      gl.uniform3fv(body.uniforms.color, item.color)
      gl.bindVertexArray(item.mesh.vao)
      gl.drawElements(gl.TRIANGLES, item.mesh.count, gl.UNSIGNED_INT, 0)
    }
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.depthMask(false)
    gl.useProgram(plate.p)
    gl.uniformMatrix4fv(plate.uniforms.viewProjection, false, viewProjection)
    gl.uniform3fv(plate.uniforms.lineColor, state.line)
    gl.uniform3fv(plate.uniforms.fillColor, state.fillColor)
    gl.bindVertexArray(quad)
    for (const p of state.plates) {
      gl.uniform4f(plate.uniforms.rect, p.x, p.y, p.w, p.d)
      gl.uniform1f(plate.uniforms.fill, p.fill ? 1 : 0)
      gl.uniform1f(plate.uniforms.border, p.fill ? 1 : 0)
      gl.uniform1f(plate.uniforms.spacing, p.spacing || 10)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    gl.depthMask(true)
    gl.disable(gl.BLEND)
    gl.bindVertexArray(null)
  }
  const eyePosition = () => {
    const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch)
    return [state.target[0] + state.distance * cp * Math.cos(state.yaw), state.target[1] + state.distance * cp * Math.sin(state.yaw), state.target[2] + state.distance * sp]
  }
  const invalidate = () => {
    state.dirty = true
    if (!state.raf) state.raf = requestAnimationFrame(draw)
  }

  // Bedienung: ziehen dreht, rechte Taste oder Umschalt (oder zwei Finger) verschiebt, Rad oder Spreizen zoomt.
  const pointers = new Map()
  let pinch = 0, panning = false
  canvas.addEventListener('contextmenu', (event) => event.preventDefault())
  canvas.addEventListener('pointerdown', (event) => {
    canvas.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId, [event.clientX, event.clientY])
    panning = event.button === 2 || event.button === 1 || event.shiftKey
    pinch = 0
  })
  const pan = (dx, dy) => {
    const scale = (state.distance * Math.tan((15 * Math.PI) / 180) * 2) / Math.max(1, canvas.clientHeight)
    // Rechts und oben auf dem Bildschirm, in der Welt.
    const cy = Math.cos(state.yaw), sy = Math.sin(state.yaw), cp = Math.cos(state.pitch), sp = Math.sin(state.pitch)
    const right = [-sy, cy, 0], up = [-cy * sp, -sy * sp, cp]
    for (let k = 0; k < 3; k++) state.target[k] += (-dx * right[k] + dy * up[k]) * scale
  }
  canvas.addEventListener('pointermove', (event) => {
    const last = pointers.get(event.pointerId)
    if (!last) return
    const dx = event.clientX - last[0], dy = event.clientY - last[1]
    if (pointers.size === 1) {
      if (panning) pan(dx, dy)
      else {
        state.yaw -= dx * 0.008
        state.pitch = Math.max(0.05, Math.min(1.55, state.pitch + dy * 0.006))
      }
    }
    pointers.set(event.pointerId, [event.clientX, event.clientY])
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()]
      const spread = Math.hypot(a[0] - b[0], a[1] - b[1])
      if (pinch > 0 && spread > 0) state.distance = Math.max(40, Math.min(8000, (state.distance * pinch) / spread))
      pinch = spread
      pan(dx / 2, dy / 2)
    }
    invalidate()
  })
  const release = (event) => { pointers.delete(event.pointerId); pinch = 0 }
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault()
    state.distance = Math.max(40, Math.min(8000, state.distance * Math.exp(event.deltaY * 0.0012)))
    invalidate()
  }, { passive: false })
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(invalidate).observe(canvas)

  const upload = (positions, indices) => {
    const vao = gl.createVertexArray()
    const vb = gl.createBuffer(), ib = gl.createBuffer()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, vb)
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW)
    gl.bindVertexArray(null)
    return { vao, buffers: [vb, ib], count: indices.length }
  }

  return {
    /** Neue Netze; liefert ihre Nummern für show(). */
    setMeshes(list) {
      for (const m of state.meshes) { gl.deleteVertexArray(m.vao); for (const b of m.buffers) gl.deleteBuffer(b) }
      state.meshes = list.map((m) => upload(m.positions, m.indices))
      state.items = []
      invalidate()
    },
    /** Was zu sehen ist: [{ mesh: Nummer, color: [r, g, b], matrix }], dazu Platten [{ x, y, w, d, fill }]. */
    show(items, plates) {
      state.items = items.filter((it) => state.meshes[it.mesh]).map((it) => ({ ...it, mesh: state.meshes[it.mesh] }))
      state.plates = plates
      invalidate()
    },
    set(values) { Object.assign(state, values); invalidate() },
    /** Kamera auf einen Bereich [minX, minY, maxX, maxY, maxZ] ausrichten. */
    frame(box, { pitch = 0.95, yaw = -Math.PI / 2 } = {}) {
      const [x0, y0, x1, y1, z1] = box
      state.target = [(x0 + x1) / 2, (y0 + y1) / 2, z1 / 3]
      state.pitch = pitch
      state.yaw = yaw
      const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight)
      const half = Math.tan((15 * Math.PI) / 180)
      const w = x1 - x0, h = (y1 - y0) * Math.sin(pitch) + z1 * Math.cos(pitch)
      state.distance = Math.max(h / (2 * half), w / (2 * half * Math.max(0.3, aspect))) * 1.12 + z1
      invalidate()
    },
    invalidate,
    snapshot() { state.dirty = true; draw(); return canvas.toDataURL('image/png') },
  }
}
