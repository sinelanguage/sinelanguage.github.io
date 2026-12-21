(function () {
  // Preview the two treatments without adding controls to the landing page.
  const style = new URLSearchParams(location.search).get("bg") || "harmonics";
  if (style !== "harmonics" && style !== "prism") return;

  const canvas = document.querySelector(".backdrop");
  const gl = canvas.getContext("webgl2", { antialias: false, depth: false });
  if (!gl) return;

  const vertex = `#version 300 es
    out vec2 uv;
    void main() {
      // A single triangle covers the viewport.
      uv = vec2(gl_VertexID << 1 & 2, gl_VertexID & 2);
      gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
    }`;

  const harmonics = `
    vec4 paint(vec2 p, float t) {
      float x = p.x;
      float drift = 0.36 * sin(t);
      float mid = 0.18 - 0.19*x + 0.105*cos(12.0*x + 0.6 + drift)
                + 0.07*sin(7.0*x - drift);
      float span = 0.12*cos(9.0*x + 0.25 - drift) + 0.035*sin(15.0*x + t);
      float band = (p.y - mid) / max(abs(span), 0.003);
      float count = mix(12.0, 23.0, wide);
      float phase = count * (band * 0.5 + 0.5);
      float pixel = max(fwidth(phase), 0.001);
      float line = abs(fract(phase + 0.5) - 0.5) / pixel;
      float ink = 1.0 - smoothstep(0.0, 1.25, line);
      float edge = 1.0 - smoothstep(1.0, 1.0 + pixel/count, abs(band));
      float density = smoothstep(0.24, 0.85, pixel);
      float alpha = mix(0.06 + 0.52*ink, 0.36, density) * edge;
      vec3 color = mix(vec3(0.02,0.75,0.94), vec3(0.23,0.33,1.0),
                       0.5 + 0.5*sin(9.0*x + 0.9*band + t));
      return vec4(color, alpha);
    }`;

  const prism = `
    vec4 paint(vec2 p, float t) {
      float x = p.x + 0.04*sin(t);
      float y = p.y + 0.02*cos(t);
      float a = y - 0.52 + 2.5*x - 3.6*x*x + 2.1*x*x*x;
      float b = y - 0.17 - 0.26*x + 1.9*x*x;
      float c = y - 0.42 + 2.85*x - 4.4*x*x + 1.5*x*x*x;
      // Soft bands of refracted light with a narrow highlight on each lip.
      float blue = exp(-abs(a)*6.0) * (0.32 + 0.68*smoothstep(-0.005,0.06,a));
      float iris = exp(-abs(b)*9.0) * (1.0 - 0.74*smoothstep(-0.06,0.002,b));
      float cyan = exp(-abs(c)*14.0);
      vec3 color = blue*vec3(0.03,0.42,1.0) + iris*vec3(0.59,0.31,1.0)
                 + cyan*vec3(0.04,0.94,0.98);
      float rim = 0.39*exp(-abs(a)*290.0) + 0.24*exp(-abs(b)*420.0);
      float light = blue + iris + cyan;
      return vec4(color / max(light, 0.001), 0.43*light + rim);
    }`;

  const fragment = `#version 300 es
    precision highp float;
    in vec2 uv;
    uniform float time;
    uniform float wide;
    uniform vec3 margins;
    out vec4 pixelColor;
    ${style === "prism" ? prism : harmonics}
    void main() {
      // Frame the copy from opposite corners, compressing the art on phones.
      bool top = uv.x + uv.y > 1.0;
      vec2 p = top ? 1.0 - uv : uv;
      // Fade before reaching the intro or the last row of logos.
      float side = smoothstep(0.0, margins.x, p.x);
      float inset = top ? margins.y * mix(0.58, 1.0, wide) : margins.z;
      float quiet = side * smoothstep(inset * 0.52, inset, p.y);
      p *= mix(vec2(0.76, 3.1), vec2(1.0), wide);
      if (!top) p *= vec2(1.15, 1.8);
      vec4 layer = paint(p, time + (top ? 0.0 : 1.8));
      float fade = 1.0 - smoothstep(0.09, 0.75, p.x + 0.92*p.y);
      float opacity = min(layer.a, 0.85) * fade * (1.0 - 0.92*quiet);
      pixelColor = vec4(layer.rgb * opacity, opacity);
    }`;

  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER, vertex);
  attach(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  const time = gl.getUniformLocation(program, "time");
  const wide = gl.getUniformLocation(program, "wide");
  const margins = gl.getUniformLocation(program, "margins");
  const page = document.querySelector(".page");
  const intro = document.querySelector(".intro");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let frame;
  let last = 0;

  function render(now) {
    if (document.hidden || gl.isContextLost()) return;
    if (now - last >= 1000 / 24 || !last) {
      gl.uniform1f(time, reduced.matches ? 0 : now * 0.00018);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      last = now;
    }
    if (!reduced.matches) frame = requestAnimationFrame(render);
  }

  function refresh() {
    cancelAnimationFrame(frame);
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const scale = Math.min(devicePixelRatio, Math.sqrt(2200000 / (w * h)));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform1f(wide, Math.min(1, Math.max(0, (w - 480) / 640)));
    gl.uniform3f(margins, page.offsetLeft / w, intro.offsetTop / h,
      1 - (page.offsetTop + page.offsetHeight) / h);
    last = 0;
    render(performance.now());
  }
  new ResizeObserver(refresh).observe(canvas);
  reduced.addEventListener("change", refresh);
  document.addEventListener("visibilitychange", refresh);
})();
