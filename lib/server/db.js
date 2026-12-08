/**
 * The data client: Supabase with the SECRET key. Server-only (this import fails the build in a
 * client component). It bypasses RLS, so every caller must check permissions first
 * (lib/server/auth.js requireAdmin) and the SQL functions check again.
 *
 * Each request gets its own client carrying who/where headers, which the database reads for the
 * audit log and permission checks (only this server can send them: it alone has the key).
 */
import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env, hasDb } from "./env.js";

/** ctx: { ip, actor?: uuid, email?: string, action?: string } */
export function db(ctx = {}) {
  if (!hasDb()) return null;
  const headers = { "x-astra-ip": String(ctx.ip ?? "unknown").slice(0, 64) };
  if (ctx.actor) headers["x-astra-actor"] = ctx.actor;
  if (ctx.email) headers["x-astra-actor-email"] = ctx.email.slice(0, 254);
  if (ctx.action) headers["x-astra-action"] = ctx.action.slice(0, 80);
  return createClient(env.url, env.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers },
  });
}

/** Call a database function; never throws. Returns the function's JSON or { ok: false, error }. */
export async function rpc(client, fn, args) {
  if (!client) return { ok: false, error: "unavailable" };
  try {
    const { data, error } = await client.rpc(fn, args);
    if (error) {
      console.error(`[db] ${fn} failed: ${error.code ?? ""}`); // code only, no data
      return { ok: false, error: "server" };
    }
    return data;
  } catch {
    return { ok: false, error: "unavailable" };
  }
}
