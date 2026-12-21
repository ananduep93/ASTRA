"use client";
import { useState, useRef } from "react";
import { SQUADS } from "@/data/programs";
import { RUN_SHEET } from "@/data/briefing";
import { useLivePrograms, reloadLivePrograms } from "@/lib/livePrograms";
import { prizeRows } from "@/lib/prizes";
import { RegisterLink } from "./Header";
import { Arrow } from "./Print";

function EventInfo({ event: p, status }) {
  const prizes = prizeRows(p);
  const full = p.seatsLeft === 0;
  const team =
    p.isTeam === false
      ? "Individual"
      : p.isTeam && p.minTeam && p.maxTeam
        ? (p.minTeam === p.maxTeam ? p.minTeam : p.minTeam + "–" + p.maxTeam) + " members"
        : p.team;
  return (
    <div className="event-more">
      {p.subtitle && <p>{p.subtitle}</p>}
      {p.hostedBy && <p>Hosted by {p.hostedBy}</p>}
      <dl>
        <div>
          <dt>When</dt>
          <dd>
            {p.date} · {p.time}
          </dd>
        </div>
        <div>
          <dt>Where</dt>
          <dd>{p.venue}</dd>
        </div>
        <div>
          <dt>Entry</dt>
          <dd>
            {team} · {p.fee}
          </dd>
        </div>
        <div>
          <dt>Prizes</dt>
          <dd>{prizes.map((r) => r.place + " " + r.amount).join(" · ") || "To be announced"}</dd>
        </div>
        {p.coordinatorPhone && (
          <div>
            <dt>{p.coordinatorName || "Contact"}</dt>
            <dd>
              <a href={"tel:" + p.coordinatorPhone}>{p.coordinatorPhone}</a>
            </dd>
          </div>
        )}
      </dl>
      <h3>Rules</h3>
      <p className="rules">{p.rules}</p>
      {status === "failed" ? (
        <button className="retry" onClick={reloadLivePrograms}>
          Retry live availability ↻
        </button>
      ) : p.open && !full ? (
        <RegisterLink slug={p.id}>Register for {p.name}</RegisterLink>
      ) : (
        <strong>
          {status === "loading" ? "Checking availability…" : full ? "Full" : "Registration unavailable"}
        </strong>
      )}
    </div>
  );
}

export default function Lineup({ standalone = false }) {
  const { programs, status, testMode, announcement } = useLivePrograms();
  const [category, choose] = useState("All");
  const [query, search] = useState("");
  const [schedule, sort] = useState(false);
  const section = useRef(null);
  const matches = programs.filter(
    (p) =>
      (category === "All" || category === p.squad) &&
      p.name.toLowerCase().includes(query.toLowerCase().trim()),
  );
  const byId = new Map(matches.map((p) => [p.id, p]));
  const rows = schedule
    ? RUN_SHEET.filter((slot) => byId.has(slot.id)).map((slot) => ({
        event: byId.get(slot.id),
        ...slot,
      }))
    : matches.map((event) => ({ event, key: event.id, time: event.time }));
  const Heading = standalone ? "h1" : "h2";
  function resetScroll() {
    if (section.current.getBoundingClientRect().top < -1)
      section.current.scrollIntoView({ behavior: "instant" });
  }
  return (
    <section className={"lineup" + (standalone ? " standalone" : "")} id="programs" ref={section}>
      <div className="lineup-index">
        <p className="micro">05 February 2027</p>
        <Heading className="big-title rise">
          Programs<span>.</span>
        </Heading>
        <div className="genres" role="group" aria-label="Filter by category">
          {["All", ...SQUADS].map((s) => (
            <button
              key={s}
              aria-pressed={category === s}
              onClick={() => {
                choose(s);
                resetScroll();
              }}
            >
              {s}
            </button>
          ))}
        </div>
        <label className="search-event">
          <svg
            aria-hidden="true"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="10" cy="10" r="7" />
            <path d="m15 15 7 7" />
          </svg>
          <input
            type="search"
            placeholder="Search programs"
            aria-label="Search programs"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              resetScroll();
            }}
          />
        </label>
      </div>
      <div className="listings">
        <div className="lineup-toolbar">
          <span aria-live="polite">
            {matches.length} {matches.length === 1 ? "program" : "programs"}
          </span>
          <button
            aria-pressed={schedule}
            onClick={() => {
              sort(!schedule);
              resetScroll();
            }}
          >
            By time <Arrow direction={90} />
          </button>
        </div>
        {testMode && <p role="status">Test mode · Test fees</p>}
        {announcement && <p role="status">{announcement}</p>}
        {rows.map(({ event, key, time, part }, i) => (
          <details className="event-row" key={key}>
            <summary>
              <span className="row-no">{String(i + 1).padStart(2, "0")}</span>
              <span className="row-name">
                {part || event.name}
                <small>
                  {event.squad}
                  {part ? " · E-Sports" : ""}
                </small>
              </span>
              <span className="row-time">{time || "TBA"}</span>
              <span className="expand" aria-hidden="true" />
            </summary>
            <EventInfo event={event} status={status} />
          </details>
        ))}
        {!rows.length && (
          <p className="empty">
            No matching programs.{" "}
            <button
              onClick={() => {
                choose("All");
                search("");
              }}
            >
              Clear filters
            </button>
          </p>
        )}
      </div>
    </section>
  );
}
