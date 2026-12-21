"use client";
import Lenis from "lenis";
import { useEffect, useRef } from "react";
import { Wordmark, Year, Scratches, Arrow } from "./Print";
import { FilmButton } from "./Film";
import { site } from "@/data/site";

const ease = (t) => t * t * (3 - 2 * t);
const clamp = (v) => Math.min(1, Math.max(0, v));
// One native scroll timeline. Motion stays reversible, including deep links and rotation.
function mountPoster(section) {
  const stage = section.firstElementChild,
    film = section.querySelector("video");
  const reduced = matchMedia("(prefers-reduced-motion:reduce)");
  const slow = navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType || "");
  let frame = 0,
    active = true,
    started = false,
    stopped = false,
    preview = scrollY < 10 && !location.hash;
  const nav = document.querySelector(".motion-nav");
  let glide, glideFrame;
  // Limit the distance travelled on a delayed frame, e.g. while decoding video.
  // A slow frame should not skip most of a wheel gesture.
  function startClock() {
    let previous = performance.now(),
      elapsed = 0;
    function tick(now) {
      elapsed += Math.min(34, Math.max(0, now - previous));
      previous = now;
      glide.raf(elapsed);
      glideFrame = requestAnimationFrame(tick);
    }
    glideFrame = requestAnimationFrame(tick);
  }
  // Leave touch inertia, links, keyboard navigation and form controls native.
  function syncScroll() {
    const enabled =
      !reduced.matches && nav?.dataset.paused !== "true" && !document.querySelector("dialog[open]");
    if (!enabled) {
      cancelAnimationFrame(glideFrame);
      glide?.destroy();
      glide = undefined;
    } else if (!glide) {
      glide = new Lenis({
        lerp: 0.106,
        syncTouch: false,
        stopInertiaOnNavigate: true,
        prevent: (node) => node.tagName === "NAV" || /^(INPUT|TEXTAREA|SELECT|DIALOG)$/.test(node.tagName),
      });
      startClock();
      glide.on("scroll", () => {
        if (active && glide?.isScrolling === "smooth") {
          cancelAnimationFrame(frame);
          paint();
        }
      });
    }
    request();
  }
  const controls = section.querySelectorAll(".poster-actions, .down-cue");
  function paint() {
    frame = 0;
    if (!active || document.hidden) return;
    const box = section.getBoundingClientRect();
    const height = stage.clientHeight;
    const p = reduced.matches ? 0 : clamp(-box.top / Math.max(1, box.height - height));
    const recede = reduced.matches ? 0 : clamp(1 - box.bottom / height);
    section.style.setProperty("--recede", recede);
    const open = ease(clamp((p - 0.08) / 0.74));
    section.style.setProperty("--travel", p);
    section.style.setProperty("--aperture", open);
    section.style.setProperty("--exit", ease(clamp(1 - 3 * p)));
    section.style.setProperty("--arrive", ease(clamp((p - 0.54) / 0.39)));
    if (section.hasAttribute("data-film") !== (open === 1)) section.toggleAttribute("data-film", open === 1);
    const hidden = p > 0.34;
    controls.forEach((node) => {
      if (node.inert !== hidden) node.inert = hidden;
    });
    const playing =
      nav?.dataset.paused !== "true" &&
      !reduced.matches &&
      !slow &&
      (preview || p > 0.08) &&
      !document.querySelector("dialog[open]");
    if (playing && !started) {
      started = true;
      if (!film.hasAttribute("src")) film.src = "/motion/intro.mp4";
      film.play().catch(() => {});
    } else if (!playing && started) {
      film.pause();
      started = false;
    }
  }
  function request() {
    if (!frame && active && !document.hidden && glide?.isScrolling !== "smooth")
      frame = requestAnimationFrame(paint);
  }
  function visibility() {
    if (!active || document.hidden) {
      film.pause();
      started = false;
    } else request();
  }
  const obs = new IntersectionObserver(([item]) => {
    active = item.isIntersecting;
    visibility();
  });
  obs.observe(section);
  const dialogs = new MutationObserver(syncScroll);
  if (nav) dialogs.observe(nav, { attributes: true, attributeFilter: ["data-paused"] });
  // The reel player is mounted only while its dialog is open.
  for (const host of document.querySelectorAll(".poster-actions, .gallery-title")) {
    dialogs.observe(host, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
  }
  function move(e) {
    if (nav?.dataset.paused !== "true" && e.pointerType === "mouse" && !reduced.matches && active) {
      section.style.setProperty("--drift", String(e.clientX / innerWidth - 0.5));
      section.style.setProperty("--lift", String(e.clientY / innerHeight - 0.5));
    }
  }
  if (!reduced.matches && !slow && preview) {
    section.dataset.intro = "play";
  }
  const end = () => {
    if (stopped) return;
    stopped = true;
    preview = false;
    delete section.dataset.intro;
    request();
  };
  const timer = setTimeout(end, 2200);
  function scroll() {
    if (!stopped && scrollY > stage.clientHeight * 0.7) end();
    request();
  }
  window.addEventListener("scroll", scroll, { passive: true });
  window.addEventListener("resize", request);
  section.addEventListener("pointermove", move);
  document.addEventListener("visibilitychange", visibility);
  reduced.addEventListener("change", syncScroll);
  syncScroll();
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    cancelAnimationFrame(glideFrame);
    glide?.destroy();
    obs.disconnect();
    dialogs.disconnect();
    film.pause();
    window.removeEventListener("scroll", scroll);
    window.removeEventListener("resize", request);
    section.removeEventListener("pointermove", move);
    document.removeEventListener("visibilitychange", visibility);
    reduced.removeEventListener("change", syncScroll);
    delete section.dataset.intro;
  };
}
export default function Poster() {
  const ref = useRef(null);
  useEffect(() => mountPoster(ref.current), []);
  return (
    <section className="poster-roll" aria-label="ASTRA 2027" ref={ref}>
      <div className="poster">
        <div className="poster-art">
          <div className="type-wrap">
            <h1 aria-label="ASTRA 2027">
              <Wordmark />
            </h1>
            <Year />
          </div>
          <div className="cutout">
            <Scratches />
            <div className="flight">
              {/* eslint-disable-next-line @next/next/no-img-element -- two already optimized alpha WebP sizes */}
              <img
                alt=""
                fetchPriority="high"
                width="1380"
                height="1104"
                sizes="(max-width:700px) 98vw, 56vw"
                srcSet="/motion/flight-800.webp 800w, /motion/flight-1380.webp 1380w"
                src="/motion/flight-1380.webp"
              />
            </div>
          </div>
        </div>
        <div className="poster-film" aria-hidden="true">
          <video loop muted playsInline preload="none" poster="/motion/intro.webp" />
        </div>
        <div className="poster-caption" aria-hidden="true">
          <span className="micro">Don Bosco College, Mampetta</span>
          <p>
            Arts <em>&amp;</em> Tech Fest
          </p>
        </div>
        <div className="poster-actions">
          <div className="poster-info">
            <p className="poster-tag">
              Intercollegiate
              <br />
              Arts &amp; Tech Fest
            </p>
            <p className="date">05 FEB 2027</p>
            <a className="venue-link" href="#venue">
              <svg
                width="16"
                height="19"
                viewBox="0 0 18 22"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M9 20S2 13 2 9a7 7 0 1 1 14 0C16 13 9 20 9 20Z" />
                <circle cx="9" cy="9" r="2" />
              </svg>
              {site.college}
            </a>
          </div>
          <FilmButton round />
        </div>
        <a className="down-cue micro" href="#about">
          Scroll to explore <Arrow direction={90} />
        </a>
      </div>
    </section>
  );
}
