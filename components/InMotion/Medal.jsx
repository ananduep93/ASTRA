"use client";
import { useRef, useEffect } from "react";

const clamp = (value) => Math.min(1, Math.max(0, value));

// The dock remains in normal flow. Moving the inner layer never changes the
// bounds we measure, including while the viewport turns or the fonts load.
function connect(dock) {
  const stage = dock.querySelector(".medal-flight");
  const canvas = stage.querySelector("canvas");
  const caption = dock.parentElement.querySelector("h2");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const nav = document.querySelector(".motion-nav");
  let model,
    loading = false,
    disposed = false,
    frame = 0,
    visible = false;
  let pointerX = 0,
    pointerY = 0,
    x = 0,
    y = 0;

  function request() {
    if (!frame && visible && !document.hidden) frame = requestAnimationFrame(update);
  }

  async function load() {
    if (loading || navigator.connection?.saveData || reduced.matches) return;
    loading = true;
    try {
      const mark = new Image();
      mark.src = "/brand/astra-mark.webp";
      const [{ createMedal }] = await Promise.all([import("./medalScene"), mark.decode()]);
      if (disposed) return;
      model = createMedal(canvas, mark);
      if (model) {
        // Prewarm the shaders before the badge reaches the visible area.
        model.render({ size: dock.offsetWidth, pitch: 0, yaw: 0, roll: 0 });
      }
      request();
    } catch {
      // Keep the server-rendered vector badge on devices without WebGL.
      model?.dispose();
      model = undefined;
      canvas.hidden = true;
    }
  }

  function update() {
    frame = 0;
    if (!visible || document.hidden) return;
    const rect = dock.getBoundingClientRect();
    const cy = rect.top + rect.height / 2;
    const cx = rect.left + rect.width / 2;
    const h = window.innerHeight;
    const w = window.innerWidth;
    const still = reduced.matches || nav?.dataset.paused === "true";
    const t = still ? 1 : clamp((h * 1.4 - cy) / (h * 0.99));
    const arrival = t * t * (3 - 2 * t);
    const arc = Math.sin(t * Math.PI);
    const depart = still ? 0 : clamp((0.35 * h - cy) / (0.55 * h));
    // Keep the badge above the first line of copy until it reaches the left column.
    const desktop = w > 800;
    caption.style.opacity = desktop ? String(clamp((t - 0.91) / 0.09)) : "1";
    const dx = (w * 0.5 - cx) * (1 - arrival) * (desktop ? 1 - arrival : 1);
    const dy =
      (h * 0.76 - cy) * (1 - arrival) - arc * (desktop ? Math.min(h * 0.38, rect.width * 1.25) : h * 0.16);
    const zoom = 0.12 + 0.88 * arrival + arc * 0.86;
    stage.style.transform = "translate3d(" + dx + "px," + dy + "px,0) scale(" + zoom + ")";
    stage.style.opacity = String(clamp(t * 5));
    if (!model || cy < -rect.height || t === 0) return;
    x += (pointerX - x) * 0.16;
    y += (pointerY - y) * 0.16;
    model.render({
      size: rect.width,
      yaw: (arrival - 1) * Math.PI * 2 - 0.26 + depart * 1.73 + (still ? 0 : x * 0.48),
      pitch: 0.18 - arc * 0.55 + depart * 0.63 + (still ? 0 : y * 0.47),
      roll: 0.19 - (1 - arrival) * 1.7 - depart * 0.65,
    });
    if (!dock.dataset.ready) dock.dataset.ready = "true";
    if (!still && Math.abs(x - pointerX) + Math.abs(y - pointerY) > 0.002) request();
  }
  function move(e) {
    if (!visible || e.pointerType !== "mouse" || reduced.matches) return;
    pointerX = e.clientX / innerWidth - 0.5;
    pointerY = e.clientY / innerHeight - 0.5;
    request();
  }
  function lost() {
    delete dock.dataset.ready;
    model?.dispose();
    model = undefined;
  }
  const near = new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
      if (visible) {
        load();
        request();
      }
    },
    { rootMargin: "800px 0px" },
  );
  near.observe(dock);
  const preload = window.requestIdleCallback?.(load, { timeout: 1600 });
  const pause = new MutationObserver(request);
  if (nav) pause.observe(nav, { attributes: true, attributeFilter: ["data-paused"] });
  const size = new ResizeObserver(request);
  size.observe(dock);
  canvas.addEventListener("webglcontextlost", lost);
  window.addEventListener("scroll", request, { passive: true });
  window.addEventListener("resize", request);
  window.addEventListener("pointermove", move);
  document.addEventListener("visibilitychange", request);
  reduced.addEventListener("change", request);
  return () => {
    disposed = true;
    caption.style.removeProperty("opacity");
    if (preload !== undefined) window.cancelIdleCallback(preload);
    cancelAnimationFrame(frame);
    near.disconnect();
    size.disconnect();
    pause.disconnect();
    canvas.removeEventListener("webglcontextlost", lost);
    window.removeEventListener("scroll", request);
    window.removeEventListener("resize", request);
    window.removeEventListener("pointermove", move);
    document.removeEventListener("visibilitychange", request);
    reduced.removeEventListener("change", request);
    model?.dispose();
    delete dock.dataset.ready;
  };
}
export default function Medal({ children }) {
  const dock = useRef(null);
  useEffect(() => connect(dock.current), []);
  return (
    <div className="medal-dock" ref={dock} aria-hidden="true">
      <div className="medal-flight">
        {children}
        <canvas />
      </div>
    </div>
  );
}
