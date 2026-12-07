"use client";

/**
 * Decay effect on a playing reel: fast mouse movement over it tears the frame apart at the edges,
 * then it pulls itself back together; at rest the edges fray slowly.
 * Adapted from React Bits' DecayCard (MIT): draws a <video> (9:16) instead of an image, takes its
 * values from lib/motion.js `memories.decay`, reacts only while hovered (no window listener),
 * and stops drawing when off screen or paused. The parent decides when to use it (mouse,
 * WebGL2, no reduced motion); otherwise the plain video shows.
 *
 * The canvas is 124% of the frame (BLEED) so the tears can spill past the edges.
 */
import { useEffect, useRef } from "react";
import { memories as MEM } from "@/lib/motion";

const D = MEM.decay;
const BLEED = 1.24;
const VW = 540; // the shader's view box: the reel's 9:16 frame
const VH = 960;

const VERTEX = `#version 300 es
in vec2 position;
out vec2 vUv;
void main() {
  vUv = vec2(position.x * 0.5 + 0.5, 0.5 - position.y * 0.5);
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uImage;
uniform vec2 uSize;
uniform vec2 uImageSize;
uniform float uUnit;
uniform float uScale;
uniform float uIdle;
uniform float uFrequency;
uniform int uOctaves;
uniform float uRadius;
uniform float uTime;
uniform float uReady;
in vec2 vUv;
out vec4 fragColor;
const vec2 VIEW = vec2(${VW}.0, ${VH}.0);

vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  vec3 ns = (1.0 / 7.0) * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

float turbulence(vec2 p, float z) {
  float sum = 0.0;
  float amp = 1.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uOctaves) break;
    sum += abs(snoise(vec3(p, z))) * amp;
    p = p * 2.0 + 19.19;
    amp *= 0.5;
  }
  return clamp(sum * 0.45 + 0.231, 0.0, 1.0);
}

float roundedBox(vec2 p, vec2 extent, float r) {
  vec2 q = abs(p) - extent + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec3 sampleImage(vec2 view) {
  vec2 uv = view / VIEW;
  float card = VIEW.x / VIEW.y;
  float image = uImageSize.x / max(1.0, uImageSize.y);
  vec2 scale = card > image ? vec2(1.0, image / card) : vec2(card / image, 1.0);
  return texture(uImage, (uv - 0.5) * scale + 0.5).rgb;
}

void main() {
  vec2 view = VIEW * 0.5 + (vUv * uSize - uSize * 0.5) / uUnit;
  float inside = min(min(view.x, VIEW.x - view.x), min(view.y, VIEW.y - view.y));
  float rim = 1.0 - smoothstep(0.0, 160.0, inside);
  float drift = snoise(vec3(view * 0.004 + 1.48, uTime * 0.12)) * 0.5 + 0.5;
  float idle = uIdle * mix(smoothstep(0.55, 0.95, drift) * 0.5, 0.25 + 0.75 * smoothstep(0.3, 0.8, drift), rim);
  float scale = uScale * mix(0.2, 1.0, rim) + idle * 120.0;
  vec2 offset = vec2(0.0);
  if (scale > 0.01) {
    vec2 p = view * uFrequency + vec2(69.24, 36.68);
    float z = uTime * uIdle * 0.5 + 12.4;
    offset = scale * (vec2(turbulence(p, z), turbulence(p + vec2(31.7, 47.3), z + 5.3)) - 0.5);
  }
  vec2 source = view + offset;
  float edge = roundedBox(source - VIEW * 0.5, VIEW * 0.5, uRadius);
  float alpha = (1.0 - smoothstep(-0.75 / uUnit, 0.75 / uUnit, edge)) * uReady;
  fragColor = vec4(sampleImage(source) * alpha, alpha);
}`;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const soften = (v, bound) => (v > bound ? bound + (v - bound) * 0.2 : v < -bound ? -bound + (v + bound) * 0.2 : v);

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return sh;
  gl.deleteShader(sh);
  return null;
}

/** Returns false (the caller keeps the plain video) when WebGL2 is not available. */
export function decayAvailable() {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

export default function DecayVideo({ videoRef, rootRef }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!root || !canvas || !video) return undefined;
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return undefined;

    const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    if (!vs || !fs) return undefined;
    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.bindAttribLocation(program, 0, "position");
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return undefined;

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); // video frames: no mipmaps
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    const u = {};
    for (const n of ["uImage", "uSize", "uImageSize", "uUnit", "uScale", "uIdle", "uFrequency", "uOctaves", "uRadius", "uTime", "uReady"]) {
      u[n] = gl.getUniformLocation(program, n);
    }

    const st = { x: 0, y: 0, rotate: 0, level: 0, time: 0, cx: 0, cy: 0, lx: 0, ly: 0, hovered: false, visible: false, ready: false };
    let raf = 0;
    let last = performance.now();
    let alive = true;

    const upload = () => {
      if (video.readyState < 2) return; // HAVE_CURRENT_DATA: a frame to draw
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      st.ready = true;
    };

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      if (!w || !h) return;
      const unit = Math.max(w / VW, h / VH) / BLEED;
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(u.uImage, 0);
      gl.uniform2f(u.uSize, w, h);
      gl.uniform2f(u.uImageSize, video.videoWidth || VW, video.videoHeight || VH);
      gl.uniform1f(u.uUnit, unit);
      gl.uniform1f(u.uScale, st.level * D.intensity * 440);
      gl.uniform1f(u.uIdle, D.idle);
      gl.uniform1f(u.uFrequency, 0.003 + D.grain * 0.047);
      gl.uniform1i(u.uOctaves, D.detail);
      gl.uniform1f(u.uRadius, (D.radius * (w / Math.max(1, canvas.clientWidth))) / unit);
      gl.uniform1f(u.uTime, st.time);
      gl.uniform1f(u.uReady, st.ready ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const frame = (now) => {
      raf = 0;
      if (!alive || !st.visible) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      st.time += dt;

      const speed = Math.hypot(st.cx - st.lx, st.cy - st.ly) / dt;
      st.lx = st.cx;
      st.ly = st.cy;
      let nx = 0;
      let ny = 0;
      if (st.hovered) {
        const r = root.getBoundingClientRect();
        nx = clamp(((st.cx - r.left) / Math.max(1, r.width)) * 2 - 1, -1, 1);
        ny = clamp(((st.cy - r.top) / Math.max(1, r.height)) * 2 - 1, -1, 1);
      }
      const follow = 1 - Math.exp(-dt / D.follow);
      const tx = soften(nx * 120, D.travel);
      const ty = soften(ny * 120, D.travel);
      st.x += (tx - st.x) * follow;
      st.y += (ty - st.y) * follow;
      st.rotate += (nx * D.tilt - st.rotate) * follow;
      let wanted = st.hovered ? clamp(speed / (2400 - 2100 * D.sensitivity), 0, 1) ** 2 : 0;
      if (st.hovered) wanted = Math.max(wanted, D.hoverDecay);
      st.level += (wanted - st.level) * (1 - Math.exp(-dt / (wanted > st.level ? 0.08 : D.recovery)));
      root.style.transform = `translate3d(${st.x.toFixed(2)}px, ${st.y.toFixed(2)}px, 0) rotate(${st.rotate.toFixed(3)}deg)`;

      upload();
      draw();
      raf = requestAnimationFrame(frame); // the video keeps changing while on screen
    };

    const wake = () => {
      if (raf || !alive || !st.visible) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5); // capped: two video canvases
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
      draw();
    };

    const onMove = (e) => {
      st.cx = e.clientX;
      st.cy = e.clientY;
    };
    const onEnter = (e) => {
      st.hovered = true;
      st.cx = st.lx = e.clientX;
      st.cy = st.ly = e.clientY;
    };
    const onLeave = () => {
      st.hovered = false;
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      st.visible = e.isIntersecting;
      if (st.visible) wake();
    });
    io.observe(root);
    root.addEventListener("pointermove", onMove, { passive: true });
    root.addEventListener("pointerenter", onEnter);
    root.addEventListener("pointerleave", onLeave);
    root.dataset.decay = "on"; // CSS hides the plain video under the canvas
    resize();

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerenter", onEnter);
      root.removeEventListener("pointerleave", onLeave);
      delete root.dataset.decay;
      root.style.transform = "";
      gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      // Free the GPU context only once the canvas has really left the page: React (dev / Strict
      // Mode) runs this cleanup and then the effect again on the same canvas, which needs it.
      requestAnimationFrame(() => {
        if (!canvas.isConnected) gl.getExtension("WEBGL_lose_context")?.loseContext();
      });
    };
  }, [videoRef, rootRef]);

  return <canvas ref={canvasRef} className="decay-canvas" aria-hidden="true" />;
}
