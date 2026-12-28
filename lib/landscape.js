// Speech as a 3D landscape: time runs into the distance, deep to high tones run left to right, height is loudness.
// Plain WebGL2, no library. It rests when it is off screen, and does not move by itself if the person prefers less motion.
const VERTEX = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D heights; uniform ivec2 size; uniform float offset; uniform mat4 view; uniform float grow;
out vec3 normal; out float height; out vec2 place; out float far;
float at(ivec2 p) {
  p = clamp(p, ivec2(0), size - 1);
  return texelFetch(heights, ivec2(p.x, (p.y + int(offset)) % size.y), 0).r;
}
vec3 point(ivec2 p) { return vec3((float(p.x) / float(size.x - 1) - .5) * 2.3, at(p) * .62 * grow, (float(p.y) / float(size.y - 1) - .5) * 3.4); }
void main() {
  ivec2 p = ivec2(gl_VertexID % size.x, gl_VertexID / size.x);
  vec3 here = point(p);
  normal = normalize(cross(point(p + ivec2(0, 1)) - point(p - ivec2(0, 1)), point(p + ivec2(1, 0)) - point(p - ivec2(1, 0))));
  height = at(p); place = vec2(p) / vec2(size - 1);
  gl_Position = view * vec4(here, 1.);
  far = gl_Position.w;
}`;
const FRAGMENT = `#version 300 es
precision highp float;
in vec3 normal; in float height; in vec2 place; in float far;
uniform vec3 ground; out vec4 colour;
void main() {
  vec3 low = vec3(.153, .188, .420), middle = vec3(.337, .404, .831), high = vec3(.914, .929, 1.);
  vec3 c = height < .45 ? mix(low, middle, height / .45) : mix(middle, high, (height - .45) / .55);
  vec3 n = normalize(normal); if (n.y < 0.) n = -n;
  float light = .42 + .75 * max(dot(n, normalize(vec3(-.55, .8, .35))), 0.);
  float edge = smoothstep(0., .07, place.x) * smoothstep(0., .07, 1. - place.x) * smoothstep(0., .1, place.y) * smoothstep(0., .04, 1. - place.y);
  colour = vec4(mix(ground, c * light, edge * smoothstep(5.2, 2.6, far) * (.2 + .8 * smoothstep(0., .12, height))), 1.);
}`;

const multiply = (a, b) => Float32Array.from({ length: 16 }, (_, i) => { let s = 0; for (let k = 0; k < 4; k++) s += a[(i % 4) + k * 4] * b[k + (i >> 2) * 4]; return s; });
const turnX = (r) => { const c = Math.cos(r), s = Math.sin(r); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; };
const turnY = (r) => { const c = Math.cos(r), s = Math.sin(r); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; };
const move = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const lens = (angle, shape, near, end) => { const f = 1 / Math.tan(angle / 2); return [f / shape, 0, 0, 0, 0, f, 0, 0, 0, 0, (end + near) / (near - end), -1, 0, 0, (2 * end * near) / (near - end), 0]; };

export class Landscape {
  /** Returns null when the device cannot draw 3D; the page then simply has no landscape. */
  static create(canvas, options) {
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "low-power" });
    try { return gl && new Landscape(canvas, gl, options); } catch (e) { console.warn(e); return null; }
  }

  constructor(canvas, gl, { bands, times, ground = [0.09, 0.114, 0.278], still = false }) {
    Object.assign(this, { canvas, gl, bands, times, ground, still, yaw: -0.5, pitch: 0.42, spin: 0, offset: 0, grow: still ? 1 : 0, dirty: true, shown: true });
    const program = this.program = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || "no 3D");
    gl.useProgram(program);
    this.at = Object.fromEntries(["size", "offset", "view", "grow", "ground"].map((n) => [n, gl.getUniformLocation(program, n)]));
    const index = [];
    for (let y = 0; y < times - 1; y++) for (let x = 0; x < bands - 1; x++) { const i = y * bands + x; index.push(i, i + 1, i + bands, i + 1, i + bands + 1, i + bands); }
    this.count = index.length;
    gl.bindVertexArray(gl.createVertexArray());
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.enable(gl.DEPTH_TEST);
    gl.uniform2i(this.at.size, bands, times);
    gl.uniform3fv(this.at.ground, ground);
    this.fill(new Uint8Array(bands * times));
    this.hold();
    new IntersectionObserver(([e]) => { this.shown = e.isIntersecting; this.wake(); }).observe(canvas);
    new ResizeObserver(() => { this.dirty = true; this.wake(); }).observe(canvas);
    document.addEventListener("visibilitychange", () => this.wake());
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.lost = true; canvas.hidden = true; });
  }

  /** The whole landscape at once: times x bands values from 0 to 255. */
  fill(values) {
    const { gl } = this;
    this.offset = 0;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, this.bands, this.times, 0, gl.RED, gl.UNSIGNED_BYTE, values);
    this.dirty = true;
    this.wake();
  }

  /** One new moment at the front; everything else moves back. */
  add(row) {
    const { gl } = this;
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, this.offset, this.bands, 1, gl.RED, gl.UNSIGNED_BYTE, row);
    this.offset = (this.offset + 1) % this.times;
    this.dirty = true;
    this.wake();
  }

  /** Turn it by dragging or with the arrow keys. Up and down swipes still scroll the page. */
  hold() {
    const { canvas } = this;
    let from = null;
    canvas.addEventListener("pointerdown", (e) => { from = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener("pointermove", (e) => {
      if (!from) return;
      this.spin = (e.clientX - from[0]) * 0.006;
      this.turn(this.spin, (e.clientY - from[1]) * 0.004);
      from = [e.clientX, e.clientY];
    });
    for (const end of ["pointerup", "pointercancel"]) canvas.addEventListener(end, () => { from = null; });
    canvas.addEventListener("keydown", (e) => {
      const step = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key];
      if (step) { e.preventDefault(); this.turn(...step); }
    });
  }

  turn(yaw, pitch) {
    this.yaw = Math.max(-1.25, Math.min(1.25, this.yaw + yaw));
    this.pitch = Math.max(0.16, Math.min(1.1, this.pitch + pitch));
    this.dirty = true;
    this.touched = performance.now();
    this.wake();
  }

  wake() {
    if (this.running || this.lost || !this.shown || document.hidden) return;
    this.running = requestAnimationFrame((now) => this.frame(now));
  }

  frame(now) {
    this.running = null;
    const gentle = !this.still && now - (this.touched ?? -9e9) > 2500;
    // The slow sway needs only 30 pictures a second, which keeps phones and laptops cool.
    if (!this.dirty && now - (this.last ?? 0) < 30) return this.wake();
    const passed = Math.min(60, now - (this.last ?? now));
    this.last = now;
    if (this.grow < 1) { this.grow = Math.min(1, this.grow + passed / 1400); this.dirty = true; }
    if (gentle) { this.sway = (this.sway ?? 0) + passed / 9000; this.dirty = true; }
    if (this.dirty) this.draw();
    this.dirty = false;
    if (!this.still) this.wake();
  }

  draw() {
    const { gl, canvas } = this, box = canvas.getBoundingClientRect(), ratio = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(box.width * ratio), h = Math.round(box.height * ratio);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(...this.ground, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const shape = w / h, away = shape < 1.2 ? 3.9 : 3.15, eased = 1 - (1 - this.grow) ** 3;
    const yaw = this.yaw + 0.22 * Math.sin((this.sway ?? 0) * Math.PI);
    // On a wide screen the words are on the left, so the landscape moves to the right.
    let view = multiply(multiply(move(shape > 1.2 ? 0.36 : 0, 0, 0), lens(0.72, shape, 0.1, 12)), move(0, -0.12, -away));
    view = multiply(multiply(view, turnX(this.pitch)), turnY(yaw));
    gl.uniformMatrix4fv(this.at.view, false, view);
    gl.uniform1f(this.at.offset, this.offset);
    gl.uniform1f(this.at.grow, eased);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
  }
}
