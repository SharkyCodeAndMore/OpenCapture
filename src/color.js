// Color correction on the graphics card (WebGL2).
// With every setting at zero it does nothing: the video shows directly, with no extra cost or latency.
(() => {
  const VERTEX = `#version 300 es
in vec2 p;
out vec2 uv;
void main() {
  uv = vec2((p.x + 1.0) * 0.5, 1.0 - (p.y + 1.0) * 0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

  const FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D tex;
uniform int range;      // 0 no change, 1 limited to full, 2 full to limited
uniform vec3 balance;   // temperature and tint
uniform float exposure; // multiplier in linear light
uniform float shadows, midtones, highlights, contrast, vibrance, saturation;
const vec3 W = vec3(0.2126, 0.7152, 0.0722);

void main() {
  vec3 c = texture(tex, uv).rgb;

  // Signal range (16-235 versus 0-255).
  if (range == 1) c = (c - 16.0 / 255.0) * (255.0 / 219.0);
  else if (range == 2) c = c * (219.0 / 255.0) + 16.0 / 255.0;
  c = clamp(c, 0.0, 1.0);

  // White balance and exposure in linear light, like a camera.
  vec3 lin = pow(c, vec3(2.2)) * balance * exposure;
  c = pow(clamp(lin, 0.0, 1.0), vec3(1.0 / 2.2));

  // Light by zones on the luminance; color is scaled so the hue doesn't change.
  float l = dot(c, W);
  float n = pow(max(l, 0.0), exp2(-midtones));          // midtones: black and white stay put
  n += shadows * 1.5 * n * pow(1.0 - n, 3.0);           // shadows: acts mostly on dark areas
  n += highlights * 1.5 * (1.0 - n) * pow(n, 3.0);      // highlights: acts mostly on bright areas
  n = clamp(n, 0.0, 1.0);
  if (contrast > 0.0) n = mix(n, n * n * (3.0 - 2.0 * n), contrast);
  else n = mix(n, 0.5, -contrast * 0.5);
  c = l > 1e-4 ? c * (n / l) : vec3(n);
  float top = max(c.r, max(c.g, c.b));
  if (top > 1.0) c = mix(vec3(n), c, (1.0 - n) / max(top - n, 1e-4));

  // Vibrance (boosts dull colors more) and saturation.
  float lum = dot(c, W);
  float chroma = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  c = mix(vec3(lum), c, saturation * (1.0 + vibrance * (1.0 - chroma)));

  color = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

  const W = [0.2126, 0.7152, 0.0722];

  const NEUTRAL = {
    range: 0, exposure: 0, highlights: 0, midtones: 0, shadows: 0,
    contrast: 0, vibrance: 0, saturation: 0, temperature: 0, tint: 0,
  };

  function isNeutral(p) { return Object.keys(NEUTRAL).every((k) => !p[k]); }

  class ColorView {
    constructor(video, canvas) {
      this.video = video;
      this.canvas = canvas;
      this.params = { ...NEUTRAL };
      this.bypass = false;
      this.active = false;
      this.looping = false;
      this.gl = canvas.getContext('webgl2', {
        alpha: false, antialias: false, depth: false, stencil: false,
        desynchronized: true, powerPreference: 'high-performance', preserveDrawingBuffer: false,
      });
      this.supported = !!this.gl;
      if (this.supported) this._setup();
    }

    _setup() {
      const gl = this.gl;
      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAGMENT));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      this.prog = prog;

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'p');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      this.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      this.u = {};
      for (const name of ['range', 'balance', 'exposure', 'shadows', 'midtones', 'highlights', 'contrast', 'vibrance', 'saturation']) {
        this.u[name] = gl.getUniformLocation(prog, name);
      }
    }

    // p: control values (-100 to 100; exposure in hundredths of a stop).
    set(p) {
      this.params = { ...NEUTRAL, ...p };
      if (this.supported) {
        const gl = this.gl, u = this.u, q = this.params;
        const t = q.temperature / 100, m = q.tint / 100;
        const rgb = [1 + 0.3 * t, 1 - 0.15 * m, 1 - 0.3 * t];
        const norm = 1 / (rgb[0] * W[0] + rgb[1] * W[1] + rgb[2] * W[2]);
        gl.uniform1i(u.range, q.range);
        gl.uniform3f(u.balance, rgb[0] * norm, rgb[1] * norm, rgb[2] * norm);
        gl.uniform1f(u.exposure, Math.pow(2, q.exposure / 100));
        gl.uniform1f(u.shadows, q.shadows / 100);
        gl.uniform1f(u.midtones, q.midtones / 100);
        gl.uniform1f(u.highlights, q.highlights / 100);
        gl.uniform1f(u.contrast, q.contrast / 100);
        gl.uniform1f(u.vibrance, q.vibrance / 100);
        gl.uniform1f(u.saturation, 1 + q.saturation / 100);
      }
      this._update();
    }

    // While comparing, the original signal shows.
    setBypass(on) {
      this.bypass = !!on;
      this._update();
    }

    _update() {
      const active = this.supported && !this.bypass && !isNeutral(this.params);
      this.active = active;
      this.canvas.classList.toggle('hidden', !active);
      if (active) {
        this.render();
        this._loop();
      }
    }

    _loop() {
      if (this.looping) return;
      this.looping = true;
      const step = () => {
        if (!this.active) { this.looping = false; return; }
        this.render();
        if (this.video.requestVideoFrameCallback) this.video.requestVideoFrameCallback(step);
        else requestAnimationFrame(step);
      };
      if (this.video.requestVideoFrameCallback) this.video.requestVideoFrameCallback(step);
      else requestAnimationFrame(step);
    }

    // Draws the current video frame with the correction applied.
    render() {
      const v = this.video, gl = this.gl;
      if (!this.supported || !v.videoWidth) return false;
      if (this.canvas.width !== v.videoWidth || this.canvas.height !== v.videoHeight) {
        this.canvas.width = v.videoWidth;
        this.canvas.height = v.videoHeight;
      }
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return true;
    }
  }

  window.ColorView = ColorView;
  window.COLOR_NEUTRAL = NEUTRAL;
})();
