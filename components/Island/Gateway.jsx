"use client";
import { useRef, useEffect } from "react";
import "./gateway.css";
import "./passage.css";

let warming = false;
function prepare() {
  if (warming || navigator.connection?.saveData) return;
  warming = true;
  const hint = document.createElement("link");
  hint.rel = "prefetch";
  hint.href = "/explore";
  document.head.append(hint);
  for (const path of [
    "venues.glb",
    "island.glb",
    "conifers.webp",
    "draco/draco_decoder.js",
  ]) {
    fetch("/gate/" + path, { priority: "low" })
      .then((response) => response.arrayBuffer())
      .catch(() => {});
  }
  import("./scene").catch(() => {});
}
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
  if (a.pathname === "/explore") {
    if (document.querySelector(".passage")) return;
    const orb = a.querySelector(".orb") || a;
    const box = orb.getBoundingClientRect();
    const passage = document.createElement("div");
    passage.className = "passage";
    document.body.append(passage);
    const timing = {
      duration: 1280,
      easing: "cubic-bezier(.45,0,.35,1)",
      fill: "both",
    };
    if (orb !== a) orb.style.zIndex = "4";
    const zoom =
      orb === a
        ? null
        : orb.animate(
            [
              { transform: getComputedStyle(orb).transform },
              {
                transform:
                  "translate(" +
                  (innerWidth / 2 - box.left - box.width / 2) +
                  "px," +
                  (innerHeight / 2 - box.top - box.height / 2) +
                  "px) scale(" +
                  (4 * Math.max(innerWidth, innerHeight)) / box.width +
                  ")",
              },
            ],
            timing,
          );
    const cover = passage.animate(
      [{ opacity: 0, offset: 0 }, { opacity: 0, offset: 0.28 }, { opacity: 1 }],
      timing,
    );
    window.addEventListener(
      "pageshow",
      () => {
        passage.remove();
        orb.style.zIndex = "";
        zoom?.cancel();
      },
      { once: true },
    );
    cover.onfinish = () => location.assign(a.href);
    return;
  }
  const veil = document.createElement("div");
  veil.className = "crossGate";
  const target = a.querySelector(".orb") || a.querySelector("h2") || a;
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
  useEffect(() => {
    const el = root.current;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const surface = el.querySelector(".orb canvas");
    let preview,
      closed = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        import("./GlobePreview")
          .then(({ createPreview }) => (closed ? null : createPreview(surface)))
          .then((result) => {
            if (closed) result?.dispose();
            else {
              preview = result;
              queue();
            }
          })
          .catch(() => {
            /* Keep the poster on devices without WebGL. */
          });
      },
      { rootMargin: "400px" },
    );
    observer.observe(surface);
    const thread = el.querySelector(".webline path");
    let frame = 0,
      x = 0,
      y = 0;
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
      if (bounds.top < innerHeight && bounds.bottom > 0)
        preview?.draw(
          u,
          v,
          still.matches
            ? 0
            : (bounds.top + bounds.height / 2) / innerHeight - 0.5,
        );
      el.style.setProperty("--px", u * 26 + "px");
      el.style.setProperty("--py", v * 18 + "px");
      el.style.setProperty("--beam", 50 + u * 45 + "%");
      const cx = 831 + Math.cos(p * Math.PI) * 65 + u * 30,
        cy = 102 + 334 * p + v * 18;
      thread.setAttribute(
        "d",
        "M955 -230 Q" +
          (cx + 78 + u * 50) +
          " " +
          cy * 0.37 +
          " " +
          cx +
          " " +
          cy,
      );
      el.querySelector(".swing").setAttribute(
        "transform",
        "translate(" +
          cx +
          " " +
          cy +
          ") rotate(" +
          ((p - 0.5) * 44 + u * 8) +
          ")",
      );
    }
    function queue() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function pointer(e) {
      x = (2 * e.clientX) / innerWidth - 1;
      y = (2 * e.clientY) / innerHeight - 1;
      queue();
    }
    draw();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    el.addEventListener("pointermove", pointer);
    return () => {
      closed = true;
      observer.disconnect();
      preview?.dispose();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      el.removeEventListener("pointermove", pointer);
    };
  }, []);
  return (
    <div ref={root} className="gateway" id="arrival">
      <section className="watch">
        <header>
          <strong aria-label="ASTRA 2027" />
          <nav>
            <a
              href="/explore"
              onPointerEnter={prepare}
              onFocus={prepare}
              onTouchStart={prepare}
              onClick={enter}
            >
              Explore
            </a>
            <a href="#memories">Gallery</a>
            <a href="/festival" onClick={enter}>
              Register <span>↗</span>
            </a>
          </nav>
        </header>
        <div
          className="overseer"
          role="img"
          aria-label="Doctor Doom watches over ASTRA"
        />
        <div className="charge" />
        <div className="sparks" aria-hidden="true">
          {Array.from({ length: 52 }, (_, i) => (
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
          <span>↓</span>Scroll to explore
        </a>
      </section>
      <section id="portals">
        <a
          className="choice discover"
          href="/explore"
          onPointerEnter={prepare}
          onFocus={prepare}
          onTouchStart={prepare}
          onClick={enter}
        >
          <div aria-hidden="true" className="orb">
            <canvas />
            <i />
            <i />
            <i />
          </div>
          <div className="choiceType">
            <small>01　/　THE WORLD</small>
            <h2>
              Explore <em>↗</em>
            </h2>
            <p>Travel through 19 venues in 3D.</p>
          </div>
        </a>
      </section>
      <section id="enlist">
        <a className="choice" href="/festival" onClick={enter}>
          <svg className="webline" viewBox="0 0 1000 640" aria-hidden="true">
            <path fill="none" stroke="#d3fff3" strokeWidth="2" />
            <g className="swing">
              <image
                href="/reels/perch.webp"
                width="345"
                height="348"
                x="-297"
                y="-86"
              />
            </g>
          </svg>
          <div className="choiceType">
            <small>02　/　THE PROGRAMS</small>
            <h2>
              Register <em>↗</em>
            </h2>
            <p>Find your event and sign up.</p>
          </div>
        </a>
      </section>
    </div>
  );
}
