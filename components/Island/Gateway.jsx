"use client";
import { useRef, useEffect, useState, useCallback } from "react";
import "./gateway.css";
import { createPortal, preload } from "react-dom";
import { getLenis } from "@/lib/scrollStore";
import Journey from "./Journey";
function enter(event) {
  if (
    event.button ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  event.preventDefault();
  const a = event.currentTarget;
  const veil = document.createElement("div");
  veil.className = "crossGate";
  const target = a.querySelector(".passArt") || a.querySelector("h2") || a;
  const box = target.getBoundingClientRect();
  const at =
    box.left + box.width / 2 + "px " + (box.top + box.height / 2) + "px";
  document.body.append(veil);
  target.animate([{ scale: 1 }, { scale: 1.35 }], {
    duration: 620,
    easing: "ease-in",
    fill: "none",
  });
  const curtain = veil.animate(
    [
      { clipPath: "circle(0px at " + at + ")" },
      { clipPath: "circle(150vmax at " + at + ")" },
    ],
    {
      delay: 120,
      duration: 580,
      easing: "cubic-bezier(.6,0,.3,1)",
      fill: "forwards",
    },
  );
  window.addEventListener("pageshow", () => veil.remove(), { once: true });
  curtain.onfinish = () => location.assign(a.href);
}
function ScreenMode() {
  const button = useRef(null);
  useEffect(() => {
    const el = button.current;
    if (!document.fullscreenEnabled || !document.documentElement.requestFullscreen) return;
    const sync = () => {
      const active = !!document.fullscreenElement;
      el.hidden = false;
      el.setAttribute("aria-label", active ? "Exit fullscreen" : "Enter fullscreen");
      el.setAttribute("aria-pressed", String(active));
    };
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  async function toggle() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    } catch {
      // Embedded browsers can deny fullscreen even after a user gesture.
      if (button.current && !document.fullscreenElement) button.current.hidden = true;
    }
  }
  return (
    <button hidden ref={button} type="button" className="screenMode" onClick={toggle} aria-label="Enter fullscreen">
      <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6" />
        <path d="M9 3v6H3m18 0h-6V3m0 18v-6h6M3 15h6v6" />
      </svg>
    </button>
  );
}

export default function Gateway() {
  preload("/gate/threshold-hq.webp", { as: "image", fetchPriority: "high" });
  preload("/gate/sanctum-hq.webp", { as: "image", fetchPriority: "high" });
  // Start model transfers while the Three.js bundle is still loading.
  for (const asset of [
    "island.glb",
    "venues.glb",
    "relief.bin",
    "draco/draco_decoder.js",
  ]) {
    preload("/gate/" + asset, { as: "fetch", crossOrigin: "anonymous" });
  }
  preload("/gate/conifers.webp", { as: "image", crossOrigin: "anonymous" });
  const root = useRef(null);
  const [host, setHost] = useState(null);
  const controller = useRef({});
  const dragged = useRef(false);
  const connect = useCallback((api) => {
    const pending = controller.current.requested;
    controller.current = api;
    if (pending) api.enter?.();
  }, []);
  const fromNav = useRef(false);
  function unlock(event) {
    event.preventDefault();
    const target = root.current.querySelector("#portals");
    const lenis = getLenis();
    if (lenis && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      lenis.scrollTo(target, {
        duration: 9.6,
        easing: (t) => t * t * (3 - 2 * t),
      });
    else
      target.scrollIntoView({
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
  }
  function explore(event) {
    if (
      event.button ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    event.preventDefault();
    if (
      event.detail &&
      dragged.current &&
      event.currentTarget.classList.contains("discover")
    ) {
      dragged.current = false;
      return;
    }
    const orb = root.current.querySelector(".orb");
    if (root.current.dataset.inside !== "true") {
      fromNav.current = true;
      unlock(event);
      return;
    }
    const bounds = orb.getBoundingClientRect();
    if (bounds.top < 0 || bounds.bottom > innerHeight)
      orb.scrollIntoView({ block: "center", behavior: "instant" });
    if (controller.current.enter) controller.current.enter();
    else controller.current.requested = true;
  }

  useEffect(() => {
    const el = root.current;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const mount = requestAnimationFrame(() => setHost(document.body));
    const surface = el.querySelector(".orb");
    const watch = el.querySelector(".courtyard");
    const landing = watch.querySelector("#portals");
    const stage = el.querySelector(".watch"),
      hall = el.querySelector(".hall");
    let frame = 0,
      x = 0,
      y = 0;
    let drag = null,
      spin = 0;
    function press(e) {
      if (!e.isPrimary || e.button) return;
      fromNav.current = false;
      dragged.current = false;
      if (!surface.contains(e.target)) return;
      drag = { id: e.pointerId, x: e.clientX, start: spin };
      surface.setPointerCapture(e.pointerId);
    }
    function release() {
      drag = null;
    }
    function prevent(event) {
      event.preventDefault();
    }
    el.addEventListener("pointerdown", press);
    surface.parentElement.addEventListener("dragstart", prevent);
    surface.addEventListener("lostpointercapture", release);

    const palace = stage.querySelector(".palace");
    let disposed = false,
      citadel;
    const ready = () => {
      palace.dataset.ready = "true";
      window.dispatchEvent(new Event("astra:palace-ready"));
    };
    if (!still.matches) {
      import("./Citadel")
        .then(({ buildCitadel }) => {
          if (disposed) return;
          citadel = buildCitadel(palace);
          queue();
          return citadel.ready;
        })
        .catch(() => {
          palace.hidden = true;
        })
        .finally(ready);
    } else ready();

    let lastPose = -1;
    let nextFrame = 0;
    function draw(now = performance.now()) {
      frame = 0;
      if (now + 1 < nextFrame) {
        queue();
        return;
      }
      nextFrame = Math.max(nextFrame + 1000 / 60, now + 1000 / 120);
      const travel = landing.offsetTop;
      const p = Math.max(
        0,
        Math.min(1, -watch.getBoundingClientRect().top / Math.max(1, travel)),
      );
      lastPose = p;
      stage.style.setProperty("--travel", p);
      // Read dimensions and draw before updating inherited CSS properties.
      // The first pose is warmed under the loader; the canvas is fully
      // occluded at the two ends of this scroll range.
      if (citadel) citadel.paint(Math.min(0.82, Math.max(0.04, p)));
      el.toggleAttribute("data-past-gate", p > 0.3);
      const ease = (a, b) => {
        const t = Math.min(1, Math.max(0, (p - a) / (b - a)));
        return t * t * (3 - 2 * t);
      };
      // Walk past the doors before the hall, then leave the stairs unobstructed.
      const phase = (start, end) =>
        still.matches ? Number(p >= (start + end) / 2) : ease(start, end);
      const opening = phase(0.006, 0.13);
      const pass = phase(0.042, 0.21);
      const arrival = phase(0.59, 0.725);
      const reveal = phase(0.885, 0.975);
      const inside = reveal > 0.52;
      stage.style.setProperty("--sky", 1 - phase(0.35, 0.43));
      stage.style.setProperty("--castle", 1 - phase(0.747, 0.815));

      if (el.dataset.inside !== String(inside)) {
        el.dataset.inside = String(inside);
        hall.inert = !inside;
      }
      stage.style.setProperty("--opening", opening);
      stage.style.setProperty("--through", pass);
      stage.style.setProperty("--arrival", arrival);
      stage.style.setProperty("--reveal", reveal);
      stage.style.setProperty("--pass-in", phase(0.9, 0.99));
      stage.style.setProperty("--fade", phase(0.11, 0.196));
      stage.toggleAttribute("data-through", p >= 0.2);
      stage.toggleAttribute("data-arrived", p >= 0.82);
      const u = still.matches ? 0 : x,
        v = still.matches ? 0 : y;

      controller.current.preview?.(u + spin, v, 0, reveal);
      if (fromNav.current && p >= 0.99) {
        fromNav.current = false;
        controller.current.enter?.();
      }

      el.style.setProperty("--lean", u * 15 + "deg");
      el.style.setProperty("--tilt", v * -14 + "deg");
      el.style.setProperty("--px", u * 26 + "px");
      el.style.setProperty("--py", v * 18 + "px");
      el.style.setProperty("--beam", 50 + u * 45 + "%");
    }
    function queue() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function pointer(e) {
      // The walk through the palace follows the scroll axis alone.
      if (!drag && lastPose > .3 && lastPose < .885) return;
      if (drag?.id === e.pointerId) {
        const dx = e.clientX - drag.x;
        if (Math.abs(dx) > 6) dragged.current = true;
        spin = Math.max(
          -2.5,
          Math.min(2.5, drag.start - (dx * 6) / surface.offsetWidth),
        );
      }
      x = (2 * e.clientX) / innerWidth - 1;
      y = (2 * e.clientY) / innerHeight - 1;
      queue();
    }
    const hint = stage.querySelector(".scrollCue");
    const coarse = matchMedia("(pointer:coarse)");
    let idle, rest;
    function prompt() {
      const rect = watch.getBoundingClientRect();
      if (
        rect.top > -innerHeight * 0.55 ||
        rect.bottom < innerHeight - 4 ||
        document.hidden ||
        document.querySelector(".worldShell[open]")
      )
        return;
      const action = coarse.matches ? "Swipe up" : "Scroll";
      hint.textContent =
        action +
        (el.dataset.inside === "true" ? " for photos" : " to continue");
      hint.dataset.show = "true";
    }
    function moved() {
      clearTimeout(idle);
      clearTimeout(rest);
      stage.removeAttribute("data-resting");
      rest = setTimeout(() => stage.setAttribute("data-resting", ""), 4500);
      if (hint.dataset.show) delete hint.dataset.show;
      idle = setTimeout(prompt, 2500);
      queue();
    }
    const sizeObserver = new ResizeObserver(queue);
    sizeObserver.observe(surface);
    sizeObserver.observe(stage);
    if (document.querySelector(".worldShell"))
      sizeObserver.observe(document.querySelector(".worldShell"));
    window.visualViewport?.addEventListener("resize", queue);
    draw();
    moved();
    window.addEventListener("scroll", moved, { passive: true });
    window.addEventListener("resize", queue);
    el.addEventListener("pointermove", pointer);
    return () => {
      disposed = true;
      clearTimeout(rest);
      citadel?.dispose();
      sizeObserver.disconnect();
      window.visualViewport?.removeEventListener("resize", queue);
      cancelAnimationFrame(mount);
      cancelAnimationFrame(frame);
      clearTimeout(idle);
      window.removeEventListener("scroll", moved);
      window.removeEventListener("resize", queue);
      el.removeEventListener("pointermove", pointer);
      el.removeEventListener("pointerdown", press);
      surface.removeEventListener("lostpointercapture", release);
      surface.parentElement.removeEventListener("dragstart", prevent);
    };
  }, []);
  return (
    <div ref={root} className="gateway" id="arrival">
      {host && createPortal(<Journey controller={connect} />, host)}
      <button
        className="returnGate"
        type="button"
        aria-label="Back to the citadel"
        onClick={() => {
          fromNav.current = false;
          const lenis = getLenis();
          if (lenis)
            lenis.scrollTo(0, {
              duration: 1.25,
              immediate: matchMedia("(prefers-reduced-motion:reduce)").matches,
            });
          else
            window.scrollTo({
              top: 0,
              behavior: matchMedia("(prefers-reduced-motion:reduce)").matches
                ? "instant"
                : "smooth",
            });
        }}
      >
        ↑ Back
      </button>
      <div className="courtyard">
        <span className="landingMark" id="portals" />
        <span className="landingMark" id="enlist" />
        <section className="watch">
          <div className="hall" inert={true}>
            <div className="sanctuaryView">
              <div
                className="throne"
                role="img"
                aria-label="Doctor Doom descending the citadel steps"
              />
            </div>
            <div className="palaceSky" />
            <canvas className="palace" aria-hidden="true" />
            <div className="bays">
              {" "}
              <section className="planetBay">
                <a
                  draggable={false}
                  className="choice discover"
                  href="/explore"
                  onClick={explore}
                >
                  <div aria-hidden="true" className="orb">
                    <i />
                    <i />
                    <i />
                  </div>
                  <div className="choiceType">
                    <small>3D JOURNEY</small>
                    <h2>Explore</h2>
                    <p>Discover all 19 venues</p>
                  </div>
                </a>
              </section>
              <section className="passBay">
                <a className="choice" href="/festival" onClick={enter}>
                  <div className="passArt" aria-hidden="true">
                    <div className="passFace">
                      <i />
                      <strong>ASTRA</strong>
                      <span>2027</span>
                      <b>FEST PASS</b>
                      <div className="bars" />
                    </div>
                  </div>
                  <div className="choiceType">
                    <small>FEST PASS</small>
                    <h2>Register</h2>
                    <p>Choose your program</p>
                  </div>
                </a>
              </section>
            </div>
          </div>
          <ScreenMode />
          <span aria-hidden="true" className="scrollCue" />
          <div className="fortress">
            <div className="entry">
              <div className="facade" />
              <div className="door leftDoor" />
              <div className="door rightDoor" />
              <div className="riftLight" />
            </div>
            <div className="clouds" />
          </div>
          <header>
            <strong aria-label="ASTRA 2027" />
            <nav>
              <a href="/explore" onClick={explore}>
                Explore
              </a>
              <a href="#memories">Gallery</a>
              <a href="/festival" onClick={enter}>
                Register
              </a>
            </nav>
          </header>

          <div className="charge" />
          <a
            href="#portals"
            className="gateTouch"
            onClick={unlock}
            aria-label="Open the citadel gates"
          />
          <div className="sparks" aria-hidden="true">
            {Array.from({ length: 26 }, (_, i) => (
              <i
                key={i}
                style={{
                  left: ((i * 37.3) % 100) + "%",
                  top: ((i * i * 3.61) % 100) + "%",
                  animationDelay: -(i % 17) + "s",
                  animationDuration: 7 + (i % 9) + "s",
                }}
              />
            ))}
          </div>
          <div className="mast">
            <div className="kicker">Intercollegiate Fest</div>
            <h1>ASTRA</h1>
            <div className="facts">
              <strong>05 FEB 2027</strong>
              <span>Don Bosco College, Mampetta</span>
            </div>
          </div>
          <a href="#portals" className="descent" onClick={unlock}>
            <span>↓</span>Enter the citadel
          </a>
        </section>
      </div>
    </div>
  );
}
