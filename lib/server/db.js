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

/**
 * Call a database function; never throws. Returns the function's JSON or { ok: false, error }.
 * opts.retryNetwork: try once more when the request never reached the database (no error code).
 * Only for functions that are safe to repeat (create_registration: same idempotency_key = same row).
 */
export async function rpc(client, fn, args, opts = {}) {
  if (!client) return { ok: false, error: "unavailable" };
  try {
    let { data, error } = await client.rpc(fn, args);
    if (error && !error.code && opts.retryNetwork) {
      console.warn(`[db] ${fn}: network error, retrying once`);
      await new Promise((r) => setTimeout(r, 500));
      ({ data, error } = await client.rpc(fn, args));
    }
    if (error) {
      // A database error has a code: log only that (its message can hold submitted data).
      // No code means the request never reached the database (network, DNS, timeout):
      // that message holds no student data, so log it to tell the two apart.
      const why = error.code || `network: ${String(error.message ?? "").slice(0, 160)}`;
      console.error(`[db] ${fn} failed: ${why}`);
      return { ok: false, error: "server" };
    }
    return data;
  } catch {
    return { ok: false, error: "unavailable" };
  }
}
