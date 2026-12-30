"use client";
import Monitor from "./Monitor";
import Link from "next/link";
import { useEffectEvent, useEffect, useRef, useState } from "react";
import { stops as island } from "./route";
import "./journey.css";
import "./passage.css";

const stops = [{ name: "Orbit" }, ...island];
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
export default function Journey() {
  const canvas = useRef(null);
  const [ready, setReady] = useState(false);
  const [index, show] = useState(0);
  const [status, setStatus] = useState("");
  const step = () =>
    (document.documentElement.scrollHeight - innerHeight) / distance;
  const skipping = useRef(false);
  function go(i) {
    skipping.current = Math.abs(index - i) > 1;
    window.scrollTo(0, unitsAt(i) * step());
  }
  const visit = useEffectEvent(go);
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let auto =
      scrollY < 2 &&
      performance.getEntriesByType("navigation")[0]?.type !== "back_forward";
    let elapsed = 0;
    function interrupt() {
      auto = false;
    }
    const inputs = ["wheel", "touchstart", "keydown", "pointerdown"];
    inputs.forEach((type) =>
      window.addEventListener(type, interrupt, { passive: true }),
    );
    let closed = false,
      frame,
      world,
      previous = 0,
      position = Math.max(0, Math.min(distance, scrollY / step())),
      active = -1,
      velocity = 0;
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
    function draw(now) {
      const dt = frame
        ? Math.max(0, Math.min(0.06, (now - previous) / 1000))
        : 1 / 60;
      previous = now;
      if (auto) {
        elapsed += dt;
        const t = motion.matches ? 1 : Math.min(1, elapsed / 6.5);
        position = 2.32 + 3.68 * (t + 0.6 * t * t * (1 - t));
        window.scrollTo(0, position * step());
        if (t === 1) auto = false;
      }
      const goal = auto
        ? position
        : Math.max(0, Math.min(distance, scrollY / step()));
      const gap = goal - position;
      // Critically damped spring. Bound travel on long jumps and never overshoot a stop.
      if (motion.matches || Math.abs(gap) < 0.001) {
        position = motion.matches
          ? unitsAt(Math.round(locationAt(goal)))
          : goal;
        velocity = 0;
        skipping.current = false;
      } else {
        const speed = 4.35;
        const limit = skipping.current
          ? Math.max(1.65, Math.abs(gap) * 2.3)
          : 1.12;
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
      world.draw(travel - 1, yaw, zoom);
      if (
        yaw !== target ||
        zoom !== Number(closeUp) ||
        auto ||
        (!motion.matches && position !== goal)
      )
        frame = requestAnimationFrame(draw);
      else frame = 0;
    }
    function wake() {
      if (!frame && world) {
        previous = performance.now() - 8;
        frame = requestAnimationFrame(draw);
      }
    }
    import("./scene")
      .then(async ({ createWorld }) => {
        if (closed) return;
        world = await createWorld(canvas.current);
        if (closed) return world.dispose();
        draw(performance.now());
        setReady(true);
        setStatus("");
      })
      .catch((error) => {
        console.error(error);
        if (!closed) setStatus("3D unavailable · Use the program menu");
      });
    window.addEventListener("scroll", wake);
    window.addEventListener("resize", wake);
    return () => {
      closed = true;
      for (const [key, fn] of Object.entries(events))
        surface.removeEventListener(key, fn);
      inputs.forEach((type) => window.removeEventListener(type, interrupt));
      cancelAnimationFrame(frame);
      world?.dispose();
      window.removeEventListener("scroll", wake);
      window.removeEventListener("resize", wake);
    };
  }, []);
  const stop = stops[index];
  return (
    <main className="journey" style={{ height: (distance + 1) * 100 + "svh" }}>
      <div className="vista" data-ready={ready || status ? "true" : undefined}>
        <div aria-hidden="true" className="passage" />
        <canvas
          ref={canvas}
          tabIndex={0}
          aria-label="3D world. Drag or use left and right arrows to look around. Enter to zoom, Escape to reset."
        />
        <Monitor visible={ready && !status && index === 0} />
        {(index >= 2 || status) && (
          <header>
            <Link href="/#portals" aria-label="Back to ASTRA">
              ←
            </Link>
            <label className="programPicker">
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
                    {i > 2 ? i - 2 + ". " + s.name : s.name}
                  </option>
                ))}
              </select>
            </label>
          </header>
        )}
        {status && <div role="status">{status}</div>}
        <footer>
          <div aria-live="polite">
            {index === 2 && !status && (
              <span className="gateHint">
                Drag to look around · Scroll to enter
              </span>
            )}
            {stop.id && (
              <>
                <h1 key={index}>{stop.name}</h1>

                <a href={"/register?program=" + stop.id}>Register</a>
              </>
            )}
          </div>
          {(index >= 2 || status) && (
            <nav>
              {[-1, 1].map((d) => (
                <button
                  key={d}
                  aria-label={d < 0 ? "Previous stop" : "Next stop"}
                  disabled={index + d < 0 || index + d > last}
                  onClick={() => {
                    if (status) show(index + d);
                    go(index + d);
                  }}
                >
                  {d < 0 ? "↑" : "↓"}
                </button>
              ))}
            </nav>
          )}
        </footer>
      </div>
    </main>
  );
}
