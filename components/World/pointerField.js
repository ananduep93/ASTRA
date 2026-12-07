/**
 * Pointer field: the dots lean away from the mouse, and a click / tap sends one ripple ring
 * through them. Shared by HeroParticles and ProgramField.
 *
 * How: each dot shader calls pointerShift(gl_Position) and adds the result to its clip-space
 * position, so it works on every stage (letters, shapes, the finale) without knowing where the
 * dot is in 3D. The uniforms below are the SAME objects in both materials (like worldUniforms);
 * WorldRig in Scene.jsx calls updatePointer() once per frame.
 *
 * Positions are in "screen heights", centred, y up (the same units as sp in HeroParticles).
 * Reduced motion: the push and the ripple stay at 0.
 */
import * as THREE from "three";
import { pointerField as PF, prefersReducedMotion } from "@/lib/motion";

export const pointerUniforms = {
  uPtr: { value: new THREE.Vector2(0, 0) }, // the (smoothed) mouse
  uPtrAmt: { value: 0 }, // 0..1 how strongly it pushes right now
  uRipple: { value: new THREE.Vector3(0, 0, 99) }, // xy = where the last click/tap was, z = its age (s)
};

const f = (n) => n.toFixed(4);

/** GLSL (vertex): needs `uniform vec2 uResolution` declared by the shader (worldUniforms). */
export const pointerGLSL = /* glsl */ `
  uniform vec2 uPtr;
  uniform float uPtrAmt;
  uniform vec3 uRipple;
  vec2 pointerShift(vec4 clip) {
    vec2 k = 0.5 * vec2(uResolution.x / uResolution.y, 1.0);
    vec2 sp = clip.xy / clip.w * k;             // this dot on screen, in screen heights
    vec2 d = sp - uPtr;
    float r = length(d) + 1e-5;
    float hover = uPtrAmt * ${f(PF.push)} * exp(-(r * r) / ${f(PF.radius * PF.radius)});
    vec2 dr = sp - uRipple.xy;
    float r2 = length(dr) + 1e-5;
    float life = 1.0 - clamp(uRipple.z / ${f(PF.ripple.life)}, 0.0, 1.0);
    float ring = (r2 - uRipple.z * ${f(PF.ripple.speed)}) / ${f(PF.ripple.width)};
    float wave = ${f(PF.ripple.push)} * life * life * exp(-ring * ring);
    vec2 shift = d / r * hover + dr / r2 * wave;
    return shift / k * clip.w;                  // back to clip space
  }
`;

const state = { x: 0, y: 0, moved: -1, inside: false, on: false, reduced: false };

function toScreen(e) {
  const h = window.innerHeight || 1;
  return [(e.clientX - window.innerWidth / 2) / h, (h / 2 - e.clientY) / h];
}

function install() {
  if (state.on || typeof window === "undefined") return;
  state.on = true;
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  state.reduced = prefersReducedMotion();
  mq.addEventListener?.("change", () => (state.reduced = mq.matches));
  const opts = { passive: true };
  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return; // touch has no hover: only the tap ripple
      [state.x, state.y] = toScreen(e);
      if (!state.inside) {
        // First move after entering: start from here (no slide in from the old spot).
        pointerUniforms.uPtr.value.set(state.x, state.y);
        state.inside = true;
      }
      state.moved = performance.now();
    },
    opts,
  );
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (state.reduced) return;
      const [x, y] = toScreen(e);
      pointerUniforms.uRipple.value.set(x, y, 0);
    },
    opts,
  );
  document.documentElement.addEventListener("pointerleave", () => (state.inside = false), opts);
  window.addEventListener("blur", () => (state.inside = false));
}

/** Once per frame (WorldRig). */
export function updatePointer(delta) {
  install();
  const dt = Math.min(delta, 0.1);
  const p = pointerUniforms.uPtr.value;
  const a = 1 - Math.exp(-dt / PF.follow);
  p.x += (state.x - p.x) * a;
  p.y += (state.y - p.y) * a;
  const live = state.inside && !state.reduced && performance.now() - state.moved < PF.idle * 1000;
  const amt = pointerUniforms.uPtrAmt;
  const step = dt / PF.fade;
  amt.value = live ? Math.min(1, amt.value + step) : Math.max(0, amt.value - step);
  const r = pointerUniforms.uRipple.value;
  if (r.z < 99) r.z = r.z + dt > PF.ripple.life ? 99 : r.z + dt;
}
