"use client";
import { useRef, useEffect } from "react";
import "./gateway.css";
import "./passage.css";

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
    const orb = a.querySelector(".orb") || a,
      box = orb.getBoundingClientRect();
    const passage = document.createElement("div"),
      globe = document.createElement("div");
    passage.className = "passage";
    globe.className = "passageGlobe";
    passage.append(globe);
    document.body.append(passage);
    const size = globe.offsetWidth;
    const dx = box.left + box.width / 2 - innerWidth / 2,
      dy = box.top + box.height / 2 - innerHeight / 2;
    const timing = {
      duration: 880,
      easing: "cubic-bezier(.22,.72,.22,1)",
      fill: "both",
    };
    passage.animate(
      [{ backgroundColor: "transparent" }, { backgroundColor: "black" }],
      timing,
    );
    passage.style.backgroundImage = "none";
    const zoom = globe.animate(
      [
        {
          transform:
            "translate(" +
            dx +
            "px," +
            dy +
            "px) scale(" +
            (orb === a ? 6 : orb.offsetWidth) / size +
            ") rotate(" +
            (getComputedStyle(orb).rotate === "none"
              ? "0deg"
              : getComputedStyle(orb).rotate) +
            ")",
        },
        { transform: "translate(0,0) scale(1) rotate(0deg)" },
      ],
      timing,
    );
    if (orb !== a) orb.style.visibility = "hidden";
    window.addEventListener(
      "pageshow",
      () => {
        passage.remove();
        orb.style.visibility = "";
      },
      { once: true },
    );
    zoom.onfinish = () => location.assign(a.href);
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
            <a href="/explore" onClick={enter}>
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
        <a className="choice discover" href="/explore" onClick={enter}>
          <div aria-hidden="true" className="orb">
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
