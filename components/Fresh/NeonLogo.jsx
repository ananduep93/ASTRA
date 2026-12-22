// Adapted from the supplied React Bits NeonLogo (JS + CSS) for ASTRA's two-line title.
import { useEffect, useRef, useState } from 'react';

const settings = {
  baseColor: '#4af13f',
  colors: ['#4af13f', '#26e0d8', '#36a712', '#a6f3fa', '#6fd6f7', '#5aaef0', '#368ec9', '#10445f'],
  heat: 0.42, radius: 1.5, softness: 0.25, swell: 0.1,
  idle: 'drift', speed: 2, igniteOnClick: true, interactive: true, opacity: 1
};
const FLOOR = 34;
const MAX_RENDER_DIM = 2400;
const FLARE_LEAD = 1;
const FLARE_HOLD = 0.95;
const FLARE_SECONDS = 2.2;

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uField;
uniform sampler2D uPalette;
uniform vec2 uRes;
uniform vec3 uBase;
uniform float uGain;
uniform float uGrow;
uniform vec3 uHand;
uniform vec3 uRadii;
uniform float uCool;
uniform float uSwell;
uniform float uLit;
uniform vec4 uFlare;
uniform float uFlareWidth;
uniform float uOpacity;
out vec4 outColor;

void main() {
  vec2 frag = gl_FragCoord.xy;
  float f = min(texture(uField, frag / uRes).r * uGain, 1.0) * uGrow;
  vec2 dv = frag - uHand.xy;
  float d2 = dot(dv, dv);
  float on = uHand.z;
  float m = uLit;
  if (on > 0.002) {
    f = min(f * (1.0 + uSwell * on * exp(-d2 / (uRadii.z * uRadii.z))), 1.0);
    float r = sqrt(d2) / uRadii.x;
    float k = r < 0.45 ? mix(1.0, 0.6, r / 0.45) : mix(0.6, 0.0, clamp((r - 0.45) / 0.55, 0.0, 1.0));
    f *= 1.0 - uCool * on * k;
    float t = clamp(1.0 - d2 / (uRadii.y * uRadii.y), 0.0, 1.0);
    m = max(m, on * t * t * (3.0 - 2.0 * t));
  }
  if (uFlare.z > 0.0) {
    float fd = length(frag - uFlare.xy);
    float lead = clamp((uFlare.z - fd) / uFlareWidth + 0.5, 0.0, 1.0);
    float trail = clamp((uFlare.w - fd) / uFlareWidth + 0.5, 0.0, 1.0);
    lead = lead * lead * (3.0 - 2.0 * lead);
    trail = trail * trail * (3.0 - 2.0 * trail);
    m = max(m, lead * (1.0 - trail));
  }
  vec4 heat = texture(uPalette, vec2((f * 255.0 + 0.5) / 256.0, 0.5));
  float grey = clamp((f * 255.0 - 70.0) / 45.0, 0.0, 1.0);
  vec3 rgb = mix(uBase, heat.rgb, 0.32 + 0.68 * m);
  float alpha = mix(grey, heat.a, m) * uOpacity;
  outColor = vec4(rgb * alpha, alpha);
}`;

const UNIFORMS = [
  'uField',
  'uPalette',
  'uRes',
  'uBase',
  'uGain',
  'uGrow',
  'uHand',
  'uRadii',
  'uCool',
  'uSwell',
  'uLit',
  'uFlare',
  'uFlareWidth',
  'uOpacity'
];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const compileShader = (gl, type, source) => {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
};

const startProgram = gl => {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = vertex && fragment ? gl.createProgram() : null;
  if (!vertex || !fragment || !program) {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  return { program, vertex, fragment };
};

const finishProgram = (gl, job) => {
  const { program, vertex, fragment } = job;
  const linked = gl.getProgramParameter(program, gl.LINK_STATUS);
  if (!linked && !gl.isContextLost()) {
    const broken = [vertex, fragment].filter(shader => !gl.getShaderParameter(shader, gl.COMPILE_STATUS));
    if (broken.length) broken.forEach(shader => console.error(gl.getShaderInfoLog(shader)));
    else console.error(gl.getProgramInfoLog(program));
  }
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!linked) {
    gl.deleteProgram(program);
    return null;
  }
  const uniforms = {};
  for (const name of UNIFORMS) uniforms[name] = gl.getUniformLocation(program, name);
  return { program, uniforms };
};

const makeTexture = gl => {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  return texture;
};

// The lettering as one grey picture, drawn ahead of time by scripts/make-neon-field.html. Drawing it here
// froze the page for ~0.4 s just as the reels came near.
const FIELD = '/reels/neon-field.webp';

export default function NeonLogo() {
  const canvasRef = useRef(null);
  const releaseRef = useRef(0);
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = canvas.parentElement;
    cancelAnimationFrame(releaseRef.current);
    releaseRef.current = 0;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'default'
    });
    if (!gl) return undefined;
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    let job = startProgram(gl);
    if (!job) return undefined;
    let surface = null;
    if (!parallel) {
      surface = finishProgram(gl, job);
      job = null;
      if (!surface) return undefined;
    }
    const vao = gl.createVertexArray();
    const fieldTexture = makeTexture(gl);
    const paletteTexture = makeTexture(gl);
    let fieldReady = false;
    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    const probeContext = probe.getContext('2d', { willReadFrequently: true });
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const state = {
      width: 1,
      height: 1,
      ratio: 1,
      paletteKey: '',
      base: [0.66, 0.33, 0.97],
      baseKey: '',
      unit: 1,
      box: [0, 0, 0, 0],
      pointer: { x: 0, y: 0, inside: false },
      hand: { x: 0, y: 0, tx: 0, ty: 0, power: 0, placed: false },
      drift: 0,
      release: 1,
      anchor: null,
      flare: null
    };
    let raf = 0;
    let last = 0;
    let visible = true;
    let alive = true;
    let lost = false;

    const toRgb = (value, fallback) => {
      if (!probeContext || !value) return fallback;
      const css = /^[0-9a-f]{3,8}$/i.test(value) ? `#${value}` : value;
      probeContext.clearRect(0, 0, 1, 1);
      probeContext.fillStyle = '#000000';
      probeContext.fillStyle = css;
      probeContext.fillRect(0, 0, 1, 1);
      const [r, g, b] = probeContext.getImageData(0, 0, 1, 1).data;
      return [r, g, b];
    };

    const syncPalette = s => {
      const key = s.colors.join('|');
      if (key === state.paletteKey) return;
      state.paletteKey = key;
      const stops = s.colors.map(color => toRgb(color, [255, 255, 255]));
      if (stops.length === 1) stops.push(stops[0]);
      const table = new Uint8Array(256 * 4);
      for (let i = FLOOR; i < 256; i++) {
        const x = ((i - FLOOR) / (255 - FLOOR)) * (stops.length - 1);
        const k = Math.min(stops.length - 2, Math.floor(x));
        const f = x - k;
        for (let c = 0; c < 3; c++) table[i * 4 + c] = Math.round(stops[k][c] + (stops[k + 1][c] - stops[k][c]) * f);
        table[i * 4 + 3] = Math.round(255 * clamp((i - FLOOR) / 26, 0, 1));
      }
      gl.bindTexture(gl.TEXTURE_2D, paletteTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, table);
    };

    const syncBase = s => {
      if (s.baseColor === state.baseKey) return;
      state.baseKey = s.baseColor;
      state.base = toRgb(s.baseColor, [168, 85, 247]).map(v => v / 255);
    };

    const field = new Image();
    field.src = FIELD;
    // decode() works off the main thread, so only the short upload is left for this one.
    field.decode().then(() => {
      if (!alive || lost || gl.isContextLost()) return;
      gl.bindTexture(gl.TEXTURE_2D, fieldTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, field);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      fieldReady = true;
      wake();
    }, () => {}); // no picture: the plain words stay

    const render = () => {
      if (!surface || !fieldReady || lost) return;
      const s = settings;
      syncPalette(s);
      syncBase(s);
      state.unit = Math.sqrt(canvas.width * canvas.height) / 139;
      state.box = [canvas.width / 2, canvas.height / 2, canvas.width, canvas.height];
      const u = surface.uniforms;
      const r = state.ratio;
      const spread = s.radius;
      const unit = state.unit;
      const hand = state.hand;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(surface.program);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, fieldTexture);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, paletteTexture);
      gl.uniform1i(u.uField, 0);
      gl.uniform1i(u.uPalette, 1);
      gl.uniform2f(u.uRes, canvas.width, canvas.height);
      gl.uniform3f(u.uBase, state.base[0], state.base[1], state.base[2]);
      gl.uniform1f(u.uGain, 1); // evened out in the picture
      gl.uniform1f(u.uGrow, 1);
      gl.uniform3f(u.uHand, hand.x * r, canvas.height - hand.y * r, hand.power);
      gl.uniform3f(
        u.uRadii,
        (60 + s.heat * 50) * unit * spread,
        (95 + s.heat * 55) * unit * spread,
        62 * unit * spread
      );
      gl.uniform1f(u.uCool, 0.35 + s.heat * 0.55);
      gl.uniform1f(u.uSwell, 0.75 * s.swell);
      gl.uniform1f(u.uLit, s.idle === 'lit' ? 1 : 0);
      const flare = state.flare;
      const flareWidth = 70 * unit;
      if (flare) {
        const [cx, cy, bw, bh] = state.box;
        const fx = flare.x * r;
        const fy = flare.y * r;
        const reach =
          Math.max(
            Math.hypot(fx - (cx - bw / 2), fy - (cy - bh / 2)),
            Math.hypot(fx - (cx + bw / 2), fy - (cy - bh / 2)),
            Math.hypot(fx - (cx - bw / 2), fy - (cy + bh / 2)),
            Math.hypot(fx - (cx + bw / 2), fy - (cy + bh / 2))
          ) +
          flareWidth * 1.5;
        const lead = clamp(flare.age / FLARE_LEAD, 0, 1);
        const trail = clamp((flare.age - FLARE_HOLD) / (FLARE_SECONDS - FLARE_HOLD), 0, 1);
        const leadFront = reach * (1 - (1 - lead) * (1 - lead)) - flareWidth;
        const trailFront = trail > 0 ? reach * trail * trail * (3 - 2 * trail) - flareWidth : -1e6;
        gl.uniform4f(u.uFlare, fx, canvas.height - fy, Math.max(leadFront, 0.001), trailFront);
      } else {
        gl.uniform4f(u.uFlare, 0, 0, 0, 0);
      }
      gl.uniform1f(u.uFlareWidth, flareWidth);
      gl.uniform1f(u.uOpacity, s.opacity);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!canvas.dataset.lit) canvas.dataset.lit = 'true';
      gl.bindVertexArray(null);
    };

    const resize = () => {
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      const base = Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2);
      const longest = Math.max(width, height) * base;
      const ratio = longest > MAX_RENDER_DIM ? (base * MAX_RENDER_DIM) / longest : base;
      const pixelWidth = Math.max(1, Math.round(width * ratio));
      const pixelHeight = Math.max(1, Math.round(height * ratio));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      state.width = width;
      state.height = height;
      state.ratio = pixelHeight / height;
      render();
    };

    const ready = () => {
      if (surface) return true;
      if (!job || !parallel || !gl.getProgramParameter(job.program, parallel.COMPLETION_STATUS_KHR)) return false;
      surface = finishProgram(gl, job);
      job = null;
      return Boolean(surface);
    };

    const driftTarget = () => {
      const [cx, cy, bw, bh] = state.box;
      const r = state.ratio || 1;
      const t = state.drift;
      return {
        x: (cx + Math.sin(t * 0.53) * bw * 0.42 + Math.sin(t * 1.31 + 1.7) * bw * 0.06) / r,
        y: (cy + Math.sin(t * 0.79 + 0.6) * bh * 0.32) / r
      };
    };

    const frame = now => {
      raf = 0;
      if (!alive || !visible || document.hidden || lost) return;
      if (!ready() || !fieldReady) {
        if (job) raf = requestAnimationFrame(frame);
        return;
      }
      const s = settings;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      const hand = state.hand;
      const pointer = state.pointer;
      const hovering = !reduce && s.interactive && pointer.inside;
      const drifting = !hovering && s.idle === 'drift' && !reduce;
      let want = 0;
      if (hovering) {
        hand.tx = pointer.x;
        hand.ty = pointer.y;
        state.anchor = { x: hand.x, y: hand.y };
        state.release = 0;
        want = 1;
      } else if (drifting) {
        state.drift += dt * s.speed;
        state.release = Math.min(1, state.release + dt / 1.4);
        const spot = driftTarget();
        const blend = state.release * state.release * (3 - 2 * state.release);
        const from = state.anchor || spot;
        hand.tx = from.x + (spot.x - from.x) * blend;
        hand.ty = from.y + (spot.y - from.y) * blend;
        want = 1;
      }
      if (!hand.placed && want) {
        hand.x = hand.tx;
        hand.y = hand.ty;
        hand.placed = true;
      }
      const follow = 1 - Math.pow(0.002, dt);
      hand.x += (hand.tx - hand.x) * follow;
      hand.y += (hand.ty - hand.y) * follow;
      hand.power += (want - hand.power) * (1 - Math.pow(0.01, dt));
      if (!want && hand.power < 0.004) {
        hand.power = 0;
        hand.placed = false;
      }
      if (state.flare) {
        state.flare.age += dt;
        if (state.flare.age >= FLARE_SECONDS) state.flare = null;
      }
      render();
      const settling =
        Math.abs(want - hand.power) > 0.004 ||
        Math.abs(hand.tx - hand.x) > 0.05 ||
        Math.abs(hand.ty - hand.y) > 0.05 ||
        Boolean(state.flare) ||
        drifting;
      if (settling) raf = requestAnimationFrame(frame);
      else last = 0;
    };

    const wake = () => {
      if (!raf && alive && visible && !document.hidden && !lost) raf = requestAnimationFrame(frame);
    };
    const locate = event => {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
    };

    const onPointerMove = event => {
      const spot = locate(event);
      state.pointer.x = spot.x;
      state.pointer.y = spot.y;
      state.pointer.inside = spot.inside;
      wake();
    };

    const onPointerDown = event => {
      const s = settings;
      if (!s.interactive || !s.igniteOnClick || event.button !== 0 || reduce) return;
      const spot = locate(event);
      if (!spot.inside) return;
      state.flare = { x: spot.x, y: spot.y, age: 0 };
      wake();
    };

    const onPointerLeave = () => {
      state.pointer.inside = false;
      wake();
    };

    const onVisibility = () => {
      last = 0;
      wake();
    };

    const onLost = event => {
      event.preventDefault();
      delete canvas.dataset.lit;
      lost = true;
      cancelAnimationFrame(raf);
      raf = 0;
    };

    const onRestored = () => setGeneration(value => value + 1);

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    const intersection = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting);
      if (visible) {
        last = 0;
        wake();
      }
    });
    intersection.observe(container);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerdown', onPointerDown);
    document.documentElement.addEventListener('pointerleave', onPointerLeave);
    document.addEventListener('visibilitychange', onVisibility);
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);

    resize();
    wake();
    return () => {
      delete canvas.dataset.lit;
      alive = false;
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      intersection.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerdown', onPointerDown);
      document.documentElement.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      if (!gl.isContextLost()) {
        gl.deleteVertexArray(vao);
        gl.deleteTexture(fieldTexture);
        gl.deleteTexture(paletteTexture);
        if (surface) gl.deleteProgram(surface.program);
        const release = () => {
          if (!job || gl.isContextLost()) return;
          if (parallel && !gl.getProgramParameter(job.program, parallel.COMPLETION_STATUS_KHR)) {
            requestAnimationFrame(release);
            return;
          }
          gl.deleteShader(job.vertex);
          gl.deleteShader(job.fragment);
          gl.deleteProgram(job.program);
          job = null;
        };
        release();
      }
      const free = () => {
        releaseRef.current = 0;
        if (!canvas.isConnected && !gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
      };
      if (canvas.isConnected) releaseRef.current = requestAnimationFrame(free);
      else free();
    };
  }, [generation]);

  return <canvas ref={canvasRef} className="fxr-neon" aria-hidden="true" />;
}
