/**
 * Quality tier detection: "low" | "mid" | "high", or "none" when WebGL is
 * unavailable. Browser-only (call it from client components after mount).
 *
 * particles = the hero dots AND the shape dots (finale logo, program detail), each.
 * "low" and "none" get the static page (no WebGL): plain stacked sections.
 * Override for testing with ?quality=low|mid|high in the URL.
 */

export const TIERS = {
  low: { webgl: false }, // static page
  // detailParticles: how many of the shape dots a program shape uses (one shape at a time).
  // dpr: [min, max] canvas pixel ratio. The canvas draws at min(devicePixelRatio, max): below the
  // screen's own ratio the browser stretches the picture and every dot goes soft (a DPR-3 phone at
  // 1.5 was upscaled 2x). Phones may go to 2.5 now; the governor below steps it down if frames are slow.
  mid: { webgl: true, dpr: [1, 2.5], antialias: false, particles: 14000, detailParticles: 8000 },
  high: { webgl: true, dpr: [1, 2], antialias: false, particles: 14000, detailParticles: 8000 },
};

/**
 * The automatic downgrade (the safety net, components/World/Scene.jsx QualityGovernor): when the
 * rolling frame time stays above slowMs for windowS seconds, step the quality down: the pixel
 * ratio first (dprStep at a time, down to dprFloor), then the shape dots (detailStep of the
 * current count, down to detailFloor of the tier's). After a step it waits settleS before judging
 * again. Low-end devices never get here: they get the static page (detectQuality).
 */
export const GOVERNOR = {
  slowMs: 25, // ~40 fps
  windowS: 1.5,
  graceS: 3, // after the canvas starts (shader compile, first sampling): not judged
  settleS: 2,
  dprStep: 0.5,
  dprFloor: 1,
  detailStep: 0.7,
  detailFloor: 0.5,
};

/**
 * What the governor has set right now (null = the tier's own value). Read every frame by the
 * scene (detail: how many shape dots a NEW shape uses). `steps` lists what it did (debug / tests).
 */
export const qualityLive = { detail: null, dpr: null, steps: [] };

function webglInfo() {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) return null;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
    gl.getExtension("WEBGL_lose_context")?.loseContext(); // free the test context
    return { renderer };
  } catch {
    return null;
  }
}

export function detectQuality() {
  if (typeof window === "undefined") return "mid";

  const forced = new URLSearchParams(window.location.search).get("quality");
  if (forced && forced in TIERS) return forced;

  const gl = webglInfo();
  if (!gl) return "none";

  // Software renderers draw WebGL on the CPU: treat them as low-end.
  if (/swiftshader|llvmpipe|software/i.test(gl.renderer)) return "low";

  const cores = navigator.hardwareConcurrency || 4;
  const memory = navigator.deviceMemory || 4; // GB, Chrome only
  const isMobile =
    window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 768;

  if (cores <= 4 || memory <= 2) return "low";
  if (isMobile) return "mid";
  return "high";
}
