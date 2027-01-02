"use client";
import Link from "next/link";
import Monitor from "./Monitor";

import { useEffectEvent, useEffect, useRef, useState } from "react";
import { stops as island } from "./route";
import "./journey.css";
import "./passage.css";

const stops = [{ name: "Orbit" }, ...island, { name: "End of journey" }];
const last = stops.length - 1;
const distance = unitsAt(last);
function unitsAt(i) {
  return i < 2 ? i * 4 : 6 + (i - 2) * 1.65;
}
function locationAt(units) {
  if (units <= 4) return units / 4;
  if (units <= 6) return 1 + (units - 4) / 2;
  const t = (units - 6) / 1.65;
  const leg = Math.floor(t);
  const x = t - leg;
  // Reserve a reading interval at the venue without hijacking wheel or touch.
  const u = Math.min(1, Math.max(0, (x - 0.14) / 0.72));
  return Math.min(last, 2 + leg + u * (0.64 + 0.36 * u * (3 - 2 * u)));
}
export default function Journey({ controller }) {
  const shell = useRef(null);
  const [entered, setEntered] = useState(!controller);
  const [flying, setFlying] = useState(true);
  const scrollHost = () => shell.current || window;
  const canvas = useRef(null);
  const [ready, setReady] = useState(false);
  const [index, show] = useState(0);
  const [status, setStatus] = useState("");
  const step = () =>
    ((shell.current || document.documentElement).scrollHeight - innerHeight) /
    distance;
  const skipping = useRef(false);
  const directed = useRef(false);
  function go(i) {
    directed.current = true;
    skipping.current = Math.abs(index - i) > 1;
    scrollHost().scrollTo(0, unitsAt(i) * step());
  }
  const visit = useEffectEvent(go);
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const layer = shell.current;
    const scroller = layer || window;
    const offset = () => (layer ? layer.scrollTop : window.scrollY);
    let auto =
      !layer &&
      offset() < 2 &&
      performance.getEntriesByType("navigation")[0]?.type !== "back_forward";
    let elapsed = 0;
    function interrupt(event) {
      if (layer && !layer.open) return;
      if (event && world && !motion.matches) {
        const reverse =
          event.type === "wheel" &&
          event.deltaY * (offset() / step() - position) < 0;
        if (reverse || directed.current || event.type === "touchstart") {
          velocity = 0;
          directed.current = skipping.current = false;
          previousOffset = position * step();
          scroller.scrollTo(0, previousOffset);
        }
      }
      if (!auto) return;
      auto = false;
      setFlying(false);
    }
    const inputs = ["wheel", "touchstart", "keydown", "pointerdown"];
    inputs.forEach((type) =>
      window.addEventListener(type, interrupt, { passive: true }),
    );
    let closed = false,
      frame,
      world,
      previous = 0,
      position = Math.max(0, Math.min(distance, offset() / step())),
      active = -1,
      velocity = 0;
    let previousOffset = offset();
    const surface = canvas.current;
    let drag = null,
      yaw = 0,
      target = 0,
      zoom = 0,
      closeUp = false;
    function press(e) {
      if (!world || !e.isPrimary || e.button) return;
      surface.setPointerCapture(e.pointerId);
      drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        start: target,
        moved: false,
      };
    }
    function move(e) {
      if (drag?.id !== e.pointerId) return;
      const dx = e.clientX - drag.x;
      if (Math.hypot(dx, e.clientY - drag.y) > 6) drag.moved = true;
      if (drag.moved) {
        target = Math.max(
          -1,
          Math.min(1, drag.start - (dx * 2.7) / innerWidth),
        );
        wake();
      }
    }
    function release(e) {
      if (drag?.id !== e.pointerId) return;
      if (!drag.moved && e.type === "pointerup") {
        // Accept taps through the open arch or an empty part of a venue emblem.
        const central =
          Math.hypot(e.clientX - innerWidth / 2, e.clientY - innerHeight / 2) <
          Math.min(innerHeight * 0.29, innerWidth * 0.43);
        const i =
          active >= 2 && central ? active : world.pick(e.clientX, e.clientY);
        if (i === 2 && active === 2) visit(3);
        else if (i > 1 && i !== active) visit(i);
        else if (i > 1) {
          closeUp = !closeUp;
          wake();
        }
      }
      drag = null;
    }
    function keys(e) {
      if (e.target !== surface) return;
      if (e.key === "Escape") {
        target = 0;
        closeUp = false;
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight")
        target = Math.min(
          1,
          Math.max(-1, target + (e.key === "ArrowLeft" ? -0.22 : 0.22)),
        );
      else if (e.key === "Enter") closeUp = !closeUp;
      else return;
      e.preventDefault();
      wake();
    }
    const events = {
      pointerdown: press,
      pointermove: move,
      pointerup: release,
      pointercancel: release,
      keydown: keys,
    };
    for (const [key, fn] of Object.entries(events))
      surface.addEventListener(key, fn);
    let lastTravel, lastYaw, lastZoom, lastWidth, lastHeight;
    let rippleTimer;
    let idleUntil = 0;
    let nextFrame = 0;
    // Keep input and camera time in sync on 90/120/144 Hz panels without
    // rendering the full valley at the maximum display refresh rate.
    const period = 1000 / 60;
    function draw(now) {
      clearTimeout(rippleTimer);
      if (document.hidden) {
        frame = 0;
        return;
      }
      if (now + 1 < nextFrame) {
        frame = requestAnimationFrame(draw);
        return;
      }
      nextFrame = Math.max(nextFrame + period, now + period * .5);
      const dt = frame
        ? Math.max(0, Math.min(0.06, (now - previous) / 1000))
        : 1 / 60;
      previous = now;
      if (auto && directed.current) interrupt();
      if (auto) {
        elapsed += dt;
        const t = motion.matches ? 1 : Math.min(1, elapsed / 12.4);
        position = 6 * t * (1 + 0.16 * t * (1 - t));
        scroller.scrollTo(0, position * step());
        if (t === 1) interrupt();
      }
      const scale = step();
      const raw = offset();
      let goal = auto ? position : Math.max(0, Math.min(distance, raw / scale));
      // Wheel bursts and native touch momentum must not queue a tour of
      // unseen stops. Only a deliberate picker or button jump can run ahead.
      if (!auto && !directed.current && !motion.matches) {
        const delta = (raw - previousOffset) / scale;
        if (Math.abs(delta) > 0.002 && delta * (goal - position) < 0) {
          velocity = 0;
          goal = position + delta;
        }
        const leash = position < 6 ? 0.32 : 0.46;
        goal = Math.max(
          0,
          Math.min(
            distance,
            position + Math.max(-leash, Math.min(leash, goal - position)),
          ),
        );
        if (Math.abs(raw - goal * scale) > 1)
          scroller.scrollTo(0, goal * scale);
      }
      previousOffset = offset();
      const gap = goal - position;
      // Critically damped spring. Bound travel on long jumps and never overshoot a stop.
      if (motion.matches || Math.abs(gap) < 0.001) {
        position = motion.matches
          ? unitsAt(Math.round(locationAt(goal)))
          : goal;
        velocity = 0;
        directed.current = skipping.current = false;
      } else {
        const speed = directed.current ? 5.25 : 7.5;
        if (velocity * gap < 0) velocity = 0;
        const limit = skipping.current
          ? Math.max(1.65, Math.abs(gap) * 2.3)
          : directed.current
            ? 1.22
            : position < 6
              ? 0.78
              : 1.02;
        const decay = Math.exp(-speed * dt);
        const weight = (velocity - speed * gap) * dt;
        const delta = gap + (weight - gap) * decay;
        velocity = Math.max(
          -limit,
          Math.min(limit, (velocity - speed * weight) * decay),
        );
        position +=
          Math.sign(gap) *
          Math.min(
            Math.abs(gap),
            Math.max(0, Math.sign(gap) * delta),
            limit * dt,
          );
      }
      const travel = locationAt(position);
      const nearest =
        travel < 2.78 ? Math.min(2, Math.round(travel)) : Math.round(travel);
      if (active !== nearest) {
        active = nearest;
        show(nearest);
      }
      if (Math.abs(gap) > 0.005 || auto) {
        target = 0;
        closeUp = false;
        drag = null;
      }
      const approach = (v, t) =>
        motion.matches || Math.abs(v - t) < 0.0005
          ? t
          : v + (t - v) * (1 - Math.exp(-12 * dt));
      yaw = approach(yaw, target);
      zoom = approach(zoom, Number(closeUp));
      // Reading intervals and the spring tail can cover many identical frames.
      if (
        travel !== lastTravel ||
        yaw !== lastYaw ||
        zoom !== lastZoom ||
        innerWidth !== lastWidth ||
        innerHeight !== lastHeight
      ) {
        if (lastTravel !== -1) idleUntil = now + 3500;
        world.draw(Math.min(travel, last - 1) - 1, yaw, zoom, lastTravel === -1);
        lastTravel = travel;
        lastYaw = yaw;
        lastZoom = zoom;
        lastWidth = innerWidth;
        lastHeight = innerHeight;
      }
      if (
        yaw !== target ||
        zoom !== Number(closeUp) ||
        auto ||
        (!motion.matches && position !== goal)
      )
        frame = requestAnimationFrame(draw);
      else {
        frame = 0;
        const delay = now < idleUntil && !motion.matches && travel >= 1 && active !== last && world.idleDelay();
        if (delay) rippleTimer = setTimeout(() => {
          lastTravel = -1;
          wake();
        }, delay);
      }
    }
    let fallbackMode = false;
    function wake() {
      if (fallbackMode) {
        show(
          Math.round(
            locationAt(Math.max(0, Math.min(distance, offset() / step()))),
          ),
        );
        return;
      }
      if (!document.hidden && !frame && world && (!layer || layer.open)) {
        previous = performance.now() - 8;
        frame = requestAnimationFrame(draw);
      }
    }
    const orb = layer && document.querySelector(".planetBay .orb");
    let pending = false;
    let previewWidth = 0, previewHeight = 0;
    function preview(x = 0, y = 0, scroll = 0, reveal) {
      if (!layer || layer.open || !world) return;
      const opacity =
        reveal ?? (orb.closest(".gateway").dataset.inside === "true" ? 1 : 0);
      layer.style.opacity = String(opacity);
      if (opacity === 0 && layer.dataset.live) return;
      const box = orb.getBoundingClientRect();
      // Size the projection to the actual dialog, including mobile browser chrome.
      const width = layer.clientWidth, height = layer.clientHeight;
      if (!width || !height || !box.width) return;
      const diameter = Math.min(width,height) /
        ((width/height < .85 ? 2.56 : 3.14)*Math.tan(((width<height?68:52)*Math.PI)/360));
      const scale = box.width / diameter;
      const dx = box.left + box.width / 2 - width / 2,
        dy = box.top + box.height / 2 - height / 2;
      layer.style.transform =
        "translate(" + dx + "px," + dy + "px) scale(" + scale + ")";
      layer.style.clipPath = "circle(" + diameter * 0.517 + "px at center)";
      if (layer.dataset.live && (box.bottom < 0 || box.top > innerHeight))
        return;
      const turn = motion.matches
        ? 0
        : Math.round((x * 0.44 + scroll * 0.8 + y * 0.14) * 90) / 90;
      if (layer.dataset.turn !== String(turn) || width !== previewWidth || height !== previewHeight) {
        previewWidth = width;
        previewHeight = height;
        world.draw(-1, turn, 0, false, true);
        layer.dataset.turn = String(turn);
      }
      orb.dataset.live = "true";
      layer.dataset.live = "true";
    }
    function openWorld(push = true) {
      if (!world) {
        pending = true;
        orb.dataset.pending = "true";
        return;
      }
      if (layer.open) return;
      const startTurn = Number(layer.dataset.turn) || 0;
      preview(startTurn / 0.44);
      const from = {
        transform: layer.style.transform,
        clipPath: layer.style.clipPath,
      };
      if (push) history.pushState({ astraTrip: true }, "", "/explore");
      layer.style.opacity = "1";
      layer.style.removeProperty("clip-path");
      layer.style.removeProperty("transform");
      layer.showModal();
      lastTravel = undefined;
      layer.scrollTop = 0;
      position = 0;
      previousOffset = 0;
      directed.current = skipping.current = false;
      elapsed = 0;
      velocity = 0;
      yaw = startTurn;
      target = zoom = 0;
      closeUp = false;
      auto = true;
      setEntered(true);
      setFlying(true);
      if (!motion.matches)
        layer.animate(
          [
            from,
            {
              transform: "translate(0px,0px) scale(1)",
              clipPath: "circle(110vmax at center)",
            },
          ],
          { duration: 1250, easing: "cubic-bezier(.25,.65,.38,1)" },
        );
      wake();
    }
    function restore() {
      if (location.pathname === "/explore") {
        openWorld(false);
        return;
      }
      if (!layer.open) return;
      layer.querySelector(".soundSwitch[aria-pressed=true]")?.click();
      clearTimeout(rippleTimer);
      cancelAnimationFrame(frame);
      frame = 0;
      auto = false;
      layer.close();
      layer.scrollTop = 0;
      setEntered(false);
      setFlying(false);
      layer.removeAttribute("data-turn");
      preview();
      requestAnimationFrame(() =>
        orb.parentElement.focus({ preventScroll: true }),
      );
    }
    if (layer) {
      controller({ preview, enter: openWorld });
      window.addEventListener("popstate", restore);
    }
    import("./scene")
      .then(async ({ createWorld }) => {
        if (closed) return;
        world = await createWorld(canvas.current);
        if (closed) return world.dispose();
        // Prewarm each altitude on direct visits as well as gateway visits.
        world.draw(-0.37, 0, 0, false, !!layer);
        world.draw(1, 0, 0, false, !!layer);
        if (!layer) world.draw(-1);
        if (layer) {
          preview();
          window.dispatchEvent(new Event("astra:world-ready"));
          delete orb.dataset.pending;
          if (pending || location.pathname === "/explore")
            openWorld(location.pathname !== "/explore");
        } else draw(performance.now());
        setReady(true);
        setStatus("");
      })
      .catch((error) => {
        if (closed) return;
        fallbackMode = true;
        console.warn("Using program navigation without WebGL", error);
        if (layer && !closed) {
          window.dispatchEvent(new Event("astra:world-ready"));
          delete orb.dataset.pending;
          const fallback = () => {
            show(2);
            history.pushState({ astraTrip: true }, "", "/explore");
            layer.showModal();
            layer.scrollTop = unitsAt(2) * step();
            setEntered(true);
            setFlying(false);
          };
          controller({ enter: fallback });
          if (pending) fallback();
        }
        if (!layer) {
          scroller.scrollTo(0, unitsAt(2) * step());
          show(2);
        }
        setStatus("3D unavailable · Use the program menu");
      });
    function visibility() {
      if (document.hidden) {
        clearTimeout(rippleTimer);
        cancelAnimationFrame(frame);
        frame = 0;
      } else wake();
    }
    document.addEventListener("visibilitychange", visibility);
    scroller.addEventListener("scroll", wake);
    window.addEventListener("resize", wake);
    return () => {
      closed = true;
      for (const [key, fn] of Object.entries(events))
        surface.removeEventListener(key, fn);
      inputs.forEach((type) => window.removeEventListener(type, interrupt));
      clearTimeout(rippleTimer);
      cancelAnimationFrame(frame);
      world?.dispose();
      document.removeEventListener("visibilitychange", visibility);
      scroller.removeEventListener("scroll", wake);
      window.removeEventListener("popstate", restore);
      window.removeEventListener("resize", wake);
    };
  }, [controller]);
  const stop = stops[index];
  const content = (
    <main className="journey" style={{ height: (distance + 1) * 100 + "svh" }}>
      <div className="vista" data-ready={ready || status ? "true" : undefined}>
        {!controller && <div aria-hidden="true" className="passage" />}
        <canvas
          ref={canvas}
          tabIndex={entered ? 0 : -1}
          aria-label="3D world. Drag or use left and right arrows to look around. Enter to zoom, Escape to reset."
        />
        <div className="flightCoords" aria-hidden="true" />
        <Monitor
          visible={entered && !flying && ready && !status && index === 0}
        />
        {entered && (
          <header>
            <Link
              prefetch={false}
              className="worldBack"
              href="/#portals"
              onClick={
                controller
                  ? (e) => {
                      e.preventDefault();
                      history.back();
                    }
                  : undefined
              }
            >
              <span aria-hidden="true">← </span>Back
            </Link>
            <label className="programPicker">
              <span aria-hidden="true">Jump to</span>
              <svg
                aria-hidden="true"
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              >
                <path d="M3 6h3m3 0h12M3 12h3m3 0h12M3 18h3m3 0h12" />
              </svg>
              <select
                aria-label="Jump to program"
                value={index}
                onChange={(e) => {
                  const i = Number(e.target.value);
                  if (status) show(i);
                  go(i);
                }}
              >
                {stops.map((s, i) => (
                  <option value={i} key={s.name}>
                    {i > 2 && i < last ? i - 2 + ". " + s.name : s.name}
                  </option>
                ))}
              </select>
            </label>
          </header>
        )}
        {status && <div role="status">{status}</div>}
        <footer className={index === last ? "journeyEnd" : undefined}>
          <div aria-live="polite">
            {index === 2 && !status && (
              <span className="gateHint">
                Drag to look around · Scroll or tap Next
              </span>
            )}
            {index === last && (
              <>
                <small className="venueCount">ASTRA ’27 · {last - 3} venues</small>
                <h1>End of journey</h1>
                <Link href="/#portals" onClick={controller ? (e) => {
                  e.preventDefault();
                  history.back();
                } : undefined}>Back to home</Link>
                <Link href="/festival">Register</Link>
              </>
            )}
            {stop.id && (
              <>
                <small className="venueCount">
                  {String(index - 2).padStart(2, "0")} / {last - 3}
                </small>
                <h1 key={index}>{stop.name}</h1>

                <a href={"/register?program=" + stop.id}>Register</a>
              </>
            )}
          </div>
          {(ready || status) && (
            <nav aria-label="Venue navigation">
              {(index === last ? [-1] : [-1, 1]).map((d) => (
                <button
                  key={d}
                  aria-label={d < 0 ? "Previous stop" : index === last - 1 ? "Finish journey" : "Next stop"}
                  disabled={index + d < 0 || index + d > last}
                  onClick={() => {
                    if (status) show(index + d);
                    go(index + d);
                  }}
                >
                  <span aria-hidden="true">{d < 0 ? "↑" : "↓"}</span>
                  <strong>
                    {d < 0
                      ? "Previous"
                      : index === 0
                        ? "Descend"
                        : index === 1
                          ? "To gate"
                          : index === 2
                            ? "Next · Enter"
                            : index === last - 1 ? "Finish" : "Next"}
                  </strong>
                </button>
              ))}
            </nav>
          )}
        </footer>
      </div>
    </main>
  );
  return controller ? (
    <dialog
      className="worldShell"
      ref={shell}
      data-lenis-prevent=""
      aria-label="Explore ASTRA"
      onCancel={(e) => {
        e.preventDefault();
        history.back();
      }}
    >
      {content}
    </dialog>
  ) : (
    content
  );
}
