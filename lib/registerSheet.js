"use client";

/**
 * The registration sheet's open state, shared by every Register button.
 * URL: ?register=<slug> (one program) or ?register=pick (the program picker first).
 * Opening pushes a history entry, so the browser Back button closes the sheet.
 * The #programs/<id> hash is kept, so the program detail underneath stays as it was.
 */
import { programs } from "@/data/programs";

const PARAM = "register";
const PICK = "pick";
let current = null; // null = closed, { slug: string | null }
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());
const valid = (slug) => programs.some((p) => p.id === slug);

function urlWith(value) {
  const u = new URL(window.location.href);
  if (value) u.searchParams.set(PARAM, value);
  else u.searchParams.delete(PARAM);
  return u.pathname + u.search + u.hash;
}

export function openRegister(slug = null) {
  const s = valid(slug) ? slug : null;
  if (!current) history.pushState({ astraRegister: true }, "", urlWith(s ?? PICK));
  else history.replaceState(history.state, "", urlWith(s ?? PICK));
  current = { slug: s };
  emit();
}

/** Close: steps Back over our own history entry, or just drops the parameter. */
export function closeRegister() {
  if (!current) return;
  current = null;
  emit();
  if (history.state?.astraRegister) history.back();
  else history.replaceState(history.state, "", urlWith(null));
}

/** Picking a program inside the sheet: same entry, new slug. */
export function setRegisterSlug(slug) {
  if (!current) return;
  current = { slug: valid(slug) ? slug : null };
  history.replaceState(history.state, "", urlWith(current.slug ?? PICK));
  emit();
}

/** Reads ?register= on load and on Back / Forward. Call once (RegisterSheet does). */
export function syncFromUrl() {
  const v = new URLSearchParams(window.location.search).get(PARAM);
  const next = v ? { slug: valid(v) ? v : null } : null;
  if (JSON.stringify(next) !== JSON.stringify(current)) {
    current = next;
    emit();
  }
}

export function subscribeRegister(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
export const registerSnapshot = () => current;
