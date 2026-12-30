"use client";
import { useRef, useEffect, useState, useCallback } from "react";
import "./gateway.css";
import { createPortal } from "react-dom";
import Seal from "./Seal";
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
  const target = a.querySelector(".doomSeal") || a.querySelector("h2") || a;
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
export default function Gateway() {
  const root = useRef(null);
  const [host, setHost] = useState(null);
  const controller = useRef({});
  const dragged = useRef(false);
  const connect = useCallback((api) => {
    const pending = controller.current.requested;
    controller.current = api;
    if (pending) api.enter?.();
  }, []);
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
    let frame = 0,
      x = 0,
      y = 0;
    let drag = null,
      spin = 0;
    function press(e) {
      if (!e.isPrimary || e.button) return;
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

    function draw() {
      frame = 0;
      const rect = el.querySelector("#enlist").getBoundingClientRect();
      const p = still.matches
        ? 0.5
        : Math.min(
            1,
            Math.max(0, (innerHeight - rect.top) / (innerHeight + rect.height)),
          );
      const u = still.matches ? 0 : x,
        v = still.matches ? 0 : y;
      const bounds = surface.getBoundingClientRect();

      controller.current.preview?.(
        u + spin,
        v,
        still.matches
          ? 0
          : (bounds.top + bounds.height / 2) / innerHeight - 0.5,
      );
      el.style.setProperty("--lean", u * 15 + "deg");
      el.style.setProperty("--tilt", v * -14 + "deg");
      el.style.setProperty("--px", u * 26 + "px");
      el.style.setProperty("--py", v * 18 + "px");
      el.style.setProperty("--beam", 50 + u * 45 + "%");
      const progress = Math.min(
        1,
        Math.max(0, -watch.getBoundingClientRect().top / (innerHeight * 0.6)),
      );
      const open = still.matches ? 0 : progress * progress * (3 - 2 * progress);
      el.style.setProperty("--opening", open);
      el.style.setProperty("--seal-turn", p * 120 + "deg");
    }
    function queue() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function pointer(e) {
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
    draw();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    el.addEventListener("pointermove", pointer);
    return () => {
      cancelAnimationFrame(mount);
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", queue);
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
      <div className="courtyard">
        <section className="watch">
          <div className="fortress">
            <div className="entry">
              <div className="horizon" />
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
          <div
            className="overseer"
            role="img"
            aria-label="Doctor Doom watches over ASTRA"
          />
          <div className="charge" />
          <a
            href="#portals"
            className="gateTouch"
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
          <a href="#portals" className="descent">
            <span>↓</span>Enter the citadel
          </a>
        </section>
      </div>
      <section id="portals">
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
            <small>01　/　THE WORLD</small>
            <h2>Explore</h2>
            <p>Travel through 19 venues in 3D.</p>
          </div>
        </a>
      </section>
      <section id="enlist">
        <a className="choice" href="/festival" onClick={enter}>
          <Seal />
          <div className="choiceType">
            <small>02　/　THE PROGRAMS</small>
            <h2>Register</h2>
            <p>Find your event and sign up.</p>
          </div>
        </a>
      </section>
    </div>
  );
}
