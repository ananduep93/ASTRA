"use client";

/**
 * Live program info for the public site, from OUR server (/api/programs). The browser never
 * talks to Supabase and holds no key.
 *
 * - Fetched once per page load, after hydration: the first render matches the server HTML.
 * - Server or database down: the static list in data/programs.js is used, everything "TBA",
 *   registration "Opens soon".
 * - Unconfirmed values (draft fees) never reach the browser: they arrive as null -> "TBA".
 */
import { useSyncExternalStore } from "react";
import { programs as staticPrograms, TBA } from "@/data/programs";
import { REGISTRATION_OPEN } from "@/data/site";
import { rupeesText } from "@/lib/money";

let state = null; // { open, announcement, contact, bySlug: Map } once loaded
let status = "idle"; // idle | loading | ready | failed
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());

function load() {
  if (status === "loading" || status === "ready") return;
  status = "loading";
  fetch("/api/programs", { headers: { Accept: "application/json" } })
    .then((r) => r.json())
    .then((d) => {
      if (!d?.ok || !Array.isArray(d.programs)) throw new Error("load");
      state = { open: d.open, testMode: d.testMode === true, announcement: d.announcement, contact: d.contact, bySlug: new Map(d.programs.map((p) => [p.slug, p])) };
      status = "ready";
    })
    .catch(() => {
      status = "failed";
    })
    .finally(emit);
}

function subscribe(cb) {
  listeners.add(cb);
  load();
  return () => listeners.delete(cb);
}

export const rupees = rupeesText;
const orTBA = (v) => (v == null || String(v).trim() === "" ? TBA : v);

/** One program: the static entry + public live fields. */
export function mergeProgram(p, row, masterOpen, testMode = false) {
  return {
    ...p,
    // In test mode the DRAFT fee is shown, always marked TEST.
    fee: row?.feePaise != null ? rupeesText(row.feePaise) : p.fee,
    // The admin panel wins; when it has nothing, data/programs.js (2026 values / TBA) shows.
    date: orTBA(row?.date ?? p.date),
    venue: orTBA(row?.venue ?? p.venue),
    rules: orTBA(row?.rules ?? p.rules),
    feePaise: row?.feePaise ?? null,
    // Prizes come ONLY from data/programs.js (decided 2026-12-08): the database still has 2026 draft
    // prizes, which must not reach the site. The admin panel's prize fields no longer show publicly.
    prizeFirst: p.prizeFirst ?? TBA,
    // null (not TBA) = the program has no 2nd prize: kept, so the panel shows no 2nd row.
    prizeSecond: p.prizeSecond === undefined ? TBA : p.prizeSecond,
    coordinatorName: row?.coordinatorName ?? null,
    coordinatorPhone: row?.coordinatorPhone ?? (p.contact && p.contact !== TBA ? p.contact.replace(/\s/g, "") : null),
    isTeam: row?.isTeam ?? null,
    minTeam: row?.minTeam ?? null,
    maxTeam: row?.maxTeam ?? null,
    seatsLeft: row?.seatsLeft ?? null,
    // Open only when the build-time switch (or the server's test mode), the admin master switch and
    // the program switch agree. testMode can only come from our server, which never sets it in production.
    open: Boolean((REGISTRATION_OPEN || testMode) && masterOpen && row?.open),
  };
}

const snapshot = () => state;
const serverSnapshot = () => null;

/** { programs, status, open, announcement } */
export function useLivePrograms() {
  const s = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const list = staticPrograms.map((p) => mergeProgram(p, s?.bySlug.get(p.id), s?.open, s?.testMode));
  return {
    programs: list,
    status: s ? "ready" : status === "failed" ? "failed" : "loading",
    open: Boolean((REGISTRATION_OPEN || s?.testMode) && s?.open),
    testMode: Boolean(s?.testMode),
    announcement: s?.announcement ?? null,
    contact: s?.contact ?? null,
  };
}

/** Start the fetch early (idle after load, or the moment Register is pressed), so the form never waits on it. */
export const preloadLivePrograms = () => load();

/** Fetch again (after a sold-out / closed answer). */
export function reloadLivePrograms() {
  status = "idle";
  load();
}
