"use client";

/**
 * The ONE fixed 3D canvas behind the whole site.
 *
 * Hero: stars assemble "ASTRA 2027", the camera flies through the letters, the
 * star-iris turns the world white as the programs rise. The camera rests while the
 * programs section (a normal page section) is read, then glides to the finale.
 * The shape dots form the finale logo, and a program's shape in its detail view.
 * Everything reads scrollState.smooth, the shared smoothed scroll value,
 * through the scroll map in lib/journey.js.
 *
 * Loop: frameloop="never" and advanced from gsap.ticker, so Lenis, GSAP and
 * three.js share one requestAnimationFrame loop. Paused while the tab is hidden.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import gsap from "gsap";
import { colors, brand } from "@/lib/theme";
import { hero, journey } from "@/lib/motion";
import { scrollState, getLenis, tripActive, snapSmooth } from "@/lib/scrollStore";
import { TIERS, GOVERNOR as G, qualityLive } from "@/lib/quality";
import {
  toVh,
  toneAt,
  cameraAt,
  partAt,
  whitenessAt,
  CAMERA_POINTS,
  totalVh,
  HERO_END,
  STORY_VH,
  scrollAtStory,
  programsScrollY,
  finaleProgress,
  indexLeash,
} from "@/lib/journey";
import { finale as FIN } from "@/lib/motion";
import { storyStatus } from "@/lib/storyStatus";
import { detailState, detailUi } from "@/lib/detail";
import { indexState, overlayUi } from "@/lib/missionIndex";
import { perfStats } from "@/lib/perf";
import { menuUi, footerUi, memoriesUi, briefingUi } from "@/lib/siteUi";
import { routeState } from "@/lib/route";
import HeroParticles from "./HeroParticles";
import IntroLayer from "./IntroLayer";
import ProgramField from "./ProgramField";
import { worldUniforms, bgMaskGLSL, heroStatus } from "./worldUniforms";
import { updatePointer } from "./pointerField";

const BLACK = new THREE.Color(colors.black);
const WHITE = new THREE.Color(colors.white);

// One smooth path: start, the end of the hero flight, the finale.
const CAMERA_CURVE = new THREE.CatmullRomCurve3(
  CAMERA_POINTS.map((p) => new THREE.Vector3(...p)),
  false,
  "centripetal"
);

/** Drives R3F from gsap.ticker instead of R3F's own requestAnimationFrame. */
function TickerDriver() {
  const advance = useThree((s) => s.advance);
  useEffect(() => {
    // With frameloop="never", R3F expects the timestamp in SECONDS (gsap gives seconds).
    const tick = (time) => {
      if (document.hidden) return; // pause rendering when the tab is hidden
      if (menuUi.paused) return; // the menu is open: the page (and its last frame) is tilted away
      if (footerUi.top <= 0) return; // the opaque footer covers the whole screen: nothing of the scene shows
      if (memoriesUi.covering) return; // so does the opaque memories section, while it fills the screen
      if (briefingUi.covering) return; // and the opaque mission briefing after it
      if (routeState.page === "register") return; // the registration page covers the whole screen
      // The cards view covers the whole screen (opaque): no frames behind it, so its own scroll stays
      // smooth. A detail opened from a card prints in the scene, so it keeps running then.
      if (overlayUi.open && !detailUi.open && !detailState.open) return;
      advance(time);
    };
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, [advance]);
  return null;
}

/** Camera along the spline and the background tone, both from the shared value. */
function WorldRig() {
  const look = useMemo(() => new THREE.Vector3(), []);
  const dir = useMemo(() => new THREE.Vector3(), []);
  const ahead = useMemo(() => new THREE.Vector3(0, 0, -1), []);
  const viewKey = useRef("1");
  useFrame((state, delta) => {
    updatePointer(delta); // the dots' mouse push + click ripple (shared uniforms)
    // The finale receding under the footer: the same picture scaled about (50%, originY) of the
    // screen, as a camera view offset (no DOM transform on the full-screen canvas: cheaper on phones).
    const k = footerUi.scale;
    const { width: W, height: H } = state.size;
    const key = k >= 1 ? "1" : `${k}|${W}|${H}`;
    if (key !== viewKey.current) {
      viewKey.current = key;
      if (k >= 1) state.camera.clearViewOffset();
      else {
        const ox = W / 2;
        const oy = H * footerUi.originY;
        state.camera.setViewOffset(W, H, ox - ox / k, oy - oy / k, W / k, H / k);
      }
    }
    const s = toVh(scrollState.smooth);
    const cam = cameraAt(s);
    const pos = state.camera.position;
    CAMERA_CURVE.getPoint(cam.t, pos);
    // Direction: straight ahead (hero flight) blended into "look at the target" by cam.aim.
    dir.set(cam.look[0], cam.look[1], cam.look[2]).sub(pos).normalize();
    if (cam.aim < 1) dir.lerp(ahead, 1 - cam.aim).normalize();
    look.copy(pos).add(dir);
    state.camera.lookAt(look);

    const tone = toneAt(s);
    worldUniforms.uFromW.value = tone.fromW;
    worldUniforms.uToW.value = tone.toW;
    worldUniforms.uMix.value = tone.mix;
    // Star-iris only once its mask has loaded (until then the plain circle is used).
    worldUniforms.uIris.value = tone.iris && worldUniforms.uIrisTex.value ? 1 : 0;
    worldUniforms.uFade.value = tone.fade ? 1 : 0;
    state.gl.getDrawingBufferSize(worldUniforms.uResolution.value);
  });
  return null;
}

const backdropVertex = /* glsl */ `
  void main() { gl_Position = vec4(position.xy, 0.0, 1.0); } // full-screen, ignores the camera
`;
const backdropFragment = /* glsl */ `
  uniform vec3 uBlack;
  uniform vec3 uWhite;
  uniform vec3 uRed;
  ${bgMaskGLSL}
  void main() {
    vec3 col = mix(uBlack, uWhite, bgWhite(gl_FragCoord.xy));
    col = mix(col, uRed, irisAccent(gl_FragCoord.xy)); // star-iris edge glow + shockwave (hero only)
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Full-screen background; each new tone opens from the centre of the screen. */
function Backdrop() {
  const mesh = useRef(null);
  // While a program detail has the canvas lifted above the page, no backdrop: the canvas is
  // transparent, so the card surface under it and the page around it stay visible.
  useFrame(() => {
    if (mesh.current) mesh.current.visible = !detailUi.lifted;
  });
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: backdropVertex,
        fragmentShader: backdropFragment,
        uniforms: { ...worldUniforms, uBlack: { value: BLACK }, uWhite: { value: WHITE }, uRed: { value: new THREE.Color(colors.accent) } },
        depthTest: false,
        depthWrite: false,
      }),
    []
  );
  useEffect(() => () => material.dispose(), [material]);

  // The star-iris mask (soft logo silhouette). Shared by every shader through worldUniforms.
  useEffect(() => {
    let tex;
    new THREE.TextureLoader().load(brand.iris, (t) => {
      tex = t;
      t.colorSpace = THREE.NoColorSpace; // a mask, not a colour
      t.minFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      worldUniforms.uIrisTex.value = t;
    });
    return () => {
      worldUniforms.uIrisTex.value = null;
      tex?.dispose();
    };
  }, []);

  return (
    <mesh ref={mesh} material={material} renderOrder={-1} frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}

/**
 * The safety net: keeps a rolling window (GOVERNOR.windowS) of frame times; when its average stays
 * above GOVERNOR.slowMs, steps the quality down one notch: the canvas pixel ratio first, then the
 * number of shape dots (new shapes use fewer; the buffers stay, nothing is rebuilt). Never steps
 * back up in the same visit (no oscillation). Paused frames (menu, hidden tab, footer) are skipped:
 * the first frame after a pause has a long delta and resets the window.
 */
function QualityGovernor({ detail }) {
  const setDpr = useThree((s) => s.setDpr);
  const gl = useThree((s) => s.gl);
  const st = useRef({ times: [], sum: 0, judgeAt: G.graceS });
  useEffect(() => {
    qualityLive.detail = null;
    qualityLive.dpr = null;
    qualityLive.steps = [];
  }, []);
  useFrame((state, delta) => {
    const S = st.current;
    const now = state.clock.elapsedTime;
    const ms = delta * 1000;
    if (ms > 250 || document.hidden) {
      S.times.length = 0;
      S.sum = 0;
      return;
    }
    S.times.push([now, ms]);
    S.sum += ms;
    while (S.times.length && now - S.times[0][0] > G.windowS) S.sum -= S.times.shift()[1];
    if (now < S.judgeAt || now - S.times[0][0] < G.windowS * 0.95) return;
    const avg = S.sum / S.times.length;
    if (avg <= G.slowMs) return;
    const dpr = gl.getPixelRatio();
    const n = qualityLive.detail ?? detail;
    let step = null;
    if (dpr > G.dprFloor + 0.01) {
      const next = Math.max(G.dprFloor, Math.round((dpr - G.dprStep) * 4) / 4);
      setDpr(next);
      qualityLive.dpr = next;
      step = { at: +now.toFixed(2), avgMs: +avg.toFixed(1), dpr: [dpr, next] };
    } else if (n > detail * G.detailFloor + 1) {
      const next = Math.max(Math.round(detail * G.detailFloor), Math.round(n * G.detailStep));
      qualityLive.detail = next;
      step = { at: +now.toFixed(2), avgMs: +avg.toFixed(1), detail: [n, next] };
    }
    S.times.length = 0;
    S.sum = 0;
    S.judgeAt = now + G.settleS;
    if (step) qualityLive.steps.push(step);
  });
  return null;
}

/** Feeds the ?perf=1 overlay: tier, dot budget and the dots drawn right now. */
function PerfFeed({ tier, count }) {
  useFrame(({ scene, gl }) => {
    perfStats.tier = tier;
    perfStats.particles = count;
    perfStats.dpr = Math.round(gl.getPixelRatio() * 100) / 100;
    let drawn = 0;
    scene.traverse((o) => {
      if (o.isPoints && o.visible) drawn += Math.min(o.geometry.drawRange.count, o.geometry.attributes.position.count);
    });
    perfStats.drawn = drawn;
  });
  return null;
}

/**
 * Only with ?debug=1: exposes draw calls etc. on window.__astraDebug, and the
 * renderer on window.__astraRender so tests can time a real render.
 */
const pageMax = () => Math.max(1, document.documentElement.scrollHeight - window.innerHeight);

function DebugStats({ tier, count }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    window.__astraRender = { gl, scene, camera };
    // Scroll map for tests.
    window.__astraJourney = {
      totalVh,
      // Page positions (0..1 of the page, for jump) of story points:
      programsAt: () => programsScrollY() / pageMax(), // the programs section filling the screen
      rowAt: (id) => (indexState.scrollFor?.(id) ?? NaN) / pageMax(), // the mission list with row `id` active
      finaleAt: (f) => scrollAtStory(HERO_END + f * FIN.vh) / pageMax(), // finale progress f (0..1)
      lenisStopped: () => { const l = getLenis(); return l ? l.isStopped || l.isLocked : null; },
      tripActive,
      heroAt: (h) => scrollAtStory(h * journey.heroVh) / pageMax(), // hero progress h (0..1)
      sceneVh: () => toVh(scrollState.smooth), // where the scene is (story vh)
      storyVh: STORY_VH,
      // Tests only: scroll there AND set the scene there at once (skips the guided pace).
      jump: (p) => {
        indexLeash.on = false; // a test jump is not a scroll: the mission index re-centres its leash next frame
        const y = p * (document.documentElement.scrollHeight - window.innerHeight);
        const lenis = getLenis();
        if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
        else window.scrollTo(0, y);
        snapSmooth(); // the scene is there on the next tick, before the leash looks
        requestAnimationFrame(() => requestAnimationFrame(snapSmooth));
      },
      // Page position (0..1) of a story vh, and where the flash ends (tests).
      storyAt: (s) => scrollAtStory(s) / pageMax(),
      heroEnd: HERO_END,
    };
    return () => {
      delete window.__astraRender;
      delete window.__astraJourney;
    };
  }, [gl, scene, camera]);
  useFrame(({ gl }) => {
    const s = toVh(scrollState.smooth);
    window.__astraDebug = {
      tier,
      particles: count,
      calls: gl.info.render.calls,
      points: gl.info.render.points,
      dpr: gl.getPixelRatio(),
      progress: scrollState.smooth, // scene progress (paced)
      scroll: scrollState.progress, // real scroll position
      vh: s,
      part: partAt(s),
      white: whitenessAt(s),
      detail: detailState.open ? detailState.programId : null,
      index: { on: indexState.on, id: indexState.id, version: indexState.version, formed: indexState.formed },
      intro: heroStatus.intro,
      alpha: heroStatus.alpha,
      introSkipped: heroStatus.skipped,
      transmission: storyStatus.transmission,
      finale: finaleProgress(s),
      quality: { detail: qualityLive.detail, dpr: qualityLive.dpr, steps: qualityLive.steps },
    };
  });
  return null;
}

export default function Scene({ tier = "high", debug = false, perf = false }) {
  const cfg = TIERS[tier] ?? TIERS.mid;
  const wrap = useRef(null);
  // The GPU context can be taken away (a phone dropping its oldest context when too many are
  // open, a driver reset). three.js recovers if the browser hands it back; if it has not within
  // a moment, the canvas is rebuilt (a new key), so the page never stays background-only.
  const [gen, setGen] = useState(0);
  const lostTimer = useRef(0);
  useEffect(() => () => clearTimeout(lostTimer.current), []);
  const watchContext = (gl) => {
    const el = gl.domElement;
    el.addEventListener("webglcontextlost", () => {
      clearTimeout(lostTimer.current);
      lostTimer.current = setTimeout(() => setGen((g) => g + 1), 1200);
    });
    el.addEventListener("webglcontextrestored", () => clearTimeout(lostTimer.current));
  };

  return (
    <div
      ref={wrap}
      aria-hidden="true"
      data-world="canvas"
      data-tier={tier}
      className="pointer-events-none fixed inset-0 z-0"
      // Fade the canvas in once it exists, so a reload mid-page never pops.
      style={{ opacity: 0, transition: "opacity var(--astra-dur-fast) var(--astra-ease-out)" }}
    >
      <Canvas
        key={gen}
        onCreated={({ gl }) => {
          watchContext(gl);
          if (wrap.current) wrap.current.style.opacity = "1";
        }}
        frameloop="never"
        dpr={cfg.dpr}
        gl={{ antialias: cfg.antialias, powerPreference: "high-performance" }}
        camera={{ position: [0, 0, hero.camera.startZ], fov: hero.camera.fov, near: 0.1, far: 90 }}
        fallback={null}
      >
        <TickerDriver />
        <WorldRig />
        <Backdrop />
        <HeroParticles count={cfg.particles} detailCount={cfg.detailParticles} />
        {/* After HeroParticles: it reads the intro clock HeroParticles advances this frame. Drawn under the dots. */}
        <IntroLayer />
        <ProgramField count={cfg.particles} detailCount={cfg.detailParticles} />
        <QualityGovernor detail={Math.min(cfg.particles, cfg.detailParticles)} />
        {debug && <DebugStats tier={tier} count={cfg.particles} />}
        {perf && <PerfFeed tier={tier} count={cfg.particles} />}
      </Canvas>
    </div>
  );
}
