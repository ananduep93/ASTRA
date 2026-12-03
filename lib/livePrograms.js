"use client";

/**
 * Live program info (fee, prizes, open/closed, seats left) from Supabase,
 * merged onto the static list in data/programs.js (never edited).
 *
 * - Fetched once per page load, after hydration, so the first render always
 *   matches the server HTML (no hydration warnings).
 * - Backend down or env missing: the static list is used, everything "TBA".
 * - Draft values (needs_confirmation = true in the database) are NOT shown to
 *   the public: they stay "TBA" until the organisers confirm them.
 */
import { useSyncExternalStore } from "react";
import { programs as staticPrograms, TBA } from "@/data/programs";
import { getSupabase } from "@/lib/supabase/client";
import { rupeesText } from "@/lib/money";

let live = null; // Map slug -> row, once loaded
let status = "idle"; // idle | loading | ready | failed
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());

function load() {
  if (status !== "idle") return;
  const sb = getSupabase();
  if (!sb) {
    status = "failed";
    return;
  }
  status = "loading";
  sb.rpc("get_programs")
    .then(({ data, error }) => {
      if (error || !Array.isArray(data)) throw new Error("load");
      live = new Map(data.map((r) => [r.slug, r]));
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

/** Rupees text from paise, e.g. 10000 -> "₹100". */
export const rupees = rupeesText;

/** One program: static fields + public live fields. Unconfirmed values read "TBA". */
export function mergeProgram(p, row) {
  const confirmed = row && !row.needs_confirmation;
  return {
    ...p,
    fee: confirmed && row.fee_paise != null ? rupees(row.fee_paise) : p.fee,
    rules: confirmed && row.rules ? row.rules : p.rules,
    feePaise: confirmed ? row.fee_paise : null,
    prizeFirst: confirmed && row.prize_first_paise != null ? rupees(row.prize_first_paise) : TBA,
    prizeSecond: confirmed && row.prize_second_paise != null ? rupees(row.prize_second_paise) : TBA,
    isTeam: row?.is_team ?? null,
    minTeam: row?.min_team ?? null,
    maxTeam: row?.max_team ?? null,
    seatsLeft: row?.seats_left ?? null, // null = unlimited or unknown
    capacity: row?.capacity ?? null,
    open: Boolean(row?.registration_open),
  };
}

const snapshot = () => live;
const serverSnapshot = () => null;

/** { programs, status }: the merged list. `status` is "ready" once live data arrived. */
export function useLivePrograms() {
  const map = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const list = staticPrograms.map((p) => mergeProgram(p, map?.get(p.id)));
  return { programs: list, status: map ? "ready" : status === "failed" ? "failed" : "loading" };
}

/** Force a fresh fetch (after a sold-out / closed answer). */
export function reloadLivePrograms() {
  status = "idle";
  load();
}
