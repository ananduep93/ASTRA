"use client";

/**
 * "Last year at ASTRA": a dark section between the finale and the footer (app/(site)/(world)/page.js).
 * Its top edge ends the finale (data-finale-end, read by components/Footer/Footer.jsx), so the
 * wordmark is formed when it slides up; then the bone footer rises over it as before.
 *
 *  - The 2026 reels load nothing heavy until near the screen (preload="none" + poster), play muted
 *    while half on screen, pause when off it. A button turns the sound on for that reel only.
 *  - Desktop (mouse, WebGL2, no reduced motion): each reel is drawn with the decay effect (DecayVideo).
 *  - Touch: plain videos (torn-edge mask) in a swipeable row. Reduced motion: no autoplay, no effects;
 *    the video's own controls.
 *  - The ASTRA 2026 photos: a 3D ring you look at from inside (CircularCarousel, CSS 3D, no WebGL;
 *    drag / swipe / arrow keys; it replaced the bent WebGL carousel on 2026-12-17). Before the page
 *    is interactive (server HTML): a swipeable strip.
 */
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import DecayVideo, { decayAvailable } from "./DecayVideo";
import CircularCarousel from "./CircularCarousel";
import { colors } from "@/lib/theme";
import "./Memories.css";
import { reels, memoryPosters, memoriesCopy as COPY, aboutCopy as ABOUT } from "@/data/memories";
import { site, orTBA } from "@/data/site";
import { programs } from "@/data/programs";

// The About facts row: confirmed values only ("TBA" while a fact is empty).
const fact = (label) => orTBA(site.facts.find((f) => f.label === label)?.value);
const ABOUT_FACTS = [
  { label: ABOUT.facts.date, value: fact("Date") },
  { label: ABOUT.facts.venue, value: fact("Venue") },
  { label: ABOUT.facts.programs, value: String(programs.length) },
];
// The organisers' sentence, word for word: the lead bright, the rest softer.
const ABOUT_PARTS = [
  { text: ABOUT.lead, className: "memories-about-lead" },
  { text: ABOUT.rest },
];

import { memories as MEM, REDUCED_MOTION_QUERY } from "@/lib/motion";
import MaskedHeading from "@/components/Motion/MaskedHeading";
import ScrollReveal from "@/components/Motion/ScrollReveal";
import { memoriesUi } from "@/lib/siteUi";
import { addScene } from "@/lib/scenes";

const FINE_POINTER = "(hover: hover) and (pointer: fine)";

// Only one reel plays with sound: the one that takes it pauses and mutes the others.
const SOUND_EVENT = "astra:reel-sound";
// Nobody has the sound any more (the mouse left a reel): reels on screen play on, muted.
const IDLE_EVENT = "astra:reel-idle";
// Touch: the reel that just came into view takes the screen; the one before it pauses (detail = the video).
const FOCUS_EVENT = "astra:reel-focus";
let soundOwner = null;

/**
 * The sections of this kind on the page (it renders twice: "photos" and "reels", one after the other).
 * Each alone fills the screen only briefly, but together they hide the 3D scene for a long stretch of
 * scroll (measured 2026-12-16: ~760 px where the scene drew every frame behind them, the frame drops
 * here). So the scene pauses while their union covers the screen. The thin strips beside the reels
 * card while it opens (its clip-path) keep the scene's last frame, which is near-black there.
 */
const mounted = new Set();
function updateCovering() {
  const vh = window.innerHeight;
  const rects = [...mounted].map((el) => el.getBoundingClientRect()).sort((a, b) => a.top - b.top);
  let reach = 0; // covered from the top of the screen down to here
  for (const r of rects) {
    if (r.top > reach + 2) break; // a gap: the scene shows through
    reach = Math.max(reach, r.bottom);
  }
  memoriesUi.covering = rects.length > 0 && rects[0].top <= 2 && reach >= vh - 2;
}

/**
 * Reels that start on their own (on screen) start ONE AT A TIME, MEM.reelStagger apart: each start
 * spins up a video decoder (and, on desktop, the decay effect's first upload), and three in the same
 * frame froze the page for ~500 ms (measured 2026-12-14). A click (sound) never waits.
 */
let nextStart = 0;
function startSoon(v, ok) {
  const now = performance.now();
  const at = Math.max(now, nextStart);
  nextStart = at + MEM.reelStagger * 1000;
  const id = window.setTimeout(() => {
    if (ok()) v.play().catch(() => {});
  }, at - now);
  return () => window.clearTimeout(id);
}

function takeSound(v) {
  soundOwner = v;
  window.dispatchEvent(new CustomEvent(SOUND_EVENT, { detail: v }));
}

/** Sound may start without a click only after the visitor has interacted with the page (browser rule). */
const mayUnmute = () => (navigator.userActivation ? navigator.userActivation.hasBeenActive : true);

/**
 * One reel. mode (decided after hydration; null on the server):
 *  - "hover" (mouse): reels on screen play muted; the one under the mouse plays with sound and
 *    pauses the others; leaving it mutes it and the others play on.
 *  - "tap" (touch): the reel swiped into view plays by itself, muted, and the one before it
 *    pauses (2026-12-11); the centre button (or a tap on the video) turns its sound on, or pauses it.
 *  - "still" (reduced motion): the video's own controls.
 */
function Reel({ reel, decay, mode }) {
  const root = useRef(null);
  const video = useRef(null);
  const hoverT = useRef(0);

  useEffect(() => {
    const v = video.current;
    if (!v || !mode) return undefined;
    if (mode === "still") {
      v.controls = true; // the visitor chooses to play
      return undefined;
    }
    let inView = false;
    let cancelStart = () => {};
    // Play / pause written straight to the DOM: a React re-render per reel stalled the scroll when
    // several reels started at once (the memories entry).
    const sync = () => {
      root.current?.setAttribute("data-playing", !v.paused ? "true" : "false");
    };
    v.addEventListener("play", sync);
    v.addEventListener("pause", sync);
    v.addEventListener("volumechange", sync);
    const io = new IntersectionObserver(
      ([e]) => {
        inView = e.intersectionRatio >= MEM.reelPlayAt;
        if (!inView) {
          v.pause();
          if (soundOwner === v) soundOwner = null;
          v.muted = true;
        } else if (mode === "hover" && (!soundOwner || soundOwner === v)) {
          cancelStart();
          cancelStart = startSoon(v, () => inView && (!soundOwner || soundOwner === v));
        } else if (mode === "tap" && v.paused) {
          // Swiped into view: play muted (phones allow muted autoplay), the others pause.
          window.dispatchEvent(new CustomEvent(FOCUS_EVENT, { detail: v }));
          cancelStart();
          cancelStart = startSoon(v, () => inView);
        }
      },
      { threshold: [0, MEM.reelPlayAt] }
    );
    io.observe(v);
    const onSound = (e) => {
      if (e.detail === v) return;
      v.muted = true;
      v.pause();
    };
    const onFocus = (e) => {
      if (e.detail === v || v.paused) return;
      v.pause();
      v.muted = true;
      if (soundOwner === v) soundOwner = null;
    };
    const onIdle = () => {
      if (mode === "hover" && inView && v.paused) v.play().catch(() => {});
    };
    window.addEventListener(SOUND_EVENT, onSound);
    window.addEventListener(IDLE_EVENT, onIdle);
    window.addEventListener(FOCUS_EVENT, onFocus);
    return () => {
      cancelStart();
      window.removeEventListener(FOCUS_EVENT, onFocus);
      io.disconnect();
      v.removeEventListener("play", sync);
      v.removeEventListener("pause", sync);
      v.removeEventListener("volumechange", sync);
      window.removeEventListener(SOUND_EVENT, onSound);
      window.removeEventListener(IDLE_EVENT, onIdle);
      if (soundOwner === v) soundOwner = null;
    };
  }, [mode]);

  // Play with sound (this reel takes the sound from the others).
  const playLoud = () => {
    const v = video.current;
    if (!v) return;
    takeSound(v);
    v.muted = !mayUnmute();
    v.play().catch(() => {
      v.muted = true; // the browser refused sound: play muted (a click on the reel turns it on)
      v.play().catch(() => {});
    });
  };

  const onEnter = (e) => {
    if (mode !== "hover" || e.pointerType !== "mouse") return;
    window.clearTimeout(hoverT.current);
    hoverT.current = window.setTimeout(playLoud, MEM.reelHoverDelay * 1000);
  };
  const onLeave = (e) => {
    if (mode !== "hover" || e.pointerType !== "mouse") return;
    window.clearTimeout(hoverT.current);
    const v = video.current;
    if (v && soundOwner === v) {
      soundOwner = null;
      v.muted = true;
      window.dispatchEvent(new Event(IDLE_EVENT));
    }
  };

  // A tap / click on the reel turns its sound on / off (touch: no button since 2026-12-18; the
  // reel on screen plays by itself, a swipe hands over to the next, scrolling away stops it).
  // Browsers allow sound on hover only after the visitor has clicked the page once.
  const toggleSound = () => {
    const v = video.current;
    if (!v) return;
    if (v.muted) playLoud();
    else {
      v.muted = true;
      if (soundOwner === v) soundOwner = null;
    }
  };

  return (
    <figure
      ref={root}
      className="reel"
      data-playing="false"
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
    >
      <video
        ref={video}
        className="reel-video"
        src={reel.src}
        poster={reel.poster}
        muted
        loop
        playsInline
        preload={mode === "hover" || mode === "tap" ? "metadata" : "none"}
        aria-label={reel.label}
        onClick={mode === "tap" || mode === "hover" ? toggleSound : undefined}
      />
      {decay && <DecayVideo videoRef={video} rootRef={root} />}
    </figure>
  );
}

/** The handover from the missions, scrubbed by the scroll (lib/motion.js memories.handover). */
function useHandover(ref) {
  useEffect(() => {
    const el = ref.current;
    // The deck hold applies only when this section comes straight after the missions.
    const prev = el?.previousElementSibling;
    const deck = prev?.matches(".mindex:not(.mindex--all)") ? prev.querySelector(".mindex-deck") : null;
    if (!el) return undefined;
    gsap.registerPlugin(ScrollTrigger);
    const H = MEM.handover;
    const reduced = window.matchMedia(REDUCED_MOTION_QUERY).matches;
    const phone = window.matchMedia("(max-width: 640px)").matches;
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: {
          trigger: el,
          start: "top bottom",
          end: "top top",
          scrub: true,
          // This section gets its own GPU layer only while the handover runs (its clip-path changes
          // every frame); dropped after, to save memory. The deck is a layer all the time (globals.css
          // .mindex-deck): promoting it here, mid-scroll, re-rasterised it in one go (a 300+ ms stall).
          onToggle: (self) => {
            el.style.willChange = self.isActive ? "transform" : "";
          },
        },
      });
      if (reduced) {
        // Simple fades only.
        if (deck) tl.fromTo(deck, { opacity: 1 }, { opacity: H.deckOpacity }, 0);
        return;
      }
      const inset = phone ? H.insetPhone : H.inset;
      tl.fromTo(
        el,
        { clipPath: `inset(0% ${inset}% 0% ${inset}% round ${H.round}px)` },
        { clipPath: "inset(0% 0% 0% 0% round 0px)" },
        0
      );
      const title = el.querySelector(".memories-head");
      if (title) tl.fromTo(title, { yPercent: H.titleY, opacity: 0 }, { yPercent: 0, opacity: 1 }, 0.35);
      if (deck) {
        // The deck holds (most of) its place while this section slides over it: its own scroll-away
        // is countered with a transform, so it sinks back under the rising section instead of
        // being pushed off the top.
        const track = deck.parentElement;
        gsap.set(deck, { transformOrigin: "50% 0%" });
        const setDeck = (p) => {
          const r = track.getBoundingClientRect();
          const natural = r.top <= 0 ? Math.min(0, r.bottom - deck.offsetHeight) : 0;
          const inset = H.deckInset * p;
          gsap.set(deck, {
            y: -natural * H.deckHold,
            scale: 1 - (1 - H.deckScale) * p,
            opacity: 1 - (1 - H.deckOpacity) * p,
            clipPath: p > 0 ? `inset(${inset}% ${inset}% ${inset}% ${inset}% round ${H.round * p}px)` : "none",
          });
        };
        ScrollTrigger.create({
          trigger: el,
          start: "top bottom",
          end: "top top",
          onUpdate: (self) => setDeck(self.progress),
          onLeave: () => setDeck(1),
          onLeaveBack: () => setDeck(0),
        });
      }
    }, el);
    return () => {
      ctx.revert();
      el.style.willChange = "";
      if (deck) gsap.set(deck, { clearProps: "transform,opacity,clipPath,transformOrigin" });
    };
  }, [ref]);
}

/**
 * While the opaque sections of this kind fill the whole screen (2px margin), the 3D scene behind
 * them is invisible: it skips its frames then (components/World/Scene.jsx), the biggest GPU cost here.
 * Exported (2026-12-21) for the other opaque parts of the story: the programs run
 * (components/Programs/MissionRun.jsx) and the photo flight (components/Memories/PhotoFlight.jsx).
 */
export function useSceneCover(section) {
  useEffect(() => {
    const el = section.current;
    if (!el) return undefined;
    mounted.add(el);
    // Checked while this section is on screen at all (two rects per scroll update: cheap).
    const st = ScrollTrigger.create({
      trigger: el,
      start: "top bottom",
      end: "bottom top",
      onUpdate: updateCovering,
      onToggle: updateCovering,
      onRefresh: updateCovering,
    });
    return () => {
      st.kill();
      mounted.delete(el);
      updateCovering();
    };
  }, [section]);
}


const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const span = (p, a, b) => clamp01((p - a) / (b - a));
const easeOutQuart = (t) => 1 - Math.pow(1 - t, 4);

/**
 * The reels swing in (2026-12-21, the new site's motion, components/Fresh/ReelStage.jsx): as the
 * section rises, the middle reel rises and grows from the centre while the two others swing in
 * from the sides, and the title drifts across. Wide screens with a mouse only (on touch / narrow
 * screens the reels are a swipeable row: each reel just rises in, one after another).
 * Scrubbed by the scroll (it reverses on the way up); transform only.
 */
function useReelSwing(section, on) {
  useEffect(() => {
    const el = section.current;
    if (!on || !el || window.matchMedia(REDUCED_MOTION_QUERY).matches) return undefined;
    const reelsEl = el.querySelector(".memories-reels");
    const head = el.querySelector(".memories-reels-head");
    if (!reelsEl) return undefined;
    const row = window.matchMedia("(pointer: coarse), (max-width: 900px)");
    const off = addScene(el, (S) => {
      const items = reelsEl.children;
      const t = easeOutQuart(span(S.e, 0.1, 0.95));
      if (row.matches) {
        for (let i = 0; i < items.length; i++) {
          const ti = easeOutQuart(span(S.e, 0.1 + i * 0.08, 0.75 + i * 0.08));
          items[i].style.transform = `translate3d(0, ${((1 - ti) * 14).toFixed(2)}vh, 0) scale(${(0.86 + 0.14 * ti).toFixed(4)})`;
        }
      } else {
        for (let i = 0; i < items.length; i++) {
          const side = i - (items.length - 1) / 2; // -1, 0, 1
          let x = 0;
          let y;
          let r = 0;
          let sc;
          if (side === 0) {
            y = (1 - t) * 30;
            sc = 0.6 + 0.4 * t;
          } else {
            x = side * (1 - t) * 45;
            y = (1 - t) * 22;
            r = side * (1 - t) * 16;
            sc = 0.82 + 0.18 * t;
          }
          items[i].style.transform = `translate3d(${x.toFixed(2)}vw, ${y.toFixed(2)}vh, 0) rotate(${r.toFixed(2)}deg) scale(${sc.toFixed(4)})`;
        }
      }
      if (head) head.style.transform = `translate3d(${(6 - span(S.e, 0, 1.4) * 8).toFixed(2)}vw,0,0)`;
    });
    return () => {
      off();
      for (const it of reelsEl.children) it.style.transform = "";
      if (head) head.style.transform = "";
    };
  }, [section, on]);
}

/** part: "photos" = the head and the 2026 poster carousel; "reels" = the 2026 videos. */
export default function Memories({ part = "photos" }) {
  const section = useRef(null);
  useHandover(section);
  useSceneCover(section);
  useReelSwing(section, part === "reels");
  // Effects only where they work and are wanted; decided after hydration (the server renders plain videos).
  const [{ fx, mode, flex, phone }, setEnv] = useState({ fx: false, mode: null, flex: false, phone: false });
  useEffect(() => {
    const reduced = window.matchMedia(REDUCED_MOTION_QUERY).matches;
    const fine = window.matchMedia(FINE_POINTER).matches;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after hydration
    setEnv({
      fx: fine && !reduced && decayAvailable(),
      mode: reduced ? "still" : fine ? "hover" : "tap",
      flex: true, // the photo ring: CSS 3D works everywhere (reduced motion: no intro or drift, still draggable)
      phone: !fine,
    });
  }, []);

  // The photo ring (10 photos to decode, ~80 3D layers) is only built once the visitor gets
  // near it, never as home mounts or comes back: that work used to land inside page changes.
  const photos = useRef(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = photos.current;
    if (!el || !flex || part !== "photos") return undefined;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: "120% 0px" });
    io.observe(el);
    // Better still: build it while nobody is scrolling (the page still for MEM.carousel.idleBuildMs,
    // then a browser idle moment). Built mid-scroll, its first frame froze the page for ~300 ms.
    let quiet = 0;
    let idle = 0;
    const build = () => {
      idle = window.requestIdleCallback ? window.requestIdleCallback(() => setNear(true), { timeout: 2000 }) : setTimeout(() => setNear(true), 0);
    };
    const wait = () => {
      clearTimeout(quiet);
      quiet = setTimeout(build, MEM.carousel.idleBuildMs);
    };
    wait();
    window.addEventListener("scroll", wait, { passive: true });
    return () => {
      io.disconnect();
      clearTimeout(quiet);
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      clearTimeout(idle);
      window.removeEventListener("scroll", wait);
    };
  }, [flex, part]);

  return (
    <section
      ref={section}
      className={`memories memories--${part}`}
      aria-labelledby={part === "photos" ? "memories-title" : part === "about" ? "about-title" : "reels-title"}
    >
      <div className="memories-inner">
        {/* The heading shows once, over the posters; the reels further down carry no second copy. */}
        {part === "photos" && (
        <div className="memories-head">
          <h2 id="memories-title" className="memories-title">
            {COPY.title}
          </h2>
        </div>
        )}
        {/* "About ASTRA": its own full screen between the photos and the reels (2026-12-18), so the
            statement and the reels never share one view. The title's letters are windows onto a 2026
            photo; the sentence brightens word by word as you scroll; the facts beside it. */}
        {part === "about" && (
        <div className="memories-about">
          <MaskedHeading
            id="about-title"
            className="memories-masked"
            text={ABOUT.title}
            src={ABOUT.image}
          />
          <div className="memories-about-body">
            <ScrollReveal className="memories-about-text" parts={ABOUT_PARTS} />
            <dl className="memories-about-facts">
              {ABOUT_FACTS.map((f) => (
                <div key={f.label}>
                  <dt>{f.label}</dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
        )}
        {part === "reels" && (
        <div className="memories-reels-head">
          <MaskedHeading
            id="reels-title"
            className="memories-masked"
            text={COPY.reelsTitle}
            src={COPY.reelsTitleImage}
          />
          {mode && mode !== "still" && (
            <p className="memories-hint">{mode === "hover" ? COPY.reelsHintHover : COPY.reelsHintTap}</p>
          )}
        </div>
        )}
        {part === "reels" && (
        <div className="memories-reels">
          {reels.map((r) => (
            <Reel key={r.src} reel={r} decay={fx} mode={mode} />
          ))}
        </div>
        )}
        {/* The ASTRA 2026 photos (data/memories.js): the 3D ring; in the server HTML a swipeable row. */}
        {part === "photos" && (
        <div ref={photos} className="memories-photos">
          <p className="memories-hint">{flex ? (mode === "hover" ? COPY.drag : COPY.swipe) : COPY.photos}</p>
          {flex ? (
            <div className="memories-carousel-box">
              {near && <CircularCarousel
                items={memoryPosters}
                preset={MEM.ring.preset}
                intro={MEM.ring.intro}
                cardWidth={MEM.ring.cardWidth}
                aspectRatio={MEM.ring.aspectRatio}
                speed={MEM.ring.speed}
                tilt={MEM.ring.tilt}
                perspective={MEM.ring.perspective}
                segments={phone ? MEM.ring.segmentsPhone : MEM.ring.segments}
                fadeColor={colors.pitch}
                captions
                ariaLabel={COPY.carousel}
              />}
            </div>
          ) : (
            <ul className="memories-strip">
              {/* <img loading="lazy">, not a CSS background (2026-12-17): this strip is in the server HTML,
                  and background images all downloaded at page start, competing with the 3D scripts. */}
              {memoryPosters.map((p) => (
                <li key={p.src} className="memories-strip-img">
                  <img src={p.src} alt={p.alt} loading="lazy" decoding="async" draggable={false} />
                </li>
              ))}
            </ul>
          )}
        </div>
        )}
      </div>
    </section>
  );
}
