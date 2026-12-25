"use client";

/**
 * The college list in the browser: fetched once from our own server (GET /api/colleges) when the
 * College field is first focused, then kept in memory until the page is reloaded.
 */
import { useSyncExternalStore } from "react";
import { indexColleges } from "./collegeSearch";

const TRY_MS = 12000; // a stalled request counts as failed, so "Loading" always ends
const START = { status: "idle", list: [] }; // idle | loading | ready | failed
let snap = START;
let pending = null;
const listeners = new Set();
const set = (next) => {
  snap = next;
  listeners.forEach((l) => l());
};

/** Load the list (once). Resolves to true when it is there, false when it failed (call again to retry). */
export function loadColleges() {
  if (snap.status === "ready") return Promise.resolve(true);
  if (pending) return pending;
  set({ status: "loading", list: [] });
  pending = fetch("/api/colleges", { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(TRY_MS) })
    .then((r) => r.json())
    .then((d) => {
      if (!d?.ok || !Array.isArray(d.colleges) || !d.colleges.length) throw new Error("load");
      set({ status: "ready", list: indexColleges(d.colleges.map(([id, name, district, aliases]) => ({ id, name, district, aliases }))) });
      return true;
    })
    .catch(() => {
      set({ status: "failed", list: [] });
      return false;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}

const subscribe = (cb) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
export const useColleges = () => useSyncExternalStore(subscribe, () => snap, () => START);
