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
import { DECAY_VERTEX, decayFragment, clamp, soften, compile, decayAvailable } from "@/lib/decayShader";

export { decayAvailable };

const D = MEM.decay;
const BLEED = 1.24;
const VW = 540; // the shader's view box: the reel's 9:16 frame
const VH = 960;

const VERTEX = DECAY_VERTEX;
const FRAGMENT = decayFragment(VW, VH);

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

    // Upload a video frame only when the video has a NEW one (~30 a second), not on every screen
    // frame (120 a second on a 120 Hz screen): the copy into the GPU is the costly part here.
    // requestVideoFrameCallback says when a new frame is ready; without it, currentTime changing does.
    const rvfc = typeof video.requestVideoFrameCallback === "function";
    let fresh = true; // a new frame waits to be uploaded
    let lastTime = -1;
    let vfc = 0;
    const onVideoFrame = () => {
      fresh = true;
      vfc = alive ? video.requestVideoFrameCallback(onVideoFrame) : 0;
      wake();
    };
    if (rvfc) vfc = video.requestVideoFrameCallback(onVideoFrame);
    const upload = () => {
      if (video.readyState < 2) return false; // HAVE_CURRENT_DATA: a frame to draw
      if (!rvfc && video.currentTime !== lastTime) fresh = true;
      if (!fresh && st.ready) return false;
      fresh = false;
      lastTime = video.currentTime;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      st.ready = true;
      return true;
    };
    let lastTransform = "";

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
      const transform = `translate3d(${st.x.toFixed(2)}px, ${st.y.toFixed(2)}px, 0) rotate(${st.rotate.toFixed(3)}deg)`;
      if (transform !== lastTransform) {
        lastTransform = transform; // a style write only when it changed (each one restyles the reel)
        root.style.transform = transform;
      }

      const uploaded = upload();
      // At rest (no mouse on it, the tear settled, the reel back in place) it redraws only with a new
      // video frame: the slow idle fray moves at the video's own rate then. Under the mouse: every frame.
      const settled = !st.hovered && st.level < 0.002 && Math.abs(st.x) < 0.05 && Math.abs(st.y) < 0.05 && Math.abs(st.rotate) < 0.01;
      if (uploaded || !settled) draw();
      // With requestVideoFrameCallback a settled reel sleeps until the next video frame wakes it.
      if (settled && rvfc) return;
      raf = requestAnimationFrame(frame);
    };

    const wake = () => {
      if (raf || !alive || !st.visible) return;
      // Keep the clock running across a short sleep between video frames (the idle fray moves at
      // its real speed); after a long one (off screen, paused) start a fresh step.
      const now = performance.now();
      if (now - last > 200) last = now;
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
      wake();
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
      if (vfc) video.cancelVideoFrameCallback?.(vfc);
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
