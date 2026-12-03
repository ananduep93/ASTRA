"use client";

/**
 * Browser Supabase client (one per tab). Uses only the public URL + publishable
 * (anon) key. What it may do is limited by Row Level Security in the database.
 * Returns null when the env vars are missing, so the site still renders.
 */
import { createBrowserClient } from "@supabase/ssr";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let client;

export function getSupabase() {
  if (!URL || !KEY) return null;
  if (!client) client = createBrowserClient(URL, KEY);
  return client;
}

/** Friendly text for the error codes the database functions return. */
export const errorText = {
  invalid: "Something in the form is not right. Please check and try again.",
  invalid_phone: "Enter a valid 10-digit Indian mobile number.",
  invalid_name: "Enter your name (2 to 80 letters).",
  invalid_email: "Enter a valid email address.",
  invalid_college: "Enter your college name.",
  invalid_team: "Check the team: the number of members or a member's details are not valid.",
  invalid_utr: "Enter the UPI transaction ID (UTR): 8 to 30 letters or digits.",
  closed: "Registration for this program is closed.",
  sold_out: "Sorry, this program is full.",
  duplicate: "This phone number is already registered for this program.",
  not_found: "We could not find that registration. Check the reference code and phone number.",
  expired: "Your seat hold expired before the payment was submitted. Please register again.",
  utr_used: "That transaction ID has already been used.",
  wrong_status: "This registration cannot take a payment right now.",
  rate_limited: "Too many attempts. Please wait a few minutes and try again.",
  server: "Something went wrong on our side. Please try again.",
  network: "Could not reach the server. Check your connection and try again.",
};

export const messageFor = (code) => errorText[code] ?? errorText.server;

/** Call a database function; always resolves to { ok, ...data } or { ok: false, error }. */
export async function callRpc(fn, args) {
  const sb = getSupabase();
  if (!sb) return { ok: false, error: "network" };
  try {
    const { data, error } = await sb.rpc(fn, args);
    if (error || !data) return { ok: false, error: "network" };
    return data;
  } catch {
    return { ok: false, error: "network" };
  }
}
