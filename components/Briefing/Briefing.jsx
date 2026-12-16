"use client";

/**
 * MISSION BRIEFING: a dark section between "Last year at ASTRA" and the footer
 * (app/(site)/(world)/page.js). Normal flow, no pinning.
 *
 *  1. the head: kicker, title, one line about the fest;
 *  2. the countdown to the event day (Countdown.jsx);
 *  3. the numbers: missions and the confirmed prize pool (data/briefing.js);
 *  4. how to join: four steps and the Register button;
 *  5. the day's run sheet, grouped by start time: each mission, its room and its coordinator's number.
 *
 * Every fact comes from data/programs.js and data/site.js (via data/briefing.js); unknown ones read TBA.
 * Reveals: each block rises in once as it reaches the screen (transform + opacity, lib/motion.js
 * `briefing`); reduced motion: a plain fade. While the section fills the screen the 3D scene behind
 * it skips its frames (briefingUi.covering, read by components/World/Scene.jsx).
 */
import { useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import "./Briefing.css";
import Countdown from "./Countdown";
import RegisterPill from "@/components/Nav/RegisterPill";
import { briefingCopy as COPY, MISSION_COUNT, PRIZE_POOL, PRIZES_PENDING, RUN_SLOTS, LOCATION, rupees } from "@/data/briefing";
import { menuCopy } from "@/data/site";
import { briefing as B, ease, prefersReducedMotion } from "@/lib/motion";
import { briefingUi } from "@/lib/siteUi";

gsap.registerPlugin(ScrollTrigger);

/** Sections of this kind on screen right now (it renders twice: "join" and "details"). */
const coveringNow = new Set();

/** "E-Sports (BGMI, E-Football)" -> "E-Sports" when the row names its part (BGMI). */
const rowName = (r) => (r.part ? `${r.name.replace(/\s*\(.*\)\s*$/, "")} · ${r.part}` : r.name);

/**
 * part: "join" = how to join (right after the missions; its top edge ends the finale, see
 * components/Footer/Footer.jsx); "details" = the head, countdown, numbers and the run sheet.
 */
export default function Briefing({ part = "details" }) {
  const root = useRef(null);

  useGSAP(
    () => {
      const el = root.current;
      const reduced = prefersReducedMotion();
      const rise = window.innerWidth < 640 ? B.rise / 2 : B.rise;

      el.querySelectorAll(".bf-block").forEach((block) => {
        const items = block.querySelectorAll(".bf-item");
        const targets = items.length ? items : [block];
        gsap.set(targets, reduced ? { opacity: 0 } : { opacity: 0, y: rise });
        ScrollTrigger.create({
          trigger: block,
          start: B.start,
          once: true,
          onEnter: () =>
            gsap.to(targets, {
              opacity: 1,
              y: 0,
              duration: B.enter,
              ease: ease.out,
              stagger: B.stagger,
              clearProps: "transform",
            }),
        });
      });

      // While this opaque section fills the screen, the canvas behind it draws nothing.
      ScrollTrigger.create({
        trigger: el,
        start: "top top-=2",
        end: "bottom bottom+=2",
        onToggle: (self) => {
          if (self.isActive) coveringNow.add(el);
          else coveringNow.delete(el);
          briefingUi.covering = coveringNow.size > 0;
        },
      });
      return () => {
        coveringNow.delete(el);
        briefingUi.covering = coveringNow.size > 0;
      };
    },
    { scope: root }
  );

  return (
    <section
      ref={root}
      className={`briefing briefing--${part}`}
      aria-labelledby={part === "join" ? "briefing-join-title" : "briefing-title"}
      data-finale-end={part === "join" ? "" : undefined}
    >
      <div className="briefing-inner">
        {part === "details" && (
        <>
        <header className="briefing-head bf-block">
          <p id="briefing-title" className="briefing-kicker bf-item">{COPY.kicker}</p>
          {/* The big title ("One day. Every mission.", data/briefing.js COPY.title) is hidden for
              now (2026-12-16): it will come back later. The kicker names the section meanwhile. */}
          <p className="briefing-intro bf-item">{COPY.intro}</p>
        </header>

        <div className="bf-block">
          <Countdown className="bf-item" />
        </div>

        <div className="bf-block">
          <dl className="briefing-stats">
            <div className="briefing-stat bf-item">
              <dt>{COPY.stats.missions}</dt>
              <dd>{MISSION_COUNT}</dd>
            </div>
            <div className="briefing-stat briefing-stat--prize bf-item">
              <dt>{COPY.stats.prizes}</dt>
              <dd>{rupees(PRIZE_POOL)}</dd>
            </div>
          </dl>
          {PRIZES_PENDING > 0 && <p className="briefing-note bf-item">{COPY.stats.prizesNote(PRIZES_PENDING)}</p>}
        </div>
        </>
        )}

        {part === "join" && (
        <div className="briefing-join bf-block">
          <h2 id="briefing-join-title" className="briefing-h bf-item">{COPY.join.title}</h2>
          <ol className="briefing-steps">
            {COPY.join.steps.map((s) => (
              <li key={s.k} className="briefing-step bf-item">
                <span className="briefing-step-k" aria-hidden="true">
                  {s.k}
                </span>
                <span className="briefing-step-head">{s.head}</span>
                <span className="briefing-step-body">{s.body}</span>
              </li>
            ))}
          </ol>
          <div className="briefing-cta bf-item">
            <RegisterPill variant="block" />
            <a className="briefing-status" href="/status">
              {menuCopy.status}
              <span aria-hidden="true">→</span>
            </a>
          </div>
        </div>
        )}

        {part === "details" && (
        <div className="briefing-schedule bf-block">
          <div className="briefing-schedule-head bf-item">
            <h3 className="briefing-h">{COPY.schedule.title}</h3>
            <p className="briefing-note">{COPY.schedule.note}</p>
          </div>
          <ol className="briefing-slots">
            {RUN_SLOTS.map((slot) => (
              <li key={slot.key} className="briefing-slot bf-item" data-tba={slot.time ? undefined : "true"}>
                <p className="briefing-time">{slot.time ?? COPY.schedule.tba}</p>
                <ul className="briefing-rows">
                  {slot.rows.map((r) => (
                    <li key={r.key} className="briefing-row">
                      <span className="briefing-name">{rowName(r)}</span>
                      {r.room && <span className="briefing-room">{r.room}</span>}
                      {r.tel && (
                        <a className="briefing-call" href={r.tel} aria-label={`${COPY.schedule.call(r.name)}: ${r.contact}`}>
                          {r.contact}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          <p className="briefing-where bf-item">
            <span className="briefing-where-k">{COPY.schedule.where}</span>
            <span>
              {LOCATION.name}, {LOCATION.place}
            </span>
            <a href={LOCATION.mapsHref} target="_blank" rel="noopener noreferrer">
              {COPY.schedule.maps}
              <span aria-hidden="true">↗</span>
            </a>
          </p>
        </div>
        )}
      </div>
    </section>
  );
}
