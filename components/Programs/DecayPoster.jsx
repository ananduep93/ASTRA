"use client";

/**
 * The mission list's poster card with the decay effect (adapted from React Bits' DecayCard, MIT;
 * the shader is shared with the Memories reels in lib/decayShader.js). Values from lib/motion.js
 * `missionIndex.decay`.
 *
 * MissionIndex writes the poster to show into data-url on the root ("" hides the card): each new
 * poster appears torn apart (decay.burst) and pulls itself together over decay.recovery seconds;
 * at rest its edges fray slowly (decay.idle). It draws only while a poster is shown and the stage
 * is on screen. If WebGL2 or the shader fails, data-failed="true" hands the posters back to the dots.
 *
 * The canvas is 124% of the card (BLEED) so the tears can spill past its edges.
 */
import { useEffect, useRef } from "react";
import { missionIndex as MI } from "@/lib/motion";
import { DECAY_VERTEX, decayFragment, compile } from "@/lib/decayShader";

const D = MI.decay;
const BLEED = 1.24;
const VW = 810; // the shader's view box: the poster's 3:4
const VH = 1080;

export default function DecayPoster({ className = "" }) {
  const rootRef = useRef(null);
  const canvasRef = useRef(null);

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return undefined;
    const fail = () => {
      root.dataset.failed = "true";
      return undefined;
    };
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return fail();

    const vs = compile(gl, gl.VERTEX_SHADER, DECAY_VERTEX);
    const fs = compile(gl, gl.FRAGMENT_SHADER, decayFragment(VW, VH));
    if (!vs || !fs) return fail();
    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.bindAttribLocation(program, 0, "position");
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return fail();

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); // drawn smaller than the file
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    const u = {};
    for (const n of ["uImage", "uSize", "uImageSize", "uUnit", "uScale", "uIdle", "uFrequency", "uOctaves", "uRadius", "uTime", "uReady"]) {
      u[n] = gl.getUniformLocation(program, n);
    }

    // url: the poster asked for; shown: the one on the texture; alpha fades it in.
    const st = { url: "", shown: "", level: 0, alpha: 0, time: 0, visible: false, iw: VW, ih: VH };
    const images = new Map(); // url -> HTMLImageElement (each poster loads once)
    let raf = 0;
    let last = performance.now();
    let alive = true;

    const imageOf = (url) => {
      let img = images.get(url);
      if (!img) {
        img = new Image();
        img.decoding = "async";
        img.src = url;
        // decode() runs off the main thread; an <img> that is only "loaded" was decoded inside the
        // texImage2D call below (a frame stall).
        img
          .decode()
          .then(() => {
            img.dataset.ready = "1";
            if (alive && st.url === url && st.shown !== url) show(url);
          })
          .catch(() => {});
        images.set(url, img);
      }
      return img;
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
      gl.uniform2f(u.uImageSize, st.iw, st.ih);
      gl.uniform1f(u.uUnit, unit);
      gl.uniform1f(u.uScale, st.level * D.intensity * 440);
      gl.uniform1f(u.uIdle, D.idle);
      gl.uniform1f(u.uFrequency, 0.003 + D.grain * 0.047);
      gl.uniform1i(u.uOctaves, D.detail);
      gl.uniform1f(u.uRadius, (D.radius * (w / Math.max(1, canvas.clientWidth))) / unit);
      gl.uniform1f(u.uTime, st.time);
      gl.uniform1f(u.uReady, st.alpha);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const frame = (now) => {
      raf = 0;
      if (!alive || !st.visible || !st.shown) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      st.time += dt;
      st.level += (0 - st.level) * (1 - Math.exp(-dt / D.recovery));
      st.alpha = Math.min(1, st.alpha + dt / Math.max(0.01, D.fadeIn));
      draw();
      raf = requestAnimationFrame(frame); // the edges keep fraying while shown
    };

    const wake = () => {
      if (raf || !alive || !st.visible || !st.shown) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    // Put a loaded poster on the card: it starts torn apart (and faded) and pulls together.
    function show(url) {
      const img = images.get(url);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      st.iw = img.naturalWidth || VW;
      st.ih = img.naturalHeight || VH;
      st.shown = url;
      st.level = D.burst;
      st.alpha = 0;
      root.dataset.on = "true";
      wake();
    }

    const want = () => {
      const url = root.dataset.url || "";
      if (url === st.url) return;
      st.url = url;
      if (!url) {
        root.dataset.on = "false"; // CSS fades the card out; the last frame stays until then
        st.shown = "";
        return;
      }
      const img = imageOf(url);
      if (img.dataset.ready) show(url); // decoded already (else show() runs when decode() resolves)
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
      draw();
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      st.visible = e.isIntersecting;
      if (st.visible) wake();
    });
    io.observe(root);
    const mo = new MutationObserver(want);
    mo.observe(root, { attributes: true, attributeFilter: ["data-url"] });
    root.dataset.ready = "true";
    resize();
    want();

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      mo.disconnect();
      delete root.dataset.ready;
      for (const img of images.values()) img.onload = null;
      gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      // Free the GPU context only once the canvas has really left the page (dev / Strict Mode runs
      // this cleanup and then the effect again on the same canvas).
      requestAnimationFrame(() => {
        if (!canvas.isConnected) gl.getExtension("WEBGL_lose_context")?.loseContext();
      });
    };
  }, []);

  return (
    // data-url / data-on / data-failed are written by MissionIndex and the effect above, not by React.
    <div ref={rootRef} className={`decay-poster ${className}`} aria-hidden="true">
      <canvas ref={canvasRef} className="decay-poster-canvas" />
    </div>
  );
}
